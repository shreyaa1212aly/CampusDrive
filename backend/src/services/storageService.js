import { env } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';

/**
 * Builds a deterministic, tenant-scoped, content-addressed object path inside
 * the private Supabase Storage bucket (e.g. "<tenantId>/blobs/<sha256>.pdf").
 * Starting with <tenantId>/ aligns with storage.objects RLS folder policies.
 */
export function buildObjectPath(tenantId, sha256Hash, extension) {
  if (!tenantId || typeof tenantId !== 'string') {
    throw new AppError(400, 'tenantId is required to build a storage path.', 'INVALID_STORAGE_PATH');
  }
  if (!sha256Hash || typeof sha256Hash !== 'string') {
    throw new AppError(400, 'sha256Hash is required to build a storage path.', 'INVALID_STORAGE_PATH');
  }

  const cleanExt = typeof extension === 'string'
    ? extension.trim().replace(/^\.+/, '').toLowerCase()
    : '';

  return cleanExt
    ? `${tenantId}/blobs/${sha256Hash}.${cleanExt}`
    : `${tenantId}/blobs/${sha256Hash}`;
}

/**
 * Factory for creating a stateless Supabase Storage service wrapper.
 * Accepting a provider allows unit tests to inject a mock Supabase client.
 */
export function createStorageService(
  supabaseAdminProvider = getSupabaseAdmin,
  bucketName = env.storageBucket
) {
  function getBucket() {
    const client =
      typeof supabaseAdminProvider === 'function'
        ? supabaseAdminProvider()
        : supabaseAdminProvider;

    if (!client?.storage?.from) {
      throw new AppError(500, 'Supabase Storage client is not configured.', 'STORAGE_NOT_CONFIGURED');
    }

    return client.storage.from(bucketName);
  }

  function resolveTtl(expiresInSeconds) {
    return Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
      ? expiresInSeconds
      : SYSTEM_CONFIG.SIGNED_URL_TTL_SECONDS;
  }

  /**
   * Uploads an in-memory file buffer to the private Storage bucket.
   * Uses upsert: true because object paths are content-addressed by SHA-256.
   */
  async function uploadBuffer({ storagePath, buffer, contentType }) {
    if (!storagePath || !Buffer.isBuffer(buffer)) {
      throw new AppError(400, 'Valid storagePath and buffer are required for upload.', 'INVALID_UPLOAD_INPUT');
    }

    const { data, error } = await getBucket().upload(storagePath, buffer, {
      contentType: contentType || 'application/octet-stream',
      upsert: true
    });

    if (error) {
      throw new AppError(
        502,
        `Failed to upload object to storage: ${error.message}`,
        'STORAGE_UPLOAD_FAILED'
      );
    }

    return {
      storagePath: data?.path || storagePath
    };
  }

  /**
   * Generates a short-lived signed URL with Content-Disposition attachment
   * so browsers download the file using its logical filename.
   */
  async function createSignedDownloadUrl(
    storagePath,
    { downloadFileName, expiresInSeconds } = {}
  ) {
    if (!storagePath) {
      throw new AppError(400, 'storagePath is required to create a download URL.', 'INVALID_STORAGE_PATH');
    }

    const ttl = resolveTtl(expiresInSeconds);
    const options = downloadFileName ? { download: downloadFileName } : { download: true };

    const { data, error } = await getBucket().createSignedUrl(storagePath, ttl, options);

    if (error || !data?.signedUrl) {
      throw new AppError(
        502,
        `Failed to create signed download URL: ${error?.message || 'missing signedUrl'}`,
        'STORAGE_SIGNED_URL_FAILED'
      );
    }

    return {
      signedUrl: data.signedUrl,
      expiresInSeconds: ttl
    };
  }

  /**
   * Generates a short-lived signed URL without forced attachment download
   * so PDFs and images can be previewed inline in the browser.
   */
  async function createSignedPreviewUrl(storagePath, { expiresInSeconds } = {}) {
    if (!storagePath) {
      throw new AppError(400, 'storagePath is required to create a preview URL.', 'INVALID_STORAGE_PATH');
    }

    const ttl = resolveTtl(expiresInSeconds);
    const { data, error } = await getBucket().createSignedUrl(storagePath, ttl);

    if (error || !data?.signedUrl) {
      throw new AppError(
        502,
        `Failed to create signed preview URL: ${error?.message || 'missing signedUrl'}`,
        'STORAGE_SIGNED_URL_FAILED'
      );
    }

    return {
      signedUrl: data.signedUrl,
      expiresInSeconds: ttl
    };
  }

  /**
   * Deletes unreferenced storage objects safely (no-op on empty arrays).
   */
  async function deleteObjects(storagePaths = []) {
    if (!Array.isArray(storagePaths) || storagePaths.length === 0) {
      return { deletedPaths: [] };
    }

    const validPaths = storagePaths.filter(
      (path) => typeof path === 'string' && path.trim().length > 0
    );

    if (validPaths.length === 0) {
      return { deletedPaths: [] };
    }

    const { data, error } = await getBucket().remove(validPaths);

    if (error) {
      throw new AppError(
        502,
        `Failed to delete objects from storage: ${error.message}`,
        'STORAGE_DELETE_FAILED'
      );
    }

    return {
      deletedPaths: Array.isArray(data) && data.length > 0
        ? data.map((item) => item.name).filter(Boolean)
        : validPaths
    };
  }

  return {
    buildObjectPath,
    uploadBuffer,
    createSignedDownloadUrl,
    createSignedPreviewUrl,
    deleteObjects
  };
}

export const storageService = createStorageService();
export default storageService;
