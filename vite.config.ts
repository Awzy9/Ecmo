import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
const build = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'unknown'; } })();
export default defineConfig({
  plugins: [react()],
  define: { __BUILD__: JSON.stringify(build) },
  test: { include: ['src/validation/**/*.test.ts'], testTimeout: 600000, hookTimeout: 600000, pool: 'forks' },
  build: { chunkSizeWarningLimit: 2500 },
});
