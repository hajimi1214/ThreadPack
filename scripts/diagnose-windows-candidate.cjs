const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_MINIMUM_FREE_BYTES = 4 * 1024 ** 3;
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;

function parseVersion(value) {
  const match = String(value ?? '').replace(/^v/, '').match(VERSION_PATTERN);
  return match ? match.slice(1, 4).map(Number) : null;
}

function nodeVersionMeetsRequirement(value, requirement) {
  const actualMatch = String(value ?? '').replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)$/);
  const actual = actualMatch ? actualMatch.slice(1, 4).map(Number) : null;
  const match = String(requirement ?? '').match(/^>=(\d+)\.(\d+)\.(\d+)$/);
  if (!actual || !match) return false;
  const required = match.slice(1, 4).map(Number);
  for (let index = 0; index < required.length; index += 1) {
    if (actual[index] > required[index]) return true;
    if (actual[index] < required[index]) return false;
  }
  return true;
}

function safeErrorCode(value) {
  return typeof value === 'string' && /^[A-Z0-9_]{1,32}$/.test(value) ? value : 'INSPECTION_FAILED';
}

function nearestExistingDirectory(candidate) {
  let current = path.resolve(candidate);
  for (;;) {
    try {
      const info = fs.statSync(current);
      if (!info.isDirectory()) {
        const error = new Error('Configured path is not a directory.');
        error.code = 'NOT_DIRECTORY';
        throw error;
      }
      return current;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      const parent = path.dirname(current);
      if (parent === current) {
        const missing = new Error('No existing parent directory was found.');
        missing.code = 'PATH_NOT_FOUND';
        throw missing;
      }
      current = parent;
    }
  }
}

function inspectDirectory(candidate) {
  if (typeof candidate !== 'string' || candidate.trim() === '') {
    return { writable: false, freeBytes: null, errorCode: 'INVALID_PATH' };
  }

  let existingDirectory;
  try {
    existingDirectory = nearestExistingDirectory(candidate);
  } catch (error) {
    return { writable: false, freeBytes: null, errorCode: safeErrorCode(error?.code) };
  }

  let writable = false;
  let writeErrorCode = null;
  try {
    fs.accessSync(existingDirectory, fs.constants.W_OK);
    writable = true;
  } catch (error) {
    writeErrorCode = safeErrorCode(error?.code);
  }

  if (typeof fs.statfsSync !== 'function') {
    return { writable, freeBytes: null, errorCode: writeErrorCode ?? 'STATFS_UNAVAILABLE' };
  }

  try {
    const volume = fs.statfsSync(existingDirectory);
    const freeBytes = volume.bavail * volume.bsize;
    if (!Number.isFinite(freeBytes) || freeBytes < 0) {
      return { writable, freeBytes: null, errorCode: writeErrorCode ?? 'INVALID_CAPACITY' };
    }
    return { writable, freeBytes, errorCode: writeErrorCode };
  } catch (error) {
    return { writable, freeBytes: null, errorCode: writeErrorCode ?? safeErrorCode(error?.code) };
  }
}

function safeDirectoryLabel(root, candidate) {
  if (typeof candidate !== 'string' || candidate.trim() === '') return '<unavailable>';
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  const isInsideRoot = relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
  return isInsideRoot ? '<project>' : '<external>';
}

function directoryCheck(name, metrics, minimumFreeBytes) {
  const writable = metrics?.writable === true;
  const freeBytes = Number.isFinite(metrics?.freeBytes) && metrics.freeBytes >= 0 ? metrics.freeBytes : null;
  const hasEnoughSpace = freeBytes !== null && Number.isFinite(minimumFreeBytes) && minimumFreeBytes > 0
    && freeBytes >= minimumFreeBytes;
  const remediation = !writable
    ? 'Choose a writable directory or fix its permissions; the preflight does not create directories.'
    : !hasEnoughSpace
      ? 'Free space on this volume or redirect this path to a volume with the required capacity.'
      : null;
  return {
    name,
    passed: writable && hasEnoughSpace,
    writable,
    availableBytes: freeBytes,
    requiredBytes: Number.isFinite(minimumFreeBytes) && minimumFreeBytes > 0 ? minimumFreeBytes : null,
    errorCode: metrics?.errorCode ? safeErrorCode(metrics.errorCode) : null,
    remediation,
  };
}

function checkWindowsCandidateEnvironment({
  platform = process.platform,
  arch = process.arch,
  nodeVersion = process.versions.node,
  nodeEngine = '>=20.19.0',
  expectedElectronVersion,
  electronVersion,
  electronExecutablePresent = false,
  outputDirectory = {},
  tempDirectory = {},
  cacheDirectory = {},
  minimumFreeBytes = DEFAULT_MINIMUM_FREE_BYTES,
} = {}) {
  const expectedElectronIsValid = parseVersion(expectedElectronVersion) !== null;
  const installedElectronIsValid = parseVersion(electronVersion) !== null;
  const checks = [
    {
      name: 'Windows host',
      passed: platform === 'win32',
      observed: platform,
      remediation: platform === 'win32' ? null : 'Run the candidate build preflight on Windows.',
    },
    {
      name: 'x64 target host',
      passed: arch === 'x64',
      observed: arch,
      remediation: arch === 'x64' ? null : 'Use an x64 Node.js host for the current Windows candidate.',
    },
    {
      name: 'Node.js engine',
      passed: nodeVersionMeetsRequirement(nodeVersion, nodeEngine),
      observed: nodeVersion,
      required: nodeEngine,
      remediation: nodeVersionMeetsRequirement(nodeVersion, nodeEngine)
        ? null : `Install a Node.js version satisfying ${nodeEngine} and rerun the preflight.`,
    },
    {
      name: 'Electron package version',
      passed: expectedElectronIsValid && installedElectronIsValid && electronVersion === expectedElectronVersion,
      expected: expectedElectronIsValid ? expectedElectronVersion : null,
      installed: installedElectronIsValid ? electronVersion : null,
      remediation: expectedElectronIsValid && installedElectronIsValid && electronVersion === expectedElectronVersion
        ? null : 'Run npm ci to restore the Electron version declared by the project manifest and lockfile.',
    },
    {
      name: 'Electron executable',
      passed: electronExecutablePresent === true,
      observed: electronExecutablePresent === true ? 'present' : 'missing',
      remediation: electronExecutablePresent === true ? null : 'Run npm ci and confirm the Electron package finished installing.',
    },
    directoryCheck('Packaging output path', outputDirectory, minimumFreeBytes),
    directoryCheck('Temporary path', tempDirectory, minimumFreeBytes),
    directoryCheck('Electron-builder cache path', cacheDirectory, minimumFreeBytes),
  ];
  return { passed: checks.every(check => check.passed), checks };
}

function codedError(code) {
  const error = new Error('Preflight option is invalid.');
  error.code = code;
  return error;
}

function parseOptions(args) {
  const allowed = new Set(['--output-dir', '--temp-dir', '--cache-dir', '--minimum-free-bytes']);
  const options = new Map();
  for (let index = 0; index < args.length; index += 1) {
    const name = args[index];
    if (!allowed.has(name)) throw codedError('UNKNOWN_OPTION');
    if (options.has(name)) throw codedError('DUPLICATE_OPTION');
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw codedError('MISSING_OPTION_VALUE');
    options.set(name, value);
    index += 1;
  }
  if (options.has('--minimum-free-bytes')) {
    const value = options.get('--minimum-free-bytes');
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0) {
      throw codedError('INVALID_OPTION_VALUE');
    }
  }
  return options;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function runPreflight(args = process.argv.slice(2), env = process.env) {
  const root = path.resolve(__dirname, '..');
  const options = parseOptions(args);
  const manifest = readJson(path.join(root, 'package.json'));
  const builder = readJson(path.join(root, 'desktop', 'electron-builder.json'));
  const electronManifestPath = path.join(root, 'node_modules', 'electron', 'package.json');
  let installedElectronVersion = null;
  try {
    const installedElectron = readJson(electronManifestPath);
    installedElectronVersion = typeof installedElectron.version === 'string' ? installedElectron.version : null;
  } catch {
    installedElectronVersion = null;
  }
  const expectedElectronVersion = manifest.devDependencies?.electron ?? manifest.dependencies?.electron;
  const executablePath = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  let electronExecutablePresent = false;
  try { electronExecutablePresent = fs.statSync(executablePath).isFile(); } catch { electronExecutablePresent = false; }

  const outputPath = path.resolve(root, options.get('--output-dir') ?? builder.directories.output);
  const tempPath = options.get('--temp-dir') ?? env.TEMP ?? env.TMP ?? os.tmpdir();
  const cachePath = options.get('--cache-dir') ?? env.ELECTRON_BUILDER_CACHE
    ?? path.join(env.LOCALAPPDATA ?? os.homedir(), 'electron-builder', 'Cache');
  const outputDirectory = inspectDirectory(outputPath);
  const tempDirectory = inspectDirectory(tempPath);
  const cacheDirectory = inspectDirectory(cachePath);
  const minimumFreeBytes = options.has('--minimum-free-bytes')
    ? Number(options.get('--minimum-free-bytes')) : DEFAULT_MINIMUM_FREE_BYTES;
  const result = checkWindowsCandidateEnvironment({
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.versions.node,
    nodeEngine: manifest.engines?.node,
    expectedElectronVersion,
    electronVersion: installedElectronVersion,
    electronExecutablePresent,
    outputDirectory,
    tempDirectory,
    cacheDirectory,
    minimumFreeBytes,
  });
  return {
    nodeVersion: process.version,
    expectedElectronVersion: parseVersion(expectedElectronVersion) ? expectedElectronVersion : null,
    electronVersion: parseVersion(installedElectronVersion) ? installedElectronVersion : null,
    minimumFreeBytes,
    outputDirectory: safeDirectoryLabel(root, outputPath),
    tempDirectory: safeDirectoryLabel(root, tempPath),
    cacheDirectory: safeDirectoryLabel(root, cachePath),
    ...result,
  };
}

function main() {
  try {
    const report = runPreflight();
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    const report = {
      passed: false,
      checks: [{
        name: 'Preflight inspection',
        passed: false,
        errorCode: safeErrorCode(error?.code),
        remediation: 'Check the candidate configuration and options, then rerun; filesystem paths and error details are omitted.',
      }],
    };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = {
  DEFAULT_MINIMUM_FREE_BYTES,
  checkWindowsCandidateEnvironment,
  inspectDirectory,
  nodeVersionMeetsRequirement,
  safeDirectoryLabel,
};
