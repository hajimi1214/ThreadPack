import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { unzipSync } from 'fflate';

const directories: string[] = [];
const scriptUrl = new URL('../scripts/package-candidate.mjs', import.meta.url);
const launcherUrl = new URL('../scripts/serve-candidate.mjs', import.meta.url);
const windowsLauncherUrl = new URL('../scripts/start-threadpack.cmd', import.meta.url);
const portableWindowsLauncherUrl = new URL('../scripts/start-threadpack-portable.cmd', import.meta.url);
const quickstartUrl = new URL('../docs/release/candidate-quickstart.txt', import.meta.url);
const fflatePackageUrl = new URL(import.meta.resolve('fflate/package.json'));
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

after(async () => {
  for (const directory of directories) {
    const target = resolve(directory);
    assert.equal(dirname(target), resolve(tmpdir()), 'Fixture cleanup must remain directly under the OS temporary directory.');
    assert.ok(basename(target).startsWith('threadpack-candidate-package-'), 'Fixture cleanup must target only this test prefix.');
    await rm(target, { recursive: true, force: true });
  }
});

function git(root: string, args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

async function fixture(mode = 'success') {
  const root = await mkdtemp(join(tmpdir(), 'threadpack-candidate-package-'));
  directories.push(root);
  const runtimeNode = Buffer.from('synthetic pinned node runtime');
  const runtimeLicense = Buffer.from('synthetic pinned runtime license');
  const runtimeNodeSha = digest(runtimeNode);
  const runtimeLicenseSha = digest(runtimeLicense);
  let candidateScript = await readFile(scriptUrl, 'utf8');
  if (mode === 'mutate-runtime' || mode === 'portable-runtime') {
    candidateScript = candidateScript
      .replace(/nodeSha256: '[a-f\d]{64}'/, `nodeSha256: '${runtimeNodeSha}'`)
      .replace(/licenseSha256: '[a-f\d]{64}'/, `licenseSha256: '${runtimeLicenseSha}'`);
  }
  await Promise.all(['src', 'scripts', 'public', 'tests'].map(path => mkdir(join(root, path))));
  await mkdir(join(root, 'docs/release'), { recursive: true });
  await mkdir(join(root, 'node_modules'));
  await symlink(dirname(fileURLToPath(fflatePackageUrl)), join(root, 'node_modules/fflate'), 'junction');
  await Promise.all([
    writeFile(join(root, 'scripts/package-candidate.mjs'), candidateScript),
    writeFile(join(root, 'scripts/serve-candidate.mjs'), await readFile(launcherUrl)),
    writeFile(join(root, 'scripts/start-threadpack.cmd'), await readFile(windowsLauncherUrl)),
    writeFile(join(root, 'scripts/start-threadpack-portable.cmd'), await readFile(portableWindowsLauncherUrl)),
    writeFile(join(root, 'docs/release/candidate-quickstart.txt'), await readFile(quickstartUrl)),
    writeFile(join(root, '.gitignore'), `dist/\ndist-cli/\n/release/\n${mode === 'ignored-quickstart' ? 'docs/release/\n' : ''}/node_modules/\n*.local\n`),
    writeFile(join(root, 'package.json'), JSON.stringify({ name: 'threadpack-synthetic-candidate-fixture', version: '0.0.0', type: 'module',
      scripts: { build: 'node scripts/build-fixture.mjs' } })),
    writeFile(join(root, 'package-lock.json'), '{}'),
    writeFile(join(root, 'src/index.ts'), 'export const synthetic = true;\n'),
    writeFile(join(root, 'tests/input.test.ts'), '// Synthetic build input.\n'),
    writeFile(join(root, 'LICENSE'), 'Synthetic license.\n'),
    writeFile(join(root, 'public/third-party-licenses.txt'), 'Synthetic notices.\n'),
    writeFile(join(root, 'scripts/build-fixture.mjs'), `import { mkdirSync, writeFileSync } from 'node:fs';
      ${mode === 'fail' ? 'process.exit(7);' : ''}
      mkdirSync('dist/icons', { recursive: true }); mkdirSync('dist-cli', { recursive: true });
      writeFileSync('dist/index.html', '<!doctype html><p>Synthetic product output.</p>');
      writeFileSync('dist/sw.js', "const SHELL_URLS = ['./', './index.html', './import-guide.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './third-party-licenses.txt'];");
      writeFileSync('dist/import-guide.html', '<!doctype html><p>Synthetic import guide.</p>');
      writeFileSync('dist/manifest.webmanifest', '{\"start_url\":\"./\"}');
      writeFileSync('dist/icons/icon-192.png', 'synthetic icon 192');
      writeFileSync('dist/icons/icon-512.png', 'synthetic icon 512');
      writeFileSync('dist-cli/threadpack.mjs', 'console.log("synthetic CLI");');
      ${mode === 'mutate-source' ? 'writeFileSync("src/index.ts", "changed during build");' : ''}
      ${mode === 'mutate-runtime' ? 'writeFileSync("release/runtime-inputs/node-v24.14.1-win-x64/node.exe", "changed runtime during build");' : ''}
      ${mode === 'observe-node-options' ? 'writeFileSync("dist/build-node-options.txt", process.env.NODE_OPTIONS ?? "");' : ''}
      console.log('Synthetic fixture build only.');\n`),
  ]);
  if (mode === 'mutate-runtime' || mode === 'portable-runtime') {
    const runtimeDirectory = join(root, 'release/runtime-inputs/node-v24.14.1-win-x64');
    await mkdir(runtimeDirectory, { recursive: true });
    await Promise.all([
      writeFile(join(runtimeDirectory, 'node.exe'), runtimeNode),
      writeFile(join(runtimeDirectory, 'LICENSE'), runtimeLicense),
      writeFile(join(runtimeDirectory, 'SHASUMS256.txt'), `${runtimeNodeSha}  win-x64/node.exe\n`),
    ]);
  }
  git(root, ['init', '-b', 'release-candidate/synthetic']);
  git(root, ['config', 'user.name', 'ThreadPack Synthetic Test']);
  git(root, ['config', 'user.email', 'synthetic@example.invalid']);
  git(root, ['config', 'core.autocrlf', 'false']);
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'synthetic fixture']);
  const commit = git(root, ['rev-parse', 'HEAD']);
  const output = join(root, 'release/candidates', `ThreadPack-0.0.0-${commit.slice(0, 7)}-INCOMPLETE`);
  return { root, commit, output };
}

function run(root: string, overrides: Record<string, string> = {}, args: string[] = []) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(VITE_|TS_NODE_|TSX_)|^(NODE_OPTIONS|NODE_PATH|NODE_ENV|BABEL_ENV|ESBUILD_BINARY_PATH|npm_config_script_shell|npm_config_node_options)$/i.test(key)) delete env[key];
  }
  return spawnSync(process.execPath, [join(root, 'scripts/package-candidate.mjs'), ...args], {
    cwd: root, env: { ...env, ...overrides }, encoding: 'utf8', timeout: 30_000, windowsHide: true,
  });
}

test('candidate preflight refuses dirty, hidden and out-of-scope build inputs without starting the build or overwriting output', async () => {
  for (const scenario of ['dirty', 'untracked', 'ignored', 'ignored-quickstart', 'environment-file', 'environment-override', 'partial-runtime', 'assume-unchanged', 'skip-worktree', 'branch', 'arguments', 'existing-output', 'existing-zip']) {
    const { root, output } = await fixture(scenario === 'ignored-quickstart' ? scenario : 'success');
    if (scenario === 'dirty') await writeFile(join(root, 'src/index.ts'), 'dirty');
    if (scenario === 'untracked') await writeFile(join(root, 'src/new.ts'), 'untracked');
    if (scenario === 'ignored') await writeFile(join(root, 'src/ignored.local'), 'ignored');
    if (scenario === 'environment-file') await writeFile(join(root, '.env.local'), 'DO_NOT_LOG_THIS_SYNTHETIC_VALUE');
    if (scenario === 'partial-runtime') {
      await mkdir(join(root, 'release/runtime-inputs/node-v24.14.1-win-x64'), { recursive: true });
      await writeFile(join(root, 'release/runtime-inputs/node-v24.14.1-win-x64/node.exe'), 'partial runtime fixture');
    }
    if (scenario === 'assume-unchanged') git(root, ['update-index', '--assume-unchanged', 'src/index.ts']);
    if (scenario === 'skip-worktree') git(root, ['update-index', '--skip-worktree', 'src/index.ts']);
    if (scenario === 'branch') git(root, ['branch', '-m', 'main']);
    if (scenario === 'existing-output') {
      await mkdir(output, { recursive: true });
      await writeFile(join(output, 'keep.txt'), 'keep-existing-output');
    }
    if (scenario === 'existing-zip') {
      await mkdir(dirname(output), { recursive: true });
      await writeFile(`${output}.zip`, 'keep-existing-zip');
    }
    const result = run(root, scenario === 'environment-override' ? { VITE_SYNTHETIC: 'DO_NOT_LOG_THIS_SYNTHETIC_VALUE' } : {},
      scenario === 'arguments' ? ['--not-an-option'] : []);
    assert.equal(result.status, 1, `${scenario}: ${result.stdout} ${result.stderr}`);
    assert.ok(!result.stdout.includes('Synthetic fixture build only.'), `${scenario}: preflight refusal must precede npm build.`);
    assert.ok(!`${result.stdout}${result.stderr}`.includes('DO_NOT_LOG_THIS_SYNTHETIC_VALUE'), 'Environment values must not be reported.');
    await assert.rejects(readFile(join(root, 'dist/index.html')), { code: 'ENOENT' });
    if (scenario === 'existing-output') assert.equal(await readFile(join(output, 'keep.txt'), 'utf8'), 'keep-existing-output');
    if (scenario === 'existing-zip') assert.equal(await readFile(`${output}.zip`, 'utf8'), 'keep-existing-zip');
  }
});

test('candidate build records its fixed heap limit and rejects external NODE_OPTIONS overrides', async () => {
  const { root, output } = await fixture('observe-node-options');
  const result = run(root);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const manifest = JSON.parse(await readFile(join(output, 'candidate-manifest.json'), 'utf8')) as {
    build: { nodeMemory: { maxOldSpaceSizeMiB: number } };
  };
  assert.equal(manifest.build.nodeMemory.maxOldSpaceSizeMiB, 768);
  assert.equal(await readFile(join(root, 'dist/build-node-options.txt'), 'utf8'), '--max-old-space-size=768');

  const overrideFixture = await fixture();
  const override = run(overrideFixture.root, { NODE_OPTIONS: '--max-old-space-size=1024' });
  assert.equal(override.status, 1, `${override.stdout}\n${override.stderr}`);
  assert.ok(!override.stdout.includes('Synthetic fixture build only.'), 'External NODE_OPTIONS must be refused before the build starts.');
  await assert.rejects(readFile(join(overrideFixture.root, 'dist/index.html')), { code: 'ENOENT' });
});

test('candidate packaging binds exact committed source and artifact bytes while leaving unrelated traces outside the package', async () => {
  const { root, commit, output } = await fixture();
  await mkdir(join(root, 'docs'), { recursive: true });
  await writeFile(join(root, 'docs/trace.zip'), 'synthetic untracked trace; never package');
  const result = run(root);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const manifestBytes = await readFile(join(output, 'candidate-manifest.json'));
  const manifest = JSON.parse(manifestBytes.toString('utf8')) as {
    status: string; source: { commit: string; tree: string; branch: string };
    build: { command: string; exitCode: number; dependencies: string };
    inputs: { path: string; bytes: number; sha256: string }[];
    files: { name: string; bytes: number; sha256: string }[];
  };
  assert.equal(manifest.status, 'INCOMPLETE');
  assert.equal(manifest.source.commit, commit);
  assert.equal(manifest.source.tree, git(root, ['rev-parse', 'HEAD^{tree}']));
  assert.equal(manifest.source.branch, 'release-candidate/synthetic');
  assert.equal(manifest.build.command, 'npm run build');
  assert.equal(manifest.build.exitCode, 0);
  assert.match(manifest.build.dependencies, /no clean install/i);
  assert.ok(manifest.inputs.some(input => input.path === 'tests/input.test.ts'));
  assert.ok(manifest.inputs.some(input => input.path === 'docs/release/candidate-quickstart.txt'));
  assert.ok(manifest.inputs.some(input => input.path === 'scripts/serve-candidate.mjs'));
  assert.ok(manifest.inputs.some(input => input.path === 'scripts/start-threadpack.cmd'));
  for (const input of manifest.inputs) {
    const bytes = await readFile(join(root, input.path));
    assert.equal(bytes.length, input.bytes);
    assert.equal(digest(bytes), input.sha256);
  }
  assert.equal(manifest.files.length, 14);
  assert.ok(manifest.files.some(file => file.name === 'README.txt'));
  assert.ok(manifest.files.some(file => file.name === 'serve-candidate.mjs'));
  assert.ok(manifest.files.some(file => file.name === 'start-threadpack.cmd'));
  for (const file of ['index.html', 'sw.js', 'import-guide.html', 'manifest.webmanifest',
    'icons/icon-192.png', 'icons/icon-512.png']) {
    assert.ok(manifest.files.some(entry => entry.name === file), `Offline app shell artifact missing: ${file}`);
  }
  const offlineShell = await readFile(join(output, 'sw.js'), 'utf8');
  for (const file of ['index.html', 'import-guide.html', 'manifest.webmanifest', 'icons/icon-192.png',
    'icons/icon-512.png', 'third-party-licenses.txt']) {
    assert.ok(await readFile(join(output, file)), `Offline worker target missing: ${file}`);
    assert.ok(offlineShell.includes(file), `Offline worker does not declare ${file}`);
  }
  assert.deepEqual(await readFile(join(output, 'index.html')), await readFile(join(output, 'ThreadPack-0.0.0.html')));
  const readme = await readFile(join(output, 'README.txt'), 'utf8');
  assert.match(readme, /INCOMPLETE/);
  assert.match(readme, /file:\/\/ mode is NOT VERIFIED/);
  assert.match(readme, /double-click `start-threadpack\.cmd`/i);
  assert.match(readme, /node\s+serve-candidate\.mjs/i);
  assert.match(await readFile(join(output, 'start-threadpack.cmd'), 'utf8'), /4173|serve-candidate\.mjs/);
  for (const file of manifest.files) {
    const bytes = await readFile(join(output, file.name));
    assert.equal(bytes.length, file.bytes);
    assert.equal(digest(bytes), file.sha256);
  }
  const archiveBytes = await readFile(join(output, 'ThreadPack-0.0.0-source.zip'));
  const expectedArchive = execFileSync('git', ['archive', '--format=zip', '--prefix=ThreadPack-0.0.0/', commit], { cwd: root, windowsHide: true });
  assert.ok(archiveBytes.equals(expectedArchive), 'Source archive must use the fixed full commit.');
  const archivedPaths = Object.keys(unzipSync(archiveBytes));
  assert.ok(archivedPaths.includes('ThreadPack-0.0.0/src/index.ts'));
  assert.ok(archivedPaths.includes('ThreadPack-0.0.0/docs/release/candidate-quickstart.txt'));
  assert.ok(archivedPaths.includes('ThreadPack-0.0.0/scripts/serve-candidate.mjs'));
  assert.ok(archivedPaths.includes('ThreadPack-0.0.0/scripts/start-threadpack.cmd'));
  assert.ok(archivedPaths.every(path => !path.includes('trace.zip') && !path.includes('release/candidates/')));
  const checksums = (await readFile(join(output, 'SHA256SUMS.txt'), 'utf8')).trim().split('\n');
  assert.equal(checksums.length, 15);
  for (const line of checksums) {
    const [hash, name] = line.split('  ');
    assert.ok(name);
    assert.equal(digest(await readFile(join(output, name))), hash);
  }
  const topLevel = [...new Set(manifest.files.map(file => file.name.split('/')[0]))];
  assert.deepEqual((await readdir(output)).sort(), [...topLevel, 'candidate-manifest.json', 'SHA256SUMS.txt'].sort());
  const portableBytes = await readFile(`${output}.zip`);
  const portableEntries = unzipSync(portableBytes);
  const packagedNames = [...manifest.files.map(file => file.name), 'candidate-manifest.json', 'SHA256SUMS.txt'];
  assert.deepEqual(Object.keys(portableEntries).sort(), packagedNames.map(name => `${basename(output)}/${name}`).sort(),
    'Portable ZIP must contain exactly the generated files under one INCOMPLETE candidate directory.');
  for (const name of packagedNames) {
    const bytes = await readFile(join(output, name));
    const entry = portableEntries[`${basename(output)}/${name}`];
    assert.deepEqual(Buffer.from(entry), bytes, `Portable ZIP entry bytes differ: ${name}`);
    assert.equal(digest(entry), digest(bytes), `Portable ZIP entry SHA-256 differs: ${name}`);
  }
  assert.equal(await readFile(join(root, 'docs/trace.zip'), 'utf8'), 'synthetic untracked trace; never package');
  const secondRun = run(root);
  assert.equal(secondRun.status, 1);
  assert.ok(!secondRun.stdout.includes('Synthetic fixture build only.'));
  assert.ok((await readFile(join(output, 'candidate-manifest.json'))).equals(manifestBytes), 'Existing candidates must not be rewritten.');
  assert.ok((await readFile(`${output}.zip`)).equals(portableBytes), 'Existing portable ZIPs must not be rewritten.');
});

test('build failures and source mutations leave no completed candidate, and artifact verification rejects changed bytes', async () => {
  for (const mode of ['fail', 'mutate-source']) {
    const { root, output } = await fixture(mode);
    const result = run(root);
    assert.equal(result.status, 1, `${mode}: ${result.stdout}\n${result.stderr}`);
    await assert.rejects(readFile(join(output, 'candidate-manifest.json')), { code: 'ENOENT' });
  }
  const { root } = await fixture();
  const moduleUrl = pathToFileURL(join(root, 'scripts/package-candidate.mjs'));
  const candidate = await import(moduleUrl.href) as { verifyArtifactInputs: (artifacts: { input: string; content: Buffer }[]) => void };
  await mkdir(join(root, 'dist'));
  const snapshot = Buffer.from('original synthetic output');
  await writeFile(join(root, 'dist/index.html'), snapshot);
  candidate.verifyArtifactInputs([{ input: 'dist/index.html', content: snapshot }]);
  await writeFile(join(root, 'dist/index.html'), 'changed synthetic output');
  assert.throws(() => candidate.verifyArtifactInputs([{ input: 'dist/index.html', content: snapshot }]), /source artifact changed/);
});

test('portable runtime changes after preflight are rejected without packaging changed bytes', async () => {
  const { root, output } = await fixture('mutate-runtime');
  const result = run(root);
  assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
  assert.match(`${result.stdout}${result.stderr}`, /source artifact changed/i);
  assert.equal(await readFile(join(output, 'runtime/node.exe'), 'utf8'), 'synthetic pinned node runtime');
  await assert.rejects(readFile(join(output, 'candidate-manifest.json')), { code: 'ENOENT' });
  await assert.rejects(readFile(`${output}.zip`), { code: 'ENOENT' });
});

test('verified optional Windows runtime is included in the candidate directory and portable ZIP', async () => {
  const { root, output } = await fixture('portable-runtime');
  const result = run(root);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const manifest = JSON.parse(await readFile(join(output, 'candidate-manifest.json'), 'utf8')) as {
    windowsPortableRuntime: { version: string; platform: string; files: Record<string, string> };
    files: { name: string; sha256: string }[];
  };
  assert.equal(manifest.windowsPortableRuntime.version, '24.14.1');
  assert.equal(manifest.windowsPortableRuntime.platform, 'win-x64');
  assert.equal(manifest.windowsPortableRuntime.files['runtime/node.exe'], digest(Buffer.from('synthetic pinned node runtime')));
  assert.equal(manifest.windowsPortableRuntime.files['runtime/LICENSE.txt'], digest(Buffer.from('synthetic pinned runtime license')));
  for (const file of ['runtime/node.exe', 'runtime/LICENSE.txt', 'runtime/SHASUMS256.txt', 'start-threadpack-portable.cmd']) {
    assert.ok(manifest.files.some(entry => entry.name === file), `Portable runtime artifact missing: ${file}`);
    assert.ok(await readFile(join(output, file)));
  }
  const portableEntries = unzipSync(await readFile(`${output}.zip`));
  for (const file of ['runtime/node.exe', 'runtime/LICENSE.txt', 'runtime/SHASUMS256.txt', 'start-threadpack-portable.cmd']) {
    const entry = portableEntries[`${basename(output)}/${file}`];
    assert.ok(entry, `Portable ZIP runtime entry missing: ${file}`);
    assert.deepEqual(Buffer.from(entry), await readFile(join(output, file)));
  }
});
