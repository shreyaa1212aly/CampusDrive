import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { createTenantMiddleware } from '../src/middleware/tenantContext.js';
import { createTenantService } from '../src/services/tenantService.js';
import { createAuthRoutes } from '../src/routes/authRoutes.js';
import { createTenantRoutes } from '../src/routes/tenantRoutes.js';
import { SYSTEM_CONFIG } from '../src/config/systemConfig.js';

const USER_A = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@abes.ac.in' };
const USER_B = { id: '22222222-2222-4222-8222-222222222222', email: 'member@abes.ac.in' };
const USER_OUTSIDER = { id: '33333333-3333-4333-8333-333333333333', email: 'outsider@abes.ac.in' };
const USER_UNVERIFIED = {
  id: '44444444-4444-4444-8444-444444444444',
  email: 'unverified@abes.ac.in',
  email_confirmed_at: null
};

function createMockSupabase() {
  const db = {
    tenants: [],
    tenant_members: [],
    storage_blobs: [],
    files: [],
    file_versions: [],
    activity_logs: [],
    usage_snapshots: []
  };

  let idCounter = 1;
  let tenantInsertCalls = 0;
  const nextUuid = () => {
    const hex = String(idCounter++).padStart(12, '0');
    return `aaaaaaaa-aaaa-4aaa-8aaa-${hex}`;
  };

  const tokenMap = {
    'token-a': USER_A,
    'token-b': USER_B,
    'token-outsider': USER_OUTSIDER,
    'token-unverified': USER_UNVERIFIED
  };

  function makeQuery(table) {
    const state = {
      filters: [],
      orders: [],
      limitCount: null,
      mode: 'select',
      payload: null
    };

    function applyFilters(rows) {
      return rows.filter((row) =>
        state.filters.every((f) => {
          if (f.type === 'eq') return row[f.col] === f.val;
          if (f.type === 'in') return f.vals.includes(row[f.col]);
          return true;
        })
      );
    }

    function execute() {
      const rows = db[table] || [];
      if (state.mode === 'insert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        const inserted = items.map((item) => {
          const now = new Date().toISOString();
          const row = {
            id: nextUuid(),
            created_at: now,
            ...(table === 'tenant_members' ? { joined_at: now } : {}),
            ...(table === 'usage_snapshots' ? { recorded_at: now } : {}),
            ...item
          };
          if (table === 'tenants') {
            tenantInsertCalls += 1;
            if (!row.created_by) {
              return { __notNullError: true };
            }
          }
          if (table === 'tenants' && db.tenants.some((t) => t.invite_code === row.invite_code)) {
            return { __dupError: true };
          }
          db[table].push(row);
          return row;
        });
        if (inserted.some((r) => r.__notNullError)) {
          return {
            data: null,
            error: { code: '23502', message: 'null value in column "created_by" violates not-null constraint' }
          };
        }
        if (inserted.some((r) => r.__dupError)) {
          return { data: null, error: { code: '23505', message: 'duplicate key value' } };
        }
        return { data: inserted, error: null };
      }

      if (state.mode === 'update') {
        const matching = applyFilters(rows);
        matching.forEach((row) => Object.assign(row, state.payload));
        return { data: matching, error: null };
      }

      if (state.mode === 'delete') {
        const matching = applyFilters(rows);
        db[table] = rows.filter((r) => !matching.includes(r));
        return { data: matching, error: null };
      }

      let result = applyFilters([...rows]);
      if (table === 'tenant_members') {
        result = result.map((m) => ({
          ...m,
          tenants: db.tenants.find((t) => t.id === m.tenant_id) || null
        }));
      }

      for (const ord of state.orders) {
        result.sort((a, b) => {
          const av = String(a[ord.col] ?? '');
          const bv = String(b[ord.col] ?? '');
          return ord.ascending ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (state.limitCount !== null) {
        result = result.slice(0, state.limitCount);
      }
      return { data: result, error: null };
    }

    const builder = {
      select() { return builder; },
      insert(payload) { state.mode = 'insert'; state.payload = payload; return builder; },
      update(payload) { state.mode = 'update'; state.payload = payload; return builder; },
      delete() { state.mode = 'delete'; return builder; },
      eq(col, val) { state.filters.push({ type: 'eq', col, val }); return builder; },
      in(col, vals) { state.filters.push({ type: 'in', col, vals }); return builder; },
      order(col, { ascending = true } = {}) { state.orders.push({ col, ascending }); return builder; },
      limit(n) { state.limitCount = n; return builder; },
      async single() {
        const res = execute();
        if (res.error) return res;
        if (!res.data?.length) return { data: null, error: { code: 'PGRST116', message: 'No rows' } };
        return { data: res.data[0], error: null };
      },
      async maybeSingle() {
        const res = execute();
        if (res.error) return res;
        return { data: res.data?.[0] ?? null, error: null };
      },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      }
    };

    return builder;
  }

  return {
    db,
    getTenantInsertCalls: () => tenantInsertCalls,
    auth: {
      async getUser(token) {
        const user = tokenMap[token];
        if (!user) return { data: { user: null }, error: { message: 'Invalid JWT' } };
        return { data: { user }, error: null };
      }
    },
    from: makeQuery,
    async rpc(fnName, params) {
      if (fnName === 'get_tenant_usage') {
        const tenant = db.tenants.find((t) => t.id === params.p_tenant_id);
        if (!tenant) return { data: [], error: null };
        const blobs = db.storage_blobs.filter((b) => b.tenant_id === tenant.id && b.ref_count > 0);
        const usedBytes = blobs.reduce((s, b) => s + Number(b.size_bytes), 0);
        return {
          data: [{
            tenant_id: tenant.id,
            used_bytes: usedBytes,
            quota_bytes: tenant.quota_bytes,
            file_count: db.files.filter((f) => f.tenant_id === tenant.id).length,
            version_count: db.file_versions.filter((v) => v.tenant_id === tenant.id).length,
            unique_blob_count: blobs.length,
            total_logical_bytes: usedBytes,
            dedup_saved_bytes: 0
          }],
          error: null
        };
      }
      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    }
  };
}

async function startTestServer() {
  const mockSupabase = createMockSupabase();
  const provider = () => mockSupabase;
  const requireAuth = createAuthMiddleware(provider);
  const { requireTenantMember, requireTenantOwner } = createTenantMiddleware(provider);
  const tenantService = createTenantService(provider);

  const app = createApp({
    authRouter: createAuthRoutes({ requireAuth, service: tenantService }),
    tenantRouter: createTenantRoutes({
      requireAuth,
      requireTenantMember,
      requireTenantOwner,
      service: tenantService
    })
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    mockSupabase,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

async function requestJson(baseUrl, path, { method = 'GET', token, headers = {}, body } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('Wave 1 auth, tenant creation, invite join, RBAC, and cross-tenant IDOR isolation', async () => {
  const srv = await startTestServer();
  try {
    // 1. Health and config endpoints work
    const health = await requestJson(srv.baseUrl, '/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.problem, 3);
    assert.ok(health.data.roll_no);
    assert.ok(health.data.commit);

    const configRes = await requestJson(srv.baseUrl, '/api/config');
    assert.equal(configRes.status, 200);
    assert.equal(configRes.data.quotaBytes, SYSTEM_CONFIG.TENANT_QUOTA_BYTES);

    // 2. Unauthenticated & invalid token requests rejected with 401
    const noAuth = await requestJson(srv.baseUrl, '/api/auth/me');
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.data.code, 'AUTH_REQUIRED');

    const badAuth = await requestJson(srv.baseUrl, '/api/auth/me', { token: 'bad-token' });
    assert.equal(badAuth.status, 401);
    assert.equal(badAuth.data.code, 'INVALID_TOKEN');

    // 2b. Unverified Supabase email users are rejected with 403 EMAIL_NOT_VERIFIED
    const unverifiedAuth = await requestJson(srv.baseUrl, '/api/auth/me', {
      token: 'token-unverified'
    });
    assert.equal(unverifiedAuth.status, 403);
    assert.equal(unverifiedAuth.data.code, 'EMAIL_NOT_VERIFIED');

    // 3. Owner creates tenant
    const created = await requestJson(srv.baseUrl, '/api/tenants', {
      method: 'POST',
      token: 'token-a',
      body: { name: 'ACM ABES Chapter', type: 'club' }
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.membership.role, 'owner');
    assert.ok(created.data.tenant.inviteCode);
    assert.equal(srv.mockSupabase.getTenantInsertCalls(), 1);
    assert.equal(srv.mockSupabase.db.tenants[0].created_by, USER_A.id);
    const tenantId = created.data.tenant.id;
    const inviteCode = created.data.tenant.inviteCode;

    // 3b. Empty and invalid invite codes rejected with INVALID_INVITE_CODE
    const emptyInvite = await requestJson(srv.baseUrl, '/api/tenants/join', {
      method: 'POST',
      token: 'token-b',
      body: { inviteCode: '   ' }
    });
    assert.equal(emptyInvite.status, 400);
    assert.equal(emptyInvite.data.code, 'INVALID_INVITE_CODE');

    const badInvite = await requestJson(srv.baseUrl, '/api/tenants/join', {
      method: 'POST',
      token: 'token-b',
      body: { inviteCode: 'NOPE1234' }
    });
    assert.equal(badInvite.status, 404);
    assert.equal(badInvite.data.code, 'INVALID_INVITE_CODE');

    // 4. Member joins using invite code and gets 'member' role (inviteCode hidden from member)
    const joined = await requestJson(srv.baseUrl, '/api/tenants/join', {
      method: 'POST',
      token: 'token-b',
      body: { inviteCode }
    });
    assert.equal(joined.status, 200);
    assert.equal(joined.data.membership.role, 'member');
    assert.equal(joined.data.tenant.inviteCode, null);

    // 4b. Duplicate join returns alreadyMember: true without duplicating tenant_members row
    const duplicateJoin = await requestJson(srv.baseUrl, '/api/tenants/join', {
      method: 'POST',
      token: 'token-b',
      body: { inviteCode }
    });
    assert.equal(duplicateJoin.status, 200);
    assert.equal(duplicateJoin.data.alreadyMember, true);
    assert.equal(duplicateJoin.data.membership.role, 'member');
    assert.equal(
      srv.mockSupabase.db.tenant_members.filter(
        (m) => m.tenant_id === tenantId && m.user_id === USER_B.id
      ).length,
      1
    );

    // 5. Cross-tenant IDOR rejection: outsider cannot view usage or activity
    const outsiderUsage = await requestJson(srv.baseUrl, `/api/tenants/${tenantId}/usage`, {
      token: 'token-outsider'
    });
    assert.equal(outsiderUsage.status, 403);
    assert.equal(outsiderUsage.data.code, 'TENANT_ACCESS_DENIED');

    const outsiderActivity = await requestJson(srv.baseUrl, `/api/tenants/${tenantId}/activity`, {
      token: 'token-outsider'
    });
    assert.equal(outsiderActivity.status, 403);
    assert.equal(outsiderActivity.data.code, 'TENANT_ACCESS_DENIED');

    // 6. Header vs URL param tenant mismatch rejected with 403
    const mismatch = await requestJson(srv.baseUrl, `/api/tenants/${tenantId}/usage`, {
      token: 'token-a',
      headers: { 'X-Tenant-Id': '99999999-9999-4999-8999-999999999999' }
    });
    assert.equal(mismatch.status, 403);
    assert.equal(mismatch.data.code, 'TENANT_ACCESS_DENIED');

    // 7. Member cannot regenerate invite code (403 OWNER_REQUIRED); owner can
    const memberRegen = await requestJson(
      srv.baseUrl,
      `/api/tenants/${tenantId}/invite/regenerate`,
      { method: 'POST', token: 'token-b' }
    );
    assert.equal(memberRegen.status, 403);
    assert.equal(memberRegen.data.code, 'OWNER_REQUIRED');

    const ownerRegen = await requestJson(
      srv.baseUrl,
      `/api/tenants/${tenantId}/invite/regenerate`,
      { method: 'POST', token: 'token-a' }
    );
    assert.equal(ownerRegen.status, 200);
    assert.ok(ownerRegen.data.inviteCode);
    assert.notEqual(ownerRegen.data.inviteCode, inviteCode);

    // 7b. Old invite code is rejected after regeneration
    const staleInvite = await requestJson(srv.baseUrl, '/api/tenants/join', {
      method: 'POST',
      token: 'token-outsider',
      body: { inviteCode }
    });
    assert.equal(staleInvite.status, 404);
    assert.equal(staleInvite.data.code, 'INVALID_INVITE_CODE');

    // 8. Member & owner can read usage and activity for their own tenant
    const usageRes = await requestJson(srv.baseUrl, `/api/tenants/${tenantId}/usage`, {
      token: 'token-b'
    });
    assert.equal(usageRes.status, 200);
    assert.equal(usageRes.data.quotaBytes, SYSTEM_CONFIG.TENANT_QUOTA_BYTES);
    assert.equal(usageRes.data.usedBytes, 0);
    assert.equal(usageRes.data.remainingBytes, SYSTEM_CONFIG.TENANT_QUOTA_BYTES);
    assert.equal(usageRes.data.usageHistory.length, 1);

    const meMember = await requestJson(srv.baseUrl, '/api/auth/me', { token: 'token-b' });
    assert.equal(meMember.status, 200);
    assert.equal(meMember.data.memberships.length, 1);
    assert.equal(meMember.data.memberships[0].inviteCode, null);

    // 9. Members endpoint lists owner and member for tenant, and rejects outsider with 403
    const membersRes = await requestJson(srv.baseUrl, `/api/tenants/${tenantId}/members`, {
      token: 'token-b'
    });
    assert.equal(membersRes.status, 200);
    assert.equal(membersRes.data.members.length, 2);

    const outsiderMembers = await requestJson(srv.baseUrl, `/api/tenants/${tenantId}/members`, {
      token: 'token-outsider'
    });
    assert.equal(outsiderMembers.status, 403);
  } finally {
    await srv.close();
  }
});

test('CORS strips trailing slashes from FRONTEND_URL configuration', async () => {
  const prevFrontendUrl = env.frontendUrl;
  env.frontendUrl = 'https://campusdrive.vercel.app/, http://localhost:5173/';

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'https://campusdrive.vercel.app' }
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://campusdrive.vercel.app');
  } finally {
    env.frontendUrl = prevFrontendUrl;
    await new Promise((resolve) => server.close(resolve));
  }
});
