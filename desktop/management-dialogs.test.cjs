const test = require('node:test');
const assert = require('node:assert/strict');
const { getManagementDialogCopy } = require('./management-dialogs.cjs');

test('native MCP management dialogs are complete in each supported locale', () => {
  for (const locale of ['en', 'zh', 'ja', 'fr', 'es']) {
    const picker = getManagementDialogCopy(locale, 'select');
    const issue = getManagementDialogCopy(locale, 'issue', 'co••••ex', { candidateUpdates: true, taskCoordination: false });
    const rotation = getManagementDialogCopy(locale, 'rotate', 'co••••ex', { candidateUpdates: false, taskCoordination: true });
    const permissions = getManagementDialogCopy(locale, 'permissions', 'co••••ex', { candidateUpdates: false, taskCoordination: false });
    const revoke = getManagementDialogCopy(locale, 'revoke', 'co••••ex');
    const token = getManagementDialogCopy(locale, 'token', 'co••••ex', { operation: 'issue', token: 'S'.repeat(43) });
    assert.ok(picker.title);
    assert.ok(picker.filterName);
    for (const result of [issue, rotation, permissions, revoke, token]) {
      assert.ok(result.title && result.message && result.detail);
      assert.ok(result.buttons.every(Boolean));
      assert.doesNotMatch(JSON.stringify(result), /\{client\}/);
    }
    assert.match(issue.message, /co••••ex/);
    assert.equal(issue.detail.split('\n').length, 3, 'issue lists read plus candidate-update grant');
    assert.equal(rotation.detail.split('\n').length, 3, 'rotation lists read plus task grant');
    assert.equal(permissions.detail.split('\n').length, 2, 'permission reduction keeps read only');
    assert.equal(token.detail, 'S'.repeat(43));
  }
  assert.deepEqual(getManagementDialogCopy('invalid', 'select'), getManagementDialogCopy('en', 'select'));
});
