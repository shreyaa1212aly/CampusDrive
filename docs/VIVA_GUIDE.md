# CampusDrive — 3-Minute Viva Preparation Guide

> **Viva Format (from Hackathon PDF Page 3):**
> - **Duration:** 3 minutes per student.
> - **3 Tasks:**
>   1. Explain **any file or feature** picked by the evaluator.
>   2. Explain how CampusDrive handles **800 concurrent ABES users**.
>   3. Make **one small live code change** (usually changing a parameter in `systemConfig.js`) and redeploy/verify while they watch.

---

## 1. Quick Mental Map (Explain Any File in 20 Seconds)

### Backend (`backend/src/`)
| File | What It Does (One-Liner for Viva) |
| :--- | :--- |
| `config/systemConfig.js` | **Single source of truth** for all Problem 3 constants (`15 MB`, `10 min`, `3` versions, `PDF/PNG/JPG/DOCX`, `campusdrive-vault`, `60s` signed URL TTL). |
| `config/env.js` | Loads environment variables cleanly with zero hardcoded secrets; reads `RENDER_GIT_COMMIT` / `GIT_COMMIT_SHA` for `GET /health`. |
| `config/supabase.js` | Initializes the Supabase admin client using `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. |
| `app.js` & `server.js` | Configures `helmet`, `cors` (exact `FRONTEND_URL`), `express.json()`, mounts all 5 route modules, and binds `env.port`. |
| `middleware/auth.js` | Extracts `Authorization: Bearer <token>`, validates JWT via `supabaseAdmin.auth.getUser(token)`, attaches `{ id, email }` to `req.user`. |
| `middleware/tenantContext.js` | Checks `X-Tenant-Id` (or `:id`), rejects header/param mismatches, queries `tenant_members` in Postgres, returns `403 TENANT_ACCESS_DENIED` on cross-tenant access, and checks `owner` role via `requireTenantOwner`. |
| `middleware/uploadMiddleware.js` | Uses `multer.memoryStorage()` so uploaded bytes **never touch local server disk**. Caps buffer at `2 * 15 MB` (`30 MB`) so `fileService` can return exact `413 QUOTA_EXCEEDED` details. |
| `utils/fileValidation.js` | Sanitizes filename (`path.basename`), checks extension + MIME, and inspects **magic bytes** (`%PDF-`, PNG signature, JPEG `FF D8 FF`, DOCX ZIP + `[Content_Types].xml` + `word/`). |
| `utils/hash.js` | Computes SHA-256 digest (`computeSha256`) of the in-memory `Buffer` for intra-tenant deduplication. |
| `services/storageService.js` | Talks to private Supabase Storage bucket (`campusdrive-vault`) using path `<tenantId>/blobs/<sha256>.<ext>`; creates 60s signed download/preview URLs and deletes unreferenced objects. |
| `services/tenantService.js` | Creates tenants (`owner`), joins via 8-char invite code (`member`), regenerates codes, computes usage/dedup metrics (`get_tenant_usage`), and fetches `activity_logs` & `usage_snapshots`. |
| `services/fileService.js` | Orchestrates upload with per-tenant lock, `check_tenant_quota_for_blob` RPC, deduplication, DB rollback on failure, version pruning, listing, signed URLs, and atomic delete (`delete_file_and_reclaim`). |
| `services/versionService.js` | Lists up to 3 latest versions and restores older versions by incrementing `blob.ref_count` before creating `vN+1` and pruning beyond 3. |
| `services/shareService.js` | Generates 24-byte `base64url` share tokens valid for `10 minutes`, resolves public `/s/:token` downloads (`302` signed URL), and returns `410 SHARE_EXPIRED` after expiry. |
| `services/activityService.js` | Appends immutable audit log rows (`upload`, `download`, `share`, `restore`, `delete`). |

### Database (`supabase/migrations/`)
| File | What It Does |
| :--- | :--- |
| `001_init_schema.sql` | Creates 8 tables (`tenants`, `tenant_members`, `storage_blobs`, `files`, `file_versions`, `share_links`, `activity_logs`, `usage_snapshots`), B-tree indexes, and 4 atomic PL/pgSQL RPCs (`get_tenant_usage`, `check_tenant_quota_for_blob`, `prune_old_file_versions`, `delete_file_and_reclaim`). |
| `002_rls_policies.sql` | Enables RLS on all 8 tables and defines `SECURITY DEFINER` helpers in an unexposed `private` schema (`private.is_tenant_member`, `private.is_tenant_owner`) to avoid infinite recursion on `tenant_members`. |
| `003_storage_bucket.sql` | Creates private bucket `campusdrive-vault` (`public = false`) and `storage.objects` RLS policies checking `foldername(name)[1]` matches a member's tenant UUID. |

### Frontend (`frontend/src/`)
| File | What It Does |
| :--- | :--- |
| `context/AuthContext.jsx` | Manages Supabase session, fetches `/api/auth/me` memberships and `/api/config` system parameters, stores active tenant selection. |
| `lib/apiClient.js` & `services/vaultApi.js` | Sends `Authorization: Bearer <token>` and `X-Tenant-Id` headers cleanly to the Express backend, parsing structured error codes like `413 QUOTA_EXCEEDED` and `403 TENANT_ACCESS_DENIED`. |
| `pages/` & `components/` | 14 routed pages (`DashboardPage`, `FilesPage`, `VersionsPage`, `SharedLinksPage`, `ActivityLogsPage`, `MembersPage`, `StorageUsagePage`, `SharePublicPage`, etc.) + `QuotaMeter`, `UsageHistoryChart`, `FilePreviewModal`, `VersionHistoryPanel`, `ShareLinkModal`. |

---

## 2. Common Viva Questions & Crisp Answers

### Q1: Why not store files in an `uploads/` folder on Render?
> "Render Free uses ephemeral containers whose local filesystem is wiped on every 15-minute sleep, restart, or redeploy. Using `multer.memoryStorage()` keeps uploads in RAM only during the request and writes blobs directly to Supabase Storage (`campusdrive-vault`), keeping the backend 100% stateless."

### Q2: How do you prevent a student from accessing another club's file by changing the URL or ID?
> "We enforce defense-in-depth at three layers:
> 1. `requireAuth` validates the Supabase JWT signature (`getUser(token)`).
> 2. `requireTenantMember` checks `tenant_members` in PostgreSQL for `(req.user.id, X-Tenant-Id)` and rejects non-members with `403 TENANT_ACCESS_DENIED`. Every file query also filters by `.eq('tenant_id', tenantId)` and `fileRoutes.js` wraps `:id` so a file ID can never spoof a tenant ID.
> 3. PostgreSQL RLS and `storage.objects` folder policies verify `private.is_tenant_member(tenant_id)`."

### Q3: Why is `private.is_tenant_member()` in a `private` schema with `SECURITY DEFINER`?
> "If an RLS policy on `tenant_members` directly runs `SELECT ... FROM tenant_members`, PostgreSQL triggers infinite recursion because that query invokes the same RLS policy again. Putting `is_tenant_member` in a non-exposed `private` schema with `SECURITY DEFINER` bypasses the recursive check safely while `SET search_path = ''` prevents search-path injection."

### Q4: How do deduplication and 15 MB quota work together?
> "Each file buffer is hashed with SHA-256. `check_tenant_quota_for_blob` locks the tenant row `FOR UPDATE` and sums `storage_blobs.size_bytes` where `ref_count > 0`. If that exact SHA-256 already exists in the same tenant, `deduplicated` is true, `ref_count` increments by 1, no duplicate file is uploaded to Storage, and 0 extra bytes are charged. Otherwise, if `used + incoming > 15 MB`, the API returns HTTP `413 QUOTA_EXCEEDED` with the exact byte breakdown."

### Q5: How does 3-version retention and restore avoid deleting a blob in use?
> "When a 4th version is uploaded, `prune_old_file_versions` deletes versions with `ROW_NUMBER() > 3`, decrements `storage_blobs.ref_count`, and only deletes Storage objects whose `ref_count <= 0`. During `restoreVersion`, we increment `ref_count` **before** inserting the restored version and running `pruneOldVersions`, so even if the restored version was the oldest one, its blob stays alive."

### Q6: How do 10-minute share links work without authentication?
> "`POST /api/files/:fileId/share` creates a random 24-byte `base64url` token in `share_links` pinned to `current_version_id` with `expires_at = now + 10 minutes`. `GET /s/:token` is public: if `now > expires_at` or `revoked_at` is set, it returns HTTP `410 GONE` (`SHARE_EXPIRED`). If valid, it logs `public-share` download and redirects (`302`) to a 60-second signed Supabase Storage URL."

### Q7: What happens if all 800 ABES students hit CampusDrive at once?
> "**What fails first:** Render Free's single container has 512 MB RAM and sleeps after 15 min idle. Because `multer.memoryStorage()` buffers files in Node RAM, ~50 concurrent 10 MB uploads would OOM-crash the process, and Supabase Free's direct Postgres connections / 5 GB egress would saturate.
> **How elasticity solves it:** Because the backend is stateless, we can horizontally scale to multiple containers behind a load balancer (Postgres `FOR UPDATE` still keeps quotas atomic across nodes), move uploads to direct-to-storage presigned URLs so file bytes bypass API RAM, and route DB queries through Supabase's Supavisor connection pooler."

---

## 3. Live Parameter-Change Drill (For Viva Demo)

If the evaluator says: *"Change the quota from 15 MB to 20 MB (or share expiry from 10 minutes to 5 minutes) and show me live"*:

1. **Open the single config file:** `backend/src/config/systemConfig.js`.
2. **Edit the single constant:**
   - Example (quota): change `TENANT_QUOTA_MB: 15` and `TENANT_QUOTA_BYTES: 15 * 1024 * 1024` -> `20` and `20 * 1024 * 1024` (note: if updating existing DB tenants' `quota_bytes` column in Supabase, note `tenants.quota_bytes` defaults to `15728640` at creation, whereas `/api/config` and new tenants immediately reflect `systemConfig.js`).
   - Example (share expiry): change `SHARE_EXPIRY_MINUTES: 10`, `SHARE_EXPIRY_SECONDS: 10 * 60`, `SHARE_EXPIRY_MS: 10 * 60 * 1000` -> `5`.
   - Example (versions kept): change `MAX_VERSIONS_KEPT: 3` -> `2` or `5`.
3. **Run local check (if demonstrating locally):**
   ```bash
   npm run test:backend
   ```
   *(Note: `backend/tests/systemConfig.test.js` specifically asserts the hackathon values `15`, `10`, `3`—explain that to the evaluator if running tests after modifying the constant!)*
4. **Push & Redeploy (ONLY when asked by the evaluator during viva—never between submission deadline and evaluation):**
   - Commit and push to `main` -> Render auto-deploys (`autoDeploy: true` in `render.yaml`).
   - Verify live at `GET https://<your-render-url>/api/config` and `GET https://<your-render-url>/health` (confirming the new 7-character `commit` SHA matches!).
