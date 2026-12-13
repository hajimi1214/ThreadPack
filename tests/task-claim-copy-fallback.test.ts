import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildTaskClaimMarkdown } from '../src/projects/task-claim-markdown';

type Fallback = { scope: string; read: unknown; contents: string };

const source = readFileSync(new URL('../src/projects/ProjectLibrary.tsx', import.meta.url), 'utf8');
const functionStart = source.indexOf('  async function copyTaskClaimHistoryMarkdown() {');
const functionEnd = source.indexOf('\n  function restoreBackup()', functionStart);
assert.ok(functionStart >= 0 && functionEnd > functionStart, 'copyTaskClaimHistoryMarkdown source must be available');
const copyFunctionSource = source.slice(functionStart, functionEnd);

function createHarness(clipboard: unknown) {
  let fallback: Fallback | null = null;
  const read = { phase: 'ready', projectId: 'project-a' };
  const selectionScopeRef = { current: { projectId: 'project-a', generation: 4 } };
  const context = {
    selectedProject: { id: 'project-a', name: 'Project A' },
    taskClaimsRecord: read,
    selectionGeneration: 4,
    taskClaimsRequestRef: { current: 8 },
    taskClaimsMarkdownScope: 'project-a-scope',
    taskClaimsMarkdownCopySequence: { current: 0 },
    taskClaimsTaskId: '',
    taskClaimsFullHistory: false,
    taskClaimSyncing: false,
    taskClaimsFilteredView: false,
    visibleTaskClaims: [],
    projectLibraryMounted: { current: true },
    currentSelection: (scope: { projectId: string; generation: number }) =>
      selectionScopeRef.current.projectId === scope.projectId && selectionScopeRef.current.generation === scope.generation,
    taskClaimsMarkdownScopeRef: { current: 'project-a-scope' },
    taskClaimsFullHistoryRef: { current: new Set<string>() },
    taskClaimsTaskFilterRef: { current: null as null | { projectId: string; generation: number; taskId: string } },
    selectionScopeRef,
    taskClaimsForExport: [],
    buildTaskClaimMarkdown,
    setTaskClaimsMarkdownFallback: (next: Fallback | null) => { fallback = next; },
    notify: () => {},
    t: { projectTaskClaimsMarkdownCopied: 'Copied' },
    navigator: { clipboard },
    Date: { now: () => 123 },
  };
  const copy = runInNewContext(`(${copyFunctionSource})`, context) as () => Promise<void>;
  return {
    context,
    copy,
    read,
    fallback: () => fallback,
  };
}

test('clipboard failure or absence produces the scoped Markdown fallback', async () => {
  for (const clipboard of [undefined, { writeText: async () => { throw new Error('Permission denied'); } }]) {
    const harness = createHarness(clipboard);
    await harness.copy();
    const fallback = harness.fallback();

    assert.equal(fallback?.scope, 'project-a-scope');
    assert.strictEqual(fallback?.read, harness.read);
    assert.equal(fallback?.contents, buildTaskClaimMarkdown({
      project: { id: 'project-a', name: 'Project A' }, claims: [], scope: 'recent', exportedAt: 123,
    }));
  }
});

test('a clipboard failure after the selection scope changes does not expose stale Markdown', async () => {
  let rejectWrite: ((reason: Error) => void) | undefined;
  const harness = createHarness({
    writeText: () => new Promise<void>((_resolve, reject) => { rejectWrite = reject; }),
  });
  const copy = harness.copy();

  assert.ok(rejectWrite, 'clipboard write should be pending');
  harness.context.selectionScopeRef.current = { projectId: 'project-b', generation: 5 };
  harness.context.taskClaimsMarkdownScopeRef.current = 'project-b-scope';
  rejectWrite(new Error('Permission denied'));
  await copy;

  assert.equal(harness.fallback(), null);
});

test('claim history copy does nothing while the shared lease is syncing', async () => {
  let writes = 0;
  const harness = createHarness({ writeText: async () => { writes++; } });
  harness.context.taskClaimSyncing = true;

  await harness.copy();

  assert.equal(writes, 0);
  assert.equal(harness.fallback(), null);
});
