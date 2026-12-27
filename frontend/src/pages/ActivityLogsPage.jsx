import { useCallback, useEffect, useId, useState } from 'react';
import { Activity } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getTenantActivity } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import LoadingSkeleton from '../components/common/LoadingSkeleton.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import { formatBytes, formatDateTime, formatRelativeTime } from '../components/common/formatters.js';

const ACTION_TABS = ['all', 'upload', 'download', 'share', 'restore', 'delete'];

function getActionBadge(action) {
  switch (action) {
    case 'upload':
      return 'badge-cyan';
    case 'download':
      return 'badge-emerald';
    case 'share':
      return 'badge-violet';
    case 'restore':
      return 'badge-amber';
    case 'delete':
      return 'badge-rose';
    default:
      return '';
  }
}

function renderMetadataBadges(meta = {}) {
  if (!meta || typeof meta !== 'object') return null;
  const chips = [];

  if (meta.versionNumber !== undefined) {
    chips.push(
      <span key="ver" className="badge badge-cyan">
        v{meta.versionNumber}
      </span>
    );
  }
  if (meta.newVersionNumber !== undefined) {
    chips.push(
      <span key="newVer" className="badge badge-cyan">
        v{meta.newVersionNumber}
      </span>
    );
  }
  if (meta.restoredFromVersion !== undefined) {
    chips.push(
      <span key="restoredFrom" className="badge badge-amber">
        from v{meta.restoredFromVersion}
      </span>
    );
  }
  if (meta.deduplicated) {
    chips.push(
      <span key="dedup" className="badge badge-emerald">
        Deduplicated
      </span>
    );
  }
  if (meta.sizeBytes !== undefined) {
    chips.push(
      <span key="size" className="badge tabular">
        {formatBytes(meta.sizeBytes)}
      </span>
    );
  }
  if (meta.freedBytes !== undefined) {
    chips.push(
      <span key="freed" className="badge badge-emerald tabular">
        Freed {formatBytes(meta.freedBytes)}
      </span>
    );
  }

  return chips.length > 0 ? (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>{chips}</div>
  ) : (
    <span style={{ color: 'var(--text-subtle)' }}>—</span>
  );
}

export default function ActivityLogsPage() {
  const { token, activeTenantId, activeTenant } = useAuth();
  const tableCaptionId = useId();

  const [actionFilter, setActionFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activities, setActivities] = useState([]);

  const loadActivity = useCallback(async () => {
    if (!token || !activeTenantId) return;
    setLoading(true);
    setError('');

    try {
      const res = await getTenantActivity(token, activeTenantId, {
        action: actionFilter === 'all' ? undefined : actionFilter,
        limit: 100
      });
      setActivities(Array.isArray(res?.activities) ? res.activities : []);
    } catch (err) {
      setError(err?.message || 'Unable to load workspace activity logs.');
    } finally {
      setLoading(false);
    }
  }, [token, activeTenantId, actionFilter]);

  useEffect(() => {
    loadActivity();
  }, [loadActivity]);

  return (
    <AppShell onFileUploaded={loadActivity}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Activity Logs</h1>
          <p className="page-subtitle">
            Complete audit trail for <strong>{activeTenant?.name || 'this workspace'}</strong> across uploads, downloads, shares, restores, and deletions.
          </p>
        </div>
        <span className="badge badge-cyan tabular">{activities.length} events</span>
      </div>

      <div className="filter-tabs" role="group" aria-label="Filter activity by action" style={{ marginBottom: '1.15rem' }}>
        {ACTION_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            className={`filter-tab ${actionFilter === tab ? 'active' : ''}`}
            aria-pressed={actionFilter === tab}
            style={{ textTransform: 'capitalize' }}
            onClick={() => setActionFilter(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading && <LoadingSkeleton variant="table" rows={6} />}

      {!loading && error && (
        <ErrorState title="Could not load activity logs" message={error} onRetry={loadActivity} />
      )}

      {!loading && !error && activities.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Activity size={22} aria-hidden="true" />
          </div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>No matching activity events</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', maxWidth: '42ch' }}>
            {actionFilter === 'all'
              ? 'Actions taken by workspace members will be recorded here automatically.'
              : `No "${actionFilter}" events have been recorded in this workspace yet.`}
          </p>
        </div>
      )}

      {!loading && !error && activities.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={tableCaptionId}>
          <table className="data-table">
            <caption id={tableCaptionId} className="visually-hidden">
              Workspace audit activity table
            </caption>
            <thead>
              <tr>
                <th>Action</th>
                <th>File</th>
                <th>Actor</th>
                <th>Metadata</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span className={`badge ${getActionBadge(item.action)}`} style={{ textTransform: 'capitalize' }}>
                      {item.action}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
                    {item.fileName || '—'}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>
                    {item.actorEmail || 'system'}
                  </td>
                  <td>{renderMetadataBadges(item.metadata)}</td>
                  <td className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.825rem' }}>
                    <div title={formatDateTime(item.createdAt)}>{formatRelativeTime(item.createdAt)}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-subtle)' }}>
                      {formatDateTime(item.createdAt)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
