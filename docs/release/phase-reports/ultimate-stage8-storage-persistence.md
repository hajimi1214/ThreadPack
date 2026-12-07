# Stage 8 browser storage persistence request — 2026-12-07

Status: **VERIFIED for the scoped Chromium UI flow with a controlled storage stub**. Real browser persistence grants are **NOT VERIFIED**. Stage 8/9 remain **IN PROGRESS**.

## Behavior

Project-library system diagnostics now expose an explicit request for persistent browser storage when the browser reports the site is not already persistent. The request applies to ThreadPack data for the current site origin in that browser profile, not to one selected project. After the request, the UI reads the browser-reported persistence status again and distinguishes granted, denied, unsupported and unconfirmed/error results. The operation does not write project records.

Five-language copy states the origin-wide scope and keeps the separate-backup guidance. Persistent storage does not recover site data a user clears or a lost browser profile and is not a backup guarantee.

## Verification

| Check | Result and scope |
| --- | --- |
| Shared TypeScript, production Web and CLI build | **VERIFIED**, `npm run build`, exit 0, recorded in `docs/release/evidence/ultimate-stage4/mcp-bounded-response-20261207/integrated-build.txt`. |
| First focused Chromium persistence flow | **FAILED**, 0/1, exit 1. The test changed its `persisted()` stub while the asynchronous diagnostics read was still in flight; its wait for the request button timed out after 120 seconds. Log: `docs/release/evidence/ultimate-stage8/storage-persistence-20261207/chromium-run-1.txt`. |
| Second focused Chromium attempt | **FAILED**, 0/1, exit 1. The revised timing reached a later deferred request, but the accessible button name changed while busy and the locator did not observe its in-flight state. Log: `chromium-run-2.txt` in the same evidence directory. |
| Final focused Chromium flow | **VERIFIED**, 1/1, exit 0, test 16.6 seconds / total 19.9 seconds. The stable request-button locator preserves the in-flight assertion. Log: `chromium-run-3.txt`; recorded scope: `controlledStorageManagerStub=true`, `realPersistenceGrantVerified=false`. |
| Real-profile browser grant/denial, other engines and operating systems | **NOT VERIFIED**. The targeted automated flow uses a controlled `StorageManager` stub and validates UI handling and re-check behavior only. |
| Long-term site-data retention or recovery after clearing/profile loss | **NOT VERIFIED and not promised by this feature**. |

The two failed attempts remain part of the record. The passing run validates no automatic request, denial, duplicate-click suppression, a deferred origin-wide result across project selection, errors and unsupported APIs, pre-existing status recheck, and the important `persist() → true` / final `persisted() → false` error state. All five languages are checked with keyboard activation and a 390px viewport. Closing and reopening the panel invalidates a pending response; late completion does not update the new panel. IndexedDB project data remains unchanged. A stubbed grant response is not a real browser grant.

Evidence directory: `docs/release/evidence/ultimate-stage8/storage-persistence-20261207/`. All three commands, exit codes, original failed spec snapshots and fixture/locator-only correction hashes are retained. The shared build predates those spec corrections; production source, built `dist` hashes and served preview index remain stable through the three runs. The final tested spec hash is bound by `source-before-run-3.json` and `source-after-run-3.json`.

## Remaining limits

This is an optional browser request and status display. It neither creates an external backup nor changes project trust, backup records or storage schema. Denial remains a valid outcome; users should keep a separate backup. Complete Stage 8 usability/accessibility acceptance, cross-browser behavior and Stage 9 real multi-client flows remain open.
