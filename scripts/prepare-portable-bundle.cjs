const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const bundleName = 'ThreadPack-Portable-Bundle';
const incompleteName = 'INCOMPLETE';
const checksumsName = 'SHA256SUMS.txt';

function fail(message) {
  throw new Error(message);
}

function info(target) {
  try {
    return fs.lstatSync(target);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function isWithin(parent, target) {
  const relative = path.relative(parent, target);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function assertDirectoryPath(base, target, label) {
  if (!isWithin(base, target)) fail(label + ' must remain beneath the release directory.');
  const baseInfo = info(base);
  if (!baseInfo || !baseInfo.isDirectory() || baseInfo.isSymbolicLink()) fail('The release directory must be a regular directory.');
  let current = base;
  for (const part of path.relative(base, target).split(path.sep)) {
    current = path.join(current, part);
    const currentInfo = info(current);
    if (!currentInfo || !currentInfo.isDirectory() || currentInfo.isSymbolicLink()) {
      fail(label + ' parents must exist as regular directories without symbolic links.');
    }
  }
}

function assertRegularFile(target, label) {
  const targetInfo = info(target);
  if (!targetInfo || !targetInfo.isFile() || targetInfo.isSymbolicLink()) fail('Required bundle file is missing or not regular: ' + label);
}

function copyDirectory(source, destination) {
  const sourceInfo = info(source);
  if (!sourceInfo || !sourceInfo.isDirectory() || sourceInfo.isSymbolicLink()) fail('The win-unpacked source must be a regular directory.');
  const entries = fs.readdirSync(source).sort();
  for (const name of entries) {
    if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\') || name.includes('\0')) {
      fail('The source contains an invalid entry name.');
    }
    const sourceEntry = path.join(source, name);
    const destinationEntry = path.join(destination, name);
    const entryInfo = info(sourceEntry);
    if (!entryInfo || entryInfo.isSymbolicLink()) fail('The source contains a symbolic link or changed during copying.');
    if (entryInfo.isDirectory()) {
      fs.mkdirSync(destinationEntry);
      copyDirectory(sourceEntry, destinationEntry);
    } else if (entryInfo.isFile()) {
      fs.copyFileSync(sourceEntry, destinationEntry, fs.constants.COPYFILE_EXCL);
    } else {
      fail('The source contains a non-regular file.');
    }
  }
}

function listFiles(directory, prefix) {
  const files = [];
  for (const name of fs.readdirSync(directory).sort()) {
    const relative = prefix ? prefix + '/' + name : name;
    const target = path.join(directory, name);
    const targetInfo = info(target);
    if (!targetInfo || targetInfo.isSymbolicLink()) fail('The bundle contains a symbolic link or changed during verification.');
    if (targetInfo.isDirectory()) files.push(...listFiles(target, relative));
    else if (targetInfo.isFile()) files.push(relative);
    else fail('The bundle contains a non-regular file.');
  }
  return files;
}

function sha256(target) {
  return crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');
}

function writeExclusive(target, contents) {
  fs.writeFileSync(target, contents, { flag: 'wx', encoding: 'utf8' });
}

function optionalArgument(name) {
  if (process.argv[3] !== name) return undefined;
  const value = process.argv[4];
  if (!value || value.startsWith('--')) fail(name + ' requires a value.');
  return value;
}

function preparePortableBundle() {
  const zipArgument = optionalArgument('--zip');
  if (process.argv.length !== (zipArgument ? 5 : 3)) {
    fail('Usage: node scripts/prepare-portable-bundle.cjs release/<package>/win-unpacked [--zip release/<package>/ThreadPack-Portable-Bundle.zip]');
  }
  const root = path.resolve(process.cwd());
  const releaseRoot = path.join(root, 'release');
  const sourceArgument = process.argv[2];
  const sourceParts = sourceArgument.split(/[\\/]/);
  if (path.isAbsolute(sourceArgument) || sourceParts[0] !== 'release' || sourceParts[sourceParts.length - 1] !== 'win-unpacked'
    || sourceParts.some(part => !part || part === '.' || part === '..')) {
    fail('The source must be a relative release/.../win-unpacked path.');
  }

  const source = path.resolve(root, sourceArgument);
  if (!isWithin(releaseRoot, source)) fail('The source must remain beneath the release directory.');
  const sourceParent = path.dirname(source);
  assertDirectoryPath(releaseRoot, sourceParent, 'Source');
  const destination = path.join(sourceParent, bundleName);
  const archive = zipArgument ? path.resolve(root, zipArgument) : undefined;
  if (archive) {
    const archiveParts = zipArgument.split(/[\/]/);
    if (path.isAbsolute(zipArgument) || archiveParts[0] !== 'release'
      || archiveParts.some(part => !part || part === '.' || part === '..')
      || !archive.toLowerCase().endsWith('.zip')) {
      fail('The ZIP must be a relative release/*.zip path.');
    }
    assertDirectoryPath(releaseRoot, path.dirname(archive), 'ZIP');
    if (archive === destination || isWithin(destination, archive)) fail('The ZIP must be outside the bundle directory.');
  }
  if (!isWithin(releaseRoot, destination) || path.dirname(destination) !== sourceParent) {
    fail('The bundle destination must be a sibling beneath the release directory.');
  }
  if (info(destination)) fail('The bundle destination already exists and will not be overwritten.');
  if (archive && info(archive)) fail('The ZIP already exists and will not be overwritten.');

  fs.mkdirSync(destination);
  const incompletePath = path.join(destination, incompleteName);
  const stagingArchive = archive ? archive.replace(/.zip$/iu, '.staging-' + process.pid + '.zip') : undefined;
  let markerWritten = false;
  try {
    writeExclusive(incompletePath, 'Portable bundle generation is incomplete. Do not use this directory.\n');
    markerWritten = true;
    copyDirectory(source, destination);
    assertRegularFile(path.join(destination, 'ThreadPack.exe'), 'ThreadPack.exe');
    assertRegularFile(path.join(destination, 'resources', 'app.asar'), 'resources/app.asar');
    assertRegularFile(path.join(destination, 'resources', 'mcp-server-cli.mjs'), 'resources/mcp-server-cli.mjs');

    const launcher = [
      '@echo off',
      'setlocal',
      'set "THREADPACK_PORTABLE_PROFILE=1"',
      '"%~dp0ThreadPack.exe" %*',
      'exit /b %ERRORLEVEL%',
      '',
    ].join('\r\n');
    const mcpLauncher = [
      '@echo off',
      'setlocal',
      'set "THREADPACK_PORTABLE_PROFILE=1"',
      'set "ELECTRON_RUN_AS_NODE=1"',
      '"%~dp0ThreadPack.exe" "%~dp0resources\\mcp-server-cli.mjs" %*',
      'exit /b %ERRORLEVEL%',
      '',
    ].join('\r\n');
    const readme = [
      'ThreadPack Portable Bundle',
      '===========================',
      '',
      'Start the desktop app with Start-ThreadPack.cmd. Its portable profile is stored in the data directory beside this launcher.',
      'Start the packaged MCP server with Start-ThreadPack-MCP.cmd. All arguments are forwarded to resources\\mcp-server-cli.mjs.',
      'Keep the complete directory together; do not move or remove files inside resources.',
      'SHA256SUMS.txt lists SHA-256 hashes for every bundle file except itself and the temporary INCOMPLETE marker.',
      '',
    ].join('\r\n');
    writeExclusive(path.join(destination, 'Start-ThreadPack.cmd'), launcher);
    writeExclusive(path.join(destination, 'Start-ThreadPack-MCP.cmd'), mcpLauncher);
    writeExclusive(path.join(destination, 'README-PORTABLE.txt'), readme);

    const files = listFiles(destination).filter(name => name !== incompleteName && name !== checksumsName);
    const checksums = files.map(name => sha256(path.join(destination, ...name.split('/'))) + '  ' + name).join('\n') + '\n';
    writeExclusive(path.join(destination, checksumsName), checksums);
    for (const line of checksums.trimEnd().split('\n')) {
      const match = line.match(/^([a-f0-9]{64})  (.+)$/);
      if (!match || sha256(path.join(destination, ...match[2].split('/'))) !== match[1]) fail('A bundle file failed SHA-256 verification.');
    }
    if (listFiles(destination).some(name => name !== checksumsName && name !== incompleteName && !files.includes(name))) {
      fail('The bundle contains an unhashed file.');
    }
    fs.unlinkSync(incompletePath);
    markerWritten = false;
    if (archive) {
      const powershellPath = path.resolve(process.env.SystemRoot || 'C:\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const command = "$ErrorActionPreference='Stop'; Compress-Archive -Path $env:THREADPACK_BUNDLE_SOURCE -DestinationPath $env:THREADPACK_BUNDLE_ARCHIVE -CompressionLevel Optimal";
      execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text', '-EncodedCommand',
        Buffer.from(command, 'utf16le').toString('base64')], {
        encoding: 'utf8', timeout: 180_000, windowsHide: true,
        env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP, TMP: process.env.TMP,
          THREADPACK_BUNDLE_SOURCE: destination, THREADPACK_BUNDLE_ARCHIVE: stagingArchive },
      });
      assertRegularFile(stagingArchive, 'Portable Bundle ZIP');
      fs.renameSync(stagingArchive, archive);
    }
    process.stdout.write('Prepared portable bundle: ' + path.relative(root, destination) + '\n');
    if (archive) process.stdout.write('Prepared portable bundle ZIP: ' + path.relative(root, archive) + '\n');
  } catch (error) {
    if (!markerWritten) {
      try { writeExclusive(incompletePath, 'Portable bundle generation is incomplete. Do not use this directory.\n'); } catch {}
    }
    if (stagingArchive) fs.rmSync(stagingArchive, { force: true });
    throw error;
  }
}

if (require.main === module) {
  try {
    preparePortableBundle();
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'unknown error';
    process.stderr.write('Portable bundle preparation failed: ' + detail + '\n');
    process.exitCode = 1;
  }
}
