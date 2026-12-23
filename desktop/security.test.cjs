const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const {
  APP_URL,
  MANAGEMENT_CHANNELS,
  assertTrustedHandleRequest,
  assertTrustedIssueRequest,
  assertTrustedLocaleRequest,
  assertTrustedMcpAuthProbeRequest,
  assertTrustedMcpConfigCheckRequest,
  assertTrustedMcpProbeRequest,
  assertTrustedPermissionsRequest,
  assertTrustedRegistryRequest,
  contentSecurityPolicy,
  createManagementCapabilityHandler,
  isAllowedAppUrl,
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

test('the packaged UI CSP hashes inline scripts without enabling arbitrary inline code', () => {
  const html = '<script type="application/ld+json">{"name":"x"}</script><script type="module">trusted()</script>';
  const expectedHash = crypto.createHash('sha256').update('trusted()', 'utf8').digest('base64');
  const policy = contentSecurityPolicy(html);
  assert.ok(policy.includes(`'sha256-${expectedHash}'`));
  assert.match(policy, /script-src[^;]*'self'/);
  assert.doesNotMatch(policy, /script-src[^;]*unsafe-inline/);
});

test('desktop management methods require the exact trusted renderer frame and narrow arguments', () => {
  const frame = { url: APP_URL };
  const webContents = { mainFrame: frame };
  const event = { sender: webContents, senderFrame: frame };
  const handle = 'A'.repeat(43);

  assert.deepEqual(MANAGEMENT_CHANNELS, {
    capability: 'threadpack:management:capability', locale: 'threadpack:management:locale',
    registry: 'threadpack:management:registry', issue: 'threadpack:management:issue',
    rotate: 'threadpack:management:rotate', permissions: 'threadpack:management:permissions',
    revoke: 'threadpack:management:revoke',
  });
  assert.doesNotThrow(() => assertTrustedLocaleRequest(event, webContents, ['zh']));
  assert.doesNotThrow(() => assertTrustedRegistryRequest(event, webContents, ['project:one']));
  assert.doesNotThrow(() => assertTrustedIssueRequest(event, webContents, ['project:one', handle, 'workbuddy', true, false]));
  assert.doesNotThrow(() => assertTrustedHandleRequest(event, webContents, ['project:one', handle], 'rotate'));
  assert.doesNotThrow(() => assertTrustedPermissionsRequest(event, webContents, ['project:one', handle, false, true]));
  assert.doesNotThrow(() => assertTrustedMcpProbeRequest(event, webContents, [path.resolve('Project Data', 'shared.jsonl'), 'project:one']));
  assert.doesNotThrow(() => assertTrustedMcpConfigCheckRequest(event, webContents,
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', path.resolve('Client Data', 'config.toml')]));
  assert.doesNotThrow(() => assertTrustedMcpConfigCheckRequest(event, webContents,
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', null, path.resolve('Client Data', 'client-events.jsonl')]));
  assert.doesNotThrow(() => assertTrustedMcpAuthProbeRequest(event, webContents, [path.resolve('Project Data', 'shared.jsonl'), 'project:one',
    'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, null, null, null, false]));
  assert.doesNotThrow(() => assertTrustedMcpAuthProbeRequest(event, webContents, [path.resolve('Project Data', 'shared.jsonl'), 'project:one',
    'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, 'a'.repeat(64), 'confirmed-fact-1', 'task-1', true]));
  for (const args of [
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', '../../other', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, null, null, null],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', 'client-registry.json', 'THREADPACK_CLIENT_TOKEN', true, false, null, null, null],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', path.resolve('client-registry.json'), 'CLIENT_TOKEN', true, false, null, null, null],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', 'true', false, null, null, null],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, 'invalid', null, null],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, null, 'bad\nID'],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, null, null, 'bad-task\nID'],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, null, null, 'task-1', 'true'],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'workbuddy', path.resolve('client-registry.json'), 'THREADPACK_CLIENT_TOKEN', true, false, null, null, null, true],
  ]) assert.throws(() => assertTrustedMcpAuthProbeRequest(event, webContents, args));

  for (const [assertRequest, args] of [
    [assertTrustedRegistryRequest, ['project:one\n']],
    [assertTrustedRegistryRequest, ['project:one', 'extra']],
    [assertTrustedRegistryRequest, ['project:one\r']],
    [assertTrustedIssueRequest, ['project:one', handle, 'WorkBuddy', true, false]],
    [assertTrustedIssueRequest, ['project:one', 'not-a-registry-handle', 'workbuddy', true, false]],
    [assertTrustedIssueRequest, ['project:one', handle, 'workbuddy\n', true, false]],
    [assertTrustedIssueRequest, ['project:one', handle, 'workbuddy', true, 0]],
    [assertTrustedHandleRequest, ['project:one', 'workbuddy']],
    [assertTrustedPermissionsRequest, ['project:one', handle, true, 1]],
  ]) assert.throws(() => assertRequest(event, webContents, args, 'test'));

  for (const args of [
    ['relative.jsonl', 'project:one'],
    ['C:\\backup.jsonl'],
    ['C:\\backup.jsonl', 'project:one\\n'],
    ['C:\\backup.jsonl', 'project:one', 'extra'],
    ['C:\\backup.jsonl\0invalid', 'project:one'],
  ]) assert.throws(() => assertTrustedMcpProbeRequest(event, webContents, args));
  for (const args of [
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'relative.toml'],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', path.resolve('Client Data', 'config.toml') + '\0bad'],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', 'x'.repeat(32_769)],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', undefined],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', null, 'relative.jsonl'],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', null, path.resolve('Client Data', 'client-events.jsonl') + '\0bad'],
    [path.resolve('Project Data', 'shared.jsonl'), 'project:one', null, path.resolve('Client Data', 'client-events.jsonl'), 'extra'],
  ]) assert.throws(() => assertTrustedMcpConfigCheckRequest(event, webContents, args));
  assert.throws(() => assertTrustedMcpProbeRequest({ sender: {}, senderFrame: frame }, webContents, ['C:\\backup.jsonl', 'project:one']));

  assert.throws(() => assertTrustedLocaleRequest(event, webContents, ['zh-CN']));
  assert.throws(() => assertTrustedLocaleRequest({ sender: {}, senderFrame: frame }, webContents, ['zh']));
  assert.throws(() => assertTrustedRegistryRequest({ sender: webContents, senderFrame: { url: APP_URL } }, webContents, ['project:one']));
});

test('desktop management capability separates available native delivery from verified runtime', () => {
  const frame = { url: APP_URL };
  const webContents = { mainFrame: frame };
  const capability = createManagementCapabilityHandler(webContents, true)({ sender: webContents, senderFrame: frame });
  assert.deepEqual(capability, { status: 'available', nativeSecretDeliveryAvailable: true, runtimeValidated: false });
  assert.equal(Object.isFrozen(capability), true);
});
