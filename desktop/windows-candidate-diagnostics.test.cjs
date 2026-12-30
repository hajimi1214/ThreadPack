const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { DEFAULT_MINIMUM_FREE_BYTES, checkWindowsCandidateEnvironment, inspectDirectory, nodeVersionMeetsRequirement, safeDirectoryLabel } = require('../scripts/diagnose-windows-candidate.cjs');

const diagnosticPath = path.join(__dirname, '..', 'scripts', 'diagnose-windows-candidate.cjs');
const projectRoot = path.resolve(__dirname, '..');

function validInput(overrides = {}) {
  return {
    platform: 'win32',
    arch: 'x64',
    nodeVersion: '22.12.0',
    nodeEngine: '>=20.19.0',
    expectedElectronVersion: '45.6.1',
    electronVersion: '45.6.1',
    electronExecutablePresent: true,
    outputDirectory: { writable: true, freeBytes: DEFAULT_MINIMUM_FREE_BYTES },
    tempDirectory: { writable: true, freeBytes: DEFAULT_MINIMUM_FREE_BYTES },
    cacheDirectory: { writable: true, freeBytes: DEFAULT_MINIMUM_FREE_BYTES },
    ...overrides,
  };
}

function assertEightChecks(result) {
  assert.equal(Array.isArray(result.checks), true);
  assert.equal(result.checks.length, 8);
  assert.ok(result.checks.every(check => typeof check.name === 'string' && check.name.length > 0 && typeof check.passed === 'boolean'));
  assert.equal(new Set(result.checks.map(check => check.name)).size, 8);
}

function createOwnedTempDirectory(t) {
  const tempParent = path.resolve(os.tmpdir());
  const relativeToProject = path.relative(projectRoot, tempParent);
  const isWithinProject = relativeToProject === '' || (!path.isAbsolute(relativeToProject) && relativeToProject !== '..' && !relativeToProject.startsWith(`..${path.sep}`));
  assert.equal(isWithinProject, false, 'OS temp must be outside the candidate worktree.');
  assert.equal(tempParent.toLowerCase().includes(`${path.sep}_npm_cache${path.sep}`), false);
  assert.equal(tempParent.toLowerCase().includes(`${path.sep}_test_temp${path.sep}`), false);
  const ownedDirectory = fs.mkdtempSync(path.join(tempParent, 'threadpack-windows-candidate-test-'));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(ownedDirectory)), tempParent);
    assert.ok(path.basename(ownedDirectory).startsWith('threadpack-windows-candidate-test-'));
    fs.rmSync(ownedDirectory, { recursive: true, force: true });
  });
  return ownedDirectory;
}

test('AC-WC-01: valid Windows x64 candidate passes all preflight checks', () => {
  const result = checkWindowsCandidateEnvironment(validInput());

  assert.equal(result.passed, true);
  assertEightChecks(result);
  assert.ok(result.checks.every(check => check.passed));
});

test('AC-WC-02: Node engine and exact free-space boundary are accepted', () => {
  assert.equal(nodeVersionMeetsRequirement('v20.19.0', '>=20.19.0'), true);
  assert.equal(nodeVersionMeetsRequirement('22.0.0', '>=20.19.0'), true);
  const result = checkWindowsCandidateEnvironment(validInput({ nodeVersion: '20.19.0' }));

  assert.equal(result.passed, true);
});

test('AC-WC-03: invalid or older Node versions fail closed', () => {
  for (const nodeVersion of ['20.18.99', 'not-a-version', '20.19.0-preview']) {
    const result = checkWindowsCandidateEnvironment(validInput({ nodeVersion }));
    assert.equal(result.passed, false, nodeVersion);
    assert.equal(result.checks.find(check => check.name === 'Node.js engine').passed, false);
  }
});

test('AC-WC-04: Electron must match the locked project version and executable', () => {
  for (const overrides of [{ electronVersion: '44.0.0' }, { electronVersion: null }, { electronExecutablePresent: false }]) {
    const result = checkWindowsCandidateEnvironment(validInput(overrides));
    assert.equal(result.passed, false);
    assertEightChecks(result);
  }
});

test('AC-WC-05: unsupported host and architecture fail closed', () => {
  for (const overrides of [{ platform: 'linux' }, { arch: 'arm64' }]) {
    const result = checkWindowsCandidateEnvironment(validInput(overrides));
    assert.equal(result.passed, false);
    assertEightChecks(result);
  }
});

test('AC-WC-06: all three path checks require writable directories and enough space', () => {
  const pathNames = ['outputDirectory', 'tempDirectory', 'cacheDirectory'];
  for (const pathName of pathNames) {
    for (const metrics of [{ writable: false, freeBytes: DEFAULT_MINIMUM_FREE_BYTES }, { writable: true, freeBytes: DEFAULT_MINIMUM_FREE_BYTES - 1 }, { writable: true, freeBytes: null }]) {
      const result = checkWindowsCandidateEnvironment(validInput({ [pathName]: metrics }));
      assert.equal(result.passed, false, `${pathName}: ${JSON.stringify(metrics)}`);
      assertEightChecks(result);
    }
  }
});

test('AC-WC-07: input data remains unchanged', () => {
  const input = validInput();
  const before = structuredClone(input);

  checkWindowsCandidateEnvironment(input);

  assert.deepEqual(input, before);
});

test('AC-WC-08: missing candidate paths inspect their parent without creating output', t => {
  const ownedDirectory = createOwnedTempDirectory(t);
  const candidate = path.join(ownedDirectory, 'not-created', 'candidate-output');
  const metrics = inspectDirectory(candidate);

  assert.equal(metrics.writable, true);
  assert.ok(Number.isFinite(metrics.freeBytes));
  assert.equal(fs.existsSync(candidate), false);
  assert.equal(JSON.stringify(metrics).includes(ownedDirectory), false);
  assert.equal(safeDirectoryLabel(projectRoot, candidate), '<external>');
});

test('AC-WC-09: CLI inspection omits external paths and does not create them', t => {
  const ownedDirectory = createOwnedTempDirectory(t);
  const marker = `private-candidate-path-${process.pid}`;
  const outputPath = path.join(ownedDirectory, marker, 'output');
  const result = spawnSync(process.execPath, [diagnosticPath,
    '--output-dir', outputPath, '--temp-dir', ownedDirectory, '--cache-dir', ownedDirectory,
  ], { encoding: 'utf8', windowsHide: true });
  const report = JSON.parse(result.stdout);

  assert.ok(result.status === 0 || result.status === 1);
  assert.equal(report.outputDirectory, '<external>');
  assert.doesNotMatch(result.stdout, new RegExp(marker));
  assert.equal(fs.existsSync(outputPath), false);
});

test('AC-WC-10: malformed CLI options produce a redacted fail-closed summary', t => {
  const ownedDirectory = createOwnedTempDirectory(t);
  const result = spawnSync(process.execPath, [diagnosticPath, '--output-dir', '--temp-dir', ownedDirectory], {
    encoding: 'utf8', windowsHide: true,
  });
  const report = JSON.parse(result.stdout);

  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.equal(report.passed, false);
  assert.equal(report.checks[0].name, 'Preflight inspection');
  assert.equal(report.checks[0].errorCode, 'MISSING_OPTION_VALUE');
  assert.doesNotMatch(result.stdout, new RegExp(ownedDirectory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});
