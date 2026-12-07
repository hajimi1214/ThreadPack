import { test, expect } from '@playwright/test';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import type { Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

interface BrowserMemoryFact {
  id: string;
  revision: number;
  updatedAt: number;
  evidence: Array<{ id: string }>;
  conflictsWith?: string[];
}

interface BrowserProject {
  id: string;
}

interface BrowserSession {
  sessionId: string;
  version: number;
}

interface StoreApi {
  createProject(name: string): Promise<BrowserProject>;
  saveProjectSession(projectId: string, input: {
    title: string;
    sourceName: string;
    platform: string;
    sourceId: string;
    format: string;
    messageCount: number;
    content: string;
  }): Promise<BrowserSession>;
  createProjectMemoryFact(projectId: string, input: Record<string, unknown>): Promise<BrowserMemoryFact>;
}

interface StoreTestWindow extends Window {
  __loadThreadpackStore?: () => Promise<StoreApi>;
  __userMemoryInput?: (topic: string, evidence: Array<Record<string, unknown>>) => Record<string, unknown>;
  __countThreadpackMemoryFacts?: (projectId: string) => Promise<number>;
  __attemptThreadpackFact?: (projectId: string, input: Record<string, unknown>) => Promise<{
    error: string;
    before: number;
    after: number;
  }>;
  __duplicateThreadpackEvidenceId?: (projectId: string, factId: string) => Promise<void>;
}

interface RevisionReadMetrics {
  sourceEvidenceCount: number;
  sessionGets: number;
  revisionGets: number;
  revisionDigestCount: number;
  messageLineParseCount: number;
  elapsedMs: number;
  newFactId: string;
  projectFactCount: number;
  newFactConflictCount: number;
}

let storeServer: ViteDevServer | undefined;
let storeServerUrl = '';

test.beforeAll(async () => {
  const testPagePlugin: Plugin = {
    name: 'threadpack-memory-store-test-page',
    configureServer(server) {
      server.middlewares.use('/__threadpack-memory-store-test__', (_request, response) => {
        response.statusCode = 200;
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.end('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
      });
    },
  };

  storeServer = await createServer({
    configFile: false,
    root: process.cwd(),
    appType: 'custom',
    logLevel: 'error',
    plugins: [testPagePlugin],
    server: { host: '127.0.0.1', port: 0, strictPort: false, hmr: false },
  });
  await storeServer.listen();

  const address = storeServer.httpServer?.address();
  if (!address || typeof address === 'string') throw new Error('The memory store test server did not bind to a local port.');
  storeServerUrl = `http://127.0.0.1:${address.port}/`;
});

test.afterAll(async () => {
  await storeServer?.close();
  storeServer = undefined;
});

async function openStoreHarness(page: Page): Promise<void> {
  if (!storeServerUrl) throw new Error('The memory store test server is not available.');
  await page.goto(new URL('__threadpack-memory-store-test__', storeServerUrl).toString());
  await page.evaluate((moduleUrl) => {
    const testWindow = window as StoreTestWindow;
    const importModule = new Function('url', 'return import(url)') as (url: string) => Promise<StoreApi>;
    let storePromise: Promise<StoreApi> | undefined;

    const loadStore = () => storePromise ??= importModule(moduleUrl);

    const openDatabase = () => new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('threadpack-project-library');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Could not open the project database.'));
    });

    testWindow.__loadThreadpackStore = loadStore;
    testWindow.__userMemoryInput = (topic, evidence) => ({
      category: 'decision', topic, statement: `Synthetic statement for ${topic}`,
      origin: 'user', status: 'needs-review', evidence,
    });
    testWindow.__countThreadpackMemoryFacts = async projectId => {
      const database = await openDatabase();
      try {
        const transaction = database.transaction(['memory'], 'readonly');
        const done = new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error ?? new Error('The memory read was aborted.'));
          transaction.onerror = () => reject(transaction.error ?? new Error('The memory read failed.'));
        });
        const rows = new Promise<unknown[]>((resolve, reject) => {
          const request = transaction.objectStore('memory').index('projectId').getAll(IDBKeyRange.only(projectId));
          request.onsuccess = () => resolve(request.result as unknown[]);
          request.onerror = () => reject(request.error ?? new Error('Could not read project memory.'));
        });
        const result = await rows;
        await done;
        return result.length;
      } finally {
        database.close();
      }
    };

    testWindow.__attemptThreadpackFact = async (projectId, input) => {
      const store = await loadStore();
      const countMemoryFacts = testWindow.__countThreadpackMemoryFacts!;
      const before = await countMemoryFacts(projectId);
      let error = '';
      try {
        await store.createProjectMemoryFact(projectId, input);
      } catch (caught) {
        error = caught instanceof Error ? caught.message : String(caught);
      }
      const after = await countMemoryFacts(projectId);
      return { error, before, after };
    };

    testWindow.__duplicateThreadpackEvidenceId = async (projectId, factId) => {
      const database = await openDatabase();
      try {
        const transaction = database.transaction(['memory'], 'readwrite');
        const done = new Promise<void>((resolve, reject) => {
          transaction.oncomplete = () => resolve();
          transaction.onabort = () => reject(transaction.error ?? new Error('The memory mutation was aborted.'));
          transaction.onerror = () => reject(transaction.error ?? new Error('The memory mutation failed.'));
        });
        const store = transaction.objectStore('memory');
        const request = store.get(`${projectId}\0${factId}`);
        request.onsuccess = () => {
          const fact = request.result as BrowserMemoryFact | undefined;
          if (!fact || fact.evidence.length < 2) {
            transaction.abort();
            return;
          }
          fact.evidence[1]!.id = fact.evidence[0]!.id;
          store.put(fact);
        };
        request.onerror = () => transaction.abort();
        await done;
      } finally {
        database.close();
      }
    };
  }, new URL('src/projects/store.ts', storeServerUrl).toString());
}

test('measures repeated preparation work for retained citations sharing a saved revision', async ({ page }) => {
  test.setTimeout(120_000);
  await openStoreHarness(page);

  const metrics = await page.evaluate(async () => {
    const testWindow = window as StoreTestWindow;
    const store = await testWindow.__loadThreadpackStore!();
    const project = await store.createProject('Revision read cache diagnostic');
    const messages = [
      'First synthetic message cited by the retained fact.',
      'Second synthetic message cited by the retained fact.',
      'Third synthetic message cited by the retained fact.',
    ];
    const content = messages.map((message, index) => JSON.stringify({
      id: `message-${index + 1}`, role: 'user', content: message,
    })).join('\n') + '\n';
    const session = await store.saveProjectSession(project.id, {
      title: 'Repeated revision fixture', sourceName: 'repeated-revision.jsonl', platform: 'generic',
      sourceId: 'repeated-revision-fixture', format: 'Messages JSON export',
      messageCount: messages.length, content,
    });
    const sourceFact = await store.createProjectMemoryFact(project.id, {
      ...testWindow.__userMemoryInput!('Retained source', messages.map((message, index) => ({
        kind: 'conversation', reference: `Revision v1 message-${index + 1}`, quote: message,
        sessionId: session.sessionId, version: session.version, messageId: `message-${index + 1}`,
      }))),
    });

    let sessionGets = 0;
    let revisionGets = 0;
    let revisionDigestCount = 0;
    let messageLineParseCount = 0;
    const expectedSessionKey = `${project.id}\0${session.sessionId}`;
    const expectedMessageLines = new Set(content.trimEnd().split('\n'));
    const expectedContentBytes = new TextEncoder().encode(content);

    const idbPrototype = IDBObjectStore.prototype;
    const originalGet = idbPrototype.get;
    idbPrototype.get = function (key: IDBValidKey | IDBKeyRange) {
      if (this.name === 'sessions' && key === expectedSessionKey) sessionGets++;
      if (this.name === 'revisions' && Array.isArray(key)
        && key[0] === project.id && key[1] === session.sessionId && key[2] === session.version) revisionGets++;
      return originalGet.call(this, key);
    };

    const originalParse = JSON.parse;
    JSON.parse = function (text: string, reviver?: (this: unknown, key: string, value: unknown) => unknown) {
      if (typeof text === 'string' && expectedMessageLines.has(text)) messageLineParseCount++;
      return originalParse.call(JSON, text, reviver);
    };

    const subtlePrototype = Object.getPrototypeOf(crypto.subtle) as SubtleCrypto;
    const digestDescriptor = Object.getOwnPropertyDescriptor(subtlePrototype, 'digest');
    if (!digestDescriptor || typeof digestDescriptor.value !== 'function') {
      throw new Error('Could not instrument Web Crypto digest calls.');
    }
    Object.defineProperty(subtlePrototype, 'digest', {
      ...digestDescriptor,
      value: function (this: SubtleCrypto, algorithm: AlgorithmIdentifier, data: BufferSource) {
        let bytes: Uint8Array | undefined;
        if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
        else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        if (algorithm === 'SHA-256' && bytes?.byteLength === expectedContentBytes.byteLength
          && bytes.every((value, index) => value === expectedContentBytes[index])) {
          revisionDigestCount++;
        }
        return digestDescriptor.value.call(this, algorithm, data);
      },
    });

    const start = performance.now();
    let newFact: BrowserMemoryFact;
    try {
      newFact = await store.createProjectMemoryFact(project.id, {
        category: 'decision', topic: 'Retained revision copy',
        statement: 'A new fact keeps citations from the same saved revision.',
        origin: 'user', status: 'needs-review', evidence: [],
        evidenceSource: {
          factId: sourceFact.id, expectedRevision: sourceFact.revision,
          expectedUpdatedAt: sourceFact.updatedAt,
          retainedEvidenceIds: sourceFact.evidence.map(evidence => evidence.id),
        },
      });
    } finally {
      idbPrototype.get = originalGet;
      JSON.parse = originalParse;
      Object.defineProperty(subtlePrototype, 'digest', digestDescriptor);
    }
    const projectFactCount = await testWindow.__countThreadpackMemoryFacts!(project.id);

    return {
      sourceEvidenceCount: sourceFact.evidence.length,
      sessionGets, revisionGets, revisionDigestCount, messageLineParseCount,
      elapsedMs: Number((performance.now() - start).toFixed(2)),
      newFactId: newFact!.id,
      projectFactCount,
      newFactConflictCount: newFact!.conflictsWith?.length ?? -1,
    } satisfies RevisionReadMetrics;
  });

  console.log(`REVISION_READ_CACHE_METRICS ${JSON.stringify(metrics)}`);
  expect(metrics.sourceEvidenceCount).toBe(3);
  expect(metrics.sessionGets).toBe(5);
  expect(metrics.revisionGets).toBe(5);
  expect(metrics.revisionDigestCount).toBe(4);
  expect(metrics.messageLineParseCount).toBe(24);
  expect(metrics.newFactId).not.toBe('');
  expect(metrics.projectFactCount).toBe(2);
  expect(metrics.newFactConflictCount).toBe(0);
});

test('rejects malformed evidenceSource without writing a fact', async ({ page }) => {
  await openStoreHarness(page);
  const outcome = await page.evaluate(async () => {
    const testWindow = window as StoreTestWindow;
    const store = await testWindow.__loadThreadpackStore!();
    const project = await store.createProject('Malformed source project');
    return testWindow.__attemptThreadpackFact!(project.id, {
      ...testWindow.__userMemoryInput!('Malformed source candidate', []),
      evidenceSource: { factId: 'source-fact', expectedRevision: 1, expectedUpdatedAt: 1, retainedEvidenceIds: 'invalid' },
    });
  });

  expect(outcome.error).toBe('Select a valid source fact and unique evidence entries to retain.');
  expect(outcome.after).toBe(outcome.before);
});

test('rejects duplicate retained evidence IDs without writing a fact', async ({ page }) => {
  await openStoreHarness(page);
  const outcome = await page.evaluate(async () => {
    const testWindow = window as StoreTestWindow;
    const store = await testWindow.__loadThreadpackStore!();
    const project = await store.createProject('Duplicate selected evidence project');
    const source = await store.createProjectMemoryFact(project.id,
      testWindow.__userMemoryInput!('Duplicate selected evidence source', [
        { kind: 'user', reference: 'first synthetic citation' },
        { kind: 'user', reference: 'second synthetic citation' },
      ]));
    return testWindow.__attemptThreadpackFact!(project.id, {
      ...testWindow.__userMemoryInput!('Duplicate selected evidence candidate', []),
      evidenceSource: {
        factId: source.id, expectedRevision: source.revision, expectedUpdatedAt: source.updatedAt,
        retainedEvidenceIds: [source.evidence[0]!.id, source.evidence[0]!.id],
      },
    });
  });

  expect(outcome.error).toBe('Select a valid source fact and unique evidence entries to retain.');
  expect(outcome.after).toBe(outcome.before);
});

test('rejects a source fact whose stored evidence IDs are duplicated', async ({ page }) => {
  await openStoreHarness(page);
  const outcome = await page.evaluate(async () => {
    const testWindow = window as StoreTestWindow;
    const store = await testWindow.__loadThreadpackStore!();
    const project = await store.createProject('Duplicate stored evidence project');
    const source = await store.createProjectMemoryFact(project.id,
      testWindow.__userMemoryInput!('Duplicate stored evidence source', [
        { kind: 'user', reference: 'first stored citation' },
        { kind: 'user', reference: 'second stored citation' },
      ]));
    await testWindow.__duplicateThreadpackEvidenceId!(project.id, source.id);
    return testWindow.__attemptThreadpackFact!(project.id, {
      ...testWindow.__userMemoryInput!('Duplicate stored evidence candidate', []),
      evidenceSource: {
        factId: source.id, expectedRevision: source.revision, expectedUpdatedAt: source.updatedAt,
        retainedEvidenceIds: [source.evidence[0]!.id],
      },
    });
  });

  expect(outcome.error).toBe('The source fact contains invalid or duplicate evidence IDs.');
  expect(outcome.after).toBe(outcome.before);
});

test('rejects evidenceSource references scoped to a different project without writing a fact', async ({ page }) => {
  test.setTimeout(60_000);
  await openStoreHarness(page);
  const outcome = await page.evaluate(async () => {
    const testWindow = window as StoreTestWindow;
    const store = await testWindow.__loadThreadpackStore!();
    const sourceProject = await store.createProject('Cross-project source');
    const targetProject = await store.createProject('Cross-project target');
    const source = await store.createProjectMemoryFact(sourceProject.id,
      testWindow.__userMemoryInput!('Cross-project fact', [{ kind: 'user', reference: 'synthetic cross-project citation' }]));
    const attempt = await testWindow.__attemptThreadpackFact!(targetProject.id, {
      ...testWindow.__userMemoryInput!('Cross-project candidate', []),
      evidenceSource: {
        factId: source.id, expectedRevision: source.revision, expectedUpdatedAt: source.updatedAt,
        retainedEvidenceIds: [source.evidence[0]!.id],
      },
    });
    return { ...attempt, targetFactCount: await testWindow.__countThreadpackMemoryFacts!(targetProject.id) };
  });

  expect(outcome.error).toBe('The source fact is unavailable or changed. Reopen it before retaining evidence.');
  expect(outcome.before).toBe(0);
  expect(outcome.after).toBe(0);
  expect(outcome.targetFactCount).toBe(0);
});

test('rejects evidenceSource on AI-origin facts without writing a fact', async ({ page }) => {
  await openStoreHarness(page);
  const outcome = await page.evaluate(async () => {
    const testWindow = window as StoreTestWindow;
    const store = await testWindow.__loadThreadpackStore!();
    const project = await store.createProject('AI evidence source project');
    return testWindow.__attemptThreadpackFact!(project.id, {
      category: 'decision', topic: 'AI candidate', statement: 'A synthetic AI-origin claim.',
      origin: 'ai', status: 'proposed',
      evidence: [{ kind: 'conversation', reference: 'Synthetic conversation', quote: 'Synthetic source.' }],
      evidenceSource: {
        factId: 'user-fact', expectedRevision: 1, expectedUpdatedAt: 1, retainedEvidenceIds: [],
      },
    });
  });

  expect(outcome.error).toBe('Select a valid source fact and unique evidence entries to retain.');
  expect(outcome.after).toBe(outcome.before);
});
