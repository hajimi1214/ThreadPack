# Stage 7 shared connection generations — 2026-12-08

Status: **IMPLEMENTED; targeted Chromium VERIFIED 1/1, four stages completed**. One Web build/check passes and independent static review finds no remaining blocker. Stage 7 remains **IN PROGRESS**, [overall product](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Problem and implementation

Static inspection identified old shared-file synchronization and inbox operations that could complete after another page disconnected or replaced the shared binding. This increment changes [store.ts](../../../src/projects/store.ts) to compare internal connection generations before committing database results. No before-fix runtime reproduction was performed; the issue follows the source comparison, not an invented failed test.

Optional `connectionId` and `inboxConnectionId` are lazily assigned to existing legacy shared rows under a project/shared readwrite transaction. New backup connections create a fresh backup generation. Inbox replacement verifies the captured backup generation before committing a new inbox generation and offset 0.

Synchronization rechecks connection/project state around asynchronous work. Its post-close `projects` + `shared` transaction compares backup generation and project `updatedAt`, then merges only the two sync stamps into the current shared row, preserving any newer inbox handle/generation/cursor and never recreating a disconnected row. Inbox import performs its final dual-generation/project guard before candidate, claim, cursor or stale-review-recovery writes in the same readwrite transaction. Initial memory expiration remains independent governance. [Detailed contract and examples](../../architecture/shared-connection-generation.md).

Generation checks do not revoke an already-in-flight close or provide permissions/file locks. Latest returned status is a recent database-read projection, not cross-await linearizability or permission revalidation for a replacement connection. Manual backup export's cross-transaction snapshot consistency remains an adjacent, unfixed entry point.

## Source and verification boundary

The starting pushed HEAD is `238c5a06242f8ea325a7f84206b2e3e661b4d361` on `release-candidate/stage8-continuation-2026-12-07`; it predates this increment. Execution identity uses the actual raw source/test/artifact records, not a claim that this starting HEAD contains the new source.

| Input/artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `src/projects/store.ts` | 280,444 | `b5766740c99844fa4af43bb38c4bc3f3335a24a15af2df265a366714c71b1e84` |
| `tests/browser/shared-connection-generation.spec.ts` | 13,940 | `9c3d2e3c8de84ff3503d753d94b33bf89d73618f887e88afad37630548c745dc` |
| `test-browser-harness.ts` | 11,245 | `5483a994f74f6f3d8228fd4f1272d5790ca65016ce1aa774b712d15f928c5809` |
| Test-only `test-browser-harness.js` | 133,647 | `f4aaae85db7db9f1623b7f3cdc596b65833eaf511171f1c291d5ea3e3b10d9d8` |
| Production `dist/index.html` | 1,503,915 | `b242e49019fce5fb81e0c3bae5787b5ea2fd4c1622b32af857e283809c3ae6d7` |

| Check | Actual status |
| --- | --- |
| `npm run build:web`, including TypeScript check | **VERIFIED**, one invocation, exit 0, 22.2984167 seconds; seven selected inputs and HEAD stable. [Execution](../evidence/ultimate-stage7/shared-connection-generation-20261208/build-web-execution-run-1.json). No CLI rebuild or full suite. |
| Independent static source/test/harness review | **No remaining static blocker** for frozen store, spec, harness, config, builder and runner. [Review](../evidence/ultimate-stage7/shared-connection-generation-20261208/independent-source-review.json). It predates generated bundle/runtime acceptance. |
| Test-owned store bundle build | **VERIFIED**, one invocation, exit 0, 0.281-second wrapper; generated bundle/metafile and actually bundled source inputs are recorded by the [execution](../evidence/ultimate-stage7/shared-connection-generation-20261208/test-execution-run-1.json). This is not another production Web build. |
| One multi-stage Chromium run | **VERIFIED 1/1**, all four sequential stages reached, zero unexpected/skipped/flaky, one worker/zero retries; test body 999 ms, Playwright report 2.761957 seconds, outer browser wrapper 3.813 seconds. Recorded inputs/HEAD and generated harness artifacts remain stable. [Summary](../evidence/ultimate-stage7/shared-connection-generation-20261208/test-summary-run-1.json), [execution](../evidence/ultimate-stage7/shared-connection-generation-20261208/test-execution-run-1.json), [raw report](../evidence/ultimate-stage7/shared-connection-generation-20261208/test-playwright-report-run-1.json), [observations](../evidence/ultimate-stage7/shared-connection-generation-20261208/test-browser-observations-run-1.json). |
| Independent runtime evidence review | **No remaining blocker; scoped increment may merge.** [Review](../evidence/ultimate-stage7/shared-connection-generation-20261208/independent-runtime-evidence-review.json) reconciles 16 existing evidence files, seven Web-build inputs, 82 test-input records, nine actual bundle inputs and current source/generated artifact identities. No reviewer product/build/test/Git command. |
| Product UI, native picker/external handles, other browsers/OS, long load and full suites | **NOT VERIFIED for this increment**. |

Evidence directory: `docs/release/evidence/ultimate-stage7/shared-connection-generation-20261208/`. Selected build inputs, explicitly listed bundle inputs and execution snapshots are limited identity records, not complete dependency/host attestations. Production HTML is bound only to its separate build/check; browser business operations use the test-owned source store bundle, not that built UI.

## Executed targeted scope

The single browser command ran from the candidate checkout root after the one test-owned bundle build:

```powershell
& 'E:\node\node.exe' node_modules/@playwright/test/cli.js test --config docs/release/evidence/ultimate-stage7/shared-connection-generation-20261208/test-playwright.config.ts --project=chromium --workers=1 --retries=0
```

Two same-origin blank pages in the same browser context load independent harness bundles/in-memory queues and share real IndexedDB/OPFS. Capability assertions require actual file permission methods/readwrite grant, without permission mock or silent skip. Prototype wrappers forward saved real file operations, with one-use Promise barriers and no arbitrary sleep. In the close races, the production call has entered the wrapper but native close has not yet run; releasing the barrier invokes the original native close. No cancellation or rollback of already-executing native close is tested.

| Completed stage | Direct result |
| --- | --- |
| A: legacy upgrade and disconnect | Remove both optional generation fields from the synthetic existing row; real sync restores both with the same file handles. Disconnect from the other page before releasing old close; the shared row stays absent and the old operation returns disconnected. |
| B: replacement inbox | A real fingerprinted/evidence-bound replacement candidate imports normally, advances the new inbox cursor and touches the project. After old sync resumes, new inbox handle/generation/cursor and full updates survive; same-backup-generation project change may legitimately trigger bounded export retry. |
| C: replacement backup | Other page changes project content and connects a fresh backup generation. Old completion returns the current replacement status. Runtime assertions preserve the full snapshot, exact new-file text and actual replacement handle; raw new-file text was not exported for independent byte comparison. |
| D: late old inbox read | A valid old inbox seed is first imported normally, then another valid candidate is appended and its read paused. Replace inbox, deliberately mark the existing review interrupted, and capture baseline. The old read rejects with the connection-changed Error; project/shared/full updates including reviewing status and empty claims remain identical. The delayed candidate is absent. |

Stage durations are A 160 ms, B 107 ms, C 91 ms and D 111 ms. Browser version is bundled Chromium `159.0.8154.6` with Playwright `1.65.1`. Original browser stderr is 164 bytes of Node `NO_COLOR`/`FORCE_COLOR` warning and is preserved, not reported as empty or a test failure; harness-build stderr is empty.

Stage D covers an empty claims store, not a nonempty eligible task-claim event. Its comparison begins after intentional replacement and synthetic interrupted-review setup; initial memory expiry is separate and the test does not promise all-database zero writes. Post-create/pre-write and post-write/pre-close guards are statically reviewed; these four cases do not separately pause every such window. These are store integration operations with real browser storage, not production UI buttons, native picker, external disk handles, permission revocation, cross-origin or multi-process acceptance.

## Limits and change note

This increment adds generation checks and a narrow database commit boundary. It does not establish OS/process crash recovery, physical disk failure, permission revocation, concurrent hostile writer isolation, universal race coverage or manual-backup snapshot consistency. No new package is built; `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/` retains its previous source and scope.

Historical Windows full-suite **286 passed / 1 failed / 1 POSIX skip**, Firefox/WebKit failures/interruption, WorkBuddy P1, native-file reauthorization, policy-refused cleanup and external Stage 9 blockers remain open. This increment adds connection-generation guards, the narrowly scoped browser test, connection contract, phase report and additive acceptance checkpoint. No historical outcome is removed.
