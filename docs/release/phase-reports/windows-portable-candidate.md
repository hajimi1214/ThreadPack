# Windows portable candidate packaging

Status: **PORTABLE + PER-USER INSTALLER CANDIDATE BUILT; NOT A FORMAL RELEASE**

Candidate source: current candidate commit on `release-candidate/third-round-stage5-baseline`; the package below was rebuilt after the DPAPI rollback and stdio handoff fixes.

## Package

The original Windows portable directory and ZIP were generated outside the checkout at:

- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1`
- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1.zip`

The package includes the offline single-file Web application, `ThreadPack-Open.cmd` one-click browser launcher, standalone CLI bundle, `threadpack.cmd` CLI launcher, bundled Node.js `v24.14.1` (`node.exe` SHA-256 `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f`), README files, license notices, `PORTABLE-MANIFEST.json`, and `SHA256SUMS.txt`. The ZIP SHA-256 is `3364575f98e237d5b7502e9ca75793c6e65d43e2ee0889c9e77ce1fd788b7760`; the manifest SHA-256 is `3da6ee627b1ece79439268fc4d1d482c907590b173b6f8fc7c62edf0ef54a863`.

The manifest records byte counts and SHA-256 hashes for 9 payload files; the checksum list additionally covers the manifest and both launchers. The directory and ZIP were checked against those hashes, and the ZIP extracts to 11 entries. The bundled CLI launcher executed `mcp --check` on a disposable synthetic backup and returned `status: ready` with the expected project ID. `ThreadPack-Open.cmd` references the versioned offline HTML entry point.

## Per-user installer candidate

The current D-drive portable package includes the per-user installer/uninstaller and Stage 6 DPAPI MCP setup/launcher at:

- D:\ThreadPack-Windows-Candidate-20261219k\release\ThreadPack-portable-v1.7.1-stage6-desktop
- D:\ThreadPack-Windows-Candidate-20261219k\release\ThreadPack-portable-v1.7.1-stage6-desktop.zip

ZIP SHA-256: D4E315F40EF149E325924E8BA255D67342BAD21245D497DD393A4416DCC205B6. Manifest SHA-256: ED5022FDC8B8FE3A821B02BCB6105AB92B81D9106D9EF58A2D1F866ECB243B2B.

The installer verifies manifest metadata, payload sizes and SHA-256 values, checksum-list membership, and launcher declarations before copying into a sibling staging directory and swapping the per-user installation. Upgrade refuses unknown files or linked entries; uninstall validates the install marker and package checksums and refuses unknown files, directories, or links. The previous installation is retained if cleanup after a successful replacement fails.

Local smoke evidence (synthetic project only; prior installer checks stayed under D:\ThreadPack-Windows-Candidate-20261218\temp\stage2-expiry-smoke; the DPAPI/stdio smoke used D:\ThreadPack-Windows-Candidate-20261219e\temp and the final path-binding/probe check used D:\ThreadPack-Windows-Candidate-20261219k\temp):

- PowerShell parser accepted both installer scripts.
- ZIP extraction exposed the installer/uninstaller, DPAPI setup/launcher scripts and app-mode desktop launcher at its root; all 18 payload entries matched the manifest and the ZIP extracted to 20 files.
- Install to a temporary D-drive directory succeeded; installed threadpack.cmd mcp --check returned status ready for stage2-expiry-package-smoke, did not create the configured absent inbox, and did not modify the backup.
- Uninstall refused to delete a user-added user-note.txt and preserved it; a separate clean install/uninstall smoke removed its install directory successfully.
- A source package with a changed README was rejected before creating the target; a changed installed README blocked both uninstall and upgrade while preserving the isolated install.
- A second install to the same D-drive destination passed the upgrade path; installer and uninstaller both rejected D:\ as a drive-root destination.
- The CMD uninstall wrapper returns exit code 0, schedules cleanup outside the install directory, and removes the package directory after the wrapper exits; its unknown-file refusal returns nonzero and preserves the user file.
- The h-package installed to a D-drive test directory, validated all installed payload hashes, reported `mode: app` for the installed desktop launcher check, passed `threadpack.cmd mcp --check` for a synthetic backup, and uninstalled cleanly. ZIP extraction also matched all 18 manifest payload hashes plus the generated manifest and checksum list.
- The final k-package retained 18 payload entries and 20 ZIP files. Its own packaged `threadpack.mjs mcp-client probe` started the packaged DPAPI launcher in an isolated protected store, rejected forged backup and registry paths with nonzero exits, then returned `status: ready`, `transport: stdio`, the synthetic project ID, `localClientPrincipalAuthenticated=true`, `externalClientIdentityVerified=false`, and a 64-character `sourceVersion`; the synthetic client, DPAPI material and isolated store were removed.
- The n-package was rebuilt from the current candidate source after the Stage 2 decision-reason and mark-for-review changes, using the pinned D-drive Node `v24.14.1`. Its directory manifest has 18 payload entries, the ZIP has 20 entries, ZIP SHA-256 is `fb560e134b648b909c507c02499fe3fc5b64a77585436cedce29310c04b52b0c`, and the manifest SHA-256 is `b64308b968d1e408f9a893ead47c542038e22dcc116cb23c5d0f9566c0881b79`. The extracted Web entry contains the new review-rationale UI. A fresh D-drive ZIP extraction installed successfully with `-NoShortcuts`; installed CLI version `1.7.1`, app-mode check returned `mode=app`/`browserDetected=true`, installed `mcp --check` returned `status=ready` for a synthetic v2 backup, and the exact install directory was removed by the packaged uninstaller. This verifies the n-package artifact's local delivery path, not real browser or external-client acceptance.
- The DPAPI setup emitted token-free WorkBuddy JSON and Codex TOML, issued scoped credentials under the protected default profile store, and the per-client protected launcher authenticated an `mcp --check` process which returned `ready` for the exact client/project. Forged project scope and a modified launcher were rejected without token output; the launcher source was restored, synthetic clients revoked, and their DPAPI/launcher files removed. Registry revocation tombstones were retained.
- The final e-package smoke forwarded `initialize`, `notifications/initialized` and `tools/list` through a fresh PowerShell 5.1 launcher process over inherited stdin/stdout, then exited cleanly after stdin close. If an issuer response cannot be confirmed, setup preserves uncertain credential state and prints a manual revoke command instead of risking a concurrent client revocation. The i-package adds `Launch-ThreadPack-Desktop.cmd/.ps1`; its check mode parsed the package manifest, resolved the versioned HTML URL, and detected installed-browser app mode without opening a window.
- The k-package CMD install entry completed a fresh D-drive install in `D:\ThreadPack-Windows-Candidate-20261219k\temp\final-install-smoke\installed` with `-NoShortcuts`. The installed CLI reported version `1.7.1`; the Windows PowerShell 5.1 desktop check returned `mode=app`, `browserDetected=true` and the versioned HTML entry without opening a window; `threadpack.cmd mcp --check` returned `status=ready` for a synthetic, empty v2 backup. The packaged uninstaller removed the exact verified install directory. This smoke exercises local installation and launch readiness only, not a real browser session or external client.

This is a per-user PowerShell installer flow packaged beside the portable app, not an MSI/MSIX, Electron desktop host, signed installer, or clean-machine acceptance. The MSI/desktop/authenticode and real WorkBuddy/Codex launch/identity/refresh/local-file acceptance gaps remain open.

### L-package portable candidate — 2026-12-19

The L-package was rebuilt from candidate commit `6bfd724d148558a8bdfec987e4c62d4b186e23cd` after the MCP proposal-review stale-recovery UI slice. Output: `D:\ThreadPack-Windows-Candidate-20261219L\release\ThreadPack-portable-v1.7.1-stage2-review-recovery` and `D:\ThreadPack-Windows-Candidate-20261219L\release\ThreadPack-portable-v1.7.1-stage2-review-recovery.zip`. ZIP SHA-256: `9e2add3592cc8afc62847a964ef14dde09df9cf571042685b072b1203f167699`; manifest SHA-256: `9392780022b878fc23231c8bc4327de742bf0c313b166cf951c2f527d9b05d39`; ZIP size: 34,693,020 bytes. The pinned Node v24.14.1 runtime is bundled. All 18 manifest payload sizes/hashes and all 20 ZIP entries were checked; payload, manifest and checksum-list contents in the archive match the staged directory. The packaged CLI reported `1.7.1`; `threadpack.cmd mcp --check` returned `status: ready` for a disposable synthetic empty v1 backup, with read-only tools and absent inbox. The packaged desktop launcher check returned `mode: app`, `browserDetected: true`, and the versioned HTML entry without opening a browser; the packaged installer/uninstaller scripts parse in Windows PowerShell 5.1. The full source `npm run build` passed before packaging. This does not verify an app-mode window, installation/uninstallation of this exact L package, real-client configuration, external identity or cross-client task continuation.

### M-package portable candidate — 2026-12-19

The M-package was rebuilt from candidate commit `a43d7377d1ca9f7c58e385384dce51409bf40364` and includes the signed confirmation-rationale UI. Output: `D:\ThreadPack-Windows-Candidate-20261219M\release\ThreadPack-portable-v1.7.1-stage2-confirmation-rationale` and `D:\ThreadPack-Windows-Candidate-20261219M\release\ThreadPack-portable-v1.7.1-stage2-confirmation-rationale.zip`. ZIP SHA-256: `2d2b79c74c38a5f5c9c0d34123d81e45ce2057d033f41b4084aabac6caab61d2`; manifest SHA-256: `4a831ca9c64a73c5edcc7237464cacf51e5e19bb651c316a2a8c3513762e1e8e`; ZIP size: 34,693,190 bytes. The pinned Node v24.14.1 runtime is bundled. All 18 payload hashes/byte counts, the manifest checksum, checksum-list payload hashes and all 20 ZIP entries match. The packaged CLI reported `1.7.1`; the read-only `threadpack.cmd mcp --check` returned `status: ready` for a disposable synthetic empty v1 backup. The desktop launcher check returned `mode: app`, `browserDetected: true` and the versioned HTML entry without opening a browser. The source `npm run build` passed before packaging. This is local synthetic/package evidence only; this exact M package has not been installed/uninstalled, opened as an app window, or connected to WorkBuddy/Codex.

## Reproduction and evidence

- The original portable packaging checkpoint passed `npm run check`, `npm run build`, and `node --check scripts/package-portable.mjs`.
- For source commit `969b7f0`, `npm run check` and focused Chromium expiration regressions pass 2/2; Playwright rebuilt and previewed the production Web bundle. The full Node suite and Firefox/WebKit were not rerun for the local-date UI fix.
- Portable directory and ZIP were generated with explicit runtime selection: `npm run package:portable -- --out <directory> --node <node.exe> --zip <archive.zip> --force`.
- The h-package install smoke passed with `mode: app`, installed CLI readiness and clean uninstall; the final k-package ZIP contains 18 payload entries and 20 extracted files, and its PowerShell 5.1 parsing, CLI build, desktop launcher check mode, manifest/ZIP hashes, forged-path rejection and packaged launcher probe all passed.
- Packaging rejects output/ZIP containment and existing ZIP directories without deleting the protected directory; package replacement stages both directory and ZIP with coordinated rollback.
- The original portable package manifest hashes, SHA256SUMS, 9 payload hashes after extraction, and CLI health-check smoke were verified in the earlier checkpoint; the final k-package ZIP, manifest, 18 payload hashes, desktop launcher and packaged path-binding `mcp-client probe` smoke were verified for this follow-up. The package script refuses to overwrite existing outputs without explicit `--force`.

Candidate package, build output, npm cache and current test artifacts were kept on `D:`. An earlier exploratory uninstall-wrapper run used the system TEMP default and left two 493-byte/160-byte helper files under `%LOCALAPPDATA%\Temp`; the command policy rejected cleanup, so these are explicitly not claimed removed. The package script checks the selected Node runtime version, verifies inputs before replacing outputs, stages beside the destination, and requires explicit `--force` to replace an existing candidate.

## Remaining acceptance

The candidate now includes a D-drive-tested per-user PowerShell installer/uninstaller and a DPAPI-protected MCP client bootstrap, but remains a portable CLI plus offline Web app, not MSI/MSIX or an Electron desktop client. Start Menu shortcut creation, Authenticode signature, clean-machine install, and end-user acceptance remain unverified. The bundled Node.js origin/signature was not independently verified in this checkpoint. WorkBuddy/Codex real-client launch, account identity, shared-memory refresh, and the WorkBuddy local-file access P1 remain open. This artifact is a candidate only; owner authorization is still required before distribution or formal release. The n-package smoke validates the current source changes on this candidate branch; it does not constitute MSI/MSIX, signed, clean-machine, or real external-client acceptance.
