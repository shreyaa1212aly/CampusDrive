import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, Clock, Download, FileText, HardDrive, ShieldAlert } from 'lucide-react';
import { formatBytes, formatCountdown, getPublicDownloadUrl, getShareMeta } from '../services/vaultApi.js';

function formatMimeBadge(mimeType) {
  if (!mimeType) return 'FILE';
  const normalized = mimeType.toLowerCase();
  if (normalized === 'application/pdf') return 'PDF';
  if (normalized === 'image/png') return 'PNG';
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'JPG';
  if (normalized === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return 'DOCX';
  }
  const slashIdx = normalized.indexOf('/');
  return slashIdx >= 0 ? normalized.slice(slashIdx + 1).toUpperCase() : normalized.toUpperCase();
}

function classifyShareError(err) {
  const status = err?.status;
  const code = err?.code;

  if (status === 410 || code === 'SHARE_EXPIRED' || code === 'SHARE_VERSION_UNAVAILABLE') {
    return {
      kind: 'expired',
      title: 'This share link has expired',
      detail:
        code === 'SHARE_VERSION_UNAVAILABLE'
          ? err.message
          : 'Temporary CampusDrive share links expire automatically after 10 minutes.'
    };
  }

  if (status === 404 || code === 'SHARE_NOT_FOUND') {
    return {
      kind: 'not_found',
      title: 'Share link not found',
      detail: 'Verify that the URL is complete or request a fresh share link from the file owner.'
    };
  }

  return {
    kind: 'error',
    title: 'Unable to load shared file',
    detail: err?.message || 'An unexpected error occurred while checking this share link.'
  };
}

export function SharePublicPage() {
  const { token } = useParams();

  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState(null);
  const [errorInfo, setErrorInfo] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadShareMeta = useCallback(async () => {
    if (!token) {
      setMeta(null);
      setErrorInfo({
        kind: 'not_found',
        title: 'Share link not found',
        detail: 'No share token was provided in the URL.'
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorInfo(null);

    try {
      const data = await getShareMeta(token);
      setMeta(data);
      setNowMs(Date.now());
    } catch (err) {
      setMeta(null);
      setErrorInfo(classifyShareError(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadShareMeta();
  }, [loadShareMeta]);

  useEffect(() => {
    if (!meta?.expiresAt) {
      return undefined;
    }

    const expiresAtMs = new Date(meta.expiresAt).getTime();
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
  }, [meta?.expiresAt]);

  const remainingMs = useMemo(() => {
    if (!meta?.expiresAt) return 0;
    const expiresAtMs = new Date(meta.expiresAt).getTime();
    if (Number.isNaN(expiresAtMs)) return 0;
    return Math.max(0, expiresAtMs - nowMs);
  }, [meta?.expiresAt, nowMs]);

  const isCountdownExpired = Boolean(meta?.expiresAt) && remainingMs <= 0;
  const countdownText = formatCountdown(remainingMs);
  const downloadUrl = token ? getPublicDownloadUrl(token) : '';

  const effectiveError = isCountdownExpired
    ? {
        kind: 'expired',
        title: 'This share link has expired',
        detail: 'The 10-minute access window for this file has ended.'
      }
    : errorInfo;

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '1.5rem'
      }}
    >
      <section
        className="glass-card"
        aria-label="Shared file download"
        style={{
          width: '100%',
          maxWidth: '30rem',
          padding: '2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.5rem'
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <HardDrive size={22} aria-hidden="true" />
            <div>
              <span style={{ fontWeight: 700, fontSize: '1.125rem', display: 'block' }}>
                CampusDrive
              </span>
              <span style={{ fontSize: '0.75rem', opacity: 0.75 }}>
                Temporary Public File Share
              </span>
            </div>
          </div>
          <span className="badge">10-Min Link</span>
        </header>

        {loading && (
          <div
            role="status"
            aria-label="Loading shared file details"
            style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}
          >
            <div className="skeleton" style={{ height: '1.75rem', width: '75%' }} />
            <div className="skeleton" style={{ height: '1.25rem', width: '50%' }} />
            <div className="skeleton" style={{ height: '2.75rem', width: '100%' }} />
            <span className="sr-only">Loading shared file metadata...</span>
          </div>
        )}

        {!loading && effectiveError && (
          <div
            role="alert"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: '0.75rem',
              padding: '1rem',
              borderRadius: '0.75rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              {effectiveError.kind === 'expired' ? (
                <Clock size={20} aria-hidden="true" />
              ) : effectiveError.kind === 'not_found' ? (
                <ShieldAlert size={20} aria-hidden="true" />
              ) : (
                <AlertCircle size={20} aria-hidden="true" />
              )}
              <h1 style={{ margin: 0, fontSize: '1.125rem' }}>{effectiveError.title}</h1>
            </div>
            <p style={{ margin: 0, fontSize: '0.875rem', opacity: 0.85 }}>{effectiveError.detail}</p>
            {effectiveError.kind === 'error' && (
              <button type="button" className="btn btn-secondary" onClick={loadShareMeta}>
                Try Again
              </button>
            )}
          </div>
        )}

        {!loading && !effectiveError && meta && (
          <>
            <div
              className="glass-card"
              style={{
                padding: '1.125rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.625rem' }}>
                <FileText size={20} aria-hidden="true" style={{ flexShrink: 0, marginTop: '0.125rem' }} />
                <h1
                  style={{
                    margin: 0,
                    fontSize: '1.125rem',
                    lineHeight: 1.35,
                    wordBreak: 'break-word'
                  }}
                >
                  {meta.fileName}
                </h1>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="badge" title={meta.mimeType || undefined}>
                  {formatMimeBadge(meta.mimeType)}
                </span>
                <span className="badge">{formatBytes(meta.sizeBytes)}</span>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem' }}>
                <Clock size={16} aria-hidden="true" />
                <span>Link expires in</span>
              </div>
              <span
                className="badge badge-accent"
                role="timer"
                aria-live="off"
                style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}
              >
                {countdownText}
              </span>
            </div>

            <a
              href={downloadUrl}
              className="btn btn-primary"
              download={meta.fileName || undefined}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                textDecoration: 'none',
                width: '100%'
              }}
            >
              <Download size={18} aria-hidden="true" />
              Download File
            </a>
          </>
        )}
      </section>
    </main>
  );
}

export default SharePublicPage;
