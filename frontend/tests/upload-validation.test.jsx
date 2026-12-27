import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
import UploadDropzone from '../src/components/vault/UploadDropzone.jsx';
import { formatExactBytes } from '../src/components/common/formatters.js';
import {
  createMockSession,
  installMockXHR,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

describe('UploadDropzone Validation, Progress & 413 Quota Handling (Mocked XHR & Fetch)', () => {
  let xhrController = null;

  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSupabase(mockSupabase, createMockSession());
    mockFetchRoutes();
  });

  afterEach(() => {
    if (xhrController) {
      xhrController.restore();
      xhrController = null;
    }
  });

  async function renderDropzone(onUploaded = vi.fn()) {
    const view = render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <UploadDropzone onUploaded={onUploaded} />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Drop a file here or browse/i)).toBeInTheDocument();
    });

    const input = view.container.querySelector('input[type="file"]');
    return { ...view, input, onUploaded };
  }

  it('rejects unsupported file extensions such as .txt on the client without starting an upload', async () => {
    xhrController = installMockXHR();
    const { input } = await renderDropzone();

    const txtFile = new File(['plain text body'], 'readme.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [txtFile] } });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid file type');
    expect(alert).toHaveTextContent('Unsupported file extension ".txt"');
    expect(xhrController.instances).toHaveLength(0);
  });

  it('rejects 0-byte empty files on the client without starting an upload', async () => {
    xhrController = installMockXHR();
    const { input } = await renderDropzone();

    const emptyPdf = new File([], 'blank.pdf', { type: 'application/pdf' });
    expect(emptyPdf.size).toBe(0);
    fireEvent.change(input, { target: { files: [emptyPdf] } });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Empty files (0 bytes) cannot be uploaded.');
    expect(xhrController.instances).toHaveLength(0);
  });

  it('tracks real-time upload progress, triggers onUploaded, and shows a success toast', async () => {
    xhrController = installMockXHR();
    const onUploaded = vi.fn();
    const { input } = await renderDropzone(onUploaded);

    const validPdf = new File(['%PDF-1.4 content'], 'syllabus.pdf', { type: 'application/pdf' });

    // Wait for AuthContext /api/auth/me to settle before uploading
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/auth/me'),
        expect.any(Object)
      );
    });

    fireEvent.change(input, { target: { files: [validPdf] } });

    await waitFor(() => {
      expect(xhrController.instances).toHaveLength(1);
    });

    const xhr = xhrController.instances[0];
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toMatch(/\/api\/files$/);
    expect(xhr.headers.Authorization).toBe('Bearer mock-jwt-token');
    expect(xhr.headers['X-Tenant-Id']).toBe('tenant-gdg');

    act(() => {
      xhr.triggerProgress(45, 100);
    });

    const progressbar = screen.getByRole('progressbar', { name: /File upload progress/i });
    expect(progressbar).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getByText('45% uploaded')).toBeInTheDocument();

    act(() => {
      xhr.triggerResponse(201, {
        file: { id: 'file-1', name: 'syllabus.pdf', currentVersionNumber: 1 },
        version: { id: 'ver-1', versionNumber: 1 },
        deduplicated: false
      });
    });

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledTimes(1);
    });

    const notifications = screen.getByRole('region', { name: 'Notifications' });
    expect(within(notifications).getByText('File uploaded')).toBeInTheDocument();
    expect(within(notifications).getByText(/syllabus\.pdf saved as v1/i)).toBeInTheDocument();
    expect(screen.getByText('v1')).toBeInTheDocument();
  });

  it('displays exact byte breakdown when server returns 413 QUOTA_EXCEEDED', async () => {
    xhrController = installMockXHR();
    const { input } = await renderDropzone();

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/auth/me'),
        expect.any(Object)
      );
    });

    const oversizedPdf = new File(['x'.repeat(2048)], 'archive.pdf', {
      type: 'application/pdf'
    });
    fireEvent.change(input, { target: { files: [oversizedPdf] } });

    await waitFor(() => {
      expect(xhrController.instances).toHaveLength(1);
    });

    const quotaDetails = {
      usedBytes: 15000000,
      quotaBytes: 15728640,
      remainingBytes: 728640,
      incomingBytes: 1048576,
      excessBytes: 319936
    };

    const xhr = xhrController.instances[0];
    act(() => {
      xhr.triggerResponse(413, {
        error: 'Upload exceeds your 15 MB tenant storage quota.',
        code: 'QUOTA_EXCEEDED',
        details: quotaDetails
      });
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Storage quota exceeded (413 QUOTA_EXCEEDED)');
    expect(alert).toHaveTextContent('Upload exceeds your 15 MB tenant storage quota.');
    expect(alert).toHaveTextContent(formatExactBytes(quotaDetails.usedBytes));
    expect(alert).toHaveTextContent(formatExactBytes(quotaDetails.quotaBytes));
    expect(alert).toHaveTextContent(formatExactBytes(quotaDetails.remainingBytes));
    expect(alert).toHaveTextContent(formatExactBytes(quotaDetails.incomingBytes));
    expect(alert).toHaveTextContent(formatExactBytes(quotaDetails.excessBytes));
    expect(screen.getByText('Quota exceeded')).toBeInTheDocument();
  });
});
