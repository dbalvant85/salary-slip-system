# Salary Slip Android — Backup Foundation

- Approved Android application ID: `edu.shripurwade.salaryslip`
- Stack: Kotlin, Jetpack Compose, Material 3, Java 17.
- Initial scope: secure backup companion app, Android-first.
- WorkManager dependency is included for a later periodic backup worker.

## Current status

This is only the Android project foundation and a clearly marked placeholder UI. Google OAuth, Drive upload/download, encrypted full-system backup creation, integrity verification, restore promotion, audit logging, and scheduled WorkManager jobs are **not implemented yet**.

Do not add real employee data, salary records, bank details, PINs, OTPs, OAuth secrets, or production backup files to this repository.

The approved web HTML/PDF baseline (V1.64.113) is separate and must remain unchanged.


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


## Verified Android release build — 2026-12-31

- GitHub Actions workflow: `Android Build` completed successfully on branch `feature/android-backup-foundation`.
- Source commit: `e33a8730508bbd0e93e07634d86ff2eb2f799d0c`.
- Release signing secrets and keystore restoration steps passed.
- `:app:assembleRelease` completed successfully.
- Signed release APK artifact: `salary-slip-android-release` (artifact ID `18322639385`), containing `app-release.apk` (8,426,407 bytes).
- This is a verified release APK of the current Secure Backup foundation (version 0.8.0), **not yet the complete Salary Slip payroll app**.
- Workflow run: https://github.com/dbalvant85/salary-slip-system/actions/runs/52948523882

### Next milestone
Retain the working secure session/backup foundation and implement the authenticated payroll app shell and Employee Master integration against the existing API. Do not label the foundation APK as the finished payroll app.


## Main dashboard navigation update — 2026-12-31

- Replaced the post-login landing view with a Salary Slip Dashboard entry screen.
- Added navigation entries for Employee Master, Pay Profile Setup, Monthly Salary Bill, Difference Bill, Reports & PDF, and Backup & Security.
- Existing Google Drive and encrypted backup actions are retained under the Backup & Security screen.
- The additional payroll modules are navigation placeholders at this milestone; their API-backed workflows are not yet complete.
- Source commits: `1ec69389f8ccf4522caf510c1be8352616b5b71d` and `de6df769a0542ea36b8b94a5b095b31e5fef7b39`.
- A new Android CI build is required before distributing this dashboard update.


## Android parity acceptance plan — HTML V1.64.113

The uploaded `Salary_Slip_System_V1_64_113.html` is the authoritative functional and UI reference. Android must implement native workflows with the same business rules; matching the dashboard appearance alone is not acceptance.

### Required feature groups

| Group | Required Android workflow | Acceptance evidence |
|---|---|---|
| Dashboard | Live active employee counts by department, monthly bill status, module navigation, quick actions | Authenticated API response and navigation tests |
| Employee Master | List, search, department/status filters, add/edit/archive/restore, profile/history, safe XLSX template/import/export | API integration tests, validation/conflict tests |
| Monthly Salary Bill | Master load, previous-month copy, auto-generate, component inputs, calculations, bulk adjustments, draft save, preview, Excel/PDF export | Shared payroll-core fixtures and reconciled totals |
| Pay Profile Setup | Basic/Grade Pay history, July increment, DA/HRA rates, TA, GPF, DCPS/NPS, NDST, PT, IT, insurance and other deductions | Effective-date and month-boundary tests |
| Difference Bill | Six DRAWN/DUE history workspaces, monthly calculation, saved history, detailed/department/consolidated reports | Reference cases and report total reconciliation |
| Reports & History | Draft/final history, preview, versioning, re-export, audit trail | Immutable final-lock and audit tests |
| Settings & Backup | Admin security, PIN recovery, Drive OAuth, encrypted backup/verify/restore, database audit, sync | Security, backup integrity and restore tests |

### Implementation order and release gates

1. **Foundation and Employee Master:** authenticate, fetch employees from `/api/employees`, show real dashboard counts, list/search/filter employees, and connect employee profile/history APIs.
2. **Pay Profile Setup:** implement effective-dated pay and deduction workspaces against existing API/schema; do not create local-only shadow data.
3. **Monthly Salary Bill:** call shared `packages/payroll-core` through the API; implement copy/auto-generate, adjustments, draft and review workflow.
4. **Difference Bill:** implement DRAWN/DUE history and calculation using approved rules; preserve locked report layouts and required titles.
5. **Reports, Final Lock and Backup:** complete PDF/Excel output, audit, lock/unlock authorization, backup and restore.
6. **Parity verification:** test every user-visible control, API failure, offline/conflict case, month boundary and calculation fixture before release APK.

### Non-negotiable acceptance rules

- No placeholder-only controls in a release. A control is either fully functional or visibly marked as not yet available and excluded from release acceptance.
- Never invent employee counts or payroll values; display API-backed values or a clear unavailable/error state.
- Use the existing Central API/database and shared payroll core. Do not fork calculations in Android.
- Preserve the approved HTML V1.64.113 and all locked PDF/report rules; do not modify the HTML as part of Android work.
- Do not claim feature parity until each row above has implementation and test evidence.
- Keep synthetic test data only; no real employee, bank, PIN, OTP, credential or production backup data in GitHub.


## Employee Master API integration milestone — 2026-12-31

- Added an authenticated Android GET client for `/api/employees?status=ACTIVE`.
- Employee Master screen now loads live Active employee records from the existing Central API; it is no longer a static placeholder.
- Added local department filtering (All / Primary / Secondary) and search by Marathi name or Sevarth ID.
- Dashboard total / Primary / Secondary active employee counters derive from the fetched API records. They remain zero until the list is loaded; no sample employee counts are fabricated.
- Added loading, empty, refresh, and API error states.
- No employee data or credentials are committed to GitHub.
- Source commits: `2de07a14eb49ec9e361f73d67d7558b65f65db17`, `60406855a90268556f734f1bb0b563e894cab6b9`, `1b0f8894be1961d2021c584ed5a1c4ee05156c4d`.
- CI run for the Employee Master integration: https://github.com/dbalvant85/salary-slip-system/actions/runs/52953391114 (queued at checkpoint time; build result not yet confirmed).

### Remaining Employee Master work
- Fetch and show employee profile with pay, bank and pension history.
- Add / edit / lifecycle changes with optimistic concurrency and audit.
- XLSX template / import preview / commit and export workflows.
- Verify against a non-production test database before release.


## Employee Profile read workflow — 2026-12-31

- Employee list cards open the authenticated `GET /api/employees/:id/profile` endpoint.
- Profile response displays employee identity/service fields plus pay, bank, pension and department-transfer history.
- Bank account number and encrypted pension identifiers are intentionally never returned by the API; UI displays only safe metadata/availability flags.
- Added loading/error states and return navigation to Employee Master.
- Android Release CI passed after replacing an unavailable Compose `Divider` with a native 1dp separator.
- Verified CI run: https://github.com/dbalvant85/salary-slip-system/actions/runs/52956928268
- Commit: `53fde506fae6181ab6e4f6256dac9f19a7a7e2ad`
- Signed APK artifact: `salary-slip-android-release`, artifact ID `18326996112` (expires 2027-01-30).
- The profile/history workflow still requires on-device verification against the test environment before being marked accepted.

### Employee Master remaining work
- Add employee create/edit and active/retired lifecycle screens with concurrency checks and audit reason.
- Add pay/bank/pension history-entry forms wired to the existing guarded history POST endpoints.
- Add employee XLSX import preview/commit and export.
- Validate against non-production data; do not use real employee details in tests or commits.


## Employee Master create workflow — 2026-12-31

- Added a native Android employee registration form with required identity, department, employee class/order, date and salary-effective-month fields.
- The form submits to the existing authenticated `POST /api/employees` Central API; server validation, department roster ordering, uniqueness constraints and audit writes remain authoritative.
- On successful create, Android refreshes the Active employee list from the API. API errors are shown in the form; no local-only employee record is created.
- Source commits: `c848759f13821b838adb9cd589affc5511954d81`, `b9fe8358cba4f90707db6e7ad64c3360b89ce304`, `cddc5add40cc7ac1bc71d5b669b2aa9d44367f6d`.
- CI build and device validation are pending.
- Still pending in Employee Master: edit workflow, pay/bank/pension history entry forms, lifecycle actions, and XLSX import/export. Do not mark Employee Master complete yet.


## Android Pay / Bank / Pension History Entry — 2026-12-31

- Added Profile action to open a new service-history entry screen with Pay, Bank and Pension sections.
- Pay form supports 6th/7th CPC fields; Bank form validates account length and IFSC; Pension form supports GPF/DCPS/NPS/Not Applicable.
- Writes use existing authenticated `POST /api/employees/:id/history/:kind` with employee `row_version`, effective date and reason. Server remains authoritative for validation, immutable chronology, encryption and audit.
- Account identifiers are masked in the UI and sent only over HTTPS to the API for server-side encryption; never log or commit these values.
- After save, Android reloads the employee profile from Central API.
- Source commit: `756b15bbdc807451700fd5c5f668040762ef711b`.
- CI and device testing are pending. Do not mark this workflow complete until both build and real-device/API validation pass.



## Approved UI Theme — Navy / Gold 3D (2026-12-31)
- Locked visual direction: Royal Navy Blue + Gold premium theme with high-contrast multicolour accents.
- Primary buttons use a vertical gradient (light at top, dark at bottom), raised embossed depth, visible lower edge, highlight border, shadow, bold text and consistent minimum height.
- Employee cards use a Golden Outline; metadata chips use thin differentiated cyan / gold / magenta outlines.
- Exit confirmation uses corrected Marathi title `ॲप बंद करायचे आहे?`, horizontal Green Cancel (left) and Red Exit (right) buttons with large bold white text.
- Dashboard module tiles use consistent dimensions and raised gradient treatment.
- Custom Salary Slip System launcher icon and app label are set in AndroidManifest.
- Preserve all payroll, employee, history, API and navigation behavior while evolving visual styling.
- Latest theme commits: `5f40c8f`, `07d1514`, `e5bed64`, `c894e14`, `ddcdbf7`.
