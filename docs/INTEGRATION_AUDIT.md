# CampusDrive — Wave 4 Integration & Deployment Readiness Audit

**Audited Project:** `C:/Users/Shreya/OneDrive/Desktop/CampusDrive`  
**Specifications Audited Against:**
- `C:/Users/Shreya/Downloads/Cloud Hackathon 2026 — Problem 3 CampusDrive.pdf` (Problem 3: CampusDrive)
- `C:/Users/Shreya/OneDrive/Desktop/CampusDrive/docs/API_CONTRACT.md`

**Audit Scope & Status:**
- Complete read-only code & configuration inspection across `backend/src`, `frontend/src`, `supabase/migrations`, `.env.example`, `backend/.env.example`, `frontend/.env.example`, `render.yaml`, `vercel.json`, and `DEPLOYMENT.md`.
- **Live Supabase / Render / Vercel execution:** **BLOCKED** locally because `backend/.env` and `frontend/.env` do not exist in the workspace (see Section 5). No live database or deployed URL tests were run in this audit.

---

## 1. Frontend-to-Backend API Contract Matrix

Verified line-by-line across `frontend/src/lib/apiClient.js`, `frontend/src/services/vaultApi.js`, `frontend/src/context/AuthContext.jsx`, frontend pages/components, `backend/src/app.js`, backend routes (`healthRoutes.js`, `authRoutes.js`, `tenantRoutes.js`, `fileRoutes.js`, `shareRoutes.js`), backend services, and `docs/API_CONTRACT.md`.

All authenticated requests via `apiRequest` / `uploadWithProgress` attach `Authorization: Bearer <token>` and, when `tenantId` is passed, `X-Tenant-Id: <tenantId>`.

| # | Method & Path | `vaultApi.js` Function & Caller(s) | Auth & Tenant Headers | Request Payload / Query | Backend Status & Response Shape (`routes` + `services`) | Contract & UI Alignment |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `GET /health` | `getHealth()` (`vaultApi.js`) | Public (none) | None | `200`: `{ roll_no, problem, commit }` (`healthRoutes.js`) | **MATCH** (`problem: 3`, `roll_no` from `STUDENT_ROLL_NO`, `commit` from `RENDER_GIT_COMMIT` / git) |
| 2 | `GET /api/config` | `getSystemConfig()` (`AuthContext.jsx`) | Public (none) | None | `200`: `{ problemNumber, quotaMb, quotaBytes, shareExpiryMinutes, shareExpirySeconds, maxVersionsKept, allowedExtensions, allowedMimeTypes }` (`healthRoutes.js` -> `systemConfig.js`) | **MATCH** (`AuthContext` hydrates `systemConfig`; `SettingsPage`, `UploadDropzone`, `QuotaMeter`, `VersionHistoryPanel`, `ShareLinkModal`, `SharedLinksPage` consume fields) |
| 3 | `GET /api/auth/me` | `getAuthMe(token)` (`AuthContext.jsx`) | `Authorization: Bearer` (`requireAuth`) | None | `200`: `{ user: { id, email }, memberships: [{ tenantId, name, slug, type, role, inviteCode, quotaBytes, createdAt }] }` (`authRoutes.js` -> `tenantService.getUserMemberships`) | **MATCH** (`inviteCode` is returned for `owner` and `null` for `member`) |
| 4 | `POST /api/tenants` | `createTenant(token, { name, type })` (`CreateWorkspacePage.jsx`) | `Authorization: Bearer` (`requireAuth`) | JSON `{ name, type }` (`"club" \| "department"`) | `201`: `{ tenant: { id, name, slug, type, inviteCode, quotaBytes, createdAt }, membership: { id, tenantId, userId, name, slug, type, role, inviteCode, quotaBytes, createdAt } }` (`tenantRoutes.js` -> `tenantService.createTenant`) | **MATCH** (`CreateWorkspacePage` reads `tenant.id`, `tenant.name`, `tenant.type`, `tenant.inviteCode`) |
| 5 | `POST /api/tenants/join` | `joinTenant(token, { inviteCode })` (`JoinWorkspacePage.jsx`) | `Authorization: Bearer` (`requireAuth`) | JSON `{ inviteCode }` | `200`: `{ tenant, membership }` (plus `alreadyMember: true` if already joined) (`tenantRoutes.js` -> `tenantService.joinTenantByInviteCode`) | **MATCH** (`JoinWorkspacePage` reads `tenant.id`, `tenant.name`, `membership.role`, `alreadyMember`) |
| 6 | `POST /api/tenants/:id/invite/regenerate` | `regenerateInviteCode(token, tenantId)` (`MembersPage.jsx`, `SettingsPage.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`, `requireTenantOwner`) | None | `200`: `{ inviteCode }` (`tenantRoutes.js` -> `tenantService.regenerateInviteCode`) | **MATCH** (both `:id` and `X-Tenant-Id` equal `tenantId`; non-owners receive `403 OWNER_REQUIRED`) |
| 7 | `GET /api/tenants/:id/usage` | `getTenantUsage(token, tenantId)` (`DashboardPage.jsx`, `StorageUsagePage.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | None | `200`: `{ tenantId, usedBytes, quotaBytes, remainingBytes, percentUsed, fileCount, versionCount, uniqueBlobCount, dedupSavedBytes, usageHistory: [{ recordedAt, usedBytes, fileCount }] }` (`tenantRoutes.js` -> `tenantService.getTenantUsage`) | **MATCH** (`QuotaMeter`, `UsageHistoryChart`, `DashboardPage`, `StorageUsagePage` consume all fields) |
| 8 | `GET /api/tenants/:id/activity` | `getTenantActivity(token, tenantId, { action, limit })` (`DashboardPage.jsx`, `ActivityLogsPage.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | Optional query `?action=<upload\|download\|share\|restore\|delete>&limit=<1..200>` | `200`: `{ activities: [{ id, action, fileId, fileName, actorEmail, metadata, createdAt }] }` (`tenantRoutes.js` -> `tenantService.getTenantActivity`) | **MATCH** (`ActivityLogsPage` omits `action` when `'all'`) |
| 9 | `GET /api/tenants/:id/members` | `getTenantMembers(token, tenantId)` (`MembersPage.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | None | `200`: `{ members: [{ id, userId, email, role, joinedAt }] }` (`tenantRoutes.js` -> `tenantService.getTenantMembers`) | **MATCH** (`MembersPage` reads `id`, `userId`, `email`, `role`, `joinedAt`) |
| 10 | `GET /api/tenants/:id/shares` | `getTenantShares(token, tenantId)` (`SharedLinksPage.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | None | `200`: `{ shares: [{ id, fileId, fileName, mimeType, versionId, versionNumber, sizeBytes, token, shareUrl, expiresAt, downloadCount, revokedAt, isExpired, createdAt }] }` (`shareRoutes.js` -> `shareService.listTenantShares`) | **MATCH** (`SharedLinksPage` consumes all fields) |
| 11 | `POST /api/files` | `uploadFile(token, tenantId, file, onProgress)` (`UploadDropzone.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`, `uploadMiddleware`) | `multipart/form-data`, field `file` | `201`: `{ file, version, deduplicated, usage }`; `400 UNSUPPORTED_FILE_TYPE`; `413 QUOTA_EXCEEDED` with `details: { usedBytes, quotaBytes, incomingBytes, remainingBytes, excessBytes }`; `413 LIMIT_FILE_SIZE` if > `30 MB` (`fileRoutes.js` -> `fileService.uploadFile`) | **MATCH** (`UploadDropzone` displays `versionNumber`, `deduplicated`, and `err.details` on `413`) |
| 12 | `GET /api/files` | `listFiles(token, tenantId)` (`DashboardPage`, `FilesPage`, `VersionsPage`, `SharedLinksPage`, `StorageUsagePage`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | None | `200`: `{ files: [{ id, tenantId, name, extension, mimeType, currentVersionId, currentVersionNumber, sizeBytes, sha256Hash, uploadedByEmail, createdBy, aiTags, aiSummary, createdAt, updatedAt, versionCount, currentVersion }] }` (`fileRoutes.js` -> `fileService.listFiles`) | **MATCH** |
| 13 | `GET /api/files/:id/versions` | `listVersions(token, tenantId, fileId)` (`VersionHistoryPanel.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | None | `200`: `{ file, versions: [{ id, fileId, versionNumber, sizeBytes, sha256Hash, uploadedByEmail, restoredFromVersion, isCurrent, createdAt }] }` (`shareRoutes.js` -> `versionService.listVersions`) | **MATCH** (returns up to `3` newest versions) |
| 14 | `POST /api/files/:id/restore` | `restoreVersion(token, tenantId, fileId, versionId)` (`VersionHistoryPanel.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | JSON `{ versionId }` | `200`: `{ file, restoredVersion, usage }` (`shareRoutes.js` -> `versionService.restoreVersion`) | **MATCH** (`VersionHistoryPanel` reads `restoredVersion.versionNumber`) |
| 15 | `GET /api/files/:id/download` | `getDownloadUrl(token, tenantId, fileId)` (`DashboardPage.jsx`, `FilesPage.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `tenantMemberForFileRoute`) | None | `200`: `{ downloadUrl, fileName, expiresInSeconds }` (`fileRoutes.js` -> `fileService.getDownloadUrl`) | **MATCH** |
| 16 | `GET /api/files/:id/preview` | `getPreviewUrl(token, tenantId, fileId)` (`FilePreviewModal.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `tenantMemberForFileRoute`) | None | `200`: `{ previewUrl, mimeType, fileName, expiresInSeconds }` (`400 PREVIEW_UNSUPPORTED` for DOCX) (`fileRoutes.js` -> `fileService.getPreviewUrl`) | **MATCH** |
| 17 | `DELETE /api/files/:id` | `deleteFile(token, tenantId, fileId)` (`FilesPage.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `tenantMemberForFileRoute`) | None | `200`: `{ deletedFileId, freedBytes, usage }` (`fileRoutes.js` -> `fileService.deleteFile`) | **MATCH** (`FilesPage` reads `res.freedBytes`) |
| 18 | `POST /api/files/:id/share` | `createShareLink(token, tenantId, fileId)` (`ShareLinkModal.jsx`) | `Authorization: Bearer` + `X-Tenant-Id` (`requireAuth`, `requireTenantMember`) | None | `201`: `{ token, shareUrl, expiresAt, expiresInSeconds: 600 }` (`shareRoutes.js` -> `shareService.createShareLink`) | **MATCH** |
| 19 | `GET /s/:token/meta` | `getShareMeta(token)` (`SharePublicPage.jsx`) | Public (none) | Path `:token` | `200`: `{ fileName, sizeBytes, mimeType, expiresAt, downloadPath }`; `404 SHARE_NOT_FOUND`; `410 SHARE_EXPIRED` (`details.expiredAt`); `410 SHARE_VERSION_UNAVAILABLE` (`shareRoutes.js` -> `shareService.resolveShareLink`) | **MATCH** (see Section 7 minor doc note on `details.expiredAt`) |
| 20 | `GET /s/:token` | `getPublicDownloadUrl(token)` (`SharePublicPage.jsx` `<a href>` download) | Public (none) | Path `:token`, optional `?format=json` | `302` redirect to signed URL (or `200` `{ downloadUrl, fileName, expiresAt }` with `?format=json`); `404 SHARE_NOT_FOUND`; `410 SHARE_EXPIRED` / `410 SHARE_VERSION_UNAVAILABLE` | **MATCH** |

### Tenant-ID Param Isolation Verification
- On `/api/tenants/:id/*`, `tenantContext.js` enforces that if both `req.params.id` and `X-Tenant-Id` are present, they must match case-insensitively or it returns `403 TENANT_ACCESS_DENIED`.
- On `/api/files/:id/*` (`fileRoutes.js`), `wrapTenantMemberForFileRoute` temporarily removes `req.params.id` before calling `requireTenantMember` so `:id` (the file UUID) is never mistaken for a tenant ID, then restores `req.params.id` and runs `validateFileIdParam`.
- On `/api/files/:fileId/*` (`shareRoutes.js`), the route param is named `:fileId`, so `requireTenantMember` reads `X-Tenant-Id` cleanly without param collision.

---

## 2. System Parameters & Migration Consistency Check

### A. Centralized System Parameters (`backend/src/config/systemConfig.js`)
| Parameter | Problem 3 Spec | `backend/src/config/systemConfig.js` | `supabase/migrations/001_init_schema.sql` & `003_storage_bucket.sql` | `frontend/src/context/AuthContext.jsx` & `formatters.js` | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Problem Number | `3` | `PROBLEM_NUMBER: 3` | — | `problemNumber: 3` (from `/api/config` + fallback) | **ALIGNED** |
| Tenant Quota | `15 MB` | `TENANT_QUOTA_MB: 15`, `TENANT_QUOTA_BYTES: 15 * 1024 * 1024` (`15728640`) | `tenants.quota_bytes bigint NOT NULL DEFAULT 15728640`; `campusdrive-vault` `file_size_limit: 15728640` | `quotaMb: 15`, `quotaBytes: 15728640` | **ALIGNED** |
| Share-Link Expiry | `10 minutes` | `SHARE_EXPIRY_MINUTES: 10`, `SHARE_EXPIRY_SECONDS: 600`, `SHARE_EXPIRY_MS: 600000` | `share_links.expires_at timestamptz NOT NULL` | `shareExpiryMinutes: 10`, `shareExpirySeconds: 600` | **ALIGNED** |
| Versions Kept | `3` | `MAX_VERSIONS_KEPT: 3` | `prune_old_file_versions(..., p_keep_count integer DEFAULT 3)` | `maxVersionsKept: 3` | **ALIGNED** |
| Allowed File Types | `PDF, PNG, JPG, DOCX` | `ALLOWED_EXTENSIONS: ['pdf', 'png', 'jpg', 'jpeg', 'docx']`; `ALLOWED_MIME_TYPES` matches PDF/PNG/JPEG/DOCX | `003_storage_bucket.sql` `allowed_mime_types` matches exact 4 MIME types | `allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx']` | **ALIGNED** |

### B. Migration Ordering & Schema / RLS / Storage Alignment
1. **`001_init_schema.sql`** (must run 1st):
   - Enables `pgcrypto`.
   - Creates all 8 tables (`tenants`, `tenant_members`, `storage_blobs`, `files`, `file_versions`, `share_links`, `activity_logs`, `usage_snapshots`) with the deferred FK `files_current_version_id_fkey` (`ON DELETE SET NULL`), composite unique constraints `(tenant_id, user_id)`, `(tenant_id, sha256_hash)`, `(tenant_id, name)`, `(file_id, version_number)`, and B-tree/partial indexes.
   - Defines 4 `SECURITY INVOKER` (`SET search_path = ''`) RPCs: `get_tenant_usage`, `check_tenant_quota_for_blob`, `prune_old_file_versions`, `delete_file_and_reclaim`, granting execute only to `authenticated, service_role`.
2. **`002_rls_policies.sql`** (must run 2nd, depends on `public.tenant_members` & `public.tenants` from `001`):
   - Creates `private` schema (revoked from `PUBLIC`/`anon`, granted usage to `authenticated`/`service_role`).
   - Defines non-recursive `SECURITY DEFINER` helpers `private.is_tenant_member(uuid)` and `private.is_tenant_owner(uuid)` (both `STABLE`, `SET search_path = ''`, wrapping `auth.uid()` in `(select auth.uid())`). Because these `SECURITY DEFINER` functions query `public.tenant_members` without re-entering RLS on `tenant_members`, `tenant_members_select_member` has **no infinite recursion**.
   - Enables RLS on all 8 `public.*` tables, scopes member CRUD via `private.is_tenant_member(tenant_id)` and owner-only updates/deletes on `tenants`/`tenant_members` via `private.is_tenant_owner(...)`, and keeps `activity_logs` & `usage_snapshots` append-only (`SELECT` + `INSERT`).
3. **`003_storage_bucket.sql`** (must run 3rd, depends on `private.is_tenant_member(uuid)` from `002`):
   - Upserts private bucket `campusdrive-vault` (`public = false`, `file_size_limit = 15728640`, exact 4 allowed MIME types).
   - Creates `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies on `storage.objects` requiring `bucket_id = 'campusdrive-vault'`, UUID regex check on `(storage.foldername(name))[1]`, and `private.is_tenant_member(((storage.foldername(name))[1])::uuid)`.
   - Matches `storageService.buildObjectPath(tenantId, sha256Hash, extension)` which produces `<tenantId>/blobs/<sha256>.<ext>` (first folder segment is `<tenantId>`).

---

## 3. Workflow Audit

1. **Workspace Creation & Invite-Code Join:**
   - `POST /api/tenants` validates `name` (2–80 chars) and `type` (`club` | `department`), generates unique `slug` and 8-char uppercase `invite_code`, inserts `tenants` row (setting `created_by: userId`), inserts `tenant_members` with `role: 'owner'`, and seeds an initial `usage_snapshots` row (`used_bytes: 0, file_count: 0`). On failure, best-effort deletes the tenant row.
   - `POST /api/tenants/join` normalizes `inviteCode` to uppercase, looks up tenant, returns existing membership if already joined (`alreadyMember: true`), or inserts `tenant_members` with `role: 'member'`.
   - `POST /api/tenants/:id/invite/regenerate` is gated by `requireTenantOwner` (`403 OWNER_REQUIRED` for non-owners).
   - `GET /api/auth/me` returns `inviteCode` only when `role === 'owner'` (`null` for members).

2. **File Upload & Magic-Byte Validation:**
   - `uploadMiddleware.js` uses `multer.memoryStorage()` exclusively — **zero disk writes**.
   - `fileValidation.js` sanitizes filename (`path.basename`), enforces extension in `['pdf', 'png', 'jpg', 'jpeg', 'docx']`, checks declared MIME type (if not `application/octet-stream`), rejects 0-byte buffers, and inspects magic bytes (`%PDF-`, PNG 8-byte header, JPEG `FF D8 FF`, DOCX PKZIP `50 4B 03 04` + `[Content_Types].xml` + `word/`). Anything invalid fails with `400 UNSUPPORTED_FILE_TYPE`.

3. **SHA-256 Deduplication:**
   - `fileService.uploadFile` hashes `file.buffer` with SHA-256 (`utils/hash.js`).
   - `check_tenant_quota_for_blob` checks `storage_blobs` for `(tenant_id, sha256_hash)` with `ref_count > 0`.
   - If matched: `deduplicated = true`, `allowed = true`, **skips** `storage.uploadBuffer`, increments `storage_blobs.ref_count`, and adds `0` physical bytes to `usedBytes` while `dedupSavedBytes` reflects `logicalBytes - usedBytes`.
   - If not matched and `usedBytes + incomingBytes > quotaBytes`: throws `413 QUOTA_EXCEEDED` with exact `{ usedBytes, quotaBytes, incomingBytes, remainingBytes, excessBytes }`.

4. **Version History (3 Retained + Auto-Pruning):**
   - Uploading an existing filename in the same tenant increments `current_version_number` (`v2`, `v3`, `v4`, ...) and inserts a new `file_versions` row.
   - `runPruneVersions` (`versionService.pruneOldVersions` -> `prune_old_file_versions(file_id, 3)`) deletes versions beyond the newest `3` by `version_number DESC`, decrements `storage_blobs.ref_count` for pruned versions' blobs, deletes blobs whose `ref_count <= 0`, and deletes those unreferenced objects from Supabase Storage via `storage.deleteObjects(...)`.

5. **Version Restore (`ref_count` Preservation):**
   - `versionService.restoreVersion` verifies tenant ownership of `file` and `targetVersion`, verifies target `storage_blobs.ref_count > 0`, and **increments `storage_blobs.ref_count` BEFORE** inserting the new active `file_versions` row and calling `pruneOldVersions(fileId, 3)`.
   - This guarantees that when restoring an older retained version (e.g., restoring `v1` when `v1..v3` exist, creating `v4` and pruning `v1`), the shared blob's `ref_count` is incremented (`1 -> 2 -> 1`) and is **never** accidentally deleted during pruning.
   - Records `restored_from_version`, inserts `usage_snapshots`, and logs `restore` activity.

6. **10-Minute Expiring Share Links:**
   - `shareService.createShareLink` generates a 24-byte `base64url` token pinned to `file.current_version_id` with `expires_at = now + 600,000 ms` (`10 minutes`) and logs `share` activity.
   - Public `GET /s/:token/meta` and `GET /s/:token` require no auth header:
     - Unknown token -> `404 SHARE_NOT_FOUND`.
     - `revoked_at` set or `expires_at <= now` -> `410 GONE` (`SHARE_EXPIRED`).
     - Pruned/deleted file, version, or blob (`ref_count <= 0`) -> `410 GONE` (`SHARE_VERSION_UNAVAILABLE`).
     - Valid `GET /s/:token` -> increments `download_count`, logs `download` (`actorEmail: 'public-share'`), and issues a `302` redirect to a 60-second signed Storage URL (or `200` JSON with `?format=json`).

7. **Delete & Immediate Space Reclamation:**
   - `fileService.deleteFile` executes inside `withTenantLock` and calls `delete_file_and_reclaim(tenant_id, file_id)`, clearing `current_version_id`, deleting `files` (cascading `file_versions` and `share_links`), decrementing `storage_blobs.ref_count`, deleting `ref_count <= 0` blobs, inserting a new `usage_snapshots` row, deleting unreferenced Storage objects, and logging `delete` activity (`file_id = NULL`, preserving `file_name` and `freedBytes`).

---

## 4. Quota Accounting & Concurrency Limitations

### Quota Accounting Verification
- Physical quota usage (`usedBytes`) in both `get_tenant_usage` (`001_init_schema.sql`) and `computeUsageFromTables` (`tenantService.js`) is computed as `SUM(size_bytes)` over `storage_blobs WHERE tenant_id = $1 AND ref_count > 0`.
- Because `file_versions` reference `storage_blobs(id)` and `storage_blobs` is unique on `(tenant_id, sha256_hash)`:
  - Every retained version (`v1..v3`) is accounted for via its blob's `ref_count > 0`.
  - Identical content hashes within a tenant share a single `storage_blobs` row (`ref_count` incremented), so they are **stored once in Supabase Storage and counted once against the 15 MB quota**.
  - Pruned versions (> 3) and deleted files decrement `ref_count`; when `ref_count <= 0`, the blob row and Storage object are removed immediately, freeing quota at once.

### Explicit Architectural & Concurrency Limitations
1. **Concurrency Lock Scope (`withTenantLock` vs Multi-Instance Horizontal Scaling):**
   - `fileService.js` uses an in-memory `tenantLocks` `Map` (`withTenantLock(tenantId, fn)`) to serialize `uploadFile` and `deleteFile` per tenant. On **Render Free** (single Node.js instance), this prevents concurrent uploads from racing past the 15 MB quota.
   - Although `check_tenant_quota_for_blob` in `001_init_schema.sql` executes `SELECT ... FROM public.tenants FOR UPDATE`, each Supabase JS `.rpc()` call runs in its own autocommitted Postgres transaction—so the row lock is released **before** `storage.uploadBuffer` and the `storage_blobs` `INSERT` execute.
   - **If scaled horizontally across multiple Render/Node instances**, two instances could simultaneously pass `check_tenant_quota_for_blob` for the same tenant. `fileService.js` mitigates this with a post-insert quota re-check (`if (postInsertUsage.usedBytes > postInsertUsage.quotaBytes)`) that rolls back the `storage_blobs` row and Storage object and throws `413 QUOTA_EXCEEDED`, though true multi-instance atomicity would require moving the blob reservation into a single Postgres transaction RPC (with pending-reservation state) rather than relying on post-insert rollback.
2. **Multer 2x Memory Buffer Cap (`uploadMiddleware.js`):**
   - `uploadMiddleware.js` configures `multer.memoryStorage()` with `limits: { fileSize: SYSTEM_CONFIG.TENANT_QUOTA_BYTES * 2 }` (**30 MB** = `31,457,280` bytes).
   - **Design trade-off:** Payloads between `15 MB` and `30 MB` are buffered in RAM so `fileService.uploadFile` can run magic-byte validation, SHA-256 dedup checks, and return `413 QUOTA_EXCEEDED` with exact `{ usedBytes, quotaBytes, incomingBytes, remainingBytes, excessBytes }`.
   - **Limitation:** Payloads **> 30 MB** are aborted early by Multer with `413 LIMIT_FILE_SIZE` (`"Uploaded file exceeds maximum request payload limit (31457280 bytes)."`) without exact `usedBytes`/`remainingBytes`/`excessBytes` numbers (intentionally protecting Render Free's 512 MB RAM from OOM). In `UploadDropzone.jsx`, any `413` renders the `Quota exceeded` alert banner with `incomingBytes: file.size` and omits unavailable `usedBytes`/`remainingBytes` fields.
3. **Optional AI PDF Bonus:**
   - The database schema (`files.ai_tags`, `files.ai_summary`), response formatters (`fileService.js`, `versionService.js`), and environment placeholders (`HF_API_TOKEN`, `HF_SUMMARY_MODEL`) are provisioned, but **automatic AI PDF tagging/summarization is intentionally not implemented yet**.

---

## 5. Environment Configuration & Blocker Report

### Configuration Files Audited
- **`.env.example`**, **`backend/.env.example`**, **`frontend/.env.example`**: Variable names are consistent across all three files:
  - Backend: `PORT`, `NODE_ENV`, `FRONTEND_URL`, `STUDENT_ROLL_NO`, `GIT_COMMIT_SHA`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `HF_API_TOKEN`, `HF_SUMMARY_MODEL`.
  - Frontend: `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  - Secret hygiene verified: `SUPABASE_SERVICE_ROLE_KEY` and `HF_API_TOKEN` are **absent** from `frontend/.env.example` and `frontend/src`.
- **`render.yaml`**: Configures a single `plan: free`, `runtime: node`, `rootDir: backend` web service with `healthCheckPath: /health`, `NODE_ENV=production`, `SUPABASE_STORAGE_BUCKET=campusdrive-vault`, `HF_SUMMARY_MODEL=facebook/bart-large-cnn`, and `sync: false` for all secrets/environment-specific URLs. No Render Postgres service is provisioned (compliant with hackathon zero-cost rules since Render Free Postgres expires after 30 days).
- **`vercel.json`**: Configures root-level Vite SPA build (`installCommand: npm --prefix frontend ci`, `buildCommand: npm --prefix frontend run build`, `outputDirectory: frontend/dist`), SPA catch-all rewrite `/(.*) -> /index.html` (ensuring `/share/:token` works on hard refresh), and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).

### Local Environment Blocker Report
Checked directly on disk:
- `C:/Users/Shreya/OneDrive/Desktop/CampusDrive/.env` -> **MISSING (`False`)**
- `C:/Users/Shreya/OneDrive/Desktop/CampusDrive/backend/.env` -> **MISSING (`False`)**
- `C:/Users/Shreya/OneDrive/Desktop/CampusDrive/frontend/.env` -> **MISSING (`False`)**

**Impact / Blocker:**
- Live Supabase Auth, PostgreSQL migrations/RPCs, RLS isolation, and Supabase Storage signed URLs **cannot be verified against a live project** until the user creates a Supabase Free project and populates `backend/.env` and `frontend/.env` with real credentials (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `STUDENT_ROLL_NO`).
- Note also that `backend/src/config/env.js` defaults `STUDENT_ROLL_NO` to `'UNSET_ROLL_NO'` if unset; `STUDENT_ROLL_NO` must be set in `backend/.env` (and Render env vars) before submission so `GET /health` returns the actual ABES roll number.

---

## 6. Step-by-Step Live Supabase Setup & Verification Checklist

1. **Create Supabase Free Project (No Card):**
   - Sign in at [supabase.com](https://supabase.com) and create a project (`campusdrive`) on the **Free** plan.
2. **Run SQL Migrations in Exact Order (Supabase SQL Editor):**
   - Run `supabase/migrations/001_init_schema.sql` (tables, indexes, RPC functions).
   - Run `supabase/migrations/002_rls_policies.sql` (non-recursive `private.is_tenant_member` / `private.is_tenant_owner` + RLS on all 8 tables).
   - Run `supabase/migrations/003_storage_bucket.sql` (private `campusdrive-vault` bucket + `storage.objects` tenant-prefix RLS).
3. **Verify Supabase Objects in Dashboard:**
   - Table Editor: confirm 8 tables exist in `public` with RLS enabled.
   - Database → Functions: confirm `get_tenant_usage`, `check_tenant_quota_for_blob`, `prune_old_file_versions`, `delete_file_and_reclaim` in `public` and `is_tenant_member`, `is_tenant_owner` in `private`.
   - Storage: confirm `campusdrive-vault` bucket exists and is marked **Private** (`public = false`).
4. **Configure Auth Redirect URLs:**
   - Authentication → URL Configuration: set **Site URL** (`http://localhost:5173` locally, then `https://<vercel-app>.vercel.app` in prod) and add both `http://localhost:5173/**` and `https://<vercel-app>.vercel.app/**` to **Redirect URLs**.
5. **Create Local `.env` Files (Never Commit):**
   - Copy `backend/.env.example` -> `backend/.env` and fill `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STUDENT_ROLL_NO`, `FRONTEND_URL=http://localhost:5173`.
   - Copy `frontend/.env.example` -> `frontend/.env` and fill `VITE_API_BASE_URL=http://localhost:4000`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
6. **Verify Local End-to-End Against Live Supabase:**
   - Start backend (`npm run dev:backend`) and frontend (`npm run dev:frontend`).
   - Check `GET http://localhost:4000/health` returns `{ roll_no: "<actual-roll>", problem: 3, commit: "..." }` and `GET http://localhost:4000/api/config` returns `quotaMb: 15`, `shareExpiryMinutes: 10`, `maxVersionsKept: 3`.
   - Sign up two users (User A, User B):
     - User A creates Tenant 1 -> copies invite code -> User B joins Tenant 1 as `member`.
     - Verify cross-tenant isolation: User C (not in Tenant 1) receives `403 TENANT_ACCESS_DENIED` when calling `/api/files` or `/api/tenants/<tenant1>/usage` with `X-Tenant-Id: <tenant1>`.
     - Upload a valid PDF, PNG, JPG, DOCX; verify a spoofed `.pdf` containing plain text is rejected with `400 UNSUPPORTED_FILE_TYPE`.
     - Upload an identical file under a different name -> confirm `deduplicated: true`, `usedBytes` unchanged, `dedupSavedBytes` increased.
     - Upload 4 versions (`v1..v4`) of the same filename -> confirm only `v2, v3, v4` remain, then restore `v2` -> confirm `v5` is created from `v2`'s blob and `v2` is pruned cleanly without deleting the shared blob.
     - Generate a share link -> open `/share/:token` and `GET /s/:token` in an incognito window -> verify download works before expiry and returns `410 SHARE_EXPIRED` after 10 minutes (or after setting `expires_at` in SQL for fast verification).
     - Delete a file -> confirm `usedBytes` drops immediately and `activity_logs` shows `upload`, `download`, `share`, `restore`, `delete`.
7. **Deploy to Render & Vercel:**
   - Configure Render Free Web Service using `render.yaml` (`rootDir: backend`) with `FRONTEND_URL=https://<your-vercel-app>.vercel.app` (exact origin, no trailing slash).
   - Configure Vercel Hobby project at repo root `.` (`vercel.json`) with the 3 `VITE_*` variables.
   - Re-verify `GET https://<render-url>/health`, hard-refresh `https://<vercel-url>/share/test-token`, and confirm zero CORS errors in Browser DevTools.

---

## 7. Mismatches & Minor Findings

**Zero breaking frontend-to-backend contract mismatches were found.** Every endpoint path, HTTP method, `Authorization` / `X-Tenant-Id` header, request body, and response field consumed by `frontend/src` matches the backend routes and services.

Two minor non-breaking documentation/edge-case notes were observed during inspection:
1. **`docs/API_CONTRACT.md` vs `errorHandler.js` on `410 SHARE_EXPIRED` shape (non-breaking):**
   - `docs/API_CONTRACT.md` documents `{ error: "This share link has expired.", code: "SHARE_EXPIRED", expiredAt }`, whereas `shareService.js` passes `{ expiredAt: link.expires_at }` as `AppError.details`, which `errorHandler.js` serializes as `{ error: "This share link has expired.", code: "SHARE_EXPIRED", details: { expiredAt } }`.
   - `SharePublicPage.jsx` only reads `err.status` and `err.code`, so frontend behavior is unaffected.
2. **`versionService.js` RPC fallback check:**
   - `fileService.js` checks `PGRST202`, `42883`, `'unknown rpc'`, and `'could not find the function'` before falling back to table queries, whereas `versionService.pruneOldVersions` checks only `!String(error.message || '').startsWith('Unknown RPC')`. Because `001_init_schema.sql` defines `prune_old_file_versions`, live Supabase always takes the RPC path; only custom non-`Unknown RPC` mock errors in tests would not fall back.
