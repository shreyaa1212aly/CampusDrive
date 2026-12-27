import { Router } from 'express';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { requireTenantMember as defaultRequireTenantMember } from '../middleware/tenantContext.js';
import { AppError } from '../middleware/errorHandler.js';
import { versionService as defaultVersionService } from '../services/versionService.js';
import { shareService as defaultShareService } from '../services/shareService.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertValidFileId(fileId) {
  if (typeof fileId !== 'string' || !UUID_REGEX.test(fileId.trim())) {
    throw new AppError(400, 'Invalid file ID format.', 'INVALID_FILE_ID');
  }
  return fileId.trim().toLowerCase();
}

/**
 * Factory for file versioning and public share-link routes.
 * Uses :fileId as the route param so tenantContext.js does not mistake
 * the file ID for a tenant ID in req.params.id.
 */
export function createShareRoutes({
  requireAuth = defaultRequireAuth,
  requireTenantMember = defaultRequireTenantMember,
  version = defaultVersionService,
  share = defaultShareService
} = {}) {
  const router = Router();

  router.get(
    '/api/files/:fileId/versions',
    requireAuth,
    requireTenantMember,
    async (req, res, next) => {
      try {
        const fileId = assertValidFileId(req.params.fileId);
        const result = await version.listVersions(req.tenant.id, fileId);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/api/files/:fileId/restore',
    requireAuth,
    requireTenantMember,
    async (req, res, next) => {
      try {
        const fileId = assertValidFileId(req.params.fileId);
        const result = await version.restoreVersion({
          tenantId: req.tenant.id,
          fileId,
          versionId: req.body?.versionId,
          actorId: req.user.id,
          actorEmail: req.user.email
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/api/files/:fileId/share',
    requireAuth,
    requireTenantMember,
    async (req, res, next) => {
      try {
        const fileId = assertValidFileId(req.params.fileId);
        const host = typeof req.get === 'function' ? req.get('host') : req.headers?.host;
        const baseUrl = host ? `${req.protocol}://${host}` : '';
        const result = await share.createShareLink({
          tenantId: req.tenant.id,
          fileId,
          actorId: req.user.id,
          actorEmail: req.user.email,
          baseUrl
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/api/tenants/:id/shares',
    requireAuth,
    requireTenantMember,
    async (req, res, next) => {
      try {
        const host = typeof req.get === 'function' ? req.get('host') : req.headers?.host;
        const baseUrl = host ? `${req.protocol}://${host}` : '';
        const result = await share.listTenantShares(req.tenant.id, { baseUrl });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get('/s/:token/meta', async (req, res, next) => {
    try {
      const meta = await share.resolveShareLink(req.params.token, { recordDownload: false });
      res.status(200).json(meta);
    } catch (err) {
      next(err);
    }
  });

  router.get('/s/:token', async (req, res, next) => {
    try {
      const result = await share.resolveShareLink(req.params.token, { recordDownload: true });
      if (req.query?.format === 'json') {
        return res.status(200).json({
          downloadUrl: result.signedUrl,
          fileName: result.fileName,
          expiresAt: result.expiresAt
        });
      }
      return res.redirect(302, result.signedUrl);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

const shareRoutes = createShareRoutes();
export default shareRoutes;
