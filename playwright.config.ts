// Browser-level checks (dev dependency only; not part of the production bundle). Uses the installed Chrome (no browser download) with software GL.
// Run: npm run test:e2e   (starts or reuses the dev server). Software GL tests browser behaviour, not GPU performance or mobile compatibility.
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', timeout: 150000, workers: 1, retries: 0, reporter: 'list',
  use: { baseURL: 'http://localhost:5173', channel: 'chrome', headless: true, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
  webServer: { command: 'npm run dev -- --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60000 },
});
