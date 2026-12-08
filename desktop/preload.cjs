const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('threadpackHost', Object.freeze({
  getManagementCapability: async () => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:get-capability'),
  ),
}));
