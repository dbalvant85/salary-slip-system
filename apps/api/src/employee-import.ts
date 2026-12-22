import { validateEmployee } from "./validation.js";

export type EmployeeImportRow = Record<string, unknown>;
export type EmployeeImportPreviewRow = {
  rowNumber: number;
  employee: EmployeeImportRow;
  errors: string[];
};
export type EmployeeImportPreview = {
  valid: boolean;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateSevarthIds: string[];
  rows: EmployeeImportPreviewRow[];
};

export function previewEmployeeImport(
  input: unknown,
  existingSevarthIds: ReadonlySet<string> = new Set()
): EmployeeImportPreview {
  if (!Array.isArray(input) || input.length === 0 || input.length > 500) {
    throw new Error("Import must contain between 1 and 500 employee rows.");
  }
  const seen = new Set<string>();
  const duplicateIds = new Set<string>();
  for (const raw of input) {
    if (raw && typeof raw === "object" && !Array.isArray(raw) &&
        typeof (raw as Record<string, unknown>).sevarthId === "string") {
      const id = ((raw as Record<string, unknown>).sevarthId as string).trim().toUpperCase();
      if (id && seen.has(id)) duplicateIds.add(id);
      if (id) seen.add(id);
    }
  }

  const rows = input.map((raw, index): EmployeeImportPreviewRow => {
    const employee = raw && typeof raw === "object" && !Array.isArray(raw)
      ? raw as EmployeeImportRow : {};
    const errors = validateEmployee(employee);
    const sevarthId = typeof employee.sevarthId === "string" ? employee.sevarthId.trim().toUpperCase() : "";
    if (sevarthId && existingSevarthIds.has(sevarthId)) errors.push("Sevarth ID already exists in Employee Master.");
    if (sevarthId && duplicateIds.has(sevarthId)) errors.push("Sevarth ID is duplicated in this import file.");
    return { rowNumber: index + 1, employee, errors };
  });
  const validRows = rows.filter(row => row.errors.length === 0).length;
  return {
    valid: validRows === rows.length,
    totalRows: rows.length,
    validRows,
    invalidRows: rows.length - validRows,
    duplicateSevarthIds: [...duplicateIds].sort(),
    rows
  };
}
