const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('threadpackHost', Object.freeze({
  listProjectClients: async (projectId) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:select-client-registry', projectId),
  ),
  getManagementCapability: async () => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:get-capability'),
  ),
}));
