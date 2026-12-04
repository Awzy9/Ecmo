import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: { include: ['src/validation/**/*.test.ts'], testTimeout: 600000, hookTimeout: 600000, pool: 'forks', poolOptions: { forks: { singleFork: false } } },
  build: { chunkSizeWarningLimit: 2500 },
});
