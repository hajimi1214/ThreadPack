import { spawn } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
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

export function resolveWindowsArtifactPaths(projectRoot, version, config, outputDirectory = resolveWindowsOutputDirectory(projectRoot, config)) {
  if (typeof version !== 'string' || !version || typeof config?.directories?.output !== 'string') {
    throw new Error('Windows package version or output directory is not configured.');
  }
  return [
    join(outputDirectory, expandArtifactName(config.nsis?.artifactName, version)),
    join(outputDirectory, expandArtifactName(config.portable?.artifactName, version)),
  ];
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

async function runBuilder() {
  if (process.platform !== 'win32') throw new Error('Windows desktop packaging must run on Windows.');
  const packageMetadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const outputDirectory = resolveWindowsOutputDirectory(root, config, process.argv.slice(2));
  const artifacts = resolveWindowsArtifactPaths(root, packageMetadata.version, config, outputDirectory);
  const buildStartedAt = Date.now();
  const builderArguments = [builderPath, '--config', configPath, '--win', 'nsis', 'portable', '--x64', '--publish', 'never'];
  if (process.argv.length > 2) builderArguments.push(`--config.directories.output=${outputDirectory}`);
  const child = spawn(process.execPath, builderArguments, {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  const exitCode = await new Promise((resolveExit, reject) => {
    child.once('error', reject);
    child.once('exit', code => resolveExit(code ?? 1));
  });
  if (exitCode !== 0) {
    process.exitCode = exitCode;
    return;
  }
  validateWindowsArtifacts(artifacts, buildStartedAt);
  process.stdout.write(`Verified newly generated Windows desktop artifacts: ${artifacts.map(path => basename(path)).join(', ')}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runBuilder().catch(error => {
    process.stderr.write(`Windows desktop packaging failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
    process.exitCode = 1;
  });
}
