import test from "node:test";
import assert from "node:assert/strict";
import { calculateSalary } from "./calculation.ts";
import { calculateRetirementDate, reconcileRoleGross, validateDepartmentTotals } from "./validation.ts";

test("reconciles role-group gross and reports exact mismatches", () => {
  const result = reconcileRoleGross([
    { roleGroupCode: "TEACHER", roleGroupLabel: "शिक्षक वेतन", employeeGrossAmounts: [50000, 51000], summaryGrossAmount: 101000 },
    { roleGroupCode: "CLERK", roleGroupLabel: "लिपिक", employeeGrossAmounts: [30000], summaryGrossAmount: 30000 },
  ]);
  assert.equal(result.passed, true);
  assert.equal(result.employeeGrossTotal, 131000);
  assert.equal(result.summaryGrossTotal, 131000);
  assert.equal(result.difference, 0);
});

test("fails role-group reconciliation when summary differs", () => {
  const result = reconcileRoleGross([
    { roleGroupCode: "TEACHER", roleGroupLabel: "शिक्षक वेतन", employeeGrossAmounts: [50000, 51000], summaryGrossAmount: 100000 },
  ]);
  assert.equal(result.passed, false);
  assert.equal(result.results[0].difference, -1000);
});

test("blocks duplicate role group codes", () => {
  assert.throws(() => reconcileRoleGross([
    { roleGroupCode: "TEACHER", roleGroupLabel: "Teachers", employeeGrossAmounts: [1], summaryGrossAmount: 1 },
    { roleGroupCode: "TEACHER", roleGroupLabel: "Teachers duplicate", employeeGrossAmounts: [1], summaryGrossAmount: 1 },
  ]), /Duplicate role group/);
});

test("validates department totals and CHEQUE equals NDST", () => {
  const line = calculateSalary({
    payCommission: "7TH_CPC", basicPay: 30000, daPercentBp: 5000,
    hraPercentBp: 1000, taAmount: 1350, pensionType: "DCPS",
    ndstAmount: 500, ptaxAmount: 200,
  });
  const result = validateDepartmentTotals([line], {
    gross: 49350, deductions: 5200, net: 44150, rtgs: 44150, cheque: 500,
  });
  assert.equal(result.passed, true);
  assert.equal(result.checks.chequeEqualsNdSt.passed, true);
});

test("detects department total mismatch", () => {
  const line = calculateSalary({
    payCommission: "7TH_CPC", basicPay: 10000, daPercentBp: 0,
    hraPercentBp: 0, taAmount: 0, pensionType: "NOT_APPLICABLE",
  });
  const result = validateDepartmentTotals([line], {
    gross: 9999, deductions: 0, net: 10000, rtgs: 10000, cheque: 0,
  });
  assert.equal(result.passed, false);
  assert.equal(result.checks.gross.difference, 1);
});

test("calculates retirement date for DOB on first day", () => {
  assert.equal(calculateRetirementDate("1980-05-01", 58), "2038-04-30");
});

test("calculates retirement date for DOB later in month", () => {
  assert.equal(calculateRetirementDate("1980-05-17", 58), "2038-05-31");
});

test("handles leap-day DOB in a non-leap retirement year", () => {
  assert.equal(calculateRetirementDate("1980-02-29", 58), "2038-02-28");
});

test("rejects invalid dates", () => {
  assert.throws(() => calculateRetirementDate("1980-02-30", 58), /valid calendar date/);
});
