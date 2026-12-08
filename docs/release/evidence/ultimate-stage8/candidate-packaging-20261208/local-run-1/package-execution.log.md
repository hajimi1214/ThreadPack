# Local candidate package evidence — 2026-12-08

- Package: `ThreadPack-1.7.1`, status `INCOMPLETE`.
- Source: `6dcc6bd259cc3afdd77315838d0efca6c7be8319`; tree `524a36b52863726a08bab01c9c9217d7487cb78b`; branch `release-candidate/stage8-continuation-2026-12-07`.
- Manifest: 1,617 tracked inputs; SHA-256 `951618922b403da5e502fe29340974a7b0a1aa6c7de007ed33bf1b6aa5e307b9`. Tracked worktree was clean at recording.
- `npm run package:candidate` was reported exit 0; raw outer-command console/status was not persisted. Its inner build, manifest, artifacts and checksums were independently checked. The manifest and checksum-file observed last-write times are recorded in `package-validation-summary.json`; they are filesystem observations, not exact outer-command duration.
- Inner `npm run build`: exit 0, `2026-12-08T06:47:57.94Z`–`2026-12-08T06:48:23.143Z`; Node `v24.14.1`, npm `11.11.0`. Existing local dependencies were used; no clean install ran.
- Five manifest artifacts matched size and SHA-256; all six checksum entries matched; the output directory contains exactly seven files.
- Source ZIP: 5,288,532 bytes, SHA-256 `d05d2c25085da3230618e381b3d0dfa8351038d0aeeb1f0ef23f30d2c0b823aa`; byte-identical to `git archive --prefix=ThreadPack-1.7.1/` of the manifest source commit (archive exit 0).
- Packaged CLI `node threadpack-1.7.1.mjs --help`: exit 0; binary SHA-256 `9150e83ab5d3f09e5eb11f019133935826a178cb0857cfc38da0fcede4897be3`; stdout 5,368 bytes / `75e4b5c7106d08be81dca44f95a3f20bff5415f1fc576f629b53fa035615e9d6`; stderr 0 bytes / `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. Runtime Node `v24.14.1`.

This is local package evidence only. It does not assert installation, publication, deployment, Stage 8 completion or final product acceptance. No raw build console, environment values, credentials or source content were copied into the summary.