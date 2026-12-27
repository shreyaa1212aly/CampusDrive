import { getSupabaseAdmin } from '../config/supabase.js';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';
import { storageService } from './storageService.js';
import { tenantService } from './tenantService.js';
import { activityService } from './activityService.js';

function isRpcUnavailableError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    msg.includes('unknown rpc') ||
    msg.includes('could not find the function')
  );
}

function resolveClient(supabaseAdminProvider) {
  return typeof supabaseAdminProvider === 'function'
    ? supabaseAdminProvider()
    : supabaseAdminProvider;
}

function formatFile(fileRow) {
  return {
    id: fileRow.id,
    tenantId: fileRow.tenant_id,
    name: fileRow.name,
    extension: fileRow.extension,
    mimeType: fileRow.mime_type,
    currentVersionId: fileRow.current_version_id ?? null,
    currentVersionNumber: Number(fileRow.current_version_number ?? 1),
    createdBy: fileRow.created_by,
    aiTags: Array.isArray(fileRow.ai_tags) ? fileRow.ai_tags : [],
    aiSummary: fileRow.ai_summary ?? null,
    createdAt: fileRow.created_at,
    updatedAt: fileRow.updated_at
  };
}

function formatVersion(versionRow, currentVersionId) {
  return {
    id: versionRow.id,
    fileId: versionRow.file_id,
    versionNumber: Number(versionRow.version_number),
    sizeBytes: Number(versionRow.size_bytes ?? 0),
    sha256Hash: versionRow.sha256_hash,
    uploadedByEmail: versionRow.uploaded_by_email ?? null,
    restoredFromVersion:
      versionRow.restored_from_version === null || versionRow.restored_from_version === undefined
        ? null
        : Number(versionRow.restored_from_version),
    isCurrent: Boolean(currentVersionId && versionRow.id === currentVersionId),
    createdAt: versionRow.created_at
  };
}

async function pruneOldVersionsViaTables(supabaseAdmin, fileId, keepCount) {
  const { data: versions, error: listError } = await supabaseAdmin
    .from('file_versions')
    .select('id, blob_id, version_number')
    .eq('file_id', fileId)
    .order('version_number', { ascending: false });

  if (listError) throw listError;

  const sorted = [...(versions || [])].sort(
    (a, b) => Number(b.version_number) - Number(a.version_number)
  );
  const toPrune = sorted.slice(keepCount);

  if (toPrune.length === 0) {
    return [];
  }

  const prunedIds = toPrune.map((v) => v.id);
  const { error: deleteVersionsError } = await supabaseAdmin
    .from('file_versions')
    .delete()
    .in('id', prunedIds);

  if (deleteVersionsError) throw deleteVersionsError;

  const decCounts = new Map();
  for (const row of toPrune) {
    decCounts.set(row.blob_id, (decCounts.get(row.blob_id) || 0) + 1);
  }

  const blobIds = Array.from(decCounts.keys());
  const { data: blobs, error: blobsError } = await supabaseAdmin
    .from('storage_blobs')
    .select('id, storage_path, ref_count')
    .in('id', blobIds);

  if (blobsError) throw blobsError;

  const deletedPaths = [];
  for (const blob of blobs || []) {
    const decrement = decCounts.get(blob.id) || 0;
    const nextRefCount = Math.max(Number(blob.ref_count ?? 1) - decrement, 0);

    if (nextRefCount <= 0) {
      const { error: deleteBlobError } = await supabaseAdmin
        .from('storage_blobs')
        .delete()
        .eq('id', blob.id);
      if (deleteBlobError) throw deleteBlobError;
      if (blob.storage_path) {
        deletedPaths.push(blob.storage_path);
      }
    } else {
      const { error: updateBlobError } = await supabaseAdmin
        .from('storage_blobs')
        .update({ ref_count: nextRefCount })
        .eq('id', blob.id);
      if (updateBlobError) throw updateBlobError;
    }
  }

  return deletedPaths;
}

/**
 * Factory for file versioning and retention service.
 * Accepts dependencies via injection for clean unit and integration testing.
 */
export function createVersionService({
  supabaseAdminProvider = getSupabaseAdmin,
  storage = storageService,
  activity = activityService,
  tenants = tenantService
} = {}) {
  /**
   * Retains the newest `keepCount` versions for a file, deletes older versions,
   * decrements blob ref_counts, and deletes Storage objects with zero references.
   */
  async function pruneOldVersions(fileId, keepCount = SYSTEM_CONFIG.MAX_VERSIONS_KEPT) {
    if (!fileId) {
      throw new AppError(400, 'fileId is required.', 'FILE_ID_REQUIRED');
    }
    if (!Number.isInteger(keepCount) || keepCount < 1) {
      throw new AppError(400, 'keepCount must be at least 1.', 'INVALID_KEEP_COUNT');
    }

    const supabaseAdmin = resolveClient(supabaseAdminProvider);
    let paths = null;

    if (typeof supabaseAdmin.rpc === 'function') {
      const { data, error } = await supabaseAdmin.rpc('prune_old_file_versions', {
        p_file_id: fileId,
        p_keep_count: keepCount
      });

      if (!error) {
        paths = (data || [])
          .map((row) => (typeof row === 'string' ? row : row?.storage_path))
          .filter(Boolean);
      } else if (!isRpcUnavailableError(error)) {
        throw error;
      }
    }

    if (paths === null) {
      paths = await pruneOldVersionsViaTables(supabaseAdmin, fileId, keepCount);
    }

    if (paths.length > 0) {
      await storage.deleteObjects(paths);
    }

    return { deletedPaths: paths };
  }

  /**
   * Lists up to MAX_VERSIONS_KEPT latest versions for a tenant-scoped file.
   */
  async function listVersions(tenantId, fileId) {
    const supabaseAdmin = resolveClient(supabaseAdminProvider);

    const { data: file, error: fileError } = await supabaseAdmin
      .from('files')
      .select(
        'id, tenant_id, name, extension, mime_type, current_version_id, current_version_number, created_by, ai_tags, ai_summary, created_at, updated_at'
      )
      .eq('id', fileId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (fileError) throw fileError;
    if (!file) {
      throw new AppError(404, 'File not found.', 'FILE_NOT_FOUND');
    }

    const { data: versionRows, error: versionsError } = await supabaseAdmin
      .from('file_versions')
      .select(
        'id, file_id, tenant_id, blob_id, version_number, size_bytes, sha256_hash, uploaded_by, uploaded_by_email, restored_from_version, created_at'
      )
      .eq('file_id', fileId)
      .eq('tenant_id', tenantId)
      .order('version_number', { ascending: false })
      .limit(SYSTEM_CONFIG.MAX_VERSIONS_KEPT);

    if (versionsError) throw versionsError;

    const sortedRows = [...(versionRows || [])]
      .sort((a, b) => Number(b.version_number) - Number(a.version_number))
      .slice(0, SYSTEM_CONFIG.MAX_VERSIONS_KEPT);

    return {
      file: formatFile(file),
      versions: sortedRows.map((row) => formatVersion(row, file.current_version_id))
    };
  }

  /**
   * Restores a previous file version by creating a new active version pointing
   * to the target version's blob, pruning beyond MAX_VERSIONS_KEPT, and logging activity.
   */
  async function restoreVersion({ tenantId, fileId, versionId, actorId, actorEmail }) {
    if (typeof versionId !== 'string' || !versionId.trim()) {
      throw new AppError(400, 'versionId is required.', 'VERSION_ID_REQUIRED');
    }

    const normalizedVersionId = versionId.trim();
    const supabaseAdmin = resolveClient(supabaseAdminProvider);

    const { data: file, error: fileError } = await supabaseAdmin
      .from('files')
      .select(
        'id, tenant_id, name, extension, mime_type, current_version_id, current_version_number, created_by, ai_tags, ai_summary, created_at, updated_at'
      )
      .eq('id', fileId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (fileError) throw fileError;
    if (!file) {
      throw new AppError(404, 'File not found.', 'FILE_NOT_FOUND');
    }

    const { data: targetVersion, error: versionError } = await supabaseAdmin
      .from('file_versions')
      .select(
        'id, file_id, tenant_id, blob_id, version_number, size_bytes, sha256_hash, uploaded_by, uploaded_by_email, restored_from_version, created_at'
      )
      .eq('id', normalizedVersionId)
      .eq('file_id', fileId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (versionError) {
      if (versionError.code === '22P02') {
        throw new AppError(400, 'Invalid version ID format.', 'INVALID_VERSION_ID');
      }
      throw versionError;
    }
    if (!targetVersion) {
      throw new AppError(404, 'File version not found.', 'VERSION_NOT_FOUND');
    }

    const { data: blob, error: blobError } = await supabaseAdmin
      .from('storage_blobs')
      .select('id, tenant_id, storage_path, ref_count')
      .eq('id', targetVersion.blob_id)
      .maybeSingle();

    if (blobError) throw blobError;
    if (
      !blob ||
      (blob.tenant_id && blob.tenant_id !== tenantId) ||
      Number(blob.ref_count ?? 0) <= 0
    ) {
      throw new AppError(410, 'Target file version is no longer available.', 'VERSION_UNAVAILABLE');
    }

    // Increment ref_count BEFORE creating/pruning so the target blob is never deleted
    const previousRefCount = Number(blob.ref_count);
    const { error: refUpdateError } = await supabaseAdmin
      .from('storage_blobs')
      .update({ ref_count: previousRefCount + 1 })
      .eq('id', blob.id);

    if (refUpdateError) throw refUpdateError;

    const newVersionNumber = Number(file.current_version_number ?? 0) + 1;
    let newVersion;

    try {
      const { data: insertedVersion, error: insertVersionError } = await supabaseAdmin
        .from('file_versions')
        .insert({
          file_id: fileId,
          tenant_id: tenantId,
          blob_id: targetVersion.blob_id,
          version_number: newVersionNumber,
          size_bytes: targetVersion.size_bytes,
          sha256_hash: targetVersion.sha256_hash,
          uploaded_by: actorId,
          uploaded_by_email: actorEmail || 'unknown',
          restored_from_version: targetVersion.version_number
        })
        .select()
        .single();

      if (insertVersionError) throw insertVersionError;
      newVersion = insertedVersion;
    } catch (err) {
      await supabaseAdmin
        .from('storage_blobs')
        .update({ ref_count: previousRefCount })
        .eq('id', blob.id);
      throw err;
    }

    const { data: updatedFile, error: updateFileError } = await supabaseAdmin
      .from('files')
      .update({
        current_version_id: newVersion.id,
        current_version_number: newVersion.version_number,
        updated_at: new Date().toISOString()
      })
      .eq('id', fileId)
      .eq('tenant_id', tenantId)
      .select()
      .single();

    if (updateFileError) throw updateFileError;

    await pruneOldVersions(fileId, SYSTEM_CONFIG.MAX_VERSIONS_KEPT);

    const usage = await tenants.getTenantUsage(tenantId);

    const { error: snapshotError } = await supabaseAdmin.from('usage_snapshots').insert({
      tenant_id: tenantId,
      used_bytes: usage.usedBytes,
      file_count: usage.fileCount
    });
    if (snapshotError) throw snapshotError;

    await activity.logActivity({
      tenantId,
      fileId,
      fileName: file.name,
      action: 'restore',
      actorId,
      actorEmail: actorEmail || 'unknown',
      metadata: {
        restoredFromVersion: Number(targetVersion.version_number),
        newVersionNumber: Number(newVersion.version_number)
      }
    });

    return {
      file: formatFile(updatedFile),
      restoredVersion: formatVersion(newVersion, newVersion.id),
      usage
    };
  }

  return {
    pruneOldVersions,
    listVersions,
    restoreVersion
  };
}

export const versionService = createVersionService();
export default versionService;
