import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist-desktop', { recursive: true });
await build({
  entryPoints: ['cli/mcp-client-registry.ts'],
  outfile: 'dist-desktop/management-registry.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'none',
});
