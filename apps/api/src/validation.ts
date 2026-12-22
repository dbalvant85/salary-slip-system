export const validDate = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === s;
};
export function validateEmployee(x: any, isUpdate = false): string[] {
  const errors: string[] = [];
  if (!x || typeof x !== "object" || Array.isArray(x)) return ["Request body must be a JSON object."];
  for (const key of (isUpdate ? ["sevarthId","fullNameMr","designationCode"] : ["id","sevarthId","fullNameMr","designationCode"]))
    if (typeof x[key] !== "string" || !x[key].trim()) errors.push(`${key} is required.`);
  if (x.sevarthId && !/^[A-Za-z0-9-]{3,40}$/.test(x.sevarthId)) errors.push("Sevarth ID format is invalid.");
  if (!["PRIMARY","SECONDARY"].includes(x.departmentCode)) errors.push("Department must be PRIMARY or SECONDARY.");
  if (!["CLASS_3","CLASS_4"].includes(x.employeeClass)) errors.push("Employee class must be CLASS_3 or CLASS_4.");
  if (!Number.isSafeInteger(x.employeeOrder) || x.employeeOrder < 1) errors.push("Employee order must be a positive integer.");
  for (const key of ["dateOfBirth","appointmentDate"]) if (!validDate(x[key])) errors.push(`${key} must be a valid YYYY-MM-DD date.`);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(x.salaryEffectiveMonth ?? "")) errors.push("salaryEffectiveMonth must use YYYY-MM.");
  if (x.mobile != null && !/^\d{10}$/.test(x.mobile)) errors.push("Mobile number must contain 10 digits.");
  if (x.appointmentDate && x.dateOfBirth && x.appointmentDate < x.dateOfBirth) errors.push("Appointment date cannot precede date of birth.");
  if (isUpdate && (!Number.isSafeInteger(x.baseVersion) || x.baseVersion < 1)) errors.push("baseVersion is required for concurrency protection.");
  return errors;
}
