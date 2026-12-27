# CampusDrive — Submission Form Copy-Paste Answers

> Copy each block below directly into the **Cloud Hackathon 2026** submission form. Replace every `[PENDING ...]` placeholder with your real verified value before submitting. Do **not** fabricate URLs, credentials, or live verification claims.

---

### Project Title & Problem
```text
CampusDrive — Cloud Hackathon 2026 (Problem 3: CampusDrive)
```

### Student Details
- **Name:** `Shreya Tiwari`
- **University Roll Number:** `2500321540179`
- **Section:** `[PENDING — YOUR_SECTION]`

---

### Concise Project Summary (Copy-Paste)
```text
CampusDrive is a stateless, multi-tenant cloud file vault built for ABES Engineering College clubs and departments. Each workspace operates in an isolated tenant with owner/member RBAC, storing files exclusively in private cloud object storage (never on server disk) with enforced 15 MB quotas, SHA-256 deduplication, 3-version retention with safe restore, magic-byte file validation, and 10-minute expiring public share links.
```

### Key Technical Highlights
- **Multi-Tenant RBAC & RLS:** `owner`/`member` roles via 8-character invite codes; JWT + `tenant_members` checks in Express middleware plus non-recursive PostgreSQL RLS (`private.is_tenant_member` / `private.is_tenant_owner`) and tenant-prefixed `storage.objects` policies.
- **Measured 15 MB Quota & Immediate Reclaim:** Enforced via `check_tenant_quota_for_blob` (`413 QUOTA_EXCEEDED` with exact byte breakdown) and `delete_file_and_reclaim` (deletes unreferenced Storage blobs immediately on file delete).
- **Intra-Tenant SHA-256 Deduplication:** Identical content within a tenant shares one `storage_blobs` record (`ref_count`), stored once and counted once against the 15 MB quota.
- **3-Version Retention & Safe Restore:** Re-uploading a filename creates `v2`, `v3`, `v4`, pruning versions beyond the latest `3` automatically; restore increments `ref_count` before creating the new version and pruning so shared blobs are preserved.
- **Magic-Byte Validation & Stateless Uploads:** `multer.memoryStorage()` only (zero server disk writes); validates extension, MIME, and file headers for `PDF`, `PNG`, `JPG`, and `DOCX`.
- **10-Minute Expiring Share Links:** Public `/s/:token` & `/share/:token` downloads redirect (`302`) to 60-second signed Storage URLs; expired/revoked tokens return `410 GONE` (`SHARE_EXPIRED`), unknown tokens return `404`.

---

### Cloud Services Summary (Zero-Cost Proof)
```text
All services run on free tiers with no credit card entered and no paid/PAYG plan enabled:
- Vercel Hobby (Free): React 19 + Vite static SPA edge hosting.
- Render Free: Stateless Node.js 22 / Express REST API (750 hrs/month; sleeps after 15 min idle, ~30-50s cold start; local disk unused).
- Supabase Free: PostgreSQL database (8 tables + RLS + RPCs), Supabase Auth (JWT), and private Storage bucket `campusdrive-vault`.
- Brevo Free SMTP (optional): Transactional email relay (300 emails/day) to avoid Supabase Auth's default 2/hr email cap.
- GitHub Free: Public repository and GitHub Actions CI.
```

---

### Architecture Diagram
- **PNG:** `docs/architecture-diagram.png`
- **PDF:** `docs/architecture-diagram.pdf`
- **Source (Mermaid):** `docs/architecture-diagram.mmd`

### Demo Video
- **Recording Script (2:50 runtime):** `docs/DEMO_SCRIPT.md`
- **Video URL (Unlisted YouTube / Google Drive view access):** `[PENDING DEMO VIDEO URL]`

---

### Evaluator Instructions (Copy-Paste)
```text
Live URLs (replace placeholders after deployment):
- Frontend (Vercel): [PENDING LIVE VERCEL FRONTEND URL]
- Backend Health (Render): [PENDING LIVE RENDER /health URL]
- Backend Config: [PENDING LIVE RENDER /api/config URL]
- Evaluator Test Login: [PENDING EVALUATOR TEST EMAIL / PASSWORD — create dedicated non-admin test account after unblocking live Supabase; do not commit real passwords to Git]

Note: Render Free sleeps after 15 minutes of inactivity. Allow ~30-50 seconds on the first request to /health to wake the container.

Recommended Live Test Flow:
1. Open GET /health -> verify { roll_no: "2500321540179", problem: 3, commit: "<sha>" } and GET /api/config (15 MB, 10 min, 3 versions).
2. Sign in (or register two accounts: Owner + Member), create a workspace, copy the 8-char invite code, and join as Member from the second account.
3. On /files, verify magic-byte rejection using a plain text file renamed to .pdf, upload a valid PDF/PNG/JPG/DOCX, re-upload identical content to verify SHA-256 deduplication, and test an upload exceeding 15 MB (413 QUOTA_EXCEEDED).
4. Upload 4 versions of the same filename to confirm only the latest 3 remain, restore an older version, and test inline preview for PDF/PNG/JPG.
5. Generate a 10-minute share link, open /share/:token in an incognito window to download without login, then delete the file and confirm immediate quota reclaim and audit entries on /activity.

Offline / Local Mocked Verification (no live Supabase credentials needed):
  npm run test:backend    # 9/9 passed (node --test, mocked Supabase client)
  npm run test:frontend   # 39/39 passed across 9 files (Vitest + RTL, mocked fetch/Supabase)
  npm run build:frontend  # Vite production build passed (frontend/dist)
  npm run test:e2e        # 14 mocked Playwright tests prepared in e2e/campusdrive.spec.js
```

---

### AI Tools Disclosure (Copy-Paste)
```text
AI coding and review assistants (including Antigravity) were used during development for architecture review, defect fixing, code scaffolding, SQL migration drafting, mocked test creation, and documentation. All automated test results reported are from local mocked suites (backend 9/9, frontend 39/39, Vite build passing). Human review and sign-off are required for security controls, database permissions/RLS, and live deployment decisions.
```

---

### Honest Status & Known Limitations
```text
- Local mocked verification: Backend 9/9 passing, Frontend 39/39 passing (9 files), Vite production build passing, Playwright mocked E2E suite prepared (14 tests against e2e/mockServer.js).
- Live database blocker: Live Supabase signup/email confirmation is verified, but live /api/auth/me and DB queries are currently BLOCKED by PostgreSQL error 42501 (permission denied) pending maintainer execution of the GRANT statements in supabase/migrations/002_rls_policies.sql (Section 1B) and runtime SUPABASE_SERVICE_ROLE_KEY verification.
- Not claimed: No live deployed DB end-to-end verification is claimed yet. CampusDrive is not claimed to be bug-free or unhackable.
- Architectural/tier limitations: Render Free sleeps after 15 min idle (~30-50s wake) with 512 MB RAM (in-memory Multer upload cap 30 MB); Supabase Free pauses after 7 days idle; DOCX files are download-only (no inline preview); optional AI PDF tagging/summarization is schema/env placeholder only; restoreVersion is not yet serialized under withTenantLock; share revocation UI/endpoint is not yet implemented; multi-instance horizontal scaling would require a single transactional quota-reservation RPC.
```

---

## All Missing Submission Inputs / Links

| Input / Field | Placeholder to Replace |
| :--- | :--- |
| **Section** | `[PENDING — YOUR_SECTION]` |
| **Public GitHub Repo URL** | `[PENDING GITHUB REPO URL]` |
| **Live Frontend URL (Vercel Hobby)** | `[PENDING LIVE VERCEL FRONTEND URL]` |
| **Live Backend `/health` URL (Render Free)** | `[PENDING LIVE RENDER /health URL]` |
| **Live Backend `/api/config` URL (Render Free)** | `[PENDING LIVE RENDER /api/config URL]` |
| **Demo Video URL (2–3 min, Unlisted)** | `[PENDING DEMO VIDEO URL]` |
| **Evaluator Test Login (optional, non-admin)** | `[PENDING EVALUATOR TEST EMAIL / PASSWORD]` |
| **Live Supabase `42501` Unblock Confirmation** | `[PENDING MAINTAINER 002_rls_policies.sql GRANTs + SERVICE_ROLE_KEY CHECK]` |
