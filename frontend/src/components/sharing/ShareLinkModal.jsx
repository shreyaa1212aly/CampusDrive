import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Clock, Copy, Link2, RefreshCw, X, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { API_BASE_URL } from '../../lib/apiClient.js';
import { createShareLink, formatCountdown } from '../../services/vaultApi.js';

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error('Clipboard copy failed.');
  }
}

export function ShareLinkModal({ file, open, onClose, onShared }) {
  const { token, activeTenantId, systemConfig } = useAuth();
  const { addToast } = useToast();

  const [shareResult, setShareResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [copiedTarget, setCopiedTarget] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const dialogRef = useRef(null);
  const copyTimerRef = useRef(null);
  const onSharedRef = useRef(onShared);
  const addToastRef = useRef(addToast);
  const titleId = useId();
  const pageUrlInputId = useId();
  const apiUrlInputId = useId();

  useEffect(() => {
    onSharedRef.current = onShared;
  }, [onShared]);

  useEffect(() => {
    addToastRef.current = addToast;
  }, [addToast]);

  const shareMinutes = systemConfig?.shareExpiryMinutes ?? 10;

  const generateLink = useCallback(
    async (isCancelled = () => false) => {
      if (!file?.id || !token || !activeTenantId) return;

      setLoading(true);
      setError(null);
      setShareResult(null);
      setCopiedTarget(null);

      try {
        const result = await createShareLink(token, activeTenantId, file.id);
        if (isCancelled()) return;
        setShareResult(result);
        setNowMs(Date.now());
        onSharedRef.current?.(result);
      } catch (err) {
        if (isCancelled()) return;
        const message = err?.message || 'Unable to create share link.';
        setError(message);
        addToastRef.current?.({
          type: 'error',
          title: 'Share link failed',
          message
        });
      } finally {
        if (!isCancelled()) {
          setLoading(false);
        }
      }
    },
    [file?.id, token, activeTenantId]
  );

  // Sync open prop with native <dialog>.showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  // Create share link whenever modal opens for a file
  useEffect(() => {
    if (!open || !file?.id || !token || !activeTenantId) {
      return undefined;
    }

    let cancelled = false;
    generateLink(() => cancelled);

    return () => {
      cancelled = true;
    };
  }, [open, file?.id, token, activeTenantId, generateLink]);

  // Live countdown ticker synced to expiresAt
  useEffect(() => {
    if (!open || !shareResult?.expiresAt) {
      return undefined;
    }

    const expiresAtMs = new Date(shareResult.expiresAt).getTime();
    if (Number.isNaN(expiresAtMs)) {
      return undefined;
    }

    setNowMs(Date.now());
    const interval = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= expiresAtMs) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [open, shareResult?.expiresAt]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const remainingMs = useMemo(() => {
    if (!shareResult?.expiresAt) return 0;
    const expiresAtMs = new Date(shareResult.expiresAt).getTime();
    if (Number.isNaN(expiresAtMs)) return 0;
    return Math.max(0, expiresAtMs - nowMs);
  }, [shareResult?.expiresAt, nowMs]);

  const isExpired = Boolean(shareResult?.expiresAt) && remainingMs <= 0;
  const countdownText = formatCountdown(remainingMs);

  const sharePageUrl = useMemo(() => {
    if (!shareResult?.token) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/share/${shareResult.token}`;
  }, [shareResult?.token]);

  const directDownloadUrl = useMemo(() => {
    if (!shareResult?.shareUrl) return '';
    if (shareResult.shareUrl.startsWith('http://') || shareResult.shareUrl.startsWith('https://')) {
      return shareResult.shareUrl;
    }
    return `${API_BASE_URL}${shareResult.shareUrl.startsWith('/') ? '' : '/'}${shareResult.shareUrl}`;
  }, [shareResult?.shareUrl]);

  const handleCopy = async (targetKey, value) => {
    if (!value || isExpired) return;
    try {
      await copyTextToClipboard(value);
      setCopiedTarget(targetKey);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedTarget(null);
      }, 2000);
    } catch {
      addToast({
        type: 'error',
        title: 'Copy failed',
        message: 'Could not copy the link to your clipboard.'
      });
    }
  };

  const handleCancel = (event) => {
    event.preventDefault();
    onClose?.();
  };

  return (
    <dialog
      ref={dialogRef}
      className="glass-dialog"
      aria-labelledby={titleId}
      onCancel={handleCancel}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.125rem', width: '100%', minWidth: 0 }}>
        <header
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '1rem'
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Link2 size={18} aria-hidden="true" />
              <h2 id={titleId} style={{ margin: 0, fontSize: '1.125rem' }}>
                Share Temporary Link
              </h2>
            </div>
            {file?.name && (
              <p
                style={{
                  margin: '0.25rem 0 0',
                  fontSize: '0.875rem',
                  opacity: 0.8,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
                title={file.name}
              >
                {file.name}
              </p>
            )}
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => onClose?.()}
            aria-label="Close share dialog"
            autoFocus
            style={{ padding: '0.375rem' }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {loading && (
          <div role="status" aria-label="Generating share link" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="skeleton" style={{ height: '2.5rem', borderRadius: '0.5rem' }} />
            <div className="skeleton" style={{ height: '2.5rem', borderRadius: '0.5rem' }} />
            <span className="sr-only">Generating {shareMinutes}-minute expiring link...</span>
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              padding: '0.875rem 1rem',
              borderRadius: '0.75rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => generateLink()}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && shareResult && (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                borderRadius: '0.75rem'
              }}
              className="glass-card"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Clock size={16} aria-hidden="true" />
                <span style={{ fontSize: '0.875rem' }}>
                  {isExpired ? 'Link status' : `Expires in (${shareMinutes} min max)`}
                </span>
              </div>

              {isExpired ? (
                <span className="badge badge-danger" role="status">
                  Expired (00:00)
                </span>
              ) : (
                <span
                  className="badge badge-accent"
                  role="timer"
                  aria-live="off"
                  style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
                >
                  {countdownText}
                </span>
              )}
            </div>

            {isExpired && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.75rem 1rem',
                  borderRadius: '0.75rem'
                }}
              >
                <span style={{ fontSize: '0.875rem' }}>
                  This share link has expired and can no longer be downloaded.
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => generateLink()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  New Link
                </button>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem', opacity: isExpired ? 0.55 : 1 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                <label htmlFor={pageUrlInputId} style={{ fontSize: '0.8125rem', fontWeight: 600 }}>
                  Share Page URL
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    id={pageUrlInputId}
                    type="text"
                    readOnly
                    value={sharePageUrl}
                    disabled={isExpired}
                    onFocus={(e) => e.target.select()}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isExpired || !sharePageUrl}
                    onClick={() => handleCopy('page', sharePageUrl)}
                    aria-label="Copy Share Page URL"
                  >
                    {copiedTarget === 'page' ? (
                      <>
                        <Check size={15} aria-hidden="true" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy size={15} aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                <label htmlFor={apiUrlInputId} style={{ fontSize: '0.8125rem', fontWeight: 600 }}>
                  Direct API Download URL
                </label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    id={apiUrlInputId}
                    type="text"
                    readOnly
                    value={directDownloadUrl}
                    disabled={isExpired}
                    onFocus={(e) => e.target.select()}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isExpired || !directDownloadUrl}
                    onClick={() => handleCopy('direct', directDownloadUrl)}
                    aria-label="Copy Direct API Download URL"
                  >
                    {copiedTarget === 'direct' ? (
                      <>
                        <Check size={15} aria-hidden="true" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy size={15} aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        <footer style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn btn-ghost" onClick={() => onClose?.()}>
            Close
          </button>
        </footer>
      </div>
    </dialog>
  );
}

export default ShareLinkModal;
