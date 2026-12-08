const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {
  APP_URL,
  MANAGEMENT_CAPABILITY_CHANNEL,
  contentSecurityPolicy,
  createManagementCapabilityHandler,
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

test('management capability stays unavailable until its adapter exists', () => {
  assert.deepEqual(unavailableManagementCapability(), {
    status: 'unavailable',
    reason: 'management-adapter-not-implemented',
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
