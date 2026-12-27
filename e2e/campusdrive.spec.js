import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createMockState, installMockRoutes } from './mockServer.js';

const SCREENSHOT_DIR = path.resolve('e2e/screenshots');

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test.describe('[Mocked API/Auth Browser E2E] CampusDrive End-to-End Suite', () => {
  test('01. Landing page & navigation [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    state.activeUser = null;
    await installMockRoutes(page, state, { seedSession: false });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await expect(
      page.getByRole('heading', { name: /Isolated Cloud Storage for ABES Clubs & Departments/i })
    ).toBeVisible();
    await expect(page.getByText('API Online · Problem #3')).toBeVisible();

    const paramsStrip = page.getByLabel('Centralized system parameters');
    await expect(paramsStrip.getByText('15 MB')).toBeVisible();
    await expect(paramsStrip.getByText('10 min')).toBeVisible();
    await expect(paramsStrip.getByText('3 versions')).toBeVisible();
    await expect(paramsStrip.getByText('PDF · PNG · JPG · DOCX')).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '01-landing-desktop.png'),
      fullPage: true
    });

    await page.getByRole('link', { name: 'Sign In', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /Sign in to your vault/i })).toBeVisible();
  });

  test('02. Registration and login flows [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    state.activeUser = null;
    await installMockRoutes(page, state, { seedSession: false });

    await page.setViewportSize({ width: 1440, height: 900 });

    // Registration flow
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /Create your account/i })).toBeVisible();

    await page.getByLabel('Email address').fill('newlead@abes.ac.in');
    await page.getByLabel('Password').fill('123');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByText(/Password must be at least 6 characters long/i)).toBeVisible();

    await page.getByLabel('Password').fill('SecurePass#2026');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/workspaces\/new$/);
    await expect(page.getByRole('heading', { name: /Create a Workspace/i })).toBeVisible();

    // Sign out and test Login flow
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '02-login-desktop.png'),
      fullPage: true
    });

    // Invalid password first
    await page.getByLabel('Email address').fill('president@abes.ac.in');
    await page.getByLabel('Password').fill('WrongPassword');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('alert')).toContainText(/Invalid login credentials/i);

    // Valid login authenticates user and loads workspace memberships
    await page.getByLabel('Password').fill('Password123!');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByRole('banner')).toContainText('president@abes.ac.in');
    await expect(page.getByRole('banner')).toContainText('GDG ABES');
    await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'GDG ABES' })).toBeVisible();
  });

  test('03. Workspace creation and joining [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/workspaces/new');

    await page.getByLabel('Workspace name').fill('Robotics Club ABES');
    await page.getByRole('radio', { name: /Student Club/i }).check();
    await page.getByRole('button', { name: 'Create Workspace' }).click();

    await expect(page.getByText('Workspace Ready')).toBeVisible();
    await expect(page.getByText('Owner Invite Code')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Robotics Club ABES' })).toBeVisible();

    await page.getByRole('button', { name: 'Go to Dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Robotics Club ABES' })).toBeVisible();

    // Join existing CSE Department workspace via invite code
    await page.goto('/workspaces/join');
    await page.getByLabel('Workspace invite code').fill('CSDEPT26');
    await page.getByRole('button', { name: 'Join Workspace' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'CSE Department' })).toBeVisible();
    await expect(page.getByText('Role: member')).toBeVisible();
  });

  test('04. Dashboard loading & telemetry cards [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard');

    await expect(page.getByRole('heading', { name: 'GDG ABES' })).toBeVisible();
    await expect(page.getByText('Stored Files')).toBeVisible();
    await expect(page.getByText('Retained Versions')).toBeVisible();
    await expect(page.getByText('Unique Storage Blobs')).toBeVisible();
    await expect(page.getByText('Dedup Savings')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tenant Storage Quota' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent Files' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent Activity' })).toBeVisible();
    await expect(page.getByText('club-charter.pdf').first()).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '03-dashboard-desktop.png'),
      fullPage: true
    });
  });

  test('05. Supported file uploads (PDF/PNG/JPG/DOCX), invalid extension rejection & quota overflow [Mocked API/Auth Browser E2E]', async ({
    page
  }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/files');
    await expect(page.getByRole('heading', { name: 'My Files' })).toBeVisible();

    const fileInput = page.locator('main input[type="file"]');

    const uploads = [
      { name: 'event-schedule.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 sample') },
      { name: 'stage-banner.png', mimeType: 'image/png', buffer: Buffer.from('PNG_DATA_SAMPLE') },
      { name: 'team-photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('JPG_DATA_SAMPLE') },
      {
        name: 'budget-proposal.docx',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from('PK\x03\x04DOCX_SAMPLE')
      }
    ];

    for (const item of uploads) {
      await fileInput.setInputFiles(item);
      await expect(page.locator('tbody tr td:first-child', { hasText: item.name })).toBeVisible();
    }

    // Re-upload matching file content to verify version bump & SHA-256 deduplication banner
    await fileInput.setInputFiles({
      name: 'event-schedule.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 sample')
    });
    await expect(page.locator('main [role="status"]')).toContainText(/SHA-256 deduplicated/i);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '04-files-desktop.png'),
      fullPage: true
    });

    // Invalid extension rejection (client-side guard)
    await fileInput.setInputFiles({
      name: 'payload.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('MZ_INVALID')
    });
    await expect(page.getByRole('alert')).toContainText(/Invalid file type/i);
    await expect(page.getByRole('alert')).toContainText(/Unsupported file extension "\.exe"/i);

    // Server-side 413 QUOTA_EXCEEDED error handling
    await fileInput.setInputFiles({
      name: 'quota-overflow.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 huge payload')
    });
    await expect(page.getByRole('alert')).toContainText(/Storage quota exceeded \(413 QUOTA_EXCEEDED\)/i);
    await expect(page.getByRole('alert')).toContainText(/Over Quota By/i);
  });

  test('06. File preview & download [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/files');

    // Preview PNG image
    await page.getByRole('button', { name: 'Preview campus-poster.png' }).click();
    const previewDialog = page.locator('dialog[open]');
    await expect(previewDialog).toBeVisible();
    await expect(previewDialog.getByRole('img', { name: 'campus-poster.png' })).toBeVisible();
    await previewDialog.getByRole('button', { name: 'Close preview' }).click();
    await expect(previewDialog).toBeHidden();

    // Preview PDF iframe
    await page.getByRole('button', { name: 'Preview club-charter.pdf' }).click();
    await expect(previewDialog).toBeVisible();
    await expect(
      previewDialog.locator('iframe[title="Inline PDF preview of club-charter.pdf"]')
    ).toBeVisible();
    await previewDialog.getByRole('button', { name: 'Close', exact: true }).click();

    // Trigger signed download
    const downloadApiPromise = page.waitForResponse(
      (res) => res.url().includes('/api/files/file-charter-1/download') && res.status() === 200
    );
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Download club-charter.pdf' }).click();
    await downloadApiPromise;
    const popup = await popupPromise;
    await expect(page.getByText('Download started')).toBeVisible();
    await popup.close();
  });

  test('07. Version history & restore [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/files/file-charter-1/versions');

    await expect(page.getByRole('heading', { name: 'Version History', level: 1 })).toBeVisible();
    await expect(page.getByText('v2', { exact: true })).toBeVisible();
    await expect(page.getByText('v1', { exact: true })).toBeVisible();
    await expect(page.getByText('Retains last 3 versions')).toBeVisible();

    await page.getByRole('button', { name: 'Restore version v1' }).click();
    const confirmDialog = page.locator('dialog[open]');
    await expect(confirmDialog).toContainText(/Restore v1\?/i);
    await confirmDialog.getByRole('button', { name: 'Confirm Restore' }).click();

    await expect(page.getByText('v3', { exact: true })).toBeVisible();
    await expect(page.getByText('Restored from v1')).toBeVisible();
  });

  test('08. Share link creation, countdown, public download & 410 expiry [Mocked API/Auth Browser E2E]', async ({
    page
  }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/files');

    // Create a new 10-minute share link from modal
    await page.getByRole('button', { name: 'Share club-charter.pdf' }).click();
    const shareDialog = page.locator('dialog[open]');
    await expect(shareDialog.getByRole('heading', { name: 'Share Temporary Link' })).toBeVisible();
    await expect(shareDialog.getByLabel('Share Page URL', { exact: true })).toHaveValue(
      /\/share\/tok-live-/
    );
    await expect(shareDialog.getByLabel('Direct API Download URL', { exact: true })).toHaveValue(
      /\/s\/tok-live-/
    );
    await expect(shareDialog.getByRole('timer')).toHaveText(/\d{2}:\d{2}/);
    const createdUrl = await shareDialog.getByLabel('Share Page URL', { exact: true }).inputValue();
    await shareDialog.getByRole('button', { name: 'Close', exact: true }).click();

    // Verify share appears on Shared Links page
    await page.goto('/shares');
    await expect(page.getByRole('heading', { name: 'Shared Links' })).toBeVisible();
    await expect(page.getByRole('timer').first()).toBeVisible();

    // Open public valid share page
    await page.goto(new URL(createdUrl).pathname);
    await expect(page.getByRole('heading', { name: 'club-charter.pdf' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Download File' })).toHaveAttribute(
      'href',
      /\/s\/tok-live-/
    );

    // Open expired share token (410 GONE)
    await page.goto('/share/tok-expired-charter-2026');
    await expect(page.getByRole('heading', { name: 'This share link has expired' })).toBeVisible();
    await expect(
      page.getByText(/Temporary CampusDrive share links expire automatically after 10 minutes/i)
    ).toBeVisible();
  });

  test('09. Activity logs filtering by action [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/activity');

    await expect(page.getByRole('heading', { name: 'Activity Logs' })).toBeVisible();
    await expect(page.getByText('4 events')).toBeVisible();

    // Filter to share events
    await page.getByRole('button', { name: 'share', exact: true }).click();
    await expect(page.getByText('1 events')).toBeVisible();
    await expect(page.getByRole('cell', { name: 'club-charter.pdf' })).toBeVisible();

    // Filter to delete (empty before any delete)
    await page.getByRole('button', { name: 'delete', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'No matching activity events' })).toBeVisible();

    // Back to all
    await page.getByRole('button', { name: 'all', exact: true }).click();
    await expect(page.getByText('4 events')).toBeVisible();
  });

  test('10. Storage usage & trend chart [Mocked API/Auth Browser E2E]', async ({ page }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/usage');

    await expect(page.getByRole('heading', { name: 'Storage Usage' })).toBeVisible();
    await expect(page.getByText('Physical Storage Blobs')).toBeVisible();
    await expect(page.getByText('Deduplication Savings')).toBeVisible();
    await expect(page.getByText('Storage Usage Over Time')).toBeVisible();
    await expect(page.locator('svg[role="img"]')).toBeVisible();
    await expect(page.locator('svg[role="img"] circle')).toHaveCount(3);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '05-usage-desktop.png'),
      fullPage: true
    });
  });

  test('11. Workspace membership & role-based UI (owner vs member) [Mocked API/Auth Browser E2E]', async ({
    page
  }) => {
    const state = createMockState({ seeded: true });
    // Also give defaultUser a second membership as 'member' in CSE Department
    state.membershipsByUser['user-owner-1'].push({
      tenantId: 'tenant-cse-dept',
      name: 'CSE Department',
      type: 'department',
      role: 'member',
      inviteCode: null,
      joinedAt: new Date().toISOString()
    });
    state.membersByTenant['tenant-cse-dept'].push({
      id: 'mem-4',
      userId: 'user-owner-1',
      email: 'president@abes.ac.in',
      role: 'member',
      joinedAt: new Date().toISOString()
    });

    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/members');

    // Owner view in GDG ABES
    await expect(page.getByRole('heading', { name: 'Workspace Members' })).toBeVisible();
    await expect(page.getByText('Owner Only')).toBeVisible();
    await expect(page.getByText('GDGABES1')).toBeVisible();

    // Regenerate invite code as owner
    await page.getByRole('button', { name: 'Regenerate' }).click();
    const confirmDialog = page.locator('dialog[open]');
    await expect(confirmDialog).toContainText(/Regenerate workspace invite code\?/i);
    await confirmDialog.getByRole('button', { name: 'Regenerate Code' }).click();
    await expect(page.getByLabel('Owner invite management').getByText(/NEW\d{5}/)).toBeVisible();

    // Switch active tenant to CSE Department (member role)
    await page.getByLabel('Switch active workspace').selectOption('tenant-cse-dept');
    await expect(page.getByText('Owner Only')).toHaveCount(0);
    await expect(page.getByText('hod.cse@abes.ac.in')).toBeVisible();
    await expect(page.getByText('Role: member').or(page.locator('.badge', { hasText: /^member$/i }).first())).toBeVisible();
  });

  test('12. Mobile responsiveness (390x844 drawer & layout) [Mocked API/Auth Browser E2E]', async ({
    page
  }) => {
    const state = createMockState({ seeded: true });
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');

    await expect(page.getByRole('heading', { name: 'GDG ABES' })).toBeVisible();
    await expect(page.locator('.app-sidebar')).toBeHidden();

    const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await expect(menuBtn).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, '06-dashboard-mobile.png'),
      fullPage: true
    });

    await menuBtn.click();
    const drawer = page.getByRole('dialog', { name: 'Mobile navigation drawer' });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('link', { name: 'My Files' }).click();

    await expect(page).toHaveURL(/\/files$/);
    await expect(drawer).toBeHidden();
  });

  test('13. Loading, empty, and error states (403 + retry recovery) [Mocked API/Auth Browser E2E]', async ({
    page
  }) => {
    const state = createMockState({ seeded: true });
    // Delay API slightly so loading skeleton can be observed
    state.forcedDelayMs = 350;
    state.forcedDashboardError = {
      status: 403,
      code: 'TENANT_ACCESS_DENIED',
      message: 'Cross-tenant access denied for this workspace.'
    };
    await installMockRoutes(page, state, { seedSession: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard');

    // Loading skeleton appears first
    await expect(page.locator('.skeleton').first()).toBeVisible();

    // Error state appears after 403 response
    await expect(page.getByRole('heading', { name: 'Dashboard failed to load' })).toBeVisible();
    await expect(page.getByText(/Cross-tenant access denied/i)).toBeVisible();

    // Clear error and click Try again -> recovers cleanly
    state.forcedDashboardError = null;
    state.forcedDelayMs = 0;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'GDG ABES' })).toBeVisible();
    await expect(page.getByText('Stored Files')).toBeVisible();

    // Empty state on FilesPage when workspace has 0 files
    state.filesByTenant['tenant-gdg-abes'] = [];
    await page.goto('/files');
    await expect(page.getByRole('heading', { name: 'This workspace vault is empty' })).toBeVisible();
  });

  test('14. Landing page responsive layout (320px-desktop) & favicon loading [Mocked API/Auth Browser E2E]', async ({
    page
  }) => {
    const state = createMockState({ seeded: true });
    state.activeUser = null;
    await installMockRoutes(page, state, { seedSession: false });

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    const faviconPromise = page.waitForResponse(
      (res) => res.url().endsWith('/favicon.svg') && res.request().method() === 'GET'
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const faviconResponse = await faviconPromise;
    expect(faviconResponse.status()).toBe(200);
    expect(faviconResponse.headers()['content-type'] || '').toContain('image/svg+xml');

    const widths = [320, 375, 390, 768, 1280];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      }));
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
