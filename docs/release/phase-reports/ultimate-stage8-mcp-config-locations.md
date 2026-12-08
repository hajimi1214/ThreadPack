# Stage 8 MCP client configuration locations — 2026-12-09

Status: **FIVE-LOCALE GUIDANCE IMPLEMENTED; `npm run check` PASSED.** Stage 8 remains **IN PROGRESS** and product acceptance **INCOMPLETE**.

The setup guide now shows a client-specific configuration-location note when the user selects Codex, Claude Code, WorkBuddy, or a generic MCP client. Codex guidance names `~/.codex/config.toml`, trusted-project `.codex/config.toml`, and the ChatGPT desktop MCP settings route. Claude Code guidance names project `.mcp.json` and `claude mcp add` for local/user scopes. WorkBuddy and generic guidance avoids claiming an unverified filesystem location. All five locales have corresponding text.

References checked for the concrete Codex and Claude Code guidance:

- https://developers.openai.com/codex/mcp/
- https://docs.anthropic.com/en/docs/claude-code/mcp

The setup UI was not exercised in a browser and no external MCP client or Electron runtime was tested. This is onboarding guidance only; it does not prove that a client is configured or connected.
