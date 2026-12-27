import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  Eye,
  FolderOpen,
  History,
  Link2,
  Search,
  Trash2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { deleteFile, getDownloadUrl, listFiles } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import LoadingSkeleton from '../components/common/LoadingSkeleton.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import UploadDropzone from '../components/vault/UploadDropzone.jsx';
import FilePreviewModal from '../components/vault/FilePreviewModal.jsx';
import ShareLinkModal from '../components/sharing/ShareLinkModal.jsx';
import {
  formatBytes,
  formatDateTime,
  getFileBadgeClass,
  isPreviewableFile,
  normalizeFileCategory
} from '../components/common/formatters.js';

const TYPE_FILTERS = ['ALL', 'PDF', 'PNG', 'JPG', 'DOCX'];

export default function FilesPage() {
  const { token, activeTenantId, activeTenant } = useAuth();
  const { addToast } = useToast();
  const searchId = useId();
  const tableTitleId = useId();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [files, setFiles] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const [previewFile, setPreviewFile] = useState(null);
  const [shareFile, setShareFile] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadFiles = useCallback(async () => {
    if (!token || !activeTenantId) return;
    setLoading(true);
    setError('');

    try {
      const res = await listFiles(token, activeTenantId);
      setFiles(Array.isArray(res?.files) ? res.files : []);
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
    const handler = () => loadFiles();
    window.addEventListener('campusdrive:file-uploaded', handler);
    return () => window.removeEventListener('campusdrive:file-uploaded', handler);
  }, [loadFiles]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return files.filter((file) => {
      const category = normalizeFileCategory(file.extension || file.mimeType);
      if (typeFilter !== 'ALL' && category !== typeFilter) return false;
      if (q) {
        const hay = `${file.name || ''} ${file.uploadedByEmail || ''} ${file.sha256Hash || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [files, searchQuery, typeFilter]);

  async function handleDownload(file) {
    try {
      const res = await getDownloadUrl(token, activeTenantId, file.id);
      if (res?.downloadUrl) {
        window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
      }
      addToast({ type: 'success', title: 'Download started', message: `${file.name} signed URL opened.` });
    } catch (err) {
      addToast({ type: 'error', title: 'Download failed', message: err?.message || 'Unable to download file.' });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);

    try {
      const res = await deleteFile(token, activeTenantId, deleteTarget.id);
      const freed = Number(res?.freedBytes ?? 0);
      addToast({
        type: 'success',
        title: 'File deleted',
        message: `${deleteTarget.name} deleted${freed > 0 ? ` — reclaimed ${formatBytes(freed)} storage` : ''}.`
      });
      setDeleteTarget(null);
      await loadFiles();
    } catch (err) {
      addToast({ type: 'error', title: 'Delete failed', message: err?.message || 'Unable to delete file.' });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppShell onFileUploaded={loadFiles}>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Files</h1>
          <p className="page-subtitle">
            Manage documents in <strong>{activeTenant?.name || 'your workspace'}</strong>. Uploading a matching filename creates a new version automatically.
          </p>
        </div>
        <span className="badge badge-cyan tabular">
          {files.length} {files.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <section className="glass-card" style={{ padding: '1.35rem' }} aria-label="Upload files">
          <UploadDropzone onUploaded={loadFiles} compact />
        </section>

        {/* Search & Filter */}
        <section
          role="search"
          aria-label="Search and filter files"
          className="glass-card"
          style={{ padding: '1rem 1.2rem' }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.85rem'
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '420px' }}>
              <label htmlFor={searchId} className="visually-hidden">
                Search workspace files
              </label>
              <Search
                size={16}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  insetInlineStart: '0.85rem',
                  insetBlockStart: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none'
                }}
              />
              <input
                id={searchId}
                type="search"
                className="input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by file name, uploader, or SHA-256…"
                style={{ paddingInlineStart: '2.4rem' }}
              />
            </div>

            <div className="filter-tabs" role="group" aria-label="Filter files by type">
              {TYPE_FILTERS.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`filter-tab ${typeFilter === type ? 'active' : ''}`}
                  aria-pressed={typeFilter === type}
                  onClick={() => setTypeFilter(type)}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>
        </section>

        {loading && <LoadingSkeleton variant="table" rows={5} />}

        {!loading && error && (
          <ErrorState title="Could not load files" message={error} onRetry={loadFiles} />
        )}

        {!loading && !error && filteredFiles.length === 0 && (
          <div className="empty-state">
            <div className="empty-state-icon">
              <FolderOpen size={24} aria-hidden="true" />
            </div>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
              {files.length === 0 ? 'This workspace vault is empty' : 'No matching files found'}
            </h2>
            <p style={{ color: 'var(--text-muted)', maxWidth: '44ch', fontSize: '0.9rem' }}>
              {files.length === 0
                ? 'Upload a PDF, PNG, JPG, or DOCX file above to begin collaborating.'
                : 'Adjust your search query or clear the type filter to view all files.'}
            </p>
            {files.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setTypeFilter('ALL');
                }}
              >
                Reset filters
              </button>
            )}
          </div>
        )}

        {!loading && !error && filteredFiles.length > 0 && (
          <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={tableTitleId}>
            <table className="data-table">
              <caption id={tableTitleId} className="visually-hidden">
                Workspace files table
              </caption>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Type</th>
                  <th>Version</th>
                  <th>Size</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredFiles.map((file) => {
                  const category = normalizeFileCategory(file.extension || file.mimeType);
                  const canPreview = isPreviewableFile(file.extension, file.mimeType);
                  return (
                    <tr key={file.id}>
                      <td>
                        <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{file.name}</div>
                        <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                          {file.sha256Hash ? `sha256:${file.sha256Hash.slice(0, 12)}` : '—'}
                          {file.uploadedByEmail ? ` · ${file.uploadedByEmail}` : ''}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${getFileBadgeClass(category)}`}>{category}</span>
                      </td>
                      <td>
                        <Link
                          to={`/files/${file.id}/versions`}
                          className="badge badge-cyan"
                          title="Inspect version history"
                        >
                          v{file.currentVersionNumber || 1}
                          {file.versionCount ? ` (${file.versionCount} kept)` : ''}
                        </Link>
                      </td>
                      <td className="tabular">{formatBytes(file.sizeBytes)}</td>
                      <td className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.825rem' }}>
                        {formatDateTime(file.updatedAt)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {canPreview && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setPreviewFile(file)}
                              title="Inline preview"
                              aria-label={`Preview ${file.name}`}
                            >
                              <Eye size={15} aria-hidden="true" />
                              Preview
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleDownload(file)}
                            title="Download signed file"
                            aria-label={`Download ${file.name}`}
                          >
                            <Download size={15} aria-hidden="true" />
                            Download
                          </button>
                          <Link
                            to={`/files/${file.id}/versions`}
                            className="btn btn-ghost btn-sm"
                            title="Version history"
                            aria-label={`Version history for ${file.name}`}
                          >
                            <History size={15} aria-hidden="true" />
                            Versions
                          </Link>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setShareFile(file)}
                            title="Generate 10-minute share link"
                            aria-label={`Share ${file.name}`}
                          >
                            <Link2 size={15} aria-hidden="true" />
                            Share
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setDeleteTarget(file)}
                            title="Delete file"
                            aria-label={`Delete ${file.name}`}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FilePreviewModal
        file={previewFile}
        open={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        onDownload={handleDownload}
      />

      <ShareLinkModal
        file={shareFile}
        open={Boolean(shareFile)}
        onClose={() => setShareFile(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name || 'file'}"?`}
        description="This permanently removes the file and all retained versions from this workspace. Unreferenced storage blobs are deleted immediately and your 15 MB quota is reclaimed."
        confirmLabel="Delete File"
        cancelLabel="Cancel"
        tone="danger"
        loading={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
