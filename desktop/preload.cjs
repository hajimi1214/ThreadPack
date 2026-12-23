const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('threadpackHost', Object.freeze({
  listProjectClients: async projectId => Object.freeze(await ipcRenderer.invoke('threadpack:management:registry', projectId)),
  issueProjectClient: async (projectId, registryHandle, clientId, candidateUpdates, taskCoordination) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:issue', projectId, registryHandle, clientId, candidateUpdates, taskCoordination)),
  rotateProjectClient: async (projectId, clientHandle) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:rotate', projectId, clientHandle)),
  updateProjectClientPermissions: async (projectId, clientHandle, candidateUpdates, taskCoordination) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:permissions', projectId, clientHandle, candidateUpdates, taskCoordination)),
  revokeProjectClient: async (projectId, clientHandle) => Object.freeze(
    await ipcRenderer.invoke('threadpack:management:revoke', projectId, clientHandle)),
  setManagementLocale: async locale => ipcRenderer.invoke('threadpack:management:locale', locale),
  getManagementCapability: async () => Object.freeze(await ipcRenderer.invoke('threadpack:management:capability')),
  getManagedMcpProbeAvailability: async () => Object.freeze(await ipcRenderer.invoke('threadpack:mcp:auth-probe:availability')),
  getMcpLaunchConfiguration: async () => {
    const configuration = await ipcRenderer.invoke('threadpack:mcp:launch-config');
    return configuration ? Object.freeze(configuration) : null;
  },
  probeDesktopMcp: async (backupPath, projectId) => Object.freeze(
    await ipcRenderer.invoke('threadpack:mcp:probe', backupPath, projectId)),
  probeManagedMcpClient: async (backupPath, projectId, clientId, registryPath, clientTokenEnvironment,
    allowCandidateUpdates, allowTaskCoordination, previousSourceVersion, expectedConfirmedFactId, expectedTaskId, requireOwnedTaskClaim) => Object.freeze(
    await ipcRenderer.invoke('threadpack:mcp:auth-probe', backupPath, projectId, clientId, registryPath,
      clientTokenEnvironment, allowCandidateUpdates, allowTaskCoordination, previousSourceVersion ?? null,
      expectedConfirmedFactId ?? null, expectedTaskId ?? null, requireOwnedTaskClaim === true)),
  checkMcpClientConfig: async (backupPath, projectId, configPath, connectionLogPath) => Object.freeze(
    await ipcRenderer.invoke('threadpack:mcp:config-check', backupPath, projectId,
      typeof configPath === 'string' && configPath.trim() ? configPath.trim() : null,
      typeof connectionLogPath === 'string' && connectionLogPath.trim() ? connectionLogPath.trim() : null)),
}));
