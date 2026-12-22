# System Architecture (Foundation)

## Goals
- One canonical payroll database shared by Web, Android, and Excel.
- Shared, versioned salary calculation rules.
- Separate Primary and Secondary department payroll records and totals.
- Offline-capable clients with queued changes and explicit conflict resolution.
- Administrator approval, validation, final locking, immutable bill versions, and audit history.
- Google Drive is used for backup and archive storage, not as the live transactional database.

## Initial technology direction
- Web: React + TypeScript.
- API and database: Cloudflare Workers + D1 (SQLite-compatible), subject to free-tier quota and operational validation.
- Android: Kotlin + Jetpack Compose.
- Excel: VBA-enabled workbook with API-based synchronization.
- Source control: GitHub.
- Backup/archive: Google Drive, with encrypted database backups.

No paid plan, domain, or service upgrade may be enabled without the Administrator's explicit approval. Free-tier limits must be monitored; no free-tier uptime guarantee is assumed.

## Logical layers
1. Presentation clients: Web, Android, Excel.
2. API boundary: authentication, authorization, validation, idempotency, synchronization.
3. Domain layer: employee lifecycle, salary rules, calculations, monthly bill workflow, difference bills.
4. Persistence: normalized relational tables and append-only audit/version records.
5. Document layer: exact-layout PDF rendering from approved source templates.
6. Backup layer: encrypted snapshots and versioned PDF archives in Google Drive.

## Consistency and offline behavior
- Every mutable record has a version and updated timestamp.
- Client writes include the version they last read.
- A version mismatch returns a conflict; no silent last-write-wins overwrite.
- Offline changes remain queued locally and are revalidated by the API on sync.
- Final Lock is online-only unless a future explicitly approved design proves safe offline locking.
- Finalized bill snapshots are immutable. Corrections create a new version and preserve the old one.

## Security boundary
The GitHub repository is public during initial development. Commit source code and synthetic fixtures only. Never commit employee PII, bank details, payroll data, PINs, OTPs, credentials, production exports, or backups.
