const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { APP_URL } = require('./security.cjs');
const {
  ACTION_INTENT_TTL_MS,
  CLIENT_HANDLE_TTL_MS,
  createManagementRegistryHandlers,
} = require('./management-adapter.cjs');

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
const issuedToken = 'I'.repeat(43);
const rotatedToken = 'R'.repeat(43);

function createHandlers(overrides = {}) {
  const calls = { list: [], revoke: [], confirmRevoke: [], confirmAction: [], issue: [], rotate: [], updatePermissions: [], deliver: [] };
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
    issueMcpClient: async (options) => {
      calls.issue.push(options);
      if (options.expectedRevision !== currentRevision) throw new Error('stale');
      const client = {
        id: options.id,
        projectId: options.projectId,
        permissions: {
          readProject: true,
          candidateUpdates: options.allowCandidateUpdates,
          taskCoordination: options.allowTaskCoordination,
        },
        createdAt: 10,
        updatedAt: 10,
        revokedAt: null,
      };
      currentClients = [...currentClients, client];
      currentRevision = 'b'.repeat(64);
      return { client, token: issuedToken };
    },
    rotateMcpClientToken: async (...args) => {
      calls.rotate.push(args);
      const [filePath, id, projectId, expectedRevision] = args;
      if (expectedRevision !== currentRevision) throw new Error('stale');
      const index = currentClients.findIndex((client) => client.id === id && client.projectId === projectId);
      if (index < 0 || filePath !== registryPath) throw new Error('missing');
      const client = { ...currentClients[index], updatedAt: currentClients[index].updatedAt + 1 };
      currentClients = currentClients.map((entry, clientIndex) => clientIndex === index ? client : entry);
      currentRevision = 'c'.repeat(64);
      return { client, token: rotatedToken };
    },
    updateMcpClientPermissions: async (options) => {
      calls.updatePermissions.push(options);
      if (options.expectedRevision !== currentRevision) throw new Error('stale');
      const index = currentClients.findIndex((client) => client.id === options.id && client.projectId === options.projectId);
      if (index < 0 || options.registryPath !== registryPath) throw new Error('missing');
      const client = {
        ...currentClients[index],
        permissions: { readProject: true, candidateUpdates: options.candidateUpdates, taskCoordination: options.taskCoordination },
        updatedAt: currentClients[index].updatedAt + 1,
      };
      currentClients = currentClients.map((entry, clientIndex) => clientIndex === index ? client : entry);
      currentRevision = 'd'.repeat(64);
      return client;
    },
    confirmRevoke: async (...args) => { calls.confirmRevoke.push(args); return true; },
    confirmCredentialAction: async (...args) => { calls.confirmAction.push(args); return true; },
    deliverSecret: async (...args) => { calls.deliver.push(args); },
    nativeSecretDeliveryAvailable: true,
    createClientHandle: () => `h${String(++nextHandle).padStart(42, '0')}`,
    ...overrides,
  });
  return {
    ...handlers,
    calls,
    setRevision(value) { currentRevision = value; },
    setClients(value) { currentClients = value; },
    getClients() { return currentClients; },
    getRevision() { return currentRevision; },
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

test('rejects unauthorized and malformed requests before opening native UI or mutating the registry', async () => {
  let pickerCalls = 0;
  const handlers = createHandlers({
    selectRegistry: async () => { pickerCalls += 1; return { canceled: true, filePaths: [] }; },
  });
  for (const [requestEvent, ...args] of [
    [{ sender: {}, senderFrame: mainFrame }, 'project:one'],
    [{ sender: trustedWebContents, senderFrame: { url: APP_URL } }, 'project:one'],
    [event, 'project:one', 'extra'],
    [event, 'project:one\n'],
    [event, { projectId: 'project:one' }],
  ]) await assert.rejects(handlers.listProjectClients(requestEvent, ...args), /Unauthorized management registry request/);
  await assert.rejects(handlers.issueProjectClient(event, 'project:one', 'Upper', false, true), /Unauthorized management issue request/);
  await assert.rejects(handlers.issueProjectClient(event, 'project:one', 'new-client', false), /Unauthorized management issue request/);
  await assert.rejects(handlers.rotateProjectClient(event, 'project:one', 'codex'), /Unauthorized management rotate request/);
  assert.equal(pickerCalls, 0);
  assert.equal(handlers.calls.confirmAction.length, 0);
  assert.equal(handlers.calls.issue.length, 0);
  assert.equal(handlers.calls.rotate.length, 0);
});

test('refreshing a project list invalidates its prior handles', async () => {
  const handlers = createHandlers();
  const first = await listOneClient(handlers);
  await listOneClient(handlers);
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', first.clientHandle), /could not be revoked safely/);
  assert.equal(handlers.calls.confirmRevoke.length, 0);
});

test('expired handles fail closed without confirmation', async () => {
  let timestamp = 1000;
  const handlers = createHandlers({ now: () => timestamp });
  const client = await listOneClient(handlers);
  timestamp += CLIENT_HANDLE_TTL_MS;
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', client.clientHandle), /could not be revoked safely/);
  assert.equal(handlers.calls.confirmRevoke.length, 0);
  assert.equal(handlers.calls.revoke.length, 0);
});

test('switching projects expires prior row handles', async () => {
  const handlers = createHandlers();
  const client = await listOneClient(handlers);
  await assert.rejects(handlers.revokeProjectClient(event, 'project:two', client.clientHandle), /could not be revoked safely/);
  await assert.rejects(handlers.revokeProjectClient(event, 'project:one', client.clientHandle), /could not be revoked safely/);
  assert.equal(handlers.calls.confirmRevoke.length, 0);
});

test('native confirmation cancellation returns a usable replacement revoke handle without mutating the registry', async () => {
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

test('successful revoke confirms the masked ID, checks the full revision and returns sanitized status', async () => {
  const handlers = createHandlers();
  const client = await listOneClient(handlers);
  const result = await handlers.revokeProjectClient(event, 'project:one', client.clientHandle);
  assert.deepEqual(handlers.calls.confirmRevoke, [['co••••ex']]);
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

test('revision changes or inactive records prevent revoke mutation', async (t) => {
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

test('issue uses an explicit project, grants and snapshot revision; token appears only in native delivery', async () => {
  const handlers = createHandlers();
  await listOneClient(handlers);
  const result = await handlers.issueProjectClient(event, 'project:one', 'new-client', true, false);
  assert.equal(result.status, 'issued');
  assert.deepEqual(result.client.permissions, { readProject: true, candidateUpdates: true, taskCoordination: false });
  assert.equal(result.client.maskedId, 'ne••••nt');
  assert.match(result.client.clientHandle, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(handlers.calls.issue, [{
    registryPath,
    id: 'new-client',
    projectId: 'project:one',
    allowCandidateUpdates: true,
    allowTaskCoordination: false,
    expectedRevision: revision,
  }]);
  assert.deepEqual(handlers.calls.confirmAction, [[{
    operation: 'issue', maskedId: 'ne••••nt',
    permissions: { readProject: true, candidateUpdates: true, taskCoordination: false },
  }]]);
  assert.deepEqual(handlers.calls.deliver, [[issuedToken, { operation: 'issue', maskedId: 'ne••••nt' }]]);
  const serialized = JSON.stringify(result);
  for (const secret of [issuedToken, 'new-client', registryPath, revision, 'private-token-hash', 'tokenHash']) {
    assert.equal(serialized.includes(secret), false, secret);
  }
});

test('cancelled issue does not mutate and preserves existing row actions', async () => {
  const handlers = createHandlers({ confirmCredentialAction: async () => false });
  const original = await listOneClient(handlers);
  assert.deepEqual(await handlers.issueProjectClient(event, 'project:one', 'new-client', false, false), { status: 'cancelled' });
  assert.equal(handlers.calls.issue.length, 0);
  assert.equal(handlers.calls.deliver.length, 0);
  assert.equal(handlers.getRevision(), revision);
  assert.equal(handlers.getClients().length, 1);
  await handlers.revokeProjectClient(event, 'project:one', original.clientHandle);
  assert.equal(handlers.calls.revoke.length, 1);
});

test('cancelling a new registry selection prevents issue and rotation from using the previous registry', async () => {
  const selections = [
    { canceled: false, filePaths: [registryPath] },
    { canceled: true, filePaths: [] },
  ];
  const handlers = createHandlers({ selectRegistry: async () => selections.shift() });
  const original = await listOneClient(handlers);
  const clientsBeforeCancel = handlers.getClients();

  assert.deepEqual(await handlers.listProjectClients(event, 'project:one'), { status: 'cancelled', clients: [] });
  await assert.rejects(
    handlers.issueProjectClient(event, 'project:one', 'new-client', false, false),
    /could not be issued safely/,
  );
  await assert.rejects(
    handlers.rotateProjectClient(event, 'project:one', original.clientHandle),
    /could not be rotated safely/,
  );

  assert.equal(handlers.calls.issue.length, 0);
  assert.equal(handlers.calls.rotate.length, 0);
  assert.deepEqual(handlers.getClients(), clientsBeforeCancel);
});

test('rotate uses the row handle and locked revision, preserves grants and returns a fresh handle', async () => {
  const handlers = createHandlers();
  const original = await listOneClient(handlers);
  const result = await handlers.rotateProjectClient(event, 'project:one', original.clientHandle);
  assert.equal(result.status, 'rotated');
  assert.deepEqual(handlers.calls.rotate, [[registryPath, 'codex', 'project:one', revision]]);
  assert.deepEqual(result.client.permissions, currentClient.permissions);
  assert.equal(result.client.updatedAt, 3);
  assert.match(result.client.clientHandle, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(handlers.calls.confirmAction, [[{
    operation: 'rotate', maskedId: 'co••••ex', permissions: currentClient.permissions,
  }]]);
  assert.deepEqual(handlers.calls.deliver, [[rotatedToken, { operation: 'rotate', maskedId: 'co••••ex' }]]);
  for (const secret of [rotatedToken, 'codex', registryPath, revision, 'tokenHash']) {
    assert.equal(JSON.stringify(result).includes(secret), false, secret);
  }
  await assert.rejects(handlers.rotateProjectClient(event, 'project:one', original.clientHandle), /could not be rotated safely/);
});

test('cancelled rotation returns a replacement row handle without changing the registry', async () => {
  const confirmations = [false, true];
  const handlers = createHandlers({ confirmCredentialAction: async () => confirmations.shift() });
  const original = await listOneClient(handlers);
  const cancelled = await handlers.rotateProjectClient(event, 'project:one', original.clientHandle);
  assert.equal(cancelled.status, 'cancelled');
  assert.match(cancelled.clientHandle, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(handlers.getRevision(), revision);
  assert.equal(handlers.calls.rotate.length, 0);
  await assert.rejects(handlers.rotateProjectClient(event, 'project:one', original.clientHandle), /could not be rotated safely/);
  const result = await handlers.rotateProjectClient(event, 'project:one', cancelled.clientHandle);
  assert.equal(result.status, 'rotated');
  assert.equal(handlers.calls.rotate.length, 1);
});

test('permission update confirms masked identity and target grants, checks the locked revision, and invalidates old handles', async () => {
  const handlers = createHandlers();
  handlers.setClients([currentClient, { ...currentClient, id: 'other-client', permissions: { ...currentClient.permissions } }]);
  const listed = await handlers.listProjectClients(event, 'project:one');
  const result = await handlers.updateProjectClientPermissions(event, 'project:one', listed.clients[0].clientHandle, false, false);

  assert.equal(result.status, 'updated');
  assert.deepEqual(handlers.calls.confirmAction, [[{
    operation: 'permissions', maskedId: 'co••••ex',
    permissions: { readProject: true, candidateUpdates: false, taskCoordination: false },
  }]]);
  assert.deepEqual(handlers.calls.updatePermissions, [{
    registryPath, id: 'codex', projectId: 'project:one', candidateUpdates: false, taskCoordination: false,
    expectedRevision: revision,
  }]);
  assert.deepEqual(result.client.permissions, { readProject: true, candidateUpdates: false, taskCoordination: false });
  assert.equal(result.client.updatedAt, 3);
  assert.match(result.client.clientHandle, /^[A-Za-z0-9_-]{43}$/);
  for (const secret of ['codex', 'other-client', registryPath, revision, 'private-token-hash', 'tokenHash']) {
    assert.equal(JSON.stringify(result).includes(secret), false, secret);
  }
  await assert.rejects(
    handlers.rotateProjectClient(event, 'project:one', listed.clients[1].clientHandle),
    /could not be rotated safely/,
  );
  assert.equal(handlers.calls.rotate.length, 0);
});

test('cancelled permission update returns a fresh handle and does not mutate until confirmed', async () => {
  const confirmations = [false, true];
  const handlers = createHandlers({ confirmCredentialAction: async () => confirmations.shift() });
  const original = await listOneClient(handlers);
  const cancelled = await handlers.updateProjectClientPermissions(event, 'project:one', original.clientHandle, true, false);
  assert.equal(cancelled.status, 'cancelled');
  assert.match(cancelled.clientHandle, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(handlers.calls.updatePermissions.length, 0);
  assert.equal(handlers.getRevision(), revision);
  await assert.rejects(
    handlers.updateProjectClientPermissions(event, 'project:one', original.clientHandle, true, false),
    /could not be updated safely/,
  );
  const updated = await handlers.updateProjectClientPermissions(event, 'project:one', cancelled.clientHandle, true, false);
  assert.equal(updated.status, 'updated');
  assert.equal(handlers.calls.updatePermissions.length, 1);
});

test('permission update rejects stale registry snapshots before opening confirmation', async (t) => {
  await t.test('revision changed', async () => {
    const handlers = createHandlers();
    const client = await listOneClient(handlers);
    handlers.setRevision('b'.repeat(64));
    await assert.rejects(
      handlers.updateProjectClientPermissions(event, 'project:one', client.clientHandle, true, false),
      /could not be updated safely/,
    );
    assert.equal(handlers.calls.confirmAction.length, 0);
    assert.equal(handlers.calls.updatePermissions.length, 0);
  });
  await t.test('client grants changed', async () => {
    const handlers = createHandlers();
    const client = await listOneClient(handlers);
    handlers.setClients([{ ...currentClient, permissions: { readProject: true, candidateUpdates: true, taskCoordination: true } }]);
    await assert.rejects(
      handlers.updateProjectClientPermissions(event, 'project:one', client.clientHandle, false, false),
      /could not be updated safely/,
    );
    assert.equal(handlers.calls.confirmAction.length, 0);
    assert.equal(handlers.calls.updatePermissions.length, 0);
  });
});

test('permission update re-reads the snapshot after confirmation and rejects concurrent changes', async () => {
  let handlers;
  let confirmations = 0;
  handlers = createHandlers({
    confirmCredentialAction: async () => { confirmations += 1; handlers.setRevision('b'.repeat(64)); return true; },
  });
  const client = await listOneClient(handlers);
  await assert.rejects(
    handlers.updateProjectClientPermissions(event, 'project:one', client.clientHandle, true, false),
    /could not be updated safely/,
  );
  assert.equal(confirmations, 1);
  assert.equal(handlers.calls.updatePermissions.length, 0);
});

test('permission update aborts when the selected registry changes while native confirmation is open', async () => {
  let handlers;
  handlers = createHandlers({
    confirmCredentialAction: async () => { await handlers.listProjectClients(event, 'project:one'); return true; },
  });
  const client = await listOneClient(handlers);
  await assert.rejects(
    handlers.updateProjectClientPermissions(event, 'project:one', client.clientHandle, true, false),
    /could not be updated safely/,
  );
  assert.equal(handlers.calls.updatePermissions.length, 0);
});

test('permission update does not return a renewed handle when the registry changes before cancellation completes', async () => {
  let handlers;
  handlers = createHandlers({
    confirmCredentialAction: async () => { handlers.setRevision('b'.repeat(64)); return false; },
  });
  const client = await listOneClient(handlers);
  await assert.rejects(
    handlers.updateProjectClientPermissions(event, 'project:one', client.clientHandle, true, false),
    /could not be updated safely/,
  );
  assert.equal(handlers.calls.updatePermissions.length, 0);
});

test('permission update returns OUTCOME_UNKNOWN when post-write verification cannot establish the saved grants', async () => {
  const handlers = createHandlers({
    updateMcpClientPermissions: async () => ({
      ...currentClient,
      permissions: { readProject: true, candidateUpdates: true, taskCoordination: false },
      updatedAt: currentClient.updatedAt + 1,
    }),
  });
  const client = await listOneClient(handlers);
  const result = await handlers.updateProjectClientPermissions(event, 'project:one', client.clientHandle, false, false);
  assert.deepEqual(result, { status: 'OUTCOME_UNKNOWN' });
  await assert.rejects(
    handlers.updateProjectClientPermissions(event, 'project:one', client.clientHandle, false, false),
    /could not be updated safely/,
  );
});

test('issue and rotation intents expire after 60 seconds while confirmation is open', async () => {
  for (const operation of ['issue', 'rotate']) {
    let timestamp = 1000;
    const handlers = createHandlers({
      now: () => timestamp,
      confirmCredentialAction: async () => { timestamp += ACTION_INTENT_TTL_MS; return true; },
    });
    const row = await listOneClient(handlers);
    if (operation === 'issue') {
      await assert.rejects(handlers.issueProjectClient(event, 'project:one', 'new-client', false, false), /could not be issued safely/);
      assert.equal(handlers.calls.issue.length, 0);
    } else {
      await assert.rejects(handlers.rotateProjectClient(event, 'project:one', row.clientHandle), /could not be rotated safely/);
      assert.equal(handlers.calls.rotate.length, 0);
    }
    assert.equal(handlers.calls.deliver.length, 0);
  }
});

test('locked revision mismatch after confirmation prevents issue or rotation', async (t) => {
  await t.test('issue', async () => {
    const handlers = createHandlers({
      confirmCredentialAction: async () => { handlers.setRevision('b'.repeat(64)); return true; },
    });
    await listOneClient(handlers);
    await assert.rejects(handlers.issueProjectClient(event, 'project:one', 'new-client', false, false), /could not be issued safely/);
    assert.equal(handlers.calls.deliver.length, 0);
    assert.equal(handlers.getClients().length, 1);
  });
  await t.test('rotate', async () => {
    const handlers = createHandlers({
      confirmCredentialAction: async () => { handlers.setRevision('b'.repeat(64)); return true; },
    });
    const row = await listOneClient(handlers);
    await assert.rejects(handlers.rotateProjectClient(event, 'project:one', row.clientHandle), /could not be rotated safely/);
    assert.equal(handlers.calls.deliver.length, 0);
    assert.equal(handlers.getClients()[0].updatedAt, currentClient.updatedAt);
  });
});

test('failed native token reveal returns fixed OUTCOME_UNKNOWN and never retries the mutation', async () => {
  const handlers = createHandlers({ deliverSecret: async () => { throw new Error(`reveal failed ${issuedToken}`); } });
  await listOneClient(handlers);
  const result = await handlers.issueProjectClient(event, 'project:one', 'new-client', false, false);
  assert.deepEqual(result, { status: 'OUTCOME_UNKNOWN' });
  assert.equal(JSON.stringify(result).includes(issuedToken), false);
  assert.equal(handlers.calls.issue.length, 1);
  assert.equal(handlers.getClients().length, 2);
});

test('failed native rotation reveal returns fixed OUTCOME_UNKNOWN and consumes stale handles', async () => {
  const handlers = createHandlers({ deliverSecret: async () => { throw new Error(`reveal failed ${rotatedToken}`); } });
  const original = await listOneClient(handlers);
  const result = await handlers.rotateProjectClient(event, 'project:one', original.clientHandle);

  assert.deepEqual(result, { status: 'OUTCOME_UNKNOWN' });
  assert.equal(JSON.stringify(result).includes(rotatedToken), false);
  assert.equal(handlers.calls.rotate.length, 1);
  assert.equal(handlers.getClients()[0].updatedAt, currentClient.updatedAt + 1);
  await assert.rejects(
    handlers.rotateProjectClient(event, 'project:one', original.clientHandle),
    /could not be rotated safely/,
  );
  assert.equal(handlers.calls.rotate.length, 1);
});

test('issue and rotation remain unavailable when native delivery capability is false', async () => {
  const handlers = createHandlers({ nativeSecretDeliveryAvailable: false });
  await listOneClient(handlers);
  assert.equal(handlers.nativeSecretDeliveryAvailable, false);
  await assert.rejects(handlers.issueProjectClient(event, 'project:one', 'new-client', false, false), /Native secret delivery is unavailable/);
  const row = (await handlers.listProjectClients(event, 'project:one')).clients[0];
  await assert.rejects(handlers.rotateProjectClient(event, 'project:one', row.clientHandle), /Native secret delivery is unavailable/);
  assert.equal(handlers.calls.issue.length, 0);
  assert.equal(handlers.calls.rotate.length, 0);
});
