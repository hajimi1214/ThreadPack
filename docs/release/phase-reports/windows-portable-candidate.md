# Windows portable candidate packaging

Status: **CANDIDATE BUILT; NOT A FORMAL RELEASE**

Candidate source commit: `d9bef215d454d7fd7ff6b7b3acd8437c268900cf` on `release-candidate/third-round-stage5-baseline`.

## Package

The Windows portable directory and ZIP were generated outside the checkout at:

- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1`
- `D:\ThreadPack-Windows-Candidate-20261218\release\ThreadPack-portable-v1.7.1.zip`

The package includes the offline single-file Web application, standalone CLI bundle, `threadpack.cmd`, bundled Node.js `v24.14.1` (`node.exe` SHA-256 `58e74bf02fc5bbacc41dcb8bef089961cd5bddd37830b87784e4fc624d145d1f`), README files, license notices, `PORTABLE-MANIFEST.json`, and `SHA256SUMS.txt`. The ZIP SHA-256 is `39756625e5a397e5a81aed0cd9c68430335871c42cbc7ec56c21c6b4639d2b6c`.

The manifest records byte counts and SHA-256 hashes for each payload; the checksum list additionally covers the manifest. The directory and ZIP contents were checked against those hashes after extraction. The bundled launcher executed `mcp --check` on a disposable synthetic backup and returned `status: ready` with the expected project ID.

## Reproduction and evidence

- `npm run check` passes.
- `npm run build` passes, including production Web and CLI bundles.
- `node --check scripts/package-portable.mjs` passes.
- Portable directory and ZIP were generated with explicit runtime selection: `npm run package:portable -- --out <directory> --node <node.exe> --zip <archive.zip> --force`.
- Package manifest hashes, ZIP-extracted hashes, and the portable MCP health-check smoke pass.

All build output, npm cache, test output, temporary inputs, and package artifacts for this checkpoint were kept on `D:`. The package script checks the selected Node runtime version, verifies inputs before replacing outputs, stages beside the destination, and requires explicit `--force` to replace an existing candidate.

## Remaining acceptance

This is a portable CLI plus offline Web app, not a Windows installer or Electron desktop client. No installer/uninstaller, Start Menu registration, desktop host, Authenticode signature, clean-machine install, or end-user acceptance was produced. The bundled Node.js origin/signature was not independently verified in this checkpoint. WorkBuddy/Codex real-client launch, account identity, shared-memory refresh, and the WorkBuddy local-file access P1 remain open. This artifact is a candidate only; owner authorization is still required before distribution or formal release.
