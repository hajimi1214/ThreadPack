import { fileURLToPath } from 'node:url';
import base from '../../../../../playwright.config';

// The root agent verifies the existing production preview before browser GO.
// This isolated configuration never invokes webServer or a build command.
export default {
  ...base,
  testDir: fileURLToPath(new URL('../../../../../tests/browser/', import.meta.url)),
  use: { ...base.use, trace: 'off' },
  webServer: undefined,
};
