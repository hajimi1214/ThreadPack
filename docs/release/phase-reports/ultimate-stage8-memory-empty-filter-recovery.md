# Stage 8 memory empty-filter recovery — 2026-12-08

Status: **SCOPED BROWSER VERIFICATION PASSED**. Stage 8 remains **IN PROGRESS** and overall product acceptance remains **INCOMPLETE**.

## Behavior

When ordinary memory browse filters (search, category, lifecycle and task status) produce no matches, **View all memories** reuses the existing `showAllMemories` path to clear those conditions and exit conflict mode. Generated-context filtering and persisted data are unchanged.

## Verification

| Check | Result and boundary |
| --- | --- |
| Focused browser flow | **PASSED 1/1**, Chromium. With three fixture memories, the flow combines all four ordinary filters to an empty result, clicks **View all memories**, then verifies all three memories appear, filter conditions reset, the conflict checkbox is unchecked, and memory plus trust snapshots are unchanged. |
| Initial attempt | **FAILED** because a body locator matched two conflict cards. The assertion was narrowed to exact content and the rerun passed; this was an overbroad locator, not a product failure. |
| `git diff --check` | **PASSED**. |
| Not verified | Other browsers, localized labels, and the full test suite were not run for this increment. |
