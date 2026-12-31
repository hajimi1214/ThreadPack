import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = join(root, 'desktop', 'electron-builder.json');
const builderPath = join(root, 'node_modules', 'electron-builder', 'cli.js');

function expandArtifactName(template, version) {
  if (typeof template !== 'string' || template.length === 0) throw new Error('Windows artifact name is not configured.');
  const name = template.replaceAll('${version}', version).replaceAll('${arch}', 'x64').replaceAll('${ext}', 'exe');
  if (name.includes('${') || basename(name) !== name || name === '.' || name === '..') {
    throw new Error('Windows artifact name contains an unsupported path or template.');
  }
  return name;
}

export function resolveWindowsOutputDirectory(projectRoot, config, args = []) {
  if (args.length === 0) {
    if (typeof config?.directories?.output !== 'string') throw new Error('Windows package output directory is not configured.');
    return resolve(projectRoot, config.directories.output);
  }
  if (args.length !== 2 || args[0] !== '--out' || !isAbsolute(args[1])) {
    throw new Error('Use --out with one absolute output directory outside the project checkout.');
  }
  const outputDirectory = resolve(args[1]);
  let existingAncestor = outputDirectory;
  const missingSegments = [];
  let stat = lstatSync(existingAncestor, { throwIfNoEntry: false });
  while (!stat) {
    const parent = dirname(existingAncestor);
    if (parent === existingAncestor) throw new Error('The --out path has no existing directory ancestor.');
    missingSegments.unshift(basename(existingAncestor));
    existingAncestor = parent;
    stat = lstatSync(existingAncestor, { throwIfNoEntry: false });
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new Error('The --out path must be below a regular directory and cannot be a symbolic link.');
  }
  const realProjectRoot = realpathSync(projectRoot);
  const realOutputDirectory = resolve(realpathSync(existingAncestor), ...missingSegments);
  const relativeOutput = relative(realProjectRoot, realOutputDirectory);
  if (relativeOutput === '' || !isAbsolute(relativeOutput) && relativeOutput !== '..' && !relativeOutput.startsWith('..' + sep)) {
    throw new Error('The --out directory must resolve outside the project checkout.');
  }
  stat = lstatSync(outputDirectory, { throwIfNoEntry: false });
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error('The --out path must be a regular directory or a new path.');
  if (stat && readdirSync(outputDirectory).length > 0) {
    throw new Error('The --out directory must be empty to protect existing artifacts.');
  }
  return outputDirectory;
}

export function resolveWindowsPackageOptions(projectRoot, config, args = []) {
  if (args.length === 0) return { outputDirectory: resolveWindowsOutputDirectory(projectRoot, config), target: 'all', cleanIntermediates: false };
  let outputArguments;
  let target = 'all';
  let targetArgumentSeen = false;
  let cleanIntermediates = false;
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--out' && outputArguments === undefined && args[index + 1]) {
      outputArguments = args.slice(index, index + 2);
      index++;
    } else if (args[index] === '--target' && args[index + 1] && !targetArgumentSeen) {
      target = args[index + 1];
      targetArgumentSeen = true;
      index++;
    } else if (args[index] === '--clean-intermediates' && !cleanIntermediates) {
      cleanIntermediates = true;
    } else {
      throw new Error('Use --out with an absolute output directory and optionally --target all, setup, or portable and --clean-intermediates.');
    }
  }
  if (!outputArguments && args.length === 1 && cleanIntermediates) {
    return { outputDirectory: resolveWindowsOutputDirectory(projectRoot, config), target: 'all', cleanIntermediates: true };
  }
  if (!outputArguments || !['all', 'setup', 'portable'].includes(target)) {
    throw new Error('Use --out with an absolute output directory and optionally --target all, setup, or portable and --clean-intermediates.');
  }
  return { outputDirectory: resolveWindowsOutputDirectory(projectRoot, config, outputArguments), target, cleanIntermediates };
}

export function resolveWindowsArtifactPaths(projectRoot, version, config, outputDirectory = resolveWindowsOutputDirectory(projectRoot, config)) {
  if (typeof version !== 'string' || !version || typeof config?.directories?.output !== 'string') {
    throw new Error('Windows package version or output directory is not configured.');
  }
  return [
    join(outputDirectory, expandArtifactName(config.nsis?.artifactName, version)),
    join(outputDirectory, expandArtifactName(config.portable?.artifactName, version)),
  ];
}

export function resolveWindowsBuilderCacheDirectory(outputDirectory) {
  if (typeof outputDirectory !== 'string' || !isAbsolute(outputDirectory)) {
    throw new Error('Windows package output directory must be absolute before resolving the builder cache.');
  }
  return join(dirname(resolve(outputDirectory)), '.electron-builder-cache');
}

export function createWindowsBuilderEnvironment(environment, outputDirectory, tempDirectory) {
  if (typeof tempDirectory !== 'string' || !isAbsolute(tempDirectory)) {
    throw new Error('Windows package temporary directory must be absolute.');
  }
  return {
    ...environment,
    ELECTRON_BUILDER_CACHE: resolveWindowsBuilderCacheDirectory(outputDirectory),
    TEMP: tempDirectory,
    TMP: tempDirectory,
  };
}

export function cleanWindowsPackageIntermediates(outputDirectory, buildStartedAt = Number.POSITIVE_INFINITY) {
  if (typeof outputDirectory !== 'string' || !isAbsolute(outputDirectory)) {
    throw new Error('Windows package output directory must be absolute before cleanup.');
  }
  const resolvedOutputDirectory = resolve(outputDirectory);
  const outputInfo = lstatSync(resolvedOutputDirectory, { throwIfNoEntry: false });
  if (!outputInfo?.isDirectory() || outputInfo.isSymbolicLink()) {
    throw new Error('Windows package output directory must be an existing regular directory before cleanup.');
  }
  const targets = ['win-unpacked', '.icon-ico'].map(name => ({ name, path: join(resolvedOutputDirectory, name) }))
    .map(target => ({ ...target, stat: lstatSync(target.path, { throwIfNoEntry: false }) }))
    .filter(target => target.stat);
  if (targets.some(target => target.stat.isSymbolicLink() || !target.stat.isDirectory())) {
    throw new Error('Refusing to clean unexpected Windows package intermediate paths.');
  }
  const archives = readdirSync(resolvedOutputDirectory).filter(name => /^threadpack-.+-x64(?:-\d+)?\.nsis\.7z$/i.test(name))
    .map(name => ({ name, path: join(resolvedOutputDirectory, name), stat: lstatSync(join(resolvedOutputDirectory, name)) }))
    .filter(target => target.stat.mtimeMs >= buildStartedAt);
  if (archives.some(target => target.stat.isSymbolicLink() || !target.stat.isFile())) {
    throw new Error('Refusing to clean unexpected Windows package archive paths.');
  }
  const debugPath = join(resolvedOutputDirectory, 'builder-debug.yml');
  const debugStat = lstatSync(debugPath, { throwIfNoEntry: false });
  const debugFiles = debugStat && debugStat.mtimeMs >= buildStartedAt
    ? [{ name: 'builder-debug.yml', path: debugPath, stat: debugStat }]
    : [];
  if (debugFiles.some(target => target.stat.isSymbolicLink() || !target.stat.isFile())) {
    throw new Error('Refusing to clean an unexpected Windows builder debug path.');
  }
  for (const target of targets) {
    if (dirname(target.path) !== resolvedOutputDirectory) throw new Error('Refusing to clean outside the selected Windows package directory.');
  }
  for (const target of archives) {
    if (dirname(target.path) !== resolvedOutputDirectory) throw new Error('Refusing to clean outside the selected Windows package directory.');
  }
  for (const target of debugFiles) {
    if (dirname(target.path) !== resolvedOutputDirectory) throw new Error('Refusing to clean outside the selected Windows package directory.');
  }
  for (const target of targets) rmSync(target.path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  for (const target of archives) unlinkSync(target.path);
  for (const target of debugFiles) unlinkSync(target.path);
  return [...targets, ...archives, ...debugFiles].map(target => target.name);
}

export function validateWindowsArtifacts(paths, buildStartedAt) {
  const failures = [];
  for (const path of paths) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat?.isFile()) {
      failures.push(`${basename(path)} is missing or is not a regular file`);
    } else if (stat.size === 0) {
      failures.push(`${basename(path)} is empty`);
    } else if (stat.mtimeMs < buildStartedAt) {
      failures.push(`${basename(path)} was not produced by this build`);
    }
  }
  if (failures.length) throw new Error(`Windows package artifact validation failed: ${failures.join('; ')}`);
  return paths;
}

export function selectWindowsArtifactPaths(paths, target) {
  if (!Array.isArray(paths) || paths.length !== 2) throw new Error('Both Windows artifact paths are required.');
  if (target === 'all') return paths;
  if (target === 'setup') return [paths[0]];
  if (target === 'portable') return [paths[1]];
  throw new Error('Windows package target must be all, setup, or portable.');
}

export async function writeWindowsArtifactChecksumManifest(paths, outputDirectory) {
  if (!Array.isArray(paths) || paths.length === 0) throw new Error('At least one Windows artifact is required for the checksum manifest.');
  const outputRoot = resolve(outputDirectory);
  const names = new Set();
  const lines = [];
  for (const path of paths) {
    const artifactPath = resolve(path);
    const name = basename(artifactPath);
    const stat = lstatSync(artifactPath, { throwIfNoEntry: false });
    if (dirname(artifactPath) !== outputRoot || name === 'SHA256SUMS.txt' || /[\r\n]/.test(name) || names.has(name)
      || !stat?.isFile() || stat.size === 0) {
      throw new Error('Windows checksum manifest accepts only unique, non-empty artifact files directly in its output directory.');
    }
    names.add(name);
    const digest = createHash('sha256');
    for await (const chunk of createReadStream(artifactPath)) digest.update(chunk);
    lines.push(`${digest.digest('hex')}  ${name}`);
  }
  const manifestPath = join(outputRoot, 'SHA256SUMS.txt');
  const temporaryPath = join(outputRoot, `.SHA256SUMS.txt-${process.pid}-${Date.now()}.tmp`);
  try {
    writeFileSync(temporaryPath, lines.join('\n') + '\n', { flag: 'wx' });
    renameSync(temporaryPath, manifestPath);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
  return manifestPath;
}

async function runBuilder() {
  if (process.platform !== 'win32') throw new Error('Windows desktop packaging must run on Windows.');
  const packageMetadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const { outputDirectory, target, cleanIntermediates } = resolveWindowsPackageOptions(root, config, process.argv.slice(2));
  const allArtifacts = resolveWindowsArtifactPaths(root, packageMetadata.version, config, outputDirectory);
  const artifacts = selectWindowsArtifactPaths(allArtifacts, target);
  const buildStartedAt = Date.now();
  const buildTargets = target === 'all' ? ['nsis', 'portable'] : [target === 'setup' ? 'nsis' : 'portable'];
  const builderArguments = [builderPath, '--config', configPath, '--win', ...buildTargets, '--x64', '--publish', 'never'];
  if (process.argv.length > 2) builderArguments.push(`--config.directories.output=${outputDirectory}`);
  mkdirSync(outputDirectory, { recursive: true });
  rmSync(join(outputDirectory, 'SHA256SUMS.txt'), { force: true });
  const tempDirectory = mkdtempSync(join(outputDirectory, '.threadpack-builder-temp-'));
  let exitCode;
  let cancellationSignal;
  try {
    const child = spawn(process.execPath, builderArguments, {
      cwd: root,
      stdio: 'inherit',
      windowsHide: true,
      env: createWindowsBuilderEnvironment(process.env, outputDirectory, tempDirectory),
    });
    const cancelBuild = signal => {
      if (cancellationSignal) return;
      cancellationSignal = signal;
      if (child.pid) {
        const taskkill = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
        const result = spawnSync(taskkill, ['/PID', String(child.pid), '/T', '/F'], { encoding: 'utf8', windowsHide: true });
        if (result.error || result.status !== 0) child.kill(signal);
      } else {
        child.kill(signal);
      }
    };
    const interrupt = () => cancelBuild('SIGINT');
    const terminate = () => cancelBuild('SIGTERM');
    process.once('SIGINT', interrupt);
    process.once('SIGTERM', terminate);
    try {
      exitCode = await new Promise((resolveExit, reject) => {
        child.once('error', reject);
        child.once('exit', code => resolveExit(code ?? 1));
      });
    } finally {
      process.removeListener('SIGINT', interrupt);
      process.removeListener('SIGTERM', terminate);
    }
  } finally {
    try {
      if (cleanIntermediates) cleanWindowsPackageIntermediates(outputDirectory, buildStartedAt);
    } finally {
      rmSync(tempDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
  if (cancellationSignal) {
    process.exitCode = cancellationSignal === 'SIGINT' ? 130 : 143;
    return;
  }
  if (exitCode !== 0) {
    process.exitCode = exitCode;
    return;
  }
  validateWindowsArtifacts(artifacts, buildStartedAt);
  const manifestPath = await writeWindowsArtifactChecksumManifest(artifacts, outputDirectory);
  process.stdout.write(`Verified newly generated Windows desktop artifacts and SHA-256 manifest ${basename(manifestPath)}: ${artifacts.map(path => basename(path)).join(', ')}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runBuilder().catch(error => {
    process.stderr.write(`Windows desktop packaging failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
    process.exitCode = 1;
  });
}
