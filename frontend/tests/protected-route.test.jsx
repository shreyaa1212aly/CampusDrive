import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSupabase = vi.hoisted(() => ({
  auth: {
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(),
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn()
  }
}));

vi.mock('../src/lib/supabaseClient.js', () => ({
  isSupabaseBrowserConfigured: true,
  supabase: mockSupabase
}));

import { AuthProvider } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import ProtectedRoute from '../src/components/auth/ProtectedRoute.jsx';
import {
  MOCK_MEMBERSHIPS,
  MOCK_USER,
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

function renderProtectedScenario(initialEntry = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Login Page Redirect Target</div>} />
            <Route
              path="/workspaces/new"
              element={
                <ProtectedRoute requireTenant={false}>
                  <div>Create Workspace Onboarding Target</div>
                </ProtectedRoute>
              }
            />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute requireTenant>
                  <div>Protected Dashboard Content</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>
  );
}

describe('ProtectedRoute Guards (Mocked Supabase & Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated users to /login', async () => {
    resetMockSupabase(mockSupabase, null);
    mockFetchRoutes();

    renderProtectedScenario('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('Login Page Redirect Target')).toBeInTheDocument();
    });
    expect(screen.queryByText('Protected Dashboard Content')).not.toBeInTheDocument();
  });

  it('redirects authenticated users with 0 memberships to /workspaces/new when requireTenant is true', async () => {
    resetMockSupabase(mockSupabase, createMockSession());
    mockFetchRoutes({
      'GET /api/auth/me': {
        user: MOCK_USER,
        memberships: []
      }
    });

    renderProtectedScenario('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('Create Workspace Onboarding Target')).toBeInTheDocument();
    });
    expect(screen.queryByText('Protected Dashboard Content')).not.toBeInTheDocument();
  });

  it('allows authenticated users with 0 memberships to access /workspaces/new (requireTenant=false)', async () => {
    resetMockSupabase(mockSupabase, createMockSession());
    mockFetchRoutes({
      'GET /api/auth/me': {
        user: MOCK_USER,
        memberships: []
      }
    });

    renderProtectedScenario('/workspaces/new');

    await waitFor(() => {
      expect(screen.getByText('Create Workspace Onboarding Target')).toBeInTheDocument();
    });
  });

  it('renders protected tenant route when authenticated and user has workspace memberships', async () => {
    resetMockSupabase(mockSupabase, createMockSession());
    mockFetchRoutes({
      'GET /api/auth/me': {
        user: MOCK_USER,
        memberships: MOCK_MEMBERSHIPS
      }
    });

    renderProtectedScenario('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('Protected Dashboard Content')).toBeInTheDocument();
    });
  });
});
