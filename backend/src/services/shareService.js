import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../config/supabase.js';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';
import { storageService } from './storageService.js';
import { activityService } from './activityService.js';

function resolveClient(supabaseAdminProvider) {
  return typeof supabaseAdminProvider === 'function'
    ? supabaseAdminProvider()
    : supabaseAdminProvider;
}

/**
 * Factory for expiring public share-link service.
 * Accepts dependencies via injection for clean unit and integration testing.
 */
export function createShareService({
  supabaseAdminProvider = getSupabaseAdmin,
  storage = storageService,
  activity = activityService
} = {}) {
  /**
   * Creates a 10-minute expiring share token pinned to the file's current version.
   */
  async function createShareLink({ tenantId, fileId, actorId, actorEmail, baseUrl = '' }) {
    const supabaseAdmin = resolveClient(supabaseAdminProvider);

    const { data: file, error: fileError } = await supabaseAdmin
      .from('files')
      .select('id, tenant_id, name, current_version_id')
      .eq('id', fileId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (fileError) throw fileError;
    if (!file) {
      throw new AppError(404, 'File not found.', 'FILE_NOT_FOUND');
    }

    if (!file.current_version_id) {
      throw new AppError(400, 'File has no active version to share.', 'FILE_HAS_NO_VERSION');
    }

    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + SYSTEM_CONFIG.SHARE_EXPIRY_MS).toISOString();

    const { data: link, error: insertError } = await supabaseAdmin
      .from('share_links')
      .insert({
        tenant_id: tenantId,
        file_id: fileId,
        version_id: file.current_version_id,
        token,
        created_by: actorId,
        expires_at: expiresAt
      })
      .select()
      .single();

    if (insertError) throw insertError;

    await activity.logActivity({
      tenantId,
      fileId,
      fileName: file.name,
      action: 'share',
      actorId,
      actorEmail: actorEmail || 'unknown',
      metadata: {
        shareLinkId: link.id,
        expiresAt
      }
    });

    const normalizedBase = typeof baseUrl === 'string' ? baseUrl.replace(/\/$/, '') : '';

    return {
      token,
      shareUrl: `${normalizedBase}/s/${token}`,
      expiresAt,
      expiresInSeconds: SYSTEM_CONFIG.SHARE_EXPIRY_SECONDS
    };
  }

  /**
   * Resolves a public share token for metadata display or signed download.
   * Rejects unknown tokens (404), expired/revoked links (410), and pruned blobs (410).
   */
  async function resolveShareLink(token, { recordDownload = false } = {}) {
    const normalizedToken = typeof token === 'string' ? token.trim() : '';
    if (!normalizedToken) {
      throw new AppError(404, 'Share link not found.', 'SHARE_NOT_FOUND');
    }

    const supabaseAdmin = resolveClient(supabaseAdminProvider);

    const { data: link, error: linkError } = await supabaseAdmin
      .from('share_links')
      .select('id, tenant_id, file_id, version_id, token, expires_at, download_count, revoked_at')
      .eq('token', normalizedToken)
      .maybeSingle();

    if (linkError) throw linkError;
    if (!link) {
      throw new AppError(404, 'Share link not found.', 'SHARE_NOT_FOUND');
    }

    if (link.revoked_at || new Date(link.expires_at).getTime() <= Date.now()) {
      throw new AppError(410, 'This share link has expired.', 'SHARE_EXPIRED', {
        expiredAt: link.expires_at
      });
    }

    const { data: file, error: fileError } = await supabaseAdmin
      .from('files')
      .select('id, tenant_id, name, mime_type')
      .eq('id', link.file_id)
      .eq('tenant_id', link.tenant_id)
      .maybeSingle();

    if (fileError) throw fileError;

    const { data: version, error: versionError } = file
      ? await supabaseAdmin
          .from('file_versions')
          .select('id, file_id, blob_id, version_number, size_bytes')
          .eq('id', link.version_id)
          .eq('file_id', link.file_id)
          .maybeSingle()
      : { data: null, error: null };

    if (versionError) throw versionError;

    const { data: blob, error: blobError } = version
      ? await supabaseAdmin
          .from('storage_blobs')
          .select('id, storage_path, ref_count')
          .eq('id', version.blob_id)
          .maybeSingle()
      : { data: null, error: null };

    if (blobError) throw blobError;

    if (!file || !version || !blob || Number(blob.ref_count ?? 0) <= 0) {
      throw new AppError(
        410,
        'This shared file version has been deleted or pruned and is no longer available.',
        'SHARE_VERSION_UNAVAILABLE'
      );
    }

    if (recordDownload) {
      const { error: updateCountError } = await supabaseAdmin
        .from('share_links')
        .update({ download_count: (link.download_count || 0) + 1 })
        .eq('id', link.id);

      if (updateCountError) throw updateCountError;

      await activity.logActivity({
        tenantId: link.tenant_id,
        fileId: link.file_id,
        fileName: file.name,
        action: 'download',
        actorId: null,
        actorEmail: 'public-share',
        metadata: {
          shareLinkId: link.id,
          versionNumber: Number(version.version_number)
        }
      });

      const { signedUrl } = await storage.createSignedDownloadUrl(blob.storage_path, {
        downloadFileName: file.name
      });

      return {
        signedUrl,
        fileName: file.name,
        sizeBytes: Number(version.size_bytes),
        mimeType: file.mime_type,
        expiresAt: link.expires_at
      };
    }

    return {
      fileName: file.name,
      sizeBytes: Number(version.size_bytes),
      mimeType: file.mime_type,
      expiresAt: link.expires_at,
      downloadPath: `/s/${normalizedToken}`
    };
  }

  async function listTenantShares(tenantId, { baseUrl = '' } = {}) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }

    const supabaseAdmin = resolveClient(supabaseAdminProvider);
    const { data: links, error: linksError } = await supabaseAdmin
      .from('share_links')
      .select('id, file_id, version_id, token, created_by, expires_at, download_count, revoked_at, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (linksError) throw linksError;

    const rows = links || [];
    if (rows.length === 0) {
      return { shares: [] };
    }

    const fileIds = [...new Set(rows.map((r) => r.file_id).filter(Boolean))];
    const versionIds = [...new Set(rows.map((r) => r.version_id).filter(Boolean))];

    const [{ data: filesData, error: filesError }, { data: versionsData, error: versionsError }] =
      await Promise.all([
        supabaseAdmin.from('files').select('id, name, mime_type').in('id', fileIds),
        supabaseAdmin.from('file_versions').select('id, version_number, size_bytes').in('id', versionIds)
      ]);

    if (filesError) throw filesError;
    if (versionsError) throw versionsError;

    const fileMap = new Map((filesData || []).map((f) => [f.id, f]));
    const versionMap = new Map((versionsData || []).map((v) => [v.id, v]));
    const normalizedBase = typeof baseUrl === 'string' ? baseUrl.replace(/\/$/, '') : '';
    const nowMs = Date.now();

    return {
      shares: rows.map((link) => {
        const file = fileMap.get(link.file_id);
        const version = versionMap.get(link.version_id);
        const isExpired = Boolean(link.revoked_at) || new Date(link.expires_at).getTime() <= nowMs;
        return {
          id: link.id,
          fileId: link.file_id,
          fileName: file?.name ?? 'Deleted file',
          mimeType: file?.mime_type ?? null,
          versionId: link.version_id,
          versionNumber: version ? Number(version.version_number) : null,
          sizeBytes: version ? Number(version.size_bytes ?? 0) : 0,
          token: link.token,
          shareUrl: `${normalizedBase}/s/${link.token}`,
          expiresAt: link.expires_at,
          downloadCount: Number(link.download_count ?? 0),
          revokedAt: link.revoked_at ?? null,
          isExpired,
          createdAt: link.created_at
        };
      })
    };
  }

  return {
    createShareLink,
    resolveShareLink,
    listTenantShares
  };
}

export const shareService = createShareService();
export default shareService;
