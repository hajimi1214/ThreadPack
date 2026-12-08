const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, dialog, ipcMain, protocol } = require('electron');
const { createManagementRegistryHandler } = require('./management-adapter.cjs');
const {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  MANAGEMENT_REGISTRY_CHANNEL,
  contentSecurityPolicy,
  createManagementCapabilityHandler,
  isAllowedAppUrl,
} = require('./security.cjs');

protocol.registerSchemesAsPrivileged([{
  scheme: 'threadpack',
  privileges: { standard: true, secure: true, supportFetchAPI: true },
}]);

const smokeMode = process.env.THREADPACK_DESKTOP_SMOKE === '1';
let mainWindow;
let smokeTimeout;
const registryModuleUrl = pathToFileURL(path.resolve(__dirname, '..', 'dist-desktop', 'management-registry.mjs')).href;
let registryModule;

if (smokeMode) {
  const profilePath = process.env.THREADPACK_DESKTOP_PROFILE;
  if (!profilePath || !path.isAbsolute(profilePath)) {
    throw new Error('THREADPACK_DESKTOP_PROFILE must be an explicit absolute temporary profile path');
  }
  app.setPath('userData', profilePath);
}

function denyExternalNavigation(window) {
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedAppUrl(url)) event.preventDefault();
  });
  window.webContents.on('will-redirect', (event, url) => {
    if (!isAllowedAppUrl(url)) event.preventDefault();
  });
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

function failSmoke(message) {
  clearTimeout(smokeTimeout);
  process.stderr.write(`${message}\n`);
  app.exit(1);
}

async function createWindow() {
  const uiPath = path.resolve(__dirname, '..', 'dist', 'index.html');

  protocol.handle('threadpack', async (request) => {
    if (request.method !== 'GET' || !isAllowedAppUrl(request.url)) {
      return new Response('Not found', { status: 404 });
    }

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

  mainWindow = new BrowserWindow({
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

  ipcMain.handle(
    MANAGEMENT_CAPABILITY_CHANNEL,
    createManagementCapabilityHandler(mainWindow.webContents),
  );
  ipcMain.handle(MANAGEMENT_REGISTRY_CHANNEL, createManagementRegistryHandler({
    trustedWebContents: mainWindow.webContents,
    selectRegistry: () => dialog.showOpenDialog(mainWindow, {
      title: 'Select MCP client registry',
      properties: ['openFile'],
      filters: [{ name: 'JSON files', extensions: ['json'] }],
    }),
    listMcpClients: async (registryPath, projectId) => {
      registryModule ??= import(registryModuleUrl);
      const { listMcpClients } = await registryModule;
      return listMcpClients(registryPath, projectId);
    },
  }));

  denyExternalNavigation(mainWindow);
  mainWindow.webContents.session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  mainWindow.on('closed', () => { mainWindow = undefined; });

  if (smokeMode) {
    smokeTimeout = setTimeout(() => failSmoke('Desktop startup smoke timed out'), 15000);
    mainWindow.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
      failSmoke(`Desktop startup smoke failed to load (${errorCode}): ${errorDescription}`);
    });
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        const result = await mainWindow.webContents.executeJavaScript(`(async () => {
          const deadline = performance.now() + 10000;
          while (performance.now() < deadline) {
            const root = document.getElementById('root');
            const bootMessage = document.getElementById('app-boot-message');
            if (root?.childElementCount > 0 && !bootMessage && document.body.innerText.trim().length > 0) {
              return {
                url: location.href,
                title: document.title,
                rootChildren: root.childElementCount,
                management: await window.threadpackHost.getManagementCapability(),
              };
            }
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          throw new Error('React application did not replace the boot message');
        })()`);
        process.stdout.write(`${JSON.stringify(result)}\n`);
        clearTimeout(smokeTimeout);
        app.quit();
      } catch (error) {
        failSmoke(`Desktop startup smoke failed: ${error.message}`);
      }
    });
  }

  await mainWindow.loadURL(APP_URL);
}

app.whenReady().then(createWindow).catch((error) => {
  process.stderr.write(`Unable to start ThreadPack desktop: ${error.message}\n`);
  app.exit(1);
});

app.on('window-all-closed', () => {
  app.quit();
});
