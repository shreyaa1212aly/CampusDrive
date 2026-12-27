import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildObjectPath, createStorageService } from '../src/services/storageService.js';
import { SYSTEM_CONFIG } from '../src/config/systemConfig.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

test('storageService builds tenant-scoped paths and delegates bucket operations', async () => {
  const calls = [];
  const mockClient = {
    storage: {
      from(bucket) {
        calls.push({ op: 'from', bucket });
        return {
          async upload(storagePath, buffer, options) {
            calls.push({ op: 'upload', storagePath, size: buffer.length, options });
            return { data: { path: storagePath }, error: null };
          },
          async createSignedUrl(storagePath, ttl, options) {
            calls.push({ op: 'createSignedUrl', storagePath, ttl, options });
            return { data: { signedUrl: `https://signed.example/${storagePath}?ttl=${ttl}` }, error: null };
          },
          async remove(paths) {
            calls.push({ op: 'remove', paths });
            return { data: paths.map((name) => ({ name })), error: null };
          }
        };
      }
    }
  };

  const svc = createStorageService(() => mockClient, 'campusdrive-vault');
  const objPath = buildObjectPath('11111111-1111-4111-8111-111111111111', 'deadbeef', '.PDF');
  assert.equal(objPath, '11111111-1111-4111-8111-111111111111/blobs/deadbeef.pdf');

  const uploaded = await svc.uploadBuffer({
    storagePath: objPath,
    buffer: Buffer.from('hello'),
    contentType: 'application/pdf'
  });
  assert.equal(uploaded.storagePath, objPath);

  const dl = await svc.createSignedDownloadUrl(objPath, { downloadFileName: 'notes.pdf' });
  assert.equal(dl.expiresInSeconds, SYSTEM_CONFIG.SIGNED_URL_TTL_SECONDS);
  assert.ok(dl.signedUrl.includes(objPath));

  const pv = await svc.createSignedPreviewUrl(objPath);
  assert.equal(pv.expiresInSeconds, SYSTEM_CONFIG.SIGNED_URL_TTL_SECONDS);

  const emptyDelete = await svc.deleteObjects([]);
  assert.deepEqual(emptyDelete.deletedPaths, []);

  const deleted = await svc.deleteObjects([objPath]);
  assert.deepEqual(deleted.deletedPaths, [objPath]);
});

test('SQL migrations match schema, non-recursive RLS, private bucket, and systemConfig constants', () => {
  const m1 = fs.readFileSync(path.join(rootDir, 'supabase/migrations/001_init_schema.sql'), 'utf8');
  const m2 = fs.readFileSync(path.join(rootDir, 'supabase/migrations/002_rls_policies.sql'), 'utf8');
  const m3 = fs.readFileSync(path.join(rootDir, 'supabase/migrations/003_storage_bucket.sql'), 'utf8');

  const tables = [
    'tenants',
    'tenant_members',
    'storage_blobs',
    'files',
    'file_versions',
    'share_links',
    'activity_logs',
    'usage_snapshots'
  ];

  for (const table of tables) {
    assert.match(m1, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`), `Missing table ${table}`);
    assert.match(m2, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`), `Missing RLS on ${table}`);
  }

  // Matches centralized 15 MB quota
  assert.match(m1, new RegExp(`DEFAULT ${SYSTEM_CONFIG.TENANT_QUOTA_BYTES}`));
  assert.match(m3, new RegExp(`${SYSTEM_CONFIG.TENANT_QUOTA_BYTES}`));

  // Non-recursive private schema helpers & security hygiene
  assert.match(m2, /CREATE SCHEMA IF NOT EXISTS private;/);
  assert.match(m2, /CREATE OR REPLACE FUNCTION private\.is_tenant_member/);
  assert.match(m2, /CREATE OR REPLACE FUNCTION private\.is_tenant_owner/);
  assert.doesNotMatch(m2, /auth\.role\(\)/i);
  assert.doesNotMatch(m2, /user_metadata/i);

  // Private storage bucket (public = false)
  assert.match(m3, /'campusdrive-vault'/);
  assert.match(m3, /public\s*=\s*false/i);

  // Verify tenantService matches joined_at column in 001_init_schema.sql
  const tenantServiceSrc = fs.readFileSync(
    path.join(rootDir, 'backend/src/services/tenantService.js'),
    'utf8'
  );
  assert.match(m1, /\bjoined_at timestamptz\b/);
  assert.match(tenantServiceSrc, /\.order\('joined_at'/);

  // Verify slug uniqueness and non-destructive constraint guard in 001_init_schema.sql
  assert.match(m1, /\bslug text NOT NULL UNIQUE\b/);
  assert.doesNotMatch(m1, /DROP CONSTRAINT/i);

  // Verify CASE WHEN UUID cast safety in 003_storage_bucket.sql
  assert.match(m3, /CASE\s+WHEN \(storage\.foldername\(name\)\)\[1\]/i);

  // Verify explicit table GRANTs for service_role and authenticated in 002_rls_policies.sql
  assert.match(m2, /TO service_role;/);
  assert.match(m2, /TO authenticated;/);

  // Verify balanced parentheses across all 3 SQL migrations (ignoring comments and single-quoted strings)
  for (const [name, sql] of [
    ['001_init_schema.sql', m1],
    ['002_rls_policies.sql', m2],
    ['003_storage_bucket.sql', m3]
  ]) {
    const stripped = sql
      .replace(/--.*$/gm, '')
      .replace(/'(?:''|[^'])*'/g, "''");
    let depth = 0;
    for (const ch of stripped) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      assert.ok(depth >= 0, `Unmatched closing parenthesis in ${name}`);
    }
    assert.equal(depth, 0, `Unclosed parenthesis in ${name}`);
  }
});
