const { spawn } = require('node:child_process');

const MAX_OUTPUT_BYTES = 256 * 1024;
const MAX_OBSERVED_VALUES = 32;

function safeObservedText(value, maximumLength = 128) {
  return typeof value === 'string' && value.length > 0 && value.length <= maximumLength
    && !/[\u0000-\u001f\u007f]/.test(value) ? value : null;
}

function sanitizeConnectionLog(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || !['disabled', 'new', 'ready'].includes(value.state)
    || !Number.isSafeInteger(value.bytes) || value.bytes < 0) throw new Error();
  let observation = null;
  if (value.observation !== undefined) {
    const candidate = value.observation;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)
      || typeof candidate.lastObservedAt !== 'string' || !Number.isFinite(Date.parse(candidate.lastObservedAt))) throw new Error();
    const readNames = items => {
      if (!Array.isArray(items) || items.length > MAX_OBSERVED_VALUES
        || items.some(item => typeof item !== 'string' || !safeObservedText(item, 128))) throw new Error();
      return [...new Set(items)];
    };
    observation = Object.freeze({
      lastObservedAt: new Date(candidate.lastObservedAt).toISOString(),
      clientName: candidate.clientName === null ? null : safeObservedText(candidate.clientName, 32),
      clientVersion: candidate.clientVersion === null ? null : safeObservedText(candidate.clientVersion, 32),
      protocolVersion: candidate.protocolVersion === null ? null : safeObservedText(candidate.protocolVersion, 32),
      declaredCapabilities: readNames(candidate.declaredCapabilities),
      methods: readNames(candidate.methods),
      toolNames: readNames(candidate.toolNames),
    });
    if (candidate.clientName !== null && observation.clientName === null
      || candidate.clientVersion !== null && observation.clientVersion === null
      || candidate.protocolVersion !== null && observation.protocolVersion === null) throw new Error();
  }
  return Object.freeze({ state: value.state, bytes: value.bytes, observation });
}

function runDesktopMcpConfigCheck(options) {
  return new Promise((resolve, reject) => {
    const spawnProcess = options.spawnProcess ?? spawn;
    const args = [options.serverPath, '--backup', options.backupPath, '--project-id', options.projectId, '--read-only', '--check'];
    if (options.connectionLogPath) args.push('--connection-log', options.connectionLogPath);
    if (options.configPath) args.push('--client-config', options.configPath);
    const child = spawnProcess(options.executablePath, args, {
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
      env: {
        ELECTRON_RUN_AS_NODE: '1',
        ...(typeof process.env.PATH === 'string' ? { PATH: process.env.PATH } : {}),
        ...(typeof process.env.SystemRoot === 'string' ? { SystemRoot: process.env.SystemRoot } : {}),
        ...(typeof process.env.TEMP === 'string' ? { TEMP: process.env.TEMP } : {}),
        ...(typeof process.env.TMP === 'string' ? { TMP: process.env.TMP } : {}),
      },
    });
    let output = '';
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error('The packaged MCP configuration check timed out.'));
    }, options.timeoutMs);
    child.on('error', error => finish(error));
    child.stdout.on('data', chunk => {
      output += chunk.toString('utf8');
      if (Buffer.byteLength(output, 'utf8') > MAX_OUTPUT_BYTES) {
        child.kill();
        finish(new Error('The packaged MCP configuration check returned too much data.'));
      }
    });
    child.on('close', code => {
      if (code !== 0) { finish(new Error('The packaged MCP configuration check failed.')); return; }
      try {
        const result = JSON.parse(output.trim());
        const config = result?.clientConfig;
        if (!result || result.status !== 'ready' || !config || typeof config !== 'object') throw new Error();
        const connectionLog = sanitizeConnectionLog(result.connectionLog);
        finish(null, Object.freeze({
          status: 'ready',
          format: config.format === 'toml' ? 'toml' : config.format === 'json' ? 'json' : 'unknown',
          state: ['protected', 'exposed', 'missing'].includes(config.state) ? config.state : 'unknown',
          entryState: ['arguments-match', 'arguments-mismatch', 'invalid', 'unsupported', 'too-large', 'unavailable', 'not-inspected']
            .includes(config.entryState) ? config.entryState : 'unknown',
          commandPresent: config.commandPresent === true,
          embeddedToken: config.embeddedToken === true,
          readyForCurrentProcess: config.readyForCurrentProcess === true,
          connectionLog,
        }));
      } catch { finish(new Error('The packaged MCP configuration check returned an invalid receipt.')); }
    });
  });
}

module.exports = { runDesktopMcpConfigCheck };
