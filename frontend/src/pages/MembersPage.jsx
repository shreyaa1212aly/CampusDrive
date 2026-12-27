import { useCallback, useEffect, useId, useState } from 'react';
import { Check, Copy, KeyRound, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { getTenantMembers, regenerateInviteCode } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import LoadingSkeleton from '../components/common/LoadingSkeleton.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import { formatDateTime } from '../components/common/formatters.js';

export default function MembersPage() {
  const { token, user, activeTenantId, activeTenant, refreshMemberships } = useAuth();
  const { addToast } = useToast();
  const tableCaptionId = useId();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [members, setMembers] = useState([]);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const isOwner = activeTenant?.role === 'owner';

  const loadMembers = useCallback(async () => {
    if (!token || !activeTenantId) return;
    setLoading(true);
    setError('');

    try {
      const res = await getTenantMembers(token, activeTenantId);
      setMembers(Array.isArray(res?.members) ? res.members : []);
    } catch (err) {
      setError(err?.message || 'Unable to load workspace members.');
    } finally {
      setLoading(false);
    }
  }, [token, activeTenantId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  async function handleCopyInvite() {
    if (!activeTenant?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(activeTenant.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      addToast({ type: 'success', title: 'Invite code copied', message: 'Share it with teammates to join.' });
    } catch {
      addToast({ type: 'error', title: 'Copy failed', message: 'Unable to copy invite code.' });
    }
  }

  async function handleRegenerateInvite() {
    if (regenerating || !isOwner) return;
    setRegenerating(true);
    try {
      const res = await regenerateInviteCode(token, activeTenantId);
      await refreshMemberships(activeTenantId);
      setConfirmRegenerate(false);
      addToast({
        type: 'success',
        title: 'Invite code regenerated',
        message: `New invite code: ${res?.inviteCode}`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Regeneration failed', message: err?.message || 'Unable to regenerate code.' });
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <AppShell>
      <div className="page-header">
        <div>
          <h1 className="page-title">Workspace Members</h1>
          <p className="page-subtitle">
            Active roster and role assignments for <strong>{activeTenant?.name || 'this workspace'}</strong>.
          </p>
        </div>
        <span className="badge badge-cyan tabular">
          {members.length} {members.length === 1 ? 'member' : 'members'}
        </span>
      </div>

      {isOwner && (
        <section className="glass-card" style={{ padding: '1.35rem', marginBottom: '1.25rem' }} aria-label="Owner invite management">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem'
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem' }}>
                <KeyRound size={17} style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Workspace Invite Code</h2>
                <span className="badge badge-violet">Owner Only</span>
              </div>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                Anyone with this code can join <strong>{activeTenant?.name}</strong> as a member.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem' }}>
              <div
                className="glass-panel mono"
                style={{
                  padding: '0.55rem 1rem',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  letterSpacing: '0.14em',
                  color: 'var(--accent-cyan)'
                }}
              >
                {activeTenant?.inviteCode || '••••••••'}
              </div>
              <button type="button" className="btn btn-secondary" onClick={handleCopyInvite} disabled={!activeTenant?.inviteCode}>
                {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button type="button" className="btn btn-danger" onClick={() => setConfirmRegenerate(true)}>
                <RefreshCw size={15} aria-hidden="true" />
                Regenerate
              </button>
            </div>
          </div>
        </section>
      )}

      {loading && <LoadingSkeleton variant="table" rows={4} />}

      {!loading && error && (
        <ErrorState title="Could not load members" message={error} onRetry={loadMembers} />
      )}

      {!loading && !error && members.length === 0 && (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Users size={22} aria-hidden="true" />
          </div>
          <h2 style={{ fontSize: '1.1rem', fontWeight: 700 }}>No members listed</h2>
        </div>
      )}

      {!loading && !error && members.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={tableCaptionId}>
          <table className="data-table">
            <caption id={tableCaptionId} className="visually-hidden">
              Workspace members table
            </caption>
            <thead>
              <tr>
                <th>Member Email</th>
                <th>Role</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const isSelf = user?.id && member.userId === user.id;
                return (
                  <tr key={member.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600 }}>{member.email || member.userId}</span>
                        {isSelf && <span className="badge badge-cyan">You</span>}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${member.role === 'owner' ? 'badge-violet' : 'badge-emerald'}`}
                        style={{ textTransform: 'capitalize' }}
                      >
                        {member.role === 'owner' && <ShieldCheck size={12} aria-hidden="true" />}
                        {member.role}
                      </span>
                    </td>
                    <td className="tabular" style={{ color: 'var(--text-muted)', fontSize: '0.825rem' }}>
                      {formatDateTime(member.joinedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={confirmRegenerate}
        title="Regenerate workspace invite code?"
        description="The current invite code will stop working immediately. Existing members keep their access."
        confirmLabel="Regenerate Code"
        cancelLabel="Cancel"
        tone="danger"
        loading={regenerating}
        onCancel={() => {
          if (!regenerating) setConfirmRegenerate(false);
        }}
        onConfirm={handleRegenerateInvite}
      />
    </AppShell>
  );
}
