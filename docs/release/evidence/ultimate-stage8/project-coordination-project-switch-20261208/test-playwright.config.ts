import { fileURLToPath } from 'node:url';
import base from '../../../../../playwright.config';

// Root verifies the sole production Web build before RUN GO. This configuration
// reuses its existing preview and never invokes a build or starts a server.
export default {
  ...base,
  testDir: fileURLToPath(new URL('../../../../../tests/browser/', import.meta.url)),
  testMatch: 'project-coordination-project-switch.spec.ts',
  forbidOnly: true,
  workers: 1,
  retries: 0,
  projects: [{ name: 'chromium', use: { browserName: 'chromium' as const } }],
  reporter: [
    ['list'],
    ['json', { outputFile: fileURLToPath(new URL('./test-playwright-report-run-1.json', import.meta.url)) }],
  ],
  use: { ...base.use, baseURL: 'http://127.0.0.1:4367/', trace: 'off' as const,
    screenshot: 'off' as const, video: 'off' as const },
  outputDir: fileURLToPath(new URL('./local-run-1/playwright-output', import.meta.url)),
  webServer: undefined,
};
