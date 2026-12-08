const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { APP_URL } = require('./security.cjs');
const { CLIENT_HANDLE_TTL_MS, createManagementRegistryHandlers } = require('./management-adapter.cjs');

const registryPath = path.resolve('private', 'registry.json');
const revision = 'a'.repeat(64);
const mainFrame = { url: APP_URL };
const trustedWebContents = { mainFrame };
const event = { sender: trustedWebContents, senderFrame: mainFrame };
const currentClient = {
  id: 'codex', projectId: 'project:one', tokenHash: 'private-token-hash', localPath: registryPath,
  permissions: { readProject: true, candidateUpdates: false, taskCoordination: true },
  createdAt: 1, updatedAt: 2, revokedAt: null,
};

function createHandlers(overrides = {}) {
  const calls = { list: [], revoke: [], confirm: [] };
  let currentRevision = revision;
  let currentClients = [currentClient];
  let nextHandle = 0;
  const handlers = createManagementRegistryHandlers({
    trustedWebContents,
    selectRegistry: async () => ({ canceled: false, filePaths: [registryPath] }),
    listMcpClientsWithRevision: async (...args) => {
      calls.list.push(args);
      return { clients: currentClients, revision: currentRevision };
    },
    revokeMcpClient: async (...args) => {
      calls.revoke.push(args);
      return { ...currentClient, revokedAt: 10 };
    },
    confirmRevoke: async (...args) => { calls.confirm.push(args); return true; },
    createClientHandle: () => `h${String(++nextHandle).padStart(42, '0')}`,
    ...overrides,
  });
  return {
    ...handlers,
    calls,
    setRevision(value) { currentRevision = value; },
    setClients(value) { currentClients = value; },
  };
}

async function listOneClient(handlers, projectId = 'project:one') {
  const result = await handlers.listProjectClients(event, projectId);
  assert.equal(result.status, 'selected');
  assert.equal(result.clients.length, 1);
  return result.clients[0];
}

test('lists only the selected project with masked IDs and single-use opaque handles', async () => {
  const handlers = createHandlers();
  handlers.setClients([currentClient, { ...currentClient, id: 'other', projectId: 'project:two' }]);
  const result = await handlers.listProjectClients(event, 'project:one');
  assert.deepEqual(handlers.calls.list, [[registryPath, 'project:one']]);
  assert.equal(result.clients.length, 1);
  assert.equal(result.clients[0].maskedId, 'co••••ex');
  assert.match(result.clients[0].clientHandle, /^[A-Za-z0-9_-]{43}$/);
  const serialized = JSON.stringify(result);
  for (const secret of ['codex', 'private-token-hash', registryPath, revision, 'localPath']) {
    assert.equal(serialized.includes(secret), false, secret);
  }
});

test('rejects unauthorized and malformed requests before opening the picker or showing confirmation', async () => {
  let pickerCalls = 0;
  let confirmations = 0;
  const handlers = createHandlers({
    selectRegistry: async () => { pickerCalls += 1; return { canceled: true, filePaths: [] }; },
    confirmRevoke: async () => { confirmations += 1; return false; },
  });
  for (const [requestEvent, ...args] of [
    [{ sender: {}, senderFrame: mainFrame }, 'project:one'],
    [{ sender: trustedWebContents, senderFrame: { url: APP_URL } }, 'project:one'],
    [event, 'project:one', 'extra'],
    [event, 'project:one\n'],
    [event, { projectId: 'project:one' }],
  ]) await assert.rejects(handlers.listProjectClients(requestEvent, ...args), /Unauthorized management registry request/);
  for (const [requestEvent, ...args] of [
    [{ sender: {}, senderFrame: mainFrame }, 'project:one', 'h'.repeat(43)],
    [{ sender: trustedWebContents, senderFrame: { url: APP_URL } }, 'project:one', 'h'.repeat(43)],
    [event, 'project:one', 'h'.repeat(43), 'extra'],
    [event, 'project:one\n', 'h'.repeat(43)],
    [event, 'project:one', 'codex'],
  ]) await assert.rejects(handlers.revokeProjectClient(requestEvent, ...args), /Unauthorized management revoke request/);
  assert.equal(pickerCalls, 0);
  assert.equal(confirmations, 0);
});

test('refreshing a project list invalidates its prior handles', async () => {
  const handlers = createHandlers();
  const first = await listOneClient(handlers);
  await listOneClient(handlers);
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', first.clientHandle), /could not be revoked safely/);
  assert.equal(handlers.calls.confirm.length, 0);
});

test('expired handles fail closed without confirmation', async () => {
  let timestamp = 1000;
  const handlers = createHandlers({ now: () => timestamp });
  const client = await listOneClient(handlers);
  timestamp += CLIENT_HANDLE_TTL_MS;
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', client.clientHandle), /could not be revoked safely/);
  assert.equal(handlers.calls.confirm.length, 0);
  assert.equal(handlers.calls.revoke.length, 0);
});

test('project-mismatched handles are rejected and remain bound to their original project', async () => {
  const handlers = createHandlers();
  const client = await listOneClient(handlers);
  await assert.rejects(handlers.revokeProjectClient(event, 'project:two', client.clientHandle), /could not be revoked safely/);
  assert.equal(handlers.calls.confirm.length, 0);
  assert.deepEqual(await handlers.revokeProjectClient(event, 'project:one', client.clientHandle), { status: 'revoked', maskedId: 'co••••ex', revokedAt: 10 });
});

test('native confirmation cancellation returns a usable replacement handle without mutating the registry', async () => {
  const confirmations = [false, true];
  let confirmationCalls = 0;
  const handlers = createHandlers({ confirmRevoke: async () => { confirmationCalls += 1; return confirmations.shift(); } });
  const client = await listOneClient(handlers);
  const cancelled = await handlers.revokeProjectClient(event, 'project:one', client.clientHandle);
  assert.equal(cancelled.status, 'cancelled');
  assert.match(cancelled.clientHandle, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(handlers.calls.list.length, 1);
  assert.equal(handlers.calls.revoke.length, 0);
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', client.clientHandle), /could not be revoked safely/);

  const retried = await handlers.revokeProjectClient(event, 'project:one', cancelled.clientHandle);
  assert.deepEqual(retried, { status: 'revoked', maskedId: 'co••••ex', revokedAt: 10 });
  assert.equal(confirmationCalls, 2);
  assert.equal(handlers.calls.list.length, 2);
  assert.equal(handlers.calls.revoke.length, 1);
});

test('successful revoke confirms the masked ID, checks full revision and returns only sanitized status', async () => {
  const handlers = createHandlers();
  const client = await listOneClient(handlers);
  const result = await handlers.revokeProjectClient(event, 'project:one', client.clientHandle);
  assert.deepEqual(handlers.calls.confirm, [['co••••ex']]);
  assert.deepEqual(handlers.calls.list, [[registryPath, 'project:one'], [registryPath, 'project:one']]);
  assert.deepEqual(handlers.calls.revoke, [[registryPath, 'codex', 'project:one', revision]]);
  assert.deepEqual(result, { status: 'revoked', maskedId: 'co••••ex', revokedAt: 10 });
  const serialized = JSON.stringify(result);
  for (const secret of ['codex', registryPath, revision, 'private-token-hash', 'updatedAt']) {
    assert.equal(serialized.includes(secret), false, secret);
  }
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', client.clientHandle), /could not be revoked safely/);
  assert.equal(handlers.calls.revoke.length, 1);
});

test('revision changes or inactive records prevent the core mutation', async (t) => {
  await t.test('changed registry revision', async () => {
    const handlers = createHandlers();
    const client = await listOneClient(handlers);
    handlers.setRevision('b'.repeat(64));
    await assert.rejects(handlers.revokeProjectClient(event, 'project:one', client.clientHandle), /could not be revoked safely/);
    assert.equal(handlers.calls.revoke.length, 0);
  });
  await t.test('already revoked client', async () => {
    const handlers = createHandlers();
    const client = await listOneClient(handlers);
    handlers.setClients([{ ...currentClient, revokedAt: 9 }]);
    await assert.rejects(handlers.revokeProjectClient(event, 'project:one', client.clientHandle), /could not be revoked safely/);
    assert.equal(handlers.calls.revoke.length, 0);
  });
});
