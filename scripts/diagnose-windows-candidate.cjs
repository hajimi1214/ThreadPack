const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_MINIMUM_FREE_BYTES = 4 * 1024 ** 3;

function nodeVersionMeetsRequirement(value) {
  const match = String(value).replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return false;
  const [, major, minor] = match.map(Number);
  return major > 20 || major === 20 && minor >= 19;
}

function checkWindowsCandidateEnvironment({
  platform = process.platform,
  arch = process.arch,
  nodeVersion = process.versions.node,
  electronExecutablePresent = false,
  outputDrive,
  outputFreeBytes = 0,
  tempDrive,
  tempFreeBytes = 0,
  cacheDrive,
  cacheFreeBytes = 0,
  minimumFreeBytes = DEFAULT_MINIMUM_FREE_BYTES,
} = {}) {
  const checks = [
    { name: 'Windows host', passed: platform === 'win32', observed: platform },
    { name: 'x64 target host', passed: arch === 'x64', observed: arch },
    { name: 'Node.js engine', passed: nodeVersionMeetsRequirement(nodeVersion), observed: nodeVersion, required: '>=20.19.0' },
    { name: 'Electron runtime', passed: electronExecutablePresent === true, observed: electronExecutablePresent ? 'present' : 'missing' },
    { name: 'Packaging output disk', passed: Number.isFinite(outputFreeBytes) && outputFreeBytes >= minimumFreeBytes,
      volume: outputDrive ?? 'unknown', availableBytes: outputFreeBytes, requiredBytes: minimumFreeBytes },
    { name: 'Temporary files disk', passed: Number.isFinite(tempFreeBytes) && tempFreeBytes >= minimumFreeBytes,
      volume: tempDrive ?? 'unknown', availableBytes: tempFreeBytes, requiredBytes: minimumFreeBytes },
    { name: 'Electron-builder cache disk', passed: Number.isFinite(cacheFreeBytes) && cacheFreeBytes >= minimumFreeBytes,
      volume: cacheDrive ?? 'unknown', availableBytes: cacheFreeBytes, requiredBytes: minimumFreeBytes },
  ];
  return { passed: checks.every(check => check.passed), checks };
}

function optionValue(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error('An option is missing its value.');
  return value;
}

function nearestExistingPath(candidate) {
  let current = path.resolve(candidate);
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) throw new Error('A configured path has no existing parent.');
    current = parent;
  }
  return current;
}

function diskSnapshot(candidate) {
  const existingPath = nearestExistingPath(candidate);
  const root = path.parse(existingPath).root;
  const stats = fs.statfsSync(existingPath);
  return { drive: root.length >= 2 ? root.slice(0, 2).toUpperCase() : 'unknown', freeBytes: stats.bavail * stats.bsize };
}

if (require.main === module) {
  try {
    const root = path.resolve(__dirname, '..');
    const configuration = JSON.parse(fs.readFileSync(path.join(root, 'desktop', 'electron-builder.json'), 'utf8'));
    const outputDirectory = path.resolve(root, optionValue('--output-dir') ?? configuration.directories.output);
    const tempDirectory = optionValue('--temp-dir') ?? process.env.TEMP ?? process.env.TMP ?? os.tmpdir();
    const cacheDirectory = optionValue('--cache-dir') ?? process.env.ELECTRON_BUILDER_CACHE
      ?? path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'electron-builder', 'Cache');
    const output = diskSnapshot(outputDirectory);
    const temporary = diskSnapshot(tempDirectory);
    const cache = diskSnapshot(cacheDirectory);
    const electronExecutablePresent = fs.existsSync(path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe'));
    const relativeOutput = path.relative(root, outputDirectory);
    const outputLabel = relativeOutput && !relativeOutput.startsWith('..') && !path.isAbsolute(relativeOutput)
      ? relativeOutput : '<external>';
    const report = {
      nodeVersion: process.version,
      electronVersion: require(path.join(root, 'node_modules', 'electron', 'package.json')).version,
      outputVolume: output.drive,
      outputDirectory: outputLabel,
      outputFreeBytes: output.freeBytes,
      tempVolume: temporary.drive,
      tempFreeBytes: temporary.freeBytes,
      electronBuilderCacheVolume: cache.drive,
      electronBuilderCacheFreeBytes: cache.freeBytes,
      electronExecutablePresent,
    };
    const result = checkWindowsCandidateEnvironment({
      platform: process.platform, arch: process.arch, nodeVersion: process.versions.node,
      electronExecutablePresent, outputDrive: output.drive, outputFreeBytes: output.freeBytes,
      tempDrive: temporary.drive, tempFreeBytes: temporary.freeBytes,
      cacheDrive: cache.drive, cacheFreeBytes: cache.freeBytes,
    });
    process.stdout.write(JSON.stringify({ ...report, ...result }, null, 2) + '\n');
    if (!result.passed) process.exitCode = 1;
  } catch (cause) {
    const errorCode = cause && typeof cause.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(cause.code)
      ? cause.code : 'INSPECTION_FAILED';
    process.stdout.write(JSON.stringify({ passed: false, checks: [{ name: 'Preflight inspection', passed: false, errorCode }] }, null, 2) + '\n');
    process.exitCode = 1;
  }
}

module.exports = { checkWindowsCandidateEnvironment, nodeVersionMeetsRequirement };
