# Salary Bill Output Formats — Approved Contract

## School profile
- School type: aided (अनुदानित) school with both Primary (प्राथमिक) and Secondary (माध्यमिक) departments.
- Primary and Secondary payroll must remain separate for employee selection, salary calculations, summaries, approval, output, archive, and audit.

## Required output formats
The system must support both output formats for every applicable monthly department bill:

1. **Excel workbook format** — editable, structured `.xlsx` output for review, office recordkeeping, and permitted downstream processing.
2. **Official Government format (शासन नमुना)** — print-ready output matching the applicable government salary-bill form and the supplied department-specific reference samples.

Neither format replaces the other. Both are required deliverables.

## One source of truth
- Both formats must be generated from the same approved, immutable monthly bill snapshot and shared payroll calculation engine.
- Excel and Government-format outputs must contain matching employee rows, employee order, salary components, deductions, totals, role summaries, month, department, and version.
- Never recalculate salary independently in the export layer. Never allow an export to silently modify the approved bill or central database.
- If an administrator corrects a bill, create a new bill version. Preserve all prior finalized output files and audit records.

## Department separation
- Generate separate Primary and Secondary workbooks and Government-format bills.
- Never mix Primary and Secondary employees or use one department's Kirda Khatawani category set for the other.
- Keep Secondary परिचर and शिपाई as distinct designations and summary categories.

## Excel workbook requirements
- Use a clearly named workbook and worksheets, with department and salary month visible.
- Preserve employee identity/order and expose the salary and deduction fields needed for verification.
- Include department-specific Kirda Khatawani and reconciliation totals.
- Include a summary of Gross, deductions, Net, RTGS and CHEQUE, with formulas or validated values that reconcile to the canonical bill snapshot.
- Include source bill ID/version and export timestamp for traceability.
- Protect formula/summary areas against accidental edits where practical; clearly distinguish editable review fields from calculated values.
- Excel export is a representation of the bill snapshot, not an alternative payroll database. Changes made in an exported workbook must not silently sync back. Any import/update must use an explicit validated workflow.
- Do not invent missing historical bank or GPF account numbers.

## Government-format output requirements
- Use the supplied original Primary and Secondary salary bill samples as the layout and label authority.
- Preserve the exact source titles, headings, column labels, department-specific categories, and ordering. The visual design may be professionally refined as already approved, but no required information may be omitted.
- The Government-format PDF must contain exactly two pages:
  - Page 1: salary details and department-specific Kirda Khatawani.
  - Page 2: deductions/remittances and saved टीप.
- If all information cannot fit legibly in exactly two pages, block generation with a clear capacity error. Never create a third page or silently omit data.
- Embed a Marathi-capable font and verify glyph coverage.

## Review and Final Lock
- Monthly Review must show both output options and their validation status.
- Before Final Lock, both required formats must be generated or otherwise validated according to the approved workflow; the administrator must be able to inspect both.
- The Government-format PDF must pass two-page, completeness, reconciliation, and SHA-256 integrity checks. The Excel workbook must pass row/field completeness and reconciliation checks.
- Persist file hashes, bill ID/version, format, and archive references in the audit/archive metadata.
- Final Lock must not proceed when either required output is missing or fails validation.

## Outstanding reference needed before exact Excel layout implementation
The existing source material establishes the Government-format Primary and Secondary PDF layout. The exact Excel salary-bill workbook layout (sheet names, columns, formulas, print settings, and any official Excel template) must be taken from an approved source workbook if one exists. Until that source is supplied or located in the project, implement a clearly structured Excel export from the canonical bill snapshot without claiming it is an exact replica of an official Excel template.
