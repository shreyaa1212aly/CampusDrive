import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function ErrorState({
  title = 'Unable to load workspace data',
  message = 'An unexpected error occurred while contacting the CampusDrive API.',
  onRetry
}) {
  return (
    <div className="glass-card" style={{ padding: '2rem', textAlign: 'center' }} role="alert">
      <div
        style={{
          width: '52px',
          height: '52px',
          margin: '0 auto 1rem',
          borderRadius: '14px',
          display: 'grid',
          placeItems: 'center',
          background: 'rgba(244, 63, 94, 0.16)',
          border: '1px solid rgba(251, 113, 133, 0.4)',
          color: '#fda4af'
        }}
      >
        <AlertTriangle size={24} aria-hidden="true" />
      </div>
      <h2 style={{ fontSize: '1.125rem', fontWeight: 700, marginBottom: '0.45rem' }}>{title}</h2>
      <p style={{ color: 'var(--text-muted)', maxWidth: '46ch', margin: '0 auto 1.25rem' }}>{message}</p>
      {typeof onRetry === 'function' && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}
