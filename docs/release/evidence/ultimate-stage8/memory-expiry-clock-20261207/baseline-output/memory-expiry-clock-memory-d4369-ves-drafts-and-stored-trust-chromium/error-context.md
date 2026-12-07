# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: memory-expiry-clock.spec.ts >> memory expiry clock updates only projections, invalidates old context and preserves drafts and stored trust
- Location: tests\browser\memory-expiry-clock.spec.ts:70:1

# Error details

```
Error: expect(locator).toHaveClass(expected) failed

Locator: getByRole('dialog', { name: 'Local project library', exact: true }).locator('.memory-fact[data-fact-id="timer-expiry"]')
Expected pattern: /expired/
Received string:  "memory-fact confirmed"
Timeout: 5000ms

Call log:
  - Expect "toHaveClass" getByRole('dialog', { name: 'Local project library', exact: true }).locator('.memory-fact[data-fact-id="timer-expiry"]') with timeout 5000ms
  - waiting for getByRole('dialog', { name: 'Local project library', exact: true }).locator('.memory-fact[data-fact-id="timer-expiry"]')
    14 × locator resolved to <article tabindex="-1" data-fact-id="timer-expiry" class="memory-fact confirmed">…</article>
       - unexpected value "memory-fact confirmed"

```

```yaml
- article:
  - text: Confirmed by user Confirmed status · no authenticated confirmation event Decisions & completed work User entered
  - strong: Timer expiry fact
  - paragraph: TIMER_CURRENT_STATEMENT
  - text: "Synthetic imported note No external source attached Source binding: Unverified source binding Evidence relationship"
  - 'combobox "Evidence relationship: Synthetic imported note" [disabled]'
  - text: A source match only locates text. Selecting a relationship records your review, not independent verification.
  - button "Revoke"
  - button "Correct or replace"
  - button "Needs review"
  - button "Reject"
  - text: Valid until (optional) ·
  - time: Jan 2, 2026
```

# Test source

```ts
  28  |     conflictsWith: [], createdAt: fixtureTime, updatedAt: fixtureTime,
  29  |   }));
  30  |   return [{
  31  |     type: 'threadpack_project', version: 8, projectId: sourceProjectId, createdAt: fixtureTime,
  32  |     project: { name: projectName, summary: 'Synthetic expiry projection fixture.', importantNotes: '',
  33  |       createdAt: fixtureTime, updatedAt: fixtureTime },
  34  |     sessionCount: 0, revisionCount: 0, factCount: facts.length, updateCount: 0, claimCount: 0,
  35  |     trustStateCount: 0, trustEventCount: 0,
  36  |   }, ...facts.map(data => ({ type: 'memory', data,
  37  |     fingerprint: createHash('sha256').update(JSON.stringify(data)).digest('hex') }))]
  38  |     .map(record => JSON.stringify(record)).join('\n') + '\n';
  39  | }
  40  | 
  41  | async function storedState(page: Page): Promise<Record<string, unknown[]>> {
  42  |   return page.evaluate(async () => {
  43  |     const request = indexedDB.open('threadpack-project-library');
  44  |     const database = await new Promise<IDBDatabase>((resolve, reject) => {
  45  |       request.onsuccess = () => resolve(request.result);
  46  |       request.onerror = () => reject(request.error);
  47  |     });
  48  |     try {
  49  |       const names = [...database.objectStoreNames];
  50  |       const transaction = database.transaction(names, 'readonly');
  51  |       const done = new Promise<void>((resolve, reject) => {
  52  |         transaction.oncomplete = () => resolve();
  53  |         transaction.onabort = () => reject(transaction.error);
  54  |         transaction.onerror = () => reject(transaction.error);
  55  |       });
  56  |       const entries = await Promise.all(names.map(async name => {
  57  |         const operation = transaction.objectStore(name).getAll();
  58  |         const rows = await new Promise<unknown[]>((resolve, reject) => {
  59  |           operation.onsuccess = () => resolve(operation.result);
  60  |           operation.onerror = () => reject(operation.error);
  61  |         });
  62  |         return [name, rows] as const;
  63  |       }));
  64  |       await done;
  65  |       return Object.fromEntries(entries);
  66  |     } finally { database.close(); }
  67  |   });
  68  | }
  69  | 
  70  | test('memory expiry clock updates only projections, invalidates old context and preserves drafts and stored trust', async ({ page }) => {
  71  |   test.setTimeout(60_000);
  72  |   await page.clock.install({ time: new Date(fixtureTime) });
  73  |   await page.goto('/');
  74  |   await page.getByRole('button', { name: 'Projects', exact: true }).click();
  75  |   const dialog = page.getByRole('dialog', { name: 'Local project library', exact: true });
  76  |   await expect(dialog.locator('.project-list')).toHaveAttribute('aria-busy', 'false');
  77  |   const chooser = page.waitForEvent('filechooser');
  78  |   await dialog.locator('.project-library-heading').getByRole('button', { name: 'Restore backup', exact: true }).click();
  79  |   await (await chooser).setFiles({ name: 'synthetic-memory-expiry-clock.jsonl', mimeType: 'application/x-ndjson',
  80  |     buffer: Buffer.from(backup()) });
  81  |   const restore = dialog.getByRole('region', { name: 'Review backup before restoring', exact: true })
  82  |     .getByRole('button', { name: 'Restore as a separate project', exact: true });
  83  |   await expect(restore).toBeEnabled();
  84  |   await restore.click();
  85  |   await expect(dialog.locator('.project-detail-heading h3')).toHaveText(projectName);
  86  |   const projectId = await dialog.locator('.project-list-item[aria-pressed="true"]').getAttribute('data-project-id');
  87  |   expect(projectId).toBeTruthy();
  88  |   await setupLocalProjectTrust(page, dialog);
  89  | 
  90  |   const timerFact = dialog.locator('.memory-fact[data-fact-id="timer-expiry"]');
  91  |   const focusFact = dialog.locator('.memory-fact[data-fact-id="focus-expiry"]');
  92  |   const rejectedFact = dialog.locator('.memory-fact[data-fact-id="terminal-rejected"]');
  93  |   await expect(timerFact).toHaveClass(/confirmed/);
  94  |   await expect(focusFact).toHaveClass(/confirmed/);
  95  |   await expect(rejectedFact).toHaveClass(/rejected/);
  96  |   const timeline = dialog.locator('.memory-timeline');
  97  |   await timeline.locator(':scope > summary').click();
  98  |   await expect(timeline.locator('.memory-timeline-count')).toHaveText('3 status events');
  99  | 
  100 |   await dialog.getByRole('combobox', { name: 'Lifecycle', exact: true }).selectOption('active');
  101 |   await dialog.getByRole('button', { name: 'Build context', exact: true }).click();
  102 |   const output = dialog.locator('.memory-context-output');
  103 |   await expect(output).toHaveValue(/TIMER_CURRENT_STATEMENT/);
  104 |   await expect(output).toHaveValue(/FOCUS_CURRENT_STATEMENT/);
  105 |   const originalOutput = await output.inputValue();
  106 |   const before = await storedState(page);
  107 |   expect(before.projectTrust).toHaveLength(1);
  108 |   const originalFacts = before.memory as ProjectMemoryFact[];
  109 |   expect(originalFacts.find(fact => fact.id === 'timer-expiry')?.expiresAt).toBe(firstDeadline);
  110 |   expect(originalFacts.find(fact => fact.id === 'timer-expiry')?.status).toBe('confirmed');
  111 | 
  112 |   // An ordinary focus notification without a state change keeps valid output.
  113 |   await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  114 |   await expect(output).toHaveValue(originalOutput);
  115 |   await dialog.getByRole('button', { name: 'Add fact', exact: true }).click();
  116 |   const form = dialog.locator('.memory-form');
  117 |   const draftTopic = form.getByRole('textbox', { name: 'Topic', exact: true });
  118 |   const draftStatement = form.getByRole('textbox', { name: 'Fact or current state', exact: true });
  119 |   await draftTopic.fill('UNSAVED_DRAFT_TOPIC');
  120 |   await draftStatement.fill('UNSAVED_DRAFT_STATEMENT');
  121 |   await draftTopic.focus();
  122 |   await expect(draftTopic).toBeFocused();
  123 |   expect(await page.evaluate(() => Date.now())).toBeLessThan(firstDeadline);
  124 | 
  125 |   // Advance the installed browser timer across the actual saved deadline while
  126 |   // leaving the panel open. There is no reload, locale switch or store read.
  127 |   await page.clock.fastForward(firstDeadline - await page.evaluate(() => Date.now()) + 100);
> 128 |   await expect(timerFact).toHaveClass(/expired/, { timeout: 5000 });
      |                           ^ Error: expect(locator).toHaveClass(expected) failed
  129 |   await expect(focusFact).toHaveClass(/confirmed/);
  130 |   await expect(rejectedFact).toHaveClass(/rejected/);
  131 |   await expect(output).toHaveCount(0);
  132 |   await expect(draftTopic).toHaveValue('UNSAVED_DRAFT_TOPIC');
  133 |   await expect(draftStatement).toHaveValue('UNSAVED_DRAFT_STATEMENT');
  134 |   await expect(draftTopic).toBeFocused();
  135 |   await expect(timeline.locator('[data-timeline-fact-id="timer-expiry"][data-history-index="1"]'))
  136 |     .toContainText('Projected from the expiration date');
  137 |   expect(await storedState(page)).toEqual(before);
  138 | 
  139 |   await dialog.getByRole('button', { name: 'Build context', exact: true }).click();
  140 |   await expect(output).toHaveValue(/FOCUS_CURRENT_STATEMENT/);
  141 |   await expect(output).not.toHaveValue(/TIMER_CURRENT_STATEMENT/);
  142 |   const afterTimerOutput = await output.inputValue();
  143 |   await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  144 |   await expect(output).toHaveValue(afterTimerOutput);
  145 | 
  146 |   // A wall-clock jump does not itself fire scheduled timers. Restoring focus
  147 |   // must compensate for a deadline crossed while callbacks were suspended.
  148 |   await page.clock.setSystemTime(new Date(secondDeadline + 100));
  149 |   await draftTopic.focus();
  150 |   await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  151 |   await expect(focusFact).toHaveClass(/expired/);
  152 |   await expect(output).toHaveCount(0);
  153 |   await expect(draftTopic).toHaveValue('UNSAVED_DRAFT_TOPIC');
  154 |   await expect(draftStatement).toHaveValue('UNSAVED_DRAFT_STATEMENT');
  155 |   await expect(draftTopic).toBeFocused();
  156 |   await expect(timeline.locator('.memory-timeline-count')).toHaveText('5 status events');
  157 |   await expect(timeline.locator('[data-timeline-fact-id="focus-expiry"][data-history-index="1"]'))
  158 |     .toContainText('Projected from the expiration date');
  159 |   expect(await storedState(page)).toEqual(before);
  160 |   await dialog.getByRole('button', { name: 'Build context', exact: true }).click();
  161 |   await expect(output).not.toHaveValue(/TIMER_CURRENT_STATEMENT|FOCUS_CURRENT_STATEMENT/);
  162 |   expect(await storedState(page)).toEqual(before);
  163 | });
  164 | 
```