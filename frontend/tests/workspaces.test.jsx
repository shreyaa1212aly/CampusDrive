import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

import { AuthProvider, useAuth } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import ToastRegion from '../src/components/common/ToastRegion.jsx';
import AppShell from '../src/components/layout/AppShell.jsx';
import CreateWorkspacePage from '../src/pages/CreateWorkspacePage.jsx';
import JoinWorkspacePage from '../src/pages/JoinWorkspacePage.jsx';
import {
  MOCK_MEMBERSHIPS,
  MOCK_USER,
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

function WorkspaceProbe() {
  const { activeTenantId, activeTenant } = useAuth();
  return (
    <AppShell>
      <div data-testid="active-tenant-id">{activeTenantId}</div>
      <div data-testid="active-tenant-role">{activeTenant?.role}</div>
    </AppShell>
  );
}

describe('Workspace Creation, Joining & Switcher (Mocked Supabase & Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates and creates a workspace on CreateWorkspacePage and displays the generated invite code', async () => {
    resetMockSupabase(mockSupabase, createMockSession());
    let currentMemberships = [];

    mockFetchRoutes({
      'GET /api/auth/me': () => ({
        user: MOCK_USER,
        memberships: currentMemberships
      }),
      'POST /api/tenants': ({ init }) => {
        const parsed = JSON.parse(init.body);
        const createdTenant = {
          id: 'tenant-new-1',
          name: parsed.name,
          type: parsed.type,
          inviteCode: 'ROBO2026'
        };
        currentMemberships = [
          {
            tenantId: createdTenant.id,
            name: createdTenant.name,
            type: createdTenant.type,
            role: 'owner',
            inviteCode: createdTenant.inviteCode
          }
        ];
        return {
          status: 201,
          body: { tenant: createdTenant }
        };
      }
    });

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock }
    });

    render(
      <MemoryRouter initialEntries={['/workspaces/new']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <Routes>
              <Route path="/workspaces/new" element={<CreateWorkspacePage />} />
              <Route path="/dashboard" element={<div>Workspace Dashboard View</div>} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Create a Workspace/i })).toBeInTheDocument();
    });

    // Short name validation
    fireEvent.change(screen.getByLabelText(/Workspace name/i), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Workspace/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Workspace name must be between 2 and 80 characters.'
    );

    // Select Department radio & submit valid name
    fireEvent.click(screen.getByRole('radio', { name: /Department/i }));
    fireEvent.change(screen.getByLabelText(/Workspace name/i), {
      target: { value: 'Robotics Society ABES' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Workspace/i }));

    await waitFor(() => {
      expect(screen.getByText('ROBO2026')).toBeInTheDocument();
    });

    expect(screen.getByText(/Owner · department/i)).toBeInTheDocument();
    expect(screen.getByText('Workspace created')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Copy Code/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('ROBO2026');
    });
    expect(screen.getByRole('button', { name: /Copied!/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Go to Dashboard/i }));
    await waitFor(() => {
      expect(screen.getByText('Workspace Dashboard View')).toBeInTheDocument();
    });
  });

  it('validates invite code, handles join errors, and joins a workspace on JoinWorkspacePage', async () => {
    resetMockSupabase(mockSupabase, createMockSession());
    let currentMemberships = [];

    mockFetchRoutes({
      'GET /api/auth/me': () => ({
        user: MOCK_USER,
        memberships: currentMemberships
      }),
      'POST /api/tenants/join': ({ init }) => {
        const { inviteCode } = JSON.parse(init.body);
        if (inviteCode === 'BADCODE1') {
          return {
            status: 404,
            body: { error: 'Invite code not found.', code: 'INVALID_INVITE_CODE' }
          };
        }
        const joinedTenant = {
          id: 'tenant-joined-2',
          name: 'AIML Research Lab',
          type: 'club'
        };
        currentMemberships = [
          {
            tenantId: joinedTenant.id,
            name: joinedTenant.name,
            type: joinedTenant.type,
            role: 'member',
            inviteCode
          }
        ];
        return {
          status: 200,
          body: {
            tenant: joinedTenant,
            membership: { role: 'member' },
            alreadyMember: false
          }
        };
      }
    });

    render(
      <MemoryRouter initialEntries={['/workspaces/join']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <Routes>
              <Route path="/workspaces/join" element={<JoinWorkspacePage />} />
              <Route path="/dashboard" element={<div>Joined Dashboard View</div>} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Join a Workspace/i })).toBeInTheDocument();
    });

    // Empty code check
    fireEvent.click(screen.getByRole('button', { name: /Join Workspace/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the 8-character workspace invite code.');

    // Invalid invite code error
    const codeInput = screen.getByLabelText(/Workspace invite code/i);
    fireEvent.change(codeInput, { target: { value: 'badcode1' } });
    expect(codeInput).toHaveValue('BADCODE1');
    fireEvent.click(screen.getByRole('button', { name: /Join Workspace/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invite code not found.');
    });

    // Valid invite code
    fireEvent.change(codeInput, { target: { value: 'abes2026' } });
    fireEvent.click(screen.getByRole('button', { name: /Join Workspace/i }));

    await waitFor(() => {
      expect(screen.getByText('Joined Dashboard View')).toBeInTheDocument();
    });
    expect(screen.getByText('Joined workspace')).toBeInTheDocument();
  });

  it('switches active workspace in AppShell and persists selection to localStorage', async () => {
    resetMockSupabase(mockSupabase, createMockSession());
    mockFetchRoutes({
      'GET /api/auth/me': {
        user: MOCK_USER,
        memberships: MOCK_MEMBERSHIPS
      }
    });

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <ToastProvider>
          <AuthProvider>
            <WorkspaceProbe />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-tenant-id')).toHaveTextContent('tenant-gdg');
    });

    const switcher = screen.getByLabelText(/Switch active workspace/i);
    expect(switcher).toHaveValue('tenant-gdg');

    fireEvent.change(switcher, { target: { value: 'tenant-cse' } });

    expect(screen.getByTestId('active-tenant-id')).toHaveTextContent('tenant-cse');
    expect(screen.getByTestId('active-tenant-role')).toHaveTextContent('member');
    expect(window.localStorage.getItem('campusdrive_active_tenant')).toBe('tenant-cse');
  });
});
