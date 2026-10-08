import { defineConfig } from '@playwright/test'

// Browser tests run against their own API (port 3100, prisma/e2e.db) and their own
// Vite server (port 5174), so they never touch the development database.
const API_PORT = 3100
const WEB_PORT = 5174

export default defineConfig({
  testDir: './e2e',
  // The tests share one database and build on each other's data.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    // Uses the installed Chrome; run `npx playwright install chromium` and drop this line to use the bundled browser.
    channel: 'chrome',
    locale: 'vi-VN',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node ../e2e/reset-db.mjs && npx prisma migrate deploy && npx nest start',
      cwd: './backend',
      url: `http://localhost:${API_PORT}/api/v1/settings`,
      env: { PORT: String(API_PORT), DATABASE_URL: 'file:./e2e.db' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: './frontend',
      url: `http://localhost:${WEB_PORT}`,
      env: { VITE_API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
