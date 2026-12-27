import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { SYSTEM_CONFIG } from '../src/config/systemConfig.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { createTenantMiddleware } from '../src/middleware/tenantContext.js';
import { createTenantService } from '../src/services/tenantService.js';
import { createStorageService } from '../src/services/storageService.js';
import { createActivityService } from '../src/services/activityService.js';
import { createVersionService } from '../src/services/versionService.js';
import { createFileService } from '../src/services/fileService.js';
import { createShareService } from '../src/services/shareService.js';
import { createAuthRoutes } from '../src/routes/authRoutes.js';
import { createTenantRoutes } from '../src/routes/tenantRoutes.js';
import { createFileRoutes } from '../src/routes/fileRoutes.js';
import { createShareRoutes } from '../src/routes/shareRoutes.js';

const USER_A = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@abes.ac.in' };
const USER_B = { id: '22222222-2222-4222-8222-222222222222', email: 'other@abes.ac.in' };

function makePdfBuffer(label = 'doc', totalBytes = 128) {
  const header = Buffer.from(`%PDF-1.4\n%${label}\n`, 'utf8');
  if (totalBytes <= header.length) return header.subarray(0, totalBytes);
  return Buffer.concat([header, Buffer.alloc(totalBytes - header.length, 0x20)]);
}

function makePngBuffer(label = 'img') {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, Buffer.from(label, 'utf8')]);
}

function makeJpgBuffer(label = 'jpg') {
  const sig = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  return Buffer.concat([sig, Buffer.from(label, 'utf8')]);
}

function makeDocxBuffer(label = 'docx') {
  const sig = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  return Buffer.concat([sig, Buffer.from(`[Content_Types].xml word/document.xml ${label}`, 'utf8')]);
}

function createFullMockSupabase({ failNextUpload = false } = {}) {
  const db = {
    tenants: [],
    tenant_members: [],
    storage_blobs: [],
    files: [],
    file_versions: [],
    share_links: [],
    activity_logs: [],
    usage_snapshots: []
  };

  const bucketObjects = new Map();
  let uploadCalls = 0;
  let deleteCalls = 0;
  let shouldFailUpload = failNextUpload;
  let idCounter = 1;

  const nextUuid = () => {
    const hex = String(idCounter++).padStart(12, '0');
    return `bbbbbbbb-bbbb-4bbb-8bbb-${hex}`;
  };

  const tokenMap = {
    'token-a': USER_A,
    'token-b': USER_B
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
            updated_at: now,
            ...(table === 'tenant_members' ? { joined_at: now } : {}),
            ...(table === 'usage_snapshots' ? { recorded_at: now } : {}),
            ...(table === 'share_links' ? { download_count: 0, revoked_at: null } : {}),
            ...item
          };
          db[table].push(row);
          return row;
        });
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
          const av = a[ord.col];
          const bv = b[ord.col];
          if (typeof av === 'number' && typeof bv === 'number') {
            return ord.ascending ? av - bv : bv - av;
          }
          return ord.ascending
            ? String(av ?? '').localeCompare(String(bv ?? ''))
            : String(bv ?? '').localeCompare(String(av ?? ''));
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
    bucketObjects,
    getStats: () => ({ uploadCalls, deleteCalls }),
    setFailNextUpload: (flag) => { shouldFailUpload = flag; },
    auth: {
      async getUser(token) {
        const user = tokenMap[token];
        if (!user) return { data: { user: null }, error: { message: 'Invalid JWT' } };
        return { data: { user }, error: null };
      }
    },
    storage: {
      from() {
        return {
          async upload(storagePath, buffer) {
            if (shouldFailUpload) {
              shouldFailUpload = false;
              return { data: null, error: { message: 'Simulated S3 outage' } };
            }
            // Yield a microtask so concurrent uploads interleave unless locked
            await new Promise((r) => setTimeout(r, 15));
            uploadCalls += 1;
            bucketObjects.set(storagePath, Buffer.from(buffer));
            return { data: { path: storagePath }, error: null };
          },
          async createSignedUrl(storagePath, ttl, options) {
            return {
              data: {
                signedUrl: `https://storage.example/${storagePath}?ttl=${ttl}&dl=${Boolean(options?.download)}`
              },
              error: null
            };
          },
          async remove(paths) {
            deleteCalls += 1;
            for (const p of paths) bucketObjects.delete(p);
            return { data: paths.map((name) => ({ name })), error: null };
          }
        };
      }
    },
    from: makeQuery,
    async rpc(fnName, params) {
      if (fnName === 'get_tenant_usage') {
        const tenant = db.tenants.find((t) => t.id === params.p_tenant_id);
        if (!tenant) return { data: [], error: null };
        const activeBlobs = db.storage_blobs.filter(
          (b) => b.tenant_id === tenant.id && Number(b.ref_count) > 0
        );
        const usedBytes = activeBlobs.reduce((s, b) => s + Number(b.size_bytes), 0);
        const versions = db.file_versions.filter((v) => v.tenant_id === tenant.id);
        const logicalBytes = versions.reduce((s, v) => s + Number(v.size_bytes), 0);
        return {
          data: [{
            tenant_id: tenant.id,
            used_bytes: usedBytes,
            quota_bytes: tenant.quota_bytes,
            file_count: db.files.filter((f) => f.tenant_id === tenant.id).length,
            version_count: versions.length,
            unique_blob_count: activeBlobs.length,
            total_logical_bytes: logicalBytes,
            dedup_saved_bytes: Math.max(0, logicalBytes - usedBytes)
          }],
          error: null
        };
      }

      if (fnName === 'check_tenant_quota_for_blob') {
        const tenant = db.tenants.find((t) => t.id === params.p_tenant_id);
        const activeBlobs = db.storage_blobs.filter(
          (b) => b.tenant_id === tenant.id && Number(b.ref_count) > 0
        );
        const usedBytes = activeBlobs.reduce((s, b) => s + Number(b.size_bytes), 0);
        const deduplicated = activeBlobs.some((b) => b.sha256_hash === params.p_sha256_hash);
        const remainingBytes = Math.max(0, tenant.quota_bytes - usedBytes);
        const allowed = deduplicated || usedBytes + params.p_incoming_bytes <= tenant.quota_bytes;
        const excessBytes = allowed ? 0 : usedBytes + params.p_incoming_bytes - tenant.quota_bytes;
        return {
          data: [{
            allowed,
            deduplicated,
            used_bytes: usedBytes,
            quota_bytes: tenant.quota_bytes,
            remaining_bytes: remainingBytes,
            excess_bytes: excessBytes
          }],
          error: null
        };
      }

      if (fnName === 'prune_old_file_versions') {
        const versions = db.file_versions
          .filter((v) => v.file_id === params.p_file_id)
          .sort((a, b) => b.version_number - a.version_number);
        const obsolete = versions.slice(params.p_keep_count);
        if (obsolete.length === 0) return { data: [], error: null };

        const obsoleteIds = new Set(obsolete.map((v) => v.id));
        db.file_versions = db.file_versions.filter((v) => !obsoleteIds.has(v.id));

        const deletedPaths = [];
        for (const v of obsolete) {
          const blob = db.storage_blobs.find((b) => b.id === v.blob_id);
          if (blob) {
            blob.ref_count = Math.max(0, blob.ref_count - 1);
            if (blob.ref_count <= 0) {
              db.storage_blobs = db.storage_blobs.filter((b) => b.id !== blob.id);
              deletedPaths.push({ storage_path: blob.storage_path });
            }
          }
        }
        return { data: deletedPaths, error: null };
      }

      if (fnName === 'delete_file_and_reclaim') {
        const file = db.files.find(
          (f) => f.id === params.p_file_id && f.tenant_id === params.p_tenant_id
        );
        if (!file) return { data: null, error: { message: 'File not found' } };

        const versions = db.file_versions.filter((v) => v.file_id === file.id);
        db.file_versions = db.file_versions.filter((v) => v.file_id !== file.id);
        db.share_links = db.share_links.filter((s) => s.file_id !== file.id);
        db.files = db.files.filter((f) => f.id !== file.id);

        let freedBytes = 0;
        const deletedPaths = [];
        for (const v of versions) {
          const blob = db.storage_blobs.find((b) => b.id === v.blob_id);
          if (blob) {
            blob.ref_count = Math.max(0, blob.ref_count - 1);
            if (blob.ref_count <= 0) {
              freedBytes += Number(blob.size_bytes);
              deletedPaths.push(blob.storage_path);
              db.storage_blobs = db.storage_blobs.filter((b) => b.id !== blob.id);
            }
          }
        }

        const usedBytes = db.storage_blobs
          .filter((b) => b.tenant_id === params.p_tenant_id && b.ref_count > 0)
          .reduce((s, b) => s + Number(b.size_bytes), 0);
        db.usage_snapshots.push({
          id: nextUuid(),
          tenant_id: params.p_tenant_id,
          used_bytes: usedBytes,
          file_count: db.files.filter((f) => f.tenant_id === params.p_tenant_id).length,
          recorded_at: new Date().toISOString()
        });

        return {
          data: [{
            deleted_file_name: file.name,
            freed_bytes: freedBytes,
            deleted_storage_paths: deletedPaths
          }],
          error: null
        };
      }

      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    }
  };
}

async function startWave2Server() {
  const mockSupabase = createFullMockSupabase();
  const provider = () => mockSupabase;

  const requireAuth = createAuthMiddleware(provider);
  const { requireTenantMember, requireTenantOwner } = createTenantMiddleware(provider);
  const tenantSvc = createTenantService(provider);
  const storageSvc = createStorageService(provider, 'campusdrive-vault');
  const activitySvc = createActivityService(provider);
  const versionSvc = createVersionService({
    supabaseAdminProvider: provider,
    storage: storageSvc,
    activity: activitySvc,
    tenants: tenantSvc
  });
  const fileSvc = createFileService({
    supabaseAdminProvider: provider,
    storage: storageSvc,
    activity: activitySvc,
    tenants: tenantSvc,
    pruneVersions: (fileId, keepCount) => versionSvc.pruneOldVersions(fileId, keepCount)
  });
  const shareSvc = createShareService({
    supabaseAdminProvider: provider,
    storage: storageSvc,
    activity: activitySvc
  });

  const app = createApp({
    authRouter: createAuthRoutes({ requireAuth, service: tenantSvc }),
    tenantRouter: createTenantRoutes({
      requireAuth,
      requireTenantMember,
      requireTenantOwner,
      service: tenantSvc
    }),
    fileRouter: createFileRoutes({
      requireAuth,
      requireTenantMember,
      service: fileSvc
    }),
    shareRouter: createShareRoutes({
      requireAuth,
      requireTenantMember,
      version: versionSvc,
      share: shareSvc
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

async function apiJson(baseUrl, path, { method = 'GET', token, tenantId, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (tenantId) headers['X-Tenant-Id'] = tenantId;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function uploadMultipart(baseUrl, { token, tenantId, fileName, contentType, buffer }) {
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: contentType }), fileName);

  const res = await fetch(`${baseUrl}/api/files`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(tenantId ? { 'X-Tenant-Id': tenantId } : {})
    },
    body: form
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('Wave 2: valid/invalid content validation, deduplication, 4th-version pruning, restore, and delete', async () => {
  const srv = await startWave2Server();
  try {
    const tA = await apiJson(srv.baseUrl, '/api/tenants', {
      method: 'POST',
      token: 'token-a',
      body: { name: 'CSI ABES', type: 'club' }
    });
    const tenantA = tA.data.tenant.id;

    const tB = await apiJson(srv.baseUrl, '/api/tenants', {
      method: 'POST',
      token: 'token-b',
      body: { name: 'ECE Dept', type: 'department' }
    });
    const tenantB = tB.data.tenant.id;

    // 1. Invalid types & disguised magic bytes rejected
    const badTxt = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'notes.txt',
      contentType: 'text/plain',
      buffer: Buffer.from('plain text')
    });
    assert.equal(badTxt.status, 400);
    assert.equal(badTxt.data.code, 'UNSUPPORTED_FILE_TYPE');

    const disguisedPdf = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'fake.pdf',
      contentType: 'application/pdf',
      buffer: makePngBuffer('not-a-pdf')
    });
    assert.equal(disguisedPdf.status, 400);
    assert.equal(disguisedPdf.data.code, 'UNSUPPORTED_FILE_TYPE');

    const plainZipAsDocx = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'fake.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])
    });
    assert.equal(plainZipAsDocx.status, 400);
    assert.equal(plainZipAsDocx.data.code, 'UNSUPPORTED_FILE_TYPE');

    // 2. Valid uploads for all 4 allowed formats (PDF, PNG, JPG, DOCX)
    const upPdf = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'handbook.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('v1', 1000)
    });
    assert.equal(upPdf.status, 201);
    assert.equal(upPdf.data.deduplicated, false);
    const fileId = upPdf.data.file.id;

    const upPng = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'logo.png',
      contentType: 'image/png',
      buffer: makePngBuffer('logo')
    });
    assert.equal(upPng.status, 201);

    const upJpg = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'poster.jpg',
      contentType: 'image/jpeg',
      buffer: makeJpgBuffer('poster')
    });
    assert.equal(upJpg.status, 201);

    const upDocx = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'minutes.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: makeDocxBuffer('minutes')
    });
    assert.equal(upDocx.status, 201);

    // 2b. Inline preview endpoint: PDF/PNG return 200 with previewUrl; DOCX returns 400 PREVIEW_UNSUPPORTED
    const previewPdf = await apiJson(srv.baseUrl, `/api/files/${fileId}/preview`, {
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(previewPdf.status, 200);
    assert.ok(previewPdf.data.previewUrl.includes('https://storage.example/'));
    assert.equal(previewPdf.data.mimeType, 'application/pdf');
    assert.equal(previewPdf.data.fileName, 'handbook.pdf');

    const previewPng = await apiJson(srv.baseUrl, `/api/files/${upPng.data.file.id}/preview`, {
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(previewPng.status, 200);
    assert.ok(previewPng.data.previewUrl.includes('https://storage.example/'));
    assert.equal(previewPng.data.mimeType, 'image/png');

    const previewDocx = await apiJson(srv.baseUrl, `/api/files/${upDocx.data.file.id}/preview`, {
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(previewDocx.status, 400);
    assert.equal(previewDocx.data.code, 'PREVIEW_UNSUPPORTED');

    // 3. Cross-tenant isolation: Tenant B cannot download, preview, list versions, restore, share, delete, or list shares for Tenant A
    const crossDownload = await apiJson(srv.baseUrl, `/api/files/${fileId}/download`, {
      token: 'token-b',
      tenantId: tenantB
    });
    assert.equal(crossDownload.status, 404);

    const crossPreviewOwnTenant = await apiJson(srv.baseUrl, `/api/files/${fileId}/preview`, {
      token: 'token-b',
      tenantId: tenantB
    });
    assert.equal(crossPreviewOwnTenant.status, 404);

    const crossPreviewForeignHeader = await apiJson(srv.baseUrl, `/api/files/${fileId}/preview`, {
      token: 'token-b',
      tenantId: tenantA
    });
    assert.equal(crossPreviewForeignHeader.status, 403);
    assert.equal(crossPreviewForeignHeader.data.code, 'TENANT_ACCESS_DENIED');

    const crossHeader = await apiJson(srv.baseUrl, `/api/files/${fileId}/versions`, {
      token: 'token-b',
      tenantId: tenantA
    });
    assert.equal(crossHeader.status, 403);
    assert.equal(crossHeader.data.code, 'TENANT_ACCESS_DENIED');

    const crossRestoreOwnTenant = await apiJson(srv.baseUrl, `/api/files/${fileId}/restore`, {
      method: 'POST',
      token: 'token-b',
      tenantId: tenantB,
      body: { versionId: upPdf.data.version.id }
    });
    assert.equal(crossRestoreOwnTenant.status, 404);

    const crossRestoreForeignHeader = await apiJson(srv.baseUrl, `/api/files/${fileId}/restore`, {
      method: 'POST',
      token: 'token-b',
      tenantId: tenantA,
      body: { versionId: upPdf.data.version.id }
    });
    assert.equal(crossRestoreForeignHeader.status, 403);
    assert.equal(crossRestoreForeignHeader.data.code, 'TENANT_ACCESS_DENIED');

    const crossShareOwnTenant = await apiJson(srv.baseUrl, `/api/files/${fileId}/share`, {
      method: 'POST',
      token: 'token-b',
      tenantId: tenantB
    });
    assert.equal(crossShareOwnTenant.status, 404);

    const crossShareForeignHeader = await apiJson(srv.baseUrl, `/api/files/${fileId}/share`, {
      method: 'POST',
      token: 'token-b',
      tenantId: tenantA
    });
    assert.equal(crossShareForeignHeader.status, 403);
    assert.equal(crossShareForeignHeader.data.code, 'TENANT_ACCESS_DENIED');

    const crossDeleteOwnTenant = await apiJson(srv.baseUrl, `/api/files/${fileId}`, {
      method: 'DELETE',
      token: 'token-b',
      tenantId: tenantB
    });
    assert.equal(crossDeleteOwnTenant.status, 404);

    const crossDeleteForeignHeader = await apiJson(srv.baseUrl, `/api/files/${fileId}`, {
      method: 'DELETE',
      token: 'token-b',
      tenantId: tenantA
    });
    assert.equal(crossDeleteForeignHeader.status, 403);
    assert.equal(crossDeleteForeignHeader.data.code, 'TENANT_ACCESS_DENIED');

    const crossTenantShares = await apiJson(srv.baseUrl, `/api/tenants/${tenantA}/shares`, {
      token: 'token-b'
    });
    assert.equal(crossTenantShares.status, 403);
    assert.equal(crossTenantShares.data.code, 'TENANT_ACCESS_DENIED');

    // 4. Deduplication: upload identical PDF bytes as 'handbook-copy.pdf'
    const uploadsBeforeDedup = srv.mockSupabase.getStats().uploadCalls;
    const dupUpload = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'handbook-copy.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('v1', 1000)
    });
    assert.equal(dupUpload.status, 201);
    assert.equal(dupUpload.data.deduplicated, true);
    assert.equal(srv.mockSupabase.getStats().uploadCalls, uploadsBeforeDedup);
    assert.equal(dupUpload.data.usage.dedupSavedBytes, 1000);

    // Deleting handbook-copy.pdf must NOT delete the shared Storage blob referenced by handbook.pdf v1!
    const delCopy = await apiJson(srv.baseUrl, `/api/files/${dupUpload.data.file.id}`, {
      method: 'DELETE',
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(delCopy.status, 200);
    assert.equal(delCopy.data.freedBytes, 0);
    assert.equal(srv.mockSupabase.db.storage_blobs.length, 4);

    // 5. Same filename versioning & 4th-version pruning
    const v2 = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'handbook.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('v2', 1100)
    });
    assert.equal(v2.data.version.versionNumber, 2);

    const v3 = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'handbook.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('v3', 1200)
    });
    assert.equal(v3.data.version.versionNumber, 3);

    const v4 = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'handbook.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('v4', 1300)
    });
    assert.equal(v4.status, 201);
    assert.equal(v4.data.version.versionNumber, 4);

    const versionsRes = await apiJson(srv.baseUrl, `/api/files/${fileId}/versions`, {
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(versionsRes.status, 200);
    assert.deepEqual(
      versionsRes.data.versions.map((v) => v.versionNumber),
      [4, 3, 2]
    );
    // v1's blob (1000 bytes) was pruned from storage_blobs and Storage bucket
    assert.equal(srv.mockSupabase.bucketObjects.size, 6); // logo, poster, minutes, v2, v3, v4

    // 6. Restore v2 -> creates v5 pointing to v2's blob, prunes old v2 row while keeping v2's blob alive!
    const v2Id = versionsRes.data.versions.find((v) => v.versionNumber === 2).id;
    const restored = await apiJson(srv.baseUrl, `/api/files/${fileId}/restore`, {
      method: 'POST',
      token: 'token-a',
      tenantId: tenantA,
      body: { versionId: v2Id }
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.restoredVersion.versionNumber, 5);
    assert.equal(restored.data.restoredVersion.restoredFromVersion, 2);

    const versionsAfterRestore = await apiJson(srv.baseUrl, `/api/files/${fileId}/versions`, {
      token: 'token-a',
      tenantId: tenantA
    });
    assert.deepEqual(
      versionsAfterRestore.data.versions.map((v) => v.versionNumber),
      [5, 4, 3]
    );

    // 7. Download & Activity log verification
    const dlRes = await apiJson(srv.baseUrl, `/api/files/${fileId}/download`, {
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(dlRes.status, 200);
    assert.ok(dlRes.data.downloadUrl.includes('https://storage.example/'));

    // 8. Delete handbook.pdf -> reclaims all remaining blobs for v3, v4, v5
    const delMain = await apiJson(srv.baseUrl, `/api/files/${fileId}`, {
      method: 'DELETE',
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(delMain.status, 200);
    assert.equal(delMain.data.freedBytes, 1100 + 1200 + 1300);

    const activityRes = await apiJson(srv.baseUrl, `/api/tenants/${tenantA}/activity`, {
      token: 'token-a'
    });
    assert.equal(activityRes.status, 200);
    const actions = activityRes.data.activities.map((a) => a.action);
    assert.ok(actions.includes('upload'));
    assert.ok(actions.includes('restore'));
    assert.ok(actions.includes('download'));
    assert.ok(actions.includes('delete'));
  } finally {
    await srv.close();
  }
});

test('Wave 2: exact 15 MB quota boundary, overflow, concurrent uploads, and storage failure rollback', async () => {
  const srv = await startWave2Server();
  try {
    const tA = await apiJson(srv.baseUrl, '/api/tenants', {
      method: 'POST',
      token: 'token-a',
      body: { name: 'Quota Club', type: 'club' }
    });
    const tenantA = tA.data.tenant.id;

    // 1. Exact 15 MB boundary succeeds
    const exact15Mb = makePdfBuffer('exact15', SYSTEM_CONFIG.TENANT_QUOTA_BYTES);
    const upExact = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'exact15.pdf',
      contentType: 'application/pdf',
      buffer: exact15Mb
    });
    assert.equal(upExact.status, 201);
    assert.equal(upExact.data.usage.usedBytes, SYSTEM_CONFIG.TENANT_QUOTA_BYTES);
    assert.equal(upExact.data.usage.remainingBytes, 0);

    // 2. 1-byte overflow is rejected with 413 and exact byte numbers
    const oneByteOver = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'tiny.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('tiny', 10)
    });
    assert.equal(oneByteOver.status, 413);
    assert.equal(oneByteOver.data.code, 'QUOTA_EXCEEDED');
    assert.equal(oneByteOver.data.details.usedBytes, SYSTEM_CONFIG.TENANT_QUOTA_BYTES);
    assert.equal(oneByteOver.data.details.quotaBytes, SYSTEM_CONFIG.TENANT_QUOTA_BYTES);
    assert.equal(oneByteOver.data.details.incomingBytes, 10);
    assert.equal(oneByteOver.data.details.remainingBytes, 0);
    assert.equal(oneByteOver.data.details.excessBytes, 10);

    // 3. Deleting exact15.pdf immediately frees all 15 MB
    const delExact = await apiJson(srv.baseUrl, `/api/files/${upExact.data.file.id}`, {
      method: 'DELETE',
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(delExact.status, 200);
    assert.equal(delExact.data.usage.usedBytes, 0);

    // 4. Failed storage upload leaves quota & metadata untouched
    srv.mockSupabase.setFailNextUpload(true);
    const failedUp = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'outage.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('outage', 1024)
    });
    assert.equal(failedUp.status, 502);
    assert.equal(srv.mockSupabase.db.files.length, 0);
    assert.equal(srv.mockSupabase.db.storage_blobs.length, 0);

    // 5. Concurrent uploads: two simultaneous 8 MB uploads in a 15 MB tenant
    const eightMb = 8 * 1024 * 1024;
    const [c1, c2] = await Promise.all([
      uploadMultipart(srv.baseUrl, {
        token: 'token-a',
        tenantId: tenantA,
        fileName: 'part1.pdf',
        contentType: 'application/pdf',
        buffer: makePdfBuffer('part1', eightMb)
      }),
      uploadMultipart(srv.baseUrl, {
        token: 'token-a',
        tenantId: tenantA,
        fileName: 'part2.pdf',
        contentType: 'application/pdf',
        buffer: makePdfBuffer('part2', eightMb)
      })
    ]);

    const statuses = [c1.status, c2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 413]);
    const usage = await apiJson(srv.baseUrl, `/api/tenants/${tenantA}/usage`, { token: 'token-a' });
    assert.equal(usage.data.usedBytes, eightMb);
    assert.equal(srv.mockSupabase.db.files.length, 1);
  } finally {
    await srv.close();
  }
});

test('Wave 2: expiring share links (valid, 10-min expiry 410, invalid 404, deleted version 410)', async () => {
  const srv = await startWave2Server();
  try {
    const tA = await apiJson(srv.baseUrl, '/api/tenants', {
      method: 'POST',
      token: 'token-a',
      body: { name: 'Share Club', type: 'club' }
    });
    const tenantA = tA.data.tenant.id;

    const up = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'syllabus.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('syllabus', 512)
    });
    const fileId = up.data.file.id;

    // 1. Create share link -> expiresInSeconds = 600 (10 min)
    const created = await apiJson(srv.baseUrl, `/api/files/${fileId}/share`, {
      method: 'POST',
      token: 'token-a',
      tenantId: tenantA
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.expiresInSeconds, SYSTEM_CONFIG.SHARE_EXPIRY_SECONDS);
    const token = created.data.token;
    assert.ok(token.length >= 24);

    // 2. Unknown token returns 404
    const missing = await apiJson(srv.baseUrl, '/s/nonexistent-token-xyz/meta');
    assert.equal(missing.status, 404);
    assert.equal(missing.data.code, 'SHARE_NOT_FOUND');

    // 3. Valid token meta & public download (302 redirect) + logs public-share download
    const sharesList = await apiJson(srv.baseUrl, `/api/tenants/${tenantA}/shares`, {
      token: 'token-a'
    });
    assert.equal(sharesList.status, 200);
    assert.equal(sharesList.data.shares.length, 1);
    assert.equal(sharesList.data.shares[0].token, token);
    assert.equal(sharesList.data.shares[0].isExpired, false);

    const meta = await apiJson(srv.baseUrl, `/s/${token}/meta`);
    assert.equal(meta.status, 200);
    assert.equal(meta.data.fileName, 'syllabus.pdf');

    const dlRedirect = await fetch(`${srv.baseUrl}/s/${token}`, { redirect: 'manual' });
    assert.equal(dlRedirect.status, 302);
    assert.ok(dlRedirect.headers.get('location').includes('https://storage.example/'));

    const actAfterShare = await apiJson(srv.baseUrl, `/api/tenants/${tenantA}/activity`, {
      token: 'token-a'
    });
    assert.ok(actAfterShare.data.activities.some((a) => a.action === 'share'));
    assert.ok(
      actAfterShare.data.activities.some(
        (a) => a.action === 'download' && a.actorEmail === 'public-share'
      )
    );

    // 4. Expired token (past 10 min) returns 410 SHARE_EXPIRED
    const linkRow = srv.mockSupabase.db.share_links.find((l) => l.token === token);
    linkRow.expires_at = new Date(Date.now() - 1000).toISOString();

    const expiredMeta = await apiJson(srv.baseUrl, `/s/${token}/meta`);
    assert.equal(expiredMeta.status, 410);
    assert.equal(expiredMeta.data.code, 'SHARE_EXPIRED');

    const expiredDl = await apiJson(srv.baseUrl, `/s/${token}`);
    assert.equal(expiredDl.status, 410);
    assert.equal(expiredDl.data.code, 'SHARE_EXPIRED');

    // 5. Deleting the file/version cascades to share_links and prevents download (404/410)
    const created2 = await apiJson(srv.baseUrl, `/api/files/${fileId}/share`, {
      method: 'POST',
      token: 'token-a',
      tenantId: tenantA
    });
    const token2 = created2.data.token;

    await apiJson(srv.baseUrl, `/api/files/${fileId}`, {
      method: 'DELETE',
      token: 'token-a',
      tenantId: tenantA
    });

    const deletedShare = await apiJson(srv.baseUrl, `/s/${token2}`);
    assert.equal(deletedShare.status, 404);
    assert.equal(deletedShare.data.code, 'SHARE_NOT_FOUND');

    // 6. If a non-expired share_links row exists whose version/blob is missing, return 410 SHARE_VERSION_UNAVAILABLE
    const upOrphan = await uploadMultipart(srv.baseUrl, {
      token: 'token-a',
      tenantId: tenantA,
      fileName: 'orphan-check.pdf',
      contentType: 'application/pdf',
      buffer: makePdfBuffer('orphan-check', 256)
    });
    const created3 = await apiJson(srv.baseUrl, `/api/files/${upOrphan.data.file.id}/share`, {
      method: 'POST',
      token: 'token-a',
      tenantId: tenantA
    });
    srv.mockSupabase.db.file_versions = srv.mockSupabase.db.file_versions.filter(
      (v) => v.file_id !== upOrphan.data.file.id
    );
    const orphanShare = await apiJson(srv.baseUrl, `/s/${created3.data.token}`);
    assert.equal(orphanShare.status, 410);
    assert.equal(orphanShare.data.code, 'SHARE_VERSION_UNAVAILABLE');
  } finally {
    await srv.close();
  }
});
