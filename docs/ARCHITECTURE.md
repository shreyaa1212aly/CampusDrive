# CampusDrive — Technical Architecture

> **Cloud Hackathon 2026 — Problem 3: CampusDrive**
> **Concepts Covered (Units 1–3):** SaaS & Multi-Tenancy · Cloud Object Storage vs. Local Server Disk · REST Web Services · Resource Pooling & Measured Service · Stateless Design for PaaS Hosting

---

## 1. System Topology & Cloud Service Models

CampusDrive is a **shared-application, pooled-database, row-isolated multi-tenant SaaS** designed for ABES Engineering College clubs and departments. All tenants share one frontend deployment, one backend deployment, one PostgreSQL database, and one private object-storage bucket, while every database row and storage object key is strictly partitioned by `tenant_id`.

| Layer | Technology & Provider | Deployment / Service Model | Why This Model Fits CampusDrive |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React 19 + Vite 6 + React Router 7 on **Vercel Hobby** | **SaaS/PaaS Static Edge Hosting** | Serves the compiled SPA (`frontend/dist`) globally over HTTPS with zero server maintenance and `vercel.json` catch-all SPA rewrites (`/(.*) -> /index.html`). |
| **Backend API** | Node.js 22 + Express 4 (`backend/src/app.js`) on **Render Free** | **PaaS (Stateless Container)** | Runs business logic, magic-byte validation, SHA-256 hashing, and orchestration without managing VMs or OS patches; stateless so container restarts lose zero data. |
| **Database** | PostgreSQL on **Supabase Free** | **DBaaS / PaaS** | Persists multi-tenant metadata, audit trails, version history, and usage time-series with ACID transactions, row locks (`FOR UPDATE`), and Row-Level Security (RLS). |
| **Object Storage** | Private `campusdrive-vault` bucket on **Supabase Storage** | **Cloud Object Storage (IaaS-backed SaaS)** | Stores binary file blobs durably off-server (`<tenant_id>/blobs/<sha256>.<ext>`), avoiding ephemeral local PaaS disk loss. |
| **Authentication** | **Supabase Auth** | **IDaaS / SaaS** | Issues and verifies signed JWTs (`Authorization: Bearer <token>`) and handles user registration/login without storing custom password hashes. |

---

## 2. Centralized System Parameters (`backend/src/config/systemConfig.js`)

All hackathon parameters are frozen in `SYSTEM_CONFIG` inside `backend/src/config/systemConfig.js` and exposed to the frontend via `GET /api/config`:

| Constant | Value | Enforcement Layer |
| :--- | :--- | :--- |
| `PROBLEM_NUMBER` | `3` | Returned by `GET /health` and `GET /api/config` |
| `TENANT_QUOTA_MB` / `TENANT_QUOTA_BYTES` | `15 MB` (`15,728,640` bytes) | `tenants.quota_bytes` default, `check_tenant_quota_for_blob` RPC, `fileService.js` |
| `SHARE_EXPIRY_MINUTES` / `SHARE_EXPIRY_MS` | `10 minutes` (`600,000` ms) | `shareService.createShareLink`, validated in `resolveShareLink` |
| `MAX_VERSIONS_KEPT` | `3` | `prune_old_file_versions` RPC & `versionService.pruneOldVersions` |
| `ALLOWED_EXTENSIONS` & `ALLOWED_MIME_TYPES` | `pdf`, `png`, `jpg`, `jpeg`, `docx` | `fileValidation.js` (extension + MIME + magic bytes) & `003_storage_bucket.sql` |
| `DEFAULT_STORAGE_BUCKET` | `campusdrive-vault` | `storageService.js` & `003_storage_bucket.sql` (`public = false`) |
| `SIGNED_URL_TTL_SECONDS` | `60` | Short-lived signed download and inline preview URLs |

---

## 3. Stateless PaaS Design & Zero Local Disk Usage

Free PaaS containers like Render Free wipe their local filesystem on every sleep, restart, or redeploy. CampusDrive enforces **100% stateless request handling**:

1. **In-Memory Uploads Only:** `backend/src/middleware/uploadMiddleware.js` configures `multer({ storage: multer.memoryStorage(), limits: { fileSize: SYSTEM_CONFIG.TENANT_QUOTA_BYTES * 2, files: 1 } })`. File bytes live strictly in a transient Node `Buffer` during the HTTP request.
2. **Magic-Byte Inspection:** `backend/src/utils/fileValidation.js` inspects the in-memory `Buffer` header before touching storage:
   - `pdf`: `%PDF-` (`0x25 0x50 0x44 0x46 0x2d`)
   - `png`: `0x89 0x50 0x4e 0x47 0x0d 0x0a 0x1a 0x0a`
   - `jpg`/`jpeg`: `0xff 0xd8 0xff`
   - `docx`: ZIP signature `0x50 0x4b 0x03 0x04` plus `[Content_Types].xml` and `word/` entries
3. **Direct Off-Server Persistence:** The `Buffer` is hashed with `computeSha256(file.buffer)` (`backend/src/utils/hash.js`) and streamed via HTTPS to Supabase Storage (`storageService.uploadBuffer`).
4. **Short-Lived Signed URLs for Delivery:** Authenticated downloads (`GET /api/files/:id/download`), inline previews (`GET /api/files/:id/preview`), and public share downloads (`GET /s/:token`) generate 60-second Supabase signed URLs (`createSignedUrl`), offloading file egress directly from Supabase Storage to the browser.

---

## 4. Multi-Tenancy, Auth & Non-Recursive RLS

### Request Isolation Pipeline
1. **Authentication (`backend/src/middleware/auth.js`):** `requireAuth` extracts `Authorization: Bearer <token>` and validates it against Supabase Auth using `supabaseAdmin.auth.getUser(token)`. It attaches only `{ id, email }` to `req.user` and explicitly ignores `user_metadata` for authorization.
2. **Tenant Context (`backend/src/middleware/tenantContext.js`):** `requireTenantMember` reads the tenant UUID from `req.params.id` (for `/api/tenants/:id/*`) or `X-Tenant-Id` (for `/api/files*`). If both exist and differ, it immediately returns `403 TENANT_ACCESS_DENIED`. It validates the UUID format and queries `public.tenant_members` for `(tenant_id, user_id)`. Non-members receive `403 TENANT_ACCESS_DENIED`.
3. **Role Enforcement:** Owner-only routes (such as `POST /api/tenants/:id/invite/regenerate`) also pass through `requireTenantOwner`, verifying `req.tenant.role === 'owner'`.
4. **File Route Parameter Protection:** `backend/src/routes/fileRoutes.js` wraps `requireTenantMember` (`wrapTenantMemberForFileRoute`) and `backend/src/routes/shareRoutes.js` names the file parameter `:fileId` so `requireTenantMember` never mistakes a file UUID in `req.params.id` for a tenant UUID.

### Database Defense-in-Depth (`supabase/migrations/002_rls_policies.sql`)
Row-Level Security is enabled on all 8 tables (`tenants`, `tenant_members`, `storage_blobs`, `files`, `file_versions`, `share_links`, `activity_logs`, `usage_snapshots`).
To prevent the classic PostgreSQL infinite recursion error when a `tenant_members` policy queries `tenant_members`, the helper functions `private.is_tenant_member(p_tenant_id)` and `private.is_tenant_owner(p_tenant_id)` are placed in an unexposed `private` schema and marked `SECURITY DEFINER` with `SET search_path = ''`.
Additionally, `supabase/migrations/003_storage_bucket.sql` enforces `storage.objects` policies verifying `(storage.foldername(name))[1]` matches a UUID where `private.is_tenant_member(...)` is true.

---

## 5. Data Model & Atomic Flows (`supabase/migrations/001_init_schema.sql`)

### Entity Relationships
- **`tenants`**: Club or department workspace (`type IN ('club', 'department')`, unique `invite_code`, `quota_bytes` default `15728640`).
- **`tenant_members`**: Maps `auth.users(id)` to `tenants(id)` with `role IN ('owner', 'member')`.
- **`storage_blobs`**: Content-addressed physical objects per tenant (`UNIQUE (tenant_id, sha256_hash)`, `storage_path` = `<tenant_id>/blobs/<sha256>.<ext>`, `size_bytes`, `ref_count`).
- **`files`**: Logical filenames per tenant (`UNIQUE (tenant_id, name)`), pointing to `current_version_id` and `current_version_number`.
- **`file_versions`**: Version history per file (`UNIQUE (file_id, version_number)`), referencing `blob_id` and recording `restored_from_version`.
- **`share_links`**: Expiring public share tokens (`token`, `version_id`, `expires_at`, `download_count`, `revoked_at`).
- **`activity_logs`**: Append-only audit log (`action IN ('upload', 'download', 'share', 'restore', 'delete')`, `actor_email`, `metadata`).
- **`usage_snapshots`**: Time-series records `(tenant_id, used_bytes, file_count, recorded_at)` powering the usage chart.

### Content-Addressed Deduplication & Quota Metering
- **Intra-Tenant Deduplication:** On upload, `fileService.uploadFile` computes `sha256Hash` and calls `check_tenant_quota_for_blob(p_tenant_id, p_sha256_hash, p_incoming_bytes)`.
- **Row-Level Concurrency Lock:** `check_tenant_quota_for_blob` locks the `tenants` row `FOR UPDATE` in PostgreSQL, while `fileService.js` also uses an in-process `withTenantLock` queue.
- **Measured Service Calculation:** `used_bytes` is the sum of `storage_blobs.size_bytes` where `ref_count > 0`. If an identical active blob already exists in the same tenant, `deduplicated = true`, `ref_count` is incremented, no duplicate object is uploaded to Supabase Storage, and `0` extra bytes are charged against the 15 MB quota.
- **Quota Rejection:** If `used_bytes + incoming_bytes > quota_bytes`, the backend throws `413 QUOTA_EXCEEDED` with exact `{ usedBytes, quotaBytes, incomingBytes, remainingBytes, excessBytes }`.
- **Upload Rollback:** If any database write fails after uploading a new object to Supabase Storage, `rollbackUploadState` removes the newly inserted DB rows and deletes the orphaned Storage object.

### 3-Version Retention & Restore
- Uploading an existing filename in the same tenant increments `current_version_number` and inserts a new `file_versions` row.
- `prune_old_file_versions(p_file_id, 3)` ranks versions by `version_number DESC`, deletes rows with `rn > 3`, decrements `storage_blobs.ref_count`, deletes blobs whose `ref_count <= 0`, and returns their `storage_path`s so `storageService.deleteObjects` removes them from Supabase Storage.
- Restoring an older version (`POST /api/files/:fileId/restore`) increments `blob.ref_count` **before** creating the new version (`vN+1` with `restored_from_version`) and pruning, ensuring the restored blob is never accidentally garbage-collected.

### 10-Minute Expiring Share Links
- `POST /api/files/:fileId/share` generates a 24-byte `crypto.randomBytes(24).toString('base64url')` token pinned to `file.current_version_id` with `expires_at = now + 600,000 ms`.
- `GET /s/:token/meta` and `GET /s/:token` are public (no auth header required):
  - Unknown token -> `404 SHARE_NOT_FOUND`
  - `revoked_at` set or `expires_at <= now` -> `410 GONE` (`SHARE_EXPIRED`)
  - Underlying file/version deleted or pruned (`ref_count <= 0`) -> `410 GONE` (`SHARE_VERSION_UNAVAILABLE`)
  - Valid download -> increments `download_count`, logs `download` with `actor_email = 'public-share'`, and redirects (`302`) to a 60-second signed Storage URL (or returns JSON when `?format=json`).
