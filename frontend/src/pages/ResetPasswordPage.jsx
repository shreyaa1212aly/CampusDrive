import { useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function ResetPasswordPage() {
  const { loading, token, memberships, isConfigured, updatePassword } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState(false);

  const submitInFlightRef = useRef(false);

  const passwordId = useId();
  const confirmId = useId();
  const headingId = useId();

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitInFlightRef.current || submitting) return;

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    setError('');

    try {
      await updatePassword(password);
      setCompleted(true);
      addToast({
        type: 'success',
        title: 'Password updated',
        message: 'Your CampusDrive password has been reset.'
      });
    } catch (err) {
      setError(err?.message || 'Unable to update your password.');
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="glass-card auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', marginBottom: '1.5rem' }}>
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '11px',
                display: 'grid',
                placeItems: 'center',
                background: 'var(--gradient-iridescent)',
                color: '#fff'
              }}
            >
              <Shield size={19} aria-hidden="true" />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>CampusDrive</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>ABES Multi-Tenant Vault</div>
            </div>
          </Link>
        </div>

        <h1 id={headingId} style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.35rem' }}>
          Set a new password
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.4rem' }}>
          Choose a strong password for your CampusDrive account.
        </p>

        {!isConfigured && (
          <div className="alert-banner alert-banner-warning" role="alert" style={{ marginBottom: '1.1rem' }}>
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
            <div>
              Supabase environment variables (<code>VITE_SUPABASE_URL</code>,{' '}
              <code>VITE_SUPABASE_ANON_KEY</code>) are not configured in this build.
            </div>
          </div>
        )}

        {completed ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="alert-banner alert-banner-success" role="status">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
              <div>Your password has been updated. You can continue directly into your vault.</div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() =>
                navigate(memberships.length > 0 ? '/dashboard' : '/workspaces/new', { replace: true })
              }
            >
              Continue to CampusDrive
            </button>
          </div>
        ) : !loading && !token ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="alert-banner alert-banner-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
              <div>
                Your password reset link is missing or has expired. Request a new password reset email
                from the sign-in page.
              </div>
            </div>
            <Link to="/login" className="btn btn-secondary">
              Back to Sign In
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div className="alert-banner alert-banner-error" role="alert" style={{ marginBottom: '1.1rem' }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
                <div>{error}</div>
              </div>
            )}

            <form className="form-stack" aria-labelledby={headingId} onSubmit={handleSubmit} noValidate>
              <div className="form-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor={passwordId} className="label">
                    New password
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ minHeight: '28px', padding: '0.15rem 0.5rem', fontSize: '0.78rem' }}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <>
                        <EyeOff size={14} aria-hidden="true" />
                        Hide
                      </>
                    ) : (
                      <>
                        <Eye size={14} aria-hidden="true" />
                        Show
                      </>
                    )}
                  </button>
                </div>
                <input
                  id={passwordId}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="At least 6 characters"
                  autoComplete="new-password"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor={confirmId} className="label">
                  Confirm new password
                </label>
                <input
                  id={confirmId}
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Re-enter your new password"
                  autoComplete="new-password"
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-lg"
                disabled={submitting || loading || !isConfigured}
              >
                <KeyRound size={17} aria-hidden="true" />
                {submitting ? 'Updating password…' : 'Update Password'}
              </button>
            </form>
          </>
        )}

        <div
          style={{
            marginTop: '1.5rem',
            paddingTop: '1.1rem',
            borderTop: '1px solid var(--border-hairline)',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.6rem',
            fontSize: '0.875rem',
            color: 'var(--text-muted)'
          }}
        >
          <Link to="/login" style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>
            Back to Sign In
          </Link>
          <Link to="/" style={{ color: 'var(--text-secondary)' }}>
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
