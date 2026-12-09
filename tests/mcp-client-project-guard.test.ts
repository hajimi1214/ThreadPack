import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import {
  authenticateMcpClient, issueMcpClient, listMcpClients, listMcpClientsWithRevision,
  revokeMcpClient, rotateMcpClientToken, updateMcpClientPermissions,
} from '../cli/mcp-client-registry';

const mismatch = 'The MCP client does not belong to the requested project.';
const staleRevision = 'The MCP client registry changed after it was read.';
let folder: string;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'threadpack-client-project-guard-'));
  if (process.platform !== 'win32') return;
  const powershellPath = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = [
    "$ProgressPreference = 'SilentlyContinue'",
    "$ErrorActionPreference = 'Stop'",
    '$path = $env:THREADPACK_TEST_FOLDER',
    '$acl = Get-Acl -LiteralPath $path',
    '$acl.SetAccessRuleProtection($true, $false)',
    'foreach ($rule in @($acl.Access)) { $acl.RemoveAccessRuleSpecific($rule) }',
    '$identities = @([System.Security.Principal.WindowsIdentity]::GetCurrent().User, (New-Object System.Security.Principal.SecurityIdentifier("S-1-5-18")), (New-Object System.Security.Principal.SecurityIdentifier("S-1-5-32-544")))',
    'foreach ($identity in $identities) { $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.Security.AccessControl.AccessControlType]::Allow); $acl.AddAccessRule($rule) }',
    'Set-Acl -LiteralPath $path -AclObject $acl',
  ].join('; ');
  const secured = spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
    Buffer.from(script, 'utf16le').toString('base64')], {
    encoding: 'utf8', timeout: 10_000, windowsHide: true,
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, THREADPACK_TEST_FOLDER: folder },
  });
  assert.equal(secured.status, 0, 'The synthetic registry directory must have private Windows ACLs.');
});

after(async () => {
  if (!folder) return;
  for (const entry of await readdir(folder)) await unlink(join(folder, entry));
  await rmdir(folder);
});

async function issue(registryPath: string, id: string, projectId: string): Promise<string> {
  return (await issueMcpClient({ registryPath, id, projectId,
    allowCandidateUpdates: false, allowTaskCoordination: false })).token;
}

async function authenticate(registryPath: string, id: string, projectId: string, token: string): Promise<void> {
  await authenticateMcpClient({ registryPath, id, projectId, token,
    requireCandidateUpdates: false, requireTaskCoordination: false });
}

function runCommand(args: string[]) {
  const moduleUrl = new URL('../cli/mcp-client-registry.ts', import.meta.url).href;
  const script = `import { runMcpClientCommand } from ${JSON.stringify(moduleUrl)};
    try { await runMcpClientCommand(process.argv.slice(1)); }
    catch (error) { process.stderr.write(error instanceof Error ? error.message : 'Registry command failed.'); process.exitCode = 1; }`;
  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', script, '--', ...args], {
    encoding: 'utf8', timeout: 30_000, windowsHide: true,
  });
}

test('optional project guards protect the locked registry and preserve legacy lifecycle calls', async () => {
  const registryPath = join(folder, 'direct-registry.json');
  const projectA = 'Guard.Project:A';
  const projectB = 'guard.project:b';
  const tokenA = await issue(registryPath, 'client-a', projectA);
  const tokenB = await issue(registryPath, 'client-b', projectB);
  const original = await readFile(registryPath);

  for (const wrongProject of [projectB, 'guard.project:a']) {
    await assert.rejects(rotateMcpClientToken(registryPath, 'client-a', wrongProject), { message: mismatch });
    await assert.rejects(revokeMcpClient(registryPath, 'client-a', wrongProject), { message: mismatch });
    assert.ok((await readFile(registryPath)).equals(original), 'Rejected guarded operations must leave registry bytes unchanged.');
    await authenticate(registryPath, 'client-a', projectA, tokenA);
  }
  assert.deepEqual((await listMcpClients(registryPath, projectA)).map(client => client.id), ['client-a']);
  assert.deepEqual((await listMcpClients(registryPath, projectB)).map(client => client.id), ['client-b']);
  assert.deepEqual(await listMcpClients(registryPath, 'missing-project'), []);
  const legacyList = await listMcpClients(registryPath);
  assert.deepEqual(legacyList.map(client => client.id), ['client-a', 'client-b']);
  assert.ok(legacyList.every(client => !('tokenHash' in client) && !('token' in client)), 'Lists must omit secret material.');

  const rotated = await rotateMcpClientToken(registryPath, 'client-a', projectA);
  assert.ok(rotated.token !== tokenA, 'A valid guarded rotation must replace the token.');
  await assert.rejects(authenticate(registryPath, 'client-a', projectA, tokenA), /credential is invalid/);
  await authenticate(registryPath, 'client-a', projectA, rotated.token);
  const revoked = await revokeMcpClient(registryPath, 'client-a', projectA);
  assert.ok(revoked.revokedAt !== null);
  const revokedBytes = await readFile(registryPath);
  assert.equal((await revokeMcpClient(registryPath, 'client-a', projectA)).revokedAt, revoked.revokedAt);
  await assert.rejects(revokeMcpClient(registryPath, 'client-a', projectB), { message: mismatch });
  await assert.rejects(rotateMcpClientToken(registryPath, 'client-a', projectB), { message: mismatch });
  assert.ok((await readFile(registryPath)).equals(revokedBytes), 'Idempotent and wrong-project revocations must preserve the registry.');
  await assert.rejects(authenticate(registryPath, 'client-a', projectA, rotated.token), /credential is invalid/);

  const legacyRotation = await rotateMcpClientToken(registryPath, 'client-b');
  await assert.rejects(authenticate(registryPath, 'client-b', projectB, tokenB), /credential is invalid/);
  await authenticate(registryPath, 'client-b', projectB, legacyRotation.token);
  assert.ok((await revokeMcpClient(registryPath, 'client-b')).revokedAt !== null);
  assert.ok(!(await readdir(folder)).some(name => name.endsWith('.lock')), 'All completed operations must release their temporary locks.');
});

test('registry revisions reject stale revocation after any scoped or secret change', async () => {
  const registryPath = join(folder, 'revision-registry.json');
  const projectA = 'revision-project-a';
  await issue(registryPath, 'client-a', projectA);
  await issue(registryPath, 'client-b', 'revision-project-b');

  const initial = await listMcpClientsWithRevision(registryPath, projectA);
  assert.deepEqual(initial.clients.map(client => client.id), ['client-a']);
  assert.ok(initial.clients.every(client => !('tokenHash' in client)), 'Revision snapshots must not expose token hashes.');
  assert.match(initial.revision, /^[a-f0-9]{64}$/);

  const registry = JSON.parse(await readFile(registryPath, 'utf8')) as {
    clients: Array<{ id: string; projectId: string; tokenHash: string; updatedAt: number }>;
  };
  const otherProjectClient = registry.clients.find(client => client.id === 'client-b');
  assert.ok(otherProjectClient);
  const unchangedUpdatedAt = otherProjectClient.updatedAt;
  otherProjectClient.tokenHash = createHash('sha256').update('replacement synthetic token').digest('hex');
  const afterTokenHashChange = `${JSON.stringify(registry, null, 2)}\n`;
  await writeFile(registryPath, afterTokenHashChange, 'utf8');
  const tokenHashChangedBytes = await readFile(registryPath);
  assert.equal(otherProjectClient.updatedAt, unchangedUpdatedAt);
  await assert.rejects(revokeMcpClient(registryPath, 'client-a', projectA, initial.revision), { message: staleRevision });
  assert.ok((await readFile(registryPath)).equals(tokenHashChangedBytes), 'A stale refusal must not change registry bytes.');

  const afterHashSnapshot = await listMcpClientsWithRevision(registryPath, projectA);
  assert.notEqual(afterHashSnapshot.revision, initial.revision);
  const changedProjectRegistry = JSON.parse(await readFile(registryPath, 'utf8')) as typeof registry;
  const changedClient = changedProjectRegistry.clients.find(client => client.id === 'client-b');
  assert.ok(changedClient);
  changedClient.projectId = 'revision-project-c';
  await writeFile(registryPath, `${JSON.stringify(changedProjectRegistry, null, 2)}\n`, 'utf8');
  const projectChangedBytes = await readFile(registryPath);
  await assert.rejects(revokeMcpClient(registryPath, 'client-a', projectA, afterHashSnapshot.revision), { message: staleRevision });
  assert.ok((await readFile(registryPath)).equals(projectChangedBytes), 'A stale refusal after a project change must not save the registry.');

  const current = await listMcpClientsWithRevision(registryPath, projectA);
  assert.notEqual(current.revision, afterHashSnapshot.revision);
  const revoked = await revokeMcpClient(registryPath, 'client-a', projectA, current.revision);
  assert.ok(revoked.revokedAt !== null, 'A matching revision must allow the requested revocation.');
});

test('issue and rotate require the matching locked registry revision before changing credentials', async () => {
  const registryPath = join(folder, 'issue-rotate-revision-registry.json');
  const projectId = 'issue-rotate-project';
  const existing = await issueMcpClient({ registryPath, id: 'existing', projectId,
    allowCandidateUpdates: false, allowTaskCoordination: false });
  const initial = await listMcpClientsWithRevision(registryPath, projectId);
  await issue(registryPath, 'concurrent', projectId);
  const changedBytes = await readFile(registryPath);

  await assert.rejects(issueMcpClient({ registryPath, id: 'candidate', projectId,
    allowCandidateUpdates: false, allowTaskCoordination: false, expectedRevision: initial.revision }), { message: staleRevision });
  assert.ok((await readFile(registryPath)).equals(changedBytes), 'A stale issue must preserve registry bytes.');
  await assert.rejects(rotateMcpClientToken(registryPath, 'existing', projectId, initial.revision), { message: staleRevision });
  assert.ok((await readFile(registryPath)).equals(changedBytes), 'A stale rotation must preserve registry bytes.');

  const current = await listMcpClientsWithRevision(registryPath, projectId);
  const issued = await issueMcpClient({ registryPath, id: 'candidate', projectId,
    allowCandidateUpdates: false, allowTaskCoordination: false, expectedRevision: current.revision });
  await authenticate(registryPath, 'candidate', projectId, issued.token);
  const afterIssue = await listMcpClientsWithRevision(registryPath, projectId);
  const beforeDuplicate = await readFile(registryPath);
  await assert.rejects(issueMcpClient({ registryPath, id: 'candidate', projectId,
    allowCandidateUpdates: false, allowTaskCoordination: false, expectedRevision: afterIssue.revision }),
  { message: 'That MCP client ID already exists. Use rotate or revoke.' });
  assert.ok((await readFile(registryPath)).equals(beforeDuplicate), 'Duplicate issue must preserve registry bytes.');

  const rotated = await rotateMcpClientToken(registryPath, 'existing', projectId, afterIssue.revision);
  await assert.rejects(authenticate(registryPath, 'existing', projectId, existing.token), /credential is invalid/);
  await authenticate(registryPath, 'existing', projectId, rotated.token);
});

test('permission updates change grants under the locked project revision without rotating credentials', async () => {
  const registryPath = join(folder, 'permission-update-registry.json');
  const projectId = 'permission-update-project';
  const credential = await issueMcpClient({ registryPath, id: 'client-a', projectId,
    allowCandidateUpdates: false, allowTaskCoordination: false });
  const before = await listMcpClientsWithRevision(registryPath, projectId);

  const expanded = await updateMcpClientPermissions({ registryPath, id: 'client-a', projectId,
    candidateUpdates: true, taskCoordination: true, expectedRevision: before.revision });
  assert.deepEqual(expanded.permissions, { readProject: true, candidateUpdates: true, taskCoordination: true });
  assert.ok(!('tokenHash' in expanded) && !('token' in expanded));
  await authenticateMcpClient({ registryPath, id: 'client-a', projectId, token: credential.token,
    requireCandidateUpdates: true, requireTaskCoordination: true });

  const afterExpansion = await listMcpClientsWithRevision(registryPath, projectId);
  assert.notEqual(afterExpansion.revision, before.revision);
  const reduced = await updateMcpClientPermissions({ registryPath, id: 'client-a', projectId,
    candidateUpdates: false, taskCoordination: false, expectedRevision: afterExpansion.revision });
  assert.deepEqual(reduced.permissions, { readProject: true, candidateUpdates: false, taskCoordination: false });
  await authenticate(registryPath, 'client-a', projectId, credential.token);
  await assert.rejects(authenticateMcpClient({ registryPath, id: 'client-a', projectId, token: credential.token,
    requireCandidateUpdates: true, requireTaskCoordination: false }), /credential is invalid or lacks/);

  const afterReduction = await listMcpClientsWithRevision(registryPath, projectId);
  const unchangedBytes = await readFile(registryPath);
  const unchanged = await updateMcpClientPermissions({ registryPath, id: 'client-a', projectId,
    candidateUpdates: false, taskCoordination: false, expectedRevision: afterReduction.revision });
  assert.equal(unchanged.updatedAt, reduced.updatedAt, 'No-op permission updates must not advance the client timestamp.');
  assert.ok((await readFile(registryPath)).equals(unchangedBytes), 'No-op permission updates must not rewrite the registry.');
  assert.equal((await listMcpClientsWithRevision(registryPath, projectId)).revision, afterReduction.revision);
});

test('permission updates reject wrong-project, revoked, invalid, and stale requests without mutation', async () => {
  const registryPath = join(folder, 'permission-update-guards-registry.json');
  const projectId = 'permission-guard-project';
  const { token } = await issueMcpClient({ registryPath, id: 'client-a', projectId,
    allowCandidateUpdates: false, allowTaskCoordination: false });
  const initial = await listMcpClientsWithRevision(registryPath, projectId);
  const original = await readFile(registryPath);

  await assert.rejects(updateMcpClientPermissions({ registryPath, id: 'client-a', projectId: 'wrong-project',
    candidateUpdates: true, taskCoordination: true }), { message: mismatch });
  await assert.rejects(updateMcpClientPermissions({ registryPath, id: 'client-a', projectId,
    candidateUpdates: 'yes' as unknown as boolean, taskCoordination: false }), { message: 'Specify valid MCP client permissions.' });
  await assert.rejects(updateMcpClientPermissions({ registryPath, id: 'client-a', projectId,
    candidateUpdates: false, taskCoordination: false, expectedRevision: 'stale-revision' }), { message: staleRevision });
  assert.ok((await readFile(registryPath)).equals(original), 'Rejected requests must preserve registry bytes.');

  await issue(registryPath, 'concurrent', projectId);
  const changed = await readFile(registryPath);
  await assert.rejects(updateMcpClientPermissions({ registryPath, id: 'client-a', projectId,
    candidateUpdates: true, taskCoordination: false, expectedRevision: initial.revision }), { message: staleRevision });
  assert.ok((await readFile(registryPath)).equals(changed), 'A stale revision must not alter registry bytes.');
  await authenticate(registryPath, 'client-a', projectId, token);

  const current = await listMcpClientsWithRevision(registryPath, projectId);
  await revokeMcpClient(registryPath, 'client-a', projectId, current.revision);
  const revokedBytes = await readFile(registryPath);
  await assert.rejects(updateMcpClientPermissions({ registryPath, id: 'client-a', projectId,
    candidateUpdates: true, taskCoordination: true }), { message: 'The MCP client is not active.' });
  assert.ok((await readFile(registryPath)).equals(revokedBytes), 'A revoked client must not be reauthorized in place.');
});

test('CLI project guards scope client lists, reject cross-project writes without stdout, and retain old commands', async () => {
  const registryPath = join(folder, 'cli-registry.json');
  const token = await issue(registryPath, 'cli-a', 'cli-project-a');
  await issue(registryPath, 'cli-b', 'cli-project-b');
  const original = await readFile(registryPath);
  const args = [`--registry=${registryPath}`];

  for (const action of ['rotate', 'revoke']) {
    const rejected = runCommand([action, ...args, '--id', 'cli-a', '--project-id', 'cli-project-b']);
    assert.equal(rejected.status, 1, 'Cross-project CLI operations must fail.');
    assert.ok(rejected.stdout.length === 0, 'A rejected operation must not deliver an object or token.');
    assert.ok(rejected.stderr === mismatch, 'Project mismatch diagnostics must remain static.');
    assert.ok((await readFile(registryPath)).equals(original), 'Cross-project CLI rejection must preserve registry bytes.');
    await authenticate(registryPath, 'cli-a', 'cli-project-a', token);
  }
  const filtered = runCommand(['list', ...args, '--project-id', 'cli-project-a']);
  assert.equal(filtered.status, 0, 'Project-filtered list must succeed.');
  assert.ok(filtered.stderr.length === 0, 'Successful project-filtered listing must not emit diagnostics.');
  assert.deepEqual((JSON.parse(filtered.stdout) as { id: string }[]).map(client => client.id), ['cli-a']);
  assert.ok(!filtered.stdout.includes(token) && !filtered.stdout.includes('tokenHash'), 'CLI list must omit token material.');
  const empty = runCommand(['list', ...args, '--project-id', 'cli-project-absent']);
  assert.equal(empty.status, 0);
  const noClients: unknown = JSON.parse(empty.stdout);
  assert.ok(Array.isArray(noClients) && noClients.length === 0, 'A project with no clients must produce an empty list.');

  for (const action of ['list', 'rotate', 'revoke']) {
    for (const permission of ['--allow-candidate-updates', '--allow-task-coordination']) {
      const rejected = runCommand([action, ...args, ...(action === 'list' ? [] : ['--id', 'cli-a']),
        '--project-id', 'cli-project-a', permission]);
      assert.equal(rejected.status, 1, 'Only issue may accept permission-grant flags.');
      assert.ok(rejected.stdout.length === 0, 'Invalid permission combinations must not emit an object or token.');
    }
  }
  assert.ok((await readFile(registryPath)).equals(original), 'Invalid permission combinations must preserve registry bytes.');

  const rotated = runCommand(['rotate', ...args, '--id', 'cli-a', '--project-id', 'cli-project-a']);
  assert.equal(rotated.status, 0, 'Matching-project CLI rotation must succeed.');
  assert.ok(rotated.stderr.length === 0, 'Successful project-guarded rotation must not emit diagnostics.');
  const replacement = JSON.parse(rotated.stdout) as { token: string; tokenDelivery: string; projectId: string };
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(replacement.token), 'A successful rotation must deliver a valid token.');
  assert.equal(replacement.tokenDelivery, 'one-time-output');
  assert.equal(replacement.projectId, 'cli-project-a');
  await assert.rejects(authenticate(registryPath, 'cli-a', 'cli-project-a', token), /credential is invalid/);
  await authenticate(registryPath, 'cli-a', 'cli-project-a', replacement.token);
  const revoked = runCommand(['revoke', ...args, '--id', 'cli-a', '--project-id', 'cli-project-a']);
  assert.equal(revoked.status, 0, 'Matching-project CLI revocation must succeed.');
  assert.ok((JSON.parse(revoked.stdout) as { revokedAt: number | null }).revokedAt !== null);
  assert.ok(!revoked.stdout.includes(replacement.token) && !revoked.stdout.includes('tokenHash'));
  await assert.rejects(authenticate(registryPath, 'cli-a', 'cli-project-a', replacement.token), /credential is invalid/);

  const legacyList = runCommand(['list', ...args]);
  assert.equal(legacyList.status, 0);
  assert.equal((JSON.parse(legacyList.stdout) as unknown[]).length, 2);
  const legacyRotation = runCommand(['rotate', ...args, '--id', 'cli-b']);
  assert.equal(legacyRotation.status, 0, 'Existing unguarded rotation commands remain compatible.');
  assert.equal(runCommand(['revoke', ...args, '--id', 'cli-b']).status, 0);
});

test('explicit empty or invalid project IDs fail before registry access in APIs and CLI', async () => {
  const missingRegistry = join(folder, 'not-created.json');
  for (const invalid of ['', ' project-a', 'project-a ', 'project/a', 'project\n-a', 'project-a\n', 'project-a\r']) {
    await assert.rejects(listMcpClients(missingRegistry, invalid), { message: 'Use a valid exact project ID.' });
    await assert.rejects(listMcpClientsWithRevision(missingRegistry, invalid), { message: 'Use a valid exact project ID.' });
    await assert.rejects(rotateMcpClientToken(missingRegistry, 'client-a', invalid), { message: 'Use a valid exact project ID.' });
    await assert.rejects(revokeMcpClient(missingRegistry, 'client-a', invalid), { message: 'Use a valid exact project ID.' });
  }
  for (const action of ['list', 'rotate', 'revoke']) {
    const rejected = runCommand([action, '--registry', missingRegistry, ...(action === 'list' ? [] : ['--id', 'client-a']), '--project-id=']);
    assert.equal(rejected.status, 1);
    assert.ok(rejected.stdout.length === 0, 'Invalid project guards must not emit an object or token.');
    assert.ok(rejected.stderr === 'Use a valid exact project ID.', 'Invalid-project diagnostics must remain static.');
  }
  assert.ok(!(await readdir(folder)).some(name => name.startsWith('not-created.json')), 'Invalid guards must not create a registry or lock.');
});
