const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  MANAGEMENT_LOCALE_CHANNEL,
  MANAGEMENT_ISSUE_CLIENT_CHANNEL,
  MANAGEMENT_REGISTRY_CHANNEL,
  MANAGEMENT_REVOKE_CLIENT_CHANNEL,
  MANAGEMENT_ROTATE_CLIENT_CHANNEL,
  MANAGEMENT_UPDATE_CLIENT_PERMISSIONS_CHANNEL,
  assertTrustedManagementRegistryRequest,
  assertTrustedManagementLocaleRequest,
  assertTrustedProjectClientIssueRequest,
  assertTrustedProjectClientRevokeRequest,
  assertTrustedProjectClientRotateRequest,
  assertTrustedProjectClientPermissionsRequest,
  contentSecurityPolicy,
  createManagementCapabilityHandler,
  createExternalWindowOpenHandler,
  isExactProjectId,
  isAllowedAppUrl,
} = require('./security.cjs');

test('external window requests open only the two exact approved HTTPS destinations and remain denied as windows', () => {
  const opened = [];
  const handler = createExternalWindowOpenHandler(url => { opened.push(url); });
  const approved = [
    'https://github.com/hajimi1214/ThreadPack/releases',
    'https://hajimi1214.github.io/ThreadPack/import-guide.html',
  ];

  for (const url of approved) assert.deepEqual(handler({ url }), { action: 'deny' });
  assert.deepEqual(opened, approved);
});

test('external window requests reject lookalike URLs without invoking the system browser', () => {
  let openCount = 0;
  const handler = createExternalWindowOpenHandler(() => { openCount++; });
  const rejected = [
    'http://github.com/hajimi1214/ThreadPack/releases',
    'https://github.com.evil.example/hajimi1214/ThreadPack/releases',
    'https://github.com/hajimi1214/ThreadPack/releases/extra',
    'https://github.com/hajimi1214/ThreadPack/releases?source=app',
    'https://github.com/hajimi1214/ThreadPack/releases#latest',
    'https://user@github.com/hajimi1214/ThreadPack/releases',
    'https://hajimi1214.github.io.evil.example/ThreadPack/import-guide.html',
    'https://hajimi1214.github.io/ThreadPack/import-guide.html/extra',
    'javascript:alert(1)',
    'file:///C:/ThreadPack/index.html',
    'not a URL',
  ];

  for (const url of rejected) assert.deepEqual(handler({ url }), { action: 'deny' }, url);
  assert.equal(openCount, 0);
});

test('external open failures are contained and never permit a child window', async () => {
  const handler = createExternalWindowOpenHandler(() => Promise.reject(new Error('OS browser unavailable')));

  assert.deepEqual(handler({ url: 'https://github.com/hajimi1214/ThreadPack/releases' }), { action: 'deny' });
  await new Promise(resolve => setImmediate(resolve));
});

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

test('management capability reports native secret delivery separately from runtime validation', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const handle = createManagementCapabilityHandler(webContents, true);
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };

  assert.equal(MANAGEMENT_CAPABILITY_CHANNEL, 'threadpack:management:get-capability');
  const capability = handle(trustedEvent);
  assert.deepEqual(capability, {
    status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false,
  });
  assert.equal(Object.isFrozen(capability), true);
  assert.deepEqual(createManagementCapabilityHandler(webContents, false)(trustedEvent), {
    status: 'available', nativeSecretDeliveryAvailable: false, runtimeValidated: false,
  });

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
  const wrongUrlHandle = createManagementCapabilityHandler(wrongUrlWebContents, false);
  assert.throws(
    () => wrongUrlHandle({ sender: wrongUrlWebContents, senderFrame: wrongUrlMainFrame }),
    /Unauthorized management capability request/,
  );
});

test('management locale IPC accepts only the five fixed language codes from the trusted main frame', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };
  assert.equal(MANAGEMENT_LOCALE_CHANNEL, 'threadpack:management:set-locale');
  for (const locale of ['en', 'zh', 'ja', 'fr', 'es']) {
    assert.doesNotThrow(() => assertTrustedManagementLocaleRequest(trustedEvent, webContents, [locale]));
  }
  for (const [event, args] of [
    [{ sender: {}, senderFrame: mainFrame }, ['zh']],
    [{ sender: webContents, senderFrame: { url: APP_URL } }, ['zh']],
    [trustedEvent, []],
    [trustedEvent, ['zh-CN']],
    [trustedEvent, ['en', { title: 'Untrusted native dialog text' }]],
  ]) assert.throws(() => assertTrustedManagementLocaleRequest(event, webContents, args), /Unauthorized management locale request/);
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

test('client issue IPC accepts only an exact project, lowercase client ID and explicit grant booleans', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };

  assert.equal(MANAGEMENT_ISSUE_CLIENT_CHANNEL, 'threadpack:management:issue-client');
  assert.doesNotThrow(() => assertTrustedProjectClientIssueRequest(
    trustedEvent, webContents, ['project:one', 'codex-1', false, true],
  ));
  for (const [event, args] of [
    [{ sender: {}, senderFrame: mainFrame }, ['project:one', 'codex-1', false, true]],
    [{ sender: webContents, senderFrame: { url: APP_URL } }, ['project:one', 'codex-1', false, true]],
    [trustedEvent, ['project:one', 'codex-1', false]],
    [trustedEvent, ['project:one', 'codex-1', false, true, 'extra']],
    [trustedEvent, ['project:one\n', 'codex-1', false, true]],
    [trustedEvent, ['project:one', 'Codex', false, true]],
    [trustedEvent, ['project:one', 'codex-1\n', false, true]],
    [trustedEvent, ['project:one', 'codex-1', 0, true]],
    [trustedEvent, ['project:one', 'codex-1', false, undefined]],
  ]) assert.throws(() => assertTrustedProjectClientIssueRequest(event, webContents, args), /Unauthorized management issue request/);
});

test('client rotate IPC accepts only an exact project and an opaque row handle', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };
  const handle = 'a'.repeat(43);

  assert.equal(MANAGEMENT_ROTATE_CLIENT_CHANNEL, 'threadpack:management:rotate-client');
  assert.doesNotThrow(() => assertTrustedProjectClientRotateRequest(trustedEvent, webContents, ['project:one', handle]));
  for (const [event, args] of [
    [{ sender: {}, senderFrame: mainFrame }, ['project:one', handle]],
    [{ sender: webContents, senderFrame: { url: APP_URL } }, ['project:one', handle]],
    [trustedEvent, ['project:one']],
    [trustedEvent, ['project:one', handle, 'extra']],
    [trustedEvent, ['project:one\n', handle]],
    [trustedEvent, ['project:one', 'codex']],
    [trustedEvent, ['project:one', { handle }]],
  ]) assert.throws(() => assertTrustedProjectClientRotateRequest(event, webContents, args), /Unauthorized management rotate request/);
});

test('client permission update IPC accepts a trusted row handle and explicit grants only', () => {
  const mainFrame = { url: APP_URL };
  const webContents = { mainFrame };
  const trustedEvent = { sender: webContents, senderFrame: mainFrame };
  const handle = 'a'.repeat(43);

  assert.equal(MANAGEMENT_UPDATE_CLIENT_PERMISSIONS_CHANNEL, 'threadpack:management:update-client-permissions');
  assert.doesNotThrow(() => assertTrustedProjectClientPermissionsRequest(
    trustedEvent, webContents, ['project:one', handle, false, true],
  ));
  for (const [event, args] of [
    [{ sender: {}, senderFrame: mainFrame }, ['project:one', handle, false, true]],
    [{ sender: webContents, senderFrame: { url: APP_URL } }, ['project:one', handle, false, true]],
    [trustedEvent, ['project:one', handle, false]],
    [trustedEvent, ['project:one', handle, false, true, 'extra']],
    [trustedEvent, ['project:one\n', handle, false, true]],
    [trustedEvent, ['project:one', 'codex', false, true]],
    [trustedEvent, ['project:one', handle, 0, true]],
    [trustedEvent, ['project:one', handle, false, undefined]],
  ]) assert.throws(() => assertTrustedProjectClientPermissionsRequest(event, webContents, args), /Unauthorized management permission update request/);
});
