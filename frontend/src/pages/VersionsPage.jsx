import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FolderOpen, History } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { listFiles } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import LoadingSkeleton from '../components/common/LoadingSkeleton.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import VersionHistoryPanel from '../components/versioning/VersionHistoryPanel.jsx';
import { formatBytes } from '../components/common/formatters.js';

export default function VersionsPage() {
  const { fileId: routeFileId } = useParams();
  const navigate = useNavigate();
  const { token, activeTenantId, systemConfig } = useAuth();
  const selectId = useId();
  const routeFileIdRef = useRef(routeFileId);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [files, setFiles] = useState([]);
  const [selectedFileId, setSelectedFileId] = useState(routeFileId || '');

  useEffect(() => {
    routeFileIdRef.current = routeFileId;
  }, [routeFileId]);

  const loadFiles = useCallback(async () => {
    if (!token || !activeTenantId) return;
    setLoading(true);
    setError('');

    try {
      const res = await listFiles(token, activeTenantId);
      const list = Array.isArray(res?.files) ? res.files : [];
      setFiles(list);

      const currentRouteFileId = routeFileIdRef.current;
      setSelectedFileId((prev) => {
        if (currentRouteFileId && list.some((f) => f.id === currentRouteFileId)) {
          return currentRouteFileId;
        }
        if (prev && list.some((f) => f.id === prev)) {
          return prev;
        }
        return list.length > 0 ? list[0].id : '';
      });
    } catch (err) {
      setError(err?.message || 'Unable to load workspace files.');
    } finally {
      setLoading(false);
    }
  }, [token, activeTenantId]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    setSelectedFileId(routeFileId || '');
  }, [routeFileId, activeTenantId]);

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) ?? null,
    [files, selectedFileId]
  );

  function handleSelectChange(nextId) {
    setSelectedFileId(nextId);
    if (nextId) {
      navigate(`/files/${nextId}/versions`, { replace: true });
    }
  }

  return (
    <AppShell onFileUploaded={loadFiles}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Version History</h1>
          <p className="page-subtitle">
            Inspect SHA-256 checksums and restore any of the latest{' '}
            {systemConfig?.maxVersionsKept ?? 3} retained file versions.
          </p>
        </div>
        <Link to="/files" className="btn btn-secondary btn-sm">
          <FolderOpen size={15} aria-hidden="true" />
          Back to Files
        </Link>
      </div>

      {loading && <LoadingSkeleton variant="detail" />}

      {!loading && error && (
        <ErrorState title="Could not load version history" message={error} onRetry={loadFiles} />
      )}

      {!loading && !error && files.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">
            <History size={24} aria-hidden="true" />
          </div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>No files available</h2>
          <p style={{ color: 'var(--text-muted)', maxWidth: '42ch', fontSize: '0.9rem' }}>
            Upload files to your workspace first. Uploading a file with the same name creates tracked versions automatically.
          </p>
          <Link to="/files" className="btn btn-primary btn-sm">
            Upload Files
          </Link>
        </div>
      )}

      {!loading && !error && files.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-card" style={{ padding: '1.15rem 1.35rem' }}>
            <div className="form-field" style={{ maxWidth: '520px' }}>
              <label htmlFor={selectId} className="label">
                Select workspace file
              </label>
              <select
                id={selectId}
                className="input"
                value={selectedFileId}
                onChange={(e) => handleSelectChange(e.target.value)}
              >
                {files.map((file) => (
                  <option key={file.id} value={file.id}>
                    {file.name} — v{file.currentVersionNumber || 1} ({formatBytes(file.sizeBytes)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <VersionHistoryPanel
            fileId={selectedFileId}
            fileName={selectedFile?.name}
            onRestored={loadFiles}
          />
        </div>
      )}
    </AppShell>
  );
}
