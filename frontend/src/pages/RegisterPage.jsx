import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Mail, Shield, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const RESEND_COOLDOWN_SECONDS = 60;

export default function RegisterPage() {
  const {
    token,
    memberships,
    loading,
    isConfigured,
    authError,
    signUp,
    resendVerificationEmail
  } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmationEmail, setConfirmationEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [resendStatus, setResendStatus] = useState('');
  const [resendError, setResendError] = useState('');

  const submitInFlightRef = useRef(false);
  const resendInFlightRef = useRef(false);

  const emailId = useId();
  const passwordId = useId();
  const passwordHelpId = useId();
  const headingId = useId();

  useEffect(() => {
    if (!loading && token) {
      navigate(memberships.length > 0 ? '/dashboard' : '/workspaces/new', { replace: true });
    }
  }, [loading, token, memberships.length, navigate]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitInFlightRef.current || submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    setError('');

    try {
      const data = await signUp(trimmedEmail, password);
      if (data?.session) {
        addToast({
          type: 'success',
          title: 'Account created',
          message: 'Create a workspace or join one with an invite code.'
        });
        navigate('/workspaces/new', { replace: true });
      } else {
        setConfirmationEmail(trimmedEmail);
        setResendCooldown(RESEND_COOLDOWN_SECONDS);
        setResendStatus('');
        setResendError('');
        addToast({
          type: 'info',
          title: 'Verification required',
          message: `Check ${trimmedEmail} to confirm your account.`
        });
      }
    } catch (err) {
      setError(err?.message || 'Unable to create account.');
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (!confirmationEmail || resendInFlightRef.current || resending || resendCooldown > 0) return;

    resendInFlightRef.current = true;
    setResending(true);
    setResendStatus('');
    setResendError('');

    try {
      await resendVerificationEmail(confirmationEmail);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setResendStatus(`A new confirmation link has been sent to ${confirmationEmail}.`);
      addToast({
        type: 'success',
        title: 'Verification email sent',
        message: `Check ${confirmationEmail} (and your spam folder).`
      });
    } catch (err) {
      setResendError(err?.message || 'Unable to resend verification email.');
      if (err?.status === 429 || err?.code === 'EMAIL_RATE_LIMIT') {
        setResendCooldown(RESEND_COOLDOWN_SECONDS);
      }
    } finally {
      resendInFlightRef.current = false;
      setResending(false);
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

        {confirmationEmail ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '14px',
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(52, 211, 153, 0.36)',
                color: 'var(--accent-emerald)'
              }}
            >
              <CheckCircle2 size={24} aria-hidden="true" />
            </div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700 }}>Check your email to confirm</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.925rem' }}>
              We sent a confirmation link to <strong>{confirmationEmail}</strong>. Confirm your
              email address and then sign in to create or join a club/department vault.
            </p>

            {resendStatus && (
              <div className="alert-banner alert-banner-success" role="status">
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
                <div>{resendStatus}</div>
              </div>
            )}

            {resendError && (
              <div className="alert-banner alert-banner-error" role="alert">
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
                <div>{resendError}</div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <Link to="/login" className="btn btn-primary btn-lg">
                Go to Sign In
              </Link>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleResend}
                disabled={resending || resendCooldown > 0}
              >
                <Mail size={16} aria-hidden="true" />
                {resending
                  ? 'Sending verification email…'
                  : resendCooldown > 0
                    ? `Resend verification email (${resendCooldown}s)`
                    : 'Resend verification email'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <h1 id={headingId} style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.35rem' }}>
              Create your account
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.4rem' }}>
              Register to create a club/department vault or join via invite code.
            </p>

            {!isConfigured && (
              <div className="alert-banner alert-banner-warning" role="alert" style={{ marginBottom: '1.1rem' }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
                <div>
                  {authError || (
                    <>
                      Supabase environment variables (<code>VITE_SUPABASE_URL</code>,{' '}
                      <code>VITE_SUPABASE_ANON_KEY</code>) are not configured in this build.
                    </>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div className="alert-banner alert-banner-error" role="alert" style={{ marginBottom: '1.1rem' }}>
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
                <div>{error}</div>
              </div>
            )}

            <form className="form-stack" aria-labelledby={headingId} onSubmit={handleSubmit} noValidate>
              <div className="form-field">
                <label htmlFor={emailId} className="label">
                  Email address
                </label>
                <input
                  id={emailId}
                  name="email"
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="member@abes.ac.in"
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                />
              </div>

              <div className="form-field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor={passwordId} className="label">
                    Password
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
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  minLength={6}
                  aria-describedby={passwordHelpId}
                  enterKeyHint="done"
                  required
                />
                <span id={passwordHelpId} className="field-hint">
                  Minimum 6 characters.
                </span>
              </div>

              <button type="submit" className="btn btn-primary btn-lg" disabled={submitting || !isConfigured}>
                <UserPlus size={17} aria-hidden="true" />
                {submitting ? 'Creating account…' : 'Create Account'}
              </button>
            </form>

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
              <span>
                Already registered?{' '}
                <Link to="/login" style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>
                  Sign in
                </Link>
              </span>
              <Link to="/" style={{ color: 'var(--text-secondary)' }}>
                Back to Home
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
