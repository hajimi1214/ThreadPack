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

- D:\ThreadPack-Windows-Candidate-20261219e\release\ThreadPack-portable-v1.7.1-stage6-dpapi-stdio
- D:\ThreadPack-Windows-Candidate-20261219e\release\ThreadPack-portable-v1.7.1-stage6-dpapi-stdio.zip

ZIP SHA-256: 50C54178DF699798A8116B884C0A2C9AD5135FD8D50A1D142C0B1AA5C52474B0. Manifest SHA-256: 13CE40E2288F5990E038E506194597C497BC6502AC25A47096D558BA7E80F94D.

The installer verifies manifest metadata, payload sizes and SHA-256 values, checksum-list membership, and launcher declarations before copying into a sibling staging directory and swapping the per-user installation. Upgrade refuses unknown files or linked entries; uninstall validates the install marker and package checksums and refuses unknown files, directories, or links. The previous installation is retained if cleanup after a successful replacement fails.

Local smoke evidence (synthetic project only; prior installer checks stayed under D:\ThreadPack-Windows-Candidate-20261218\temp\stage2-expiry-smoke; the final DPAPI/stdio smoke used D:\ThreadPack-Windows-Candidate-20261219e\temp and the protected default credential store):

- PowerShell parser accepted both installer scripts.
- ZIP extraction exposed the installer/uninstaller and DPAPI setup/launcher scripts at its root; all 16 payload entries matched the manifest.
- Install to a temporary D-drive directory succeeded; installed threadpack.cmd mcp --check returned status ready for stage2-expiry-package-smoke, did not create the configured absent inbox, and did not modify the backup.
- Uninstall refused to delete a user-added user-note.txt and preserved it; a separate clean install/uninstall smoke removed its install directory successfully.
- A source package with a changed README was rejected before creating the target; a changed installed README blocked both uninstall and upgrade while preserving the isolated install.
- A second install to the same D-drive destination passed the upgrade path; installer and uninstaller both rejected D:\ as a drive-root destination.
- The CMD uninstall wrapper returns exit code 0, schedules cleanup outside the install directory, and removes the package directory after the wrapper exits; its unknown-file refusal returns nonzero and preserves the user file.
- The latest ZIP CMD wrapper install → installed mcp --check → asynchronous uninstall smoke passed; all 16 entries were present, the source backup stayed unchanged, and the D-drive test install/helper artifacts were removed.
- The DPAPI setup emitted token-free WorkBuddy JSON and Codex TOML, issued scoped credentials under the protected default profile store, and the per-client protected launcher authenticated an `mcp --check` process which returned `ready` for the exact client/project. Forged project scope and a modified launcher were rejected without token output; the launcher source was restored, synthetic clients revoked, and their DPAPI/launcher files removed. Registry revocation tombstones were retained.
- The final e-package smoke forwarded `initialize`, `notifications/initialized` and `tools/list` through a fresh PowerShell 5.1 launcher process over inherited stdin/stdout, then exited cleanly after stdin close. If an issuer response cannot be confirmed, setup preserves uncertain credential state and prints a manual revoke command instead of risking a concurrent client revocation.

This is a per-user PowerShell installer flow packaged beside the portable app, not an MSI/MSIX, Electron desktop host, signed installer, or clean-machine acceptance. The MSI/desktop/authenticode and real WorkBuddy/Codex launch/identity/refresh/local-file acceptance gaps remain open.

## Reproduction and evidence

- The original portable packaging checkpoint passed `npm run check`, `npm run build`, and `node --check scripts/package-portable.mjs`.
- For source commit `969b7f0`, `npm run check` and focused Chromium expiration regressions pass 2/2; Playwright rebuilt and previewed the production Web bundle. The full Node suite and Firefox/WebKit were not rerun for the local-date UI fix.
- Portable directory and ZIP were generated with explicit runtime selection: `npm run package:portable -- --out <directory> --node <node.exe> --zip <archive.zip> --force`.
- The current Stage 6 installer package was generated with explicit runtime selection; its ZIP contains 16 payload entries and the CMD install/CLI/uninstall smoke passed.
- Packaging rejects output/ZIP containment and existing ZIP directories without deleting the protected directory; package replacement stages both directory and ZIP with coordinated rollback.
- The original portable package manifest hashes, SHA256SUMS, 9 payload hashes after extraction, and CLI health-check smoke were verified in the earlier checkpoint; current installer/DPAPI package hashes and the 16-entry manifest were separately checked for this follow-up. The package script refuses to overwrite existing outputs without explicit `--force`.

Candidate package, build output, npm cache and current test artifacts were kept on `D:`. An earlier exploratory uninstall-wrapper run used the system TEMP default and left two 493-byte/160-byte helper files under `%LOCALAPPDATA%\Temp`; the command policy rejected cleanup, so these are explicitly not claimed removed. The package script checks the selected Node runtime version, verifies inputs before replacing outputs, stages beside the destination, and requires explicit `--force` to replace an existing candidate.

## Remaining acceptance

The candidate now includes a D-drive-tested per-user PowerShell installer/uninstaller and a DPAPI-protected MCP client bootstrap, but remains a portable CLI plus offline Web app, not MSI/MSIX or an Electron desktop client. Start Menu shortcut creation, Authenticode signature, clean-machine install, and end-user acceptance remain unverified. The bundled Node.js origin/signature was not independently verified in this checkpoint. WorkBuddy/Codex real-client launch, account identity, shared-memory refresh, and the WorkBuddy local-file access P1 remain open. This artifact is a candidate only; owner authorization is still required before distribution or formal release.
