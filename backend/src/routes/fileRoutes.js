import { Router } from 'express';
import { AppError } from '../middleware/errorHandler.js';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { requireTenantMember as defaultRequireTenantMember } from '../middleware/tenantContext.js';
import { uploadMiddleware as defaultUploadMiddleware } from '../middleware/uploadMiddleware.js';
import { fileService as defaultFileService } from '../services/fileService.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Prevents requireTenantMember from misinterpreting a route's :id file UUID
 * as a tenant ID param when both :id (file) and X-Tenant-Id (tenant) exist.
 */
function wrapTenantMemberForFileRoute(requireTenantMember) {
  return (req, res, next) => {
    const hasFileIdParam = req.params && Object.prototype.hasOwnProperty.call(req.params, 'id');
    const savedId = hasFileIdParam ? req.params.id : undefined;

    if (hasFileIdParam) {
      delete req.params.id;
    }

    return requireTenantMember(req, res, (err) => {
      if (hasFileIdParam) {
        req.params.id = savedId;
      }
      next(err);
    });
  };
}

function validateFileIdParam(req, _res, next) {
  const rawId = typeof req.params?.id === 'string' ? req.params.id.trim() : '';
  if (!UUID_REGEX.test(rawId)) {
    return next(new AppError(400, 'Invalid file ID format.', 'INVALID_FILE_ID'));
  }
  req.params.id = rawId.toLowerCase();
  return next();
}

/**
 * Factory for core file vault routes.
 * Supports dependency injection for clean unit/integration testing.
 */
export function createFileRoutes({
  requireAuth = defaultRequireAuth,
  requireTenantMember = defaultRequireTenantMember,
  uploadMiddleware = defaultUploadMiddleware,
  service = defaultFileService
} = {}) {
  const router = Router();
  const tenantMemberForFileRoute = wrapTenantMemberForFileRoute(requireTenantMember);

  router.post(
    '/api/files',
    requireAuth,
    requireTenantMember,
    uploadMiddleware,
    async (req, res, next) => {
      try {
        const result = await service.uploadFile({
          tenantId: req.tenant.id,
          userId: req.user.id,
          userEmail: req.user.email,
          file: req.file
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/api/files', requireAuth, requireTenantMember, async (req, res, next) => {
    try {
      const result = await service.listFiles(req.tenant.id);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/api/files/:id/download',
    requireAuth,
    tenantMemberForFileRoute,
    validateFileIdParam,
    async (req, res, next) => {
      try {
        const result = await service.getDownloadUrl({
          tenantId: req.tenant.id,
          fileId: req.params.id,
          userId: req.user.id,
          userEmail: req.user.email
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/files/:id/preview',
    requireAuth,
    tenantMemberForFileRoute,
    validateFileIdParam,
    async (req, res, next) => {
      try {
        const result = await service.getPreviewUrl({
          tenantId: req.tenant.id,
          fileId: req.params.id
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/api/files/:id',
    requireAuth,
    tenantMemberForFileRoute,
    validateFileIdParam,
    async (req, res, next) => {
      try {
        const result = await service.deleteFile({
          tenantId: req.tenant.id,
          fileId: req.params.id,
          userId: req.user.id,
          userEmail: req.user.email
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}

const fileRoutes = createFileRoutes();
export default fileRoutes;
