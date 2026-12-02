# Backup and Migration Strategy

## Supported formats

ThreadPack currently imports project backup versions v1–v9. The header declares record counts and format capabilities. Versions v1–v8 have no v9 integrity manifest. Version v9 adds a source project ID, migration history and an ordered manifest over record fingerprints and record counts. This manifest detects internal mismatch; it does not authenticate who created the file.

## Preflight and restore

Selecting a backup starts a read-only, streaming preflight. It checks UTF-8 JSONL syntax, supported record ordering, declared versus observed record counts and, for v9, the ordered manifest and migration-record fingerprints. Memory records also have their content fingerprint checked during preflight, along with the bounded enum and expiry fields needed to produce a migration preview. This is not a full memory-schema or cross-record validation.

The preview stores five one-byte enum codes per memory record, plus a scan-start timestamp. The local UI gives each record an ordinal in source order and displays 50 records per page. It omits record IDs, project IDs, topics, statements, evidence references and quotes, fingerprints and signature payloads. A current AI-origin `confirmed` record projects to `needs-review` because imported confirmation is not authenticated on this device. Expired nonterminal entries project to `expired` at the captured scan time. User-origin confirmed entries retain their displayed lifecycle state while their imported confirmation remains unauthenticated. Existing terminal statuses remain historical and have unauthenticated lifecycle history. These are read projections; the backup is not rewritten.

Because expiration is time-dependent, the UI identifies the scan-start time used by the preview and warns that an entry may expire before restore. Restore rereads the original file and validates full record schemas, memory relationships, evidence bindings, candidate/task references and signed trust history before publishing the separate imported project. A passing preflight or v9 manifest does not guarantee restore success or establish file authenticity.

## Recovery behavior and limits

The original backup remains the retry source. Restore uses a temporary project and cleans its staging records on failure; it does not overwrite an existing project. A repeated import of the same deterministic migration identity opens the existing imported project rather than creating another copy. Progress is shown while restoring, but a persistent resume cursor is not implemented. After a browser or process interruption, the user must select the original file and start again.

The temporary project carries a local restore lease owner and expiry. Session, revision, memory, trust-record and final-publication writes validate and renew this lease in the same IndexedDB transaction that writes their data. Stream processing renews periodically. Stale cleanup uses the lease expiry for new restores and retains the 24-hour `restoringSince` fallback for older staging records. Cleanup and guarded writes both include the project store, so IndexedDB serializes them: cleanup either removes the stage first and later writes fail closed, or observes a renewed lease and preserves it. This prevents an active long-running restore from being published as successful after another tab removes its earlier session history. Lease metadata is local coordination state, not a client identity or trust credential.

## Verification status

The per-memory preview has synthetic unit and browser coverage across v2–v9 fixtures, including expiry boundaries, untrusted imported confirmations, terminal history, malformed fingerprints/enums, privacy sentinels and page-size boundaries. Restore-lease coverage includes two tabs crossing the stale-time boundary, expiration cleanup, legacy lease-less staging cleanup and a full source-file retry. It does not establish compatibility with an authentic historical backup corpus, arbitrary process/browser crash recovery, durable stream resume, disk-exhaustion safety, power-loss consistency, or peak memory behavior for much larger files. Those remain `NOT VERIFIED`; see the Stage 8 phase report and acceptance matrix.
