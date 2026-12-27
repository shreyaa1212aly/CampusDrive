import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { AuthProvider } from '../../src/context/AuthContext.jsx';
import { ToastProvider } from '../../src/context/ToastContext.jsx';
import ToastRegion from '../../src/components/common/ToastRegion.jsx';

export const DEFAULT_CONFIG_RESPONSE = {
  problemNumber: 3,
  quotaMb: 15,
  quotaBytes: 15 * 1024 * 1024,
  shareExpiryMinutes: 10,
  shareExpirySeconds: 600,
  maxVersionsKept: 3,
  allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx']
};

export const MOCK_USER = {
  id: 'user-111',
  email: 'student@abes.ac.in'
};

export const MOCK_MEMBERSHIPS = [
  {
    tenantId: 'tenant-gdg',
    name: 'GDG ABES',
    type: 'club',
    role: 'owner',
    inviteCode: 'GDG2026A'
  },
  {
    tenantId: 'tenant-cse',
    name: 'CSE Department',
    type: 'department',
    role: 'member',
    inviteCode: 'CSE2026B'
  }
];

export function createMockSession(overrides = {}) {
  return {
    access_token: 'mock-jwt-token',
    user: MOCK_USER,
    ...overrides
  };
}

export function resetMockSupabase(mockSupabase, session = createMockSession()) {
  mockSupabase.auth.getSession.mockReset();
  mockSupabase.auth.onAuthStateChange.mockReset();
  mockSupabase.auth.signInWithPassword.mockReset();
  mockSupabase.auth.signUp.mockReset();
  mockSupabase.auth.signOut.mockReset();
  if (mockSupabase.auth.resend) {
    mockSupabase.auth.resend.mockReset();
    mockSupabase.auth.resend.mockResolvedValue({ data: {}, error: null });
  }
  if (mockSupabase.auth.resetPasswordForEmail) {
    mockSupabase.auth.resetPasswordForEmail.mockReset();
    mockSupabase.auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
  }
  if (mockSupabase.auth.updateUser) {
    mockSupabase.auth.updateUser.mockReset();
    mockSupabase.auth.updateUser.mockResolvedValue({ data: { user: MOCK_USER }, error: null });
  }

  mockSupabase.auth.getSession.mockResolvedValue({
    data: { session },
    error: null
  });

  mockSupabase.auth.onAuthStateChange.mockImplementation((callback) => {
    mockSupabase._authCallback = callback;
    return {
      data: {
        subscription: {
          unsubscribe: vi.fn()
        }
      }
    };
  });

  mockSupabase.auth.signInWithPassword.mockResolvedValue({
    data: { session: createMockSession(), user: MOCK_USER },
    error: null
  });

  mockSupabase.auth.signUp.mockResolvedValue({
    data: { session: createMockSession(), user: MOCK_USER },
    error: null
  });

  mockSupabase.auth.signOut.mockResolvedValue({ error: null });
}

export function createJsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => (String(name).toLowerCase() === 'content-type' ? 'application/json' : null)
    },
    text: async () => (payload === undefined || payload === null ? '' : JSON.stringify(payload))
  };
}

/**
 * Installs a mocked global fetch handler for unit/component tests.
 * Defaults /api/config and /api/auth/me unless overridden in handlers.
 */
export function mockFetchRoutes(handlers = {}) {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init = {}) => {
    const rawUrl = typeof input === 'string' ? input : input?.url || '';
    const url = new URL(rawUrl, 'http://localhost:4000');
    const path = `${url.pathname}${url.search}`;
    const method = (init.method || 'GET').toUpperCase();

    const exactKey = `${method} ${path}`;
    const pathnameKey = `${method} ${url.pathname}`;

    const matched =
      handlers[exactKey] ??
      handlers[pathnameKey] ??
      handlers[path] ??
      handlers[url.pathname];

    if (typeof matched === 'function') {
      const result = await matched({ url, path, method, init });
      if (result && typeof result.text === 'function') {
        return result;
      }
      if (result && typeof result.status === 'number' && 'body' in result) {
        return createJsonResponse(result.body, result.status);
      }
      return createJsonResponse(result, 200);
    }

    if (matched !== undefined) {
      if (matched && typeof matched.status === 'number' && 'body' in matched) {
        return createJsonResponse(matched.body, matched.status);
      }
      return createJsonResponse(matched, 200);
    }

    if (url.pathname === '/api/config') {
      return createJsonResponse(DEFAULT_CONFIG_RESPONSE, 200);
    }

    if (url.pathname === '/api/auth/me') {
      return createJsonResponse({
        user: MOCK_USER,
        memberships: MOCK_MEMBERSHIPS
      });
    }

    return createJsonResponse({ error: `Unmocked endpoint: ${method} ${path}`, code: 'UNMOCKED' }, 404);
  });

  return spy;
}

/**
 * Installs a mocked XMLHttpRequest class so uploadWithProgress can be tested
 * deterministically without live network requests.
 */
export function installMockXHR(onSend) {
  const OriginalXHR = globalThis.XMLHttpRequest;
  const instances = [];

  class MockXMLHttpRequest {
    constructor() {
      this.method = 'GET';
      this.url = '';
      this.headers = {};
      this.status = 0;
      this.responseText = '';
      this.upload = { onprogress: null };
      this.onload = null;
      this.onerror = null;
      this.onabort = null;
      instances.push(this);
    }

    open(method, url) {
      this.method = method;
      this.url = url;
    }

    setRequestHeader(name, value) {
      this.headers[name] = value;
    }

    send(body) {
      this.body = body;
      if (typeof onSend === 'function') {
        onSend(this, body);
      }
    }

    triggerProgress(loaded, total) {
      if (typeof this.upload.onprogress === 'function') {
        this.upload.onprogress({
          lengthComputable: true,
          loaded,
          total
        });
      }
    }

    triggerResponse(status, payload) {
      this.status = status;
      this.responseText = typeof payload === 'string' ? payload : JSON.stringify(payload);
      if (typeof this.onload === 'function') {
        this.onload();
      }
    }

    triggerError() {
      if (typeof this.onerror === 'function') {
        this.onerror();
      }
    }
  }

  globalThis.XMLHttpRequest = MockXMLHttpRequest;

  return {
    instances,
    restore: () => {
      globalThis.XMLHttpRequest = OriginalXHR;
    }
  };
}

export function renderWithAppProviders(
  ui,
  { initialEntries = ['/'], routePath = '*' } = {}
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ToastProvider>
        <AuthProvider>
          <ToastRegion />
          <Routes>
            <Route path={routePath} element={ui} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}
