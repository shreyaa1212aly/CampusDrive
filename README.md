# CampusDrive

> **Cloud Hackathon 2026 — Problem 3: CampusDrive**
> Fundamental Cloud Computing (25VA302) · ABES Engineering College, Ghaziabad

---

## 1. Project Overview

| Field | Details |
| :--- | :--- |
| **Project Name** | CampusDrive |
| **Student Name** | `Shreya Tiwari` |
| **University Roll Number** | `2500321540179` |
| **Section** | `[YOUR_SECTION]` |
| **Problem Chosen** | Problem 3 — CampusDrive |
| **Summary (14 words)** | Shared cloud file vault for ABES clubs with versioning, storage quotas, and expiring links. |

### Problem Statement & Key Features
ABES Engineering College clubs and departments need a centralized, secure workspace to share club documents, event posters, and reports without storing files on ephemeral PaaS server disks or leaking files across groups. CampusDrive solves this with a single shared multi-tenant deployment where each club or department operates inside an isolated workspace.

**Implemented Must-Have Features:**
- **Tenant Signup & RBAC:** Users create a `club` or `department` tenant (becoming `owner`) or join an existing tenant with an 8-character invite code (becoming `member`); owners can regenerate invite codes. Includes email verification enforcement and password reset (`/reset-password`).
- **Private Cloud Object Storage:** Files are buffered in memory via `multer.memoryStorage()` and persisted to a private Supabase Storage bucket (`campusdrive-vault`)—never written to the Node.js server disk.
- **Strict Tenant Isolation:** Every API request verifies both the Supabase Auth JWT (`requireAuth`) and membership in `tenant_members` (`requireTenantMember`), reinforced by non-recursive PostgreSQL Row-Level Security (RLS) on all 8 tables and `storage.objects`. Cross-tenant access returns `403 TENANT_ACCESS_DENIED`.
- **15 MB Measured Quota:** Uploads that would cross `15 MB` are rejected with HTTP `413 QUOTA_EXCEEDED` and exact byte counts (`usedBytes`, `quotaBytes`, `incomingBytes`, `remainingBytes`, `excessBytes`). Deleting a file reclaims unreferenced blobs and frees quota immediately.
- **File Versioning (Latest 3 Kept):** Re-uploading an existing filename increments the version (`v1`, `v2`, `v3`, ...), allows viewing and restoring prior versions, and automatically prunes versions beyond the latest `3` from PostgreSQL and Supabase Storage.
- **10-Minute Expiring Share Links:** Generates public `/s/:token` links expiring after `10 minutes`. Expired or revoked tokens return HTTP `410 GONE` (`SHARE_EXPIRED`); unknown tokens return `404 SHARE_NOT_FOUND`.
- **Tenant Activity Log & REST API:** Records `upload`, `download`, `share`, `restore`, and `delete` events with actor email and timestamp.

**Implemented Bonus Features:**
- **SHA-256 Deduplication:** Identical files within the same tenant share a single `storage_blobs` object (`ref_count`), stored once and counted once against the 15 MB quota.
- **Usage Chart Over Time:** Records `usage_snapshots` on workspace changes and renders an interactive SVG storage usage trend line (`UsageHistoryChart.jsx`) plus file-type breakdown (`FileTypeDistribution.jsx`).
- **In-Browser PDF & Image Previews:** `FilePreviewModal.jsx` renders short-lived signed URLs inline for `PDF`, `PNG`, and `JPG` files.

---

## 2. System Parameters

All hackathon parameters live in a single source-of-truth config file: [`backend/src/config/systemConfig.js`](backend/src/config/systemConfig.js) (and are served dynamically to the React UI via `GET /api/config`).

| Parameter | Required Value | Config Constant (`backend/src/config/systemConfig.js`) |
| :--- | :--- | :--- |
| **Quota per tenant** | `15 MB` (`15,728,640` bytes) | `TENANT_QUOTA_MB: 15`, `TENANT_QUOTA_BYTES: 15 * 1024 * 1024` |
| **Share-link expiry** | `10 minutes` (`600` seconds) | `SHARE_EXPIRY_MINUTES: 10`, `SHARE_EXPIRY_SECONDS: 600`, `SHARE_EXPIRY_MS: 600000` |
| **Versions kept** | `3` (older versions deleted automatically) | `MAX_VERSIONS_KEPT: 3` |
| **Allowed file types** | `PDF`, `PNG`, `JPG`, `DOCX` | `ALLOWED_EXTENSIONS: ['pdf', 'png', 'jpg', 'jpeg', 'docx']` + magic-byte validation |

---

## 3. Technical Architecture

Diagram source & exported submission artifacts: [`docs/architecture-diagram.mmd`](docs/architecture-diagram.mmd), [`docs/architecture-diagram.png`](docs/architecture-diagram.png), and [`docs/architecture-diagram.pdf`](docs/architecture-diagram.pdf). Deep dive: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

```mermaid
flowchart TB
  subgraph Client["Client Layer - Vercel Hobby (Edge CDN / Static SPA)"]
    Browser["User Browser - React 19 + Vite SPA (vercel.json)"]
    PublicUser["Anonymous Recipient Browser (/share/:token or /s/:token)"]
  end

  subgraph Backend["Application Layer - Render Free (Stateless Node.js 22 PaaS)"]
    API["Express API Server (backend/src/app.js)"]
    Health["GET /health and GET /api/config (systemConfig.js)"]
    AuthMW["Auth Middleware (requireAuth - Bearer JWT)"]
    TenantMW["Tenant Middleware (requireTenantMember - X-Tenant-Id)"]
    MemUpload["Multer memoryStorage() + Magic-Byte Validator + SHA-256 Hash"]
    Services["Stateless Services (tenant, file, version, share, storage, activity)"]
  end

  subgraph Supabase["Managed Cloud Platform - Supabase Free (DBaaS / IDaaS / Object Storage)"]
    SupaAuth["Supabase Auth (JWT Identity Provider)"]
    SupaDB["Supabase PostgreSQL (8 Tables + Non-Recursive RLS + Atomic RPCs)"]
    SupaStorage["Private Supabase Storage Bucket: campusdrive-vault"]
  end

  Browser -->|"HTTPS + Bearer JWT + X-Tenant-Id"| API
  PublicUser -->|"HTTPS GET /s/:token and /s/:token/meta"| API

  API --> Health
  API --> AuthMW
  AuthMW -->|"Verify JWT via getUser(token)"| SupaAuth
  AuthMW --> TenantMW
  TenantMW -->|"Verify membership in tenant_members"| SupaDB
  TenantMW --> MemUpload
  MemUpload --> Services

  Services -->|"RPC: quota check, version prune, delete reclaim"| SupaDB
  Services -->|"Upload buffer, delete unreferenced blobs, 60s signed URLs"| SupaStorage

  Browser -.->|"Direct browser download/preview via 60s Signed URL"| SupaStorage
  PublicUser -.->|"302 Redirect to 60s Signed URL (or 410 SHARE_EXPIRED)"| SupaStorage
```

### Cloud Layers, Hosting & Service Models

| Layer | Where It Runs | Service Model | Why This Model & Stack Choice |
| :--- | :--- | :--- | :--- |
| **Frontend (UI)** | **Vercel Hobby** (`frontend/`, built to `frontend/dist`) | **SaaS / PaaS Static Edge Hosting** | Serves the React 19 + Vite 6 SPA globally with HTTPS and `vercel.json` SPA rewrites (`/(.*) -> /index.html`), requiring zero server management. |
| **Backend (API)** | **Render Free** (`backend/src/server.js`, Node.js 22 + Express 4) | **PaaS (Stateless Web Container)** | Runs REST routing, `multer.memoryStorage()`, magic-byte checks, and SHA-256 hashing without VM administration. Stateless design guarantees zero data loss when Render sleeps or restarts containers. |
| **Database** | **Supabase Free** (PostgreSQL + 3 SQL migrations) | **DBaaS / PaaS** | Persists all 8 multi-tenant tables, B-tree indexes, non-recursive RLS (`private.is_tenant_member`), and atomic PL/pgSQL RPCs (`FOR UPDATE` quota locking, version pruning). Avoids Render Free Postgres's 30-day expiry. |
| **Object Storage** | **Supabase Storage** (`campusdrive-vault` private bucket) | **Cloud Object Storage (IaaS-backed SaaS)** | Stores deduplicated content-addressed blobs (`<tenant_id>/blobs/<sha256>.<ext>`) outside the app server and serves 60-second signed URLs directly to browsers. |
| **Authentication** | **Supabase Auth** | **IDaaS / SaaS** | Manages signup/login and JWT issuance; backend verifies tokens via `supabaseAdmin.auth.getUser(token)`. |

### Tech Stack Summary
- **Frontend:** React 19, Vite 6, React Router DOM 7, `@supabase/supabase-js`, `lucide-react`, custom glassmorphic CSS (`frontend/src/styles/glass.css`)
- **Backend:** Node.js 22 (`>=20.0.0`), Express 4, Multer (in-memory only), Helmet, CORS, `dotenv`, `@supabase/supabase-js`
- **Database & Storage:** PostgreSQL 15+ (Supabase), Row-Level Security (`private` schema helpers), Supabase Storage (`public = false`)
- **Testing & CI:** Node built-in test runner (`node --test`), Vitest + React Testing Library + jsdom, GitHub Actions (`.github/workflows/ci.yml`)

---

## 4. Proof of Zero Cost

Every cloud platform in CampusDrive runs strictly on a free, student-accessible tier:

| Service | Tier Used | Free Allowance | Watch-Outs / Guardrails |
| :--- | :--- | :--- | :--- |
| **Vercel** | **Hobby** (Free) | ~100 GB bandwidth & 100k function invocations/month | Pauses over limit; never auto-billed. |
| **Render** | **Free** Web Service | 750 instance hours/month | Sleeps after 15 min idle (~30–50s cold wake); ephemeral local disk unused. |
| **Supabase** | **Free** Plan | 500 MB PostgreSQL, 1 GB Storage, 5 GB egress, 50k MAUs | Pauses after 7 days of inactivity; open `/api/auth/me` periodically. |
| **Brevo** *(optional)* | **Free** Transactional SMTP | 300 transactional emails/day (signup verification & password reset) | Optional Custom SMTP in Supabase Auth to avoid Supabase's default 2/hr email cap. |
| **GitHub** | **Free** (Public Repo + Actions) | Unlimited public repos, 2,000 CI minutes/month | Runs `.github/workflows/ci.yml` secret scan, tests, and build. |

**Confirmation:** **No credit card or debit card was entered on any platform, and no paid or pay-as-you-go plan was started.**

---

## 5. Scaling to 800 Users

If all **800 ABES students** use CampusDrive concurrently (for example, submitting fest assets or checking club vaults right before an event):

### What Fails First on the Free Tier
1. **Render Free Single-Instance CPU, RAM (512 MB), and In-Process Lock:**
   - Every upload holds the entire file in RAM via `multer.memoryStorage()`. If 50 students upload 10 MB files simultaneously, Node.js heap/buffer memory exceeds **512 MB** and the container OOM-restarts.
   - `fileService.js` uses an in-process `tenantLocks` `Map` alongside PostgreSQL `FOR UPDATE`. Within one club, uploads queue serially; across multiple instances, the in-process map no longer coordinates across nodes (though PostgreSQL `FOR UPDATE` still preserves quota correctness).
2. **Supabase Free Connection Pool & 5 GB Egress:**
   - Direct Postgres connections can saturate under 800 simultaneous auth/query bursts, and downloading large files repeatedly can approach the 5 GB/month egress cap.
3. **Render Cold-Start Latency:**
   - If the Render container is asleep, the first burst of 800 requests stalls for ~30–50 seconds while Node boots.

### How Cloud Elasticity & Architectural Upgrades Handle 800+ Users
1. **Horizontal Stateless Elasticity:** Because CampusDrive stores zero state on local disk or in long-lived server memory, a PaaS autoscaler (or serverless functions) can spin up **N stateless API instances** behind a load balancer. Cross-instance quota integrity remains safe because `check_tenant_quota_for_blob` locks the tenant row in PostgreSQL using `SELECT ... FOR UPDATE`.
2. **Direct-to-Storage Presigned Uploads:** Moving file bytes off the Express server—where the API validates metadata/quota and issues a **presigned upload URL** directly to Supabase Storage (or S3)—removes the 512 MB RAM bottleneck from the API tier completely.
3. **Supavisor Connection Pooling & Edge Caching:** Routing backend database traffic through Supabase's **Supavisor** transaction pooler prevents connection exhaustion, while CDN caching on static Vercel assets and `GET /api/config` absorbs read spikes.

### Current Limitations & Future Improvements
- **Limitations:** Render Free sleeps after 15 minutes idle; Supabase Free pauses after 7 days idle; DOCX files do not render inline previews (download only); optional AI PDF summarization (`HF_API_TOKEN`) is wired only as schema/env placeholders (`ai_tags`, `ai_summary`) and is not yet implemented as a service.
- **Future Improvements:** Implement presigned direct-to-storage uploads, background virus/MIME scanning, share-link revocation UI, and Hugging Face Inference API auto-tagging for PDFs.

---

## 6. Setup and API

### Local Setup Instructions

1. **Prerequisites:** Node.js `>=20` (tested on Node 22) and a free [Supabase](https://supabase.com) project.
2. **Run SQL Migrations in Supabase SQL Editor (in order):**
   - `supabase/migrations/001_init_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_storage_bucket.sql`
3. **Install Dependencies:**
   ```bash
   npm run install:all
   ```
4. **Configure Environment Files:** Copy `backend/.env.example` into `backend/.env` and `frontend/.env.example` into `frontend/.env` (both match root `.env.example`; never commit `.env` files).
5. **Run Backend & Frontend Locally:**
   ```bash
   npm run dev:backend   # http://localhost:4000
   npm run dev:frontend  # http://localhost:5173
   ```
6. **Run Automated Tests & Production Build:**
   ```bash
   npm run test:backend    # Node --test (9 mocked integration/unit tests)
   npm run test:frontend   # Vitest + RTL (39 mocked component tests)
   npm run build:frontend  # Vite production bundle -> frontend/dist
   npm run test:e2e        # Playwright browser E2E (14 mocked API/Auth tests prepared)
   ```

### Evaluator Instructions
- **Once live URLs are populated (Section 7):**
  1. Open the Render `/health` URL first (allow ~30–50s if Render Free is waking from 15-min idle sleep) and confirm `{ "roll_no": "2500321540179", "problem": 3, "commit": "<sha>" }`, then inspect `/api/config` (`15 MB`, `10 min`, `3` versions).
  2. Open the Vercel frontend URL, register/sign in with two accounts (Owner + Member), create a workspace, copy the 8-character invite code, and join as Member with the second account.
  3. On `/files`, test rejecting a spoofed/unsupported file (magic-byte check), upload a valid PDF/PNG/JPG/DOCX, re-upload identical content to confirm SHA-256 deduplication, and verify `413 QUOTA_EXCEEDED` on an upload exceeding `15 MB`.
  4. Upload 4 versions of the same filename to confirm only the latest `3` remain, restore a prior version, and preview a PDF/image inline.
  5. Generate a `10-minute` share link, open `/share/:token` in an incognito window to download without login, then delete the file to confirm immediate quota reclamation and audit entries on `/activity`.
- **Offline / Local Mocked Verification (works without live Supabase credentials):**
  Run `npm run test:backend`, `npm run test:frontend`, and `npm run build:frontend`. (All suites mock Supabase/fetch; see Testing & Verification Status below for live DB blocker details.)

### Environment Variable Names (from `.env.example`)
*Note: Only variable names are listed below—never store secrets in Git.*

- **Backend (`backend/.env` / Render):**
  - `PORT`, `NODE_ENV`, `FRONTEND_URL`
  - `STUDENT_ROLL_NO`, `GIT_COMMIT_SHA` *(Render auto-injects `RENDER_GIT_COMMIT`)*
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`
  - `HF_API_TOKEN`, `HF_SUMMARY_MODEL` *(optional future AI bonus placeholders)*
- **Frontend (`frontend/.env` / Vercel):**
  - `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

### Cloud Deployment Summary
Full step-by-step zero-cost deployment instructions for **Supabase Free**, **Render Free** (`render.yaml`), and **Vercel Hobby** (`vercel.json`) are documented in [`DEPLOYMENT.md`](DEPLOYMENT.md).

### REST API Endpoints (`docs/API_CONTRACT.md`)

Authenticated routes require `Authorization: Bearer <supabase_access_token>`. Tenant-scoped routes require `X-Tenant-Id: <tenant_uuid>`.

| Method & Path | Auth / Scope | Purpose & Key Responses |
| :--- | :--- | :--- |
| `GET /health` | Public | Mandatory hackathon health check -> `200 { roll_no, problem: 3, commit }` |
| `GET /api/config` | Public | Returns centralized `systemConfig.js` parameters |
| `GET /api/auth/me` | Bearer JWT | Returns `{ user, memberships }` |
| `POST /api/tenants` | Bearer JWT | Creates `club` or `department` tenant; creator becomes `owner` -> `201` |
| `POST /api/tenants/join` | Bearer JWT | Joins tenant via `{ inviteCode }` as `member` -> `200` |
| `POST /api/tenants/:id/invite/regenerate` | JWT + Owner | Regenerates workspace invite code -> `200 { inviteCode }` |
| `GET /api/tenants/:id/usage` | JWT + Member | Returns quota metrics, dedup savings, and `usageHistory` snapshots -> `200` |
| `GET /api/tenants/:id/activity` | JWT + Member | Returns tenant audit trail (`upload`, `download`, `share`, `restore`, `delete`) -> `200` |
| `GET /api/tenants/:id/members` | JWT + Member | Lists workspace members and roles -> `200` |
| `GET /api/tenants/:id/shares` | JWT + Member | Lists generated share links and expiry status -> `200` |
| `POST /api/files` | JWT + Member | Uploads `multipart/form-data` (`file`), checks magic bytes, SHA-256 dedup, 15 MB quota (`413` if exceeded), retains max `3` versions -> `201` |
| `GET /api/files` | JWT + Member | Lists tenant files with active version metadata -> `200` |
| `GET /api/files/:id/versions` | JWT + Member | Lists up to `3` latest versions for a file -> `200` |
| `POST /api/files/:id/restore` | JWT + Member | Restores `{ versionId }` as new active version, prunes beyond `3`, logs `restore` -> `200` |
| `GET /api/files/:id/download` | JWT + Member | Returns 60s signed download URL and logs `download` -> `200` |
| `GET /api/files/:id/preview` | JWT + Member | Returns 60s inline signed preview URL for `PDF`, `PNG`, `JPG` -> `200` |
| `DELETE /api/files/:id` | JWT + Member | Deletes file, decrements/cleans unreferenced Storage blobs, frees quota -> `200` |
| `POST /api/files/:id/share` | JWT + Member | Creates `10-minute` expiring share link pinned to current version -> `201` |
| `GET /s/:token` | Public | `302` redirect to signed download URL (or `?format=json`), `404` if unknown, `410` if expired/pruned |
| `GET /s/:token/meta` | Public | Returns share file metadata (`fileName`, `sizeBytes`, `mimeType`, `expiresAt`) or `410` |

### Testing & Verification Status
All automated suites pass locally using mocked Supabase/fetch layers:
- **Backend (`npm run test:backend`):** **9 / 9 tests passed** across `backend/tests/` (`authTenant.test.js`, `storageMigrations.test.js`, `systemConfig.test.js`, `wave2VaultSharing.test.js`) using mocked Supabase admin clients (`node --test`).
- **Frontend (`npm run test:frontend`):** **9 test files / 39 tests passed** across `frontend/tests/` using Vitest, React Testing Library, jsdom, and mocked `fetch`/Supabase clients.
- **Frontend Production Build (`npm run build:frontend`):** **Passed** (`vite build` -> `frontend/dist`).
- **Browser E2E (`npm run test:e2e`):** **Mocked suite prepared** — 14 Playwright tests in `e2e/campusdrive.spec.js` against a mocked API/Auth server (`e2e/mockServer.js`).
- **Live Integration Status:** Live Supabase signup and email confirmation (`nuwtuyzaxnxctkosvlxr`) are verified, while live `/api/auth/me` and file/tenant database queries remain **blocked by Postgres error `42501` (insufficient table/schema grants)** pending maintainer execution of the `GRANT` block in `supabase/migrations/002_rls_policies.sql` (Section 1B) and runtime `SUPABASE_SERVICE_ROLE_KEY` verification. Cloud deployment to **Render** and **Vercel** is also pending (follow [`DEPLOYMENT.md`](DEPLOYMENT.md)).

---

## 7. Important Links

| Resource | URL / Status |
| :--- | :--- |
| **Live Demo (Vercel Frontend)** | `[PENDING DEPLOYMENT — e.g. https://campusdrive.vercel.app]` |
| **Backend Health Endpoint (`/health`)** | `[PENDING DEPLOYMENT — e.g. https://campusdrive-api.onrender.com/health]` |
| **Public GitHub Repository** | `[PENDING GITHUB REPO URL]` |
| **Demo Video (2–3 min, Unlisted YouTube / Drive)** | `[PENDING DEMO VIDEO URL]` |
| **Architecture Diagram (PNG / PDF)** | [`docs/architecture-diagram.png`](docs/architecture-diagram.png) · [`docs/architecture-diagram.pdf`](docs/architecture-diagram.pdf) · Source: [`docs/architecture-diagram.mmd`](docs/architecture-diagram.mmd) |
| **Submission Checklist & Demo Script** | [`docs/SUBMISSION_CHECKLIST.md`](docs/SUBMISSION_CHECKLIST.md) · [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) |

---

## 8. Declaration

I declare that **CampusDrive** is my own individual work completed for **Cloud Hackathon 2026 (Fundamental Cloud Computing — 25VA302)**, and that I can explain every file, database policy, and cloud architecture decision in the repository.

**AI Tools Used (Declared Transparently):**
- **AI Coding & Review Assistants (including Antigravity):** Used for architecture review, defect fixing, backend/frontend scaffolding, SQL migration drafting, mocked test creation, and documentation. Outputs were verified via automated local mocked tests (`node --test`, Vitest, `vite build`); human review and sign-off remain required for security, database permissions/RLS, and live deployment decisions.
