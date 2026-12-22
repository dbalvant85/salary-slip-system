import type { SalaryResult } from "./calculation.ts";

export interface RoleGrossInput {
  roleGroupCode: string;
  roleGroupLabel: string;
  employeeGrossAmounts: readonly number[];
  summaryGrossAmount: number;
}

export interface ReconciliationResult {
  roleGroupCode: string;
  roleGroupLabel: string;
  employeeGrossTotal: number;
  summaryGrossAmount: number;
  difference: number;
  passed: boolean;
}

function assertRupees(label: string, amount: number): void {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error(`${label} must be a non-negative safe integer.`);
  }
}

/**
 * Reconciles each role-group summary against its employee Gross Salary rows.
 * Non-payable employees must be passed with zero gross, as produced by calculateSalary.
 */
export function reconcileRoleGross(groups: readonly RoleGrossInput[]): {
  results: ReconciliationResult[];
  employeeGrossTotal: number;
  summaryGrossTotal: number;
  difference: number;
  passed: boolean;
} {
  const seen = new Set<string>();
  const results = groups.map((group) => {
    if (!group.roleGroupCode.trim()) throw new Error("Role group code is required.");
    if (seen.has(group.roleGroupCode)) throw new Error(`Duplicate role group: ${group.roleGroupCode}`);
    seen.add(group.roleGroupCode);
    group.employeeGrossAmounts.forEach((amount, index) =>
      assertRupees(`${group.roleGroupCode} employee gross at index ${index}`, amount));
    assertRupees(`${group.roleGroupCode} summary gross`, group.summaryGrossAmount);
    const employeeGrossTotal = group.employeeGrossAmounts.reduce((sum, amount) => sum + amount, 0);
    const difference = group.summaryGrossAmount - employeeGrossTotal;
    return {
      roleGroupCode: group.roleGroupCode,
      roleGroupLabel: group.roleGroupLabel,
      employeeGrossTotal,
      summaryGrossAmount: group.summaryGrossAmount,
      difference,
      passed: difference === 0,
    };
  });
  const employeeGrossTotal = results.reduce((sum, item) => sum + item.employeeGrossTotal, 0);
  const summaryGrossTotal = results.reduce((sum, item) => sum + item.summaryGrossAmount, 0);
  const difference = summaryGrossTotal - employeeGrossTotal;
  return { results, employeeGrossTotal, summaryGrossTotal, difference, passed: difference === 0 && results.every((x) => x.passed) };
}

export interface DepartmentTotals {
  gross: number;
  deductions: number;
  net: number;
  rtgs: number;
  cheque: number;
}

/** Validates employee-level identities and department-level totals before Final Lock. */
export function validateDepartmentTotals(lines: readonly SalaryResult[], expected: DepartmentTotals): {
  actual: DepartmentTotals;
  checks: Record<string, { passed: boolean; difference: number }>;
  passed: boolean;
} {
  const actual: DepartmentTotals = lines.reduce((sum, line) => ({
    gross: sum.gross + line.grossAmount,
    deductions: sum.deductions + line.totalDeductions,
    net: sum.net + line.netSalary,
    rtgs: sum.rtgs + line.rtgsAmount,
    cheque: sum.cheque + line.chequeAmount,
  }), { gross: 0, deductions: 0, net: 0, rtgs: 0, cheque: 0 });

  const checks = {
    gross: { passed: actual.gross === expected.gross, difference: actual.gross - expected.gross },
    deductions: { passed: actual.deductions === expected.deductions, difference: actual.deductions - expected.deductions },
    net: { passed: actual.net === expected.net, difference: actual.net - expected.net },
    grossMinusDeductionsEqualsNet: {
      passed: actual.gross - actual.deductions === actual.net,
      difference: actual.gross - actual.deductions - actual.net,
    },
    rtgsEqualsNet: { passed: actual.rtgs === actual.net, difference: actual.rtgs - actual.net },
    chequeEqualsNdSt: {
      passed: lines.every((line) => line.chequeAmount === line.ndstAmount),
      difference: lines.reduce((sum, line) => sum + line.chequeAmount - line.ndstAmount, 0),
    },
    expectedRtgs: { passed: actual.rtgs === expected.rtgs, difference: actual.rtgs - expected.rtgs },
    expectedCheque: { passed: actual.cheque === expected.cheque, difference: actual.cheque - expected.cheque },
  };
  return { actual, checks, passed: Object.values(checks).every((check) => check.passed) };
}

/**
 * Retirement date rule:
 * DOB day 1 -> last day of previous month in retirement year.
 * DOB day 2-31 -> last day of birth month in retirement year.
 */
export function calculateRetirementDate(dateOfBirth: string, retirementAge: 58 | 60): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) throw new Error("DOB must use YYYY-MM-DD.");
  const [year, month, day] = dateOfBirth.split("-").map(Number);
  const dob = new Date(Date.UTC(year, month - 1, day));
  if (dob.getUTCFullYear() !== year || dob.getUTCMonth() !== month - 1 || dob.getUTCDate() !== day) {
    throw new Error("DOB is not a valid calendar date.");
  }
  const retirementYear = year + retirementAge;
  const retirementMonth = day === 1 ? month - 1 : month;
  const lastDay = new Date(Date.UTC(retirementYear, retirementMonth, 0)).getUTCDate();
  const finalMonth = day === 1 ? month - 1 : month;
  const finalYear = finalMonth === 0 ? retirementYear - 1 : retirementYear;
  const normalizedMonth = finalMonth === 0 ? 12 : finalMonth;
  return `${finalYear}-${String(normalizedMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}
