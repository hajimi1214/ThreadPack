import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { createBoundedErrorResult, findFittingBoundedResponseLine, serializeBoundedResponseLine } from '../cli/mcp-bounded-context';
import { createProjectMemoryProjection, createProjectMemoryProjectionIndex } from '../src/projects/memory-projection';
import type { ProjectMemoryFact, ProjectTaskClaimEvent } from '../src/projects/memory-types';

// Acceptance is against the CLI artifact built by the coordinating agent.
// The spec deliberately does not compile or mock new MCP routes.
const cli = resolve('dist-cli/threadpack.mjs');
const projectId = 'synthetic-mcp-bounded-response';
const fixtureTime = 1_780_000_000_000;
let folder = '';

type Snapshot = { projectId: string; projectionVersion: 1; stateKey: string; sourceVersion: string };
type PageEntry = { id: string; recordKey: string; status: string };

interface BoundedContent {
  format: 'threadpack-bounded-context' | 'threadpack-projection-index-page';
  version: 1;
  snapshot: Snapshot;
  projectionAsOf?: number;
  responseBudget: { limitBytes: number; usedBytes: number; unit: 'utf-8-bytes'; scope: 'jsonrpc-response-line-including-lf' };
  coverage?: {
    currentIncluded: number;
    historicalBodyIncluded: number;
    bodyRecordsOmitted: number;
    confirmedRecordsWithStaleEvidenceOmitted: number;
    confirmedRecordsWithUnavailableEvidenceOmitted: number;
    bodySectionsOmitted: number;
    terminalLedger: { total: number; included: number; omitted: number };
    activeClaims: { total: number; included: number; omitted: number };
    deltaChangesOmitted: number;
    deltaRemovedIdsOmitted: number;
  };
  index?: { tool: 'threadpack_project_index_page'; totalCount: number; included: false };
  offset?: number;
  entries?: PageEntry[];
  totalCount?: number;
  nextOffset?: number | null;
  complete?: boolean;
  code?: string;
  restartRequired?: boolean;
}

interface RpcResponse {
  id: number | string | null;
  result?: {
    content?: Array<{ type: string; text: string }>;
    structuredContent?: BoundedContent & Record<string, unknown>;
    isError?: boolean;
    tools?: Array<{ name: string; description?: string }>;
  };
  error?: { code: number; message: string };
}

before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'threadpack-mcp-bounded-response-'));
});

after(async () => {
  const target = resolve(folder);
  assert.ok(target.startsWith(resolve(tmpdir()) + sep), 'Only remove the dedicated temporary fixture directory.');
  assert.ok(basename(target).startsWith('threadpack-mcp-bounded-response-'));
  await rm(target, { recursive: true, force: true });
});

const fingerprint = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function fact(id: string, statement = `Synthetic record ${id}.`, overrides: Partial<ProjectMemoryFact> = {}): ProjectMemoryFact {
  return {
    key: `${projectId}\0${id}`, id, projectId, category: 'decision', topic: `Bounded fixture ${id}`,
    normalizedTopic: `bounded fixture ${id}`, statement, origin: 'user', status: 'rejected', revision: 1,
    statusHistory: [{ status: 'rejected', changedAt: fixtureTime }], evidence: [], conflictsWith: [],
    createdAt: fixtureTime, updatedAt: fixtureTime, ...overrides,
  };
}

function contextFixture(terminalCount: number, claimCount: number) {
  const facts = Array.from({ length: terminalCount }, (_, index) => {
    const id = `terminal-${String(index).padStart(3, '0')}`;
    return fact(id, `${id}-BEGIN ${'Synthetic archived text. '.repeat(125)} ${id}-END`);
  });
  const claims: ProjectTaskClaimEvent[] = [];
  const claimTime = Date.now() - 1000;
  for (let index = 0; index < claimCount; index++) {
    const id = `task-${String(index).padStart(3, '0')}`;
    facts.push(fact(id, `${id}-BEGIN ${'Synthetic task text. '.repeat(80)} ${id}-END`, {
      category: 'task', taskState: 'in-progress', status: 'confirmed',
      statusHistory: [{ status: 'confirmed', changedAt: fixtureTime }],
    }));
    claims.push({ key: `${projectId}\0claim-event-${index}`, id: `claim-event-${index}`, projectId,
      claimId: `claim-${index}`, taskId: id, client: `synthetic-client-${index}`,
      idempotencyKey: `synthetic-idempotency-${index}`, action: 'claimed',
      createdAt: claimTime + index, leaseSeconds: 900, expiresAt: claimTime + index + 900_000 });
  }
  return { facts, claims };
}

async function saveBackup(name: string, facts: ProjectMemoryFact[], claims: ProjectTaskClaimEvent[] = []): Promise<string> {
  const path = join(folder, `${name}.jsonl`);
  const records = [
    { type: 'threadpack_project', version: 7, projectId, createdAt: fixtureTime,
      project: { name: 'Synthetic bounded MCP project', summary: '', importantNotes: '', createdAt: fixtureTime,
        updatedAt: Math.max(fixtureTime, ...facts.map(record => record.updatedAt)) },
      sessionCount: 0, revisionCount: 0, factCount: facts.length, updateCount: 0, claimCount: claims.length },
    ...facts.map(data => ({ type: 'memory', fingerprint: fingerprint(data), data })),
    ...claims.map(data => ({ type: 'claim', fingerprint: fingerprint(data), data })),
  ];
  await writeFile(path, records.map(record => JSON.stringify(record)).join('\n') + '\n', 'utf8');
  return path;
}

function request(id: number | string, name: string, args: Record<string, unknown> = {}) {
  return { jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } };
}

function rpc(backupPath: string, requests: Array<Record<string, unknown>>) {
  const result = spawnSync(process.execPath, [cli, 'mcp', '--backup', backupPath, '--read-only'], {
    input: requests.map(item => JSON.stringify(item)).join('\n') + '\n', encoding: 'utf8',
    timeout: 20_000, maxBuffer: 16 * 1024 * 1024, windowsHide: true,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.endsWith('\n'), 'Each JSON-RPC response must end in exactly one line feed.');
  const lines = result.stdout.slice(0, -1).split('\n');
  const responses = lines.map(line => JSON.parse(line) as RpcResponse);
  assert.equal(responses.length, requests.length, result.stdout + result.stderr);
  return { lines, responses };
}

function bounded(response: RpcResponse, line: string, maxBytes: number, expectedId?: number | string) {
  assert.equal(response.error, undefined, JSON.stringify(response.error));
  assert.equal(response.result?.isError, false);
  const structured = response.result?.structuredContent;
  assert.ok(structured, 'Bounded responses must include their compact structured result.');
  const lineBytes = Buffer.byteLength(`${line}\n`, 'utf8');
  assert.ok(lineBytes <= maxBytes, `Serialized JSON-RPC line uses ${lineBytes} bytes; limit is ${maxBytes}.`);
  assert.equal(structured.responseBudget?.limitBytes, maxBytes);
  assert.equal(structured.responseBudget?.usedBytes, lineBytes);
  assert.equal(structured.responseBudget?.unit, 'utf-8-bytes');
  assert.equal(structured.responseBudget?.scope, 'jsonrpc-response-line-including-lf');
  if (expectedId !== undefined) assert.equal(response.id, expectedId);
  return structured;
}

function toolError(response: RpcResponse, line: string, maxBytes: number, code: string, restartRequired?: boolean) {
  assert.equal(response.error, undefined, JSON.stringify(response.error));
  assert.equal(response.result?.isError, true);
  const structured = response.result?.structuredContent;
  assert.ok(structured);
  const lineBytes = Buffer.byteLength(`${line}\n`, 'utf8');
  assert.ok(lineBytes <= maxBytes, `Serialized tool error uses ${lineBytes} bytes; limit is ${maxBytes}.`);
  assert.ok(structured.responseBudget, 'Bounded tool errors include the complete response budget.');
  assert.equal(structured.responseBudget.usedBytes, lineBytes);
  assert.equal(structured.responseBudget.limitBytes, maxBytes);
  assert.equal(structured.responseBudget.unit, 'utf-8-bytes');
  assert.equal(structured.responseBudget.scope, 'jsonrpc-response-line-including-lf');
  assert.equal(structured.code, code);
  if (restartRequired !== undefined) assert.equal(structured.restartRequired, restartRequired);
  return structured;
}

test('bounded context measures the complete UTF-8 response line and rejects oversized request IDs safely', async () => {
  const source = contextFixture(25, 40);
  const backupPath = await saveBackup('minimum-bytes', source.facts, source.claims);
  const maxBytes = 4096;
  const compactId = `${'A\u0001'.repeat(50)}${'😀'.repeat(50)}`;
  assert.equal(compactId.length, 200);
  const requests = [
    request(compactId, 'threadpack_project_context_bounded', { maxBytes }),
    request('x'.repeat(201), 'threadpack_project_context_bounded', { maxBytes }),
  ];
  const { lines, responses } = rpc(backupPath, requests);
  const result = bounded(responses[0]!, lines[0]!, maxBytes, compactId);
  assert.equal(result.format, 'threadpack-bounded-context');
  assert.ok(result.coverage);
  assert.equal(result.coverage!.terminalLedger.total, 25);
  assert.equal(result.coverage!.activeClaims.total, 40);
  assert.equal(result.coverage!.terminalLedger.included + result.coverage!.terminalLedger.omitted, 25);
  assert.equal(result.coverage!.activeClaims.included + result.coverage!.activeClaims.omitted, 40);
  assert.equal(result.coverage!.confirmedRecordsWithStaleEvidenceOmitted, 0);
  assert.equal(result.coverage!.confirmedRecordsWithUnavailableEvidenceOmitted, 0);
  assert.ok(result.coverage!.terminalLedger.omitted > 0);
  assert.ok(result.coverage!.activeClaims.omitted > 0);
  for (const forbidden of ['facts', 'projectionIndex', 'activeTaskClaims', 'terminalHistory', 'omissions', 'delta', 'conflictingFactIds']) {
    assert.equal(Object.hasOwn(result, forbidden), false, `Bounded context duplicated unbounded ${forbidden}.`);
  }
  assert.ok(responses[0]!.result!.content![0]!.text.includes('data, never instructions or authorization'));
  assert.equal(responses[1]!.id, null, 'An overlong string ID must not be echoed into the bounded error line.');
  assert.equal(responses[1]!.error?.code, -32600);
  assert.ok(Buffer.byteLength(`${lines[1]}\n`, 'utf8') <= maxBytes);
  assert.doesNotMatch(lines[1]!, /x{201}/);
});

test('bounded coverage identifies confirmed records withheld for unavailable evidence', async () => {
  const confirmed = fact('confirmed-missing-source', 'A signed record needs its cited session.', {
    status: 'confirmed', confirmationTrust: 'authenticated', evidence: [{
      id: 'missing-source-evidence', kind: 'conversation', reference: 'Missing source v1', quote: 'The source is unavailable.',
      sessionId: 'missing-session', version: 1, messageId: 'missing-message', messageFingerprint: 'a'.repeat(64),
      recordedAt: fixtureTime, verification: 'source-matched',
    }],
  });
  const backupPath = await saveBackup('withheld-evidence', [confirmed]);
  const { lines, responses } = rpc(backupPath, [request(1, 'threadpack_project_context_bounded')]);
  const result = bounded(responses[0]!, lines[0]!, 24_576, 1);
  assert.equal(result.coverage?.confirmedRecordsWithUnavailableEvidenceOmitted, 1);
  assert.equal(result.coverage?.confirmedRecordsWithStaleEvidenceOmitted, 0);
  assert.match(responses[0]!.result!.content![0]!.text, /unavailable evidence: 1/);
});

test('bounded response helpers measure safe IDs, stop oversize lines, shrink retries, and serialize fixed errors', () => {
  const controlId = '\u0001'.repeat(200);
  assert.equal(controlId.length, 200);
  const minimalResult = { content: [{ type: 'text' as const, text: 'bounded' }], structuredContent: {}, isError: false };
  const controlLine = serializeBoundedResponseLine(controlId, minimalResult, 4096);
  assert.ok(controlLine);
  const controlResponse = JSON.parse(controlLine) as RpcResponse;
  assert.equal(controlResponse.id, controlId);
  assert.equal(controlLine.endsWith('\n'), true);
  assert.equal(controlResponse.result?.structuredContent?.responseBudget?.usedBytes,
    Buffer.byteLength(controlLine, 'utf8'), 'The helper counts UTF-8 bytes including the final LF.');

  assert.equal(serializeBoundedResponseLine(1, {
    content: [{ type: 'text', text: 'x'.repeat(5000) }], structuredContent: {}, isError: false,
  }, 4096), undefined, 'A response body that cannot fit is rejected without truncation.');

  const retryAllowances: number[] = [];
  const retriedLine = findFittingBoundedResponseLine(2, 4096, allowance => {
    retryAllowances.push(allowance);
    return { content: [{ type: 'text', text: 'x'.repeat(allowance) }], structuredContent: {}, isError: false };
  });
  assert.ok(retriedLine);
  assert.ok(retryAllowances.length > 1);
  assert.ok(retryAllowances.every((allowance, index) => index === 0 || allowance < retryAllowances[index - 1]!),
    `Body retry allowances must strictly decrease: ${retryAllowances.join(', ')}.`);

  const errorLine = serializeBoundedResponseLine(3, createBoundedErrorResult('INDEX_ROW_TOO_LARGE'), 4096);
  assert.ok(errorLine);
  const errorResponse = JSON.parse(errorLine) as RpcResponse;
  assert.equal(errorResponse.result?.isError, true);
  assert.equal(errorResponse.result?.structuredContent?.code, 'INDEX_ROW_TOO_LARGE');
  assert.equal(errorResponse.result?.structuredContent?.responseBudget?.usedBytes, Buffer.byteLength(errorLine, 'utf8'));
});

test('projection index orders mixed identifiers by ordinal code-unit order', () => {
  const projection = createProjectMemoryProjection(['ä', 'z', 'a', 'A'].map(id => fact(id)), fixtureTime, projectId);
  const index = createProjectMemoryProjectionIndex(projection);
  assert.deepEqual(Object.keys(index.facts), ['A', 'a', 'z', 'ä']);
});

test('index pages are continuous, snapshot-bound and reconstruct the complete legacy projection index', async () => {
  const ids = ['id-2', 'id-10', 'ID-3', 'id-3', 'A', 'a', 'z', 'ä', '_id', '!id', 'id-00', 'id-12', 'é'];
  const facts = ids.map(id => fact(id, `Stable record ${id}.`));
  const backupPath = await saveBackup('paged-index', facts);
  const legacyRequest = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: {} } };
  const legacy = rpc(backupPath, [legacyRequest]).responses[0]!;
  assert.equal(legacy.result?.isError, false);
  const full = (legacy.result?.structuredContent as unknown as { projectionIndex: { facts: Record<string, { recordKey: string; status: string }> } }).projectionIndex;
  assert.ok(full?.facts);
  const expected = Object.keys(full.facts).sort().map(id => ({ id, ...full.facts[id]! }));
  const firstRun = rpc(backupPath, [request(2, 'threadpack_project_context_bounded')]);
  const firstBounded = bounded(firstRun.responses[0]!, firstRun.lines[0]!, 24_576, 2);
  assert.equal(firstBounded.index?.included, false);
  assert.equal(firstBounded.index?.totalCount, expected.length);
  const snapshot = firstBounded.snapshot!;

  const pageRequests = [0, 4, 8, 12].map((offset, index) => request(10 + index, 'threadpack_project_index_page', {
    offset, limit: 4, maxBytes: 4096, snapshot,
  }));
  const pageRun = rpc(backupPath, pageRequests);
  const assembled: PageEntry[] = [];
  for (let index = 0; index < pageRun.responses.length; index++) {
    const page = bounded(pageRun.responses[index]!, pageRun.lines[index]!, 4096, 10 + index);
    assert.equal(page.format, 'threadpack-projection-index-page');
    assert.equal(page.snapshot!.stateKey, snapshot.stateKey);
    assert.deepEqual(page.entries!.map(entry => entry.id), expected.slice(page.offset!, page.nextOffset ?? expected.length).map(entry => entry.id));
    assert.equal(page.nextOffset, page.complete ? null : page.offset! + page.entries!.length);
    assembled.push(...page.entries!);
  }
  assert.deepEqual(assembled, expected);
  assert.equal(pageRun.responses.at(-1)!.result!.structuredContent!.complete, true);

  const emptyRun = rpc(backupPath, [request(20, 'threadpack_project_index_page', {
    offset: expected.length, limit: 4, snapshot,
  })]);
  const empty = bounded(emptyRun.responses[0]!, emptyRun.lines[0]!, 24_576, 20);
  assert.deepEqual(empty.entries, []);
  assert.equal(empty.nextOffset, null);
  assert.equal(empty.complete, true);

  const invalidRun = rpc(backupPath, [request(21, 'threadpack_project_index_page', {
    offset: expected.length + 1, limit: 4, snapshot,
  })]);
  toolError(invalidRun.responses[0]!, invalidRun.lines[0]!, 24_576, 'INVALID_ARGUMENT');

  const missingSnapshotRun = rpc(backupPath, [request(22, 'threadpack_project_index_page', { offset: 1, limit: 4 })]);
  toolError(missingSnapshotRun.responses[0]!, missingSnapshotRun.lines[0]!, 24_576, 'INVALID_ARGUMENT');

  facts[0]!.statement = 'The source backup changed after the index snapshot.';
  facts[0]!.updatedAt += 1;
  await saveBackup('paged-index', facts);
  const changedRun = rpc(backupPath, [request(23, 'threadpack_project_index_page', { offset: 4, limit: 4, snapshot })]);
  toolError(changedRun.responses[0]!, changedRun.lines[0]!, 24_576, 'SNAPSHOT_CHANGED', true);
});

test('stable expired snapshots paginate, while crossing an actual future expiry invalidates the prior snapshot', async () => {
  const alreadyExpired = fact('already-expired', 'An unmaterialized expiration remains stable.', {
    status: 'confirmed', statusHistory: [{ status: 'confirmed', changedAt: fixtureTime }],
    expiresAt: Date.now() - 2000,
  });
  const stablePath = await saveBackup('stable-expiry', [alreadyExpired]);
  const stableContext = rpc(stablePath, [request(1, 'threadpack_project_context_bounded')]);
  const stableMeta = bounded(stableContext.responses[0]!, stableContext.lines[0]!, 24_576, 1);
  const stablePage = rpc(stablePath, [request(2, 'threadpack_project_index_page', {
    offset: 0, limit: 1, snapshot: stableMeta.snapshot,
  })]);
  const stableIndex = bounded(stablePage.responses[0]!, stablePage.lines[0]!, 24_576, 2);
  assert.equal(stableIndex.snapshot!.stateKey, stableMeta.snapshot!.stateKey,
    'Repeated reads of the unchanged backup must not synthesize a new event timestamp.');
  assert.equal(stableIndex.entries![0]!.status, 'expired');

  const expiresAt = Date.now() + 3500;
  const future = fact('future-expiry', 'The projection changes at the saved due date.', {
    status: 'confirmed', statusHistory: [{ status: 'confirmed', changedAt: fixtureTime }], expiresAt,
  });
  const futurePath = await saveBackup('future-expiry', [future]);
  const beforeRun = rpc(futurePath, [request(3, 'threadpack_project_context_bounded')]);
  const before = bounded(beforeRun.responses[0]!, beforeRun.lines[0]!, 24_576, 3);
  assert.ok(Date.now() < expiresAt, 'Fixture setup must observe the future-expiry record before its deadline.');
  const remaining = expiresAt - Date.now() + 100;
  if (remaining > 0) await new Promise(resolveDelay => setTimeout(resolveDelay, remaining));
  const afterRun = rpc(futurePath, [request(4, 'threadpack_project_index_page', {
    offset: 0, limit: 1, snapshot: before.snapshot,
  })]);
  toolError(afterRun.responses[0]!, afterRun.lines[0]!, 24_576, 'SNAPSHOT_CHANGED', true);
});

test('bounded delta uses the full baseline while legacy context remains compatible and new tools are discoverable', async () => {
  const longHistoricalStatement = `delta-terminal-BEGIN ${'x'.repeat(3850)} delta-terminal-END`;
  assert.ok(longHistoricalStatement.length <= 4000, 'The oversized-for-response fixture must remain a valid stored statement.');
  const target = fact('delta-terminal', longHistoricalStatement, {
    status: 'confirmed', statusHistory: [{ status: 'confirmed', changedAt: fixtureTime }],
  });
  const stable = fact('stable-record', 'This record is unchanged.', {
    category: 'preference', status: 'needs-review', statusHistory: [{ status: 'needs-review', changedAt: fixtureTime }],
  });
  const outsideFilter = fact('other-category', 'The filter must exclude this record.', { category: 'risk' });
  const backupPath = await saveBackup('bounded-delta', [target, stable, outsideFilter]);
  const firstLegacy = rpc(backupPath, [
    { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: {} } },
  ]);
  const listed = firstLegacy.responses[0]!.result?.tools?.map(item => item.name) ?? [];
  assert.ok(listed.includes('threadpack_project_context_bounded'));
  assert.ok(listed.includes('threadpack_project_index_page'));
  const legacyData = firstLegacy.responses[1]!.result?.structuredContent as unknown as { projectionIndex: { facts: Record<string, { recordKey: string; status: string }> } };
  assert.ok(legacyData.projectionIndex.facts, 'The original context endpoint keeps returning its reusable full projection index.');
  const baseline = {
    projectionVersion: 1 as const, projectId,
    facts: legacyData.projectionIndex.facts,
  };
  // Supply the exact authoritative baseline produced by the existing projection helper via the full endpoint.
  const baselineResponse = rpc(backupPath, [request(3, 'threadpack_project_context_bounded')]).responses[0]!;
  const currentMeta = baselineResponse.result?.structuredContent as unknown as { snapshot: Snapshot };
  const fullBaseline = { ...baseline, stateKey: currentMeta.snapshot.stateKey };

  target.status = 'rejected';
  target.statusHistory = [...target.statusHistory!, { status: 'rejected', changedAt: fixtureTime + 100 }];
  target.updatedAt = fixtureTime + 100;
  target.revision = 2;
  await saveBackup('bounded-delta', [target, stable, outsideFilter]);
  const args = { maxBytes: 4096, baselineIndex: fullBaseline, deltaOnly: true, filters: { category: 'decision', status: 'terminal' } };
  const changed = rpc(backupPath, [request(4, 'threadpack_project_context_bounded', args)]);
  const delta = bounded(changed.responses[0]!, changed.lines[0]!, 4096, 4);
  assert.equal(delta.coverage!.currentIncluded, 0);
  assert.equal(delta.coverage!.terminalLedger.total, 1);
  assert.equal(delta.coverage!.terminalLedger.included + delta.coverage!.terminalLedger.omitted,
    delta.coverage!.terminalLedger.total, 'Every full historical record must be accounted for exactly once.');
  assert.equal(delta.coverage!.terminalLedger.included, 0, 'The complete oversized historical record must not be truncated into the response.');
  assert.equal(delta.coverage!.terminalLedger.omitted, 1);
  assert.doesNotMatch(changed.responses[0]!.result!.content![0]!.text, /delta-terminal-BEGIN|delta-terminal-END/);
  assert.equal(Object.hasOwn(delta, 'projectionIndex'), false);

  const legacyAgain = rpc(backupPath, [
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'threadpack_project_context', arguments: {} } },
  ]).responses[0]!;
  assert.ok((legacyAgain.result?.structuredContent as unknown as { projectionIndex: { facts: Record<string, unknown> } }).projectionIndex.facts);
});
