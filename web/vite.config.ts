/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/chat': {
        target: 'http://localhost:4111',
        changeOrigin: true,
      },
      '/api': {
        target: 'http://localhost:4111',
        changeOrigin: true,
      },
    },
  },
  // Pure-logic unit layer: node environment, no jsdom, colocated *.test.ts.
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
