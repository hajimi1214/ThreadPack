const crypto = require('node:crypto');
const path = require('node:path');
const {
  assertTrustedHandleRequest,
  assertTrustedIssueRequest,
  assertTrustedPermissionsRequest,
  assertTrustedRegistryRequest,
  assertTrustedLocaleRequest,
  createManagementCapabilityHandler,
} = require('./security.cjs');

const HANDLE_TTL_MS = 60_000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const REVISION = /^[a-f0-9]{64}$/;
const UNKNOWN = Object.freeze({ status: 'OUTCOME_UNKNOWN' });

function maskClientId(id) {
  return id.length < 5 ? '••••' : `${id.slice(0, 2)}••••${id.slice(-2)}`;
}

function failure(operation) {
  return new Error(`The MCP client ${operation} could not be completed safely. Refresh the registry and retry.`);
}

function validateSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.clients) || snapshot.clients.length > 256
    || typeof snapshot.revision !== 'string' || !REVISION.test(snapshot.revision)) throw new Error('Invalid snapshot');
}

function samePermissions(first, second) {
  return first.readProject === second.readProject && first.candidateUpdates === second.candidateUpdates
    && first.taskCoordination === second.taskCoordination;
}

function createManagementHandlers({ webContents, selectRegistry, readClients, issueClient, rotateClient,
  updatePermissions, revokeClient, confirm, deliverSecret, nativeSecretDeliveryAvailable }) {
  if (!webContents || typeof selectRegistry !== 'function' || typeof readClients !== 'function'
    || typeof revokeClient !== 'function') throw new TypeError('Registry selection, reading and revocation are required.');

  const handles = new Map();
  const registrySelections = new Map();
  let activeProjectId;
  let locale = 'en';
  const canIssueSecrets = nativeSecretDeliveryAvailable === true && typeof issueClient === 'function'
    && typeof rotateClient === 'function' && typeof confirm === 'function' && typeof deliverSecret === 'function';

  function activate(projectId) {
    if (activeProjectId === projectId) return;
    activeProjectId = projectId;
    handles.clear();
    registrySelections.clear();
  }

  function invalidate(projectId) {
    for (const [handle, item] of handles) if (item.projectId === projectId) handles.delete(handle);
  }

  function createRegistrySelection(registryPath, projectId, revision) {
    for (const [handle, item] of registrySelections) if (item.expiresAt <= Date.now()) registrySelections.delete(handle);
    while (registrySelections.size >= 32) registrySelections.delete(registrySelections.keys().next().value);
    const registryHandle = crypto.randomBytes(32).toString('base64url');
    registrySelections.set(registryHandle, { registryPath, projectId, revision, expiresAt: Date.now() + HANDLE_TTL_MS });
    return registryHandle;
  }

  function consumeRegistrySelection(projectId, registryHandle, operation) {
    const selection = registrySelections.get(registryHandle);
    registrySelections.delete(registryHandle);
    if (!selection || selection.projectId !== projectId || selection.expiresAt <= Date.now()) throw failure(operation);
    return selection;
  }

  async function snapshot(registryPath, projectId, operation) {
    try {
      const result = await readClients(registryPath, projectId);
      validateSnapshot(result);
      return result;
    } catch {
      throw failure(operation);
    }
  }

  function makeRow(client, registryPath, projectId, revision) {
    if (!client || typeof client.id !== 'string' || client.projectId !== projectId
      || client.permissions?.readProject !== true || typeof client.permissions.candidateUpdates !== 'boolean'
      || typeof client.permissions.taskCoordination !== 'boolean' || !Number.isSafeInteger(client.createdAt)
      || !Number.isSafeInteger(client.updatedAt) || client.revokedAt !== null && !Number.isSafeInteger(client.revokedAt)) {
      throw new Error('Invalid registry client');
    }
    const clientHandle = crypto.randomBytes(32).toString('base64url');
    const row = Object.freeze({ maskedId: maskClientId(client.id), projectId,
      permissions: Object.freeze({ ...client.permissions }), createdAt: client.createdAt,
      updatedAt: client.updatedAt, revokedAt: client.revokedAt, clientHandle });
    handles.set(clientHandle, { registryPath, projectId, id: client.id, maskedId: row.maskedId,
      permissions: row.permissions, updatedAt: row.updatedAt, revision, expiresAt: Date.now() + HANDLE_TTL_MS });
    return row;
  }

  function consume(projectId, clientHandle, operation) {
    const item = handles.get(clientHandle);
    handles.delete(clientHandle);
    if (!item || item.projectId !== projectId || item.expiresAt <= Date.now()) throw failure(operation);
    return item;
  }

  async function current(item, operation) {
    const value = await snapshot(item.registryPath, item.projectId, operation);
    const client = value.clients.find(row => row.id === item.id && row.projectId === item.projectId);
    if (!client || client.revokedAt !== null
      || client.updatedAt !== item.updatedAt || !samePermissions(client.permissions, item.permissions)) throw failure(operation);
    item.revision = value.revision;
    return { value, client };
  }

  async function listProjectClients(event, ...args) {
    assertTrustedRegistryRequest(event, webContents, args);
    const [projectId] = args;
    activate(projectId);
    invalidate(projectId);
    let selected;
    try { selected = await selectRegistry(locale); } catch { throw failure('registry selection'); }
    if (selected?.canceled || !selected?.filePaths?.length) return Object.freeze({ status: 'cancelled', clients: Object.freeze([]) });
    const [registryPath] = selected.filePaths;
    if (typeof registryPath !== 'string' || !path.isAbsolute(registryPath)) throw failure('registry selection');
    try {
      const result = await snapshot(registryPath, projectId, 'registry read');
      return Object.freeze({ status: 'selected', registryHandle: createRegistrySelection(registryPath, projectId, result.revision),
        clients: Object.freeze(result.clients.filter(client => client.projectId === projectId)
          .map(client => makeRow(client, registryPath, projectId, result.revision))) });
    } catch { throw failure('registry read'); }
  }

  async function issueProjectClient(event, ...args) {
    assertTrustedIssueRequest(event, webContents, args);
    const [projectId, registryHandle, id, candidateUpdates, taskCoordination] = args;
    activate(projectId);
    if (!canIssueSecrets) throw failure('issue');
    const selection = consumeRegistrySelection(projectId, registryHandle, 'issue');
    const { registryPath } = selection;
    const before = await snapshot(registryPath, projectId, 'issue');
    if (before.revision !== selection.revision) throw failure('issue');
    if (before.clients.some(client => client.id === id)) throw failure('issue');
    if (!await confirm({ locale, action: 'issue', client: maskClientId(id), projectId,
      registryName: path.basename(registryPath), permissions: { readProject: true, candidateUpdates, taskCoordination } })) {
      return Object.freeze({ status: 'cancelled', registryHandle: createRegistrySelection(registryPath, projectId, before.revision) });
    }
    let issued;
    try {
      issued = await issueClient({ registryPath, id, projectId, allowCandidateUpdates: candidateUpdates,
        allowTaskCoordination: taskCoordination, expectedRevision: before.revision });
    } catch { throw failure('issue'); }
    if (!TOKEN.test(issued?.token ?? '')) return UNKNOWN;
    try { await deliverSecret(issued.token, { locale, action: 'issue', client: maskClientId(id), projectId,
      registryName: path.basename(registryPath) }); }
    catch { return UNKNOWN; }
    try {
      const after = await snapshot(registryPath, projectId, 'issue');
      const client = after.clients.find(row => row.id === id && row.projectId === projectId);
      if (!client || client.revokedAt !== null || client.updatedAt !== issued.client?.updatedAt) return UNKNOWN;
      return Object.freeze({ status: 'issued', client: makeRow(client, registryPath, projectId, after.revision),
        registryHandle: createRegistrySelection(registryPath, projectId, after.revision) });
    } catch { return UNKNOWN; }
  }

  async function rotateProjectClient(event, ...args) {
    assertTrustedHandleRequest(event, webContents, args, 'rotate');
    const [projectId, clientHandle] = args;
    activate(projectId);
    if (!canIssueSecrets) throw failure('rotation');
    const item = consume(projectId, clientHandle, 'rotation');
    await current(item, 'rotation');
    if (!await confirm({ locale, action: 'rotate', client: item.maskedId, projectId,
      registryName: path.basename(item.registryPath), permissions: item.permissions })) {
      return Object.freeze({ status: 'cancelled', clientHandle: makeRowHandle(item) });
    }
    let rotated;
    try { rotated = await rotateClient(item.registryPath, item.id, projectId, item.revision); }
    catch { throw failure('rotation'); }
    if (!TOKEN.test(rotated?.token ?? '')) return UNKNOWN;
    try { await deliverSecret(rotated.token, { locale, action: 'rotate', client: item.maskedId, projectId,
      registryName: path.basename(item.registryPath) }); }
    catch { return UNKNOWN; }
    try {
      const after = await snapshot(item.registryPath, projectId, 'rotation');
      const client = after.clients.find(row => row.id === item.id && row.projectId === projectId);
      if (!client || client.revokedAt !== null || client.updatedAt !== rotated.client?.updatedAt
        || !samePermissions(client.permissions, item.permissions)) return UNKNOWN;
      return Object.freeze({ status: 'rotated', client: makeRow(client, item.registryPath, projectId, after.revision) });
    } catch { return UNKNOWN; }
  }

  function makeRowHandle(item) {
    const clientHandle = crypto.randomBytes(32).toString('base64url');
    handles.set(clientHandle, { ...item, expiresAt: Date.now() + HANDLE_TTL_MS });
    return clientHandle;
  }

  async function updateProjectClientPermissions(event, ...args) {
    assertTrustedPermissionsRequest(event, webContents, args);
    const [projectId, clientHandle, candidateUpdates, taskCoordination] = args;
    activate(projectId);
    if (typeof updatePermissions !== 'function' || !confirm) throw failure('permission update');
    const item = consume(projectId, clientHandle, 'permission update');
    await current(item, 'permission update');
    const permissions = Object.freeze({ readProject: true, candidateUpdates, taskCoordination });
    if (!await confirm({ locale, action: 'permissions', client: item.maskedId, projectId,
      registryName: path.basename(item.registryPath), permissions })) {
      return Object.freeze({ status: 'cancelled', clientHandle: makeRowHandle(item) });
    }
    let updated;
    try { updated = await updatePermissions({ registryPath: item.registryPath, id: item.id, projectId,
      candidateUpdates, taskCoordination, expectedRevision: item.revision }); }
    catch { return UNKNOWN; }
    try {
      const after = await snapshot(item.registryPath, projectId, 'permission update');
      const client = after.clients.find(row => row.id === item.id && row.projectId === projectId);
      if (!client || client.revokedAt !== null || client.updatedAt !== updated.updatedAt
        || !samePermissions(client.permissions, permissions)) return UNKNOWN;
      return Object.freeze({ status: 'updated', client: makeRow(client, item.registryPath, projectId, after.revision) });
    } catch { return UNKNOWN; }
  }

  async function revokeProjectClient(event, ...args) {
    assertTrustedHandleRequest(event, webContents, args, 'revoke');
    const [projectId, clientHandle] = args;
    activate(projectId);
    const item = consume(projectId, clientHandle, 'revocation');
    await current(item, 'revocation');
    if (!await confirm({ locale, action: 'revoke', client: item.maskedId, projectId,
      registryName: path.basename(item.registryPath), permissions: item.permissions })) {
      return Object.freeze({ status: 'cancelled', clientHandle: makeRowHandle(item) });
    }
    let revoked;
    try { revoked = await revokeClient(item.registryPath, item.id, projectId, item.revision); }
    catch { throw failure('revocation'); }
    if (!Number.isSafeInteger(revoked?.revokedAt)) throw failure('revocation');
    return Object.freeze({ status: 'revoked', maskedId: item.maskedId, revokedAt: revoked.revokedAt });
  }

  function setManagementLocale(event, ...args) {
    assertTrustedLocaleRequest(event, webContents, args);
    [locale] = args;
    return locale;
  }

  function getManagementCapability(event, ...args) {
    return createManagementCapabilityHandler(webContents, canIssueSecrets)(event, ...args);
  }

  return Object.freeze({ listProjectClients, issueProjectClient, rotateProjectClient,
    updateProjectClientPermissions, revokeProjectClient, setManagementLocale, getManagementCapability });
}

module.exports = { createManagementHandlers };
