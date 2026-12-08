# Stage 7 MCP output backpressure — 2026-12-08

Status: Original backpressure increment **VERIFIED 3/3**; 2026-12-08 wait-deadline follow-up **VERIFIED 4/4**. The follow-up's TypeScript check and CLI build pass. Stage 7 remains **IN PROGRESS**, [overall product](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Change and contract

The active MCP stdio loop uses [createMcpOutputGate](../../../cli/mcp-output-gate.ts). Before dispatching each acquired frame it checks output state; after every normal, empty or oversized frame it waits if stdout requests drain. EOF awaits a zero-byte callback fence behind earlier writes, including writes below the high-water mark. Terminal output state/error/close invokes one callback that stops the server-owned stdin, wakes waiters and rejects through a fixed safe internal error. Construction observes already-terminal output; disposal retains observers across failed-callback/delayed-error ordering and later removes them. The original increment had no wait deadline; the follow-up below supersedes that limit. [Full contract and request/response example](../../architecture/mcp-output-backpressure.md).

The internal Error text is `MCP output transport closed.`; unchanged top-level CLI handling uses a generic localized diagnostic, so that literal is not claimed as stderr output. Business/authentication/write-policy/legacy payload paths and `--check`/help behavior remain unchanged by the scoped static comparison, not by a new complete regression run.

## Source and evidence identity

The starting pushed checkpoint is `d18bde236da96c2390464fee040cfa3d1b71bbf2`, branch `release-candidate/stage8-continuation-2026-12-07`. It predates this increment; uncommitted execution inputs are bound by raw hashes rather than claiming the checkpoint already includes them.

| Source/artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `cli/mcp-output-gate.ts` | 4,811 | `6195cff3db651daeb9fa1c05a569346f1559d5fd4308fcaec7d3aa32e5f5761f` |
| `cli/mcp-server.ts` | 103,061 | `c2472275998be85c54e77a6ddcdefcf5aef17e094049a53dc50b16ede1896983` |
| `tests/mcp-output-gate.test.ts` | 14,083 | `a5b7cbb9176687ce6f4a5d18b03c045f0c0a341da27ec61fd58f432f48d337eb` |
| `dist-cli/threadpack.mjs` | 388,721 | `0a41919c10ad498d96011beb38b6c4dd8e45a3e087192cc70ee53fae3bfdf1f3` |

| Check | Actual status |
| --- | --- |
| `npm run build:cli` | **VERIFIED**, one invocation, exit 0, 1.141479 seconds; six selected inputs stable. [Execution](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/build-cli-execution-run-1.json). No Web build, package, install or product test. |
| `npm run check` | **VERIFIED**, one invocation, exit 0, 12.9828614 seconds; six selected inputs stable, including final test bytes. [Execution](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/check-execution-run-1.json). |
| Independent static review | **No remaining static blocker** after the initial-state fix; [frozen review](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/independent-source-review.json) covers final source/test identities. No runtime is inferred from review. |
| Three targeted test groups | **VERIFIED 3/3**, one invocation, exit 0; zero failed/cancelled/skipped/todo. Node reporter 895.9731 ms; outer wrapper 1.282 seconds; nine recorded inputs and HEAD stable. [Execution](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/test-execution-run-1.json), [TAP](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/test-run-1.stdout.txt), [empty stderr](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/test-run-1.stderr.txt). |
| Independent runtime evidence review | **No remaining blocker; scoped increment may merge.** The [read-only review](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/independent-runtime-evidence-review.json) binds 12 existing evidence files and reconciles raw source/test/artifact identity, six-input build/check records and nine targeted-run inputs with actual execution/summary/TAP. The reviewer ran no product, build, test or Git command. |
| Whole-product/full-suite, slow-consumer real server, other OS and package installation | **NOT VERIFIED for this increment**. |

Initial static review found missing construction-time terminal observation. The final source calls `observeState()` after installing persistent listeners; a final test assertion creates the gate only after a controlled stream's actual close. This was corrected before authorized build/check/test; no runtime failure or rerun occurred. An intermediate test identity mismatch was resolved before final static freeze without executing tests or overwriting evidence.

## Executed targeted scope

The original command runs from `C:\Users\30317\.codex\worktrees\threadpack-stage8-continuation\ThreadPack`, using the existing coordinator-built artifact:

```powershell
& 'E:\node\node.exe' node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 --test-reporter=tap tests/mcp-output-gate.test.ts
```

| Completed group | Duration | Direct coverage |
| --- | ---: | --- |
| Production gate with controlled real Writable | 14.9424 ms | Held low-high-water-mark callbacks block the test-owned loop's second dispatch; release resumes it in order. Early drain does not hang. A pending write(true) still delays finish until the zero-byte callback fence. Normal disposal restores listener baselines without ending/destroying output. |
| Controlled Writable terminal lifecycle | 12.0895 ms | Actual close before construction triggers one terminal callback immediately. Error/close before ready and during drain yield only the fixed safe error. A failed write callback with `_destroy` delayed by two event-loop turns remains observed through disposal; terminal callback stays once and listeners return to baseline. |
| Actual built CLI, normal consumer | 223.678 ms | Ping, malformed JSON, oversized input, no-response initialized notification, small complete legacy context and final non-LF Unicode ping produce exactly five complete ordered JSONL responses. Two full fact rows/statements, included IDs, projection index and text remain intact; process exits 0 with empty stderr. Synthetic backup/inbox bytes and fixture directory entries remain unchanged. |

[Test summary](../evidence/ultimate-stage7/mcp-output-backpressure-20261208/test-summary-run-1.json) maps the three original passing test bodies to their assertions. The built-CLI fixture reads stdout normally: the helper's test-owned dispatch loop is not runtime proof that an actual server stops dispatch under a slow pipe consumer. Stopping owned idle stdin is a source-review conclusion, not an exercised server terminal scenario. Fixture creation/cleanup has filesystem activity; unchanged fixture files do not establish global zero writes. No retry, build, package or install command is invoked by the test run.

## Limits and change note

This is cross-response backpressure, not a bound on a complete old response, serialization allocation, already-supplied input chunk, all output paths or total heap/RSS. At the original checkpoint, `ready()` had no timeout and a consumer that never drained could wait indefinitely. The follow-up adds a 60-second bound to each pending `ready()` drain and `finish()` callback-fence wait. With no write, Node may not yet detect a physical remote disconnect. A pre-errored custom Writable with `autoDestroy: false`, `closed: false` and no future events can conservatively retain observers; it lies outside this active owned-stdout lifecycle. Logger cleanup can replace an earlier exception, but nested finally still disposes the gate.

Selected six-input build/check snapshots and the nine targeted-run files are limited identity records, not complete transitive dependency/host attestations. No before-fix product reproduction, physical memory pressure, CPU saturation or multihour performance target is verified; observed durations and failure deadlines are not performance acceptance criteria. Full authentication, credentials, revocation and task coordination remain outside these targeted tests.

No package is rebuilt: fixed `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/` excludes this source. Historical Windows full-suite **286 passed / 1 failed / 1 POSIX skip**, Firefox/WebKit failures/interruption, WorkBuddy P1, native-file reauthorization, policy-refused cleanup and external Stage 9 blockers remain open. The original increment adds the gate, targeted tests, transport contract and a short integration link; it does not remove any historical result.

## Stage 7 MCP output wait deadline follow-up — 2026-12-08

The production gate uses a fixed 60-second timeout for each pending stdout drain wait and each EOF callback-fence wait. The internal gate accepts a shorter test timeout; there is no CLI or client setting. A timeout uses `MCP output transport closed.`, invokes the existing terminal callback that destroys `process.stdin`, destroys stdout, and keeps error/close observers until stdout terminates. Ordinary `dispose()` does not itself destroy stdout. Business handling, filesystem/logging work and mutations do not use this timeout.

`npm run check` and `npm run build:cli` each **PASSED**. The final focused `tests/mcp-output-gate.test.ts` run **PASSED 4/4**: backpressure/normal finish, short-timeout cases for never-drain and a hung finish callback, terminal error/close handling, and the normal-consumer built CLI flow. The timeout cases inject 35 ms rather than waiting 60 seconds and use controlled `Writable` streams. The terminal callback's stdin-stop behavior is asserted through a test stub; the source integration at `cli/mcp-server.ts` creates the gate with `process.stdin.destroy()`. The built CLI test verifies normal output only; a real MCP process stalled for the production 60 seconds and OS-pipe/client behavior remain **NOT VERIFIED**. The command output was not separately archived as a run log. No full Node suite, browser suite, cross-OS run or candidate package validation was performed for this follow-up.
