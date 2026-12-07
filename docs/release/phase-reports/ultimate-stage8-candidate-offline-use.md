# Stage 8 standalone candidate offline use — 2026-12-08

Status: **bounded package and offline workflow VERIFIED**. Stage 8 remains **IN PROGRESS**, the candidate and [overall product](../threadpack-final-product-acceptance.md) remain **INCOMPLETE**. This is local copied-file use, not global installation, publication or Stage 9 acceptance. [Usage guide](../../usage/local-candidate-package.md).

## Fixed source, package and independent copy

The [source checkpoint](../evidence/ultimate-stage8/candidate-offline-use-20261208/source-checkpoint.json) authorizes commit `fd842964d5d81ce76beee2cb27e9b044d3a663ad`, tree `731dc2b6de1346aeee4cb82f8027223063df63bb`, branch `release-candidate/stage8-continuation-2026-12-07`. The package source is fixed: later evidence/documentation commits do not enter its manifest or source ZIP.

One `npm run package:candidate` in `C:\Users\30317\.codex\worktrees\threadpack-stage8-continuation\ThreadPack` exits 0 in 32.3621749 seconds, including its one production build. It creates `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/`; no separate prebuild or dependency installation is run. All 1,418 tracked raw inputs and the seven old `80e2f98` package files remain stable. [Execution](../evidence/ultimate-stage8/candidate-offline-use-20261208/package-execution-run-1.json), [operator validation](../evidence/ultimate-stage8/candidate-offline-use-20261208/package-validation-run-1.json).

The actual runtime copy is `C:\Users\30317\.cache\threadpack-candidate-fd84296-hugg8q6z`, outside the checkout. [Independent package review](../evidence/ultimate-stage8/candidate-offline-use-20261208/independent-package-review.json) reports 32 supported checks and no package blocker: exactly seven regular files in both locations, all copied bytes equal, five manifest artifacts, six checksums, complete raw-input list and exact fixed-SHA `git archive`. The ZIP has 1,515 entries, including 1,418 regular files. Raw Windows worktree bytes and normalized Git archive bytes are checked in their own scopes; equality between those scopes is not claimed. Neither source ZIP extraction nor `node_modules` ancestry is required for the observed copy use; OS source access was not denied or traced.

| Copied file | Bytes | SHA-256 |
| --- | ---: | --- |
| `ThreadPack-1.7.1.html` | 1,501,727 | `597a37c1ee067453c88e4617b41ee32a85e7d17347772b19d5007a83da7ff6cf` |
| `threadpack-1.7.1.mjs` | 382,913 | `d7c4f7273158b76368aa28eed8f9cde666272d2d78a261da9dd299a5f7ce70e2` |
| `ThreadPack-1.7.1-source.zip` | 4,721,212 | `735a1889d5f95b891e4832d45bfbfa734ded5da143d4084198176f43b54b4b50` |
| `candidate-manifest.json` | 306,270 | `b8cae678ad6fcc530dc958bf1e71a978ebd0ccbd6fdc6171bf240320c056962c` |

License and checksum identities are in the independent review. Existing local Node/npm/dependencies are not independently attested; this is not a clean install, cross-machine reproducible build or supply-chain proof. The package files remain local and ignored, with no tag, upload, global installation or stable release.

## One CLI conversion and preserved recorder failure

The copied CLI runs once from separate cwd `C:\Users\30317\.cache\threadpack-cli-fd84296-6663a8_7`:

```powershell
& 'E:\node\node.exe' 'C:\Users\30317\.cache\threadpack-candidate-fd84296-hugg8q6z\threadpack-1.7.1.mjs' synthetic.json --format jsonl --out converted.jsonl --language en
```

[Actual input bytes](../evidence/ultimate-stage8/candidate-offline-use-20261208/cli-conversion-input-run-1.json) are 111 bytes. The CLI exits 0 in 0.2134335 seconds and writes two parsed message records, 564 bytes, SHA-256 `597eb25e9db0167bc37c3e4a2baf0672ca32b7fcead8d70d0f4c7dda644b98fd`, with exact role order, content and Unicode. The original [execution recorder](../evidence/ultimate-stage8/candidate-offline-use-20261208/cli-conversion-execution-run-1.json) remains **FAILED**: it searched for uppercase `Exported`, while the legitimate diagnostic contains lowercase `exported`.

The [read-only addendum](../evidence/ultimate-stage8/candidate-offline-use-20261208/cli-conversion-addendum-run-1.json) supports the small conversion with 13/13 checks and no rerun; independent review confirms those checks against preserved input/output/log bytes. This does not turn the original recorder into a pass. No help, other-format, MCP, real-client or CLI network-isolation result is claimed. Local Node remains required.

## One actual file:// backup and restore workflow

The [independent harness review](../evidence/ultimate-stage8/candidate-offline-use-20261208/independent-offline-harness-review.json) finds no static blocker in the frozen spec/config/runner. Runtime is separately recorded by the [summary](../evidence/ultimate-stage8/candidate-offline-use-20261208/offline-summary-run-1.json), [execution](../evidence/ultimate-stage8/candidate-offline-use-20261208/offline-execution-run-1.json) and [raw result](../evidence/ultimate-stage8/candidate-offline-use-20261208/offline-results-run-1.json): **1/1 PASSED**, six stages reached, zero failed/flaky/skipped, one Chromium worker and zero retries. Test duration is 9.418 seconds, Playwright report 11.348001 seconds, outer runner 14.1422515 seconds. A separate [read-only result review](../evidence/ultimate-stage8/candidate-offline-use-20261208/independent-offline-result-review.json) records 17/17 completed checks matching the actual report, observation attachment, input identities and downloaded backup; the reviewer did not rerun the browser. Earlier operator-summary `PENDING`/`NOT RUN by devops` fields describe that operator's checkpoint, not the later independent review and runtime outcome.

The browser opens the copied HTML directly at `file:///C:/Users/30317/.cache/threadpack-candidate-fd84296-hugg8q6z/ThreadPack-1.7.1.html` with two fresh nonpersistent contexts, `offline=true`, ordinary browser security and no web server. No product-source imports, provider calls, storage API replacements or HTTP fallback are used. The six completed stages are:

1. Exact package HTML/manifest identity and real WebCrypto digest/empty IndexedDB read in context A.
2. Ordinary ten-message synthetic JSON import, project creation and explicit first conversation save.
3. Revised ordinary import with the same stable source conversation ID, appending v2 while preserving v1.
4. Production-UI historical **Save for review** and a file reload retaining memory/session/revision records.
5. Actual **Download backup**, followed by independent v9 record, fingerprint and manifest-chain validation.
6. Empty context B restoring those exact downloaded bytes as a distinct project and reopening the historical citation editor.

The memory stays `origin: user`, `status: needs-review`, historical v1/`message-3`, binding `source_matched`, relationship `unverified`/`none`; confirmation events remain zero. Ordinary import normalizes the citation ID to `message-3` and preserves the original source ID in `provenance.platformId`; arbitrary raw source IDs are not claimed to remain citation IDs. Restore remaps target project ID, preserves original source project ID and compares the full binding except target project ID.

The downloaded synthetic backup is **12,504 bytes**, SHA-256 `47a744fd70db84481733562c692bf50e1c72205094caa161a9b93def3b57e713`: one session, two revisions, one memory and zero source trust/update/claim/migration records. Its six JSONL records include header and manifest; manifest `recordCount: 5` excludes the manifest itself. Independently checked chain hash is `4b8cc300d0b294ae3ccd9091534f89f4cfeb84d37303762baafe070186808ac7`. Restore's normal local migration bookkeeping is not an additional source backup record.

Observed HTTP and WebSocket attempts, unexpected file requests and page errors are zero. Five frozen input files and controlled child environment remain unchanged/restored. Trace, screenshot, error-context and video file counts are zero. The summary's limited scan covers 13 actual text artifacts and a decoded synthetic observation attachment; it is not universal secret detection. Local synthetic backup, raw database records and diagnostic files under `local-run-1/` remain local and are not publication artifacts. A terminal projection printed null values, while the preserved execution JSON contains actual successful exit/timing/hash/environment fields; original runner/evidence were not edited or rerun.

## Acceptance boundaries and change note

This increment adds a fixed-source local package and evidence of independent copied-file use. It does not change production code or promote overall acceptance. Only this bundled Chromium workflow is run once; no full suites, Firefox/WebKit, persistent installed profile or cross-machine result is added. Reload and two empty contexts do not verify persistence across browser-process restart, eviction, disk exhaustion, physical failure or power loss. OPFS/native-picker API presence is observed only; no handle or permission is exercised. The synthetic download/restore is not real historical backup migration, signed confirmation/revocation, real-client/provider use or Stage 9 completion.

Historical Windows full-suite **286 passed / 1 failed / 1 POSIX skip**, Firefox/WebKit failures and interrupted runs, WorkBuddy P1, native-file reauthorization, policy-refused cleanup and external Stage 9 blockers remain open. The old package, first packaging fixture failure and extra byte-equality P2 failure keep their original records. This report adds bounded evidence and links; it does not erase any historical result.
