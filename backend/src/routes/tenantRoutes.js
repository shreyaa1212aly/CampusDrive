import { Router } from 'express';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import {
  requireTenantMember as defaultRequireTenantMember,
  requireTenantOwner as defaultRequireTenantOwner
} from '../middleware/tenantContext.js';
import { tenantService as defaultTenantService } from '../services/tenantService.js';

/**
 * Factory for tenant management routes.
 * Supports dependency injection for clean unit/integration testing.
 */
export function createTenantRoutes({
  requireAuth = defaultRequireAuth,
  requireTenantMember = defaultRequireTenantMember,
  requireTenantOwner = defaultRequireTenantOwner,
  service = defaultTenantService
} = {}) {
  const router = Router();

  router.post('/api/tenants', requireAuth, async (req, res, next) => {
    try {
      const result = await service.createTenant({
        userId: req.user.id,
        userEmail: req.user.email,
        name: req.body?.name,
        type: req.body?.type
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/tenants/join', requireAuth, async (req, res, next) => {
    try {
      const result = await service.joinTenantByInviteCode({
        userId: req.user.id,
        userEmail: req.user.email,
        inviteCode: req.body?.inviteCode
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/api/tenants/:id/invite/regenerate',
    requireAuth,
    requireTenantMember,
    requireTenantOwner,
    async (req, res, next) => {
      try {
        const result = await service.regenerateInviteCode({
          tenantId: req.tenant.id
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/api/tenants/:id/usage', requireAuth, requireTenantMember, async (req, res, next) => {
    try {
      const result = await service.getTenantUsage(req.tenant.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/api/tenants/:id/activity',
    requireAuth,
    requireTenantMember,
    async (req, res, next) => {
      try {
        const result = await service.getTenantActivity(req.tenant.id, {
          action: req.query?.action,
          limit: req.query?.limit
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/tenants/:id/members',
    requireAuth,
    requireTenantMember,
    async (req, res, next) => {
      try {
        const result = await service.getTenantMembers(req.tenant.id);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

const tenantRoutes = createTenantRoutes();
export default tenantRoutes;
