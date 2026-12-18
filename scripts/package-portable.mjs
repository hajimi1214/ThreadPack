import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const metadata = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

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

function assertOutsideCheckout(path, label) {
  const resolvedPath = resolve(path);
  const sourceRoot = resolve(root);
  const separator = process.platform === 'win32' ? '\\' : '/';
  const comparedPath = process.platform === 'win32' ? resolvedPath.toLocaleLowerCase('en-US') : resolvedPath;
  const comparedRoot = process.platform === 'win32' ? sourceRoot.toLocaleLowerCase('en-US') : sourceRoot;
  if (comparedPath === comparedRoot || comparedPath.startsWith(comparedRoot + separator)
    || comparedRoot.startsWith(comparedPath + separator)) {
    throw new Error(label + ' must be outside the source checkout and its parent directories.');
  }
  return resolvedPath;
}

function replacePath(stagedPath, destination, force) {
  const existing = statSync(destination, { throwIfNoEntry: false });
  if (existing && !force) throw new Error('Output already exists. Use --force to replace it: ' + destination);
  const backup = destination + '.previous-' + process.pid + '-' + randomBytes(6).toString('hex');
  let movedOld = false;
  try {
    if (existing) {
      renameSync(destination, backup);
      movedOld = true;
    }
    renameSync(stagedPath, destination);
    if (movedOld) rmSync(backup, { recursive: true, force: true });
  } catch (error) {
    if (movedOld && statSync(backup, { throwIfNoEntry: false })) {
      if (statSync(destination, { throwIfNoEntry: false })) rmSync(destination, { recursive: true, force: true });
      renameSync(backup, destination);
    }
    throw error;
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
const outputComparison = process.platform === 'win32' ? output.toLocaleLowerCase('en-US') : output;
const archiveComparison = archive && process.platform === 'win32' ? archive.toLocaleLowerCase('en-US') : archive;
if (archive && (archiveComparison === outputComparison || archiveComparison.startsWith(outputComparison + (process.platform === 'win32' ? '\\' : '/')))) {
  throw new Error('The portable ZIP must be separate from the portable directory.');
}
if (!statSync(runtime, { throwIfNoEntry: false })?.isFile()) throw new Error('The portable runtime path must be a regular file.');
const runtimeVersion = execFileSync(runtime, ['--version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true }).trim();
const versionParts = runtimeVersion.match(/^v(\d+)\.(\d+)\.(\d+)/);
if (!versionParts || Number(versionParts[1]) < 20 || Number(versionParts[1]) === 20 && Number(versionParts[2]) < 19) {
  throw new Error('Portable Node.js runtime must satisfy the package requirement >=20.19.0.');
}

const files = [
  ['ThreadPack-' + metadata.version + '.html', join(root, 'dist', 'index.html')],
  ['threadpack.mjs', join(root, 'dist-cli', 'threadpack.mjs')],
  ['README.md', join(root, 'README.md')],
  ['README.zh-CN.md', join(root, 'README.zh-CN.md')],
  ['LICENSE.txt', join(root, 'LICENSE')],
  ['third-party-licenses.txt', join(root, 'public', 'third-party-licenses.txt')],
  ['node.exe', runtime],
];
for (const [, source] of files) {
  if (!statSync(source, { throwIfNoEntry: false })?.isFile()) throw new Error('Portable input is missing: ' + source);
}
if (statSync(output, { throwIfNoEntry: false }) && !force) throw new Error('Output already exists. Use --force to replace it: ' + output);
if (archive && statSync(archive, { throwIfNoEntry: false }) && !force) throw new Error('ZIP already exists. Use --force to replace it: ' + archive);

const suffix = process.pid + '-' + randomBytes(6).toString('hex');
const staging = output + '.staging-' + suffix;
const stagingArchive = archive ? archive + '.staging-' + suffix + '.zip' : undefined;
if (statSync(staging, { throwIfNoEntry: false }) || stagingArchive && statSync(stagingArchive, { throwIfNoEntry: false })) {
  throw new Error('A portable staging path already exists. Remove it only after verifying no package process is active.');
}

try {
  mkdirSync(staging, { recursive: true });
  for (const [name, source] of files) copyFileSync(source, join(staging, name));

  const launcher = '@echo off\r\nsetlocal\r\nset "ROOT=%~dp0"\r\n"%ROOT%node.exe" "%ROOT%threadpack.mjs" %*\r\n';
  writeFileSync(join(staging, 'threadpack.cmd'), launcher, 'ascii');
  const appLauncher = '@echo off\r\nsetlocal\r\nset "ROOT=%~dp0"\r\nstart "" "%ROOT%ThreadPack-' + metadata.version + '.html"\r\n';
  writeFileSync(join(staging, 'ThreadPack-Open.cmd'), appLauncher, 'ascii');

  const digest = name => createHash('sha256').update(readFileSync(join(staging, name))).digest('hex');
  const manifestFiles = [...files.map(([name]) => name), 'threadpack.cmd', 'ThreadPack-Open.cmd'];
  const manifest = {
    format: 'threadpack_windows_portable',
    version: metadata.version,
    runtimeIncluded: true,
    runtimeFile: 'node.exe',
    appLauncher: 'ThreadPack-Open.cmd',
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

  replacePath(staging, output, force);
  if (archive) replacePath(stagingArchive, archive, force);
  console.log('Prepared ThreadPack ' + metadata.version + ' Windows portable directory: ' + output);
  if (archive) console.log('Prepared Windows portable ZIP: ' + archive);
} catch (error) {
  rmSync(staging, { recursive: true, force: true });
  if (stagingArchive) rmSync(stagingArchive, { force: true });
  throw error;
}
