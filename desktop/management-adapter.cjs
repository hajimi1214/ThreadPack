const crypto = require('node:crypto');
const path = require('node:path');
const {
  assertTrustedManagementRegistryRequest,
  assertTrustedProjectClientIssueRequest,
  assertTrustedProjectClientPermissionsRequest,
  assertTrustedProjectClientRevokeRequest,
  assertTrustedProjectClientRotateRequest,
} = require('./security.cjs');

const CLIENT_HANDLE_TTL_MS = 60_000;
const ACTION_INTENT_TTL_MS = 60_000;
const CLIENT_HANDLE = /^[A-Za-z0-9_-]{43}$/;
const CLIENT_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const REGISTRY_REVISION = /^[a-f0-9]{64}$/;
const OUTCOME_UNKNOWN = Object.freeze({ status: 'OUTCOME_UNKNOWN' });

function maskClientId(id) {
  return id.length < 5 ? '••••' : `${id.slice(0, 2)}••••${id.slice(-2)}`;
}

function sanitizeClient(client, projectId) {
  const permissions = client?.permissions;
  if (typeof client?.id !== 'string'
    || client.projectId !== projectId
    || permissions?.readProject !== true
    || typeof permissions.candidateUpdates !== 'boolean'
    || typeof permissions.taskCoordination !== 'boolean'
    || !Number.isSafeInteger(client.createdAt)
    || !Number.isSafeInteger(client.updatedAt)
    || client.revokedAt !== null && !Number.isSafeInteger(client.revokedAt)) {
    throw new Error('The MCP client registry returned an invalid client record.');
  }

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
}

function validRegistrySnapshot(snapshot) {
  return snapshot && Array.isArray(snapshot.clients) && snapshot.clients.length <= 256
    && typeof snapshot.revision === 'string' && REGISTRY_REVISION.test(snapshot.revision);
}

function safeRevokeError() {
  return new Error('The MCP client could not be revoked safely. Refresh the registry and try again.');
}

function safeIssueError() {
  return new Error('The MCP client could not be issued safely. Refresh the registry and try again.');
}

function safeRotateError() {
  return new Error('The MCP client could not be rotated safely. Refresh the registry and try again.');
}

function safePermissionUpdateError() {
  return new Error('The MCP client permissions could not be updated safely. Refresh the registry and try again.');
}

function samePermissions(left, right) {
  return left?.readProject === right?.readProject
    && left?.candidateUpdates === right?.candidateUpdates
    && left?.taskCoordination === right?.taskCoordination;
}

function createManagementRegistryHandlers({
  trustedWebContents,
  selectRegistry,
  listMcpClientsWithRevision,
  revokeMcpClient,
  confirmRevoke,
  issueMcpClient,
  rotateMcpClientToken,
  updateMcpClientPermissions,
  confirmCredentialAction,
  deliverSecret,
  nativeSecretDeliveryAvailable = false,
  now = () => Number(process.hrtime.bigint() / 1_000_000n),
  createClientHandle = () => crypto.randomBytes(32).toString('base64url'),
}) {
  if (!trustedWebContents || typeof selectRegistry !== 'function'
    || typeof listMcpClientsWithRevision !== 'function'
    || typeof revokeMcpClient !== 'function' || typeof confirmRevoke !== 'function') {
    throw new TypeError('A trusted window and registry selection, revision, revoke and confirmation operations are required.');
  }

  const clientHandles = new Map();
  const actionIntents = new Map();
  let activeProjectId;
  let selectedRegistry;
  const canDeliverSecret = nativeSecretDeliveryAvailable === true
    && typeof issueMcpClient === 'function'
    && typeof rotateMcpClientToken === 'function'
    && typeof confirmCredentialAction === 'function'
    && typeof deliverSecret === 'function';
  const canUpdatePermissions = nativeSecretDeliveryAvailable === true
    && typeof updateMcpClientPermissions === 'function'
    && typeof confirmCredentialAction === 'function';

  function activateProject(projectId) {
    if (activeProjectId === projectId) return;
    clientHandles.clear();
    actionIntents.clear();
    selectedRegistry = undefined;
    activeProjectId = projectId;
  }

  function invalidateProjectHandles(projectId) {
    const timestamp = now();
    for (const [handle, entry] of clientHandles) {
      if (entry.projectId === projectId || entry.expiresAt <= timestamp) clientHandles.delete(handle);
    }
  }

  function readSnapshot(registryPath, projectId, safeError) {
    return Promise.resolve().then(() => listMcpClientsWithRevision(registryPath, projectId)).then((snapshot) => {
      if (!validRegistrySnapshot(snapshot)) throw new Error('Invalid registry snapshot.');
      return snapshot;
    }).catch(() => { throw safeError(); });
  }

  function createHandle(client, registryPath, projectId, revision) {
    const summary = sanitizeClient(client, projectId);
    const clientHandle = createClientHandle();
    if (typeof clientHandle !== 'string' || !CLIENT_HANDLE.test(clientHandle)) throw new Error('Invalid client handle.');
    clientHandles.set(clientHandle, Object.freeze({
      registryPath,
      projectId,
      id: client.id,
      updatedAt: client.updatedAt,
      maskedId: summary.maskedId,
      permissions: summary.permissions,
      revision,
      expiresAt: now() + CLIENT_HANDLE_TTL_MS,
    }));
    return Object.freeze({ ...summary, clientHandle });
  }

  function createIntent(data) {
    const intentHandle = createClientHandle();
    if (typeof intentHandle !== 'string' || !CLIENT_HANDLE.test(intentHandle)) throw new Error('Invalid action intent.');
    actionIntents.set(intentHandle, Object.freeze({
      ...data,
      expiresAt: now() + ACTION_INTENT_TTL_MS,
    }));
    return intentHandle;
  }

  function consumeIntent(intentHandle, operation, projectId) {
    const intent = actionIntents.get(intentHandle);
    actionIntents.delete(intentHandle);
    if (!intent || intent.operation !== operation || intent.projectId !== projectId || intent.expiresAt <= now()) {
      throw operation === 'issue' ? safeIssueError() : safeRotateError();
    }
    return intent;
  }

  async function listProjectClients(event, ...args) {
    assertTrustedManagementRegistryRequest(event, trustedWebContents, args);
    const [projectId] = args;
    activateProject(projectId);
    selectedRegistry = undefined;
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
      const snapshot = await readSnapshot(registryPath, projectId, () => new Error('Invalid snapshot.'));
      const projectClients = snapshot.clients.filter((entry) => entry && entry.projectId === projectId);
      if (projectClients.length > 256) throw new Error('Invalid client list.');
      selectedRegistry = Object.freeze({ registryPath, projectId });
      const clients = projectClients.map((client) => createHandle(client, registryPath, projectId, snapshot.revision));
      return Object.freeze({ status: 'selected', clients: Object.freeze(clients) });
    } catch {
      selectedRegistry = undefined;
      throw new Error('The selected MCP client registry could not be read safely.');
    }
  }

  async function revokeProjectClient(event, ...args) {
    assertTrustedProjectClientRevokeRequest(event, trustedWebContents, args);
    const [projectId, clientHandle] = args;
    activateProject(projectId);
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
      const renewedHandle = createHandleFromEntry(entry);
      return Object.freeze({ status: 'cancelled', clientHandle: renewedHandle });
    }

    try {
      const snapshot = await readSnapshot(entry.registryPath, projectId, safeRevokeError);
      if (snapshot.revision !== entry.revision) throw safeRevokeError();
      const client = snapshot.clients.find((candidate) => candidate?.id === entry.id && candidate.projectId === projectId);
      if (!client || client.revokedAt !== null || client.updatedAt !== entry.updatedAt) throw safeRevokeError();

      const revoked = await revokeMcpClient(entry.registryPath, entry.id, projectId, entry.revision);
      if (!Number.isSafeInteger(revoked?.revokedAt)) throw safeRevokeError();
      invalidateProjectHandles(projectId);
      return Object.freeze({ status: 'revoked', maskedId: entry.maskedId, revokedAt: revoked.revokedAt });
    } catch {
      // Do not forward IDs, paths, ACL diagnostics, hashes or core error text to renderer.
      throw safeRevokeError();
    }
  }

  function createHandleFromEntry(entry) {
    const clientHandle = createClientHandle();
    if (typeof clientHandle !== 'string' || !CLIENT_HANDLE.test(clientHandle)) throw safeRevokeError();
    clientHandles.set(clientHandle, Object.freeze({ ...entry, expiresAt: now() + CLIENT_HANDLE_TTL_MS }));
    return clientHandle;
  }

  async function issueProjectClient(event, ...args) {
    assertTrustedProjectClientIssueRequest(event, trustedWebContents, args);
    const [projectId, clientId, candidateUpdates, taskCoordination] = args;
    activateProject(projectId);
    if (!canDeliverSecret) throw new Error('Native secret delivery is unavailable.');
    if (!selectedRegistry || selectedRegistry.projectId !== projectId) {
      throw safeIssueError();
    }

    const { registryPath } = selectedRegistry;
    const snapshot = await readSnapshot(registryPath, projectId, safeIssueError);
    if (snapshot.clients.some((client) => client?.id === clientId && client.projectId === projectId)) throw safeIssueError();
    const permissions = Object.freeze({ readProject: true, candidateUpdates, taskCoordination });
    const intentHandle = createIntent({
      operation: 'issue', registryPath, projectId, clientId, permissions, revision: snapshot.revision,
    });

    let confirmed;
    try {
      confirmed = await confirmCredentialAction({
        operation: 'issue', maskedId: maskClientId(clientId), permissions,
      });
    } catch {
      actionIntents.delete(intentHandle);
      throw safeIssueError();
    }
    if (!confirmed) {
      actionIntents.delete(intentHandle);
      return Object.freeze({ status: 'cancelled' });
    }

    const intent = consumeIntent(intentHandle, 'issue', projectId);
    let issued;
    try {
      issued = await issueMcpClient({
        registryPath: intent.registryPath,
        id: intent.clientId,
        projectId: intent.projectId,
        allowCandidateUpdates: intent.permissions.candidateUpdates,
        allowTaskCoordination: intent.permissions.taskCoordination,
        expectedRevision: intent.revision,
      });
    } catch {
      throw safeIssueError();
    }

    invalidateProjectHandles(projectId);
    if (!TOKEN.test(issued?.token ?? '')) return OUTCOME_UNKNOWN;
    try {
      await deliverSecret(issued.token, Object.freeze({ operation: 'issue', maskedId: maskClientId(clientId) }));
    } catch {
      return OUTCOME_UNKNOWN;
    }

    try {
      const updated = await readSnapshot(registryPath, projectId, safeIssueError);
      const client = updated.clients.find((entry) => entry?.id === clientId && entry.projectId === projectId);
      if (!client || client.revokedAt !== null || client.updatedAt !== issued.client?.updatedAt) return OUTCOME_UNKNOWN;
      const result = createHandle(client, registryPath, projectId, updated.revision);
      return Object.freeze({ status: 'issued', client: result });
    } catch {
      return OUTCOME_UNKNOWN;
    }
  }

  async function rotateProjectClient(event, ...args) {
    assertTrustedProjectClientRotateRequest(event, trustedWebContents, args);
    const [projectId, clientHandle] = args;
    activateProject(projectId);
    if (!canDeliverSecret) throw new Error('Native secret delivery is unavailable.');
    const entry = clientHandles.get(clientHandle);
    if (!entry || entry.projectId !== projectId || entry.expiresAt <= now()) {
      if (entry?.expiresAt <= now()) clientHandles.delete(clientHandle);
      throw safeRotateError();
    }

    clientHandles.delete(clientHandle);
    const snapshot = await readSnapshot(entry.registryPath, projectId, safeRotateError);
    const current = snapshot.clients.find((client) => client?.id === entry.id && client.projectId === projectId);
    if (snapshot.revision !== entry.revision || !current || current.revokedAt !== null
      || current.updatedAt !== entry.updatedAt || !samePermissions(current.permissions, entry.permissions)) {
      throw safeRotateError();
    }

    const intentHandle = createIntent({
      operation: 'rotate',
      registryPath: entry.registryPath,
      projectId,
      clientId: entry.id,
      maskedId: entry.maskedId,
      permissions: entry.permissions,
      revision: snapshot.revision,
    });
    let confirmed;
    try {
      confirmed = await confirmCredentialAction({
        operation: 'rotate', maskedId: entry.maskedId, permissions: entry.permissions,
      });
    } catch {
      actionIntents.delete(intentHandle);
      throw safeRotateError();
    }
    if (!confirmed) {
      actionIntents.delete(intentHandle);
      return Object.freeze({ status: 'cancelled', clientHandle: createHandleFromEntry(entry) });
    }

    const intent = consumeIntent(intentHandle, 'rotate', projectId);
    let rotated;
    try {
      rotated = await rotateMcpClientToken(
        intent.registryPath, intent.clientId, intent.projectId, intent.revision,
      );
    } catch {
      throw safeRotateError();
    }

    invalidateProjectHandles(projectId);
    if (!TOKEN.test(rotated?.token ?? '')) return OUTCOME_UNKNOWN;
    try {
      await deliverSecret(rotated.token, Object.freeze({ operation: 'rotate', maskedId: entry.maskedId }));
    } catch {
      return OUTCOME_UNKNOWN;
    }

    try {
      const updated = await readSnapshot(entry.registryPath, projectId, safeRotateError);
      const client = updated.clients.find((candidate) => candidate?.id === entry.id && candidate.projectId === projectId);
      if (!client || client.revokedAt !== null || client.updatedAt !== rotated.client?.updatedAt
        || !samePermissions(client.permissions, entry.permissions)) return OUTCOME_UNKNOWN;
      return Object.freeze({
        status: 'rotated',
        client: createHandle(client, entry.registryPath, projectId, updated.revision),
      });
    } catch {
      return OUTCOME_UNKNOWN;
    }
  }

  async function updateProjectClientPermissions(event, ...args) {
    assertTrustedProjectClientPermissionsRequest(event, trustedWebContents, args);
    const [projectId, clientHandle, candidateUpdates, taskCoordination] = args;
    activateProject(projectId);
    if (!canUpdatePermissions) throw new Error('Native permission management is unavailable.');
    const selected = selectedRegistry;
    const entry = clientHandles.get(clientHandle);
    if (!entry || entry.projectId !== projectId || entry.expiresAt <= now()
      || selected?.projectId !== projectId || selected.registryPath !== entry.registryPath) {
      if (entry?.expiresAt <= now()) clientHandles.delete(clientHandle);
      throw safePermissionUpdateError();
    }

    const snapshot = await readSnapshot(entry.registryPath, projectId, safePermissionUpdateError);
    const current = snapshot.clients.find((client) => client?.id === entry.id && client.projectId === projectId);
    if (selectedRegistry !== selected || activeProjectId !== projectId || clientHandles.get(clientHandle) !== entry
      || snapshot.revision !== entry.revision || !current || current.revokedAt !== null
      || current.updatedAt !== entry.updatedAt || !samePermissions(current.permissions, entry.permissions)) {
      clientHandles.delete(clientHandle);
      throw safePermissionUpdateError();
    }

    // Consume the row handle before opening native UI so concurrent calls cannot replay it.
    clientHandles.delete(clientHandle);
    const permissions = Object.freeze({ readProject: true, candidateUpdates, taskCoordination });
    let confirmed;
    try {
      confirmed = await confirmCredentialAction({
        operation: 'permissions', maskedId: entry.maskedId, permissions,
      });
    } catch {
      throw safePermissionUpdateError();
    }
    if (selectedRegistry !== selected || activeProjectId !== projectId) throw safePermissionUpdateError();

    try {
      const confirmedSnapshot = await readSnapshot(entry.registryPath, projectId, safePermissionUpdateError);
      const confirmedClient = confirmedSnapshot.clients.find((client) => client?.id === entry.id && client.projectId === projectId);
      if (selectedRegistry !== selected || activeProjectId !== projectId
        || confirmedSnapshot.revision !== entry.revision || !confirmedClient || confirmedClient.revokedAt !== null
        || confirmedClient.updatedAt !== entry.updatedAt || !samePermissions(confirmedClient.permissions, entry.permissions)) {
        throw safePermissionUpdateError();
      }
    } catch {
      throw safePermissionUpdateError();
    }
    if (!confirmed) return Object.freeze({ status: 'cancelled', clientHandle: createHandleFromEntry(entry) });

    let updated;
    try {
      updated = await updateMcpClientPermissions({
        registryPath: entry.registryPath,
        id: entry.id,
        projectId: entry.projectId,
        candidateUpdates,
        taskCoordination,
        expectedRevision: entry.revision,
      });
    } catch {
      // A failed write can leave the disk outcome uncertain; invalidate every old handle and force a refresh.
      invalidateProjectHandles(projectId);
      return OUTCOME_UNKNOWN;
    }

    invalidateProjectHandles(projectId);
    try {
      if (selectedRegistry !== selected || activeProjectId !== projectId) return OUTCOME_UNKNOWN;
      if (updated?.id !== entry.id || updated.projectId !== projectId || updated.revokedAt !== null
        || !samePermissions(updated.permissions, permissions) || !Number.isSafeInteger(updated.updatedAt)) {
        return OUTCOME_UNKNOWN;
      }
      const refreshed = await readSnapshot(entry.registryPath, projectId, safePermissionUpdateError);
      const client = refreshed.clients.find((candidate) => candidate?.id === entry.id && candidate.projectId === projectId);
      if (selectedRegistry !== selected || activeProjectId !== projectId
        || !client || client.revokedAt !== null || client.updatedAt !== updated.updatedAt
        || !samePermissions(client.permissions, permissions)) return OUTCOME_UNKNOWN;
      return Object.freeze({ status: 'updated', client: createHandle(client, entry.registryPath, projectId, refreshed.revision) });
    } catch {
      return OUTCOME_UNKNOWN;
    }
  }

  return Object.freeze({
    listProjectClients,
    revokeProjectClient,
    issueProjectClient,
    rotateProjectClient,
    updateProjectClientPermissions,
    nativeSecretDeliveryAvailable: canDeliverSecret,
  });
}

module.exports = {
  ACTION_INTENT_TTL_MS,
  CLIENT_HANDLE_TTL_MS,
  createManagementRegistryHandlers,
  sanitizeClient,
};
