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
