import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';

test('Windows MCP client setup verifies its generated protected launcher before emitting config', { skip: process.platform !== 'win32' }, async () => {
  const root = await mkdtemp(join(process.env.THREADPACK_TEST_TEMP ?? tmpdir(), 'threadpack-setup-probe-'));
  const portableDirectory = join(root, 'portable');
  const dataDirectory = join(root, 'client-data');
  const backupPath = join(root, 'project.jsonl');
  const callsPath = join(root, 'cli-calls.jsonl');
  const setupPath = join(portableDirectory, 'Setup-ThreadPack-McpClient.ps1');
  const clientId = 'probe-client';
  const projectId = 'probe-project';
  const token = 'A'.repeat(43);
  const sourceVersion = 'b'.repeat(64);
  const previousSourceVersion = 'c'.repeat(64);
  const expectedConfirmedFactId = 'accepted-release-fact';
  const powershellPath = join(process.env.SystemRoot ?? 'C:\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const fakeCli = [
    "import { appendFileSync } from 'node:fs';",
    'const args = process.argv.slice(2);',
    'const value = flag => args[args.indexOf(flag) + 1];',
    'appendFileSync(process.env.THREADPACK_SETUP_CLI_CALLS, JSON.stringify(args) + "\\n");',
    'if (args[0] === "mcp") {',
    '  if (process.env.THREADPACK_CLIENT_TOKEN !== "' + token + '") process.exit(24);',
    '  process.stderr.write("SYNTHETIC_MCP_STDERR\\n");',
    '  let pending = ""; process.stdin.setEncoding("utf8");',
    '  process.stdin.on("data", chunk => { pending += chunk; let newline = pending.indexOf("\\n"); while (newline >= 0) {',
    '    const line = pending.slice(0, newline).trim(); pending = pending.slice(newline + 1); newline = pending.indexOf("\\n"); if (!line) continue;',
    '    const request = JSON.parse(line); if (!Object.hasOwn(request, "id")) continue; let result;',
    '    if (request.method === "initialize") result = { protocolVersion: "2024-11-05", capabilities: {}, serverInfo: { name: "stdio-fixture", version: "1" } };',
    '    else if (request.method === "tools/list") result = { tools: [{ name: "threadpack_project_context", inputSchema: { type: "object" } }] };',
    '    else if (request.method === "tools/call") result = { structuredContent: { sourceVersion: "' + sourceVersion + '", localClientPrincipalAuthenticated: true, facts: [] } };',
    '    else process.exit(25);',
    '    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result }) + "\\n");',
    '  } }); process.stdin.on("end", () => process.exit(23));',
    '} else if (args[0] !== "mcp-client") process.exit(2);',
    'else if (args[1] === "list") console.log("[]");',
    'else if (args[1] === "issue") console.log(JSON.stringify({ id: value("--id"), projectId: value("--project-id"), token: "' + token + '" }));',
    'else if (args[1] === "probe") { const factId = value("--expected-confirmed-fact-id"); console.log(JSON.stringify({ status: process.env.THREADPACK_SETUP_PROBE_STATUS || "ready", projectId: value("--project-id"), sourceVersion: "' + sourceVersion + '", previousSourceVersion: value("--previous-source-version") || null, sourceChanged: args.includes("--require-source-change") ? true : null, candidateUpdates: process.env.THREADPACK_SETUP_CANDIDATE_UPDATES === "false" ? false : args.includes("--allow-candidate-updates"), taskCoordination: args.includes("--allow-task-coordination"), expectedConfirmedFactId: factId || null, expectedConfirmed: factId ? process.env.THREADPACK_SETUP_EXPECTED_CONFIRMED !== "false" : null, localClientPrincipalAuthenticated: true, externalClientIdentityVerified: false })); }',
    'else if (args[1] === "revoke") console.log(JSON.stringify({ id: value("--id"), revoked: true }));',
    'else process.exit(2);',
  ].join('\n');

  try {
    await mkdir(portableDirectory);
    await copyFile(process.execPath, join(portableDirectory, 'node.exe'));
    await copyFile(resolve('scripts/windows/Run-ThreadPack-Mcp.ps1'), join(portableDirectory, 'Run-ThreadPack-Mcp.ps1'));
    await copyFile(resolve('scripts/windows/Setup-ThreadPack-McpClient.ps1'), setupPath);
    await writeFile(join(portableDirectory, 'threadpack.mjs'), fakeCli, 'utf8');
    await writeFile(backupPath, '{}\n', 'utf8');

    const result = spawnSync(powershellPath, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', setupPath,
      '-ProjectId', projectId, '-BackupPath', backupPath, '-ClientId', clientId,
      '-DataDirectory', dataDirectory, '-AllowCandidateUpdates', '-AllowTaskCoordination', '-VerifyLauncher', '-PreviousSourceVersion', previousSourceVersion,
      '-RequireSourceChange', '-ExpectedConfirmedFactId', expectedConfirmedFactId,
    ], {
      encoding: 'utf8', windowsHide: true,
      env: { ...process.env, THREADPACK_SETUP_CLI_CALLS: callsPath, TEMP: root, TMP: root },
    });
    assert.equal(result.status, 0, (result.stdout ?? '') + '\n' + (result.stderr ?? ''));
    assert.match(result.stderr ?? '', new RegExp('sourceVersion=' + sourceVersion));
    assert.match(result.stderr ?? '', /externalClientIdentityVerified=false/);
    assert.doesNotMatch(result.stdout ?? '', new RegExp(token));

    const configuration = JSON.parse(result.stdout ?? '') as { mcpServers?: { threadpack?: { args?: string[] } } };
    const generatedArguments = configuration.mcpServers?.threadpack?.args ?? [];
    assert.ok(generatedArguments.includes('--client-id'));
    assert.ok(generatedArguments.includes(clientId));
    assert.ok(generatedArguments.includes('--client-token-env'));
    assert.ok(generatedArguments.includes('THREADPACK_CLIENT_TOKEN'));
    assert.ok(generatedArguments.includes('--allow-candidate-updates'));
    assert.ok(generatedArguments.includes('--allow-task-coordination'));

    const calls = (await readFile(callsPath, 'utf8')).trim().split(/\r?\n/).map(line => JSON.parse(line) as string[]);
    const probe = calls.find(args => args[0] === 'mcp-client' && args[1] === 'probe');
    assert.ok(probe);
    for (const [flag, expected] of [
      ['--launcher', join(dataDirectory, 'credentials', 'Run-' + clientId + '-ThreadPack-Mcp.ps1')],
      ['--credential', join(dataDirectory, 'credentials', clientId + '.dpapi')],
      ['--registry', join(dataDirectory, 'clients.json')],
      ['--backup', backupPath], ['--project-id', projectId], ['--id', clientId],
      ['--client-token-env', 'THREADPACK_CLIENT_TOKEN'],
      ['--previous-source-version', previousSourceVersion], ['--expected-confirmed-fact-id', expectedConfirmedFactId],
    ]) {
      assert.equal(probe[probe.indexOf(flag) + 1], expected);
    }
    assert.ok(probe.includes('--require-source-change'));
    assert.ok(probe.includes('--allow-candidate-updates'));
    assert.ok(probe.includes('--allow-task-coordination'));
    const credential = await readFile(join(dataDirectory, 'credentials', clientId + '.dpapi'), 'utf8');
    assert.doesNotMatch(credential, new RegExp(token));

    const launcherPath = join(dataDirectory, 'credentials', 'Run-' + clientId + '-ThreadPack-Mcp.ps1');
    const launcherProbe = spawnSync(powershellPath, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', launcherPath,
      join(dataDirectory, 'credentials', clientId + '.dpapi'), 'mcp', '--backup', backupPath,
      '--project-id', projectId, '--client-id', clientId, '--client-registry', join(dataDirectory, 'clients.json'),
      '--client-token-env', 'THREADPACK_CLIENT_TOKEN',
    ], {
      input: [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', clientInfo: { name: 'stdio-test', version: '1' }, capabilities: {} } }),
        JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
        JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: { budget: 1000 } } }),
      ].join('\n') + '\n',
      encoding: 'utf8', windowsHide: true, timeout: 20_000,
      env: { ...process.env, THREADPACK_SETUP_CLI_CALLS: callsPath, TEMP: root, TMP: root },
    });
    assert.equal(launcherProbe.status, 23, launcherProbe.stderr);
    const forwardedResponses = (launcherProbe.stdout ?? '').trim().split(/\r?\n/).map(line => JSON.parse(line) as { id: number });
    assert.deepEqual(forwardedResponses.map(response => response.id), [1, 2, 3]);
    assert.ok(!(launcherProbe.stdout ?? '').includes('SYNTHETIC_MCP_STDERR'));
    assert.match(launcherProbe.stderr ?? '', /SYNTHETIC_MCP_STDERR/);
    assert.doesNotMatch((launcherProbe.stdout ?? '') + (launcherProbe.stderr ?? ''), new RegExp(token));

    const interactiveLauncher = spawn(powershellPath, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', launcherPath,
      join(dataDirectory, 'credentials', clientId + '.dpapi'), 'mcp', '--backup', backupPath,
      '--project-id', projectId, '--client-id', clientId, '--client-registry', join(dataDirectory, 'clients.json'),
      '--client-token-env', 'THREADPACK_CLIENT_TOKEN',
    ], {
      windowsHide: true,
      env: { ...process.env, THREADPACK_SETUP_CLI_CALLS: callsPath, TEMP: root, TMP: root },
    });
    let interactivePending = '';
    let interactiveStderr = '';
    const interactiveResponses: Array<{ id?: number }> = [];
    const responseWaiters: Array<(response: { id?: number }) => void> = [];
    interactiveLauncher.stdout.setEncoding('utf8');
    interactiveLauncher.stderr.setEncoding('utf8');
    interactiveLauncher.stdout.on('data', (chunk: string) => {
      interactivePending += chunk;
      let newline = interactivePending.indexOf('\n');
      while (newline >= 0) {
        const line = interactivePending.slice(0, newline).trim();
        interactivePending = interactivePending.slice(newline + 1);
        if (line) {
          const response = JSON.parse(line) as { id?: number };
          const waiter = responseWaiters.shift();
          if (waiter) waiter(response);
          else interactiveResponses.push(response);
        }
        newline = interactivePending.indexOf('\n');
      }
    });
    interactiveLauncher.stderr.on('data', (chunk: string) => { interactiveStderr += chunk; });
    const waitForResponse = (id: number) => new Promise<{ id?: number }>((resolveResponse, rejectResponse) => {
      const existingIndex = interactiveResponses.findIndex(response => response.id === id);
      if (existingIndex >= 0) {
        resolveResponse(interactiveResponses.splice(existingIndex, 1)[0]!);
        return;
      }
      const timeout = setTimeout(() => rejectResponse(new Error('Timed out waiting for MCP response ' + id + '; stdout buffer: ' + interactivePending + '; stderr: ' + interactiveStderr)), 10_000);
      responseWaiters.push(response => {
        clearTimeout(timeout);
        if (response.id !== id) rejectResponse(new Error('Received unexpected MCP response ' + response.id));
        else resolveResponse(response);
      });
    });
    try {
      const sendRequest = async (request: Record<string, unknown>, id: number) => {
        const response = waitForResponse(id);
        interactiveLauncher.stdin.write(JSON.stringify(request) + '\n');
        await response;
      };
      await sendRequest({ jsonrpc: '2.0', id: 11, method: 'initialize', params: { protocolVersion: '2024-11-05', clientInfo: { name: 'interactive-test', version: '1' }, capabilities: {} } }, 11);
      interactiveLauncher.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
      await sendRequest({ jsonrpc: '2.0', id: 12, method: 'tools/list', params: {} }, 12);
      await sendRequest({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: { budget: 1000 } } }, 13);
      interactiveLauncher.stdin.end();
      const interactiveExit = await new Promise<number | null>((resolveExit, rejectExit) => {
        interactiveLauncher.once('error', rejectExit);
        interactiveLauncher.once('exit', code => resolveExit(code));
      });
      assert.equal(interactiveExit, 23, interactiveStderr);
      assert.match(interactiveStderr, /SYNTHETIC_MCP_STDERR/);
      assert.doesNotMatch(interactiveStderr, new RegExp(token));
    } finally {
      if (interactiveLauncher.exitCode === null) interactiveLauncher.kill();
    }

    const failedClientId = 'probe-failure';
    const failedDataDirectory = join(root, 'failed-client-data');
    const failed = spawnSync(powershellPath, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', setupPath,
      '-ProjectId', projectId, '-BackupPath', backupPath, '-ClientId', failedClientId,
      '-DataDirectory', failedDataDirectory, '-VerifyLauncher', '-ExpectedConfirmedFactId', 'missing-fact',
    ], {
      encoding: 'utf8', windowsHide: true,
      env: { ...process.env, THREADPACK_SETUP_CLI_CALLS: callsPath, THREADPACK_SETUP_EXPECTED_CONFIRMED: 'false', TEMP: root, TMP: root },
    });
    assert.notEqual(failed.status, 0);
    assert.equal(failed.stdout?.trim() ?? '', '');
    assert.doesNotMatch((failed.stdout ?? '') + (failed.stderr ?? ''), new RegExp(token));
    await assert.rejects(access(join(failedDataDirectory, 'credentials', failedClientId + '.dpapi')), { code: 'ENOENT' });
    await assert.rejects(access(join(failedDataDirectory, 'credentials', 'Run-' + failedClientId + '-ThreadPack-Mcp.ps1')), { code: 'ENOENT' });
    const finalCalls = (await readFile(callsPath, 'utf8')).trim().split(/\r?\n/).map(line => JSON.parse(line) as string[]);
    assert.ok(finalCalls.some(args => args[0] === 'mcp-client' && args[1] === 'revoke' && args[args.indexOf('--id') + 1] === failedClientId));

    const failedPermissionClientId = 'probe-permission-failure';
    const failedPermissionDataDirectory = join(root, 'failed-permission-client-data');
    const failedPermission = spawnSync(powershellPath, [
      '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', setupPath,
      '-ProjectId', projectId, '-BackupPath', backupPath, '-ClientId', failedPermissionClientId,
      '-DataDirectory', failedPermissionDataDirectory, '-AllowCandidateUpdates', '-VerifyLauncher',
    ], {
      encoding: 'utf8', windowsHide: true,
      env: { ...process.env, THREADPACK_SETUP_CLI_CALLS: callsPath, THREADPACK_SETUP_CANDIDATE_UPDATES: 'false', TEMP: root, TMP: root },
    });
    assert.notEqual(failedPermission.status, 0);
    assert.equal(failedPermission.stdout?.trim() ?? '', '');
    assert.doesNotMatch((failedPermission.stdout ?? '') + (failedPermission.stderr ?? ''), new RegExp(token));
    await assert.rejects(access(join(failedPermissionDataDirectory, 'credentials', failedPermissionClientId + '.dpapi')), { code: 'ENOENT' });
    await assert.rejects(access(join(failedPermissionDataDirectory, 'credentials', 'Run-' + failedPermissionClientId + '-ThreadPack-Mcp.ps1')), { code: 'ENOENT' });
    const allCalls = (await readFile(callsPath, 'utf8')).trim().split(String.fromCharCode(10)).map(line => JSON.parse(line) as string[]);
    assert.ok(allCalls.some(args => args[0] === 'mcp-client' && args[1] === 'revoke' && args[args.indexOf('--id') + 1] === failedPermissionClientId));
  } finally {
    if (process.platform === 'win32') {
      spawnSync('icacls.exe', [root, '/reset', '/T', '/C'], { encoding: 'utf8', windowsHide: true });
    }
    await rm(root, { recursive: true, force: true });
  }
});
