import { defineConfig, devices } from '@playwright/test';

/**
 * Real end-to-end config: NO route mocking. This EXPECTS an already-running
 * stack — web dev server on 5173, the Mastra server on 4111, and Postgres up.
 * It does not boot anything; `webServer.reuseExistingServer` is true with a
 * short timeout so a missing app fails fast with a clear "not reachable" error
 * instead of trying to start (and waiting on) a dev server.
 *
 * Model turns take 10–30s, so timeouts here are deliberately generous.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /fullstack\.spec\.ts$/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
  timeout: 120_000,
  expect: { timeout: 45_000 },
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium-headless-shell',
      use: {
        ...devices['Desktop Chrome'],
        channel: undefined,
        // executablePath lives under launchOptions, not directly on `use`.
        launchOptions: { executablePath: undefined },
      },
    },
  ],
  webServer: {
    // Expect the dev server to already be running. If it isn't, this command is
    // a no-op probe that fails almost immediately, surfacing a clear error.
    command:
      'node -e "require(\'node:http\').get(\'http://localhost:5173\',()=>process.exit(0)).on(\'error\',()=>{console.error(\'\\nWeb dev server not reachable on :5173. Start the full stack (web on 5173, server on 4111, Postgres) before running the fullstack e2e.\');process.exit(1)})"',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 10_000,
  },
});
