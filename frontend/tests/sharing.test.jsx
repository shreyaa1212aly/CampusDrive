import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
import ShareLinkModal from '../src/components/sharing/ShareLinkModal.jsx';
import SharedLinksPage from '../src/pages/SharedLinksPage.jsx';
import SharePublicPage from '../src/pages/SharePublicPage.jsx';
import {
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

describe('ShareLinkModal & SharePublicPage (Mocked Fetch & Timers)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSupabase(mockSupabase, createMockSession());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('generates a share link with live countdown, copies URLs, and handles expiration in ShareLinkModal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-03-10T12:00:00.000Z'));

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock }
    });

    mockFetchRoutes({
      'POST /api/files/file-share-1/share': () => ({
        token: 'tok-abc123',
        shareUrl: '/s/tok-abc123',
        expiresAt: new Date(Date.now() + 65 * 1000).toISOString()
      })
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <ShareLinkModal
              file={{ id: 'file-share-1', name: 'lab-manual.pdf' }}
              open
              onClose={vi.fn()}
            />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    const timer = await screen.findByRole('timer');
    expect(timer).toHaveTextContent('01:05');

    const sharePageInput = screen.getByLabelText('Share Page URL');
    expect(sharePageInput.value).toContain('/share/tok-abc123');

    const directApiInput = screen.getByLabelText('Direct API Download URL');
    expect(directApiInput.value).toBe('http://localhost:4000/s/tok-abc123');

    // Copy Share Page URL
    fireEvent.click(screen.getByRole('button', { name: 'Copy Share Page URL' }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(sharePageInput.value);
    });
    expect(screen.getByText('Copied!')).toBeInTheDocument();

    // Advance clock 5 seconds -> 01:00
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('timer')).toHaveTextContent('01:00');

    // Advance past expiration -> Expired (00:00) & Copy buttons disabled
    act(() => {
      vi.advanceTimersByTime(61000);
    });
    expect(screen.getByText('Expired (00:00)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy Share Page URL' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'New Link' })).toBeInTheDocument();
  });

  it('renders valid shared file metadata and download link on SharePublicPage', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-03-10T12:00:00.000Z'));

    mockFetchRoutes({
      'GET /s/valid-token/meta': {
        fileName: 'cloud-notes.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 204800,
        expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString()
      }
    });

    render(
      <MemoryRouter initialEntries={['/share/valid-token']}>
        <Routes>
          <Route path="/share/:token" element={<SharePublicPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'cloud-notes.pdf' })).toBeInTheDocument();
    });

    expect(screen.getByText('PDF')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('09:00');
    const downloadLink = screen.getByRole('link', { name: /Download File/i });
    expect(downloadLink).toHaveAttribute('href', 'http://localhost:4000/s/valid-token');
  });

  it('displays expired message for 410 SHARE_EXPIRED on SharePublicPage', async () => {
    mockFetchRoutes({
      'GET /s/expired-token/meta': {
        status: 410,
        body: { error: 'Share link expired', code: 'SHARE_EXPIRED' }
      }
    });

    render(
      <MemoryRouter initialEntries={['/share/expired-token']}>
        <Routes>
          <Route path="/share/:token" element={<SharePublicPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /This share link has expired/i })
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Temporary CampusDrive share links expire automatically after 10 minutes/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Download File/i })).not.toBeInTheDocument();
  });

  it('displays not-found message for 404 SHARE_NOT_FOUND on SharePublicPage', async () => {
    mockFetchRoutes({
      'GET /s/missing-token/meta': {
        status: 404,
        body: { error: 'Share link not found', code: 'SHARE_NOT_FOUND' }
      }
    });

    render(
      <MemoryRouter initialEntries={['/share/missing-token']}>
        <Routes>
          <Route path="/share/:token" element={<SharePublicPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Share link not found/i })).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Verify that the URL is complete or request a fresh share link/i)
    ).toBeInTheDocument();
  });

  it('does not call createShareLink again when parent re-renders with a new onShared callback reference while open', async () => {
    let createCalls = 0;
    mockFetchRoutes({
      'POST /api/files/file-stable-1/share': () => {
        createCalls += 1;
        return {
          token: `tok-stable-${createCalls}`,
          shareUrl: `/s/tok-stable-${createCalls}`,
          expiresAt: new Date(Date.now() + 600 * 1000).toISOString()
        };
      }
    });

    const file = { id: 'file-stable-1', name: 'stable-doc.pdf' };
    const firstOnShared = vi.fn();
    const secondOnShared = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <ShareLinkModal file={file} open onClose={vi.fn()} onShared={firstOnShared} />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    const sharePageInput = await screen.findByLabelText('Share Page URL');
    expect(sharePageInput.value).toContain('/share/tok-stable-1');
    expect(createCalls).toBe(1);
    expect(firstOnShared).toHaveBeenCalledTimes(1);

    // Re-render parent with a brand-new onShared function identity while modal stays open
    rerender(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <ShareLinkModal file={file} open onClose={vi.fn()} onShared={secondOnShared} />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(createCalls).toBe(1);
    expect(secondOnShared).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Share Page URL').value).toContain('/share/tok-stable-1');
  });

  it('fetches shares and files once on mount in SharedLinksPage and does not refetch on file dropdown change', async () => {
    let sharesCalls = 0;
    let filesCalls = 0;

    mockFetchRoutes({
      'GET /api/tenants/tenant-gdg/shares': () => {
        sharesCalls += 1;
        return {
          shares: [
            {
              id: 'share-1',
              token: 'tok-active-1',
              fileId: 'file-a',
              fileName: 'charter.pdf',
              mimeType: 'application/pdf',
              versionNumber: 1,
              sizeBytes: 102400,
              expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
              isExpired: false,
              revokedAt: null,
              downloadCount: 1,
              createdAt: new Date().toISOString(),
              shareUrl: 'http://localhost:4000/s/tok-active-1'
            }
          ]
        };
      },
      'GET /api/files': () => {
        filesCalls += 1;
        return {
          files: [
            {
              id: 'file-a',
              name: 'charter.pdf',
              extension: 'pdf',
              mimeType: 'application/pdf',
              sizeBytes: 102400,
              currentVersionNumber: 1
            },
            {
              id: 'file-b',
              name: 'poster.png',
              extension: 'png',
              mimeType: 'image/png',
              sizeBytes: 204800,
              currentVersionNumber: 1
            }
          ]
        };
      }
    });

    render(
      <MemoryRouter initialEntries={['/shares']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <SharedLinksPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    const fileSelect = await screen.findByLabelText(/Generate \d+-minute share link for a file/i);
    await waitFor(() => {
      expect(fileSelect).toHaveValue('file-a');
    });
    expect(sharesCalls).toBe(1);
    expect(filesCalls).toBe(1);

    fireEvent.change(fileSelect, { target: { value: 'file-b' } });

    await act(async () => {
      await Promise.resolve();
    });

    expect(fileSelect).toHaveValue('file-b');
    expect(sharesCalls).toBe(1);
    expect(filesCalls).toBe(1);
  });
});
