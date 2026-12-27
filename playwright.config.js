import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  timeout: 30000,
  expect: {
    timeout: 8000
  },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    channel: 'msedge',
    headless: true,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure'
  },
  webServer: {
    command: 'npm --prefix frontend run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
    env: {
      VITE_API_BASE_URL: 'http://127.0.0.1:4000',
      VITE_SUPABASE_URL: 'https://mock-campusdrive.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'mock-anon-key-for-e2e'
    }
  }
});
