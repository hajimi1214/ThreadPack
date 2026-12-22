import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const pinnedNodeVersion = 'v24.14.1';
const pinnedNodeSha256 = '58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f';

function usage() {
  console.log('Usage: node scripts/package-portable.mjs --out <directory> --node <node.exe> [--zip <archive.zip>] [--force]');
}

function argument(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(name + ' requires a value.');
  return value;
}

function existingEntry(path) {
  return lstatSync(path, { throwIfNoEntry: false });
}

function sameOrWithin(parent, candidate) {
  const separator = process.platform === 'win32' ? '\\' : '/';
  const comparedParent = process.platform === 'win32' ? parent.toLocaleLowerCase('en-US') : parent;
  const comparedCandidate = process.platform === 'win32' ? candidate.toLocaleLowerCase('en-US') : candidate;
  return comparedCandidate === comparedParent || comparedCandidate.startsWith(comparedParent.endsWith(separator) ? comparedParent : comparedParent + separator);
}

function assertOutsideCheckout(path, label) {
  const resolvedPath = resolve(path);
  const sourceRoot = resolve(root);
  const sourceRootPhysical = realpathSync(sourceRoot);
  let existingAncestor = resolvedPath;
  while (!existingEntry(existingAncestor)) {
    const parent = dirname(existingAncestor);
    if (parent === existingAncestor) break;
    existingAncestor = parent;
  }
  if (existingEntry(resolvedPath)?.isSymbolicLink()) throw new Error(label + ' cannot be a symbolic-link or junction.');
  const physicalAncestor = realpathSync(existingAncestor);
  const physicalPath = resolve(physicalAncestor, relative(existingAncestor, resolvedPath));
  if (sameOrWithin(sourceRootPhysical, physicalPath) || sameOrWithin(physicalPath, sourceRootPhysical)) {
    throw new Error(label + ' must be outside the source checkout and its parent directories.');
  }
  let checkedAncestor = resolvedPath;
  while (true) {
    const entry = existingEntry(checkedAncestor);
    if (entry?.isSymbolicLink()) throw new Error(label + ' cannot pass through a symbolic-link or junction.');
    const parent = dirname(checkedAncestor);
    if (parent === checkedAncestor) break;
    checkedAncestor = parent;
  }
  const separator = process.platform === 'win32' ? '\\' : '/';
  const comparedPath = process.platform === 'win32' ? resolvedPath.toLocaleLowerCase('en-US') : resolvedPath;
  const comparedRoot = process.platform === 'win32' ? sourceRoot.toLocaleLowerCase('en-US') : sourceRoot;
  if (comparedPath === comparedRoot || comparedPath.startsWith(comparedRoot + separator)
    || comparedRoot.startsWith(comparedPath + separator)) {
    throw new Error(label + ' must be outside the source checkout and its parent directories.');
  }
  return resolvedPath;
}

function replacePackage(stagedOutput, output, stagedArchive, archive, force) {
  const outputEntry = existingEntry(output);
  const archiveEntry = archive ? existingEntry(archive) : undefined;
  if (outputEntry && !force) throw new Error('Output already exists. Use --force to replace it: ' + output);
  if (archiveEntry && !force) throw new Error('ZIP already exists. Use --force to replace it: ' + archive);
  if (outputEntry && (outputEntry.isSymbolicLink() || !outputEntry.isDirectory())) {
    throw new Error('Portable output must be an existing regular directory or a new path: ' + output);
  }
  if (archiveEntry && (archiveEntry.isSymbolicLink() || !archiveEntry.isFile())) {
    throw new Error('Portable ZIP must be an existing regular file or a new path: ' + archive);
  }
  const outputBackup = output + '.previous-' + process.pid + '-' + randomBytes(6).toString('hex');
  const archiveBackup = archive ? archive + '.previous-' + process.pid + '-' + randomBytes(6).toString('hex') : undefined;
  let movedOutput = false;
  let movedArchive = false;
  let placedOutput = false;
  let placedArchive = false;
  try {
    if (outputEntry) {
      renameSync(output, outputBackup);
      movedOutput = true;
    }
    if (archiveEntry) {
      renameSync(archive, archiveBackup);
      movedArchive = true;
    }
    renameSync(stagedOutput, output);
    placedOutput = true;
    if (archive) {
      renameSync(stagedArchive, archive);
      placedArchive = true;
    }
  } catch (error) {
    if (placedArchive && existingEntry(archive)) rmSync(archive, { recursive: true, force: true });
    if (placedOutput && existingEntry(output)) rmSync(output, { recursive: true, force: true });
    if (movedArchive && existingEntry(archiveBackup)) renameSync(archiveBackup, archive);
    if (movedOutput && existingEntry(outputBackup)) renameSync(outputBackup, output);
    throw error;
  }
  for (const backup of [outputBackup, archiveBackup].filter(Boolean)) {
    if (!existingEntry(backup)) continue;
    try {
      rmSync(backup, { recursive: true, force: true });
    } catch (error) {
      console.warn('The previous package remains in its backup path: ' + backup, error);
    }
  }
}

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  usage();
  process.exit(0);
}

const outputArgument = argument('--out');
const runtimeArgument = argument('--node');
const archiveArgument = argument('--zip');
const force = process.argv.includes('--force');
if (!outputArgument || !runtimeArgument) {
  usage();
  throw new Error('A portable output directory and an explicit node.exe path are required.');
}
if (process.platform !== 'win32') throw new Error('Windows portable packaging must run on Windows.');

const output = assertOutsideCheckout(outputArgument, 'Portable output');
const archive = archiveArgument ? assertOutsideCheckout(archiveArgument, 'Portable ZIP') : undefined;
const runtime = resolve(runtimeArgument);
if (output === resolve(output, '..') || archive && archive === resolve(archive, '..')) {
  throw new Error('Portable output and ZIP paths cannot be filesystem roots.');
}
if (archive && (sameOrWithin(output, archive) || sameOrWithin(archive, output))) {
  throw new Error('The portable ZIP must be separate from the portable directory.');
}
if (!statSync(runtime, { throwIfNoEntry: false })?.isFile()) throw new Error('The portable runtime path must be a regular file.');
if (process.arch !== 'x64') throw new Error('Windows portable packaging requires an x64 Node.js host.');
const runtimeSha256 = createHash('sha256').update(readFileSync(runtime)).digest('hex');
if (runtimeSha256 !== pinnedNodeSha256) throw new Error('Portable Node.js runtime does not match the pinned v24.14.1 win-x64 SHA-256.');
const runtimeVersion = execFileSync(runtime, ['--version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true }).trim();
if (runtimeVersion !== pinnedNodeVersion) throw new Error('Portable Node.js runtime must report the pinned version ' + pinnedNodeVersion + '.');

const files = [
  ['ThreadPack-' + metadata.version + '.html', join(root, 'dist', 'index.html')],
  ['threadpack.mjs', join(root, 'dist-cli', 'threadpack.mjs')],
  ['README.md', join(root, 'README.md')],
  ['README.zh-CN.md', join(root, 'README.zh-CN.md')],
  ['LICENSE.txt', join(root, 'LICENSE')],
  ['third-party-licenses.txt', join(root, 'public', 'third-party-licenses.txt')],
  ['Install-ThreadPack.ps1', join(root, 'scripts', 'windows', 'Install-ThreadPack.ps1')],
  ['Install-ThreadPack.cmd', join(root, 'scripts', 'windows', 'Install-ThreadPack.cmd')],
  ['Uninstall-ThreadPack.ps1', join(root, 'scripts', 'windows', 'Uninstall-ThreadPack.ps1')],
  ['Uninstall-ThreadPack.cmd', join(root, 'scripts', 'windows', 'Uninstall-ThreadPack.cmd')],
  ['Setup-ThreadPack-McpClient.ps1', join(root, 'scripts', 'windows', 'Setup-ThreadPack-McpClient.ps1')],
  ['Setup-ThreadPack-McpClient.cmd', join(root, 'scripts', 'windows', 'Setup-ThreadPack-McpClient.cmd')],
  ['Run-ThreadPack-Mcp.ps1', join(root, 'scripts', 'windows', 'Run-ThreadPack-Mcp.ps1')],
  ['Launch-ThreadPack-Desktop.cmd', join(root, 'scripts', 'windows', 'Launch-ThreadPack-Desktop.cmd')],
  ['Launch-ThreadPack-Desktop.ps1', join(root, 'scripts', 'windows', 'Launch-ThreadPack-Desktop.ps1')],
  ['node.exe', runtime],
];
for (const [, source] of files) {
  if (!statSync(source, { throwIfNoEntry: false })?.isFile()) throw new Error('Portable input is missing: ' + source);
}
if (existingEntry(output) && !force) throw new Error('Output already exists. Use --force to replace it: ' + output);
if (archive && existingEntry(archive) && !force) throw new Error('ZIP already exists. Use --force to replace it: ' + archive);

const suffix = process.pid + '-' + randomBytes(6).toString('hex');
const staging = output + '.staging-' + suffix;
const stagingArchive = archive ? archive + '.staging-' + suffix + '.zip' : undefined;
if (existingEntry(staging) || stagingArchive && existingEntry(stagingArchive)) {
  throw new Error('A portable staging path already exists. Remove it only after verifying no package process is active.');
}

try {
  mkdirSync(staging, { recursive: true });
  for (const [name, source] of files) copyFileSync(source, join(staging, name));

  const launcher = '@echo off\r\nsetlocal\r\nset "ROOT=%~dp0"\r\n"%ROOT%node.exe" "%ROOT%threadpack.mjs" %*\r\n';
  writeFileSync(join(staging, 'threadpack.cmd'), launcher, 'ascii');
  const appLauncher = '@echo off\r\nsetlocal EnableExtensions DisableDelayedExpansion\r\nset "ROOT=%~dp0"\r\ncall "%ROOT%Launch-ThreadPack-Desktop.cmd" %*\r\nexit /b %ERRORLEVEL%\r\n';
  writeFileSync(join(staging, 'ThreadPack-Open.cmd'), appLauncher, 'ascii');

  const digest = name => createHash('sha256').update(readFileSync(join(staging, name))).digest('hex');
  const manifestFiles = [...files.map(([name]) => name), 'threadpack.cmd', 'ThreadPack-Open.cmd'];
  const manifest = {
    format: 'threadpack_windows_portable',
    version: metadata.version,
    runtimeIncluded: true,
    runtimeFile: 'node.exe',
    runtimeVersion: pinnedNodeVersion,
    runtimeSha256,
    appLauncher: 'Launch-ThreadPack-Desktop.cmd',
    browserLauncher: 'ThreadPack-Open.cmd',
    cliLauncher: 'threadpack.cmd',
    webEntry: 'ThreadPack-' + metadata.version + '.html',
    cliEntry: 'threadpack.mjs',
    files: Object.fromEntries(manifestFiles.map(name => [name, { bytes: statSync(join(staging, name)).size, sha256: digest(name) }])),
  };
  writeFileSync(join(staging, 'PORTABLE-MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const checksumNames = [...manifestFiles, 'PORTABLE-MANIFEST.json'];
  writeFileSync(join(staging, 'SHA256SUMS.txt'), checksumNames.map(name => digest(name) + '  ' + name).join('\n') + '\n', 'utf8');

  if (archive) {
    mkdirSync(dirname(archive), { recursive: true });
    const powershell = resolve(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const command = "$ErrorActionPreference='Stop'; Compress-Archive -Path (Join-Path $env:THREADPACK_PORTABLE_SOURCE '*') -DestinationPath $env:THREADPACK_PORTABLE_ARCHIVE -CompressionLevel Optimal";
    execFileSync(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text', '-EncodedCommand',
      Buffer.from(command, 'utf16le').toString('base64')], {
      encoding: 'utf8', timeout: 120_000, windowsHide: true,
      env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP, TMP: process.env.TMP,
        THREADPACK_PORTABLE_SOURCE: staging, THREADPACK_PORTABLE_ARCHIVE: stagingArchive },
    });
  }

  replacePackage(staging, output, stagingArchive, archive, force);
  console.log('Prepared ThreadPack ' + metadata.version + ' Windows portable directory: ' + output);
  if (archive) console.log('Prepared Windows portable ZIP: ' + archive);
} catch (error) {
  rmSync(staging, { recursive: true, force: true });
  if (stagingArchive) rmSync(stagingArchive, { force: true });
  throw error;
}
