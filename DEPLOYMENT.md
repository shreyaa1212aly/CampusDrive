# CampusDrive — Zero-Cost Cloud Deployment Guide

> **Cloud Hackathon 2026 — Problem 3**
> Stack: **Supabase Free** (Postgres + Auth + Private Storage) + **Render Free** (Stateless Express API) + **Vercel Hobby** (Vite + React SPA)
> **Zero-Credit-Card Guarantee**: Every service in this guide runs on a free tier that does **not** require a credit card.

---

## Architecture Overview

| Layer | Provider & Plan | Root Directory | Purpose |
| :--- | :--- | :--- | :--- |
| **Database, Auth & Storage** | Supabase Free | `supabase/migrations/` | Multi-tenant Postgres + RLS, JWT Auth, private `campusdrive-vault` bucket |
| **Backend API** | Render Free Web Service | `backend` | Stateless Node 22 Express API (`GET /health`, `/api/*`, `/s/:token`) |
| **Frontend SPA** | Vercel Hobby | `.` *(uses root `vercel.json`)* | React + Vite client, `/share/:token` SPA routing, security headers |
| **CI Pipeline** | GitHub Actions | `.github/workflows/ci.yml` | Secret hygiene check, backend tests, frontend build & tests |

> **Important:** Do **NOT** create a Render Free Postgres database. Render's free Postgres expires after **30 days**. CampusDrive uses **Supabase Free Postgres** for persistent storage.

---

## Step 1: Supabase Free Setup (No Credit Card)

1. Go to [supabase.com](https://supabase.com) and sign in with your GitHub account or college email.
2. Click **New Project**:
   - Name: `campusdrive`
   - Database Password: generate and save a strong password (you won't need it in `.env`, only for emergency DB admin access).
   - Region: pick the closest region (e.g., `South Asia (Mumbai) — ap-south-1`).
   - Pricing Plan: **Free ($0/month, no card required)**.
3. Once the project finishes provisioning (~1–2 minutes), open **SQL Editor** in the left sidebar and run the three migration files from this repository **in order**:
   1. `supabase/migrations/001_init_schema.sql`
   2. `supabase/migrations/002_rls_policies.sql` *(includes Section 1B `GRANT` statements required on newer Supabase projects so `/api/auth/me` and backend queries do not fail with `42501: permission denied`)*
   3. `supabase/migrations/003_storage_bucket.sql`
4. Open **Project Settings → API** (or **Data API / API Keys**) and copy these three values:
   - **`SUPABASE_URL`**: Project URL (looks like `https://abcdefghijkl.supabase.co`)
   - **`SUPABASE_ANON_KEY`**: `anon` / `public` key (safe for frontend & backend)
   - **`SUPABASE_SERVICE_ROLE_KEY`**: `service_role` / `secret` key (**BACKEND ONLY** — never put this in `frontend/`, `VITE_*` vars, or Git!)
5. Open **Authentication → URL Configuration**:
   - **Site URL**: set to `http://localhost:5173` during initial testing, then update to your live Vercel URL (e.g., `https://campusdrive.vercel.app`) after Step 3.
   - **Redirect URLs**: add both wildcards (covering both email verification and `/reset-password` recovery links):
     - `http://localhost:5173/**`
     - `https://<your-vercel-app>.vercel.app/**`
6. Open **Authentication → Notifications / SMTP Settings (Brevo Free Custom SMTP — Zero Cost, No Card)**:
   - Supabase's built-in mailer limits signups/resets to ~2 emails/hour. Configure **Brevo Free** (300 emails/day, no card required):
     - **Host**: `smtp-relay.brevo.com`
     - **Port**: `587` *(STARTTLS — do not use 465 or 567)*
     - **Username**: your Brevo SMTP login (`<id>@smtp-brevo.com` from Brevo → *SMTP & API → SMTP*)
     - **Password**: your Brevo SMTP key *(set in Supabase Dashboard only; never commit)*
     - **Sender email**: a verified sender in Brevo → *Senders, Domains & IPs*

---

## Step 2: Render Free Backend Setup (Node.js Web Service)

1. Go to [render.com](https://render.com) and sign up with GitHub (no credit card required).
2. You can deploy using the included `render.yaml` Blueprint (**New + → Blueprint** and select your repo) **or** manually (**New + → Web Service**):
   - **Name**: `campusdrive-api`
   - **Root Directory**: `backend`
   - **Runtime**: `Node`
   - **Plan**: `Free`
   - **Build Command**: `npm ci`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
   - **Node Runtime**: `.node-version` and `backend/.node-version` pin `22.14.0` (matching `engines.node >= 20.0.0`).
3. In the Render service **Environment** tab, configure the environment variables:

| Variable | Value / Example | Secret? |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | No |
| `SUPABASE_STORAGE_BUCKET` | `campusdrive-vault` | No |
| `HF_SUMMARY_MODEL` | `facebook/bart-large-cnn` | No |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | No |
| `SUPABASE_ANON_KEY` | `<your-supabase-anon-key>` | No |
| `SUPABASE_SERVICE_ROLE_KEY` | `<your-supabase-service-role-key>` | **Yes (Backend only)** |
| `FRONTEND_URL` | `https://<your-vercel-app>.vercel.app` | No *(exact origin, NO trailing slash)* |
| `STUDENT_ROLL_NO` | `2500321540179` *(example placeholder — replace with the submitter's actual ABES roll number before deploy; returned by `GET /health`)* | No |
| `HF_API_TOKEN` | `<optional-hugging-face-free-token>` | **Yes (Optional)** |

> **Note:** Render injects `PORT` and `RENDER_GIT_COMMIT` automatically. `backend/src/config/env.js` reads `RENDER_GIT_COMMIT` automatically so `GET /health` returns the live 7-character commit SHA.

4. After the first deploy completes, verify your backend URL (e.g., `https://campusdrive-api.onrender.com`):
   - Open `https://<your-render-service>.onrender.com/health` in a browser or run `curl`:
     ```json
     { "roll_no": "2500321540179", "problem": 3, "commit": "a1b2c3d" }
     ```
   - Open `https://<your-render-service>.onrender.com/api/config` and confirm `quotaMb: 15`, `shareExpiryMinutes: 10`, and `maxVersionsKept: 3`.

---

## Step 3: Vercel Hobby Frontend Setup

1. Go to [vercel.com](https://vercel.com) and sign up with GitHub on the **Hobby** plan (free, no credit card).
2. Click **Add New… → Project** and import your GitHub repository.
3. **Root Directory Setting (Read Carefully):**
   - **Recommended — Keep Root Directory as `.` (repo root):**
     The repository root `vercel.json` is already configured with:
     - `installCommand`: `npm --prefix frontend ci`
     - `buildCommand`: `npm --prefix frontend run build`
     - `outputDirectory`: `frontend/dist`
     - SPA catch-all rewrite `/(.*) -> /index.html` (so React Router paths like `/share/:token` work on hard refresh)
     - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`)
   - **Alternative — If you set Vercel Root Directory to `frontend`:**
     Vercel expects `outputDirectory: dist` (Vite's default) and **ignores** the root `vercel.json`. If you set Root Directory to `frontend`, you must also place a `vercel.json` inside `frontend/` with `"outputDirectory": "dist"` and the `rewrites` + `headers` blocks, otherwise hard-refreshing `/share/:token` will return a 404.
4. Under **Environment Variables**, add the 3 public frontend variables (for Production & Preview):

| Variable | Value / Example |
| :--- | :--- |
| `VITE_API_BASE_URL` | `https://<your-render-service>.onrender.com` *(no trailing slash)* |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | `<your-supabase-anon-key>` |

> **Security Warning:** **NEVER** add `SUPABASE_SERVICE_ROLE_KEY` or `HF_API_TOKEN` to Vercel! Vite bundles every `VITE_*` variable into public browser JavaScript.

5. Click **Deploy** and wait for your live URL (e.g., `https://campusdrive.vercel.app`).

---

## Step 4: Production CORS & Auth Wiring

Once Vercel assigns your live domain:

1. **Exact CORS Origin on Render (`FRONTEND_URL`):**
   - `backend/src/app.js` configures CORS by trimming origins, stripping trailing slashes, and filtering empty entries:
     ```js
     const allowedOrigins = env.frontendUrl
       .split(',')
       .map((origin) => origin.trim().replace(/\/+$/, ''))
       .filter(Boolean);
     ```
   - Set `FRONTEND_URL` to your **exact** Vercel origin with **no trailing slash**:
     - Single origin: `https://campusdrive.vercel.app`
     - Multiple origins (e.g., production + a Vercel preview URL): comma-separated with **no trailing slashes**:
       `https://campusdrive.vercel.app,https://campusdrive-git-main-yourname.vercel.app`
   - **Never use `*` (wildcard)**: Browsers block requests when `Access-Control-Allow-Origin: *` is combined with `credentials: true`.
   - Save the updated `FRONTEND_URL` in Render (Render restarts the service automatically).

2. **Update Supabase Auth URLs:**
   - Return to Supabase **Authentication → URL Configuration** and update **Site URL** to `https://campusdrive.vercel.app` and verify `https://campusdrive.vercel.app/**` is in **Redirect URLs**.

---

## Step 5: Post-Deployment Verification Checklist

Run through these checks before submission or viva:

1. **Backend health & DB grants check:** `GET https://<render-url>/health` returns HTTP `200` with `{ "roll_no": "<your-roll-no>", "problem": 3, "commit": "<sha>" }`, and after signing in, `GET /api/auth/me` returns `200` (not `42501` permission denied).
2. **SPA deep-link refresh:** Visit `https://<vercel-url>/share/test-token` and `https://<vercel-url>/reset-password` and press `Ctrl+R` / `F5` — they load the CampusDrive React pages instead of a Vercel `404: NOT_FOUND`.
3. **CORS check:** Open Browser DevTools → Network on your Vercel site, sign in, and confirm API requests to Render succeed without CORS errors.
4. **End-to-end flow:** Sign up / sign in (plus optional Forgot Password reset) → create a Club or Department tenant → upload a PDF/PNG → verify 15 MB quota bar updates → create a 10-minute `/share/:token` link → open it in an Incognito window.

---

## Free-Tier Watch-Outs (Hackathon Demo Tips)

1. **Render 15-Minute Sleep (Cold Starts):**
   - Render Free Web Services automatically spin down after **15 minutes** without incoming HTTP traffic.
   - The first request after sleeping takes **~30–50 seconds** to wake up.
   - **Demo tip:** Open `https://<render-url>/health` 1–2 minutes before presenting to judges so the backend is warm.
2. **Supabase 7-Day Inactivity Pause:**
   - Supabase Free projects automatically pause after **7 days** of zero database/API activity.
   - **Prevention:** Sign in or call `/api/auth/me` once every few days during the hackathon week, and check your Supabase dashboard the morning of evaluation to confirm the project is **Active**.
3. **Free-Tier Limits Reference:**
   - **Supabase Free:** 500 MB database, 1 GB file storage (well above CampusDrive's 15 MB per-tenant quota), 50,000 MAUs.
   - **Render Free:** 750 instance hours/month (sufficient for 1 web service 24/7), 15-min idle sleep.
   - **Vercel Hobby:** 100 GB bandwidth/month, unlimited static SPA deployments for personal/hackathon use.

---

## Configuration Watch-Outs (Silent Env Fallbacks)

Do not rely solely on a passing build or HTTP `200` on `/health` to confirm production environment variables are wired correctly:

1. **`STUDENT_ROLL_NO` defaults to `"UNSET_ROLL_NO"`:** If unset on Render, `GET /health` still returns HTTP `200` with `{ "roll_no": "UNSET_ROLL_NO", ... }`. Always verify the returned `roll_no` matches your actual roll number.
2. **Missing Supabase env vars do not fail fast on boot:** The Express server starts even if `SUPABASE_URL`, `SUPABASE_ANON_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` are blank, and `/health` + `/api/config` still return `200`. Authenticated requests will then fail at runtime with HTTP `500 INTERNAL_ERROR`.
3. **`VITE_API_BASE_URL` silently falls back to `http://localhost:4000`:** If omitted in Vercel build settings, the deployed SPA compiles successfully but attempts to call `http://localhost:4000` from users' browsers. Set it explicitly for Production and Preview before building.

---

## Rollback Procedure

1. **Vercel (Frontend SPA):**
   - Open **Project → Deployments**, find the last known-good production deployment, open its menu (`⋯`), and choose **Instant Rollback / Promote to Production**.
   - No rebuild is required; traffic switches back immediately. If an env var caused the issue, fix it in **Settings → Environment Variables** and redeploy.
2. **Render (Backend API):**
   - Open **Service → Events / Deploys**, select the last healthy deploy, and click **Rollback to this deploy**.
   - Env var changes are independent of code rollbacks — if bad config (`FRONTEND_URL`, `STUDENT_ROLL_NO`, or Supabase keys) caused the outage, revert the value in **Environment** and let Render restart the service.
3. **Supabase (Database — Approval Gate Required):**
   - CampusDrive has **no automated down migrations** in `supabase/migrations/`.
   - **Require explicit maintainer approval and a database backup/snapshot** before running any DDL change or schema revert.
   - For Postgres **`42501` (permission denied)** errors, the maintainer should review and execute **only** the idempotent Section 1B `GRANT` block in `supabase/migrations/002_rls_policies.sql` (do **not** drop tables).
   - For destructive schema reverts, pause writes and restore from the pre-change snapshot/backup or apply a reviewed forward-fix migration.
