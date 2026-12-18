# Windows portable candidate packaging

Status: **PORTABLE + PER-USER INSTALLER CANDIDATE BUILT; NOT A FORMAL RELEASE**

Candidate source branch: `release-candidate/third-round-stage5-baseline` (installer and packaging hardening changes are included in the next candidate commit).

## Package

The original Windows portable directory and ZIP were generated outside the checkout at:

- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1`
- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1.zip`

The package includes the offline single-file Web application, `ThreadPack-Open.cmd` one-click browser launcher, standalone CLI bundle, `threadpack.cmd` CLI launcher, bundled Node.js `v24.14.1` (`node.exe` SHA-256 `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f`), README files, license notices, `PORTABLE-MANIFEST.json`, and `SHA256SUMS.txt`. The ZIP SHA-256 is `3364575f98e237d5b7502e9ca75793c6e65d43e2ee0889c9e77ce1fd788b7760`; the manifest SHA-256 is `3da6ee627b1ece79439268fc4d1d482c907590b173b6f8fc7c62edf0ef54a863`.

The manifest records byte counts and SHA-256 hashes for 9 payload files; the checksum list additionally covers the manifest and both launchers. The directory and ZIP were checked against those hashes, and the ZIP extracts to 11 entries. The bundled CLI launcher executed `mcp --check` on a disposable synthetic backup and returned `status: ready` with the expected project ID. `ThreadPack-Open.cmd` references the versioned offline HTML entry point.

## Per-user installer candidate

The current D-drive-only installer package, including Install-ThreadPack.ps1/.cmd and Uninstall-ThreadPack.ps1/.cmd, was generated at:

- D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1-installer-integrity
- D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1-installer-integrity.zip

ZIP SHA-256: 3AA0CFECD033B826C331EF841A502C4799CB7F176F919FB1030961B2BBD878AD. Manifest SHA-256: 8CDA7BA152021BF8EBDA5676C26F80B175DC697964AB571D99BBC6895E2CEA92.

The installer verifies manifest metadata, payload sizes and SHA-256 values, checksum-list membership, and launcher declarations before copying into a sibling staging directory and swapping the per-user installation. Upgrade refuses unknown files or linked entries; uninstall validates the install marker and package checksums and refuses unknown files, directories, or links. The previous installation is retained if cleanup after a successful replacement fails.

Local smoke evidence (synthetic project only; current package checks stayed under D:\ThreadPack-Windows-Candidate-20261218\temp\installer-final11-smoke):

- PowerShell parser accepted both installer scripts.
- ZIP extraction exposed all four installer/uninstaller scripts at its root and all 13 payload entries matched the manifest.
- Install to a temporary D-drive directory succeeded; installed threadpack.cmd mcp --check returned status ready for installer-smoke-project, did not create the configured absent inbox, and did not modify the backup.
- Uninstall refused to delete a user-added user-note.txt and preserved it; a separate clean install/uninstall smoke removed its install directory successfully.
- A source package with a changed README was rejected before creating the target; a changed installed README blocked both uninstall and upgrade while preserving the isolated install.
- A second install to the same D-drive destination passed the upgrade path; installer and uninstaller both rejected D:\ as a drive-root destination.
- The CMD uninstall wrapper returns exit code 0, schedules cleanup outside the install directory, and removes the package directory after the wrapper exits; its unknown-file refusal returns nonzero and preserves the user file.
- The latest ZIP CMD wrapper install → installed mcp --check → asynchronous uninstall smoke passed; the package directory and its temporary cleanup helper files were gone after cleanup.

This is a per-user PowerShell installer flow packaged beside the portable app, not an MSI/MSIX, Electron desktop host, signed installer, or clean-machine acceptance. The MSI/desktop/authenticode and real WorkBuddy/Codex launch/identity/refresh/local-file acceptance gaps remain open.

## Reproduction and evidence

- `npm run check` passes.
- `npm run build` passes, including production Web and CLI bundles.
- `node --check scripts/package-portable.mjs` passes.
- Portable directory and ZIP were generated with explicit runtime selection: `npm run package:portable -- --out <directory> --node <node.exe> --zip <archive.zip> --force`.
- The installer package was generated with the same explicit runtime selection; its ZIP extracted with all 13 payload entries and the install/CLI/uninstall smoke passed.
- Packaging rejects output/ZIP containment and existing ZIP directories without deleting the protected directory; package replacement stages both directory and ZIP with coordinated rollback.
- Package manifest hashes, SHA256SUMS, all 9 ZIP payload hashes after extraction, and the portable MCP health-check smoke pass. The package script refuses to overwrite existing outputs without explicit `--force`; a refusal test confirmed that the existing ZIP and manifest hashes did not change.

All build output, npm cache, test output, temporary inputs, and package artifacts for this checkpoint were kept on `D:`. The package script checks the selected Node runtime version, verifies inputs before replacing outputs, stages beside the destination, and requires explicit `--force` to replace an existing candidate.

## Remaining acceptance

The candidate now includes a D-drive-tested per-user PowerShell installer/uninstaller, but remains a portable CLI plus offline Web app, not MSI/MSIX or an Electron desktop client. Start Menu shortcut creation, Authenticode signature, clean-machine install, and end-user acceptance remain unverified. The bundled Node.js origin/signature was not independently verified in this checkpoint. WorkBuddy/Codex real-client launch, account identity, shared-memory refresh, and the WorkBuddy local-file access P1 remain open. This artifact is a candidate only; owner authorization is still required before distribution or formal release.
