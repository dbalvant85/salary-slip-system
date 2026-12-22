import test from "node:test";
import assert from "node:assert/strict";
import { assertExactlyTwoPages, validateSalaryBillPdfData, type SalaryBillPdfData } from "./salary-bill-pdf-validation.ts";

function fixture(): SalaryBillPdfData {
  return {
    bill: {
      id: "synthetic-bill-001", salary_month: "2026-11", version_number: 1, status: "DRAFT",
      gross_total: 50000, deductions_total: 10000, net_total: 40000,
      department_code: "SECONDARY", department_name: "माध्यमिक", page2_note_snapshot: "Synthetic test note"
    },
    lines: [{
      employeeOrder: 1, employeeNameMr: "चाचणी कर्मचारी", designation: "शिक्षक",
      basicPay: 30000, gradePay: 0, daAmount: 12000, hraAmount: 3000, taAmount: 1000,
      approvedDifferenceAmount: 0, otherAllowancesAmount: 4000, grossAmount: 50000,
      gpfAmount: 5000, ndstAmount: 0, dcpsNpsAmount: 0, ptaxAmount: 200,
      incomeTaxAmount: 1000, otherDeductionsAmount: 0, groupInsuranceAmount: 3800,
      totalDeductions: 10000, netSalary: 40000, rtgsAmount: 40000, chequeAmount: 0,
      salaryPayable: true, bankAccountNumber: "SYNTHETIC-BANK-001", gpfAccountNumber: "SYNTHETIC-GPF-001"
    }],
    roleSummaries: [{ role_group_code: "TEACHER", role_group_label_mr: "शिक्षक", gross_total: 50000, employee_count: 1 }],
    rateSnapshot: { da_percent_bp: 4000, hra_percent_bp: 1000, ta_amount: 1000, group_insurance_amount: 3800 }
  };
}

test("accepts a complete, reconciled immutable two-page bill data model", () => {
  assert.deepEqual(validateSalaryBillPdfData(fixture()), []);
  assert.deepEqual(assertExactlyTwoPages(2), []);
});

test("rejects omitted or mismatched employee amounts and totals", () => {
  const data = fixture();
  data.lines[0].grossAmount = 49000;
  const codes = validateSalaryBillPdfData(data).map(issue => issue.code);
  assert.ok(codes.includes("GROSS_TOTAL_MISMATCH"));
  assert.ok(codes.includes("ROLE_SUMMARY_RECONCILIATION"));
});

test("rejects duplicate employee order and missing account-independent identity fields", () => {
  const data = fixture();
  data.lines.push({ ...data.lines[0], employeeNameMr: "", employeeOrder: 1 });
  const codes = validateSalaryBillPdfData(data).map(issue => issue.code);
  assert.ok(codes.includes("EMPLOYEE_ORDER_DUPLICATE"));
  assert.ok(codes.includes("EMPLOYEE_NAME_MISSING"));
  assert.ok(codes.includes("EMPLOYEE_ORDER_GAP"));
});

test("rejects missing rate snapshot and oversized saved note", () => {
  const data = fixture();
  data.rateSnapshot = null;
  data.bill.page2_note_snapshot = "x".repeat(2001);
  const codes = validateSalaryBillPdfData(data).map(issue => issue.code);
  assert.ok(codes.includes("RATE_SNAPSHOT_MISSING"));
  assert.ok(codes.includes("PAGE2_NOTE_TOO_LONG"));
});

test("rejects every page count except exactly two", () => {
  assert.equal(assertExactlyTwoPages(1)[0].code, "PDF_PAGE_COUNT_INVALID");
  assert.equal(assertExactlyTwoPages(3)[0].code, "PDF_PAGE_COUNT_INVALID");
  assert.equal(assertExactlyTwoPages(0)[0].code, "PDF_PAGE_COUNT_INVALID");
});


test("rejects malformed bill snapshots without throwing", () => {
  assert.equal(validateSalaryBillPdfData(null)[0].code, "BILL_SNAPSHOT_MISSING");
  assert.equal(validateSalaryBillPdfData({} as unknown as SalaryBillPdfData)[0].code, "BILL_SNAPSHOT_MISSING");
});

test("rejects cheque amounts that do not match NDST", () => {
  const data = fixture();
  data.lines[0].chequeAmount = 1;
  const codes = validateSalaryBillPdfData(data).map(issue => issue.code);
  assert.ok(codes.includes("CHEQUE_LINE_MISMATCH"));
  assert.ok(codes.includes("CHEQUE_TOTAL_MISMATCH"));
});

test("rejects missing salary payable state and invalid saved rate values", () => {
  const data = fixture();
  (data.lines[0] as unknown as Record<string, unknown>).salaryPayable = "yes";
  data.rateSnapshot!.da_percent_bp = -1;
  const codes = validateSalaryBillPdfData(data).map(issue => issue.code);
  assert.ok(codes.includes("SALARY_PAYABLE_INVALID"));
  assert.ok(codes.includes("RATE_SNAPSHOT_INVALID"));
});
