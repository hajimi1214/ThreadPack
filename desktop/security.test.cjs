const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  MANAGEMENT_REGISTRY_CHANNEL,
  MANAGEMENT_REVOKE_CLIENT_CHANNEL,
  assertTrustedManagementRegistryRequest,
  assertTrustedProjectClientRevokeRequest,
  contentSecurityPolicy,
  createManagementCapabilityHandler,
  isExactProjectId,
  isAllowedAppUrl,
  unavailableManagementCapability,
} = require('./security.cjs');

test('only the exact packaged application URL is allowed', () => {
  assert.equal(isAllowedAppUrl(APP_URL), true);
  for (const url of [
    'http://127.0.0.1:4317/',
    'file:///C:/threadpack/index.html',
    'threadpack://attacker/index.html',
    'threadpack://app/other.html',
    'threadpack://app/index.html?debug=1',
    'threadpack://app/index.html#section',
    'threadpack://user@app/index.html',
    'not a URL',
  ]) assert.equal(isAllowedAppUrl(url), false, url);
});

test('CSP hashes packaged inline scripts without enabling inline script execution', () => {
  const html = '<script type="application/ld+json">{"name":"x"}</script><script type="module">trusted()</script>';
  const expectedHash = crypto.createHash('sha256').update('trusted()', 'utf8').digest('base64');
  const policy = contentSecurityPolicy(html);
  assert.ok(policy.includes(`'sha256-${expectedHash}'`));
  assert.match(policy, /script-src[^;]*'self'/);
  assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/);
});

test('credential lifecycle capability stays unavailable until its flows exist', () => {
  assert.deepEqual(unavailableManagementCapability(), {
    status: 'unavailable',
    reason: 'credential-lifecycle-not-implemented',
  });
});

test('management capability accepts only the trusted application main frame without arguments', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const handle = createManagementCapabilityHandler(webContents);
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };

  assert.equal(MANAGEMENT_CAPABILITY_CHANNEL, 'threadpack:management:get-capability');
  const capability = handle(trustedEvent);
  assert.deepEqual(capability, unavailableManagementCapability());
  assert.equal(Object.isFrozen(capability), true);

  const rejectedEvents = [
    { sender: {}, senderFrame: mainFrame },
    { sender: webContents, senderFrame: { url: APP_URL } },
    { sender: webContents, senderFrame: null },
  ];

  for (const event of rejectedEvents) {
    assert.throws(() => handle(event), /Unauthorized management capability request/);
  }
  assert.throws(() => handle(trustedEvent, undefined), /Unauthorized management capability request/);

  const wrongUrlMainFrame = { url: 'threadpack://app/other.html' };
  const wrongUrlWebContents = { mainFrame: wrongUrlMainFrame };
  const wrongUrlHandle = createManagementCapabilityHandler(wrongUrlWebContents);
  assert.throws(
    () => wrongUrlHandle({ sender: wrongUrlWebContents, senderFrame: wrongUrlMainFrame }),
    /Unauthorized management capability request/,
  );
});

test('management registry IPC requires the trusted main frame and one exact project ID', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };

  assert.equal(MANAGEMENT_REGISTRY_CHANNEL, 'threadpack:management:select-client-registry');
  assert.equal(isExactProjectId('project:one'), true);
  assert.equal(isExactProjectId('a'.repeat(200)), true);
  assert.equal(isExactProjectId('a'.repeat(201)), false);
  assert.equal(isExactProjectId('project:one\n'), false);
  assert.equal(isExactProjectId('project:one\r'), false);
  assert.equal(isExactProjectId(''), false);
  assert.equal(isExactProjectId({ value: 'project:one' }), false);

  assert.doesNotThrow(() => assertTrustedManagementRegistryRequest(trustedEvent, webContents, ['project:one']));
  for (const [event, args] of [
    [{ sender: {}, senderFrame: mainFrame }, ['project:one']],
    [{ sender: webContents, senderFrame: { url: APP_URL } }, ['project:one']],
    [trustedEvent, []],
    [trustedEvent, ['project:one', 'extra']],
    [trustedEvent, ['project:one\n']],
    [trustedEvent, [null]],
  ]) {
    assert.throws(
      () => assertTrustedManagementRegistryRequest(event, webContents, args),
      /Unauthorized management registry request/,
    );
  }
});

test('client revoke IPC accepts exactly a trusted project ID and an opaque handle', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };
  const handle = 'a'.repeat(43);

  assert.equal(MANAGEMENT_REVOKE_CLIENT_CHANNEL, 'threadpack:management:revoke-client');
  assert.doesNotThrow(() => assertTrustedProjectClientRevokeRequest(trustedEvent, webContents, ['project:one', handle]));
  for (const [event, args] of [
    [{ sender: {}, senderFrame: mainFrame }, ['project:one', handle]],
    [{ sender: webContents, senderFrame: { url: APP_URL } }, ['project:one', handle]],
    [trustedEvent, ['project:one']],
    [trustedEvent, ['project:one', handle, 'extra']],
    [trustedEvent, ['project:one\n', handle]],
    [trustedEvent, ['project:one', 'codex']],
    [trustedEvent, ['project:one', { handle }]],
  ]) assert.throws(() => assertTrustedProjectClientRevokeRequest(event, webContents, args), /Unauthorized management revoke request/);
});
