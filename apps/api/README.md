# Employee Master API – Initial Contract

Base path: `/api`

## Administrator authentication

Apply migration `0007_administrator_auth.sql` after migrations 0002–0006.

1. Set a one-time Cloudflare Worker secret `ADMIN_SETUP_TOKEN`; never commit it.
2. Call `POST /api/auth/setup` once with `{ "setupToken": "...", "pin": "six-to-twelve-digits" }`. Setup is rejected after the first Administrator PIN is stored.
3. Call `POST /api/auth/login` with `{ "pin": "..." }`. The response returns a random bearer session token valid for 12 hours.
4. Send that session token as `Authorization: Bearer <session-token>` to protected endpoints.
5. Call `POST /api/auth/logout` to revoke the current session.

6. Call `POST /api/auth/change-pin` with `{ "currentPin": "...", "newPin": "..." }` to change the PIN. The current PIN is verified, all other active sessions are revoked, and the current session remains active.

## Gmail OTP recovery

Apply migrations `0008_administrator_otp_recovery.sql`, `0009_administrator_otp_guardrails.sql`, and `0010_fix_admin_otp_cooldown_trigger.sql` after migration 0007. Migration 0009 adds database-level cooldown and invalidates earlier active challenges; migration 0010 corrects numeric timestamp comparison in the cooldown trigger.

Configure these Cloudflare Worker secrets (never commit them or paste them into chat):
- `GMAIL_OAUTH_CLIENT_ID`
- `GMAIL_OAUTH_CLIENT_SECRET`
- `GMAIL_OAUTH_REFRESH_TOKEN` (OAuth authorization must include Gmail API `gmail.send` scope)
- `ADMIN_RECOVERY_EMAIL` (the registered Gmail sender/recipient address)
- `OTP_HMAC_KEY` (at least 32 random characters; used to HMAC OTPs before storage)

Endpoints:
- `POST /api/auth/recovery/request` – sends a six-digit OTP to the configured recovery email. Returns a random `challengeId`, never the OTP. Requests are rate-limited to one per 60 seconds.
- `POST /api/auth/recovery/complete` – accepts `challengeId`, `otp`, and `newPin`. OTP expires in 10 minutes, permits at most five incorrect attempts, and is one-time use. Successful reset revokes every active session and writes an audit event.

OTP values are never stored in plaintext or returned by the API. Only an HMAC-SHA-256 value is stored, keyed by `OTP_HMAC_KEY`. If Gmail OAuth or HMAC configuration is missing, recovery fails closed with HTTP 503. Gmail delivery is performed by the deployed Worker using Gmail API OAuth; the ChatGPT Gmail connector is not an application-side mail transport. OAuth setup and Cloudflare secret configuration remain deployment prerequisites.

The PIN is stored as a salted PBKDF2-HMAC-SHA-256 hash (210,000 iterations), never as plaintext. Five consecutive incorrect attempts create a 30-second lockout. Successful login resets the failed-attempt counter. Session tokens are stored only as SHA-256 hashes and are revocable.

`ADMIN_SETUP_TOKEN` is only for first-time initialization. Remove that Worker secret after setup. This is a single-Administrator PIN/session foundation. Gmail OTP recovery and PIN change are implemented in the API; device/session management, key rotation, and production security review remain outstanding. Never use real employee data until those controls are complete.

## Health
`GET /health` – public liveness check; returns no business data.

## List employees
`GET /api/employees?department=PRIMARY&status=ACTIVE`

- department: PRIMARY, SECONDARY, or omitted.
- status: ACTIVE, RETIRED, RELEASED, or ALL.
- Results are ordered by department and employee_order. The department roster has a version counter used to prevent stale reorder submissions.


## Department transfer

`POST /api/employees/{id}/department-transfer`

Example (synthetic IDs and version values):
```json
{
  "baseVersion": 3,
  "sourceDepartmentCode": "PRIMARY",
  "targetDepartmentCode": "SECONDARY",
  "sourceDepartmentVersion": 4,
  "targetDepartmentVersion": 2,
  "targetEmployeeOrder": 5,
  "effectiveDate": "2026-12-01",
  "reason": "Approved department transfer"
}
```

- Only active employees can be transferred. The source must match the employee's current department; source and target must differ.
- Both department roster versions and the employee row version are checked. Both roster versions advance atomically to reject stale submissions.
- Target order is inserted at the requested position; remaining employees in both departments are compacted without violating the unique order index.
- Transfer date and reason are retained in `employee_department_history`; the employee profile returns `departmentHistory`.
- The API records an audit event. Historical salary bill snapshots are not rewritten.
- This is a recorded effective date, not a retroactive rewrite of previously locked salary bills. Payroll month eligibility and salary proration are not yet implemented by this endpoint.
- Employee creation now records an initial department assignment in the department-history table.

## Reorder employees within a department

`POST /api/departments/PRIMARY/employees/reorder` or `SECONDARY`.

The request must contain the department's current `baseVersion` and the complete ordered list of employee IDs in that department:

```json
{
  "baseVersion": 1,
  "employeeIds": ["synthetic-employee-02", "synthetic-employee-01"]
}
```

- Every employee in the department must appear exactly once, including inactive historical employees, because the database enforces a unique order across the department roster.
- The operation increments the department roster version and uses a temporary negative ordering pass inside one D1 batch to avoid unique-index collisions during swaps.
- A stale version or incomplete/duplicate employee list returns HTTP 409; reload the roster before retrying.
- Employee create operations also advance the department roster version. Direct employee updates cannot change department or order; those require a controlled workflow.
- The reorder operation writes an audit event. The current bootstrap API actor is still a placeholder and must be replaced by authenticated Administrator identity before production use.

## Automated tests

The API test command runs validation and AES-GCM unit tests plus Miniflare-backed D1 integration tests. The D1 tests apply the schema and migrations in an isolated in-memory test database and exercise employee insertion/order shifting, initial department history, audit records, and invalid insertion rollback. These are local D1-emulator integration tests, not tests against a deployed production D1 database.

## Create employee
`POST /api/employees`

Example using synthetic values only:
```json
{
  "id": "test-employee-001",
  "sevarthId": "SYNTH-0001",
  "departmentCode": "PRIMARY",
  "employeeOrder": 1,
  "fullNameMr": "नमुना कर्मचारी",
  "designationCode": "TEACHER",
  "employeeClass": "CLASS_3",
  "gender": null,
  "mobile": null,
  "dateOfBirth": "1980-05-17",
  "appointmentDate": "2005-06-01",
  "salaryEffectiveMonth": "2026-07",
  "status": "ACTIVE"
}
```

The endpoint validates required fields, date formats, mobile format, department and employee class. `employeeOrder` must be between 1 and the next available position. Inserting at an occupied position shifts that employee and later employees down by one using a temporary negative-order pass inside the D1 batch; affected employee row versions and audit records are updated. A non-contiguous roster is rejected for repair rather than silently reordered. Duplicate Sevarth IDs return HTTP 409. Successful creation writes an initial department-history record and an audit event.

## Sensitive account-data encryption

Bank account numbers and GPF/DCPS/NPS account identifiers are encrypted inside the Worker using AES-256-GCM before they are written to D1. Clients submit the account value over HTTPS; they must not submit a pre-built encrypted envelope.

Configure a 32-byte random key as a Cloudflare Worker secret (never commit it or place it in source control):

```sh
openssl rand -base64 32
npx wrangler secret put DATA_ENCRYPTION_KEY
```

The generated value is entered interactively into Wrangler. The old `ADMIN_API_TOKEN` setting is not used. Configure `ADMIN_SETUP_TOKEN` only for one-time setup, then remove it. Do not send either secret in chat or commit it to GitHub.

- Legacy records use `v1:nonce:ciphertext`. When `DATA_ENCRYPTION_KEYS` is configured, new records use `v2:key-id:nonce:ciphertext`; each value uses a fresh 96-bit nonce.
- The key must decode from Base64 to exactly 32 bytes. If it is missing or invalid, account-history writes fail closed with no database write.
- Employee profile responses expose only account-on-file flags; encrypted account values are never returned.
- Back up every active and retained encryption key securely and separately from database backups. Losing a key makes records encrypted with that key unrecoverable.\n- Keyring mode uses the Worker secret `DATA_ENCRYPTION_KEYS`, a JSON object with `activeKeyId` and a `keys` map. New writes use the active key; v2 reads select the key id embedded in each envelope.\n- Retain old keys until every record encrypted with them has been safely re-encrypted and verified. Legacy v1 records require `DATA_ENCRYPTION_KEY` during migration.\n- Safe rotation rollout: create and back up a new 32-byte key; deploy a keyring containing old and new keys with the new key active; verify new writes and old reads; run a separately reviewed and audited re-encryption job; verify row counts and decrypt samples; only then remove retired keys.\n- The API supports keyring-based new encryption and version-aware decryption utilities. A production bulk re-encryption job and end-to-end restore verification are still pending.
- This is application-layer encryption for the account fields; transport security, access controls, and production key rotation still need a complete security review.

### Account-history request fields

- Bank history accepts `accountNumber` (6–24 digits), not `accountNumberEncrypted`.
- Pension history accepts `gpfAccount`, `dcpsAccount`, or `pran` according to `pensionType`; the Worker encrypts the selected value.

## Current scope boundary
This is the first Employee Master API slice, not the complete employee onboarding workflow. Pay, bank and pension history creation with forward-only effective dates, row-version conflict checks, account encryption, retirement/release commands, and employee department history are implemented in the current API slice. Production use still requires real Administrator PIN/OTP authentication, verified actor identity and approval authorization, field-level authorization, key rotation, and tests against a deployed D1 database. Administrator PIN sessions and Gmail OTP recovery are implemented, but deployment, verified recovery-email ownership, device/session management, and production security review are still required.

Do not submit real employee or bank data to this initial API.


## Backup integrity and restore safety boundary

The API package includes a SHA-256 backup manifest helper. A manifest records a backup id, timestamp, database name, byte length and SHA-256 digest. Verification rejects truncated, modified, empty, malformed or unsupported backup artifacts. Store the manifest beside the backup and preserve both together in the Drive archive.

A matching checksum proves that the bytes have not changed since the manifest was created; it does not prove that a SQLite/D1 export is logically consistent or that it can be restored. Before production restore, make a separate current backup, verify the checksum, restore into an isolated test database, apply/verify schema and migration versions, run integrity checks and representative row-count/relation checks, then approve promotion. Never overwrite the only existing backup or a locked salary bill archive.

## Bulk account-data re-encryption safety boundary

The prepareReEncryptionBatch helper prepares at most 100 proposed row updates at a time. It decrypts each source record, encrypts it with the active key, and verifies the new ciphertext before returning updates. A corrupt source record, duplicate id, or invalid batch causes the entire preparation call to fail closed. Already-current records are skipped. This helper does not itself write to D1; a production migration runner must apply each prepared update with compare-and-swap conditions, audit the operator and before/after key ids, checkpoint progress, and verify all rows before any retired key is removed.


## Isolated backup-restore verification contract

`verifyBackupRestore` is a second-stage verifier layered on top of the SHA-256 manifest check. It requires an adapter that restores the artifact into a newly-created isolated SQLite/D1-compatible database, then runs SQLite `integrity_check`, `foreign_key_check`, schema-version validation, required-table checks and optional expected row-count checks. The isolated database is closed and deleted in a `finally` path on both success and failure.

This verifier is deliberately not wired to production D1 and cannot promote, overwrite or restore the live database. The repository currently defines and tests the safety contract with synthetic adapters; a real Wrangler/D1 isolated restore adapter and deployment-specific restore runbook remain required before claiming end-to-end restore verification. Do not use this contract as evidence that a production backup has been restored successfully.


## Employee Master reference and import preview APIs

- `GET /api/departments` returns the configured Primary (`PRIMARY`) and Secondary (`SECONDARY`) department records in stable display order.
- `GET /api/designations` returns the approved Marathi designation catalogue: मुख्याध्यापक, उपशिक्षक, उपशिक्षिका, लिपिक, प्रयोगशाळा सहाय्यक, शिपाई, स्वयंपाकी, कामाठी, मदतनीस and configurable इतर पदनाम.
- `POST /api/employees/import/preview` accepts `{ "employees": [...] }` with 1–500 records. It validates each row, checks Sevarth IDs against the current Employee Master and detects duplicates inside the submitted batch. The response includes row-level errors and counts.

Import preview is read-only: it never inserts, updates, reorders or approves employee records. A separate Administrator-reviewed commit workflow, Excel workbook parsing, bulk transactional insert, and import audit/backup are still required before bulk upload is enabled. Use synthetic sample values only during development.


### Administrator-confirmed bulk import commit

`POST /api/employees/import/commit` accepts `{ "confirm": true, "departmentVersions": { "PRIMARY": n, "SECONDARY": n }, "employees": [...] }`. It revalidates every row against current Employee Master data, requires the caller to supply current roster versions for each included department, and appends rows in contiguous employee-order sequence. It then commits department version changes, employee records, initial department history and per-employee audit events in one D1 batch transaction. Any constraint or version failure rejects the transaction rather than accepting a partial batch.

The current commit workflow intentionally appends only; inserting rows into the middle of an existing roster remains a separate reorder workflow. It is not an Excel file parser: workbook-to-JSON conversion and a UI confirmation step are still required. Preview first, then obtain the latest department roster versions, then commit. Keep using synthetic records until repository privacy and deployment security review are complete.

## Monthly payroll preview and versioned draft

Apply migration `0015_group_insurance_bill_snapshot.sql` after migrations `0002`–`0014`. The baseline `database/schema.sql` also includes the new column for fresh databases.

- `GET /api/payroll/rates?salaryMonth=YYYY-MM` returns the effective rate set for that month.
- `POST /api/payroll/rates` accepts `effectiveFrom` (YYYY-MM-DD), `daPercentBp`, `hraPercentBp`, `taAmount`, and `groupInsuranceAmount`. Rate history is append-only and must be entered chronologically.
- `POST /api/payroll/inputs` upserts a month's employee-specific GPF, NDST, Income Tax, other deductions, other allowances, approved difference amount and salary-payable flag. Each write is audited.
- `POST /api/payroll/preview` accepts `departmentCode` and `salaryMonth`. It uses effective pay/pension history, rate sets, monthly inputs, Group Insurance exemptions and the shared payroll-core calculation. Missing pay/pension history blocks the preview.
- GPF carries forward from the latest input in the current financial year (April onward). NDST carries forward from the previous available month unless an input exists for the selected month.
- PT is calculated from the shared monthly schedule. DCPS/NPS is calculated as 10% of Basic plus rounded DA. Group Insurance is included as a separate deduction and employee exemptions are respected.
- `POST /api/payroll/drafts` recalculates on the server, checks role-wise Gross and department totals, then saves an independent DRAFT version with employee line snapshots, rate snapshot, Kirda role summaries and reconciliation records.

A DRAFT is not a Monthly Review approval, Approval Checklist completion, Final Lock, PDF generation or Google Drive archive. These remain separate pending workflows. Do not apply migration 0015 to production until a verified pre-migration backup exists.
 
## Group Insurance exemptions and Approval Checklist

- `GET /api/payroll/group-insurance-exemptions?departmentCode=PRIMARY&salaryMonth=YYYY-MM` lists active employees and any effective Group Insurance exemption for the selected month.
- `POST /api/payroll/group-insurance-exemptions` records an employee exemption with effective dates and a mandatory reason. Overlapping exemption periods are rejected. The write and audit event are stored together.
- `GET /api/payroll/bills/{billRunId}/review` returns the immutable DRAFT snapshot lines, reconciliation records and checklist state.
- `POST /api/payroll/bills/{billRunId}/checklist` records an Administrator confirmation only after the API rechecks the corresponding financial condition. The six financial checklist items are server-validated.
- PDF page review items remain unavailable until exact-template PDF output and integrity hashes exist.
- `POST /api/payroll/bills/{billRunId}/final-lock` requires explicit confirmation and Administrator PIN, all eight checklist items, and verified hashes for both PDF pages. It currently fails closed while PDF generation/hash verification is not available. No bill can be locked prematurely.

The Final Lock endpoint is a guarded backend contract, not evidence that final bill PDF generation or permanent Google Drive archiving is complete. Do not use production payroll until exact-template PDF output, archival, backup and end-to-end verification are complete.
