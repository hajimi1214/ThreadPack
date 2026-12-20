const { spawn } = require('node:child_process');

const MAX_OUTPUT_BYTES = 256 * 1024;

function runDesktopMcpConfigCheck(options) {
  return new Promise((resolve, reject) => {
    const spawnProcess = options.spawnProcess ?? spawn;
    const child = spawnProcess(options.executablePath, [
      options.serverPath, '--backup', options.backupPath, '--project-id', options.projectId,
      '--read-only', '--check', '--client-config', options.configPath,
    ], {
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
        finish(null, Object.freeze({
          status: 'ready',
          format: config.format === 'toml' ? 'toml' : config.format === 'json' ? 'json' : 'unknown',
          state: ['protected', 'exposed', 'missing'].includes(config.state) ? config.state : 'unknown',
          entryState: ['arguments-match', 'arguments-mismatch', 'invalid', 'unsupported', 'too-large', 'unavailable', 'not-inspected']
            .includes(config.entryState) ? config.entryState : 'unknown',
          commandPresent: config.commandPresent === true,
          embeddedToken: config.embeddedToken === true,
          readyForCurrentProcess: config.readyForCurrentProcess === true,
        }));
      } catch { finish(new Error('The packaged MCP configuration check returned an invalid receipt.')); }
    });
  });
}

module.exports = { runDesktopMcpConfigCheck };
