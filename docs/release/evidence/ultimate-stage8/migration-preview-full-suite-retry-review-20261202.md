# Node/MCP full-suite retry record

## Final result

The latest two full serial runs passed 272 of 273 tests with zero failures and one expected POSIX-only skip. The final run took 603 seconds. The earlier complete-run failures below are retained as failures and are not counted as passing evidence.

## Earlier task-lease child response failure

One complete run failed after the `MCP task leases prevent duplicate owners and bind result proposals to an active claim` test ran for about 238 seconds. The test reported `SyntaxError: Unexpected end of JSON input` while parsing a child process response at `tests/mcp.test.ts:1160`. This was a child response parsing failure, not an inbox JSONL parse, and the console output did not establish that inbox records were truncated. The complete attempt log was not persisted to a release evidence file. Its observed failure summary was 271 pass, 1 fail, 1 POSIX-only skip out of 273 tests.

The same task-lease test later passed in isolation in about 318 seconds and passed in both final complete runs.

## Earlier eight-client subprocess exit failure

Two complete runs failed in `MCP bridge appends a candidate update to the separate inbox without changing project facts` when eight separately spawned clients wrote concurrently. One run is retained in `windows-unit-tests-migration-preview-attempt-20261202.txt`. Four child processes returned exit code 1 while the other four returned 0. The assertion now includes every child's exit code, stdout and stderr. An isolated rerun passed 1/1, and both final complete runs passed.

The MCP source was not changed as part of the semantic migration preview. The test results establish the final two complete passes and preserve the earlier intermittent test failures for follow-up. They do not establish extended stress stability.
