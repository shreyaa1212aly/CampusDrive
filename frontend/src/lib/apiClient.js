const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, message, code = 'API_ERROR', details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function parseErrorPayload(payload, status) {
  const message =
    (typeof payload === 'object' && payload?.error) ||
    `Request failed with status ${status}`;
  const code = (typeof payload === 'object' && payload?.code) || 'REQUEST_FAILED';
  const details = typeof payload === 'object' ? payload?.details || null : null;
  return new ApiError(status, message, code, details);
}

function tryParseJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return null;
  }
  try {
    return JSON.parse(rawText);
  } catch {
    return rawText;
  }
}

/**
 * Stateless API client that attaches the Supabase Auth JWT
 * and the active tenant ID header on every authenticated request.
 */
export async function apiRequest(path, { method = 'GET', token, tenantId, body, isFormData = false } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (tenantId) {
    headers['X-Tenant-Id'] = tenantId;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch (networkErr) {
    throw new ApiError(
      0,
      `Unable to reach the CampusDrive API server (${API_BASE_URL}). Verify the backend is running and CORS allows this origin.`,
      'NETWORK_ERROR',
      { cause: networkErr?.message || 'Network request failed' }
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();
  const payload = contentType.includes('application/json')
    ? tryParseJson(rawText)
    : rawText;

  if (!response.ok) {
    throw parseErrorPayload(payload, response.status);
  }

  return payload;
}

/**
 * Uploads FormData via XMLHttpRequest to emit real 0..100% progress updates
 * while normalizing server error payloads into ApiError instances.
 */
export function uploadWithProgress(path, { method = 'POST', token, tenantId, formData, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API_BASE_URL}${path}`);

    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    if (tenantId) {
      xhr.setRequestHeader('X-Tenant-Id', tenantId);
    }

    if (xhr.upload && typeof onProgress === 'function') {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          const percent = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      const payload = tryParseJson(xhr.responseText);

      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof onProgress === 'function') {
          onProgress(100);
        }
        resolve(payload);
        return;
      }

      reject(parseErrorPayload(payload, xhr.status));
    };

    xhr.onerror = () => {
      reject(new ApiError(0, 'Network error while uploading file.', 'NETWORK_ERROR', null));
    };

    xhr.onabort = () => {
      reject(new ApiError(0, 'Upload was cancelled.', 'UPLOAD_ABORTED', null));
    };

    xhr.send(formData);
  });
}

export { API_BASE_URL };
