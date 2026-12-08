import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const testPort = Number(process.env.THREADPACK_TEST_PORT ?? 4367);

export default defineConfig({
  testDir: fileURLToPath(new URL('../../../../../tests/browser', import.meta.url)),
  testMatch: 'backup-snapshot-consistency.spec.ts',
  outputDir: fileURLToPath(new URL('./test-playwright-output-run-1', import.meta.url)),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  preserveOutput: 'always',
  reporter: [['list'], ['json', { outputFile: fileURLToPath(new URL('./test-playwright-report-run-1.json', import.meta.url)) }]],
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  use: {
    baseURL: `http://127.0.0.1:${testPort}`,
    headless: true,
    viewport: { width: 1280, height: 800 },
    screenshot: 'off', video: 'off', trace: 'off', serviceWorkers: 'block',
  },
  // Root owns the separate sole product build/check and existing preview.
  // Intentionally no webServer: this test cannot trigger another product build.
});
