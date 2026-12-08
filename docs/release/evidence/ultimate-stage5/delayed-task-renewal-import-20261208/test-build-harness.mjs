import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
await mkdir(fileURLToPath(new URL('./local-run-1', import.meta.url)), { recursive: false });
const result = await build({
  entryPoints: [fileURLToPath(new URL('./test-browser-harness.ts', import.meta.url))],
  outfile: fileURLToPath(new URL('./local-run-1/test-browser-harness.js', import.meta.url)),
  bundle: true, format: 'iife', platform: 'browser', target: ['chrome120'],
  sourcemap: false, minify: false, metafile: true, logLevel: 'error',
});
await writeFile(fileURLToPath(new URL('./local-run-1/metafile.json', import.meta.url)),
  JSON.stringify(result.metafile, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ scope: 'Test-only source-store bundle', inputCount: Object.keys(result.metafile.inputs).length,
  warnings: result.warnings.length }));
