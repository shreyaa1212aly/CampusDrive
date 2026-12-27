import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Building2, Check, Copy, LogOut, PlusCircle, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { createTenant } from '../services/vaultApi.js';
import AppShell from '../components/layout/AppShell.jsx';

export default function CreateWorkspacePage() {
  const { token, user, memberships, refreshMemberships, signOut } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [type, setType] = useState('club');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdResult, setCreatedResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const nameId = useId();
  const headingId = useId();

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setError('Workspace name must be between 2 and 80 characters.');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const result = await createTenant(token, { name: trimmed, type });
      await refreshMemberships(result?.tenant?.id);
      setCreatedResult(result);
      addToast({
        type: 'success',
        title: 'Workspace created',
        message: `${result?.tenant?.name || trimmed} is ready with 15 MB isolated quota.`
      });
    } catch (err) {
      setError(err?.message || 'Unable to create workspace.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyInvite() {
    const code = createdResult?.tenant?.inviteCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      addToast({ type: 'error', title: 'Copy failed', message: 'Copy the code manually.' });
    }
  }

  const content = (
    <div style={{ maxWidth: '620px', marginInline: 'auto' }}>
      <div className="page-header">
        <div>
          <h1 id={headingId} className="page-title">
            Create a Workspace
          </h1>
          <p className="page-subtitle">
            Provision an isolated 15 MB cloud vault for an ABES club or academic department.
          </p>
        </div>
        <Link to="/workspaces/join" className="btn btn-secondary btn-sm">
          Join with Invite Code
        </Link>
      </div>

      {createdResult ? (
        <div className="glass-card" style={{ padding: '1.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.8rem' }}>
            <span className="badge badge-emerald">
              <Sparkles size={13} aria-hidden="true" />
              Workspace Ready
            </span>
            <span className="badge badge-violet" style={{ textTransform: 'capitalize' }}>
              Owner · {createdResult.tenant?.type}
            </span>
          </div>

          <h2 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: '0.45rem' }}>
            {createdResult.tenant?.name}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.25rem' }}>
            Share this invite code with teammates so they can join as workspace members.
          </p>

          <div
            className="glass-panel"
            style={{
              padding: '1rem 1.15rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
              marginBottom: '1.4rem'
            }}
          >
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Owner Invite Code
              </div>
              <div className="mono" style={{ fontSize: '1.45rem', fontWeight: 800, letterSpacing: '0.12em', color: 'var(--accent-cyan)' }}>
                {createdResult.tenant?.inviteCode}
              </div>
            </div>
            <button type="button" className="btn btn-secondary" onClick={handleCopyInvite}>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? 'Copied!' : 'Copy Code'}
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-lg"
            style={{ width: '100%' }}
            onClick={() => navigate('/dashboard')}
          >
            Go to Dashboard
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="glass-card" style={{ padding: '1.75rem' }}>
          {error && (
            <div className="alert-banner alert-banner-error" role="alert" style={{ marginBottom: '1.1rem' }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
              <div>{error}</div>
            </div>
          )}

          <form className="form-stack" aria-labelledby={headingId} onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor={nameId} className="label">
                Workspace name
              </label>
              <input
                id={nameId}
                name="name"
                type="text"
                className="input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., GDG ABES or CSE Department"
                minLength={2}
                maxLength={80}
                required
              />
              <span className="field-hint">2–80 characters. You will be assigned the Owner role.</span>
            </div>

            <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
              <legend className="label" style={{ marginBottom: '0.5rem' }}>
                Workspace type
              </legend>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                {[
                  { value: 'club', title: 'Student Club', desc: 'Tech clubs, societies, event teams' },
                  { value: 'department', title: 'Department', desc: 'Academic branches & faculty units' }
                ].map((opt) => {
                  const selected = type === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className="glass-panel"
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.65rem',
                        padding: '0.9rem 1rem',
                        cursor: 'pointer',
                        borderColor: selected ? 'var(--accent-cyan)' : 'var(--border-hairline)',
                        background: selected ? 'var(--gradient-iridescent-soft)' : undefined
                      }}
                    >
                      <input
                        type="radio"
                        name="workspaceType"
                        value={opt.value}
                        checked={selected}
                        onChange={() => setType(opt.value)}
                        style={{ marginTop: '0.2rem', accentColor: '#38bdf8' }}
                      />
                      <span>
                        <strong style={{ display: 'block', fontSize: '0.925rem' }}>{opt.title}</strong>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{opt.desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              <PlusCircle size={18} aria-hidden="true" />
              {submitting ? 'Creating Workspace…' : 'Create Workspace'}
            </button>
          </form>
        </div>
      )}
    </div>
  );

  if (memberships.length > 0) {
    return <AppShell>{content}</AppShell>;
  }

  return (
    <div style={{ minHeight: '100dvh', padding: '2rem 1.25rem' }}>
      <div
        style={{
          maxWidth: '620px',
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
