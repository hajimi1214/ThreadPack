import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const buildDirectories = ['src', 'cli', 'public', 'scripts', 'tests'];
const buildNodeMemory = Object.freeze({ maxOldSpaceSizeMiB: 768 });
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const windowsRuntime = {
  version: '24.14.1',
  platform: 'win-x64',
  source: 'https://nodejs.org/dist/v24.14.1/',
  archiveSha256: '6e50ce5498c0cebc20fd39ab3ff5df836ed2f8a31aa093cecad8497cff126d70',
  nodeSha256: '58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f',
  licenseSha256: '8efdacdc1cfa3460aeb7fe98e3c54337b971d5da70e6eee292b73b981acb220c',
};

class CandidateError extends Error {}
const fail = message => { throw new CandidateError(message); };

function git(args, binary = false) {
  try {
    return execFileSync('git', args, {
      cwd: root, encoding: binary ? undefined : 'utf8', maxBuffer: 256 * 1024 * 1024,
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch { fail('A required local Git check failed. No candidate is complete.'); }
}

function info(path) {
  try { return lstatSync(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function checkPath(relative, allowMissing = false) {
  let path = root;
  const parts = relative.split('/');
  for (let index = 0; index < parts.length; index++) {
    if (!parts[index] || parts[index] === '.' || parts[index] === '..') fail('An input path is invalid.');
    path = join(path, parts[index]);
    const entry = info(path);
    if (!entry) {
      if (allowMissing) return;
      fail('A required candidate input is missing.');
    }
    if (entry.isSymbolicLink() || (index < parts.length - 1 && !entry.isDirectory())) {
      fail('Candidate inputs and output parents must not use symbolic links.');
    }
  }
}

function readRegular(relative) {
  checkPath(relative);
  if (!lstatSync(join(root, relative)).isFile()) fail('A candidate input is not a regular file.');
  return readFileSync(join(root, relative));
}

export function verifyArtifactInputs(artifacts) {
  for (const artifact of artifacts) {
    if (!readRegular(artifact.input).equals(artifact.content)) fail('A source artifact changed while packaging.');
  }
}

function assertEnvironment() {
  // These overrides can change Vite, TypeScript or child-process execution without changing Git inputs.
  const overrides = /^(VITE_|TS_NODE_|TSX_)|^(NODE_OPTIONS|NODE_PATH|NODE_ENV|BABEL_ENV|ESBUILD_BINARY_PATH|npm_config_script_shell|npm_config_node_options)$/i;
  if (Object.keys(process.env).some(name => overrides.test(name))) {
    fail('Unset build-environment overrides before preparing a candidate. Values were not inspected or recorded.');
  }
  if (readdirSync(root).some(name => name.startsWith('.env') && name !== '.env.example')) {
    fail('Remove local .env build overrides before preparing a candidate. Their contents were not read.');
  }
}

function sourceSnapshot() {
  assertEnvironment();
  if (git(['status', '--porcelain=v1', '--untracked-files=no']).length) {
    fail('Commit or preserve all tracked changes before preparing a candidate.');
  }
  const entries = git(['ls-files', '-v', '-z']).split('\0').filter(Boolean);
  if (!entries.length || entries.some(entry => !entry.startsWith('H '))) {
    fail('Candidate inputs must not use unmerged, skip-worktree or assume-unchanged index entries.');
  }
  const paths = entries.map(entry => entry.slice(2)).sort();
  const tracked = new Set(paths);
  // Do not enumerate node_modules or recursively copy the worktree. Untracked evidence outside
  // the build directories can remain locally, while ignored build inputs must be refused too.
  if (git(['ls-files', '--others', '-z', '--', ...buildDirectories]).length) {
    fail('Untracked or ignored files exist in a build-input directory. Preserve them outside that scope first.');
  }
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === '.env.example' || tracked.has(entry.name)) continue;
    if (!entry.isDirectory()) fail('An untracked or ignored root input is present.');
  }
  const inputs = paths.map(path => {
    const bytes = readRegular(path);
    return { path, bytes: bytes.length, sha256: sha256(bytes) };
  });
  return {
    commit: git(['rev-parse', '--verify', 'HEAD']).trim(),
    tree: git(['rev-parse', '--verify', 'HEAD^{tree}']).trim(),
    branch: git(['symbolic-ref', '--quiet', '--short', 'HEAD']).trim(),
    inputs,
  };
}

function assertStable(source) {
  if (JSON.stringify(sourceSnapshot()) !== JSON.stringify(source)) {
    fail('Source, branch or input bytes changed while preparing the candidate. No candidate is complete.');
  }
}

function npmCommand() {
  const inherited = process.env.npm_execpath;
  const adjacent = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const cli = inherited && /\.[cm]?js$/i.test(inherited) && info(inherited)?.isFile() ? inherited : adjacent;
  if (info(cli)?.isFile()) return { executable: process.execPath, args: [cli] };
  if (process.platform === 'win32') fail('Run npm run package:candidate with the supported Node/npm installation.');
  return { executable: 'npm', args: [] };
}

function ensureDirectory(relative) {
  let path = root;
  for (const part of relative.split('/')) {
    path = join(path, part);
    try { mkdirSync(path); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    const entry = lstatSync(path);
    if (!entry.isDirectory() || entry.isSymbolicLink()) fail('The candidate output parent is not a regular directory.');
  }
}

function portableRuntimeArtifacts() {
  const inputDirectory = 'release/runtime-inputs/node-v24.14.1-win-x64';
  const files = [
    { input: `${inputDirectory}/node.exe`, name: 'runtime/node.exe' },
    { input: `${inputDirectory}/LICENSE`, name: 'runtime/LICENSE.txt' },
    { input: `${inputDirectory}/SHASUMS256.txt`, name: 'runtime/SHASUMS256.txt' },
  ];
  const present = files.map(file => info(join(root, file.input)));
  if (!present.some(Boolean)) return [];
  if (!present.every(entry => entry?.isFile() && !entry.isSymbolicLink())) {
    fail('The optional Windows runtime inputs are incomplete. Provide node.exe, LICENSE and SHASUMS256.txt together.');
  }
  const snapshots = files.map(file => ({ ...file, content: readRegular(file.input) }));
  const checksums = snapshots[2].content.toString('utf8').split(/\r?\n/);
  const nodeChecksum = checksums.some(line => {
    const match = line.match(/^([a-f\d]{64})\s+\*?(.+)$/i);
    return match?.[1].toLowerCase() === windowsRuntime.nodeSha256 && match[2] === 'win-x64/node.exe';
  });
  if (!nodeChecksum || sha256(snapshots[0].content) !== windowsRuntime.nodeSha256
    || sha256(snapshots[1].content) !== windowsRuntime.licenseSha256) {
    fail('The optional Windows runtime files do not match the pinned official release.');
  }
  return [...snapshots, { input: 'scripts/start-threadpack-portable.cmd', name: 'start-threadpack-portable.cmd' }];
}

function prepareCandidate() {
  if (process.argv.length !== 2) fail('This local candidate command does not accept arguments.');
  if (resolve(git(['rev-parse', '--show-toplevel']).trim()) !== resolve(root)) fail('Run from an ordinary repository checkout.');
  const source = sourceSnapshot();
  if (!source.branch.startsWith('release-candidate/')) fail('Candidate packaging is limited to release-candidate/* branches.');
  const { version } = JSON.parse(readRegular('package.json').toString('utf8'));
  if (typeof version !== 'string' || !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9][A-Za-z0-9.-]*)?$/.test(version)) {
    fail('The package version is not suitable for a candidate filename.');
  }
  const output = `release/candidates/ThreadPack-${version}-${source.commit.slice(0, 7)}-INCOMPLETE`;
  const portable = `${output}.zip`;
  checkPath('release/candidates', true);
  if (info(join(root, output))) fail('The candidate directory already exists and will not be overwritten.');
  if (info(join(root, portable))) fail('The candidate ZIP already exists and will not be overwritten.');
  const optionalRuntimeArtifacts = portableRuntimeArtifacts();

  const npm = npmCommand();
  let npmVersion;
  try {
    npmVersion = execFileSync(npm.executable, [...npm.args, '--version'], {
      cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch { fail('The local npm version could not be checked.'); }
  const startedAt = new Date().toISOString();
  const result = spawnSync(npm.executable, [...npm.args, 'run', 'build'], {
    cwd: root, windowsHide: true, stdio: 'inherit',
    env: {
      ...process.env,
      NODE_OPTIONS: `--max-old-space-size=${buildNodeMemory.maxOldSpaceSizeMiB}`,
    },
  });
  const finishedAt = new Date().toISOString();
  if (result.error || result.status !== 0) fail('The candidate build failed. No candidate package was created.');
  assertStable(source);

  const artifacts = [
    { input: 'dist/index.html', name: `ThreadPack-${version}.html` },
    // The candidate can be opened over loopback HTTP, so keep the worker's full app shell beside it.
    { input: 'dist/index.html', name: 'index.html' },
    { input: 'dist/sw.js', name: 'sw.js' },
    { input: 'dist/import-guide.html', name: 'import-guide.html' },
    { input: 'dist/manifest.webmanifest', name: 'manifest.webmanifest' },
    { input: 'dist/icons/icon-192.png', name: 'icons/icon-192.png' },
    { input: 'dist/icons/icon-512.png', name: 'icons/icon-512.png' },
    { input: 'scripts/serve-candidate.mjs', name: 'serve-candidate.mjs' },
    { input: 'scripts/start-threadpack.cmd', name: 'start-threadpack.cmd' },
    { input: 'dist-cli/threadpack.mjs', name: `threadpack-${version}.mjs` },
    { input: 'LICENSE', name: 'LICENSE.txt' },
    { input: 'public/third-party-licenses.txt', name: 'third-party-licenses.txt' },
    { input: 'docs/release/candidate-quickstart.txt', name: 'README.txt' },
    ...optionalRuntimeArtifacts,
  ].map(artifact => ({ ...artifact, content: artifact.content ?? readRegular(artifact.input) }));
  const archive = { name: `ThreadPack-${version}-source.zip`, content: git([
    'archive', '--format=zip', `--prefix=ThreadPack-${version}/`, source.commit,
  ], true) };
  assertStable(source);
  const files = [...artifacts, archive].map(artifact => ({
    name: artifact.name, bytes: artifact.content.length, sha256: sha256(artifact.content),
  }));
  ensureDirectory('release/candidates');
  // This exclusive mkdir is the reservation. A concurrent candidate or old failure is never reused.
  try { mkdirSync(join(root, output)); }
  catch (error) {
    if (error.code === 'EEXIST') fail('The candidate directory already exists and will not be overwritten.');
    throw error;
  }
  const writeExclusive = (name, bytes) => {
    const parent = name.includes('/') ? `${output}/${name.slice(0, name.lastIndexOf('/'))}` : output;
    ensureDirectory(parent);
    writeFileSync(join(root, output, name), bytes, { flag: 'wx' });
  };
  for (const artifact of [...artifacts, archive]) writeExclusive(artifact.name, artifact.content);
  const verifyOutputs = () => {
    for (const file of files) {
      const bytes = readRegular(`${output}/${file.name}`);
      if (bytes.length !== file.bytes || sha256(bytes) !== file.sha256) fail('A written candidate artifact failed verification.');
    }
  };
  verifyOutputs();
  verifyArtifactInputs(artifacts);
  assertStable(source);
  const manifest = {
    format: 'threadpack_local_candidate', version: 1, status: 'INCOMPLETE',
    source: { commit: source.commit, tree: source.tree, branch: source.branch, packageVersion: version },
    inputScope: 'Every tracked regular file, including tests and documentation; raw worktree bytes before and after the build and packaging. Optional Windows runtime inputs are external artifacts listed in files and windowsPortableRuntime.',
    inputs: source.inputs,
    ...(artifacts.some(file => file.name === 'runtime/node.exe') ? { windowsPortableRuntime: {
      version: windowsRuntime.version, platform: windowsRuntime.platform, source: windowsRuntime.source,
      sourceArchive: `node-v${windowsRuntime.version}-win-x64.zip`, archiveSha256: windowsRuntime.archiveSha256,
      files: { 'runtime/node.exe': windowsRuntime.nodeSha256, 'runtime/LICENSE.txt': windowsRuntime.licenseSha256 },
    } } : {}),
    build: { command: 'npm run build', exitCode: result.status, startedAt, finishedAt, node: process.version, npm: npmVersion,
      nodeMemory: { maxOldSpaceSizeMiB: buildNodeMemory.maxOldSpaceSizeMiB },
      dependencies: 'Existing local node_modules; no clean install was performed.' },
    files,
    limitations: [
      'Local repository/source consistency only; not an isolated or cross-machine reproducible build.',
      'Dependencies, user npm configuration and all other host/environment inputs are not independently attested.',
      'No unit, browser, installed-package, real-client or complete product acceptance is run by this command.',
      'Known FAILED, NOT VERIFIED and BLOCKED results and the WorkBuddy P1 remain open; see the product acceptance checkpoint.',
      'No tag, upload, GitHub Release, deployment or stable release is created.',
    ],
  };
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  const checksums = [...files, { name: 'candidate-manifest.json', sha256: sha256(manifestBytes) }]
    .map(file => `${file.sha256}  ${file.name}`).join('\n') + '\n';
  // This metadata records local packaging, never completion of product acceptance.
  writeExclusive('candidate-manifest.json', manifestBytes);
  writeExclusive('SHA256SUMS.txt', checksums);
  if (!readRegular(`${output}/candidate-manifest.json`).equals(manifestBytes)
    || readRegular(`${output}/SHA256SUMS.txt`).toString('utf8') !== checksums) fail('Candidate metadata verification failed.');
  // Only explicitly generated files belong in the portable ZIP; never walk the worktree or output directory.
  const packagedFiles = [...artifacts, archive,
    { name: 'candidate-manifest.json', content: manifestBytes },
    { name: 'SHA256SUMS.txt', content: Buffer.from(checksums) },
  ];
  const prefix = `${basename(output)}/`;
  writeFileSync(join(root, portable), zipSync(Object.fromEntries(
    packagedFiles.map(file => [`${prefix}${file.name}`, file.content]),
  )), { flag: 'wx' });
  const unpacked = unzipSync(readRegular(portable));
  if (Object.keys(unpacked).length !== packagedFiles.length
    || packagedFiles.some(file => !Object.hasOwn(unpacked, `${prefix}${file.name}`))) {
    fail('The portable candidate ZIP contains unexpected paths.');
  }
  for (const file of packagedFiles) {
    const bytes = unpacked[`${prefix}${file.name}`];
    if (bytes.length !== file.content.length || sha256(bytes) !== sha256(file.content)
      || !Buffer.from(bytes).equals(readRegular(`${output}/${file.name}`))) {
      fail('A portable candidate ZIP entry failed verification.');
    }
  }
  verifyOutputs();
  verifyArtifactInputs(artifacts);
  assertStable(source);
  console.log(`Prepared local INCOMPLETE candidate: ${output}`);
  console.log(`Prepared local INCOMPLETE ZIP: ${portable}`);
  console.log('Require both manifest and SHA256SUMS.txt with matching hashes. This is not product acceptance.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { prepareCandidate(); }
  catch (error) {
    console.error(error instanceof CandidateError ? error.message : 'Candidate preparation failed. Preserve any incomplete output for inspection; it will not be reused.');
    process.exitCode = 1;
  }
}
