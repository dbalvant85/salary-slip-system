import test from "node:test";
import assert from "node:assert/strict";
import { previewPayBankImport } from "./pay-bank-import.js";

const employees = [
  { id: "emp-1", sevarthId: "SEV001", fullNameMr: "कर्मचारी एक", status: "ACTIVE", rowVersion: 4 },
  { id: "emp-2", sevarthId: "SEV002", fullNameMr: "कर्मचारी दोन", status: "RETIRED", rowVersion: 2 }
];

test("pay import preview matches Sevarth ID and validates 7th CPC data", () => {
  const preview = previewPayBankImport("pay", [{
    sevarthId: "sev001", effectiveFrom: "2026-07-01", reason: "Initial pay",
    payCommission: "7TH_CPC", basicPay: 42000, gradePay: 0,
    payLevel: "S-15", payScale: "41800-132300"
  }], employees);
  assert.equal(preview.valid, true);
  assert.equal(preview.rows[0].employeeId, "emp-1");
  assert.equal(preview.rows[0].rowVersion, 4);
});

test("bank import preview rejects invalid account and IFSC without echoing account number", () => {
  const accountNumber = "123456789012";
  const preview = previewPayBankImport("bank", [{
    sevarthId: "SEV001", effectiveFrom: "2026-07-01", reason: "Bank update",
    bankName: "Sample Bank", branchName: "Main", accountNumber, ifsc: "BAD"
  }], employees);
  assert.equal(preview.valid, false);
  assert.ok(preview.rows[0].errors.some(error => error.includes("IFSC")));
  assert.equal("accountNumber" in preview.rows[0].values, false);
  assert.equal(JSON.stringify(preview).includes(accountNumber), false);
});

test("pension import requires matching pension account and rejects inactive employee", () => {
  const preview = previewPayBankImport("pension", [{
    sevarthId: "SEV002", effectiveFrom: "2026-07-01", reason: "Pension setup",
    pensionType: "GPF", gpfAccount: "GPF-123"
  }], employees);
  assert.equal(preview.valid, false);
  assert.ok(preview.rows[0].errors.some(error => error.includes("Active")));
});

test("duplicate and pre-existing effective dates are rejected", () => {
  const preview = previewPayBankImport("pay", [
    { sevarthId: "SEV001", effectiveFrom: "2026-07-01", reason: "Pay one", payCommission: "7TH_CPC", basicPay: 42000, payLevel: "S-15", payScale: "scale" },
    { sevarthId: "sev001", effectiveFrom: "2027-07-01", reason: "Pay two", payCommission: "7TH_CPC", basicPay: 43000, payLevel: "S-15", payScale: "scale" }
  ], employees, new Map([["emp-1", ["2026-07-01"]]]));
  assert.equal(preview.valid, false);
  assert.deepEqual(preview.duplicateSevarthIds, ["SEV001"]);
  assert.ok(preview.rows[0].errors.some(error => error.includes("History")));
});

test("unmatched employee and malformed date are reported", () => {
  const preview = previewPayBankImport("bank", [{
    sevarthId: "UNKNOWN", effectiveFrom: "2026-02-30", reason: "Bank update",
    bankName: "Sample", branchName: "Main", accountNumber: "12345678", ifsc: "ABCD0123456"
  }], employees);
  assert.equal(preview.valid, false);
  assert.equal(preview.unmatchedSevarthIds[0], "UNKNOWN");
  assert.ok(preview.rows[0].errors.some(error => error.includes("Employee Master")));
  assert.ok(preview.rows[0].errors.some(error => error.includes("Effective Date")));
});
