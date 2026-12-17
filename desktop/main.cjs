const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, dialog, ipcMain, protocol, shell } = require('electron');
const { createManagementHandlers } = require('./management-adapter.cjs');
const { getManagementDialogCopy } = require('./management-dialogs.cjs');
const { APP_URL, MANAGEMENT_CHANNELS, contentSecurityPolicy, isAllowedAppUrl } = require('./security.cjs');

const smokeMode = process.env.THREADPACK_DESKTOP_SMOKE === '1';
const registryModuleUrl = pathToFileURL(path.resolve(__dirname, '..', 'dist-desktop', 'management-registry.mjs')).href;
let smokeTimeout;
let registryModule;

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
  guardWindow(window);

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
  ipcMain.handle(MANAGEMENT_CHANNELS.locale, handlers.setManagementLocale);
  ipcMain.handle(MANAGEMENT_CHANNELS.registry, handlers.listProjectClients);
  ipcMain.handle(MANAGEMENT_CHANNELS.issue, handlers.issueProjectClient);
  ipcMain.handle(MANAGEMENT_CHANNELS.rotate, handlers.rotateProjectClient);
  ipcMain.handle(MANAGEMENT_CHANNELS.permissions, handlers.updateProjectClientPermissions);
  ipcMain.handle(MANAGEMENT_CHANNELS.revoke, handlers.revokeProjectClient);

  if (smokeMode) {
    smokeTimeout = setTimeout(() => {
      process.stderr.write('Desktop startup smoke timed out\n');
      app.exit(1);
    }, 15000);
    window.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
      clearTimeout(smokeTimeout);
      process.stderr.write(`Desktop startup smoke failed to load (${errorCode}): ${errorDescription}\n`);
      app.exit(1);
    });
    window.webContents.once('did-finish-load', async () => {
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
        const resultJson = JSON.stringify(result);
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
        process.stderr.write(`Desktop startup smoke failed: ${error.message}\n`);
        app.exit(1);
      }
    });
  }

  await window.loadURL(APP_URL);
}

app.whenReady().then(createMainWindow).catch(error => {
  process.stderr.write(`Unable to start ThreadPack desktop: ${error.message}\n`);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
