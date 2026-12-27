export const DEFAULT_SYSTEM_CONFIG = Object.freeze({
  problemNumber: 3,
  quotaMb: 15,
  quotaBytes: 15 * 1024 * 1024,
  shareExpiryMinutes: 10,
  shareExpirySeconds: 600,
  maxVersionsKept: 3,
  allowedExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx'],
  allowedMimeTypes: [
    'application/pdf',
    'image/png',
    'image/jpeg',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
});

export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatExactBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value)) return '0 bytes';
  return `${Math.max(0, Math.round(value)).toLocaleString()} bytes`;
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatRelativeTime(isoString) {
  if (!isoString) return '—';
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.round((ts - Date.now()) / 1000);
  const absSec = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

  if (absSec < 60) return rtf.format(diffSec, 'second');
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');
  const diffHour = Math.round(diffMin / 60);
  if (Math.abs(diffHour) < 24) return rtf.format(diffHour, 'hour');
  const diffDay = Math.round(diffHour / 24);
  return rtf.format(diffDay, 'day');
}

export function getExtension(fileNameOrExt = '') {
  const str = String(fileNameOrExt).trim().toLowerCase();
  if (!str) return '';
  if (!str.includes('.')) return str;
  return str.split('.').pop() || '';
}

export function normalizeFileCategory(extensionOrMime = '') {
  const val = String(extensionOrMime).toLowerCase();
  if (val === 'pdf' || val.includes('pdf')) return 'PDF';
  if (val === 'png' || val.includes('png')) return 'PNG';
  if (val === 'jpg' || val === 'jpeg' || val.includes('jpeg')) return 'JPG';
  if (val === 'docx' || val.includes('wordprocessingml')) return 'DOCX';
  return val.toUpperCase() || 'FILE';
}

export function getFileBadgeClass(category) {
  switch (normalizeFileCategory(category)) {
    case 'PDF':
      return 'badge-rose';
    case 'PNG':
      return 'badge-cyan';
    case 'JPG':
      return 'badge-violet';
    case 'DOCX':
      return 'badge-emerald';
    default:
      return 'badge-amber';
  }
}

export function isPreviewableFile(extension, mimeType = '') {
  const ext = getExtension(extension);
  if (['pdf', 'png', 'jpg', 'jpeg'].includes(ext)) return true;
  const mime = String(mimeType).toLowerCase();
  return mime === 'application/pdf' || mime === 'image/png' || mime === 'image/jpeg';
}

export function formatCountdown(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return 'Expired';
  const remainingMs = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 'Expired';
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
