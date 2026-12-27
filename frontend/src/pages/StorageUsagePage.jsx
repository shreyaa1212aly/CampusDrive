import { useCallback, useEffect, useState } from 'react';
import { HardDrive, Layers, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getTenantUsage, listFiles } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import LoadingSkeleton from '../components/common/LoadingSkeleton.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import QuotaMeter from '../components/vault/QuotaMeter.jsx';
import UsageHistoryChart from '../components/vault/UsageHistoryChart.jsx';
import FileTypeDistribution from '../components/vault/FileTypeDistribution.jsx';
import { formatBytes, formatExactBytes } from '../components/common/formatters.js';

export default function StorageUsagePage() {
  const { token, activeTenantId, activeTenant, systemConfig } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [usage, setUsage] = useState(null);
  const [files, setFiles] = useState([]);

  const loadUsage = useCallback(async () => {
    if (!token || !activeTenantId) return;
    setLoading(true);
    setError('');

    try {
      const [usageRes, filesRes] = await Promise.all([
        getTenantUsage(token, activeTenantId),
        listFiles(token, activeTenantId)
      ]);
      setUsage(usageRes);
      setFiles(Array.isArray(filesRes?.files) ? filesRes.files : []);
    } catch (err) {
      setError(err?.message || 'Unable to load storage telemetry.');
    } finally {
      setLoading(false);
    }
  }, [token, activeTenantId]);

  useEffect(() => {
    loadUsage();
  }, [loadUsage]);

  useEffect(() => {
    const handler = () => loadUsage();
    window.addEventListener('campusdrive:file-uploaded', handler);
    return () => window.removeEventListener('campusdrive:file-uploaded', handler);
  }, [loadUsage]);

  return (
    <AppShell onFileUploaded={loadUsage}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Storage Usage</h1>
          <p className="page-subtitle">
            Real-time quota telemetry, SHA-256 deduplication efficiency, and snapshot trends for{' '}
            <strong>{activeTenant?.name || 'this workspace'}</strong>.
          </p>
        </div>
      </div>

      {loading && <LoadingSkeleton variant="cards" rows={3} />}

      {!loading && error && (
        <ErrorState title="Could not load storage usage" message={error} onRetry={loadUsage} />
      )}

      {!loading && !error && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="kpi-grid">
            <div className="glass-card" style={{ padding: '1.2rem 1.3rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Physical Storage Blobs</span>
                <Layers size={16} style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
              </div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: '0.35rem' }}>
                {usage?.uniqueBlobCount ?? 0}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Across {usage?.versionCount ?? 0} logical file versions
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.2rem 1.3rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Deduplication Savings</span>
                <Sparkles size={16} style={{ color: 'var(--accent-emerald)' }} aria-hidden="true" />
              </div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: '0.35rem', color: 'var(--accent-emerald)' }}>
                {formatBytes(usage?.dedupSavedBytes ?? 0)}
              </div>
              <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-subtle)' }}>
                {formatExactBytes(usage?.dedupSavedBytes ?? 0)} saved
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.2rem 1.3rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Active Files</span>
                <HardDrive size={16} style={{ color: 'var(--accent-violet)' }} aria-hidden="true" />
              </div>
              <div className="tabular" style={{ fontSize: '1.7rem', fontWeight: 800, marginTop: '0.35rem' }}>
                {usage?.fileCount ?? files.length}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Enforced 15 MB tenant cap
              </div>
            </div>
          </div>

          <QuotaMeter usage={usage} systemConfig={systemConfig} />

          <div className="split-grid">
            <div className="col-span-7">
              <UsageHistoryChart
                usageHistory={usage?.usageHistory}
                quotaBytes={usage?.quotaBytes ?? systemConfig?.quotaBytes}
              />
            </div>
            <div className="col-span-5">
              <FileTypeDistribution files={files} />
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
