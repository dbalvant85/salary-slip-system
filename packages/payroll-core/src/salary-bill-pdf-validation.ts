export type SalaryBillDepartment = "PRIMARY" | "SECONDARY";

export interface SalaryBillPdfLine {
  employeeOrder: number;
  employeeNameMr: string;
  designation: string;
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
  salaryPayable: boolean;
  bankAccountNumber: string | null;
  gpfAccountNumber: string | null;
}

export interface SalaryBillPdfData {
  bill: {
    id: string;
    salary_month: string;
    version_number: number;
    status: string;
    gross_total: number;
    deductions_total: number;
    net_total: number;
    department_code: SalaryBillDepartment;
    department_name: string;
    page2_note_snapshot: string | null;
  };
  lines: SalaryBillPdfLine[];
  roleSummaries: Array<{
    role_group_code: string;
    role_group_label_mr: string;
    gross_total: number;
    employee_count: number;
  }>;
  rateSnapshot: {
    da_percent_bp: number;
    hra_percent_bp: number;
    ta_amount: number;
    group_insurance_amount: number;
  } | null;
}

export interface PdfValidationIssue {
  code: string;
  message: string;
  employeeOrder?: number;
}

const moneyFields: Array<keyof SalaryBillPdfLine> = [
  "basicPay", "gradePay", "daAmount", "hraAmount", "taAmount",
  "approvedDifferenceAmount", "otherAllowancesAmount", "grossAmount",
  "gpfAmount", "ndstAmount", "dcpsNpsAmount", "ptaxAmount",
  "incomeTaxAmount", "otherDeductionsAmount", "groupInsuranceAmount",
  "totalDeductions", "netSalary", "rtgsAmount", "chequeAmount"
];

function isMoney(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/**
 * Validates the immutable bill snapshot before any PDF renderer is allowed to run.
 * Physical page-fit checks must additionally be performed by the renderer using
 * its measured text and row geometry; this function never guesses page capacity.
 */
export function validateSalaryBillPdfData(data: SalaryBillPdfData | null | undefined): PdfValidationIssue[] {
  const issues: PdfValidationIssue[] = [];
  if (!data || typeof data !== "object" || !data.bill || typeof data.bill !== "object") {
    return [{ code: "BILL_SNAPSHOT_MISSING", message: "Immutable bill snapshot is missing or malformed." }];
  }
  if (!data?.bill?.id) issues.push({ code: "BILL_ID_MISSING", message: "Bill identity is missing." });
  if (!["PRIMARY", "SECONDARY"].includes(data?.bill?.department_code))
    issues.push({ code: "DEPARTMENT_INVALID", message: "Department template is not recognized." });
  if (!Array.isArray(data?.lines) || data.lines.length === 0)
    issues.push({ code: "EMPLOYEES_MISSING", message: "No employee snapshot rows are available." });

  const seen = new Set<number>();
  let gross = 0, deductions = 0, net = 0, rtgs = 0, cheque = 0;
  for (const line of data.lines ?? []) {
    if (!Number.isSafeInteger(line.employeeOrder) || line.employeeOrder < 1)
      issues.push({ code: "EMPLOYEE_ORDER_INVALID", message: "Employee order is invalid.", employeeOrder: line.employeeOrder });
    if (seen.has(line.employeeOrder))
      issues.push({ code: "EMPLOYEE_ORDER_DUPLICATE", message: "Employee order is duplicated.", employeeOrder: line.employeeOrder });
    seen.add(line.employeeOrder);
    if (!line.employeeNameMr?.trim())
      issues.push({ code: "EMPLOYEE_NAME_MISSING", message: "Employee name is missing.", employeeOrder: line.employeeOrder });
    if (!line.designation?.trim())
      issues.push({ code: "DESIGNATION_MISSING", message: "Designation snapshot is missing.", employeeOrder: line.employeeOrder });
    for (const field of moneyFields) {
      if (!isMoney(line[field]))
        issues.push({ code: "MONEY_INVALID", message: "A salary or deduction amount is invalid: " + field, employeeOrder: line.employeeOrder });
    }
    if (typeof line.salaryPayable !== "boolean")
      issues.push({ code: "SALARY_PAYABLE_INVALID", message: "Salary payable status is missing or invalid.", employeeOrder: line.employeeOrder });
    if (line.bankAccountNumber !== null && typeof line.bankAccountNumber !== "string")
      issues.push({ code: "BANK_ACCOUNT_INVALID", message: "Bank account snapshot is invalid.", employeeOrder: line.employeeOrder });
    if (line.gpfAccountNumber !== null && typeof line.gpfAccountNumber !== "string")
      issues.push({ code: "GPF_ACCOUNT_INVALID", message: "GPF account snapshot is invalid.", employeeOrder: line.employeeOrder });
    if (line.chequeAmount !== line.ndstAmount)
      issues.push({ code: "CHEQUE_LINE_MISMATCH", message: "CHEQUE amount must match the employee NDST amount.", employeeOrder: line.employeeOrder });
    if (line.salaryPayable === false && (line.grossAmount !== 0 || line.totalDeductions !== 0 || line.netSalary !== 0))
      issues.push({ code: "NO_PAY_AMOUNT_NONZERO", message: "A non-payable employee has non-zero salary values.", employeeOrder: line.employeeOrder });
    if (isMoney(line.grossAmount)) gross += line.grossAmount;
    if (isMoney(line.totalDeductions)) deductions += line.totalDeductions;
    if (isMoney(line.netSalary)) net += line.netSalary;
    if (isMoney(line.rtgsAmount)) rtgs += line.rtgsAmount;
    if (isMoney(line.chequeAmount)) cheque += line.chequeAmount;
  }

  const ordered = [...(data.lines ?? [])].sort((a, b) => a.employeeOrder - b.employeeOrder);
  if (ordered.some((line, index) => line.employeeOrder !== index + 1))
    issues.push({ code: "EMPLOYEE_ORDER_GAP", message: "Employee snapshot order is not contiguous." });
  if (gross !== data.bill.gross_total)
    issues.push({ code: "GROSS_TOTAL_MISMATCH", message: "Employee Gross total does not match the bill snapshot." });
  if (deductions !== data.bill.deductions_total)
    issues.push({ code: "DEDUCTIONS_TOTAL_MISMATCH", message: "Employee deductions do not match the bill snapshot." });
  if (net !== data.bill.net_total)
    issues.push({ code: "NET_TOTAL_MISMATCH", message: "Employee Net Salary does not match the bill snapshot." });
  if (rtgs !== net)
    issues.push({ code: "RTGS_TOTAL_MISMATCH", message: "RTGS total does not match Net Salary." });
  if (cheque !== data.lines.reduce((sum, line) => sum + (isMoney(line.ndstAmount) ? line.ndstAmount : 0), 0))
    issues.push({ code: "CHEQUE_TOTAL_MISMATCH", message: "CHEQUE total does not reconcile to NDST amounts." });

  if (!Array.isArray(data.roleSummaries))
    issues.push({ code: "ROLE_SUMMARY_MISSING", message: "Kirda Khatawani role summary is missing." });
  else {
    const roleCodes = new Set<string>();
    let roleGross = 0, roleCount = 0;
    for (const role of data.roleSummaries) {
      if (!role.role_group_code || !role.role_group_label_mr?.trim() || roleCodes.has(role.role_group_code))
        issues.push({ code: "ROLE_SUMMARY_INVALID", message: "Kirda Khatawani contains a missing or duplicate category." });
      roleCodes.add(role.role_group_code);
      if (!isMoney(role.gross_total) || !Number.isSafeInteger(role.employee_count) || role.employee_count < 0)
        issues.push({ code: "ROLE_SUMMARY_AMOUNT_INVALID", message: "Kirda Khatawani category values are invalid." });
      else { roleGross += role.gross_total; roleCount += role.employee_count; }
    }
    if (roleGross !== gross || roleCount !== data.lines.length)
      issues.push({ code: "ROLE_SUMMARY_RECONCILIATION", message: "Kirda Khatawani does not reconcile to employee rows." });
  }

  if (data.bill.page2_note_snapshot !== null && typeof data.bill.page2_note_snapshot !== "string")
    issues.push({ code: "PAGE2_NOTE_INVALID", message: "Page 2 note snapshot is invalid." });
  if (typeof data.bill.page2_note_snapshot === "string" && data.bill.page2_note_snapshot.length > 2000)
    issues.push({ code: "PAGE2_NOTE_TOO_LONG", message: "Page 2 note exceeds the saved 2,000-character limit." });
  if (!data.rateSnapshot)
    issues.push({ code: "RATE_SNAPSHOT_MISSING", message: "Saved monthly DA/HRA rate snapshot is missing." });
  else if (![data.rateSnapshot.da_percent_bp, data.rateSnapshot.hra_percent_bp, data.rateSnapshot.ta_amount, data.rateSnapshot.group_insurance_amount].every(isMoney))
    issues.push({ code: "RATE_SNAPSHOT_INVALID", message: "Saved monthly rate snapshot contains an invalid value." });
  return issues;
}

export function assertExactlyTwoPages(actualPageCount: number): PdfValidationIssue[] {
  return actualPageCount === 2 ? [] : [{
    code: "PDF_PAGE_COUNT_INVALID",
    message: "Salary bill PDF must contain exactly 2 pages; received " + actualPageCount + "."
  }];
}
