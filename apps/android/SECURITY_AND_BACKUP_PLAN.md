# Android Security and Backup Implementation Plan

## Approved identity
- Android application ID: `edu.shripurwade.salaryslip`
- Repository: `dbalvant85/salary-slip-system`
- Development branch: `feature/android-backup-foundation`

## Security rules
- Never store the Administrator PIN, OTP, Gmail password, OAuth client secret, refresh token, or encryption keys in source code, resources, logs, or GitHub Actions artifacts.
- Use Android Keystore-backed encryption for locally staged backup material and sensitive local preferences.
- Keep session tokens out of logs and use the platform secure storage design after threat-model review.
- Require explicit Administrator authorization for backup restore.
- Before restore: create a safety backup, verify manifest/checksum, validate the artifact in isolation, show a preview, require confirmation, then record an audit event.
- Never delete or overwrite a Final Locked salary bill or the only known-good backup.
- Google Drive is an encrypted backup/archive destination only, not the live payroll database.
- Use the registered Administrator Gmail account for Drive authorization; do not request the user's Gmail password in the app.
- WorkManager periodic work is best-effort and subject to Android battery/network scheduling; it is not an exact-time guarantee.

## Implementation sequence
1. Android build pipeline and project validation.
2. Administrator PIN login, logout, and session lifecycle against the existing API.
3. Google Drive OAuth authorization and least-privilege file access.
4. Full-system backup export contract and encryption envelope.
5. Upload, listing, download, checksum verification, and backup metadata.
6. Isolated restore validation, safety backup, approval, promotion, and audit.
7. WorkManager periodic and event-triggered backup scheduling.
8. Instrumented tests and release signing configuration.

## Current implementation status
The Android module currently contains a Compose placeholder screen and build dependencies only. Authentication screens, token storage, Drive OAuth, backup creation/upload, restore, audit integration, and WorkManager jobs are not implemented. The existing API documentation states that production deployment and security review are still prerequisites.
