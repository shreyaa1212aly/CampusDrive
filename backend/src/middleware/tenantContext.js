import { getSupabaseAdmin } from '../config/supabase.js';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from './errorHandler.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readHeader(req, name) {
  if (typeof req.header === 'function') {
    return req.header(name);
  }
  const headers = req.headers || {};
  return headers[name.toLowerCase()] ?? headers[name];
}

/**
 * Checks that req.tenant has the owner role.
 * Must run after requireTenantMember.
 */
export function requireTenantOwner(req, _res, next) {
  if (req.tenant?.role !== SYSTEM_CONFIG.ROLES.OWNER) {
    return next(new AppError(403, 'Owner role required for this action.', 'OWNER_REQUIRED'));
  }
  return next();
}

/**
 * Factory for tenant isolation middleware.
 * Verifies tenant_members membership for req.user.id in PostgreSQL.
 */
export function createTenantMiddleware(supabaseAdminProvider = getSupabaseAdmin) {
  async function requireTenantMember(req, _res, next) {
    try {
      if (!req.user?.id) {
        throw new AppError(401, 'Authentication is required.', 'AUTH_REQUIRED');
      }

      const rawParamId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
      const rawHeaderValue = readHeader(req, 'X-Tenant-Id');
      const rawHeaderId = typeof rawHeaderValue === 'string' ? rawHeaderValue.trim() : '';

      // Prevent cross-tenant header/path confusion attacks
      if (rawParamId && rawHeaderId && rawParamId.toLowerCase() !== rawHeaderId.toLowerCase()) {
        throw new AppError(403, 'You do not have access to this tenant.', 'TENANT_ACCESS_DENIED');
      }

      const candidateTenantId = rawParamId || rawHeaderId;
      if (!candidateTenantId) {
        throw new AppError(400, 'Tenant ID is required.', 'TENANT_ID_REQUIRED');
      }

      if (!UUID_REGEX.test(candidateTenantId)) {
        throw new AppError(400, 'Invalid tenant ID format.', 'INVALID_TENANT_ID');
      }

      const tenantId = candidateTenantId.toLowerCase();
      const supabaseAdmin = supabaseAdminProvider();

      const { data: membership, error } = await supabaseAdmin
        .from('tenant_members')
        .select('id, tenant_id, user_id, role')
        .eq('tenant_id', tenantId)
        .eq('user_id', req.user.id)
        .maybeSingle();

      if (error) {
        throw error;
      }

      if (!membership) {
        throw new AppError(403, 'You do not have access to this tenant.', 'TENANT_ACCESS_DENIED');
      }

      req.tenant = {
        id: tenantId,
        role: membership.role,
        membershipId: membership.id
      };

      next();
    } catch (err) {
      next(err);
    }
  }

  return {
    requireTenantMember,
    requireTenantOwner
  };
}

const defaultTenantMiddleware = createTenantMiddleware();
export const requireTenantMember = defaultTenantMiddleware.requireTenantMember;
export default requireTenantMember;
