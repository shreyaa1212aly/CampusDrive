/**
 * CENTRALIZED SYSTEM CONFIGURATION (Single Source of Truth)
 * ---------------------------------------------------------
 * Cloud Hackathon 2026 — Problem 3: CampusDrive
 *
 * Every system parameter required by the specification lives in this single file
 * so it is easy to inspect, explain during viva, and update in one place.
 */

export const SYSTEM_CONFIG = Object.freeze({
  // Hackathon problem identifier returned by GET /health
  PROBLEM_NUMBER: 3,

  // Storage quota per tenant (club or department): 15 MB
  TENANT_QUOTA_MB: 15,
  TENANT_QUOTA_BYTES: 15 * 1024 * 1024, // 15,728,640 bytes

  // Public share-link expiry window: 10 minutes
  SHARE_EXPIRY_MINUTES: 10,
  SHARE_EXPIRY_SECONDS: 10 * 60, // 600 seconds
  SHARE_EXPIRY_MS: 10 * 60 * 1000, // 600,000 ms

  // Maximum file versions retained per file (older versions auto-deleted)
  MAX_VERSIONS_KEPT: 3,

  // Private Supabase Storage bucket name
  DEFAULT_STORAGE_BUCKET: 'campusdrive-vault',

  // Signed URL TTL (seconds) for short-lived authenticated downloads/previews
  SIGNED_URL_TTL_SECONDS: 60,

  // Allowed file extensions & MIME types (anything else is rejected)
  ALLOWED_EXTENSIONS: Object.freeze(['pdf', 'png', 'jpg', 'jpeg', 'docx']),
  ALLOWED_MIME_TYPES: Object.freeze([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]),

  // Valid tenant member roles
  ROLES: Object.freeze({
    OWNER: 'owner',
    MEMBER: 'member'
  }),

  // Valid audit activity actions
  ACTIVITY_ACTIONS: Object.freeze(['upload', 'download', 'share', 'restore', 'delete'])
});

/**
 * Returns public-safe system parameters so the React UI stays in sync
 * with this backend configuration file without duplicating constants.
 */
export function getPublicSystemConfig() {
  return {
    problemNumber: SYSTEM_CONFIG.PROBLEM_NUMBER,
    quotaMb: SYSTEM_CONFIG.TENANT_QUOTA_MB,
    quotaBytes: SYSTEM_CONFIG.TENANT_QUOTA_BYTES,
    shareExpiryMinutes: SYSTEM_CONFIG.SHARE_EXPIRY_MINUTES,
    shareExpirySeconds: SYSTEM_CONFIG.SHARE_EXPIRY_SECONDS,
    maxVersionsKept: SYSTEM_CONFIG.MAX_VERSIONS_KEPT,
    allowedExtensions: SYSTEM_CONFIG.ALLOWED_EXTENSIONS,
    allowedMimeTypes: SYSTEM_CONFIG.ALLOWED_MIME_TYPES
  };
}
