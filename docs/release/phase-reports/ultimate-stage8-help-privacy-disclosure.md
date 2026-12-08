# Stage 8 Help privacy disclosure — 2026-12-09

Status: **IMPLEMENTED; runtime rendering NOT VERIFIED.** Stage 8 remains **IN PROGRESS** and product acceptance remains **INCOMPLETE**.

## Change

The Help dialog privacy notice now explains this across the five supported locales to preserve the existing local-storage explanation and disclose that an AI memory request sends project status, confirmed-fact summaries and only explicitly selected conversation excerpts to the configured endpoint. It also states that AI results remain proposals until reviewed. These details were already shown beside the AI memory request; surfacing them in Help makes the Stage 8 privacy/safety explanation available before that workflow is used.

## Verification

- Wording was matched against the existing AI memory privacy notice in `src/locales/*` and its use in `src/projects/ProjectMemoryPanel.tsx`.
- `npm run check` (`tsc --noEmit`): **PASSED**. A production web build was not run for this copy-only increment.
- Help-dialog browser or visual rendering: not run; this change does not establish runtime UI rendering or endpoint behavior.

This copy-level increment does not verify real-client behavior, external endpoint handling or overall Stage 8 acceptance.
