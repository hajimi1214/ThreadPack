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

### N-package portable candidate — 2026-12-19

The N-package was rebuilt from candidate commit `176b4d4e1b7f67d92588d91d3e96b2cda7d94c91` and includes the reasoned acceptance flow for pending MCP/WorkBuddy updates. Output: `D:\ThreadPack-Windows-Candidate-20261219N\release\ThreadPack-portable-v1.7.1-stage2-client-acceptance-reason` and `D:\ThreadPack-Windows-Candidate-20261219N\release\ThreadPack-portable-v1.7.1-stage2-client-acceptance-reason.zip`. ZIP SHA-256: `37e7f4da20ac4b3b430e9d62d2352fb94794e212cf38360197fbebeadf89fecd`; manifest SHA-256: `28b9010bafd09026cf6f33e5aa977bb07ed06a1734914434c3d415d2c490bf4b`; ZIP size: 34,693,325 bytes. The pinned Node v24.14.1 runtime is bundled. All 18 payload hashes/byte counts, manifest checksum, checksum-list payload hashes and 20 ZIP entry names validate. The packaged CLI reports `1.7.1`; its read-only MCP check returns `status: ready` for a disposable synthetic empty v1 backup. The desktop launcher check reports `mode: app`, `browserDetected: true` and the versioned HTML entry without opening a window. The source `npm run build` passed before packaging. A fresh install of this exact N package to `D:\ThreadPack-Windows-Candidate-20261219N\temp\install-smoke\installed` passed; the installed CLI reported `1.7.1`, desktop check reported app mode, installed MCP check returned ready for synthetic data, and the packaged uninstaller removed the install directory. The browser app window was not opened, and no real WorkBuddy/Codex connection or identity is verified.

### O-package portable candidate — 2026-12-19

The O-package was rebuilt from candidate commit `f1ada8fe44bed0d44e715cde7f780b563227737d` and includes optional rejected-candidate reasons with explicit unauthenticated labeling and backup support. Output: `D:\ThreadPack-Windows-Candidate-20261219O\release\ThreadPack-portable-v1.7.1-stage6-review-rationale` and `D:\ThreadPack-Windows-Candidate-20261219O\release\ThreadPack-portable-v1.7.1-stage6-review-rationale.zip`. ZIP SHA-256: `ee443411716d4933a1b90a6798493623d3c720cb7e9346895f0c00ee42ba31ac`; manifest SHA-256: `4b17dcf10e7d32a78954e1d89fdff041741bc9e85e732996f76f50b1c5020768`; ZIP size: 34,693,518 bytes. All 18 payload sizes/hashes, manifest checksum and 20 ZIP entry names validate. A fresh exact-package D-drive install passed; installed CLI reported `1.7.1`, synthetic MCP check returned `ready`, desktop check returned `mode: app` with the versioned HTML entry, and uninstall removed the exact install directory. No browser app window or real external-client session was opened.

### P-package portable candidate — 2026-12-19

The P-package was rebuilt from candidate commit `0ef7d163a81a85c287bb930981851823bba7f58a` and includes signed rejection decisions for MCP/WorkBuddy candidates when local project trust is ready. Output: `D:\ThreadPack-Windows-Candidate-20261219P\release\ThreadPack-portable-v1.7.1-stage6-signed-review-history` and `D:\ThreadPack-Windows-Candidate-20261219P\release\ThreadPack-portable-v1.7.1-stage6-signed-review-history.zip`. ZIP SHA-256: `8f053a54660f7774b8711d78958ae352eb8c052366c6fb6a30973018bd27036c`; manifest SHA-256: `944f89d21ce6603199b47fcb1c52b9caede2a7e582f02edbb5a4ac0478e1ca9a`; ZIP size: 34,694,320 bytes. All 18 payloads, hashes and 20 ZIP entries validate. A fresh exact-package D-drive install passed; installed CLI reported `1.7.1`, synthetic MCP check returned `ready`, desktop check reported `mode: app`, and uninstall removed the install directory. The browser window was not opened and no external client was connected.

### Q-package portable candidate — 2026-12-19

The Q-package was built from candidate commit 1f44bb069834a84436b161d17bcb85bf43e0e77a after the signed replacement-decision-reason lifecycle slice. Output: D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-supersession-rationale and D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-supersession-rationale.zip. ZIP SHA-256: 8e9446b856bd17939a57a40006c0dd18aa37db2f380a3891960c1837e3ead67f; manifest SHA-256: f147463c3c1f4e5e0bb7d5d125a53a9e9e2f5fd209d99fddf3799396575f4007; ZIP size: 34,694,336 bytes. The manifest lists 18 payloads and the ZIP contains 20 entries. Full npm run build passed. An explicit D-drive install using -InstallDirectory passed: CLI version 1.7.1, synthetic read-only MCP check status ready, desktop launcher check mode app, and installed Web payload hash verification; the packaged uninstaller removed that D-drive smoke install. No browser window or external AI client was opened.

Host handling note: the first installation attempt supplied unsupported -DestinationPath instead of -InstallDirectory; PowerShell accepted the extra argument and the installer used its C-drive per-user default. The current C:\Users\30317\AppData\Local\Programs\ThreadPack tree matches the Q-package manifest. Its pre-install state was not captured, so this checkpoint deliberately did not uninstall or overwrite that C-drive directory. Inspect that local installation before any cleanup; the D-drive package itself remains intact.

### R-package portable candidate — 2026-12-19

The R-package was built from candidate commit 9b7033a0cf3f82f48d59733bcb97efd436b0c548 after adding strict parameter binding to the Windows installer, uninstaller and authenticated MCP setup scripts. Output: D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-installer-arg-guard and D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-installer-arg-guard.zip. ZIP SHA-256: 650f494cd12f4d2864314fd40de5d7b66f5121861ff9a489611f050ce2e57a3e; manifest SHA-256: 8f38a2419f39952c19427e398bebdc5b70a3f1073cc49e7502e8a9023fcc7c9d; ZIP size: 34,694,373 bytes. The manifest lists 18 payloads and the ZIP contains 20 entries.

Full npm run build passed. The new Windows argument-binding regression passes 1/1. From the extracted ZIP, an unknown installer destination argument fails before touching the isolated default path; an explicit D-drive install passes with CLI version 1.7.1, synthetic MCP check status ready, desktop launcher check mode app and payload hash verification. The packaged uninstaller removes the D-drive smoke install. The prior C-drive install marker remained unchanged during this run and was not removed because its pre-test state remains unknown. No app window or real external AI client was opened.

### S-package portable candidate — 2026-12-19

The S-package was built from candidate commit e346b215f1a00ec2773ccb9f3af9ae89635b1c50 and includes explicit English/Chinese instructions for D-drive installation and matching-path uninstall. Output: D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-windows-install-guide and D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-windows-install-guide.zip. ZIP SHA-256: eff5a9cbd92e902c7a20340ec8d83fc201e81b6fbdda876eee2987799f2129e3; manifest SHA-256: 2b636857e15c0bb3b0c2c4d60b1d34a0226d6f590e3a2ac5fb57ff4f99474b56; ZIP size: 34,694,941 bytes. The manifest lists 18 payloads and the ZIP contains 20 entries.

The exact ZIP extraction contains the new Chinese installation guide. A fresh explicit D-drive installation passes with CLI version 1.7.1, synthetic MCP check status ready, desktop launcher check mode app and clean removal by the packaged uninstaller. No browser window or real external client was opened. The preexisting C-drive install marker remained unchanged.

### T-package portable candidate — 2026-12-19

The T-package was built from candidate commit 2564dbd81ff643e347bf721f1766c8e640833d63. It includes the optional VerifyLauncher setup path and English/Chinese instructions. Output: D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage6-verified-mcp-setup and D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage6-verified-mcp-setup.zip. ZIP SHA-256: 8b90e64b13b5748e61bbb6c0f90d2707baf61500986dcaaf015664cfe6569663; manifest SHA-256: 78e89ca6acbf32d7c23a2f16c2aa08d3a83329b857433165d9860c4ff517237d; ZIP size: 34,695,651 bytes. The manifest lists 18 payloads and the ZIP contains 20 entries.

The exact extracted ZIP installs to an explicit D-drive path, reports CLI 1.7.1, passes a synthetic MCP check and desktop app-mode check, and uninstalls cleanly. The packaged setup script contains VerifyLauncher. Separately, the Windows setup harness passes 1/1 with a synthetic CLI shim, verifying the probe invocation uses the generated launcher, DPAPI credential, registry, backup and project scope, and that a rejected probe revokes the new client and removes generated files without emitting configuration. This harness does not execute the real probe through DPAPI; real external client loading and identity remain NOT VERIFIED. The D-drive ancestor ACL policy still prevents the real protected-registry probe test on this host.

### U-package portable candidate — 2026-12-19

The U-package was built from candidate commit 11138d763c5a20401f3995c55501a2705d72506d. It updates the T-package English/Chinese instructions with VerifyLauncher failure rollback behavior. Output: D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage6-verified-mcp-setup-rollback and D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage6-verified-mcp-setup-rollback.zip. ZIP SHA-256: e8e0b96173eb3182dfaad018d750b3b377f7299d92ab67ed07dc98c85d8a4fb6; manifest SHA-256: 8a42721cb12aae97355356f2ae9fea897253e4c487ef5e2ecb5113efe0095839; ZIP size: 34,695,736 bytes. It has 18 payloads and 20 ZIP entries. A manifest comparison against T confirmed the only changed payloads are README.md and README.zh-CN.md; all executable payloads are identical to the T-package whose explicit D-drive install/MCP/app-mode/uninstall smoke passed. The updated setup rollback harness passes 1/1 and now verifies a rejected probe causes client revocation, credential/launcher cleanup and no configuration output. The harness uses a synthetic CLI shim; real DPAPI wrapper execution and external client identity remain NOT VERIFIED.

### V-package portable candidate — 2026-12-19

The V-package was built from candidate commit b635acd9ef1501c8c7f93b963e4d95325dab3457. It is the first archive whose setup script implements the documented previous-source-version, require-source-change and expected-confirmed-fact assertions; this supersedes the U-package, whose README mentioned those flags before its packaged setup script accepted them. Output: D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage6-verified-mcp-continuation and D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage6-verified-mcp-continuation.zip. ZIP SHA-256: 2207c1a0e46717991aebcc749c7390fbaa55528e6b51925287d3f498472bcaf6; manifest SHA-256: 8a22c3ce2f4267bd5efe0fc96010f76909fa4e1be938646693e7cd589b3979de; ZIP size: 34,696,180 bytes. The manifest lists 18 payloads and the ZIP contains 20 entries.

The packaged setup script hash matches the candidate source. The exact ZIP installs to an explicit D-drive path, reports CLI 1.7.1, passes synthetic MCP check and desktop app-mode check, and uninstalls cleanly. The packaged CLI also processes synthetic text using an exact custom redaction value; the exported file contains CUSTOM_1 and not the original sentinel. The Windows setup harness passes 1/1 with a shim, covering a changed source version plus a named confirmed fact and rollback when that fact is absent. The shim does not execute the DPAPI launcher; real client identity and external continuation remain NOT VERIFIED. This host's D-drive ancestor ACL still blocks the separate real protected-registry probe test.

## Reproduction and evidence

- The original portable packaging checkpoint passed `npm run check`, `npm run build`, and `node --check scripts/package-portable.mjs`.
- For source commit `969b7f0`, `npm run check` and focused Chromium expiration regressions pass 2/2; Playwright rebuilt and previewed the production Web bundle. The full Node suite and Firefox/WebKit were not rerun for the local-date UI fix.
- Portable directory and ZIP were generated with explicit runtime selection: `npm run package:portable -- --out <directory> --node <node.exe> --zip <archive.zip> --force`.
- The h-package install smoke passed with `mode: app`, installed CLI readiness and clean uninstall; the final k-package ZIP contains 18 payload entries and 20 extracted files, and its PowerShell 5.1 parsing, CLI build, desktop launcher check mode, manifest/ZIP hashes, forged-path rejection and packaged launcher probe all passed.
- Packaging rejects output/ZIP containment and existing ZIP directories without deleting the protected directory; package replacement stages both directory and ZIP with coordinated rollback.
- The original portable package manifest hashes, SHA256SUMS, 9 payload hashes after extraction, and CLI health-check smoke were verified in the earlier checkpoint; the final k-package ZIP, manifest, 18 payload hashes, desktop launcher and packaged path-binding `mcp-client probe` smoke were verified for this follow-up. The package script refuses to overwrite existing outputs without explicit `--force`.

Candidate package, build output, npm cache and current test artifacts were kept on `D:`. An earlier exploratory uninstall-wrapper run used the system TEMP default and left two 493-byte/160-byte helper files under `%LOCALAPPDATA%\Temp`; the command policy rejected cleanup, so these are explicitly not claimed removed. The package script checks the selected Node runtime version, verifies inputs before replacing outputs, stages beside the destination, and requires explicit `--force` to replace an existing candidate.

## 2026-12-19 V-package: interrupted memory replacement recovery

The V-package was built from candidate commit 422be2d43fa2ce48d610a6226f0c12f75709d8d4, including interrupted memory-replacement recovery and MCP probe permission-surface verification. Output directory: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-replacement-recovery; ZIP: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-replacement-recovery.zip. ZIP SHA-256: 473774bffefcdbf48970550aeb3293e4aa7b3b0d527962b73beab153e9b87152; manifest SHA-256: fd2f736e145554c00e80a9ea5333efcb05747790b981171c15a3563bb7df2539.

- npm run build passed. All 18 manifest payload hashes and sizes match; the ZIP has 20 entries and its payload hashes match the staged directory.
- The exact package installs to an isolated D-drive directory with shortcuts disabled, reports CLI 1.7.1, exposes both MCP probe permission flags, and reports desktop mode app with a detected browser. The uninstaller removes the isolated install directory.
- The browser window was not opened. Real WorkBuddy/Codex configuration loading, identity and task continuation remain unverified; this remains a candidate package, not an authorized release.

## 2026-12-19 W-package: atomic memory supersession

The W-package was built from candidate commit 0c517b32a56b14681db3a327c72d2997a2ef8251. It includes atomic insertion of replacement facts with the signed supersession event. Output directory: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-atomic-supersession; ZIP: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-atomic-supersession.zip. ZIP SHA-256: 3b9f947b6fb9367a55edfdb1df03630e6b5f0796b60b08427f3f2e6acf2b8d42; manifest SHA-256: ce10c39e587dde2ee8ada6482009c252fd0a19b414cca97b31aa8cff84c215f6.

- All 18 manifest payload sizes and hashes match; the ZIP has 20 entries and all payload hashes match the staged directory.
- The exact ZIP installs to an isolated D-drive directory, reports CLI 1.7.1, returns MCP check status ready for a synthetic v2 project backup, and reports desktop mode app with a detected browser. The uninstaller removes the isolated installation.
- The Chromium supersession-transaction abort/retry and interrupted-confirmation recovery tests pass 1/1 each; TypeScript and Web/CLI production build pass. The browser window was not opened and no real external client or identity was verified.

## 2026-12-19 X-package: signed replacement links

The X-package was built from candidate commit 3659afe22afc142f5f2760b0fe124d6d3c31d145. Its trust events bind the supersession to the replacement fact ID and bind the replacement confirmation to the prior fact ID. Output directory: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-signed-supersession-links; ZIP: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-signed-supersession-links.zip. ZIP SHA-256: b52b89a62fcb3d8d32e1bdaa9057a8986958a84a1e5f7d20196ed4d295179e5e; manifest SHA-256: ead8edf325087130a95e5c03e61a47f41feadb0e89a08bffb6c2137680b05ab1.

- All 18 manifest payload hashes and sizes match; the ZIP has 20 entries and all payload hashes match the staged directory.
- The exact package installs to D, reports CLI 1.7.1, returns MCP check ready for a synthetic v2 project, reports desktop mode app with a detected browser, and uninstalls cleanly.
- Four focused Chromium tests pass 4/4 for backup/re-trust link tampering, direct two-sided pointer rewriting, atomic supersession abort/retry, and interrupted confirmation recovery. TypeScript and Web/CLI production build pass. Legacy trust events without the new signed link IDs remain readable but do not gain retroactive link authentication.

## 2026-12-19 Y-package: terminal-punctuation duplicate guard

The Y-package was built from candidate commit 658e279cfa0e41a39251f36c2364a6ea9f8d7e51. It includes duplicate protection that ignores sentence-final punctuation without treating paraphrases as identical. Output directory: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-lifecycle-duplicate-guard; ZIP: D:/ThreadPack-Windows-Candidate-20261220/release/ThreadPack-portable-v1.7.1-stage2-lifecycle-duplicate-guard.zip. ZIP SHA-256: 0e036cfc5cfce748fc8e8ed955bd5662209a86a8b03f1db7f05d5d8fe37fd41e; manifest SHA-256: 6611d2c64f5b19d4380fccc0ebd17dec17f5b04a79ea76c3ca78d7d90366a15d.

- All 18 payload hashes/sizes match the manifest; the ZIP has 20 entries and all payload hashes match the extracted directory.
- The exact package installs to D, reports CLI 1.7.1, returns synthetic MCP check ready, reports desktop mode app with a detected browser, and uninstalls cleanly.
- Memory lifecycle unit tests pass 5/5; punctuation-only terminal-duplicate rejection and linked reconsideration pass Chromium 1/1. TypeScript and Web/CLI production build pass.

## 2026-12-19 Z-package: similar-memory hints and isolated desktop data

The Z-package was built from candidate commit `4175130e6f27a1226b84902aacd04ce04008b367`, including non-blocking cross-topic memory wording hints and a per-user isolated browser profile path configurable during D-drive installation. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-similarity-win-data-4175130`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-similarity-win-data-4175130.zip`. ZIP SHA-256: `5bade3588201f69c9b29dbd606ca2a5efe724e60ec30d570add1aaf071997ac4`; manifest SHA-256: `1cacb8b02449e3a67e23dcebe85a9a5017dcda694e51add29e999abf37ad4a23`; ZIP size: 34,701,506 bytes. The manifest lists 18 payloads and the ZIP contains 20 entries.

- All 18 payload byte counts and hashes match the manifest; all `SHA256SUMS.txt` entries match, and the extracted ZIP payloads match. The packaged Node runtime is v24.14.1 and the CLI reports 1.7.1.
- The exact ZIP installs to D with an explicit `-DataDirectory`, writes that path to the install marker, initializes a protected profile owned by the current user, and reports app mode. A local browser executable stub confirms the launcher passes both `--user-data-dir` and the offline `--app` URL; no real browser window was opened. Upgrade preserves the configured path and sentinel data; uninstall removes app files and leaves the data directory intact.
- Current-source type-check and production Web/CLI build pass; the memory lifecycle tests pass 7/7 and the new manual-comparison UI flow passes Chromium 1/1. Real WorkBuddy/Codex consumption and external identity remain unverified.

## 2026-12-19 AA-package: linked similar-record review

The AA-package was built from candidate commit `bb5d76cbb4208fcedcb14ec6c626fc07c20d6ea3`. It adds a direct route from the wording-overlap hint to the prior fact, then lets the user explicitly create a linked review candidate from a terminal record. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-similar-memory-review-bb5d76c`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-similar-memory-review-bb5d76c.zip`. ZIP SHA-256: `1ecae2d78ef29a17c0aa67cd5465e599da34162c28c867b8f252ed1f5decaaea`; manifest SHA-256: `4540dd20a2e5856968d6cda7305c90794c4a0202bcac71e8eb21a20d9b92f84b`; ZIP size: 34,701,881 bytes. The manifest lists 18 payloads and the ZIP contains 20 entries.

- All 18 payload sizes/hashes and `SHA256SUMS.txt` entries verify; the embedded Web bundle contains the new review action and the CLI reports 1.7.1.
- Compared with the Z-package, only `ThreadPack-1.7.1.html` changed; all 11 installer, launcher, MCP setup, CLI and Node runtime payloads are byte-identical. The exact AA ZIP was also extracted and installed to D with an explicit data directory. CLI 1.7.1 ran, the installed launcher reported `mode: app`, `browserDetected: true`, and `isolatedProfileSupported: true`, and the protected profile initialized. The packaged uninstaller removed the app and preserved a sentinel in the data directory. No browser window was opened.
- Current-source type-check and production Web/CLI build pass; the terminal-record reconsideration UI regression passes Chromium 1/1. This verifies a local synthetic fact workflow, not real WorkBuddy/Codex identity or consumption.

## 2026-12-19 AB-package: isolated default portable launcher

The AB-package was built from candidate commit `7e15c59d497cbff990f25fd70a8681ca13ddb520`. `ThreadPack-Open.cmd` now delegates to the desktop launcher so opening the default portable entry cannot bypass the protected profile and use the system browser's default profile. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-isolated-open-7e15c59`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-isolated-open-7e15c59.zip`. ZIP SHA-256: `8fc2277ceaa1dcc6752c3994bd9936c3b96a81099184a59a7b60b2ab0a9d35c5`; manifest SHA-256: `8b5a66605eb6bc2f16d3b6b85a25e974f70c8a88f4048f66a79dd2ce857040a4`; ZIP size: 34,701,943 bytes. The manifest lists 18 payloads, `SHA256SUMS.txt` has 19 entries, and the ZIP contains 20 entries.

- All manifest sizes/hashes and checksum entries verify; the CLI reports 1.7.1 with bundled Node v24.14.1. Compared with AA, only `ThreadPack-Open.cmd` changed.
- Executed the packaged `ThreadPack-Open.cmd` against a local D-drive Edge argument stub. It selected app mode, forwarded an explicit D-drive `-DataDirectory`, passed both the isolated `--user-data-dir` and offline `--app` URL, and created a profile with a protected ACL. This did not open a real browser window.
- Current-source `npm run check`, production Web/CLI build, lifecycle unit tests 7/7 and the explicit terminal-record reconsideration Chromium regression 1/1 passed. The separate exact-AA-ZIP installation smoke verifies the unchanged installer/runtime payloads. Real WorkBuddy/Codex access, identity and account-driven continuation remain NOT VERIFIED.

## 2026-12-19 AC-package: consistent active-claim deduplication

The AC-package was built from candidate commit `b6d3582813b27cf7c708c9c5bc56cdfc43f38b77`. Active user facts, AI proposals, conflict detection and replacement-transaction rechecks now share the lifecycle claim normalization, including terminal punctuation equivalence and legacy task-state defaults. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-active-dedup-b6d3582`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-active-dedup-b6d3582.zip`. ZIP SHA-256: `e71e796a375b919d878ec71beffd9c2dab0216a880086da9b497b76fe6411996`; manifest SHA-256: `3bd3e136b6df8a029526dfb35f506bc6fa1956d6358bf2a5c6a9bd02783c5e69`; ZIP size: 34,701,928 bytes. The manifest lists 18 payloads, `SHA256SUMS.txt` has 19 entries, and the ZIP contains 20 entries.

- All manifest sizes/hashes and checksum entries verify. Compared with AB, only the versioned offline Web HTML changes; the CLI reports 1.7.1 and the bundled launcher/runtime payloads are unchanged.
- Current-source type-check and production Web/CLI build pass. The focused active-user punctuation duplicate browser regression passes Chromium 1/1. Earlier linked-reconsideration UI regression remains 1/1.
- The unchanged isolated default launcher has AB-package D-drive argument/profile smoke; AC itself was not separately installed. Real WorkBuddy/Codex use, external identity, signed installer, MSI/MSIX and authorized formal release remain open.

## 2026-12-19 AD-package: isolated Firefox profile

The AD-package was built from candidate commit `aeea84e7aa7e2ed92c9cc685fd749d4199534acc`. The Windows launcher detects Firefox and opens the offline app with `-no-remote` and a separately protected profile; unsupported default-browser fallback is explicitly documented as not guaranteeing isolation. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-firefox-profile-aeea84e`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-firefox-profile-aeea84e.zip`. ZIP SHA-256: `362208eb21cf181712f1d4f65278fb1d5c778b716ff72fd80926a836e26a8a43`; manifest SHA-256: `ea9f5a0bcc723a0ee3debbdedfcb0d68e3ecd5e6ea06934bbba89bd5026bbf36`; ZIP size: 34,702,244 bytes. The manifest lists 18 payloads, `SHA256SUMS.txt` has 19 entries, and the ZIP contains 20 entries.

- Exact-ZIP extraction verifies all 18 payload hashes; bundled Node is v24.14.1 and CLI reports 1.7.1.
- Windows installer/profile regression passes 1/1, including Firefox detection in isolation. A local executable stub launched through the exact extracted package confirms `-no-remote -profile <D-drive path> file://...`, and the created profile ACL is protected and owned by the current user. No real Firefox window was opened.
- TypeScript check passes. Firefox lacks the Chromium File System Access API, so live shared-file connection remains unsupported there; local project work and backup import/export remain available. Real WorkBuddy/Codex accounts, signed installer, MSI/MSIX, and release authorization remain open.

## 2026-12-19 AE-package: broader isolated Chromium detection

The AE-package was built from candidate commit `b6448a4245fcf4908699ed4b2f8ff06fbca769ff`. The desktop launcher now detects Chromium-based Brave, Vivaldi and Chromium installations (plus Chrome stable/beta/dev/canary) and uses the same protected `--user-data-dir` app mode, reducing fallback to the unisolated Windows default browser. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-browser-isolation-b6448a4`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-browser-isolation-b6448a4.zip`. ZIP SHA-256: `175cc605076f432038d91e6756ca091f4264d357210a61a1ac9c49c774598d80`; manifest SHA-256: `60e8fe336a8d22fa07b7d172906d77419c9956ee1c522e536c9efba234bfacd6`; ZIP size: 34,702,359 bytes. The manifest lists 18 payloads, `SHA256SUMS.txt` has 19 entries, and the ZIP contains 20 entries.

- Exact-ZIP extraction verifies all payload hashes. CLI reports 1.7.1 with bundled Node v24.14.1.
- Packaged D-drive install, Brave Chromium argument stub, protected profile ACL and uninstall-retention smoke pass. The exact installed launcher passes `--user-data-dir=<D-drive path>` and the offline `--app=file:` URL; uninstall removes app files and retains a data sentinel. No real browser window opened.
- Windows browser-profile regression passes 1/1 and TypeScript check passes. Firefox support remains isolated-profile capable but cannot use Chromium live-file sharing. WorkBuddy/Codex real-client verification, signed installation, MSI/MSIX and authorized release remain open.

## 2026-12-19 AF-package: visible default-browser isolation warning

The AF-package was built from candidate commit `3a624416c8d5063dfbce61156e6d7f1bc6f634be`. When no supported browser profile is available, the launcher marks the offline URL and the app displays a localized warning that normal browser storage may be outside the selected installation drive. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-profile-warning-3a62441`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-profile-warning-3a62441.zip`. ZIP SHA-256: `c706025676d9864c4d33fa58754de4d9127363d79478ce5f818fca91c8a93791`; manifest SHA-256: `6a6b11354e199335c9ddd69403d728572eb5b9e15246dd760f0837917768cbc4`; ZIP size: 34,703,052 bytes. The manifest lists 18 payloads, `SHA256SUMS.txt` has 19 entries, and the ZIP contains 20 entries.

- Exact ZIP payload, checksum-list and archive-entry validation passes. All five warning translations and the fallback marker are present in the packaged app/launcher; CLI reports 1.7.1.
- TypeScript and production Web/CLI builds pass. Chromium UI regressions pass 2/2 for localized warning visibility and no warning on supported-browser startup. Windows profile/install regression passes 1/1, including `default-browser` with `isolatedProfileSupported: false`.
- The exact AF ZIP installs on D, reports supported installed-browser isolation, initializes a protected profile, and uninstalls while preserving its D-drive data sentinel. No real browser window opened. Real WorkBuddy/Codex clients and formal release remain open.

## 2026-12-19 AG-package: custom Chromium executable path

The AG-package was built from candidate commit `6045def074acef35ca052bf11de1465afd8fad96`. The launcher accepts `-ChromiumPath` for a regular Chromium-compatible executable outside standard install paths, validates its existence and rejects symbolic links, and keeps the selected `-DataDirectory` profile isolated. Output directory: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-custom-chromium-6045def`; ZIP: `D:\ThreadPack-Windows-Candidate-20261220\release\ThreadPack-portable-v1.7.1-stage2-custom-chromium-6045def.zip`. ZIP SHA-256: `35f1c6b291eebf0c0d854122efa28279e37f68025cfa8d3a5c328d24a5770c9d`; manifest SHA-256: `9d8e8b878188c040e4b0c38d150a1fc07e4a14e284a7b2d87685470c2a93e5d9`; ZIP size: 34,703,290 bytes. The manifest lists 18 payloads, `SHA256SUMS.txt` has 19 entries, and the ZIP contains 20 entries.

- Exact-ZIP D-drive install, CLI 1.7.1 check, custom-browser argument smoke and uninstall pass. The fake executable path and data directory both include spaces; the browser receives the protected `--user-data-dir` and offline `--app` URL, and uninstall retains a data sentinel. No real browser window opened.
- TypeScript check and Windows browser-profile regression pass; Chromium fallback-warning UI regressions pass 2/2. Unsupported default-browser mode is explicitly reported as not isolated and the app warns before project work.

## 2026-12-20 Electron desktop candidate

The candidate now includes a Windows x64 Electron desktop shell, an unsigned per-user NSIS installer, a single-file portable executable, and a directory-based Portable Bundle. The desktop host uses a privileged `threadpack://` origin, sandboxed/context-isolated renderer settings, a restrictive CSP, exact navigation and IPC sender/frame checks, project-scoped short-lived management handles, and native one-time token delivery. The packaged MCP server is included only in the installed NSIS app and directory bundle; the single-file portable executable deliberately reports no packaged MCP runtime.

- Setup SHA-256: `ca0ea61f4985c3148a48f713cafabe13056240bd2b1dd8bba5e4fdca853a45fe` (`125,835,513` bytes).
- Single-file Portable SHA-256: `99cc0b2953aa8d8f32f3dee13d2515c8c5108db92eaaa9ed1af453fd5a514fdc` (`113,418,510` bytes).
- `npm run check`, desktop security/management tests `9/9`, desktop packaging contract tests `10/10`, and MCP configuration tests `9/9` pass on the source tree.
- Packaged portable executable smoke passes UI rendering, IndexedDB project creation and persistence, with no exposed desktop MCP runtime.
- Directory Portable Bundle smoke passes fresh-profile startup, restart restoration, packaged MCP `initialize`, `tools/list`, and read-only project-context access. The bundle has 80 SHA-256 entries and removes its `INCOMPLETE` marker after verification.
- NSIS smoke passes isolated per-user install, two desktop launches with project restoration, packaged MCP read-only access, and uninstall while retaining the user-data sentinel.

This is still a candidate, not formal release acceptance. Authenticode signing, clean-machine installation, upgrade behavior, real WorkBuddy/Codex account identity and external-client continuation remain unverified. The D-drive protected-ancestor ACL gate still causes the local registry mutation integration test to skip; the test is not counted as passed. Owner authorization remains required before distribution or merging `main`.

### Current host packaging boundary — 2026-12-20

After the smoke harness was extended to verify the packaged desktop MCP setup snippet, the current D-drive build was rerun. The source-built desktop smoke passed, and the directory Portable Bundle passed fresh-profile startup, restart restoration, packaged MCP initialize, tools/list, and read-only context access. The single-file Portable executable and the NSIS setup executable both returned Windows process exit code 2 before producing a smoke result on this host; the same boundary was observed with the prior single-file candidate. These two wrapper results are **NOT VERIFIED**, not counted as passes, and require a clean Windows host or packaging-runtime investigation before claiming single-file/NSIS acceptance.

The single-file portable archive itself passes 7-Zip structural verification. Extracting its embedded app payload manually and launching the contained ThreadPack.exe passes the same UI, project persistence, desktop MCP setup, MCP JSON-RPC read and restart smoke. This narrows the current failure to the generated single-file/installer wrapper path rather than the packaged Electron application payload.

### 2026-12-20 smoke-root follow-up

Commit 2fd9215 makes the desktop, installed-app, and NSIS smoke harnesses use an explicit THREADPACK_DESKTOP_SMOKE_ROOT with a regular-directory and cleanup-boundary check. With the existing D-drive Setup candidate and this root at D:\ThreadPack-Windows-Candidate-20261218\desktop-smoke, the NSIS smoke now passes isolated per-user installation, two launches with project restoration, packaged MCP initialize/tools-list/read-only context access, uninstall, and user-data cleanup. The previous NSIS exit-code-2 result is superseded for this harness configuration. The same corrected harness still times out after 30 seconds on the single-file Portable executable; single-file wrapper acceptance remains **NOT VERIFIED**. The source tree contract suite passes 12/12. This does not verify a clean machine, code signing, upgrade behavior, or a real WorkBuddy/Codex client.

### 2026-12-20 portable extraction timeout follow-up

The smoke harness change in this checkpoint gives packaged-app startup a bounded configurable timeout: 120 seconds by default for the self-extracting Portable wrapper, 60 seconds for an installed application, and a validated 5–180 second override through THREADPACK_DESKTOP_SMOKE_TIMEOUT_MS. The exact D-drive Portable executable (SHA-256 c4efaa527007899337982d33354f6d4f10166c369f89d4fe5ad0e31aee5d94a1, 113,400,227 bytes) passes UI rendering, project creation/persistence, restart restoration, and the expected no-packaged-MCP boundary with the D-drive smoke root and default 120-second limit; no timeout override was set. The smoke leaves no profile directory behind. Desktop packaging contracts pass 12/12. This supersedes the prior 30-second timeout for this exact artifact and host; clean-machine and external-client acceptance remain open.

### 2026-12-20 current-source Windows delivery build

The current candidate source at commit c3dbe313731e3e61510fb48d3bd18a769b119797 builds into the separate D-drive candidate output release/windows-delivery-check-c3dbe31, leaving the earlier package directory untouched. The Windows Web and desktop builds complete, then electron-builder 26.18.0 packages Electron 45.6.1 x64 NSIS and single-file Portable targets. No signing certificate is configured; these exact artifacts are unsigned.

- Setup: 125,836,709 bytes; SHA-256 d13d0b3f3c3e9953ee4b237263d3c4c66ff334860daf55fdc25943efa1c2dfb3. The exact Setup passes D-drive per-user install, two launches with project restoration, packaged MCP initialize/tools/list/read-only context, and uninstall.
- Single-file Portable: 113,419,592 bytes; SHA-256 137078be5fe30da5f489720d78ff62d2389d24cf7365df96810e73227ca5e60e. The exact executable passes UI, IndexedDB project create/restart persistence, and the no-packaged-MCP boundary with the workflow-equivalent default timeout.
- Directory Portable Bundle ZIP: 164,854,991 bytes; SHA-256 06f0e5073d924efead14cc6476558d8200039cf19efecc974099b491177b4537. Its SHA256SUMS.txt has 80 payload entries and SHA-256 2da1253608e6f6f011fdaf8210e6643eaf89c56aa957afbcf80fb5051d5b6c8e. The bundle smoke passes fresh-profile startup, restart restoration, packaged MCP initialize/tools/list/read-only context; ZIP creation verifies every entry against the manifest. Smoke markers/data and external D-drive smoke directories are absent after completion.
- The independent output folder includes a root SHA256SUMS.txt for Setup, single-file Portable and bundle ZIP; the 3 entries reverify against their files and the manifest SHA-256 is 9bcafd66c0d5c234cc9f55c85c4b08f1050d39c2492f2c3d21130ffaa25eb873.
- This is exact-package acceptance on the current host, not clean-machine or upgrade testing. Authenticode, actual WorkBuddy/Codex identity/config consumption and cross-client continuation remain open; candidate publication and main merge still require owner authorization.

### 2026-12-20 installed desktop MCP probe

The installed project setup guide now exposes a local packaged-MCP probe in desktop/read-only mode. On first launch the smoke fixture creates a synthetic project; on the restart it supplies a matching project backup, clicks the guide action and validates a bounded source-version receipt. The probe launches the bundled server through the trusted Electron IPC path, passes only the --read-only option, rejects any write-capable tool list, and does not return backup path, token or fact text. Authenticated or write-enabled setup snippets do not offer this test.

- The exact D-drive NSIS Setup package is 125,839,032 bytes, SHA-256 2c2eb5cdb2b9f9771ee2e1478c98cbe8b1d20447e4f5cbe77116a3b4b95c43e7; install, initial/restarted project persistence, packaged MCP initialize/tools/context, local probe receipt and uninstall all pass.
- The exact directory Portable Bundle smoke passes the same local probe on second launch, keeps its profile adjacent to the bundle, removes data and INCOMPLETE after smoke, and creates a ZIP of 164,857,597 bytes with SHA-256 92e1cec7bab3d087456fd7dc2516c04c7f30e59ddae2d29d094e47229a55c16c. Its manifest has 79 payload hash entries (80 ZIP entries including the manifest) and SHA-256 4e65fcdf7a9f4c626ba6dd3597b770e2b71dd6bf425e6ab4280248e006389fe3.
- Current-source typecheck passes; desktop/security/probe tests pass 12/12, packaging contracts 12/12 and the Chromium guide interaction 1/1. This remains a local service/backup check, not real WorkBuddy/Codex connection or identity verification; clean-machine testing, signing, upgrades and owner-authorized release remain open.

### 2026-12-20 final NSIS smoke and uninstall-retention assertion

The D-drive `windows-delivery-check-desktop-mcp-probe-final-setup` Setup executable (125,839,225 bytes; SHA-256 `0206705AFE41D6F2D5445DAA75B3C92A0C2621A049542EE1516750233F8A7FE9`) was installed into an isolated smoke directory. The updated harness ran the app twice using a fixture profile under that directory, verified project restoration and the setup-guide UI → packaged MCP read-only probe receipt, then uninstalled the app. It confirmed `ThreadPack.exe` was removed and a sentinel in the preserved user-data profile was unchanged; only the uninstaller executable remained inside the isolated install directory before fixture cleanup.

- Exact Setup install, two launches, project persistence, packaged MCP `initialize`/`tools/list`/context read, guide probe receipt, uninstall and user-data sentinel check pass on this host.
- The desktop/security/probe suite passes **12/12** and the packaging-contract suite passes **12/12**. The probe only verifies ThreadPack's local server and selected backup; it does not prove real WorkBuddy/Codex client identity, configuration loading or model tool calls.
- The package is unsigned. Clean-machine install and upgrade behavior, real external-client continuation and owner-authorized distribution remain open.

## Current-source package delivery

### 2026-12-20 exact packages rebuilt from candidate 5113ee2

The committed candidate snapshot 5113ee244291a0c546060a5c794ec62b43d72b8b was rebuilt with electron-builder 26.18.0 and Electron 45.6.1 x64 into the independent D-drive output release/windows-delivery-check-5113ee2. All three generated payloads were exercised on this host: Setup passes isolated per-user install, initial and restart project persistence, packaged guide-to-MCP probe, independent read-only MCP request, uninstall and preserved user-data sentinel; the single-file Portable passes UI, create/restart persistence and its expected no-MCP boundary; the directory Portable Bundle passes its adjacent-profile create/restart flow and packaged MCP probe. Its temporary data directory and INCOMPLETE marker are absent after smoke.

- Setup: 125,839,378 bytes; SHA-256 40a8698627699ebe659f6bff55d57c3db57865b95607eb1fd851ecf416ba39a.
- Single-file Portable: 113,416,600 bytes; SHA-256 6e25d878854b3398a39d61e55d16dd864818bfb872ada8f74dca94dd2e5948aa.
- Directory Portable Bundle ZIP: 164,862,408 bytes; SHA-256 bde5bd3f99c00846b2ddd7ec6ccb6bec5f948ad4c226f97a362c659a92d40f6e. The bundle manifest has 80 payload hashes (81 ZIP entries including the manifest); every ZIP payload and the embedded manifest were compared after extraction.
- The output directory contains SHA256SUMS.txt for those three files (manifest SHA-256 0ffda1bbfd13954bc8db99a674c3fdb622fed9cd91a0c21aa0744da3183d96a5). This is local-host evidence only; signatures, clean-machine and upgrade checks, real external-client identity/continuation and owner-authorized release remain open.



### 2026-12-20 current-source packages with candidate inbox preflight

Candidate source `c49847eb28ed40d83dec99882876659e7dd1c2b8` was rebuilt with electron-builder 26.18.0 and Electron 45.6.1 x64 into `release/windows-delivery-check-c49847e`. The exact NSIS Setup passes isolated install, two launches with project persistence and local packaged MCP probe, then uninstall with the user-data sentinel retained. The exact single-file Portable passes UI/project restart and does not expose MCP. The current directory Portable Bundle passes project restart and the packaged read-only MCP probe; its profile data and INCOMPLETE marker are absent after smoke.

- Setup: 125,840,311 bytes; SHA-256 `d82381d11a65f840bcc75967a95b679c1537158b33f671b8139dc01aa20ae9f2`.
- Single-file Portable: 113,392,791 bytes; SHA-256 `d46b4486892527684562cff741b0bbbc98bab14e11d1c8bd30299d4a1797b876`.
- Directory Portable Bundle ZIP: 164,863,379 bytes; SHA-256 `0a0c7aa4c5d202309c70b04bf50596451657c0d3cbfc46d489e8e1590698767b`. The 80 payload hashes plus embedded manifest were rechecked against all 81 ZIP entries.
- The output root `SHA256SUMS.txt` lists the three packages (manifest SHA-256 `891bff9bb34215428bf5b77c3288f7a1ecca118556111d0ebe99116f86de1685`); all three entries reverify. All artifacts are unsigned and validated only on this host. Clean-machine/upgrade behavior, real WorkBuddy/Codex identity and continuation, and owner-authorized distribution remain open.

## Candidate artifact and current-source evidence

The candidate includes the earlier D-drive-tested Web/CLI package, DPAPI-protected MCP bootstrap, and the Electron desktop candidate above. Real WorkBuddy/Codex launch, account identity, shared-memory refresh, clean-machine installation, Authenticode signature, version-to-version upgrade, and owner-authorized formal release remain open. The WorkBuddy local-file access P1 remains open. AA through AG retain their prior browser-profile evidence; no real external AI client was used in this desktop smoke. This artifact is a candidate only; owner authorization is still required before distribution or formal release.

### 2026-12-20 current-source packages with malformed-envelope preflight hardening

Candidate source `08410e3b5ec6a3f4f4ccc67ec932b94313a29a07` was rebuilt into `release/windows-delivery-check-08410e3` after the candidate-inbox preview began rejecting envelopes without a proposal/event payload. The packaging-contract suite passes 15/15, including NSIS same-version reinstall/retention and protected Windows ACL-fixture CI wiring contracts. The exact Setup passes install, local MCP probe, same-version reinstallation and project restoration; the exact single-file Portable passes UI and project restart with no packaged MCP; the directory Bundle passes restart and the packaged read-only MCP probe. The Bundle ZIP was independently checked: 81 entries, 80 payload hashes, and the embedded manifest all match.

- Setup: 125,840,231 bytes; SHA-256 `6bef4eaee920178bbf5740ffa5e251a3018b2a1ff156dcff0f0a6f1f78e01491`.
- Single-file Portable: 113,425,184 bytes; SHA-256 `5a058ccbb9a90d8c9e146ebee8263971639ec86ee1d78160755644f0a6f2f87768`.
- Directory Portable Bundle ZIP: 164,863,409 bytes; SHA-256 `376bd2be99da51ac2115f93f47c96ff1aaca81b7d50dc9e05863642ebc98770b`.
- Root `SHA256SUMS.txt` SHA-256: `f9b9e97c03f3848414c96af7e7be9c22da80b3868a69f51b9dc8abf6faad3836`. All artifacts are unsigned and validated on this host only; clean-machine behavior, version-to-version upgrade, real WorkBuddy/Codex identity and continuation, and owner-authorized release remain open.
#### Same-version reinstall/retention smoke

The exact `08410e3` Setup passes the isolated NSIS data-retention harness: initial install and project creation, a second silent install to the same target, launch and restore of the exact prior project, then uninstall. A sentinel placed under the application's smoke profile remains byte-identical after uninstall. This verifies same-version over-install/reinstall behavior on the current host; it is not evidence for an upgrade from an older ThreadPack version. The candidate workflow now runs this check after the basic install smoke.

The upgrade harness now accepts either one Setup path (same-version over-install, retained for the existing candidate workflow) or two distinct paths: `node scripts/smoke-windows-upgrade.cjs <legacy-Setup.exe> <current-Setup.exe>`. In two-path mode it installs the legacy package, creates and persists a project, installs the current package over the same target, verifies project restoration and user-data retention, then uninstalls. A local D-drive run passed this two-path flow with the synthetic legacy `1.7.0` Setup (`E964F7242A215FC00E5D266ACE4E48BA556C2D824C411A731ED4D8911F05933C`) and current `1.7.1` Setup (`D131F2C1E7DA02114063CC812130B449B2383C7609112252EF65627F5A96D4FC`). This is not evidence for compatibility with a historically shipped 1.7.0 binary; hosted Windows execution remains the release gate.

The candidate workflow now prepares that two-path input without changing the checked-out candidate: it archives commit `2313c447f885950ebb407c03c188edd382d2e540` under the Windows runner temp directory, pins only the temporary `package.json` and lockfile metadata to `1.7.0`, runs the existing Windows package command, and passes the resulting Setup together with the current `1.7.1` Setup to the upgrade harness. This is explicitly a **synthetic legacy baseline**, not a historical 1.7.0 release binary; the workflow summary must retain that qualification.

## Candidate `efa44f3` — current desktop and portable executables

The unsigned Windows x64 Setup and single-file Portable executable were freshly built from candidate commit `efa44f34d5b2ae1e5eb64486ce9745beccca5597` with Electron Builder; package output is isolated at `D:\ThreadPack-Windows-Candidate-20261218\packages-efa44f3`. The exact Setup passes the isolated D-drive NSIS installation harness: UI render, project creation, second launch restoring the same project ID, packaged MCP initialize/tools/list/context read, and silent uninstall removing the application while retaining the byte-identical isolated user-data sentinel. The exact single-file Portable executable passes UI/project creation/restart with its expected no-packaged-MCP boundary. Both are unsigned local-host artifacts; this is not clean-machine or external-client acceptance.

- Setup: `125844054` bytes; SHA-256 `b212bae1b244213b097cbd5bfd7c461620de958f6b7511b37e76e96107c41029`.
- Single-file Portable: `113425221` bytes; SHA-256 `e404d9ea43936b7ee1ad666fa4e8c24f6eae6c301d5a1b05169f91e49ece5ec1`.
- Root `SHA256SUMS.txt` stores both executable hashes. Package source/commit was pushed before this local build; the executables are local evidence/output, not a formal release or a remotely published package. A directory Portable Bundle ZIP was not produced in this checkpoint.
- Fresh Setup smoke printed the precise local packaged probe receipt `c70d0ca777c80add`; external-client identity remains explicitly unverified.

### Directory portable follow-up and PowerShell 5.1 runtime finding

A self-contained Web/CLI portable directory was subsequently built from source after commit `f3d3926`. It includes the pinned Node.js `v24.14.1` runtime (SHA-256 `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f` as recorded by the earlier package checkpoint) and both launch scripts. The manifest contains 18 payload entries, and every directory file, checksum line and all 20 ZIP entries were independently verified. The packaged Node CLI help command starts successfully. The exact ZIP is 34,717,779 bytes, SHA-256 `435079b1695b6dd6a5cb18b06cf3d061eccd39a03f1ddb3ef1e7014d35023a46`.

The first `-InitializeProfile` run reproduced a real launcher issue: the ACL script called the unavailable Windows PowerShell 5.1 `System.IO.Directory.GetAccessControl` API. The candidate launcher now uses the supported `Get-Acl` / `Set-Acl` cmdlets, preserving the existing protected-owner and allow-list verification, nonempty-insecure-profile refusal and reparse-ancestor checks. `tests/desktop-packaging.test.ts` passes **16/16**, including a regression preventing reuse of those missing .NET APIs.

After the fix, an exact directory bundle was rebuilt at `D:\ThreadPack-Windows-Candidate-20261218\portable-bundle-f3d3926-ps51`. Using `System32\WindowsPowerShell\v1.0\powershell.exe` (Windows PowerShell **5.1.26100.10248**), the packaged `-Check`, `-InitializeProfile`, then `-Check` flow passes. The profile is protected, owned by the current user and grants only the expected user/SYSTEM/Administrators principals. A separate nonempty profile with inherited broad access is refused with exit code 1 and its sentinel remains byte-identical. The packaged Node runtime starts the CLI `--help` entry; the manifest and all 18 payload/checksum entries verify, and the ZIP's 20 entries match the packaged directory.

- Fixed directory Portable Bundle ZIP: 34,717,776 bytes; SHA-256 `d76e5d2e3d5fdfde68d8838e19c9d3dc05693f2e66ed2669fc7042c373684c8b`. Bundled Node.js `v24.14.1` SHA-256 remains `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f`.
- This resolves the PowerShell 5.1 protected-profile setup and refusal path. The launcher was run with `-Check` and `-InitializeProfile`; it was **not** used to open a browser window in this GUI check, so the directory bundle's browser UI/project restart remains unverified. The separate single-file Portable and Electron Setup smokes above still pass.

The ACL fix is candidate commit `2942744bb186005fcb4da238b6f8df4beee90a5f`. The directory bundle was rebuilt from this pushed candidate at `D:\ThreadPack-Windows-Candidate-20261218\portable-bundle-2942744-ps51`; its ZIP is 34,717,776 bytes, SHA-256 `a68b3174e1f237211994c842919b80527be535f810c0696c08536f359827ecd6`. From the exact bundle, Windows PowerShell `5.1.26100.10248` passes `-Check`, protected-profile `-InitializeProfile`, and `-Check` again. A separate nonempty inherited-broad-ACL profile is denied with exit code **1** and its sentinel remains unchanged. All 18 manifest payloads, their directory checksums and 20 ZIP entries match. The bundled Node CLI help also passes. This exact-source follow-up verifies the profile/launcher configuration gates, not opening the browser UI or restarting a project in this Web package.

The D-drive current-source `win-unpacked\ThreadPack.exe` smoke on this candidate passed the packaged UI render, project creation, restart restoration, read-only MCP `initialize`, `tools/list`, and project-context request. The receipt explicitly states that the local handshake does not prove an external AI client connection.

### 2026-12-21 local version-to-version installer smoke

The two-Setup harness passed on the D-drive Windows host with the synthetic metadata-pinned `1.7.0` legacy Setup followed by the candidate `1.7.1` Setup. The old package created a project in the isolated profile, the current package replaced it in the same install directory, and the current application restored the same project ID. Silent uninstall removed the application while leaving the user-data sentinel byte-identical. The exact installer SHA-256 values were `E964F7242A215FC00E5D266ACE4E48BA556C2D824C411A731ED4D8911F05933C` (synthetic legacy) and `D131F2C1E7DA02114063CC812130B449B2383C7609112252EF65627F5A96D4FC` (current candidate).

The synthetic legacy package was built from reachable commit `2313c447f885950ebb407c03c188edd382d2e540` after pinning only package version metadata; that source commit itself recorded version `1.7.1`. This verifies the NSIS version-to-version replacement path and current data-retention behavior, not compatibility with a historically distributed `1.7.0` binary or a schema change unique to such a binary. The hosted workflow now runs the same two-package path, but its hosted result is not yet confirmed.

### 2026-12-21 current-source streaming inbox preview packages

Candidate `11a288f9a9c3b1cb34265364338c3c932cff4a68` was rebuilt into `release/windows-delivery-check-11a288f` after the count-only inbox preview moved to streaming UTF-8 parsing and rejects oversized records before import. `npm run check` and `npm run build:web` pass; focused Chromium intake regressions pass 2/2. The exact Setup passes install, project persistence, packaged MCP read-only guide probe, uninstall and a same-version over-install with project restoration and user-data sentinel retention. The single-file Portable passes UI/project restart with its no-MCP boundary; the directory Portable Bundle passes restart and packaged read-only MCP probe. The Bundle ZIP has 81 entries and all 80 payload hashes plus its embedded manifest match.

- Setup: 125,840,391 bytes; SHA-256 `215006047afd396163b5f030a14d2d9345f527fbf12f134a549fc20395fd413e`.
- Single-file Portable: 113,422,885 bytes; SHA-256 `d0dae44bbe4ceabf88c204b2218a7d1dc0c9c14b26410e8f452788effbb32b2b`.
- Directory Portable Bundle ZIP: 164,863,799 bytes; SHA-256 `7df2795196ba1732517abebcd8db8c6cceb46a1d684e5a2884a9796c96707edd`.
- Root `SHA256SUMS.txt` SHA-256: `ab2c52d658477cc9e811c42bd5b22fd18b3b2b809e341f12898e34b270714a51`. Artifacts are unsigned; this is current-host/same-version evidence only. Clean-machine and version-to-version upgrades, real WorkBuddy/Codex identity and continuation, signing and owner-authorized release remain open.

## Candidate 3d366c7 — local MCP client-configuration check

The unsigned Windows x64 Setup and single-file Portable were built from candidate 3d366c7f739b503ceec06fb1f6484ff579a026d5 into D:ThreadPack-Windows-Candidate-20261218packages-3d366c7-final. The exact Setup passes isolated NSIS install, project creation, restart restoration, packaged MCP initialize/tools/list/context read, silent uninstall and user-data-sentinel retention. The new configuration-check action is included in this package. The smoke did not invoke its native open-file dialog, so the UI-to-native-dialog-to-MCP config check is not reported as package-smoke verified.

- Setup: 125,845,967 bytes; SHA-256 e34ea0bad0340506ce554931de66667269b183fe7d61f988b7e87377f90c3064.
- Single-file Portable: 113,396,917 bytes; SHA-256 fd3604a2120392c43b0d315f3daa47801b0013177576e3d860e8a9c5ba53f4de.
- Typecheck, Web build, desktop packaging contracts 17/17, client-config helper tests 2/2, and focused Chromium privacy/enablement UI 1/1 pass. The packaged MCP helper was also launched against a valid synthetic backup and an intentionally insecure config: it returned only exposed/not-inspected/not-ready status and suppressed config paths, command text and token sentinels. This proves the fail-closed path, not a positive protected-config match.
- Artifacts are unsigned local-host builds. Clean-machine installation, a protected matching config selected through the real native dialog, real WorkBuddy/Codex identity and tool calls, code signing and owner-authorized release remain open.

### Exact packaged MCP-config-check candidate 9456464

The bounded-helper test and explicit allowlist receipt refinement were pushed as candidate 9456464bce18fcf711bdb851bea1ce1a7dddb43b. The exact source produced a fresh D-drive Windows x64 Setup and Portable; the exact Setup passed the isolated NSIS install/project creation/restart restoration/packaged read-only MCP/uninstall/sentinel-retention smoke.

- Setup: 125,845,967 bytes, SHA-256 ee0c16f13b51dbe50a0e0c98088150413f5ede1419c837d81e095bfa3083e47c.
- Single-file Portable: 113,396,922 bytes, SHA-256 5b92aa77684e233fdf34c9a106090b73cc73ea754d3e1f1e03755989a801d00d.
- Helper tests pass 2/2, desktop package contracts 17/17, config-check UI privacy regression 1/1, typecheck and package:web build pass. The actual packaged helper + MCP server returned exposed/not-inspected/not-ready for an intentionally insecure config without disclosing the path/command/token sentinel. The positive ready-config response remains supported by synthetic renderer/allowlist tests only; invoking the native dialog on a real protected config has not been acceptance-tested.
- Both packages are unsigned and validated on this host. Real external-client config loading/identity, clean-machine startup, code signing and owner-authorized distribution remain open.
- The exact 9456464 single-file Portable executable separately passes the packaged UI and project create/restart smoke under the expected no-packaged-MCP boundary. This is same-host evidence; external browser/client identity, signing, clean-machine and formal release remain open.

### Current-source CLI-probe entry candidate 391da52 — 2026-12-21

The exact source was rebuilt into D:\ThreadPack-Windows-Candidate-20261221\release-391da52-probe-cli-entry. Setup is 125,856,962 bytes (SHA-256 384DEAD2DDAFB76D9462A41D2AACA757C5B38561A2605FEAF02B67BC386B9CF3); single-file Portable is 113,403,297 bytes (SHA-256 72F75A6D1691758E81FD074D86BD71A43DA70F5751A390E9DC4A5A53EAF28F5E). Both are unsigned local-host outputs.

- Exact Setup installs to an isolated D-drive directory, creates and restores the same project after restart, passes packaged MCP initialize/tools/list/project-context read, then silently uninstalls while retaining the user-data sentinel. Exact single-file Portable passes UI/project create/restart and its expected no-packaged-MCP boundary.
- The packaged CLI entry now routes only mcp-client probe to the read-only credential probe. Its exact packaged executable dispatches invalid probe options to the dedicated validator. A positive authenticated probe from that exact packaged CLI with a synthetic launcher fails before the first response; the MCP process closed before the response. Packaged positive authenticated continuation is therefore NOT VERIFIED. The synthetic entry test passes 7/7, including a separate Windows stdio fixture; this is not DPAPI or external-client acceptance.
- Authenticode, clean-machine installation, historical version upgrade and real WorkBuddy/Codex identity/continuation remain open.

### Packaged managed-probe routing candidate abb5ca0 — 2026-12-21

Candidate abb5ca0299893a6ad07a768ab3407516491643cc routes only mcp-client probe through the bundled MCP CLI entry; issue/list/rotate/revoke remain unavailable there and direct MCP server/check mode is preserved. The D-drive Setup and single-file Portable artifacts were rebuilt after this route change.

- Setup: 125,856,962 bytes; SHA-256 384DEAD2DDAFB76D9462A41D2AACA757C5B38561A2605FEAF02B67BC386B9CF3. The exact Setup installs to an isolated D-drive directory, creates and restores a project, passes packaged MCP initialize/tools/list/context read, silently uninstalls, and retains a user-data sentinel.
- Single-file Portable: 113,403,297 bytes; SHA-256 72F75A6D1691758E81FD074D86BD71A43DA70F5751A390E9DC4A5A53EAF28F5E. The exact Portable passes UI/project create/restart and expected no-packaged-MCP smoke. Both artifacts are unsigned local-host builds.
- Focused desktop packaged-entry test passes 7/7, including a synthetic Windows stdio probe, and desktop packaging contracts pass 18/18. The exact packaged Electron executable dispatches an invalid probe to TP-MCP-PROBE-ARGUMENTS. A separate positive authenticated probe attempt using a synthetic PowerShell launcher exits before its first response with TP-MCP-PROBE-PROTOCOL (the MCP process closed before the response); the exact packaged positive path is not verified. This error boundary is retained, not inferred to prove real-client failure or success.

### Current-source Windows Setup and Portable — candidate 918fbe0 — 2026-12-21

The exact candidate source `918fbe0d4ff8ff0dd4fca5a0765de5f3c35a9d0c` was packaged into `D:\ThreadPack-Windows-Candidate-20261221\release-918fbe0`; all build caches and temporary data stayed on D:.

- Setup: 125,858,029 bytes; SHA-256 `E302A02EC538C7A09E5B4D236F99F27E86C9294D5ABDF879A238865AB8D0483F`; Authenticode status `NotSigned`. Exact isolated NSIS install smoke passes UI launch, project create/restart restoration with the same project ID, packaged read-only MCP `initialize` / `tools/list` / project-context read, uninstall, and user-data sentinel retention.
- Single-file Portable: 113,429,958 bytes; SHA-256 `9588AD29DE815ED72E148C4FF267FEC430DFEDA4B2DDBA92E2E6346429345D34`; Authenticode status `NotSigned`. Exact artifact passes UI and project create/restart with the expected no-packaged-MCP boundary.
- Web/CLI portable directory: `D:\ThreadPack-Windows-Candidate-20261221\release-918fbe0\ThreadPack-Portable-Bundle` includes the pinned Node.js `v24.14.1` runtime (SHA-256 `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f`); all 18 manifest payloads match. Its ZIP is 34,723,441 bytes (SHA-256 `6510E9CDE9CA045EBD216621C6C25D22F55FD73BC516CCD40C678F7A42EA54D1`); all 19 checksum rows, manifest records, and 20 archive files verify. The bundled CLI entry reports version `1.7.1`.
- This is current-host package evidence, not clean-machine or version-to-version upgrade acceptance. The D-drive ancestor ACL policy still prevents the local protected DPAPI fixture; a packaged positive authenticated probe, real WorkBuddy/Codex identity/config consumption, signing, and owner-authorized distribution remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and directory bundle — candidate e9d28f6 — 2026-12-21

The exact source `e9d28f6f891d366374d9435ce810b919b2a2d379` was packaged into `D:\ThreadPack-Windows-Candidate-20261221\release-e9d28f6`; build caches, temporary data and outputs stayed on D:. The packaged CLI/desktop resources include the bounded `TP-MCP-PROBE-REGISTRY` safe diagnostic.

- Setup: 125,858,507 bytes; SHA-256 `13F0B80FA714D2E34D1362517925FA3E89296C1848C13F3B30B55F1DDF218941`; Authenticode `NotSigned`. Exact isolated NSIS smoke passes UI launch, project create/restart restoration, packaged read-only MCP initialize/tools/list/context read, uninstall and user-data sentinel retention.
- Single-file Portable: 113,432,434 bytes; SHA-256 `97210F0DD17C4447C8D27E00471C763274F8A5D6F47C3E984EEA288892F5E9F3`; Authenticode `NotSigned`. Exact artifact passes UI and project create/restart with its expected no-packaged-MCP boundary.
- Web/CLI directory bundle includes pinned Node.js `v24.14.1` (`node.exe` SHA-256 `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f`). All 18 manifest payloads match; its ZIP is 34,723,849 bytes (SHA-256 `6C2849F4D6C8A549D7497B74E1646C0C4BB2F0874E6656AE511F3F2D1E44C07C`), with 20 entries and all 19 checksum rows verified; the bundled CLI reports `1.7.1`.
- This is same-host packaging evidence only. The local protected-DPAPI fixture is rejected by the D-drive ancestor ACL policy; positive packaged authentication, real WorkBuddy/Codex identity and continuation, clean-machine/upgrade acceptance, signing, and owner-authorized distribution remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and directory bundle — candidate 01285e4 — 2026-12-22

Current-source x64 Electron 45.6.1 artifacts were rebuilt from candidate 01285e4 into the fresh relative output directory release/windows-delivery-check-d5f8ce8b; the older release/windows-installer artifacts were not overwritten. Electron Builder reports no signing certificate, so the executables are unsigned.

- NSIS Setup: 125,861,122 bytes; SHA-256 71AFB46870216E231B42F9DA2645A2078B66223BD535886C96A52BF52E858322. The exact artifact passes isolated D-drive installation, two UI launches with project ID restored, packaged read-only MCP initialize/tools-list/context read and synthetic task-context read (same sourceVersion, unfinished task, read-only/claim-required boundary), silent uninstall, and byte-identical user-data sentinel retention.
- Single-file Portable: 113,436,771 bytes; SHA-256 21D613F5C34F7F957371D5C1314ACC98C0FD5B4E623DADB543C9D2DABD93C6D7. The exact artifact passes UI/project create-and-restart and its expected no-packaged-MCP boundary.
- Directory Portable Bundle: release/windows-delivery-check-d5f8ce8b/ThreadPack-Portable-Bundle, built from the same win-unpacked payload. Its exact portable-profile smoke passes UI/project create-and-restart under the adjacent data directory, packaged MCP read-only initialize/tools-list/context read and synthetic task-context read, and smoke-owned profile cleanup. The ZIP is 164,890,239 bytes; SHA-256 D4ACF64D0D711C9C80A751D6FE1C84C26BBD6E2970216951CF28DA76BB21C3E3. All 82/82 SHA256SUMS payload entries match extracted ZIP content.
- Build evidence: Web production build, desktop payload build, Setup and Portable packaging completed from the candidate source. This is same-host local acceptance only; Authenticode signing, clean-machine installation, version-to-version upgrade, hosted Windows ACL runtime, packaged authenticated DPAPI positive probe and real WorkBuddy/Codex identity/configuration/task continuation remain NOT VERIFIED. No formal release or main merge is authorized by this report.

### Web/CLI Portable Bundle with task continuation probe — source 9f19977 — 2026-12-22

The Web/CLI package was rebuilt from the current candidate source into the separate D-drive directory D:/ThreadPack-Windows-Candidate-20261222/webcli-d5f8ce8/ThreadPack-portable-v1.7.1-task-context, with its archive alongside it. The bundled Windows x64 Node.js runtime is v24.14.1; its SHA-256 is 58E74BF02FC5BBACC41DCB8BEF089961CD5BDDD37830B87784E4FC624D145D1F.

- ZIP: 34,727,005 bytes; SHA-256 C1D9E96DF2D42FEEC0043FCF282DD68939F138EE8199A5013AE826CA1EFB8DCF. Manifest SHA-256: 44AA5F11640FCD8E2F986FC41BBDD71E82DBE200FEFCABDAAF7E48B6ED4CAD4A. All manifest-listed directory payload hashes and every ZIP member verify (20/20 files including generated manifest/checksum records).
- Packaged CLI reports version 1.7.1. Its MCP --check on a disposable synthetic backup returns ready and lists the read-only task-context tool; probe help exposes --expected-task-id. The packaged desktop launcher -Check reports mode=app, browserDetected=true, isolatedProfileSupported=true, and the versioned Web entry without opening a browser.
- This verifies the CLI/Desktop launcher artifacts and local MCP diagnostics only. No browser window was opened; no real client consumed the configuration or called the tool. Signing, clean-machine install, Windows ACL-hosted positive DPAPI probe, WorkBuddy/Codex identity and cross-client continuation remain NOT VERIFIED.

### Web/CLI Portable runtime pin — candidate 2cfc61a — 2026-12-22

The Web/CLI portable packager now accepts only the pinned Windows x64 Node.js v24.14.1 binary with SHA-256 58E74BF02FC5BBACC41DCB8BEF089961CD5BDDD37830B87784E4FC624D145D1F. It hashes the runtime before executing it, rejects non-x64 packaging hosts, and records the runtime version/hash in PORTABLE-MANIFEST.json.

- Focused pin contract passes 1/1; the complete desktop packaging contract file passes 19/19.
- A one-byte-tampered 91,426,304-byte runtime (SHA-256 prefix 53C5F168F9D949CC) is rejected with exit code 1 before execution and produces neither output directory nor ZIP.
- A fresh package from the pinned runtime reports CLI version 1.7.1; all 18 manifest payloads and 19 checksum rows verify. Its ZIP has 20 entries, 34,727,028 bytes, and SHA-256 1705926876E5955795BECFAED78E3013E022A23E6DE7188E1D53BEE4A0F55C26; extracted ZIP payloads match the package directory. Manifest SHA-256 is 98F0ADD7C255E265E439F5788022C224693E89310A5477FD41A9AADB4595F48E.
- This is local same-host Web/CLI package integrity evidence only, not browser UI/project restart or external WorkBuddy/Codex acceptance. Authenticode, clean-machine install, hosted ACL runtime and real-client identity/continuation remain NOT VERIFIED.

### Current-source Web/CLI Portable with task-lease continuation metadata — candidate 2091a71 — 2026-12-22

Web and CLI were rebuilt from candidate 2091a71 and packaged with the pinned Node.js v24.14.1 win-x64 runtime into D:/ThreadPack-Windows-Candidate-20261222/webcli-2091a71-task-claim. The packaged CLI reports version 1.7.1. Its read-only MCP check against a disposable synthetic empty-project manifest returns ready and lists threadpack_project_task_context; the fixture backup SHA-256 is unchanged by the check.

- The portable manifest records the pinned runtime SHA-256 58E74BF02FC5BBACC41DCB8BEF089961CD5BDDD37830B87784E4FC624D145D1F. All 18 payload entries match. The 20-entry ZIP is 34,727,076 bytes; SHA-256 5C15DE191E2E061EFEF45858A04B04BE37CE5E82DED059940AEFEEF284B5C5CD. Manifest SHA-256: E463A8C200769D8C443016899F4276B9D91C7C1CE89169B4262419E849DD4C3E.
- This verifies packaged CLI startup, no-write MCP diagnosis and archive integrity on the current Windows host only. It does not open the Web UI, restore a real project, or verify WorkBuddy/Codex client identity, configuration consumption, claims or tool calls. Signing and clean-machine acceptance remain NOT VERIFIED.

### Current-source Web/CLI Portable with owned-task-claim probe — candidate 2925791 — 2026-12-22

The Web/CLI build was refreshed from candidate 2925791 into D:/ThreadPack-Windows-Candidate-20261222/webcli-2925791-claim-assertion with the pinned Node.js v24.14.1 win-x64 runtime. The packaged mcp-client probe help exposes --require-owned-task-claim. Packaged mcp --check on the disposable synthetic project returns ready and lists the read-only task-context tool.

- All 18 manifest payloads match and all 20 ZIP entries match the directory. ZIP: 34,727,528 bytes; SHA-256 346F53EE26EF7EE7172C3FEB078F33004CA91A346D0BFE4230791DB2BD3C4DB3. Manifest SHA-256: 081711677C1526B6839CB01556FF4E2302D55575627A86D3D14819E7B7080CFD.
- This is same-host package/CLI verification only. The claim-ownership requirement was tested at the pure probe contract level; a protected Windows authenticated end-to-end claim fixture remains blocked by local ancestor ACL policy. External WorkBuddy/Codex identity, config consumption and tool use, Web UI/project restart, signing and clean-machine acceptance remain NOT VERIFIED.

### Current-source Web/CLI Portable with owned-claim expiry guard — candidate 27d074d — 2026-12-22

The current Web/CLI bundle was rebuilt from candidate 27d074d with the pinned Node.js v24.14.1 win-x64 runtime into D:/ThreadPack-Windows-Candidate-20261222/webcli-27d074d-lease-guard. Its CLI reports 1.7.1; probe help includes --require-owned-task-claim. A disposable synthetic project MCP --check reports ready and does not change the input backup SHA-256.

- All 18 manifest payload entries match. ZIP has 20 entries and is 34,727,878 bytes; SHA-256 430FBB5F82BF7DC74AC66B28EC4D78EF2C3FC78CDFA4538AD10028CE1FC68B92. Manifest SHA-256 BC916A68CE497BED14553172244CC762FABF3DDCA72598D2648A6F22C699EDDD.
- This is same-host package and synthetic read-only MCP-check evidence. No positive protected DPAPI claim probe or real WorkBuddy/Codex task call was performed; those, code signing and clean-machine acceptance remain NOT VERIFIED.

### Current-source Electron Setup and Portable with desktop task-claim assertion — candidate 704fe25 — 2026-12-22

Unsigned x64 Electron 45.6.1 Setup and single-file Portable artifacts were built from candidate 704fe25 into D:/ThreadPack-Windows-Candidate-20261222/electron-704fe25-claim-ui. The packaged app.asar inspection confirms the new assertion is present in the renderer, preload, IPC security, main-process bridge and auth-probe helper.

- NSIS Setup: 125,862,178 bytes; SHA-256 009CF504E51E68676A61AD7706B88A379694BE055EA5650D86C1C0C441B3AC23. The exact installer passes isolated D-drive install, packaged UI launch, project creation and restart restoration, packaged read-only MCP initialize/tools/context/task read, silent uninstall, and byte-preserved user-data sentinel.
- Single-file Portable: 113,442,759 bytes; SHA-256 3FB8C5DA889E1E4C742B32960AB30BDF2DE1272AA2384B71C7C4D7990E757876. The exact executable passes packaged UI and project persistence/restart smoke with the expected no-packaged-MCP boundary.
- These are same-host package checks. The focused synthetic Chromium test verifies the new checkbox and forwarded assertion flag, but the protected authenticated claim probe still has no local positive end-to-end result because D-drive ancestor ACL policy rejects its fixture. The option is not exercised against a real WorkBuddy/Codex task; signing and clean-machine acceptance remain NOT VERIFIED.

### Synthetic 1.7.0 to current 1.7.1 Setup upgrade — candidate 704fe25 — 2026-12-22

The exact current 1.7.1 NSIS Setup above was tested over a separately built synthetic 1.7.0 Setup from fixed source commit 2313c447f885950ebb407c03c188edd382d2e540. The legacy source package version and lock metadata were pinned to 1.7.0; its Electron 45.6.1 x64 runtime used the already-installed same-version local distribution. This legacy installer is not a historical release binary.

- Synthetic legacy Setup: 125,835,632 bytes; SHA-256 04F7616C683C7284827E08F8777DB9F9221CAE2DDFCB52DF08B6F562A8CE90E3. Current Setup: 125,862,178 bytes; SHA-256 009CF504E51E68676A61AD7706B88A379694BE055EA5650D86C1C0C441B3AC23.
- The version-to-version smoke installs 1.7.0, creates a project, installs 1.7.1 over the same directory, verifies the same project ID restores, confirms the upgraded packaged desktop MCP setup is available, uninstalls the app, and verifies the user-data sentinel remains byte-identical. The exact run passes on this host.
- The upgrade smoke now reads the installed executable's Windows FileVersion before and after setup and refuses version-to-version evidence unless the initial and upgraded file versions differ and the upgraded version equals the current package version. The repeated exact run reports 1.7.0 -> 1.7.1; its focused packaging contract passes 1/1.
- This validates NSIS upgrade mechanics against a synthetic compatible prior build, not a clean-machine migration from an actual historic release or real client connection. Signing, real WorkBuddy/Codex identity and external task claims remain NOT VERIFIED.

### Current-source Electron Setup and Portable with expiry-race fix — candidate 4064a18 — 2026-12-22

Unsigned x64 Electron 45.6.1 Setup and single-file Portable were freshly rebuilt from candidate 4064a18 into D:/ThreadPack-Windows-Candidate-20261222/electron-4064a18-lifecycle. The exact packaged app.asar has SHA-256 38938A82C9E8061380CC56A2CFDC5B72B0D723CFEF5ABBC8C977D45714CA7BDD; its compiled Web entry contains the expiry-confirmation abort path.

- Setup: 125,862,577 bytes; SHA-256 3BDA5E69520F2FA38A36663E0C0CE83180D73188651130871E01CC5794878F91. Exact isolated install/launch, project create and same-ID restart restoration, packaged read-only MCP initialize/tools/context/task read, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,434,330 bytes; SHA-256 3697A27ED25DA5546F63351E531C213CC3CFC82F01E24B62A968B27F04698DED. Exact UI/project restart smoke passes with the expected no-packaged-MCP boundary.
- These are unsigned same-host artifact smokes. The Stage 2 signature-delay expiration regression is synthetic Chromium evidence; no external client consumed the confirmed project or exercised a real account. Clean-machine/signing and real WorkBuddy/Codex acceptance remain NOT VERIFIED.

### Current-source Electron Setup and Portable with immediate expiry-refresh feedback — candidate 0160ca3 — 2026-12-22

Unsigned x64 Electron 45.6.1 Setup and Portable were rebuilt from candidate 0160ca3 into D:/ThreadPack-Windows-Candidate-20261222/electron-0160ca3-expiry-ui. The exact app.asar SHA-256 is 2D8A8AA24A70CA26488DF60FCD88E3A59B4DA313E57C196BCAEAE2B56786932B; its Web bundle contains the specific expired-confirmation rejection branch.

- Setup: 125,862,683 bytes; SHA-256 2968AAB0C44F158A5B1711F3C6A8D886F34AB901C5E7B8207D89A828A71C8A19. Exact isolated install, UI startup, project create/restart restoration, packaged read-only MCP initialize/tools/context/task read, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,435,718 bytes; SHA-256 E8C6F67BE951F7EA5FDEABEA57319B4714F97DA050A7A0A9987DA6AA8F043224. Exact UI/project restart smoke passes with expected no-packaged-MCP boundary.
- Both are unsigned same-host artifacts. The focused Chromium race test verifies immediate expired-state refresh and one signed expiration event; real WorkBuddy/Codex identity/claim use and clean-machine/signing acceptance remain NOT VERIFIED.

### Current-source Windows Setup, single-file Portable and directory Bundle — candidate 17b8730 — 2026-12-22

Unsigned x64 Electron 45.6.1 artifacts were rebuilt from candidate 17b8730 into D:/ThreadPack-Windows-Candidate-20261222/release-17b8730 after fixing the authenticated Windows launcher to remove the public mcp wrapper token before invoking the bundled mcp-server-cli.mjs entry.

- Setup: 125,862,741 bytes; SHA-256 C8097B0F6817315CE064DB3DCD6413D865F9B0AA7FE10B9B09B250577BA58C75. Isolated D-drive NSIS install, Electron startup, project create/restart, packaged MCP initialize/tools/context/task read, silent uninstall and byte-preserved user-data sentinel all pass.
- Single-file Portable: 113,445,105 bytes; SHA-256 DAA7A6AFC035209D4D60FA19B6E492B2E87C24A73D3EB793328773D6307C4094. Exact desktop/smoke-installed.cjs --expect-no-mcp passes UI startup, project create/restart persistence, and confirms the single-file wrapper does not expose packaged MCP; this is the intentional no-MCP boundary for that artifact.
- Directory Portable Bundle: D:/ThreadPack-Windows-Candidate-20261222/release-17b8730/ThreadPack-Portable-Bundle; its manifest contains 81 payload hashes and all 81 verify. Portable-profile smoke passes UI startup, beside-bundle data persistence, restart restoration, packaged MCP read and task-context read; the smoke-owned profile data and INCOMPLETE marker are cleaned after success.
- Portable Bundle ZIP: D:/ThreadPack-Windows-Candidate-20261222/release-17b8730/ThreadPack-Portable-Bundle.zip, 169,115,321 bytes; SHA-256 8A5554723100DD180EE3B0D6358D12D38C77D6AD5228FAC21AC32D98F89A4E2E. Extracted ZIP verification rechecked all 81 manifest payload hashes with zero failures.
- The focused Windows PowerShell stdio and protected synthetic DPAPI launcher probes pass 2/2. This proves the local packaged launcher boundary, not real WorkBuddy/Codex account identity, client configuration consumption, external task execution, hosted Windows ACL behavior, signing or clean-machine acceptance; those remain NOT VERIFIED.

### Current-source rebuild with continuation fingerprints — candidate 5b547c0 — 2026-12-23

The MCP task-context continuation packet now exposes validated message, revision and quote fingerprints without exposing the saved message body. The current Web/Desktop/Windows artifacts were rebuilt into D:/ThreadPack-Windows-Candidate-20261222/release-5b547c0.

- Setup: SHA-256 86FA4185C00CC5E5F2AAC7E360E962E5FC08FC2C8C91470ABCCFC7F43CC5501F; single-file Portable: SHA-256 C754DAF2AA03F484997990A20FEF4BFDE9940FF3F0885E3EE8A343B942D0FCC4. Both are unsigned and newly generated. The exact Setup install/launch/restart/MCP/uninstall smoke passes; the exact single-file Portable UI/project-restart smoke passes with its intentional no-MCP boundary.
- The new win-unpacked Electron host and matching directory Bundle smoke pass project create/restart, packaged MCP read and task-context read. The matching directory Bundle contains 81 verified payload hashes; its ZIP SHA-256 is 88F166C5D754AA1B0B05E1AFE46CF2383644CBCDBE092D4135932017509B68BA.
- The focused task-context regression and TypeScript check pass. Real external-client consumption, signing, clean-machine installation, hosted Windows ACL and cross-client identity/task execution remain NOT VERIFIED.

### Current-source managed-probe task fingerprint receipt — candidate 898069f — 2026-12-23

The managed Windows probe now carries a task-anchor fingerprint tuple through the strict desktop receipt, and the setup guide shows a short message-fingerprint prefix only when a validated anchor exists. Artifacts were rebuilt from candidate 898069f into D:/ThreadPack-Windows-Candidate-20261222/release-managed-fingerprint.

- Setup: 125,863,411 bytes; SHA-256 4F03F142D45AB32221EEE51B5658FC1C9953AA6565C3BE503AC827FB08CDF409. Exact isolated install/start/restart, packaged MCP read, uninstall and user-data sentinel smoke passes.
- Single-file Portable: 113,431,395 bytes; SHA-256 EB479BFD425BE7164CF4F71A48D0FF602A6003EB1C336727269E26BAC2799F07. Exact UI/project restart smoke passes with the expected no-packaged-MCP boundary.
- Directory Portable Bundle smoke passes beside-bundle project persistence/restart and packaged MCP/task-context reads. Its ZIP is 169,115,838 bytes; SHA-256 AE7AA4EB2F9F5C20C035DDE64CA261BEB7B2AEDC7848C591FAA2222BA27A257A; extracted manifest verification passes **81/81** payload hashes.
- These are local same-host synthetic checks. The UI exposes no task body or full fingerprint; external client identity/configuration use, real cross-client execution, hosted Windows ACL, code signing and clean-machine acceptance remain NOT VERIFIED.

### Localized managed task-fingerprint status — candidate 403f20f — 2026-12-23

The selected task's validated message fingerprint prefix is now labeled in all five UI languages. Current-source Windows artifacts were rebuilt into D:/ThreadPack-Windows-Candidate-20261222/release-403f20f.

- Setup: 125,863,392 bytes; SHA-256 F453E2CDA72C436835A0CE006F7B4634F2C793ECC559B40696DFD611D2C92B4B. Exact isolated install/start/restart/MCP read/uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,439,735 bytes; SHA-256 E03991F84571588BFD7F386CF1E4AE762DFB5706648AA430FDC6D8E2139ED1A6. Exact UI/project restart smoke passes with its expected no-MCP boundary.
- Directory Bundle smoke passes beside-bundle project persistence/restart and packaged MCP/task-context read. Its ZIP is 169,115,979 bytes; SHA-256 F0CCA388539325A19036B2247C2B731C6B9CD01F7F6EC09D7753648AFC11F9E5; extracted verification passes all 81 payload hashes.
- TypeScript/Web build, desktop auth helper **6/6**, focused CLI continuation tests **4/4** plus one Windows ACL-guarded skip, and Chromium task-guide regression **1/1** pass. This does not verify real external-client identity/config consumption or hosted Windows ACL, signing or clean-machine acceptance.

### Explain a missing task anchor — candidate 9797f86 — 2026-12-23

When the selected unfinished task is available but has no bound saved-message anchor, the managed-probe status now says so in English, Simplified Chinese, Japanese, French and Spanish. The task remains available; no fingerprint is invented. With an anchor, the status keeps showing only its labeled 12-character message-fingerprint prefix.

- The focused Chromium regression passes **1/1** across both states: bound anchor with labeled prefix, then available task with no bound anchor. It confirms task text and the full hash remain hidden. Web/TypeScript build and desktop auth helper tests pass.
- Setup: SHA-256 13F6C3E279B6E8FDBB77E521D36D1844F62926397091FDEC9C2085108DA88ACB; exact isolated install/start/restart/MCP read/uninstall and data-sentinel retention pass. Single-file Portable: SHA-256 7D0029EBF3A0A13C17ACF1FE2334FE1D2CB8E912CDCE808A6BAD1654D0E97CBF; exact UI/project-restart/no-MCP smoke passes.
- Directory Bundle passes portable-profile restart and MCP/task-context read. Its 169,116,025-byte ZIP SHA-256 is F7DA45D109C0FC071826863791F1A8BA53F58BBDA106227D0B0915D3F5A7E4DA; extracted manifest checks pass **81/81**.
- Packages remain unsigned same-host artifacts. Real WorkBuddy/Codex identity and receipt consumption, hosted Windows ACL, clean-machine install and authorized release remain NOT VERIFIED.

### Persist task-anchor comparison cursors across reloads — candidate 54c026b — 2026-12-23

The setup guide stores only the validated message/revision/quote fingerprint tuple—or an explicit no-anchor marker—in browser-local storage keyed by project, configured client and selected task. Managed-probe status labels the local cursor as first observation, same as the prior probe, or changed, including across a full page reload. This state is editable local cache data and conveys no identity or trust.

- Setup: 125,862,815 bytes; SHA-256 53A973E6AC6A1CA1D377CF9820FA852FE3717344DF986C2B27B88E9529E27BA3. Exact isolated install/start/restart/MCP read/uninstall and data-sentinel retention pass.
- Single-file Portable: 113,429,964 bytes; SHA-256 332D107040FCA9578C511225AC08CDE9937381D214E09EBFEA518332760F4F29. Exact UI/project restart smoke passes with the no-MCP boundary.
- Directory Bundle smoke passes profile restart and packaged MCP/task-context reads. ZIP: 169,116,575 bytes; SHA-256 C2E4BE7C7882886839FF4F07F96DA4D5C9B3ECC132177DFF1ECB6BA307816E9E; extracted verification passes all **81/81** payload hashes.
- The focused Chromium regression passes **1/1** through first observation, matching tuple, removed anchor, page reload and restored anchor; no full fingerprint or task body appears in UI. Build and TypeScript pass. External client cursor consumption and identity remain NOT VERIFIED.

### Current-source Windows Setup, Portable and Bundle — candidate 929e361 — 2026-12-23

The exact current source at candidate 929e361 was rebuilt into D:/ThreadPack-Windows-Candidate-20261222/release-929e361. The two installer artifacts are unsigned x64 Electron 45.6.1 packages; the directory Bundle and ZIP were prepared from the same unpacked output under the ignored release/candidate-929e361 staging directory.

- Setup: 125,864,139 bytes; SHA-256 613C264146382000C341315EEFF57077723FE008828C1640199A4E93116A0FCD. Isolated D-drive NSIS install, launch, project create, same-project restart, packaged MCP initialize/tools/context/task read, silent uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,448,302 bytes; SHA-256 D9BF24661219DD6761FF26B527A563F65D9004EEB5A6373A04FF3B8C05567894. UI and project create/restart pass with the intentional no-packaged-MCP boundary.
- Directory Portable Bundle: release/candidate-929e361/ThreadPack-Portable-Bundle. Portable-profile UI/project restart, packaged MCP context/task read and local probe pass. Its SHA256Sums manifest contains 81 payload hashes; all 81 verify.
- Portable Bundle ZIP: 164,889,307 bytes; SHA-256 C0F9676376EF44508F86E81AFCB380855B47848CD6098371A2A8122196E04C5D. The archive was produced and verified by the bundle archiver after manifest generation.

These are same-host local candidate checks. The packages are unsigned; clean-machine installation, historical-release upgrade, hosted Windows ACL execution, real WorkBuddy/Codex identity/configuration consumption and external task execution remain NOT VERIFIED.

### Current-source Windows Setup, Portable and Bundle with connection-log observation — candidate 6e658fb — 2026-12-23

The exact source candidate 6e658fb, including the desktop metadata-only MCP connection-log observation flow, was rebuilt into D:/ThreadPack-Windows-Candidate-20261222/release-6e658fb.

- Setup: 125,865,799 bytes; SHA-256 C39E5B72060964D8404998F8ADAD5F6A089ACA3C463690B26AFF07216D05C79D. Isolated install/start/project restart, packaged MCP context/task read, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,441,793 bytes; SHA-256 A975DD105EBD119B2BE580D46D3D14EF66AEC2D7890997EF0A4E98CA7EFDDA66. UI/project persistence passes with the intentional no-packaged-MCP boundary.
- Directory Portable Bundle: release/candidate-6e658fb/ThreadPack-Portable-Bundle. Portable-profile UI/project restart and packaged MCP/task read pass. All 81 payload manifest hashes verify; smoke data is absent afterward.
- Portable Bundle ZIP: 164,891,247 bytes; SHA-256 F31A592AA02B4396456E550993C8BBAFEE1E6146328577EAB3A002971459C284.

These are unsigned same-host artifacts. The connection-log UI reads existing metadata; the package smoke does not connect WorkBuddy/Codex or establish live external identity. Clean-machine, historical upgrade, hosted ACL, signing, real external-client use and authorized release remain NOT VERIFIED.

### Current-source Windows Setup, Portable and Bundle with manual config path — candidate 0b328ed — 2026-12-23

The exact source candidate 0b328ed, including the manual desktop client-config path input and validated IPC fallback, was rebuilt into D:/ThreadPack-Windows-Candidate-20261222/release-0b328ed.

- Setup: 125,864,570 bytes; SHA-256 05388C44ACA44A2C1FA1B8B8615DEF4830151DED4A4381C7E8AB0DE2B2BF0376. Isolated D-drive install/start/project restart, packaged MCP context/task read, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,415,712 bytes; SHA-256 44CDDABA6BACBB78CDF9985CD4B31EA5EA0F0A7C3B00F6241A5154A929C39AC3. UI/project persistence passes with its intentional no-packaged-MCP boundary.
- Directory Portable Bundle: release/candidate-0b328ed/ThreadPack-Portable-Bundle. Portable-profile UI/project restart, packaged MCP context/task read and local probe pass; its 81-entry SHA256Sums manifest has zero failures.
- Portable Bundle ZIP: 164,889,746 bytes; SHA-256 51220E5FFE85FF40B25F8F79BFAE5A292674DE4C5D797AF3E1E5756292092EE5. Smoke data was absent after the successful run.

These are unsigned same-host candidate artifacts. Clean-machine installation, historical upgrade, hosted Windows ACL, real WorkBuddy/Codex identity/configuration consumption, external tool execution and authorized release remain NOT VERIFIED.

### Preserved ignored staging directories — local status check

The two explicitly retained release staging directories were rechecked on 2026-12-23 and remain present, ignored by `.gitignore`, and unchanged; no cleanup or rebuild was performed. Their 78-file counts, total byte sizes, `ThreadPack.exe` hashes and `resources/app.asar` hashes below match the prior record. At this check the source HEAD was `74fa5cd`; the preserved staging copies are historical artifacts and do not contain the then-uncommitted desktop smoke or Stage 2 expiry/status changes.

- release/candidate-managed-fingerprint/win-unpacked: 416,192,316 file bytes; ThreadPack.exe 250,807,296 bytes, SHA-256 31580C728DA358DD84C459C165D3A133C2E2161CCB05EB88D6AF44E56274811C; resources/app.asar 40,732,568 bytes, SHA-256 36FDF01DE2C699217044C3FCBE40C1E414AD950962AD90FF76E015C29E6DFA1C.
- release/candidate-403f20f/win-unpacked: 416,192,662 file bytes; ThreadPack.exe 250,807,296 bytes, SHA-256 7E748574000B43D4C829192E94ACD8EA348FE8FE2789D4DA5BCCD68FFA17B2F6; resources/app.asar 40,732,914 bytes, SHA-256 5E53FEA3BF1086B301687DD41E4E110D69118F7F11DC482994D27ACE65242E35.

These are the original staged directories the user asked to preserve; no cleanup or rebuild was performed on them.

### Current-source Windows Setup and single-file Portable — candidate b12c18e — 2026-12-23

The exact application source candidate `b12c18e` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-b12c18e`; caches and smoke data stayed on D:.

- Setup: 125,866,445 bytes; SHA-256 `E70CEF9168E7E8D4CBF161D36D1ED4769A39C77025D28DCB7618994242E45E74`. The exact Setup passes isolated D-drive install, app startup and project restart, packaged read-only MCP context/task read, setup-guide connection-log observation through sanitized IPC, silent uninstall, and user-data sentinel retention. The log is generated by the synthetic local MCP probe and does not authenticate a real client.
- Single-file Portable: 113,428,478 bytes; SHA-256 `77A53F14AFA23F1160A3A4FC976E68A46378C7B2D4A8C24D46C42364F2EA3CD9`. Exact UI/project persistence passes with the intended no-packaged-MCP boundary.
- Directory Portable Bundle: `release/candidate-b12c18e/ThreadPack-Portable-Bundle`. Exact portable-profile UI/project restart and packaged MCP context/task read pass; the smoke-owned `data` folder and `INCOMPLETE` marker are absent afterward. All **81** payload hashes verify.
- Portable Bundle ZIP: 164,891,619 bytes; SHA-256 `95530F61F615682CB58746A438BA549BBA8643A4DC600E2FA4CFCF63C2EAE45D`. Archive verification matches all 81 manifest payload hashes.
- All three artifacts are unsigned same-host candidates. Signing, clean-machine verification and real WorkBuddy/Codex identity and task continuation remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate 733dd70 — 2026-12-23

The exact application source candidate `733dd707be353fdbec4f88fb07321ef1823f3e56` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-733dd70`; build caches, installer smokes and temporary profiles stayed on D:.

- Setup: 125,866,288 bytes; SHA-256 `C138D1C09A7D060BC9404A4A8697AEEB73D88DEC3BDCFA4C41ED9418500B26D0`. Exact isolated install, app startup/project restart, packaged read-only MCP context/task read, synthetic connection-log observation through sanitized IPC, silent uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,441,700 bytes; SHA-256 `A9C48448D20A2926E076104E77546D4444B4C51A0AD574B35C12C5A7A2F40119`. Exact UI/project restart passes with the expected no-packaged-MCP boundary.
- Directory Portable Bundle: `release/candidate-733dd70/ThreadPack-Portable-Bundle`; exact portable-profile UI/project restart and packaged MCP/task read pass. All **81** payload hashes verify; smoke-owned `data` and `INCOMPLETE` are absent after success.
- Portable Bundle ZIP: 164,891,748 bytes; SHA-256 `BA2DA39E2CBC39DF79BFD5B3825B45580773B119E4CA23C514A2810710464AF4`; archive verification matches all 81 manifest payload hashes.
- These are unsigned, same-host candidate artifacts. Clean-machine acceptance, signing, historical upgrade and real WorkBuddy/Codex identity/configuration consumption and task continuation remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate d4c8c67 — 2026-12-23

The exact source candidate `d4c8c67a260a79cb12c699b0bb9691b475e363ee` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-d4c8c67`; npm/Electron caches and all smoke roots were on D:.

- Setup: 125,866,418 bytes; SHA-256 `2B0828D6F49CE83B8CC0313A882819B474DFBE9FB681CC0E3C231C0181ADA290`. Exact D-drive NSIS install/start/project restart, packaged read-only MCP context/task read, synthetic connection-log observation via sanitized IPC, silent uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,416,915 bytes; SHA-256 `86BA73CC17CE4A56F0EFD96E537FA0D020493B0CBE40E9CF3EEF8E3A1F4F0F96`. Exact UI/project restart passes with the intentional no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-d4c8c67/ThreadPack-Portable-Bundle`. Exact portable-profile UI/project restart and packaged MCP context/task read pass. Its manifest contains **81** payload entries; smoke-owned `data` and `INCOMPLETE` are absent after success.
- Portable Bundle ZIP: 164,891,745 bytes; SHA-256 `36FE443397AFBAB0851D3B9A4A4CC69738B3E10EB293BE285160E55031F9E9FD`. The archive builder's verification passed against all **81** manifest payload hashes.
- These are unsigned same-host smokes; real external-client acceptance, signing and clean-machine installation remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate 27f8c46 — 2026-12-23

The exact source candidate `27f8c46c3728523113ab7ae7333977f0971e4919` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-27f8c46`; build caches and smoke roots stayed on D:. This version includes the evidence-relationship expiry transaction guard.

- Setup: 125,866,516 bytes; SHA-256 `72F7530B654F4144BDB9299E6CE2DE91BC785D66C673A98F17C9DAFD1321B3FC`. Exact isolated install/start/project restart, packaged read-only MCP context/task read, synthetic connection-log observation through sanitized IPC, silent uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,440,462 bytes; SHA-256 `A8ABE482C97D1267395F715C38B741F2EA9C048FA83B8070F2D38DC96E4E85A1`. Exact UI/project restart passes with its no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-27f8c46/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass; the manifest contains **81** payload hashes and smoke-owned `data`/`INCOMPLETE` are absent after success.
- Portable Bundle ZIP: 164,891,807 bytes; SHA-256 `A7FC214DB96369961185045F9B1AF8894F439A902AF23E7C0121B9DC1F748249`. Archive verification passes against all 81 manifest payloads.
- Artifacts are unsigned same-host candidates. Real WorkBuddy/Codex identity, configuration consumption, external task execution, clean-machine installation and signing remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate e8f57de — 2026-12-23

The exact source candidate `e8f57de0190b422a348ce0a84b45817bb3720786` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-e8f57de`. It includes the Stage 2 pair-comparison expiry guard; build caches and smoke roots stayed on D:.

- Setup: 125,866,514 bytes; SHA-256 `75A42FDA799C02BDDC4C706A0E7F02FB553979B93083B1F7F752AA76DC89B47A`. Exact isolated install/start/project restart, packaged read-only MCP context/task read, synthetic connection-log observation through sanitized IPC, silent uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,444,912 bytes; SHA-256 `8A66CC4C6381F413FD6F27B289A8C428D3FC0A90AE5B6318D67C75D9EB9BFC9F`. Exact UI/project restart passes with the intentional no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-e8f57de/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass; all **81** payload hashes verify, and the smoke-owned data directory/`INCOMPLETE` marker are absent afterward.
- Portable Bundle ZIP: 164,891,980 bytes; SHA-256 `159F60D064A70FBA6518805C08925C17804BBDD4BFA5809D9EEA90C4DDAEB098`. Archive verification passes against all 81 manifest entries.
- These remain unsigned same-host candidates. Real WorkBuddy/Codex identity, configuration consumption, external task execution, clean-machine acceptance and signing remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate 4067ed5 — 2026-12-24

The exact source candidate `4067ed5c85e47d66926c64f0712cc2a9cf525332` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-4067ed5`. It includes the Stage 2 transaction-boundary expiry check for new fact creation; build caches and smoke roots stayed on D:.

- Setup: 125,866,608 bytes; SHA-256 `D1B67EDA3EFCE1671BD4F7977A831CCD4404984441C9F47D2F7DBAD6276AB9AE`. Exact isolated install/start/project restart, packaged read-only MCP context/task read, synthetic connection-log observation through sanitized IPC, silent uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,442,932 bytes; SHA-256 `C5127F9094B283E148E13A05D771C957670B98BA66AC8E29AC38E9BFEB736FCB`. Exact UI/project restart passes with the intentional no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-4067ed5/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass; all **81** payload hashes verify; smoke-owned `data` and `INCOMPLETE` are absent after success.
- Portable Bundle ZIP: 164,892,042 bytes; SHA-256 `3BE223A23E91E467A0F48CB7D4832011A6A730A222768665D0B88E30A6F9E6AE`. Archive verification passes against all 81 manifest entries.
- These are unsigned same-host candidate checks. Clean-machine installation, Authenticode signing, real external-client identity/configuration consumption and task execution remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate d32194b — 2026-12-24

The exact source candidate `d32194b7f67cb0445a36bd8ecfc9a6adac2cc73a` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-d32194b`; this build adds a downloadable JSON/Codex TOML client-config artifact while keeping token inclusion opt-in.

- Setup: 125,866,658 bytes; SHA-256 `96463D5E78708670B54C22A94983874B19B1A0324F354ECCDFCC54C642845F01`. Exact isolated install/start/project restart, packaged read-only MCP context/task read, synthetic connection-log observation through sanitized IPC, silent uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,445,600 bytes; SHA-256 `D925704BEFAA5757F24C1335456FA371434DB8FE1980DF6D53EC339A15BE2F64`. Exact UI/project restart passes with the no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-d32194b/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass; **81/81** manifest hashes verify and smoke-owned data/`INCOMPLETE` are absent after success.
- Portable Bundle ZIP: 164,892,263 bytes; SHA-256 `2F2EDAAA899456503200DD1084D92FA330921BA6194FDBB3BE9609C9CB4D1F0E`. Archive verification passes against all 81 manifest entries.
- These remain unsigned same-host artifacts; clean-machine installation, signing and real WorkBuddy/Codex identity/configuration consumption/task execution remain **NOT VERIFIED**. The config download feature only produces a local file and does not install it into an external client.

### Current-source Windows Setup and single-file Portable — candidate 3037e50 — 2026-12-24

The exact pushed source candidate `3037e50d3f03d45f08c5362c464c872de0757225` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-3037e50`; build caches, installer profiles and smoke roots stayed on D:.

- Setup: 125,867,390 bytes; SHA-256 `0264BBFCCC93C96E96FB576311044A3D0380815FB0CED0045DC2AF5554F8835F`. The exact NSIS package installs and starts, creates and restores the same project across launches, reads the synthetic project/task snapshot through packaged read-only MCP, downloads a bounded regular Codex TOML file from the setup guide with no client-token variable, removes `ThreadPack.exe` on uninstall, and retains the user-data sentinel.
- Single-file Portable: 113,430,755 bytes; SHA-256 `C1A90E643086B0CB9377AEAA3BA29864E32D8CCAE5046B4CDB2D9E4D239F7F99`. Exact UI/project create-and-restart passes with the expected no-packaged-MCP boundary.
- An earlier `24c45ea` package's first Setup smoke failed because its renderer-side smoke script referenced Node `process`; that package is excluded from passing evidence and was left untouched. The fix is included in `3037e50` and the exact rebuilt Setup smoke passes.
- No directory Bundle or ZIP was produced for this exact source yet. These are unsigned same-host results; signing, clean-machine installation, historical upgrade and real WorkBuddy/Codex identity/configuration consumption/task execution remain **NOT VERIFIED**.

### Recheck preserved ignored staging directories — 2026-12-24

Both specifically retained ignored staging directories remain present and unchanged; no cleanup or rebuild touched them. Each contains 78 files.

- `release/candidate-managed-fingerprint/win-unpacked`: 416,192,316 total file bytes; `ThreadPack.exe` SHA-256 `31580C728DA358DD84C459C165D3A133C2E2161CCB05EB88D6AF44E56274811C`; `resources/app.asar` SHA-256 `36FDF01DE2C699217044C3FCBE40C1E414AD950962AD90FF76E015C29E6DFA1C`.
- `release/candidate-403f20f/win-unpacked`: 416,192,662 total file bytes; `ThreadPack.exe` SHA-256 `7E748574000B43D4C829192E94ACD8EA348FE8FE2789D4DA5BCCD68FFA17B2F6`; `resources/app.asar` SHA-256 `5E53FEA3BF1086B301687DD41E4E110D69118F7F11DC482994D27ACE65242E35`.

### Current-source Windows Setup and single-file Portable — candidate 42203d7 — 2026-12-24

The exact pushed source candidate `42203d72d6940000e3b7b88f5f33256eb6ad48c8` was rebuilt into `D:/ThreadPack-Windows-Candidate-20261222/release-42203d7`; Web/desktop build outputs, npm/Electron caches and smoke roots stayed on D:.

- Setup: 125,867,575 bytes; SHA-256 `372EE1584D42458EBAEFFC0254ECE416532E2BE0F543F2CC1A7168D17C10BF52`. Exact NSIS install/start/project restart, packaged read-only project/task MCP read, bounded token-free Codex TOML download from the packaged setup guide, uninstall removal of `ThreadPack.exe` and user-data sentinel retention pass.
- Single-file Portable: 113,432,910 bytes; SHA-256 `6708518463695A7CFF2739FF628BA753106879BCA088DDCD66CA88D03B4ADD3B`. Exact UI/project create-and-restart passes with its intentional no-packaged-MCP boundary.
- The D-drive `SHA256SUMS.txt` contains the matching Setup and Portable hashes. The directory Bundle is `release/candidate-42203d7/ThreadPack-Portable-Bundle`; its exact portable-profile UI/project restart and packaged MCP/task-read smoke passes, and its smoke-owned `data`/`INCOMPLETE` entries are absent afterward. Its 81 payload hashes pass; the matching ZIP is 164,897,462 bytes with SHA-256 `DBEFEB7CD39956B958E8FDCF162B983941A97B740D63AAA9F65AA8D92A3FF89F`. A separate read-only archive verification matches all **82** entries (81 payloads plus manifest).
- Artifacts are unsigned and same-host; signing, clean-machine, historical upgrade and real WorkBuddy/Codex identity/configuration consumption remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate d13e1fc — 2026-12-24

The exact pushed source candidate `d13e1fce8a6876b38fd4a19dbd3f1c7b11cf70e5` includes the Stage 2 partial-AI-extraction recovery and was built with all caches and smoke roots on D:.

- Setup: 125,867,772 bytes; SHA-256 `276D0E03FD7F8B01DF1E2A9A9A9B91C3F81470525487238904091369925CDA78`. Exact NSIS install/start/project restart, packaged read-only project/task MCP read, bounded token-free Codex TOML download, uninstall removal of `ThreadPack.exe` and user-data sentinel retention pass.
- Single-file Portable: 113,437,592 bytes; SHA-256 `7D02D6F9D8D60CA06CEF01B6E8960D1A352C88E4BEFFEC599A144C4936E60987`. Exact UI/project create-and-restart passes with the expected no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-d13e1fc/ThreadPack-Portable-Bundle`. Exact portable-profile UI/project restart and packaged MCP/task read pass; smoke-owned `data` and `INCOMPLETE` are absent afterward. **81/81** payload hashes pass.
- Portable Bundle ZIP: 164,897,735 bytes; SHA-256 `B20ED90F8BB4515C66B21F5B3BE69927FD12AB0C275C20B2C4D0B7B9522C5FE9`. Independent read-only verification matches all **82** entries (81 payloads plus manifest). Artifacts are unsigned, same-host candidates; clean-machine, signing and real WorkBuddy/Codex identity/configuration consumption remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate 02b93bc — 2026-12-24

The exact pushed source candidate `02b93bccf61fa2322a17929287df66a5f8692c0a` includes the Stage 2 cross-tab session-revision evidence-freshness fix. Build outputs, caches and smoke roots stayed on D:.

- Setup: 125,868,091 bytes; SHA-256 `E3C66F1E5C8B32290DC6D7EAAC718692D92818C0EEDC20A6E4CBD9BAE66FE088`. Exact NSIS install/start/project restart, packaged read-only project/task MCP read, bounded token-free Codex TOML download, app-file uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,440,704 bytes; SHA-256 `8554DB5C11B6587548A43C56F5659BD1E999FA74734067DAA386312BC6AE08A9`. Exact UI/project restart passes with its no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-02b93bc/ThreadPack-Portable-Bundle`. Exact portable-profile UI/project restart and packaged MCP/task read pass; the smoke-owned `data` directory and `INCOMPLETE` marker are absent afterward. All **81/81** payload hashes pass.
- Portable Bundle ZIP: 164,897,932 bytes; SHA-256 `9A297B8BCB69EE4EA171A4DFC442E0F1732DD13BC954A2FAF177002358CE6DF0`. Independent verification matches all **82** ZIP entries (81 payloads plus manifest). All packages are unsigned same-host artifacts; real-client identity/configuration use, clean-machine install and signing remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate 08cee57 — 2026-12-24

The exact pushed source candidate `08cee57bde40b1b32a5e074e9fb25a9662685229` includes the Stage 2 stale-confirmed-evidence exclusion from AI extraction context. Build outputs, caches and smoke roots stayed on D:.

- Setup: 125,868,087 bytes; SHA-256 `FB5673A4746B6E191FD0658BDCC04B5E94F9BCEC040727346EB75C5443778683`. Exact NSIS install/start/project restart, packaged read-only project/task MCP read, bounded token-free Codex TOML download, app-file uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,439,647 bytes; SHA-256 `4167AEAF0D1CA9ADF590DA4BFBCEB0FB3556EEC832A71F895B6E121DAD8E1174`. Exact UI/project restart passes with the no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-08cee57/ThreadPack-Portable-Bundle`. Exact portable-profile UI/project restart and packaged MCP/task read pass; smoke-owned `data`/`INCOMPLETE` entries are absent after success. **81/81** payload hashes verify.
- Portable Bundle ZIP: 164,897,968 bytes; SHA-256 `BF8A9AB8531A1258A417424336041A34548CB81303D62EF81C6FAB046ECBA0DE`. Independent verification matches all **82** entries (81 payloads plus manifest). Packages remain unsigned same-host candidates; clean-machine, signing and real external-client identity/configuration use remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle — candidate 388a903 — 2026-12-24

The exact pushed source candidate `388a903c4f91471dd3266434be1109f62b93b8e7` adds the explicit stale-user-evidence refresh-to-review flow and loads the latest saved revision before the user edits the citation.

- Setup: 125,868,273 bytes; SHA-256 `F4C05BB148527BCB30DCFB5973DD2B848B45525D243512926F435DCFFCE62D85`. Exact NSIS install/start/project restart, packaged read-only project/task MCP read, bounded token-free Codex TOML download, app-file uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,436,134 bytes; SHA-256 `7685678006B062F4D0CBCB71D764C31E150252FAC0EF0C110E5A80ED4B20307A`. Exact UI/project restart passes with its intentional no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-388a903/ThreadPack-Portable-Bundle`. Exact portable-profile UI/project restart and packaged MCP/task read pass; smoke-owned data and INCOMPLETE are absent afterward. All **81/81** payload hashes verify.
- Portable Bundle ZIP: 164,898,149 bytes; SHA-256 `342EC6E3C2921A3BD0F68A637213EF047E6C98BDD151F1530978CDACEF7C6406`; independent verification matches all **82** entries. Packages are unsigned same-host candidates; real external clients, clean-machine and signing remain **NOT VERIFIED**.

### Current-source Windows Setup and single-file Portable — candidate 6c8c293 — 2026-12-24

The exact pushed source candidate `6c8c293664aaeac697b3f711d95b3f82b40dd0ab` was built with Web and desktop builds passing. Build outputs, npm/Electron caches and smoke roots stayed on D:.

- Setup: 125,868,695 bytes; SHA-256 `E0F8803233CE1A2EA57D0A5EC28A864590C1A8FC3A9DF104319C7EE4217E0B73`. Isolated NSIS install, app launch/project creation and restart restore pass. The packaged read-only MCP probe passes initialize, tool discovery, project-context read and same-snapshot task-continuation read; the guide downloads a bounded token-free Codex TOML configuration. Uninstall removes `ThreadPack.exe` and retains the user-data sentinel.
- Single-file Portable: 113,443,747 bytes; SHA-256 `A5450BCCA23353430C8ABA1761328A5DAFC5190EF905DCE8B4157D02E90B4A4D`. Exact UI/project persistence smoke passes with the expected no-packaged-MCP boundary.
- This candidate does not include a directory Bundle/ZIP. Both executables are unsigned same-host artifacts; clean-machine install, signing, historical-version upgrade and real WorkBuddy/Codex identity/configuration consumption remain **NOT VERIFIED**.

### Current-source Windows Setup and single-file Portable — candidate 9e52d6b — 2026-12-24

The exact pushed source candidate `9e52d6b84e0fdc573fa194720b6a7af60bbfb3e2` includes the Stage 2 multi-session extraction recovery. Web/desktop build and package generation pass with all caches and smoke roots on D:.

- Setup: 125,869,044 bytes; SHA-256 `1C0BEFBBA144752C6EFB79C6EB6D65273304054C6789F2178BB5C6AB6F0C2318`. Isolated NSIS install, UI/project create-and-restart, packaged read-only MCP initialize/tool discovery/project-context/task-context read, bounded token-free Codex TOML download, app-file uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,445,628 bytes; SHA-256 `5DF8160F1DE420E8DF37D15343EBBF36ADFCD3D1B4D43D8E1DAC81868B7D5B99`. Exact UI/project persistence smoke passes with the expected no-packaged-MCP boundary.
- No matching directory Bundle/ZIP was built. Artifacts are unsigned and same-host; clean-machine install, historical-version upgrade, signing and real WorkBuddy/Codex identity/configuration consumption remain **NOT VERIFIED**.

### Current-source Windows Setup and single-file Portable — candidate f4c4940 — 2026-12-24

The build started from candidate commit `f4c4940b87151ce0f695b4cae8b828cca811516c` while the Stage 2 invalid-binding context-warning changes in `src/projects/memory-context.ts` were still uncommitted. Therefore these smoke results cover that combined local source tree and are **not** artifacts of the pushed commit alone. Build outputs, caches and isolated smoke roots stayed on D:.

- Setup: 125,869,051 bytes; SHA-256 `0FA4351185B4E114FD8AB655AD04E0F301425051A148D1BD9576B241FAE87EF1`. Isolated NSIS install, UI/project creation and restart, packaged read-only MCP initialize/tool discovery/project-context/task-continuation read, bounded token-free Codex configuration download, app-file uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,438,500 bytes; SHA-256 `C108BF9C4160F64EBE952A9A1EBCA1E8CBC8757840B2DB7DF7186FEE790ED38A`. Exact UI/project persistence smoke passes with the expected no-packaged-MCP boundary.
- No matching directory Bundle/ZIP was built for this source. These are unsigned same-host artifacts; clean-machine install, historical-version upgrade, signing and real WorkBuddy/Codex identity/configuration consumption remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle/ZIP — candidate 5f30169 — 2026-12-24

These artifacts were produced from worktree code that was subsequently committed as `5f301697e410f8edfe72c4b83bf0a7bd067a32e3`; the app-source change in the build was the same, while documentation was committed afterward. The unsigned artifacts are same-host evidence only.

- Setup: 125,869,051 bytes; SHA-256 `0FA4351185B4E114FD8AB655AD04E0F301425051A148D1BD9576B241FAE87EF1`. Isolated install, project create/restart, packaged read-only MCP initialize/tools/list/context/task-continuation read, bounded token-free Codex config download, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,438,500 bytes; SHA-256 `C108BF9C4160F64EBE952A9A1EBCA1E8CBC8757840B2DB7DF7186FEE790ED38A`. UI/project persistence passes with the expected no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-5f30169/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass; `SHA256SUMS.txt` verifies **81/81** payloads, and the smoke leaves no `data` directory or `INCOMPLETE` marker.
- Portable Bundle ZIP: 164,894,859 bytes; SHA-256 `AF7C9B1621C91FA7174EFF1FC9FE08EEDBC1591A241F95F8466793143B216B21`. The archive verifier reports success for the ZIP and its **82** entries (81 payloads plus manifest).
- Clean-machine installation, Authenticode signing, historical-version upgrade and real WorkBuddy/Codex identity/configuration consumption remain **NOT VERIFIED**.

### Current-source Windows Setup, Portable and Bundle/ZIP — candidate 58bb165 — 2026-12-24

Built from clean, pushed source commit `58bb165fa3277867973576d5a6dd59e1b8ff9c49`. Web and desktop builds plus Windows NSIS/Portable packaging pass; output, caches and isolated smoke roots stayed on D:.

- Setup: 125,869,204 bytes; SHA-256 `AC5E203983967328F2CCE1BA3D239231E715660B79826F7DFE2CCC4A80D7D3B6`. Isolated install, UI/project creation and restart, packaged MCP initialize/tools/list/project-context/task-continuation read, bounded token-free Codex config download, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,429,760 bytes; SHA-256 `5AA0306F616D96A1F7257A99F22C05A19D529670B243AF44C4CA15BBDC8D5EC3`. UI/project persistence passes with its expected no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-58bb165/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass. `SHA256SUMS.txt` verifies **81/81** payloads; no `data` or `INCOMPLETE` marker remains after smoke.
- Portable Bundle ZIP: 164,895,025 bytes; SHA-256 `30415DC5AA262F17D1E3925C27A98BEBB19CC355C56ABFD60EACAF125A8FAA08`. The archive verifier reports success for **82** ZIP entries (81 payloads plus manifest).
- These unsigned same-host checks do not verify clean-machine install, Authenticode signing, historical-version upgrade or real WorkBuddy/Codex identity/configuration consumption.

### Current-source Windows Setup, Portable and Bundle/ZIP — candidate 6478973 — 2026-12-24

Built from clean, pushed source commit `64789735513c60e85cd79ab073c0d7504f6dc849`, including invalid conversation-quote withholding in both context text and structured Context Pack output. Web/desktop build and Windows packaging pass; output, caches and isolated smoke roots stayed on D:.

- Setup: 125,869,595 bytes; SHA-256 `F034EE67B6EE7DEC8C4BAB97E378E14F0F19635800321285635441B72D3D5117`. Isolated install, UI/project creation and restart, packaged MCP initialize/tools/list/project-context/task-continuation read, bounded token-free Codex configuration download, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,419,025 bytes; SHA-256 `DD910F1B3D88F0AF6FD854DAD8CE628FC9AC8543ABACC267EFCFC09CF60A2CEC`. UI/project persistence passes with the expected no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-6478973/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass. `SHA256SUMS.txt` verifies **81/81** payloads; no `data` or `INCOMPLETE` marker remains after smoke.
- Portable Bundle ZIP: 164,895,395 bytes; SHA-256 `59A0A222C1A3EA5B530CE81CB7B48F808783C70FDE4E078996C1010308974795`. The archive verifier reports success for **82** entries (81 payloads plus manifest).
- These unsigned same-host checks do not verify clean-machine install, Authenticode signing, historical-version upgrade, hosted Windows ACL or real WorkBuddy/Codex identity/configuration consumption.

### Current-source Windows Setup, Portable and Bundle/ZIP — candidate c3f0d63 — 2026-12-24

Built from clean, pushed source commit `c3f0d63936c2200d0f68939d834c5fbcc4b10c0c`, including the Stage 2 invalid-conversation quote withholding. Web/desktop build and Windows packaging pass; output, caches and isolated smoke roots stayed on D:.

- Setup: 125,869,495 bytes; SHA-256 `838CA7C790BDD606A4180F5895B158847875280E04F773B9056B8A5927ECF2C0`. Isolated install, UI/project creation and restart, packaged MCP initialize/tools/list/project-context/task-continuation read, bounded token-free Codex config download, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,444,659 bytes; SHA-256 `9C7B5402D8E604382742DC6AC9D0BDBEA3CE8E64B4C55AE2118A25D1A73E47AE`. UI/project persistence passes with the expected no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-c3f0d63/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass. `SHA256SUMS.txt` verifies **81/81** payloads; no `data` or `INCOMPLETE` marker remains after smoke.
- Portable Bundle ZIP: 164,895,380 bytes; SHA-256 `8ADA9EA39B7BD2F0953B99CC1198C768403621ED9D3C60BFE5862C92BACF249C`. The archive verifier reports success for **82** ZIP entries (81 payloads plus manifest).
- These unsigned same-host checks do not verify clean-machine install, Authenticode signing, historical-version upgrade or real WorkBuddy/Codex identity/configuration consumption.
- These unsigned same-host checks do not verify clean-machine install, Authenticode signing, historical-version upgrade, hosted Windows ACL or real WorkBuddy/Codex identity/configuration consumption.

### Current-source Windows Setup, Portable and Bundle/ZIP — candidate 96497de — 2026-12-25

Built from clean, pushed source commit `96497dea8e4860ae7efa42361ad17bff26e74296`, including claim-history and candidate-update task-memory navigation. Web/desktop build and Windows packaging pass; output, caches and smoke roots stayed on D:.

- Setup: 125,869,829 bytes; SHA-256 `5FB015E9BB2D36C95E318D404C90FADA2F1A2C97468F6D7109E983F2DA0F1BA8`. Isolated install, UI/project creation and restart, packaged MCP initialize/tools/list/project-context/task-continuation read, bounded token-free Codex configuration download, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,440,302 bytes; SHA-256 `087A1D808AE8500A3AF96EE04E625DC6AAD232400CC093D2B473543E36DAFE81`. UI/project persistence passes with the expected no-packaged-MCP boundary.
- Directory Bundle: `release/candidate-96497de/ThreadPack-Portable-Bundle`. Portable-profile UI/project restart and packaged MCP/task read pass. `SHA256SUMS.txt` verifies **81/81** payloads; no `data` or `INCOMPLETE` marker remains after smoke.
- Portable Bundle ZIP: 164,895,569 bytes; SHA-256 `D4E2F2E97B6369F873137124CA24DE11A3519D5605667FB2185A732372F6106E`. The archive verifier reports success for **82** entries (81 payloads plus manifest).
- These unsigned same-host checks do not verify clean-machine install, Authenticode signing, historical-version upgrade, hosted Windows ACL or real WorkBuddy/Codex identity/configuration consumption.

### Current-source Windows Setup and Single-file Portable — candidate 9feeec4 — 2026-12-26

Built from clean, pushed source commit `9feeec4fd65ce491f4ad88be33dd42d6f42a151b`. The successful build used an isolated D: output directory and D: npm, Electron Builder and temporary directories.

- Setup: 125,870,094 bytes; SHA-256 `CB369FDC69AB75A535944770AFEF9E495F70C1B3D9FC0982B68DB5A6B682155E`. Isolated install, packaged UI, project creation/restart, MCP initialize/tools/list/project-context/task-continuation read, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,433,747 bytes; SHA-256 `593473ADB96EA324C4EE4F757F20BF7C75BAEA2CAA4A3F9202E2AFBFC3BCDDB1`. Packaged UI and project persistence pass with the expected no-packaged-MCP boundary.
- These are unsigned same-host checks. Directory Bundle/ZIP, clean-machine install, Authenticode signing, historical-version upgrade, hosted Windows ACL and real WorkBuddy/Codex identity/configuration consumption remain unverified.

### Web/CLI directory Portable and ZIP — candidate c360a05 — 2026-12-26

Built by the repository portable packager from the clean candidate worktree. The bundle is separate from the Electron Setup and single-file Portable outputs and includes the pinned Node runtime, web UI, CLI/MCP bridge and Windows launch/configuration scripts.

- Directory package: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-c360a05` — 20 files, 93,524,030 bytes. The package manifest covers 18 payloads; all listed payload byte counts and SHA-256 hashes matched both the directory and ZIP.
- ZIP: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-c360a05.zip` — 34,734,958 bytes; SHA-256 `5DFB7846FD427FACD0BED3A69450FF219B79841915B1B05B7805AEBA914D42F5`. It contains 20 entries: 18 verified payloads plus `PORTABLE-MANIFEST.json` and `SHA256SUMS.txt`.
- The included Node `v24.14.1` matched the pinned SHA-256 and successfully ran `threadpack.mjs --help`. The app-mode browser launcher and clean-machine behavior were not smoke-tested; signing and real WorkBuddy/Codex acceptance remain open.
- Follow-up launcher check: `Launch-ThreadPack-Desktop.ps1 -Check` reports app mode, browser detected and isolated-profile support. This does not launch the browser or verify UI persistence.
- A copied isolated bundle install validated all manifest payloads, installed the CLI (`threadpack.cmd --help` passed), and uninstall removed the install directory while preserving a pre-existing external data sentinel. The browser UI itself remains unverified because no PATH-visible Chromium executable is available in this environment.

### Integrity-checked Web/CLI directory Portable and ZIP — candidate 3d2d843 — 2026-12-26

The desktop browser launcher now verifies the Web entry against the portable manifest (regular non-reparse file, exact byte length and SHA-256) before browser launch. A focused Windows PowerShell regression passes **1/1**: a matching fixture succeeds and a changed HTML entry is refused with a generic path-free error.

- Rebuilt directory package: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-3d2d843`. All **18/18** manifest payloads match their recorded lengths and SHA-256 values.
- Rebuilt ZIP: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-3d2d843.zip` — 34,735,242 bytes; SHA-256 `77EFE34E0C79E3FD1C805C10B51D5609C049CA99D569D308A23E6BE4E3FF4637`.
- On a copied package, launcher check succeeds for the unmodified web entry (exit 0) and rejects a tampered entry (exit 1) without exposing the fixture path. Browser UI launch remains unverified in this environment.

### Current Web/CLI directory Portable — candidate 259b309 — 2026-12-26

Rebuilt from the latest candidate source after the task-continuation filter echo was added. The directory manifest validates **18/18** payloads, and the included pinned Node runtime runs `threadpack.mjs --help` successfully.

- Directory: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-259b309`.
- ZIP: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-259b309.zip` — 34,735,242 bytes; SHA-256 `837384654EE0420C617CD07C81DF93665371E57DA3124D68675926CFC9E7B33A`.
- The portable launcher includes the manifest-backed Web-entry integrity check. Browser UI, clean-machine behavior, code signing and real external-client acceptance remain unverified.

### Current-source Windows Setup and single-file Portable — candidate 259b309 — 2026-12-26

Built from pushed source commit `259b30906d67a230ba013143aaa62260e4c7be8c`, which includes task continuation source-state filtering. Build caches, builder temporary files and isolated smoke roots were directed to D:.

- Setup: 125,870,102 bytes; SHA-256 `96C78F15EB3892F28AAEED1A5BAE571296D41E68FC87680962024A6EA5407F5B`. Isolated install, packaged UI, project create/restart restore, packaged MCP initialize/tools/list/project-context/task-context read, uninstall and user-data sentinel retention pass.
- Single-file Portable: 113,426,155 bytes; SHA-256 `DB3C5F260AFBCBBB27B6B192852D243E802D50448097843DB567300D203DE39C`. Packaged UI and project persistence pass with the expected no-packaged-MCP boundary.
- Both artifacts are unsigned same-host candidates. Clean-machine installation, signing, version-to-version upgrade and real WorkBuddy/Codex identity/configuration/task execution remain unverified.

### Web/CLI portable packaging pipeline correction — candidate 2a40b87 — 2026-12-26

The earlier `portable-bundle-259b309` CLI help check was insufficient: `package:portable` copied a pre-existing `dist-cli` without rebuilding it, and an actual MCP task-list call showed the bundle did not accept the new `sourceState` filter. `package:portable` now runs the Web and CLI builds before staging files. The new build was made from pushed candidate `2a40b87734f07b7479d38820b262eaeaf3d314d0` and the packaged MCP task-list call returns `filtersApplied.sourceState: no-current-bound-source` successfully. The earlier 259b309 directory package is superseded for current CLI feature acceptance.

- Current directory: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-2a40b87`; manifest verifies **18/18** payloads.
- Current ZIP: `D:/ThreadPack-Windows-Candidate-20261222/portable-bundle-2a40b87.zip` — 34,735,990 bytes; SHA-256 `864ECA655F982BE39F7184EEA79FCB0D36AB844783DDD791282734376F0E180A`.
- Packaged MCP task-list read with the strict `no-current-bound-source` filter succeeds and echoes the applied filter. This is a synthetic local project, not external-client identity or real WorkBuddy/Codex task acceptance.
- With the package’s own `node.exe` and `threadpack.mjs` selected as the MCP test subprocess, both task-context regressions pass **2/2**: current bound source selection and stale-source withholding/list filtering. This validates the packaged continuation path against synthetic local backup data only.

### Current-source Windows packages — task-result idempotency candidate 8a80239 — 2026-12-26

Built from pushed commit `8a802399ff2e5607893b09a170534147afdc5852`, which binds task-result retries to the original task and claim IDs.

- Setup: 125,870,103 bytes; SHA-256 `426506543ACB47286FF17B9D12AFA9A1E3FD878F04DB34EFEAB0BADDB3428365`. Isolated install, project create/restart, packaged MCP initialize/tools/list/context/task-context read, uninstall and data sentinel retention pass.
- Single-file Portable: 113,446,636 bytes; SHA-256 `6ED1A00718C1552CCC3FD2EF8426540D03BC85B4CF37F2016A9010CEEF331A68`. UI/project persistence pass with the expected no-MCP boundary.
- Web/CLI directory ZIP: 34,735,998 bytes; SHA-256 `6D743F14D42BCFFCE46E6065FA739B56346F8CFE20EBEE86530B8D10B517A75D`. Manifest verifies **18/18** payloads, and the packaged CLI contains the task/claim idempotency comparison.
- Pure task-result retry identity regression passes **1/1**. The full authenticated Windows lease/result fixture remains unverified locally because the registry ancestor ACL guard rejects the D:-based test root; production ACL policy was not altered. All package smokes are unsigned same-host checks; clean-machine and real external-client acceptance remain open.

### Candidate update receipt rebuild (`7893ea7`)

Rebuilt the Windows Setup and single-file Portable from pushed source `7893ea7eeaf029052bc1d44ece78084dff14f9e6`, which adds explicit machine-readable review state to candidate-update receipts. Web and desktop builds and NSIS/Portable packaging completed successfully. Artifacts are unsigned; this rebuild records package provenance and hashes, not a repeat of the earlier install/project/MCP smoke.

- Setup: `D:/ThreadPack-Windows-Candidate-20261222/windows-7893ea7/ThreadPack-1.7.1-Windows-x64-Setup.exe` — 125,870,180 bytes; SHA-256 `7A5AF41068AB432EB08BDB62D2DE1B8271BFBB7C93E6EB03B8FECA2C1B4A6C28`.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261222/windows-7893ea7/ThreadPack-1.7.1-Windows-x64-Portable.exe` — 113,454,179 bytes; SHA-256 `C2AEBAD64F3C38CB46A6238C51C8E74DFF67BC7041C18A831522F436C627AED0`. The exact executable subsequently passed isolated UI/project persistence/restart smoke under `D:/ThreadPack-Windows-Candidate-20261222/smoke-portable-05475f6`, including the expected no-packaged-MCP boundary.
- The exact Setup passed isolated NSIS install/launch/restart/uninstall smoke under `D:/ThreadPack-Windows-Candidate-20261222/smoke-7893ea7`: project creation persisted and restored after restart; the packaged MCP host passed initialize, tools/list, project-context and task-continuation reads; uninstall removed app files while preserving the user-data sentinel. The matching source-level receipt regression verifies first submission and idempotent replay semantics, but the packaged candidate-update receipt write/replay path was not exercised by this smoke. Real WorkBuddy/Codex identity, configuration consumption, tool calls and cross-client continuation remain unverified.
- The exact single-file Portable from this rebuild subsequently passed isolated UI/project-persistence/restart smoke under `D:/ThreadPack-Windows-Candidate-20261222/smoke-portable-05475f6`, including the expected no-packaged-MCP boundary. This remains a same-host synthetic check; real external-client identity and continuation remain unverified.
### Current-source Windows packages — MCP framing and decision register (dd69809)

Rebuilt the Windows Setup and single-file Portable from pushed candidate dd698099b94c81e7bae19db4a5dd2178bf1d1797, including the 1 MiB bounded MCP stdin framer and the local decision-register export. Web/Desktop build and NSIS/Portable packaging passed.

- Setup: 125,872,529 bytes; SHA-256 06D5842C84A5197882FCC2D8936BD21D91BF1C4E0B9DD0F974D8B08A50C8B56B at D:/ThreadPack-Windows-Candidate-20261222/windows-dd69809/ThreadPack-1.7.1-Windows-x64-Setup.exe.
- The exact Setup passed isolated install, UI/project creation, restart restoration, packaged MCP initialize/tools/list/project-context/task-context reads, uninstall and user-data sentinel retention under D:/ThreadPack-Windows-Candidate-20261222/smoke-setup-dd69809.
- Single-file Portable: 113,447,752 bytes; SHA-256 95E7BB40E2E4DB3631F1B9720166584BB0C643F785CA91A54584EE39996554AA at D:/ThreadPack-Windows-Candidate-20261222/windows-dd69809/ThreadPack-1.7.1-Windows-x64-Portable.exe.
- The exact Portable passed isolated UI/project persistence/restart smoke and the expected no-packaged-MCP boundary under D:/ThreadPack-Windows-Candidate-20261222/smoke-portable-dd69809.
- These are unsigned same-host local package checks. MCP oversize-input recovery and decision-register export were covered by source/bundled-CLI tests, not exercised through a real external AI client. Clean-machine install, historical-version upgrade, signing, external account identity/config consumption and full cross-client continuation remain unverified.

### Fail closed when Windows desktop artifacts are incomplete — 2026-12-27

The `package:windows` entry now runs Electron Builder through `scripts/package-windows-desktop.mjs`. A zero builder exit is not treated as a completed package unless both configured Setup and Portable outputs exist as non-empty regular files and were written after that build invocation began. This guards against Electron Builder's Portable target returning success while its output is absent or stale.

- The focused packaging regression passes **1/1**, covering missing, stale and zero-byte artifacts plus the valid-output case. `npm run check` and `git diff --check` pass.
- These are wrapper-contract checks, not a full build through the new wrapper. The separately built `1.7.2-rc.1` Setup is 125,873,591 bytes (`D6FA8580B184993040FCCE618512D86D88186F7A97FD5D96650D80B137B53347`) at `D:/ThreadPack-Windows-Candidate-20261222/windows-1.7.2-rc.1/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; its isolated install/restart/MCP/uninstall-retention smoke passed. The separately built Portable is 113,423,973 bytes (`449BA004D499752B9AF36A5B85EEF9DA543DA6BD823727D3E3060CF2A1B4D9C6`) at `D:/ThreadPack-Windows-Candidate-20261222/portable-only-1.7.2-rc.1/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; it now passes isolated UI/project persistence/restart smoke with `--expect-no-mcp` under `D:/ThreadPack-Windows-Candidate-20261222/smoke-portable-1.7.2-rc.1-3946340f59f94acd8967711bbc86a7ba`. `TEMP`, `TMP` and the smoke profile were all on D:. Neither artifact was built through the new wrapper. Real-client acceptance, hosted Windows CI, clean-machine installation, signing and authorized release remain open.
- Version-to-version NSIS upgrade passes from the `1.7.1` Setup at `D:/ThreadPack-Windows-Candidate-20261222/windows-dd69809/ThreadPack-1.7.1-Windows-x64-Setup.exe` (125,872,529 bytes; SHA-256 `06D5842C84A5197882FCC2D8936BD21D91BF1C4E0B9DD0F974D8B08A50C8B56B`) to the `1.7.2-rc.1` Setup above. The isolated smoke created a project on 1.7.1, upgraded to 1.7.2-rc.1, restored the same project, checked the packaged MCP setup and uninstalled while retaining a user-data sentinel. Smoke root, install and temp paths were under `D:/ThreadPack-Windows-Candidate-20261222/smoke-upgrade-1.7.1-to-1.7.2-rc1-4d8d49ad617846a58a2547c8a942e0b3`. Chromium emitted non-fatal GPU-state diagnostics during app launches; the smoke completed successfully. This is same-host synthetic upgrade evidence, not clean-machine or real-client acceptance.

### Full `package:windows` external-output build and exact RC acceptance — 2026-12-27

Ran the supported package entry as `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261222/npm-package-windows-1.7.2-rc.1-be9481bf31164fadb0527845f64cb605`. The command completed successfully after the Web production build (2,092 modules), desktop build, NSIS and Portable targets, then printed the wrapper's fresh-artifact verification for both outputs. All build, cache and smoke paths were on D:. A first cold-cache attempt hit a transient TLS disconnect; the successful run reused the D-drive builder cache.

- Setup: 125,873,591 bytes; SHA-256 `60277AF6C01922DD94A9A16D1EB78B4F881A761FF7E53E8F24E98458A3A37975` at `D:/ThreadPack-Windows-Candidate-20261222/npm-package-windows-1.7.2-rc.1-be9481bf31164fadb0527845f64cb605/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`. The exact artifact passes isolated install, UI/project create/restart, packaged MCP initialize/tools/list/context/task-context reads, uninstall and user-data sentinel retention.
- Single-file Portable: 113,456,784 bytes; SHA-256 `83BDA8CD733D66E39858346D6CD47DEC152365CC8A4309E52DB7D19DA0FC93DA` at the same output directory. The exact artifact passes UI/project create/restart and the expected no-packaged-MCP boundary.
- The exact Setup also passes a same-host `1.7.1` → `1.7.2-rc.1` upgrade: the project created under 1.7.1 is restored after upgrade, packaged MCP setup remains available, and uninstall retains the user-data sentinel.
- After the final path/signal hardening, the two focused wrapper regressions pass **2/2**, `npm run check` passes, and `git diff --check` passes. These are unsigned same-host artifacts; clean-machine testing, hosted Windows ACL CI, Authenticode signing, real WorkBuddy/Codex identity/configuration/continuation and authorized release remain open.

### Brand the Windows desktop executables — 2026-12-27

The Windows target now uses the existing 512×512 `public/icons/icon-512.png` asset instead of Electron Builder's default icon. The `npm run package:windows -- --out ...` run completed the production Web build (2,092 modules), desktop bundle and both Windows targets; the previous “default Electron icon is used” warning is absent.

- Branded Setup: 126,118,166 bytes; SHA-256 `A0952036DE758FF0C15610AC4CCCF267DF9A8D1F422EAA208FF3106486AB051B` at `D:/ThreadPack-Windows-Candidate-20261222/branded-package-1.7.2-rc.1-8b8416138b1f4fc4a6204eef816f5fc9/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`. The exact artifact passes isolated install, UI/project create/restart, packaged MCP initialize/tools/list/context/task-context reads, uninstall and user-data sentinel retention.
- Branded Portable: 113,615,764 bytes; SHA-256 `2C38AD39875751DF6C3A4AA3F4AAC94F820CB9BEE5631DF291E6B5F663E6FEDB` at the same output directory. The exact artifact passes UI/project restart and the expected no-packaged-MCP boundary.
- The packaging configuration contract and both output-wrapper regressions pass **3/3**; TypeScript and diff checks pass. The package artifacts remain unsigned same-host builds. The separately tested `1.7.1` → `1.7.2-rc.1` upgrade used the prior unbranded Setup build; upgrade mechanics were verified there, not repeated on this branded Setup. Clean-machine, hosted ACL, real client and authorized release acceptance remain open.

### Keep single-file Portable data beside its executable — 2026-12-27

The single-file Portable target now consumes Electron Builder's `PORTABLE_EXECUTABLE_FILE` and `PORTABLE_EXECUTABLE_DIR` variables and sets `userData` to `<portable directory>/data`. The generated directory Portable bundle keeps its existing explicit profile path; Setup and ordinary app runs keep their prior user-data locations. Mismatched or non-absolute Portable environment paths fail closed.

- The latest `npm run package:windows -- --out ...` completed the Web/desktop/NSIS/Portable pipeline without the old default Electron-icon warning. Setup: 126,118,779 bytes, SHA-256 `33346FEE0A639117CF72C6FDE7D39922D2939D43ECF860FADA0D3B2DBAF79D65` at `D:/ThreadPack-Windows-Candidate-20261222/portable-profile-rc-1.7.2-rc.1-09b34acf8431451f96b5de054c87fb91/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`. Portable: 113,616,248 bytes, SHA-256 `350C5EF5176D25266BD1F265DF7EFD5CD647EC0A64C5B6C388F8F29CBE268D43` at the same directory.
- The exact single-file Portable smoke clears inherited portable variables before launch, copies the packaged executable into an isolated D-drive folder, then verifies Builder supplies its own environment, project creation, adjacent `data` profile, restart restoration and no-MCP boundary. It passes **1/1**. The exact Setup passes install/UI/project restart/packaged MCP/uninstall-retention; the exact Setup also passes the `1.7.1` → `1.7.2-rc.1` project-restoring upgrade.
- Portable-profile unit tests pass **3/3**, Windows packaging/config wrapper checks pass **3/3**, and `npm run check` plus Node syntax checks pass. Artifacts are unsigned and same-host; clean-machine/hosted ACL/real-client acceptance and authorized release remain open.

### Restrict single-file Portable project-data ACLs — 2026-12-28

Before Electron opens the profile, the Windows single-file Portable verifies its environment paths and rejects drive-root, non-directory and reparse-point paths. A new empty adjacent `data` directory receives a protected ACL for the current user, SYSTEM and Administrators. Chromium capability SID grants are additionally accepted only on the direct `Cache`, `Network` and `Shared Dictionary` directories and inherited descendants of those exact subtrees; explicit capability grants elsewhere remain rejected. An existing non-empty directory with an unsafe owner, inherited ACL, deny or unexpected grant is rejected without modifying its data; a protected existing directory is revalidated and used. Setup and the separate directory Portable profile are unchanged.

- The focused Windows Portable profile ACL suite passes **9/9**, including exact Chromium capability subtree preservation and rejection outside those subtrees; the project sentinel remains unchanged on refusal. Prior evidence for the broader desktop suite (`26/26`), Windows package/config wrapper tests (`3/3`), typecheck and JS syntax checks remains as recorded for that earlier source revision.
- The exact latest 1.7.2-rc.1 Setup/Portable artifact evidence above predates the scoped Chromium-capability ACL change and is not package evidence for this current source. The new ACL behavior is verified by the focused Windows suite only; a fresh package and Portable smoke remain pending. Artifacts remain unsigned same-host builds; hosted ACL, clean-machine, real external-client and authorized release acceptance remain open.

### Current-source Windows candidates — 2026-12-28

The full `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261227/package-0c46a33` command completed on source candidate `0c46a337e06274a0c0d737194305c5c53a9e37f1`, including Web/desktop builds and fresh-artifact verification for both Windows targets. Build output, caches, temp paths and smoke data were on D:.

- Setup: 126,120,861 bytes; SHA-256 `D3F0EA5EB254685B9F72AF214011FD308CA4673430447F57989F2728FD492277`. The exact isolated Setup installs, creates and restores a project across restart, completes a packaged read-only MCP probe and token-free Codex configuration download, uninstalls app files, and retains a user-data sentinel.
- Single-file Portable: 113,618,371 bytes; SHA-256 `CEAA3CFC33B2E070EA15FE064423C64D4DA067AABCF9CBC0333D9B43CBB11388`. The exact Portable first-launch smoke created and persisted a project in the adjacent profile. Its second process launch timed out after 120 seconds (`spawnSync ... ETIMEDOUT`) before writing a second result; an orphaned child under this run's unique D-drive temp root was stopped. Portable create/restart acceptance is **NOT VERIFIED** for this artifact; the first-launch result is not a pass for the full smoke.
- Both outputs are unsigned same-host RC artifacts. This package predates any later source-provenance integration. Clean-machine testing, hosted Windows ACL CI, real WorkBuddy/Codex identity/configuration/continuation, Authenticode and owner-authorized release remain open.

### Preserve diagnostics for a stalled single-file Portable smoke — 2026-12-28

The later single-file Portable retry still timed out during its second process launch, and the runner's final recursive removal then failed with EPERM, obscuring the original timeout. The smoke runner now starts the app asynchronously, retains bounded stdout/stderr, reports phase timing from the packaged main process, and on timeout invokes Windows taskkill with /T /F for that exact smoke child PID. Failed smoke folders are retained with their result files and log context; cleanup remains limited to the unique smoke folder after a complete pass.

- Node syntax checks pass and tests/desktop-packaging.test.ts passes 23/23, including contract checks for process-tree timeout handling and failure-directory retention. The prior artifact remains NOT VERIFIED; the following current-source package and smoke evidence supersedes its pending next-step note.

### Current source Setup and Portable smoke — 2026-12-28

Built source candidate `caac4b01b9f69ee15f4292f3dbab0316dff1546f` with `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261222/package-caac4b0`. Web and desktop production builds completed, and the wrapper verified both fresh artifacts.

- Setup: 126,121,611 bytes; SHA-256 `C93900CCC1AC0206EF7CC7A94EBD12BAA91D553CD4C455FC0B656CAC8F722C2F`. The exact Setup passes an isolated D-drive install, project create/restart, packaged MCP initialize/tools/list/project-context/task-context reads, uninstall, and user-data sentinel retention. The uninstall stub remains in the isolated app folder; the application executable is removed.
- Single-file Portable: 113,611,731 bytes; SHA-256 `46E45F3148C4C282BBDE9C5842059881D8F452DA0081DF2DEA664C9984EE7CD9`. The exact Portable passes create/restart with the same project ID, verifies the protected adjacent data ACL, and confirms the expected no-MCP boundary. Its startup phase diagnostics show both launches reaching renderer load and completing core operations.
- Both packages are unsigned same-host candidates; external WorkBuddy/Codex identity and continuation, clean-machine acceptance, hosted ACL CI and authorized release remain open. Package artifacts, npm/Electron caches, and smoke roots were on D:. Electron Builder briefly created an NSIS elevate-staging directory under the default C-drive Temp despite those settings; that exact transient directory was absent after the build. Future package runs must also set TEMP and TMP to D: before launch.

### Rebuilt current-source packages with client review receipts — 2026-12-28

Built source `3681b1dd3d3ee43043482e60deac6ffe145cd079` using `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261222/package-3681b1d`. `TEMP`, `TMP`, npm/Electron caches, and smoke roots were explicitly set on D:.

- Setup: 126,122,033 bytes; SHA-256 `58412ADAD68A0DF0A1998337DDF185D9E01C8387E8A33B92182A1A0B736EE1B4`. Exact package passed isolated install, project create/restart, packaged MCP initialize/tools/list/project-context/task-context reads, uninstall and user-data sentinel retention.
- Single-file Portable: 113,624,586 bytes; SHA-256 `68EA10004BEFCEACBEB57A40A3A2E90F07D7E70CD054647070F14DE8705C09BD`. Exact package passed project create/restart with the same project ID, protected adjacent-data ACL and the no-packaged-MCP boundary.
- Directory Portable Bundle: current-source launcher smoke passed project create/restart and packaged MCP reads. The independent ZIP verifier confirmed **81 payload hashes** and **82 entries**. ZIP: 164,974,958 bytes; SHA-256 `9D71F6BF469BC9596AF97F2A56CA87DEDC8E85BC14D21C3C8D1970E933C4D106` at `D:/ThreadPack-Windows-Candidate-20261222/bundle-3681b1d/release/windows-installer/ThreadPack-Portable-Bundle.zip`.
- Package smokes cover ordinary packaged MCP reads; the new client-scoped status tool is covered by source CLI E2E, not a synthetic registered-client call against each exact artifact. All packages remain unsigned same-host candidates; real WorkBuddy/Codex identity/consumption, clean-machine install, hosted ACL CI, signing and owner-authorized release remain open.

### Current-source rebuild with decision-register snapshot identity — 2026-12-28

Rebuilt source `2a277cf76e830af2e5c37c3fe7d30fa3aadd0778` after the decision-register source-projection key change. The build command and build caches, TEMP/TMP, package outputs and smoke roots all use D:.

- Setup: 126,122,104 bytes; SHA-256 `5EB9516535DA229DC6426D8FD2A5A6237077718BFBBA7E79B1B62A7E4CB90D9E`. Exact Setup passes isolated install, project create/restart, packaged MCP initialize/tools/context/task-context read, uninstall and data-sentinel retention.
- Single-file Portable: 113,626,929 bytes; SHA-256 `648BB5000806649217BBEB89F68FBD023732F842C4DBEED6BB954A03FBC81267`. Exact Portable passes same-project restart, protected adjacent data ACL and the no-MCP boundary.
- Directory Portable Bundle passes project restart and packaged MCP reads; the independent ZIP verifier confirms **81 payload hashes** and **82 entries**. ZIP: 164,975,013 bytes; SHA-256 `4AE1E18FC572AA9979ED50931A9ABFACFBC60A43FEE1474B0D9986040DBEDA53` at `D:/ThreadPack-Windows-Candidate-20261222/bundle-2a277cf/release/windows-installer/ThreadPack-Portable-Bundle.zip`.
- The decision-register projection key has focused Node coverage **5/5** and typecheck passes, but the packaged smoke did not separately exercise downloading a non-empty decision register. These are unsigned same-host RC artifacts; external-client use, clean-machine, hosted ACL CI and authorized release remain open.

The same source candidate also produces a directory Portable Bundle and verified ZIP from the exact D-drive win-unpacked tree. Bundle smoke through Start-ThreadPack.cmd creates and restores the same project across launches; Start-ThreadPack-MCP.cmd passes initialize, tools/list, project-context and task-continuation reads. The independent archive verifier confirms **81 payload hashes** and **82 ZIP entries**.

- Verified ZIP: 164,974,429 bytes; SHA-256 `3C83DCE9DD81B8C83664D4DE4959869287168BB03A883162671D2FC416BBF0F3` at `D:/ThreadPack-Windows-Candidate-20261222/bundle-caac4b0/release/windows-installer/ThreadPack-Portable-Bundle-verified.zip`. This ZIP was archived and hash-verified before the separate directory smoke. All three Windows package forms are unsigned same-host candidates; signing, clean-machine, hosted CI, real external-client and authorized-release acceptance remain open.

### Current-source Windows Setup, single-file Portable and directory Bundle — decision-register comparison — 2026-12-28

Source candidate: `92ebda85f6cefdc917a05b3608db3e20df40a0be`. The package command completed the Web, desktop, NSIS and Portable pipeline and fresh-artifact checks:

```powershell
npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261228/package-decision-register-compare
```

TEMP, TMP, caches and package output were on D:. Exact artifacts and same-host smoke results:

- Setup: `D:/ThreadPack-Windows-Candidate-20261228/package-decision-register-compare/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,123,057 bytes**, SHA-256 `5AC70EFD3A4E417815DCEBB372C1B8F6D2C3EF5D8E5DA174EC766FFB45AB8919`. Exact-artifact smoke passed install, UI project creation and restart with the same project ID, packaged MCP reads, bounded token-free configuration download, uninstall, and retention of a user-data sentinel.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261228/package-decision-register-compare/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,629,114 bytes**, SHA-256 `7C95A995F7629A403055A3A4610E9301C4FD5FADA8B536744F0F687714FAE3C2`. Exact-artifact smoke passed project creation and restart with the same project ID, protected adjacent-data ACL, and the no-packaged-MCP boundary.
- Directory Portable Bundle: `D:/ThreadPack-Windows-Candidate-20261228/portable-bundle-decision-register-compare`, with pinned Node.js `v24.14.1` and **18 manifest payloads**. ZIP: `D:/ThreadPack-Windows-Candidate-20261228/ThreadPack-Portable-Decision-Register-Compare.zip`; **34,743,289 bytes**, SHA-256 `3597E0D160EF59BFD4A848B42C2EE9FEDC9CF9A2D0D6EA4DBC864D3B1A494B0A`. Independent extraction validation passed: **20 entries**, all **19** `SHA256SUMS.txt` entries and all **18** manifest payloads verified. The manifest, runtime and decision-register comparison UI label are present; packaged `threadpack.cmd --help` passed.

The Setup and single-file Portable exact-artifact smokes used synthetic local data. The directory Bundle evidence above verifies archive contents and packaged CLI help only; it is **not** a Bundle UI/project-restart smoke, which remains **NOT VERIFIED**. These are unsigned, same-host candidates and do not verify WorkBuddy/Codex identity, configuration consumption, tool calls or continuation. Clean-machine acceptance, signing, hosted Windows ACL validation and formal release remain open.

### Current-source Windows candidates — decision-register change counts — 2026-12-28

Exact source commit: `7144573ee936f95f4700a7a5d26f114938ef22a2`. Package build outputs, TEMP/TMP, npm cache and other build outputs were kept on D:.

- Setup: `D:/ThreadPack-Windows-Candidate-20261228/package-decision-register-counts/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,123,554 bytes**, SHA-256 `94CF288B0AF59D4BD4CD5757E637DD84991DC512CE3357C94E1F91347124EF1E`. The exact install/project-restart/MCP/config-download/uninstall-retention smoke passed.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261228/package-decision-register-counts/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,623,208 bytes**, SHA-256 `D6EF5FF02D1A89EAD2981809D7FF81D9ED5A752DDA6A5FE588D6A9DDDEDA5216`. The exact project-restart/ACL/no-MCP smoke passed.
- Directory Portable Bundle: `D:/ThreadPack-Windows-Candidate-20261228/portable-bundle-decision-register-counts`, pinned Node.js `v24.14.1`. Its count summary is present. The ZIP `D:/ThreadPack-Windows-Candidate-20261228/ThreadPack-Portable-Decision-Register-Counts.zip` is **34,744,094 bytes**, SHA-256 `8751E697C183AD45DCDE1D3CE5F4D877C2A5D17FD2260AEDCB33154ECEA76004`. Independent verification passed for **20** entries, all **19** SHA-256 entries and all **18** manifest payloads; packaged `threadpack.cmd --help` passed.

The Setup and single-file Portable smoke flows did not directly invoke the decision-register comparison/count action. The Bundle evidence verifies the archive, count-summary presence and CLI help; its UI/project-restart smoke is **NOT VERIFIED**. All three artifacts are unsigned same-host candidates. Real WorkBuddy/Codex identity, configuration and tool consumption/continuation, clean-machine acceptance, hosted ACL validation and owner-authorized release remain open.

### Post-package decision-register detail UI — 2026-12-29

Source commit `a79610e3be056f67618a667706a460a60e0deb5e` adds a locally rendered, bounded decision-topic detail sample to the prior-export comparison. Its helper tests pass **8/8** and TypeScript check passes, but a follow-on Chromium attempt did not observe a comparison status after adding a second pending decision. The detail UI therefore remains **NOT VERIFIED**. The exact refreshed Setup/Portable binaries are recorded below, but their smoke flows do not exercise this detail view.

### Current-source Windows candidates — task-state receipts — 2026-12-29

Exact source commit: `de81d860caef65d3cc264f9ba45a57ea868425f1`. Web and desktop builds and the package script's fresh-artifact validation completed. Output, npm cache, Electron builder cache and TEMP/TMP were on D:.

- Setup: `D:/ThreadPack-Windows-Candidate-20261230/package-de81d86/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,123,930 bytes**, SHA-256 `1F7A1AEB40A9630FCFFEFA83CC068A986EB35AED281B1AF347297FD65E532FFF`. Exact-artifact smoke passed isolated install, app/project restart, packaged MCP initialize/tools/context/task read, bounded token-free config download, silent uninstall and user-data sentinel retention.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261230/package-de81d86/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,624,457 bytes**, SHA-256 `A4AEDE79272CDC421A87314AACCDA3720229A9098BBBA84025CB37BE830AE595`. Exact-artifact smoke passed project save/restart, protected adjacent-data ACL and the intended no-packaged-MCP boundary.

These unsigned same-host smoke flows do **not** exercise the decision-register detail UI or the task-state review receipt. They do not establish real WorkBuddy/Codex identity, configuration consumption, tool-call or continuation acceptance, clean-machine behavior, signing, hosted Windows ACL success or owner-authorized release.

### Version-to-version NSIS upgrade to current candidate — 2026-12-29

- Legacy Setup `D:/ThreadPack-Windows-Candidate-20261222/windows-dd69809/ThreadPack-1.7.1-Windows-x64-Setup.exe`: **125,872,529 bytes**, SHA-256 `06D5842C84A5197882FCC2D8936BD21D91BF1C4E0B9DD0F974D8B08A50C8B56B`.
- Current Setup from source `de81d860caef65d3cc264f9ba45a57ea868425f1`: `D:/ThreadPack-Windows-Candidate-20261230/package-de81d86/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,123,930 bytes**, SHA-256 `1F7A1AEB40A9630FCFFEFA83CC068A986EB35AED281B1AF347297FD65E532FFF`.
- `scripts/smoke-windows-upgrade.cjs` passed with isolated D-drive profile/temp paths: installed and launched 1.7.1, created a project, upgraded to 1.7.2-rc.1, restored the same project ID, verified the upgraded desktop MCP setup surface, silently uninstalled, and retained a byte-checked user-data sentinel.

This is same-host synthetic version-upgrade evidence only; it does not verify a clean machine, signing, real client identity/configuration or external-client task continuation.

### Current-source task-progress UI refresh — 2026-12-30

Exact source commit `2f75937be3595d43e31f0cdd2264dca628dc10ef` contains the task-progress display in pending and history candidate cards. Web/desktop build and the package script fresh-artifact validation passed.

- Setup: `D:/ThreadPack-Windows-Candidate-20261230/package-2f75937/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,124,103 bytes**, SHA-256 `B607E79A6FC0D1677B3847A49A60C0686E0CA10E155215B9552240982D4FB1A0`. Exact isolated install, project restart, packaged MCP/context/task read, bounded token-free config download, silent uninstall and sentinel retention passed.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261230/package-2f75937/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,623,543 bytes**, SHA-256 `42B87E84A808D598A0FA2D1840F3528C7C840CCA0E09EAC9E998C5199E2BDE89`. The sequential exact-artifact smoke passed adjacent-data persistence across restart, protected ACL and the no-packaged-MCP boundary.

One initial concurrent Setup/Portable smoke invocation returned Portable exit code 1; the same Portable artifact passed when run sequentially after Setup completed. The cause of that first exit was **NOT ISOLATED**. These package smokes do not exercise the task-state review card itself, and the earlier decision-register detail UI remains separately **NOT VERIFIED**. Artifacts are unsigned same-host candidates; real external-client acceptance, clean-machine, hosted ACL and authorized release remain open.

### Current-source decision-detail UI build — 2026-12-30

Exact source commit `f9bc94c7eae11cc6fc53e74f509f7068f3bd1e90` builds the changed-decision before/after statement and status detail into the Windows Setup and single-file Portable candidates. `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261230/package-f9bc94c` completed; Web/desktop build and fresh-artifact validation passed.

- Setup: `D:/ThreadPack-Windows-Candidate-20261230/package-f9bc94c/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,124,399 bytes**, SHA-256 `7C7B691464D55AEA9EAF29C86CF47DF03AEAC708B342C963B5968088072EEC33`.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261230/package-f9bc94c/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,612,856 bytes**, SHA-256 `09485E27DFBA3C5C10A347B4D96EB407630B7D53E9DE159460E3FDD38AE9832E`.

These are fresh unsigned candidate binaries; exact-artifact install/restart/portable runtime smokes were **NOT RUN** for this UI-only change. The decision-detail browser flow is also **NOT VERIFIED** because the documented local trust-identity fixture blocks setup before its assertions. No real WorkBuddy/Codex acceptance is implied.

### Current-source memory-detail and inbox-drop build — 2026-12-30

Exact source commit `395da860ea12f2e7b1d1a9f9ef4d594612ecfbed` builds grapheme-safe before/after decision details and one-file JSONL drag-and-drop preflight. `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261230/package-395da86` completed with fresh-artifact validation.

- Setup: `D:/ThreadPack-Windows-Candidate-20261230/package-395da86/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,124,869 bytes**, SHA-256 `19122004FA1FA65CDBF2600C4073A3694DEB0D01F1A4231F4D8370B809BD1859`.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261230/package-395da86/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,611,144 bytes**, SHA-256 `90CE92E80D9290A16975B4FAE925C7F18924182B2B419F6197917AF2066C07ED`.

These are unsigned same-host candidate binaries. Exact-artifact install, restart, and Portable runtime smokes were **NOT RUN** for these changes. The decision-detail UI Chromium flow remains blocked before assertions by the documented trust-identity fixture; the separate inbox-drop regression passes **1/1**. No real WorkBuddy/Codex acceptance is implied.

### Current-source linked-task acceptance build — 2026-12-30

Exact source commit `e10aca9f5c7506cd65e8e4d7f014e1abf63d73ef` contains task-scoped result acceptance on the linked memory task, revision/claim fail-closed checks, and the current-vs-submitted progress review hint. `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261230/package-e10aca9` completed with fresh-artifact validation.

- Setup: `D:/ThreadPack-Windows-Candidate-20261230/package-e10aca9/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,125,884 bytes**, SHA-256 `05C49E297F49F2C9A54619C0464AF152D95B1A8B06CDF4C1E89233E799E50DB9`.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261230/package-e10aca9/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,601,831 bytes**, SHA-256 `26C45BA507E349A247CB5C61E09F791215E6750D6E3355884E29F644E1BAEFA4`.

These are unsigned same-host candidate binaries. Exact install/restart, Portable runtime and real external-client task-continuation smokes were **NOT RUN** for this source refresh. The Chromium coordination flow remains **NOT VERIFIED** because the registry ancestor ACL fixture fails before task assertions (`ancestorWriteRules=7`).

### Current-source linked-task receipt build — 2026-12-30

Exact source commit `b742f10` adds current linked-task state, revision and status to the client-scoped read-only update receipt when the accepted fact is the linked task. `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261230/package-b742f10` completed with fresh-artifact validation.

- Setup: `D:/ThreadPack-Windows-Candidate-20261230/package-b742f10/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,125,978 bytes**, SHA-256 `C3BE58A21E37E77003BDC39AB8385DF9EBFE1CA0FC48D6CC0EA03BA0956FEF26`.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261230/package-b742f10/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,630,949 bytes**, SHA-256 `97C3B9EA0B1212FE6CC33788CC63F51B549F8B2DA0F885FCEB4E03A5317B8FBF`.

Unsigned same-host candidates; exact runtime smoke, clean-machine acceptance, signing and real external-client receipt consumption remain **NOT VERIFIED**.

### Current-source review-history progress build — 2026-12-30

Exact source commit `cd9f23b` adds current-vs-submitted task progress to pending and historical candidate review cards. `npm run package:windows -- --out D:/ThreadPack-Windows-Candidate-20261230/package-cd9f23b` completed with fresh-artifact validation.

- Setup: `D:/ThreadPack-Windows-Candidate-20261230/package-cd9f23b/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,126,042 bytes**, SHA-256 `7193B71A969374439FD9D103635C07EEB06AF209400CD34FE13BCE263776DFBA`.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261230/package-cd9f23b/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,609,916 bytes**, SHA-256 `2BA69BB1ACB8CC3BD9DC9F8172256DBB8FBFFC62D8334865FB74715082AD847A`.

Exact Setup smoke passed isolated install, project creation/restart restoration, packaged MCP initialize/tools/context/task reads, token-free config download, sanitized MCP connection-log read, silent uninstall and user-data sentinel retention. Exact single-file Portable smoke passed adjacent-data persistence, protected ACL validation and the intended no-packaged-MCP boundary. These are same-host unsigned smokes; clean-machine, signing and real external-client consumption remain open.

Unsigned same-host candidates; exact runtime smoke, clean-machine acceptance, signing and real-client review-history consumption remain **NOT VERIFIED**.

### Current-source task-revision warning build — 2026-12-29

Source commit `852e01d6d5d505b4ac4606a094df1285e7006176` was built on this Windows x64 host. Web and desktop builds completed; `node scripts/package-windows-desktop.mjs --out D:/threadpack-win-852e01d` generated both NSIS Setup and single-file Portable and verified them as fresh, non-empty outputs. Npm, Electron, builder caches and temp were directed to D:. No signing certificate was configured.

- Setup: `D:/threadpack-win-852e01d/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,126,586 bytes**, SHA-256 `8E2086F6A1E8F6DB1C6D01E2E157A1C5056F305C66A64C9240AEDBCE1A2D89E6`. D-drive isolated install/start/restart/project restore, packaged MCP initialize/tools/context/task read, token-free config download, sanitized connection log, silent uninstall and user-data sentinel retention all passed.
- Single-file Portable: `D:/threadpack-win-852e01d/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,634,621 bytes**, SHA-256 `A21F4C59292F7EDFF5C36C42ECB9A5889052E8D64021F815531A40F2193B94F2`.
- The packaged ASAR contains both English and Chinese stale-revision warning strings. `desktop/smoke-portable-executable.cjs` passed for the exact Portable artifact: project state persisted across restart, the adjacent data directory ACL was protected, and the expected no-packaged-MCP boundary held.
- Reproduction: `THREADPACK_DESKTOP_SMOKE_ROOT`, `TEMP` and `TMP` pointed to dedicated D: directories. Setup ran via `node scripts/smoke-windows-installer.cjs <Setup.exe> --verify-connection-log --verify-config-download`; Portable ran via `node desktop/smoke-portable-executable.cjs <Portable.exe>`.
- Version-to-version upgrade passed using legacy Setup `D:/ThreadPack-Windows-Candidate-20261222/windows-dd69809/ThreadPack-1.7.1-Windows-x64-Setup.exe` (125,872,529 bytes; SHA-256 `06D5842C84A5197882FCC2D8936BD21D91BF1C4E0B9DD0F974D8B08A50C8B56B`) and the current Setup above. The isolated D-drive smoke created a project on `1.7.1`, upgraded to `1.7.2-rc.1`, restored the same project ID, then uninstalled while retaining a user-data sentinel. The run used `node scripts/smoke-windows-upgrade.cjs <1.7.1-Setup.exe> <current-Setup.exe>` with `THREADPACK_DESKTOP_SMOKE_ROOT`, `TEMP` and `TMP` on D:.
- These are unsigned, same-host artifacts. Clean-machine operation, all other upgrade paths, external-client configuration consumption, real WorkBuddy/Codex identity and continuation remain **NOT VERIFIED**.

### Current-source decision navigation build — 2026-12-29

Source commit `bdcba546fe5454abe069a8477c20cdeec69a4f82` was built on this Windows x64 host. `npm run package:windows -- --out D:/threadpack-win-bdcba54` completed and the packaging script verified both new, non-empty artifacts. Npm, Electron, builder caches and temporary paths were directed to D:. No code-signing certificate was configured.

- Setup: `D:/threadpack-win-bdcba54/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,126,714 bytes**, SHA-256 `E80B25224EF02D84E31E7A3DB0C41BC5CF1E297B0AEC9DDBB901284CB9B8E691`. D-drive isolated install/start/restart/project restore, packaged MCP initialize/tools/context/task reads, token-free config download, sanitized connection log, silent uninstall and user-data sentinel retention passed.
- Single-file Portable: `D:/threadpack-win-bdcba54/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,611,845 bytes**, SHA-256 `D81D09567247F3E6F8AFADD81E1C989829D12389E86BC2DDEA3AADB8A560A14F`. Exact artifact smoke passed project persistence across restart, protected adjacent-data ACL, and the intended no-packaged-MCP boundary.
- Version-to-version upgrade passed from the legacy `1.7.1` Setup above to this current Setup: the isolated D-drive smoke created a project on `1.7.1`, upgraded to `1.7.2-rc.1`, restored the same project ID, then uninstalled while retaining a user-data sentinel. Non-fatal Chromium GPU-state diagnostics appeared; the smoke exited successfully with all assertions passed.
- The packaged ASAR contains `Open related decision memory` and its Chinese, Spanish, French and Japanese translations. The source Chromium regression opens the added decision detail and focuses the exact fact; it passes **1/1**.
- Reproduction used D-drive `THREADPACK_DESKTOP_SMOKE_ROOT`, `TEMP` and `TMP`: `node scripts/smoke-windows-installer.cjs <Setup.exe> --verify-connection-log --verify-config-download`, `node desktop/smoke-portable-executable.cjs <Portable.exe>`, and `node scripts/smoke-windows-upgrade.cjs <1.7.1-Setup.exe> <current-Setup.exe>`.
- These are unsigned same-host artifacts. Clean-machine operation, signing, real WorkBuddy/Codex identity, external configuration consumption, tool calls and continuation remain **NOT VERIFIED**.

### Current-source task-result handoff build — 2026-12-30

Source commit `07f7c1c4bec332e449b8ea67ad0daa99e17faed5` was built on this Windows x64 host. `npm run package:windows -- --out D:/threadpack-win-07f7c1c` completed the Web/desktop builds and fresh-artifact validation. Npm, Electron and builder caches plus temporary paths were directed to D:; no code-signing certificate was configured.

- Setup: `D:/threadpack-win-07f7c1c/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,127,225 bytes**, SHA-256 `9C0AFAA828B07DDF93130ACFE8182973E7AA97291D9542E662FB503FE1797F61`. Exact artifact passed isolated NSIS install/start, packaged MCP startup, token-free config download, sanitized connection-log checks, silent uninstall, and user-data sentinel retention.
- Single-file Portable: `D:/threadpack-win-07f7c1c/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,613,684 bytes**, SHA-256 `DB451084309A2E6BC35D465780E3ADBF5191DFA61501E55E4A45804D58029827`. Exact artifact smoke passed project persistence across restart, protected adjacent-data ACL, and the expected no-packaged-MCP boundary.
- The smoke commands used D-drive `THREADPACK_DESKTOP_SMOKE_ROOT`, `TEMP` and `TMP`. These unsigned same-host results establish package/install and Portable storage behavior only; the new task-result route was not submitted through an installed MCP client. Clean-machine operation, signing and real WorkBuddy/Codex identity, configuration use and cross-client task continuation remain **NOT VERIFIED**.

### Required-revision package refresh attempt — 2026-12-30

Source commit `1d0e6b354e6a3b093e4afa4ddd489b0b49cd7c68` passed the Web and desktop build steps. The first NSIS archive attempt failed in 7-Zip with exit code 2 because the disk was full; this attempt did not produce validated artifacts. Its partial output under `D:/threadpack-win-1d0e6b3` was left untouched; no earlier staging or candidate package was deleted. The later successful retry and its exact artifact evidence are recorded below.

### Required-revision package retry — 2026-12-30

The same source commit `1d0e6b354e6a3b093e4afa4ddd489b0b49cd7c68` was rebuilt into a new output directory. Fresh-artifact validation succeeded. No signing certificate was configured; Npm, Electron and builder caches plus temporary paths remained on D:.

- Setup: `D:/threadpack-win-1d0e6b3-retry/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,127,252 bytes**, SHA-256 `586A4B083A95121FF00D4341ECCB022F646615441E583E8C19A7FF8BF6BA8DBC`. Exact artifact passed isolated install/launch, packaged MCP startup, token-free config download, sanitized connection-log checks, silent uninstall and user-data sentinel retention.
- Single-file Portable: `D:/threadpack-win-1d0e6b3-retry/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,638,580 bytes**, SHA-256 `BD4E69666BABAAB612115D9C4105E38472C0F78B8B3A49910E75E6D4DC1C6227`. Exact artifact smoke passed project persistence across restart, protected adjacent-data ACL and the expected no-packaged-MCP boundary.
- The exact unpacked Setup payload's `resources/mcp-server-cli.mjs` contains both the dedicated tool name and its required revision schema. This is a packaged-source inspection, not a runtime task-result invocation.
- These unsigned same-host smokes do not execute `threadpack_project_submit_task_result` through an installed external client. Clean-machine install, Authenticode signing, real WorkBuddy/Codex account identity/configuration consumption and cross-client task continuation remain **NOT VERIFIED**.

### Current-source task-state receipt package — 2026-12-30

Source commit `8cfb943721f61d0977be9f2a4a88a71492ed3422` includes the task-revision field alignment and echoes the submitted task state in the task-result receipt. `npm run package:windows -- --out D:/threadpack-win-8cfb943` passed Web/desktop build and fresh-artifact validation. Caches and temporary paths stayed on D:; no signing certificate was configured.

- Setup: `D:/threadpack-win-8cfb943/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,127,262 bytes**, SHA-256 `FB624BC161F241981200AE024BE4D8748B367295CC7487106B4A056A794608D9`. Exact Setup passed isolated install/launch, project create/restart, packaged MCP startup, token-free config download, sanitized connection-log check, silent uninstall and user-data sentinel retention.
- Single-file Portable: `D:/threadpack-win-8cfb943/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,633,048 bytes**, SHA-256 `64ED0429BDB66E4B7E76A75D97C05A6880916C1AF1FA72AFCAC0E3686F03B62D`. Exact smoke passed project persistence across restart, protected adjacent-data ACL and the expected no-packaged-MCP boundary.
- Version upgrade smoke passed from the existing `1.7.1` Setup (**125,872,529 bytes**, SHA-256 `06D5842C84A5197882FCC2D8936BD21D91BF1C4E0B9DD0F974D8B08A50C8B56B`) to this Setup: the same project ID restored after upgrade, followed by uninstall and user-data sentinel retention.
- The unpacked Setup payload contains the task-result tool, required `taskRevision` input, both task revision output fields and the task-state receipt echo. The installed MCP startup smoke did not submit a task result. These are unsigned, same-host artifacts; real WorkBuddy/Codex identity, config consumption and cross-client task continuation remain **NOT VERIFIED**.

### Terminal-task guard candidate — 2026-12-30

Source commit `7ed1f472d646f0213f34793e7c3d88430dfcd4bf` was built to a fresh D-drive output directory with `npm run package:windows -- --out D:/ThreadPack-Candidate-7ed1f47-20261230`. The Web TypeScript build, Vite build and fresh-artifact validation completed successfully. Npm, Electron, builder caches and temporary paths were directed to D:. No signing certificate was configured.

- Setup: `D:/ThreadPack-Candidate-7ed1f47-20261230/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,127,333 bytes**, SHA-256 `5BB5188DA66E8BB9210E580EB57E9599B339240150F25C01293F4EE8DA60BFE8`.
- Single-file Portable: `D:/ThreadPack-Candidate-7ed1f47-20261230/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,626,206 bytes**, SHA-256 `693D161105823B9ED6D36ECD5D79A87F3DB0455CB36283A2452FF492F4B8A7EF`.
- The exact Portable artifact passed the isolated Windows smoke: its hash-verified copy created a project, restarted and restored the same project ID from the adjacent data directory, verified the protected data ACL, and exposed no packaged MCP. The smoke root and temporary paths were on D:, and the runner removed only its own successful temporary directory.
- The exact Setup passed D-drive isolated NSIS install, Electron renderer startup, project creation/restart restoration, packaged MCP initialize/tools/list/project-context/task-context reads, and the read-only local MCP probe. Uninstall removed `ThreadPack.exe` and preserved the user-data sentinel, but the immediate remaining-file check still listed `Uninstall ThreadPack.exe`; complete installation-directory cleanup is therefore **NOT VERIFIED**. Chromium logged GPU state warnings, but the process and smoke assertions exited successfully. This synthetic local smoke did not submit a task result or validate external client identity/configuration.
- These artifacts are unsigned; real WorkBuddy/Codex identity, configuration consumption and cross-client continuation remain **NOT VERIFIED**.

### Reviewer-note MCP receipt candidate — 2026-12-30

The desktop MCP bundle was rebuilt from source commit 7ad7bf804c2af5499f9768303203c10ff14ca096. To avoid re-expanding the large Electron application payload, an isolated copy of the 7ed1f47 win-unpacked tree was made under D:/ThreadPack-Candidate-7ad7bf8-20261230/prepackaged; only resources/mcp-server-cli.mjs was replaced with the current bundle (SHA-256 C98E4702088A4AC1FC4733AEE4B533BD10B8D20AE0AC13B5EF47D0DB5AD793A4). Electron-builder then produced fresh NSIS and single-file Portable artifacts in the separate artifacts directory. The original 7ed1f47 package directory was not modified.

- Setup: D:/ThreadPack-Candidate-7ad7bf8-20261230/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; **126,127,437 bytes**, SHA-256 623BC716B391E81FD35F102B8241F0C369B3BF786F8B1D41574FD935F1C41001.
- Single-file Portable: D:/ThreadPack-Candidate-7ad7bf8-20261230/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; **113,629,372 bytes**, SHA-256 0398D79D1EF91372FE29D923184F89DC52C2D3DA211C519016A3BBE9337972A6.
- Exact Portable smoke passed project creation/restart restoration, adjacent-data ACL validation and the expected no-packaged-MCP boundary. Exact Setup smoke passed isolated D-drive install/start, project restart restoration, packaged MCP initialize/tools/list/context/task-context reads and the read-only local probe. Uninstall removed the app executable and preserved the data sentinel; the immediate directory check still found Uninstall ThreadPack.exe. GPU warnings were logged but did not fail the smoke.
- The isolated registered-client JSON-RPC receipt regression passes **2/2** on Windows when the test root uses the existing USERPROFILE ACL-safe parent and THREADPACK_MCP_TEST_CLI points at this exact bundled mcp-server-cli.mjs. It verifies that the matching client receives the multiline rejection note (preserved structurally and flattened in text) while another client's note remains hidden. The installed Setup smoke itself did not call this status tool. These unsigned same-host artifacts do not establish external WorkBuddy/Codex identity, configuration consumption or task-result continuation; the full suite and hosted Windows CI remain **NOT VERIFIED**.

### Current-source task-result history and coordination package — 2026-12-30

Source commit 1e7efb6efdf1530a2a21f485539f311ae4b485e7 was packaged with npm run package:windows -- --out D:/ThreadPack-Candidate-1e7efb6-current/artifacts. Web/desktop builds and the package script's fresh-artifact validation completed successfully. All package output, npm cache, Electron cache and temporary paths were directed to D:. No signing certificate was configured.

- Setup: D:/ThreadPack-Candidate-1e7efb6-current/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; **126,127,611 bytes**, SHA-256 198264BAFE7EE04D83DA2EE4D9E6B63A4C0B434797241637838EB3C21D969464.
- Single-file Portable: D:/ThreadPack-Candidate-1e7efb6-current/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; **113,627,712 bytes**, SHA-256 C55A62DC84F37A424DDF06762AF22FA10981062FF7C6916E1D7414A1100B2D9F.
- The exact Setup passed an isolated D-drive NSIS install/start smoke: project creation and restart restoration, packaged MCP initialize/tools/list/project-context/task-context reads, read-only local MCP probe, bounded token-free Codex config download, sanitized MCP connection-log read, silent uninstall with no files remaining in the install directory, and user-data sentinel retention. The smoke now invokes the registered `/currentuser` uninstall mode and waits for asynchronous directory cleanup; GPU warnings were logged but did not fail the assertions.
- The exact Portable passed an isolated single-file smoke: it created and restored the same project under its adjacent data directory, verified the protected data ACL, and exposed the expected no-desktop-MCP boundary. Both packages are unsigned. Clean-machine installation, hosted Windows ACL, real WorkBuddy/Codex identity/configuration consumption and cross-client continuation remain **NOT VERIFIED**.

### Current-source latest-task-result package — 2026-12-30

Source commit 92275a181609fb4bae09144403737b4bb2feb49e was packaged with npm run package:windows -- --out D:/ThreadPack-Candidate-92275a1-current/artifacts. Web/desktop builds and fresh-artifact validation completed successfully; npm, Electron, builder caches and temporary paths were directed to D:.

- Setup: D:/ThreadPack-Candidate-92275a1-current/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; **126,127,625 bytes**, SHA-256 CFBB4C23D61B3190EBB4635DF79756F3E41DF9BF8A6CC58EA7B5B12458280A20. Exact Setup smoke passed isolated install/start, project creation and restart restoration, packaged MCP initialize/tools/list/project-context/task-context reads, read-only local MCP probe, bounded token-free Codex config download, sanitized connection-log read, silent uninstall with no remaining install files, and user-data sentinel retention.
- Single-file Portable: D:/ThreadPack-Candidate-92275a1-current/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; **113,636,329 bytes**, SHA-256 A5FBED1D9212BA95BAA19973178E444927A8CB021087F44C6F63F7993D68FE60. Exact smoke passed adjacent-data project creation/restart restoration, protected data ACL validation and the expected no-desktop-MCP boundary.
- These are unsigned same-host synthetic package checks. The new latestTaskResult source contract is included in the binaries, but the installed smoke did not submit or consume a reviewed task result through a real external client. WorkBuddy/Codex identity/configuration consumption, cross-client continuation, clean-machine installation, hosted Windows ACL and authorized release remain **NOT VERIFIED**.

### ACL-safe authenticated launcher probe — 2026-12-30

The existing Windows authenticated launcher probe was run with THREADPACK_MCP_PROBE_TEST_ROOT set to the current user's profile root, which is the ACL-safe fixture boundary used by the registry policy. TEMP, TMP, TMPDIR and the npm cache were redirected to D:/threadpack-validation; no D-drive ancestor ACL was relaxed.

- npx tsx --test --test-name-pattern='Windows authenticated launcher probe verifies a read-only shared snapshot' tests/mcp-client-probe.test.ts passed **1/1** in **42.2 seconds**. The probe created a DPAPI-protected credential, launched the bundled authenticated PowerShell MCP launcher, performed the read-only snapshot continuation, checked the authenticated local principal receipt and removed its isolated fixture.
- This is positive local synthetic DPAPI/launcher evidence only. It does not establish a real WorkBuddy/Codex account identity, external configuration consumption, model tool call, cross-client continuation, hosted Windows ACL execution, signing, clean-machine installation or authorized release; those remain **NOT VERIFIED**.

### Current-source coordination progress summary package — 2026-12-30

Source commit ec45541faea90fd771d8a3423b4e9929e33e496c was packaged with npm run package:windows -- --out D:/ThreadPack-Candidate-ec45541-current/artifacts. Web/desktop build and fresh-artifact validation completed successfully; npm, Electron, builder caches, and temporary paths were directed to D:. The packaged app.asar contains both English and Simplified Chinese latest-task-result UI labels.

- Setup: D:/ThreadPack-Candidate-ec45541-current/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; **126,127,830 bytes**, SHA-256 5A5A3C6019F4EB42EBDAB05EFE5649C957E0E0D8122F59F2715382EEC463B8F3. Exact Setup smoke passed isolated install/start, project creation and restart restoration, packaged MCP initialize/tools/list/context/task reads, read-only local probe, bounded token-free Codex config download, sanitized connection-log read, uninstall with no remaining install files, and user-data sentinel retention.
- Single-file Portable: D:/ThreadPack-Candidate-ec45541-current/artifacts/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; **113,625,396 bytes**, SHA-256 0BE5187E3C55855D20AB99C112CA33227E97DC98EBF802EB0A8A562FEC52E571. Fresh-artifact validation passed, but the exact Portable runtime smoke exited 1 before writing a result or creating adjacent data. Its isolated diagnostics directory remains at D:/ThreadPack-Candidate-ec45541-current/smoke-portable/threadpack-single-file-portable-smoke-6BCtaN; no matching recent Windows Application Error/Windows Error Reporting event was found. Cause is **NOT ISOLATED**; this Portable runtime is **NOT VERIFIED** and must not inherit the prior source artifact smoke result.
- Both outputs are unsigned same-host artifacts. The coordination card UI has typecheck/package-inclusion evidence only; the task-coordination browser flow remains blocked before assertions by its existing trust-identity fixture. Real external-client identity/configuration/tool calls/continuation, clean-machine behavior, hosted ACL execution and authorized release remain **NOT VERIFIED**.
- The exact packaged MCP CLI bundle was also run directly with a synthetic confirmed task; threadpack_project_task_context returned latestTaskResult null and an empty client-scoped history. This verifies the packaged read-only/null branch, not a registered authenticated client or a reviewed non-null receipt.
- A follow-up exact Setup smoke after adding an explicit latestTaskResult === null assertion failed at the installed app second spawnSync with Windows EFTYPE, before reaching that MCP assertion. No result was written; this attempt is NOT VERIFIED and is not counted as a product failure or pass. The earlier exact Setup smoke for this artifact had completed its MCP task-context read, while the direct bundled-CLI check above asserts the new null field.

### Portable smoke diagnostic persistence — current source

The single-file Portable smoke runner now writes bounded `smoke-diagnostics.json` records in its newly protected isolated directory, including stage, executable hash, exit code/signal/timeout, capped stdout/stderr, and (on the next packaged run) a bounded Electron log file. The persistence/bounds and symlink-refusal helper regressions pass **2/2**. A fresh Portable-only candidate from runtime source b0d9ee2 was built at D:\ThreadPack-Candidate-b0d9ee2-pack\portable-only\ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe (**113,614,586 bytes**, SHA-256 8046e8f0c0399ba5f284a01a254efc9a44cae37a199f8b74a54e7638ff247385). Its first exact smoke exited **1** at first-launch; a retry with ELECTRON_ENABLE_LOGGING=1 exited **2**, both before adjacent data or a smoke receipt appeared, with no captured child output and no matching recent Windows Application Error/WER event. Cause remains **NOT ISOLATED**; this exact Portable is **NOT VERIFIED**. After adding --enable-logging=file and log-file capture to the runner, its next attempt stopped at ENOSPC while copying the executable into a fresh isolated smoke directory (D: had about 167 MB free); the application was not launched in that attempt. Failure records remain in the D-drive smoke-root. Runner syntax, focused packaging contracts **2/2**, diagnostic-helper tests **2/2**, and npm run check pass. Exact runtime validation with enhanced Electron log capture remains open; Setup was not rebuilt in this slice.

### Portable app-process isolation follow-up — 2026-12-30

With D: space replenished, the exact retained b0d9ee2 Portable was run once more under the protected diagnostics runner. It again exited **1** at first-launch. The runner saved the exact executable SHA and exit status, but the Electron log file was not created; this executable predates the new in-app phase-trace instrumentation. In contrast, the same build's `win-unpacked\ThreadPack.exe` passes `desktop/smoke-installed.cjs --require-mcp`: two UI launches restore the same project ID, and the bundled read-only MCP process completes initialize, tools/list, project-context and task-continuation reads. An earlier invocation without `--require-mcp` was invalid for this harness and failed its MCP step because no synthetic backup had been prepared; the corrected invocation is the valid result.

The source now writes a restricted `smoke-app-trace.jsonl` containing only fixed startup phase names, elapsed milliseconds and optional numeric error codes, only when the trace and smoke-result files share the protected run directory. It has not yet been packaged or exercised in the single-file Portable; that package remains **NOT VERIFIED**. The unpacked-host result narrows the observed failure to the single-file Portable launch path or its environment, but does not identify the cause.

The runner now separates the Portable wrapper's extraction `TEMP`/`TMP` directory from the protected executable/data directory. This was tested against the retained b0d9ee2 artifact with both a protected temp directory and a normal D-drive temp directory; each exact attempt still exited **1** at first-launch with no app trace, Electron log or child output. The source change is therefore a diagnostic/isolation improvement, not a runtime fix; a newly packaged instrumented Portable is still required to observe the startup phase trace.

### Windows package cache drive alignment — 2026-12-30

The package wrapper now sets electron-builder's supported `ELECTRON_BUILDER_CACHE` to `.electron-builder-cache` beside the selected package output directory. It also gives the Builder subprocess a unique `TEMP`/`TMP` directory inside that selected output and removes only that exact directory after the subprocess exits. This keeps builder downloads, cache and temporary files on the output volume for both default output and explicit `--out` packaging, without moving or deleting existing user caches. The focused path/environment contract test passes **1/1** and `npm run check` passes. No Windows artifacts were built in this check; current D: free-space headroom remains insufficient for a full Setup/Portable build, so this is not package validation.

### Earlier Setup and Portable smoke — source 2695aa7 — 2026-12-30

The exact packages below were built from candidate source commit `2695aa77a96418b935a81abb6f96a35f78335f2a`:

- Setup: `C:/Users/30317/AppData/Local/ThreadPack/release-candidate/2695aa7/packages/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,134,026 bytes**, SHA-256 `69921CB7BD89B4E41FCCE9F6C43C1DA6779A2D1199F9E42A68EF69002957DA62`.
- Single-file Portable: `C:/Users/30317/AppData/Local/ThreadPack/release-candidate/2695aa7/packages/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,631,438 bytes**, SHA-256 `B2CCF6DF95590E0F7093A6A48F46704A106AB25DC1EF7F2D175317C32C52F167`.
- The exact Setup passed an isolated current-user NSIS install/start/uninstall smoke. It created a project, restored the same project after restart, ran the packaged read-only MCP initialize/tools/list/project-context/task-context probe, removed the isolated install files, and preserved the smoke user-data sentinel.
- The exact Portable passed an isolated single-file smoke: it created and restored the same project under its adjacent data directory, verified the protected data ACL, and exposed the expected no-desktop-MCP boundary.
- These are same-host local package checks, not clean-machine or real WorkBuddy/Codex identity/configuration/continuation acceptance. Both packages are unsigned; signing and formal release remain open.

### Windows package intermediate cleanup — 2026-12-30

The Windows package wrapper now accepts the --clean-intermediates option after artifact validation. It removes only the output-local win-unpacked and .icon-ico directories, and preserves Setup/Portable executables plus update metadata. The default remains unchanged because the candidate workflow consumes win-unpacked to prepare the directory Portable Bundle. The focused desktop-packaging.test.ts suite passes 28/28 and npm run check passes. At this point the flag had only been tested with isolated synthetic output; the current-source package build below later exercised it against actual built artifacts.

### Current-source Setup and Portable refresh — 2026-12-30

Source 91142bca2d6e67335ae70ff27c43055d84347781 was rebuilt on this Windows x64 host using the Web/desktop build and Windows packaging pipeline. Both newly generated artifacts passed the package wrapper's freshness/non-empty validation:

- Setup: D:/ThreadPack-Candidate-91142bc/packages/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; **126,135,756 bytes**, SHA-256 C499E7D0A4BA481341C836B6830029397BECD573CB9BF5114903061598A418F7.
- Single-file Portable: D:/ThreadPack-Candidate-91142bc/packages/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; **113,645,417 bytes**, SHA-256 7F3E51FE26EDF79A9E041FE513AF8A32CAF1293CFCB2A2DFF8C00D044B7BEBA8.
- The exact Setup passed isolated D-drive current-user installation, app launch, project creation/persistence, packaged read-only MCP/configuration/log probes, silent uninstall, and user-data sentinel retention. The exact Portable passed project persistence in its adjacent data directory, protected ACL verification, and its intended no-desktop-MCP boundary.
- The clean-intermediates option removed win-unpacked, .icon-ico, and the run-owned temporary directory. The D-drive Electron Builder cache remains at **30,967,180 bytes** for future candidate builds. The artifacts are unsigned; this is same-host evidence, not a historical-version upgrade, clean-machine, real WorkBuddy/Codex, or release-authorization acceptance.

### Earlier current-source Setup and Portable smoke — 2026-12-30

Current candidate source commit 2829212df9f03cd0bdabf48f55ddebdacec21c1a was built with npm run package:windows -- --out D:/ThreadPack-Candidate-2829212/packages --clean-intermediates. Fresh-artifact validation succeeded, and the cleanup flag removed win-unpacked and .icon-ico after both deliverable executables were produced.

- Setup: D:/ThreadPack-Candidate-2829212/packages/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; **126,134,299 bytes**, SHA-256 **7DD2AA556F2929FDCF7019F4BDB883C8AC0B3BB85C325A252DEAEA5FFD8D5FA0**. The exact file passed isolated current-user install/start/restart, local packaged MCP read-only probe, silent uninstall, and user-data sentinel retention.
- Single-file Portable: D:/ThreadPack-Candidate-2829212/packages/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; **113,640,863 bytes**, SHA-256 **983BA3B10D2B076F8DEB76767F5B187882493455159E76A0F5C034D5B1D49D21**. The exact file passed project create/restart under adjacent data, protected data ACL verification, and the expected no-desktop-MCP boundary.
- The exact Setup also passed an isolated same-version over-install smoke: project identity restored after reinstall and user data remained after uninstall. This exercises reinstall retention, not an older-to-newer version transition.
- The builder reported that no code-signing certificate is configured. These are same-host local package smokes, not clean-machine, real WorkBuddy/Codex identity/configuration/continuation acceptance, or formal release evidence.
- After both smokes, the run-owned D-drive Builder cache and temporary smoke root were removed; the two executables and small updater metadata remain.

### Current-source package refresh and smoke — source 467dacfc — 2026-12-30

The exact candidate at source commit `467dacfc688cf476c5d1295a643b36834ad8fb80` passed the new read-only Windows preflight (Windows x64, Node `v24.14.1` meeting `>=20.19.0`, Electron `45.6.1` matching the manifest, and at least 4 GiB available on output, temp and builder-cache volumes). The package wrapper built both current Setup and single-file Portable to the new, previously absent D-drive output directory `D:/ThreadPack-Candidate-91142bc/packages-467dacf`. The run used D-drive npm/TEMP/TMP/Builder cache paths and `--clean-intermediates`; the wrapper removed its exact temporary Builder directory and verified `win-unpacked` and `.icon-ico` absent after packaging.

- Setup: `D:/ThreadPack-Candidate-91142bc/packages-467dacf/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,136,068 bytes**, SHA-256 `B2E145C23C8FF72952DBB53F3AE3CC1C12FEAE95FDFAD62E004634CCB8E93DFF`. Its exact isolated current-user install/launch/uninstall smoke passed; the project persisted across app restarts, packaged MCP/config and sanitized connection-log checks passed, installed app files were removed, and the user-data sentinel remained.
- Single-file Portable: `D:/ThreadPack-Candidate-91142bc/packages-467dacf/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,646,110 bytes**, SHA-256 `864C6CB00E4122C009AFF3B4468CCB02CC681C0A3F9825A40D45A469BC2EDBBD`. Its exact smoke stored/restored a project under the adjacent `data` directory, verified the protected data ACL and confirmed the intended no-desktop-MCP boundary.
- The artifacts are unsigned and were exercised on the build host only. This does not establish clean-machine, older-to-newer upgrade, Authenticode, hosted Windows ACL or real WorkBuddy/Codex identity/configuration/continuation acceptance. The smoke output root and its temporary test/tool caches remain under the dedicated D-drive path `D:/ThreadPack-Candidate-91142bc/snapshot-read-clock-f920b8785a484d648a6fc5ba4156a90c`; its file-specific cleanup command was rejected by host policy, so no workaround was attempted. The independent `.electron-builder-cache` is retained and must not be confused with deliverable artifacts.

### Current-source refresh with task handoff UI — source 90d1280 — 2026-12-30

Source commit `90d1280d618371608beec22fdd499a850a804e44` adds the localized one-task untrusted snapshot and manual-copy fallback. The Windows preflight passed for a new D-drive output path and the package wrapper rebuilt both current 1.7.2-rc.1 targets with `--clean-intermediates`; the exact Builder temp, `win-unpacked` and `.icon-ico` paths were removed by the wrapper after validation.

- Setup: `D:/ThreadPack-Candidate-91142bc/packages-90d1280/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,136,609 bytes**, SHA-256 `9B20CF6E82A66F5DBB92DCB9EC1569B05FAFA9AF768EF7C96685C63063A1F286`. The exact isolated install/launch/uninstall smoke passed with project persistence, packaged MCP/config/log probes and user-data sentinel retention.
- Single-file Portable: `D:/ThreadPack-Candidate-91142bc/packages-90d1280/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,620,462 bytes**, SHA-256 `A951572815638680060A26E6C71660EB1E65D16E887B59177C441C72927F1DF5`. The exact smoke passed adjacent-data project persistence, protected ACL and the intended no-desktop-MCP boundary.
- The packages are unsigned same-host candidates. These smokes do not independently exercise the new task-copy UI inside the packaged app, older-version upgrade, clean-machine install, hosted ACL, real WorkBuddy/Codex identity/continuation or owner-authorized release. The reused dedicated D-drive test root still holds approximately 11.9 MB; a file-specific cleanup attempt was previously rejected by host policy and was not bypassed.

### Current-source refresh with serialized task-copy writes — source 922863c — 2026-12-30

Source commit `922863cbaa4a7623cf81a6f0651a8b14542c0861` now serializes in-flight single-claim clipboard writes to avoid out-of-order rapid copies. The D-drive Windows preflight passed, then the wrapper built and validated fresh Setup and Portable outputs using `--clean-intermediates`; its exact Builder temp, `win-unpacked` and `.icon-ico` directories were removed.

- Setup: `D:/ThreadPack-Candidate-91142bc/packages-922863c/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,136,841 bytes**, SHA-256 `3C0AA60BFBDA1A8943780CEAD147252983E7107B581C58F8704D61321A559519`. Exact isolated Setup install/launch/uninstall smoke passed, including project persistence, packaged MCP/config/log probes and user-data sentinel retention.
- Single-file Portable: `D:/ThreadPack-Candidate-91142bc/packages-922863c/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,639,201 bytes**, SHA-256 `B2FEB2A9B3E5F54DD5533F844A384FDEAC885104ED5AFDDE8C5D3B85BBAB1E40`. Exact Portable smoke passed project persistence in adjacent data, protected ACL and intended no-desktop-MCP boundary.
- These packages are unsigned same-host artifacts. Their smoke does not independently exercise the packaged task-copy flow or verify clean-machine, older-version upgrade, hosted Windows ACL, real WorkBuddy/Codex identity/continuation or owner-authorized release. The dedicated D-drive test root retains approximately 11.9 MB because prior cleanup was rejected by host policy; no bypass was attempted.
- Same-version over-install on the exact Setup also passed using `node scripts/smoke-windows-upgrade.cjs <Setup.exe>`: the project created before reinstall restored with the same ID and the user-data sentinel remained after uninstall. This is reinstall-retention evidence only; the historical `1.7.1` Setup is unavailable in the known local artifact paths, so a `1.7.1` → `1.7.2-rc.1` transition was not run for this artifact.

### Current-source Windows deliverables — 2026-12-31

Built from candidate source commit 14dfcecebafa864267280e2959d81e9e3cd97dcd into the previously absent D-drive output root D:/ThreadPack-Windows-Candidate-20261231-14dfcec. The read-only preflight passed on Windows x64 with Node v24.14.1, Electron 45.6.1 and at least 5 GB available on output, temp and cache paths. The package wrapper used --clean-intermediates; its exact Builder temp and win-unpacked directory were removed after validation. The 31 MB Electron Builder cache is retained in the dedicated D-drive candidate root for reuse.

- Setup: D:/ThreadPack-Windows-Candidate-20261231-14dfcec/release/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; 126,142,898 bytes, SHA-256 178D2A5EF99B51204E411ECC2693663068A49B5436995AEFA16C318A677586E7. The exact Setup passed isolated current-user install, launch, project creation and restart persistence, packaged MCP initialize/tools/list/project-context/task-continuation reads, token-free Codex configuration download, uninstall and user-data sentinel retention.
- Single-file Portable: D:/ThreadPack-Windows-Candidate-20261231-14dfcec/release/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; 113,652,097 bytes, SHA-256 A6AA786F1FAA521B50F5B0C91AE8662BDB024D53EB72329025DABB4697061EEC. Its exact smoke passed project persistence under the adjacent data directory, protected ACL validation and the intentional no-desktop-MCP boundary. The output root retained no smoke-profile directories after the passing run.
- Both artifacts are unsigned and tested only on the build host. They do not establish clean-machine installation, historical-version upgrade, Authenticode, hosted Windows ACL or real WorkBuddy/Codex identity, configuration consumption or cross-client continuation. Formal distribution remains owner-authorized.
- The output directory also contains SHA256SUMS.txt; its two entries were recomputed from the exact Setup and Portable files and verified against the manifest.

### Current-source Windows deliverables — source 5b3aa13 — 2026-12-31

Built from candidate source 5b3aa1376ac0f81e4bc56eb11d4ae58c872e10d7 in the new D-drive output root D:/ThreadPack-Windows-Candidate-20261230-5b3aa13. The read-only preflight passed on Windows x64 with Node v24.14.1, Electron 45.6.1 and at least 5 GiB available on output, temp and cache paths. The wrapper used --clean-intermediates and removed its exact Builder temp, win-unpacked and .icon-ico paths.

- Setup: D:/ThreadPack-Windows-Candidate-20261230-5b3aa13/release/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; 126,143,117 bytes, SHA-256 98ED0B3A16F5D55334619EC04C77337DB063A4579C577E189DC6F2C06C6F7AFA. Exact isolated current-user install, project restart persistence, packaged MCP initialize/tools/list/context/task reads, token-free Codex config download, sanitized connection-log observation, uninstall and user-data sentinel retention passed.
- Single-file Portable: D:/ThreadPack-Windows-Candidate-20261230-5b3aa13/release/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; 113,645,310 bytes, SHA-256 20130CADFF1AD59616EFBB69E2F780C3AA38AA615C9FE3A8C69AB89F2FB32932. The dedicated single-file harness verified the copied executable hash, adjacent data creation, project restart persistence, protected data ACL and no-desktop-MCP boundary. The exact package bytes are exercised via a hash-verified copy in an isolated protected smoke directory.
- The release folder includes SHA256SUMS.txt for the two exact executables; both entries were rehashed and matched.
- A separate generic smoke invocation against the direct Portable path timed out after 120 seconds without a receipt; it is not counted as a pass. The dedicated single-file Portable harness subsequently passed. The timed-out invocation left 946,839,376 bytes in three temporary entries under D:/ThreadPack-Windows-Candidate-20261230-5b3aa13/temp. Exact-path cleanup was rejected by host policy and was not bypassed. The 2,758,680-byte Node compile cache and 30,967,180-byte Electron Builder cache remain in the same candidate root.
- Both artifacts are unsigned and exercised only on the build host. Clean-machine installation, historical-version upgrade, Authenticode, hosted Windows ACL, real WorkBuddy/Codex identity/configuration/continuation, and owner-authorized formal release remain open.

### Current-source Windows deliverables — source 06d9a07 — 2026-12-31

Built from candidate source 06d9a0791be5c15cee5b8c4184091490c81c820f in the new D-drive output root D:/ThreadPack-Windows-Candidate-20261231-06d9a07. The preflight passed on Windows x64 with Node v24.14.1, Electron 45.6.1 and at least 5 GiB available on output, temp and cache paths. The package wrapper removed its exact Builder temp, win-unpacked and .icon-ico intermediates.

- Setup: D:/ThreadPack-Windows-Candidate-20261231-06d9a07/release/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; 126,143,509 bytes, SHA-256 B90A1D67BB04690486F344DB876DC2833A984AA761FBAD3CF02E35CD5AE41BA4. Exact isolated current-user install/restart/uninstall passed with project persistence, packaged MCP initialize/tools/list/context/task reads, token-free Codex config download, sanitized connection-log observation and user-data sentinel retention.
- Single-file Portable: D:/ThreadPack-Windows-Candidate-20261231-06d9a07/release/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; 113,641,422 bytes, SHA-256 FE41417D5EB262B3565A9E36A1E2BA0A5AD84935E3A2754F1AD937FBFDC9A785. The dedicated single-file harness passed on a hash-verified copy, confirming adjacent data creation, restart persistence, protected ACL and no-desktop-MCP boundary.
- SHA256SUMS.txt contains the two exact executable hashes; both entries were recomputed and matched after the smoke runs. The smoke directory contains no files after successful cleanup.
- The dedicated temp directory retains one 223,954-byte NSIS ~nsu.tmp artifact. Exact-path deletion has been rejected by host policy in this workspace, so it remains untouched; the 30,967,180-byte Electron Builder cache is retained for reuse. No alternate cleanup path was used.
- Both artifacts are unsigned and exercised only on the build host. Clean-machine installation, historical-version upgrade, Authenticode, hosted Windows ACL, real WorkBuddy/Codex identity/configuration/continuation and owner-authorized formal release remain open.

### Current-source Windows deliverables — source 1b4f93f — 2026-12-31

Built from candidate source commit `1b4f93f612e61dc4bf2f403357a5263b91d50aac` into `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-1b4f93f` with `npm run package:windows -- --out <absolute-D-drive-output> --clean-intermediates`. The package command ran the current web/TypeScript build and Electron 45.6.1 x64 packaging on Windows x64. It validated fresh artifacts and removed the output-local `win-unpacked`, `.icon-ico` and exact Builder temp paths. `SHA256SUMS.txt` was recomputed from both exact executables and verified.

- Setup: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-1b4f93f/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,144,164 bytes**, SHA-256 `4B09AD3B4902D636C0C8416662DE0D153A1BE773E7C70087210951424D7640A8`. Exact isolated install/restart/uninstall passed, including same-project persistence, packaged MCP initialize/tools/list/context/task reads, token-free Codex configuration download, sanitized connection-log observation and user-data sentinel retention.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-1b4f93f/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,644,194 bytes**, SHA-256 `D464B6921D117E94FD253EEC5D85A9EE9EE065FE424CF300260A704A09817E27`. The exact-artifact smoke passed adjacent data creation/restart persistence, protected ACL validation and the intentional no-desktop-MCP boundary.
- Both artifacts are unsigned and tested only on this build host. This does not establish clean-machine installation, historical-version upgrade, Authenticode, hosted Windows ACL or real WorkBuddy/Codex identity/configuration/continuation. Formal distribution remains owner-authorized.
- The package wrapper cleaned its declared intermediates. Host policy rejected cleanup of the exact run-owned outer temp folder (2,982,682 bytes), empty smoke root and `builder-debug.yml` (6,879 bytes); they remain under the same D-drive candidate root, and no alternate cleanup method was used. The `latest.yml` and Setup blockmap remain with the deliverable executables.

### Current-source Windows deliverables — source 42f1185 — 2026-12-31

Built from candidate source commit `42f1185dcf4b39897c9f252be620a1fc184973ed` into `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-42f1185` with `npm run package:windows -- --out <absolute-D-drive-output> --clean-intermediates`. The current web/TypeScript build and Electron 45.6.1 x64 package build completed on Windows x64. The wrapper removed its exact Builder temp plus `win-unpacked` and `.icon-ico` intermediates. `SHA256SUMS.txt` was recomputed from both exact executable files and each entry reverified.

- Setup: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-42f1185/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,144,366 bytes**, SHA-256 `031E54ADE17DAC0F0B72D2B2D627498B7FE0F71B5D799A3C358152C76E863048`. Exact isolated current-user install/restart/uninstall passed with project persistence, packaged MCP initialize/tools/list/context/task reads, token-free Codex config download, sanitized connection-log observation and user-data sentinel retention.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-42f1185/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,613,719 bytes**, SHA-256 `90EAF549751C77E99D40C0B69949B52CA120DDD50B822FAD611A58BF358DAC87`. Exact-artifact smoke passed adjacent data creation/restart persistence, protected ACL validation and the intentional no-desktop-MCP boundary.
- Both artifacts are unsigned and tested only on this build host. They contain the source-session citation search UI, but this does not establish clean-machine installation, historical-version upgrade, Authenticode, hosted Windows ACL or real WorkBuddy/Codex identity/configuration/continuation. Formal distribution remains owner-authorized.
- The exact output root contains only deliverables, update metadata, the Setup blockmap, SHA manifest and 6,879-byte Builder debug log; no smoke profile directories remain. The reused D-drive temp directory remains at 2,982,682 bytes, unchanged during this build/smoke because Node compile caching was disabled.

### Windows candidate deliverables — source 1f99d1e — 2026-12-31

Built from candidate source commit `1f99d1e48692f9dc37afd6d79ea2753478eced70` into `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-1f99d1e-final` with `npm run package:windows -- --out <absolute-D-drive-output> --target all --clean-intermediates`. The Windows x64 build ran TypeScript, Vite and Electron 45.6.1 packaging. The packaging wrapper removed its exact temporary directory, `win-unpacked` and `.icon-ico` intermediates. A `SHA256SUMS.txt` manifest covers the two exact executables.

- Setup: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-1f99d1e-final/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,144,958 bytes**, SHA-256 `4B004B87808C3575C38DE2554779763C05F565A742892556C86D6831705A519D`. Exact current artifact passed isolated install, restart/project persistence, packaged MCP initialize/tools/list/context/task reads, token-free Codex configuration download, sanitized connection-log observation, uninstall and user-data sentinel retention.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-1f99d1e-final/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,646,549 bytes**, SHA-256 `E490A7FCFA10FDC899BBAD64C2004E1E8F03C9E7E5C3D2020C21BD89364BAE9A`. Exact-artifact smoke passed adjacent data creation/restart persistence, protected ACL validation and the intentional no-desktop-MCP boundary.
- Both executables are unsigned and were tested on this build host only. The known historical `1.7.1` Setup path was absent, so version-to-version upgrade, clean-machine install, Authenticode, hosted Windows ACL and real WorkBuddy/Codex identity/configuration/continuation remain **NOT VERIFIED**. Formal distribution remains owner-authorized.
- The final directory also retains the 388-byte `latest.yml`, 133,100-byte Setup blockmap and 6,885-byte `builder-debug.yml`. A first packaging attempt pointed `TEMP` at its output and left a 2,758,728-byte Node compile-cache directory in the sibling `packages-1f99d1e` path; the successful build used the separate existing D-drive temp root. The failed-run cache and earlier small Playwright traces remain; the host had rejected the exact Playwright cleanup request, and no alternate deletion method was used. D: had 65.8 GB free at final follow-up.

### Current-source Windows deliverables — source 81ca2a2 — 2026-12-31

Built from candidate source commit `81ca2a2` into `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-81ca2a2` with `npm run package:windows -- --out <absolute-D-drive-output> --target all --clean-intermediates`. TypeScript, Vite and Electron 45.6.1 x64 Windows packaging completed. The wrapper removed its exact Builder temp, `win-unpacked` and `.icon-ico` intermediates. `SHA256SUMS.txt` covers the two exact executables and both hashes were reverified.

- Setup: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-81ca2a2/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,144,929 bytes**, SHA-256 `88D0F5149431F9E01E4B1E95677A9D0D2FAA6A30CD5E2224CE8886143C5122FC`. Exact current artifact passed isolated install, project persistence after restart, packaged MCP initialize/tools/list/context/task reads, token-free Codex configuration download, sanitized connection-log observation, uninstall and user-data sentinel retention.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-81ca2a2/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,643,160 bytes**, SHA-256 `C50812EAC9758B8DCFFE0F83431504184563D9B1BD93CD3BB6558710E7253444`. Exact-artifact smoke passed adjacent data creation/restart persistence, protected ACL validation and the intentional no-desktop-MCP boundary.
- Both executables are unsigned and tested on this build host only. The known historical `1.7.1` Setup path was absent; version-to-version upgrade, clean-machine install, Authenticode, hosted Windows ACL and real WorkBuddy/Codex identity/configuration/continuation remain **NOT VERIFIED**. Formal distribution remains owner-authorized. The output directory contains the two executables, `SHA256SUMS.txt`, 388-byte `latest.yml`, 133,075-byte Setup blockmap and 6,879-byte `builder-debug.yml`; no build or smoke subdirectories remain. D: had 65.3 GB free after verification. Previously recorded small failed-run caches and Playwright outputs remain under the host cleanup restriction; no alternate deletion method was used.

### Current-source Windows deliverables — source af4ae91 — 2026-12-31

Built the latest source into `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-af4ae91-final`. `npm run package:windows -- --out <absolute-D-drive-output> --target portable --clean-intermediates` ran TypeScript, Vite and Electron 45.6.1 x64 packaging; the exact Setup from the same source commit was copied from its completed Setup build. `SHA256SUMS.txt` contains the two executable hashes and both were rechecked.

- Setup: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-af4ae91-final/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,145,052 bytes**, SHA-256 `615090B2DBE33B177D53A3F2F640C90AC15FAC9E53B0582A7807C6FE4BCE3B1A`. The exact Setup passed isolated install, restart/project persistence, packaged MCP initialize/tools/list/context/task reads, token-free Codex configuration download, sanitized connection-log observation, uninstall and user-data sentinel retention. The smoke ran in the existing C-drive Temp root and removed its dedicated profile.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-af4ae91-final/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,638,892 bytes**, SHA-256 `AF9581BF02859F328FAE664292D17FBB138BD561924C1A5970021B79025540C2`. Exact-artifact smoke passed adjacent data creation/restart persistence, protected ACL validation and the intentional no-desktop-MCP boundary. Its dedicated D-drive smoke directories were cleaned by the smoke script.
- Both executables are unsigned and tested on this build host only. The known historical `1.7.1` Setup path was absent, so version upgrade, clean-machine install, Authenticode, hosted Windows ACL and real WorkBuddy/Codex identity/configuration/continuation remain **NOT VERIFIED**.
- The package directory contains only the two executables, `SHA256SUMS.txt`, Setup blockmap and 6,885-byte builder log. A separate interrupted first build remains at `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-af4ae91`, containing the already-smoke-tested Setup plus build intermediates. An exact cleanup request was rejected by host policy, so that directory was preserved and no alternative deletion method was used. D: showed 63.4 GB free at the final read-only check.

### Clean intermediates after interrupted Windows packaging — 2026-12-31

The Windows package wrapper now registers cancellation handlers and terminates the Electron Builder child process tree on SIGINT/SIGTERM before cleanup. With `--clean-intermediates`, the `finally` path removes only `win-unpacked`, `.icon-ico`, the exact builder temp directory, and matching NSIS `.7z` archives whose modification time is at or after this run's start. Older archives, unrelated files and final Setup/Portable artifacts are preserved. The NSIS archive cleanup is limited to the exact `threadpack-*-x64[-N].nsis.7z` naming pattern and rejects reparse points/non-files.

- The focused desktop-packaging cleanup tests pass **2/2**, including preservation of an older same-name archive and unrelated `.nsis.7z` content; `npm run check` passes. This verifies cleanup selection and wrapper wiring, not a live cancelled Electron Builder process-tree integration. The interrupted `packages-af4ae91` output remains because the host rejected the precise cleanup request; this code change does not claim that old run was cleaned.

### Current-source Windows deliverables — source 89a3aab — 2026-12-31

Built from candidate source commit `89a3aab` into `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-89a3aab` with `npm run package:windows -- --out <absolute-D-drive-output> --target all --clean-intermediates`. TypeScript, Vite and Electron 45.6.1 x64 packaging completed; the wrapper removed `win-unpacked`, `.icon-ico` and its exact Builder temp. `SHA256SUMS.txt` contains both exact executable hashes; each was rechecked.

- Setup: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-89a3aab/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,145,652 bytes**, SHA-256 `AA5A43998E53DD2F68EAB93DD21173EDF53237230A88F6D096824301B7E6787B`. Exact current artifact passed isolated install, restart/project persistence, packaged MCP initialize/tools/list/context/task reads, token-free Codex configuration download, sanitized connection-log observation, uninstall and user-data sentinel retention. Smoke used the existing D-drive temp root and removed its isolated profile.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-89a3aab/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,631,841 bytes**, SHA-256 `3272A6FD65F047F5B1859995E78F30F80653D5CC0D38C7D64BD8B5FC4DF5393A`. Exact-artifact smoke passed adjacent data creation/restart persistence, protected ACL validation and the intentional no-desktop-MCP boundary.
- Both executables are unsigned and tested on this build host only. Historical-version upgrade, clean-machine install, Authenticode, hosted Windows ACL and real WorkBuddy/Codex identity/configuration/continuation remain **NOT VERIFIED**. The output directory contains only deliverables, update metadata, SHA manifest, blockmap and Builder log; no build/smoke subdirectories remain. The earlier interrupted `packages-af4ae91` directory remains under the documented host cleanup restriction.

### Current-source Windows deliverables — source 66695ab — 2026-12-31

Built from candidate source commit `66695abfbe3817dfceeb3839ad073aaf8b20c577` into `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-66695ab`. Both exact executable artifacts passed their local smoke checks. A `SHA256SUMS.txt` manifest was generated and both entries were verified against the executable bytes.

- Setup: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-66695ab/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`; **126,145,819 bytes**, SHA-256 `3A5B07F77C5413351B889229B69A34B2ED59F953CF7E044AD4C6D22459D95C44`. The isolated install/restart/MCP/configuration/log/uninstall smoke passed; user data sentinel remained after uninstall.
- Single-file Portable: `D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-66695ab/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`; **113,643,947 bytes**, SHA-256 `7A83C72A3AB936F23C4ACFCEF52C08D06C0E74033FF95BB681521A806939CC4A`. The exact-file smoke confirmed adjacent project-data persistence across restart, protected ACL validation, and the intentional absence of desktop MCP.
- Both executables are unsigned and were tested only on this build host. Clean-machine installation, historical-version upgrade, Authenticode, hosted Windows ACL, and real WorkBuddy/Codex identity/configuration/continuation remain **NOT VERIFIED**; this is not a formal release.
### Current-source Windows deliverables — source 8df9c88 — 2026-12-31

Built from candidate source commit 8df9c885e2090c495417f10b60474854e72e3b90. Vite production build and scripts/build-desktop.mjs completed; electron-builder 26.18.0 packaged Electron 45.6.1 x64 Setup and Portable into D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-8df9c88-final. The wrapper cleaned its temporary staging directory, win-unpacked and .icon-ico intermediates. SHA256SUMS.txt contains the verified hashes for both executables; latest.yml and the Setup blockmap remain as update metadata. The non-delivery builder-debug.yml was removed.

- Setup: D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-8df9c88-final/ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe; 126,148,270 bytes; SHA-256 28673e31b433ff5a38198638f1868f437702c482de960915d5aa4e72dc286753.
- Single-file Portable: D:/ThreadPack-Windows-Candidate-20261231-06d9a07/packages-8df9c88-final/ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe; 113,655,318 bytes; SHA-256 0fcad6dbf5f4656cd3506ef54f7fa2b2ac6ead214e30a8da59b54366aaeec407.
- Package creation and SHA-256 verification passed. The exact Setup passed isolated install/startup, core project persistence, required packaged MCP, connection-log and configuration-download checks; uninstall removed app files and retained the user-data sentinel. The exact single-file Portable smoke was attempted but timed out after 120 seconds while waiting for the extracted app to exit; its remaining ThreadPack child was stopped, so Portable runtime is NOT VERIFIED. The attempt left two SFX extraction directories of 946,692,402 bytes total plus the Setup uninstaller temp directory in the package output. Host cleanup policy rejected deleting these exact generated directories; keep this output directory quarantined and do not treat it as a clean distribution folder. Both executables are unsigned; clean-machine, historical upgrade, hosted ACL, Authenticode and real WorkBuddy/Codex acceptance remain NOT VERIFIED. This is not a formal release.

#### Follow-up Portable runtime and cleanup

The initial timeout above came from invoking the general installed-app smoke entry point for the single-file SFX; it did not provide valid Portable-mode evidence. The exact Portable file with SHA-256 `0fcad6dbf5f4656cd3506ef54f7fa2b2ac6ead214e30a8da59b54366aaeec407` subsequently passed the dedicated `desktop/smoke-portable-executable.cjs` flow: adjacent data directory, project persistence across restart, protected ACL, and no desktop MCP. The dedicated smoke's own isolated app and temp directories were removed after process exit. The earlier 946,692,402-byte extraction residue and Setup uninstaller temp remain in this quarantined output because host cleanup was denied; do not treat this folder as a clean distribution staging directory.

The smoke runner now waits for child termination after timeout and removes only its exact run-owned staging directories, retaining only bounded diagnostics when failure is confirmed. Cleanup-boundary and preservation regressions pass 4/4. The package remains unsigned and same-host evidence only; external-client acceptance and clean-machine, historical-upgrade, hosted ACL, and formal-release checks remain NOT VERIFIED.

### Current-source Windows deliverables — source 6e0c95c4 — 2026-12-31

Built the current candidate source `6e0c95c4d5d1b7f9404c8f5bf1d7ae61ef62b278` into the new D-drive output root `D:/ThreadPack-Windows-Candidate-20261231-6e0c95c/release`. The Web production build and Electron Builder completed; `SHA256SUMS.txt` was generated and its entries were recomputed against both files.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,148,451 bytes, SHA-256 `e143add18c23c7f615bc3b0df7976ad60e11a973a6727ac32f90b5a93e7166f1`. The exact Setup passed isolated current-user installation, app UI/project create-and-restart persistence, uninstall and user-data sentinel retention in UI-only smoke mode; MCP was explicitly not tested in that run.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,653,275 bytes, SHA-256 `b1f971e769fd45c9b86fffd6cc58f00c3c66aa5eb7e086ae7d173a4be7af585b`. The exact-file dedicated smoke passed adjacent-data project persistence across restart, protected ACL validation and the intentional no-desktop-MCP boundary; its run-owned extraction/temp directories were removed.
- Both are unsigned same-host candidate artifacts. Clean-machine, historical upgrade, Authenticode, hosted Windows ACL, exact Setup install/uninstall for this source and real WorkBuddy/Codex identity/configuration/continuation remain NOT VERIFIED.
- The package wrapper removed its normal build intermediates. The build-only `.electron-builder-cache` remains in the isolated output root after host cleanup was refused; it is not a distribution artifact. `builder-debug.yml` is absent on the post-smoke check. No alternate cleanup route was used. This is not a formal release.

### Current-source Windows deliverables — source e3d3a353 — 2026-12-31

Rebuilt the desktop resources from candidate source `e3d3a353b0e2157f49679474998a087aff6d88fa` into `D:/ThreadPack-Windows-Candidate-20261231-6e0c95c/release-e3d3`, reusing the parent builder cache. The packaging wrapper generated and verified `SHA256SUMS.txt` and removed its normal staging, NSIS temporary and unpacked intermediates.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,148,702 bytes, SHA-256 `1ce0afa3bcd1ee960b0273427f3f192e97490fc236e18d1c3eb126501a36a135`. Exact-file UI-only smoke and a separate full synthetic packaged-MCP smoke passed isolated install, project create/restart, MCP initialize/tools/context/task-context reads, uninstall and sentinel retention. The task-context fixture has no task-result proposal, so the new stale task-result freshness fields were not asserted over packaged stdio.
- The packaged read-only smoke has no registered client ID; the server therefore intentionally omits client-scoped task-result history. Verifying `taskContextStatus` over stdio requires a configured client identity plus an ACL-protected registry fixture. No ACL policy was relaxed to manufacture that fixture.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,648,481 bytes, SHA-256 `fd82d08fb13edfee61e8aaae446dd7c217db9c09d0a377d8fff8502a50b6794f`. Exact-file dedicated smoke passed adjacent-data persistence, protected ACL validation and no-desktop-MCP boundary; its isolated app/temp directories were removed.
- Both artifacts are unsigned same-host candidates. The packaged MCP freshness path, clean-machine install, historical upgrade, hosted ACL, Authenticode and real WorkBuddy/Codex identity/configuration/continuation remain NOT VERIFIED. The isolated output retains build-only `builder-debug.yml`; the parent `.electron-builder-cache` is reused. This is not a formal release.

### Current-source Windows deliverables — source 5ff7eafc — 2026-12-31

Built Setup and single-file Portable from source `5ff7eafc5ce294f3757b5a7aee64ab744acaec13` into `D:/ThreadPack-Windows-Candidate-20261231-6e0c95c/release-5ff7eafc` with the existing parent builder cache and `--clean-intermediates`. `SHA256SUMS.txt` was generated by the package wrapper; both executable hashes were recomputed and matched. The wrapper removed its `win-unpacked` and temporary builder directories.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,149,715 bytes, SHA-256 `9fe2c4ec2c0cdffc53518b860347082ab433da01f4719994e689364761d4b7c3`. A repeat with the original smoke-root temp layout passes isolated install, app launch/restart, packaged read-only MCP/config-log/config-download checks, uninstall and user-data sentinel retention. A preceding uncommitted experiment put `TEMP/TMP` inside the app profile; it exited **1** on `EPERM` deleting the 8.6 MiB profile and was reverted. The retained profile is `D:/ThreadPack-Windows-Candidate-20261231-6e0c95c/release-5ff7eafc/threadpack-installer-smoke-jtENTN`; no alternate cleanup method was used.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,642,360 bytes, SHA-256 `90ed860e9f607acde22cffe38993ce2a5b68f9c4baa5860bc10d272e23446385`. Its focused smoke passes adjacent-data project persistence, protected ACL validation and the no-desktop-MCP boundary; its own isolated workspaces were removed.
- Both are unsigned same-host candidates. The NSIS run leaves one 223,954-byte `~nsu.tmp/Un_A.exe` in the package output; host policy refused cleanup, so it remains. Clean-machine install, historical upgrade, Authenticode, hosted ACL and real WorkBuddy/Codex identity/configuration/continuation remain NOT VERIFIED. This is not a formal release.

### Current-source Windows package build — source 97184ce7 — 2026-12-31

Built Setup and Portable from source `97184ce77ff935575dabcd4f2a29270a9c26678e` into `D:/ThreadPack-Windows-Candidate-20261231-6e0c95c/release-97184ce` with `--clean-intermediates`. The package wrapper generated `SHA256SUMS.txt`; both executable hashes were recomputed and matched. It removed `win-unpacked` and its temporary builder work directory.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,149,758 bytes, SHA-256 `682519578777b513856ef41bff01c552dd0b1ede167bcb01c7cbcaf955ca6f07`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,628,587 bytes, SHA-256 `d149e2533fd68c2639c2af69b7c20e7ed26b0f818fd862158f62d42b6a6e4fa2`.
- Exact Setup smoke passes isolated NSIS install, project persistence across launch/restart, packaged read-only MCP, connection-log/config-download checks, uninstall file removal and user-data sentinel retention. Exact Portable smoke passes adjacent-data project persistence, protected ACL and no-desktop-MCP boundary; both smoke workspaces were cleaned by their runners. `SHA256SUMS.txt` still matches both executable files after smoke.
- NSIS leaves one 223,954-byte `~nsu.tmp/Un_A.exe` in this output directory; cleanup was denied and no alternate deletion was attempted. These are unsigned same-host candidates; clean-machine install, historical upgrade, Authenticode, hosted ACL and real WorkBuddy/Codex identity/configuration/continuation remain open. This is not a formal release.

### Current-source Windows deliverables — source 8789b553 — 2026-12-31

Rebuilt Setup and single-file Portable from candidate source `8789b5536375a3df47b6f94224750454a8016d0b` into `D:/ThreadPack-Windows-Candidate-20261231-6e0c95c/release-8789b553`. The build used the existing parent builder cache, enabled `--clean-intermediates`, and generated `SHA256SUMS.txt`; both executable hashes were recomputed and matched the manifest.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,149,338 bytes, SHA-256 `61198c9c2871ec53d3690e7d6a3806b1ab0dc017fd7ccba741926b1a1da307e1`. Isolated NSIS install/restart restored the same project, packaged read-only MCP and metadata-only connection-log/config-download checks passed, uninstall removed app files, and the user-data sentinel remained.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,649,022 bytes, SHA-256 `9bd71ee19284795bc2dc762d7672234e9f0ed0b9b20a2aa01373cb6933d02b71`. The isolated smoke restored its project from adjacent data, validated the protected profile ACL, and confirmed the no-desktop-MCP boundary. Setup/Portable smoke workspaces were removed by their runners.
- NSIS left a temporary `~nsu.tmp/Un_A.exe` in the package output directory after the smoke; host policy refused exact cleanup, so no alternate deletion was attempted. These are unsigned, same-host candidates; clean-machine, version-to-version upgrade, Authenticode, hosted ACL and real WorkBuddy/Codex acceptance remain open. This is not a formal release.

### Current-source Windows Setup and Portable — source 323d9b40 — 2026-12-31

Built Setup and single-file Portable from candidate source `323d9b409de9f5b76c297ca41e634825ab90be8e` into separate D-drive candidate directories with `--clean-intermediates`. Each package wrapper generated `SHA256SUMS.txt`; both exact executable hashes were recomputed and matched their manifests.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,150,583 bytes, SHA-256 `9703a7283407c18f975f2b3eee57e14cf0c4c652d6bac25c304b1b4df70255b4`. `scripts/smoke-windows-installer.cjs` passed on this exact file with `--verify-connection-log --verify-config-download`: isolated current-user install, first launch/project creation, restart restoration of the same project, packaged read-only MCP initialize/tools/context/task-context reads, desktop-mode configuration generation, bounded token-free Codex config download, sanitized connection-log IPC observation, uninstall file removal and sentinel retention.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,658,021 bytes, SHA-256 `93340404ce13df6c66b6f66fa86a91f64ff91fdee0f52fd1f060755c8e378c08`. The exact-file portable smoke passed adjacent-data project persistence, protected profile ACL validation and the no-desktop-MCP boundary; its two isolated smoke workspaces were removed by the runner.
- The package smoke uses a synthetic local project and does not connect WorkBuddy/Codex or verify external account identity/configuration. The Setup is unsigned and same-host only; clean-machine install, version-to-version upgrade, Authenticode, hosted Windows ACL and real-client continuation remain unverified. This is not a formal release.
- `builder-debug.yml` remains in each candidate output (6,815 bytes for Portable, 8,052 bytes for Setup). NSIS also left `E:\ThreadPackTemp_McpTargetCheck_01\~nsu.tmp\Un_A.exe` (223,954 bytes) after the Setup smoke. The host rejected cleanup commands, so no alternate deletion route was used. Both unsigned executables and manifests are retained as local candidate artifacts; no GitHub release or formal publication was performed.

### Package intermediate cleanup hardening

`package:windows` now invokes the wrapper with `--clean-intermediates`. The wrapper removes the current run's `builder-debug.yml` alongside its existing build intermediates while preserving older debug files and unrelated artifacts. Focused packaging cleanup and command-contract regressions passed 4/4. No package was rebuilt for this source-only change; the candidate executables and leftover smoke staging file above remain unchanged.

### Current-source Windows package build — source 041a3d54 — 2026-12-31

Built through `npm run package:windows -- --out D:\ThreadPack-Windows-Candidate-041a3d54\release`. The wrapper verified `SHA256SUMS.txt`; independent SHA-256 reads match the manifest. After packaging, `builder-debug.yml`, `win-unpacked`, `.icon-ico`, current-run NSIS archives and `.threadpack-builder-temp-*` directories are absent.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,150,583 bytes, SHA-256 `f3d2ce4bff34fac7883b6381285a0f9a28b9f39448a6b841070a5546dcb33e8b`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,623,550 bytes, SHA-256 `cf4eb0d5c2e5f563ad4c288925183cbe2ec10a1995fb4a496f03e3808d56c90d`.
- The exact executables were built successfully but were not install/runtime-smoked in this pass. They are unsigned same-host candidates; real WorkBuddy/Codex identity and continuation, clean-machine use, historical upgrade, Authenticode and formal release remain unverified. The build-owned `.electron-builder-cache` remains under the newly created candidate root (385 files, 30,967,180 bytes) because host policy rejected its exact recursive cleanup; no alternate deletion path was used.

### Current-source candidate build and UI-only installer smoke — 2026-12-31 (source 3e45aef8)

Built from candidate source `3e45aef88a2451b5f5183c0e9a2804c36b90cd9d` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-3e45aef8`. The package wrapper verified `SHA256SUMS.txt`; independent hashes match. `builder-debug.yml`, `win-unpacked`, `.icon-ico` and build temporary directories are absent after packaging.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,151,105 bytes, SHA-256 `4ec4e821acab964d382d2d4357671a9703c21aa8531680e75bbf758671d4e84c`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,633,812 bytes, SHA-256 `5c7b1072dbbf79c020ff0b72697808be47174df3224288daa4095b25612bd792`.
- Exact Setup UI-only smoke installed to an isolated D-drive path, launched twice, restored the same project after restart, uninstalled app files and retained the user-data sentinel. MCP was not tested. The command exited 1 only at final profile removal (`EPERM`); the isolated profile remains with 76 files / 8,545,535 bytes, while the installed `ThreadPack.exe` is absent. No alternate cleanup was attempted. This is partial runtime evidence, not a fully passed installer smoke; Portable runtime, real clients, clean-machine, historical upgrade, signing and formal release remain unverified.

### Current-source Windows package build — source abc2ffc3 — 2026-12-31

Built from candidate source `abc2ffc31f5c29adf468683581aebc1150d4c529` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-abc2ffc3`. The package wrapper verified `SHA256SUMS.txt`; independently read hashes match. Current-run `builder-debug.yml`, `win-unpacked`, `.icon-ico`, and temporary build directories are absent. The prior 30,967,180-byte builder cache was reused.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,151,331 bytes, SHA-256 `c3c574e0c6c1c4023dddd685bf4a3783f0acc3dadfd42d1332986a3e5dc18885`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,623,948 bytes, SHA-256 `b1311116199a083e8603926641319ed501a508e7f5ac9eaaa3c45a4bbeeb99f3`.
- These exact packages were not runtime-smoked. They are unsigned local candidates; packaged task-claim download, MCP integration, Portable runtime, clean-machine install, historical upgrade and real WorkBuddy/Codex acceptance remain unverified. No previous smoke or test output was deleted.

### Current-source candidate build — source 09ebf178 — 2026-12-31

Built from candidate source `09ebf178cd8886a9c0dd9a176e8a9e9ae549e899` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-09ebf178`. The wrapper verified `SHA256SUMS.txt` and independently read hashes match. The current-run debug file, unpacked app, icon cache and builder temp directory are absent. The existing builder cache was reused.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, 126,151,357 bytes, SHA-256 `01cb13cf053c9298df04b01f3a29442661d6d7e05193f1071dfb063402ad65a2`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, 113,633,428 bytes, SHA-256 `289b720706d9c831fa2dec205767803107e40fc367d4e9c7aed7bd48b14e0e53`.
- These exact artifacts have no install/runtime smoke evidence and are unsigned local candidates. No setup, MCP, Portable, clean-machine or real-client acceptance is claimed.

### Current-source candidate build — source 46ae7feb — 2026-12-31

The Windows packaging pipeline rebuilt both candidate artifacts from source commit `46ae7feb552f205b899be256389e38f62a30b783` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-46ae7feb`. The packaging wrapper verified the newly created files and checksum manifest. Independent SHA-256 reads match `SHA256SUMS.txt`; its builder temp, unpacked app and icon intermediates were removed by the wrapper.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,151,441 bytes**, SHA-256 `5e390c7986f3c0553fa3d2df2cc9e559a6552a0811f3dd4fa487d225f2e4c483`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,636,051 bytes**, SHA-256 `f3ab4eaf040731340b31186e51e03cab595598f74a4ba567c597519fc181816f`.
- These are unsigned local candidate artifacts. This build/hash check is not an install, runtime, MCP, clean-machine, upgrade or real-client smoke; none is claimed for these exact files.

### Current-source candidate build — source 5933c200 — 2026-12-31

Setup and single-file Portable were rebuilt from source commit `5933c20073432e20b3c658f3694764861d5b29ba` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-5933c200`. The package wrapper verified both new artifacts and generated `SHA256SUMS.txt`; independent file hashes match. Its builder temp, unpacked app and icon intermediates are absent.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,151,546 bytes**, SHA-256 `aea67224e3282a19703aadc6c9969c67f99a26d1d2b7f31ff5b22abc37c12639`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,654,988 bytes**, SHA-256 `71fae6296adcf2dcebc8def05168f917a1a87db05f55fa6ba90023c436b85ee8`.
- These are unsigned local candidates. This build/hash check is not an install, runtime, MCP, clean-machine, upgrade or real-client smoke; none is claimed for these exact files.

### Current-source candidate build — source 747387ab — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `747387ab3640c942aa1a64e6bb0fc3f593751c1c` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-747387ab`. The package wrapper verified the generated checksum manifest; independent hashes match. The wrapper removed this build's icon cache, unpacked application and temporary builder directory.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,151,607 bytes**, SHA-256 `3aaeb4af221a5cb45c518fc02de701a1335db0b5a216dc794a1db53db2595b97`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,652,251 bytes**, SHA-256 `e01e0edcd634d3fc625fd3bc42d45797f3aff72c7769cef9cc219227ea32b81a`.
- These artifacts are unsigned local candidates. This build/hash check is not an install, runtime, MCP, clean-machine, upgrade or real-client smoke; none is claimed for these exact files.

### Exact Setup install and packaged MCP smoke — source 747387ab — 2027-01-01

The exact Setup artifact above was installed into an isolated D-drive profile. The UI rendered in a secure context with IndexedDB; the first launch created and persisted a local project, and the second launch restored the same project. The packaged managed-MCP capability was present and the read-only packaged MCP probe passed on the restarted launch. Silent uninstall removed the app files and retained an 82-byte user-data sentinel.

- Product assertions passed: install, two launches/project persistence, managed MCP availability/read-only probe, uninstall and sentinel retention. The smoke script then exited **1** during its final isolated-profile deletion with Windows `EPERM`; **8,595,529 bytes across 79 files remain** under `D:/ThreadPack-Windows-Candidate-041a3d54/smoke-747387ab-mybt8ccl/threadpack-installer-smoke-14hND6`. A direct PowerShell cleanup request was also blocked by host policy, so no alternate deletion path was attempted.
- This is same-host local evidence for Setup only. It does not verify Portable runtime, version-to-version upgrade, clean-machine behavior, Authenticode signing, hosted Windows ACL CI or real WorkBuddy/Codex identity/configuration/continuation.

### Current-source candidate build — source 25e65c5a — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `25e65c5a0338bd4e0d07626bdbb7955cd67702b9` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-25e65c5a-final`. The packaging wrapper verified both new artifacts and `SHA256SUMS.txt`; independent file hashes match. The wrapper removed its icon, unpacked-app and builder-temp intermediates.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,152,039 bytes**, SHA-256 `f34df1a37af11561cf7a316c78d3b84da63c69fbde58ece1da926cff80851d5b`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,644,608 bytes**, SHA-256 `48293ef3a2b840f3dd7a4746ac30ae0d5a1350c123d63eef1f86c8b48e2752fb`.
- This is build/hash evidence only; neither exact artifact received an install, launch, MCP or Portable smoke. They are unsigned local candidates.
- A first packaging attempt pointed `TEMP` at its empty output folder; Node created a compile cache there and the package script correctly refused the non-empty output. Host policy rejected removal of the exact run-created cache. The build was rerun with a dedicated sibling temp, leaving **2,758,696 bytes across 118 cache files** under `D:/ThreadPack-Windows-Candidate-041a3d54/release-25e65c5a` and **2,758,704 bytes across 118 cache files** under `D:/ThreadPack-Windows-Candidate-041a3d54/build-temp-25e65c5a`. No alternate cleanup method was attempted.

### Current-source candidate build — source 94f10192 — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `94f101920a9dda0371082bfac17e55d0d7deb62f` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-94f10192`. The run disabled Node compile caching and used a separate sibling temp path; the packaging wrapper verified the artifacts and generated manifest, and independent hashes match. Package intermediates were removed by the wrapper. A removal request for the dedicated sibling temp was blocked by host policy while it was empty. A later isolated Chromium UI regression reused that directory for browser temp and left **2,882,894 bytes across 10 files** there; it was not cleaned or retried.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,152,067 bytes**, SHA-256 `53df822e931e53e596b08b21df8f56fd2c46fe6d7dd729834ed3db99522ca971`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,635,415 bytes**, SHA-256 `6fcf03b3a8488e59b5732303409139f7d638fe63299ead3bc45a0fd3c5d843c4`.
- At build time these were build/hash-only artifacts. The exact Setup and Portable runtime evidence is recorded separately below. Both are unsigned local candidates.

### Exact Setup install and packaged MCP smoke — source 94f10192 — 2027-01-01

The exact Setup artifact above was installed into an isolated D-drive profile. Both launches rendered the app in a secure context with IndexedDB; the first created and persisted the project, and the second restored the same project. The packaged managed-MCP capability was available, its read-only probe passed on restart, silent uninstall removed app files, and the 82-byte user-data sentinel remained.

- Product assertions passed for this exact Setup. The smoke process exited **1** only when deleting its isolated profile (`EPERM`); **8,599,074 bytes across 80 files** remain under `D:/ThreadPack-Windows-Candidate-041a3d54/smoke-94f10192/threadpack-installer-smoke-TLGXXz`. No alternate cleanup attempt was made.
- This is same-host Setup evidence only. The exact Portable runtime smoke is recorded separately below. Neither artifact is signed; clean-machine, older-version upgrade and real WorkBuddy/Codex identity/configuration/continuation remain unverified.

### Exact single-file Portable smoke — source 94f10192 — 2027-01-01

The exact `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe` above passed the protected same-host smoke. It created a project under the adjacent `data` directory, relaunched and restored the same project, verified the data directory ACL, and exposed no desktop MCP capability. The runner removed its per-run executable and temp directories; the candidate output directory contains only the package artifacts and manifest.

- Artifact SHA-256: `6fcf03b3a8488e59b5732303409139f7d638fe63299ead3bc45a0fd3c5d843c4`.
- This is unsigned same-host Portable evidence only; no clean-machine, real external-client or signing acceptance is implied.

### Current-source Setup and Portable candidate — source aa79f9e0 — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `aa79f9e0ebeb569ef9f69249ccfbb45397fbccf0` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-aa79f9e0`. The package script removed its builder temp and packaging intermediates; the Portable smoke runner removed its per-run executable and temp directories. The output directory contains only the two packages, the Setup blockmap, `latest.yml` and the checksum manifest. Independent SHA-256 calculations match the manifest.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,154,024 bytes**, SHA-256 `4bd1b15d9591290f0f56861efee7409d64227f32af6a2cc084c01c505dbd25d6`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,658,406 bytes**, SHA-256 `54b05d0639c5aa0f9b774ccf990092a1ffac634e1cadb29f9d26ab3e4075ad59`.
- Exact Portable smoke passed adjacent `data` project persistence across restart, protected data-directory ACL and the no-desktop-MCP boundary. Exact Setup runtime smoke was **NOT RUN** for this build. Both packages are unsigned; clean-machine, older-version upgrade, real external-client and formal release acceptance remain open.

### Current-source recovery-action package — source dc4fab14 — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `dc4fab146f240c5d66a7c8f4e69545557f9e019e` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-dc4fab14`. The builder intermediate directory and Portable smoke run directories were removed; the output directory contains only packages, the Setup blockmap, `latest.yml` and `SHA256SUMS.txt`. Independent hashes match the generated manifest.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,154,485 bytes**, SHA-256 `3c940d0479315755732a407c084967451ed411dd1dc376f38b9cd6d7fecbc768`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,651,941 bytes**, SHA-256 `b033f1f8763a7c6c18c6e289a8a14bdf85c63b99def52bb2378081e9ea5cdc33`.
- Exact Portable smoke passed adjacent-data persistence, restart, protected ACL and no-desktop-MCP behavior. Exact Setup runtime smoke was **NOT RUN**. Both packages are unsigned; clean-machine, historical upgrade, real-client and formal-release acceptance remain open.

### Current-source local-principal status package — source 394e7bd6 — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `394e7bd66fc14b70d09b23de5d737403451d65fa` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-394e7bd6`. The packaging wrapper removed its temp directory and intermediates; the Portable smoke runner removed its per-run executable and temp directories. The output directory contains only package artifacts and manifest. Independent SHA-256 calculations match the manifest.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,154,676 bytes**, SHA-256 `fd23dbc17e389e7ec239a4b370e2d641522f1605fba94be11bc833b3cb821b15`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,656,117 bytes**, SHA-256 `a62a81bbc11b10eef437e552c8ef99b9f60dbf9dcca23575e26cb5c35a5cce9e`.
- Exact Portable smoke passed adjacent-data persistence, restart, protected ACL and no-desktop-MCP behavior. Exact Setup runtime smoke was **NOT RUN**. Both packages are unsigned; clean-machine, historical upgrade, external-client and formal-release acceptance remain open.

### Current-source desktop Setup and Portable — source 66a81035 — 2027-01-03

The current candidate source built Electron Setup and single-file Portable into D:/ThreadPack-Windows-Candidate-041a3d54/release-66a81035. The packaging wrapper verified both artifacts and wrote SHA256SUMS.txt; independent PowerShell SHA-256 calculations match the manifest. The wrapper's D-drive builder temp and package intermediates were removed.

- Setup: ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe, **126,160,279 bytes**, SHA-256 4c7e9bdddb223ca897bb0de18cb6706501134a9bfa92f311cd2ee03cb48cb4a0.
- Single-file Portable: ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe, **113,629,560 bytes**, SHA-256 46e4be83fcd807bf8ee2cd0ccb3722efc2e58a645678e6406f8059e66096e4ed.
- The exact Portable smoke using desktop/smoke-portable-executable.cjs passed adjacent-data project creation/restart restoration, protected data-directory ACL and the no-desktop-MCP boundary. Its own isolated run directories were removed by the runner. The exact Setup smoke using scripts/smoke-windows-installer.cjs also completed isolated NSIS install, project create/restart, packaged read-only MCP probe, configuration download, connection-log observation, uninstall with no app files remaining, and user-data sentinel retention. The Setup runner exited **1** only during its final temporary-profile removal with EPERM, so this is same-host product assertion evidence, not a clean runner pass.
- Clean-machine, signing, real external-client and formal-release acceptance remain **NOT VERIFIED**. The Setup runner retained D:/ThreadPack-Windows-Candidate-041a3d54/temp/threadpack-installer-smoke-4qKZS9 (84 files, 8,622,727 bytes) after that EPERM. The host also denied an exact recursive cleanup request for the earlier generic-Portable-runner extraction at D:/ThreadPack-Windows-Candidate-041a3d54/temp/3OL5t4ecYqSJZ4dV8eUfHTXQUpI (78 files, 416,528,235 bytes); no alternate deletion path was used.

### Version-to-version NSIS upgrade — exact 1.7.1 to 1.7.2-rc.1 — 2027-01-03

The existing local ThreadPack-1.7.1-Windows-x64-Setup.exe (125,844,230 bytes, SHA-256 D131F2C1E7DA02114063CC812130B449B2383C7609112252EF65627F5A96D4FC) was installed in a runner-owned isolated D-drive profile. The current-source Setup above (126,160,279 bytes, SHA-256 4C7E9BDDDB223CA897BB0DE18CB6706501134A9BFA92F311CD2EE03CB48CB4A0) upgraded that same install from 1.7.1 to 1.7.2-rc.1. The existing project ID and data survived the upgrade and relaunched, the current install exposed its packaged desktop MCP setup, silent uninstall removed app files, and a user-data sentinel remained. The upgrade runner exited 0 and removed its owned profile.

- This proves one same-host historical-version upgrade path with a locally retained 1.7.1 binary; it does not establish clean-machine installation, signing, downgrade/rollback, every historical data shape, or real WorkBuddy/Codex identity, configuration consumption and cross-client continuation. The ordinary exact Setup smoke on the same current artifact had the separate post-assertion profile-cleanup EPERM recorded above.

### Current-source task-result inbox recovery package — source 763255e4 — 2027-01-03

Setup and single-file Portable were rebuilt from candidate source commit 763255e44ec2b83fc4c82ef2b2b8e9c0709c5e9a into D:/ThreadPack-Windows-Candidate-041a3d54/release-763255e4. The package script's npm wrapper repeated its pre-existing --clean-intermediates flag and rejected the extra invocation before packaging; Web build passed. The desktop build and direct packaging-wrapper invocation then completed, verified both artifacts and generated SHA256SUMS.txt. The builder temp and package intermediates were removed.

- Setup: ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe, **126,160,669 bytes**, SHA-256 E5F7F71EE711ED99DDABBCE7A155C1FCF105C17DCFA382BA0BCB85434E36D3C2.
- Single-file Portable: ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe, **113,656,660 bytes**, SHA-256 51E5DEF38260EBEAB27BD17F5EC7EA93C2E6AA859153EEBE2E351C8479EA53CC. Independent PowerShell SHA-256 values match both manifest entries.
- The exact Portable smoke passed adjacent-data project create/restart, protected ACL, and no-desktop-MCP checks; its runner-owned directories were removed. Exact Setup runtime smoke was **NOT RUN** for this source. The prior 1.7.1 to 1.7.2-rc.1 upgrade evidence above targets the preceding source 66a81035, not 763255e4. This candidate remains unsigned and is not a formal release.
- A generic installed-app smoke invocation against the single-file Portable timed out after 120 seconds and is not counted as a pass or product failure; the package-specific Portable runner above then passed. The generic invocation left a **416,528,235-byte, 78-file** Electron extraction directory at D:/ThreadPack-Windows-Candidate-041a3d54/temp/3OL5t4ecYqSJZ4dV8eUfHTXQUpI. The host denied the exact recursive cleanup request; this residue is not part of the release directory and requires manual cleanup. No alternate deletion path was used.

### Current-source localized MCP recovery guidance package — source 1a1d9bfc — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `1a1d9bfc63feedfab8185e515706679328b8cebd` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-1a1d9bfc`. Builder intermediates were removed and independent SHA-256 values match the manifest. The Portable smoke runner removed its per-run executable and temp directories.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,155,900 bytes**, SHA-256 `49763121a8b3c15e9908227a64a63cc920917cc1da8055d366945eb851ae38ef`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,653,959 bytes**, SHA-256 `4c233552f11942eaead8bb5bbcc8742b1e95f5d5249f08ec2c7756d4096f0329`.
- Exact Portable smoke passed adjacent-data persistence, restart, protected ACL and no-desktop-MCP behavior. Exact Setup runtime smoke was **NOT RUN**. Both packages are unsigned; clean-machine, historical upgrade, external-client and formal-release acceptance remain open.

### Current-source missing-backup recovery package — source a6c79929 — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `a6c799291e9faf54fa1725bf14a7c4ca8f1cdd3e` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-a6c79929`. Builder intermediates were removed and independent SHA-256 calculations match the manifest. The Portable smoke runner removed its per-run executable and temp directories.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,154,912 bytes**, SHA-256 `fecadfd51925561bc42392042062aee140650025972efbddb83d790620dac25d`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,656,803 bytes**, SHA-256 `5f31af139acb2e5f336f7915bc6c89bf315661ea32de9b2f544b1e8936ce88fd`.
- Exact Portable smoke passed adjacent-data persistence, restart, protected ACL and no-desktop-MCP behavior. Exact Setup runtime smoke was **NOT RUN**. Both packages are unsigned; clean-machine, historical upgrade, external-client and formal-release acceptance remain open.

### Current-source structured MCP failure package — source 59ff0820 — 2027-01-01

Setup and single-file Portable were rebuilt from source commit `59ff082009af3521db419323e806364d01f9c37f` into `D:/ThreadPack-Windows-Candidate-041a3d54/release-59ff0820`. The builder intermediate directory was removed and independent SHA-256 calculations match the manifest. The Portable smoke runner removed its per-run executable and temp directories.

- Setup: `ThreadPack-1.7.2-rc.1-Windows-x64-Setup.exe`, **126,154,676 bytes**, SHA-256 `e2e95d00f8b574476391f525349cfc3c5f63c5c40c760432b542a9e2fb3d3377`.
- Single-file Portable: `ThreadPack-1.7.2-rc.1-Windows-x64-Portable.exe`, **113,656,113 bytes**, SHA-256 `67f5bd2695f9c5447be8e11e7c09a339bd7ca188e2e6a900879f9ef2a8105997`.
- Exact Portable smoke passed adjacent-data persistence, restart, protected ACL and no-desktop-MCP behavior. Exact Setup runtime smoke was **NOT RUN**. Both packages are unsigned; clean-machine, historical upgrade, external-client and formal-release acceptance remain open.
