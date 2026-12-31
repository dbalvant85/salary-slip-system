# Salary Slip Android — Backup Foundation

- Approved Android application ID: `edu.shripurwade.salaryslip`
- Stack: Kotlin, Jetpack Compose, Material 3, Java 17.
- Initial scope: secure backup companion app, Android-first.
- WorkManager dependency is included for a later periodic backup worker.

## Current status

This is only the Android project foundation and a clearly marked placeholder UI. Google OAuth, Drive upload/download, encrypted full-system backup creation, integrity verification, restore promotion, audit logging, and scheduled WorkManager jobs are **not implemented yet**.

Do not add real employee data, salary records, bank details, PINs, OTPs, OAuth secrets, or production backup files to this repository.

The approved web HTML baseline (V1.64.105) is separate and must remain unchanged.


## Android-first execution checkpoint — 2026-12-31

Priority order: Android APK first, Web App second, final Excel system third.

### Verified current foundation
- Application ID: `edu.shripurwade.salaryslip`.
- Kotlin + Jetpack Compose + Material 3; Java 17; compile/target SDK 36; min SDK 26.
- Current Android app version: 0.8.0 (versionCode 8).
- Existing screen contains API URL configuration, first-time administrator setup, PIN login, and encrypted session-token handling.
- Android API integration is currently limited to the authentication/setup foundation. The complete payroll application is not yet implemented.
- WorkManager dependency is present; scheduled backup worker is not yet implemented.
- Google Drive OAuth, full encrypted backup/restore, integrity verification, and backup audit flow remain incomplete.

### Delivery rules
1. Continue from this Android branch; do not restart the project.
2. Reuse the existing D1/API and shared payroll rules. Do not create a second database or duplicate business rules.
3. Use the approved HTML/PDF baseline as the visual and calculation reference. Do not spend time redesigning already-approved salary or difference bill PDFs.
4. Implement and test Android features first: authentication, Employee Master, Pay Profile, monthly salary inputs/calculation, salary bill, difference bill, PDF export, Final Lock/audit, backup/restore, offline queue and sync.
5. Do not touch Production database, production branch, or real employee data without explicit authorization.
6. Never commit real employee records, bank details, salary data, credentials, PINs, OTPs, OAuth secrets, or backups.
7. Every milestone must record commit SHA, CI result, APK artifact/version when available, and known remaining work.

### Immediate next action
Audit the existing Android source tree and CI/build configuration, run the current Android build/tests, and fix foundation build blockers before adding payroll screens. Then integrate the existing authenticated API and shared payroll-core rules. No production data migration is part of this step.
