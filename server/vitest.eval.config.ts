import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['evals/**/*.eval.ts'],
    testTimeout: 120000,
    // Evals run sequentially to avoid hitting rate limits
    maxConcurrency: 1,
  },
});
