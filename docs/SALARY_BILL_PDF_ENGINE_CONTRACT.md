# Salary Bill PDF Engine — implementation contract

## Source template invariants
- Both reference bill PDFs contain 22 pages: 11 monthly bills, two pages per month.
- Page geometry is 792 × 612 pt (US Letter landscape). Do not convert to A4.
- Page 1 contains the monthly salary table and the Kirda Khatawani summary beneath it.
- Page 2 contains the deductions/remittance table and the large editable टीप area.
- Primary and Secondary are separate templates. Their column widths, row heights, role summary categories and employee capacities must not be unified by assumption.
- Preserve the original Marathi headings, ordering, border geometry, blank-cell behavior, totals and alignment.

## Snapshot fields
Migration 0016 adds:
- `salary_bill_lines.bank_account_encrypted_snapshot`: encrypted bank account number used on Page 1.
- `salary_bill_lines.gpf_account_encrypted_snapshot`: encrypted GPF account number used on Page 2.
- `salary_bill_runs.page2_note_snapshot`: Page 2 टीप text, captured with the bill version.

These fields are intentionally nullable for historical rows. Do not fabricate missing historical account numbers or notes. New bill creation must capture the values effective for the salary month. Account numbers must be decrypted only inside the authenticated PDF generation path and must not be returned by general review/list APIs.

## Rendering and locking gates
1. Build the PDF from immutable bill snapshots, not live employee/rate tables.
2. Render exactly two landscape pages for each department bill.
3. Embed a Marathi-capable font and verify glyph coverage before release.
4. Validate page dimensions, page count, required labels, employee order, totals, role summary reconciliation, and account-number placement.
5. Compute SHA-256 over the completed PDF bytes; persist the page hashes only after successful render and verification.
6. Final Lock remains blocked until both page hashes and every approval checklist item are present.
7. A corrected/relocked bill is a new version; never overwrite an older locked PDF.

## Known data gaps
- Historical rows predating migration 0016 have no account-number or note snapshot unless separately backfilled from an authorized source.
- Do not use a combined परिचर / शिपाई role label. The reference Secondary Kirda Khatawani distinguishes these categories; designation mapping must preserve that distinction.
- Employee row capacity must be derived from the approved department template and validated against all supplied months, not inferred from one sample page.
