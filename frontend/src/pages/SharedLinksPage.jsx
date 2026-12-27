import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock, Copy, ExternalLink, Link2, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { API_BASE_URL } from '../lib/apiClient.js';
import { formatCountdown, getTenantShares, listFiles } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import LoadingSkeleton from '../components/common/LoadingSkeleton.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import ShareLinkModal from '../components/sharing/ShareLinkModal.jsx';
import { formatBytes, formatDateTime } from '../components/common/formatters.js';

export default function SharedLinksPage() {
  const { token, activeTenantId, systemConfig } = useAuth();
  const { addToast } = useToast();
  const fileSelectId = useId();
  const tableCaptionId = useId();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [shares, setShares] = useState([]);
  const [files, setFiles] = useState([]);
  const [selectedFileId, setSelectedFileId] = useState('');
  const [modalFile, setModalFile] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [copiedId, setCopiedId] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setSelectedFileId('');
  }, [activeTenantId]);

  const loadShares = useCallback(async () => {
    if (!token || !activeTenantId) return;
    setLoading(true);
    setError('');

    try {
      const [sharesRes, filesRes] = await Promise.all([
        getTenantShares(token, activeTenantId),
        listFiles(token, activeTenantId)
      ]);
      const shareList = Array.isArray(sharesRes?.shares) ? sharesRes.shares : [];
      const fileList = Array.isArray(filesRes?.files) ? filesRes.files : [];
      setShares(shareList);
      setFiles(fileList);
      setSelectedFileId((prev) => {
        if (prev && fileList.some((f) => f.id === prev)) return prev;
        return fileList.length > 0 ? fileList[0].id : '';
      });
      setNowMs(Date.now());
    } catch (err) {
      setError(err?.message || 'Unable to load shared links.');
    } finally {
      setLoading(false);
    }
  }, [token, activeTenantId]);

  useEffect(() => {
    loadShares();
  }, [loadShares]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const enrichedShares = useMemo(() => {
    return shares.map((share) => {
      const expiresMs = new Date(share.expiresAt).getTime();
      const remainingMs = Number.isFinite(expiresMs) ? Math.max(0, expiresMs - nowMs) : 0;
      const expired = Boolean(share.isExpired || share.revokedAt || remainingMs <= 0);
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const publicPageUrl = `${origin}/share/${share.token}`;
      const directApiUrl = share.shareUrl?.startsWith('http')
        ? share.shareUrl
        : `${API_BASE_URL}/s/${share.token}`;
      return {
        ...share,
        remainingMs,
        expired,
        publicPageUrl,
        directApiUrl
      };
    });
  }, [shares, nowMs]);

  const filteredShares = useMemo(() => {
    if (statusFilter === 'active') return enrichedShares.filter((s) => !s.expired);
    if (statusFilter === 'expired') return enrichedShares.filter((s) => s.expired);
    return enrichedShares;
  }, [enrichedShares, statusFilter]);

  const activeCount = enrichedShares.filter((s) => !s.expired).length;

  async function handleCopy(id, url) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 2000);
      addToast({ type: 'success', title: 'Link copied', message: 'Public share URL copied to clipboard.' });
    } catch {
      addToast({ type: 'error', title: 'Copy failed', message: 'Could not access clipboard.' });
    }
  }

  function handleQuickGenerate() {
    const target = files.find((f) => f.id === selectedFileId);
    if (target) {
      setModalFile(target);
    }
  }

  return (
    <AppShell onFileUploaded={loadShares}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Shared Links</h1>
          <p className="page-subtitle">
            Temporary public links automatically expire after{' '}
            {systemConfig?.shareExpiryMinutes ?? 10} minutes and return HTTP 410 GONE once expired.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span className="badge badge-emerald tabular">{activeCount} active</span>
          <span className="badge tabular">{enrichedShares.length} total</span>
        </div>
      </div>

      {/* Quick Share Generator */}
      <section className="glass-card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }} aria-label="Generate new share link">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            gap: '0.85rem'
          }}
        >
          <div className="form-field" style={{ flex: '1 1 280px' }}>
            <label htmlFor={fileSelectId} className="label">
              Generate {systemConfig?.shareExpiryMinutes ?? 10}-minute share link for a file
            </label>
            <select
              id={fileSelectId}
              className="input"
              value={selectedFileId}
              onChange={(e) => setSelectedFileId(e.target.value)}
              disabled={files.length === 0}
            >
              {files.length === 0 ? (
                <option value="">No files in workspace</option>
              ) : (
                files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} (v{f.currentVersionNumber || 1} · {formatBytes(f.sizeBytes)})
                  </option>
                ))
              )}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedFileId}
            onClick={handleQuickGenerate}
          >
            <Plus size={16} aria-hidden="true" />
            Generate Share Link
          </button>
        </div>
      </section>

      {/* Filter Tabs */}
      <div className="filter-tabs" role="group" aria-label="Filter share links" style={{ marginBottom: '1rem' }}>
        {[
          { key: 'all', label: `All (${enrichedShares.length})` },
          { key: 'active', label: `Active (${activeCount})` },
          { key: 'expired', label: `Expired (${enrichedShares.length - activeCount})` }
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`filter-tab ${statusFilter === tab.key ? 'active' : ''}`}
            aria-pressed={statusFilter === tab.key}
            onClick={() => setStatusFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && <LoadingSkeleton variant="table" rows={4} />}

      {!loading && error && (
        <ErrorState title="Could not load shared links" message={error} onRetry={loadShares} />
      )}

      {!loading && !error && filteredShares.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Link2 size={22} aria-hidden="true" />
          </div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>No share links in this view</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', maxWidth: '42ch' }}>
            Select any workspace file above to create a time-limited public download link.
          </p>
        </div>
      )}

      {!loading && !error && filteredShares.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={tableCaptionId}>
          <table className="data-table">
            <caption id={tableCaptionId} className="visually-hidden">
              Workspace share links table
            </caption>
            <thead>
              <tr>
                <th>File</th>
                <th>Status / Countdown</th>
                <th>Downloads</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredShares.map((share) => (
                <tr key={share.id}>
                  <td>
                    <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{share.fileName}</div>
                    <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {share.versionNumber ? `v${share.versionNumber} · ` : ''}
                      {formatBytes(share.sizeBytes)}
                    </div>
                  </td>
                  <td>
                    {share.expired ? (
                      <span className="badge badge-rose">Expired</span>
                    ) : (
                      <span className="badge badge-emerald tabular" role="timer" aria-live="off">
                        <Clock size={12} aria-hidden="true" />
                        Active · {formatCountdown(share.remainingMs)}
                      </span>
                    )}
                  </td>
                  <td className="tabular">{share.downloadCount}</td>
                  <td className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.825rem' }}>
                    {formatDateTime(share.createdAt)}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={share.expired}
                        onClick={() => handleCopy(share.id, share.publicPageUrl)}
                      >
                        {copiedId === share.id ? (
                          <>
                            <Check size={14} aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy size={14} aria-hidden="true" />
                            Copy URL
                          </>
                        )}
                      </button>
                      <Link
                        to={`/share/${share.token}`}
                        className="btn btn-ghost btn-sm"
                        title="Open public share page"
                      >
                        <ExternalLink size={14} aria-hidden="true" />
                        Open
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ShareLinkModal
        file={modalFile}
        open={Boolean(modalFile)}
        onClose={() => setModalFile(null)}
        onShared={loadShares}
      />
    </AppShell>
  );
}
