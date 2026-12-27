import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, LogIn, Mail, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const RESEND_COOLDOWN_SECONDS = 60;

export default function LoginPage() {
  const {
    token,
    memberships,
    loading,
    isConfigured,
    authError,
    signIn,
    resendVerificationEmail,
    requestPasswordReset
  } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [resetStatus, setResetStatus] = useState('');

  const submitInFlightRef = useRef(false);
  const resendInFlightRef = useRef(false);
  const resetInFlightRef = useRef(false);

  const emailId = useId();
  const passwordId = useId();
  const headingId = useId();

  useEffect(() => {
    if (!loading && token) {
      const from = location.state?.from?.pathname;
      if (from && from !== '/login' && from !== '/register') {
        navigate(from, { replace: true });
      } else {
        navigate(memberships.length > 0 ? '/dashboard' : '/workspaces/new', { replace: true });
      }
    }
  }, [loading, token, memberships.length, navigate, location.state]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (resetCooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setResetCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resetCooldown]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitInFlightRef.current || submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter both your email address and password.');
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    setError('');
    setNeedsVerification(false);

    try {
      await signIn(trimmedEmail, password);
      addToast({ type: 'success', title: 'Signed in', message: `Welcome back, ${trimmedEmail}.` });
    } catch (err) {
      setError(err?.message || 'Invalid email or password.');
      if (
        err?.code === 'EMAIL_NOT_CONFIRMED' ||
        String(err?.message || '').toLowerCase().includes('verify your email')
      ) {
        setNeedsVerification(true);
      }
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleResendFromLogin() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || resendInFlightRef.current || resending || resendCooldown > 0) return;

    resendInFlightRef.current = true;
    setResending(true);

    try {
      await resendVerificationEmail(trimmedEmail);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      addToast({
        type: 'success',
        title: 'Verification email sent',
        message: `Confirmation link sent to ${trimmedEmail}.`
      });
    } catch (err) {
      setError(err?.message || 'Unable to resend verification email.');
      if (err?.status === 429 || err?.code === 'EMAIL_RATE_LIMIT') {
        setResendCooldown(RESEND_COOLDOWN_SECONDS);
      }
    } finally {
      resendInFlightRef.current = false;
      setResending(false);
    }
  }

  async function handleResetSubmit(event) {
    event.preventDefault();
    if (resetInFlightRef.current || resetSending || resetCooldown > 0) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address to receive a reset link.');
      return;
    }

    resetInFlightRef.current = true;
    setResetSending(true);
    setError('');
    setResetStatus('');

    try {
      await requestPasswordReset(trimmedEmail);
      setResetCooldown(RESEND_COOLDOWN_SECONDS);
      setResetStatus(
        `If an account exists for ${trimmedEmail}, a password reset link has been sent. Check your inbox and spam folder.`
      );
      addToast({
        type: 'success',
        title: 'Reset email sent',
        message: `Password reset instructions sent to ${trimmedEmail}.`
      });
    } catch (err) {
      setError(err?.message || 'Unable to send password reset email.');
      if (err?.status === 429 || err?.code === 'EMAIL_RATE_LIMIT') {
        setResetCooldown(RESEND_COOLDOWN_SECONDS);
      }
    } finally {
      resetInFlightRef.current = false;
      setResetSending(false);
    }
  }

  const displayError = error || authError;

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
          {resetMode ? 'Reset your password' : 'Sign in to your vault'}
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.4rem' }}>
          {resetMode
            ? 'Enter your CampusDrive email address and we will send a recovery link.'
            : 'Access your club or department workspace with your CampusDrive account.'}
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

        {displayError && (
          <div className="alert-banner alert-banner-error" role="alert" style={{ marginBottom: '1.1rem', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem' }}>
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
              <div>{displayError}</div>
            </div>
            {needsVerification && email.trim() && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start', marginTop: '0.4rem' }}
                disabled={resending || resendCooldown > 0}
                onClick={handleResendFromLogin}
              >
                <Mail size={14} aria-hidden="true" />
                {resending
                  ? 'Sending…'
                  : resendCooldown > 0
                    ? `Resend verification email (${resendCooldown}s)`
                    : 'Resend verification email'}
              </button>
            )}
          </div>
        )}

        {resetStatus && (
          <div className="alert-banner alert-banner-success" role="status" style={{ marginBottom: '1.1rem' }}>
            <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} aria-hidden="true" />
            <div>{resetStatus}</div>
          </div>
        )}

        {resetMode ? (
          <form className="form-stack" aria-labelledby={headingId} onSubmit={handleResetSubmit} noValidate>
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
                  if (resetStatus) setResetStatus('');
                }}
                placeholder="student@abes.ac.in"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={resetSending || resetCooldown > 0 || !isConfigured}
            >
              <KeyRound size={17} aria-hidden="true" />
              {resetSending
                ? 'Sending reset link…'
                : resetCooldown > 0
                  ? `Send Reset Link (${resetCooldown}s)`
                  : 'Send Reset Link'}
            </button>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setResetMode(false);
                setError('');
                setResetStatus('');
              }}
            >
              Back to Sign In
            </button>
          </form>
        ) : (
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
                placeholder="student@abes.ac.in"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                required
              />
            </div>

            <div className="form-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
                <label htmlFor={passwordId} className="label">
                  Password
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ minHeight: '28px', padding: '0.15rem 0.5rem', fontSize: '0.78rem', color: 'var(--accent-cyan)' }}
                    onClick={() => {
                      setResetMode(true);
                      setError('');
                      setResetStatus('');
                      setNeedsVerification(false);
                    }}
                  >
                    Forgot password?
                  </button>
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
                placeholder="Enter your password"
                autoComplete="current-password"
                enterKeyHint="done"
                required
              />
            </div>

            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting || !isConfigured}>
              <LogIn size={17} aria-hidden="true" />
              {submitting ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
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
          <span>
            New to CampusDrive?{' '}
            <Link to="/register" style={{ color: 'var(--accent-cyan)', fontWeight: 600 }}>
              Create an account
            </Link>
          </span>
          <Link to="/" style={{ color: 'var(--text-secondary)' }}>
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
