import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  use: { channel: 'chrome', launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } },
  webServer: [
    { command: 'npx vite --mode e2e --port 5199 --strictPort', url: 'http://localhost:5199', reuseExistingServer: false },
    { command: 'npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 5198 --strictPort', url: 'http://localhost:5198', reuseExistingServer: false, timeout: 90_000 },
  ],
});
