# Stage 8 first-client connection observation guidance — 2026-12-09

Status: **FIVE-LOCALE GUIDANCE UPDATED; `npm run check` PASSED.** Stage 8 remains **IN PROGRESS** and product acceptance **INCOMPLETE**.

After `threadpack mcp --check`, the setup steps now explain how to optionally configure the metadata-only connection log, restart the MCP client, and select the log in ThreadPack's existing activity panel to inspect initialization or tool events. The wording explicitly says these events are historical observations and do not prove a current connection.

This closes a missing first-connection diagnostic instruction only. No external client was launched or tested, and the existing browser/runtime limits remain unchanged.