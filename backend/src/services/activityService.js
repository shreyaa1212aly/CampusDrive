import { getSupabaseAdmin } from '../config/supabase.js';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { AppError } from '../middleware/errorHandler.js';

function resolveClient(provider) {
  return typeof provider === 'function' ? provider() : provider;
}

/**
 * Factory for immutable tenant audit logging service.
 * Accepts a supabaseAdminProvider for unit test dependency injection.
 */
export function createActivityService(supabaseAdminProvider = getSupabaseAdmin) {
  async function logActivity({
    tenantId,
    fileId = null,
    fileName,
    action,
    actorId = null,
    actorEmail,
    metadata = {}
  }) {
    if (!tenantId) {
      throw new AppError(400, 'tenantId is required for activity logging.', 'TENANT_ID_REQUIRED');
    }

    const normalizedAction = typeof action === 'string' ? action.trim().toLowerCase() : '';
    if (!SYSTEM_CONFIG.ACTIVITY_ACTIONS.includes(normalizedAction)) {
      throw new AppError(400, `Unsupported activity action: ${action}`, 'INVALID_ACTIVITY_ACTION');
    }

    const safeFileName = typeof fileName === 'string' && fileName.trim() ? fileName.trim() : null;
    if (!safeFileName) {
      throw new AppError(400, 'fileName is required for activity logging.', 'INVALID_FILE_NAME');
    }

    const supabaseAdmin = resolveClient(supabaseAdminProvider);
    const payload = {
      tenant_id: tenantId,
      file_id: fileId ?? null,
      file_name: safeFileName,
      action: normalizedAction,
      actor_id: actorId ?? null,
      actor_email:
        typeof actorEmail === 'string' && actorEmail.trim() ? actorEmail.trim() : 'unknown',
      metadata: metadata && typeof metadata === 'object' ? metadata : {}
    };

    const { data, error } = await supabaseAdmin
      .from('activity_logs')
      .insert(payload)
      .select()
      .single();

    if (error) {
      throw error;
    }

    return data;
  }

  return {
    logActivity
  };
}

export const activityService = createActivityService();
export default activityService;
