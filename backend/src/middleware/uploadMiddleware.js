import multer from 'multer';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';

const MAX_BUFFER_BYTES = SYSTEM_CONFIG.TENANT_QUOTA_BYTES * 2;

const uploadSingleFile = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_BUFFER_BYTES,
    files: 1
  }
}).single('file');

/**
 * In-memory multipart upload middleware (never writes files to disk).
 * Allows slightly oversized uploads up to 2x quota so fileService can
 * return exact quota metrics before capping extreme payloads.
 */
export function uploadMiddleware(req, res, next) {
  uploadSingleFile(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new AppError(
              413,
              `Uploaded file exceeds maximum request payload limit (${MAX_BUFFER_BYTES} bytes).`,
              'LIMIT_FILE_SIZE'
            )
          );
        }
        return next(new AppError(400, err.message, err.code || 'UPLOAD_ERROR'));
      }
      return next(err);
    }

    if (!req.file) {
      return next(new AppError(400, 'File upload is required in the "file" field.', 'FILE_REQUIRED'));
    }

    return next();
  });
}

export default uploadMiddleware;
