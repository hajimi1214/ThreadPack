const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const path = require('node:path');

const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const VERSION = /^[a-f0-9]{64}$/;
const MAX_RESPONSE_BYTES = 1024 * 1024;

function probeError() {
  return new Error('The packaged read-only MCP check could not be completed. Verify the selected project backup and try again.');
}

function validateOptions(options) {
  if (!options || typeof options !== 'object' || !path.isAbsolute(options.executablePath)
    || !path.isAbsolute(options.serverPath) || !path.isAbsolute(options.backupPath)
    || options.backupPath.length > 32_768 || options.backupPath.includes('\0')
    || typeof options.projectId !== 'string' || !PROJECT_ID.test(options.projectId)
    || !Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 5_000 || options.timeoutMs > 60_000) {
    throw new TypeError('The packaged MCP check request is invalid.');
  }
}

function makeResponseReader(child) {
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const iterator = lines[Symbol.asyncIterator]();
  return {
    lines,
    async read(id, deadline) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw probeError();
      let timer;
      try {
        const outcome = await Promise.race([
          iterator.next().then(result => ({ kind: 'line', result })),
          new Promise(resolve => { timer = setTimeout(() => resolve({ kind: 'timeout' }), remaining); }),
        ]);
        if (outcome.kind !== 'line' || outcome.result.done || typeof outcome.result.value !== 'string'
          || Buffer.byteLength(outcome.result.value, 'utf8') > MAX_RESPONSE_BYTES) throw probeError();
        let response;
        try { response = JSON.parse(outcome.result.value); } catch { throw probeError(); }
        if (!response || typeof response !== 'object' || Array.isArray(response)
          || response.jsonrpc !== '2.0' || response.id !== id || response.error
          || !response.result || typeof response.result !== 'object' || Array.isArray(response.result)) throw probeError();
        return response.result;
      } finally { if (timer) clearTimeout(timer); }
    },
  };
}

function writeRequest(child, request) {
  if (!child.stdin?.writable) throw probeError();
  child.stdin.write(JSON.stringify(request) + '\n');
}

function onlyReadTools(value) {
  if (!value || !Array.isArray(value.tools)) return false;
  const names = new Set();
  for (const tool of value.tools) {
    if (!tool || typeof tool.name !== 'string' || names.has(tool.name)) return false;
    names.add(tool.name);
  }
  return names.size === 3 && names.has('threadpack_project_context') && names.has('threadpack_project_tasks')
    && names.has('threadpack_project_task_context');
}

function waitForSuccessfulClose(child, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return Promise.reject(probeError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(probeError()); }, remaining);
    child.once('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(probeError());
    });
    if (child.exitCode !== null) {
      clearTimeout(timer);
      if (child.exitCode === 0) resolve();
      else reject(probeError());
    }
  });
}

async function runDesktopMcpProbe(options) {
  validateOptions(options);
  const deadline = Date.now() + options.timeoutMs;
  const environment = { ELECTRON_RUN_AS_NODE: '1' };
  for (const name of ['PATH', 'SystemRoot', 'TEMP', 'TMP']) {
    if (typeof process.env[name] === 'string') environment[name] = process.env[name];
  }
  let child;
  let reader;
  let stage = 'launch';
  try {
    child = (options.spawnProcess ?? spawn)(options.executablePath, [options.serverPath, '--backup', options.backupPath,
      '--project-id', options.projectId, '--read-only'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, env: environment });
    stage = 'initialize';
    child.on('error', () => {});
    child.stdin.on('error', () => {});
    reader = makeResponseReader(child);
    writeRequest(child, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2024-11-05', clientInfo: { name: 'threadpack-desktop-check', version: '1' }, capabilities: {},
    } });
    const initialized = await reader.read(1, deadline);
    if (initialized.protocolVersion !== '2024-11-05') throw probeError();
    stage = 'tools-list';
    writeRequest(child, { jsonrpc: '2.0', method: 'notifications/initialized' });
    writeRequest(child, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    if (!onlyReadTools(await reader.read(2, deadline))) throw probeError();
    stage = 'project-context';
    writeRequest(child, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: {
      name: 'threadpack_project_context', arguments: { budget: 1000 },
    } });
    stage = 'context-response';
    const context = await reader.read(3, deadline);
    stage = 'context-receipt';
    const structured = context.structuredContent;
    if (!structured || typeof structured !== 'object' || structured.localClientPrincipalAuthenticated !== false
      || structured.externalClientIdentityVerified !== false || typeof structured.sourceVersion !== 'string'
      || !VERSION.test(structured.sourceVersion)) throw probeError();
    stage = 'process-exit';
    child.stdin.end();
    await waitForSuccessfulClose(child, deadline);
    return Object.freeze({ status: 'ready', projectId: options.projectId, sourceVersion: structured.sourceVersion,
      readOnly: true, externalClientIdentityVerified: false });
  } catch {
    throw new Error(probeError().message + ' (' + stage + ').');
  } finally {
    reader?.lines.close();
    if (child && child.exitCode === null) child.kill();
  }
}

module.exports = { runDesktopMcpProbe };
