# Salary Slip System — Web UI

React + TypeScript + Vite Employee Master interface.

## Run locally
```bash
npm install
npm run dev
```

Set `VITE_API_BASE_URL` to the deployed Worker origin when the UI is hosted separately. Same-origin deployment is preferred. The API must provide the required CORS policy if cross-origin hosting is used.

## Current scope
- Administrator PIN login (server-side verification; token held in sessionStorage).
- Primary / Secondary roster view.
- Active / Retired / Released filters and employee search.
- Responsive Royal Navy Blue + Gold visual foundation.

## Not yet enabled
Create/edit employee forms, profile/history panels, Excel workbook parsing, payroll bill workflows and PDF rendering. These are intentionally not simulated; they will be connected to the validated API contracts in subsequent increments.

Never put real employee data, PINs, bank details, tokens, or production backups in this repository.
## Employee Master workflows
- Add and edit employee records through the authenticated API.
- View profile and effective-dated pay, bank and pension history counts.
- Add new pay, bank and pension history records with effective date and reason. Sensitive bank/pension account values are encrypted by the API.
- Import up to 500 employees from Excel. Download the template, fill the first worksheet, preview server-side validation and explicitly confirm atomic import. Import appends to the end of each department roster; it does not insert in the middle.
- The import template uses canonical field codes. Mobile values should be entered as text in Excel to preserve leading zeros.

Excel import is browser-side workbook parsing followed by API-side validation. Preview does not write employee records. Commit requires explicit Admin confirmation and current department roster versions.

## Monthly Salary Bill (calculation preview and draft)
- Configure an effective-dated DA/HRA/TA/Group Insurance rate set. Percentages are stored as basis points; existing effective dates are not overwritten.
- Generate a department- and month-specific server-calculated preview using active employee pay/pension history and monthly employee inputs.
- Edit monthly GPF, NDST, Income Tax, other deductions, other allowances, approved difference amount, and salary payable status per employee.
- PT is calculated automatically by the shared payroll core monthly schedule. DCPS/NPS is calculated as 10% of Basic plus rounded DA. Group Insurance is applied from the effective rate unless an employee exemption is active.
- Role-wise Gross summaries are reconciled against employee Gross totals.
- Save a DRAFT version. The API recalculates from current server data, snapshots employee salary lines and effective rates, persists role summaries and reconciliation records, and assigns an independent version number.
- DRAFT is not a Monthly Review approval, Final Lock, PDF export, or archived final bill. Those workflows remain separate and must not be represented as complete.

## Approval Checklist (in progress)
- After saving a DRAFT, the UI loads the persisted bill snapshot and its server reconciliation records.
- Six financial checklist items can be confirmed only after server-side checks pass.
- PDF page 1 and page 2 review items are intentionally disabled until exact-template PDF generation and SHA-256 integrity verification are implemented.
- Final Lock remains disabled in the UI and the API rejects it without both verified PDF page hashes and all eight checklist items. This is deliberate fail-closed behavior, not a completed production lock-and-archive workflow.
