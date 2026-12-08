# Stage 7 manual backup snapshot consistency — 2026-12-08

Status: **IMPLEMENTED; one production Web build/check VERIFIED; targeted Chromium VERIFIED 1/1, two stages completed; independent static and runtime evidence review find no remaining blocker**. Stage 7 remains **IN PROGRESS** and the [overall product](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Problem, implementation and use

Static inspection identified that manual backup serialized project records across transactions and could return a completed Blob after another page changed the project. No before-fix runtime reproduction was performed. This increment changes [store.ts](../../../src/projects/store.ts); the starting pushed HEAD is `13ab4f40a6d226bf4766ee70245726d50683cfff` on `release-candidate/stage8-continuation-2026-12-07`. This starting commit predates the increment; raw source identities bind the actual implementation under verification.

`backupLines(projectId, project)` takes the captured project for its header. `exportProjectBackup()` makes at most three sequential attempts: run independent memory expiry, capture an available project, construct the full backup as a private Blob, then re-read project availability and `updatedAt`. A changed stamp discards that attempt, including any construction error. A stable construction error is rethrown unchanged, while a stable successful Blob can reach the caller. Missing/restoring projects are unavailable. Three invalidated attempts terminate with:

```text
Project changed while creating the backup. Wait for editing to finish and retry.
```

Generator cleanup runs in `finally` and on stream cancellation. The `pending` → `reviewing` and intermediate `acceptedFactId` writes now check project availability and touch the project in the same `projects` + `updates` transaction. This closes two unstamped intermediate mutations without changing v9 serialization, manifest/fingerprints, reviewing export normalization, trust or shared-connection-generation rules. [Contract, minimal store example and boundaries](../../architecture/backup-snapshot-consistency.md). Existing end-user setup stays in the [project memory guide](../../usage/project-memory-review.md); this increment has no new public protocol method.

## Source and verification boundary

| Input/artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `src/projects/store.ts` | 282,168 | `1d38503661dd0d8644952564c3b51ee61388e0095cd4a2ae4398566bf45939d8` |
| `tests/browser/backup-snapshot-consistency.spec.ts` | 9,803 | `de0ed26ea38419c72abc9dbe1e3e21fd189f41ff79cb6e2b0664177f8d9af5aa` |
| `test-browser-harness.ts` | 15,657 | `e35d3ed7ae416edf3dc1c0532d37e1322bffaa0d3710e85b3800401febb81893` |
| Test-only `test-browser-harness.js` | 277,625 | `d84ad71250bea92db2cb6f420cb80361ec18e60ec5130a7ae060db5758700d2e` |
| Production `dist/index.html` | 1,504,675 | `945f777fab6d289d67596f4d02d301d293f5db6b669adb3825c2576893a7982d` |

| Check | Actual status |
| --- | --- |
| `npm run build:web`, including `tsc --noEmit` | **VERIFIED**, one invocation, exit 0, 22.37391 seconds; seven selected inputs and HEAD unchanged. [Execution](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/build-web-execution-run-1.json), [raw stdout](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/build-web-run-1.stdout.txt), empty stderr. |
| Independent source/spec/harness/config/builder/runner review | **No remaining static blocker**. [Written review](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/independent-source-review.json) binds six reviewed files, including the frozen source; it does not assert runtime success. |
| Test-owned actual-store bundle build | **VERIFIED**, one invocation, exit 0, 0.328-second wrapper. Generated bundle/metafile and nine source-graph input identities are recorded by the [execution](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-execution-run-1.json); eight inputs contribute output bytes after tree shaking. This is not another production Web build. |
| One Chromium test, two sequential stages | **VERIFIED 1/1**, both stages completed, zero unexpected/skipped/flaky, one worker/zero retries. Test body 1,066 ms, Playwright report 2.727396 seconds, browser wrapper 3.797 seconds. All 88 recorded input files/HEAD and generated harness artifacts unchanged. [Summary](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-summary-run-1.json), [execution](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-execution-run-1.json), [raw report](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-playwright-report-run-1.json), [observations](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-browser-observations-run-1.json). |
| Independent runtime evidence review | **No remaining blocker; scoped candidate increment may merge.** [Review](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/independent-runtime-evidence-review.json) reconciles 94 unique current file identities, seven selected Web-build inputs, 88 exact before/after test-input records, nine source-graph identities and all ten summary evidence references. No reviewer product/build/test/browser/CLI/Git command. |
| Production UI, native file picker/external handles, external clients, other browsers/OS, full suites and long resource use | **NOT VERIFIED for this increment**. |

Evidence directory: `docs/release/evidence/ultimate-stage7/backup-snapshot-consistency-20261208/`. Limited selected input hashes are not complete dependency/host attestations. The 94 identities are deduplicated current files from the recorded input/artifact/log references, not 94 tests or backup records. The separately built production HTML binds its Web build/check only. Browser business operations use a test-owned bundle of the actual source store, not that built UI artifact.

## Executed targeted scope

The sole execution used one Chromium test, one worker and zero retries, with no `webServer` build hook. Two same-origin blank pages in one browser context share actual IndexedDB/OPFS and use native WebCrypto. A temporary wrapper waits at selected digest inputs, then invokes the saved native digest; store APIs, IDB reads/writes, stamps and permissions are not mocked. Only allowlisted synthetic projections and backup hashes leave browser memory; full backups, database dumps, recovery bundles and private keys are not evidence files.

| Completed stage | Direct result |
| --- | --- |
| A: change between fact and proposal reads | An actual saved session, local signing identity, OPFS-imported candidate and accepted review produced a confirmed signed fact. The raw revision-content digest paused inside `listProjectMemory()` after memory rows were captured, before return to `backupLines()` and before updates were read. The second page actually revoked the accepted proposal and signed fact. Two digest matches/one pause establish two export attempts, with exactly one caller-visible 12,340-byte Blob containing fact/proposal both `revoked` and the post-revoke header stamp. Actual preflight verified manifest/counts, then a separate new-project restore preserved the pair, counts and `source_matched` evidence binding while trust stayed `untrusted-import`. |
| B: three changing attempts | Three header digests paused and the other page performed three actual `updateProject()` writes. Each stamp advanced. Exactly three attempts ended with the fixed concurrency Error, deliveredCount 0 and no delivered Blob. The third edit remained stored. |

The A gate matches the exact 105 synthetic raw revision bytes in `listProjectMemory()` → `evidenceReader()` → `readEvidenceRevision()` integrity checking, not the later revision-record chain digest over the record's descriptive fields. The proposed `rejected` wording was corrected to the actual API's `revoked` result before execution; it is not a runtime failure. The two new intermediate review writes execute during actual fixture creation, but their individual stamp races are not separately gated.

The actual sole browser command ran from the candidate checkout root after the one test-owned bundle build:

```powershell
& 'E:\node\node.exe' node_modules/@playwright/test/cli.js test --config docs/release/evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-playwright.config.ts --project=chromium --workers=1 --retries=0
```

The delivered backup hash was `7c0d40af933fe3d3b252999c7f7cd81ef68cfefcb1970f51ea8ee5035662a274`. Its manifest counted eight pre-manifest records: one session, one revision, one memory, one update, one trust state and two trust events, with no claim/migration. Preflight counted nine total records including manifest. Restoring added the new project's normal migration entry; the compared source-record counts and revoked history stayed equal. Restored confirmation/lifecycle trust was `inactive` / `legacy-unverified`, not locally authenticated.

Browser version was bundled Chromium `159.0.8154.6` with Playwright `1.65.1`. The original browser stderr is 164 bytes of Node `NO_COLOR`/`FORCE_COLOR` warning, preserved in [raw stderr](../evidence/ultimate-stage7/backup-snapshot-consistency-20261208/test-run-1.stderr.txt); it is not empty and is not a test failure. Harness-build stderr is empty. One timing sample is not performance acceptance.

## Limits and change note

The stamp check establishes an optimistic consistency boundary at the final project read for supported product mutation paths. It does not prevent edits after that read, provide one transaction across all stores, or defend against a hostile same-user direct IndexedDB writer. Initial expiry and expiry reached through memory listing remain independent governance, so the entire export is not promised to have zero writes.

Complete Blob construction has no new size or peak-RSS cap. Three attempts bound retry count, not memory, latency or throughput. Stable corruption, missing/restoring project branches, arbitrary crashes and individual intermediate review races were not covered by runtime here. Native picker/external disk permissions, production UI, external clients, full cross-browser/OS acceptance, full suites and long load remain unverified for this increment.

There is no package rebuild: `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/` does not contain this source. Historical Windows full-suite **286 passed / 1 failed / 1 POSIX skip**, Firefox/WebKit failures/interruption, WorkBuddy P1, native reauthorization, policy-refused cleanup and Stage 9 external blockers remain open. This increment adds the snapshot guard and review stamps, narrow test/evidence, architecture contract, this report and an additive acceptance checkpoint; no historical result is removed.
