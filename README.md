# Salary Slip System

Cross-platform school payroll system for Primary and Secondary departments.

## Project status
Foundation phase. Initial database schema, architecture notes, payroll rule specification, and shared calculation-core draft are being built incrementally. They must pass review and automated tests before production use.

## Security
This repository is public during initial development and contains source code and synthetic test data only. Never commit real employee records, Sevarth IDs, bank details, salary data, credentials, PINs, OTPs, database exports, production backups, or real payroll PDFs.

## Non-negotiable requirements
- One shared payroll calculation rule set across Web, Android, and Excel.
- Separate Primary and Secondary employee data and department totals.
- Preserve the original supplied salary-bill PDF layout; do not redesign it.
- Require preview, approval, and financial reconciliation before Final Lock.
- Never silently overwrite a Final Locked bill; corrections create new retained versions.
- Detect concurrent edit conflicts; never silently overwrite another user's changes.
- Google Drive is for backup and archive storage, not the live transactional database.
- No paid service or upgrade without explicit Administrator approval.

## Repository map
- docs/architecture.md — system architecture.
- docs/payroll-rules.md — calculation and validation rules.
- database/schema.sql — initial relational schema.
- database/migrations/ — incremental schema changes.
- packages/payroll-core/ — shared salary calculation core and tests.

## Security migration runner
- `apps/api/RE_ENCRYPTION_RUNNER.md` documents the bounded, resumable encryption key-rotation runner and its current integration boundary.
- Migration `0011_security_migration_jobs.sql` adds durable checkpoint/job metadata; no production key rotation is run automatically.

- Administrator-only D1 encryption key rotation API and lease-protected checkpoint runner are documented in `apps/api/RE_ENCRYPTION_RUNNER.md`; production rotation remains gated on CI and verified backups.
