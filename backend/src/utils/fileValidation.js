import path from 'node:path';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';

const UNSUPPORTED_TYPE_MESSAGE =
  'Only PDF, PNG, JPG, and DOCX files are allowed (file content must match extension).';

const EXTENSION_RULES = Object.freeze({
  pdf: {
    canonicalMime: 'application/pdf',
    acceptedMimes: ['application/pdf'],
    validateMagic: (buf) => startsWithBytes(buf, [0x25, 0x50, 0x44, 0x46, 0x2d]) // %PDF-
  },
  png: {
    canonicalMime: 'image/png',
    acceptedMimes: ['image/png'],
    validateMagic: (buf) =>
      startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  },
  jpg: {
    canonicalMime: 'image/jpeg',
    acceptedMimes: ['image/jpeg', 'image/jpg'],
    validateMagic: (buf) => startsWithBytes(buf, [0xff, 0xd8, 0xff])
  },
  jpeg: {
    canonicalMime: 'image/jpeg',
    acceptedMimes: ['image/jpeg', 'image/jpg'],
    validateMagic: (buf) => startsWithBytes(buf, [0xff, 0xd8, 0xff])
  },
  docx: {
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    acceptedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ],
    validateMagic: (buf) =>
      startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04]) &&
      buf.includes('[Content_Types].xml') &&
      buf.includes('word/')
  }
});

function startsWithBytes(buffer, signature) {
  if (!Buffer.isBuffer(buffer) || buffer.length < signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer[i] !== signature[i]) {
      return false;
    }
  }
  return true;
}

function sanitizeFilename(originalname) {
  const normalized = String(originalname || '').replace(/\\/g, '/');
  return path.basename(normalized).trim();
}

/**
 * Validates an uploaded Multer file object by sanitizing its filename,
 * checking its extension against SYSTEM_CONFIG.ALLOWED_EXTENSIONS, verifying
 * declared MIME (when non-generic), and inspecting magic bytes / structure.
 */
export function validateUploadedFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new AppError(400, 'A file upload is required.', 'FILE_REQUIRED');
  }

  const fileName = sanitizeFilename(file.originalname);
  if (!fileName || fileName === '.' || fileName === '..' || fileName.includes('\0')) {
    throw new AppError(400, 'A valid file name is required.', 'INVALID_FILE_NAME');
  }

  const extension = path.extname(fileName).replace(/^\./, '').toLowerCase();
  const rule = EXTENSION_RULES[extension];

  if (!extension || !SYSTEM_CONFIG.ALLOWED_EXTENSIONS.includes(extension) || !rule) {
    throw new AppError(400, UNSUPPORTED_TYPE_MESSAGE, 'UNSUPPORTED_FILE_TYPE');
  }

  const declaredMime =
    typeof file.mimetype === 'string'
      ? file.mimetype.split(';')[0].trim().toLowerCase()
      : '';

  if (
    declaredMime &&
    declaredMime !== 'application/octet-stream' &&
    !rule.acceptedMimes.includes(declaredMime)
  ) {
    throw new AppError(400, UNSUPPORTED_TYPE_MESSAGE, 'UNSUPPORTED_FILE_TYPE');
  }

  if (file.buffer.length === 0 || !rule.validateMagic(file.buffer)) {
    throw new AppError(400, UNSUPPORTED_TYPE_MESSAGE, 'UNSUPPORTED_FILE_TYPE');
  }

  if (!SYSTEM_CONFIG.ALLOWED_MIME_TYPES.includes(rule.canonicalMime)) {
    throw new AppError(400, UNSUPPORTED_TYPE_MESSAGE, 'UNSUPPORTED_FILE_TYPE');
  }

  return {
    fileName,
    extension,
    mimeType: rule.canonicalMime,
    sizeBytes: file.buffer.length
  };
}

export default validateUploadedFile;
