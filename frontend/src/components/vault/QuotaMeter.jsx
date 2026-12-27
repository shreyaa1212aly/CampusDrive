import { Database, Sparkles } from 'lucide-react';
import { DEFAULT_SYSTEM_CONFIG, formatBytes, formatExactBytes } from '../common/formatters.js';

export default function QuotaMeter({ usage, systemConfig, compact = false }) {
  const quotaBytes = Number(usage?.quotaBytes ?? systemConfig?.quotaBytes ?? DEFAULT_SYSTEM_CONFIG.quotaBytes);
  const usedBytes = Number(usage?.usedBytes ?? 0);
  const remainingBytes = Math.max(0, Number(usage?.remainingBytes ?? quotaBytes - usedBytes));
  const dedupSavedBytes = Math.max(0, Number(usage?.dedupSavedBytes ?? 0));
  const rawPercent = quotaBytes > 0 ? (usedBytes / quotaBytes) * 100 : 0;
  const percentUsed = Math.min(100, Math.max(0, Number(usage?.percentUsed ?? rawPercent.toFixed(2))));

  const fillToneClass =
    percentUsed >= 92 ? 'danger' : percentUsed >= 75 ? 'warning' : '';

  return (
    <section className="glass-card" style={{ padding: compact ? '1.15rem' : '1.4rem' }} aria-label="Workspace storage quota">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          marginBottom: '0.9rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              display: 'grid',
              placeItems: 'center',
              background: 'var(--gradient-iridescent-soft)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: 'var(--accent-cyan)'
            }}
          >
            <Database size={18} aria-hidden="true" />
          </div>
          <div>
            <h2 style={{ fontSize: '1rem', fontWeight: 700 }}>Tenant Storage Quota</h2>
            <p className="tabular" style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
              {formatBytes(usedBytes)} of {formatBytes(quotaBytes)} used ({percentUsed.toFixed(1)}%)
            </p>
          </div>
        </div>

        <span
          className={`badge ${dedupSavedBytes > 0 ? 'badge-emerald' : 'badge-cyan'}`}
          title={`SHA-256 deduplication saved ${formatExactBytes(dedupSavedBytes)}`}
        >
          <Sparkles size={13} aria-hidden="true" />
          Dedup saved: {formatBytes(dedupSavedBytes)}
        </span>
      </div>

      <div
        className="quota-track"
        role="progressbar"
        aria-label="Storage quota used"
        aria-valuenow={Math.round(percentUsed)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`quota-fill ${fillToneClass}`}
          style={{ width: `${Math.max(percentUsed, usedBytes > 0 ? 2 : 0)}%` }}
        />
      </div>

      <div
        className="tabular"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.75rem',
          marginTop: '1rem',
          paddingTop: '0.9rem',
          borderTop: '1px solid var(--border-hairline)',
          fontSize: '0.8125rem'
        }}
      >
        <div>
          <div style={{ color: 'var(--text-muted)' }}>Used</div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{formatBytes(usedBytes)}</div>
          <div className="mono" style={{ color: 'var(--text-subtle)', fontSize: '0.74rem' }}>
            {formatExactBytes(usedBytes)}
          </div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)' }}>Remaining</div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--accent-cyan)' }}>
            {formatBytes(remainingBytes)}
          </div>
          <div className="mono" style={{ color: 'var(--text-subtle)', fontSize: '0.74rem' }}>
            {formatExactBytes(remainingBytes)}
          </div>
        </div>
        <div>
          <div style={{ color: 'var(--text-muted)' }}>Total Quota</div>
          <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{formatBytes(quotaBytes)}</div>
          <div className="mono" style={{ color: 'var(--text-subtle)', fontSize: '0.74rem' }}>
            {formatExactBytes(quotaBytes)}
          </div>
        </div>
      </div>
    </section>
  );
}
