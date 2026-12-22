# Resumable encryption key rotation

Migrations 0011–0014 add durable job/checkpoint metadata, worker leases, a
terminal checkpoint value and a database-enforced single-running-job constraint. The runner in `src/re-encryption-runner.ts` is
connected to D1 through the allowlisted adapter in
`src/d1-re-encryption-store.ts`.

## Administrator API

All routes require the existing Administrator Bearer session:

- `POST /api/security/key-rotation/start` with a reason of at least 8
  characters. Requires `DATA_ENCRYPTION_KEYS` to contain the active key and
  all retained keys needed to decrypt existing v2 records. The legacy
  `DATA_ENCRYPTION_KEY` is used to read v1 records.
- `POST /api/security/key-rotation/{jobId}/step` processes one page (up to
  100 rows) from one encrypted column. Call again until the response status is
  `COMPLETED`.
- `GET /api/security/key-rotation/{jobId}` returns job status and counters.

Only one RUNNING job may be created. Each step obtains a 120-second database
lease; row writes and checkpoint writes are guarded by that lease. SQL table
and column names are selected only from a hardcoded allowlist.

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
- Corrupt or undecryptable source data fails the job closed; inspect the
  record/key configuration before starting a new job.
- Start and completion are recorded in `audit_events`; failures are recorded
  without exposing ciphertext or plaintext in the API response.
- Keep every old key until the job is completed and a separate verification
  confirms that no records still depend on it.

## Production boundary

The API implementation and D1 adapter are now present with synthetic D1 tests.
Do not run a production rotation until the API workflow passes, a fresh
encrypted D1 backup has been verified, the active keyring and legacy key are
configured in Cloudflare secrets, and an Administrator has reviewed the
expected migration scope. This feature does not itself create or restore D1
backups and does not prove SQLite logical integrity.
