const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, dialog, ipcMain, protocol } = require('electron');
const { createManagementRegistryHandlers } = require('./management-adapter.cjs');
const {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  MANAGEMENT_ISSUE_CLIENT_CHANNEL,
  MANAGEMENT_REGISTRY_CHANNEL,
  MANAGEMENT_REVOKE_CLIENT_CHANNEL,
  MANAGEMENT_ROTATE_CLIENT_CHANNEL,
  MANAGEMENT_UPDATE_CLIENT_PERMISSIONS_CHANNEL,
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
    createManagementCapabilityHandler(mainWindow.webContents, typeof dialog.showMessageBox === 'function'),
  );
  const managementHandlers = createManagementRegistryHandlers({
    trustedWebContents: mainWindow.webContents,
    selectRegistry: () => dialog.showOpenDialog(mainWindow, {
      title: 'Select MCP client registry',
      properties: ['openFile'],
      filters: [{ name: 'JSON files', extensions: ['json'] }],
    }),
    listMcpClientsWithRevision: async (registryPath, projectId) => {
      registryModule ??= import(registryModuleUrl);
      const { listMcpClientsWithRevision } = await registryModule;
      return listMcpClientsWithRevision(registryPath, projectId);
    },
    revokeMcpClient: async (registryPath, id, projectId, expectedRevision) => {
      registryModule ??= import(registryModuleUrl);
      const { revokeMcpClient } = await registryModule;
      return revokeMcpClient(registryPath, id, projectId, expectedRevision);
    },
    issueMcpClient: async (options) => {
      registryModule ??= import(registryModuleUrl);
      const { issueMcpClient } = await registryModule;
      return issueMcpClient(options);
    },
    rotateMcpClientToken: async (registryPath, id, projectId, expectedRevision) => {
      registryModule ??= import(registryModuleUrl);
      const { rotateMcpClientToken } = await registryModule;
      return rotateMcpClientToken(registryPath, id, projectId, expectedRevision);
    },
    updateMcpClientPermissions: async (options) => {
      registryModule ??= import(registryModuleUrl);
      const { updateMcpClientPermissions } = await registryModule;
      return updateMcpClientPermissions(options);
    },
    nativeSecretDeliveryAvailable: typeof dialog.showMessageBox === 'function',
    confirmCredentialAction: async ({ operation, maskedId, permissions }) => {
      const isIssue = operation === 'issue';
      const isPermissionUpdate = operation === 'permissions';
      const grants = [
        'Read project data',
        ...(permissions.candidateUpdates ? ['Create candidate updates'] : []),
        ...(permissions.taskCoordination ? ['Coordinate tasks'] : []),
      ].join('\n');
      const result = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: isIssue ? 'Issue MCP client access?' : isPermissionUpdate ? 'Update MCP client permissions?' : 'Rotate MCP client token?',
        message: isIssue ? `Issue access for ${maskedId}?`
          : isPermissionUpdate ? `Change ThreadPack grants for ${maskedId}?`
            : `Replace the token for ${maskedId}?`,
        detail: isIssue
          ? `The client will receive these grants:\n${grants}`
          : isPermissionUpdate ? `The existing token will remain unchanged. The client will have these grants:\n${grants}`
            : `The existing token becomes invalid immediately. Existing grants are preserved:\n${grants}`,
        buttons: ['Cancel', isIssue ? 'Issue access' : isPermissionUpdate ? 'Update permissions' : 'Rotate token'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      return result.response === 1;
    },
    deliverSecret: async (token, { operation, maskedId }) => dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'One-time MCP client token',
      message: `${operation === 'issue' ? 'Issued' : 'Rotated'} token for ${maskedId}`,
      detail: token,
      buttons: ['Close'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    }),
    confirmRevoke: async (maskedId) => {
      const result = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        title: 'Revoke MCP client access?',
        message: `Revoke access for ${maskedId}?`,
        detail: 'This immediately revokes the credential’s ThreadPack registry access. It does not stop the client process or erase a token stored locally by the client. To restore ThreadPack access, issue a new credential and update the client configuration.',
        buttons: ['Cancel', 'Revoke access'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      return result.response === 1;
    },
  });
  ipcMain.handle(MANAGEMENT_REGISTRY_CHANNEL, managementHandlers.listProjectClients);
  ipcMain.handle(MANAGEMENT_REVOKE_CLIENT_CHANNEL, managementHandlers.revokeProjectClient);
  ipcMain.handle(MANAGEMENT_ISSUE_CLIENT_CHANNEL, managementHandlers.issueProjectClient);
  ipcMain.handle(MANAGEMENT_ROTATE_CLIENT_CHANNEL, managementHandlers.rotateProjectClient);
  ipcMain.handle(MANAGEMENT_UPDATE_CLIENT_PERMISSIONS_CHANNEL, managementHandlers.updateProjectClientPermissions);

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
