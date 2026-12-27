import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

const clientOptions = {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
};

let adminClient = null;

/**
 * Returns a stateless Supabase service-role client for server-side
 * operations (Storage signed URLs, public share-token resolution, quota checks).
 * Always enforce tenant isolation in middleware/services before calling.
 */
export function getSupabaseAdmin() {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    throw new Error('Supabase server environment variables are missing.');
  }

  if (!adminClient) {
    adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, clientOptions);
  }
  return adminClient;
}

/**
 * Returns a per-request Supabase client scoped to the caller's JWT so
 * PostgreSQL Row-Level Security (RLS) policies apply natively.
 */
export function createUserSupabaseClient(accessToken) {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw new Error('Supabase client environment variables are missing.');
  }

  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    ...clientOptions,
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  });
}
