const fs = require('node:fs');
const path = require('node:path');

const MAX_OUTPUT_CHARS = 128 * 1024;

function safeCode(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : 'unknown';
}

function appendPortableSmokeOutput(current, chunk) {
  const combined = current + chunk.toString('utf8');
  return combined.length > MAX_OUTPUT_CHARS ? combined.slice(-MAX_OUTPUT_CHARS) : combined;
}

function readPortableSmokeLog(logPath) {
  try {
    const info = fs.lstatSync(logPath);
    if (!info.isFile() || info.isSymbolicLink()) return { text: '', code: 'unsafe-log-file' };
    const handle = fs.openSync(logPath, 'r');
    try {
      const size = fs.fstatSync(handle).size;
      const length = Math.min(size, MAX_OUTPUT_CHARS);
      const buffer = Buffer.alloc(length);
      fs.readSync(handle, buffer, 0, length, Math.max(0, size - length));
      return { text: buffer.toString('utf8'), code: null };
    } finally { fs.closeSync(handle); }
  } catch (error) {
    return { text: '', code: error?.code === 'ENOENT' ? null : safeCode(error?.code || error?.name) };
  }
}

function writePortableSmokeDiagnostics(directoryPath, { stage, executableSha256, runs, outcome }) {
  const directory = path.resolve(directoryPath);
  let directoryInfo;
  try { directoryInfo = fs.lstatSync(directory, { throwIfNoEntry: false }); }
  catch (error) { return { written: false, code: safeCode(error?.code || error?.name) }; }
  if (!directoryInfo?.isDirectory() || directoryInfo.isSymbolicLink()) return { written: false, code: 'unsafe-directory' };
  const report = {
    schema: 'threadpack.portable-smoke-diagnostics.v1',
    capturedAt: new Date().toISOString(),
    stage: safeCode(stage),
    executableSha256: typeof executableSha256 === 'string' && /^[a-f0-9]{64}$/i.test(executableSha256) ? executableSha256 : null,
    runs: (Array.isArray(runs) ? runs : []).slice(-2).map(run => ({
      name: typeof run.name === 'string' && /^[a-z0-9-]+\.json$/i.test(run.name) ? run.name : 'unknown.json',
      exitCode: Number.isSafeInteger(run.exitCode) ? run.exitCode : null,
      signal: run.signal === null ? null : safeCode(run.signal),
      timedOut: run.timedOut === true,
      spawnErrorCode: run.spawnErrorCode === null ? null : safeCode(run.spawnErrorCode),
      stdout: typeof run.stdout === 'string' ? run.stdout.slice(-MAX_OUTPUT_CHARS) : '',
      stderr: typeof run.stderr === 'string' ? run.stderr.slice(-MAX_OUTPUT_CHARS) : '',
      electronLog: typeof run.electronLog === 'string' ? run.electronLog.slice(-MAX_OUTPUT_CHARS) : '',
      appTrace: typeof run.appTrace === 'string' ? run.appTrace.slice(-MAX_OUTPUT_CHARS) : '',
    })),
    outcome: {
      status: outcome?.status === 'passed' ? 'passed' : 'failed',
      code: outcome?.code === null ? null : safeCode(outcome?.code),
    },
  };
  const target = path.join(directory, 'smoke-diagnostics.json');
  try {
    const existing = fs.lstatSync(target, { throwIfNoEntry: false });
    if (existing && (!existing.isFile() || existing.isSymbolicLink())) return { written: false, code: 'unsafe-diagnostics-target' };
    fs.writeFileSync(target, JSON.stringify(report, null, 2), { flag: 'w', mode: 0o600 });
    return { written: true, path: target };
  } catch (error) {
    return { written: false, code: safeCode(error?.code || error?.name) };
  }
}

module.exports = { MAX_OUTPUT_CHARS, appendPortableSmokeOutput, readPortableSmokeLog, writePortableSmokeDiagnostics };
