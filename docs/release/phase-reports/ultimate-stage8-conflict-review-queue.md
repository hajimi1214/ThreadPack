# Stage 8 conflict-review queue — 2026-12-07

Status: **VERIFIED for the scoped UI flow**. Stage 8 and the long-term product mission remain **IN PROGRESS**.

## User-visible change

Previously, a project could show a conflict warning while the active search, category, lifecycle or task filter hid every conflicting fact. Users had no direct way to reach the relevant records from that warning.

The warning now offers **Review conflicts**. Selecting it clears those filters, enters **Unresolved conflicts only**, displays a count of conflicting facts and expands their existing linked-claim comparisons. The queue contains only current projection facts whose `conflictsWith` list is nonempty. An ordinary review candidate without conflict links and terminal history do not enter the queue. Existing evidence, trust labels, confirmation and rejection operations remain available.

After existing review operations resolve the last conflict, the queue shows an explicit empty state and **View all memories**. Storage failure leaves the facts and queue in place and displays the error. Switching projects remounts the panel using its existing project key, resetting the queue state. Labels and counts are available in English, Simplified Chinese, Japanese, French and Spanish.

This increment changes the memory panel, its styles and locale text. It does not change storage, evidence interpretation, permission, conflict adjudication or signature logic. It adds no bulk confirmation or automated conflict resolution.

## Focused acceptance

`tests/browser/memory-conflict-review.spec.ts` is one integrated Chromium flow using real IndexedDB. It creates conflicting records through the UI, an unrelated ordinary review item and a terminal historical item. It then checks all of the following:

- The warning entry clears search and all three select filters and moves keyboard focus to the queue checkbox.
- Only the two conflicting current records appear, with expanded associated claims and accurate counts.
- The five languages expose translated queue labels and counts.
- Project switching resets queue mode and preserves project isolation.
- An injected failure in the actual IndexedDB write path keeps the unresolved records visible and reports an error.
- Retrying through the existing review action resolves the conflict, shows the no-conflicts state and permits returning to the complete memory list.

| Check | Result | Evidence |
| --- | --- | --- |
| Integrated TypeScript and production Web/CLI build | **VERIFIED**, exit 0 | `parallel-product-build.txt` |
| Chromium integrated conflict-review flow | **VERIFIED**, 1/1, exit 0; 12.9 seconds total | `chromium-conflict-review.txt`, `conflict-review-results.json` |
| Independent scoped code review | **VERIFIED**, no merge blocker found | Typed `code-reviewer` review of final Panel/CSS/locales/spec |
| Firefox/WebKit conflict-review flow | **NOT VERIFIED**, not run in this increment | User requested fewer repeated tests |
| Full Node/MCP and full browser suite on this UI revision | **NOT VERIFIED**, not rerun | Earlier cache-checkpoint outcomes remain separate |

Evidence is stored in `docs/release/evidence/ultimate-stage8/continuation-20261207/`. The implementation uses no real project database, external AI account or credential.

## Remaining boundaries

Full browser parallel stability, screen-reader/manual assistive-technology review, all-site accessibility and complete Stage 8/9 acceptance remain **NOT VERIFIED**. The existing historical Firefox/WebKit broad-suite failures and Windows ACL full-suite failure are retained. WorkBuddy's P1 local-file boundary and authorized real-client review/continuation still require separate acceptance.
