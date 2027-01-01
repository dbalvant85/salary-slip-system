# Salary Bill PDF Engine — implementation contract

## Locked source-template invariants
- Primary and Secondary bills are separate templates. Never combine employee lists, column arrangements, or Kirda Khatawani categories.
- Both supplied source PDFs are A4 Landscape, exactly 2 pages, and are the authoritative source for wording and section structure.
- Generated PDFs must contain exactly 2 pages. Pixel-perfect geometry is not required; preserve the recognizable structure with polished, readable, print-ready typography.
- Never truncate, hide, drop, or omit data. If all data cannot fit legibly on exactly 2 pages, block generation and report a capacity error.
- Build exclusively from immutable bill snapshots. Never substitute live employee/rate values when rendering an existing bill.
- Do not fabricate missing historical bank/GPF account numbers, cheque amounts, or notes.

## Page 1 — exact source headings
Header:
- मासिक पगार पत्रक
- Department-specific school name:
  - Primary: श्रीभिमाशंकर प्राथमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक
  - Secondary: श्रीभिमाशंकर माध्यमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक
- माहे [month in Marathi]
- आर्थिक वर्ष [financial year]

Employee table headings, in exact order:
1. अ.क्र.
2. कर्मचारी नाव
3. बँक खाते क्रमांक
4. हुद्दा
5. मूळ वेतन
6. ग्रेड पे
7. महागाई भत्ता
8. घरभाडे
9. वाहन भत्ता
10. फरक
11. एकूण वेतन

Employee order is the saved snapshot order. Include all employees exactly once and the total row.

Kirda Khatawani section headings:
- किर्द खतावणी तपशील — Part 1 : पदनिहाय वेतन
- पदनाम | कर्मचारी संख्या | एकूण वेतन रक्कम
- किर्द खतावणी तपशील — Part 2 : कपात व खात्यावर जमा
- तपशील | एकूण रक्कम

Primary Part 1 category labels from the supplied template:
- मुख्याध्यापक
- शिक्षक
- व. अधीक्षक
- स्वयंपाकी
- कामाठी
- मदतनीस
- एकूण

Secondary Part 1 category labels from the supplied template:
- मुख्याध्यापक
- शिक्षक
- लिपीक
- प्र. परिचर
- शिपाई
- स्वयंपाकी
- कामाठी
- एकूण

Never combine Secondary प्र. परिचर and शिपाई. Do not infer designation mapping from names or salary.

Part 2 labels, in exact order:
- GPF
- DCPS/NPS
- NDST
- P. Tax
- Income Tax
- इतर कपात
- एकूण कपात
- खात्यावर जमा
- एकूण (कपात + जमा)

## Page 2 — exact source headings
Repeat the same header and department-specific school name, month, and financial year.

Columns, in exact order:
1. GPF Ac.No.
2. GPF Amount
3. NDST
4. DCPS/NPS
5. P.Tax
6. Inc.Tax
7. इतर
8. एकूण कपात
9. Net Salary
10. RTGS
11. CHEQUE

Include one row per employee in the same order as Page 1, a total row, and a large editable टीप area.

## Important amount mapping rule — administrator-confirmed interim rule
- **NDST = CHEQUE**: the administrator confirmed that NDST is paid by cheque. Until a separate cheque/remittance field is introduced, the Page 2 CHEQUE value must equal the same employee's snapshotted NDST amount.
- Keep the NDST and CHEQUE columns both visible: NDST is the deduction category; CHEQUE is its payment mode/amount. This is an intentional mapping, not an accidental duplicate.
- The Page 2 totals and validation must not add CHEQUE a second time as another deduction. It is a payment-mode display of NDST, not an additional deduction.
- RTGS remains mapped to net_salary unless a separately approved remittance rule changes it.
- Group Insurance is an input/deduction captured in the payroll data model, while the supplied Page 2 template has only इतर as the miscellaneous deduction column. Confirm and document the intended display aggregation without double-counting before release.

## Snapshot fields
Migration 0016 adds:
- salary_bill_lines.bank_account_encrypted_snapshot: encrypted bank account number for Page 1.
- salary_bill_lines.gpf_account_encrypted_snapshot: encrypted GPF account number for Page 2.
- salary_bill_runs.page2_note_snapshot: Page 2 टीप text.

These fields are nullable for historical rows. Account numbers may be decrypted only in the authenticated PDF path and must never appear in ordinary review/list APIs.

## Validation and integrity gates
1. Validate source labels, department, month, FY, employee count, identity/order, and uniqueness.
2. Validate all salary components, deductions, totals, role summaries, RTGS/CHEQUE values, and note preservation against the bill snapshot.
3. Reconcile Kirda Part 1 role totals with employee gross totals and Part 2 deductions/remittance totals with the relevant source amounts.
4. Embed a Marathi-capable font and verify glyph coverage for all rendered Marathi labels and employee names.
5. Enforce exactly 2 pages and readable minimum typography. Fail rather than omit data or create a third page.
6. Compute whole-PDF SHA-256 and both page hashes only after successful render and all validations.
7. Final Lock is blocked until the verified PDF hashes exist and all eight approval checklist items pass.
8. A corrected/relocked bill is a new version; never overwrite an older locked PDF.
9. Difference Bill module is out of scope and must not be modified.
