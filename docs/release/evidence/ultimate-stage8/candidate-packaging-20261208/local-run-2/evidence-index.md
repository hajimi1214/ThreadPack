# Stage 8 candidate packaging evidence — 2026-12-08

## Fixed input

- Repository top: `C:/Users/30317/.codex/worktrees/threadpack-stage8-continuation/ThreadPack`
- Branch: `release-candidate/stage8-continuation-2026-12-07`
- Source commit: `371435478a371a878a3c15bf2fd31ef5061d1f20`
- Source tree: `2c69494dd14293af7d3148a5906383756cae1841`
- Tracked working tree: clean before and after packaging.

## Build result

`npm run package:candidate` exited 0 at 2026-12-08 18:14:01 +08:00. It ran the project build once: TypeScript check, Vite production build, then CLI build. Runtime was Node v24.14.1 and npm 11.11.0. The command used existing local `node_modules`; it did not run `npm ci`.

Candidate output: `release/candidates/ThreadPack-1.7.1-3714354-INCOMPLETE/`.

## Independent verification

The corrected independent verifier reports `VERIFIED_LIMITED`, 10 checks, 0 failures. It verifies source commit/tree/branch, all 1,629 tracked input paths and raw byte hashes, seven regular package files, all five artifact hashes, all six SHA256SUMS entries, exact equality of the source ZIP to a separately generated `git archive`, and packaged CLI `--help` (exit 0, 5,368 stdout bytes, empty stderr).

The source ZIP is 5,315,610 bytes with SHA-256 `68c021a9c5495712ade4784faf38ac701107e13d41aa66f5c0efeb80b2397161`. The HTML is 1,520,647 bytes with SHA-256 `7df47c85b6c64d2943d9b7ce9f6b7cc17745bba81a627b29355fd5d9eeba5156`; the CLI is 390,002 bytes with SHA-256 `9150e83ab5d3f09e5eb11f019133935826a178cb0857cfc38da0fcede4897be3`.

The first independent-verifier record (`independent-validation.json`) reports a failed checksum-manifest comparison. Its initial verifier implementation was not retained, so the cause is not independently established. The corrected verifier (`independent-validation-run-2.json`) reports that check passed; package bytes and the packaging source were not changed.

## Evidence files

- `execution-summary.json`, `package-candidate.stdout.txt`, `package-candidate.stderr.txt`: outer build command identity, status and raw streams.
- `independent-verify.mjs`, `independent-validation.json`, `independent-validation-run-2.json`: verifier source and both attempts.
- `packaged-cli-help-run-2.stdout.txt`, `packaged-cli-help-run-2.stderr.txt`: raw packaged CLI help output.

## Limits

This is local package/source consistency evidence. Dependencies were not clean-installed or independently attested; no cross-machine reproduction, full product test suite, browser product acceptance, deployment, upload, or formal release was performed. The candidate remains `INCOMPLETE`.

## Whitespace exception

The preserved raw `package-candidate.stdout.txt` contains one trailing space in a `[plugin vite:singlefile]` output line. `git diff --cached --check` reports that single whitespace issue in the raw log; the log is intentionally left byte-identical to the captured command output. The report, test and other evidence files have no whitespace errors. This exception is recorded rather than treating the overall check as clean.
