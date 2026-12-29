const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, dialog, ipcMain, protocol, shell } = require('electron');
const { createManagementHandlers } = require('./management-adapter.cjs');
const { getManagementDialogCopy } = require('./management-dialogs.cjs');
const { runDesktopMcpProbe } = require('./mcp-probe.cjs');
const { runDesktopMcpConfigCheck } = require('./mcp-config-check.cjs');
const { runDesktopMcpAuthProbe } = require('./mcp-auth-probe.cjs');
const { resolvePortableProfilePath } = require('./portable-profile.cjs');
const { APP_URL, MANAGEMENT_CHANNELS, assertTrustedMcpAuthProbeRequest, assertTrustedMcpConfigCheckRequest, assertTrustedMcpProbeRequest, contentSecurityPolicy, isAllowedAppUrl } = require('./security.cjs');

const smokeMode = process.env.THREADPACK_DESKTOP_SMOKE === '1';
const smokeStartedAt = Date.now();
const registryModuleUrl = pathToFileURL(path.resolve(__dirname, '..', 'dist-desktop', 'management-registry.mjs')).href;
let smokeTimeout;
let registryModule;

function reportDesktopSmokePhase(phase, code) {
  if (!smokeMode) return;
  const elapsedMs = Date.now() - smokeStartedAt;
  process.stderr.write('Desktop smoke phase: ' + phase + ' after ' + elapsedMs + 'ms\n');
  const resultPath = process.env.THREADPACK_DESKTOP_SMOKE_RESULT;
  const tracePath = process.env.THREADPACK_DESKTOP_SMOKE_TRACE;
  if (!resultPath || !tracePath || !path.isAbsolute(resultPath) || !path.isAbsolute(tracePath)) return;
  const resolvedResultPath = path.resolve(resultPath);
  const resolvedTracePath = path.resolve(tracePath);
  if (path.dirname(resolvedResultPath) !== path.dirname(resolvedTracePath)
    || path.basename(resolvedTracePath) !== 'smoke-app-trace.jsonl') return;
  try {
    const directory = fsSync.lstatSync(path.dirname(resolvedResultPath));
    if (!directory.isDirectory() || directory.isSymbolicLink()) return;
    const record = { phase, elapsedMs, ...(Number.isSafeInteger(code) ? { code } : {}) };
    fsSync.appendFileSync(resolvedTracePath, JSON.stringify(record) + '\n', { encoding: 'utf8', mode: 0o600 });
  } catch {}
}

reportDesktopSmokePhase('main-enter');
reportDesktopSmokePhase('portable-profile-check-start');
let portableProfilePath;
try {
  portableProfilePath = resolvePortableProfilePath({
    isPackaged: app.isPackaged, env: process.env, args: process.argv, executablePath: process.execPath,
  });
} catch (error) {
  reportDesktopSmokePhase('portable-profile-check-failed', error?.code);
  throw error;
}
reportDesktopSmokePhase(portableProfilePath ? 'portable-profile-configured' : 'portable-profile-not-requested');
if (portableProfilePath) app.setPath('userData', portableProfilePath);

protocol.registerSchemesAsPrivileged([{
  scheme: 'threadpack',
  privileges: { standard: true, secure: true, supportFetchAPI: true },
}]);

if (smokeMode) {
  const profilePath = process.env.THREADPACK_DESKTOP_PROFILE;
  if (profilePath) {
    if (!path.isAbsolute(profilePath)) throw new Error('THREADPACK_DESKTOP_PROFILE must be absolute');
    app.setPath('userData', profilePath);
  }
}

function guardWindow(window) {
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedAppUrl(url)) event.preventDefault();
  });
  window.webContents.on('will-redirect', (event, url) => {
    if (!isAllowedAppUrl(url)) event.preventDefault();
  });
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(details => {
    if (details.url === 'https://github.com/hajimi1214/ThreadPack/releases'
      || details.url === 'https://hajimi1214.github.io/ThreadPack/import-guide.html') {
      void shell.openExternal(details.url).catch(() => {});
    }
    return { action: 'deny' };
  });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
}

async function createMainWindow() {
  reportDesktopSmokePhase('create-main-window');
  const uiPath = path.resolve(__dirname, '..', 'dist', 'index.html');
  protocol.handle('threadpack', async request => {
    if (request.method !== 'GET' || !isAllowedAppUrl(request.url)) return new Response('Not found', { status: 404 });
    try {
      const html = await fs.readFile(uiPath, 'utf8');
      return new Response(html, {
        headers: {
          'Cache-Control': 'no-store',
          'Content-Security-Policy': contentSecurityPolicy(html),
          'Content-Type': 'text/html; charset=utf-8',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch {
      return new Response('ThreadPack desktop UI is not built', { status: 503 });
    }
  });

  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 600,
    show: !smokeMode,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    },
  });
  reportDesktopSmokePhase('browser-window-created');
  guardWindow(window);
  const verifySmokeConfigDownload = smokeMode && process.env.THREADPACK_DESKTOP_SMOKE_CONFIG_DOWNLOAD === '1';
  let settleSmokeConfigDownload;
  const smokeConfigDownload = verifySmokeConfigDownload ? new Promise(resolve => { settleSmokeConfigDownload = resolve; }) : null;
  const smokeConfigDownloadPath = verifySmokeConfigDownload
    ? path.join(app.getPath('userData'), 'smoke-generated-mcp-client-config.toml') : '';
  if (verifySmokeConfigDownload) {
    if (!path.isAbsolute(smokeConfigDownloadPath) || fsSync.existsSync(smokeConfigDownloadPath)) {
      throw new Error('The isolated MCP config download smoke path is unavailable.');
    }
    window.webContents.session.on('will-download', (event, item, contents) => {
      if (contents !== window.webContents || item.getFilename() !== 'threadpack-codex-mcp.toml') {
        event.preventDefault();
        settleSmokeConfigDownload({ completed: false });
        return;
      }
      item.setSavePath(smokeConfigDownloadPath);
      item.once('done', (_downloadEvent, state) => {
        settleSmokeConfigDownload({ completed: state === 'completed' });
      });
    });
  }

  const handlers = createManagementHandlers({
    webContents: window.webContents,
    selectRegistry: locale => {
      const copy = getManagementDialogCopy(locale, 'select');
      return dialog.showSaveDialog(window, {
        title: copy.title,
        defaultPath: path.join(app.getPath('userData'), 'mcp-clients.json'),
        filters: [{ name: copy.filterName, extensions: ['json'] }],
      }).then(result => ({ canceled: result.canceled, filePaths: result.filePath ? [result.filePath] : [] }));
    },
    readClients: async (registryPath, projectId) => {
      registryModule ??= import(registryModuleUrl);
      const { listMcpClientsWithRevision } = await registryModule;
      return listMcpClientsWithRevision(registryPath, projectId);
    },
    issueClient: async options => {
      registryModule ??= import(registryModuleUrl);
      const { issueMcpClient } = await registryModule;
      return issueMcpClient(options);
    },
    rotateClient: async (registryPath, id, projectId, expectedRevision) => {
      registryModule ??= import(registryModuleUrl);
      const { rotateMcpClientToken } = await registryModule;
      return rotateMcpClientToken(registryPath, id, projectId, expectedRevision);
    },
    updatePermissions: async options => {
      registryModule ??= import(registryModuleUrl);
      const { updateMcpClientPermissions } = await registryModule;
      return updateMcpClientPermissions(options);
    },
    revokeClient: async (registryPath, id, projectId, expectedRevision) => {
      registryModule ??= import(registryModuleUrl);
      const { revokeMcpClient } = await registryModule;
      return revokeMcpClient(registryPath, id, projectId, expectedRevision);
    },
    nativeSecretDeliveryAvailable: typeof dialog.showMessageBox === 'function',
    confirm: async ({ locale, action, client, permissions, projectId, registryName }) => {
      const copy = getManagementDialogCopy(locale, action, client, permissions, { projectId, registryName });
      const result = await dialog.showMessageBox(window, {
        type: 'warning',
        ...copy,
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      return result.response === 1;
    },
    deliverSecret: async (token, { locale, action, client, projectId, registryName }) => {
      const copy = getManagementDialogCopy(locale, 'token',
        action === 'issue' ? 'Issued for ' + client : 'Rotated for ' + client, { token }, { projectId, registryName });
      return dialog.showMessageBox(window, { type: 'info', ...copy, defaultId: 0, noLink: true });
    },
  });
  ipcMain.handle(MANAGEMENT_CHANNELS.capability, handlers.getManagementCapability);
  ipcMain.handle('threadpack:mcp:auth-probe:availability', async (event, ...args) => {
    const capability = await handlers.getManagementCapability(event, ...args);
    const managedMcpProbeAvailable = app.isPackaged
      && fsSync.existsSync(path.join(process.resourcesPath, 'mcp-server-cli.mjs'))
      && fsSync.existsSync(path.join(process.resourcesPath, 'Run-ThreadPack-Mcp.ps1'));
    return Object.freeze({ ...capability, managedMcpProbeAvailable });
  });
  ipcMain.handle(MANAGEMENT_CHANNELS.locale, handlers.setManagementLocale);
  ipcMain.handle(MANAGEMENT_CHANNELS.registry, handlers.listProjectClients);
  ipcMain.handle(MANAGEMENT_CHANNELS.issue, handlers.issueProjectClient);
  ipcMain.handle(MANAGEMENT_CHANNELS.rotate, handlers.rotateProjectClient);
  ipcMain.handle(MANAGEMENT_CHANNELS.permissions, handlers.updateProjectClientPermissions);
  ipcMain.handle(MANAGEMENT_CHANNELS.revoke, handlers.revokeProjectClient);
  ipcMain.handle('threadpack:mcp:launch-config', (event, ...args) => {
    if (args.length !== 0 || event?.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame
      || event.senderFrame?.url !== APP_URL) throw new Error('Unauthorized MCP launch configuration request');
    if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) return null;
    return Object.freeze({ command: process.execPath,
      argsPrefix: [path.join(process.resourcesPath, 'mcp-server-cli.mjs')],
      env: Object.freeze({ ELECTRON_RUN_AS_NODE: '1' }) });
  });
  ipcMain.handle('threadpack:mcp:probe', (event, ...args) => {
    assertTrustedMcpProbeRequest(event, window.webContents, args);
    if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) throw new Error('The packaged desktop MCP check is unavailable.');
    return runDesktopMcpProbe({ executablePath: process.execPath,
      serverPath: path.join(process.resourcesPath, 'mcp-server-cli.mjs'), backupPath: args[0], projectId: args[1], timeoutMs: 30_000 });
  });
  ipcMain.handle('threadpack:mcp:auth-probe', (event, ...args) => {
    assertTrustedMcpAuthProbeRequest(event, window.webContents, args);
    if (!app.isPackaged) throw new Error('The packaged authenticated MCP probe is unavailable.');
    const [backupPath, projectId, clientId, registryPath, clientTokenEnvironment, allowCandidateUpdates, taskCoordination,
      previousSourceVersion, expectedConfirmedFactId, expectedTaskId, requireOwnedTaskClaim] = args;
    const profilePath = path.resolve(process.env.USERPROFILE || app.getPath('home'));
    const dataDirectory = path.join(profilePath, '.threadpack-mcp', 'portable');
    const credentialsPath = path.join(dataDirectory, 'credentials');
    const expectedRegistryPath = path.join(dataDirectory, 'clients.json');
    if (path.resolve(registryPath).toLocaleLowerCase('en-US') !== expectedRegistryPath.toLocaleLowerCase('en-US')) {
      throw new Error('The managed MCP registry path is not the protected default profile registry.');
    }
    return runDesktopMcpAuthProbe({ executablePath: process.execPath,
      serverPath: path.join(process.resourcesPath, 'mcp-server-cli.mjs'),
      trustedLauncherPath: path.join(process.resourcesPath, 'Run-ThreadPack-Mcp.ps1'),
      launcherPath: path.join(credentialsPath, 'Run-' + clientId + '-ThreadPack-Mcp.ps1'),
      credentialPath: path.join(credentialsPath, clientId + '.dpapi'),
      registryPath: expectedRegistryPath, backupPath, projectId, clientId, clientTokenEnvironment, allowCandidateUpdates,
      allowTaskCoordination: taskCoordination,
      ...(previousSourceVersion ? { previousSourceVersion } : {}),
      ...(expectedConfirmedFactId ? { expectedConfirmedFactId } : {}),
      ...(expectedTaskId ? { expectedTaskId } : {}), requireOwnedTaskClaim, requireSourceChange: false, timeoutMs: 30_000 });
  });
  ipcMain.handle('threadpack:mcp:config-check', async (event, ...args) => {
    assertTrustedMcpConfigCheckRequest(event, window.webContents, args);
    if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) throw new Error('The packaged desktop MCP check is unavailable.');
    let configPath = args[2] ?? undefined;
    const connectionLogPath = args[3] ?? undefined;
    if (!configPath && !connectionLogPath) {
      const selected = await dialog.showOpenDialog(window, {
        title: 'Check local MCP client configuration',
        properties: ['openFile'],
        filters: [{ name: 'MCP client configuration', extensions: ['json', 'toml'] }],
      });
      if (selected.canceled || !selected.filePaths[0]) return Object.freeze({ status: 'cancelled' });
      configPath = selected.filePaths[0];
    }
    return runDesktopMcpConfigCheck({ executablePath: process.execPath,
      serverPath: path.join(process.resourcesPath, 'mcp-server-cli.mjs'), backupPath: args[0], projectId: args[1],
      configPath, connectionLogPath, timeoutMs: 30_000 });
  });

  if (smokeMode) {
    smokeTimeout = setTimeout(() => {
      reportDesktopSmokePhase('smoke-timeout');
      process.stderr.write('Desktop startup smoke timed out\n');
      app.exit(1);
    }, process.env.THREADPACK_DESKTOP_SMOKE_MCP_BACKUP_PATH ? 45_000 : 15_000);
    window.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
      clearTimeout(smokeTimeout);
      reportDesktopSmokePhase('renderer-load-failed', errorCode);
      process.stderr.write(`Desktop startup smoke failed to load (${errorCode}): ${errorDescription}\n`);
      app.exit(1);
    });
    window.webContents.once('did-finish-load', async () => {
      reportDesktopSmokePhase('renderer-finished-load');
      try {
        const result = await window.webContents.executeJavaScript(`(async () => {
          const deadline = performance.now() + 10000;
          while (performance.now() < deadline) {
            const root = document.getElementById('root');
            if (root?.childElementCount > 0 && document.body.innerText.trim().length > 0) {
              return {
                url: location.href,
                title: document.title,
                rootChildren: root.childElementCount,
                secureContext: isSecureContext,
                indexedDB: !!window.indexedDB,
                openFilePicker: typeof window.showOpenFilePicker === 'function',
                saveFilePicker: typeof window.showSaveFilePicker === 'function',
                management: await window.threadpackHost.getManagementCapability(),
              };
            }
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          throw new Error('React application did not render');
        })()`);
        result.portableProfilePath = portableProfilePath;
        const smokeConnectionLogPath = process.env.THREADPACK_DESKTOP_SMOKE_CONNECTION_LOG_PATH || '';
        if (smokeConnectionLogPath) {
          await window.webContents.executeJavaScript('window.__THREADPACK_DESKTOP_SMOKE_CONNECTION_LOG_PATH__ = '
            + JSON.stringify(smokeConnectionLogPath));
        }
        const coreOperation = await window.webContents.executeJavaScript(`(async () => {
          const waitFor = async (predicate, failure = 'Desktop core-operation smoke timed out') => {
            const deadline = performance.now() + 10000;
            while (performance.now() < deadline) {
              const value = predicate();
              if (value) return value;
              await new Promise(resolve => setTimeout(resolve, 50));
            }
            throw new Error(failure);
          };
          const projectsButton = document.querySelector('nav.main-nav button:nth-child(3)');
          if (!(projectsButton instanceof HTMLButtonElement)) throw new Error('Desktop projects entry is unavailable');
          projectsButton.click();
          const dialog = await waitFor(() => document.querySelector('.project-dialog'));
          const projectName = 'Desktop smoke project';
          const initialState = await waitFor(() => {
            const existing = [...dialog.querySelectorAll('.project-list-item')]
              .find(item => item.textContent?.includes(projectName));
            if (existing) return { existing };
            const input = dialog.querySelector('.project-first-setup input, .project-create-row input');
            const create = dialog.querySelector('.project-first-setup .button, .project-create-row .button');
            return input && create ? { input, create } : null;
          });
          let projectItem = initialState.existing;
          let projectCreated = false;
          if (!projectItem) {
            const { input, create } = initialState;
            if (!(input instanceof HTMLInputElement) || !(create instanceof HTMLButtonElement)) throw new Error('Desktop project creation controls are unavailable');
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            if (!setter) throw new Error('Desktop project name input is unavailable');
            setter.call(input, projectName);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            await waitFor(() => !create.disabled);
            create.click();
            projectItem = await waitFor(() => [...dialog.querySelectorAll('.project-list-item')]
              .find(item => item.textContent?.includes(projectName)));
            projectCreated = true;
          }
          const projectId = projectItem.getAttribute('data-project-id');
          const smokeConnectionLogPath = window.__THREADPACK_DESKTOP_SMOKE_CONNECTION_LOG_PATH__ || '';
          if (!projectId) throw new Error('Desktop project creation returned no project ID');
          const managedMcpProbeAvailability = await window.threadpackHost.getManagedMcpProbeAvailability();
          const request = indexedDB.open('threadpack-project-library');
          const db = await new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          const transaction = db.transaction('projects', 'readonly');
          const records = await new Promise((resolve, reject) => {
            const read = transaction.objectStore('projects').get(projectId);
            read.onsuccess = () => resolve(read.result);
            read.onerror = () => reject(read.error);
          });
          db.close();
          if (!records || records.id !== projectId || records.name !== projectName) throw new Error('Desktop project was not persisted');
          const mcpLaunchConfiguration = await window.threadpackHost.getMcpLaunchConfiguration();
          let desktopMcpSetup = null;
          if (mcpLaunchConfiguration) {
            const setupGuide = [...dialog.querySelectorAll('details.mcp-setup-guide')]
              .find(candidate => !candidate.classList.contains('mcp-client-manager'));
            if (!(setupGuide instanceof HTMLDetailsElement)) throw new Error('Desktop MCP setup guide is unavailable');
            setupGuide.open = true;
            const launchMode = setupGuide.querySelector('select');
            if (!(launchMode instanceof HTMLSelectElement) || ![...launchMode.options].some(option => option.value === 'desktop')) {
              throw new Error('Desktop MCP launch mode is unavailable');
            }
            launchMode.value = 'desktop';
            launchMode.dispatchEvent(new Event('change', { bubbles: true }));
            const setupInputs = [...setupGuide.querySelectorAll('input')];
            const backupInput = setupInputs[1];
            if (!(backupInput instanceof HTMLInputElement)) throw new Error('Desktop MCP backup input is unavailable');
            const inputSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            if (!inputSetter) throw new Error('Desktop MCP backup input setter is unavailable');
            const probeBackupPath = ${JSON.stringify(process.env.THREADPACK_DESKTOP_SMOKE_MCP_BACKUP_PATH || '')};
            inputSetter.call(backupInput, probeBackupPath || 'desktop-smoke-project.jsonl');
            backupInput.dispatchEvent(new Event('input', { bubbles: true }));
            backupInput.dispatchEvent(new Event('change', { bubbles: true }));
            desktopMcpSetup = await waitFor(() => {
              const output = setupGuide.querySelector('textarea');
              return output instanceof HTMLTextAreaElement && output.value.includes('mcp-server-cli.mjs')
                ? { launchMode: launchMode.value, outputIncludesMcpServer: true } : null;
            });
            if (probeBackupPath) {
              const probeButton = await waitFor(() => setupGuide.querySelector('button[data-action="probe-desktop-mcp"]'),
                'Desktop MCP probe button did not render in launch mode ' + launchMode.value);
              if (!(probeButton instanceof HTMLButtonElement)) throw new Error('Desktop MCP probe action is unavailable');
              await waitFor(() => !probeButton.disabled, 'Desktop MCP probe stayed disabled after the smoke backup path was set');
              probeButton.click();
              await waitFor(() => probeButton.dataset.state === 'ready' || probeButton.dataset.state === 'failed',
                'Desktop MCP probe did not settle to a ready or failed state');
              const probeStatus = setupGuide.querySelector('.mcp-desktop-probe-status')?.textContent ?? '';
              if (probeButton.dataset.state !== 'ready') throw new Error('Desktop MCP probe returned a non-ready status: ' + probeStatus.slice(0, 200));
              if (probeStatus.includes(probeBackupPath)) throw new Error('Desktop MCP probe status disclosed the backup path');
              desktopMcpSetup.localProbePassed = true;
              desktopMcpSetup.localProbeReceipt = probeStatus;
            }
            if (smokeConnectionLogPath && probeBackupPath) {
              const connectionLogInput = setupInputs[3];
              if (!(connectionLogInput instanceof HTMLInputElement)) throw new Error('Desktop MCP connection-log input is unavailable');
              inputSetter.call(connectionLogInput, smokeConnectionLogPath);
              connectionLogInput.dispatchEvent(new Event('input', { bubbles: true }));
              connectionLogInput.dispatchEvent(new Event('change', { bubbles: true }));
              const configCheckButton = setupGuide.querySelector('button[data-action="check-mcp-client-config"]');
              if (!(configCheckButton instanceof HTMLButtonElement)) throw new Error('Desktop MCP connection-log check is unavailable');
              await waitFor(() => !configCheckButton.disabled, 'Desktop MCP connection-log check stayed disabled');
              configCheckButton.click();
              await waitFor(() => configCheckButton.dataset.state === 'ready' || configCheckButton.dataset.state === 'failed',
                'Desktop MCP connection-log check did not settle');
              const connectionStatus = setupGuide.querySelector('.mcp-connection-log-status')?.textContent ?? '';
              if (configCheckButton.dataset.state !== 'ready' || !connectionStatus.includes('threadpack_project_context')
                || !connectionStatus.includes('threadpack_project_task_context') || connectionStatus.includes(smokeConnectionLogPath)) {
                throw new Error('Desktop MCP connection-log check did not show sanitized observed tool metadata');
              }
              desktopMcpSetup.connectionObservationPassed = true;
            }
            if (${JSON.stringify(verifySmokeConfigDownload)} && probeBackupPath) {
              const formatSelect = [...setupGuide.querySelectorAll('select')]
                .find(select => [...select.options].some(option => option.value === 'codex'));
              if (!(formatSelect instanceof HTMLSelectElement)) throw new Error('Codex configuration format is unavailable');
              const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
              if (!setter) throw new Error('Configuration format setter is unavailable');
              setter.call(formatSelect, 'codex');
              formatSelect.dispatchEvent(new Event('change', { bubbles: true }));
              const downloadButton = setupGuide.querySelector('button[data-action="download-mcp-config"]');
              if (!(downloadButton instanceof HTMLButtonElement)) throw new Error('MCP config download action is unavailable');
              await waitFor(() => !downloadButton.disabled, 'MCP config download action stayed disabled');
              downloadButton.click();
              desktopMcpSetup.configDownloadRequested = true;
            }
          }
          return { projectCreated, projectRestored: !projectCreated, projectPersisted: true, projectId,
            managedMcpProbeAvailability, mcpLaunchConfiguration, desktopMcpSetup };
        })()`);
        result.coreOperation = coreOperation;
        if (verifySmokeConfigDownload) {
          let downloadTimeout;
          const downloadResult = await Promise.race([
            smokeConfigDownload,
            new Promise(resolve => { downloadTimeout = setTimeout(() => resolve({ completed: false }), 15_000); }),
          ]);
          clearTimeout(downloadTimeout);
          if (!downloadResult?.completed) throw new Error('The packaged MCP config download did not complete.');
          const downloadInfo = fsSync.lstatSync(smokeConfigDownloadPath);
          if (!downloadInfo.isFile() || downloadInfo.isSymbolicLink() || downloadInfo.size > 256 * 1024) {
            throw new Error('The packaged MCP config download did not produce a bounded regular file.');
          }
          const downloadedConfig = await fs.readFile(smokeConfigDownloadPath, 'utf8');
          const downloadProjectId = result.coreOperation.projectId;
          const downloadBackupPath = process.env.THREADPACK_DESKTOP_SMOKE_MCP_BACKUP_PATH;
          if (!downloadedConfig.startsWith('[mcp_servers.threadpack]') || !downloadedConfig.includes(downloadProjectId)
            || !downloadBackupPath || !downloadedConfig.includes(downloadBackupPath.replace(/\\/g, '\\\\'))
            || /^\s*THREADPACK_[A-Z0-9_]*TOKEN[A-Z0-9_]*\s*=/m.test(downloadedConfig)) {
            throw new Error('The downloaded packaged MCP config was not the expected token-free project snippet.');
          }
          result.coreOperation.desktopMcpSetup.configDownloadCompleted = true;
          result.coreOperation.desktopMcpSetup.configDownloadTokenFree = true;
        }
        const resultJson = JSON.stringify(result);
        reportDesktopSmokePhase('core-operation-complete');
        const resultPath = process.env.THREADPACK_DESKTOP_SMOKE_RESULT;
        if (resultPath) {
          if (!path.isAbsolute(resultPath)) throw new Error('THREADPACK_DESKTOP_SMOKE_RESULT must be absolute');
          await fs.writeFile(resultPath, resultJson, { encoding: 'utf8', flag: 'wx' });
        }
        process.stdout.write(`${resultJson}\n`);
        clearTimeout(smokeTimeout);
        app.quit();
      } catch (error) {
        clearTimeout(smokeTimeout);
        reportDesktopSmokePhase('smoke-operation-failed', error?.code);
        process.stderr.write(`Desktop startup smoke failed: ${error.message}\n`);
        app.exit(1);
      }
    });
  }

  reportDesktopSmokePhase('load-url-start');
  await window.loadURL(APP_URL);
}

reportDesktopSmokePhase('waiting-for-app-ready');
app.whenReady().then(createMainWindow).catch(error => {
  reportDesktopSmokePhase('app-ready-or-window-failed', error?.code);
  process.stderr.write(`Unable to start ThreadPack desktop: ${error.message}\n`);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
