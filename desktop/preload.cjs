const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('threadpackHost', Object.freeze({
  listProjectClients: async (projectId) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:select-client-registry', projectId),
  ),
  revokeProjectClient: async (projectId, clientHandle) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:revoke-client', projectId, clientHandle),
  ),
  issueProjectClient: async (projectId, clientId, candidateUpdates, taskCoordination) => Object.freeze(
    await ipcRenderer.invoke(
      'threadpack:management:issue-client', projectId, clientId, candidateUpdates, taskCoordination,
    ),
  ),
  rotateProjectClient: async (projectId, clientHandle) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:rotate-client', projectId, clientHandle),
  ),
  updateProjectClientPermissions: async (projectId, clientHandle, candidateUpdates, taskCoordination) => Object.freeze(
    await ipcRenderer.invoke(
      'threadpack:management:update-client-permissions', projectId, clientHandle, candidateUpdates, taskCoordination,
    ),
  ),
  setManagementLocale: async (locale) => ipcRenderer.invoke('threadpack:management:set-locale', locale),
  getManagementCapability: async () => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:get-capability'),
  ),
}));
