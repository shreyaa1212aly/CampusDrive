#!/usr/bin/env node
/**
 * CampusDrive — Read-Only Deployed Smoke Verification Script (zero dependencies)
 *
 * Usage:
 *   API_URL=https://api.example.com FRONTEND_URL=https://app.example.com node scripts/verify-deployed.mjs
 *   node scripts/verify-deployed.mjs https://api.example.com https://app.example.com
 *   node scripts/verify-deployed.mjs --api https://api.example.com --frontend https://app.example.com
 *
 * Optional env var:
 *   SMOKE_BEARER_TOKEN  Supabase access token to verify authenticated GET /api/auth/me (never printed).
 *   TIMEOUT_MS          Per-request timeout in ms (default: 60000 for Render Free cold starts).
 */

const HELP_TEXT = `CampusDrive Read-Only Deployed Verification

Usage:
  node scripts/verify-deployed.mjs <API_URL> <FRONTEND_URL>
  node scripts/verify-deployed.mjs --api <API_URL> --frontend <FRONTEND_URL>
  API_URL=<url> FRONTEND_URL=<url> node scripts/verify-deployed.mjs

Environment variables:
  API_URL             Deployed backend base URL (e.g. https://campusdrive-api.onrender.com)
  FRONTEND_URL        Deployed frontend base URL (e.g. https://campusdrive.vercel.app)
  SMOKE_BEARER_TOKEN  Optional JWT for authenticated GET /api/auth/me check (never logged)
  TIMEOUT_MS          Request timeout in milliseconds (default: 60000; allows Render Free cold starts)

Notes:
  All checks are read-only and non-destructive. No accounts, tenants, or files are created.
`;

function parseArgs(argv) {
  let apiUrl = process.env.API_URL || '';
  let frontendUrl = process.env.FRONTEND_URL || '';
  const positional = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      return { help: true };
    }
    if (arg === '--api' && i + 1 < argv.length) {
      apiUrl = argv[++i];
    } else if (arg.startsWith('--api=')) {
      apiUrl = arg.slice('--api='.length);
    } else if (arg === '--frontend' && i + 1 < argv.length) {
      frontendUrl = argv[++i];
    } else if (arg.startsWith('--frontend=')) {
      frontendUrl = arg.slice('--frontend='.length);
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    } else {
      return { error: `Unknown argument: ${arg}` };
    }
  }

  if (!apiUrl && positional[0]) apiUrl = positional[0];
  if (!frontendUrl && positional[1]) frontendUrl = positional[1];

  return { help: false, apiUrl, frontendUrl };
}

function normalizeUrl(raw, label) {
  if (!raw || typeof raw !== 'string') {
    throw new Error(`Missing required ${label}.`);
  }
  const trimmed = raw.trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label}: "${trimmed}"`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`${label} must use http:// or https://`);
  }
  return {
    base: trimmed.replace(/\/+$/, ''),
    origin: parsed.origin
  };
}

const TIMEOUT_MS = Math.max(1000, Number(process.env.TIMEOUT_MS) || 60000);
const results = [];

function record(status, name, detail) {
  results.push({ status, name, detail });
  const tag = status === 'PASS' ? '[PASS]' : status === 'WARN' ? '[WARN]' : '[FAIL]';
  console.log(`${tag} ${name} — ${detail}`);
}

async function safeFetch(url, options = {}) {
  return fetch(url, {
    ...options,
    redirect: options.redirect ?? 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
}

async function readJsonSafe(res) {
  const text = await res.text();
  try {
    return { json: JSON.parse(text), text };
  } catch {
    return { json: null, text };
  }
}

async function runCheck(name, fn) {
  try {
    await fn();
  } catch (err) {
    record('FAIL', name, err?.name === 'TimeoutError' ? `Timed out after ${TIMEOUT_MS}ms` : String(err?.message || err));
  }
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.help) {
    console.log(HELP_TEXT);
    process.exit(0);
  }
  if (parsed.error) {
    console.error(`Error: ${parsed.error}\n`);
    console.error(HELP_TEXT);
    process.exit(2);
  }

  let api;
  let frontend;
  try {
    api = normalizeUrl(parsed.apiUrl, 'API_URL');
    frontend = normalizeUrl(parsed.frontendUrl, 'FRONTEND_URL');
  } catch (err) {
    console.error(`Error: ${err.message}\n`);
    console.error(HELP_TEXT);
    process.exit(2);
  }

  console.log(`Verifying CampusDrive deployment (read-only)`);
  console.log(`  API_URL:      ${api.base}`);
  console.log(`  FRONTEND_URL: ${frontend.base}`);
  console.log(`  Auth smoke:   ${process.env.SMOKE_BEARER_TOKEN ? 'enabled (token redacted)' : 'skipped (SMOKE_BEARER_TOKEN not set)'}\n`);

  // 1. GET /health
  await runCheck('GET /health', async () => {
    const res = await safeFetch(`${api.base}/health`);
    const { json } = await readJsonSafe(res);
    if (res.status !== 200 || !json) {
      record('FAIL', 'GET /health', `Expected HTTP 200 JSON, got ${res.status}`);
      return;
    }

    const rollNo = typeof json.roll_no === 'string' ? json.roll_no.trim() : '';
    const commit = typeof json.commit === 'string' ? json.commit.trim() : '';
    const problemOk = json.problem === 3;
    const commitOk = Boolean(commit);
    const rollUnset = !rollNo || rollNo === 'UNSET_ROLL_NO';

    if (!problemOk || !commitOk) {
      record('FAIL', 'GET /health', `Invalid payload: problem=${JSON.stringify(json.problem)}, commit=${JSON.stringify(commit)}, roll_no=${JSON.stringify(rollNo)}`);
      return;
    }
    if (rollUnset) {
      record('WARN', 'GET /health', `problem=3, commit=${commit}, BUT roll_no is "${rollNo || '(empty)'}" (set STUDENT_ROLL_NO before submission)`);
      return;
    }
    record('PASS', 'GET /health', `HTTP 200 (problem=3, roll_no=${rollNo}, commit=${commit})`);
  });

  // 2. GET /api/config
  await runCheck('GET /api/config', async () => {
    const res = await safeFetch(`${api.base}/api/config`);
    const { json } = await readJsonSafe(res);
    if (res.status !== 200 || !json) {
      record('FAIL', 'GET /api/config', `Expected HTTP 200 JSON, got ${res.status}`);
      return;
    }

    const exts = Array.isArray(json.allowedExtensions)
      ? json.allowedExtensions.map((e) => String(e).toLowerCase())
      : [];
    const requiredExts = ['pdf', 'png', 'jpg', 'docx'];
    const missingExts = requiredExts.filter((e) => !exts.includes(e));

    const issues = [];
    if (json.quotaMb !== 15) issues.push(`quotaMb=${json.quotaMb} (expected 15)`);
    if (json.shareExpiryMinutes !== 10) issues.push(`shareExpiryMinutes=${json.shareExpiryMinutes} (expected 10)`);
    if (json.maxVersionsKept !== 3) issues.push(`maxVersionsKept=${json.maxVersionsKept} (expected 3)`);
    if (missingExts.length > 0) issues.push(`missing allowedExtensions: ${missingExts.join(',')}`);

    if (issues.length > 0) {
      record('FAIL', 'GET /api/config', issues.join('; '));
      return;
    }
    record('PASS', 'GET /api/config', `HTTP 200 (15 MB, 10 min, 3 versions, [${exts.join(', ')}])`);
  });

  // 3. CORS — allowed FRONTEND_URL origin
  await runCheck('CORS allowed origin', async () => {
    const res = await safeFetch(`${api.base}/health`, {
      headers: { Origin: frontend.origin }
    });
    const acao = res.headers.get('access-control-allow-origin') || '';
    if (acao === frontend.origin) {
      record('PASS', 'CORS allowed origin', `Access-Control-Allow-Origin=${acao}`);
      return;
    }
    record('FAIL', 'CORS allowed origin', `Expected "${frontend.origin}", got "${acao || '(missing)'}" (HTTP ${res.status})`);
  });

  // 4. CORS — disallowed origin must not be reflected
  await runCheck('CORS blocks evil origin', async () => {
    const evilOrigin = 'https://evil.example';
    const res = await safeFetch(`${api.base}/health`, {
      headers: { Origin: evilOrigin }
    });
    const acao = res.headers.get('access-control-allow-origin') || '';
    if (acao === evilOrigin || acao === '*') {
      record('FAIL', 'CORS blocks evil origin', `Disallowed origin allowed! Access-Control-Allow-Origin="${acao}"`);
      return;
    }
    record('PASS', 'CORS blocks evil origin', `Not reflected (HTTP ${res.status}, ACAO=${acao || 'absent'})`);
  });

  // 5. GET /api/auth/me without token -> 401
  await runCheck('GET /api/auth/me (unauthenticated)', async () => {
    const res = await safeFetch(`${api.base}/api/auth/me`);
    if (res.status === 401) {
      record('PASS', 'GET /api/auth/me (unauthenticated)', 'HTTP 401 as expected');
      return;
    }
    record('FAIL', 'GET /api/auth/me (unauthenticated)', `Expected HTTP 401, got ${res.status}`);
  });

  // 6. GET /s/nonexistent-smoke-token/meta -> 404
  await runCheck('GET /s/nonexistent-smoke-token/meta', async () => {
    const res = await safeFetch(`${api.base}/s/nonexistent-smoke-token/meta`);
    if (res.status === 404) {
      record('PASS', 'GET /s/nonexistent-smoke-token/meta', 'HTTP 404 as expected');
      return;
    }
    record('FAIL', 'GET /s/nonexistent-smoke-token/meta', `Expected HTTP 404, got ${res.status}`);
  });

  // 7. Frontend SPA routes (must return HTTP 200 HTML, not host 404)
  const spaPaths = ['/', '/share/smoke-test-token', '/reset-password'];
  let rootHeaders = null;
  for (const routePath of spaPaths) {
    await runCheck(`SPA route ${routePath}`, async () => {
      const res = await safeFetch(`${frontend.base}${routePath}`);
      if (routePath === '/') {
        rootHeaders = res.headers;
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.status !== 200) {
        record('FAIL', `SPA route ${routePath}`, `Expected HTTP 200, got ${res.status}`);
        return;
      }
      if (!contentType.includes('text/html')) {
        record('WARN', `SPA route ${routePath}`, `HTTP 200 but content-type="${contentType || '(missing)'}"`);
        return;
      }
      record('PASS', `SPA route ${routePath}`, `HTTP 200 (${contentType.split(';')[0]})`);
    });
  }

  // 8. Frontend security headers
  await runCheck('Frontend security headers', async () => {
    const headers = rootHeaders || (await safeFetch(`${frontend.base}/`)).headers;
    const xcto = headers.get('x-content-type-options') || '';
    const xfo = headers.get('x-frame-options') || '';
    const rp = headers.get('referrer-policy') || '';

    const missing = [];
    if (xcto.toLowerCase() !== 'nosniff') missing.push(`x-content-type-options=${xcto || '(missing)'}`);
    if (!xfo) missing.push('x-frame-options=(missing)');
    if (!rp) missing.push('referrer-policy=(missing)');

    if (missing.length > 0) {
      record('FAIL', 'Frontend security headers', `Missing/unexpected: ${missing.join(', ')}`);
      return;
    }
    record('PASS', 'Frontend security headers', `x-content-type-options=${xcto}, x-frame-options=${xfo}, referrer-policy=${rp}`);
  });

  // 9. Optional authenticated check (never prints token)
  const smokeToken = (process.env.SMOKE_BEARER_TOKEN || '').trim();
  if (smokeToken) {
    await runCheck('GET /api/auth/me (authenticated)', async () => {
      const res = await safeFetch(`${api.base}/api/auth/me`, {
        headers: { Authorization: `Bearer ${smokeToken}` }
      });
      const { json, text } = await readJsonSafe(res);
      if (res.status === 200) {
        const count = Array.isArray(json?.memberships) ? json.memberships.length : '?';
        record('PASS', 'GET /api/auth/me (authenticated)', `HTTP 200 (memberships=${count})`);
        return;
      }
      const haystack = `${json?.code || ''} ${json?.error || ''} ${json?.message || ''} ${text || ''}`;
      if (haystack.includes('42501') || /permission denied/i.test(haystack)) {
        record('FAIL', 'GET /api/auth/me (authenticated)', `HTTP ${res.status} — Postgres 42501 permission denied detected! Verify migration 002_rls_policies.sql GRANTs for service_role/authenticated.`);
        return;
      }
      record('FAIL', 'GET /api/auth/me (authenticated)', `Expected HTTP 200, got ${res.status}${json?.code ? ` (${json.code})` : ''}`);
    });
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const warned = results.filter((r) => r.status === 'WARN').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nSummary: ${passed} passed, ${warned} warnings, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`Fatal error: ${err?.message || err}`);
  process.exit(1);
});
