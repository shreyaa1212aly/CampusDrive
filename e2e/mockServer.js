import crypto from 'node:crypto';

export const SUPABASE_URL = 'https://mock-campusdrive.supabase.co';
export const SUPABASE_STORAGE_KEY = 'sb-mock-campusdrive-auth-token';
export const API_BASE_URL = 'http://127.0.0.1:4000';
export const QUOTA_BYTES = 15 * 1024 * 1024; // 15 MB

// Valid 1x1 cyan PNG binary for inline image preview rendering
const MOCK_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

// Minimal valid PDF document for inline iframe preview rendering
const MOCK_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF',
  'utf8'
);

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

function parseMultipartFile(buffer, contentTypeHeader = '') {
  const raw = buffer || Buffer.alloc(0);
  const text = raw.toString('latin1');
  const filenameMatch = /filename="([^"]+)"/i.exec(text);
  const filename = filenameMatch ? filenameMatch[1] : 'uploaded-file.pdf';

  let payloadBuffer = raw;
  const boundaryMatch = /boundary=([^\s;]+)/i.exec(contentTypeHeader);
  if (boundaryMatch) {
    const headerEnd = text.indexOf('\r\n\r\n');
    const boundaryMarker = `\r\n--${boundaryMatch[1]}`;
    const bodyEnd = text.lastIndexOf(boundaryMarker);
    if (headerEnd !== -1 && bodyEnd > headerEnd + 4) {
      payloadBuffer = raw.subarray(headerEnd + 4, bodyEnd);
    }
  }

  return {
    filename,
    buffer: payloadBuffer,
    sizeBytes: Math.max(1, payloadBuffer.length)
  };
}

function makeJwtToken(userId) {
  return `mock-jwt-${userId}-${Date.now()}`;
}

export function buildSupabaseSession(user) {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: makeJwtToken(user.id),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: `mock-refresh-${user.id}`,
    user: {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      email_confirmed_at: '2026-01-01T00:00:00.000Z'
    }
  };
}

export function createMockState({ seeded = true } = {}) {
  const now = Date.now();
  const tMinus = (mins) => new Date(now - mins * 60_000).toISOString();
  const tPlus = (mins) => new Date(now + mins * 60_000).toISOString();

  const defaultUser = {
    id: 'user-owner-1',
    email: 'president@abes.ac.in',
    password: 'Password123!'
  };

  if (!seeded) {
    return {
      users: [defaultUser],
      activeUser: null,
      tenants: {},
      membershipsByUser: {},
      filesByTenant: {},
      versionsByFile: {},
      sharesByTenant: {},
      sharesByToken: {},
      activitiesByTenant: {},
      usageHistoryByTenant: {},
      forcedDashboardError: null,
      forcedDelayMs: 0,
      seq: 100
    };
  }

  const tenant1Id = 'tenant-gdg-abes';
  const tenant2Id = 'tenant-cse-dept';

  const file1Id = 'file-charter-1';
  const file2Id = 'file-poster-2';

  const v1Id = 'ver-charter-1';
  const v2Id = 'ver-charter-2';
  const v3Id = 'ver-poster-1';

  const activeShareToken = 'tok-active-charter-2026';
  const expiredShareToken = 'tok-expired-charter-2026';

  return {
    users: [
      defaultUser,
      { id: 'user-member-2', email: 'coordinator@abes.ac.in', password: 'Password123!' }
    ],
    activeUser: defaultUser,
    tenants: {
      [tenant1Id]: {
        id: tenant1Id,
        name: 'GDG ABES',
        type: 'club',
        inviteCode: 'GDGABES1',
        createdAt: tMinus(180)
      },
      [tenant2Id]: {
        id: tenant2Id,
        name: 'CSE Department',
        type: 'department',
        inviteCode: 'CSDEPT26',
        createdAt: tMinus(240)
      }
    },
    membershipsByUser: {
      [defaultUser.id]: [
        {
          tenantId: tenant1Id,
          name: 'GDG ABES',
          type: 'club',
          role: 'owner',
          inviteCode: 'GDGABES1',
          joinedAt: tMinus(180)
        }
      ]
    },
    membersByTenant: {
      [tenant1Id]: [
        {
          id: 'mem-1',
          userId: defaultUser.id,
          email: defaultUser.email,
          role: 'owner',
          joinedAt: tMinus(180)
        },
        {
          id: 'mem-2',
          userId: 'user-member-2',
          email: 'coordinator@abes.ac.in',
          role: 'member',
          joinedAt: tMinus(120)
        }
      ],
      [tenant2Id]: [
        {
          id: 'mem-3',
          userId: 'user-hod-3',
          email: 'hod.cse@abes.ac.in',
          role: 'owner',
          joinedAt: tMinus(240)
        }
      ]
    },
    filesByTenant: {
      [tenant1Id]: [
        {
          id: file1Id,
          name: 'club-charter.pdf',
          extension: 'pdf',
          mimeType: 'application/pdf',
          sizeBytes: 2_450_000,
          currentVersionNumber: 2,
          versionCount: 2,
          sha256Hash: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3f12a4b90123456789abcdef0',
          uploadedByEmail: defaultUser.email,
          updatedAt: tMinus(25)
        },
        {
          id: file2Id,
          name: 'campus-poster.png',
          extension: 'png',
          mimeType: 'image/png',
          sizeBytes: 1_240_000,
          currentVersionNumber: 1,
          versionCount: 1,
          sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          uploadedByEmail: 'coordinator@abes.ac.in',
          updatedAt: tMinus(40)
        }
      ],
      [tenant2Id]: [
        {
          id: 'file-syllabus-3',
          name: 'cse-timetable.docx',
          extension: 'docx',
          mimeType: MIME_BY_EXT.docx,
          sizeBytes: 512_000,
          currentVersionNumber: 1,
          versionCount: 1,
          sha256Hash: 'b10a8db164e0754105b7a99be72e3fe5b10a8db164e0754105b7a99be72e3fe5',
          uploadedByEmail: 'hod.cse@abes.ac.in',
          updatedAt: tMinus(90)
        }
      ]
    },
    versionsByFile: {
      [file1Id]: [
        {
          id: v2Id,
          versionNumber: 2,
          sha256Hash: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3f12a4b90123456789abcdef0',
          sizeBytes: 2_450_000,
          uploadedByEmail: defaultUser.email,
          createdAt: tMinus(25),
          isCurrent: true,
          restoredFromVersion: null
        },
        {
          id: v1Id,
          versionNumber: 1,
          sha256Hash: '7c4a8d09ca3762af61e59520943dc26494f8941b7c4a8d09ca3762af61e59520',
          sizeBytes: 1_850_000,
          uploadedByEmail: defaultUser.email,
          createdAt: tMinus(60),
          isCurrent: false,
          restoredFromVersion: null
        }
      ],
      [file2Id]: [
        {
          id: v3Id,
          versionNumber: 1,
          sha256Hash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          sizeBytes: 1_240_000,
          uploadedByEmail: 'coordinator@abes.ac.in',
          createdAt: tMinus(40),
          isCurrent: true,
          restoredFromVersion: null
        }
      ]
    },
    sharesByTenant: {
      [tenant1Id]: [
        {
          id: 'share-1',
          token: activeShareToken,
          fileId: file1Id,
          fileName: 'club-charter.pdf',
          mimeType: 'application/pdf',
          versionNumber: 2,
          sizeBytes: 2_450_000,
          expiresAt: tPlus(9),
          isExpired: false,
          revokedAt: null,
          downloadCount: 2,
          createdAt: tMinus(1),
          shareUrl: `${API_BASE_URL}/s/${activeShareToken}`
        },
        {
          id: 'share-2',
          token: expiredShareToken,
          fileId: file2Id,
          fileName: 'campus-poster.png',
          mimeType: 'image/png',
          versionNumber: 1,
          sizeBytes: 1_240_000,
          expiresAt: tMinus(15),
          isExpired: true,
          revokedAt: null,
          downloadCount: 5,
          createdAt: tMinus(25),
          shareUrl: `${API_BASE_URL}/s/${expiredShareToken}`
        }
      ],
      [tenant2Id]: []
    },
    sharesByToken: {
      [activeShareToken]: {
        token: activeShareToken,
        fileName: 'club-charter.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2_450_000,
        expiresAt: tPlus(9),
        isExpired: false
      },
      [expiredShareToken]: {
        token: expiredShareToken,
        fileName: 'campus-poster.png',
        mimeType: 'image/png',
        sizeBytes: 1_240_000,
        expiresAt: tMinus(15),
        isExpired: true
      }
    },
    activitiesByTenant: {
      [tenant1Id]: [
        {
          id: 'act-1',
          action: 'share',
          fileName: 'club-charter.pdf',
          actorEmail: defaultUser.email,
          metadata: { versionNumber: 2 },
          createdAt: tMinus(1)
        },
        {
          id: 'act-2',
          action: 'upload',
          fileName: 'club-charter.pdf',
          actorEmail: defaultUser.email,
          metadata: { versionNumber: 2, sizeBytes: 2_450_000 },
          createdAt: tMinus(25)
        },
        {
          id: 'act-3',
          action: 'upload',
          fileName: 'campus-poster.png',
          actorEmail: 'coordinator@abes.ac.in',
          metadata: { versionNumber: 1, sizeBytes: 1_240_000, deduplicated: true },
          createdAt: tMinus(40)
        },
        {
          id: 'act-4',
          action: 'download',
          fileName: 'campus-poster.png',
          actorEmail: defaultUser.email,
          metadata: { versionNumber: 1 },
          createdAt: tMinus(30)
        }
      ],
      [tenant2Id]: []
    },
    usageHistoryByTenant: {
      [tenant1Id]: [
        { recordedAt: tMinus(120), usedBytes: 1_850_000, fileCount: 1 },
        { recordedAt: tMinus(40), usedBytes: 3_090_000, fileCount: 2 },
        { recordedAt: tMinus(25), usedBytes: 5_540_000, fileCount: 2 }
      ],
      [tenant2Id]: [
        { recordedAt: tMinus(90), usedBytes: 512_000, fileCount: 1 }
      ]
    },
    forcedDashboardError: null,
    forcedDelayMs: 0,
    seq: 100
  };
}

function computeTenantUsage(state, tenantId) {
  const files = state.filesByTenant[tenantId] || [];
  let logicalBytes = 0;
  let versionCount = 0;
  const uniqueHashes = new Set();
  let uniqueBytes = 0;

  for (const f of files) {
    const versions = state.versionsByFile[f.id] || [
      { sha256Hash: f.sha256Hash, sizeBytes: f.sizeBytes }
    ];
    for (const v of versions) {
      versionCount += 1;
      logicalBytes += Number(v.sizeBytes || 0);
      if (v.sha256Hash && !uniqueHashes.has(v.sha256Hash)) {
        uniqueHashes.add(v.sha256Hash);
        uniqueBytes += Number(v.sizeBytes || 0);
      } else if (!v.sha256Hash) {
        uniqueBytes += Number(v.sizeBytes || 0);
      }
    }
  }

  // Keep seeded deduplication savings visible even before duplicate upload
  const baseSaved = tenantId === 'tenant-gdg-abes' ? 1_240_000 : 0;
  const dedupSavedBytes = Math.max(baseSaved, logicalBytes - uniqueBytes);
  const usedBytes = uniqueBytes;
  const remainingBytes = Math.max(0, QUOTA_BYTES - usedBytes);
  const percentUsed = Number(((usedBytes / QUOTA_BYTES) * 100).toFixed(2));
  const usageHistory = state.usageHistoryByTenant[tenantId] || [
    { recordedAt: new Date().toISOString(), usedBytes, fileCount: files.length }
  ];

  return {
    usedBytes,
    quotaBytes: QUOTA_BYTES,
    remainingBytes,
    percentUsed,
    dedupSavedBytes,
    fileCount: files.length,
    versionCount,
    uniqueBlobCount: uniqueHashes.size || files.length,
    usageHistory
  };
}

export async function installMockRoutes(page, state, { seedSession = true } = {}) {
  const context = page.context();

  if (seedSession && state.activeUser) {
    const sessionObj = buildSupabaseSession(state.activeUser);
    await context.addInitScript(
      ({ key, value }) => {
        window.localStorage.setItem(key, JSON.stringify(value));
      },
      { key: SUPABASE_STORAGE_KEY, value: sessionObj }
    );
  }

  const json = (route, status, body) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*'
      },
      body: JSON.stringify(body)
    });

  // Mock Supabase Auth endpoints
  await context.route(`${SUPABASE_URL}/auth/v1/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;

    if (req.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
          'access-control-allow-headers': '*'
        }
      });
    }

    if (pathname.endsWith('/token')) {
      const grantType = url.searchParams.get('grant_type');
      let body = {};
      try {
        body = req.postDataJSON() || {};
      } catch {
        body = {};
      }

      if (grantType === 'refresh_token') {
        const user = state.activeUser || state.users[0];
        return json(route, 200, buildSupabaseSession(user));
      }

      const found = state.users.find(
        (u) => u.email.toLowerCase() === String(body.email || '').toLowerCase()
      );
      if (!found || found.password !== body.password) {
        return json(route, 400, {
          error: 'invalid_grant',
          error_description: 'Invalid login credentials'
        });
      }
      state.activeUser = found;
      return json(route, 200, buildSupabaseSession(found));
    }

    if (pathname.endsWith('/signup')) {
      let body = {};
      try {
        body = req.postDataJSON() || {};
      } catch {
        body = {};
      }
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      let existing = state.users.find((u) => u.email.toLowerCase() === email);
      if (!existing) {
        state.seq += 1;
        existing = {
          id: `user-${state.seq}`,
          email,
          password
        };
        state.users.push(existing);
        state.membershipsByUser[existing.id] = [];
      }
      state.activeUser = existing;
      const session = buildSupabaseSession(existing);
      return json(route, 200, {
        ...session,
        user: session.user
      });
    }

    if (pathname.endsWith('/logout')) {
      state.activeUser = null;
      return route.fulfill({
        status: 204,
        headers: { 'access-control-allow-origin': '*' }
      });
    }

    if (pathname.endsWith('/user')) {
      const user = state.activeUser || state.users[0];
      return json(route, 200, buildSupabaseSession(user).user);
    }

    return json(route, 200, {});
  });

  // Mock CampusDrive Backend REST API + Mock Storage binary URLs
  await context.route(`${API_BASE_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();

    if (method === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS',
          'access-control-allow-headers': '*'
        }
      });
    }

    if (state.forcedDelayMs > 0) {
      await new Promise((r) => setTimeout(r, state.forcedDelayMs));
    }

    // Mock binary storage downloads / previews
    if (pathname.startsWith('/mock-storage/')) {
      if (pathname.endsWith('.png') || pathname.includes('png') || pathname.includes('jpg')) {
        return route.fulfill({
          status: 200,
          contentType: 'image/png',
          headers: { 'access-control-allow-origin': '*' },
          body: MOCK_PNG_BUFFER
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        headers: { 'access-control-allow-origin': '*' },
        body: MOCK_PDF_BUFFER
      });
    }

    if (pathname === '/health') {
      return json(route, 200, { status: 'ok', problem: 3, service: 'campusdrive-api' });
    }

    if (pathname === '/api/config') {
      return json(route, 200, {
        problemNumber: 3,
        quotaMb: 15,
        quotaBytes: QUOTA_BYTES,
        shareExpiryMinutes: 10,
        shareExpirySeconds: 600,
        maxVersionsKept: 3,
        allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx']
      });
    }

    // Public Share Routes
    const shareMetaMatch = /^\/s\/([^/]+)\/meta$/.exec(pathname);
    if (shareMetaMatch && method === 'GET') {
      const shareToken = decodeURIComponent(shareMetaMatch[1]);
      const entry = state.sharesByToken[shareToken];
      if (!entry) {
        return json(route, 404, { error: 'Share link not found.', code: 'SHARE_NOT_FOUND' });
      }
      const expired = entry.isExpired || new Date(entry.expiresAt).getTime() <= Date.now();
      if (expired) {
        return json(route, 410, {
          error: 'Temporary CampusDrive share links expire automatically after 10 minutes.',
          code: 'SHARE_EXPIRED'
        });
      }
      return json(route, 200, {
        token: entry.token,
        fileName: entry.fileName,
        mimeType: entry.mimeType,
        sizeBytes: entry.sizeBytes,
        expiresAt: entry.expiresAt
      });
    }

    const shareDownloadMatch = /^\/s\/([^/]+)$/.exec(pathname);
    if (shareDownloadMatch && method === 'GET') {
      const shareToken = decodeURIComponent(shareDownloadMatch[1]);
      const entry = state.sharesByToken[shareToken];
      if (!entry) {
        return json(route, 404, { error: 'Share link not found.', code: 'SHARE_NOT_FOUND' });
      }
      const expired = entry.isExpired || new Date(entry.expiresAt).getTime() <= Date.now();
      if (expired) {
        return json(route, 410, { error: 'Share link expired.', code: 'SHARE_EXPIRED' });
      }
      return route.fulfill({
        status: 200,
        contentType: entry.mimeType || 'application/pdf',
        headers: {
          'content-disposition': `attachment; filename="${entry.fileName}"`,
          'access-control-allow-origin': '*'
        },
        body: entry.mimeType === 'image/png' ? MOCK_PNG_BUFFER : MOCK_PDF_BUFFER
      });
    }

    // Resolve authenticated user from activeUser or JWT suffix
    const authHeader = req.headers()['authorization'] || '';
    if (!authHeader.startsWith('Bearer ')) {
      return json(route, 401, { error: 'Missing Authorization header', code: 'UNAUTHORIZED' });
    }
    const currentUser = state.activeUser || state.users[0];

    if (pathname === '/api/auth/me' && method === 'GET') {
      const memberships = state.membershipsByUser[currentUser.id] || [];
      return json(route, 200, {
        user: { id: currentUser.id, email: currentUser.email },
        memberships
      });
    }

    // Create workspace
    if (pathname === '/api/tenants' && method === 'POST') {
      const body = req.postDataJSON() || {};
      state.seq += 1;
      const tenantId = `tenant-${state.seq}`;
      const inviteCode = `ABES${String(state.seq).padStart(4, '0')}`;
      const nowIso = new Date().toISOString();
      const tenant = {
        id: tenantId,
        name: body.name,
        type: body.type || 'club',
        inviteCode,
        createdAt: nowIso
      };
      const membership = {
        tenantId,
        name: tenant.name,
        type: tenant.type,
        role: 'owner',
        inviteCode,
        joinedAt: nowIso
      };
      state.tenants[tenantId] = tenant;
      state.membershipsByUser[currentUser.id] = [
        ...(state.membershipsByUser[currentUser.id] || []),
        membership
      ];
      state.membersByTenant[tenantId] = [
        {
          id: `mem-${state.seq}`,
          userId: currentUser.id,
          email: currentUser.email,
          role: 'owner',
          joinedAt: nowIso
        }
      ];
      state.filesByTenant[tenantId] = [];
      state.sharesByTenant[tenantId] = [];
      state.activitiesByTenant[tenantId] = [];
      state.usageHistoryByTenant[tenantId] = [];

      return json(route, 201, { tenant, membership });
    }

    // Join workspace
    if (pathname === '/api/tenants/join' && method === 'POST') {
      const body = req.postDataJSON() || {};
      const code = String(body.inviteCode || '').trim().toUpperCase();
      const targetTenant = Object.values(state.tenants).find(
        (t) => t.inviteCode.toUpperCase() === code
      );
      if (!targetTenant) {
        return json(route, 404, { error: 'Invalid invite code.', code: 'INVALID_INVITE_CODE' });
      }
      const userMemberships = state.membershipsByUser[currentUser.id] || [];
      const existing = userMemberships.find((m) => m.tenantId === targetTenant.id);
      if (existing) {
        return json(route, 200, {
          tenant: targetTenant,
          membership: existing,
          alreadyMember: true
        });
      }
      const nowIso = new Date().toISOString();
      const membership = {
        tenantId: targetTenant.id,
        name: targetTenant.name,
        type: targetTenant.type,
        role: 'member',
        inviteCode: null,
        joinedAt: nowIso
      };
      state.membershipsByUser[currentUser.id] = [...userMemberships, membership];
      state.seq += 1;
      state.membersByTenant[targetTenant.id] = [
        ...(state.membersByTenant[targetTenant.id] || []),
        {
          id: `mem-${state.seq}`,
          userId: currentUser.id,
          email: currentUser.email,
          role: 'member',
          joinedAt: nowIso
        }
      ];
      return json(route, 200, {
        tenant: targetTenant,
        membership,
        alreadyMember: false
      });
    }

    const activeTenantId = req.headers()['x-tenant-id'];

    // Forced error simulation for Scenario 13
    if (state.forcedDashboardError && pathname.includes('/usage')) {
      const errCfg = state.forcedDashboardError;
      return json(route, errCfg.status || 403, {
        error: errCfg.message || 'Cross-tenant access denied.',
        code: errCfg.code || 'TENANT_ACCESS_DENIED'
      });
    }

    // Tenant Usage
    const usageMatch = /^\/api\/tenants\/([^/]+)\/usage$/.exec(pathname);
    if (usageMatch && method === 'GET') {
      return json(route, 200, computeTenantUsage(state, usageMatch[1]));
    }

    // Tenant Activity
    const activityMatch = /^\/api\/tenants\/([^/]+)\/activity$/.exec(pathname);
    if (activityMatch && method === 'GET') {
      const tenantId = activityMatch[1];
      const action = url.searchParams.get('action');
      const limit = Number(url.searchParams.get('limit') || 100);
      let list = state.activitiesByTenant[tenantId] || [];
      if (action && action !== 'all') {
        list = list.filter((a) => a.action === action);
      }
      return json(route, 200, { activities: list.slice(0, limit) });
    }

    // Tenant Members
    const membersMatch = /^\/api\/tenants\/([^/]+)\/members$/.exec(pathname);
    if (membersMatch && method === 'GET') {
      return json(route, 200, { members: state.membersByTenant[membersMatch[1]] || [] });
    }

    // Regenerate Invite Code
    const regenMatch = /^\/api\/tenants\/([^/]+)\/invite\/regenerate$/.exec(pathname);
    if (regenMatch && method === 'POST') {
      const tenantId = regenMatch[1];
      state.seq += 1;
      const newCode = `NEW${String(state.seq).padStart(5, '0')}`;
      if (state.tenants[tenantId]) {
        state.tenants[tenantId].inviteCode = newCode;
      }
      const userMems = state.membershipsByUser[currentUser.id] || [];
      for (const m of userMems) {
        if (m.tenantId === tenantId) {
          m.inviteCode = newCode;
        }
      }
      return json(route, 200, { inviteCode: newCode });
    }

    // Tenant Shares
    const tenantSharesMatch = /^\/api\/tenants\/([^/]+)\/shares$/.exec(pathname);
    if (tenantSharesMatch && method === 'GET') {
      return json(route, 200, { shares: state.sharesByTenant[tenantSharesMatch[1]] || [] });
    }

    // List Files
    if (pathname === '/api/files' && method === 'GET') {
      return json(route, 200, { files: state.filesByTenant[activeTenantId] || [] });
    }

    // Upload File
    if (pathname === '/api/files' && method === 'POST') {
      const parsed = parseMultipartFile(req.postDataBuffer(), req.headers()['content-type']);
      const filename = parsed.filename;
      const ext = filename.includes('.') ? filename.split('.').pop().toLowerCase() : 'pdf';
      const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';

      if (filename.toLowerCase().includes('quota-overflow')) {
        const usage = computeTenantUsage(state, activeTenantId);
        const incomingBytes = 14_000_000;
        return json(route, 413, {
          error: 'Uploading this file exceeds the 15 MB tenant storage quota.',
          code: 'QUOTA_EXCEEDED',
          details: {
            usedBytes: usage.usedBytes,
            quotaBytes: QUOTA_BYTES,
            incomingBytes,
            remainingBytes: usage.remainingBytes,
            excessBytes: Math.max(1, usage.usedBytes + incomingBytes - QUOTA_BYTES)
          }
        });
      }

      const hash = crypto.createHash('sha256').update(parsed.buffer).digest('hex');
      const nowIso = new Date().toISOString();
      const tenantFiles = state.filesByTenant[activeTenantId] || [];
      let existingFile = tenantFiles.find((f) => f.name === filename);

      // Check if SHA-256 hash already exists in tenant for deduplication
      let deduplicated = false;
      for (const tf of tenantFiles) {
        const vers = state.versionsByFile[tf.id] || [];
        if (vers.some((v) => v.sha256Hash === hash)) {
          deduplicated = true;
          break;
        }
      }

      state.seq += 1;
      const newVerId = `ver-${state.seq}`;
      const sizeBytes = Math.max(parsed.sizeBytes, 1280);

      if (existingFile) {
        const prevVersions = (state.versionsByFile[existingFile.id] || []).map((v) => ({
          ...v,
          isCurrent: false
        }));
        const nextVersionNumber = (existingFile.currentVersionNumber || 1) + 1;
        const newVer = {
          id: newVerId,
          versionNumber: nextVersionNumber,
          sha256Hash: hash,
          sizeBytes,
          uploadedByEmail: currentUser.email,
          createdAt: nowIso,
          isCurrent: true,
          restoredFromVersion: null
        };
        const retained = [newVer, ...prevVersions].slice(0, 3);
        state.versionsByFile[existingFile.id] = retained;
        existingFile.currentVersionNumber = nextVersionNumber;
        existingFile.versionCount = retained.length;
        existingFile.sizeBytes = sizeBytes;
        existingFile.sha256Hash = hash;
        existingFile.updatedAt = nowIso;

        state.activitiesByTenant[activeTenantId] = [
          {
            id: `act-${state.seq}`,
            action: 'upload',
            fileName: existingFile.name,
            actorEmail: currentUser.email,
            metadata: { versionNumber: nextVersionNumber, sizeBytes, deduplicated },
            createdAt: nowIso
          },
          ...(state.activitiesByTenant[activeTenantId] || [])
        ];

        const updatedUsage = computeTenantUsage(state, activeTenantId);
        state.usageHistoryByTenant[activeTenantId] = [
          ...(state.usageHistoryByTenant[activeTenantId] || []),
          { recordedAt: nowIso, usedBytes: updatedUsage.usedBytes, fileCount: tenantFiles.length }
        ];

        return json(route, 201, { file: existingFile, version: newVer, deduplicated });
      }

      const newFileId = `file-${state.seq}`;
      const newFile = {
        id: newFileId,
        name: filename,
        extension: ext,
        mimeType,
        sizeBytes,
        currentVersionNumber: 1,
        versionCount: 1,
        sha256Hash: hash,
        uploadedByEmail: currentUser.email,
        updatedAt: nowIso
      };
      const firstVersion = {
        id: newVerId,
        versionNumber: 1,
        sha256Hash: hash,
        sizeBytes,
        uploadedByEmail: currentUser.email,
        createdAt: nowIso,
        isCurrent: true,
        restoredFromVersion: null
      };

      state.filesByTenant[activeTenantId] = [newFile, ...tenantFiles];
      state.versionsByFile[newFileId] = [firstVersion];
      state.activitiesByTenant[activeTenantId] = [
        {
          id: `act-${state.seq}`,
          action: 'upload',
          fileName: filename,
          actorEmail: currentUser.email,
          metadata: { versionNumber: 1, sizeBytes, deduplicated },
          createdAt: nowIso
        },
        ...(state.activitiesByTenant[activeTenantId] || [])
      ];

      const updatedUsage = computeTenantUsage(state, activeTenantId);
      state.usageHistoryByTenant[activeTenantId] = [
        ...(state.usageHistoryByTenant[activeTenantId] || []),
        {
          recordedAt: nowIso,
          usedBytes: updatedUsage.usedBytes,
          fileCount: state.filesByTenant[activeTenantId].length
        }
      ];

      return json(route, 201, { file: newFile, version: firstVersion, deduplicated });
    }

    // Preview URL
    const previewMatch = /^\/api\/files\/([^/]+)\/preview$/.exec(pathname);
    if (previewMatch && method === 'GET') {
      const fileId = previewMatch[1];
      const file = (state.filesByTenant[activeTenantId] || []).find((f) => f.id === fileId);
      const ext = file?.extension || 'pdf';
      return json(route, 200, {
        previewUrl: `${API_BASE_URL}/mock-storage/${fileId}.${ext}`,
        mimeType: file?.mimeType || 'application/pdf'
      });
    }

    // Download URL
    const downloadMatch = /^\/api\/files\/([^/]+)\/download$/.exec(pathname);
    if (downloadMatch && method === 'GET') {
      const fileId = downloadMatch[1];
      const file = (state.filesByTenant[activeTenantId] || []).find((f) => f.id === fileId);
      const ext = file?.extension || 'pdf';
      state.seq += 1;
      if (file) {
        state.activitiesByTenant[activeTenantId] = [
          {
            id: `act-${state.seq}`,
            action: 'download',
            fileName: file.name,
            actorEmail: currentUser.email,
            metadata: { versionNumber: file.currentVersionNumber || 1 },
            createdAt: new Date().toISOString()
          },
          ...(state.activitiesByTenant[activeTenantId] || [])
        ];
      }
      return json(route, 200, {
        downloadUrl: `${API_BASE_URL}/mock-storage/${fileId}.${ext}`
      });
    }

    // List Versions
    const versionsMatch = /^\/api\/files\/([^/]+)\/versions$/.exec(pathname);
    if (versionsMatch && method === 'GET') {
      const fileId = versionsMatch[1];
      const file = (state.filesByTenant[activeTenantId] || []).find((f) => f.id === fileId);
      return json(route, 200, {
        file: file || { id: fileId, name: 'document.pdf' },
        versions: state.versionsByFile[fileId] || []
      });
    }

    // Restore Version
    const restoreMatch = /^\/api\/files\/([^/]+)\/restore$/.exec(pathname);
    if (restoreMatch && method === 'POST') {
      const fileId = restoreMatch[1];
      const body = req.postDataJSON() || {};
      const versions = state.versionsByFile[fileId] || [];
      const target = versions.find((v) => v.id === body.versionId) || versions[versions.length - 1];
      const file = (state.filesByTenant[activeTenantId] || []).find((f) => f.id === fileId);

      state.seq += 1;
      const nextNum = (file?.currentVersionNumber || 1) + 1;
      const nowIso = new Date().toISOString();
      const restored = {
        id: `ver-${state.seq}`,
        versionNumber: nextNum,
        sha256Hash: target.sha256Hash,
        sizeBytes: target.sizeBytes,
        uploadedByEmail: currentUser.email,
        createdAt: nowIso,
        isCurrent: true,
        restoredFromVersion: target.versionNumber
      };

      const updatedList = [
        restored,
        ...versions.map((v) => ({ ...v, isCurrent: false }))
      ].slice(0, 3);
      state.versionsByFile[fileId] = updatedList;

      if (file) {
        file.currentVersionNumber = nextNum;
        file.versionCount = updatedList.length;
        file.sizeBytes = target.sizeBytes;
        file.sha256Hash = target.sha256Hash;
        file.updatedAt = nowIso;

        state.activitiesByTenant[activeTenantId] = [
          {
            id: `act-${state.seq}`,
            action: 'restore',
            fileName: file.name,
            actorEmail: currentUser.email,
            metadata: {
              newVersionNumber: nextNum,
              restoredFromVersion: target.versionNumber
            },
            createdAt: nowIso
          },
          ...(state.activitiesByTenant[activeTenantId] || [])
        ];
      }

      return json(route, 200, { file, restoredVersion: restored });
    }

    // Create Share Link
    const createShareMatch = /^\/api\/files\/([^/]+)\/share$/.exec(pathname);
    if (createShareMatch && method === 'POST') {
      const fileId = createShareMatch[1];
      const file = (state.filesByTenant[activeTenantId] || []).find((f) => f.id === fileId);
      state.seq += 1;
      const shareToken = `tok-live-${state.seq}`;
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
      const shareRecord = {
        id: `share-${state.seq}`,
        token: shareToken,
        fileId,
        fileName: file?.name || 'file.pdf',
        mimeType: file?.mimeType || 'application/pdf',
        versionNumber: file?.currentVersionNumber || 1,
        sizeBytes: file?.sizeBytes || 1024,
        expiresAt,
        isExpired: false,
        revokedAt: null,
        downloadCount: 0,
        createdAt: nowIso,
        shareUrl: `${API_BASE_URL}/s/${shareToken}`
      };
      state.sharesByTenant[activeTenantId] = [
        shareRecord,
        ...(state.sharesByTenant[activeTenantId] || [])
      ];
      state.sharesByToken[shareToken] = shareRecord;

      state.activitiesByTenant[activeTenantId] = [
        {
          id: `act-${state.seq}`,
          action: 'share',
          fileName: shareRecord.fileName,
          actorEmail: currentUser.email,
          metadata: { versionNumber: shareRecord.versionNumber },
          createdAt: nowIso
        },
        ...(state.activitiesByTenant[activeTenantId] || [])
      ];

      return json(route, 201, shareRecord);
    }

    // Delete File
    const deleteFileMatch = /^\/api\/files\/([^/]+)$/.exec(pathname);
    if (deleteFileMatch && method === 'DELETE') {
      const fileId = deleteFileMatch[1];
      const list = state.filesByTenant[activeTenantId] || [];
      const target = list.find((f) => f.id === fileId);
      state.filesByTenant[activeTenantId] = list.filter((f) => f.id !== fileId);
      delete state.versionsByFile[fileId];

      state.seq += 1;
      const freedBytes = target?.sizeBytes || 0;
      if (target) {
        state.activitiesByTenant[activeTenantId] = [
          {
            id: `act-${state.seq}`,
            action: 'delete',
            fileName: target.name,
            actorEmail: currentUser.email,
            metadata: { freedBytes },
            createdAt: new Date().toISOString()
          },
          ...(state.activitiesByTenant[activeTenantId] || [])
        ];
      }

      return json(route, 200, { deleted: true, freedBytes });
    }

    return json(route, 404, { error: `Unhandled mock route: ${method} ${pathname}` });
  });
}
