const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('threadpackHost', Object.freeze({
  getManagementCapability: async () => Object.freeze({
    status: 'unavailable',
    reason: 'management-adapter-not-implemented',
  }),
}));
