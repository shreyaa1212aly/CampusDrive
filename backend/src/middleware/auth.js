import { getSupabaseAdmin } from '../config/supabase.js';
import { AppError } from './errorHandler.js';

function readHeader(req, name) {
  if (typeof req.header === 'function') {
    return req.header(name);
  }
  const headers = req.headers || {};
  return headers[name.toLowerCase()] ?? headers[name];
}

function extractBearerToken(authHeader) {
  if (typeof authHeader !== 'string') {
    return null;
  }

  const trimmed = authHeader.trim();
  const match = /^Bearer\s+(\S+)$/i.exec(trimmed);
  return match ? match[1] : null;
}

/**
 * Factory for authentication middleware.
 * Accepts a supabaseAdminProvider for dependency injection in tests.
 */
export function createAuthMiddleware(supabaseAdminProvider = getSupabaseAdmin) {
  return async function requireAuth(req, _res, next) {
    try {
      const authHeader = readHeader(req, 'Authorization');
      const token = extractBearerToken(authHeader);

      if (!token) {
        throw new AppError(401, 'Authorization Bearer token is required.', 'AUTH_REQUIRED');
      }

      const supabaseAdmin = supabaseAdminProvider();
      const { data, error } = await supabaseAdmin.auth.getUser(token);

      if (error || !data?.user?.id) {
        throw new AppError(401, 'Invalid or expired authentication token.', 'INVALID_TOKEN');
      }

      // Reject real unverified Supabase accounts even if a token is somehow presented.
      if (data.user.email_confirmed_at === null) {
        throw new AppError(
          403,
          'Email verification is required before accessing CampusDrive.',
          'EMAIL_NOT_VERIFIED'
        );
      }

      // Never trust user_metadata for roles or tenant membership; only attach identity.
      req.user = {
        id: data.user.id,
        email: data.user.email ?? null
      };
      req.accessToken = token;

      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireAuth = createAuthMiddleware();
export default requireAuth;
