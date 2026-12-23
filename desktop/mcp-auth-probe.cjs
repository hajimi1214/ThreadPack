const { createHash, timingSafeEqual } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { lstat, open } = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const CLIENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const TOKEN_ENVIRONMENT = /^THREADPACK_[A-Z0-9_]{1,54}$/;
const VERSION = /^[a-f0-9]{64}$/;
const MAX_STDOUT_BYTES = 64 * 1024;
const MAX_STDERR_BYTES = 4 * 1024;
const MAX_LAUNCHER_BYTES = 128 * 1024;
const SAFE_PROBE_ERROR_CODES = new Set([
  'TP-MCP-PROBE-ARGUMENTS',
  'TP-MCP-PROBE-LAUNCHER',
  'TP-MCP-PROBE-PERMISSIONS',
  'TP-MCP-PROBE-SNAPSHOT',
  'TP-MCP-PROBE-PROTOCOL',
  'TP-MCP-PROBE-CONTINUATION',
  'TP-MCP-PROBE-REGISTRY',
]);
const RECEIPT_KEYS = [
  'candidateUpdates',
  'expectedConfirmed',
  'expectedConfirmedFactId',
  'expectedTaskAvailable',
  'expectedTaskFingerprints',
  'externalClientIdentityVerified',
  'localClientPrincipalAuthenticated',
  'previousSourceVersion',
  'projectId',
  'sourceChanged',
  'sourceVersion',
  'status',
  'taskCoordination',
  'transport',
].sort();

function probeError(code) {
  return new Error('The desktop MCP authentication check could not be completed.'
    + (SAFE_PROBE_ERROR_CODES.has(code) ? ' (' + code + ')' : ''));
}

function safeProbeErrorCode(stderr, overflowed) {
  if (overflowed || !stderr) return undefined;
  const matches = [...stderr.matchAll(/(?:^|\s)(TP-MCP-PROBE-(?:ARGUMENTS|LAUNCHER|PERMISSIONS|SNAPSHOT|PROTOCOL|CONTINUATION|REGISTRY)):/g)]
    .map(match => match[1]);
  if (matches.length !== 1 || !SAFE_PROBE_ERROR_CODES.has(matches[0])) return undefined;
  return matches[0];
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value, expectedKeys) {
  const keys = Object.keys(value).sort();
  return keys.length === expectedKeys.length && keys.every((key, index) => key === expectedKeys[index]);
}

function isTaskFingerprints(value) {
  return value === null || isRecord(value) && hasExactKeys(value, ['messageFingerprint', 'revisionFingerprint', 'quoteFingerprint'].sort())
    && [value.messageFingerprint, value.revisionFingerprint, value.quoteFingerprint].every(item => typeof item === 'string' && VERSION.test(item));
}

function isAbsolutePath(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 32_768
    && !value.includes('\0') && path.isAbsolute(value);
}

function hasControlCharacters(value) {
  return Array.from(value).some(character => {
    const code = character.codePointAt(0);
    return code < 32 || code === 127;
  });
}

function validateOptions(options) {
  if (!isRecord(options) || !isAbsolutePath(options.executablePath) || !isAbsolutePath(options.serverPath)
    || !isAbsolutePath(options.trustedLauncherPath) || !isAbsolutePath(options.launcherPath)
    || !isAbsolutePath(options.credentialPath) || !isAbsolutePath(options.registryPath)
    || !isAbsolutePath(options.backupPath) || !PROJECT_ID.test(options.projectId)
    || !CLIENT_ID.test(options.clientId) || !TOKEN_ENVIRONMENT.test(options.clientTokenEnvironment)
    || typeof options.requireSourceChange !== 'boolean'
    || options.allowCandidateUpdates !== undefined && typeof options.allowCandidateUpdates !== 'boolean'
    || options.allowTaskCoordination !== undefined && typeof options.allowTaskCoordination !== 'boolean'
    || options.previousSourceVersion !== undefined && !VERSION.test(options.previousSourceVersion)
    || options.expectedConfirmedFactId !== undefined && (typeof options.expectedConfirmedFactId !== 'string'
      || options.expectedConfirmedFactId.length < 1 || options.expectedConfirmedFactId.length > 200
      || hasControlCharacters(options.expectedConfirmedFactId))
    || options.expectedTaskId !== undefined && (typeof options.expectedTaskId !== 'string'
      || options.expectedTaskId.length < 1 || options.expectedTaskId.length > 200 || hasControlCharacters(options.expectedTaskId))
    || options.requireOwnedTaskClaim !== undefined && typeof options.requireOwnedTaskClaim !== 'boolean'
    || options.requireOwnedTaskClaim === true && !options.expectedTaskId
    || options.requireSourceChange && options.previousSourceVersion === undefined
    || !Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 5_000 || options.timeoutMs > 60_000
    || options.spawnProcess !== undefined && typeof options.spawnProcess !== 'function') {
    throw probeError();
  }
}

async function readBoundedLauncher(filePath) {
  let handle;
  try {
    const before = await lstat(filePath);
    if (!before.isFile() || before.isSymbolicLink() || before.size > MAX_LAUNCHER_BYTES) throw probeError();
    handle = await open(filePath, 'r');
    const opened = await handle.stat();
    const afterOpen = await lstat(filePath);
    if (!opened.isFile() || afterOpen.isSymbolicLink() || opened.dev !== before.dev || opened.ino !== before.ino
      || afterOpen.dev !== opened.dev || afterOpen.ino !== opened.ino) throw probeError();
    const chunks = [];
    const buffer = Buffer.alloc(16 * 1024);
    let totalBytes = 0;
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, MAX_LAUNCHER_BYTES + 1 - totalBytes), totalBytes);
      if (bytesRead === 0) break;
      totalBytes += bytesRead;
      if (totalBytes > MAX_LAUNCHER_BYTES) throw probeError();
      chunks.push(Buffer.from(buffer.subarray(0, bytesRead)));
    }
    const [finalStat, finalPathStat] = await Promise.all([handle.stat(), lstat(filePath)]);
    if (finalPathStat.isSymbolicLink() || finalStat.dev !== opened.dev || finalStat.ino !== opened.ino
      || finalPathStat.dev !== opened.dev || finalPathStat.ino !== opened.ino) throw probeError();
    if (totalBytes === 0) throw probeError();
    return Buffer.concat(chunks, totalBytes);
  } finally {
    await handle?.close().catch(() => {});
  }
}

async function hasTrustedLauncherBytes(launcherPath, trustedLauncherPath) {
  const [launcher, trusted] = await Promise.all([readBoundedLauncher(launcherPath), readBoundedLauncher(trustedLauncherPath)]);
  const launcherHash = createHash('sha256').update(launcher).digest();
  const trustedHash = createHash('sha256').update(trusted).digest();
  return timingSafeEqual(launcherHash, trustedHash);
}

function buildArguments(options) {
  return [
    options.serverPath, 'mcp-client', 'probe',
    '--launcher', options.launcherPath,
    '--credential', options.credentialPath,
    '--registry', options.registryPath,
    '--backup', options.backupPath,
    '--project-id', options.projectId,
    '--id', options.clientId,
    '--client-token-env', options.clientTokenEnvironment,
    ...(options.allowCandidateUpdates ? ['--allow-candidate-updates'] : []),
    ...(options.allowTaskCoordination ? ['--allow-task-coordination'] : []),
    ...(options.previousSourceVersion ? ['--previous-source-version', options.previousSourceVersion] : []),
    ...(options.requireSourceChange ? ['--require-source-change'] : []),
    ...(options.expectedConfirmedFactId ? ['--expected-confirmed-fact-id', options.expectedConfirmedFactId] : []),
    ...(options.expectedTaskId ? ['--expected-task-id', options.expectedTaskId] : []),
    ...(options.requireOwnedTaskClaim ? ['--require-owned-task-claim'] : []),
    '--timeout-ms', String(options.timeoutMs),
  ];
}

function createEnvironment() {
  const environment = { ELECTRON_RUN_AS_NODE: '1' };
  for (const name of ['PATH', 'SystemRoot', 'TEMP', 'TMP']) {
    if (typeof process.env[name] === 'string') environment[name] = process.env[name];
  }
  return environment;
}

function validateReceipt(output, options) {
  let receipt;
  try {
    receipt = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(output).trim());
  } catch {
    throw probeError();
  }
  if (!isRecord(receipt) || !hasExactKeys(receipt, RECEIPT_KEYS) || receipt.status !== 'ready'
    || receipt.transport !== 'stdio' || receipt.projectId !== options.projectId
    || receipt.candidateUpdates !== (options.allowCandidateUpdates ?? false)
    || receipt.taskCoordination !== (options.allowTaskCoordination ?? false)
    || typeof receipt.sourceVersion !== 'string' || !VERSION.test(receipt.sourceVersion)
    || receipt.previousSourceVersion !== (options.previousSourceVersion ?? null)
    || receipt.sourceChanged !== (options.previousSourceVersion === undefined
      ? null : receipt.sourceVersion !== options.previousSourceVersion)
    || receipt.expectedConfirmedFactId !== (options.expectedConfirmedFactId ?? null)
    || receipt.expectedConfirmed !== (options.expectedConfirmedFactId === undefined ? null : true)
    || receipt.expectedTaskAvailable !== (options.expectedTaskId ? true : null)
    || !isTaskFingerprints(receipt.expectedTaskFingerprints)
    || !options.expectedTaskId && receipt.expectedTaskFingerprints !== null
    || receipt.expectedTaskAvailable !== true && receipt.expectedTaskFingerprints !== null
    || receipt.localClientPrincipalAuthenticated !== true || receipt.externalClientIdentityVerified !== false) {
    throw probeError();
  }
  return Object.freeze({
    status: 'ready',
    projectId: options.projectId,
    sourceVersion: receipt.sourceVersion,
    sourceChanged: receipt.sourceChanged,
    expectedConfirmed: receipt.expectedConfirmed,
    expectedTaskAvailable: receipt.expectedTaskAvailable,
    expectedTaskFingerprints: receipt.expectedTaskFingerprints,
    localClientPrincipalAuthenticated: true,
    externalClientIdentityVerified: false,
    permissions: Object.freeze({
      candidateUpdates: receipt.candidateUpdates,
      taskCoordination: receipt.taskCoordination,
    }),
  });
}

function terminate(child) {
  if (!child || child.exitCode !== null || child.killed || typeof child.kill !== 'function') return;
  if (process.platform === 'win32' && Number.isSafeInteger(child.pid) && child.pid > 0) {
    try {
      execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
        ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 2_000 });
      return;
    } catch { }
  }
  try { child.kill(); } catch { }
}

async function runDesktopMcpAuthProbe(options) {
  try {
    validateOptions(options);
    if (!await hasTrustedLauncherBytes(options.launcherPath, options.trustedLauncherPath)) throw probeError();
  } catch {
    throw probeError();
  }

  const spawnProcess = options.spawnProcess ?? spawn;
  const arguments_ = buildArguments(options);
  const environment = createEnvironment();

  return new Promise((resolve, reject) => {
    let child;
    let settled = false;
    let outputBytes = 0;
    const outputChunks = [];
    let errorBytes = 0;
    let errorOverflowed = false;
    const errorChunks = [];
    const timer = setTimeout(() => fail(), options.timeoutMs + 2_000);

    function finish(error, receipt) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(receipt);
    }

    function fail() {
      terminate(child);
      finish(probeError());
    }

    try {
      child = spawnProcess(options.executablePath, arguments_, {
        env: environment,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch {
      fail();
      return;
    }

    if (!child || !child.stdout || typeof child.stdout.on !== 'function'
      || typeof child.once !== 'function') {
      fail();
      return;
    }
    if (child.stderr && typeof child.stderr.on === 'function') child.stderr.on('data', chunk => {
      if (settled || errorOverflowed) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : null;
      if (!buffer) { errorOverflowed = true; errorChunks.length = 0; return; }
      errorBytes += buffer.length;
      if (errorBytes > MAX_STDERR_BYTES) { errorOverflowed = true; errorChunks.length = 0; return; }
      errorChunks.push(buffer);
    });

    child.stdout.on('data', chunk => {
      if (settled) return;
      const buffer = Buffer.isBuffer(chunk) ? chunk : typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : null;
      if (!buffer) {
        fail();
        return;
      }
      outputBytes += buffer.length;
      if (outputBytes > MAX_STDOUT_BYTES) {
        fail();
        return;
      }
      outputChunks.push(buffer);
    });
    child.once('error', () => fail());
    child.once('close', code => {
      if (code !== 0 || settled) {
        if (!settled) {
          const stderr = errorOverflowed ? '' : Buffer.concat(errorChunks, errorBytes).toString('utf8');
          terminate(child);
          finish(probeError(safeProbeErrorCode(stderr, errorOverflowed)));
        }
        return;
      }
      try {
        finish(null, validateReceipt(Buffer.concat(outputChunks, outputBytes), options));
      } catch {
        fail();
      }
    });
  });
}

module.exports = { runDesktopMcpAuthProbe };
