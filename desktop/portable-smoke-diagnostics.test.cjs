const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  MAX_OUTPUT_CHARS,
  appendPortableSmokeOutput,
  cleanupPortableSmokeDirectory,
  readPortableSmokeLog,
  writePortableSmokeDiagnostics,
} = require('./portable-smoke-diagnostics.cjs');

function withDiagnosticsDirectory(run) {
  const root = path.resolve(process.env.THREADPACK_DESKTOP_SMOKE_TEST_ROOT || os.tmpdir());
  fs.mkdirSync(root, { recursive: true });
  const directory = fs.mkdtempSync(path.join(root, 'threadpack-portable-smoke-diagnostics-'));
  try { run(directory); }
  finally {
    assert.equal(path.dirname(path.resolve(directory)), root);
    assert.ok(path.basename(directory).startsWith('threadpack-portable-smoke-diagnostics-'));
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
}

test('portable smoke diagnostics persist bounded process output and stage metadata', () => {
  const longOutput = appendPortableSmokeOutput('', Buffer.alloc(MAX_OUTPUT_CHARS + 50, 'x'));
  assert.equal(longOutput.length, MAX_OUTPUT_CHARS);

  withDiagnosticsDirectory(directory => {
    const result = writePortableSmokeDiagnostics(directory, {
      stage: 'second-launch',
      executableSha256: 'a'.repeat(64),
      runs: [{ name: 'single-file-portable-first.json', exitCode: 1, signal: null, timedOut: false,
        spawnErrorCode: null, stdout: longOutput, stderr: 'profile-init-failed', electronLog: longOutput, appTrace: longOutput }],
      outcome: { status: 'failed', code: 'ERR_ASSERTION' },
    });
    assert.equal(result.written, true);
    const report = JSON.parse(fs.readFileSync(result.path, 'utf8'));
    assert.equal(report.schema, 'threadpack.portable-smoke-diagnostics.v1');
    assert.equal(report.stage, 'second-launch');
    assert.equal(report.executableSha256, 'a'.repeat(64));
    assert.equal(report.runs[0].exitCode, 1);
    assert.equal(report.runs[0].stdout.length, MAX_OUTPUT_CHARS);
    assert.equal(report.runs[0].stderr, 'profile-init-failed');
    assert.equal(report.runs[0].electronLog.length, MAX_OUTPUT_CHARS);
    assert.equal(report.runs[0].appTrace.length, MAX_OUTPUT_CHARS);
    assert.deepEqual(report.outcome, { status: 'failed', code: 'ERR_ASSERTION' });
    const logPath = path.join(directory, 'electron.log');
    fs.writeFileSync(logPath, 'prefix' + 'x'.repeat(MAX_OUTPUT_CHARS));
    const log = readPortableSmokeLog(logPath);
    assert.equal(log.code, null);
    assert.equal(log.text.length, MAX_OUTPUT_CHARS);
    assert.ok(!log.text.startsWith('prefix'));
  });
});

test('portable smoke diagnostics refuse a symlinked output directory', () => {
  withDiagnosticsDirectory(directory => {
    const link = path.join(directory, 'redirect');
    fs.symlinkSync(directory, link, 'junction');
    assert.deepEqual(writePortableSmokeDiagnostics(link, {
      stage: 'launch', executableSha256: 'b'.repeat(64), runs: [], outcome: { status: 'failed', code: 'EACCES' },
    }), { written: false, code: 'unsafe-directory' });
  });
});

test('portable smoke cleanup removes extracted files while preserving bounded diagnostics', () => {
  withDiagnosticsDirectory(root => {
    const directory = fs.mkdtempSync(path.join(root, 'threadpack-single-file-portable-smoke-'));
    fs.writeFileSync(path.join(directory, 'smoke-diagnostics.json'), '{"status":"failed"}');
    fs.mkdirSync(path.join(directory, 'data'));
    fs.writeFileSync(path.join(directory, 'data', 'project.jsonl'), 'synthetic project data');
    fs.writeFileSync(path.join(directory, 'ThreadPack.exe'), 'synthetic executable payload');

    const result = cleanupPortableSmokeDirectory(directory, {
      rootPath: root,
      expectedPrefix: 'threadpack-single-file-portable-smoke-',
      preserveFileNames: ['smoke-diagnostics.json'],
    });
    assert.equal(result.cleaned, true);
    assert.deepEqual(result.preservedFiles, ['smoke-diagnostics.json']);
    assert.deepEqual(fs.readdirSync(directory), ['smoke-diagnostics.json']);

    const removed = cleanupPortableSmokeDirectory(directory, {
      rootPath: root,
      expectedPrefix: 'threadpack-single-file-portable-smoke-',
    });
    assert.equal(removed.cleaned, true);
    assert.equal(fs.existsSync(directory), false);
  });
});

test('portable smoke cleanup refuses directories outside its owned prefix', () => {
  withDiagnosticsDirectory(root => {
    const directory = fs.mkdtempSync(path.join(root, 'unowned-smoke-directory-'));
    fs.writeFileSync(path.join(directory, 'keep.txt'), 'preserve');
    const result = cleanupPortableSmokeDirectory(directory, {
      rootPath: root,
      expectedPrefix: 'threadpack-single-file-portable-smoke-',
    });
    assert.deepEqual(result, { cleaned: false, code: 'unsafe-cleanup-boundary' });
    assert.equal(fs.readFileSync(path.join(directory, 'keep.txt'), 'utf8'), 'preserve');
    fs.rmSync(directory, { recursive: true, force: true });
  });
});
