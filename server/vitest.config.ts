import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
    exclude: ['src/tests/**/*.eval.ts'],
    setupFiles: ['src/tests/setup-env.ts'],
    testTimeout: 30000,
  },
});
