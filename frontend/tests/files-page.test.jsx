import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
import {
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

const SAMPLE_FILES = [
  {
    id: 'file-pdf-1',
    name: 'cloud-architecture.pdf',
    extension: 'pdf',
    mimeType: 'application/pdf',
    sizeBytes: 512000,
    currentVersionNumber: 2,
    versionCount: 2,
    sha256Hash: 'abc123def4567890',
    uploadedByEmail: 'lead@abes.ac.in',
    updatedAt: '2026-03-01T10:00:00.000Z'
  },
  {
    id: 'file-png-2',
    name: 'hackathon-poster.png',
    extension: 'png',
    mimeType: 'image/png',
    sizeBytes: 245760,
    currentVersionNumber: 1,
    versionCount: 1,
    sha256Hash: '9988776655443322',
    uploadedByEmail: 'designer@abes.ac.in',
    updatedAt: '2026-03-02T12:00:00.000Z'
  },
  {
    id: 'file-docx-3',
    name: 'minutes-of-meeting.docx',
    extension: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: 65536,
    currentVersionNumber: 3,
    versionCount: 3,
    sha256Hash: 'deadbeef11223344',
    uploadedByEmail: 'secretary@abes.ac.in',
    updatedAt: '2026-03-03T15:30:00.000Z'
  }
];

describe('FilesPage Listing, Search, Type Filtering & Delete Confirmation (Mocked Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSupabase(mockSupabase, createMockSession());
  });

  function renderFilesPage(initialFiles = SAMPLE_FILES) {
    let filesState = [...initialFiles];
    const deleteCalls = [];

    mockFetchRoutes({
      'GET /api/files': () => ({ files: filesState }),
      'DELETE /api/files/file-png-2': () => {
        deleteCalls.push('file-png-2');
        filesState = filesState.filter((f) => f.id !== 'file-png-2');
        return { deleted: true, freedBytes: 245760 };
      }
    });

    const view = render(
      <MemoryRouter initialEntries={['/files']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <FilesPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    return { ...view, deleteCalls };
  }

  it('lists files and filters by search query and type buttons', async () => {
    renderFilesPage();

    await waitFor(() => {
      expect(screen.getByText('cloud-architecture.pdf')).toBeInTheDocument();
    });
    expect(screen.getByText('hackathon-poster.png')).toBeInTheDocument();
    expect(screen.getByText('minutes-of-meeting.docx')).toBeInTheDocument();

    // Filter by PNG type button
    const filterGroup = screen.getByRole('group', { name: /Filter files by type/i });
    const pngBtn = within(filterGroup).getByRole('button', { name: 'PNG' });
    fireEvent.click(pngBtn);

    expect(pngBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('hackathon-poster.png')).toBeInTheDocument();
    expect(screen.queryByText('cloud-architecture.pdf')).not.toBeInTheDocument();
    expect(screen.queryByText('minutes-of-meeting.docx')).not.toBeInTheDocument();

    // Switch back to ALL and search by uploader / hash / name
    fireEvent.click(within(filterGroup).getByRole('button', { name: 'ALL' }));
    const searchInput = screen.getByLabelText(/Search workspace files/i);
    fireEvent.change(searchInput, { target: { value: 'secretary@abes.ac.in' } });

    expect(screen.getByText('minutes-of-meeting.docx')).toBeInTheDocument();
    expect(screen.queryByText('cloud-architecture.pdf')).not.toBeInTheDocument();

    // No match shows empty filter state with Reset filters button
    fireEvent.change(searchInput, { target: { value: 'nonexistent-file-xyz' } });
    expect(screen.getByText('No matching files found')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reset filters/i }));

    expect(screen.getByText('cloud-architecture.pdf')).toBeInTheDocument();
    expect(screen.getByText('hackathon-poster.png')).toBeInTheDocument();
    expect(screen.getByText('minutes-of-meeting.docx')).toBeInTheDocument();
  });

  it('opens delete confirmation dialog, supports cancel, and deletes file on confirmation', async () => {
    const { deleteCalls } = renderFilesPage();

    await waitFor(() => {
      expect(screen.getByText('hackathon-poster.png')).toBeInTheDocument();
    });

    // Open delete confirmation dialog for hackathon-poster.png
    fireEvent.click(screen.getByRole('button', { name: 'Delete hackathon-poster.png' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('open');
    expect(within(dialog).getByText(/Delete "hackathon-poster\.png"\?/i)).toBeInTheDocument();

    // Cancel closes dialog without calling DELETE
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(deleteCalls).toHaveLength(0);

    // Re-open and confirm deletion
    fireEvent.click(screen.getByRole('button', { name: 'Delete hackathon-poster.png' }));
    const confirmDialog = screen.getByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Delete File' }));

    await waitFor(() => {
      expect(deleteCalls).toEqual(['file-png-2']);
    });

    await waitFor(() => {
      expect(screen.queryByText('hackathon-poster.png')).not.toBeInTheDocument();
    });
    expect(screen.getByText('File deleted')).toBeInTheDocument();
  });
});
