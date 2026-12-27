import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
import ToastRegion from '../src/components/common/ToastRegion.jsx';
import FilesPage from '../src/pages/FilesPage.jsx';
import ShareLinkModal from '../src/components/sharing/ShareLinkModal.jsx';
import {
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

describe('Cross-Tenant Access Error Handling (403 TENANT_ACCESS_DENIED, Mocked Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSupabase(mockSupabase, createMockSession());
  });

  it('surfaces 403 TENANT_ACCESS_DENIED cleanly in FilesPage ErrorState and retries', async () => {
    let attempt = 0;
    mockFetchRoutes({
      'GET /api/files': () => {
        attempt += 1;
        if (attempt === 1) {
          return {
            status: 403,
            body: {
              error: 'Cross-tenant access denied: you are not a member of this workspace.',
              code: 'TENANT_ACCESS_DENIED'
            }
          };
        }
        return {
          files: [
            {
              id: 'file-ok',
              name: 'restored-access.pdf',
              extension: 'pdf',
              mimeType: 'application/pdf',
              sizeBytes: 1024,
              currentVersionNumber: 1,
              updatedAt: '2026-03-01T10:00:00.000Z'
            }
          ]
        };
      }
    });

    render(
      <MemoryRouter initialEntries={['/files']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <FilesPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load files');
    expect(alert).toHaveTextContent(
      'Cross-tenant access denied: you are not a member of this workspace.'
    );

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }));

    await waitFor(() => {
      expect(screen.getByText('restored-access.pdf')).toBeInTheDocument();
    });
  });

  it('surfaces 403 TENANT_ACCESS_DENIED as an error toast when downloading a cross-tenant file', async () => {
    mockFetchRoutes({
      'GET /api/files': {
        files: [
          {
            id: 'foreign-file-99',
            name: 'restricted-budget.pdf',
            extension: 'pdf',
            mimeType: 'application/pdf',
            sizeBytes: 20480,
            currentVersionNumber: 1,
            updatedAt: '2026-03-01T10:00:00.000Z'
          }
        ]
      },
      'GET /api/files/foreign-file-99/download': {
        status: 403,
        body: {
          error: 'Tenant access denied for requested file.',
          code: 'TENANT_ACCESS_DENIED'
        }
      }
    });

    render(
      <MemoryRouter initialEntries={['/files']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <FilesPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('restricted-budget.pdf')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Download restricted-budget.pdf' }));

    await waitFor(() => {
      expect(screen.getByText('Download failed')).toBeInTheDocument();
    });
    expect(screen.getByText('Tenant access denied for requested file.')).toBeInTheDocument();
  });

  it('surfaces 403 TENANT_ACCESS_DENIED in ShareLinkModal alert and error toast', async () => {
    mockFetchRoutes({
      'POST /api/files/foreign-file-99/share': {
        status: 403,
        body: {
          error: 'Cross-tenant share creation forbidden.',
          code: 'TENANT_ACCESS_DENIED'
        }
      }
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <ShareLinkModal
              file={{ id: 'foreign-file-99', name: 'restricted-budget.pdf' }}
              open
              onClose={vi.fn()}
            />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Cross-tenant share creation forbidden.');
    });
    expect(screen.getByText('Share link failed')).toBeInTheDocument();
  });
});
