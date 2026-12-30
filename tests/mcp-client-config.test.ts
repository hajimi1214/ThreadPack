import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessCodexTomlMcpClientConfig, assessJsonMcpClientConfig, isMcpClientConfigReady } from '../cli/mcp-client-config';
import { buildCodexMcpConfiguration, buildJsonMcpConfiguration } from '../src/projects/mcp-config-format';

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

test('JSONC WorkBuddy config assessment supports comments and trailing commas without stripping string content', () => {
  const content = [
    '{',
    '  // WorkBuddy permits comments in its MCP configuration.',
    '  "mcpServers": {',
    '    "threadpack": {',
    '      "command": "threadpack",',
    '      "args": ["mcp", "--backup", "/tmp/threadpack-project.jsonl", "--project-id", "project-1", "--read-only",],',
    '      "env": {',
    '        "THREADPACK_DOC_URL": "https://example.test/mcp//keep-this",',
    '        "THREADPACK_DOC_NOTE": "literal /* not a comment */ text",',
    '      },',
    '    },',
    '  },',
    '} ',
  ].join('\n');
  const result = assessJsonMcpClientConfig(content, expected);
  assert.deepEqual(result, { format: 'json', state: 'arguments-match', commandPresent: true, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null });
  assert.doesNotMatch(JSON.stringify(result), /example\.test|keep-this|not a comment/);
  assert.equal(assessJsonMcpClientConfig('{"mcpServers":{} /* unterminated', expected).state, 'invalid');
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

test('Codex TOML assessment matches setup-guide settings and embedded token without exposing them', () => {
  const token = 'CODEX_TOML_TOKEN_SENTINEL';
  const authenticatedExpected = {
    ...expected, clientId: 'codex', clientRegistryPath: '/tmp/mcp-registry.json',
    clientTokenEnvironment: 'THREADPACK_CODEX_TOKEN', clientToken: token, allowCandidateUpdates: true,
  };
  const args = [
    'mcp', '--backup', expected.backupPath, '--project-id', expected.projectId, '--client-id', 'codex',
    '--client-registry', '/tmp/mcp-registry.json', '--client-token-env', 'THREADPACK_CODEX_TOKEN', '--allow-candidate-updates',
  ];
  const content = '\uFEFF# Codex MCP settings\n[mcp_servers.threadpack]\ncommand = ' + JSON.stringify('threadpack')
    + '\nargs = ' + JSON.stringify(args) + ' # setup guide format\n\n[mcp_servers.threadpack.env]\nTHREADPACK_CODEX_TOKEN = '
    + JSON.stringify(token) + '\n';
  const result = assessCodexTomlMcpClientConfig(content, authenticatedExpected);
  assert.deepEqual(result, {
    format: 'toml', state: 'arguments-match', commandPresent: true, embeddedToken: true, embeddedTokenMatchesCurrentProcess: true,
  });
  assert.doesNotMatch(JSON.stringify(result), new RegExp(token));
  const staleToken = content.replace(token, 'CODEX_OLD_ROTATED_TOKEN');
  assert.deepEqual(assessCodexTomlMcpClientConfig(staleToken, authenticatedExpected), {
    format: 'toml', state: 'arguments-match', commandPresent: true, embeddedToken: true, embeddedTokenMatchesCurrentProcess: false,
  });
  const drifted = content.replace(expected.projectId, 'different-project');
  assert.equal(assessCodexTomlMcpClientConfig(drifted, authenticatedExpected).state, 'arguments-mismatch');
});

test('Codex TOML assessment does not guess unsupported document syntax', () => {
  assert.equal(assessCodexTomlMcpClientConfig('[mcp_servers.threadpack]\ncommand = "threadpack"\nargs = [\n  "mcp"\n]', expected).state, 'unsupported');
  assert.equal(assessCodexTomlMcpClientConfig('[mcp_servers.threadpack]\ncommand = "threadpack"\ncwd = "/tmp"\nargs = ["mcp"]', expected).state, 'unsupported');
  assert.equal(assessCodexTomlMcpClientConfig('[other]\nvalue = 1', expected).state, 'unsupported');
});

test('setup-guide JSON and Codex TOML generators round-trip through client diagnostics', () => {
  const token = 'SETUP_GUIDE_ROUNDTRIP_TOKEN';
  const args = ['mcp', '--backup', '/tmp/project.jsonl', '--project-id', 'roundtrip-project', '--client-id', 'codex',
    '--client-registry', '/tmp/registry.json', '--client-token-env', 'THREADPACK_CODEX_TOKEN', '--allow-candidate-updates'];
  const expectedConfig = {
    backupPath: '/tmp/project.jsonl', projectId: 'roundtrip-project', clientId: 'codex',
    clientRegistryPath: '/tmp/registry.json', clientTokenEnvironment: 'THREADPACK_CODEX_TOKEN', clientToken: token,
    allowCandidateUpdates: true, allowTaskCoordination: false,
  };
  const json = buildJsonMcpConfiguration('threadpack', args, expectedConfig.clientTokenEnvironment, token);
  const toml = buildCodexMcpConfiguration('threadpack', args, expectedConfig.clientTokenEnvironment, token);
  assert.deepEqual(assessJsonMcpClientConfig(json, expectedConfig), {
    format: 'json', state: 'arguments-match', commandPresent: true, embeddedToken: true, embeddedTokenMatchesCurrentProcess: true,
  });
  assert.deepEqual(assessCodexTomlMcpClientConfig(toml, expectedConfig), {
    format: 'toml', state: 'arguments-match', commandPresent: true, embeddedToken: true, embeddedTokenMatchesCurrentProcess: true,
  });
  assert.doesNotMatch(JSON.stringify(assessJsonMcpClientConfig(json, expectedConfig)), new RegExp(token));
  assert.doesNotMatch(JSON.stringify(assessCodexTomlMcpClientConfig(toml, expectedConfig)), new RegExp(token));
});

test('desktop launch snippets retain the packaged runtime environment and optional client token', () => {
  const token = 'DESKTOP_LAUNCH_TOKEN';
  const args = ['mcp-server-cli.mjs', '--backup', '/tmp/project.jsonl', '--project-id', 'desktop-project'];
  const baseEnvironment = { ELECTRON_RUN_AS_NODE: '1' };
  const json = JSON.parse(buildJsonMcpConfiguration('ThreadPack.exe', args, 'THREADPACK_DESKTOP_TOKEN', token, baseEnvironment)) as {
    mcpServers: { threadpack: { command: string; args: string[]; env: Record<string, string> } };
  };
  assert.equal(json.mcpServers.threadpack.command, 'ThreadPack.exe');
  assert.deepEqual(json.mcpServers.threadpack.env, { ELECTRON_RUN_AS_NODE: '1', THREADPACK_DESKTOP_TOKEN: token });
  const toml = buildCodexMcpConfiguration('ThreadPack.exe', args, 'THREADPACK_DESKTOP_TOKEN', token, baseEnvironment);
  assert.match(toml, /ELECTRON_RUN_AS_NODE = "1"\nTHREADPACK_DESKTOP_TOKEN = "DESKTOP_LAUNCH_TOKEN"/);
});

test('client config readiness separates safe argument matches from stale or unauthenticated handoffs', () => {
  const base = { format: 'json' as const, state: 'arguments-match' as const, commandPresent: true, embeddedToken: false, embeddedTokenMatchesCurrentProcess: null };
  assert.equal(isMcpClientConfigReady(base, 'protected', false, false), true);
  assert.equal(isMcpClientConfigReady(base, 'protected', true, false), false);
  assert.equal(isMcpClientConfigReady(base, 'exposed', false, false), false);
  assert.equal(isMcpClientConfigReady({ ...base, embeddedToken: true, embeddedTokenMatchesCurrentProcess: true }, 'protected', true, true), true);
  assert.equal(isMcpClientConfigReady({ ...base, embeddedToken: true, embeddedTokenMatchesCurrentProcess: false }, 'protected', true, true), false);
  assert.equal(isMcpClientConfigReady({ ...base, state: 'arguments-mismatch' }, 'protected', false, false), false);
});
