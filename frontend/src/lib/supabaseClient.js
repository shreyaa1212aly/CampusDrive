import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

function validateSupabaseBrowserConfig(url, anonKey) {
  if (!url || !anonKey) {
    return 'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env and restart Vite.';
  }
  if (url.includes('your-project-ref') || anonKey.includes('your-supabase-anon-key')) {
    return 'frontend/.env still contains placeholder Supabase values. Replace VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY with your real Supabase project values and restart Vite.';
  }
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return 'VITE_SUPABASE_URL must start with https:// or http://.';
    }
  } catch {
    return 'VITE_SUPABASE_URL is not a valid URL. Check frontend/.env and restart Vite.';
  }
  return null;
}

export const supabaseConfigIssue = validateSupabaseBrowserConfig(supabaseUrl, supabaseAnonKey);
export const isSupabaseBrowserConfigured = supabaseConfigIssue === null;

export const supabase = isSupabaseBrowserConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;
