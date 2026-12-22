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