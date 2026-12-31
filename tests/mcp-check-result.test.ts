import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mcpCheckRecoveryField, parseMcpCheckResult } from '../src/projects/mcp-check-result';

test('MCP check result parser returns only allowlisted summary fields', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', serverVersion: '1.7.2-rc.1',
    projectId: 'private-project-id', sourceVersion: 'private-version', filePath: 'D:\\private\\backup.jsonl',
    backup: { valid: true, bytes: 900, sessions: 3, facts: 4 },
    inbox: { state: 'valid', records: 2, path: 'D:\\private\\inbox.jsonl' },
    access: { candidateUpdates: true, taskCoordination: false, localClientPrincipalAuthenticated: true,
      localClientPrincipalId: 'private-principal', clientLabel: 'private-client', token: 'private-token' },
    tools: ['threadpack_project_context', 'unknown-private-tool', 'threadpack_project_context'],
    clientConfig: { secret: 'private-secret' },
  }));

  assert.deepEqual(parsed, {
    status: 'ready', serverVersion: '1.7.2-rc.1', sessions: 3, facts: 4, inboxState: 'valid', inboxRecords: 2,
    candidateUpdates: true, taskCoordination: false, localPrincipalStatus: 'authenticated', tools: ['threadpack_project_context'],
  });
  assert.doesNotMatch(JSON.stringify(parsed), /private-project|private-version|private\\backup|private-principal|private-client|private-token|private-secret/);
});

test('MCP check failure diagnostics are reduced to a known code', () => {
  assert.deepEqual(parseMcpCheckResult(JSON.stringify({
    status: 'failed', transport: 'stdio', diagnostic: { code: 'FILE_ACCESS_DENIED', message: 'private path and token' },
  })), { status: 'failed', code: 'FILE_ACCESS_DENIED' });
  assert.deepEqual(parseMcpCheckResult(JSON.stringify({
    status: 'failed', transport: 'stdio', diagnostic: { code: 'private-token' },
  })), { status: 'failed', code: 'CHECK_FAILED' });
});

test('MCP check result parser rejects malformed, unsupported and oversized output', () => {
  assert.equal(parseMcpCheckResult('not json'), null);
  assert.equal(parseMcpCheckResult(JSON.stringify({ status: 'ready', transport: 'tcp' })), null);
  assert.equal(parseMcpCheckResult(' '.repeat(64 * 1024 + 1)), null);
});

test('MCP check failure recovery maps only unambiguous diagnostics to editable paths', () => {
  assert.equal(mcpCheckRecoveryField('BACKUP_NOT_FOUND'), 'backup');
  assert.equal(mcpCheckRecoveryField('INVALID_PROJECT_BACKUP'), 'backup');
  assert.equal(mcpCheckRecoveryField('PROJECT_SCOPE_MISMATCH'), 'backup');
  assert.equal(mcpCheckRecoveryField('MISSING_BACKUP_ARGUMENT'), 'backup');
  assert.equal(mcpCheckRecoveryField('INVALID_UPDATE_INBOX'), 'inbox');
  assert.equal(mcpCheckRecoveryField('FILE_NOT_FOUND'), null);
  assert.equal(mcpCheckRecoveryField('CLIENT_AUTHENTICATION_FAILED'), null);
});

test('MCP check exposes only the local credential-authentication status', () => {
  const base = {
    status: 'ready', transport: 'stdio', backup: { valid: true, sessions: 0, facts: 0 },
    inbox: { state: 'absent', records: 0 }, tools: [],
  };
  const notConfigured = parseMcpCheckResult(JSON.stringify({ ...base, access: { candidateUpdates: false, taskCoordination: false,
    localClientPrincipalAuthenticated: false, localClientPrincipalId: 'private-id' } }));
  assert.equal(notConfigured?.status === 'ready' ? notConfigured.localPrincipalStatus : null, 'not-configured');
  assert.ok(!JSON.stringify(notConfigured).includes('private-id'));
  const notReported = parseMcpCheckResult(JSON.stringify({ ...base, access: { candidateUpdates: false, taskCoordination: false } }));
  assert.equal(notReported?.status === 'ready' ? notReported.localPrincipalStatus : null, 'not-reported');
});
