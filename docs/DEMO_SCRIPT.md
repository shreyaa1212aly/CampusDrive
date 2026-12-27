# CampusDrive — Hackathon Demo Video Script (2:50 Runtime)

> **PDF Requirement:** 2 to 3 minute demo video (unlisted YouTube or Google Drive with view access).
> **Preparation (2 minutes before recording):**
> 1. Warm up Render Free by opening `https://<your-render-url>/health` before hitting record—Render Free sleeps after 15 min idle, so a cold start takes ~30–50 seconds. *(Mention this honestly on camera.)*
> 2. Have two browser profiles ready: **Profile A** (Owner — e.g. `owner@abes.ac.in`) and **Profile B** (Member / Incognito — e.g. `member@abes.ac.in`).
> 3. Keep 4 small sample files ready on your desktop:
>    - `event-brief.pdf` (e.g. ~2 MB)
>    - `poster.png` (e.g. ~1 MB)
>    - `oversize.pdf` (or a file whose size pushes total > 15 MB)
>    - `fake.pdf` (plain text renamed to `.pdf`, to demonstrate **magic-byte** rejection)

---

## Timeline & Shot-by-Shot Script

### 0:00 – 0:25 | Intro, `/health`, `/api/config` & Live Architecture
- **Screen:** Split tab showing `/health` and `/api/config` JSON responses + CampusDrive Landing Page (`/`).
- **Action:** Refresh `GET https://<render-url>/health` to show `{ "roll_no": "2500321540179", "problem": 3, "commit": "<sha>" }`, briefly flash `GET /api/config` (`quotaMb: 15`, `shareExpiryMinutes: 10`, `maxVersionsKept: 3`), then switch to the Vercel frontend URL.
- **Narration:**
  > "Hi, I am Shreya Tiwari, Roll Number 2500321540179, presenting **CampusDrive** for Cloud Hackathon Problem 3. It runs on React/Vercel Hobby, a stateless Express API on Render Free—which I pre-warmed since free containers sleep after 15 minutes idle—and Supabase Free for Postgres, Auth, and private object storage, all zero-cost with no credit card. `/health` and `/api/config` expose our commit and centralized parameters."

### 0:25 – 0:55 | Tenant Signup, Invite Code & Tenant Isolation
- **Screen:** Profile A on `/workspaces/new` -> Dashboard (`/dashboard`) -> Profile B on `/workspaces/join`.
- **Action:**
  1. In Profile A, create a club workspace (`ABES Robotics Club`, type `club`), copy the generated 8-character invite code (`inviteCode`).
  2. In Profile B (logged in as a second user), join using the invite code on `/workspaces/join` (note role = `member`, while Profile A is `owner`).
  3. Briefly show `Members` (`/members`) and note that non-members cannot access another club's ID (`403 TENANT_ACCESS_DENIED`).
- **Narration:**
  > "Every club gets an isolated workspace with owner and member roles. Members join using an 8-character invite code, and every API request verifies both the Supabase JWT and `tenant_members` in Postgres plus Row-Level Security—so changing a tenant or file ID is blocked with `403 TENANT_ACCESS_DENIED`."

### 0:55 – 1:40 | Upload, Magic-Byte Rejection, SHA-256 Dedup & 15 MB Quota
- **Screen:** `/files` (`FilesPage`) and `/usage` (`StorageUsagePage`).
- **Action:**
  1. Upload `fake.pdf` (text renamed to `.pdf`) -> show immediate magic-byte rejection (`Only PDF, PNG, JPG, and DOCX files are allowed`).
  2. Upload `event-brief.pdf` -> show `v1` and `QuotaMeter` updating out of `15 MB`.
  3. Upload the exact same `event-brief.pdf` under another name -> point out the **Deduplication** badge and saved bytes (SHA-256 matched in `storage_blobs`, counted once).
  4. Try uploading `oversize.pdf` crossing `15 MB` -> show `413 QUOTA_EXCEEDED` with exact used, remaining, and excess bytes.
- **Narration:**
  > "Uploads stay strictly in RAM via Multer `memoryStorage`, pass magic-byte inspection—not just extension checks—and go directly to a private Supabase Storage bucket, never server disk. Identical files are SHA-256 deduplicated so they count once against the 15 MB quota, and over-quota uploads return `413 QUOTA_EXCEEDED` with exact byte counts."

### 1:40 – 2:15 | 3-Version History, Restore & Inline Preview
- **Screen:** `/files` -> `FilePreviewModal` -> `VersionHistoryPanel` (`/files/:fileId/versions`).
- **Action:**
  1. Click **Preview** on `poster.png` or `event-brief.pdf` to show inline browser preview via a 60-second signed URL.
  2. Upload `event-brief.pdf` 3 more times (`v2`, `v3`, `v4`) -> open Version History and show only the **latest 3 versions (`v4`, `v3`, `v2`)** remain (`v1` pruned from DB and Storage).
  3. Click **Restore** on `v2` -> confirm -> show `v5 (Restored from v2)` becomes active.
- **Narration:**
  > "Re-uploading the same filename creates new versions and automatically prunes anything beyond the latest 3 versions. PDFs and images preview inline via 60-second signed URLs, and any retained version restores in one click."

### 2:15 – 2:50 | 10-Minute Share Link (Incognito), Activity Log & Delete Reclaim
- **Screen:** `ShareLinkModal` -> Incognito browser `/share/:token` -> `/activity` -> `/usage` -> `/files`.
- **Action:**
  1. Click **Share** on `event-brief.pdf` -> show the 10-minute countdown timer -> copy `/share/:token`, open it in an Incognito window, and click Download (downloads via `/s/:token` without login).
  2. Briefly show `/activity` (`upload`, `restore`, `share`, `public-share download`) and `/usage` (`UsageHistoryChart`).
  3. Delete `event-brief.pdf` on `/files` and show `QuotaMeter` freeing storage immediately.
- **Narration:**
  > "Share links work publicly for 10 minutes and return HTTP 410 after expiry. Every action logs to the tenant activity trail and updates the storage usage chart. Deleting a file removes unreferenced blobs and reclaims quota immediately. Thank you!"
