# Payroll calculation and validation rules

This document records approved business rules. The original PDF templates remain the visual authority for bill layout.

## Monetary precision
- Calculate DA and HRA from Basic Pay using basis-point rates.
- Round each displayed DA/HRA component separately: paise >= 50 rounds up; below 50 rounds down.
- Gross is the sum of individually rounded displayed components.

## Salary components
- DA = Basic Pay × configured DA rate.
- HRA = Basic Pay × configured HRA rate (default 10%, configurable by effective date).
- TA defaults to ₹1,350 per month, with employee-level exception and effective-date history.
- Grade Pay is included only for 6th CPC. For 7th CPC, show --- in the PDF.
- Gross = Basic + applicable Grade Pay + DA + HRA + TA + approved difference + other applicable allowances.
- A difference amount is included in a monthly bill only after the separate difference bill is approved for inclusion.

## Pension and deductions
- DCPS/NPS = 10% × (Basic Pay + PDF-rounded DA).
- GPF and DCPS/NPS are mutually exclusive according to effective pension type.
- NDST is a monthly employee input; later-month edits must not change locked earlier months.
- Professional Tax: April–January ₹200/month, February ₹300, March ₹200. If salary is not payable for a month, PT is zero.
- Group Insurance is annual, not monthly; employee exemptions and waiver history must be supported. When shown as a deduction, place it in इतर.
- Income Tax and other deductions are employee-specific and history-aware.
- Total Deductions = GPF + NDST + DCPS/NPS + P.Tax + Income Tax + इतर.
- Net Salary = Gross − Total Deductions.
- RTGS = Net Salary.
- CHEQUE displays NDST; it is not an additional deduction.

## July increment
- Proposed Basic = current Basic × 1.03, rounded to nearest ₹100 (remainder below ₹50 down; ₹50 and above up).
- July bill generation is blocked until Administrator approval.
- Store proposal, approval, effective month, and audit trail separately.

## No-pay rows
- Keep employee row and name in the bill.
- Show --- in salary and deduction cells.
- Exclude the employee from department totals.

## Mandatory reconciliations before Final Lock
- Each role-group gross summary equals the sum of individual Gross values for employees in that role group.
- Sum of all role-group gross summary rows equals the sum of all eligible employees' individual Gross values. Difference must be ₹0.
- Gross − Total Deductions = Net Salary for every payable employee and department total.
- RTGS = Net Salary.
- CHEQUE = NDST.
- Department totals equal the sum of relevant employee rows.
- Any failed reconciliation blocks Final Lock and displays the exact difference.

## Immutable versions
- A Final Locked bill is immutable.
- Corrections require Administrator unlock reason, audit record, new preview and validation, then a new independent version.
- Never overwrite the previous locked PDF or historical bill snapshot.
