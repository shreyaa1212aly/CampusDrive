# CampusDrive — Submission Form Checklist

> **Cloud Hackathon 2026 — Problem 3: CampusDrive** (25VA302 · ABES Engineering College)  
> Single-page readiness checklist mapping every submission form field to its exact current status. Copy-paste form text: [`docs/SUBMISSION_ANSWERS.md`](SUBMISSION_ANSWERS.md). Do **not** fabricate pending links or mark mocked tests as live.

| # | Submission Field | Current Value / Evidence | Status |
| :--- | :--- | :--- | :--- |
| 1 | **Student Name** | `Shreya Tiwari` (`README.md`) | `READY` |
| 2 | **University Roll Number** | `2500321540179` (`README.md`; set `STUDENT_ROLL_NO` on Render) | `READY` *(confirm env var on Render)* |
| 3 | **Section** | `[YOUR_SECTION]` (`README.md`) | `PENDING INPUT` |
| 4 | **Public GitHub Repo URL** | `[PENDING GITHUB REPO URL]` (`README.md` Section 7) | `PENDING LIVE DEPLOY` |
| 5 | **Live Frontend URL (Vercel Hobby)** | `[PENDING DEPLOYMENT]` (`README.md` Section 7, `vercel.json`) | `PENDING LIVE DEPLOY` |
| 6 | **Live Backend `/health` URL (Render Free)** | `[PENDING DEPLOYMENT]` (`GET /health` -> `{ roll_no, problem: 3, commit }`, `render.yaml`) | `PENDING LIVE DEPLOY` |
| 7 | **Demo Video URL (2–3 min)** | `[PENDING DEMO VIDEO URL]` (script ready: [`docs/DEMO_SCRIPT.md`](DEMO_SCRIPT.md), 2:50 runtime) | `PENDING LIVE DEPLOY` |
| 8 | **Architecture Diagram** | [`docs/architecture-diagram.png`](architecture-diagram.png) · [`docs/architecture-diagram.pdf`](architecture-diagram.pdf) · [`docs/architecture-diagram.mmd`](architecture-diagram.mmd) *(consistent across all 3 files)* | `READY` |
| 9 | **Cloud Services Summary (Zero Cost)** | Supabase Free · Render Free · Vercel Hobby · optional Brevo Free SMTP · GitHub Free — **no credit card** (`README.md` Section 4) | `READY` |
| 10 | **Evaluator Test Steps** | Live end-to-end flow + local offline mocked commands in `README.md` Section 6 (`Evaluator Instructions`) | `READY` |
| 11 | **Automated Mocked Tests & Build** | Backend `9/9` (`npm run test:backend`) · Frontend `39/39` across 9 files (`npm run test:frontend`) · Frontend build passing (`npm run build:frontend`) · Playwright mocked E2E suite prepared (`e2e/campusdrive.spec.js`, 14 tests) | `READY` *(mocked only)* |
| 12 | **AI Tools Disclosure** | Honest statement in `README.md` Section 8 covering AI-assisted review, fixes, tests, and docs; human review required for security/DB/deploy | `READY` |
| 13 | **Live Supabase DB / `42501` Status** | Live signup/email confirmation verified; live DB/API queries blocked by Postgres `42501` pending maintainer execution of `GRANT` statements in `supabase/migrations/002_rls_policies.sql` (Section 1B) and `SUPABASE_SERVICE_ROLE_KEY` verification | `BLOCKED` |

---

## Final Pre-Submit Gate (Complete Only After Maintainer Unblocks `42501` & Deploys)
- [ ] Replace `[YOUR_SECTION]` and all `[PENDING ...]` placeholders in `README.md` with real verified values/URLs.
- [ ] Verify live `GET <render-url>/health` (HTTP `200` with real `roll_no`, `problem: 3`, 7-char `commit`) and `GET <render-url>/api/config`.
- [ ] Verify live signup -> workspace create/join -> upload/dedup/`413` -> 3-version prune/restore -> 10-min share link (incognito) -> delete reclaim against live Supabase (confirm zero `42501` errors).
- [ ] Record 2:50 demo video following [`docs/DEMO_SCRIPT.md`](DEMO_SCRIPT.md), upload unlisted (YouTube / Google Drive view access), and test link in an incognito window.
- [ ] Attach `docs/architecture-diagram.png` (or `.pdf`) to the submission form.
- [ ] Confirm no `.env`, `service_role` keys, or secrets are committed in Git.
