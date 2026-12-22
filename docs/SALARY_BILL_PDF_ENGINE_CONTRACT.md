# Salary Bill PDF Engine — implementation contract

## Source template invariants
- Primary and Secondary bills are separate templates. Never combine their employee lists, column arrangements, or Kirda Khatawani categories.
- Every title, section title, column heading, and category label must match the corresponding source template exactly, including Marathi wording and ordering.
- Exact page geometry, font metrics, border positions, and visual reproduction of the source PDF are not mandatory. The generated document must nevertheless be clear, readable, consistently formatted, and print-ready.
- Page 1 contains the monthly salary table and the department-specific Kirda Khatawani summary.
- Page 2 contains the deductions/remittance table and the large editable टीप area.
- The source templates include these Page 1 headings: महिना, अ.क्र., कर्मचार्‍याचे नाव, बँक खाते क्र., हुद्दा, मूळपगार, ग्रेड पे, म.भत्ता (DA rate changes month to month), घरभाडे, वा.भत्ता, फरक, एकूण.
- The source templates include these Page 2 headings: GPF Ac.No., GPF Amount, NDST, DCPS, P.Tax, Inc.Tax, इतर, एकूण Deduction, Net Salary, RTGS, CHEQUE.
- Primary and Secondary have different Kirda Khatawani categories. Preserve each department's own source categories and do not unify them by assumption.
- In the Secondary summary, परिचर and शिपाई are separate categories. Never combine them into a single label or map one designation into the other.
- Employee row capacity is not a fixed two-page constraint. Add as many continuation pages as required to include every employee and every required summary/deduction field. Never truncate, hide, silently drop, or omit data to force a fixed page count.

## Snapshot fields
Migration 0016 adds:
- `salary_bill_lines.bank_account_encrypted_snapshot`: encrypted bank account number used on Page 1.
- `salary_bill_lines.gpf_account_encrypted_snapshot`: encrypted GPF account number used on Page 2.
- `salary_bill_runs.page2_note_snapshot`: Page 2 टीप text, captured with the bill version.

These fields are intentionally nullable for historical rows. Do not fabricate missing historical account numbers or notes. New bill creation must capture the values effective for the salary month. Account numbers must be decrypted only inside the authenticated PDF generation path and must not be returned by general review/list APIs.

## Completeness and rendering gates
1. Build the PDF from immutable bill snapshots, not live employee/rate tables.
2. Include every employee in the bill snapshot exactly once, in the saved employee order. Include every available bank/GPF account number, all salary components, every deduction, totals, department-specific Kirda Khatawani categories, and the saved Page 2 note.
3. Preserve all source-template titles, column headings, section headings, and category labels exactly. If a value is unavailable in the snapshot, show a clear blank/placeholder; never invent it.
4. Allow variable page count. When any employee rows, summary rows, deduction rows, or notes do not fit, add continuation pages with clear page numbering and repeated relevant headings.
5. Embed a Marathi-capable font and verify glyph coverage before release.
6. Validate required labels, employee count and identity/order, uniqueness, account-number placement where present, monetary fields, totals, role summary reconciliation, note preservation, and page count against the source snapshot.
7. Compute SHA-256 over the completed PDF bytes and persist the whole-document hash (and page hashes if used) only after successful render and verification.
8. Final Lock remains blocked until the completed PDF has passed all completeness checks and every approval checklist item is present.
9. A corrected/relocked bill is a new version; never overwrite an older locked PDF.

## Known data gaps
- Historical rows predating migration 0016 have no account-number or note snapshot unless separately backfilled from an authorized source.
- Do not use a combined परिचर / शिपाई role label. The reference Secondary Kirda Khatawani distinguishes these categories; designation mapping must preserve that distinction.
- Do not infer employee designation from names, salary, or other unrelated fields. If the existing designation catalogue cannot distinguish परिचर and शिपाई, add explicit selectable designation codes through a safe migration and leave existing ambiguous records unchanged until an administrator classifies them.
