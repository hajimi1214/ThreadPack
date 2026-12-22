const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { runDesktopMcpProbe } = require('./mcp-probe.cjs');

const testRoot = path.resolve(process.env.THREADPACK_TEST_TEMP_ROOT || os.tmpdir());
const fixtures = [];

test.after(async () => {
  for (const directory of fixtures) {
    assert.equal(path.dirname(directory), testRoot);
    assert.ok(path.basename(directory).startsWith('threadpack-mcp-probe-'));
    await fs.rm(directory, { recursive: true, force: true });
  }
});

async function createFixture(includeWriteTool = false) {
  await fs.mkdir(testRoot, { recursive: true });
  const directory = await fs.mkdtemp(path.join(testRoot, 'threadpack-mcp-probe-'));
  fixtures.push(directory);
  const scriptPath = path.join(directory, 'fake-mcp-server.mjs');
  const tools = [
    { name: 'threadpack_project_context' },
    { name: 'threadpack_project_tasks' },
    { name: 'threadpack_project_task_context' },
    ...(includeWriteTool ? [{ name: 'threadpack_project_submit_update' }] : []),
  ];
  const script = [
    "import { createInterface } from 'node:readline';",
    'const tools = ' + JSON.stringify(tools) + ';',
    'for await (const line of createInterface({ input: process.stdin })) {',
    '  const request = JSON.parse(line);',
    "  if (request.method === 'initialize') process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');",
    "  if (request.method === 'tools/list') process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { tools } }) + '\\n');",
    "  if (request.method === 'tools/call') process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { content: [{ type: 'text', text: 'PRIVATE_CONTEXT_SENTINEL' }], structuredContent: { sourceVersion: 'a'.repeat(64), localClientPrincipalAuthenticated: false, externalClientIdentityVerified: false, facts: [{ statement: 'PRIVATE_FACT_SENTINEL' }] } } }) + '\\n');",
    '}',
  ].join('\n');
  await fs.writeFile(scriptPath, script, 'utf8');
  return { directory, scriptPath };
}

test('packaged desktop probe performs a read-only MCP handshake and returns only a sanitized receipt', async () => {
  const { scriptPath } = await createFixture();
  const receipt = await runDesktopMcpProbe({ executablePath: process.execPath, serverPath: scriptPath,
    backupPath: path.join(testRoot, 'Project data', 'shared.jsonl'), projectId: 'project:one', timeoutMs: 15_000 });
  assert.deepEqual(receipt, { status: 'ready', projectId: 'project:one', sourceVersion: 'a'.repeat(64),
    readOnly: true, externalClientIdentityVerified: false });
  assert.doesNotMatch(JSON.stringify(receipt), /PRIVATE_CONTEXT_SENTINEL|PRIVATE_FACT_SENTINEL|shared\.jsonl/);
});

test('packaged desktop probe rejects any client write tool before reading project context', async () => {
  const { scriptPath } = await createFixture(true);
  await assert.rejects(runDesktopMcpProbe({ executablePath: process.execPath, serverPath: scriptPath,
    backupPath: path.join(testRoot, 'project.jsonl'), projectId: 'project:one', timeoutMs: 15_000 }),
  /read-only MCP check could not be completed/);
});

test('packaged desktop probe rejects non-absolute paths and invalid project IDs before process launch', async () => {
  const { scriptPath } = await createFixture();
  const spawnProcess = () => { throw new Error('The invalid request reached process launch.'); };
  await assert.rejects(runDesktopMcpProbe({ executablePath: process.execPath, serverPath: scriptPath,
    backupPath: 'relative.jsonl', projectId: 'project:one', timeoutMs: 15_000, spawnProcess }), /request is invalid/);
  await assert.rejects(runDesktopMcpProbe({ executablePath: process.execPath, serverPath: scriptPath,
    backupPath: path.join(testRoot, 'project.jsonl'), projectId: 'project:one\n', timeoutMs: 15_000, spawnProcess }), /request is invalid/);
});
