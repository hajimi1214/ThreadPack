const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { checkWindowsCandidateEnvironment } = require('../scripts/diagnose-windows-candidate.cjs');
const diagnosticPath = path.join(__dirname, '..', 'scripts', 'diagnose-windows-candidate.cjs');

const GIB = 1024 ** 3;
const MINIMUM_FREE_BYTES = 4 * GIB;

function validInput(overrides = {}) {
  return {
    platform: 'win32',
    arch: 'x64',
    nodeVersion: '22.12.0',
    electronExecutablePresent: true,
    outputDrive: 'D:',
    outputFreeBytes: 8 * GIB,
    tempDrive: 'D:',
    tempFreeBytes: 8 * GIB,
    cacheDrive: 'D:',
    cacheFreeBytes: 8 * GIB,
    ...overrides,
  };
}

function assertSevenNamedChecks(result) {
  assert.equal(Array.isArray(result.checks), true);
  assert.equal(result.checks.length, 7);
  assert.ok(result.checks.every(check =>
    typeof check.name === 'string' && check.name.length > 0 && typeof check.passed === 'boolean'));
  assert.equal(new Set(result.checks.map(check => check.name)).size, 7);
}

function assertOneFailedCheck(result) {
  assert.equal(result.passed, false);
  assertSevenNamedChecks(result);
  assert.equal(result.checks.filter(check => !check.passed).length, 1);
}

test('AC-WC-01: a valid Windows x64 candidate passes all seven checks', () => {
  const result = checkWindowsCandidateEnvironment(validInput());

  assert.equal(result.passed, true);
  assertSevenNamedChecks(result);
  assert.ok(result.checks.every(check => check.passed));
});

test('AC-WC-02: exact Node and default free-space minimums pass', () => {
  const result = checkWindowsCandidateEnvironment(validInput({
    nodeVersion: '20.19.0',
    outputFreeBytes: MINIMUM_FREE_BYTES,
    tempFreeBytes: MINIMUM_FREE_BYTES,
    cacheFreeBytes: MINIMUM_FREE_BYTES,
  }));

  assert.equal(result.passed, true);
  assert.ok(result.checks.every(check => check.passed));
});

test('AC-WC-03: Node versions below 20.19.0 fail', () => {
  const result = checkWindowsCandidateEnvironment(validInput({ nodeVersion: '20.18.99' }));

  assertOneFailedCheck(result);
});

test('AC-WC-04: a missing packaged Electron executable fails', () => {
  const result = checkWindowsCandidateEnvironment(validInput({ electronExecutablePresent: false }));

  assertOneFailedCheck(result);
});

test('AC-WC-05: insufficient output-drive space fails', () => {
  const result = checkWindowsCandidateEnvironment(validInput({ outputFreeBytes: 0 }));

  assertOneFailedCheck(result);
});

test('AC-WC-06: insufficient temp-drive space fails', () => {
  const result = checkWindowsCandidateEnvironment(validInput({ tempFreeBytes: 0 }));

  assertOneFailedCheck(result);
});

test('AC-WC-07: insufficient Electron-builder cache space fails', () => {
  const result = checkWindowsCandidateEnvironment(validInput({ cacheFreeBytes: 0 }));

  assertOneFailedCheck(result);
});

test('AC-WC-08: a non-Windows platform fails', () => {
  const result = checkWindowsCandidateEnvironment(validInput({ platform: 'linux' }));

  assertOneFailedCheck(result);
});

test('AC-WC-09: a non-x64 architecture fails', () => {
  const result = checkWindowsCandidateEnvironment(validInput({ arch: 'arm64' }));

  assertOneFailedCheck(result);
});

test('AC-WC-10: the configured free-space minimum is honored', () => {
  const minimumFreeBytes = 2 * GIB;
  const result = checkWindowsCandidateEnvironment(validInput({
    minimumFreeBytes,
    outputFreeBytes: minimumFreeBytes,
    tempFreeBytes: minimumFreeBytes,
    cacheFreeBytes: minimumFreeBytes,
  }));

  assert.equal(result.passed, true);
  assert.ok(result.checks.every(check => check.passed));
});

test('AC-WC-11: evaluating a candidate does not mutate the input', () => {
  const input = validInput();
  const before = { ...input };

  checkWindowsCandidateEnvironment(input);

  assert.deepEqual(input, before);
});

test('AC-WC-12: external output labels are redacted and inspection creates no directory', t => {
  if (process.platform !== 'win32') { t.skip('Windows paths are platform-specific.'); return; }
  const pathMarker = 'threadpack-private-output-label-' + process.pid;
  const outputDirectory = path.join(os.tmpdir(), pathMarker);
  assert.equal(fs.existsSync(outputDirectory), false);
  const tempDirectory = process.env.TEMP ?? os.tmpdir();
  const cacheDirectory = process.env.ELECTRON_BUILDER_CACHE ?? tempDirectory;
  const result = spawnSync(process.execPath, [diagnosticPath,
    '--output-dir', outputDirectory, '--temp-dir', tempDirectory, '--cache-dir', cacheDirectory],
  { encoding: 'utf8', windowsHide: true });
  const report = JSON.parse(result.stdout);
  assert.equal(report.outputDirectory, '<external>');
  assert.doesNotMatch(result.stdout, new RegExp(pathMarker));
  assert.equal(fs.existsSync(outputDirectory), false);
});

test('AC-WC-13: inspection errors still produce a safe JSON summary', t => {
  if (process.platform !== 'win32') { t.skip('Windows candidate diagnostics are platform-specific.'); return; }
  const tempDirectory = process.env.TEMP ?? os.tmpdir();
  const result = spawnSync(process.execPath, [diagnosticPath,
    '--output-dir', '--temp-dir', tempDirectory, '--cache-dir', tempDirectory],
  { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.passed, false);
  assert.equal(summary.checks[0].name, 'Preflight inspection');
  assert.doesNotMatch(result.stdout, /[A-Z]:\\Users\\/i);
});
