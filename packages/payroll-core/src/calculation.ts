/**
 * Shared salary calculation primitives.
 * Currency values are integer INR after display rounding; percentages are basis points.
 * No database, UI, or platform-specific dependencies.
 */

export type PensionType = "GPF" | "DCPS" | "NPS" | "NOT_APPLICABLE";
export type PayCommission = "6TH_CPC" | "7TH_CPC";

export interface SalaryInput {
  payCommission: PayCommission;
  basicPay: number;
  gradePay?: number | null;
  daPercentBp: number;
  hraPercentBp: number;
  taAmount: number;
  approvedDifferenceAmount?: number;
  otherAllowancesAmount?: number;
  pensionType: PensionType;
  gpfAmount?: number;
  ndstAmount?: number;
  incomeTaxAmount?: number;
  otherDeductionsAmount?: number;
  groupInsuranceAmount?: number;
  ptaxAmount?: number;
  salaryPayable?: boolean;
}

export interface SalaryResult {
  basicPay: number;
  gradePay: number;
  daAmount: number;
  hraAmount: number;
  taAmount: number;
  approvedDifferenceAmount: number;
  otherAllowancesAmount: number;
  grossAmount: number;
  gpfAmount: number;
  ndstAmount: number;
  dcpsNpsAmount: number;
  ptaxAmount: number;
  incomeTaxAmount: number;
  otherDeductionsAmount: number;
  groupInsuranceAmount: number;
  totalDeductions: number;
  netSalary: number;
  rtgsAmount: number;
  chequeAmount: number;
}

function assertNonNegativeInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative safe integer.`);
  }
}

function roundRupee(value: number): number {
  // Standard rule: 50 paise and above rounds up; below 50 paise rounds down.
  return Math.floor(value + 0.5);
}

export function calculateSalary(input: SalaryInput): SalaryResult {
  assertNonNegativeInteger("basicPay", input.basicPay);
  assertNonNegativeInteger("daPercentBp", input.daPercentBp);
  assertNonNegativeInteger("hraPercentBp", input.hraPercentBp);
  assertNonNegativeInteger("taAmount", input.taAmount);

  const gradePay = input.payCommission === "6TH_CPC" ? (input.gradePay ?? 0) : 0;
  assertNonNegativeInteger("gradePay", gradePay);

  const payable = input.salaryPayable !== false;
  const zero = (): SalaryResult => ({
    basicPay: 0, gradePay: 0, daAmount: 0, hraAmount: 0, taAmount: 0,
    approvedDifferenceAmount: 0, otherAllowancesAmount: 0, grossAmount: 0,
    gpfAmount: 0, ndstAmount: 0, dcpsNpsAmount: 0, ptaxAmount: 0,
    incomeTaxAmount: 0, otherDeductionsAmount: 0, groupInsuranceAmount: 0, totalDeductions: 0,
    netSalary: 0, rtgsAmount: 0, chequeAmount: 0,
  });
  if (!payable) return zero();

  const daAmount = roundRupee(input.basicPay * input.daPercentBp / 10_000);
  const hraAmount = roundRupee(input.basicPay * input.hraPercentBp / 10_000);
  const taAmount = input.taAmount;
  const approvedDifferenceAmount = input.approvedDifferenceAmount ?? 0;
  const otherAllowancesAmount = input.otherAllowancesAmount ?? 0;
  const gpfAmount = input.pensionType === "GPF" ? (input.gpfAmount ?? 0) : 0;
  const ndstAmount = input.ndstAmount ?? 0;
  const dcpsNpsAmount = input.pensionType === "DCPS" || input.pensionType === "NPS"
    ? roundRupee((input.basicPay + daAmount) * 0.10)
    : 0;
  const ptaxAmount = input.ptaxAmount ?? 0;
  const incomeTaxAmount = input.incomeTaxAmount ?? 0;
  const otherDeductionsAmount = input.otherDeductionsAmount ?? 0;
  const groupInsuranceAmount = input.groupInsuranceAmount ?? 0;

  const amounts: Record<string, number> = {
    approvedDifferenceAmount, otherAllowancesAmount, gpfAmount, ndstAmount,
    ptaxAmount, incomeTaxAmount, otherDeductionsAmount, groupInsuranceAmount,
  };
  for (const [name, value] of Object.entries(amounts)) assertNonNegativeInteger(name, value);

  const grossAmount = input.basicPay + gradePay + daAmount + hraAmount + taAmount
    + approvedDifferenceAmount + otherAllowancesAmount;
  const totalDeductions = gpfAmount + ndstAmount + dcpsNpsAmount + ptaxAmount
    + incomeTaxAmount + otherDeductionsAmount + groupInsuranceAmount;
  const netSalary = grossAmount - totalDeductions;
  if (netSalary < 0) throw new Error("Total deductions cannot exceed gross salary.");

  return {
    basicPay: input.basicPay, gradePay, daAmount, hraAmount, taAmount,
    approvedDifferenceAmount, otherAllowancesAmount, grossAmount,
    gpfAmount, ndstAmount, dcpsNpsAmount, ptaxAmount, incomeTaxAmount,
    otherDeductionsAmount, groupInsuranceAmount, totalDeductions, netSalary,
    rtgsAmount: netSalary,
    // CHEQUE is a display of NDST, not an additional deduction.
    chequeAmount: ndstAmount,
  };
}

export function roundIncrementedBasic(currentBasic: number): number {
  assertNonNegativeInteger("currentBasic", currentBasic);
  const incremented = currentBasic * 1.03;
  return Math.floor(incremented / 100 + 0.5) * 100;
}

export function professionalTaxForMonth(month: number, salaryPayable: boolean): number {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("month must be between 1 and 12.");
  }
  if (!salaryPayable) return 0;
  if (month === 2) return 300;
  if (month === 3) return 200;
  return month <= 1 || month >= 4 ? 200 : 0;
}
