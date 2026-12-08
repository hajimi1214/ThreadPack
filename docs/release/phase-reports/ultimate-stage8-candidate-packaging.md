# Stage 8 local candidate packaging — initial run 2026-12-07, follow-up 2026-12-08

Status: **VERIFIED for the final Windows fixture scope and two local candidate-package scopes:** source `80e2f9874e255fd8390e94973dc1033a00a41493` (real outer command exit 0) and source `6dcc6bd259cc3afdd77315838d0efca6c7be8319` (outer command status REPORTED; inner build and package contents independently verified). The final fixture invocation passes 3/3 with stable inputs. The ten agreed independent package checks for the first package are VERIFIED; the follow-up package's five artifacts, six checksum entries, seven-file directory and fixed-commit source archive were independently checked, and its packaged CLI help execution is recorded. The first fixture's **source-stability gate FAILED** and the independent validator's extra **P2 FAILED** record remain retained in their original scopes. Stage 8 remains **IN PROGRESS**, and [product acceptance](../threadpack-final-product-acceptance.md) remains **INCOMPLETE**.

## Problem and scope

The existing [release packager](../../../scripts/package-release.mjs) copies the current ignored `dist/index.html` and `dist-cli/threadpack.mjs`, then archives `HEAD`. Calling that script directly in a local checkout does not prove those pre-existing artifacts were built from that HEAD or the current worktree. This is a local provenance/mismatch risk, not evidence that an existing published release is wrong. The [tag workflow](../../../.github/workflows/release.yml) separately checks the version tag, installs dependencies, tests and builds before invoking the old packager.

The new independent `npm run package:candidate` entry point leaves the old release/tag workflow unchanged. It makes one local production build and records its source/input/artifact relationship for inspection. Every candidate remains **INCOMPLETE**. It creates no tag, upload, GitHub Release, deployment or stable product release. Usage and operator recovery are in the [local candidate guide](../../usage/local-candidate-package.md).

## Source and commit boundaries

| Boundary | Current record |
| --- | --- |
| Starting candidate HEAD | `8800a86a60dc7542906b0f3dff54db9c160002c1`, the pushed product-acceptance documentation checkpoint. |
| Working branch | `release-candidate/stage8-continuation-2026-12-07`. Main and older worktrees are separate and protected. |
| Packaging implementation / real package source commit | `80e2f9874e255fd8390e94973dc1033a00a41493`, fixed in the manifest and both execution snapshots. Tracked source was clean before and after the run. |
| Fixed source tree | `082b256ba7681aa92dd1cd91dfdf4ef5aeb942ab`. |
| Local output | Ignored `release/candidates/ThreadPack-1.7.1-80e2f98-INCOMPLETE/`; seven regular files. The package remains local and was not uploaded or installed. |
| Evidence/report commit | This update and the real-run evidence are later than the implementation commit. Their eventual HEAD is recorded by Git history and does not replace the package's fixed source SHA. |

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
| Committed tracked-clean real candidate run | **VERIFIED**, one `npm run package:candidate`, exit 0, wrapper wall time **44.6039843 seconds**. It invokes one real `npm run build` including TypeScript, Web and CLI, using existing dependencies; source identity and frozen inputs remain stable. |
| Real package validation | **VERIFIED for ten agreed local checks**, using the original fixed-source validation plus its interpretation addendum: 1,286 raw tracked inputs, five manifest artifacts, six checksum entries, seven regular package files, fixed-full-SHA archive equality, output/input mappings, four preserved/excluded untracked traces and source/package stability. The original extra P2 equality failure is retained separately below. |
| Packaged CLI `--help` | **VERIFIED**, one invocation, exit 0, 5,368 stdout bytes, zero stderr bytes. This only checks packaged help; it does not install the CLI, run its registry/MCP subcommands or test real clients. |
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

The changed-artifact helper is **not** an actual concurrent OS mutation test and does not inject failure while writing the final manifest/checksum pair. Simultaneous directory reservation, symlink/junction behavior, arbitrary process/OS faults, real installed-package use, dependency provenance, clean installation, Linux and cross-machine reproducibility remain **NOT VERIFIED**. The fixture result does not certify the real HTML/CLI; the following separate execution provides that limited package evidence. No first-run source gate or historical product failure is converted into a pass.

## Real local build and package evidence

The recorded logical command is `npm run package:candidate`, executed once on the committed, tracked-clean `80e2f987…` source. The [execution record](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-execution-run-1.json), [build/package stdout](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-run-1.stdout.txt) and [before](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-source-before-run-1.json)/[after](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-source-after-run-1.json) snapshots identify its full SHA, tree, branch and stable frozen inputs. Node was v24.14.1 and npm 11.11.0. The manifest records `npm run build` from `2026-12-07T11:46:21.308Z` to `2026-12-07T11:46:54.003Z`, exit 0. The 44.6039843-second figure covers the outer packaging command, not just the build.

The [independent final summary](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-validation-summary.json) records ten **agreed validation checks**, not ten product tests. The manifest's 1,286 raw worktree inputs match the original stable snapshot's path set, byte lengths and hashes; the archive independently matches `git archive` of the full `80e2f9874e255fd8390e94973dc1033a00a41493` commit. Five artifacts match their manifest entries; six checksum lines cover those artifacts and the manifest; exactly seven package files exist. The HTML, CLI, license and notice bytes match their corresponding build outputs/inputs. Four untracked browser traces and the new evidence remain outside the archive and were preserved. Source/package/input stability was checked before the development freeze was released; no later whole-input comparison is claimed.

| Packaged artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| `ThreadPack-1.7.1.html` | 1,509,334 | `d9b32f306626449bb6a1cf74093e0a9c9134bcceaabb34a53d0f79272d3bd5bc` |
| `threadpack-1.7.1.mjs` | 382,913 | `d7c4f7273158b76368aa28eed8f9cde666272d2d78a261da9dd299a5f7ce70e2` |
| `LICENSE.txt` | 1,080 | `93335d00fd5127ab0c5c6f0741cd04fb334c167566bc05cf02a1d7dedafcc0f2` |
| `third-party-licenses.txt` | 12,198 | `60f0e4d420a31c5213727e28ebace68d2090de595ff1b34208b7993f5c6f725b` |
| `ThreadPack-1.7.1-source.zip` | 4,448,145 | `f6fb21f172960c0c8bca26654f1bf3d17795fa7747c21d6b3b490eed6562ca0e` |

The manifest SHA-256 is `eec5379499f86bbf64d8c100d9ab8dcaa2dfba482daed5546c7a36442a9fb19b`; the checksum file's independently recorded SHA-256 is `77318185030bb1e881c97d6ccdc188e66260c18b9cf7e4b851fadb275b7c528d`. The latter is an external evidence value, not a self-hash entry in `SHA256SUMS.txt`. Together with the recorded command exit 0 and matching individual files, this establishes local packaging completion while the manifest remains `INCOMPLETE`.

### Retained independent-validation P2 failure

The [original independent record](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-independent-validation-run-1.json) remains **9 VERIFIED / 1 FAILED**, with overall status **FAILED**. Its check **P2** additionally required raw worktree inputs to equal the normalized Git ZIP bytes. That extra equality is outside the documented contract: manifest inputs describe raw checkout bytes, whereas the ZIP describes the fixed Git commit. The original observed inequality is not relabeled as a passing assertion.

The [addendum](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-independent-validation-addendum-run-1.json) proves the exact difference for `docs/release/evidence/ultimate-stage4/mcp-bounded-response-20261207/bounded-delta-fixture-after.json`: raw input is 1,446 bytes with 42 CRLF pairs; the fixed Git blob and archive entry are both 1,404 bytes with 42 LF characters. Converting only CRLF to LF makes the raw bytes exactly equal to the fixed blob, which exactly equals the archive entry. `.gitattributes` and `git ls-files --eol` support that scope. The original path-set check and P10's full 1,286-input raw-length/hash check supply the agreed input verification; independent full-SHA ZIP equality is a separate check. The addendum therefore records the ten **agreed** checks as VERIFIED while leaving original P2 FAILED intact. It did not rerun the build, fixtures or help.

The packaged CLI [help execution](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-cli-help-execution-run-1.json) and [stdout](../evidence/ultimate-stage8/candidate-packaging-20261207/real-candidate-cli-help-run-1.stdout.txt) are reused, not repeated: one call exits 0, with 5,368 stdout bytes and empty stderr. Static review is not used in place of any of these runtime or byte-comparison results.

## Follow-up local candidate evidence — 2026-12-08

This is a separate package run from the earlier `80e2f987…` source boundary above. It records the ignored local candidate `ThreadPack-1.7.1-6dcc6bd-INCOMPLETE/`, built from full source commit `6dcc6bd259cc3afdd77315838d0efca6c7be8319` (tree `524a36b52863726a08bab01c9c9217d7487cb78b`) on `release-candidate/stage8-continuation-2026-12-07`. The [execution log](../evidence/ultimate-stage8/candidate-packaging-20261208/local-run-1//package-execution.log.md) and [validation summary](../evidence/ultimate-stage8/candidate-packaging-20261208/local-run-1//package-validation-summary.json) describe the package; the [CLI execution record](../evidence/ultimate-stage8/candidate-packaging-20261208/local-run-1/packaged-cli-help-execution.json), [stdout](../evidence/ultimate-stage8/candidate-packaging-20261208/local-run-1/packaged-cli-help.stdout.txt) and [stderr](../evidence/ultimate-stage8/candidate-packaging-20261208/local-run-1/packaged-cli-help.stderr.txt) preserve the actual help invocation outputs.

| Check | Status and exact scope |
| --- | --- |
| Outer `npm run package:candidate` command | **REPORTED exit 0**, not independently observed: its original outer console/status was not saved. Do not treat the inner build result as proof of the outer invocation. |
| Inner `npm run build` | **VERIFIED exit 0**, Node `v24.14.1`, npm `11.11.0`; existing local `node_modules` were used, with no clean install. |
| Package integrity and source archive | **VERIFIED** for 1,617 tracked inputs, five manifest artifacts, six matching checksum entries and exactly seven regular package files. The 5,288,532-byte source ZIP matches `git archive --prefix=ThreadPack-1.7.1/` of the fixed source commit byte-for-byte. Manifest SHA-256: `951618922b403da5e502fe29340974a7b0a1aa6c7de007ed33bf1b6aa5e307b9`. |
| Packaged CLI `node threadpack-1.7.1.mjs --help` | **VERIFIED exit 0** against the packaged CLI SHA-256 `9150e83ab5d3f09e5eb11f019133935826a178cb0857cfc38da0fcede4897be3`; stdout 5,368 bytes / `75e4b5c7106d08be81dca44f95a3f20bff5415f1fc576f629b53fa035615e9d6`; stderr 0 bytes / `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`. This validates only the help command, not installation or other CLI behavior. |
| Evidence synchronization | **VERIFIED**: evidence commit `07a9edcfd47a3e0b2c439042fa79921dc8e49d4c` contains only the five package evidence files and was pushed to the candidate branch. The first push failed with a Schannel TLS handshake error; a one-shot `git -c http.version=HTTP/1.1 push` succeeded, and `git ls-remote` confirmed the remote branch SHA equals the commit. No persistent Git transport setting was changed. |
| Candidate/package acceptance | The candidate remains local and **INCOMPLETE**; it was not installed, uploaded, published or deployed. Stage 8 and final product acceptance remain **IN PROGRESS / INCOMPLETE**. Clean-install, cross-machine reproducibility, product suites, real-client flows and final release acceptance are **NOT VERIFIED** by this package run. |

The package evidence commit is later than the package's fixed source commit; it does not change or rebuild the candidate. The recorded `npm run package:candidate` status remains **REPORTED** because raw outer-command output was not retained.

## Remaining boundaries and next checkpoint

The local package uses existing dependencies; it does not inventory/attest `node_modules` or every environment setting, and it is not safe to package private tracked material merely because Git reports a clean tree. Untracked evidence outside the build-input directories can remain locally without entering `git archive`. Worktree raw-byte hashes and Git archive blob bytes can differ under normal checkout line-ending conversion; they must be compared within their respective scopes rather than presented as identical by definition.

The implementation commit and real local run are now complete for the stated scope. Sanitized real-run evidence and this report update belong to a subsequent documentation/evidence commit; the output manifest continues to identify `80e2f9874e255fd8390e94973dc1033a00a41493`. The ignored candidate directory stays local, unuploaded and uninstalled. Later pagination implementation, locale changes, tests or other work after the source freeze was released are **not included in this package or its accepted scope**. A newer report HEAD does not silently rebuild or update the package. Failure residuals and existing local browser traces remain preserved.

The historical Windows ACL/full-suite failures, browser failures, WorkBuddy local-file-access P1, native file reauthorization/cleanup refusal, real cross-AI chains and final product delivery remain open. This increment does not read a real registry, credential, user database or client configuration.

## Change note

Records the verified real local production build and INCOMPLETE package at source `80e2f987…`, plus the 2026-12-08 follow-up package evidence for source `6dcc6bd…` and its packaged CLI help execution. The follow-up outer package-command status is only REPORTED, while the inner build, artifact/checksum/archive checks and help invocation have their own verified scopes. Retains the original fixture source-gate failure and independent P2 inequality, with the precise line-ending addendum. Product, installed-package, real-client and formal release acceptance remain open; the tag release workflow is unchanged.

## Current-head candidate evidence — 2026-12-08

A new local candidate was built from `d7fd2db67874ef8aa76af0e105213835e1d490c0`, after the memory-source picker lazy-loading and review-fix commits were pushed. It remains `INCOMPLETE` and local-only at `release/candidates/ThreadPack-1.7.1-d7fd2db-INCOMPLETE/`.

| Check | Result and boundary |
| --- | --- |
| `npm run package:candidate` | **VERIFIED exit 0** from the live command result. The tool announced the new local `INCOMPLETE` path. The inner `npm run build` exit 0 and Node/npm versions are also recorded in the package manifest. The complete outer stdout/stderr was not preserved as a raw file. |
| Independent package validation | **VERIFIED_LIMITED**: all 1,624 tracked input lengths/hashes match with zero failures; seven regular package files; six checksum entries validate; source ZIP matches `git archive` bytes for fixed commit `d7fd2db…`. Full details and hashes are in [validation summary](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-run-1/validation-summary.json). |
| Packaged CLI `--help` | **VERIFIED** for the fixed packaged CLI: exit 0, 5,368 stdout bytes and empty stderr. Output files and hashes are retained alongside the summary. This does not validate other CLI behavior or installation. |
| Validator attempts | The initial independent validator failed because it incorrectly expected a checksum self-entry; its next attempt exceeded the child process default archive buffer. Both verifier failures are retained in the summary. The corrected validator passed its scoped checks. |
| Product/package status | Candidate remains **INCOMPLETE**. No install, upload, release, deployment, clean-install, cross-machine reproduction or real-client flow was performed. |

The [execution summary](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-run-1/execution-summary.md) records the observed outer command exit and the missing raw terminal capture. This package includes the lazy source choices and post-review error-state fix because both are in its fixed source commit. Stage 8 remains **IN PROGRESS**; overall product acceptance remains **INCOMPLETE**.

## Current-head candidate evidence — 2026-12-08, source 3714354

A second local candidate was built from the exact pushed source commit `371435478a371a878a3c15bf2fd31ef5061d1f20` and remains `INCOMPLETE`: `release/candidates/ThreadPack-1.7.1-3714354-INCOMPLETE/`. The outer `npm run package:candidate` command exited 0. Its build ran TypeScript, Vite web and CLI production builds once using existing local dependencies.

The corrected independent validator reports **VERIFIED_LIMITED, 10 checks, 0 failures**: it checked all 1,629 tracked input paths and raw-byte hashes, the seven package files, five artifact hashes, six checksum entries, exact source ZIP equality with a separate `git archive` of the fixed commit, and packaged CLI `--help` (exit 0). The first validator attempt is retained as a **FAILED checksum-manifest comparison**. Its initial verifier implementation was not retained, so the cause of that failure is not independently established. The corrected verifier reports the checksum check as passed; package bytes and packaging source were unchanged. Raw build streams, verifier and summaries are retained in [local-run-2 evidence](../evidence/ultimate-stage8/candidate-packaging-20261208/local-run-2/evidence-index.md).

No clean install, cross-machine reproduction, full product acceptance, deployment or upload was performed. This package does not include later test-only commit(s); its source boundary is exactly `3714354…`. The package remains local and `INCOMPLETE`.

**Whitespace check exception:** The preserved raw `package-candidate.stdout.txt` contains one trailing space in a Vite plugin line. `git diff --cached --check` reports this one line; the captured log is kept byte-identical. The remaining staged files have no whitespace errors, so the aggregate whitespace check is not reported as clean.

## Current-head candidate evidence — 2026-12-08, source 3ffd312

The current pushed source was packaged once from commit `3ffd312278781456150ee9ea4a66be1b0b1e3c05`, tree `db4caea0d90524274d906806ef493e7ed42504f1`, on `release-candidate/stage8-continuation-2026-12-07`. The local candidate is `release/candidates/ThreadPack-1.7.1-3ffd312-INCOMPLETE/`; it was newly reserved, remains ignored/local, and was not installed, uploaded, published or deployed. Pre-run tracked files were clean. The worktree's pre-existing untracked evidence was preserved.

| Check | Result and boundary |
| --- | --- |
| `npm run package:candidate` | **VERIFIED exit 0**, observed 2026-12-08 13:45:18.061Z–13:45:52.401Z. Raw stdout is 759 bytes / SHA-256 `9bcc3615c250642ee95fd251e4775dfdc2928ceec171a585f60a0f08a9cd3da5`; stderr is empty. See [execution record](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-after-keyboard/package-candidate-execution.json) and the preserved [stdout](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-after-keyboard/package-candidate.stdout.txt) / [stderr](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-after-keyboard/package-candidate.stderr.txt). |
| Production build | **VERIFIED exit 0**: TypeScript, Vite web build and CLI build completed once using existing local dependencies, without a clean install. Node `v24.14.1`, npm `11.11.0`; the manifest records the inner `npm run build` interval and exit. |
| Initial independent validation summary | Preserved as **FAILED**, 8 of 9 checks passing. Its sole failure is the tracked-input inventory comparison; it reports 1,643 tracked and manifest inputs with zero content failures. The diagnosis record attributes the false negative to comparing JavaScript's default code-unit `.sort()` order with `localeCompare()` order: at index 1, the recorded paths differ while each path, byte count and SHA-256 reportedly matches by path. The original validator implementation is not included with this run's retained evidence, so its comparator is not independently confirmed. |
| Read-only inventory diagnosis and repeat recheck | **VERIFIED**: 1,643 tracked paths, 1,643 manifest entries, zero missing, extra, duplicate or content-mismatched entries. The [diagnosis](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-after-keyboard/input-inventory-diagnosis.json) records the ordering-based diagnosis and path/content result; the separate [repeat recheck](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-after-keyboard/independent-inventory-recheck.json) confirms exact path-set equality and zero raw-content mismatches. These read-only results do not change the original validator summary's **FAILED** status. |
| Package files, artifacts, checksums and source ZIP | **VERIFIED** by the preserved validator summary: exactly seven regular files, five artifact lengths/hashes, six checksum entries, and source ZIP byte equality with an independent `git archive` of the fixed full commit. The four packaged HTML/CLI/license/notice files match the build/source inputs. See [validation summary](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-after-keyboard/candidate-validation-summary.json). Its overall `FAILED` status is retained because its original order-sensitive inventory check failed. |
| Packaged CLI `--help` | **VERIFIED**, one invocation, exit 0; stdout 5,368 bytes / SHA-256 `75e4b5c7106d08be81dca44f95a3f20bff5415f1fc576f629b53fa035615e9d6`, stderr empty. This checks help output only, not installation or other CLI behavior. See [execution record](../evidence/ultimate-stage8/candidate-packaging-20261208/current-head-after-keyboard/packaged-cli-help-execution.json) and preserved outputs. |
| Product and release acceptance | **NOT VERIFIED** by this packaging run. No product suites, clean-install, cross-machine reproduction or real-client flows were run. Stage 8 remains **IN PROGRESS** and Stage 9 remains **NOT COMPLETE**; the candidate/product remain **INCOMPLETE**. |

No packaging, build or CLI command was rerun after the initial run. The candidate directory and original validator summary were not overwritten. The package captures this fixed source commit only; subsequent evidence/report files do not change its source boundary.

The captured package and CLI-help stdout files match their execution-record byte counts and SHA-256 values. Trailing spaces in the Vite/help output are preserved as captured.

A small read-only comparison of the two recorded paths reproduces the reported order difference. This confirms the sort-order observation, not the unavailable validator implementation or an overall passing verdict; the original validation summary remains **FAILED**.

## Current-head candidate evidence — 2026-12-08, source 6e44b6f

The current pushed source was packaged once from commit `6e44b6fdf667aedb1bf83f91989438b5766d99b6`, tree `127dfca21046b5c9930f3a9a11d07e27df1a80bf`, on `release-candidate/stage8-continuation-2026-12-07`. The new local candidate is `release/candidates/ThreadPack-1.7.1-6e44b6f-INCOMPLETE/`; it remains ignored/local and was not installed, uploaded, published or deployed. The run followed the MCP output-wait deadline change and its pushed report.

| Check | Result and boundary |
| --- | --- |
| `npm run package:candidate` | **VERIFIED exit 0** from the live command session. The inner `npm run build` recorded exit 0; TypeScript, Vite web and CLI production builds completed once with existing local dependencies (Node `v24.14.1`, npm `11.11.0`; no clean install). |
| Independent tracked-input check | **VERIFIED_LIMITED**: all 1,652 manifest input paths match the current fixed source worktree's raw byte counts and SHA-256 values; zero mismatches. The source boundary is the manifest's full commit SHA above. |
| Package contents and source archive | **VERIFIED_LIMITED**: six artifact checksum entries validate with zero mismatches; the source ZIP is byte-identical to `git archive --format=zip --prefix=ThreadPack-1.7.1/` of the fixed commit. The output directory contains the manifest, checksum file and five artifacts. |
| Verification attempt note | An initial ad-hoc archive comparison used the wrong archive format and the default child-process output buffer was too small. The corrected comparison used the packager's ZIP format/prefix and a larger buffer; it passed. These were verifier setup errors, not a package-command failure. |
| Product use | **VERIFIED_LIMITED** for tarball creation and isolated-prefix install plus `--help`; **NOT VERIFIED** for independent-copy browser use, clean-install, cross-machine reproduction or real-client flow. Filesystem conversion is **VERIFIED_LIMITED** on the synthetic demo fixture. The package and product remain **INCOMPLETE**. |

This advances the local candidate artifact only. Stage 8 remains **IN PROGRESS**; Stage 9 remains blocked on the external client/authorization and real-file review conditions in the [product acceptance snapshot](../threadpack-final-product-acceptance.md#6-外部阻断与历史结果必须保留). No package upload, release or deployment occurred.

The packaged CLI `threadpack-1.7.1.mjs` was copied without modification to a unique temporary directory outside the checkout and invoked as `node <copy> --help` from a separate empty working directory. The source package hash, copied-file hash and post-run source hash were identical (`a46f7eed…`); exit code was 0, stdout was 5,368 bytes, stderr was empty. This verifies the copied CLI help path only; it does not exercise installation, filesystem conversion, browser use or an MCP session.


The candidate source ZIP was unpacked into a unique temporary tree, and the packaged HTML and CLI were placed into the documented `dist` paths. `npm pack --ignore-scripts` **PASSED** (seven files; 566,875-byte tarball). An isolated `npm install --global --prefix <temporary-prefix> --ignore-scripts --no-audit --no-fund --offline` was then attempted and **FAILED / BLOCKED by the local npm cache**: `ENOTCACHED` for `highlight.js`; no network install was attempted. Installation did not complete, so the command shim was not exercised. The temporary workspace remains in `%TEMP%`; npm wrote the failure log under its configured local npm cache logs. No user-global package was changed. This first attempt establishes only that the install could not use the offline cache.


The same tarball was then installed into the isolated temporary prefix with network access enabled: `npm install --global --prefix <temporary-prefix> --ignore-scripts --no-audit --no-fund` **PASSED**, exit 0, adding 110 packages in 48 seconds with empty stderr. From the separate empty working directory, the installed `threadpack.cmd --help` **PASSED**, exit 0, with 5,368 stdout bytes and empty stderr. This verifies a Windows temporary-prefix installation and the CLI help entry point. A subsequent conversion of a temporary copy of `examples/demo-session.jsonl` exited 0 and produced 10 JSONL records. Read-only checks confirmed normalized `message-N` IDs, original IDs in `provenance.platformId`, roles, populated content, expected image/secret redaction, and that the temporary input matched the tracked fixture by SHA-256. An initial ad-hoc assertion failed because it expected the top-level ID to remain `demo-1`; that expectation does not match the documented normalized output shape, and no product defect was found. This limited synthetic conversion does not establish independent-copy browser use, clean-install, security isolation, a conventional user-wide install, another platform, real-client flow, or overall Stage 8 acceptance.