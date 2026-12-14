import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMcpCheckResultCurrent, mcpCheckConfigurationKey, mcpCheckRecoveryField, parseMcpCheckResult, shouldShowMcpCheckResultStale } from '../src/projects/mcp-check-result';

test('MCP local check result projects only bounded safe fields', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', protocolVersion: '2024-11-05', serverVersion: '1.7.1',
    projectId: 'private-project-id', snapshotCreatedAt: 1710000000000,
    backup: { valid: true, bytes: 4000, sessions: 3, facts: 4 },
    inbox: { state: 'valid', explicitlyConfigured: true, bytes: 20, records: 2 },
    access: { clientLabel: 'private-client', clientIdentityVerified: false, localClientPrincipalAuthenticated: true, localClientPrincipalId: 'private-id',
      candidateUpdates: true, taskCoordination: false },
    connectionLog: { path: 'C:\\private\\log.jsonl' },
    tools: ['threadpack_project_context', 'threadpack_project_submit_update', 'unknown_tool'],
  }));
  assert.deepEqual(parsed, {
    status: 'ready', serverVersion: '1.7.1', sessions: 3, facts: 4, inboxState: 'valid', inboxRecords: 2,
    candidateUpdates: true, taskCoordination: false, localPrincipalStatus: 'authenticated',
    tools: ['threadpack_project_context', 'threadpack_project_submit_update'],
  });
  assert.ok(!JSON.stringify(parsed).includes('private'));
});

test('MCP failed checks expose only a recognized diagnostic code', () => {
  assert.deepEqual(parseMcpCheckResult(JSON.stringify({
    status: 'failed', transport: 'stdio', diagnostic: { code: 'FILE_NOT_FOUND', message: 'C:\\secret\\file.jsonl', nextStep: 'secret' },
  })), { status: 'failed', code: 'FILE_NOT_FOUND' });
  assert.deepEqual(parseMcpCheckResult(JSON.stringify({
    status: 'failed', transport: 'stdio', diagnostic: { code: 'ATTACKER_TEXT' },
  })), { status: 'failed', code: 'CHECK_FAILED' });
});

test('MCP check result rejects malformed JSON', () => {
  assert.equal(parseMcpCheckResult('{not json'), null);
});

test('MCP check result rejects plain error text', () => {
  assert.equal(parseMcpCheckResult('Error: could not inspect C:\\private\\backup.jsonl'), null);
});

test('MCP check result rejects oversized input', () => {
  assert.equal(parseMcpCheckResult('x'.repeat(64 * 1024 + 1)), null);
});

test('MCP check result rejects incomplete ready data', () => {
  assert.equal(parseMcpCheckResult(JSON.stringify({ status: 'ready', transport: 'stdio', backup: { valid: true } })), null);
});

test('MCP check result rejects unsupported status', () => {
  assert.equal(parseMcpCheckResult(JSON.stringify({ status: 'connected', transport: 'stdio' })), null);
});

test('MCP check result rejects unsupported transport', () => {
  assert.equal(parseMcpCheckResult(JSON.stringify({ status: 'ready', transport: 'http' })), null);
});

test('MCP local ready check accepts zero counts and never reports an external connection', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', serverVersion: 'unexpected version',
    backup: { valid: true, bytes: 0, sessions: 0, facts: 0 },
    inbox: { state: 'absent', records: 0 },
    access: { candidateUpdates: false, taskCoordination: false },
    tools: [],
    connected: true,
  }));

  assert.deepEqual(parsed, {
    status: 'ready', serverVersion: null, sessions: 0, facts: 0, inboxState: 'absent', inboxRecords: 0,
    candidateUpdates: false, taskCoordination: false, tools: [],
    localPrincipalStatus: 'not-reported',
  });
});

test('MCP check reports local principal authentication without exposing the principal ID', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', backup: { valid: true, sessions: 0, facts: 0 },
    inbox: { state: 'absent', records: 0 },
    access: { candidateUpdates: false, taskCoordination: false, localClientPrincipalAuthenticated: false, localClientPrincipalId: 'hidden-id' },
    tools: [],
  }));
  assert.equal(parsed?.status === 'ready' ? parsed.localPrincipalStatus : null, 'not-configured');
  assert.ok(!JSON.stringify(parsed).includes('hidden-id'));
});

test('MCP check parser accepts the documented maximum result count', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', backup: { valid: true, bytes: 1_000_000_000, sessions: 1_000_000_000, facts: 1_000_000_000 },
    inbox: { state: 'valid', records: 1_000_000_000 },
    access: { candidateUpdates: true, taskCoordination: true }, tools: [],
  }));

  assert.equal(parsed?.status, 'ready');
  if (parsed?.status === 'ready') assert.deepEqual([parsed.sessions, parsed.facts, parsed.inboxRecords], [1_000_000_000, 1_000_000_000, 1_000_000_000]);
});

test('MCP check parser rejects a result count above its supported maximum', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', backup: { valid: true, bytes: 0, sessions: 1_000_000_001, facts: 0 },
    inbox: { state: 'absent', records: 0 }, access: { candidateUpdates: false, taskCoordination: false }, tools: [],
  }));

  assert.equal(parsed, null);
});

test('MCP check parser rejects negative result counts', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', backup: { valid: true, bytes: 0, sessions: -1, facts: 0 },
    inbox: { state: 'absent', records: 0 }, access: { candidateUpdates: false, taskCoordination: false }, tools: [],
  }));

  assert.equal(parsed, null);
});

test('MCP check parser rejects fractional result counts', () => {
  const parsed = parseMcpCheckResult(JSON.stringify({
    status: 'ready', transport: 'stdio', backup: { valid: true, bytes: 0, sessions: 0, facts: 0 },
    inbox: { state: 'valid', records: 1.5 }, access: { candidateUpdates: false, taskCoordination: false }, tools: [],
  }));

  assert.equal(parsed, null);
});

test('MCP check result is bound to the project configuration and shell that produced it', () => {
  const original = mcpCheckConfigurationKey('project-a', '{\"backup\":\"a.jsonl\"}', 'powershell');
  assert.equal(isMcpCheckResultCurrent(original, original), true);
  assert.equal(isMcpCheckResultCurrent(original, mcpCheckConfigurationKey('project-a', '{\"backup\":\"b.jsonl\"}', 'powershell')), false);
  assert.equal(isMcpCheckResultCurrent(original, mcpCheckConfigurationKey('project-a', '{\"backup\":\"a.jsonl\"}', 'bash')), false);
  assert.equal(isMcpCheckResultCurrent(original, mcpCheckConfigurationKey('project-b', '{\"backup\":\"a.jsonl\"}', 'powershell')), false);
  assert.equal(isMcpCheckResultCurrent(null, original), false);
});

test('MCP check failures link only to unambiguous configuration fields', () => {
  assert.equal(mcpCheckRecoveryField('INVALID_PROJECT_BACKUP'), 'backup');
  assert.equal(mcpCheckRecoveryField('MISSING_BACKUP_ARGUMENT'), 'backup');
  assert.equal(mcpCheckRecoveryField('INVALID_UPDATE_INBOX'), 'inbox');
  assert.equal(mcpCheckRecoveryField('FILE_NOT_FOUND'), 'paths');
  assert.equal(mcpCheckRecoveryField('FILE_ACCESS_DENIED'), 'paths');
  assert.equal(mcpCheckRecoveryField('CLIENT_AUTHENTICATION_FAILED'), null);
});

test('MCP stale result notice does not cross project switches', () => {
  assert.equal(shouldShowMcpCheckResultStale(false, true), true);
  assert.equal(shouldShowMcpCheckResultStale(false, false), false);
  assert.equal(shouldShowMcpCheckResultStale(true, true), false);
});
