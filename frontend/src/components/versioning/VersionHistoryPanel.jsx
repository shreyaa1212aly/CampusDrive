import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { History, RotateCcw, ShieldCheck, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatBytes, listVersions, restoreVersion } from '../../services/vaultApi.js';

function formatTimestamp(isoString) {
  if (!isoString) return 'Unknown date';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

export function VersionHistoryPanel({ fileId, fileName, onRestored }) {
  const { token, activeTenantId, systemConfig } = useAuth();
  const { addToast } = useToast();

  const [versions, setVersions] = useState([]);
  const [resolvedFileName, setResolvedFileName] = useState(fileName || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState(null);

  const dialogRef = useRef(null);
  const confirmTitleId = useId();
  const confirmDescId = useId();

  const maxVersionsKept = systemConfig?.maxVersionsKept ?? 3;
  const displayFileName = resolvedFileName || fileName || 'this file';

  const fetchVersions = useCallback(async () => {
    if (!fileId || !token || !activeTenantId) {
      setVersions([]);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await listVersions(token, activeTenantId, fileId);
      const list = Array.isArray(data?.versions) ? data.versions : [];
      setVersions(list.slice(0, maxVersionsKept));
      if (data?.file?.name) {
        setResolvedFileName(data.file.name);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load version history.');
    } finally {
      setLoading(false);
    }
  }, [fileId, token, activeTenantId, maxVersionsKept]);

  useEffect(() => {
    setResolvedFileName(fileName || '');
  }, [fileName, fileId]);

  useEffect(() => {
    fetchVersions();
  }, [fetchVersions]);

  const openConfirmDialog = (version) => {
    setRestoreError(null);
    setConfirmTarget(version);
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
  };

  const closeConfirmDialog = () => {
    if (restoring) return;
    const dialog = dialogRef.current;
    if (dialog?.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
    setConfirmTarget(null);
    setRestoreError(null);
  };

  const handleDialogCancel = (event) => {
    if (restoring) {
      event.preventDefault();
      return;
    }
    setConfirmTarget(null);
    setRestoreError(null);
  };

  const handleConfirmRestore = async () => {
    if (!confirmTarget || !token || !activeTenantId || !fileId) return;

    setRestoring(true);
    setRestoreError(null);

    try {
      const result = await restoreVersion(token, activeTenantId, fileId, confirmTarget.id);
      const newNum = result?.restoredVersion?.versionNumber;

      addToast({
        type: 'success',
        title: 'Version restored',
        message: newNum
          ? `Restored ${displayFileName} from v${confirmTarget.versionNumber} as v${newNum}.`
          : `Restored ${displayFileName} from v${confirmTarget.versionNumber}.`
      });

      const dialog = dialogRef.current;
      if (dialog?.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
      setConfirmTarget(null);

      await fetchVersions();
      onRestored?.(result);
    } catch (err) {
      const message = err?.message || 'Unable to restore version.';
      setRestoreError(message);
      addToast({
        type: 'error',
        title: 'Version restore failed',
        message
      });
    } finally {
      setRestoring(false);
    }
  };

  if (!fileId) {
    return (
      <section className="glass-card" aria-label="Version history" style={{ padding: '1.25rem' }}>
        <p style={{ margin: 0, opacity: 0.75 }}>Select a file to inspect its version history.</p>
      </section>
    );
  }

  return (
    <section
      className="glass-card"
      aria-label="Version history"
      style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <History size={18} aria-hidden="true" />
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Version History</h3>
        </div>
        <span className="badge">Retains last {maxVersionsKept} versions</span>
      </header>

      {loading && (
        <div
          role="status"
          aria-label="Loading versions"
          style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="skeleton"
              style={{ height: '4.25rem', borderRadius: '0.75rem' }}
            />
          ))}
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.75rem 1rem',
            borderRadius: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button type="button" className="btn btn-secondary" onClick={fetchVersions}>
            Retry
          </button>
        </div>
      )}

      {!loading && !error && versions.length === 0 && (
        <p style={{ margin: 0, opacity: 0.75 }}>No versions found for this file.</p>
      )}

      {!loading && !error && versions.length > 0 && (
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem'
          }}
        >
          {versions.map((version) => {
            const shortHash = version.sha256Hash ? version.sha256Hash.slice(0, 12) : '—';
            return (
              <li
                key={version.id}
                className="glass-card"
                style={{
                  padding: '0.875rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap'
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.9375rem' }}>v{version.versionNumber}</strong>
                    {version.isCurrent && (
                      <span className="badge badge-success">
                        <ShieldCheck size={12} aria-hidden="true" />
                        Current
                      </span>
                    )}
                    {version.restoredFromVersion !== null && version.restoredFromVersion !== undefined && (
                      <span className="badge">Restored from v{version.restoredFromVersion}</span>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      flexWrap: 'wrap',
                      fontSize: '0.8125rem',
                      opacity: 0.85
                    }}
                  >
                    <span>{formatBytes(version.sizeBytes)}</span>
                    <code title={version.sha256Hash || undefined} aria-label={`SHA-256 ${shortHash}`}>
                      sha256:{shortHash}
                    </code>
                    <span>{version.uploadedByEmail || 'Unknown uploader'}</span>
                    <time dateTime={version.createdAt}>{formatTimestamp(version.createdAt)}</time>
                  </div>
                </div>

                {!version.isCurrent && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => openConfirmDialog(version)}
                    aria-label={`Restore version v${version.versionNumber}`}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    Restore
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <dialog
        ref={dialogRef}
        className="glass-dialog"
        aria-labelledby={confirmTitleId}
        aria-describedby={confirmDescId}
        onCancel={handleDialogCancel}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: '28rem' }}>
          <h2 id={confirmTitleId} style={{ margin: 0, fontSize: '1.125rem' }}>
            {confirmTarget ? `Restore v${confirmTarget.versionNumber}?` : 'Restore version?'}
          </h2>
          <p id={confirmDescId} style={{ margin: 0, fontSize: '0.875rem', opacity: 0.9 }}>
            {confirmTarget
              ? `This will create a new active version of "${displayFileName}" using the contents of v${confirmTarget.versionNumber} (${formatBytes(confirmTarget.sizeBytes)}). Only the latest ${maxVersionsKept} versions are retained.`
              : ''}
          </p>

          {restoreError && (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem' }}>
              <AlertCircle size={16} aria-hidden="true" />
              <span>{restoreError}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.625rem' }}>
            <button
              type="button"
              className="btn btn-ghost"
              autoFocus
              disabled={restoring}
              onClick={closeConfirmDialog}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={restoring || !confirmTarget}
              onClick={handleConfirmRestore}
            >
              <RotateCcw size={15} aria-hidden="true" />
              {restoring ? 'Restoring...' : 'Confirm Restore'}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}

export default VersionHistoryPanel;
