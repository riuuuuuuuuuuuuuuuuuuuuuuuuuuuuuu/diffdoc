import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Screen tests only (apps/web/src/*.test.tsx). Kept apart from vite.config.ts so
// the production build and its Content-Security-Policy plugin are untouched.
export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] },
});
