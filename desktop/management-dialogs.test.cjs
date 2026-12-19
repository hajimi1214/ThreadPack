const test = require('node:test');
const assert = require('node:assert/strict');
const { getManagementDialogCopy } = require('./management-dialogs.cjs');

test('native management dialogs use fixed localized copy and describe the selected operation', () => {
  for (const locale of ['en', 'zh', 'ja', 'fr', 'es']) {
    const picker = getManagementDialogCopy(locale, 'select');
    const target = { projectId: 'project:one', registryName: 'mcp-clients.json' };
    const issue = getManagementDialogCopy(locale, 'issue', 'co••••ex', { candidateUpdates: true, taskCoordination: false }, target);
    const rotate = getManagementDialogCopy(locale, 'rotate', 'co••••ex', { candidateUpdates: false, taskCoordination: true }, target);
    const permissions = getManagementDialogCopy(locale, 'permissions', 'co••••ex', { candidateUpdates: false, taskCoordination: false }, target);
    const revoke = getManagementDialogCopy(locale, 'revoke', 'co••••ex', {}, target);
    const token = getManagementDialogCopy(locale, 'token', 'Issued for co••••ex', { token: 'T'.repeat(43) }, target);

    assert.match(picker.title, /create|创建|作成|créer|crear/i);
    assert.ok(picker.filterName);
    for (const dialog of [issue, rotate, permissions, revoke, token]) {
      assert.ok(dialog.title && dialog.message && dialog.detail);
      assert.ok(dialog.buttons.every(Boolean));
      assert.doesNotMatch(JSON.stringify(dialog), /\{client\}/);
    }
    for (const dialog of [issue, rotate, permissions, revoke]) assert.ok(dialog.message.includes('co••••ex'));
    assert.equal(token.detail.includes('T'.repeat(43)), true);
    for (const dialog of [issue, rotate, permissions, revoke, token]) {
      assert.ok(dialog.detail.includes('project:one'));
      assert.ok(dialog.detail.includes('mcp-clients.json'));
    }
  }

  assert.deepEqual(getManagementDialogCopy('unsupported', 'select'), getManagementDialogCopy('en', 'select'));
});
