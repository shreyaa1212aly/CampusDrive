import { FileImage, FileSpreadsheet, FileText } from 'lucide-react';
import { formatBytes, normalizeFileCategory } from '../common/formatters.js';

const TYPE_META = [
  { key: 'PDF', label: 'PDF', color: '#fb7185', badgeClass: 'badge-rose', icon: FileText },
  { key: 'PNG', label: 'PNG', color: '#38bdf8', badgeClass: 'badge-cyan', icon: FileImage },
  { key: 'JPG', label: 'JPG', color: '#a855f7', badgeClass: 'badge-violet', icon: FileImage },
  { key: 'DOCX', label: 'DOCX', color: '#34d399', badgeClass: 'badge-emerald', icon: FileSpreadsheet }
];

export default function FileTypeDistribution({ files = [] }) {
  const safeFiles = Array.isArray(files) ? files : [];

  const totalsByType = {
    PDF: { count: 0, bytes: 0 },
    PNG: { count: 0, bytes: 0 },
    JPG: { count: 0, bytes: 0 },
    DOCX: { count: 0, bytes: 0 }
  };

  for (const file of safeFiles) {
    const category = normalizeFileCategory(file.extension || file.mimeType);
    if (totalsByType[category]) {
      totalsByType[category].count += 1;
      totalsByType[category].bytes += Number(file.sizeBytes ?? 0);
    }
  }

  const totalBytes = Object.values(totalsByType).reduce((sum, item) => sum + item.bytes, 0);

  return (
    <section className="glass-card" style={{ padding: '1.4rem' }} aria-label="File type distribution">
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '0.75rem',
          marginBottom: '1rem'
        }}
      >
        <h2 style={{ fontSize: '1rem', fontWeight: 700 }}>File Type Distribution</h2>
        <span className="tabular" style={{ fontSize: '0.8125rem', color: 'var(--text-muted)' }}>
          {safeFiles.length} total {safeFiles.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          height: '10px',
          width: '100%',
          borderRadius: 'var(--radius-pill)',
          overflow: 'hidden',
          background: 'rgba(15, 23, 42, 0.9)',
          border: '1px solid var(--border-hairline)',
          marginBottom: '1.1rem'
        }}
        aria-hidden="true"
      >
        {TYPE_META.map((item) => {
          const entry = totalsByType[item.key];
          const pct = totalBytes > 0 ? (entry.bytes / totalBytes) * 100 : 0;
          if (pct <= 0) return null;
          return (
            <div
              key={item.key}
              style={{
                width: `${pct}%`,
                backgroundColor: item.color,
                transition: 'width 350ms ease'
              }}
              title={`${item.label}: ${formatBytes(entry.bytes)} (${pct.toFixed(1)}%)`}
            />
          );
        })}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
          gap: '0.75rem'
        }}
      >
        {TYPE_META.map((item) => {
          const Icon = item.icon;
          const entry = totalsByType[item.key];
          const pct = totalBytes > 0 ? Math.round((entry.bytes / totalBytes) * 100) : 0;
          return (
            <div
              key={item.key}
              className="glass-panel"
              style={{ padding: '0.85rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                <span className={`badge ${item.badgeClass}`}>
                  <Icon size={12} aria-hidden="true" />
                  {item.label}
                </span>
                <span className="tabular" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {pct}%
                </span>
              </div>
              <div className="tabular" style={{ fontWeight: 700, fontSize: '1.05rem', marginTop: '0.2rem' }}>
                {entry.count} {entry.count === 1 ? 'file' : 'files'}
              </div>
              <div className="tabular" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {formatBytes(entry.bytes)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
