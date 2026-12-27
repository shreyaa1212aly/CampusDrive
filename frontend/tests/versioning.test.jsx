import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import ToastRegion from '../src/components/common/ToastRegion.jsx';
import VersionsPage from '../src/pages/VersionsPage.jsx';
import VersionHistoryPanel from '../src/components/versioning/VersionHistoryPanel.jsx';
import {
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

const FILE_ID = 'file-ver-101';

const INITIAL_VERSIONS = [
  {
    id: 'ver-4',
    versionNumber: 4,
    isCurrent: true,
    sizeBytes: 40960,
    sha256Hash: '4444aaaa1111bbbb',
    uploadedByEmail: 'lead@abes.ac.in',
    createdAt: '2026-03-04T10:00:00.000Z',
    restoredFromVersion: null
  },
  {
    id: 'ver-3',
    versionNumber: 3,
    isCurrent: false,
    sizeBytes: 32768,
    sha256Hash: '3333aaaa1111bbbb',
    uploadedByEmail: 'member@abes.ac.in',
    createdAt: '2026-03-03T10:00:00.000Z',
    restoredFromVersion: null
  },
  {
    id: 'ver-2',
    versionNumber: 2,
    isCurrent: false,
    sizeBytes: 24576,
    sha256Hash: '2222aaaa1111bbbb',
    uploadedByEmail: 'member@abes.ac.in',
    createdAt: '2026-03-02T10:00:00.000Z',
    restoredFromVersion: null
  },
  {
    id: 'ver-1',
    versionNumber: 1,
    isCurrent: false,
    sizeBytes: 16384,
    sha256Hash: '1111aaaa1111bbbb',
    uploadedByEmail: 'lead@abes.ac.in',
    createdAt: '2026-03-01T10:00:00.000Z',
    restoredFromVersion: null
  }
];

describe('Version History & Restoration (Mocked Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSupabase(mockSupabase, createMockSession());
  });

  it('caps displayed versions to maxVersionsKept (3) and restores an older version via confirmation dialog', async () => {
    let versionsState = [...INITIAL_VERSIONS];
    const restoreCalls = [];

    mockFetchRoutes({
      [`GET /api/files/${FILE_ID}/versions`]: () => ({
        file: { id: FILE_ID, name: 'project-proposal.pdf' },
        versions: versionsState
      }),
      [`POST /api/files/${FILE_ID}/restore`]: ({ init }) => {
        const body = JSON.parse(init.body);
        restoreCalls.push(body.versionId);
        const target = versionsState.find((v) => v.id === body.versionId);
        const restored = {
          id: 'ver-5',
          versionNumber: 5,
          isCurrent: true,
          sizeBytes: target.sizeBytes,
          sha256Hash: target.sha256Hash,
          uploadedByEmail: 'student@abes.ac.in',
          createdAt: '2026-03-05T10:00:00.000Z',
          restoredFromVersion: target.versionNumber
        };
        versionsState = [
          restored,
          ...versionsState.map((v) => ({ ...v, isCurrent: false })).slice(0, 2)
        ];
        return {
          restoredVersion: restored
        };
      }
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <VersionHistoryPanel fileId={FILE_ID} fileName="project-proposal.pdf" />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('v4')).toBeInTheDocument();
    });

    // Only the latest 3 versions are displayed (v4, v3, v2; v1 is capped out)
    expect(screen.getByText('Retains last 3 versions')).toBeInTheDocument();
    expect(screen.getByText('v3')).toBeInTheDocument();
    expect(screen.getByText('v2')).toBeInTheDocument();
    expect(screen.queryByText('v1')).not.toBeInTheDocument();

    // Current version has no restore button; older versions do
    expect(screen.queryByRole('button', { name: 'Restore version v4' })).not.toBeInTheDocument();
    const restoreV2Btn = screen.getByRole('button', { name: 'Restore version v2' });

    // Open confirmation dialog and cancel first
    fireEvent.click(restoreV2Btn);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByRole('heading', { name: 'Restore v2?' })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(restoreCalls).toHaveLength(0);

    // Re-open and confirm restore
    fireEvent.click(screen.getByRole('button', { name: 'Restore version v2' }));
    const confirmDialog = screen.getByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Confirm Restore' }));

    await waitFor(() => {
      expect(restoreCalls).toEqual(['ver-2']);
    });

    await waitFor(() => {
      expect(screen.getByText('v5')).toBeInTheDocument();
    });
    expect(screen.getByText('Restored from v2')).toBeInTheDocument();
    expect(screen.getByText('Version restored')).toBeInTheDocument();
  });

  it('renders VersionsPage with workspace file selector and loads VersionHistoryPanel for the route fileId', async () => {
    mockFetchRoutes({
      'GET /api/files': {
        files: [
          {
            id: FILE_ID,
            name: 'project-proposal.pdf',
            currentVersionNumber: 4,
            sizeBytes: 40960
          }
        ]
      },
      [`GET /api/files/${FILE_ID}/versions`]: {
        file: { id: FILE_ID, name: 'project-proposal.pdf' },
        versions: INITIAL_VERSIONS.slice(0, 3)
      }
    });

    render(
      <MemoryRouter initialEntries={[`/files/${FILE_ID}/versions`]}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <Routes>
              <Route path="/files/:fileId/versions" element={<VersionsPage />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Select workspace file/i)).toHaveValue(FILE_ID);
    });

    await waitFor(() => {
      expect(screen.getByText('v4')).toBeInTheDocument();
    });
    expect(screen.getByText('Current')).toBeInTheDocument();
  });

  it('does not refetch listFiles when changing the selected file in VersionsPage dropdown', async () => {
    const file2Id = 'file-ver-202';
    let listFilesCalls = 0;

    mockFetchRoutes({
      'GET /api/files': () => {
        listFilesCalls += 1;
        return {
          files: [
            {
              id: FILE_ID,
              name: 'project-proposal.pdf',
              currentVersionNumber: 4,
              sizeBytes: 40960
            },
            {
              id: file2Id,
              name: 'architecture-notes.pdf',
              currentVersionNumber: 1,
              sizeBytes: 12288
            }
          ]
        };
      },
      [`GET /api/files/${FILE_ID}/versions`]: {
        file: { id: FILE_ID, name: 'project-proposal.pdf' },
        versions: INITIAL_VERSIONS.slice(0, 3)
      },
      [`GET /api/files/${file2Id}/versions`]: {
        file: { id: file2Id, name: 'architecture-notes.pdf' },
        versions: [
          {
            id: 'ver-arch-1',
            versionNumber: 1,
            isCurrent: true,
            sizeBytes: 12288,
            sha256Hash: 'aaaa5555bbbb6666',
            uploadedByEmail: 'lead@abes.ac.in',
            createdAt: '2026-03-04T12:00:00.000Z',
            restoredFromVersion: null
          }
        ]
      }
    });

    render(
      <MemoryRouter initialEntries={[`/files/${FILE_ID}/versions`]}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <Routes>
              <Route path="/files/:fileId/versions" element={<VersionsPage />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    const selector = await screen.findByLabelText(/Select workspace file/i);
    await waitFor(() => {
      expect(screen.getByText('v4')).toBeInTheDocument();
    });
    expect(listFilesCalls).toBe(1);

    fireEvent.change(selector, { target: { value: file2Id } });

    await waitFor(() => {
      expect(screen.getByText('v1')).toBeInTheDocument();
    });
    expect(selector).toHaveValue(file2Id);
    expect(listFilesCalls).toBe(1);
  });
});
