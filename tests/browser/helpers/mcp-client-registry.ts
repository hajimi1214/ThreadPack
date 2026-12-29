import { execFileSync } from 'node:child_process';
import { lstat, mkdir } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import type { TestInfo } from '@playwright/test';

export async function createTestMcpRegistryPath(testInfo: TestInfo, fileName: string): Promise<string> {
  const registryPath = testInfo.outputPath(fileName);
  let registryDirectory = join(dirname(registryPath), `${fileName}.private`);
  if (process.platform === 'win32') {
    const protectedRoot = process.env.THREADPACK_MCP_TEST_ROOT;
    if (!protectedRoot || !isAbsolute(protectedRoot)) {
      throw new Error('THREADPACK_MCP_TEST_ROOT must point to an ACL-protected Windows test root before creating a registry fixture.');
    }
    const rootInfo = await lstat(protectedRoot);
    if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) {
      throw new Error('THREADPACK_MCP_TEST_ROOT must be a regular protected directory.');
    }
    const testSegment = testInfo.parallelIndex + '-' + testInfo.retry + '-' + fileName;
    registryDirectory = join(protectedRoot, testSegment + '.private');
  }
  await mkdir(registryDirectory, { recursive: true });

  if (process.platform === 'win32') {
    const script = [
      "$ProgressPreference = 'SilentlyContinue'",
      "$ErrorActionPreference = 'Stop'",
      '$path = $env:THREADPACK_TEST_REGISTRY_DIRECTORY',
      '$acl = Get-Acl -LiteralPath $path',
      '$acl.SetAccessRuleProtection($true, $false)',
      'foreach ($rule in @($acl.Access)) { $acl.RemoveAccessRuleSpecific($rule) }',
      '$identities = @([System.Security.Principal.WindowsIdentity]::GetCurrent().User, (New-Object System.Security.Principal.SecurityIdentifier("S-1-5-18")), (New-Object System.Security.Principal.SecurityIdentifier("S-1-5-32-544")))',
      'foreach ($identity in $identities) { $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.Security.AccessControl.AccessControlType]::Allow); $acl.AddAccessRule($rule) }',
      'Set-Acl -LiteralPath $path -AclObject $acl',
    ].join('; ');
    const powershellPath = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text',
      '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
      encoding: 'utf8', timeout: 5_000, windowsHide: true,
      env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, THREADPACK_TEST_REGISTRY_DIRECTORY: registryDirectory },
    });
  }

  return join(registryDirectory, fileName);
}
