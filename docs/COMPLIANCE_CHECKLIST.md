# CampusDrive — Hackathon Compliance Checklist & Traceability Matrix

Maps every requirement from **Cloud Hackathon 2026 — Problem 3: CampusDrive** (Pages 1–3) to exact repository files and honest verification status.

> **Honesty & Verification Legend:**
> - **Verified (Mocked):** Covered by automated backend (`node --test`: 9/9 passing) and frontend (`vitest`: 39/39 passing across 9 files) test suites using mocked Supabase/fetch clients, plus production bundle verification (`vite build`). Playwright Edge E2E suite (`e2e/campusdrive.spec.js`, 14 mocked tests against `e2e/mockServer.js`) is prepared in-repo.
> - **Verified (Code / Static):** Confirmed directly in repository source, SQL migrations, exported architecture artifacts, or CI configuration.
> - **Blocked (`42501` DB Grants):** Live Supabase signup/email confirmation is verified, but live DB/API queries remain blocked by Postgres `42501` until `GRANT` statements in `002_rls_policies.sql` are run in Supabase SQL Editor.
> - **Pending Live Deployment:** Requires live Render and Vercel provisioning, GitHub repo URL, and Demo Video URL (not yet deployed/submitted).

---

## 1. System Parameters (PDF Page 1)

| Requirement | Required Value | Implementation File(s) | Status |
| :--- | :--- | :--- | :--- |
| Single config file | Centralized config | `backend/src/config/systemConfig.js`, exposed via `GET /api/config` (`healthRoutes.js`) | Verified (Mocked) |
| Quota per tenant | `15 MB` (`15,728,640` bytes) | `SYSTEM_CONFIG.TENANT_QUOTA_MB` / `TENANT_QUOTA_BYTES`, `001_init_schema.sql` (`quota_bytes`) | Verified (Mocked) |
| Share-link expiry | `10 minutes` (`600` seconds) | `SYSTEM_CONFIG.SHARE_EXPIRY_MINUTES` / `SHARE_EXPIRY_SECONDS` / `SHARE_EXPIRY_MS`, `shareService.js` | Verified (Mocked) |
| Versions kept | `3` (older deleted automatically) | `SYSTEM_CONFIG.MAX_VERSIONS_KEPT`, `prune_old_file_versions` RPC, `versionService.js` | Verified (Mocked) |
| Allowed file types | `PDF`, `PNG`, `JPG`, `DOCX` | `SYSTEM_CONFIG.ALLOWED_EXTENSIONS`, `fileValidation.js` (extension + MIME + magic bytes), `003_storage_bucket.sql` | Verified (Mocked) |

---

## 2. Must-Have Features (PDF Page 1)

| Must-Have Feature | Implementation Details & Files | Status |
| :--- | :--- | :--- |
| **Tenant signup & roles (`owner`, `member`)** | `POST /api/tenants` (`owner`), `POST /api/tenants/join` (`member` via 8-char invite code), `POST /api/tenants/:id/invite/regenerate` (`requireTenantOwner`) in `tenantRoutes.js` & `tenantService.js`; UI in `CreateWorkspacePage.jsx`, `JoinWorkspacePage.jsx`, `MembersPage.jsx`. | Verified (Mocked) |
| **Cloud object storage upload (never server disk)** | `uploadMiddleware.js` uses `multer.memoryStorage()` only; `storageService.js` uploads buffers to private Supabase bucket `campusdrive-vault` (`<tenantId>/blobs/<sha256>.<ext>`). | Verified (Mocked) |
| **Tenant isolation (IDOR protection)** | `auth.js` (`requireAuth`) + `tenantContext.js` (`requireTenantMember`, `403 TENANT_ACCESS_DENIED`), `.eq('tenant_id', tenantId)` in all services, plus non-recursive RLS in `002_rls_policies.sql` & `003_storage_bucket.sql`. | Verified (Mocked) |
| **Quota meter & immediate reclaim on delete** | `check_tenant_quota_for_blob` RPC (`FOR UPDATE`), `fileService.js` returns `413 QUOTA_EXCEEDED` with exact `{ usedBytes, quotaBytes, incomingBytes, remainingBytes, excessBytes }`; `delete_file_and_reclaim` frees quota and deletes Storage objects immediately; UI in `QuotaMeter.jsx`. | Verified (Mocked) |
| **Expiring share links** | `POST /api/files/:fileId/share` (`shareService.js`), `GET /s/:token` & `GET /s/:token/meta` (`shareRoutes.js`), returns `410 GONE` (`SHARE_EXPIRED`) after 10 min, `404` for invalid tokens; UI in `ShareLinkModal.jsx`, `SharePublicPage.jsx`, `SharedLinksPage.jsx`. | Verified (Mocked) |
| **Versioning (view, restore, max 3 kept, quota counts versions)** | `fileService.js` increments `version_number` on same filename, `versionService.js` & `prune_old_file_versions` retain latest `3`, `POST /api/files/:fileId/restore` creates new active version; UI in `VersionHistoryPanel.jsx` & `VersionsPage.jsx`. | Verified (Mocked) |
| **Activity log per tenant** | `activityService.js` logs `upload`, `download`, `share`, `restore`, `delete` with `actor_email` and timestamp into `activity_logs`; `GET /api/tenants/:id/activity`; UI in `ActivityLogsPage.jsx`. | Verified (Mocked) |
| **REST API documented in README** | `docs/API_CONTRACT.md` & `README.md` Section 6 document `POST /api/files`, `GET /api/files`, `POST /api/files/:id/share`, `GET /s/:token`, `GET /api/tenants/:id/usage`, and all supporting routes. | Verified (Code / Static) |

---

## 3. Bonus & Optional AI Features (PDF Page 1)

| Feature | Implementation Details & Files | Status |
| :--- | :--- | :--- |
| **Deduplication (Bonus)** | `hash.js` (`computeSha256`), `storage_blobs` (`UNIQUE (tenant_id, sha256_hash)`, `ref_count`), `check_tenant_quota_for_blob` counts identical blobs once per tenant. | Verified (Mocked) |
| **Usage chart over time (Bonus)** | `usage_snapshots` table appended on tenant creation, upload, restore, and delete; rendered in `UsageHistoryChart.jsx` & `StorageUsagePage.jsx`. | Verified (Mocked) |
| **PDF & Image browser preview (Bonus)** | `GET /api/files/:id/preview` generates 60s inline signed URL; `FilePreviewModal.jsx` renders `<iframe>` for PDF and `<img>` for PNG/JPG. | Verified (Mocked) |
| **Optional AI PDF tags/summary** | `ai_tags`/`ai_summary` DB columns (`001_init_schema.sql`) and `HF_API_TOKEN`/`HF_SUMMARY_MODEL` env vars (`env.js`) exist as placeholders; inference call not implemented. | Not Implemented (Optional) |

---

## 4. Deployment, Zero-Cost & Submission Rules (PDF Pages 1–3)

| Rule | Repository Evidence | Status |
| :--- | :--- | :--- |
| **Mandatory `GET /health` endpoint** | `backend/src/routes/healthRoutes.js` returns `{ roll_no, problem: 3, commit }`. | Verified (Code / Static); Live endpoint Pending Deployment |
| **Stateless PaaS & no secrets in repo** | `.gitignore`, `.env.example`, `.github/workflows/ci.yml` secret scan (`service_role` & `.env` check), `multer.memoryStorage()`. | Verified (Code / Static) |
| **Zero-cost platform blueprint** | `render.yaml` (Render Free web service only—no 30-day Render Postgres), `vercel.json` (Vercel Hobby SPA), `supabase/migrations/` (Supabase Free). | Verified (Code / Static) |
| **README follows exact Page 3 8-section template** | `README.md` Sections 1–8 match Page 3 order verbatim. | Verified (Code / Static) |
| **Architecture diagram (PNG or PDF)** | `docs/architecture-diagram.mmd` exported to `docs/architecture-diagram.png` and `docs/architecture-diagram.pdf`. | Exported (Pending Form Submission) |
| **Live Supabase DB integration (`42501` grants)** | Live signup/email confirmation verified; live `/api/auth/me` and tenant/file queries blocked by Postgres `42501` until the `GRANT` block in `supabase/migrations/002_rls_policies.sql` is executed. | Blocked (`42501` DB Grants) |
| **Live URLs, GitHub repo & 2–3 min Demo Video** | `DEPLOYMENT.md` & `docs/DEMO_SCRIPT.md` prepared; Render/Vercel deployment URLs, GitHub repo URL, and Demo Video URL remain `[PENDING ...]` in `README.md`. | Pending Live Deployment |
| **Viva readiness (3 min, 800 users, live edit)** | `docs/VIVA_GUIDE.md` & `README.md` Section 5 cover every file, 800-user scaling, and live `systemConfig.js` edit drill. | Verified (Code / Static) |
