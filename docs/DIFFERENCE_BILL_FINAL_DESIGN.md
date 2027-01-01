# Difference Bill Module — Final Design Contract

Status: implementation baseline, 2027-01-01
Scope: Android + API + D1; keep Monthly Salary Bill PDF renderer and Difference Bill's locked report geometry unchanged.

## 1. Navigation and visual system
- Open from Dashboard > Difference Bill; Royal Navy / Gold palette consistent with the approved Android app.
- One module with four working areas: Create Bill, History Entry, Saved Bills, Audit History.
- Use compact cards, clear Marathi labels, persistent period/scope summary, accessible tap targets, loading/empty/error states.
- No placeholder-only routes. Every visible action must either work or be explicitly disabled with a reason.

## 2. Create Bill
- Scope: one employee, Primary, Secondary, or both departments.
- Employee picker appears only for one-employee scope.
- Inclusive From Month and To Month selectors; reject invalid or reversed ranges.
- Show selected active employee count and calculated employee-month count before calculation.
- Employee order follows Employee Master order, grouped Primary then Secondary.
- Calculation is blocked unless all eight streams cover every selected employee-month exactly once:
  DRAWN Basic+Grade Pay, DRAWN DA, DRAWN HRA, DRAWN TA,
  DUE Basic+Grade Pay, DUE DA, DUE HRA, DUE TA.
- Display missing records by employee, month and component. Never create a partial bill.

## 3. History Entry
- Paired DRAWN (actually paid) and DUE (payable) columns with independent component selectors.
- Components: Basic Pay + applicable Grade Pay (₹), DA (%), HRA (%), TA (₹).
- Bulk employee grid follows Employee Master order.
- Prefill DRAWN Basic/Grade from the saved Monthly Salary Bill for the selected period only when every month has a single stable value.
- Prefill DUE Basic/Grade from effective Pay Profile history only when every month has a single stable value.
- Never silently fill missing or varying values with zero. Prompt the user to split a period at every effective change.
- DA/HRA support two decimal percentage precision; Basic/Grade/TA are whole rupees.
- Validate non-negative values and configured percentage limits.
- Reject overlapping effective ranges by default. Admin-authorized replacement must split and preserve unaffected old ranges and record before/after audit with reason.
- History edits invalidate prior unsaved calculations and require recalculation.

## 4. Calculation contract
For each employee and month:
- DRAWN base = DRAWN Basic + applicable DRAWN Grade Pay.
- DUE base = DUE Basic + applicable DUE Grade Pay.
- DRAWN DA = round(DRAWN base × DRAWN DA% / 100).
- DUE DA = round(DUE base × DUE DA% / 100).
- DRAWN HRA = round(DRAWN Basic × DRAWN HRA% / 100).
- DUE HRA = round(DUE Basic × DUE HRA% / 100).
- TA is the entered rupee amount on each side.
- Each side total = Basic + Grade Pay + rounded DA + rounded HRA + TA.
- Component difference = DUE component − DRAWN component.
- Monthly difference = DUE total − DRAWN total.
- Sum employee-month rows for component and overall totals.
- Show positive arrears and negative recovery separately; net difference = positive arrears − recovery.
- Never net away employee/month negative rows or hide recovery details.
- All calculations use integer INR after component rounding; percentages retain two decimal places.
- Overlapping history, missing history, invalid data or unsafe integer overflow blocks calculation.

## 5. Review, save and lock
- Preview includes employee/month detail, component differences, employee totals, department totals and overall reconciliation.
- Draft save stores immutable calculation snapshot, employee order/name/designation snapshots, selected period/scope and history digest.
- Recalculate creates a new draft version; it must not mutate a previously locked snapshot.
- Final Lock requires explicit confirmation and admin authorization. Locked snapshots are immutable.
- Every create, edit, replacement, recalculate, lock, export and unlock event is auditable.
- Recovery / negative differences remain separately visible and require administrator review.

## 6. Reports and PDF
- Detailed Difference Bill: preserve the approved A4 Landscape reference geometry; cover/header page remains header-only and main detail begins on the following page; period shown in the header; two employee detail tables per page; designation column included.
- Department-wise Summary: separate Primary and Secondary school names, employee-wise component totals and department grand total.
- Consolidated Summary: department totals, overall component totals, positive arrears, recovery and net difference.
- Print palette: white background with light-blue table/header/total fills, compact centered numeric summary columns, readable Marathi and English fonts.
- Page numbering and period labels must be consistent across all pages.
- Validate PDF page count, text extraction, no clipped cells, no missing employees, and PDF totals against the immutable snapshot before marking export ready.

## 7. Data and security
- Central D1 database is authoritative; Android must not keep the only copy of history or bills.
- Effective-dated history is stored per employee, side and component.
- Store immutable bill snapshots and a digest of the history inputs used.
- Require authenticated Administrator session for writes, overrides and Final Lock.
- Use optimistic row versions for concurrent edits.
- Preserve Monthly Salary Bill tables, renderer, routes and locked design unchanged.
