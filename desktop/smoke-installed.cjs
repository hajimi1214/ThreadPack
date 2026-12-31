const fs = require('node:fs');
const { createHash } = require('node:crypto');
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
const legacyCompatibilityMode = process.argv.includes('--legacy-compatibility');
const portableProfileMode = process.argv.includes('--portable-profile');
const verifyConnectionLog = process.argv.includes('--verify-connection-log');
const verifyConfigDownload = process.argv.includes('--verify-config-download');
if (Number(requireMcp) + Number(expectNoMcp) > 1) throw new Error('Choose either --require-mcp or --expect-no-mcp.');
if (verifyConnectionLog && (!requireMcp || portableProfileMode || legacyCompatibilityMode)) {
  throw new Error('--verify-connection-log requires a current NSIS Setup smoke with --require-mcp.');
}
if (verifyConfigDownload && (!requireMcp || portableProfileMode || legacyCompatibilityMode)) {
  throw new Error('--verify-config-download requires a current NSIS Setup smoke with --require-mcp.');
}
const smokeRoot = path.resolve(process.env.THREADPACK_DESKTOP_SMOKE_ROOT || os.tmpdir());
const smokeRootInfo = fs.lstatSync(smokeRoot, { throwIfNoEntry: false });
if (!smokeRootInfo?.isDirectory() || smokeRootInfo.isSymbolicLink()) {
  throw new Error('THREADPACK_DESKTOP_SMOKE_ROOT must be an existing regular directory.');
}
const requestedProfilePath = process.env.THREADPACK_DESKTOP_SMOKE_PROFILE_PATH;
if (requestedProfilePath && portableProfileMode) throw new Error('An external profile path is not supported for portable bundle smoke.');
const profilePath = requestedProfilePath ? path.resolve(requestedProfilePath)
  : fs.mkdtempSync(path.join(smokeRoot, 'threadpack-installed-smoke-'));
const ownsProfilePath = !requestedProfilePath;
if (requestedProfilePath) {
  const profileInfo = fs.lstatSync(profilePath, { throwIfNoEntry: false });
  if (path.dirname(profilePath) !== smokeRoot || !path.basename(profilePath).startsWith('threadpack-installer-smoke-')
    || !profileInfo?.isDirectory() || profileInfo.isSymbolicLink()) {
    throw new Error('THREADPACK_DESKTOP_SMOKE_PROFILE_PATH must be an isolated installer smoke directory.');
  }
}
const requestedSmokeTimeout = process.env.THREADPACK_DESKTOP_SMOKE_TIMEOUT_MS;
const smokeTimeoutMs = requestedSmokeTimeout === undefined
  ? portableProfileMode || expectNoMcp ? 120_000 : 60_000
  : Number(requestedSmokeTimeout);
if (!Number.isSafeInteger(smokeTimeoutMs) || smokeTimeoutMs < 5_000 || smokeTimeoutMs > 180_000) {
  throw new Error('THREADPACK_DESKTOP_SMOKE_TIMEOUT_MS must be between 5000 and 180000 milliseconds.');
}
const portableBundlePath = path.dirname(applicationEntry);
const portableDataPath = path.join(portableBundlePath, 'data');
const portableIncompletePath = path.join(portableBundlePath, 'INCOMPLETE');
const portableIncompleteContents = 'Portable profile smoke is incomplete. Do not use this bundle.\n';
function lstatIfPresent(filePath) {
  try { return fs.lstatSync(filePath); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}
const initialBundleInfo = portableProfileMode ? lstatIfPresent(portableBundlePath) : null;
const initialDataInfo = portableProfileMode ? lstatIfPresent(portableDataPath) : null;
const initialIncompleteInfo = portableProfileMode ? lstatIfPresent(portableIncompletePath) : null;
if (portableProfileMode && (path.basename(portableBundlePath) !== 'ThreadPack-Portable-Bundle'
  || !initialBundleInfo || !initialBundleInfo.isDirectory() || initialBundleInfo.isSymbolicLink()
  || !fs.existsSync(path.join(portableBundlePath, 'resources', 'mcp-server-cli.mjs'))
  || !fs.existsSync(path.join(portableBundlePath, 'Start-ThreadPack.cmd'))
  || !fs.existsSync(path.join(portableBundlePath, 'Start-ThreadPack-MCP.cmd'))
  || initialDataInfo !== null || initialIncompleteInfo !== null)) {
  throw new Error('Portable profile smoke requires a fresh ThreadPack-Portable-Bundle directory without data or INCOMPLETE.');
}
let desktopMcpProbeBackupPath = '';
let desktopMcpConnectionLogPath = '';
let portableSmokeSucceeded = false;
let portableIncompleteCreated = false;
let portableIncompleteIdentity = null;
if (portableProfileMode) {
  const markerHandle = fs.openSync(portableIncompletePath, 'wx');
  try {
    fs.writeFileSync(markerHandle, portableIncompleteContents, 'utf8');
    const markerInfo = fs.fstatSync(markerHandle);
    if (!markerInfo.isFile()) throw new Error('Portable smoke could not create a regular INCOMPLETE marker.');
    portableIncompleteIdentity = { dev: markerInfo.dev, ino: markerInfo.ino };
    portableIncompleteCreated = true;
  } finally {
    fs.closeSync(markerHandle);
  }
}
function runSmoke(resultPath, label, args = [], { verifyConfigDownload: runConfigDownload = false } = {}) {
  const command = portableProfileMode ? process.env.ComSpec || 'cmd.exe' : applicationEntry;
  const commandArguments = portableProfileMode
    ? ['/d', '/s', '/c', 'call "' + path.join(portableBundlePath, 'Start-ThreadPack.cmd') + '"']
    : args;
  const smokeEnvironment = { ...process.env, ...(!portableProfileMode ? { THREADPACK_DESKTOP_PROFILE: profilePath } : {}), THREADPACK_DESKTOP_SMOKE: '1',
    THREADPACK_DESKTOP_SMOKE_RESULT: resultPath,
    ...(requireMcp && desktopMcpProbeBackupPath ? { THREADPACK_DESKTOP_SMOKE_MCP_BACKUP_PATH: desktopMcpProbeBackupPath } : {}),
    ...(desktopMcpConnectionLogPath ? { THREADPACK_DESKTOP_SMOKE_CONNECTION_LOG_PATH: desktopMcpConnectionLogPath } : {}) };
  delete smokeEnvironment.THREADPACK_DESKTOP_SMOKE_CONFIG_DOWNLOAD;
  if (runConfigDownload) smokeEnvironment.THREADPACK_DESKTOP_SMOKE_CONFIG_DOWNLOAD = '1';
  const result = spawnSync(command, commandArguments, {
    encoding: 'utf8',
    env: smokeEnvironment,
    timeout: smokeTimeoutMs,
    windowsHide: true,
    windowsVerbatimArguments: portableProfileMode,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(label + ' exited with ' + (result.status ?? 'no status') + '.');
  if (!fs.existsSync(resultPath)) throw new Error('Packaged application did not write its ' + label.toLowerCase() + ' result.');
  return JSON.parse(fs.readFileSync(resultPath, 'utf8'));
}

try {
  const resultPath = name => path.join(profilePath, name);
  const firstArgs = [];
  const observation = runSmoke(resultPath('smoke-result-first.json'), 'Initial installed application smoke', firstArgs);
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
  if (portableProfileMode && observation.portableProfilePath !== portableDataPath) {
    throw new Error('The portable app launcher did not select the adjacent data directory.');
  }
  const mcpLaunch = observation.coreOperation?.mcpLaunchConfiguration;
  if (!legacyCompatibilityMode && observation.coreOperation?.managedMcpProbeAvailability?.managedMcpProbeAvailable !== true) {
    throw new Error('The packaged application did not expose the managed authenticated MCP probe capability.');
  }
  const mcpLaunchAvailable = !!mcpLaunch && path.isAbsolute(mcpLaunch.command ?? '')
    && mcpLaunch.env?.ELECTRON_RUN_AS_NODE === '1' && path.isAbsolute(mcpLaunch.argsPrefix?.[0] ?? '');
  if (requireMcp && mcpLaunchAvailable) {
    desktopMcpProbeBackupPath = path.join(profilePath, 'ThreadPack MCP 数据 smoke', '共享 project.jsonl');
    fs.mkdirSync(path.dirname(desktopMcpProbeBackupPath), { recursive: true });
    const createdAt = Date.now();
    const projectId = observation.coreOperation.projectId;
    const smokeTask = { id: 'desktop-smoke-task', category: 'task', topic: 'Packaged task continuation',
      statement: 'Resume the synthetic packaged task through the read-only task context tool.', taskState: 'in-progress',
      origin: 'user', status: 'confirmed', evidence: [], conflictsWith: [], createdAt, updatedAt: createdAt };
    fs.writeFileSync(desktopMcpProbeBackupPath, [JSON.stringify({
      type: 'threadpack_project', version: 2, projectId, createdAt,
      project: { name: 'Desktop MCP smoke', summary: '', importantNotes: '', createdAt, updatedAt: createdAt },
      sessionCount: 0, revisionCount: 0, factCount: 1,
    }), JSON.stringify({ type: 'memory', fingerprint: createHash('sha256').update(JSON.stringify(smokeTask), 'utf8').digest('hex'), data: smokeTask })].join('\n') + '\n', 'utf8');
  }
  if (!legacyCompatibilityMode && mcpLaunchAvailable && (observation.coreOperation?.desktopMcpSetup?.launchMode !== 'desktop'
    || observation.coreOperation?.desktopMcpSetup?.outputIncludesMcpServer !== true)) {
    throw new Error('The installed application did not generate a packaged desktop MCP configuration.');
  }
  if (!legacyCompatibilityMode && requireMcp && !mcpLaunchAvailable && !portableProfileMode) throw new Error('The installed NSIS application did not expose its packaged MCP runtime.');
  if (!legacyCompatibilityMode && expectNoMcp && mcpLaunch !== null) throw new Error('The portable application unexpectedly exposed the desktop MCP runtime.');
  const secondObservation = runSmoke(resultPath('smoke-result-second.json'), 'Restarted installed application smoke', firstArgs,
    { verifyConfigDownload });
  if (secondObservation.coreOperation?.projectCreated !== false
    || secondObservation.coreOperation?.projectRestored !== true
    || secondObservation.coreOperation?.projectPersisted !== true
    || secondObservation.coreOperation?.projectId !== observation.coreOperation.projectId
    || portableProfileMode && secondObservation.portableProfilePath !== portableDataPath) {
    throw new Error('The installed application did not restore the project after restart.');
  }
  if (!legacyCompatibilityMode && requireMcp && mcpLaunchAvailable && secondObservation.coreOperation?.desktopMcpSetup?.localProbePassed !== true) {
    throw new Error('The desktop setup guide did not pass the read-only packaged MCP probe.');
  }
  if (verifyConfigDownload) {
    const downloadPath = path.join(profilePath, 'smoke-generated-mcp-client-config.toml');
    const downloadInfo = fs.lstatSync(downloadPath, { throwIfNoEntry: false });
    if (secondObservation.coreOperation?.desktopMcpSetup?.configDownloadRequested !== true
      || secondObservation.coreOperation?.desktopMcpSetup?.configDownloadCompleted !== true
      || secondObservation.coreOperation?.desktopMcpSetup?.configDownloadTokenFree !== true
      || !downloadInfo?.isFile() || downloadInfo.isSymbolicLink() || downloadInfo.size > 256 * 1024) {
      throw new Error('The NSIS setup guide did not create the expected bounded, token-free Codex configuration.');
    }
    process.stdout.write('Packaged NSIS setup guide downloaded a bounded, token-free Codex client configuration.\n');
  }
  if (portableProfileMode && (secondObservation.portableProfilePath !== portableDataPath || !fs.statSync(portableDataPath).isDirectory())) {
    throw new Error('The portable profile did not persist under the bundle data directory.');
  }
  if (!legacyCompatibilityMode && (mcpLaunchAvailable || portableProfileMode)) {
    const projectId = observation.coreOperation.projectId;
    const backupPath = desktopMcpProbeBackupPath;
    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'desktop-smoke', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: { budget: 1000 } } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'threadpack_project_task_context', arguments: { taskId: 'desktop-smoke-task' } } },
    ].map(request => JSON.stringify(request)).join('\n') + '\n';
    const mcpLaunch = observation.coreOperation.mcpLaunchConfiguration;
    const mcpArguments = ['--backup', backupPath, '--project-id', projectId, '--read-only'];
    const smokeConnectionLogPath = verifyConnectionLog ? path.join(profilePath, 'desktop-smoke-connection-log.jsonl') : '';
    if (smokeConnectionLogPath) mcpArguments.push('--connection-log', smokeConnectionLogPath);
    const mcpCommand = portableProfileMode ? process.env.ComSpec || 'cmd.exe' : mcpLaunch.command;
    const mcpCommandArguments = portableProfileMode
      ? ['/d', '/s', '/c', 'call "' + path.join(portableBundlePath, 'Start-ThreadPack-MCP.cmd') + '" '
        + mcpArguments.map(value => '"' + value.replace(/"/g, '""') + '"').join(' ')]
      : [...mcpLaunch.argsPrefix, ...mcpArguments];
    const mcp = spawnSync(mcpCommand, mcpCommandArguments, { encoding: 'utf8', input: requests, timeout: 30_000, windowsHide: true,
      windowsVerbatimArguments: portableProfileMode,
      env: { ...process.env, ...(mcpLaunch?.env ?? {}), THREADPACK_DESKTOP_PROFILE: profilePath } });
    if (mcp.stderr) process.stderr.write(mcp.stderr);
    if (mcp.error) throw mcp.error;
    if (mcp.status !== 0) throw new Error('Packaged desktop MCP process exited with ' + (mcp.status ?? 'no status') + '.');
    let mcpResponses;
    try { mcpResponses = mcp.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line)); }
    catch { throw new Error('Packaged desktop MCP stdout was not JSON-RPC: ' + JSON.stringify(mcp.stdout.slice(0, 240))); }
    const taskPacket = mcpResponses[3]?.result?.structuredContent;
    if (mcpResponses.length !== 4 || mcpResponses[0]?.result?.protocolVersion !== '2024-11-05'
      || !mcpResponses[1]?.result?.tools?.some(tool => tool.name === 'threadpack_project_context')
      || !mcpResponses[1]?.result?.tools?.some(tool => tool.name === 'threadpack_project_tasks')
      || !mcpResponses[1]?.result?.tools?.some(tool => tool.name === 'threadpack_project_task_context')
      || !mcpResponses[2]?.result?.structuredContent?.sourceVersion
      || mcpResponses[2]?.result?.structuredContent?.localClientPrincipalAuthenticated !== false
      || taskPacket?.sourceVersion !== mcpResponses[2]?.result?.structuredContent?.sourceVersion
      || taskPacket?.task?.id !== 'desktop-smoke-task' || taskPacket?.task?.status !== 'confirmed'
      || taskPacket?.task?.taskState !== 'in-progress' || taskPacket?.activeClaim !== null
      || taskPacket?.latestTaskResult !== null
      || taskPacket?.continuation?.readOnly !== true || taskPacket?.continuation?.claimRequiredForResult !== true
      || taskPacket?.continuation?.externalClientIdentityVerified !== false) {
      throw new Error('Packaged desktop MCP did not complete the read-only context and task-continuation flow.');
    }
    if (smokeConnectionLogPath) {
      desktopMcpConnectionLogPath = smokeConnectionLogPath;
      const connectionObservation = runSmoke(resultPath('smoke-result-connection-log.json'),
        'Packaged desktop connection-log observation smoke', firstArgs);
      if (connectionObservation.coreOperation?.desktopMcpSetup?.connectionObservationPassed !== true) {
        throw new Error('Packaged desktop setup guide did not read the synthetic MCP connection log through IPC.');
      }
      process.stdout.write('Packaged desktop setup guide read the existing MCP connection log through its sanitized IPC path.\n');
    }
    process.stdout.write('Packaged Electron host rendered the ThreadPack interface, created a project, and restored it after restart.\n');
    process.stdout.write('Packaged Electron MCP passed initialize, tools/list, project-context read, and same-snapshot task-continuation read.\n');
  } else if (legacyCompatibilityMode) {
    process.stdout.write('Packaged Electron host passed UI and project persistence smoke; MCP was not probed in legacy compatibility mode.\n');
  } else {
    process.stdout.write('Packaged Electron host passed UI and project persistence smoke without exposing desktop MCP.\n');
  }
  portableSmokeSucceeded = true;
} finally {
  if (portableProfileMode && portableSmokeSucceeded) {
    const resolvedBundle = path.resolve(portableBundlePath);
    const resolvedData = path.resolve(portableDataPath);
    const isOwnedMarker = markerInfo => markerInfo?.isFile() && !markerInfo.isSymbolicLink()
      && markerInfo.dev === portableIncompleteIdentity?.dev && markerInfo.ino === portableIncompleteIdentity?.ino;
    const assertOwnedMarker = () => {
      const bundleInfo = fs.lstatSync(resolvedBundle);
      const markerInfo = lstatIfPresent(portableIncompletePath);
      if (path.basename(resolvedBundle) !== 'ThreadPack-Portable-Bundle' || path.dirname(resolvedData) !== resolvedBundle
        || path.basename(resolvedData) !== 'data' || !bundleInfo.isDirectory() || bundleInfo.isSymbolicLink()
        || !portableIncompleteCreated || !isOwnedMarker(markerInfo)
        || fs.readFileSync(portableIncompletePath, 'utf8') !== portableIncompleteContents) {
        throw new Error('Refusing to clean portable smoke data outside its verified bundle-owned profile.');
      }
    };
    const assertCleanupBoundary = () => {
      const dataInfo = lstatIfPresent(resolvedData);
      assertOwnedMarker();
      if (!dataInfo?.isDirectory() || dataInfo.isSymbolicLink()) throw new Error('Refusing to clean portable smoke data outside its verified bundle-owned profile.');
    };
    const assertNoLinks = directory => {
      const directoryInfo = fs.lstatSync(directory);
      if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink()) {
        throw new Error('Refusing to clean portable data through a linked or non-directory path.');
      }
      for (const name of fs.readdirSync(directory)) {
        const target = path.join(directory, name);
        const targetInfo = fs.lstatSync(target);
        if (targetInfo.isSymbolicLink()) throw new Error('Refusing to clean portable data containing symbolic links.');
        if (targetInfo.isDirectory()) assertNoLinks(target);
        else if (!targetInfo.isFile()) throw new Error('Refusing to clean portable data containing non-regular entries.');
      }
    };
    assertCleanupBoundary();
    assertNoLinks(resolvedData);
    assertCleanupBoundary();
    fs.rmSync(resolvedData, { recursive: true, force: false, maxRetries: 10, retryDelay: 250 });
    assertOwnedMarker();
    fs.unlinkSync(portableIncompletePath);
  }
  if (ownsProfilePath) {
    if (path.dirname(profilePath) !== smokeRoot || !path.basename(profilePath).startsWith('threadpack-installed-smoke-')) {
      throw new Error('Refusing to clean an unexpected installed smoke profile path.');
    }
    fs.rmSync(profilePath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }
}
