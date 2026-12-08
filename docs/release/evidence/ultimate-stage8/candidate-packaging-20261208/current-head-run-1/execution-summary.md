# Current candidate packaging run — execution record

- Command: `npm run package:candidate`
- Observed exit code: **0**. The terminal result stated `Prepared local INCOMPLETE candidate: release/candidates/ThreadPack-1.7.1-d7fd2db-INCOMPLETE`.
- Source commit/tree: `d7fd2db67874ef8aa76af0e105213835e1d490c0` / `468db97673c0b2d9f0606acfe69fa969967a59f1`.
- Inner build: `npm run build`, exit 0; manifest records Node `v24.14.1`, npm `11.11.0`, using existing `node_modules` without clean install.
- Exact full outer stdout/stderr was not saved as a raw file. Build status is independently present in the generated manifest; outer command exit 0 was observed in the live command result.
- The local package was not installed, uploaded, published or deployed.

An independent validator was first corrected twice: its initial version incorrectly demanded a checksum self-entry for `SHA256SUMS.txt`, then its `git archive` subprocess hit its default output-buffer limit. Both failed verifier attempts are recorded in `validation-summary.json`; the corrected validator used the documented six checksum entries and a 64 MiB archive buffer. The final result records 1,624 tracked input hashes with zero mismatch, seven package files, six valid checksum entries, byte-identical source ZIP to `git archive` of the fixed source commit, and packaged CLI `--help` exit 0. These bounded checks do not establish installability or product acceptance.
