# Stage 8 local candidate packaging — 2026-12-07

Status: **IMPLEMENTED; final frozen-source Windows fixture verification complete; real product build and candidate package NOT VERIFIED**. The final fixture invocation passes 3/3, exit 0, with all three recorded inputs unchanged. The first invocation also reported 3/3, but its **source-stability gate FAILED**; that record remains retained. Stage 8 remains **IN PROGRESS**, and [product acceptance](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Problem and scope

The existing [release packager](../../../scripts/package-release.mjs) copies the current ignored `dist/index.html` and `dist-cli/threadpack.mjs`, then archives `HEAD`. Calling that script directly in a local checkout does not prove those pre-existing artifacts were built from that HEAD or the current worktree. This is a local provenance/mismatch risk, not evidence that an existing published release is wrong. The [tag workflow](../../../.github/workflows/release.yml) separately checks the version tag, installs dependencies, tests and builds before invoking the old packager.

The new independent `npm run package:candidate` entry point leaves the old release/tag workflow unchanged. It makes one local production build and records its source/input/artifact relationship for inspection. Every candidate remains **INCOMPLETE**. It creates no tag, upload, GitHub Release, deployment or stable product release. Usage and operator recovery are in the [local candidate guide](../../usage/local-candidate-package.md).

## Source and commit boundaries

| Boundary | Current record |
| --- | --- |
| Starting candidate HEAD | `8800a86a60dc7542906b0f3dff54db9c160002c1`, the pushed product-acceptance documentation checkpoint. |
| Working branch | `release-candidate/stage8-continuation-2026-12-07`. Main and older worktrees are separate and protected. |
| Packaging implementation commit | This checkpoint's reviewed script, npm entry, fixture test and documentation are awaiting their implementation commit. The full SHA will be identified by Git history before the clean-checkout real run; no future SHA is prefilled here. |
| Real package source commit | **NOT VERIFIED / not yet run**. This must be the full implementation SHA captured inside the candidate manifest, not a later evidence/documentation HEAD. |
| Evidence/report commit | Subsequent Git history will identify it. Adding this report or execution evidence does not change the source of an already built package. |

The accompanying change in `cli/mcp-client-registry.ts` only corrects one inaccurate regular-expression comment. It does not change executable behavior and must not be described as a credential validation or security fix.

## Implemented contract

Sources: [candidate packager](../../../scripts/package-candidate.mjs), [npm scripts](../../../package.json), [fixture specification](../../../tests/package-candidate.test.ts).

- The command takes no arguments and accepts only an ordinary checkout on `release-candidate/*`. It refuses tracked changes, unmerged or hidden index entries, extra untracked **and ignored** inputs in `src`, `cli`, `public`, `scripts` or `tests`, and extra root files. Root `.env*` files are rejected except `.env.example`; rejected environment-file contents are not read, while a tracked example is hashed as an ordinary input.
- A specific allowlisted pattern of build-environment override names is refused without reading or recording their values. The guide lists the exact scope. This is not an attestation of all host inputs, user npm configuration, dependencies or the local npm executable.
- A snapshot includes full commit/tree/branch and every tracked regular file's path, raw worktree byte count and SHA-256, including tests and documentation. Snapshot checks repeat after the build and during packaging. Symlink inputs/output-parent paths are refused.
- The command invokes `npm run build` **once**, using existing local `node_modules`; no clean install is performed. Existing production artifacts are replaced through the normal build, then the expected HTML, CLI, license and notice bytes are captured. The source ZIP is produced using the captured **full commit SHA**, rather than a later mutable `HEAD`.
- The version/SHA7 output directory under ignored `release/candidates/` is reserved exclusively. Existing candidates and partial failures are never overwritten or reused. Each written artifact is reread for byte-count/hash validation; captured source artifacts and the full source snapshot are checked again.
- `candidate-manifest.json` records source, full tracked input list, build command/time/exit status/Node/npm and limitations. `SHA256SUMS.txt` covers five artifacts plus the manifest. **A recorded command exit 0**, both files present, and matching artifact/manifest/checksum bytes and hashes are all required for **local packaging** to count as complete. The product status stays `INCOMPLETE`.
- Build or packaging errors fail closed. Ordinary build outputs or a partly written candidate directory may remain. Final checks occur after writing the two metadata files, so even their presence and matching hashes do not replace a successful exit record. The script neither deletes residuals nor silently retries; preservation and inspection precede a later attempt in a separate clean checkout.

The scope is local repository/source consistency. It is not a clean-install, isolated, hermetic or cross-machine reproducibility claim; hashes do not authenticate a publisher or stop a same-user attacker.

## Verification

| Check | Status and exact scope |
| --- | --- |
| Script/npm static review | The independent initial review found no blocking issue in script `35d3d819…` and `package.json`; a separate final delta review found no blocker in the added output/source checks after writing the manifest/checksum pair at script `a6b2e958…`. This preserves two review scopes, not a new full execution or a fixture-source review claim. [Review record](../evidence/ultimate-stage8/candidate-packaging-20261207/independent-source-review.json). |
| First fixture test-file invocation | Test assertions **3/3, exit 0**, no failures/cancellations/skips; runner 39,153.9 ms. **Source-stability gate FAILED:** script bytes changed during the run, while the test file and `package.json` stayed stable. This invocation does not certify the final frozen bytes. |
| Frozen-source fixture recheck | **VERIFIED**, final run 2 passes **3/3, exit 0**, zero failures/cancellations/skips; runner **42,030.3071 ms**, wrapper wall time 42.2137293 seconds. All three recorded inputs have identical before/after hashes. Temporary synthetic Git repositories use only a synthetic artifact-writing build, not the ThreadPack production build. |
| Committed clean-checkout real candidate run | **NOT VERIFIED**, not yet executed. Must run only after the implementation commit is fixed, with one actual `npm run build` invoked by `package:candidate`. |
| Manifest/checksum/source/archive/artifact comparison | **VERIFIED only in the synthetic success fixture**; actual ThreadPack candidate **NOT VERIFIED**, awaiting its real artifacts and independently recorded comparison. |
| Product unit/MCP/browser suites, installed-package use, other OS and real clients | **NOT VERIFIED for this increment**; not run by the candidate command. Previous passes and failures keep their own source boundaries. |
| Formal release/package delivery and complete product acceptance | **NOT VERIFIED / INCOMPLETE**. The command neither publishes nor closes the required final acceptance gates. |

The first run used `node --import tsx --test --test-concurrency=1 tests/package-candidate.test.ts`. Its script changed from 10,996 bytes / SHA-256 `35d3d819df6f6c9e31cbc8241ecf02b9ea47d88cd28388b5075bde8c793da011` to 11,138 bytes / `a6b2e95898fff0f5f2f5b73f78a9264e8be8d04208b5bdb9f6fd8dd72dad48b0`. Because each fixture copies the script, this invocation cannot be presented as a stable single-script acceptance run. Evidence: [execution](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-tests-execution-run-1.json), [stdout](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-tests-run-1.stdout.txt), [before](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-source-before-run-1.json) and [after](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-source-after-run-1.json).

The final run used the same file-level Node/tsx command after freezing the inputs. Its [execution](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-tests-execution-run-2.json), [stdout](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-tests-run-2.stdout.txt), [before](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-source-before-run-2.json), [after](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-source-after-run-2.json) and [coverage summary](../evidence/ultimate-stage8/candidate-packaging-20261207/fixture-validation-summary.json) record the stable run separately from the first gate failure. Both invocations report Git HEAD `8800a86a60dc7542906b0f3dff54db9c160002c1`; the new uncommitted implementation bytes are identified by these hashes, not falsely attributed to that earlier commit:

| Final fixture input | SHA-256 before and after |
| --- | --- |
| `scripts/package-candidate.mjs` | `a6b2e95898fff0f5f2f5b73f78a9264e8be8d04208b5bdb9f6fd8dd72dad48b0` |
| `tests/package-candidate.test.ts` | `fc74549fb9866b712a62dbe9c244e48b1cf7153976087212752cf97bd61d9a6f` |
| `package.json` | `f5a7daf0464db4bf4e44f7421a63e9c9d20942855a5ad16f8e41aec2f2e29c61` |

| Top-level fixture case | Verified scope |
| --- | --- |
| Preflight refusals | Ten scenarios: tracked dirty input, untracked input, ignored input, `.env` file, a VITE override, assume-unchanged, skip-worktree, noncandidate branch, unknown arguments and existing output. Each refuses before the synthetic build; existing output and environment-value nondisclosure assertions remain. |
| Synthetic successful package and repeat refusal | Manifest commit/tree/branch and tracked input hashes; five artifact sizes/hashes; ZIP byte equality with an independent fixed-full-SHA `git archive`; six checksum entries including the manifest; exactly seven package files; unrelated trace retained outside the package; a second invocation refuses before building and preserves the existing manifest. |
| Failure and changed artifact | Two synthetic build scenarios: exit 7 and a build-time source mutation, both without a completed manifest. A direct artifact-verification helper separately accepts equal bytes and rejects altered bytes. |

The changed-artifact helper is **not** an actual concurrent OS mutation test and does not inject failure while writing the final manifest/checksum pair. Simultaneous directory reservation, symlink/junction behavior, arbitrary process/OS faults, real installed-package use, dependency provenance, clean installation, Linux and cross-machine reproducibility remain **NOT VERIFIED**. A fake build in a temporary Git repository cannot certify the real HTML/CLI artifact. No first-run source gate or historical product failure is converted into a pass by the final fixture result.

## Remaining boundaries and next checkpoint

The local package uses existing dependencies; it does not inventory/attest `node_modules` or every environment setting, and it is not safe to package private tracked material merely because Git reports a clean tree. Untracked evidence outside the build-input directories can remain locally without entering `git archive`. Worktree raw-byte hashes and Git archive blob bytes can differ under normal checkout line-ending conversion; they must be compared within their respective scopes rather than presented as identical by definition.

Next: commit the reviewed implementation, run the command once from that clean candidate source, validate actual completion files and hashes, then commit the sanitized evidence and final report separately. The output manifest must continue to name the implementation SHA even when the report is on a later HEAD. Failure residuals and existing local browser traces remain preserved and excluded from the candidate archive unless already tracked under the archive rules.

The historical Windows ACL/full-suite failures, browser failures, WorkBuddy local-file-access P1, native file reauthorization/cleanup refusal, real cross-AI chains and final product delivery remain open. This increment does not read a real registry, credential, user database or client configuration.

## Change note

Adds an independent local INCOMPLETE candidate workflow and operator documentation while preserving the existing tag release path. Final stable-source fixture verification passes 3/3; the first 3/3 invocation's failed source-stability gate remains separate. The real product build, actual candidate package and complete product acceptance remain unverified until the later committed-source execution.
