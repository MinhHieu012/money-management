import { defineConfig } from '@playwright/test'

// Browser tests run the web app on its own Vite server (port 5174). The app needs nothing
// else: its data lives in the browser, and each run starts from the data of a first start
// (see e2e/fixtures.ts).
const WEB_PORT = 5174

export default defineConfig({
  testDir: './e2e',
  // The tests share the app's data and build on each other's.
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
  webServer: {
    command: `npx vite --port ${WEB_PORT} --strictPort`,
    cwd: './frontend',
    url: `http://localhost:${WEB_PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
