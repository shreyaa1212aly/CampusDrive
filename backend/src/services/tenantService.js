import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';

const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVITE_CODE_LENGTH = 8;
const DEFAULT_ACTIVITY_LIMIT = 50;
const MAX_ACTIVITY_LIMIT = 200;
const USAGE_HISTORY_LIMIT = 50;

function generateSlug(name) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'tenant';
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}-${suffix}`;
}

function generateInviteCode(length = INVITE_CODE_LENGTH) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += INVITE_CODE_ALPHABET[bytes[i] % INVITE_CODE_ALPHABET.length];
  }
  return code;
}

function isMissingColumnError(error, columnName) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return error.code === '42703' || (msg.includes(columnName.toLowerCase()) && msg.includes('column'));
}

function isNotNullColumnError(error, columnName) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return error.code === '23502' && msg.includes(columnName.toLowerCase());
}

function formatTenant(row, includeInviteCode = false) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    type: row.type,
    inviteCode: includeInviteCode ? row.invite_code : null,
    quotaBytes: Number(row.quota_bytes ?? SYSTEM_CONFIG.TENANT_QUOTA_BYTES),
    createdAt: row.created_at
  };
}

function formatMembership(membershipRow, tenantRow) {
  const isOwner = membershipRow.role === SYSTEM_CONFIG.ROLES.OWNER;
  return {
    id: membershipRow.id,
    tenantId: tenantRow.id ?? membershipRow.tenant_id,
    userId: membershipRow.user_id,
    name: tenantRow.name,
    slug: tenantRow.slug,
    type: tenantRow.type,
    role: membershipRow.role,
    inviteCode: isOwner ? tenantRow.invite_code : null,
    quotaBytes: Number(tenantRow.quota_bytes ?? SYSTEM_CONFIG.TENANT_QUOTA_BYTES),
    createdAt: membershipRow.joined_at ?? membershipRow.created_at ?? tenantRow.created_at
  };
}

async function insertTenantMember(supabaseAdmin, { tenantId, userId, userEmail, role }) {
  const payload = {
    tenant_id: tenantId,
    user_id: userId,
    role,
    ...(userEmail ? { user_email: userEmail } : {})
  };

  let result = await supabaseAdmin.from('tenant_members').insert(payload).select().single();

  if (result.error && userEmail && isMissingColumnError(result.error, 'user_email')) {
    result = await supabaseAdmin
      .from('tenant_members')
      .insert({ tenant_id: tenantId, user_id: userId, role })
      .select()
      .single();
  }

  if (result.error) {
    throw result.error;
  }

  return result.data;
}

async function computeUsageFromTables(supabaseAdmin, tenantId) {
  const { data: tenantRow, error: tenantError } = await supabaseAdmin
    .from('tenants')
    .select('id, quota_bytes')
    .eq('id', tenantId)
    .maybeSingle();

  if (tenantError) throw tenantError;
  if (!tenantRow) {
    throw new AppError(404, 'Tenant not found.', 'TENANT_NOT_FOUND');
  }

  const { data: blobs, error: blobsError } = await supabaseAdmin
    .from('storage_blobs')
    .select('id, size_bytes, ref_count')
    .eq('tenant_id', tenantId);

  if (blobsError) throw blobsError;

  const activeBlobs = (blobs || []).filter(
    (blob) => blob.ref_count === undefined || blob.ref_count === null || Number(blob.ref_count) > 0
  );
  const blobSizeById = new Map(activeBlobs.map((b) => [b.id, Number(b.size_bytes ?? 0)]));
  const usedBytes = activeBlobs.reduce((sum, blob) => sum + Number(blob.size_bytes ?? 0), 0);
  const uniqueBlobCount = activeBlobs.length;

  const { data: files, error: filesError } = await supabaseAdmin
    .from('files')
    .select('id')
    .eq('tenant_id', tenantId);

  if (filesError) throw filesError;
  const fileList = files || [];
  const fileCount = fileList.length;

  let versions = [];
  if (fileCount > 0) {
    let versionsResult = await supabaseAdmin
      .from('file_versions')
      .select('id, size_bytes, blob_id')
      .eq('tenant_id', tenantId);

    if (versionsResult.error && isMissingColumnError(versionsResult.error, 'tenant_id')) {
      const fileIds = fileList.map((f) => f.id);
      versionsResult = await supabaseAdmin
        .from('file_versions')
        .select('id, size_bytes, blob_id')
        .in('file_id', fileIds);
    }

    if (versionsResult.error) throw versionsResult.error;
    versions = versionsResult.data || [];
  }

  const versionCount = versions.length;
  const logicalBytes = versions.reduce((sum, v) => {
    const size = v.size_bytes ?? blobSizeById.get(v.blob_id) ?? 0;
    return sum + Number(size);
  }, 0);

  return {
    usedBytes,
    quotaBytes: Number(tenantRow.quota_bytes ?? SYSTEM_CONFIG.TENANT_QUOTA_BYTES),
    fileCount,
    versionCount,
    uniqueBlobCount,
    dedupSavedBytes: Math.max(0, logicalBytes - usedBytes)
  };
}

/**
 * Factory for tenant management service.
 * Accepts a supabaseAdminProvider for dependency injection in tests.
 */
export function createTenantService(supabaseAdminProvider = getSupabaseAdmin) {
  async function getUserMemberships(userId) {
    if (!userId) {
      throw new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED');
    }

    const supabaseAdmin = supabaseAdminProvider();
    const { data, error } = await supabaseAdmin
      .from('tenant_members')
      .select(
        `
        id,
        tenant_id,
        user_id,
        role,
        joined_at,
        tenants (
          id,
          name,
          slug,
          type,
          invite_code,
          quota_bytes,
          created_at
        )
      `
      )
      .eq('user_id', userId)
      .order('joined_at', { ascending: true });

    if (error) throw error;

    const memberships = (data || [])
      .map((row) => {
        const tenant = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
        if (!tenant) return null;
        const isOwner = row.role === SYSTEM_CONFIG.ROLES.OWNER;
        return {
          tenantId: tenant.id ?? row.tenant_id,
          name: tenant.name,
          slug: tenant.slug,
          type: tenant.type,
          role: row.role,
          inviteCode: isOwner ? tenant.invite_code : null,
          quotaBytes: Number(tenant.quota_bytes ?? SYSTEM_CONFIG.TENANT_QUOTA_BYTES),
          createdAt: tenant.created_at ?? row.joined_at ?? row.created_at
        };
      })
      .filter(Boolean);

    return { memberships };
  }

  async function createTenant({ userId, userEmail, name, type }) {
    if (!userId) {
      throw new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED');
    }

    const trimmedName = typeof name === 'string' ? name.trim() : '';
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      throw new AppError(
        400,
        'Tenant name must be between 2 and 80 characters.',
        'INVALID_TENANT_NAME'
      );
    }

    const normalizedType = typeof type === 'string' ? type.trim().toLowerCase() : '';
    if (!['club', 'department'].includes(normalizedType)) {
      throw new AppError(
        400,
        'Tenant type must be "club" or "department".',
        'INVALID_TENANT_TYPE'
      );
    }

    const supabaseAdmin = supabaseAdminProvider();

    let tenantRow = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const slug = generateSlug(trimmedName);
      const inviteCode = generateInviteCode();
      const basePayload = {
        name: trimmedName,
        slug,
        type: normalizedType,
        invite_code: inviteCode,
        quota_bytes: SYSTEM_CONFIG.TENANT_QUOTA_BYTES
      };

      let result = await supabaseAdmin.from('tenants').insert(basePayload).select().single();

      if (result.error && isNotNullColumnError(result.error, 'created_by')) {
        result = await supabaseAdmin
          .from('tenants')
          .insert({ ...basePayload, created_by: userId })
          .select()
          .single();
      }

      if (!result.error) {
        tenantRow = result.data;
        break;
      }

      lastError = result.error;
      if (result.error.code !== '23505') {
        throw result.error;
      }
    }

    if (!tenantRow) {
      throw lastError || new Error('Failed to create tenant.');
    }

    let membershipRow;
    try {
      membershipRow = await insertTenantMember(supabaseAdmin, {
        tenantId: tenantRow.id,
        userId,
        userEmail,
        role: SYSTEM_CONFIG.ROLES.OWNER
      });

      const { error: snapshotError } = await supabaseAdmin.from('usage_snapshots').insert({
        tenant_id: tenantRow.id,
        used_bytes: 0,
        file_count: 0
      });

      if (snapshotError) {
        throw snapshotError;
      }
    } catch (err) {
      // Best-effort cleanup so failed onboarding doesn't leave orphan tenants
      await supabaseAdmin.from('tenants').delete().eq('id', tenantRow.id);
      throw err;
    }

    return {
      tenant: formatTenant(tenantRow, true),
      membership: formatMembership(membershipRow, tenantRow)
    };
  }

  async function joinTenantByInviteCode({ userId, userEmail, inviteCode }) {
    if (!userId) {
      throw new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED');
    }

    const normalizedCode = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
    if (!normalizedCode) {
      throw new AppError(400, 'Invite code is required.', 'INVALID_INVITE_CODE');
    }

    const supabaseAdmin = supabaseAdminProvider();

    const { data: tenantRow, error: tenantError } = await supabaseAdmin
      .from('tenants')
      .select('id, name, slug, type, invite_code, quota_bytes, created_at')
      .eq('invite_code', normalizedCode)
      .maybeSingle();

    if (tenantError) throw tenantError;
    if (!tenantRow) {
      throw new AppError(404, 'No tenant found for this invite code.', 'INVALID_INVITE_CODE');
    }

    const { data: existingMembership, error: existingError } = await supabaseAdmin
      .from('tenant_members')
      .select('id, tenant_id, user_id, role, joined_at')
      .eq('tenant_id', tenantRow.id)
      .eq('user_id', userId)
      .maybeSingle();

    if (existingError) throw existingError;

    if (existingMembership) {
      const isOwner = existingMembership.role === SYSTEM_CONFIG.ROLES.OWNER;
      return {
        tenant: formatTenant(tenantRow, isOwner),
        membership: formatMembership(existingMembership, tenantRow),
        alreadyMember: true
      };
    }

    const membershipRow = await insertTenantMember(supabaseAdmin, {
      tenantId: tenantRow.id,
      userId,
      userEmail,
      role: SYSTEM_CONFIG.ROLES.MEMBER
    });

    return {
      tenant: formatTenant(tenantRow, false),
      membership: formatMembership(membershipRow, tenantRow)
    };
  }

  async function regenerateInviteCode({ tenantId }) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }

    const supabaseAdmin = supabaseAdminProvider();
    const newCode = generateInviteCode();

    const { data: updatedTenant, error } = await supabaseAdmin
      .from('tenants')
      .update({ invite_code: newCode })
      .eq('id', tenantId)
      .select('id, invite_code')
      .maybeSingle();

    if (error) throw error;
    if (!updatedTenant) {
      throw new AppError(404, 'Tenant not found.', 'TENANT_NOT_FOUND');
    }

    return {
      inviteCode: updatedTenant.invite_code
    };
  }

  async function getTenantUsage(tenantId) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }

    const supabaseAdmin = supabaseAdminProvider();
    let metrics = null;

    if (typeof supabaseAdmin.rpc === 'function') {
      const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc('get_tenant_usage', {
        p_tenant_id: tenantId
      });

      const rpcRow = Array.isArray(rpcData) ? rpcData[0] : rpcData;
      if (!rpcError && rpcRow) {
        metrics = {
          usedBytes: Number(rpcRow.used_bytes ?? rpcRow.usedBytes ?? 0),
          quotaBytes: Number(
            rpcRow.quota_bytes ?? rpcRow.quotaBytes ?? SYSTEM_CONFIG.TENANT_QUOTA_BYTES
          ),
          fileCount: Number(rpcRow.file_count ?? rpcRow.fileCount ?? 0),
          versionCount: Number(rpcRow.version_count ?? rpcRow.versionCount ?? 0),
          uniqueBlobCount: Number(rpcRow.unique_blob_count ?? rpcRow.uniqueBlobCount ?? 0),
          dedupSavedBytes: Math.max(
            0,
            Number(rpcRow.dedup_saved_bytes ?? rpcRow.dedupSavedBytes ?? 0)
          )
        };
      }
    }

    if (!metrics) {
      metrics = await computeUsageFromTables(supabaseAdmin, tenantId);
    }

    const { data: snapshots, error: snapshotsError } = await supabaseAdmin
      .from('usage_snapshots')
      .select('recorded_at, used_bytes, file_count')
      .eq('tenant_id', tenantId)
      .order('recorded_at', { ascending: true })
      .limit(USAGE_HISTORY_LIMIT);

    if (snapshotsError) throw snapshotsError;

    const quotaBytes = metrics.quotaBytes;
    const usedBytes = metrics.usedBytes;
    const remainingBytes = Math.max(0, quotaBytes - usedBytes);
    const percentUsed =
      quotaBytes > 0 ? Number(((usedBytes / quotaBytes) * 100).toFixed(2)) : 0;

    return {
      tenantId,
      usedBytes,
      quotaBytes,
      remainingBytes,
      percentUsed,
      fileCount: metrics.fileCount,
      versionCount: metrics.versionCount,
      uniqueBlobCount: metrics.uniqueBlobCount,
      dedupSavedBytes: metrics.dedupSavedBytes,
      usageHistory: (snapshots || []).map((snap) => ({
        recordedAt: snap.recorded_at,
        usedBytes: Number(snap.used_bytes ?? 0),
        fileCount: Number(snap.file_count ?? 0)
      }))
    };
  }

  async function getTenantActivity(tenantId, { action, limit } = {}) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }

    let normalizedAction = null;
    if (action !== undefined && action !== null && String(action).trim() !== '') {
      normalizedAction = String(action).trim().toLowerCase();
      if (!SYSTEM_CONFIG.ACTIVITY_ACTIONS.includes(normalizedAction)) {
        throw new AppError(400, 'Invalid activity action filter.', 'INVALID_ACTION');
      }
    }

    const parsedLimit = Number.parseInt(limit, 10);
    const safeLimit =
      Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(parsedLimit, MAX_ACTIVITY_LIMIT)
        : DEFAULT_ACTIVITY_LIMIT;

    const supabaseAdmin = supabaseAdminProvider();
    let query = supabaseAdmin
      .from('activity_logs')
      .select('id, action, file_id, file_name, actor_email, metadata, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (normalizedAction) {
      query = query.eq('action', normalizedAction);
    }

    const { data, error } = await query;
    if (error) throw error;

    return {
      activities: (data || []).map((row) => ({
        id: row.id,
        action: row.action,
        fileId: row.file_id ?? null,
        fileName: row.file_name ?? null,
        actorEmail: row.actor_email ?? null,
        metadata: row.metadata ?? {},
        createdAt: row.created_at
      }))
    };
  }

  async function getTenantMembers(tenantId) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }

    const supabaseAdmin = supabaseAdminProvider();
    const { data, error } = await supabaseAdmin
      .from('tenant_members')
      .select('id, user_id, user_email, role, joined_at')
      .eq('tenant_id', tenantId)
      .order('joined_at', { ascending: true });

    if (error) throw error;

    return {
      members: (data || []).map((row) => ({
        id: row.id,
        userId: row.user_id,
        email: row.user_email ?? null,
        role: row.role,
        joinedAt: row.joined_at ?? row.created_at ?? null
      }))
    };
  }

  return {
    getUserMemberships,
    createTenant,
    joinTenantByInviteCode,
    regenerateInviteCode,
    getTenantUsage,
    getTenantActivity,
    getTenantMembers
  };
}

export const tenantService = createTenantService();
export default tenantService;
