import { getSupabaseAdmin } from '../config/supabase.js';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';
import { computeSha256 } from '../utils/hash.js';
import { validateUploadedFile } from '../utils/fileValidation.js';
import { storageService } from './storageService.js';
import { activityService } from './activityService.js';
import { tenantService } from './tenantService.js';

const PREVIEWABLE_EXTENSIONS = new Set(['pdf', 'png', 'jpg', 'jpeg']);

function resolveClient(provider) {
  return typeof provider === 'function' ? provider() : provider;
}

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

function throwMappedRpcError(error) {
  const msg = String(error?.message || '').toLowerCase();
  if (msg.includes('file') && msg.includes('not found')) {
    throw new AppError(404, 'File not found.', 'FILE_NOT_FOUND');
  }
  if (msg.includes('tenant not found')) {
    throw new AppError(404, 'Tenant not found.', 'TENANT_NOT_FOUND');
  }
  throw error;
}

function buildQuotaExceededError({ usedBytes, quotaBytes, incomingBytes, remainingBytes, excessBytes }) {
  return new AppError(
    413,
    `Storage quota exceeded: using ${usedBytes} of ${quotaBytes} bytes (${remainingBytes} remaining), cannot upload ${incomingBytes} bytes (over by ${excessBytes} bytes).`,
    'QUOTA_EXCEEDED',
    {
      usedBytes,
      quotaBytes,
      incomingBytes,
      remainingBytes,
      excessBytes
    }
  );
}

function formatVersion(versionRow) {
  return {
    id: versionRow.id,
    fileId: versionRow.file_id,
    tenantId: versionRow.tenant_id,
    blobId: versionRow.blob_id,
    versionNumber: Number(versionRow.version_number),
    sizeBytes: Number(versionRow.size_bytes ?? 0),
    sha256Hash: versionRow.sha256_hash,
    uploadedBy: versionRow.uploaded_by,
    uploadedByEmail: versionRow.uploaded_by_email,
    restoredFromVersion: versionRow.restored_from_version ?? null,
    createdAt: versionRow.created_at
  };
}

function formatFile(fileRow, currentVersion = null, versionCount = undefined) {
  const formatted = {
    id: fileRow.id,
    tenantId: fileRow.tenant_id,
    name: fileRow.name,
    extension: fileRow.extension,
    mimeType: fileRow.mime_type,
    currentVersionId: fileRow.current_version_id ?? null,
    currentVersionNumber: Number(fileRow.current_version_number ?? 1),
    sizeBytes: currentVersion ? Number(currentVersion.size_bytes ?? 0) : 0,
    sha256Hash: currentVersion?.sha256_hash ?? null,
    uploadedByEmail: currentVersion?.uploaded_by_email ?? null,
    createdBy: fileRow.created_by,
    aiTags: Array.isArray(fileRow.ai_tags) ? fileRow.ai_tags : [],
    aiSummary: fileRow.ai_summary ?? null,
    createdAt: fileRow.created_at,
    updatedAt: fileRow.updated_at
  };

  if (versionCount !== undefined) {
    formatted.versionCount = versionCount;
  }
  if (currentVersion) {
    formatted.currentVersion = formatVersion(currentVersion);
  }

  return formatted;
}

/**
 * Factory for core file vault operations (upload, dedup, quota enforcement,
 * listing, signed download/preview URLs, and deletion with storage cleanup).
 */
export function createFileService({
  supabaseAdminProvider = getSupabaseAdmin,
  storage = storageService,
  activity = activityService,
  tenants = tenantService,
  pruneVersions
} = {}) {
  const tenantLocks = new Map();

  /**
   * Serializes mutating operations per tenant so concurrent uploads/deletes
   * cannot race past the 15 MB quota or collide on version_number.
   */
  function withTenantLock(tenantId, fn) {
    const previous = tenantLocks.get(tenantId) || Promise.resolve();
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => gate);
    tenantLocks.set(tenantId, chained);

    return previous.then(async () => {
      try {
        return await fn();
      } finally {
        release();
        if (tenantLocks.get(tenantId) === chained) {
          tenantLocks.delete(tenantId);
        }
      }
    });
  }

  async function checkQuotaForBlob(supabaseAdmin, { tenantId, sha256Hash, incomingBytes }) {
    if (typeof supabaseAdmin.rpc === 'function') {
      const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
        'check_tenant_quota_for_blob',
        {
          p_tenant_id: tenantId,
          p_sha256_hash: sha256Hash,
          p_incoming_bytes: incomingBytes
        }
      );

      if (!rpcError) {
        const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
        if (row) {
          return {
            allowed: Boolean(row.allowed),
            deduplicated: Boolean(row.deduplicated),
            usedBytes: Number(row.used_bytes ?? 0),
            quotaBytes: Number(row.quota_bytes ?? SYSTEM_CONFIG.TENANT_QUOTA_BYTES),
            remainingBytes: Number(row.remaining_bytes ?? 0),
            excessBytes: Number(row.excess_bytes ?? 0)
          };
        }
      } else if (!isRpcUnavailableError(rpcError)) {
        throwMappedRpcError(rpcError);
      }
    }

    // Table-level fallback for unit tests using simple table mocks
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
      .select('id, sha256_hash, size_bytes, ref_count')
      .eq('tenant_id', tenantId);

    if (blobsError) throw blobsError;

    const activeBlobs = (blobs || []).filter(
      (b) => b.ref_count === undefined || b.ref_count === null || Number(b.ref_count) > 0
    );
    const usedBytes = activeBlobs.reduce((sum, b) => sum + Number(b.size_bytes ?? 0), 0);
    const quotaBytes = Number(tenantRow.quota_bytes ?? SYSTEM_CONFIG.TENANT_QUOTA_BYTES);
    const deduplicated = activeBlobs.some((b) => b.sha256_hash === sha256Hash);
    const remainingBytes = Math.max(0, quotaBytes - usedBytes);
    const allowed = deduplicated || usedBytes + incomingBytes <= quotaBytes;
    const excessBytes = allowed ? 0 : usedBytes + incomingBytes - quotaBytes;

    return {
      allowed,
      deduplicated,
      usedBytes,
      quotaBytes,
      remainingBytes,
      excessBytes
    };
  }

  async function pruneVersionsWithRpcOrFallback(fileId, keepCount = SYSTEM_CONFIG.MAX_VERSIONS_KEPT) {
    const supabaseAdmin = resolveClient(supabaseAdminProvider);

    if (typeof supabaseAdmin.rpc === 'function') {
      const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
        'prune_old_file_versions',
        {
          p_file_id: fileId,
          p_keep_count: keepCount
        }
      );

      if (!rpcError) {
        const deletedPaths = (rpcData || [])
          .map((row) => (typeof row === 'string' ? row : row?.storage_path))
          .filter(Boolean);

        if (deletedPaths.length > 0) {
          await storage.deleteObjects(deletedPaths);
        }
        return { deletedStoragePaths: deletedPaths };
      }

      if (!isRpcUnavailableError(rpcError)) {
        throwMappedRpcError(rpcError);
      }
    }

    // Table-level fallback for unit tests using simple table mocks
    const { data: versions, error: versionsError } = await supabaseAdmin
      .from('file_versions')
      .select('id, blob_id, version_number')
      .eq('file_id', fileId)
      .order('version_number', { ascending: false });

    if (versionsError) throw versionsError;

    const sorted = [...(versions || [])].sort(
      (a, b) => Number(b.version_number) - Number(a.version_number)
    );
    const obsolete = sorted.slice(keepCount);
    if (obsolete.length === 0) {
      return { deletedStoragePaths: [] };
    }

    const obsoleteIds = obsolete.map((v) => v.id);
    const { error: deleteVersionsError } = await supabaseAdmin
      .from('file_versions')
      .delete()
      .in('id', obsoleteIds);

    if (deleteVersionsError) throw deleteVersionsError;

    const decrementsByBlob = new Map();
    for (const v of obsolete) {
      decrementsByBlob.set(v.blob_id, (decrementsByBlob.get(v.blob_id) || 0) + 1);
    }

    const deletedPaths = [];
    for (const [blobId, decCount] of decrementsByBlob.entries()) {
      const { data: blobRow, error: blobFetchError } = await supabaseAdmin
        .from('storage_blobs')
        .select('id, ref_count, storage_path')
        .eq('id', blobId)
        .maybeSingle();

      if (blobFetchError) throw blobFetchError;
      if (!blobRow) continue;

      const nextRefCount = Math.max(0, Number(blobRow.ref_count ?? 1) - decCount);
      if (nextRefCount <= 0) {
        const { error: blobDeleteError } = await supabaseAdmin
          .from('storage_blobs')
          .delete()
          .eq('id', blobId);
        if (blobDeleteError) throw blobDeleteError;
        if (blobRow.storage_path) {
          deletedPaths.push(blobRow.storage_path);
        }
      } else {
        const { error: blobUpdateError } = await supabaseAdmin
          .from('storage_blobs')
          .update({ ref_count: nextRefCount })
          .eq('id', blobId);
        if (blobUpdateError) throw blobUpdateError;
      }
    }

    if (deletedPaths.length > 0) {
      await storage.deleteObjects(deletedPaths);
    }

    return { deletedStoragePaths: deletedPaths };
  }

  async function runPruneVersions(fileId, keepCount = SYSTEM_CONFIG.MAX_VERSIONS_KEPT) {
    if (typeof pruneVersions === 'function') {
      return pruneVersions(fileId, keepCount);
    }

    try {
      const mod = await import('./versionService.js');
      if (typeof mod.createVersionService === 'function') {
        const svc = mod.createVersionService({
          supabaseAdminProvider,
          storage,
          activity,
          tenants
        });
        return await svc.pruneOldVersions(fileId, keepCount);
      }
      const svc = mod.versionService || mod.default;
      if (svc && typeof svc.pruneOldVersions === 'function') {
        return await svc.pruneOldVersions(fileId, keepCount);
      }
    } catch (err) {
      if (err?.code !== 'ERR_MODULE_NOT_FOUND') {
        throw err;
      }
    }

    return pruneVersionsWithRpcOrFallback(fileId, keepCount);
  }

  async function rollbackUploadState(supabaseAdmin, state) {
    try {
      if (state.createdNewVersionId) {
        await supabaseAdmin.from('file_versions').delete().eq('id', state.createdNewVersionId);
      }
      if (state.createdNewFileId) {
        await supabaseAdmin.from('files').delete().eq('id', state.createdNewFileId);
      }
      if (state.createdNewBlobId) {
        await supabaseAdmin.from('storage_blobs').delete().eq('id', state.createdNewBlobId);
      } else if (state.updatedBlobId && state.previousBlobRefCount !== null) {
        await supabaseAdmin
          .from('storage_blobs')
          .update({ ref_count: state.previousBlobRefCount })
          .eq('id', state.updatedBlobId);
      }
    } catch {
      // Best-effort DB rollback; storage cleanup still runs below.
    }

    if (state.uploadedNewObject && state.storagePath) {
      try {
        await storage.deleteObjects([state.storagePath]);
      } catch {
        // Best-effort storage cleanup on rollback.
      }
    }
  }

  async function getFileCurrentBlob(supabaseAdmin, tenantId, fileId) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }
    if (!fileId) {
      throw new AppError(400, 'File ID is required.', 'INVALID_FILE_ID');
    }

    const { data: fileRow, error: fileError } = await supabaseAdmin
      .from('files')
      .select('*')
      .eq('id', fileId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (fileError) throw fileError;
    if (!fileRow) {
      throw new AppError(404, 'File not found.', 'FILE_NOT_FOUND');
    }

    if (!fileRow.current_version_id) {
      throw new AppError(404, 'File has no active version.', 'FILE_NOT_FOUND');
    }

    const { data: versionRow, error: versionError } = await supabaseAdmin
      .from('file_versions')
      .select('id, file_id, blob_id, version_number, size_bytes, sha256_hash')
      .eq('id', fileRow.current_version_id)
      .eq('file_id', fileRow.id)
      .maybeSingle();

    if (versionError) throw versionError;
    if (!versionRow) {
      throw new AppError(404, 'File version not found.', 'FILE_NOT_FOUND');
    }

    const { data: blobRow, error: blobError } = await supabaseAdmin
      .from('storage_blobs')
      .select('id, storage_path, size_bytes, mime_type')
      .eq('id', versionRow.blob_id)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (blobError) throw blobError;
    if (!blobRow?.storage_path) {
      throw new AppError(404, 'File content not found in storage.', 'FILE_NOT_FOUND');
    }

    return { fileRow, versionRow, blobRow };
  }

  async function uploadFile({ tenantId, userId, userEmail, file }) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }
    if (!userId) {
      throw new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED');
    }

    const { fileName, extension, mimeType, sizeBytes } = validateUploadedFile(file);
    const sha256Hash = computeSha256(file.buffer);
    const safeEmail = typeof userEmail === 'string' && userEmail.trim() ? userEmail.trim() : 'unknown';

    return withTenantLock(tenantId, async () => {
      const supabaseAdmin = resolveClient(supabaseAdminProvider);

      const quotaCheck = await checkQuotaForBlob(supabaseAdmin, {
        tenantId,
        sha256Hash,
        incomingBytes: sizeBytes
      });

      if (!quotaCheck.allowed) {
        throw buildQuotaExceededError({
          usedBytes: quotaCheck.usedBytes,
          quotaBytes: quotaCheck.quotaBytes,
          incomingBytes: sizeBytes,
          remainingBytes: quotaCheck.remainingBytes,
          excessBytes: quotaCheck.excessBytes
        });
      }

      const deduplicated = quotaCheck.deduplicated;
      const storagePath = storage.buildObjectPath(tenantId, sha256Hash, extension);

      const rollbackState = {
        uploadedNewObject: false,
        storagePath,
        createdNewBlobId: null,
        updatedBlobId: null,
        previousBlobRefCount: null,
        createdNewFileId: null,
        createdNewVersionId: null
      };

      if (!deduplicated) {
        await storage.uploadBuffer({
          storagePath,
          buffer: file.buffer,
          contentType: mimeType
        });
        rollbackState.uploadedNewObject = true;
      }

      let fileRow;
      let versionRow;

      try {
        // 1. Upsert or increment storage_blobs
        const { data: existingBlob, error: existingBlobError } = await supabaseAdmin
          .from('storage_blobs')
          .select('id, ref_count, storage_path')
          .eq('tenant_id', tenantId)
          .eq('sha256_hash', sha256Hash)
          .maybeSingle();

        if (existingBlobError) throw existingBlobError;

        let blobRow;
        if (existingBlob) {
          const prevRef = Number(existingBlob.ref_count ?? 0);
          rollbackState.updatedBlobId = existingBlob.id;
          rollbackState.previousBlobRefCount = prevRef;

          const { data: updatedBlob, error: updateBlobError } = await supabaseAdmin
            .from('storage_blobs')
            .update({
              ref_count: prevRef + 1,
              mime_type: mimeType,
              size_bytes: sizeBytes
            })
            .eq('id', existingBlob.id)
            .select()
            .single();

          if (updateBlobError) throw updateBlobError;
          blobRow = updatedBlob;
        } else {
          const { data: insertedBlob, error: insertBlobError } = await supabaseAdmin
            .from('storage_blobs')
            .insert({
              tenant_id: tenantId,
              sha256_hash: sha256Hash,
              storage_path: storagePath,
              size_bytes: sizeBytes,
              mime_type: mimeType,
              ref_count: 1
            })
            .select()
            .single();

          if (insertBlobError) throw insertBlobError;
          blobRow = insertedBlob;
          rollbackState.createdNewBlobId = blobRow.id;
        }

        // 2. Re-verify post-insert quota against concurrent processes
        if (!deduplicated) {
          const postInsertUsage = await tenants.getTenantUsage(tenantId);
          if (postInsertUsage.usedBytes > postInsertUsage.quotaBytes) {
            const excessBytes = postInsertUsage.usedBytes - postInsertUsage.quotaBytes;
            const preUsedBytes = Math.max(0, postInsertUsage.usedBytes - sizeBytes);
            const remainingBytes = Math.max(0, postInsertUsage.quotaBytes - preUsedBytes);
            throw buildQuotaExceededError({
              usedBytes: preUsedBytes,
              quotaBytes: postInsertUsage.quotaBytes,
              incomingBytes: sizeBytes,
              remainingBytes,
              excessBytes
            });
          }
        }

        // 3. Lookup or create logical file row
        const { data: existingFile, error: existingFileError } = await supabaseAdmin
          .from('files')
          .select('*')
          .eq('tenant_id', tenantId)
          .eq('name', fileName)
          .maybeSingle();

        if (existingFileError) throw existingFileError;

        let nextVersion = 1;
        if (existingFile) {
          nextVersion = Number(existingFile.current_version_number ?? 0) + 1;
          fileRow = existingFile;
        } else {
          const { data: insertedFile, error: insertFileError } = await supabaseAdmin
            .from('files')
            .insert({
              tenant_id: tenantId,
              name: fileName,
              extension,
              mime_type: mimeType,
              current_version_number: 1,
              created_by: userId
            })
            .select()
            .single();

          if (insertFileError) throw insertFileError;
          fileRow = insertedFile;
          rollbackState.createdNewFileId = fileRow.id;
        }

        // 4. Insert file_versions row
        const { data: insertedVersion, error: insertVersionError } = await supabaseAdmin
          .from('file_versions')
          .insert({
            file_id: fileRow.id,
            tenant_id: tenantId,
            blob_id: blobRow.id,
            version_number: nextVersion,
            size_bytes: sizeBytes,
            sha256_hash: sha256Hash,
            uploaded_by: userId,
            uploaded_by_email: safeEmail
          })
          .select()
          .single();

        if (insertVersionError) throw insertVersionError;
        versionRow = insertedVersion;
        rollbackState.createdNewVersionId = versionRow.id;

        // 5. Point files row to the newly created active version
        const { data: updatedFile, error: updateFileError } = await supabaseAdmin
          .from('files')
          .update({
            current_version_id: versionRow.id,
            current_version_number: nextVersion,
            mime_type: mimeType,
            extension,
            updated_at: new Date().toISOString()
          })
          .eq('id', fileRow.id)
          .eq('tenant_id', tenantId)
          .select()
          .single();

        if (updateFileError) throw updateFileError;
        fileRow = updatedFile;
      } catch (err) {
        await rollbackUploadState(supabaseAdmin, rollbackState);
        throw err;
      }

      // 6. Prune versions beyond MAX_VERSIONS_KEPT (3)
      await runPruneVersions(fileRow.id, SYSTEM_CONFIG.MAX_VERSIONS_KEPT);

      // 7. Record updated usage snapshot and audit log
      const usage = await tenants.getTenantUsage(tenantId);

      const { error: snapshotError } = await supabaseAdmin.from('usage_snapshots').insert({
        tenant_id: tenantId,
        used_bytes: usage.usedBytes,
        file_count: usage.fileCount
      });
      if (snapshotError) throw snapshotError;

      await activity.logActivity({
        tenantId,
        fileId: fileRow.id,
        fileName,
        action: 'upload',
        actorId: userId,
        actorEmail: safeEmail,
        metadata: {
          versionNumber: Number(versionRow.version_number),
          sizeBytes,
          deduplicated,
          sha256Hash
        }
      });

      return {
        file: formatFile(fileRow, versionRow),
        version: formatVersion(versionRow),
        deduplicated,
        usage
      };
    });
  }

  async function listFiles(tenantId) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }

    const supabaseAdmin = resolveClient(supabaseAdminProvider);
    const { data: fileRows, error: filesError } = await supabaseAdmin
      .from('files')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('updated_at', { ascending: false });

    if (filesError) throw filesError;

    const filesList = fileRows || [];
    if (filesList.length === 0) {
      return { files: [] };
    }

    const fileIds = filesList.map((f) => f.id);
    const { data: versionRows, error: versionsError } = await supabaseAdmin
      .from('file_versions')
      .select('*')
      .in('file_id', fileIds)
      .order('version_number', { ascending: false });

    if (versionsError) throw versionsError;

    const versionsById = new Map();
    const versionsByFileId = new Map();
    for (const v of versionRows || []) {
      versionsById.set(v.id, v);
      const list = versionsByFileId.get(v.file_id) || [];
      list.push(v);
      versionsByFileId.set(v.file_id, list);
    }

    const files = filesList.map((fileRow) => {
      const fileVersions = versionsByFileId.get(fileRow.id) || [];
      const currentVersion =
        versionsById.get(fileRow.current_version_id) || fileVersions[0] || null;
      return formatFile(fileRow, currentVersion, fileVersions.length);
    });

    return { files };
  }

  async function getDownloadUrl({ tenantId, fileId, userId = null, userEmail }) {
    const supabaseAdmin = resolveClient(supabaseAdminProvider);
    const { fileRow, blobRow } = await getFileCurrentBlob(supabaseAdmin, tenantId, fileId);

    const { signedUrl, expiresInSeconds } = await storage.createSignedDownloadUrl(
      blobRow.storage_path,
      { downloadFileName: fileRow.name }
    );

    await activity.logActivity({
      tenantId,
      fileId: fileRow.id,
      fileName: fileRow.name,
      action: 'download',
      actorId: userId,
      actorEmail: userEmail || 'unknown',
      metadata: {
        versionNumber: Number(fileRow.current_version_number ?? 1)
      }
    });

    return {
      downloadUrl: signedUrl,
      fileName: fileRow.name,
      expiresInSeconds
    };
  }

  async function getPreviewUrl({ tenantId, fileId }) {
    const supabaseAdmin = resolveClient(supabaseAdminProvider);
    const { fileRow, blobRow } = await getFileCurrentBlob(supabaseAdmin, tenantId, fileId);

    const ext = String(fileRow.extension || '').toLowerCase();
    if (!PREVIEWABLE_EXTENSIONS.has(ext)) {
      throw new AppError(
        400,
        'Inline preview is only supported for PDF, PNG, and JPG files.',
        'PREVIEW_UNSUPPORTED'
      );
    }

    const { signedUrl, expiresInSeconds } = await storage.createSignedPreviewUrl(
      blobRow.storage_path
    );

    return {
      previewUrl: signedUrl,
      mimeType: fileRow.mime_type,
      fileName: fileRow.name,
      expiresInSeconds
    };
  }

  async function deleteFile({ tenantId, fileId, userId = null, userEmail }) {
    if (!tenantId) {
      throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
    }
    if (!fileId) {
      throw new AppError(400, 'File ID is required.', 'INVALID_FILE_ID');
    }

    return withTenantLock(tenantId, async () => {
      const supabaseAdmin = resolveClient(supabaseAdminProvider);

      const { data: fileRow, error: fileError } = await supabaseAdmin
        .from('files')
        .select('id, tenant_id, name')
        .eq('id', fileId)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (fileError) throw fileError;
      if (!fileRow) {
        throw new AppError(404, 'File not found.', 'FILE_NOT_FOUND');
      }

      let deletedFileName = fileRow.name;
      let freedBytes = 0;
      let deletedStoragePaths = [];
      let usedRpc = false;

      if (typeof supabaseAdmin.rpc === 'function') {
        const { data: rpcData, error: rpcError } = await supabaseAdmin.rpc(
          'delete_file_and_reclaim',
          {
            p_tenant_id: tenantId,
            p_file_id: fileId
          }
        );

        if (!rpcError) {
          usedRpc = true;
          const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
          if (row) {
            deletedFileName = row.deleted_file_name || deletedFileName;
            freedBytes = Number(row.freed_bytes ?? 0);
            deletedStoragePaths = Array.isArray(row.deleted_storage_paths)
              ? row.deleted_storage_paths
              : [];
          }
        } else if (!isRpcUnavailableError(rpcError)) {
          throwMappedRpcError(rpcError);
        }
      }

      if (!usedRpc) {
        // Table-level fallback for unit tests using simple table mocks
        const { data: versions, error: versionsError } = await supabaseAdmin
          .from('file_versions')
          .select('id, blob_id')
          .eq('file_id', fileId);

        if (versionsError) throw versionsError;

        const decrementsByBlob = new Map();
        for (const v of versions || []) {
          decrementsByBlob.set(v.blob_id, (decrementsByBlob.get(v.blob_id) || 0) + 1);
        }

        await supabaseAdmin
          .from('files')
          .update({ current_version_id: null })
          .eq('id', fileId)
          .eq('tenant_id', tenantId);

        await supabaseAdmin.from('file_versions').delete().eq('file_id', fileId);

        const { error: deleteFileError } = await supabaseAdmin
          .from('files')
          .delete()
          .eq('id', fileId)
          .eq('tenant_id', tenantId);

        if (deleteFileError) throw deleteFileError;

        for (const [blobId, decCount] of decrementsByBlob.entries()) {
          const { data: blobRow, error: blobFetchError } = await supabaseAdmin
            .from('storage_blobs')
            .select('id, ref_count, size_bytes, storage_path')
            .eq('id', blobId)
            .maybeSingle();

          if (blobFetchError) throw blobFetchError;
          if (!blobRow) continue;

          const nextRefCount = Math.max(0, Number(blobRow.ref_count ?? 1) - decCount);
          if (nextRefCount <= 0) {
            const { error: blobDeleteError } = await supabaseAdmin
              .from('storage_blobs')
              .delete()
              .eq('id', blobId);
            if (blobDeleteError) throw blobDeleteError;

            freedBytes += Number(blobRow.size_bytes ?? 0);
            if (blobRow.storage_path) {
              deletedStoragePaths.push(blobRow.storage_path);
            }
          } else {
            const { error: blobUpdateError } = await supabaseAdmin
              .from('storage_blobs')
              .update({ ref_count: nextRefCount })
              .eq('id', blobId);
            if (blobUpdateError) throw blobUpdateError;
          }
        }

        const fallbackUsage = await tenants.getTenantUsage(tenantId);
        await supabaseAdmin.from('usage_snapshots').insert({
          tenant_id: tenantId,
          used_bytes: fallbackUsage.usedBytes,
          file_count: fallbackUsage.fileCount
        });
      }

      if (deletedStoragePaths.length > 0) {
        await storage.deleteObjects(deletedStoragePaths);
      }

      await activity.logActivity({
        tenantId,
        fileId: null,
        fileName: deletedFileName,
        action: 'delete',
        actorId: userId,
        actorEmail: userEmail || 'unknown',
        metadata: {
          deletedFileId: fileId,
          freedBytes
        }
      });

      const usage = await tenants.getTenantUsage(tenantId);

      return {
        deletedFileId: fileId,
        freedBytes,
        usage
      };
    });
  }

  return {
    uploadFile,
    listFiles,
    getDownloadUrl,
    getPreviewUrl,
    deleteFile
  };
}

export const fileService = createFileService();
export default fileService;
