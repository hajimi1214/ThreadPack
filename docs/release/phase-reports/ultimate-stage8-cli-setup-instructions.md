# Stage 8 CLI setup instructions — 2026-12-09

Status: **SOURCE UPDATED; `npm run check` PASSED.** Stage 8 remains **IN PROGRESS** and product acceptance **INCOMPLETE**.

The MCP setup guide's install step now provides the source-repository path supported by this project: install Node.js 20.19+, run `npm ci`, `npm run build:cli`, and `npm link` from the ThreadPack repository root, then configure the client to run `threadpack` in an environment that can resolve that link. These commands match the repository's `engines`, `build:cli`, `bin` mapping, and existing README instructions. This does not claim that an npm package or downloadable installer is published.

The text is updated in all five supported locales. Existing local-check wording still says that `threadpack mcp --check` validates local setup and does not establish client connectivity. No runtime/browser or external-client verification is implied.
