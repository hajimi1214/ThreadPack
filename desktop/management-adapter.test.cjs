const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { APP_URL } = require('./security.cjs');
const {
  createManagementRegistryHandler,
  createProjectClientListOperation,
} = require('./management-adapter.cjs');

test('binds registry access to the selected path and exact project', async () => {
  const calls = [];
  const registryPath = path.resolve('registry.json');
  const summaries = [{
    id: 'codex',
    projectId: 'project:one',
    tokenHash: 'must-not-be-returned',
    permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
    createdAt: 1,
    updatedAt: 1,
    revokedAt: null,
  }];
  const adapter = createProjectClientListOperation({
    listMcpClients: async (...args) => {
      calls.push(args);
      return summaries;
    },
    registryPath,
    projectId: 'project:one',
  });

  assert.equal(Object.isFrozen(adapter), true);
  const clients = await adapter.listProjectClients();
  assert.deepEqual(calls, [[registryPath, 'project:one']]);
  assert.deepEqual(clients, [{
    maskedId: 'co••••ex',
    projectId: 'project:one',
    permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
    createdAt: 1,
    updatedAt: 1,
    revokedAt: null,
  }]);
  assert.equal(JSON.stringify(clients).includes('must-not-be-returned'), false);
});

test('requires an explicit trusted lister, absolute selected path and project ID', () => {
  const listMcpClients = async () => [];

  for (const input of [
    { registryPath: 'registry.json', projectId: 'project:one' },
    { listMcpClients, registryPath: '', projectId: 'project:one' },
    { listMcpClients, registryPath: path.resolve('registry.json'), projectId: '' },
    { listMcpClients, registryPath: path.resolve('registry.json'), projectId: 'project:one\n' },
  ]) assert.throws(() => createProjectClientListOperation(input), TypeError);
});

test('rejects unauthorized IPC before opening the file picker', async () => {
  const mainFrame = { url: APP_URL };
  const trustedWebContents = { mainFrame };
  let pickerCalls = 0;
  const handler = createManagementRegistryHandler({
    trustedWebContents,
    selectRegistry: async () => { pickerCalls += 1; return { canceled: true, filePaths: [] }; },
    listMcpClients: async () => [],
  });

  const rejectedRequests = [
    [{ sender: {}, senderFrame: mainFrame }, 'project:one'],
    [{ sender: trustedWebContents, senderFrame: { url: APP_URL } }, 'project:one'],
    [{ sender: trustedWebContents, senderFrame: mainFrame }, 'project:one', 'extra'],
    [{ sender: trustedWebContents, senderFrame: mainFrame }, 'project:one\n'],
    [{ sender: trustedWebContents, senderFrame: mainFrame }, { projectId: 'project:one' }],
  ];

  for (const [event, ...args] of rejectedRequests) {
    await assert.rejects(handler(event, ...args), /Unauthorized management registry request/);
  }
  assert.equal(pickerCalls, 0);
});

test('returns cancellation without reading a registry', async () => {
  const mainFrame = { url: APP_URL };
  const trustedWebContents = { mainFrame };
  let listCalls = 0;
  const handler = createManagementRegistryHandler({
    trustedWebContents,
    selectRegistry: async () => ({ canceled: true, filePaths: [] }),
    listMcpClients: async () => { listCalls += 1; return []; },
  });

  assert.deepEqual(await handler({ sender: trustedWebContents, senderFrame: mainFrame }, 'project:one'), {
    status: 'cancelled',
    clients: [],
  });
  assert.equal(listCalls, 0);
});

test('returns only selected-project client summaries and never exposes the registry path', async () => {
  const mainFrame = { url: APP_URL };
  const trustedWebContents = { mainFrame };
  const registryPath = path.resolve('private', 'registry.json');
  const calls = [];
  const handler = createManagementRegistryHandler({
    trustedWebContents,
    selectRegistry: async () => ({ canceled: false, filePaths: [registryPath] }),
    listMcpClients: async (...args) => {
      calls.push(args);
      return [
        {
          id: 'codex', projectId: 'project:one', tokenHash: 'hidden-hash', localPath: registryPath,
          permissions: { readProject: true, candidateUpdates: false, taskCoordination: true },
          createdAt: 1, updatedAt: 2, revokedAt: null,
        },
        {
          id: 'other', projectId: 'project:two', tokenHash: 'other-project-hash',
          permissions: { readProject: true, candidateUpdates: true, taskCoordination: true },
          createdAt: 1, updatedAt: 1, revokedAt: null,
        },
      ];
    },
  });

  const result = await handler({ sender: trustedWebContents, senderFrame: mainFrame }, 'project:one');
  assert.deepEqual(calls, [[registryPath, 'project:one']]);
  assert.deepEqual(result, {
    status: 'selected',
    clients: [{
      maskedId: 'co••••ex', projectId: 'project:one',
      permissions: { readProject: true, candidateUpdates: false, taskCoordination: true },
      createdAt: 1, updatedAt: 2, revokedAt: null,
    }],
  });
  assert.equal(JSON.stringify(result).includes(registryPath), false);
  assert.equal(JSON.stringify(result).includes('hidden-hash'), false);
  assert.equal(JSON.stringify(result).includes('codex'), false);
  assert.equal(JSON.stringify(result).includes('other-project-hash'), false);
});
