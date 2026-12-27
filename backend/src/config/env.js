import dotenv from 'dotenv';
import { execSync } from 'node:child_process';
import { SYSTEM_CONFIG } from './systemConfig.js';

dotenv.config();

function resolveCommitSha() {
  const fromEnv =
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.GIT_COMMIT_SHA;

  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim().slice(0, 7);
  }

  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local-dev';
  }
}

export const env = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  studentRollNo: process.env.STUDENT_ROLL_NO || 'UNSET_ROLL_NO',
  commitSha: resolveCommitSha(),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  storageBucket: process.env.SUPABASE_STORAGE_BUCKET || SYSTEM_CONFIG.DEFAULT_STORAGE_BUCKET,
  hfApiToken: process.env.HF_API_TOKEN || '',
  hfSummaryModel: process.env.HF_SUMMARY_MODEL || 'facebook/bart-large-cnn'
};

export function isSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey && env.supabaseServiceRoleKey);
}
