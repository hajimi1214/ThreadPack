const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function fail(message) { throw new Error(message); }

function info(target) {
  try { return fs.lstatSync(target); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

function isWithin(parent, target) {
  const relative = path.relative(parent, target);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

function assertPath(root, target, label, type) {
  if (!isWithin(root, target)) fail(label + ' must remain beneath the release directory.');
  let current = target;
  while (current !== root) {
    const currentInfo = info(current);
    if (currentInfo?.isSymbolicLink()) fail(label + ' cannot pass through a symbolic link or junction.');
    if (currentInfo && type === 'directory' && !currentInfo.isDirectory()) fail(label + ' must be a regular directory.');
    const parent = path.dirname(current);
    if (parent === current) fail(label + ' is outside the release directory.');
    current = parent;
  }
}

function listFiles(directory, prefix = '') {
  const files = [];
  for (const name of fs.readdirSync(directory).sort()) {
    if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\') || name.includes('\0')) {
      fail('The Portable Bundle contains an invalid entry name.');
    }
    const relative = prefix ? prefix + '/' + name : name;
    const target = path.join(directory, name);
    const targetInfo = info(target);
    if (!targetInfo || targetInfo.isSymbolicLink()) fail('The Portable Bundle contains a symbolic link or changed during verification.');
    if (targetInfo.isDirectory()) files.push(...listFiles(target, relative));
    else if (targetInfo.isFile()) files.push(relative);
    else fail('The Portable Bundle contains a non-regular file.');
  }
  return files;
}

function hashFile(target) {
  return crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');
}

function verifyBundle(bundle) {
  const bundleInfo = info(bundle);
  if (!bundleInfo?.isDirectory() || bundleInfo.isSymbolicLink()) fail('Portable Bundle must be a regular directory.');
  if (info(path.join(bundle, 'INCOMPLETE'))) fail('Portable Bundle contains INCOMPLETE and cannot be archived.');
  const checksumPath = path.join(bundle, 'SHA256SUMS.txt');
  const checksumInfo = info(checksumPath);
  if (!checksumInfo?.isFile() || checksumInfo.isSymbolicLink()) fail('Portable Bundle SHA256SUMS.txt is missing or invalid.');
  const expected = new Map();
  for (const line of fs.readFileSync(checksumPath, 'utf8').trim().split(/\r?\n/)) {
    const match = line.match(/^([a-f0-9]{64})  (.+)$/);
    if (!match || path.isAbsolute(match[2]) || match[2].split('/').some(part => !part || part === '.' || part === '..') || expected.has(match[2])) {
      fail('Portable Bundle SHA256SUMS.txt contains an invalid or duplicate entry.');
    }
    expected.set(match[2], match[1]);
  }
  if (expected.has('SHA256SUMS.txt') || expected.has('INCOMPLETE')) fail('SHA256SUMS.txt must omit itself and INCOMPLETE.');
  const actual = listFiles(bundle).filter(name => name !== 'SHA256SUMS.txt');
  if (actual.length !== expected.size || actual.some(name => !expected.has(name))) fail('Portable Bundle contents do not match SHA256SUMS.txt.');
  for (const [name, digest] of expected) {
    if (hashFile(path.join(bundle, ...name.split('/'))) !== digest) fail('Portable Bundle file failed SHA-256 verification: ' + name);
  }
  return expected;
}

function powerShellVerificationCommand() {
  return [
    "$ProgressPreference='SilentlyContinue'",
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '$source=$env:THREADPACK_BUNDLE_SOURCE',
    '$archive=$env:THREADPACK_BUNDLE_ARCHIVE',
    '$checksumPath=Join-Path $source \'SHA256SUMS.txt\'',
    '$expected=@{}',
    'foreach($line in [System.IO.File]::ReadAllLines($checksumPath)){if($line -notmatch \'^([a-f0-9]{64})  (.+)$\'){throw \'Invalid bundle checksum\'};$expected[$Matches[2]]=$Matches[1]}',
    '$expected[\'SHA256SUMS.txt\']=(Get-FileHash -LiteralPath $checksumPath -Algorithm SHA256).Hash.ToLowerInvariant()',
    'Compress-Archive -Path (Join-Path $source \'*\') -DestinationPath $archive -CompressionLevel Optimal',
    '$zip=[System.IO.Compression.ZipFile]::OpenRead($archive)',
    "try{$seen=@{};foreach($entry in $zip.Entries){if($entry.FullName.EndsWith('/')){continue};$name=$entry.FullName.Replace('\\','/');if($name.StartsWith('ThreadPack-Portable-Bundle/')){$name=$name.Substring('ThreadPack-Portable-Bundle/'.Length)};if($name.StartsWith('/') -or $name.Split('/') -contains '..' -or !$expected.ContainsKey($name) -or $seen.ContainsKey($name)){throw 'Unexpected or duplicate ZIP entry'};$stream=$entry.Open();$sha=[System.Security.Cryptography.SHA256]::Create();try{$digest=([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant()}finally{$stream.Dispose();$sha.Dispose()};if($digest -ne $expected[$name]){throw 'ZIP entry hash mismatch'};$seen[$name]=$true};if($seen.Count -ne $expected.Count){throw 'ZIP entries do not match the bundle manifest'}}finally{$zip.Dispose()}",
  ].join('; ');
}

function main() {
  if (process.platform !== 'win32') fail('Portable Bundle ZIP creation requires Windows PowerShell.');
  if (process.argv.length !== 5 || process.argv[3] !== '--out') {
    fail('Usage: node scripts/archive-portable-bundle.cjs release/<package>/ThreadPack-Portable-Bundle --out release/<package>/ThreadPack-Portable-Bundle.zip');
  }
  const root = path.resolve(process.cwd());
  const releaseRoot = path.join(root, 'release');
  const bundleArgument = process.argv[2];
  const archiveArgument = process.argv[4];
  const bundleParts = bundleArgument.split(/[\\/]/);
  const archiveParts = archiveArgument.split(/[\\/]/);
  if (path.isAbsolute(bundleArgument) || bundleParts[0] !== 'release' || bundleParts.at(-1) !== 'ThreadPack-Portable-Bundle'
    || bundleParts.some(part => !part || part === '.' || part === '..') || path.isAbsolute(archiveArgument)
    || archiveParts[0] !== 'release' || archiveParts.some(part => !part || part === '.' || part === '..')
    || !archiveArgument.toLowerCase().endsWith('.zip')) fail('Use relative release paths for the bundle and ZIP.');
  const bundle = path.resolve(root, bundleArgument);
  const archive = path.resolve(root, archiveArgument);
  assertPath(releaseRoot, bundle, 'Portable Bundle', 'directory');
  assertPath(releaseRoot, path.dirname(archive), 'ZIP parent', 'directory');
  if (archive === bundle || isWithin(bundle, archive) || isWithin(archive, bundle)) fail('ZIP and Portable Bundle paths must be separate.');
  if (info(archive)) fail('ZIP already exists; it will not be overwritten.');
  const expected = verifyBundle(bundle);
  if (!expected.size) fail('Portable Bundle is empty.');
  const stagingArchive = archive.slice(0, -4) + '.staging-' + process.pid + '-' + crypto.randomBytes(5).toString('hex') + '.zip';
  if (info(stagingArchive)) fail('Portable ZIP staging file already exists.');
  try {
    const powershellPath = path.resolve(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text', '-EncodedCommand',
      Buffer.from(powerShellVerificationCommand(), 'utf16le').toString('base64')], {
      encoding: 'utf8', timeout: 240_000, windowsHide: true,
      env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: process.env.TEMP, TMP: process.env.TMP,
        THREADPACK_BUNDLE_SOURCE: bundle, THREADPACK_BUNDLE_ARCHIVE: stagingArchive },
    });
    const stagedInfo = info(stagingArchive);
    if (!stagedInfo?.isFile() || stagedInfo.isSymbolicLink() || stagedInfo.size === 0) fail('Portable ZIP was not created as a regular nonempty file.');
    if (info(archive)) fail('ZIP output appeared during archive creation; refusing to overwrite it.');
    fs.renameSync(stagingArchive, archive);
    process.stdout.write('Prepared and verified Portable Bundle ZIP: ' + path.relative(root, archive) + '\n');
  } catch (error) {
    fs.rmSync(stagingArchive, { force: true });
    throw error;
  }
}

try { main(); }
catch (error) {
  const message = error instanceof Error ? error.message : 'Unknown archive error.';
  process.stderr.write('Portable Bundle ZIP failed: ' + message + '\n');
  process.exitCode = 1;
}
