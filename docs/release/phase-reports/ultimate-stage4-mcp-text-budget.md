# Stage 4 MCP final-text budgeting — 2026-12-07

Status: **VERIFIED for the scoped text-budget contract**. The long-term project and complete Stage 6–9 acceptance remain **IN PROGRESS**.

## Problem and behavior

The project-context generator previously bounded its body, after which MCP routes appended a source header, up to 20 complete historical records and all active task claims. Resource reads also appended records outside the generator budget. The final text could therefore exceed the caller's requested character count.

`cli/mcp-context-output.ts` now composes those sections once and applies the existing 1,000–100,000 character budget to the complete `content[0].text`, including fixed safety text, headers, record fences, separators and coverage summary. Resource reads use the same path with the default 12,000-character limit. Whole records are included or explicitly omitted; no final string slicing truncates a record or a trust boundary.

The generator's optional `reservedCharacters` defaults to zero and reserves space for MCP packaging without changing normal browser-call behavior. A separate terminal candidate count is taken before the 20-record and body-budget limits, respecting filter/delta eligibility, so omitted historical changes remain visible in ledger coverage. Body, ledger, claim and delta omission signals have distinct scopes. The wording explicitly says **body records omitted** and **body sections omitted** to avoid confusing a body omission with a record emitted in the separate ledger.

Tool responses retain existing structured historical data, active claims and a complete reusable projection index. New `textBudget` metadata states the final UTF-16 length and actual ledger/claim inclusion. `structuredContentBounded` is explicitly false: JSON size, protocol overhead and model token count are not bounded by this change. The [architecture contract](../../architecture/mcp-text-budget.md) records that limit and the compatibility decisions.

## Verification

| Check | Result and exact scope |
| --- | --- |
| New pure composition/reservation tests | **VERIFIED**, 5/5, exit 0, 1.06 seconds; initial wording before the final coverage-label clarification. |
| Shared TypeScript and production Web/CLI build | **VERIFIED**, `npm run build`, exit 0; performed before that text-only CLI label clarification. |
| Independent real stdio acceptance | **VERIFIED**, 4/4, exit 0, 1.94 seconds on the shared build. |
| Existing generator default/filter/delta/budget regression selection | **VERIFIED**, 11/11, exit 0, 0.438 seconds. The remaining 15 top-level tests were not selected or run; Node reports zero skips. |
| Final CLI build and stdio verification after label clarification | **VERIFIED**, `npm run build:cli` and four real stdio cases, both exit 0; final cases total 1.61 seconds. |
| Independent scoped code review | No blocking issue found. Coverage-label clarification adopted. |
| Full Node/MCP, other OS, real external clients and full product acceptance | **NOT VERIFIED**, not run for this increment. |

The stdio tests launch the actual built `dist-cli/threadpack.mjs` against synthetic backups. They cover a 1,000-character request with 25 terminal facts and 40 active claims; full JSON records with Chinese, emoji and embedded backticks at a larger budget; filtered incremental output whose omitted body history is still counted; baseline reuse with the full index; and resource reads with many claims under 12,000 characters. Existing static-backup trust warnings, unverified client labels and claim limitations are retained. This is local protocol acceptance, not real multi-AI continuation.

## Evidence and remaining work

Evidence directory: `docs/release/evidence/ultimate-stage4/mcp-text-budget-20261207/`. The initial implementation snapshot, initial pure/stdio/generator logs and final CLI/stdio logs are all retained. The final source manifest distinguishes initial build/pure wording from the final text-label version and records canonical source hashes plus built artifact hashes. The final stdio run validates the current CLI artifact; the label change does not alter browser or generator source.

The previous full Node/MCP Windows ACL failure and historical browser failures remain recorded. This increment does not close whole-response pagination, total model context limits, real-client acceptance, WorkBuddy's local-file P1 or complete product delivery.
