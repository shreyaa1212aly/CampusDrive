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
import LoadingSkeleton from '../src/components/common/LoadingSkeleton.jsx';
import ErrorState from '../src/components/common/ErrorState.jsx';
import AppShell from '../src/components/layout/AppShell.jsx';
import UsageHistoryChart from '../src/components/vault/UsageHistoryChart.jsx';
import StorageUsagePage from '../src/pages/StorageUsagePage.jsx';
import {
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

describe('Responsive Layouts, Loading/Error States & Storage Usage Telemetry (Mocked Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockSupabase(mockSupabase, createMockSession());
  });

  it('renders LoadingSkeleton variants with aria-busy="true"', () => {
    const { rerender, container } = render(<LoadingSkeleton variant="cards" rows={3} />);
    expect(screen.getByLabelText('Loading metrics')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelectorAll('.glass-card')).toHaveLength(3);

    rerender(<LoadingSkeleton variant="table" rows={5} />);
    expect(screen.getByLabelText('Loading content')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelectorAll('.skeleton')).toHaveLength(6); // header + 5 rows

    rerender(<LoadingSkeleton variant="detail" />);
    expect(screen.getByLabelText('Loading details')).toHaveAttribute('aria-busy', 'true');
  });

  it('renders ErrorState and triggers onRetry callback on button click', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <ErrorState
        title="Network timeout"
        message="Could not reach CampusDrive API."
        onRetry={onRetry}
      />
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Network timeout');
    expect(alert).toHaveTextContent('Could not reach CampusDrive API.');

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<ErrorState title="Read-only failure" message="No retry action." />);
    expect(screen.queryByRole('button', { name: /Try again/i })).not.toBeInTheDocument();
  });

  it('toggles AppShell mobile navigation drawer open and closed via dialog methods', async () => {
    mockFetchRoutes();

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <AppShell>
              <div>Shell Main Content</div>
            </AppShell>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('GDG ABES')).toBeInTheDocument();
      expect(screen.getByText('Shell Main Content')).toBeInTheDocument();
    });

    const openDrawerBtn = screen.getByRole('button', { name: 'Open navigation menu' });
    expect(openDrawerBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(openDrawerBtn);

    const drawer = screen.getByRole('dialog', { name: 'Mobile navigation drawer' });
    expect(drawer).toHaveAttribute('open');
    expect(openDrawerBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Close navigation menu' }));
    expect(drawer).not.toHaveAttribute('open');
    expect(openDrawerBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders UsageHistoryChart across empty, single-snapshot, and multi-snapshot states', () => {
    const { rerender } = render(<UsageHistoryChart usageHistory={[]} />);
    expect(screen.getByText('No usage snapshots yet')).toBeInTheDocument();

    rerender(
      <UsageHistoryChart
        usageHistory={[
          {
            recordedAt: '2026-03-01T10:00:00.000Z',
            usedBytes: 524288,
            fileCount: 2
          }
        ]}
      />
    );
    expect(
      screen.getByText(/One snapshot recorded so far\. At least two snapshots are needed/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Recorded storage snapshot' })).toBeInTheDocument();

    rerender(
      <UsageHistoryChart
        quotaBytes={15728640}
        usageHistory={[
          { recordedAt: '2026-03-01T10:00:00.000Z', usedBytes: 524288, fileCount: 1 },
          { recordedAt: '2026-03-02T10:00:00.000Z', usedBytes: 2097152, fileCount: 3 }
        ]}
      />
    );
    const chartSvg = screen.getByRole('img', {
      name: /Line chart showing workspace storage usage across 2 snapshots/i
    });
    expect(chartSvg).toBeInTheDocument();
    expect(screen.getByText(/2 snapshots · Latest: 2\.00 MB/i)).toBeInTheDocument();
  });

  it('renders StorageUsagePage telemetry cards, quota meter, chart, and type distribution', async () => {
    mockFetchRoutes({
      'GET /api/tenants/tenant-gdg/usage': {
        usedBytes: 3145728,
        quotaBytes: 15728640,
        remainingBytes: 12582912,
        dedupSavedBytes: 1048576,
        uniqueBlobCount: 2,
        versionCount: 4,
        fileCount: 2,
        usageHistory: [
          { recordedAt: '2026-03-01T10:00:00.000Z', usedBytes: 1048576, fileCount: 1 },
          { recordedAt: '2026-03-02T10:00:00.000Z', usedBytes: 3145728, fileCount: 2 }
        ]
      },
      'GET /api/files': {
        files: [
          {
            id: 'f1',
            name: 'report.pdf',
            extension: 'pdf',
            mimeType: 'application/pdf',
            sizeBytes: 2097152
          },
          {
            id: 'f2',
            name: 'diagram.png',
            extension: 'png',
            mimeType: 'image/png',
            sizeBytes: 1048576
          }
        ]
      }
    });

    render(
      <MemoryRouter initialEntries={['/usage']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <StorageUsagePage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Storage Usage' })).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByText('Physical Storage Blobs')).toBeInTheDocument();
    });

    expect(screen.getByText('Across 4 logical file versions')).toBeInTheDocument();
    const quotaRegion = screen.getByRole('region', { name: 'Workspace storage quota' });
    expect(within(quotaRegion).getByText(/Dedup saved: 1\.00 MB/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'File type distribution' })).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: /Line chart showing workspace storage usage across 2 snapshots/i
      })
    ).toBeInTheDocument();
  });
});
