export default function LoadingSkeleton({ variant = 'cards', rows = 4 }) {
  if (variant === 'table') {
    return (
      <div className="glass-panel" style={{ padding: '1rem' }} aria-busy="true" aria-label="Loading content">
        <div className="skeleton" style={{ height: '38px', marginBottom: '0.85rem' }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
          {Array.from({ length: rows }).map((_, index) => (
            <div key={index} className="skeleton" style={{ height: '48px' }} />
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div className="glass-card" style={{ padding: '1.5rem' }} aria-busy="true" aria-label="Loading details">
        <div className="skeleton" style={{ height: '24px', width: '42%', marginBottom: '0.75rem' }} />
        <div className="skeleton" style={{ height: '14px', width: '68%', marginBottom: '1.5rem' }} />
        <div className="skeleton" style={{ height: '160px', width: '100%' }} />
      </div>
    );
  }

  return (
    <div className="kpi-grid" aria-busy="true" aria-label="Loading metrics">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="glass-card" style={{ padding: '1.25rem' }}>
          <div className="skeleton" style={{ height: '14px', width: '45%', marginBottom: '0.8rem' }} />
          <div className="skeleton" style={{ height: '30px', width: '62%', marginBottom: '0.6rem' }} />
          <div className="skeleton" style={{ height: '12px', width: '80%' }} />
        </div>
      ))}
    </div>
  );
}
