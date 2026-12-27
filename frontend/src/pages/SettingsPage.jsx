import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, KeyRound, LogOut, RefreshCw, Settings, Sliders } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { regenerateInviteCode } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import { DEFAULT_SYSTEM_CONFIG, formatBytes, formatExactBytes } from '../components/common/formatters.js';

export default function SettingsPage() {
  const { token, user, activeTenantId, activeTenant, systemConfig, refreshMemberships, signOut } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const cfg = systemConfig || DEFAULT_SYSTEM_CONFIG;
  const isOwner = activeTenant?.role === 'owner';

  async function handleCopyCode() {
    if (!activeTenant?.inviteCode) return;
    try {
      await navigator.clipboard.writeText(activeTenant.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      addToast({ type: 'success', title: 'Invite code copied', message: 'Invite code copied to clipboard.' });
    } catch {
      addToast({ type: 'error', title: 'Copy failed', message: 'Could not copy invite code.' });
    }
  }

  async function handleRegenerate() {
    if (!isOwner || regenerating) return;
    setRegenerating(true);
    try {
      const res = await regenerateInviteCode(token, activeTenantId);
      await refreshMemberships(activeTenantId);
      setConfirmRegenerate(false);
      addToast({
        type: 'success',
        title: 'Invite code rotated',
        message: `New invite code: ${res?.inviteCode}`
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Rotation failed', message: err?.message || 'Unable to regenerate code.' });
    } finally {
      setRegenerating(false);
    }
  }

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch (err) {
      addToast({ type: 'error', title: 'Sign out failed', message: err?.message || 'Unable to sign out.' });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <AppShell>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Workspace configuration, centralized system parameters, and account session controls.
          </p>
        </div>
      </div>

      <div className="split-grid">
        {/* Workspace Metadata */}
        <section className="glass-card col-span-6" style={{ padding: '1.4rem' }} aria-label="Workspace metadata">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1rem' }}>
            <Settings size={18} style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>Workspace Metadata</h2>
          </div>

          <dl style={{ display: 'grid', gap: '0.85rem' }}>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem' }}>
              <dt style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Workspace Name</dt>
              <dd style={{ fontWeight: 700, marginTop: '0.15rem' }}>{activeTenant?.name || '—'}</dd>
            </div>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem' }}>
              <dt style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Tenant Slug</dt>
              <dd className="mono" style={{ fontSize: '0.875rem', marginTop: '0.15rem' }}>
                {activeTenant?.slug || '—'}
              </dd>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem' }}>
              <div className="glass-panel" style={{ padding: '0.75rem 0.95rem' }}>
                <dt style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Workspace Type</dt>
                <dd style={{ marginTop: '0.25rem' }}>
                  <span className="badge badge-cyan" style={{ textTransform: 'capitalize' }}>
                    {activeTenant?.type || '—'}
                  </span>
                </dd>
              </div>
              <div className="glass-panel" style={{ padding: '0.75rem 0.95rem' }}>
                <dt style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Your Role</dt>
                <dd style={{ marginTop: '0.25rem' }}>
                  <span
                    className={`badge ${isOwner ? 'badge-violet' : 'badge-emerald'}`}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {activeTenant?.role || '—'}
                  </span>
                </dd>
              </div>
            </div>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem' }}>
              <dt style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Allocated Quota</dt>
              <dd className="tabular" style={{ fontWeight: 700, marginTop: '0.15rem' }}>
                {formatBytes(activeTenant?.quotaBytes ?? cfg.quotaBytes)}{' '}
                <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 400, color: 'var(--text-muted)' }}>
                  ({formatExactBytes(activeTenant?.quotaBytes ?? cfg.quotaBytes)})
                </span>
              </dd>
            </div>
          </dl>
        </section>

        {/* Centralized System Parameters */}
        <section className="glass-card col-span-6" style={{ padding: '1.4rem' }} aria-label="Centralized system parameters">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Sliders size={18} style={{ color: 'var(--accent-violet)' }} aria-hidden="true" />
              <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>System Parameters</h2>
            </div>
            <span className="badge badge-cyan mono">GET /api/config</span>
          </div>

          <dl style={{ display: 'grid', gap: '0.75rem' }}>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
              <dt style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Problem Number</dt>
              <dd className="mono tabular" style={{ fontWeight: 700 }}>#{cfg.problemNumber ?? 3}</dd>
            </div>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
              <dt style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Per-Tenant Storage Quota</dt>
              <dd className="mono tabular" style={{ fontWeight: 700 }}>
                {cfg.quotaMb} MB ({formatExactBytes(cfg.quotaBytes)})
              </dd>
            </div>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
              <dt style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Public Share Expiry</dt>
              <dd className="mono tabular" style={{ fontWeight: 700 }}>
                {cfg.shareExpiryMinutes} min ({cfg.shareExpirySeconds} s)
              </dd>
            </div>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem', display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
              <dt style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Max Versions Retained</dt>
              <dd className="mono tabular" style={{ fontWeight: 700 }}>{cfg.maxVersionsKept} versions</dd>
            </div>
            <div className="glass-panel" style={{ padding: '0.75rem 0.95rem' }}>
              <dt style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '0.45rem' }}>
                Allowed File Extensions
              </dt>
              <dd style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {(cfg.allowedExtensions || []).map((ext) => (
                  <span key={ext} className="badge badge-emerald mono">
                    .{ext}
                  </span>
                ))}
              </dd>
            </div>
          </dl>
        </section>

        {/* Owner Invite Management */}
        <section className="glass-card col-span-7" style={{ padding: '1.4rem' }} aria-label="Invite management">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.75rem' }}>
            <KeyRound size={18} style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700 }}>Invite Management</h2>
          </div>
          {isOwner ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.85rem' }}>
              <div>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '0.5rem' }}>
                  Invite new collaborators or rotate the code if it has been exposed.
                </p>
                <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '0.12em', color: 'var(--accent-cyan)' }}>
                  {activeTenant?.inviteCode || '••••••••'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary" onClick={handleCopyCode} disabled={!activeTenant?.inviteCode}>
                  {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  {copied ? 'Copied' : 'Copy Code'}
                </button>
                <button type="button" className="btn btn-danger" onClick={() => setConfirmRegenerate(true)}>
                  <RefreshCw size={15} aria-hidden="true" />
                  Regenerate
                </button>
              </div>
            </div>
          ) : (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Only workspace <strong>owners</strong> can view or regenerate the workspace invite code.
            </p>
          )}
        </section>

        {/* Account & Session */}
        <section className="glass-card col-span-5" style={{ padding: '1.4rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }} aria-label="Account session">
          <div>
            <h2 style={{ fontSize: '1.08rem', fontWeight: 700, marginBottom: '0.35rem' }}>Account Session</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
              Signed in as <strong style={{ color: 'var(--text-primary)' }}>{user?.email || 'authenticated user'}</strong>.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleSignOut}
            disabled={signingOut}
            style={{ alignSelf: 'flex-start' }}
          >
            <LogOut size={16} aria-hidden="true" />
            {signingOut ? 'Signing out…' : 'Sign Out'}
          </button>
        </section>
      </div>

      <ConfirmDialog
        open={confirmRegenerate}
        title="Regenerate workspace invite code?"
        description="The previous invite code will become invalid immediately. Existing workspace members are unaffected."
        confirmLabel="Regenerate Code"
        cancelLabel="Cancel"
        tone="danger"
        loading={regenerating}
        onCancel={() => {
          if (!regenerating) setConfirmRegenerate(false);
        }}
        onConfirm={handleRegenerate}
      />
    </AppShell>
  );
}
