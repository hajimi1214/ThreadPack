# Restore lease validation review

- The restore audit found a cross-tab race: an active restore could outlive the fixed 24-hour `restoringSince` threshold. A second tab could reclaim its stage while later writes continued without checking ownership.
- Initial focused browser assertions counted a pre-existing `Memory project` as the imported project or finished before restore publication. The final test checks that stage ID directly, waits for the imported v1 project, and verifies session, revision and migration counts.
- Final verified results: Chromium project-memory 41/41, project-library 18/18, focused unit/lifecycle tests 25/25, TypeScript check, production Web/CLI build, and full Windows Node/MCP 277 passed, 0 failed, 1 POSIX-only skip out of 278.
- The two-tab test advances the synthetic clock 25 hours while a restore is paused after writing its session, opens the project library in a second tab, then verifies a complete restore. A companion test covers an expired lease and legacy lease-less staging cleanup.
- These synthetic tests cover tab concurrency only. They do not simulate browser process termination, OS crash, power loss, disk exhaustion or durable resume.
