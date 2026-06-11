import { defineConfig } from 'vitest/config';

// Storage contract tests against real Postgres. Requires the database to be up
// (`docker compose up -d`) — the suite fails loudly rather than skipping.
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/tests/**/*.pg.test.ts'],
    setupFiles: ['src/tests/setup-env.ts'],
    testTimeout: 30000,
  },
});
