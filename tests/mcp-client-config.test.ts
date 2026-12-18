import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessJsonMcpClientConfig } from '../cli/mcp-client-config';

const expected = {
  backupPath: '/tmp/threadpack-project.jsonl',
  projectId: 'project-1',
  allowCandidateUpdates: false,
  allowTaskCoordination: false,
};

function configuration(args: string[], env?: Record<string, string>) {
  return JSON.stringify({ mcpServers: { threadpack: { command: 'threadpack', args, ...(env ? { env } : {}) } } });
}

test('JSON MCP config assessment matches generated read-only settings without exposing values', () => {
  const content = configuration(['mcp', '--backup', expected.backupPath, '--project-id', expected.projectId, '--read-only']);
  const result = assessJsonMcpClientConfig(content, expected);
  assert.deepEqual(result, { format: 'json', state: 'arguments-match', commandPresent: true, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null });
  assert.doesNotMatch(JSON.stringify(result), /threadpack-project|project-1/);
});

test('JSON MCP config assessment detects project, path and permission drift', () => {
  const cases = [
    configuration(['mcp', '--backup', expected.backupPath, '--project-id', 'another-project', '--read-only']),
    configuration(['mcp', '--backup', '/tmp/other-project.jsonl', '--project-id', expected.projectId, '--read-only']),
    configuration(['mcp', '--backup', expected.backupPath, '--project-id', expected.projectId, '--allow-candidate-updates']),
    configuration(['mcp', '--backup', expected.backupPath, '--project-id', expected.projectId, '--read-only', '--read-only']),
  ];
  for (const content of cases) {
    assert.deepEqual(assessJsonMcpClientConfig(content, expected), {
      format: 'json', state: 'arguments-mismatch', commandPresent: true, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null,
    });
  }
});

test('JSON MCP config assessment identifies embedded tokens without returning them', () => {
  const token = 'CLIENT_CONFIG_TOKEN_SHOULD_NEVER_ESCAPE';
  const authenticatedExpected = {
    ...expected, clientId: 'workbuddy', clientRegistryPath: '/tmp/mcp-registry.json',
    clientTokenEnvironment: 'THREADPACK_WORKBUDDY_TOKEN', clientToken: token, allowCandidateUpdates: true,
  };
  const content = configuration([
    'mcp', '--backup', expected.backupPath, '--project-id', expected.projectId, '--client-id', 'workbuddy',
    '--client-registry', '/tmp/mcp-registry.json', '--client-token-env', 'THREADPACK_WORKBUDDY_TOKEN',
    '--allow-candidate-updates',
  ], { THREADPACK_WORKBUDDY_TOKEN: token });
  const result = assessJsonMcpClientConfig(content, authenticatedExpected);
  assert.deepEqual(result, { format: 'json', state: 'arguments-match', commandPresent: true, embeddedToken: true, embeddedTokenMatchesCurrentProcess: true });
  assert.doesNotMatch(JSON.stringify(result), new RegExp(token));
  const drifted = content.replace(expected.projectId, 'another-project');
  assert.deepEqual(assessJsonMcpClientConfig(drifted, authenticatedExpected), {
    format: 'json', state: 'arguments-mismatch', commandPresent: true, embeddedToken: true, embeddedTokenMatchesCurrentProcess: true,
  });
  const staleToken = content.replace(token, 'ROTATED_CLIENT_TOKEN_NO_LONGER_ACTIVE');
  assert.deepEqual(assessJsonMcpClientConfig(staleToken, authenticatedExpected), {
    format: 'json', state: 'arguments-match', commandPresent: true, embeddedToken: true, embeddedTokenMatchesCurrentProcess: false,
  });
});

test('JSON MCP config assessment distinguishes invalid and unsupported documents', () => {
  assert.deepEqual(assessJsonMcpClientConfig('{', expected), { format: 'json', state: 'invalid', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null });
  assert.deepEqual(assessJsonMcpClientConfig('{"servers":{}}', expected), { format: 'json', state: 'unsupported', commandPresent: false, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null });
  assert.deepEqual(assessJsonMcpClientConfig(configuration([
    'mcp', '--backup', expected.backupPath, '--project-id', expected.projectId, '--read-only', '--unexpected-option',
  ]), expected), { format: 'json', state: 'arguments-mismatch', commandPresent: true, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null });
  assert.deepEqual(assessJsonMcpClientConfig(JSON.stringify({ mcpServers: { threadpack: {
    command: 'threadpack', args: ['mcp', '--backup', expected.backupPath, '--project-id', expected.projectId, '--read-only'], env: { THREADPACK_BAD: 42 },
  } } }), expected), { format: 'json', state: 'invalid', commandPresent: true, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null });
});
