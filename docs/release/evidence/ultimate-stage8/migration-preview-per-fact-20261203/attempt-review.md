# Validation attempt review

- `chromium-project-library.txt`: 17/18 passed. The remaining assertion expected the previous English declaration-summary text after the localized copy had been clarified. The assertion was updated and the current serial run passed 18/18 in `chromium-project-library-final.txt`.
- The first focused memory-preview browser run could not find a list item because the preview's `<details>` starts collapsed. The test now opens the summary before inspecting entries; the final restore flow passed 1/1 in `chromium-memory-restore-final.txt`.
- One parallel Playwright invocation could not start its preview server because fixed port 4318 was already occupied by the other browser run. It did not execute browser assertions and is not counted as a test result. All acceptance browser runs were repeated serially.
- The final Firefox and WebKit runs each passed 2/2 for five-language preview copy and 55-entry pagination; their logs are `firefox-preview-final.txt` and `webkit-preview-final.txt`.
- `windows-node-mcp-final.txt`, `windows-focused-unit-final.txt`, `windows-typecheck-final.txt`, `windows-production-build.txt`, and the two `*-final.txt` Chromium logs are the current passing results. Earlier logs remain alongside them to preserve the audit trail.
