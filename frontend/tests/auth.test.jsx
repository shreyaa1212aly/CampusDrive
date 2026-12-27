import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSupabase = vi.hoisted(() => ({
  auth: {
    getSession: vi.fn(),
    onAuthStateChange: vi.fn(),
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    resend: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn()
  }
}));

vi.mock('../src/lib/supabaseClient.js', () => ({
  isSupabaseBrowserConfigured: true,
  supabase: mockSupabase
}));

import { AuthProvider, useAuth } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';
import ToastRegion from '../src/components/common/ToastRegion.jsx';
import LoginPage from '../src/pages/LoginPage.jsx';
import RegisterPage from '../src/pages/RegisterPage.jsx';
import ResetPasswordPage from '../src/pages/ResetPasswordPage.jsx';
import {
  MOCK_MEMBERSHIPS,
  MOCK_USER,
  createMockSession,
  mockFetchRoutes,
  resetMockSupabase
} from './helpers/testUtils.jsx';

function AuthContextProbe() {
  const { loading, token, user, memberships, activeTenantId, activeTenant, signOut } = useAuth();
  if (loading) {
    return <div>auth-loading</div>;
  }
  return (
    <div>
      <div data-testid="probe-token">{token || 'none'}</div>
      <div data-testid="probe-email">{user?.email || 'none'}</div>
      <div data-testid="probe-tenant">{activeTenantId || 'none'}</div>
      <div data-testid="probe-tenant-name">{activeTenant?.name || 'none'}</div>
      <div data-testid="probe-count">{memberships.length}</div>
      <button type="button" onClick={signOut}>
        Trigger SignOut
      </button>
    </div>
  );
}

describe('Authentication Flow (Mocked Supabase & Fetch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('restores an existing Supabase session and fetches memberships in AuthContext, then clears state on signOut', async () => {
    window.localStorage.setItem('campusdrive_active_tenant', 'tenant-cse');
    resetMockSupabase(mockSupabase, createMockSession({ access_token: 'restored-jwt' }));
    mockFetchRoutes({
      'GET /api/auth/me': {
        user: MOCK_USER,
        memberships: MOCK_MEMBERSHIPS
      }
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <AuthContextProbe />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-token')).toHaveTextContent('restored-jwt');
    });

    expect(screen.getByTestId('probe-email')).toHaveTextContent('student@abes.ac.in');
    expect(screen.getByTestId('probe-tenant')).toHaveTextContent('tenant-cse');
    expect(screen.getByTestId('probe-tenant-name')).toHaveTextContent('CSE Department');
    expect(screen.getByTestId('probe-count')).toHaveTextContent('2');

    fireEvent.click(screen.getByRole('button', { name: 'Trigger SignOut' }));

    await waitFor(() => {
      expect(mockSupabase.auth.signOut).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('probe-token')).toHaveTextContent('none');
    expect(screen.getByTestId('probe-tenant')).toHaveTextContent('none');
    expect(window.localStorage.getItem('campusdrive_active_tenant')).toBeNull();
  });

  it('validates login inputs, toggles password visibility, and signs in via LoginPage', async () => {
    resetMockSupabase(mockSupabase, null);
    mockFetchRoutes();

    render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/dashboard" element={<div>Dashboard Destination</div>} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign in to your vault/i })).toBeInTheDocument();
    });

    // Empty submission shows validation error
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter both your email address and password.');
    expect(mockSupabase.auth.signInWithPassword).not.toHaveBeenCalled();

    // Password show/hide toggle
    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    const toggleBtn = screen.getByRole('button', { name: /Show/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /Hide/i })).toHaveAttribute('aria-pressed', 'true');

    // Valid sign-in navigates to /dashboard
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'student@abes.ac.in' }
    });
    fireEvent.change(passwordInput, {
      target: { value: 'supersecret123' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledWith({
        email: 'student@abes.ac.in',
        password: 'supersecret123'
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Dashboard Destination')).toBeInTheDocument();
    });
    expect(screen.getByText('Signed in')).toBeInTheDocument();
  });

  it('displays server error when LoginPage signIn fails', async () => {
    resetMockSupabase(mockSupabase, null);
    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      data: { session: null, user: null },
      error: new Error('Invalid login credentials')
    });
    mockFetchRoutes();

    render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign in to your vault/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'wrong@abes.ac.in' }
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'badpass' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid login credentials');
    });
  });

  it('validates RegisterPage inputs and handles both immediate session and email confirmation flows', async () => {
    resetMockSupabase(mockSupabase, null);
    mockFetchRoutes({
      'GET /api/auth/me': { user: MOCK_USER, memberships: [] }
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <Routes>
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/workspaces/new" element={<div>Onboarding Destination</div>} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
    });

    // Invalid email check
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'invalid-email' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');

    // Short password check
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'new@abes.ac.in' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Password must be at least 6 characters long.');

    // Successful sign-up with active session -> navigates to /workspaces/new
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'strongpass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByText('Onboarding Destination')).toBeInTheDocument();
    });
    expect(screen.getByText('Account created')).toBeInTheDocument();
    unmount();

    // Sign-up without immediate session -> shows email confirmation screen
    resetMockSupabase(mockSupabase, null);
    mockSupabase.auth.signUp.mockResolvedValue({
      data: { session: null, user: { id: 'u2', email: 'confirm@abes.ac.in' } },
      error: null
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <RegisterPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'confirm@abes.ac.in' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'strongpass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Check your email to confirm/i })).toBeInTheDocument();
    });
    expect(screen.getByText('confirm@abes.ac.in')).toBeInTheDocument();
  });

  it('maps raw Supabase "Failed to fetch" network errors into an actionable message on RegisterPage', async () => {
    resetMockSupabase(mockSupabase, null);
    mockFetchRoutes();
    mockSupabase.auth.signUp.mockRejectedValue(new TypeError('Failed to fetch'));

    render(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <AuthProvider>
            <RegisterPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'net@abes.ac.in' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'strongpass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Unable to reach Supabase Authentication/i
      );
    });
  });

  it('prevents duplicate submissions, enforces 60s resend cooldown, and shows friendly rate-limit errors', async () => {
    resetMockSupabase(mockSupabase, null);
    mockFetchRoutes();

    let resolveSignUp;
    mockSupabase.auth.signUp.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSignUp = resolve;
        })
    );

    render(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <RegisterPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'dupe@abes.ac.in' }
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'strongpass123' } });

    const submitBtn = screen.getByRole('button', { name: /Create Account/i });
    fireEvent.click(submitBtn);
    // Immediate second click while in-flight must be ignored
    fireEvent.click(screen.getByRole('button', { name: /Creating account/i }));

    expect(screen.getByRole('button', { name: /Creating account/i })).toBeDisabled();
    expect(mockSupabase.auth.signUp).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    try {
      await act(async () => {
        resolveSignUp({
          data: { session: null, user: { id: 'u-dupe', email: 'dupe@abes.ac.in', email_confirmed_at: null } },
          error: null
        });
        await Promise.resolve();
      });

      expect(screen.getByRole('heading', { name: /Check your email to confirm/i })).toBeInTheDocument();
      const cooldownBtn = screen.getByRole('button', { name: /Resend verification email \(\d+s\)/i });
      expect(cooldownBtn).toBeDisabled();

      // Advance 60 seconds -> button becomes enabled and calls resend
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      const readyResendBtn = screen.getByRole('button', { name: /^Resend verification email$/i });
      expect(readyResendBtn).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(readyResendBtn);
        await Promise.resolve();
      });
      expect(mockSupabase.auth.resend).toHaveBeenCalledWith({
        type: 'signup',
        email: 'dupe@abes.ac.in'
      });

      // Simulate 429 email rate limit exceeded on resend after cooldown
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      mockSupabase.auth.resend.mockResolvedValueOnce({
        data: null,
        error: {
          status: 429,
          code: 'over_email_send_rate_limit',
          message: 'email rate limit exceeded'
        }
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /^Resend verification email$/i }));
        await Promise.resolve();
      });

      expect(screen.getByRole('alert')).toHaveTextContent(
        /Too many verification emails were requested recently/i
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects unverified sessions in AuthContext and offers resend on unconfirmed login', async () => {
    resetMockSupabase(
      mockSupabase,
      createMockSession({
        access_token: 'unverified-jwt',
        user: { id: 'u-unv', email: 'unv@abes.ac.in', email_confirmed_at: null }
      })
    );
    mockFetchRoutes();

    const { unmount } = render(
      <MemoryRouter>
        <ToastProvider>
          <AuthProvider>
            <AuthContextProbe />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-token')).toHaveTextContent('none');
    });
    unmount();

    resetMockSupabase(mockSupabase, null);
    mockSupabase.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { code: 'email_not_confirmed', message: 'Email not confirmed' }
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign in to your vault/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'unv@abes.ac.in' }
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'strongpass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Please verify your email address/i);
    });
    expect(screen.getByRole('button', { name: /Resend verification email/i })).toBeInTheDocument();
  });

  it('shows friendly SMTP timeout message when Supabase signup returns HTTP 504', async () => {
    resetMockSupabase(mockSupabase, null);
    mockFetchRoutes();
    mockSupabase.auth.signUp.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: {
        name: 'AuthRetryableFetchError',
        status: 504,
        code: 'request_timeout',
        message: 'context deadline exceeded'
      }
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <RegisterPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Create your account/i })).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'timeout@abes.ac.in' }
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'strongpass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/timed out \(HTTP 504\)/i);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/smtp-relay\.brevo\.com/i);
    expect(screen.getByRole('button', { name: /Create Account/i })).not.toBeDisabled();
  });

  it('supports password reset request with cooldown and password update on ResetPasswordPage', async () => {
    resetMockSupabase(mockSupabase, null);
    mockFetchRoutes();

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign in to your vault/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    expect(screen.getByRole('heading', { name: /Reset your password/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'student@abes.ac.in' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Link/i }));

    await waitFor(() => {
      expect(mockSupabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
        'student@abes.ac.in',
        expect.objectContaining({
          redirectTo: expect.stringMatching(/\/reset-password$/)
        })
      );
    });
    expect(
      screen.getByText(/If an account exists for student@abes\.ac\.in/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Reset Link \(60s\)/i })).toBeDisabled();
    unmount();

    // Unauthenticated access to ResetPasswordPage explains missing/expired link
    resetMockSupabase(mockSupabase, null);
    const { unmount: unmountMissing } = render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <ResetPasswordPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/missing or has expired/i);
    });
    unmountMissing();

    // Authenticated/recovery session updates password via supabase.auth.updateUser
    resetMockSupabase(mockSupabase, createMockSession({ access_token: 'recovery-jwt' }));
    mockFetchRoutes({
      'GET /api/auth/me': { user: MOCK_USER, memberships: MOCK_MEMBERSHIPS }
    });

    render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <ToastProvider>
          <AuthProvider>
            <ToastRegion />
            <ResetPasswordPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Update Password/i })).not.toBeDisabled();
    });

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'newpass123' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'mismatch' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Passwords do not match/i);

    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'newpass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => {
      expect(mockSupabase.auth.updateUser).toHaveBeenCalledWith({ password: 'newpass123' });
    });
    expect(screen.getByText(/Your password has been updated\./i)).toBeInTheDocument();
  });
});
