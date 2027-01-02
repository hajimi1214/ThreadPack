# ThreadPack stage 2 lifecycle hardening addendum

Date: 2026-11-29

Candidate branch: `release-candidate/third-round-stage5-baseline`

Baseline before this follow-up: `cc5e75a326eb9c87927ab4dc4ff58f38228f418e`

Source commits: `d19a1d504a31a1c893a90c34124df63e8e4f0a55`, `92600d913b62d1c8f0926ef13e6a138f9f785ea3`

## Conclusion

The lifecycle hardening changes and their affected flows are **VERIFIED** on the listed Windows test environment. The broader stage 2 acceptance remains **CONDITIONAL PASS** because Linux has not been exercised and Firefox/WebKit each skip one isolated-device test that depends on browser-specific local file capabilities. This addendum does not claim the whole ThreadPack roadmap is complete.

The replacement flow now leaves the existing authenticated fact current while creating a replacement as a review candidate. A signed transaction then revokes the prior confirmation, records the terminal supersession, and links both facts. Only after that transaction succeeds does ThreadPack confirm the replacement through its own signed confirmation event. An interruption before supersession leaves the prior fact current and the candidate in review. An interruption after supersession leaves the old fact historical and the replacement in review, ready for explicit confirmation. The two current confirmed facts state is avoided by this ordering.

## Changes

| File | Change |
| --- | --- |
| `src/projects/store.ts` | Restricts supersession to an authenticated, conflict-free existing fact on the same category and normalized topic. Stages a confirmed replacement request as `needs-review`, commits the prior fact revocation and both relationship links together, then explicitly confirms the replacement. Restricts AI duplicate merging to other AI proposals. Preserves the original and recovery errors if candidate-review recovery also fails. |
| `src/projects/ProjectMemoryPanel.tsx` | Offers only authenticated, conflict-free current facts as replacement targets. Saving a replacement for review does not record a supersession link. |
| `tests/browser/project-memory.spec.ts` | Verifies AI suggestions cannot merge into user facts, review-only replacement leaves the former fact nonterminal, and confirmed supersession retains reciprocal links and signed lifecycle history. |
| `tests/browser/project-shared-state.spec.ts` | Registers the synthetic test MCP client with its project-scoped credential to match the current authenticated client contract. |

The source changes are split into two reviewable commits. The first protects replacement eligibility and proposal recovery. The second stages replacement facts before superseding history, closing the interruption window that could otherwise expose both old and new claims as current.

## Verification

Environment: Windows build `10.0.26200`, Node `v24.14.1`, npm `11.11.0`, Playwright `1.65.1`. Test data is synthetic.

| Command or scope | Result |
| --- | --- |
| `npm run check` | **VERIFIED**, exit code 0 after the final source changes. |
| `npm test` | **VERIFIED**, 261 passed, 0 failed, 0 skipped after the final source changes. |
| `npm run build` | **VERIFIED**, single-file web build and CLI build completed after the final source changes. |
| Chromium project-memory and shared-state regression, one worker | **VERIFIED**, 24/24 passed after the final source changes. |
| Replacement lifecycle tests on Chromium | **VERIFIED**, 2/2 passed after the final source changes. |
| Replacement lifecycle tests on Firefox | **VERIFIED**, 2/2 passed after the final source changes. |
| Replacement lifecycle tests on WebKit | **VERIFIED**, 2/2 passed after the final source changes. |
| Full Firefox project-memory and shared-state suite | **VERIFIED with one skip** on the immediately preceding code state. The modified replacement flow was rerun after the final change and passed 2/2. |
| Full WebKit project-memory and shared-state suite | **VERIFIED with one skip** on the immediately preceding code state. The modified replacement flow was rerun after the final change and passed 2/2. |
| Linux | **NOT VERIFIED**. |
| Forced process interruption between signed memory-fact supersession and replacement confirmation | **NOT VERIFIED**. A synthetic abort of the replacement-confirmation transaction after the signed supersession step is covered by the existing browser regression; forced process termination and power loss are not reproduced. |

The initial 8-worker Chromium project-suite attempt had four failures, including navigation timeout and state assertions. A one-worker rerun passed 24/24. The cause was not conclusively isolated, so the parallel-run instability remains an explicit **P2** rather than being described as fixed. The initial failures are retained in the evidence logs.

## Remaining risks

- **P2 — Platform coverage.** Linux remains unverified. Firefox and WebKit skip the isolated-device re-trust case due to browser capability limitations. Chromium covers the local-file path.
- **P2 — Parallel browser-test stability.** The 8-worker run had four failures, while the serialized rerun passed. The reason is not proven and should be investigated before relying on high-parallelism CI results.
- **NOT VERIFIED — Failure injection.** Forced process termination or power loss during replacement confirmation is not reproduced. The current-source Chromium suite does verify a transaction abort after the supersession signature and a subsequent user confirmation, and the new candidate-review test aborts both decision and immediate recovery transactions before verifying automatic recovery. Other failure points remain outside these focused cases.
- **Existing scope limits.** Save-time duplicate prevention remains exact-text based. Heuristic hints and manual pair comparison support user review, but do not determine semantic equivalence or factual truth. Local signatures authenticate the project event chain, not real-world identity.

No P0/P1 defect remains known in the tested lifecycle flows. Stage 2 remains conditional pending the platform and failure-injection evidence above.

## Evidence files

Final-source evidence is stored under `docs/release/evidence/ultimate-stage2/`:

Committed log copies use normalized line endings and whitespace. The original command output files are preserved locally under the ignored `docs/release/evidence/ultimate-stage2/raw/` directory. The committed unit-test log redacts one synthetic test sentinel only; test counts and results are unchanged.

- `lifecycle-atomicity-typecheck.txt`
- `lifecycle-atomicity-unit-redacted.txt` (the test-only sentinel is redacted in the committed copy; the raw local output remains in the ignored evidence directory)
- `lifecycle-atomicity-build.txt`
- `final-project-browser-chromium-atomicity.txt`
- `lifecycle-atomicity-chromium.txt`
- `lifecycle-atomicity-firefox.txt`
- `lifecycle-atomicity-webkit.txt`
- `final-project-browser-chromium.txt` for the initial parallel attempt
- `final-project-browser-firefox.txt` and `final-project-browser-webkit-rerun.txt` for the preceding full cross-browser runs
- `project-browser-webkit-interrupted-attempt.txt` for the incomplete earlier run, superseded by the completed WebKit rerun

## Repository state

The implementation commits are on `release-candidate/third-round-stage5-baseline`. The report and selected test logs are added in a separate documentation/evidence commit. The remote `main` branch and its history were not changed.

## Decision-rationale follow-up (2026-12-19)

Rejecting or revoking a project fact can include an optional user-authored decision reason, limited to 500 characters. The reason is stored with its status-history entry and included in the corresponding signed lifecycle event. Lifecycle verification requires the history value to match the event; changing the stored reason invalidates lifecycle authentication. Imported or unsigned reasons are presented as unverified. The controls and status history are localized in all five supported UI languages.

Existing lifecycle events without a decision reason remain valid. The reason does not change status transitions, fact content, confirmation eligibility or automatic expiry behavior. Imported reasons remain unauthenticated under the existing backup trust rules; a reason-bearing backup restore round-trip was not exercised in this follow-up.

- Windows TypeScript check: `npm run check` passed.
- Focused Chromium regression: 2/2 passed. It covers rejection and signed-confirmation revocation, verifies the reason in status history and event details, then alters a stored reason and verifies it is no longer labeled authenticated.
- The Playwright web server built the current Web bundle before running these tests.
- A focused Chromium backup round-trip now verifies a rejected fact's decision reason is preserved, shown as unauthenticated after import, then authenticated after re-trusting the matching project key. Other reason-bearing backup cases, full Node/browser suites and Firefox/WebKit were not rerun.

Stage 2 remains **CONDITIONAL PASS**. This slice adds audit context to explicit user lifecycle decisions; platform and sustained-contention verification limits remain open.

### Mark-for-review rationale extension

The same optional reason is now available when a user marks an active fact for review. If the fact has an authenticated confirmation, its confirmation-revocation event binds the note and status-history entry in the existing atomic transition. For an AI proposal without an authenticated confirmation, the note is retained but shown as unauthenticated; the proposal still cannot be confirmed by AI. The action label and prompt remain localized across all five supported UI languages.

- Focused Chromium regressions: 2/2 passed for signed confirmed-fact review and unsigned AI-proposal review.
- Windows Web build/typecheck passed through the Playwright server; CLI production build passed.
- Full Node/browser suites, Firefox/WebKit, and backup round-trips for revocation/review reasons were not rerun.

Stage 2 remains **CONDITIONAL PASS**; this follow-up does not close the platform, backup round-trip or sustained-contention limitations.

### MCP candidate review double-failure recovery — 2026-12-19

An update candidate now remains visible as “review started” when its decision transaction and immediate recovery transaction both abort. While the project stays open, a bounded retry checks reviewing proposals every five seconds; after the existing five-minute stale-review lease expires, the same recovery path resolves the proposal from its persisted fact. The project list and memory panel refresh so the accepted fact is visible without reloading or reopening the project.

- Focused Chromium regression: **1/1 passed**. It injects aborts into both the accepted-status transaction and the first recovery transaction, verifies the candidate remains visible, advances the stored review timestamp past the stale threshold, then verifies automatic recovery to accepted with exactly one confirmed fact.
- Windows `npm run check` passed, and the Playwright web server built the current Web bundle for the E2E.
- This closes the MCP update-review recovery case only. The follow-up below covers memory-fact replacement confirmation recovery across UI reload and a second transaction abort during the user retry. Shared-file synchronization in this recovery branch, full suites, Firefox/WebKit and overall Stage 2 acceptance remain open.

Stage 2 remains **CONDITIONAL PASS**.

### Low-overlap same-topic comparison hints — 2026-12-21

Potential-duplicate review now surfaces same-topic, same-category claims with a single shared meaningful term at a minimum 0.15 term-overlap score. This only opens a manual comparison hint; it does not classify semantic equivalence, change lifecycle state, or block saving. Exact normalized duplicate handling is unchanged.

- Lifecycle unit tests pass **12/12** under `TZ=America/Los_Angeles`; the focused Chromium same-topic low-overlap interaction passes **1/1**. The production Web build and TypeScript check pass.
- Semantic equivalence remains open: the local heuristic cannot establish that different wording expresses the same fact. Stage 2 remains **CONDITIONAL PASS**.

### Preserve correction evidence source — 2026-12-21

Opening a correction now reuses an available saved-message, repository/test, or user-recorded evidence source instead of defaulting to a conversation citation. If the original conversation is no longer in the project, correction falls back to user-recorded evidence, so an evidence-bound fact remains editable without first creating unrelated project history. A changed claim is still saved as a separate review candidate under the existing conflict rules.

- Chromium project-library regression passes **1/1**: create a user-sourced fact in a project without saved conversations, correct it, verify the user evidence source stays selected, and save the linked review item without a missing-citation error. Windows `npm run check` passes.
- Other evidence combinations and browser engines were not rerun. This local flow does not verify external-client identity or continuation. Stage 2 remains **CONDITIONAL PASS**.

### Interrupted replacement confirmation survives retry abort and reload — 2026-12-20

When the signed supersession succeeds but the replacement confirmation transaction aborts, the recovery card is rediscovered after reopening the project from its verified supersession link. If the first explicit retry also aborts, the card remains available for another user action; it does not auto-confirm. A subsequent explicit confirmation carries the bounded decision note into the signed replacement confirmation, preserving the reason across reload and double failure.

- Focused Chromium fault-injection recovery regression passes **1/1**, injecting an abort both before and after reload, checking the recovery card remains actionable and verifying the replacement status-history note and matching signed confirmation event after the next explicit retry.
- Windows `npm run check` and `npm run build:web` pass for the current source.
- Full suites, other browsers and process/power-loss recovery remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Topic-normalized similarity review signal — 2026-12-20

The non-blocking duplicate-review hint now normalizes conservative English word forms (plural, past-tense and gerund endings) to one bounded token per word and compares a short topic with the same lexical-overlap threshold. This catches a topic rewrite such as “Session retention” versus “Retaining browser sessions” when the statement also shares strong wording, without inflating term counts; unrelated topics remain unlisted. The signal is explicitly advisory: it does not classify semantic equivalence, mutate lifecycle status, create a conflict, or prevent the user from saving a review candidate.

- Memory lifecycle unit coverage passes **10/10**, including plural/gerund topic normalization, a similar-topic paraphrase, and an unrelated-topic negative case.
- Stage 2 remains **CONDITIONAL PASS**; semantic equivalence, real-world identity and broader platform acceptance remain outside this local rule.

### AI proposal similarity review handoff — 2026-12-20

AI-extracted memory proposals now show the same bounded, non-blocking similarity signal as the manual memory form when a saved project fact has similar wording or a related normalized topic. The proposal remains 'proposed' and unconfirmed. The user can open the saved fact from the proposal card, compare its status, evidence and history, and then independently confirm, reject, or leave the AI proposal unchanged.

- Chromium regression passes **1/1**: synthetic AI extraction creates a proposal, the proposal displays the saved similar fact, the review action focuses the historical fact, and the AI proposal remains explicitly unconfirmed.
- The endpoint fixture is synthetic and the API credential is held only in memory; this does not establish external AI identity or semantic equivalence.
- Stage 2 remains **CONDITIONAL PASS**.

### Terminal-punctuation duplicate normalization — 2026-12-19

The exact normalized duplicate guard now ignores sentence-final full stop, question and exclamation marks, ellipsis, and their common CJK/Arabic equivalents. It continues to preserve internal punctuation and does not infer semantic paraphrases.

- Memory lifecycle unit tests pass **5/5**, including distinct statements with negation and punctuation variants.
- The Chromium rejected-fact → punctuation-only duplicate attempt → linked explicit reconsideration flow passes **1/1**; TypeScript check passes.

Stage 2 remains **CONDITIONAL PASS**; semantic paraphrase detection remains open.

### Confirmation decision rationale — 2026-12-19

Explicitly confirming a project fact can now include an optional decision reason of up to 500 characters. For a transition into confirmed, the status-history entry and the signed `claim.confirmed` event carry the same note. Re-confirming an already-confirmed fact preserves its existing reason unless a new one is supplied. The confirmation remains bound to the local project trust key; the note describes the user's decision and does not prove that the claim is true.

- Focused Chromium regression: **1/1 passed**. It confirms a review candidate with a reason, checks the signed event and history entry, round-trips the reason through backup as unauthenticated and restores authentication with the matching recovery kit, then tampers with the stored note and verifies the UI no longer labels that reason authenticated.
- Windows `npm run check` passed; the Playwright test built the current Web bundle.
- Full suites, Firefox/WebKit, other reason-bearing backup paths and overall Stage 2 acceptance were not rerun or established.

Stage 2 remains **CONDITIONAL PASS**.

### Signed reason for accepting MCP candidates — 2026-12-19

Explicitly accepting an imported MCP/WorkBuddy candidate now offers the same optional bounded decision reason. The accepted user fact stores it in the signed confirmation event and status history; the source-client claim itself remains untrusted until the human review action. If the review's final status transaction and immediate recovery both abort after the fact was committed, stale-review recovery resolves the candidate from that signed fact and preserves its reason.

- Synthetic Chromium JSONL import → pending review → reasoned acceptance → signed backup event passes **1/1**, including double-abort recovery.
- Windows TypeScript check passes; Chromium integration tests for MCP refresh/task coordination could not pass the workstation's D-drive ancestor ACL gate and remain **NOT VERIFIED** here.
- Real WorkBuddy/Codex identity, authorization and continuation remain open. Stage 2 remains **CONDITIONAL PASS**; Stage 6 remains **IN PROGRESS**.

### Rejection rationale for client candidates — 2026-12-19

Rejecting a pending MCP/WorkBuddy candidate can now retain an optional bounded note in the candidate's local audit record and project backup. When the project trust identity is ready, the rejection and note are committed atomically with a signed `project-update.rejected` trust event. Without a ready local identity, the note remains local and is explicitly labeled **not authenticated**. Rejection creates no memory fact.

- Focused Chromium JSONL import/review regression passes **1/1**, verifying a signed reasoned rejection, no fact creation, backup import as untrusted, and matching-key re-trust restoring the authenticated label.
- Windows TypeScript check passes. Full suites and other browsers were not rerun.

Stage 2 remains **CONDITIONAL PASS**.

### Replacement decision rationale — 2026-12-20

When a user explicitly replaces an authenticated confirmed fact, the replacement form now accepts the existing bounded decision reason. The same reason is included in the old fact's signed confirmation-revocation event and superseded status-history entry, and the replacement confirmation event; this records the user's transition decision without claiming the new statement is true.

- Focused Chromium replacement/export/import/re-trust regression passes **1/1**, checking the signed supersession and replacement-confirmation events, status-history reason, untrusted labeling after import, and authenticated labeling after matching-key re-trust.
- Windows TypeScript check passes. Full suites and other browsers were not rerun.

Stage 2 remains **CONDITIONAL PASS**.

### Interrupted fact-replacement confirmation recovery — 2026-12-19

If a replacement's signed supersession commits but its separate confirmation transaction is interrupted, the store returns the saved replacement fact ID. The memory panel reloads the linked review candidate and latest trust state, then requires the user to review and confirm it explicitly; reload never signs or confirms facts. If reload fails, a dedicated retry action remains available.

- Focused Chromium transaction-abort and same-session recovery regression passes **1/1**; the user explicitly confirms the recovered fact and the signed event sequence remains intact.
- Windows TypeScript check passes. Full suites, Firefox/WebKit, forced process termination and power-loss recovery remain unverified.

Stage 2 remains **CONDITIONAL PASS**.

### One-click interrupted replacement recovery — 2026-12-20

When a signed supersession commits but the separate replacement-confirmation transaction aborts, the memory panel now exposes a direct explicit-confirmation action in the recovery card. The action reuses the normal trusted status transition; it does not bypass the signed-event validation, and reloading the saved candidate remains non-confirming.

- The focused Chromium regression passes **1/1**: inject an abort at replacement confirmation, verify the old fact remains signed as superseded and the new fact remains a linked review candidate, use the recovery-card confirmation action, then verify one confirmed replacement and the expected trust-chain sequence.
- npm run build:web passes; the Playwright browser test reuses the separately started preview server to avoid the combined build/preview timeout. Full suites, Firefox/WebKit and process/power-loss recovery remain unverified.

Stage 2 remains **CONDITIONAL PASS**.

### Review, rejection and revocation rationale backup round-trips — 2026-12-20

Signed decision reasons for the remaining user-controlled fact transitions now have focused backup round-trip coverage. A confirmed fact marked for review preserves its reason as untrusted when imported, then displays it as authenticated after matching-key re-trust. A combined rejection/revocation flow checks the same downgrade and restoration for both terminal statuses.

- Chromium: signed mark-for-review rationale import/re-trust 1/1; signed rejection plus revocation rationale import/re-trust 1/1.
- Windows npm run check passes. The browser runs used a separately built current Web bundle and D-drive preview server; the complete Stage 2 suite, other browser engines, historical backups and process/power-loss recovery remain unverified.

Stage 2 remains **CONDITIONAL PASS**.

### Atomic replacement candidate creation — 2026-12-19

The replacement candidate is now prepared without persisting it. Its insertion shares the signed supersession transaction with the prior fact's confirmation revocation, reciprocal history link, trust-chain head, and accepted-proposal cleanup. If the transaction aborts, the previous confirmed fact remains unchanged, no orphan replacement candidate appears, and the trust chain does not advance. The still-open form can be retried; the user must explicitly submit again.

- Focused Chromium fault-injection regression passes **1/1**. It aborts after the previous fact mutation is queued, verifies the old fact, candidate absence, and trust chain are unchanged, then retries and verifies one complete replacement with its signed supersession and confirmation events.
- The TypeScript, Web and CLI production build passes. The follow-on interrupted-confirmation recovery regression passes **1/1**; full suites, Firefox/WebKit and OS process-crash behavior remain unverified.

Stage 2 remains **CONDITIONAL PASS**.

### Signed replacement-link binding — 2026-12-19

New supersession revocation events now sign the replacement fact ID, and the replacement's confirmation event signs the prior fact ID. Confirmation checks that the prior signed lifecycle event still points to the candidate before signing; the write transaction rechecks both records atomically. If both stored relationship pointers are rewritten, the prior lifecycle status and replacement confirmation are shown as invalid instead of retaining an authenticated label. Legacy events without an explicit relationship ID remain readable for compatibility and do not gain this stronger link guarantee retroactively.

- The focused Chromium supersession/backup/re-trust/two-sided-link-tamper case passes **1/1**. The four-case focused replacement suite passes **4/4**, covering lifecycle backup round-trip, link tampering, aborted supersession atomicity/retry, and interrupted confirmation recovery.
- TypeScript, Web and CLI production build passes. Other browsers, full suites and operating-system crash recovery remain unverified.

Stage 2 remains **CONDITIONAL PASS**.

### Sign an unchanged comparison and restore its trust — 2026-12-21

An unsigned, current pair comparison now exposes an explicit **Sign this comparison** action once local project trust is ready. It records the same verdict using the existing revision-checked signed transaction; neither fact is confirmed or reclassified. Changing or signing a comparison also clears the previously generated context so the user cannot reuse a stale comparison preview. The action is localized in all five interface languages.

- Focused Chromium regression passes **1/1**: unsigned comparison, trust setup, explicit same-verdict signing with one appended event, context invalidation/rebuild, changed verdict, backup downgrade, isolated-device matching-key re-trust, and authenticated display after reload. Raw imported records deliberately remain unverified; the read path derives authentication from the trust chain instead of rewriting that cached field.
- TypeScript, Web build and dictionary tests **2/2** pass. Earlier attempts exposed a missing asynchronous restore-completion wait and an assertion that incorrectly treated raw IndexedDB data as the derived authentication result; both fixture assertions are corrected. A separate anchored-grep invocation selected no tests and is excluded from passing evidence.
- Hosted Windows ancestor ACL execution, other browser engines, real WorkBuddy/Codex continuation and full product acceptance remain unverified. The Stage 7 fixture wiring was checked without production-policy changes; its single local contract test passes, not its hosted ACL runtime.

Stage 2 remains **CONDITIONAL PASS**; the ten-stage goal remains incomplete.

### Expiry crossing during memory correction — 2026-12-21

Correcting a still-active fact now rechecks its lifecycle before save. If its expiry passed while the form was open, the saved replacement becomes a separate `needs-review` record linked through `reconsiders`; the expired source remains immutable history and its past deadline is not copied. Reconsidering an already-terminal fact also starts without its past expiry, and the form explains that a new optional date can be chosen. The form explains when a retained date has passed. Correcting an active same-user fact with no expiry now removes both the old `expiresAt` and stale `expiredAt` fields.

- Focused Chromium regressions pass **3/3**: an open correction crossing its deadline creates a linked review item, clearing a future expiry removes the stored deadline, and a passed date is disclosed before saving. Windows `npm run check` passes.
- Additional focused Chromium regression passes **1/1**: after the source fact is visibly expired, explicit reconsideration creates a linked review item with no inherited deadline. The fixture waits for the terminal card and new review card before reading the snapshot; no broader suite was rerun. The localized form note explains the cleared expiry.
- This is synthetic local-browser evidence; real client refresh/continuation, other browser engines, and the full Stage 2 acceptance remain unverified. Stage 2 remains **CONDITIONAL PASS**.

### Live-page expiration refresh and shared-state propagation — 2026-12-21

An open project-memory panel now schedules one bounded refresh for the nearest future expiry while the panel is visible. It does not poll continuously, avoids 32-bit timer overflow for distant dates, and rechecks immediately when the document becomes visible again. The refresh materializes the existing atomic signed expiration transition, removes the fact from the current context projection, retains its terminal history, and asks the project library to propagate the changed snapshot to the configured shared state. Background expiry refresh does not disable the user’s context controls; ordinary user-initiated refreshes retain their existing loading gate.

- Current-source Chromium expiration group passes **5/5**: local date selection, reminder correction, live same-page expiry/context removal with one authenticated expiration event, signed renewal, and reload/history preservation. The new live-page case advances Playwright time past the exact stored deadline without reloading or another user memory action.
- Windows typecheck and production Web build pass. The real shared-file/WorkBuddy client remains outside this synthetic browser evidence; the callback uses the existing project-library shared-state synchronization path and no new storage protocol.
- The ten-stage goal remains incomplete; process-kill/power-loss recovery, other browser engines and real cross-client continuation remain open.

Stage 2 remains **CONDITIONAL PASS**.

### Manual pair comparison beyond heuristic hints — 2026-12-21

Each memory fact now has a collapsed manual comparison picker for any other fact in the same category; task facts are further restricted to the same task state. The user can record either verdict through the existing revision-checked, mirrored comparison path, which retains its existing local-signing behavior. No similarity guess is made and neither fact's lifecycle status is changed by the comparison.

- A focused Chromium regression passes **1/1** for two same-category facts with unrelated wording and topics that do not trigger a heuristic hint. The user records “Same claim” as unverified, enables local project trust, then explicitly signs it; one authenticated event is mirrored to both decisions while both facts remain in review.
- Production Web build and TypeScript check pass. This provides a manual path for missed paraphrases, not automatic semantic equivalence or factual verification; Stage 2 remains **CONDITIONAL PASS**.

### Auditable rationale for manual comparisons — 2026-12-21

Manual same-category comparisons now accept an optional bounded decision reason. The reason is mirrored on both facts, included in the signed claim.similarity-reviewed event, retained by the validated backup-import path as unverified, and restored as authenticated only when the matching local trust chain validates the event. A changed or tampered mirror reason invalidates the current comparison without changing either fact's lifecycle status.

- The focused Chromium comparison regression passes **1/1**, covering a reasoned unverified comparison, visible rationale, mirrored stored data, explicit signing and the signed event details. The lifecycle unit regression passes **1/1** for a tampered mirrored reason; a separate browser backup round-trip was not rerun in this slice.
- TypeScript and the current Web production build pass. This records the user's review rationale but does not establish semantic equivalence, factual truth, external identity or cross-client continuation; Stage 2 remains **CONDITIONAL PASS**.

### Rationale entry on heuristic comparison cards — 2026-12-21

The same bounded comparison reason is now available directly on heuristic similar-claim cards, not only in the collapsed all-facts picker. Each card keeps its input isolated by fact pair, sends the note through the existing revision-checked mirrored store, and displays the saved reason beside the trust status. It remains a user review aid; no lifecycle status or automatic semantic judgment changes.

- The focused Chromium heuristic-comparison regression passes **1/1**, covering visible reason entry, unverified mirrored persistence and status display. The current Web build and TypeScript check pass.
- Real-world semantic equivalence, factual truth, external client identity and cross-client continuation remain outside this local workflow; Stage 2 remains **CONDITIONAL PASS**.

### Read-only task continuation packet — 2026-12-21

The MCP read surface now exposes `threadpack_project_task_context` for one unfinished confirmed task. It returns a bounded saved conversation anchor when the task has one, the current snapshot/projection identifiers, evidence binding status, and the current temporary claim. The packet is explicitly read-only: task text, saved messages and client labels remain untrusted data, and a client still needs an active claim before submitting a result. It never asserts external client identity.

- The focused canonical MCP projection regression passes **1/1**, covering tool discovery, task selection, an exact saved-message quote anchor, unverified evidence status, an active claim from the shared backup, untrusted boundary text and claim-required metadata. The authenticated task-lease fixture was extended to exercise a continuation packet under a client-held claim, but the current Windows test root fails closed at the existing ancestor ACL policy gate before registry setup; that authenticated run is **NOT VERIFIED**. A mistakenly broad test invocation also reported 16 unrelated/environment failures (including the same ACL gate and the known UTC DST expectation); no broad-suite pass is claimed.
- TypeScript check passes. This is a local MCP continuation surface, not proof of WorkBuddy/Codex configuration consumption, external identity, model tool calls or real cross-client continuation; Stage 2 remains **CONDITIONAL PASS** and the ten-stage goal remains incomplete.

### Reject confirmation that crosses a fact expiry deadline — 2026-12-22

The signed confirmation transaction now checks the fact's expiration against the live clock in the fact-write callback, after signing and after the transaction's preceding trust/anchor reads. If the deadline was crossed while confirmation was being prepared or the transaction was waiting on those reads, throwing inside the transaction aborts the trust event and fact write together rather than confirming already-expired memory. The next lifecycle read remains responsible for persisting the signed expiration transition.

- The exact boundary regression passes **1/1**: before deadline is allowed, deadline equality and after-deadline are rejected, and an absent deadline is allowed. TypeScript passes.
- The focused signature-delay expiry regression passes **1/1** on Chromium, Firefox and WebKit: confirmation is held across the deadline and rejected atomically; the UI immediately refreshes to one signed claim.expired event and expired fact, with no claim.confirmed event. Closing and reopening the project library produces no duplicate event. The fixture restores native WebCrypto after releasing the held confirmation so the expiration signer is not intercepted. The precise boundary unit test passes **1/1**, the full lifecycle unit file passes **14/14**, and TypeScript passes.
- Full Stage 2 acceptance, broader lifecycle suites/browsers and real external-client continuation remain open. Stage 2 remains **CONDITIONAL PASS**.

### Make local-calendar expiry tests portable across host timezones — 2026-12-22

The DST reminder regression no longer hard-codes North American 23/25-hour transition lengths, which made it fail on UTC hosts despite correct local-calendar behavior. It now validates the host's constructed local day boundary (23, 24 or 25 hours) and retains inclusive-last-millisecond / exclusive-next-day boundary checks.

- The complete memory-lifecycle unit file passes **14/14** on this Windows host; TypeScript passes. This is test portability evidence and does not claim browser DST verification in every timezone.
- Broader Stage 2/browser acceptance and real external-client continuation remain open; Stage 2 remains **CONDITIONAL PASS**.

### Preserve expiry during a delayed lifecycle decision — 2026-12-23

Non-confirmation status transitions now recheck the fact deadline at the atomic mutation boundary. If a pending signed rejection is still being signed when the fact expires, its rejection transaction aborts and the expiration lifecycle is materialized instead; the UI returns to the terminal expired fact rather than recording an inaccurate rejection. Local unsigned status transitions also check the deadline inside their IndexedDB transaction.

- A focused Chromium regression holds the rejection signature across the expiry deadline and verifies exactly one signed `claim.expired` event, no `claim.rejected` event, and the final `expired` state (**1/1**). `npm run check` passes.
- Other status-transition races and broader lifecycle/browser acceptance were not rerun. Real external-client continuation remains open; Stage 2 remains **CONDITIONAL PASS**.

### Preserve expired source history during delayed correction — 2026-12-23

When a signed correction's supersession signature completes after the source fact's deadline, the supersession transaction now aborts atomically. The expired source is materialized as expired, and the unsaved replacement is retried as a separate user review candidate linked with `reconsiders`; a copied deadline that has already passed is not carried forward, but a new future deadline selected in the form is preserved. The UI reports the saved review state rather than claiming the replacement was confirmed.

- The focused Chromium regression passes **1/1**, checking that the old fact remains expired and unsuperseded, the new item is linked as a review candidate with a fresh user-selected expiry, and only the expiration transition—not supersession—is recorded. TypeScript passes.
- Other browsers, broader lifecycle races and real external-client continuation remain open; Stage 2 remains **CONDITIONAL PASS**.

### Preserve expiry during evidence-relationship review — 2026-12-23

Evidence-relationship assessment can read source history and wait for a local signature before updating a confirmed fact. The relation mutation now checks the deadline again at its actual write boundary. If the expiry passed while its attestation was being signed, the relation transaction aborts and the expiration lifecycle is materialized instead; the evidence relation remains unchanged.

- Focused Chromium passes **1/1** with the signature held across expiry: the fact becomes expired, its relation stays unverified, and the trust history gains only the existing expiration revocation event (`reason=expired`), not a relation-attestation event. TypeScript passes.
- This covers the evidence-relation transaction only; broader lifecycle races and real external-client continuation remain open. Stage 2 remains **CONDITIONAL PASS**.

### Abort pair comparisons that cross a fact expiry — 2026-12-23

Trusted similarity decisions mutate both facts in one trust transaction. The signed path now rechecks both current fact deadlines in each mutation callback after the signature is available; the unverified path rechecks both after its IndexedDB reads and before writing either mirror. A deadline crossed during signing aborts the signed event and both mirror changes, then materializes the existing expiration transition and refreshes the panel.

- Serial Chromium comparison regressions pass **2/2**: the existing same-category pair still stores and signs mirrored decisions, and a delayed signature crossing expiry leaves both decisions absent while recording only the fact's signed expiration (**1/1**). TypeScript passes.
- Other browsers and broader pair-contention/lifecycle cases were not rerun. Semantic equivalence, external-client identity and real cross-client continuation remain open; Stage 2 remains **CONDITIONAL PASS**.

### Pair-comparison expiry guard follow-up — 2026-12-23

The comparison UI now refreshes the project projection immediately when the atomic pair write aborts because a fact reached its expiry deadline, so both facts and the comparison controls reflect the new lifecycle state without relying on a later page reload.

- The existing same-category signed comparison and the delayed-expiry pair regression pass serially in Chromium (**2/2**); TypeScript passes. The DPAPI-protected Windows authenticated launcher fixture also passes **1/1** using the already-protected per-user credential root. That launcher check validates its own synthetic read-only/task receipt path; it does not exercise similarity comparison or a real external AI account.
- Broader pair contention, other browsers, hosted ACL execution and real WorkBuddy/Codex identity or continuation remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Recheck a new fact's expiry at persistence — 2026-12-23

Creating a fact may asynchronously prepare conversation evidence after the form's initial date validation. The IndexedDB write transaction now rechecks that the selected expiry is still in the future immediately before constructing and storing the fact. If the local end-of-day deadline passed during evidence preparation, no fact is written and the form can be retried with a newly selected future date.

- A focused Chromium regression delays the evidence fingerprint across the chosen deadline, verifies the failed attempt leaves no fact, then selects the next local date and saves the review candidate successfully (**1/1**). TypeScript passes.
- This guards new fact creation; unrelated storage interruption and broader browser/lifecycle coverage were not rerun. Stage 2 remains **CONDITIONAL PASS**.

### Refresh trusted memory in other open ThreadPack tabs — 2026-12-24

After a committed IndexedDB transaction changes memory, project-trust, trust-event or trust-anchor records, ThreadPack now broadcasts only the changed store names over a same-origin `BroadcastChannel`. Other open project-memory panels reload the durable facts and trust projection, clearing any generated context based on the prior state. No fact content, project path, credential or token is placed on the channel; browsers without `BroadcastChannel` retain the existing local-tab behavior.

- The Web build and a focused Chromium two-tab lifecycle regression pass. The regression changes a confirmed fact to needs-review in one tab and verifies the second tab removes its stale confirmed view and displays the current review state (**1/1**).
- This is synchronization between local ThreadPack tabs only. Other browser engines, process-crash behavior and real WorkBuddy/Codex refresh or identity remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Report partial AI memory extraction saves — 2026-12-24

AI extraction can return several evidence-backed proposals that are persisted as separate review facts. If a later IndexedDB write fails after an earlier proposal committed, the panel now reloads the durable proposal state, attempts shared-backup propagation, and displays a localized partial-save notice with the saved count. Already-committed suggestions remain visible as unconfirmed proposals; the UI no longer reports an undifferentiated extraction failure while hiding records that were saved.

- A focused Chromium regression injects a failure on the second proposal write and verifies the first proposal is visible, the second is absent, and the partial-save notice remains after the parent project refresh (**1/1**). The current Web build and TypeScript check pass.
- This is a synthetic endpoint/storage-failure test, not real model-provider or cross-client acceptance. Other browsers and broader storage-failure modes remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Refresh stale evidence after a revision changes in another tab — 2026-12-24

Session/revision transactions now publish their changed store names through the same-origin project-memory channel. The project-library host refreshes saved-session summaries for those notifications, and the memory panel prefers a newer current version from its refreshed IndexedDB state over an older session prop. A previously source-matched fact consequently shows stale evidence after another open ThreadPack tab saves the next revision; the fact remains a review candidate and is not rewritten or promoted automatically.

- A focused Chromium two-tab regression saves a version-1 source-linked review fact, updates that session to version 2 in a separate tab, and verifies the first tab refreshes both the session version and stale-evidence badge (**1/1**). The Web build passes.
- This verifies local same-origin ThreadPack tabs only. Other browser engines and real WorkBuddy/Codex source refresh remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Exclude stale confirmed claims from AI extraction context — 2026-12-24

The local AI extraction prompt no longer includes a confirmed memory summary when any conversation citation is missing its session/version binding, references a missing session, or points to an older saved revision than the current session. The historical fact and its signature are preserved in project memory and remain visible with the stale-evidence warning; only its reuse as current context for a new AI extraction is withheld. Explicitly selected current conversation excerpts still follow the existing privacy disclosure and evidence-citation rules, and returned suggestions remain pending review.

- A focused Chromium regression confirms a saved version-1 citation becomes stale after the session advances to version 2, the signed fact remains unchanged, and the next AI request omits that stale statement from current-memory context while saving a separate evidence-backed proposal (**1/1**). Web build and TypeScript pass.
- The fixture uses a synthetic endpoint and local browser storage. Other browsers and real model-provider behavior remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Refresh evidence through an explicit stale-fact review action — 2026-12-24

User-entered facts with stale conversation citations now expose a dedicated “Refresh evidence and review” action. Opening it reloads the citation session's revision index and selects the actual current version, rather than inheriting a stale selector list. Saving the refreshed citation uses the existing memory lifecycle transaction: the prior confirmed fact is moved to needs-review, its existing confirmation is revoked through the recorded trust history, and both the historical v1 and new current citation remain attached. The action never auto-confirms the revised evidence.

- A focused Chromium regression covers the complete saved session v1 → v2 → stale badge → refresh action → current citation → pending-review flow. It verifies the v1 and v2 citations both remain and the prior claim.confirmed plus claim.confirmation-revoked trust events are retained (**1/1**). Web build and TypeScript pass.
- This is a synthetic same-device browser workflow, not real cross-client source refresh or external identity acceptance. Other browsers and provider behavior remain open; Stage 2 remains **CONDITIONAL PASS**.

### Recover a stale citation after its saved session is removed — 2026-12-24

Conversation evidence is now marked stale when its referenced saved session is unavailable, not only when a higher revision exists. For a user-entered fact with a stale conversation citation, the explicit refresh action offers the remaining saved sessions and explains that the old source is missing. The user selects an exact message and submits a new review candidate through the existing lifecycle path; the old citation remains in history, and no confirmation is restored automatically.

- A focused Chromium regression removes the cited session/revision while retaining the fact, verifies the stale-source notice, selects a different saved session and exact message, and confirms the item remains needs-review with the orphaned and new citations both preserved (**1/1**). The Web build and TypeScript check pass.
- This uses synthetic IndexedDB fixtures and one local browser. Other browser engines, process interruption and real external clients remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Repair conversation citations missing revision binding — 2026-12-24

Conversation evidence without a saved session or revision binding now appears stale instead of being silently omitted from the freshness warning. When saved source sessions are available, user-origin facts can use the existing explicit refresh action to select a current revision and message; the unbound historical citation remains, and the refreshed fact stays pending review.

- Focused Chromium regressions pass **2/2**: an unversioned citation shows the stale marker and refresh action, and a mixed old/current citation set marks only the old revision stale. Rebinding preserves the historical citation and leaves the fact pending review. The Playwright web-server build ran `npm run build:web` successfully.
- The regression uses synthetic local IndexedDB and one browser. Other browser engines, real external-client behavior, and citations with a missing session ID were not separately exercised; Stage 2 remains **CONDITIONAL PASS**.

### Reject future conversation revisions from current AI memory — 2026-12-24

Conversation evidence is now considered current only when its saved revision exactly equals the session's current revision. A citation pointing to a future or otherwise unavailable revision is stale and is excluded from the next AI extraction context, rather than being accepted by the previous older-than-current comparison. The historical fact remains visible and signed state is not silently rewritten.

- Focused Chromium regression passes **1/1**: a confirmed fact whose citation is moved to a future revision is marked stale, omitted from `currentMemory`, and a separate evidence-backed proposal remains pending review. `npm run check` passes.
- The fixture is synthetic IndexedDB on one browser and models an inconsistent local record; other browsers, storage repair and real model-provider behavior remain unverified. Stage 2 remains **CONDITIONAL PASS**.

### Explain missing conversation bindings during evidence refresh — 2026-12-24

The stale-evidence correction form now explicitly explains when a cited conversation or revision binding is missing or unavailable. This includes citations without a session ID or version, not only sessions deleted from the project. The user is directed to choose a saved conversation and exact message before submitting the replacement review item; the lifecycle remains pending-review.

- The affected unversioned-citation Chromium regression passes **1/1**, and `npm run check` passes. The message is localized in English, Chinese, Spanish, French and Japanese.
- This is a local UI disclosure and does not repair evidence automatically or verify external clients; broader browser and real-client acceptance remain open. Stage 2 remains **CONDITIONAL PASS**.

### Exclude locally unauthenticated confirmed imports from AI context — 2026-12-24

The project-memory AI extraction prompt now includes only confirmed facts whose local confirmation trust is `authenticated`, in addition to the existing exact-current-evidence requirement. A confirmed record imported from another device remains visible and reviewable with its unverified label, but it is not presented to a model as trusted current memory until this device re-trusts the matching project identity. Returned AI suggestions remain pending review.

- Focused Chromium regression passes **1/1**: a locally confirmed fact is downgraded to the untrusted-import state, remains visibly confirmed but unauthenticated, and is omitted from `currentMemory` while a separate proposal is saved. `npm run check` passes.
- This is a synthetic local trust-state fixture; re-trust UI, other browsers and real model-provider/client behavior remain unverified. Stage 2 remains **CONDITIONAL PASS**.

### Re-admit a confirmed fact after evidence refresh — 2026-12-24

AI current-memory selection now accepts an authenticated confirmed fact when at least one conversation citation exactly matches the session's current revision, even if the same fact retains older historical citations. A refreshed fact still requires explicit user confirmation after the prior confirmation is revoked; only then does the current citation re-enter AI context. Facts with only stale/unavailable conversation evidence remain excluded.

- Focused Chromium regression passes **1/1** through session v1 → v2, explicit evidence refresh, pending review, second explicit confirmation and AI extraction. It verifies the old and current citations remain visible and the current statement is present in `currentMemory`.
- This does not infer truth from a current citation or verify real model providers/clients; broader browser and external-client acceptance remain open. Stage 2 remains **CONDITIONAL PASS**.

### Exclude source-integrity failures from AI current memory — 2026-12-24

AI current-memory selection now also requires a current conversation citation to have `source_matched` binding status. In the synthetic fault fixture, the cited revision content changes without a matching fingerprint update: the historical fact remains visible, its citation is labeled `revision_integrity` invalid, and its prior confirmation no longer authenticates. A separate valid saved session can still be selected for extraction, but the invalid source-backed fact is omitted from `currentMemory`.

- Focused Chromium regression passes **1/1**, covering a still-current version number with a failed source fingerprint, visible invalid-binding/authentication state, and omission from an extraction that uses another valid session.
- This is local fault-injection evidence; it does not verify external providers or clients. Other browsers and broader Stage 2 acceptance remain open.

### Recover from a corrupt cited revision without selecting it again — 2026-12-24

A conversation citation whose binding is not source-matched now appears stale even when its session's current-version number is unchanged. The evidence-refresh form avoids sessions associated with failed/unverified conversation bindings and starts with another available saved session; if none is available, the user can still choose a non-conversation source. Saving uses the existing pending-review path and retains the invalid historical citation instead of silently replacing history.

- Focused Chromium passes **1/1**: alter the cited revision without updating its fingerprint, verify invalid binding and confirmation-authentication warnings, use a separate valid saved conversation to rebind, and verify both old and new citations remain on a needs-review fact. The same flow confirms the invalid fact is not included in AI current memory while a separate proposal can still be extracted.
- This is synthetic local IndexedDB fault injection on Chromium. Other browser engines, power-loss recovery and real external clients remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Omit stale conversation anchors from MCP task continuation — 2026-12-24

The read-only MCP task-continuation packet now includes a conversation quote anchor only when its bound saved revision is the session's current version. An unfinished task may still be returned without an anchor when its only valid citation is historical; the packet therefore does not silently present an old instruction or checkpoint as current. A newer verified current citation remains preferred when available.

- Focused Node MCP regressions pass **2/2**: the newest current anchor is selected over older/invalid entries, and a task with only a version-1 citation against a version-2 session returns `source: null`. `npm run check` passes.
- This is synthetic local backup evidence and read-only MCP behavior, not real WorkBuddy/Codex identity or continuation acceptance. Other browsers and external clients remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Refresh trusted memory when a tab returns to the foreground — 2026-12-24

Project-memory panels now reload their local facts, session index and trust projection when the document becomes visible or the window regains focus, in addition to the existing same-origin change broadcast. This recovers from a suspended tab or a missed broadcast without sending fact content over the channel. It also clears generated context through the existing refresh path.

- Focused Chromium regression passes **1/1**: a second tab changes a confirmed fact while its broadcast is intentionally suppressed; the first tab stays stale until a visibility event, then reloads the fact as needs-review and removes its confirmed view. The Playwright web build/typecheck passes.
- This is local same-origin ThreadPack synchronization only; background/OS suspension behavior beyond the visibility/focus event, other browsers and real WorkBuddy/Codex refresh remain unverified. Stage 2 remains **CONDITIONAL PASS**.

### Continue AI extraction when one selected session is unreadable — 2026-12-24

AI extraction now isolates saved-session reads: a missing, corrupted or otherwise unreadable selected conversation is skipped, while remaining valid selected sessions can still supply evidence. The UI reports the skipped-session count in all five supported languages. If no valid evidence remains, extraction still fails closed and does not send a request.

- Focused Chromium regression passes **1/1**: a fingerprint-damaged selected session is omitted from the request, a second valid session is sent, its evidence-backed suggestion remains pending review, and the UI reports one skipped conversation. With only the damaged session selected, the test also confirms the provider route is not called and extraction fails closed with the skip warning.
- This validates synthetic local storage and one Chromium workflow only. Other browsers, real providers/clients and broader storage-failure modes remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Mark malformed conversation revisions in generated project context — 2026-12-24

The manually generated project-context export now treats a missing session, missing revision, future revision, or non-current revision as stale/unavailable conversation evidence. It reports that condition in the evidence block and includes it in the stale-evidence count instead of presenting it as a current source. Repository, test and user-recorded evidence keep their existing semantics.

- The focused context unit regression passes **1/1** for both a future revision and a missing session/version, and the existing targeted Node test process reports the new case passed.
- This is a local context-export guard; it does not repair records or establish external client/model behavior. Broader suites and Stage 2 acceptance remain **CONDITIONAL PASS**.

### Count invalid current-version bindings as stale in manual context — 2026-12-24

The manual project-context export now marks a conversation citation stale/unavailable when its binding status is invalid, even if its numeric version equals the session's current version. The stale-evidence count includes this case, while evidence details retain the specific invalid-binding reason. This aligns the generated context summary with the invalid-source omission in AI extraction.

- Focused project-context Node regressions pass **2/2**, including missing/future revisions and a current-version citation with `revision_integrity` failure; the latter is explicitly labeled in the generated evidence block. TypeScript check passes.
- This does not repair the stored revision or authenticate the claim. Full suites and external client/context consumption remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Identify skipped conversations in partial AI extraction feedback — 2026-12-24

When selected conversations fail local integrity/availability checks, the AI-extraction notice now reports the skipped count and up to four normalized local session titles. Titles are displayed only in ThreadPack and are not added to the AI request; valid sessions still produce proposals that remain pending review.

- The focused Chromium regression passes **1/1** for mixed valid/unreadable sources, verifies the skipped title is shown locally but absent from the provider request, and confirms the no-valid-source path still sends no request. TypeScript checking passes; the notice has all five supported locale entries.
- This improves local diagnosis only. Real providers/clients and broader source-failure modes remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Navigate from exact duplicate refusal to terminal history — 2026-12-24

When exact normalized claim reuse is rejected because a rejected/inactive terminal record already exists, the UI now offers a direct action to focus that historical record. The user can then choose the existing explicit reconsideration flow; the refusal itself still creates no duplicate, reopens no terminal fact, and confirms nothing.

- The focused Chromium terminal-record flow passes **1/1** through refused duplicate, direct focus of the original record, explicit reconsideration and creation of a separate `needs-review` item. TypeScript check passes.
- This is a local recovery path; semantic-equivalence detection and external-client acceptance remain outside this exact-text guard. Stage 2 remains **CONDITIONAL PASS**.

### Withhold invalid conversation excerpts from manual context — 2026-12-24

Manual project-context generation retains the citation reference, freshness and invalid-binding reason, but no longer emits the quoted text when a conversation binding is explicitly `invalid`. This keeps an unverifiable excerpt from being copied into a downstream context pack as if its contents were available evidence; other evidence types and unverified user-entered material keep their prior semantics.

- Focused Context Node regressions pass **2/2** for invalid/current, missing/future and historical evidence; the regression asserts that the invalid quote is absent and the invalid reason remains. TypeScript check passes.
- This is export-time withholding, not repair of the stored citation or proof about external consumers. Broader suites and external client consumption remain unverified; Stage 2 remains **CONDITIONAL PASS**.
- The structured Context Pack projection applies the same withholding; canonical exporter validation accepts only that specific omission for invalid conversation bindings. The regression also checks the packaged JSON contains no invalid quote.
### Decision register export for human handoff — 2026-12-27

Project memory now exposes a JSON decision-register download containing current, historical and pending-review decisions, lifecycle/status history, trust states and lineage links without copying evidence quotes, source paths or session identifiers. The export is explicitly unredacted decision text, not a restorable backup, independent verification or authorization. It derives from the current projection, so expired facts and legacy AI confirmations retain their safe projected status.

- The focused Node regression passes **4/4**, covering project isolation, lineage, expiry, legacy AI confirmation withholding and empty registers.
- The browser smoke downloaded an empty register from a newly created project and verified the explicit threadpack-decision-register JSON envelope. This is a local export usability check; broader browser suites and external client consumption remain unverified. Stage 2 remains **CONDITIONAL PASS**.

### Identify a decision-register source projection — 2026-12-28

Decision-register JSON now includes an additive `sourceProjection` block with the canonical memory projection version and deterministic state key. Consumers can tell whether two exports represent the same local memory snapshot despite record ordering, and detect a changed decision or lifecycle projection. The state key is explicitly a comparison label only: it is not cryptographic, does not authenticate the export, and does not prove provenance or truth. Existing decision-register envelope version and decision record fields are unchanged.

- Focused export regressions pass **5/5**, including stable keys under fact reordering, key change when a decision statement changes, and an explicit non-authentication boundary. TypeScript checking passes; external client consumption remains unverified and Stage 2 remains **CONDITIONAL PASS**.

### Decision-register UI export of a pending review item

The Decision Register UI can export a non-empty pending decision from the current local projection. Its JSON includes the project ID and `sourceProjection.projectionVersion` / `sourceProjection.stateKey`. The Chromium browser regression verifies that the exported decision is still pending review, includes conversation evidence, and does not expose the source message text or source filename.

- Focused Chromium browser regression: **1/1 passed** with synthetic local data.
- This records local UI/export behavior only; it does not verify real WorkBuddy/Codex use. Broader browser suites and external-client acceptance remain unverified; Stage 2 remains **CONDITIONAL PASS**.

### Compare a prior decision-register export locally

The Decision Register UI can compare a previously exported JSON file with the current local project snapshot. It reads the file locally with a **256 KiB** size limit, checks the ThreadPack decision-register envelope, requires the project ID to match the current project, and checks the source projection version and state-key format. It then compares only the state key and reports `same` or `changed`. The operation is read-only: it does not write the file or project, upload data, or validate a signature, source provenance or factual truth. The UI is localized in all five supported locales.

- Local Node helper tests: **7/7 passed**. Chromium closed-loop browser regression: **1/1 passed**. The Playwright run including Web build and TypeScript check passed.
- The exact source candidate `92ebda85f6cefdc917a05b3608db3e20df40a0be` is now included in the Windows Setup, single-file Portable and directory Bundle. Setup/Portable smoke and Bundle archive/CLI-help evidence are recorded in [the Windows candidate package report](windows-portable-candidate.md); the Bundle UI/project-restart smoke remains **NOT VERIFIED**. These results do not represent real WorkBuddy/Codex acceptance. The artifacts are unsigned; signing, clean-machine, hosted ACL and external-client acceptance remain open. Stage 2 remains **CONDITIONAL PASS**.

### Decision-register change counts by ID — 2026-12-28

The prior-export comparison still compares the complete canonical project-memory `stateKey`; the new decision summary is additional detail, not a replacement for that comparison. It matches decision records by decision ID and reports counts for added, changed and removed decisions. A record counts as changed when any of its `topic`, `statement`, `lifecycle` or `status` values differs. These are decision counts, not per-field totals. A change elsewhere in project memory can still make the full `stateKey` differ while all three decision counts are zero. The result is `same` only when the full key matches and all three counts are zero.

The local JSON file remains capped at **256 KiB** and must pass ThreadPack envelope/version, project ID, projection version and state-key format checks. Decision rows are validated, including duplicate-ID rejection, before comparison. The operation does not write project/file data or upload it. A failed read or projection of current project memory is surfaced as a distinct memory-load error, not as `same`, `changed` or an invalid prior export. A displayed comparison is cleared when the project-memory projection changes. Neither the key nor the counts authenticate the export, identify its author, establish provenance or prove factual truth. UI labels are localized in English, Spanish, French, Japanese and Chinese.

- Local Node helper tests: **7/7 passed**. Chromium E2E: **1/1 passed**, including the added-decision result **1 added / 0 changed / 0 removed**. The Playwright run's Web build and TypeScript check passed; the full test suite was **NOT RUN**.
- Exact source commit: `7144573ee936f95f4700a7a5d26f114938ef22a2`. Exact Windows package hashes and smoke boundaries are recorded in [the Windows candidate package report](windows-portable-candidate.md).
- These results use local synthetic project data. Real WorkBuddy/Codex identity, configuration consumption, tool calls and continuation, clean-machine behavior, hosted ACL validation and authorized release remain open. Stage 2 remains **CONDITIONAL PASS**.

### Decision-register change details — 2026-12-29

The comparison now returns a bounded local sample of decision topics in each added, changed and removed category (at most **20 per category**), while retaining full counts. Changed records include the old topic when the topic itself was renamed. The details are keyed by decision ID, remain bound to the current projection `stateKey`, and are rendered as plain local UI text; no decision statement, source quote or path is sent anywhere. The full canonical state-key comparison and its non-authentication boundary are unchanged.

- Local Node helper tests: **8/8 passed**. `npm run check` passed. The full suite was **NOT RUN**.
- The initial follow-on Chromium attempt did not observe the added-decision detail after file selection; its unresolved status is superseded only for the specific visible added-row flow by the focused follow-up recorded below.
- Source implementation: `a79610e3be056f67618a667706a460a60e0deb5e` (pushed to the candidate branch). The historical `7144573ee936f95f4700a7a5d26f114938ef22a2` artifacts below do **not** contain this later UI detail change; the current-source `852e01d` package evidence is recorded in [the Windows candidate report](windows-portable-candidate.md).
- Real WorkBuddy/Codex identity, configuration consumption, tool calls and continuation, clean-machine behavior, hosted ACL validation and owner-authorized release remain open. Stage 2 remains **CONDITIONAL PASS**.

### Decision-register before/after comparison detail — 2026-12-30

Changed-decision comparison samples now carry the prior and current statement plus prior/current status for each listed decision. Statement previews are capped at 240 Unicode code points and remain local to the comparison UI; the existing 20-items-per-category bound and full change counts are unchanged. Added and removed rows retain their topic-only summaries.

- Focused decision-register Node tests pass **8/8**, including prior/current statement and status values plus the preview cap. `npm run check` passes.

### Decision-register lifecycle and grapheme-boundary review correction — 2026-12-30

Changed-decision details now expose lifecycle as well as status, so a lifecycle-only difference does not appear as an unexplained identical before/after pair. Statement previews now cap at **240 grapheme clusters**, preserving combining sequences and ZWJ emoji.

- Focused decision-register tests pass **9/9**, including lifecycle-only changes and grapheme-safe truncation; `npm run build:web` passes.
- At the time of this `395da86` entry, decision-detail Chromium and exact runtime smoke were not verified; the focused browser follow-up below updates the added-row UI evidence. Stage 2 remains **CONDITIONAL PASS**.

### Decision-register added-row browser follow-up

The focused comparison spec asserts that comparing a previously exported register after adding a decision visibly renders the `Added decision: Rollback owner` detail. It also verifies that rejecting that decision renders both the previous/current status and the decision statement in the changed-row before/after detail, before navigating back to the exact fact. `npm run test:e2e -- tests/browser/decision-register-comparison.spec.ts --workers=1` passes **1/1** on Chromium. Real WorkBuddy/Codex consumption remains open.

### Navigate from decision-register details to memory

Decision-register rows offer `Open related decision memory` only when the referenced fact remains in the current projection. A removed snapshot row with no current fact now explains that no current record is available instead of offering a dead link. These actions do not accept, reject or edit facts.

- `npm run check` and `npm run build:web` pass; focused decision-register Chromium E2E passes **1/1**. It verifies added detail/focus, a rejected decision changing to one changed row with exact-fact focus, and a synthetic missing snapshot row that shows the no-current-fact message without a dead link. Real external-client consumption remains open.
- Current source `bdcba54` includes the action in all five UI languages; the latest Setup/Portable artifacts and their exact smoke evidence are recorded in [the Windows candidate report](windows-portable-candidate.md). This local UI does not authenticate external clients.

### Decision-register comparison export-time context — 2026-12-30

When a previously exported decision register is compared, the UI now displays the export time declared by that file using the current locale and explicitly labels it unverified. Comparison rejects malformed or out-of-range timestamps, but remains backward-compatible with version-1 registers that omit the field. The displayed date is context only: it is not a signature, provenance check or proof of when the file was created.

- Decision-register helper tests pass **9/9**, including malformed/out-of-range and missing-time cases; TypeScript passes; the focused Chromium comparison flow passes **1/1** and checks the localized-time cue.
- The cue is local comparison context only. Real external-client consumption, broader browser coverage and overall Stage 2 acceptance remain open.

### Export a local decision-comparison receipt — 2026-12-30

After comparing a prior decision-register file with the current project projection, users can now download a bounded JSON receipt with the comparison status, full change counts and the helper's capped before/after samples. It includes the current projection identity and labels the comparison as unverified; it is not a signed decision register and carries no evidence quotes, commands or credentials.

- Decision-register helper suite passes 10/10, npm run check passes, and the targeted Chromium compare→receipt-download→focus→compare flow passes 1/1. The browser fixture now waits until the comparison input is enabled after a review mutation before selecting the next file, avoiding the async-refresh timing race. External-client acceptance and overall Stage 2 remain open.

### Edit a reviewable task in place — 2026-12-30

The current candidate now lets users revise an unconfirmed, user-authored task fact in place. The update is bound to the source fact's expected revision and update time, rejects facts that changed or acquired confirmation/conflicts, and leaves the item pending review; it does not create a duplicate fact or confirm anything implicitly. This selectively adapts the task-editing increment from release-candidate/stage8-continuation-2026-12-07 (38dba59), rather than merging that divergent branch.

- TypeScript check passes and the focused Chromium regression passes **1/1**, verifying that an edited task keeps its fact ID, remains pending review and creates no duplicate record or conflict. The full suite and other browsers were **NOT RUN**. Real WorkBuddy/Codex identity and consumption, broader Stage 2 acceptance, Windows ACL and authorized release remain open.

### Separate projection and decision-row comparison — 2026-12-30

Prior decision-register comparisons now report two independent dimensions: whether the complete project-memory projection key changed and whether decision rows changed. The existing overall same/changed field is retained as the combined result for compatibility. The UI and downloaded comparison receipt both include the separate statuses, preventing an unrelated memory change from reading like a decision change; the receipt remains explicitly unverified.

- Decision-register helper tests pass **10/10**, npm run check passes, and the targeted Chromium flow passes **1/1** for exporting a register, adding a non-decision fact, comparing the old export, and downloading a receipt that says projection changed while decision rows are unchanged. Real client acceptance and overall Stage 2 acceptance remain open.

### Export omission counts for capped comparison details — 2026-12-31

Decision comparison receipts now include `omittedDetailCounts` for added, changed and removed decision samples. The existing 20-row per-category cap remains in place, while full change counts remain unchanged; a recipient can now distinguish an empty sample from details omitted by the cap. Receipt validation rejects detail arrays that exceed their cap or contradict the total counts.

- Decision-register helper tests pass **10/10**, TypeScript and `git diff --check` pass. No browser regression was rerun for this receipt-format-only slice; real-client acceptance and Stage 2 remain open.

### Retry automatic expiration while the memory panel stays open — 2026-12-31

If persisting a signed fact-expiration transition fails while the project memory panel remains open, the panel now schedules another attempt using the existing 60-second backoff instead of waiting for a reload or focus change. The aborted transaction leaves the confirmed fact unchanged; a successful retry writes exactly one signed expiration event.

- The Chromium fault-injection regression passes **1/1** and verifies the failed transition remains confirmed before the in-place retry changes it to expired. `npm run check` passes, and the Vite production build passes with output directed to a D-drive temporary validation directory. Full browser suites, other engines, hosted CI and real external-client behavior were **NOT RUN**.

### Show expired facts as expired — 2027-01-01

Memory cards now label the date of an expired fact as “Expired on” instead of reusing the editor's “Valid through local date” label. The display uses the persisted expiration timestamp, falling back to the due date for a projected expired record that has not yet been persisted.

- The focused Chromium expiry-boundary regression passes **1/1** and asserts the explicit expired label. Its Playwright web-server build passes TypeScript and production Web compilation. Full suites, other browser engines and real external-client behavior were **NOT RUN**.

### Correct an expired fact into a linked review item — 2027-01-01

Expired fact cards now offer a distinct “Refresh evidence and review” action alongside “Reconsider as a new review item”. The correction path refreshes from a currently matched source, rechecks the terminal source at save time, converts the result into a new `needs-review` item linked to the expired fact, and clears its past expiry. The old terminal fact remains unchanged, and the correction form explicitly explains this boundary.

- The focused Chromium regression covers correction and reconsideration, including confirmation being disabled for the terminal-source draft, preservation of the old terminal record, the new item’s review-only status/link and absence of an inherited past expiry; it passes **1/1**. The Playwright web-server production build also passes. Broader lifecycle suites and external-client behavior were **NOT RUN**.
