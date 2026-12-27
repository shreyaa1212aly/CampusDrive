import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';

/**
 * Computes the lowercase hexadecimal SHA-256 digest of an in-memory Buffer.
 */
export function computeSha256(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    throw new AppError(400, 'A valid file buffer is required to compute SHA-256.', 'INVALID_BUFFER');
  }

  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export default computeSha256;
