import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeWindowsRegistryAclFailure } from '../cli/mcp-client-registry';

test('Windows MCP registry ACL diagnostics retain only safe failure categories', () => {
  assert.equal(describeWindowsRegistryAclFailure({ code: 'ETIMEDOUT', stderr: 'C:\\Users\\secret\\registry.json' }),
    'The Windows MCP client registry ACL check timed out after 30 seconds.');
  assert.equal(describeWindowsRegistryAclFailure({ code: 'ENOENT', message: 'secret path' }),
    'The Windows MCP client registry ACL check could not start because PowerShell is unavailable.');
  assert.equal(describeWindowsRegistryAclFailure({ status: 5, stderr: 'secret SID' }),
    'The Windows MCP client registry ACL check failed with exit code 5.');
  assert.equal(describeWindowsRegistryAclFailure({ signal: 'SIGTERM', code: 'SIGTERM', stderr: 'secret path' }),
    'The Windows MCP client registry ACL check was stopped (SIGTERM).');
  assert.equal(describeWindowsRegistryAclFailure({ code: 'CUSTOM', message: 'C:\\Users\\secret', stderr: 'secret SID' }), null);
  assert.equal(describeWindowsRegistryAclFailure(new Error('The Windows MCP client registry ACL check returned invalid data.')),
    'The Windows MCP client registry ACL check returned invalid data.');
});
