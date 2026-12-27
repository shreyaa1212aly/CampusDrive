import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Building2, LogOut, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { joinTenant } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';

export default function JoinWorkspacePage() {
  const { token, user, memberships, refreshMemberships, signOut } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const codeId = useId();
  const headingId = useId();

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const normalized = inviteCode.trim().toUpperCase();
    if (!normalized) {
      setError('Enter the 8-character workspace invite code.');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const result = await joinTenant(token, { inviteCode: normalized });
      await refreshMemberships(result?.tenant?.id);
      addToast({
        type: 'success',
        title: result?.alreadyMember ? 'Already a member' : 'Joined workspace',
        message: `Switched to ${result?.tenant?.name || 'workspace'} as ${result?.membership?.role || 'member'}.`
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err?.message || 'Invalid invite code.');
    } finally {
      setSubmitting(false);
    }
  }

  const content = (
    <div style={{ maxWidth: '560px', marginInline: 'auto' }}>
      <div className="page-header">
        <div>
          <h1 id={headingId} className="page-title">
            Join a Workspace
          </h1>
          <p className="page-subtitle">
            Enter an invite code from your club president or department lead to join as a member.
          </p>
        </div>
        <Link to="/workspaces/new" className="btn btn-secondary btn-sm">
          Create New Workspace
        </Link>
      </div>

      <div className="glass-card" style={{ padding: '1.75rem' }}>
        {error && (
          <div className="alert-banner alert-banner-error" role="alert" style={{ marginBottom: '1.1rem' }}>
            <AlertCircle size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
            <div>{error}</div>
          </div>
        )}

        <form className="form-stack" aria-labelledby={headingId} onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor={codeId} className="label">
              Workspace invite code
            </label>
            <input
              id={codeId}
              name="inviteCode"
              type="text"
              className="input mono"
              value={inviteCode}
              onChange={(e) => {
                setInviteCode(e.target.value.toUpperCase());
                if (error) setError('');
              }}
              placeholder="e.g., ABES2026"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              style={{ letterSpacing: '0.1em', fontSize: '1.05rem' }}
              required
            />
            <span className="field-hint">
              Codes are case-insensitive and grant member access to the shared tenant vault.
            </span>
          </div>

          <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
            <UserPlus size={18} aria-hidden="true" />
            {submitting ? 'Joining Workspace…' : 'Join Workspace'}
          </button>
        </form>
      </div>
    </div>
  );

  if (memberships.length > 0) {
    return <AppShell>{content}</AppShell>;
  }

  return (
    <div style={{ minHeight: '100dvh', padding: '2rem 1.25rem' }}>
      <div
        style={{
          maxWidth: '560px',
          marginInline: 'auto',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Building2 size={20} style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
          <span style={{ fontWeight: 700 }}>CampusDrive Onboarding</span>
          {user?.email && <span className="badge badge-cyan">{user.email}</span>}
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={async () => {
            await signOut();
            navigate('/login', { replace: true });
          }}
        >
          <LogOut size={15} aria-hidden="true" />
          Sign Out
        </button>
      </div>
      <main>{content}</main>
    </div>
  );
}
