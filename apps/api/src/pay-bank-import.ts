export type PayBankImportKind = "pay" | "bank" | "pension";

export interface PayBankImportEmployee {
  id: string;
  sevarthId: string;
  fullNameMr: string;
  status: string;
  rowVersion: number;
}

export interface PayBankImportRow {
  sevarthId: unknown;
  effectiveFrom: unknown;
  reason: unknown;
  payCommission?: unknown;
  basicPay?: unknown;
  gradePay?: unknown;
  payLevel?: unknown;
  payScale?: unknown;
  bankName?: unknown;
  branchName?: unknown;
  accountNumber?: unknown;
  ifsc?: unknown;
  pensionType?: unknown;
  gpfAccount?: unknown;
  dcpsAccount?: unknown;
  pran?: unknown;
}

export interface PayBankImportPreviewRow {
  rowNumber: number;
  employeeId: string | null;
  sevarthId: string;
  employeeName: string;
  rowVersion: number | null;
  values: Record<string, unknown>;
  errors: string[];
}

export interface PayBankImportPreview {
  kind: PayBankImportKind;
  valid: boolean;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateSevarthIds: string[];
  unmatchedSevarthIds: string[];
  rows: PayBankImportPreviewRow[];
}

const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const positiveInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;
const validDate = (value: unknown): boolean => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};

export function previewPayBankImport(
  kind: PayBankImportKind,
  input: unknown,
  employees: readonly PayBankImportEmployee[],
  existingEffectiveDates: ReadonlyMap<string, readonly string[]> = new Map()
): PayBankImportPreview {
  if (!["pay", "bank", "pension"].includes(kind)) throw new Error("Unsupported import type.");
  if (!Array.isArray(input) || input.length < 1 || input.length > 500)
    throw new Error("Import must contain between 1 and 500 rows.");

  const employeeBySevarth = new Map<string, PayBankImportEmployee>();
  for (const employee of employees) employeeBySevarth.set(employee.sevarthId.trim().toUpperCase(), employee);

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const raw of input) {
    const row: PayBankImportRow = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as PayBankImportRow : {};
    const id = text(row.sevarthId).toUpperCase();
    if (id && seen.has(id)) duplicates.add(id);
    if (id) seen.add(id);
  }

  const rows = input.map((raw, index): PayBankImportPreviewRow => {
    const row: PayBankImportRow = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as PayBankImportRow : {};
    const sevarthId = text(row.sevarthId).toUpperCase();
    const employee = employeeBySevarth.get(sevarthId);
    const errors: string[] = [];
    if (!sevarthId) errors.push("Sevarth ID आवश्यक आहे.");
    if (duplicates.has(sevarthId)) errors.push("या Excel मध्ये Sevarth ID duplicate आहे.");
    if (!employee) errors.push("हा Sevarth ID Employee Master मध्ये सापडला नाही.");
    else if (employee.status.trim().toUpperCase() !== "ACTIVE") errors.push("फक्त Active कर्मचाऱ्यांचा Import करता येईल.");
    if (!validDate(row.effectiveFrom)) errors.push("Effective Date YYYY-MM-DD स्वरूपात आवश्यक आहे.");
    if (text(row.reason).length < 3) errors.push("बदलाचे कारण किमान 3 अक्षरांचे असावे.");

    if (employee && validDate(row.effectiveFrom)) {
      const dates = existingEffectiveDates.get(employee.id) ?? [];
      if (dates.some(date => date >= String(row.effectiveFrom)))
        errors.push("या तारखेपासून किंवा त्यानंतरची History आधीपासून आहे; duplicate/जुनी नोंद स्वीकारली जाणार नाही.");
    }

    if (kind === "pay") {
      const commission = text(row.payCommission).toUpperCase();
      if (!["6TH_CPC", "7TH_CPC"].includes(commission)) errors.push("Pay Commission 6TH_CPC किंवा 7TH_CPC असणे आवश्यक आहे.");
      if (!positiveInteger(row.basicPay)) errors.push("Basic Pay शून्य किंवा सकारात्मक पूर्णांक असावा.");
      if (commission === "6TH_CPC" && !positiveInteger(row.gradePay)) errors.push("6th CPC साठी Grade Pay आवश्यक आहे.");
      if (commission === "7TH_CPC" && text(row.payLevel) === "") errors.push("7th CPC साठी Pay Level आवश्यक आहे.");
      if (text(row.payScale) === "") errors.push("Pay Scale आवश्यक आहे.");
    } else if (kind === "bank") {
      if (!text(row.bankName)) errors.push("Bank Name आवश्यक आहे.");
      if (!text(row.branchName)) errors.push("Branch Name आवश्यक आहे.");
      if (!/^[0-9]{6,24}$/.test(text(row.accountNumber))) errors.push("Account Number 6 ते 24 अंकांचा असावा.");
      if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(text(row.ifsc).toUpperCase())) errors.push("IFSC format योग्य नाही.");
    } else {
      const pension = text(row.pensionType).toUpperCase();
      if (!["GPF", "DCPS", "NPS", "NOT_APPLICABLE"].includes(pension)) errors.push("Pension Type GPF/DCPS/NPS/NOT_APPLICABLE असावा.");
      if (pension === "GPF" && !text(row.gpfAccount)) errors.push("GPF Account आवश्यक आहे.");
      if (pension === "DCPS" && !text(row.dcpsAccount)) errors.push("DCPS Account आवश्यक आहे.");
      if (pension === "NPS" && !text(row.pran)) errors.push("NPS साठी PRAN आवश्यक आहे.");
    }

    const values: Record<string, unknown> = { ...row };
    delete values.accountNumber;
    delete values.gpfAccount;
    delete values.dcpsAccount;
    delete values.pran;
    return {
      rowNumber: index + 2,
      employeeId: employee?.id ?? null,
      sevarthId,
      employeeName: employee?.fullNameMr ?? "",
      rowVersion: employee?.rowVersion ?? null,
      values,
      errors
    };
  });

  const validRows = rows.filter(row => row.errors.length === 0).length;
  return {
    kind, valid: validRows === rows.length, totalRows: rows.length, validRows,
    invalidRows: rows.length - validRows, duplicateSevarthIds: [...duplicates],
    unmatchedSevarthIds: rows.filter(row => !row.employeeId).map(row => row.sevarthId).filter(Boolean),
    rows
  };
}
