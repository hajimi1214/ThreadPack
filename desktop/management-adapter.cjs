const path = require('node:path');
const { assertTrustedManagementRegistryRequest, isExactProjectId } = require('./security.cjs');

function sanitizeProjectClients(clients, projectId) {
  if (!Array.isArray(clients) || clients.length > 256) {
    throw new Error('The MCP client registry returned an invalid client list.');
  }

  return clients.filter((client) => client && client.projectId === projectId).map((client) => {
    const permissions = client.permissions;
    if (typeof client.id !== 'string'
      || permissions?.readProject !== true
      || typeof permissions.candidateUpdates !== 'boolean'
      || typeof permissions.taskCoordination !== 'boolean'
      || !Number.isSafeInteger(client.createdAt)
      || !Number.isSafeInteger(client.updatedAt)
      || client.revokedAt !== null && !Number.isSafeInteger(client.revokedAt)) {
      throw new Error('The MCP client registry returned an invalid client record.');
    }

    // Whitelist renderer fields so future registry metadata cannot cross IPC by accident.
    return Object.freeze({
      maskedId: client.id.length < 5 ? '••••' : `${client.id.slice(0, 2)}••••${client.id.slice(-2)}`,
      projectId,
      permissions: Object.freeze({
        readProject: true,
        candidateUpdates: permissions.candidateUpdates,
        taskCoordination: permissions.taskCoordination,
      }),
      createdAt: client.createdAt,
      updatedAt: client.updatedAt,
      revokedAt: client.revokedAt,
    });
  });
}

function createProjectClientListOperation({ listMcpClients, registryPath, projectId }) {
  if (typeof listMcpClients !== 'function' || typeof registryPath !== 'string'
    || !path.isAbsolute(registryPath) || !isExactProjectId(projectId)) {
    throw new TypeError('A trusted client lister, selected registry path and project ID are required.');
  }

  // Bind scope in the host so renderer input cannot choose another registry or project.
  return Object.freeze({
    listProjectClients: async () => sanitizeProjectClients(
      await listMcpClients(registryPath, projectId),
      projectId,
    ),
  });
}

function createManagementRegistryHandler({ trustedWebContents, selectRegistry, listMcpClients }) {
  if (!trustedWebContents || typeof selectRegistry !== 'function' || typeof listMcpClients !== 'function') {
    throw new TypeError('A trusted window, registry picker and client lister are required.');
  }

  return async (event, ...args) => {
    assertTrustedManagementRegistryRequest(event, trustedWebContents, args);
    const [projectId] = args;
    const selection = await selectRegistry();
    if (selection?.canceled || !selection?.filePaths?.length) {
      return Object.freeze({ status: 'cancelled', clients: Object.freeze([]) });
    }

    const [registryPath] = selection.filePaths;
    if (typeof registryPath !== 'string' || !path.isAbsolute(registryPath)) {
      throw new Error('The selected MCP client registry could not be read safely.');
    }

    try {
      const operation = createProjectClientListOperation({ listMcpClients, registryPath, projectId });
      return Object.freeze({ status: 'selected', clients: Object.freeze(await operation.listProjectClients()) });
    } catch {
      // Registry errors can contain local details; keep the renderer result path-free.
      throw new Error('The selected MCP client registry could not be read safely.');
    }
  };
}

module.exports = {
  createManagementRegistryHandler,
  createProjectClientListOperation,
  sanitizeProjectClients,
};
