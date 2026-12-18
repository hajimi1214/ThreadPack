# Windows portable candidate packaging

Status: **CANDIDATE BUILT; NOT A FORMAL RELEASE**

Candidate source commit: `d9bef215d454d7fd7ff6b7b3acd8437c268900cf` on `release-candidate/third-round-stage5-baseline`.

## Package

The Windows portable directory and ZIP were generated outside the checkout at:

- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1`
- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1.zip`

The package includes the offline single-file Web application, `ThreadPack-Open.cmd` one-click browser launcher, standalone CLI bundle, `threadpack.cmd` CLI launcher, bundled Node.js `v24.14.1` (`node.exe` SHA-256 `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f`), README files, license notices, `PORTABLE-MANIFEST.json`, and `SHA256SUMS.txt`. The ZIP SHA-256 is `3364575f98e237d5b7502e9ca75793c6e65d43e2ee0889c9e77ce1fd788b7760`; the manifest SHA-256 is `3da6ee627b1ece79439268fc4d1d482c907590b173b6f8fc7c62edf0ef54a863`.

The manifest records byte counts and SHA-256 hashes for 9 payload files; the checksum list additionally covers the manifest and both launchers. The directory and ZIP were checked against those hashes, and the ZIP extracts to 11 entries. The bundled CLI launcher executed `mcp --check` on a disposable synthetic backup and returned `status: ready` with the expected project ID. `ThreadPack-Open.cmd` references the versioned offline HTML entry point.

## Reproduction and evidence

- `npm run check` passes.
- `npm run build` passes, including production Web and CLI bundles.
- `node --check scripts/package-portable.mjs` passes.
- Portable directory and ZIP were generated with explicit runtime selection: `npm run package:portable -- --out <directory> --node <node.exe> --zip <archive.zip> --force`.
- Package manifest hashes, SHA256SUMS, all 9 ZIP payload hashes after extraction, and the portable MCP health-check smoke pass. The package script refuses to overwrite existing outputs without explicit `--force`; a refusal test confirmed that the existing ZIP and manifest hashes did not change.

All build output, npm cache, test output, temporary inputs, and package artifacts for this checkpoint were kept on `D:`. The package script checks the selected Node runtime version, verifies inputs before replacing outputs, stages beside the destination, and requires explicit `--force` to replace an existing candidate.

## Remaining acceptance

This is a portable CLI plus offline Web app, not a Windows installer or Electron desktop client. No installer/uninstaller, Start Menu registration, desktop host, Authenticode signature, clean-machine install, or end-user acceptance was produced. The bundled Node.js origin/signature was not independently verified in this checkpoint. WorkBuddy/Codex real-client launch, account identity, shared-memory refresh, and the WorkBuddy local-file access P1 remain open. This artifact is a candidate only; owner authorization is still required before distribution or formal release.
