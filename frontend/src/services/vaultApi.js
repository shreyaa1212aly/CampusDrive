import { API_BASE_URL, apiRequest, uploadWithProgress } from '../lib/apiClient.js';

export function getSystemConfig() {
  return apiRequest('/api/config');
}

export function getHealth() {
  return apiRequest('/health');
}

export function getAuthMe(token) {
  return apiRequest('/api/auth/me', { token });
}

export function createTenant(token, { name, type }) {
  return apiRequest('/api/tenants', {
    method: 'POST',
    token,
    body: { name, type }
  });
}

export function joinTenant(token, { inviteCode }) {
  return apiRequest('/api/tenants/join', {
    method: 'POST',
    token,
    body: { inviteCode }
  });
}

export function regenerateInviteCode(token, tenantId) {
  return apiRequest(`/api/tenants/${tenantId}/invite/regenerate`, {
    method: 'POST',
    token,
    tenantId
  });
}

export function getTenantUsage(token, tenantId) {
  return apiRequest(`/api/tenants/${tenantId}/usage`, {
    token,
    tenantId
  });
}

export function getTenantActivity(token, tenantId, { action, limit } = {}) {
  const params = new URLSearchParams();
  if (action && action !== 'all') {
    params.set('action', action);
  }
  if (limit !== undefined && limit !== null && limit !== '') {
    params.set('limit', String(limit));
  }
  const query = params.toString();
  const path = query
    ? `/api/tenants/${tenantId}/activity?${query}`
    : `/api/tenants/${tenantId}/activity`;

  return apiRequest(path, {
    token,
    tenantId
  });
}

export function getTenantMembers(token, tenantId) {
  return apiRequest(`/api/tenants/${tenantId}/members`, {
    token,
    tenantId
  });
}

export function getTenantShares(token, tenantId) {
  return apiRequest(`/api/tenants/${tenantId}/shares`, {
    token,
    tenantId
  });
}

export function listFiles(token, tenantId) {
  return apiRequest('/api/files', {
    token,
    tenantId
  });
}

export function uploadFile(token, tenantId, file, onProgress) {
  const formData = new FormData();
  formData.append('file', file);

  return uploadWithProgress('/api/files', {
    method: 'POST',
    token,
    tenantId,
    formData,
    onProgress
  });
}

export function getDownloadUrl(token, tenantId, fileId) {
  return apiRequest(`/api/files/${fileId}/download`, {
    token,
    tenantId
  });
}

export function getPreviewUrl(token, tenantId, fileId) {
  return apiRequest(`/api/files/${fileId}/preview`, {
    token,
    tenantId
  });
}

export function deleteFile(token, tenantId, fileId) {
  return apiRequest(`/api/files/${fileId}`, {
    method: 'DELETE',
    token,
    tenantId
  });
}

export function listVersions(token, tenantId, fileId) {
  return apiRequest(`/api/files/${fileId}/versions`, {
    token,
    tenantId
  });
}

export function restoreVersion(token, tenantId, fileId, versionId) {
  return apiRequest(`/api/files/${fileId}/restore`, {
    method: 'POST',
    token,
    tenantId,
    body: { versionId }
  });
}

export function createShareLink(token, tenantId, fileId) {
  return apiRequest(`/api/files/${fileId}/share`, {
    method: 'POST',
    token,
    tenantId
  });
}

export function getShareMeta(token) {
  return apiRequest(`/s/${encodeURIComponent(token)}/meta`);
}

export function getPublicDownloadUrl(token) {
  return `${API_BASE_URL}/s/${encodeURIComponent(token)}`;
}

/**
 * Formats a byte count into a human-readable string (B, KB, MB, GB).
 */
export function formatBytes(bytes) {
  const numeric = Number(bytes);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(Math.floor(Math.log(numeric) / Math.log(1024)), units.length - 1);
  if (exponent === 0) {
    return `${Math.round(numeric)} B`;
  }
  const value = numeric / 1024 ** exponent;
  const decimals = exponent === 1 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[exponent]}`;
}

/**
 * Formats remaining milliseconds into a zero-padded MM:SS countdown string.
 * Returns "00:00" when remaining time is zero or negative.
 */
export function formatCountdown(remainingMs) {
  const numeric = Number(remainingMs);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return '00:00';
  }
  const totalSeconds = Math.ceil(numeric / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
