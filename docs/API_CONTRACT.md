# CampusDrive — Frozen REST API Contract

All system parameters are defined centrally in `backend/src/config/systemConfig.js`:
- **Quota per tenant**: `15 MB` (`15,728,640` bytes)
- **Share-link expiry**: `10 minutes` (`600` seconds)
- **Versions kept**: `3` (older versions automatically pruned from DB + Storage)
- **Allowed file types**: `PDF`, `PNG`, `JPG` (`JPEG`), `DOCX`

## Auth & Tenant Isolation Header
- Authenticated routes require `Authorization: Bearer <supabase_access_token>`.
- Tenant-scoped routes require `X-Tenant-Id: <tenant_uuid>` (verified against `tenant_members` for `req.user.id`; cross-tenant access always returns `403 TENANT_ACCESS_DENIED`).

---

## 1. Health & System Config (Public)
- `GET /health` -> `200 OK`
  ```json
  { "roll_no": "2500321540179", "problem": 3, "commit": "a1b2c3d" }
  ```
- `GET /api/config` -> `200 OK`
  ```json
  {
    "problemNumber": 3,
    "quotaMb": 15,
    "quotaBytes": 15728640,
    "shareExpiryMinutes": 10,
    "shareExpirySeconds": 600,
    "maxVersionsKept": 3,
    "allowedExtensions": ["pdf", "png", "jpg", "jpeg", "docx"],
    "allowedMimeTypes": [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ]
  }
  ```

## 2. Auth & Tenants
- `GET /api/auth/me` -> `{ user: { id, email }, memberships: [{ tenantId, name, type, role, inviteCode }] }`
- `POST /api/tenants` -> Body `{ name, type: "club" | "department" }` -> `201` `{ tenant, membership }` (creator gets role `owner`)
- `POST /api/tenants/join` -> Body `{ inviteCode }` -> `200` `{ tenant, membership }` (joiner gets role `member`)
- `POST /api/tenants/:id/invite/regenerate` (Owner only) -> `200` `{ inviteCode }`
- `GET /api/tenants/:id/usage` -> `200`
  ```json
  {
    "tenantId": "...",
    "usedBytes": 1048576,
    "quotaBytes": 15728640,
    "remainingBytes": 14680064,
    "percentUsed": 6.67,
    "fileCount": 2,
    "versionCount": 4,
    "uniqueBlobCount": 3,
    "dedupSavedBytes": 524288,
    "usageHistory": [{ "recordedAt": "...", "usedBytes": 1048576, "fileCount": 2 }]
  }
  ```
- `GET /api/tenants/:id/activity` -> `200` `{ activities: [{ id, action, fileName, actorEmail, metadata, createdAt }] }`
- `GET /api/tenants/:id/members` -> `200` `{ members: [{ id, userId, email, role, joinedAt }] }`
- `GET /api/tenants/:id/shares` -> `200` `{ shares: [{ id, fileId, fileName, mimeType, versionNumber, sizeBytes, token, shareUrl, expiresAt, downloadCount, revokedAt, isExpired, createdAt }] }`

## 3. Files, Versioning, Preview & Delete
- `POST /api/files` (`multipart/form-data`, field `file`)
  - Validates extension + MIME + magic bytes -> rejects unsupported types with `400 UNSUPPORTED_FILE_TYPE`.
  - Computes SHA-256 hash; checks deduplication within tenant.
  - Enforces 15 MB quota (counting every stored unique blob in tenant) -> rejects with `413 QUOTA_EXCEEDED` and exact numbers `{ usedBytes, quotaBytes, incomingBytes, remainingBytes, excessBytes }`.
  - Creates new file `v1` or increments version (`v2`, `v3`, ...) if filename exists in tenant; prunes versions beyond `MAX_VERSIONS_KEPT = 3`.
  - Uploads only new blobs to private Supabase Storage (`multer.memoryStorage()` only).
  - Logs `upload` activity and appends `usage_snapshots` row.
  - Returns `201` `{ file, version, deduplicated, usage }`.
- `GET /api/files` -> `200` `{ files: [...] }`
- `GET /api/files/:id/versions` -> `200` `{ file, versions: [...] }` (up to 3 latest versions)
- `POST /api/files/:id/restore` -> Body `{ versionId }` -> `200` `{ file, restoredVersion, usage }` (checks quota/retention, creates new active version referencing target version's content, logs `restore`)
- `GET /api/files/:id/download` -> `200` `{ downloadUrl, fileName, expiresInSeconds }` (short-lived signed URL, logs `download`)
- `GET /api/files/:id/preview` -> `200` `{ previewUrl, mimeType, fileName, expiresInSeconds }` (for PDF/PNG/JPG inline browser preview)
- `DELETE /api/files/:id` -> `200` `{ deletedFileId, freedBytes, usage }` (frees quota immediately, removes unreferenced Storage objects, logs `delete`)

## 4. Expiring Share Links
- `POST /api/files/:id/share` -> `201` `{ token, shareUrl, expiresAt, expiresInSeconds: 600 }` (logs `share`)
- `GET /s/:token` (Public — no auth header required)
  - Unknown token -> `404 SHARE_NOT_FOUND`
  - Expired (`now > expires_at`) or revoked -> `410 GONE` `{ error: "This share link has expired.", code: "SHARE_EXPIRED", expiredAt }`
  - Valid -> increments `download_count`, logs `download` (actor: `public-share`), redirects (`302`) or returns signed download stream for the file.
- `GET /s/:token/meta` (Public JSON metadata for frontend `/share/:token` page) -> `200` `{ fileName, sizeBytes, mimeType, expiresAt, downloadPath }` or `410 SHARE_EXPIRED`.
