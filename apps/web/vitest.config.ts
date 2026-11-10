import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Screen tests only (apps/web/src/*.test.tsx). Kept apart from vite.config.ts so
// the production build and its Content-Security-Policy plugin are untouched.
//
// The test timeout is 15 s, stated here so it does not depend on Vitest's default
// (5 s). The picture view's tests draw 60 areas and zoom in and out, and the
// slowest one takes about 9 s; it carries its own 60 s limit (the third argument
// of `it`), which is why it passed even when the default 5 s was in force. The
// tests are not slowed down and none is skipped.
export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'], testTimeout: 15_000 },
});
