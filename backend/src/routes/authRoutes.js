import { Router } from 'express';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { tenantService as defaultTenantService } from '../services/tenantService.js';

/**
 * Factory for authentication routes.
 * Supports dependency injection for clean unit/integration testing.
 */
export function createAuthRoutes({
  requireAuth = defaultRequireAuth,
  service = defaultTenantService
} = {}) {
  const router = Router();

  router.get('/api/auth/me', requireAuth, async (req, res, next) => {
    try {
      const { memberships } = await service.getUserMemberships(req.user.id);
      res.status(200).json({
        user: req.user,
        memberships
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const authRoutes = createAuthRoutes();
export default authRoutes;
