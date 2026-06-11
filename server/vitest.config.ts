import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
    // *.pg.test.ts are storage contract tests — explicit `npm run test:integration`.
    exclude: ['src/tests/**/*.eval.ts', 'src/tests/**/*.pg.test.ts'],
    setupFiles: ['src/tests/setup-env.ts'],
    testTimeout: 30000,
  },
});
