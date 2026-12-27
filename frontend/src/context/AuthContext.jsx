import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseBrowserConfigured, supabase } from '../lib/supabaseClient.js';
import { getAuthMe, getSystemConfig } from '../services/vaultApi.js';

function getSupabaseConfigMessage() {
  if (isSupabaseBrowserConfigured) return null;
  const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) {
    return 'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env and restart Vite.';
  }
  if (url.includes('your-project-ref') || key.includes('your-supabase-anon-key')) {
    return 'frontend/.env still contains placeholder Supabase values. Replace VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY with your real Supabase project values and restart Vite.';
  }
  return 'VITE_SUPABASE_URL is invalid. Verify frontend/.env and restart Vite.';
}

const supabaseConfigIssue = getSupabaseConfigMessage();

const ACTIVE_TENANT_STORAGE_KEY = 'campusdrive_active_tenant';

const DEFAULT_SYSTEM_CONFIG = {
  quotaMb: 15,
  quotaBytes: 15728640,
  shareExpiryMinutes: 10,
  shareExpirySeconds: 600,
  maxVersionsKept: 3,
  allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx']
};

const AuthContext = createContext(null);

function isUserEmailUnverified(authUser) {
  return Boolean(authUser && authUser.email_confirmed_at === null);
}

function formatSupabaseAuthError(error) {
  if (!error) return new Error('Authentication request failed.');
  const msg = String(error.message || '');
  const lower = msg.toLowerCase();
  const code = String(error.code || '').toLowerCase();

  const isNetworkFailure =
    msg === 'Failed to fetch' ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    (error.name === 'AuthRetryableFetchError' && (!error.status || error.status === 0));

  if (isNetworkFailure) {
    const wrapped = new Error(
      'Unable to reach Supabase Authentication. Check your internet connection, verify VITE_SUPABASE_URL in frontend/.env, and restart the Vite server.'
    );
    wrapped.code = 'NETWORK_ERROR';
    wrapped.status = 0;
    return wrapped;
  }

  const isEmailRateLimit =
    error.status === 429 ||
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    lower.includes('email rate limit exceeded') ||
    lower.includes('rate limit') ||
    lower.includes('only request this after');

  if (isEmailRateLimit) {
    const wrapped = new Error(
      'Too many verification emails were requested recently (email rate limit reached). Please wait a few minutes before requesting another email, or check your inbox/spam folder for an existing confirmation link.'
    );
    wrapped.code = 'EMAIL_RATE_LIMIT';
    wrapped.status = 429;
    return wrapped;
  }

  if (code === 'email_not_confirmed' || lower.includes('email not confirmed')) {
    const wrapped = new Error(
      'Please verify your email address before signing in. Check your inbox for the confirmation link or resend it below.'
    );
    wrapped.code = 'EMAIL_NOT_CONFIRMED';
    wrapped.status = 400;
    return wrapped;
  }

  const isGatewayTimeout =
    error.status === 504 ||
    error.status === 502 ||
    error.status === 503 ||
    code === 'request_timeout' ||
    lower.includes('context deadline exceeded') ||
    lower.includes('gateway timeout') ||
    lower.includes('504');

  if (isGatewayTimeout) {
    const wrapped = new Error(
      'Supabase Authentication timed out (HTTP 504) while attempting to send the verification email. Verify Custom SMTP settings in Supabase (Host: smtp-relay.brevo.com, Port: 587, valid Brevo SMTP login/key, verified sender) and confirm Brevo transactional SMTP is active.'
    );
    wrapped.code = 'AUTH_TIMEOUT';
    wrapped.status = 504;
    return wrapped;
  }

  return error;
}

function readStoredTenantId() {
  try {
    return window.localStorage.getItem(ACTIVE_TENANT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredTenantId(tenantId) {
  try {
    if (tenantId) {
      window.localStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, tenantId);
    } else {
      window.localStorage.removeItem(ACTIVE_TENANT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function resolveValidTenantId(memberships, preferredTenantId = null) {
  if (!Array.isArray(memberships) || memberships.length === 0) {
    return null;
  }

  if (preferredTenantId && memberships.some((m) => m.tenantId === preferredTenantId)) {
    return preferredTenantId;
  }

  const storedId = readStoredTenantId();
  if (storedId && memberships.some((m) => m.tenantId === storedId)) {
    return storedId;
  }

  return memberships[0].tenantId;
}

export function AuthProvider({ children }) {
  const [sessionInitialized, setSessionInitialized] = useState(!isSupabaseBrowserConfigured);
  const [meInitialized, setMeInitialized] = useState(!isSupabaseBrowserConfigured);
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const [activeTenantId, setActiveTenantId] = useState(() => readStoredTenantId());
  const [systemConfig, setSystemConfig] = useState(DEFAULT_SYSTEM_CONFIG);
  const [authError, setAuthError] = useState(supabaseConfigIssue);

  const token = session?.access_token ?? null;
  const userLoadedRef = useRef(false);

  // Load centralized backend system parameters with safe fallback
  useEffect(() => {
    let cancelled = false;
    getSystemConfig()
      .then((config) => {
        if (!cancelled && config && typeof config === 'object') {
          setSystemConfig((prev) => ({ ...prev, ...config }));
        }
      })
      .catch(() => {
        // Keep DEFAULT_SYSTEM_CONFIG when backend is temporarily unreachable
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Restore Supabase session and subscribe to auth state changes
  useEffect(() => {
    if (!isSupabaseBrowserConfigured || !supabase) {
      setSessionInitialized(true);
      setMeInitialized(true);
      return undefined;
    }

    let cancelled = false;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setAuthError(error.message);
          setSession(null);
          setMeInitialized(true);
        } else {
          const initialSession = data?.session ?? null;
          if (initialSession && isUserEmailUnverified(initialSession.user)) {
            setSession(null);
            setAuthError('Please verify your email address before accessing CampusDrive.');
            setMeInitialized(true);
          } else {
            setSession(initialSession);
            if (!initialSession) {
              setMeInitialized(true);
            }
          }
        }
        setSessionInitialized(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setAuthError(err?.message || 'Unable to restore authentication session.');
        setSession(null);
        setSessionInitialized(true);
        setMeInitialized(true);
      });

    const { data: subscriptionData } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (cancelled) return;

      if (event === 'SIGNED_OUT') {
        userLoadedRef.current = false;
        setSession(null);
        setUser(null);
        setMemberships([]);
        setActiveTenantId(null);
        writeStoredTenantId(null);
        setMeInitialized(true);
        setAuthError(null);
        return;
      }

      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED' ||
        event === 'INITIAL_SESSION' ||
        event === 'PASSWORD_RECOVERY'
      ) {
        if (nextSession && isUserEmailUnverified(nextSession.user)) {
          userLoadedRef.current = false;
          setSession(null);
          setUser(null);
          setMemberships([]);
          setActiveTenantId(null);
          setMeInitialized(true);
          setAuthError('Please verify your email address before accessing CampusDrive.');
          return;
        }
        setSession(nextSession ?? null);
        if (!nextSession) {
          userLoadedRef.current = false;
          setUser(null);
          setMemberships([]);
          setActiveTenantId(null);
          setMeInitialized(true);
        } else if (event === 'SIGNED_IN' && !userLoadedRef.current) {
          setMeInitialized(false);
        }
        setAuthError(null);
      }
    });

    return () => {
      cancelled = true;
      subscriptionData?.subscription?.unsubscribe();
    };
  }, []);

  const syncAuthMe = useCallback(async (accessToken, preferredTenantId = null) => {
    if (!accessToken) {
      userLoadedRef.current = false;
      setUser(null);
      setMemberships([]);
      setActiveTenantId(null);
      setMeInitialized(true);
      return [];
    }

    try {
      const data = await getAuthMe(accessToken);
      const nextUser = data?.user ?? null;
      const nextMemberships = Array.isArray(data?.memberships) ? data.memberships : [];
      const nextTenantId = resolveValidTenantId(nextMemberships, preferredTenantId);

      userLoadedRef.current = Boolean(nextUser);
      setUser(nextUser);
      setMemberships(nextMemberships);
      setActiveTenantId(nextTenantId);
      writeStoredTenantId(nextTenantId);
      setAuthError(null);
      return nextMemberships;
    } catch (err) {
      if (err?.status === 401) {
        userLoadedRef.current = false;
        setUser(null);
        setMemberships([]);
        setActiveTenantId(null);
      }
      setAuthError(err?.message || 'Failed to load workspace profile.');
      return [];
    } finally {
      setMeInitialized(true);
    }
  }, []);

  // Fetch /api/auth/me whenever the session token changes
  useEffect(() => {
    if (!sessionInitialized) return;
    if (!token) {
      userLoadedRef.current = false;
      setUser(null);
      setMemberships([]);
      setActiveTenantId(null);
      setMeInitialized(true);
      return;
    }

    let cancelled = false;
    if (!userLoadedRef.current) {
      setMeInitialized(false);
    }

    getAuthMe(token)
      .then((data) => {
        if (cancelled) return;
        const nextUser = data?.user ?? null;
        const nextMemberships = Array.isArray(data?.memberships) ? data.memberships : [];
        const nextTenantId = resolveValidTenantId(nextMemberships);

        userLoadedRef.current = Boolean(nextUser);
        setUser(nextUser);
        setMemberships(nextMemberships);
        setActiveTenantId(nextTenantId);
        writeStoredTenantId(nextTenantId);
        setAuthError(null);
        setMeInitialized(true);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          userLoadedRef.current = false;
          setUser(null);
          setMemberships([]);
          setActiveTenantId(null);
        }
        setAuthError(err?.message || 'Failed to load workspace profile.');
        setMeInitialized(true);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionInitialized, token]);

  const switchTenant = useCallback(
    (tenantId) => {
      if (!tenantId) return;
      const exists = memberships.some((m) => m.tenantId === tenantId);
      if (!exists) return;
      setActiveTenantId(tenantId);
      writeStoredTenantId(tenantId);
    },
    [memberships]
  );

  const refreshMemberships = useCallback(
    async (preferredTenantId = null) => {
      if (!token) return [];
      return syncAuthMe(token, preferredTenantId);
    },
    [token, syncAuthMe]
  );

  const signIn = useCallback(async (email, password) => {
    if (!isSupabaseBrowserConfigured || !supabase) {
      const err = new Error(
        supabaseConfigIssue ||
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      setAuthError(err.message);
      throw err;
    }

    setAuthError(null);
    let result;
    try {
      result = await supabase.auth.signInWithPassword({ email, password });
    } catch (networkErr) {
      const formatted = formatSupabaseAuthError(networkErr);
      setAuthError(formatted.message);
      throw formatted;
    }

    if (result.error) {
      const formatted = formatSupabaseAuthError(result.error);
      setAuthError(formatted.message);
      throw formatted;
    }
    if (result.data?.session) {
      if (isUserEmailUnverified(result.data.session.user)) {
        const err = new Error('Please verify your email address before signing in.');
        err.code = 'EMAIL_NOT_CONFIRMED';
        setSession(null);
        setAuthError(err.message);
        throw err;
      }
      setSession(result.data.session);
    }
    return result.data;
  }, []);

  const signUp = useCallback(async (email, password) => {
    if (!isSupabaseBrowserConfigured || !supabase) {
      const err = new Error(
        supabaseConfigIssue ||
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      setAuthError(err.message);
      throw err;
    }

    setAuthError(null);
    let result;
    try {
      result = await supabase.auth.signUp({ email, password });
    } catch (networkErr) {
      const formatted = formatSupabaseAuthError(networkErr);
      setAuthError(formatted.message);
      throw formatted;
    }

    if (result.error) {
      const formatted = formatSupabaseAuthError(result.error);
      setAuthError(formatted.message);
      throw formatted;
    }
    if (result.data?.session && !isUserEmailUnverified(result.data.session.user)) {
      setSession(result.data.session);
    } else if (result.data?.session && isUserEmailUnverified(result.data.session.user)) {
      setSession(null);
      return { ...result.data, session: null };
    }
    return result.data;
  }, []);

  const resendVerificationEmail = useCallback(async (email) => {
    if (!isSupabaseBrowserConfigured || !supabase) {
      const err = new Error(
        supabaseConfigIssue ||
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      setAuthError(err.message);
      throw err;
    }

    const trimmedEmail = typeof email === 'string' ? email.trim() : '';
    if (!trimmedEmail) {
      throw new Error('A valid email address is required to resend verification.');
    }

    if (typeof supabase.auth.resend !== 'function') {
      throw new Error('Verification email resend is unavailable in this client.');
    }

    let result;
    try {
      result = await supabase.auth.resend({
        type: 'signup',
        email: trimmedEmail
      });
    } catch (networkErr) {
      throw formatSupabaseAuthError(networkErr);
    }

    if (result?.error) {
      throw formatSupabaseAuthError(result.error);
    }

    return result?.data ?? {};
  }, []);

  const requestPasswordReset = useCallback(async (email) => {
    if (!isSupabaseBrowserConfigured || !supabase) {
      const err = new Error(
        supabaseConfigIssue ||
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      setAuthError(err.message);
      throw err;
    }

    const trimmedEmail = typeof email === 'string' ? email.trim() : '';
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('Enter a valid email address to reset your password.');
    }

    if (typeof supabase.auth.resetPasswordForEmail !== 'function') {
      throw new Error('Password reset is unavailable in this client.');
    }

    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/reset-password` : undefined;

    let result;
    try {
      result = await supabase.auth.resetPasswordForEmail(trimmedEmail, { redirectTo });
    } catch (networkErr) {
      throw formatSupabaseAuthError(networkErr);
    }

    if (result?.error) {
      throw formatSupabaseAuthError(result.error);
    }

    return result?.data ?? {};
  }, []);

  const updatePassword = useCallback(async (newPassword) => {
    if (!isSupabaseBrowserConfigured || !supabase) {
      const err = new Error(
        supabaseConfigIssue ||
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
      );
      setAuthError(err.message);
      throw err;
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    if (typeof supabase.auth.updateUser !== 'function') {
      throw new Error('Password update is unavailable in this client.');
    }

    let result;
    try {
      result = await supabase.auth.updateUser({ password: newPassword });
    } catch (networkErr) {
      throw formatSupabaseAuthError(networkErr);
    }

    if (result?.error) {
      throw formatSupabaseAuthError(result.error);
    }

    return result?.data ?? {};
  }, []);

  const signOut = useCallback(async () => {
    writeStoredTenantId(null);
    userLoadedRef.current = false;
    setSession(null);
    setUser(null);
    setMemberships([]);
    setActiveTenantId(null);
    setAuthError(null);
    setMeInitialized(true);

    if (isSupabaseBrowserConfigured && supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setAuthError(error.message);
        throw error;
      }
    }
  }, []);

  const activeTenant = useMemo(
    () => memberships.find((m) => m.tenantId === activeTenantId) ?? null,
    [memberships, activeTenantId]
  );

  const loading = !sessionInitialized || (Boolean(token) && !meInitialized);

  const value = useMemo(
    () => ({
      loading,
      session,
      token,
      user,
      memberships,
      activeTenantId,
      activeTenant,
      systemConfig,
      authError,
      isConfigured: isSupabaseBrowserConfigured,
      switchTenant,
      refreshMemberships,
      signIn,
      signUp,
      resendVerificationEmail,
      requestPasswordReset,
      updatePassword,
      signOut
    }),
    [
      loading,
      session,
      token,
      user,
      memberships,
      activeTenantId,
      activeTenant,
      systemConfig,
      authError,
      switchTenant,
      refreshMemberships,
      signIn,
      signUp,
      resendVerificationEmail,
      requestPasswordReset,
      updatePassword,
      signOut
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
