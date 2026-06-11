import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // The unmocked fullstack spec runs only via playwright.fullstack.config.ts.
  testIgnore: /fullstack\.spec\.ts$/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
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
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
