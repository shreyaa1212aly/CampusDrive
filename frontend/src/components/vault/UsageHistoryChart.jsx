import { useId } from 'react';
import { Activity } from 'lucide-react';
import { DEFAULT_SYSTEM_CONFIG, formatBytes, formatDateTime } from '../common/formatters.js';

export default function UsageHistoryChart({ usageHistory = [], quotaBytes = DEFAULT_SYSTEM_CONFIG.quotaBytes }) {
  const gradientId = useId();
  const lineGradientId = useId();
  const snapshots = Array.isArray(usageHistory) ? usageHistory : [];
  const safeQuota = Math.max(1, Number(quotaBytes) || DEFAULT_SYSTEM_CONFIG.quotaBytes);

  if (snapshots.length === 0) {
    return (
      <figure className="glass-card" style={{ padding: '1.4rem' }}>
        <figcaption style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.75rem' }}>
          Storage Usage Over Time
        </figcaption>
        <div className="empty-state" style={{ padding: '2rem 1rem' }}>
          <div className="empty-state-icon">
            <Activity size={22} aria-hidden="true" />
          </div>
          <p style={{ fontWeight: 600 }}>No usage snapshots yet</p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', maxWidth: '40ch' }}>
            Upload or restore files in this workspace to start recording storage quota snapshots.
          </p>
        </div>
      </figure>
    );
  }

  if (snapshots.length === 1) {
    const snap = snapshots[0];
    return (
      <figure className="glass-card" style={{ padding: '1.4rem' }}>
        <figcaption style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.35rem' }}>
          Storage Usage Over Time
        </figcaption>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1rem' }}>
          One snapshot recorded so far. At least two snapshots are needed to plot a trend line.
        </p>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Recorded storage snapshot">
          <table className="data-table">
            <thead>
              <tr>
                <th>Recorded At</th>
                <th>Storage Used</th>
                <th>Files</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{formatDateTime(snap.recordedAt)}</td>
                <td className="tabular">{formatBytes(snap.usedBytes)}</td>
                <td className="tabular">{snap.fileCount}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </figure>
    );
  }

  const width = 640;
  const height = 220;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const maxDataBytes = Math.max(...snapshots.map((s) => Number(s.usedBytes || 0)), 1);
  const yCeiling = Math.max(safeQuota, maxDataBytes);

  const points = snapshots.map((snap, index) => {
    const x =
      snapshots.length === 1
        ? padLeft
        : padLeft + (index / (snapshots.length - 1)) * plotWidth;
    const ratio = Math.min(1, Math.max(0, Number(snap.usedBytes || 0) / yCeiling));
    const y = padTop + (1 - ratio) * plotHeight;
    return { ...snap, x, y };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotHeight).toFixed(1)} Z`;

  const yTicks = [0, 0.5, 1];
  const latest = snapshots[snapshots.length - 1];

  return (
    <figure className="glass-card" style={{ padding: '1.4rem' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '0.5rem',
          marginBottom: '0.9rem'
        }}
      >
        <figcaption style={{ fontWeight: 700, fontSize: '1rem' }}>
          Storage Usage Over Time
        </figcaption>
        <span className="tabular" style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
          {snapshots.length} snapshots · Latest: {formatBytes(latest.usedBytes)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        role="img"
        aria-label={`Line chart showing workspace storage usage across ${snapshots.length} snapshots, currently at ${formatBytes(latest.usedBytes)} of ${formatBytes(safeQuota)}.`}
        style={{ overflow: 'visible' }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
            <stop offset="55%" stopColor="#6366f1" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id={lineGradientId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="50%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
        </defs>

        {yTicks.map((fraction) => {
          const y = padTop + (1 - fraction) * plotHeight;
          const labelValue = formatBytes(yCeiling * fraction);
          return (
            <g key={fraction}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="rgba(148, 163, 184, 0.16)"
                strokeDasharray={fraction === 0 ? undefined : '4 4'}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="#94a3b8"
                fontSize="11"
                fontFamily="var(--font-mono)"
              >
                {labelValue}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${lineGradientId})`}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((pt, idx) => (
          <circle
            key={`${pt.recordedAt}-${idx}`}
            cx={pt.x}
            cy={pt.y}
            r={idx === points.length - 1 ? 5 : 3.5}
            fill={idx === points.length - 1 ? '#38bdf8' : '#6366f1'}
            stroke="#060913"
            strokeWidth="2"
          >
            <title>
              {`${formatDateTime(pt.recordedAt)}: ${formatBytes(pt.usedBytes)} (${pt.fileCount} files)`}
            </title>
          </circle>
        ))}

        <text x={padLeft} y={height - 8} fill="#94a3b8" fontSize="11">
          {formatDateTime(snapshots[0].recordedAt)}
        </text>
        <text x={width - padRight} y={height - 8} textAnchor="end" fill="#94a3b8" fontSize="11">
          {formatDateTime(latest.recordedAt)}
        </text>
      </svg>
    </figure>
  );
}
