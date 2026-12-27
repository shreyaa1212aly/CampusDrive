# CampusDrive — Hackathon Demo Video Script (2.5–3 Minutes)

> **PDF Requirement:** 2 to 3 minute demo video (unlisted YouTube or Google Drive with view access).
> **Preparation (2 minutes before recording):**
> 1. Warm up Render Free by opening `https://<your-render-url>/health` so there is no 40-second cold-start wait on camera.
> 2. Have two browser profiles ready: **Profile A** (Owner — e.g. `owner@abes.ac.in`) and **Profile B** (Member / Incognito — e.g. `member@abes.ac.in`).
> 3. Keep 4 small sample files ready on your desktop:
>    - `event-brief.pdf` (e.g. ~2 MB)
>    - `poster.png` (e.g. ~1 MB)
>    - `oversize.pdf` (or a file whose size pushes total > 15 MB)
>    - `malware.exe` or `script.txt` (unsupported type)

---

## Timeline & Shot-by-Shot Script

### 0:00 – 0:25 | Intro, `/health` & Live Architecture
- **Screen:** Split tab showing `/health` JSON response in browser + CampusDrive Landing Page (`/`).
- **Action:** Refresh `GET https://<render-url>/health` to show `{ "roll_no": "...", "problem": 3, "commit": "..." }`, then switch to the Vercel frontend URL.
- **Narration:**
  > "Hi, I am Shreya Tiwari, Roll Number 2500321540179, presenting **CampusDrive** for Cloud Hackathon Problem 3. CampusDrive is a stateless multi-tenant SaaS file vault for ABES clubs and departments, built with React on Vercel Hobby, a stateless Node/Express API on Render Free, and Supabase Free for PostgreSQL, Auth, and private object storage—all at zero cost with no credit card."

### 0:25 – 0:55 | Tenant Signup, Invite Code & Tenant Isolation
- **Screen:** Profile A on `/workspaces/new` -> Dashboard (`/dashboard`) -> Profile B on `/workspaces/join`.
- **Action:**
  1. In Profile A, create a club workspace (`ABES Robotics Club`, type `club`), copy the generated 8-character invite code (`inviteCode`).
  2. In Profile B (logged in as a second user), join using the invite code on `/workspaces/join` (note role = `member`, while Profile A is `owner`).
  3. Briefly show `Members` (`/members`) and highlight that a non-member cannot access another club's ID (`403 TENANT_ACCESS_DENIED`).
- **Narration:**
  > "Every club gets an isolated workspace with owner and member roles. Members join using an 8-character invite code, and every API request verifies both the Supabase JWT and `tenant_members` in Postgres plus Row-Level Security—so changing a tenant or file ID in the URL is blocked with `403 TENANT_ACCESS_DENIED`."

### 0:55 – 1:35 | Object Storage Upload, Magic-Byte Rejection, Dedup & 15 MB Quota
- **Screen:** `/files` (`FilesPage`) and `/usage` (`StorageUsagePage`).
- **Action:**
  1. Try uploading `script.txt` (or renamed `.exe`) -> show immediate rejection (`Only PDF, PNG, JPG, and DOCX files are allowed`).
  2. Upload `event-brief.pdf` -> show it appear in the table with `v1`, and point out the `QuotaMeter` updating out of `15 MB`.
  3. Upload the exact same `event-brief.pdf` under another name or re-upload -> point out the **Deduplication** badge/saved bytes (SHA-256 hash matched in `storage_blobs`, counted once!).
  4. Try uploading a large file that crosses `15 MB` -> show the `413 QUOTA_EXCEEDED` error showing exact used, remaining, and excess bytes.
- **Narration:**
  > "Uploads stay strictly in RAM using Multer `memoryStorage`, pass magic-byte inspection, and go straight to a private Supabase Storage bucket—never local server disk. Identical files are SHA-256 deduplicated so they count once toward the 15 MB quota, and any upload crossing 15 MB is rejected with exact byte counts."

### 1:35 – 2:10 | Versioning (Max 3 Kept), Restore & Inline Preview
- **Screen:** `/files` -> `FilePreviewModal` -> `VersionHistoryPanel` (`/files/:fileId/versions`).
- **Action:**
  1. Click **Preview** on `poster.png` or `event-brief.pdf` to show inline browser preview via a 60-second signed URL.
  2. Upload `event-brief.pdf` 3 more times (`v2`, `v3`, `v4`) -> open Version History and show only the **latest 3 versions (`v4`, `v3`, `v2`)** remain (`v1` was automatically pruned from DB and Storage).
  3. Click **Restore** on `v2` -> confirm -> show `v5 (Restored from v2)` becomes active.
- **Narration:**
  > "Re-uploading the same filename creates new versions while automatically pruning anything beyond the latest 3 versions. We can preview PDFs and images inline and restore any retained version in one click."

### 2:10 – 2:45 | 10-Minute Expiring Share Link, Activity Log & Usage Chart
- **Screen:** `ShareLinkModal` -> Incognito browser `/share/:token` -> `/activity` -> `/usage`.
- **Action:**
  1. Click **Share** on `event-brief.pdf` -> show the 10-minute countdown timer -> copy the `/share/:token` link and open it in an Incognito window -> click Download (file downloads via `/s/:token` without logging in).
  2. Show `/activity` (`ActivityLogsPage`) displaying `upload`, `restore`, `share`, and `public-share download` entries.
  3. Show `/usage` (`StorageUsagePage`) displaying the `UsageHistoryChart` over time.
  4. Delete a file and show quota freeing immediately.
- **Narration:**
  > "Share links work publicly for 10 minutes and return HTTP 410 after expiry. Every upload, download, share, restore, and delete is recorded in the tenant activity log and plotted on the storage usage chart. Deleting a file reclaims storage and frees quota immediately. Thank you!"
