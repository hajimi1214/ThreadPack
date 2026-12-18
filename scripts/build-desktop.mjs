import { mkdir, readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const metadata = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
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
await build({
  entryPoints: ['desktop/mcp-server-cli.ts'],
  outfile: 'dist-desktop/mcp-server-cli.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  define: { __THREADPACK_VERSION__: JSON.stringify(metadata.version) },
  legalComments: 'none',
});
