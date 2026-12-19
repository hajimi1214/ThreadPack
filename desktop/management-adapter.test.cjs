const test = require('node:test');
const assert = require('node:assert/strict');
const { createManagementHandlers } = require('./management-adapter.cjs');

test('desktop client management keeps raw IDs and tokens in the main process', async () => {
  const frame = { url: 'threadpack://app/index.html' };
  const webContents = { mainFrame: frame };
  const event = { sender: webContents, senderFrame: frame };
  const registryPath = 'C:\\Users\\fixture\\private-registry.json';
  let revision = 'a'.repeat(64);
  let clients = [];
  let counter = 0;
  const deliveredTokens = [];
  const confirmations = [];
  const snapshots = async (_registryPath, projectId) => ({
    clients: clients.filter(client => client.projectId === projectId).map(({ tokenHash: _hash, ...client }) => client),
    revision,
  });
  const bump = () => { revision = `${(counter++).toString(16).padStart(2, '0')}${'b'.repeat(62)}`; };
  const handlers = createManagementHandlers({
    webContents,
    selectRegistry: async () => ({ canceled: false, filePaths: [registryPath] }),
    readClients: snapshots,
    issueClient: async options => {
      if (options.expectedRevision !== revision) throw new Error('stale');
      const now = Date.now();
      const client = { id: options.id, projectId: options.projectId, tokenHash: 'd'.repeat(64),
        permissions: { readProject: true, candidateUpdates: options.allowCandidateUpdates,
          taskCoordination: options.allowTaskCoordination }, createdAt: now, updatedAt: now, revokedAt: null };
      clients.push(client);
      bump();
      return { client: { ...client, tokenHash: undefined }, token: 'T'.repeat(43) };
    },
    rotateClient: async (_registryPath, id, projectId, expectedRevision) => {
      assert.equal(expectedRevision, revision);
      const client = clients.find(item => item.id === id && item.projectId === projectId);
      client.updatedAt = Date.now();
      client.tokenHash = 'e'.repeat(64);
      bump();
      const { tokenHash: _hash, ...publicClient } = client;
      return { client: publicClient, token: 'R'.repeat(43) };
    },
    updatePermissions: async options => {
      assert.equal(options.expectedRevision, revision);
      const client = clients.find(item => item.id === options.id && item.projectId === options.projectId);
      client.permissions = { readProject: true, candidateUpdates: options.candidateUpdates,
        taskCoordination: options.taskCoordination };
      client.updatedAt = Date.now();
      bump();
      const { tokenHash: _hash, ...publicClient } = client;
      return publicClient;
    },
    revokeClient: async (_registryPath, id, projectId, expectedRevision) => {
      assert.equal(expectedRevision, revision);
      const client = clients.find(item => item.id === id && item.projectId === projectId);
      client.revokedAt = Date.now();
      client.updatedAt = client.revokedAt;
      bump();
      return { ...client };
    },
    confirm: async request => { confirmations.push(request); return true; },
    deliverSecret: async token => { deliveredTokens.push(token); },
    nativeSecretDeliveryAvailable: true,
    createClientHandle: () => `h${String(counter++).padStart(42, '0')}`,
  });

  const initial = await handlers.listProjectClients(event, 'project:one');
  assert.equal(initial.status, 'selected');
  assert.equal(initial.registryHandle.length, 43);
  assert.equal(JSON.stringify(initial).includes(registryPath), false);
  assert.deepEqual(initial.clients, []);

  const issued = await handlers.issueProjectClient(event, 'project:one', initial.registryHandle, 'codex', true, false);
  assert.equal(issued.status, 'issued');
  assert.equal(typeof issued.registryHandle, 'string');
  assert.equal(issued.client.maskedId, 'co••••ex');
  assert.equal(issued.client.permissions.candidateUpdates, true);
  assert.equal(issued.client.permissions.taskCoordination, false);
  assert.equal(JSON.stringify(issued).includes('codex'), false);
  assert.equal(JSON.stringify(issued).includes(registryPath), false);
  assert.equal(JSON.stringify(issued).includes('T'.repeat(43)), false);
  assert.deepEqual(deliveredTokens, ['T'.repeat(43)]);

  const rotated = await handlers.rotateProjectClient(event, 'project:one', issued.client.clientHandle);
  assert.equal(rotated.status, 'rotated');
  assert.deepEqual(deliveredTokens, ['T'.repeat(43), 'R'.repeat(43)]);
  assert.equal(JSON.stringify(rotated).includes('R'.repeat(43)), false);

  const updated = await handlers.updateProjectClientPermissions(event, 'project:one', rotated.client.clientHandle, false, true);
  assert.equal(updated.status, 'updated');
  assert.equal(updated.client.permissions.candidateUpdates, false);
  assert.equal(updated.client.permissions.taskCoordination, true);

  const revoked = await handlers.revokeProjectClient(event, 'project:one', updated.client.clientHandle);
  assert.equal(revoked.status, 'revoked');
  assert.equal(revoked.maskedId, 'co••••ex');
  assert.equal(JSON.stringify(revoked).includes(registryPath), false);
  assert.equal(confirmations.length, 4);
  assert.deepEqual(confirmations.map(item => item.action), ['issue', 'rotate', 'permissions', 'revoke']);
  assert.equal(confirmations[0].projectId, 'project:one');
  assert.equal(confirmations[0].registryName, 'private-registry.json');

  const capability = handlers.getManagementCapability(event);
  assert.deepEqual(capability, { status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false });
});

test('desktop client management consumes a handle when a different project is selected', async () => {
  const frame = { url: 'threadpack://app/index.html' };
  const webContents = { mainFrame: frame };
  const event = { sender: webContents, senderFrame: frame };
  const now = Date.now();
  const client = { id: 'workbuddy', projectId: 'project:one', permissions: { readProject: true,
    candidateUpdates: false, taskCoordination: false }, createdAt: now, updatedAt: now, revokedAt: null };
  const handlers = createManagementHandlers({
    webContents,
    selectRegistry: async () => ({ canceled: false, filePaths: ['C:\\fixture\\registry.json'] }),
    readClients: async (_path, projectId) => ({ clients: projectId === 'project:one' ? [client] : [], revision: 'f'.repeat(64) }),
    revokeClient: async () => ({ ...client, revokedAt: Date.now() }),
    confirm: async () => true,
    createClientHandle: () => 'x'.repeat(43),
  });
  const listed = await handlers.listProjectClients(event, 'project:one');
  const rowHandle = listed.clients[0].clientHandle;
  await assert.rejects(handlers.revokeProjectClient(event, 'project:two', rowHandle), /could not be completed safely/);
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', rowHandle), /could not be completed safely/);
});

test('an unchanged client handle stays current after another client changes the registry', async () => {
  const frame = { url: 'threadpack://app/index.html' };
  const webContents = { mainFrame: frame };
  const event = { sender: webContents, senderFrame: frame };
  let revision = 'a'.repeat(64);
  let clock = Date.now();
  const clients = ['codex', 'workbuddy'].map(id => ({ id, projectId: 'project:one',
    permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
    createdAt: clock, updatedAt: clock, revokedAt: null }));
  let mutation = 0;
  const bump = () => { revision = String(++mutation).padStart(2, '0') + 'b'.repeat(62); };
  const snapshot = async (_registryPath, projectId) => ({
    clients: clients.filter(client => client.projectId === projectId).map(client => ({ ...client,
      permissions: { ...client.permissions } })), revision,
  });
  const handlers = createManagementHandlers({
    webContents,
    selectRegistry: async () => ({ canceled: false, filePaths: ['C:/fixture/registry.json'] }),
    readClients: snapshot,
    updatePermissions: async options => {
      assert.equal(options.expectedRevision, revision);
      const client = clients.find(candidate => candidate.id === options.id);
      client.permissions = { readProject: true, candidateUpdates: options.candidateUpdates,
        taskCoordination: options.taskCoordination };
      client.updatedAt = ++clock;
      bump();
      return { ...client };
    },
    revokeClient: async (_registryPath, id, _projectId, expectedRevision) => {
      assert.equal(expectedRevision, revision);
      const client = clients.find(candidate => candidate.id === id);
      client.revokedAt = ++clock;
      client.updatedAt = client.revokedAt;
      bump();
      return { ...client };
    },
    confirm: async () => true,
  });

  const listed = await handlers.listProjectClients(event, 'project:one');
  const codex = listed.clients.find(client => client.maskedId === 'co••••ex');
  const workbuddy = listed.clients.find(client => client.maskedId === 'wo••••dy');
  const updated = await handlers.updateProjectClientPermissions(event, 'project:one', codex.clientHandle, true, false);
  assert.equal(updated.status, 'updated');
  const revoked = await handlers.revokeProjectClient(event, 'project:one', workbuddy.clientHandle);
  assert.equal(revoked.status, 'revoked');
});

test('concurrent registry selections keep issuance bound to the selected registry handle', async () => {
  const frame = { url: 'threadpack://app/index.html' };
  const webContents = { mainFrame: frame };
  const event = { sender: webContents, senderFrame: frame };
  const revisions = new Map([['C:/fixture/first.json', 'a'.repeat(64)], ['C:/fixture/second.json', 'b'.repeat(64)]]);
  const clients = new Map([['C:/fixture/first.json', []], ['C:/fixture/second.json', []]]);
  let selectionCount = 0;
  let issuedPath = '';
  const handlers = createManagementHandlers({
    webContents,
    selectRegistry: async () => ({ canceled: false, filePaths: [selectionCount++ === 0 ? 'C:/fixture/first.json' : 'C:/fixture/second.json'] }),
    readClients: async (registryPath, projectId) => ({
      clients: clients.get(registryPath).filter(client => client.projectId === projectId), revision: revisions.get(registryPath),
    }),
    issueClient: async options => {
      issuedPath = options.registryPath;
      const client = { id: options.id, projectId: options.projectId, permissions: { readProject: true,
        candidateUpdates: options.allowCandidateUpdates, taskCoordination: options.allowTaskCoordination },
        createdAt: 10, updatedAt: 10, revokedAt: null };
      clients.get(options.registryPath).push(client);
      revisions.set(options.registryPath, 'c'.repeat(64));
      return { client, token: 'T'.repeat(43) };
    },
    rotateClient: async () => ({ token: 'R'.repeat(43), client: {} }),
    revokeClient: async () => ({}),
    confirm: async () => true,
    deliverSecret: async () => {},
    nativeSecretDeliveryAvailable: true,
  });

  const first = await handlers.listProjectClients(event, 'project:one');
  const second = await handlers.listProjectClients(event, 'project:one');
  assert.notEqual(first.registryHandle, second.registryHandle);
  const issued = await handlers.issueProjectClient(event, 'project:one', first.registryHandle, 'codex', false, false);
  assert.equal(issued.status, 'issued');
  assert.equal(issuedPath, 'C:/fixture/first.json');
});
