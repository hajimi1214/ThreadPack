import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { test } from 'node:test';
import { issueMcpClient } from '../cli/mcp-client-registry';
import { hasExpectedTaskContinuation, inspectExpectedTaskContinuation, isMcpProbeRegistryAclFailure } from '../cli/mcp-client-probe';

test('MCP probe accepts only an unfinished confirmed task with explicit claim boundaries', () => {
  const packet = { structuredContent: {
    sourceVersion: 'a'.repeat(64),
    task: { id: 'task-1', category: 'task', status: 'confirmed', taskState: 'in-progress' },
    source: { messageFingerprint: 'b'.repeat(64), revisionFingerprint: 'c'.repeat(64), quoteFingerprint: 'd'.repeat(64) },
    continuation: { readOnly: true, claimRequiredForResult: true, externalClientIdentityVerified: false },
    activeClaim: { matchesConfiguredClientId: true, clientIdentityVerified: false, expiresAt: Date.now() + 60_000 },
  } };
  assert.equal(hasExpectedTaskContinuation(packet, 'task-1', 'a'.repeat(64)), true);
  assert.deepEqual(inspectExpectedTaskContinuation(packet, 'task-1', 'a'.repeat(64)), {
    fingerprints: { messageFingerprint: 'b'.repeat(64), revisionFingerprint: 'c'.repeat(64), quoteFingerprint: 'd'.repeat(64) },
  });
  assert.equal(hasExpectedTaskContinuation(packet, 'task-1', 'a'.repeat(64), true), true);
  assert.equal(hasExpectedTaskContinuation({ structuredContent: { ...packet.structuredContent,
    activeClaim: { matchesConfiguredClientId: false, clientIdentityVerified: false },
  } }, 'task-1', 'a'.repeat(64), true), false);
  assert.equal(hasExpectedTaskContinuation({ structuredContent: { ...packet.structuredContent, activeClaim: null } }, 'task-1', 'a'.repeat(64), true), false);
  assert.equal(hasExpectedTaskContinuation(packet, 'task-1', 'b'.repeat(64)), false);
  assert.equal(hasExpectedTaskContinuation(packet, 'task-2', 'a'.repeat(64)), false);
  assert.equal(inspectExpectedTaskContinuation({ structuredContent: { ...packet.structuredContent,
    source: { ...packet.structuredContent.source, quoteFingerprint: 'bad' },
  } }, 'task-1', 'a'.repeat(64)), null);
  assert.deepEqual(inspectExpectedTaskContinuation({ structuredContent: { ...packet.structuredContent, source: null } }, 'task-1', 'a'.repeat(64)), { fingerprints: null });
  assert.equal(hasExpectedTaskContinuation({ structuredContent: {
    sourceVersion: packet.structuredContent.sourceVersion,
    task: { id: 'task-1', category: 'task', status: 'needs-review' }, continuation: packet.structuredContent.continuation,
  } }, 'task-1', 'a'.repeat(64)), false);
  for (const taskState of ['done', 'blocked', undefined]) {
    assert.equal(hasExpectedTaskContinuation({ structuredContent: {
      sourceVersion: packet.structuredContent.sourceVersion,
      task: { id: 'task-1', category: 'task', status: 'confirmed', taskState },
      continuation: packet.structuredContent.continuation,
    } }, 'task-1', 'a'.repeat(64)), false);
  }
  assert.equal(hasExpectedTaskContinuation({ structuredContent: {
    sourceVersion: packet.structuredContent.sourceVersion,
    task: packet.structuredContent.task,
    continuation: { ...packet.structuredContent.continuation, claimRequiredForResult: false },
  } }, 'task-1', 'a'.repeat(64)), false);
});

test('MCP owned-task probe rejects expired and malformed lease deadlines', () => {
  const now = 1_800_000_000_000;
  const packet = { structuredContent: {
    sourceVersion: 'a'.repeat(64),
    task: { id: 'task-1', category: 'task', status: 'confirmed', taskState: 'in-progress' },
    source: null,
    continuation: { readOnly: true, claimRequiredForResult: true, externalClientIdentityVerified: false },
    activeClaim: { matchesConfiguredClientId: true, clientIdentityVerified: false, expiresAt: now + 1 },
  } };
  assert.equal(hasExpectedTaskContinuation(packet, 'task-1', 'a'.repeat(64), true, now), true);
  assert.equal(hasExpectedTaskContinuation(packet, 'task-1', 'a'.repeat(64), true, now + 1), false);
  for (const expiresAt of [now - 1, now, undefined, null, String(now + 1), NaN, Infinity, now + 0.5]) {
    const invalid = { structuredContent: { ...packet.structuredContent,
      activeClaim: { ...packet.structuredContent.activeClaim, expiresAt },
    } };
    assert.equal(hasExpectedTaskContinuation(invalid, 'task-1', 'a'.repeat(64), true, now), false);
    assert.equal(hasExpectedTaskContinuation(invalid, 'task-1', 'a'.repeat(64), false, now), true);
  }
});

test('MCP probe classifies only bounded registry ACL failures without exposing details', () => {
  assert.equal(isMcpProbeRegistryAclFailure('The MCP client registry ancestor directory is too broad or unstable (ancestorWriteRules=2).'), true);
  assert.equal(isMcpProbeRegistryAclFailure('The MCP client registry ACL is too broad or incomplete (otherAllowRules=1).'), true);
  assert.equal(isMcpProbeRegistryAclFailure('The MCP client registry is invalid or cannot be accessed securely.'), true);
  assert.equal(isMcpProbeRegistryAclFailure('The MCP process closed before the response.'), false);
  assert.equal(isMcpProbeRegistryAclFailure('The MCP client registry ancestor directory is too broad or unstable.', true), false);
});

test('Windows PowerShell forwards stdio to a native child without encoding', { skip: process.platform !== 'win32' }, async () => {
  const root = process.env.THREADPACK_MCP_PROBE_TEST_ROOT ?? tmpdir();
  await mkdir(root, { recursive: true });
  const folder = await mkdtemp(join(root, 'threadpack-mcp-stdio-'));
  const cliPath = join(folder, 'stdio-echo.cjs');
  const scriptPath = join(folder, 'native-stdio-test.ps1');
  const launcher = await readFile(resolve('scripts/windows/Run-ThreadPack-Mcp.ps1'), 'utf8');
  const launchStart = launcher.indexOf('$nativeArguments = @($cliPath) + @($mcpArguments | Select-Object -Skip 1)');
  const launchEndMarker = '\n} catch {';
  const launchEnd = launcher.indexOf(launchEndMarker, launchStart);

  try {
    assert.ok(launchStart >= 0 && launchEnd > launchStart, 'launcher direct-child block is present');
    const launchScript = launcher.slice(launchStart, launchEnd);
    assert.match(launchScript, /@\(\$mcpArguments \| Select-Object -Skip 1\)/);
    assert.match(launchScript, /& \$nodePath @nativeArguments/);
    assert.match(launchScript, /Push-Location -LiteralPath \$PSScriptRoot/);
    assert.match(launchScript, /Pop-Location/);
    assert.doesNotMatch(launchScript, /RedirectStandard(?:Input|Output|Error)\s*=\s*\$true/);
    await writeFile(cliPath, 'process.stdin.setEncoding("utf8"); process.stdin.on("data", data => process.stdout.write(JSON.stringify({ cwd: process.cwd(), data, token: process.env.THREADPACK_TEST_TOKEN, args: process.argv.slice(2) })));\n', 'utf8');
    await writeFile(scriptPath, [
      '$ErrorActionPreference = "Stop"',
      '$nodePath = $env:THREADPACK_RELAY_RUNTIME',
      '$cliPath = $env:THREADPACK_RELAY_CLI',
      "$mcpArguments = @('mcp', '--backup', 'fixture.jsonl')",
      '$payload = @{ tokenEnvironment = "THREADPACK_TEST_TOKEN"; token = $env:THREADPACK_TEST_TOKEN }',
      launchScript,
      'exit $LASTEXITCODE',
    ].join('\n'), 'utf8');
    const powershellPath = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const result = spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', scriptPath], {
      input: '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n', encoding: 'utf8', windowsHide: true, timeout: 10_000,
      env: { ...process.env, THREADPACK_RELAY_RUNTIME: process.execPath, THREADPACK_RELAY_CLI: cliPath, THREADPACK_TEST_TOKEN: 'A'.repeat(43) },
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { cwd: folder, data: '{"jsonrpc":"2.0","id":1,"method":"initialize"}\n',
      token: 'A'.repeat(43), args: ['--backup', 'fixture.jsonl'] });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('Windows authenticated launcher probe verifies a read-only shared snapshot', { skip: process.platform !== 'win32' }, async context => {
  const folder = await mkdtemp(join(process.env.THREADPACK_MCP_PROBE_TEST_ROOT ?? tmpdir(), 'threadpack-mcp-probe-'));
  const credentialsDirectory = join(folder, 'credentials');
  const registryPath = join(folder, 'clients.json');
  const backupPath = join(folder, 'project.jsonl');
  const credentialPath = join(credentialsDirectory, 'probe.dpapi');
  const launcherPath = resolve('scripts/windows/Run-ThreadPack-Mcp.ps1');
  const cliPath = join(folder, 'threadpack.mjs');
  const runtimePath = process.execPath;
  const clientId = 'probe-client';
  const projectId = 'probe-project';
  const tokenEnvironment = 'THREADPACK_PROBE_CLIENT_TOKEN';

  try {
    const powershellPath = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const aclScript = [
      "$ErrorActionPreference = 'Stop'",
      '$directory = $env:THREADPACK_PROBE_CREDENTIALS',
      '[System.IO.Directory]::CreateDirectory($directory) | Out-Null',
      '$current = [System.Security.Principal.WindowsIdentity]::GetCurrent().User',
      '$allowed = @($current, [System.Security.Principal.SecurityIdentifier]::new("S-1-5-18"), [System.Security.Principal.SecurityIdentifier]::new("S-1-5-32-544"))',
      'function Set-ProbeAcl([string]$Path, [bool]$Directory) {',
      '  $acl = if ($Directory) { [System.IO.Directory]::GetAccessControl($Path) } else { [System.IO.File]::GetAccessControl($Path) }',
      '  $acl.SetAccessRuleProtection($true, $false)',
      '  foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }',
      '  foreach ($sid in $allowed) {',
      '    if ($Directory) { $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow) }',
      '    else { $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.Security.AccessControl.AccessControlType]::Allow) }',
      '    [void]$acl.AddAccessRule($rule)',
      '  }',
      '  if ($Directory) { [System.IO.Directory]::SetAccessControl($Path, $acl) } else { [System.IO.File]::SetAccessControl($Path, $acl) }',
      '}',
      'Set-ProbeAcl $directory $true',
      'function Get-ProbeSha256([string]$Path) { $stream = [System.IO.File]::OpenRead($Path); $sha = [System.Security.Cryptography.SHA256]::Create(); try { [System.BitConverter]::ToString($sha.ComputeHash($stream)).Replace("-", "").ToLowerInvariant() } finally { $stream.Dispose(); $sha.Dispose() } }',
      '$payload = @{ format = "threadpack_dpapi_mcp_credential"; version = 2; clientId = $env:THREADPACK_PROBE_CLIENT_ID; projectId = $env:THREADPACK_PROBE_PROJECT_ID; tokenEnvironment = $env:THREADPACK_PROBE_TOKEN_ENV; token = $env:THREADPACK_PROBE_TOKEN; backupPath = $env:THREADPACK_PROBE_BACKUP; registryPath = $env:THREADPACK_PROBE_REGISTRY; launcherPath = [System.IO.Path]::GetFullPath($env:THREADPACK_PROBE_LAUNCHER); launcherSha256 = Get-ProbeSha256 $env:THREADPACK_PROBE_LAUNCHER; runtimePath = [System.IO.Path]::GetFullPath($env:THREADPACK_PROBE_RUNTIME); runtimeSha256 = Get-ProbeSha256 $env:THREADPACK_PROBE_RUNTIME; cliPath = [System.IO.Path]::GetFullPath($env:THREADPACK_PROBE_CLI); cliSha256 = Get-ProbeSha256 $env:THREADPACK_PROBE_CLI } | ConvertTo-Json -Compress',
      'Add-Type -AssemblyName System.Security',
      '$plain = [System.Text.UTF8Encoding]::new($false).GetBytes($payload)',
      '$protected = [System.Security.Cryptography.ProtectedData]::Protect($plain, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
      '[System.IO.File]::WriteAllText($env:THREADPACK_PROBE_CREDENTIAL, [Convert]::ToBase64String($protected) + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))',
      'Set-ProbeAcl $env:THREADPACK_PROBE_CREDENTIAL $false',
      '[Array]::Clear($plain, 0, $plain.Length)',
      '[Array]::Clear($protected, 0, $protected.Length)',
    ].join('\n');

    const securedRoot = execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from([
        "$ErrorActionPreference = 'Stop'",
        '$path = $env:THREADPACK_PROBE_ROOT',
        '$acl = [System.IO.Directory]::GetAccessControl($path)',
        '$acl.SetAccessRuleProtection($true, $false)',
        'foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }',
        '$allowed = @([System.Security.Principal.WindowsIdentity]::GetCurrent().User, [System.Security.Principal.SecurityIdentifier]::new("S-1-5-18"), [System.Security.Principal.SecurityIdentifier]::new("S-1-5-32-544"))',
        'foreach ($sid in $allowed) { $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow); [void]$acl.AddAccessRule($rule) }',
        '[System.IO.Directory]::SetAccessControl($path, $acl)',
      ].join('; '), 'utf16le').toString('base64')], {
      stdio: 'pipe', windowsHide: true, env: { ...process.env, THREADPACK_PROBE_ROOT: folder },
    });
    assert.equal(securedRoot.length, 0);
    const task = { id: 'probe-task', category: 'task', topic: 'Probe continuation',
      statement: 'Resume the locally shared task.', taskState: 'in-progress', origin: 'user', status: 'confirmed',
      evidence: [], conflictsWith: [], createdAt: 1, updatedAt: 1 };
    const backup = `${JSON.stringify({
      type: 'threadpack_project', version: 2, projectId, createdAt: 1,
      project: { name: 'Probe project', summary: '', importantNotes: '', createdAt: 1, updatedAt: 1 },
      sessionCount: 0, revisionCount: 0, factCount: 1,
    })}\n${JSON.stringify({ type: 'memory', fingerprint: createHash('sha256').update(JSON.stringify(task), 'utf8').digest('hex'), data: task })}\n`;
    await writeFile(backupPath, backup, 'utf8');
    let issued: Awaited<ReturnType<typeof issueMcpClient>>;
    try {
      issued = await issueMcpClient({ registryPath, id: clientId, projectId, allowCandidateUpdates: true, allowTaskCoordination: true });
    } catch (cause) {
      if (cause instanceof Error && /ancestor directory is too broad or unstable/.test(cause.message)) {
        context.skip('The Windows test root has writable ancestors and is rejected by the registry ACL policy. Set THREADPACK_MCP_PROBE_TEST_ROOT to an ACL-safe directory.');
        return;
      }
      throw cause;
    }
    await build({ entryPoints: [resolve('desktop/mcp-server-cli.ts')], outfile: cliPath, bundle: true, platform: 'node', format: 'esm', target: 'node20',
      define: { __THREADPACK_VERSION__: JSON.stringify('probe-test') } });
    const credentialEnvironment = {
      ...process.env, THREADPACK_PROBE_CREDENTIALS: credentialsDirectory, THREADPACK_PROBE_CREDENTIAL: credentialPath,
      THREADPACK_PROBE_ROOT: folder, THREADPACK_PROBE_CLIENT_ID: clientId, THREADPACK_PROBE_PROJECT_ID: projectId,
      THREADPACK_PROBE_TOKEN_ENV: tokenEnvironment, THREADPACK_PROBE_TOKEN: issued.token, THREADPACK_PROBE_BACKUP: backupPath,
      THREADPACK_PROBE_REGISTRY: registryPath, THREADPACK_PROBE_LAUNCHER: launcherPath, THREADPACK_PROBE_RUNTIME: runtimePath,
      THREADPACK_PROBE_CLI: cliPath,
    };
    execFileSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(aclScript, 'utf16le').toString('base64')], { stdio: 'pipe', windowsHide: true, env: credentialEnvironment });
    assert.match(await readFile(credentialPath, 'utf8'), /^[A-Za-z0-9+/]+=*\s*$/);

    const runProbeCli = (extraArguments: string[] = []) => spawnSync(process.execPath, [cliPath, 'mcp-client', 'probe',
      '--launcher', launcherPath, '--credential', credentialPath, '--registry', registryPath, '--backup', backupPath,
      '--project-id', projectId, '--id', clientId, '--client-token-env', tokenEnvironment, '--timeout-ms', '15000',
      ...extraArguments], { encoding: 'utf8', windowsHide: true, timeout: 20_000 });
    const writerProbe = runProbeCli(['--allow-candidate-updates', '--allow-task-coordination', '--expected-task-id', 'probe-task']);
    assert.equal(writerProbe.status, 0, writerProbe.stderr);
    const receipt = JSON.parse(writerProbe.stdout) as {
      status: string;
      transport: string;
      candidateUpdates: boolean;
      taskCoordination: boolean;
      sourceVersion: string;
      expectedTaskFingerprints: { messageFingerprint: string; revisionFingerprint: string; quoteFingerprint: string } | null;
      localClientPrincipalAuthenticated: boolean;
      externalClientIdentityVerified: boolean;
      expectedTaskAvailable: boolean | null;
    };
    assert.equal(receipt.status, 'ready');
    assert.equal(receipt.transport, 'stdio');
    assert.equal(receipt.candidateUpdates, true);
    assert.equal(receipt.taskCoordination, true);
    assert.match(receipt.sourceVersion, /^[a-f0-9]{64}$/);
    assert.equal(receipt.localClientPrincipalAuthenticated, true);
    assert.equal(receipt.externalClientIdentityVerified, false);
    assert.equal(receipt.expectedTaskAvailable, true);
    assert.equal(receipt.expectedTaskFingerprints, null);
    assert.ok(!writerProbe.stdout.includes(issued.token));
    assert.ok(!writerProbe.stderr.includes(issued.token));
    const readOnlyProbe = runProbeCli();
    assert.equal(readOnlyProbe.status, 0, readOnlyProbe.stderr);
    const readOnlyReceipt = JSON.parse(readOnlyProbe.stdout) as Record<string, unknown>;
    assert.equal(readOnlyReceipt.candidateUpdates, false);
    assert.equal(readOnlyReceipt.taskCoordination, false);

    const staleProbe = runProbeCli(['--allow-candidate-updates', '--allow-task-coordination',
      '--previous-source-version', String(receipt.sourceVersion), '--require-source-change']);
    assert.equal(staleProbe.status, 1);
    assert.match(staleProbe.stderr, /TP-MCP-PROBE-CONTINUATION/);
    assert.ok(!staleProbe.stderr.includes(issued.token));
  } finally {
    if (process.platform === 'win32') {
      spawnSync('icacls.exe', [folder, '/reset', '/T', '/C'], { encoding: 'utf8', windowsHide: true });
    }
    await rm(folder, { recursive: true, force: true });
  }
});
