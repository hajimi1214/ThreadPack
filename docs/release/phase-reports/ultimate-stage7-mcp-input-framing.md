# Stage 7 MCP input framing — 2026-12-08

Status: **IMPLEMENTED; targeted tests VERIFIED 3/3**. One CLI-only build and one shared TypeScript check pass; independent source/test static review reports no blocker. Stage 7 remains **IN PROGRESS**, [overall product](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Change and interface

The stdio server previously accumulated an unfinished line before its request-length check. The new [framer](../../../cli/mcp-input-framer.ts) checks each decoded segment before slicing or concatenating it into `pending`. It caps the retained unfinished line at **1,048,576 UTF-16 code units**, excluding LF while counting CR and all surrounding whitespace. The [server](../../../cli/mcp-server.ts) retains `setEncoding('utf8')`, then consumes framed lines sequentially through the existing trim/await handler.

An oversized unfinished line immediately produces one `id: null`, `code: -32600`, `message: Request is too large.` response. Its entire remaining tail is discarded through the next LF, so valid-looking JSON in that tail cannot become another request. Processing resumes after that delimiter; discarded EOF creates no additional response. Normal CRLF, within-limit trim, final unterminated input and sequential awaiting retain their existing paths. See the [input contract with request/response examples](../../architecture/mcp-input-framing.md).

This deliberately changes compatibility for huge whitespace: input previously accepted or ignored after trim may now be rejected on raw length. It bounds only the retained unfinished-line buffer, not one incoming chunk, stream buffers, total process memory, older tool responses, cumulative input/connections or runtime. It adds no public MCP method, CLI flag, storage schema, trust rule or real-client authorization.

## Source and execution identity

The pushed baseline is `8540f2a64936693820894b2089b5407ae9f87fd0` on `release-candidate/stage8-continuation-2026-12-07`. It predates this increment. The actual CLI build ran with the raw source bytes below; later commit identity must not be inferred from that baseline.

The selected build/check inputs and eight targeted-run files bind this execution's identity; they are not a complete transitive dependency/host manifest or isolated-build attestation. No before-fix runtime reproduction was performed: the prior accumulation issue is identified from the independently reviewed source comparison.

| Input/artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `cli/mcp-input-framer.ts` | 1,588 | `fbaf6f5fb1041e9e5871d35c865bed4a48a52c73a1c51b961848be305285aebe` |
| `cli/mcp-server.ts` | 101,996 | `f1d47d0ae3796be4e31a47d655f281f9250e1fc77ba266357765096ab4d4d8bb` |
| `tests/mcp-input-framing.test.ts` | 10,250 | `57a9f4a874d33627ba9ee20cc2ed2737573891470912edd48a03ecdc70dfb2ce` |
| `dist-cli/threadpack.mjs` | 383,946 | `7e13d6bd675d306d2ef0054e484f296a608a62eaf67752762fa274e75749af38` |

| Check | Actual status |
| --- | --- |
| `npm run build:cli` | **VERIFIED**, one invocation, exit 0, 1.0944993 seconds; five selected input hashes stable. [Execution](../evidence/ultimate-stage7/mcp-input-framing-20261208/build-cli-execution-run-1.json). CLI-only build, without a Web build, package, install or product test. |
| `npm run check` | **VERIFIED**, one invocation, exit 0, 14.6565626 seconds; five selected source/test/config input hashes stable. [Execution](../evidence/ultimate-stage7/mcp-input-framing-20261208/check-execution-run-1.json). This covers the final test file; the earlier CLI-only build does not claim to type-check that test. |
| Independent source/test review | **NO_STATIC_BLOCKER** for frozen production and test files. [Review](../evidence/ultimate-stage7/mcp-input-framing-20261208/independent-source-review.json). It separately compares the server against the previous fixed source archive; authentication, permissions, handlers and output paths remain unchanged in that comparison. Static review is not a runtime pass. |
| New `tests/mcp-input-framing.test.ts` | **VERIFIED 3/3**, one invocation, exit 0, no failed/cancelled/skipped/todo. Node reporter 1,043.4385 ms; outer wrapper 1.422 seconds; eight recorded inputs and HEAD stable. [Execution](../evidence/ultimate-stage7/mcp-input-framing-20261208/test-execution-run-1.json), [TAP stdout](../evidence/ultimate-stage7/mcp-input-framing-20261208/test-run-1.stdout.txt), [stderr](../evidence/ultimate-stage7/mcp-input-framing-20261208/test-run-1.stderr.txt). |
| Independent runtime evidence review | **16/16 checks supported, no blocker** against original build/check/execution/TAP, current frozen source/artifact and input snapshots. [Review](../evidence/ultimate-stage7/mcp-input-framing-20261208/independent-runtime-evidence-review.json). The reviewer did not rerun any product command. [Test summary](../evidence/ultimate-stage7/mcp-input-framing-20261208/test-summary-run-1.json) maps each original passing body to its assertions. |
| Full suites, long load, other OS, real clients and installed package | **NOT VERIFIED for this increment**. |

## Executed targeted coverage

The command ran from the candidate checkout root, using the previously built artifact without invoking another build:

```powershell
& 'E:\node\node.exe' node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 --test-reporter=tap tests/mcp-input-framing.test.ts
```

| Completed group | Duration | Direct assertions |
| --- | ---: | --- |
| Pure framer | 9.2868 ms | Empty input, exact eight-code-unit test capacity, split CRLF and CR counting, decoded Unicode/surrogate pairing, huge whitespace, one rejection/discarded EOF, rejection before pulling the delimiter/tail, valid-looking discarded ping and recovered later frame, invalid zero limit. |
| Real built CLI: oversized input | 231.5151 ms | At the actual 1,048,576-code-unit limit, whitespace crosses the boundary and produces its response before LF is sent. A valid-looking ping appended to that first rejected frame is discarded through its LF. A second non-whitespace oversized frame separately produces one error before its LF, followed by an independent recovered ping. Exact output is two fixed errors then that ping success, followed by exit 0. |
| Real built CLI: ordinary input | 194.1552 ms | Chinese UTF-8 bytes supplied across multiple writes, blank lines, CRLF, initialize, initialized notification without a response, tools/list, exact response order/Unicode ID and final unterminated ping, followed by exit 0. |

Each real subprocess uses a separate synthetic v7 backup and whitespace inbox. Both compare original backup/inbox bytes and require the directory to contain only those two files; JSONL output has no incomplete remainder. The fixture setup/cleanup has filesystem activity, so these assertions do not mean global zero writes. The pipe test supplies partial UTF-8 writes but does not control OS read coalescing/splitting; exact string-chunk behavior is separately tested in the helper. No credentials, real clients, provider calls, memory/RSS measurements or full suite are exercised. The tests invoke the two real CLI subprocesses without a build, package, install command or retry. Recorded stderr is empty.

## Remaining boundaries and change note

No new package is built: fixed `release/candidates/ThreadPack-1.7.1-fd84296-INCOMPLETE/` excludes this source and keeps its earlier acceptance scope. Historical Windows full-suite **286 passed / 1 failed / 1 POSIX skip**, Firefox/WebKit failures/interruption, WorkBuddy P1, native-file reauthorization, cleanup refusal and Stage 9 external blockers remain open. A targeted transport check cannot close those results or establish whole-process resource safety.

This increment adds the bounded unfinished-line framer, direct helper/stdio checks, the input contract, a short integration link and an additive acceptance checkpoint. The three passing tests do not establish full authenticated-client, revocation, task-coordination or permission regressions, and unchanged legacy output source does not make all output paths byte bounded. No historical failure is removed.
