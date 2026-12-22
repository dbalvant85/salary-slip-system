# Resumable encryption key rotation

Migration 0011 adds the durable job/checkpoint record. The runner in
`src/re-encryption-runner.ts` is deliberately a storage-adapter contract, not
a public HTTP endpoint. It processes one bounded page at a time and hardcodes
the four encrypted employee-history columns; callers cannot supply SQL table
or column names.

## Safety properties

- Each page is limited to 100 records.
- Every envelope in a page is decrypted and every replacement is encrypted and
  authenticated before the first write is attempted.
- Writes use compare-and-swap semantics: update only when the stored ciphertext
  still equals the value read by the page.
- A compare-and-swap conflict does not advance the checkpoint. A retry rereads
  the page and skips rows already encrypted with the active key.
- If the process stops after writes but before checkpoint persistence, replay is
  safe and idempotent.
- Corrupt or undecryptable source data fails the page before any write.
- The old key must remain available until all four columns have been scanned,
  all rows have been verified, and the job is independently audited.

## Integration boundary

This commit supplies the bounded runner and tested storage contract. It does
not yet expose an API route or implement the production D1 adapter/job lease.
The next integration step must make job creation/resume Administrator-only,
persist each checkpoint in `security_migration_jobs`, use D1 conditional
updates, and write audit events. Do not run a key rotation in production yet.
