const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const applicationPath = path.resolve(process.argv[2] || '');
const applicationEntry = fs.existsSync(applicationPath) && fs.statSync(applicationPath).isDirectory()
  ? path.join(applicationPath, 'ThreadPack.exe') : applicationPath;

if (!fs.existsSync(applicationEntry) || !fs.statSync(applicationEntry).isFile() || path.extname(applicationEntry).toLowerCase() !== '.exe') {
  throw new Error('Pass the installed ThreadPack directory or a packaged Windows executable.');
}

const requireMcp = process.argv.includes('--require-mcp');
const expectNoMcp = process.argv.includes('--expect-no-mcp');
if (requireMcp && expectNoMcp) throw new Error('Choose either --require-mcp or --expect-no-mcp.');
const profilePath = fs.mkdtempSync(path.join(os.tmpdir(), 'threadpack-installed-smoke-'));
function runSmoke(resultPath, label) {
  const result = spawnSync(applicationEntry, [], {
    encoding: 'utf8',
    env: { ...process.env, THREADPACK_DESKTOP_PROFILE: profilePath, THREADPACK_DESKTOP_SMOKE: '1',
      THREADPACK_DESKTOP_SMOKE_RESULT: resultPath },
    timeout: 30000,
    windowsHide: true,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(label + ' exited with ' + (result.status ?? 'no status') + '.');
  if (!fs.existsSync(resultPath)) throw new Error('Packaged application did not write its ' + label.toLowerCase() + ' result.');
  return JSON.parse(fs.readFileSync(resultPath, 'utf8'));
}

try {
  const observation = runSmoke(path.join(profilePath, 'smoke-result-first.json'), 'Initial installed application smoke');
  if (observation.url !== 'threadpack://app/index.html' || observation.rootChildren < 1
    || observation.secureContext !== true || observation.indexedDB !== true
    || observation.openFilePicker !== true || observation.saveFilePicker !== true
    || observation.management?.status !== 'available'
    || observation.management?.nativeSecretDeliveryAvailable !== true
    || observation.management?.runtimeValidated !== false
    || observation.coreOperation?.projectCreated !== true
    || observation.coreOperation?.projectPersisted !== true) {
    throw new Error('The installed application did not render the interface or persist the core project operation.');
  }
  const mcpLaunch = observation.coreOperation?.mcpLaunchConfiguration;
  const mcpLaunchAvailable = !!mcpLaunch && path.isAbsolute(mcpLaunch.command ?? '')
    && mcpLaunch.env?.ELECTRON_RUN_AS_NODE === '1' && path.isAbsolute(mcpLaunch.argsPrefix?.[0] ?? '');
  if (requireMcp && !mcpLaunchAvailable) throw new Error('The installed NSIS application did not expose its packaged MCP runtime.');
  if (expectNoMcp && mcpLaunch !== null) throw new Error('The portable application unexpectedly exposed the desktop MCP runtime.');
  const secondObservation = runSmoke(path.join(profilePath, 'smoke-result-second.json'), 'Restarted installed application smoke');
  if (secondObservation.coreOperation?.projectCreated !== false
    || secondObservation.coreOperation?.projectRestored !== true
    || secondObservation.coreOperation?.projectPersisted !== true
    || secondObservation.coreOperation?.projectId !== observation.coreOperation.projectId) {
    throw new Error('The installed application did not restore the project after restart.');
  }
  if (mcpLaunchAvailable) {
    const projectId = 'desktop-mcp-smoke-project';
    const createdAt = Date.now();
    const backupDirectory = path.join(profilePath, 'ThreadPack MCP 数据 smoke');
    fs.mkdirSync(backupDirectory, { recursive: true });
    const backupPath = path.join(backupDirectory, '共享 project.jsonl');
    fs.writeFileSync(backupPath, JSON.stringify({
      type: 'threadpack_project', version: 2, projectId, createdAt,
      project: { name: 'Desktop MCP smoke', summary: '', importantNotes: '', createdAt, updatedAt: createdAt },
      sessionCount: 0, revisionCount: 0, factCount: 0,
    }) + '\n', 'utf8');
    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'desktop-smoke', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: { budget: 1000 } } },
    ].map(request => JSON.stringify(request)).join('\n') + '\n';
    const mcpLaunch = observation.coreOperation.mcpLaunchConfiguration;
    const mcp = spawnSync(mcpLaunch.command, [
      ...mcpLaunch.argsPrefix, '--backup', backupPath, '--project-id', projectId, '--read-only',
    ], { encoding: 'utf8', input: requests, timeout: 30_000, windowsHide: true,
      env: { ...process.env, ...mcpLaunch.env, THREADPACK_DESKTOP_PROFILE: profilePath } });
    if (mcp.stderr) process.stderr.write(mcp.stderr);
    if (mcp.error) throw mcp.error;
    if (mcp.status !== 0) throw new Error('Packaged desktop MCP process exited with ' + (mcp.status ?? 'no status') + '.');
    let mcpResponses;
    try { mcpResponses = mcp.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line)); }
    catch { throw new Error('Packaged desktop MCP stdout was not JSON-RPC: ' + JSON.stringify(mcp.stdout.slice(0, 240))); }
    if (mcpResponses.length !== 3 || mcpResponses[0]?.result?.protocolVersion !== '2024-11-05'
      || !mcpResponses[1]?.result?.tools?.some(tool => tool.name === 'threadpack_project_context')
      || !mcpResponses[1]?.result?.tools?.some(tool => tool.name === 'threadpack_project_tasks')
      || !mcpResponses[2]?.result?.structuredContent?.sourceVersion
      || mcpResponses[2]?.result?.structuredContent?.localClientPrincipalAuthenticated !== false) {
      throw new Error('Packaged desktop MCP did not complete the read-only context flow.');
    }
    process.stdout.write('Packaged Electron host rendered the ThreadPack interface, created a project, and restored it after restart.\n');
    process.stdout.write('Packaged Electron MCP passed initialize, tools/list, and project-context read.\n');
  } else {
    process.stdout.write('Packaged Electron host passed UI and project persistence smoke without exposing desktop MCP.\n');
  }
} finally {
  const tempRoot = path.resolve(os.tmpdir());
  if (path.dirname(profilePath) !== tempRoot || !path.basename(profilePath).startsWith('threadpack-installed-smoke-')) {
    throw new Error('Refusing to clean an unexpected installed smoke profile path.');
  }
  fs.rmSync(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
}
