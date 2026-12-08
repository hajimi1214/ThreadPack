const crypto = require('node:crypto');
const path = require('node:path');
const {
  assertTrustedManagementRegistryRequest,
  assertTrustedProjectClientRevokeRequest,
  isExactProjectId,
} = require('./security.cjs');

const CLIENT_HANDLE_TTL_MS = 60_000;
const REGISTRY_REVISION = /^[a-f0-9]{64}$/;

function maskClientId(id) {
  return id.length < 5 ? '••••' : `${id.slice(0, 2)}••••${id.slice(-2)}`;
}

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

    // Keep the renderer contract explicit so future registry fields cannot cross IPC accidentally.
    return Object.freeze({
      maskedId: maskClientId(client.id),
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

function validRegistrySnapshot(snapshot) {
  return snapshot && Array.isArray(snapshot.clients) && snapshot.clients.length <= 256
    && typeof snapshot.revision === 'string' && REGISTRY_REVISION.test(snapshot.revision);
}

function safeRevokeError() {
  return new Error('The MCP client could not be revoked safely. Refresh the registry and try again.');
}

function createManagementRegistryHandlers({
  trustedWebContents,
  selectRegistry,
  listMcpClientsWithRevision,
  revokeMcpClient,
  confirmRevoke,
  now = () => Number(process.hrtime.bigint() / 1_000_000n),
  createClientHandle = () => crypto.randomBytes(32).toString('base64url'),
}) {
  if (!trustedWebContents || typeof selectRegistry !== 'function'
    || typeof listMcpClientsWithRevision !== 'function'
    || typeof revokeMcpClient !== 'function' || typeof confirmRevoke !== 'function') {
    throw new TypeError('A trusted window and registry selection, revision, revoke and confirmation operations are required.');
  }

  const clientHandles = new Map();

  function invalidateProjectHandles(projectId) {
    const timestamp = now();
    for (const [handle, entry] of clientHandles) {
      if (entry.projectId === projectId || entry.expiresAt <= timestamp) clientHandles.delete(handle);
    }
  }

  async function listProjectClients(event, ...args) {
    assertTrustedManagementRegistryRequest(event, trustedWebContents, args);
    const [projectId] = args;
    invalidateProjectHandles(projectId);
    let selection;
    try {
      selection = await selectRegistry();
    } catch {
      throw new Error('The selected MCP client registry could not be read safely.');
    }
    if (selection?.canceled || !selection?.filePaths?.length) {
      return Object.freeze({ status: 'cancelled', clients: Object.freeze([]) });
    }

    const [registryPath] = selection.filePaths;
    if (typeof registryPath !== 'string' || !path.isAbsolute(registryPath)) {
      throw new Error('The selected MCP client registry could not be read safely.');
    }

    try {
      const snapshot = await listMcpClientsWithRevision(registryPath, projectId);
      if (!validRegistrySnapshot(snapshot)) throw new Error('Invalid registry snapshot.');
      const projectClients = snapshot.clients.filter((entry) => entry && entry.projectId === projectId);
      const clients = sanitizeProjectClients(projectClients, projectId).map((client, index) => {
        const source = projectClients[index];
        const clientHandle = createClientHandle();
        clientHandles.set(clientHandle, Object.freeze({
          registryPath,
          projectId,
          id: source.id,
          updatedAt: source.updatedAt,
          maskedId: client.maskedId,
          revision: snapshot.revision,
          expiresAt: now() + CLIENT_HANDLE_TTL_MS,
        }));
        return Object.freeze({ ...client, clientHandle });
      });
      return Object.freeze({ status: 'selected', clients: Object.freeze(clients) });
    } catch {
      // Registry errors can contain local details; keep the renderer result path-free.
      throw new Error('The selected MCP client registry could not be read safely.');
    }
  }

  async function revokeProjectClient(event, ...args) {
    assertTrustedProjectClientRevokeRequest(event, trustedWebContents, args);
    const [projectId, clientHandle] = args;
    const entry = clientHandles.get(clientHandle);
    if (!entry || entry.projectId !== projectId || entry.expiresAt <= now()) {
      if (entry?.expiresAt <= now()) clientHandles.delete(clientHandle);
      throw safeRevokeError();
    }

    // Consume before awaiting native UI so concurrent invocations cannot replay this intent.
    clientHandles.delete(clientHandle);
    let confirmed;
    try {
      confirmed = await confirmRevoke(entry.maskedId);
    } catch {
      throw safeRevokeError();
    }
    if (!confirmed) {
      const renewedHandle = createClientHandle();
      clientHandles.set(renewedHandle, Object.freeze({ ...entry, expiresAt: now() + CLIENT_HANDLE_TTL_MS }));
      return Object.freeze({ status: 'cancelled', clientHandle: renewedHandle });
    }

    try {
      const snapshot = await listMcpClientsWithRevision(entry.registryPath, projectId);
      if (!validRegistrySnapshot(snapshot) || snapshot.revision !== entry.revision) throw safeRevokeError();
      const client = snapshot.clients.find((candidate) => candidate?.id === entry.id
        && candidate.projectId === projectId);
      if (!client || client.revokedAt !== null || client.updatedAt !== entry.updatedAt) throw safeRevokeError();

      const revoked = await revokeMcpClient(entry.registryPath, entry.id, projectId, entry.revision);
      if (!Number.isSafeInteger(revoked?.revokedAt)) throw safeRevokeError();
      return Object.freeze({ status: 'revoked', maskedId: entry.maskedId, revokedAt: revoked.revokedAt });
    } catch {
      // Do not forward IDs, paths, ACL diagnostics, hashes or core error text to renderer.
      throw safeRevokeError();
    }
  }

  return Object.freeze({ listProjectClients, revokeProjectClient });
}

module.exports = {
  CLIENT_HANDLE_TTL_MS,
  createManagementRegistryHandlers,
  sanitizeProjectClients,
};
