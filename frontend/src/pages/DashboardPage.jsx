import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Download,
  Eye,
  FolderOpen,
  History,
  Layers,
  Sparkles
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  getDownloadUrl,
  getTenantActivity,
  getTenantUsage,
  listFiles
} from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import LoadingSkeleton from '../components/common/LoadingSkeleton.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import QuotaMeter from '../components/vault/QuotaMeter.jsx';
import FileTypeDistribution from '../components/vault/FileTypeDistribution.jsx';
import UploadDropzone from '../components/vault/UploadDropzone.jsx';
import FilePreviewModal from '../components/vault/FilePreviewModal.jsx';
import {
  formatBytes,
  formatRelativeTime,
  getFileBadgeClass,
  isPreviewableFile,
  normalizeFileCategory
} from '../components/common/formatters.js';

function getActionBadgeClass(action) {
  switch (action) {
    case 'upload':
      return 'badge-cyan';
    case 'download':
      return 'badge-emerald';
    case 'share':
      return 'badge-violet';
    case 'restore':
      return 'badge-amber';
    case 'delete':
      return 'badge-rose';
    default:
      return '';
  }
}

export default function DashboardPage() {
  const { token, activeTenantId, activeTenant, user, systemConfig } = useAuth();
  const { addToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [usage, setUsage] = useState(null);
  const [files, setFiles] = useState([]);
  const [activities, setActivities] = useState([]);
  const [previewFile, setPreviewFile] = useState(null);

  const loadDashboard = useCallback(async () => {
    if (!token || !activeTenantId) return;
    setLoading(true);
    setError('');

    try {
      const [usageRes, filesRes, activityRes] = await Promise.all([
        getTenantUsage(token, activeTenantId),
        listFiles(token, activeTenantId),
        getTenantActivity(token, activeTenantId, { limit: 6 })
      ]);
      setUsage(usageRes);
      setFiles(Array.isArray(filesRes?.files) ? filesRes.files : []);
      setActivities(Array.isArray(activityRes?.activities) ? activityRes.activities : []);
    } catch (err) {
      setError(err?.message || 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [token, activeTenantId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const handler = () => loadDashboard();
    window.addEventListener('campusdrive:file-uploaded', handler);
    return () => window.removeEventListener('campusdrive:file-uploaded', handler);
  }, [loadDashboard]);

  async function handleDownload(file) {
    try {
      const res = await getDownloadUrl(token, activeTenantId, file.id);
      if (res?.downloadUrl) {
        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      }
      addToast({ type: 'success', title: 'Download ready', message: `Signed URL generated for ${file.name}.` });
      loadDashboard();
    } catch (err) {
      addToast({ type: 'error', title: 'Download failed', message: err?.message || 'Unable to download file.' });
    }
  }

  const recentFiles = files.slice(0, 5);
  const recentActivity = activities.slice(0, 6);

  return (
    <AppShell onFileUploaded={loadDashboard}>
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
            <span className="badge badge-cyan" style={{ textTransform: 'capitalize' }}>
              {activeTenant?.type || 'workspace'}
            </span>
            <span className={`badge ${activeTenant?.role === 'owner' ? 'badge-violet' : 'badge-emerald'}`} style={{ textTransform: 'capitalize' }}>
              Role: {activeTenant?.role || 'member'}
            </span>
          </div>
          <h1 className="page-title">{activeTenant?.name || 'Workspace Dashboard'}</h1>
          <p className="page-subtitle">
            Signed in as {user?.email || 'member'} · Isolated multi-tenant vault overview.
          </p>
        </div>

        <Link to="/files" className="btn btn-secondary">
          <FolderOpen size={16} aria-hidden="true" />
          Open All Files
        </Link>
      </div>

      {loading && <LoadingSkeleton variant="cards" rows={4} />}

      {!loading && error && (
        <ErrorState title="Dashboard failed to load" message={error} onRetry={loadDashboard} />
      )}

      {!loading && !error && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* KPI Cards */}
          <div className="kpi-grid">
            <div className="glass-card" style={{ padding: '1.15rem 1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Stored Files</span>
                <FolderOpen size={16} style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
              </div>
              <div className="tabular" style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.35rem' }}>
                {usage?.fileCount ?? files.length}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Active logical documents
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.15rem 1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Retained Versions</span>
                <History size={16} style={{ color: 'var(--accent-violet)' }} aria-hidden="true" />
              </div>
              <div className="tabular" style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.35rem' }}>
                {usage?.versionCount ?? 0}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Max {systemConfig?.maxVersionsKept ?? 3} versions kept per file
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.15rem 1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Unique Storage Blobs</span>
                <Layers size={16} style={{ color: 'var(--accent-indigo)' }} aria-hidden="true" />
              </div>
              <div className="tabular" style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.35rem' }}>
                {usage?.uniqueBlobCount ?? 0}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                SHA-256 physical objects
              </div>
            </div>

            <div className="glass-card" style={{ padding: '1.15rem 1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                <span>Dedup Savings</span>
                <Sparkles size={16} style={{ color: 'var(--accent-emerald)' }} aria-hidden="true" />
              </div>
              <div className="tabular" style={{ fontSize: '1.75rem', fontWeight: 800, marginTop: '0.35rem', color: 'var(--accent-emerald)' }}>
                {formatBytes(usage?.dedupSavedBytes ?? 0)}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Saved by hash deduplication
              </div>
            </div>
          </div>

          {/* Quota + File Type Distribution */}
          <div className="split-grid">
            <div className="col-span-7">
              <QuotaMeter usage={usage} systemConfig={systemConfig} />
            </div>
            <div className="col-span-5">
              <FileTypeDistribution files={files} />
            </div>
          </div>

          {/* Quick Upload */}
          <section className="glass-card" style={{ padding: '1.35rem' }} aria-label="Quick upload">
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.85rem' }}>
              Quick Upload
            </h2>
            <UploadDropzone onUploaded={loadDashboard} compact />
          </section>

          {/* Recent Files & Recent Activity */}
          <div className="split-grid">
            <section className="glass-card col-span-7" style={{ padding: '1.35rem' }} aria-label="Recent files">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Recent Files</h2>
                <Link to="/files" className="btn btn-ghost btn-sm">
                  View all
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>

              {recentFiles.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                  <p style={{ fontWeight: 600 }}>No files uploaded yet</p>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Drop a PDF, PNG, JPG, or DOCX above to store your first workspace file.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {recentFiles.map((file) => {
                    const cat = normalizeFileCategory(file.extension || file.mimeType);
                    const canPreview = isPreviewableFile(file.extension, file.mimeType);
                    return (
                      <div
                        key={file.id}
                        className="glass-panel"
                        style={{
                          padding: '0.8rem 0.95rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          flexWrap: 'wrap'
                        }}
                      >
                        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{file.name}</span>
                            <span className={`badge ${getFileBadgeClass(cat)}`}>{cat}</span>
                            <span className="badge badge-cyan">v{file.currentVersionNumber || 1}</span>
                          </div>
                          <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                            {formatBytes(file.sizeBytes)} · Updated {formatRelativeTime(file.updatedAt)}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          {canPreview && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setPreviewFile(file)}
                              aria-label={`Preview ${file.name}`}
                            >
                              <Eye size={15} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleDownload(file)}
                            aria-label={`Download ${file.name}`}
                          >
                            <Download size={15} aria-hidden="true" />
                          </button>
                          <Link
                            to={`/files/${file.id}/versions`}
                            className="btn btn-ghost btn-sm"
                            aria-label={`Versions for ${file.name}`}
                          >
                            <History size={15} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="glass-card col-span-5" style={{ padding: '1.35rem' }} aria-label="Recent activity">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Recent Activity</h2>
                <Link to="/activity" className="btn btn-ghost btn-sm">
                  View logs
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>

              {recentActivity.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                  <div className="empty-state-icon">
                    <Activity size={20} aria-hidden="true" />
                  </div>
                  <p style={{ fontWeight: 600 }}>No audit activity yet</p>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Uploads, downloads, shares, and restores appear here automatically.
                  </p>
                </div>
              ) : (
                <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {recentActivity.map((item) => (
                    <li
                      key={item.id}
                      className="glass-panel"
                      style={{ padding: '0.75rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span className={`badge ${getActionBadgeClass(item.action)}`} style={{ textTransform: 'capitalize' }}>
                          {item.action}
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
                        {item.fileName || 'Workspace file'}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        by {item.actorEmail || 'system'}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      <FilePreviewModal
        file={previewFile}
        open={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        onDownload={handleDownload}
      />
    </AppShell>
  );
}
