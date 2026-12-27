import { useEffect, useId, useRef, useState } from 'react';
import { Download, ExternalLink, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { getPreviewUrl } from '../../services/vaultApi.js';
import { formatBytes, getExtension, getFileBadgeClass, normalizeFileCategory } from '../common/formatters.js';

export default function FilePreviewModal({ file, open, onClose, onDownload }) {
  const { token, activeTenantId } = useAuth();
  const dialogRef = useRef(null);
  const titleId = useId();

  const [loading, setLoading] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !file?.id || !token || !activeTenantId) {
      setPreviewData(null);
      setError('');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    setPreviewData(null);

    getPreviewUrl(token, activeTenantId, file.id)
      .then((res) => {
        if (!cancelled) {
          setPreviewData(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err?.message || 'Unable to generate inline preview for this file.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, file?.id, token, activeTenantId]);

  const ext = getExtension(file?.extension || file?.name || '');
  const isPdf = ext === 'pdf' || previewData?.mimeType === 'application/pdf';
  const category = normalizeFileCategory(file?.extension || file?.mimeType);

  return (
    <dialog
      ref={dialogRef}
      className="glass-dialog glass-dialog-wide"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
      }}
    >
      <div className="glass-dialog-header">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.55rem' }}>
            <h1
              id={titleId}
              style={{ fontSize: '1.1rem', fontWeight: 700, overflowWrap: 'anywhere' }}
            >
              {file?.name || 'File preview'}
            </h1>
            <span className={`badge ${getFileBadgeClass(category)}`}>{category}</span>
            {file?.currentVersionNumber && (
              <span className="badge badge-cyan">v{file.currentVersionNumber}</span>
            )}
          </div>
          {file?.sizeBytes !== undefined && (
            <p className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.825rem', marginTop: '0.25rem' }}>
              {formatBytes(file.sizeBytes)} · Short-lived signed preview URL
            </p>
          )}
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          aria-label="Close preview"
          autoFocus
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="glass-dialog-body">
        {loading && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }} aria-busy="true">
            <div className="skeleton" style={{ height: '380px', width: '100%' }} />
          </div>
        )}

        {!loading && error && (
          <div className="alert-banner alert-banner-error" role="alert">
            <div>
              <strong>Preview unavailable:</strong> {error}
            </div>
          </div>
        )}

        {!loading && !error && previewData?.previewUrl && (
          <div
            style={{
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              border: '1px solid var(--border-hairline)',
              background: '#050812'
            }}
          >
            {isPdf ? (
              <iframe
                title={`Inline PDF preview of ${file?.name || 'document'}`}
                src={previewData.previewUrl}
                style={{ width: '100%', height: 'min(54dvh, 560px)', border: 'none', display: 'block' }}
              />
            ) : (
              <div style={{ display: 'grid', placeItems: 'center', padding: '1rem', maxHeight: 'min(54dvh, 560px)', overflow: 'auto' }}>
                <img
                  src={previewData.previewUrl}
                  alt={file?.name || 'File preview'}
                  style={{ maxWidth: '100%', maxHeight: '48dvh', objectFit: 'contain', borderRadius: '8px' }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="glass-dialog-footer">
        {previewData?.previewUrl && (
          <a
            href={previewData.previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost"
          >
            <ExternalLink size={15} aria-hidden="true" />
            Open in new tab
          </a>
        )}
        {typeof onDownload === 'function' && file && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onDownload(file)}
          >
            <Download size={16} aria-hidden="true" />
            Download
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}
