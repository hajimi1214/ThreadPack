import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dictionary, SUPPORTED_LANGUAGES } from '../src/i18n';
import { buildMcpCheckCommand } from '../src/projects/mcp-check-command';

const configuredArgs = [
  'mcp', '--backup', 'C:\\Synthetic\\project.jsonl', '--project-id', 'project:demo',
  '--inbox', 'C:\\Synthetic\\updates.jsonl', '--connection-log', 'C:\\Synthetic\\connection.jsonl',
  '--client-id', 'codex', '--client-registry', 'C:\\Synthetic\\registry.json',
  '--client-token-env', 'THREADPACK_TEST_TOKEN', '--allow-candidate-updates', '--allow-task-coordination',
];

test('MCP check invocation reuses configured arguments and permissions without embedding the token value', () => {
  const syntheticToken = 'FIXTURE_ONLY_TOKEN_NEVER_USED';
  const result = buildMcpCheckCommand('threadpack', configuredArgs, 'posix');
  const expectedArgs = ['mcp', '--check', ...configuredArgs.slice(1)];

  assert.deepEqual(result.args, expectedArgs);
  assert.equal(result.args.filter(argument => argument === '--check').length, 1);
  assert.ok(result.args.includes('--client-token-env'));
  assert.ok(result.args.includes('THREADPACK_TEST_TOKEN'));
  assert.ok(result.args.includes('--allow-candidate-updates'));
  assert.ok(result.args.includes('--allow-task-coordination'));
  assert.deepEqual(JSON.parse(result.argvJson), { executable: 'threadpack', args: expectedArgs });
  assert.equal(JSON.stringify(result).includes(syntheticToken), false);
  assert.equal(result.shellFallback, false);
  assert.ok(result.shellText?.startsWith("'threadpack' 'mcp' '--check'"));
});

test('MCP check invocation places a downloaded standalone CLI path before the command', () => {
  const bundlePath = 'C:\\Program Files\\ThreadPack\\threadpack-1.7.1.mjs';
  const result = buildMcpCheckCommand('node', configuredArgs, 'posix', [bundlePath]);
  const expectedArgs = [bundlePath, 'mcp', '--check', ...configuredArgs.slice(1)];

  assert.deepEqual(result.args, expectedArgs);
  assert.deepEqual(JSON.parse(result.argvJson), { executable: 'node', args: expectedArgs });
  assert.ok(result.shellText?.startsWith(`'node' '${bundlePath}' 'mcp' '--check'`));
});

test('PowerShell uses the existing argv fallback for paths that need complex quoting', () => {
  const args = ['mcp', '--check', '--backup', "C:\\Synthetic\\O'Brien & data.jsonl"];
  const result = buildMcpCheckCommand('threadpack', args.slice(0, 1).concat(args.slice(2)), 'powershell');

  assert.equal(result.shellFallback, true);
  assert.equal(result.shellText, null);
  assert.deepEqual(JSON.parse(result.argvJson), {
    executable: 'threadpack', args: ['mcp', '--check', '--backup', "C:\\Synthetic\\O'Brien & data.jsonl"],
  });
});

test('MCP check guidance is present in all supported locales', () => {
  const keys = ['mcpSetupCheckTitle', 'mcpSetupCheckTokenEnvironment', 'mcpSetupCheckShell', 'mcpSetupCheckPreview', 'mcpSetupCheckArguments', 'mcpSetupCopyCheckCommand',
    'mcpSetupCopyCheckArguments', 'mcpSetupCheckCopied', 'mcpCheckResultLabel', 'mcpCheckResultPlaceholder', 'mcpCheckReviewResult', 'mcpCheckClearResult',
    'mcpCheckResultPrivacy', 'mcpCheckResultInvalid', 'mcpCheckResultReady', 'mcpCheckResultFailed', 'mcpCheckResultVersion', 'mcpCheckResultBackup',
    'mcpCheckResultInbox', 'mcpCheckInboxValid', 'mcpCheckInboxAbsent', 'mcpCheckResultAccess', 'mcpCheckResultTools', 'mcpCheckNoKnownTools',
    'mcpCheckResultNotConnected', 'mcpCheckFailureFileNotFound', 'mcpCheckFailureFileAccessDenied', 'mcpCheckFailureProjectScope',
    'mcpCheckFailureClientAuthentication', 'mcpCheckFailureUpdateInbox', 'mcpCheckFailureProjectBackup', 'mcpCheckFailureMissingBackup',
    'mcpCheckFailureGeneric', 'mcpCheckLocalPrincipal', 'mcpCheckPrincipalAuthenticated', 'mcpCheckPrincipalNotConfigured',
    'mcpCheckPrincipalNotReported', 'mcpCheckLocalIdentityBoundary', 'mcpSetupCommandMode', 'mcpSetupCommandModePath',
    'mcpSetupCommandModeBundle', 'mcpSetupNodeCommand', 'mcpSetupBundlePath', 'mcpSetupBundlePathPlaceholder',
    'mcpSetupBundleHint', 'mcpSetupDownloadRelease'] as const;
  for (const language of SUPPORTED_LANGUAGES) {
    const localized = dictionary(language.code);
    for (const key of keys) assert.equal(typeof localized[key], 'string', `${language.code}: ${key}`);
    assert.ok(localized.mcpSetupCheckTokenEnvironment.includes('{name}'), language.code);
    assert.ok(localized.mcpSetupStepCheck.includes('--client-token-env'), language.code);
  }
});
