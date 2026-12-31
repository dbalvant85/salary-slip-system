/// <reference types="vite/client" />
export type Department = "PRIMARY" | "SECONDARY";
export type EmployeeStatus = "ACTIVE" | "RETIRED" | "RELEASED";
export interface Employee {
  id: string;
  sevarthId: string;
  departmentCode: Department;
  employeeOrder: number;
  fullNameMr: string;
  designationCode: string;
  employeeClass: "CLASS_3" | "CLASS_4";
  gender?: string | null;
  mobile?: string | null;
  dateOfBirth: string;
  appointmentDate: string;
  salaryEffectiveMonth: string;
  status: EmployeeStatus;
  rowVersion: number;
}
const PREVIEW_PAGES_HOST = "feature-pay-bank-import-work.salary-slip-system.pages.dev";
const PREVIEW_API_BASE = "https://salary-slip-api-preview.dbalvant85.workers.dev";
const isPreviewPages = typeof window !== "undefined" && window.location.hostname === PREVIEW_PAGES_HOST;
const base = (isPreviewPages ? PREVIEW_API_BASE : (import.meta.env.VITE_API_BASE_URL ?? "")).replace(/\/$/, "");
export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) { super(message); }
}
export async function api<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(base + path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(String(data.error ?? "Request failed"), response.status, data.details);
  return data as T;
}
export interface AuthStatus { ok:boolean; databaseReachable:boolean; setupTokenConfigured:boolean; administratorConfigured:boolean }
export const getAuthStatus = () => api<AuthStatus>("/api/auth/status");
export const setupAdministrator = (setupToken:string,pin:string) => api<{configured:boolean}>("/api/auth/setup",undefined,{
  method:"POST",body:JSON.stringify({setupToken,pin})
});
export const login = (pin: string) => api<{token:string;expiresAt:string}>("/api/auth/login", undefined, {
  method:"POST", body:JSON.stringify({pin})
});
type EmployeeRow = {
  id:string; sevarth_id:string; department_code:Department; employee_order:number;
  full_name_mr:string; designation_code:string; employee_class:"CLASS_3"|"CLASS_4";
  gender?:string|null; mobile?:string|null; date_of_birth:string; appointment_date:string;
  salary_effective_month:string; status:EmployeeStatus; row_version:number;
};
export async function listEmployees(token:string, department:Department, status:EmployeeStatus|"ALL"="ACTIVE") {
  const result=await api<{employees:EmployeeRow[]}>(`/api/employees?department=${department}&status=${status}`,token);
  return {employees:(result.employees??[]).map((e):Employee=>({
    id:e.id,sevarthId:e.sevarth_id,departmentCode:e.department_code,employeeOrder:e.employee_order,
    fullNameMr:e.full_name_mr,designationCode:e.designation_code,employeeClass:e.employee_class,
    gender:e.gender,mobile:e.mobile,dateOfBirth:e.date_of_birth,appointmentDate:e.appointment_date,
    salaryEffectiveMonth:e.salary_effective_month,status:e.status,rowVersion:e.row_version
  }))};
}

export interface EmployeeDraft {
  id:string; sevarthId:string; departmentCode:Department; employeeOrder:number; fullNameMr:string;
  designationCode:string; employeeClass:"CLASS_3"|"CLASS_4"; gender:string; mobile:string;
  dateOfBirth:string; appointmentDate:string; salaryEffectiveMonth:string;
}
export interface EmployeeProfile {
  employee: Record<string,unknown>;
  payHistory: Array<Record<string,unknown>>;
  bankHistory: Array<Record<string,unknown>>;
  pensionHistory: Array<Record<string,unknown>>;
  departmentHistory: Array<Record<string,unknown>>;
}
export const getEmployeeProfile=(token:string,id:string)=>api<EmployeeProfile>(`/api/employees/${encodeURIComponent(id)}/profile`,token);
export const createEmployee=(token:string,draft:EmployeeDraft)=>api<{created:boolean;id:string}>("/api/employees",token,{method:"POST",body:JSON.stringify({...draft,gender:draft.gender||null,mobile:draft.mobile||null})});
export const updateEmployee=(token:string,id:string,draft:EmployeeDraft,baseVersion:number)=>api<{updated:boolean;rowVersion:number}>(`/api/employees/${encodeURIComponent(id)}`,token,{method:"PUT",body:JSON.stringify({...draft,baseVersion,gender:draft.gender||null,mobile:draft.mobile||null})});

export type HistoryKind="pay"|"bank"|"pension";
export async function addEmployeeHistory(token:string,id:string,kind:HistoryKind,payload:Record<string,unknown>){
 return api<{created:boolean;historyId:string;rowVersion:number}>(`/api/employees/${encodeURIComponent(id)}/history/${kind}`,token,{method:"POST",body:JSON.stringify(payload)});
}

export interface DepartmentVersion {code:Department;name_mr:string;is_active:number;row_version:number}
export const getDepartments=(token:string)=>api<{departments:DepartmentVersion[]}>("/api/departments",token);
export interface ImportPreviewRow {rowNumber:number;employee:Record<string,unknown>;errors:string[]}
export interface ImportPreview {valid:boolean;totalRows:number;validRows:number;invalidRows:number;duplicateSevarthIds:string[];rows:ImportPreviewRow[]}
export const previewEmployeeImport=(token:string,employees:EmployeeDraft[])=>api<{preview:ImportPreview;canCommit:boolean;message:string}>("/api/employees/import/preview",token,{method:"POST",body:JSON.stringify({employees})});
export const commitEmployeeImport=(token:string,employees:EmployeeDraft[],departmentVersions:Record<string,number>)=>api<{imported:boolean;totalRows:number}>("/api/employees/import/commit",token,{method:"POST",body:JSON.stringify({confirm:true,employees,departmentVersions})});

export const reorderDepartmentEmployees=(token:string,department:Department,baseVersion:number,employeeIds:string[])=>api<{updated:boolean;department:Department;rowVersion:number;count:number}>(`/api/departments/${department}/employees/reorder`,token,{method:"POST",body:JSON.stringify({baseVersion,employeeIds})});
export const transferEmployee=(token:string,id:string,payload:{baseVersion:number;sourceDepartmentCode:Department;targetDepartmentCode:Department;sourceDepartmentVersion:number;targetDepartmentVersion:number;targetEmployeeOrder:number;effectiveDate:string;reason:string})=>api<{transferred:boolean;employeeRowVersion:number;sourceDepartmentVersion:number;targetDepartmentVersion:number}>(`/api/employees/${encodeURIComponent(id)}/department-transfer`,token,{method:"POST",body:JSON.stringify(payload)});

export interface PayrollRate {id:string;effective_from:string;effective_to:string|null;da_percent_bp:number;hra_percent_bp:number;ta_amount:number;group_insurance_amount:number}
export interface MonthlySalaryLine {
 employeeId:string;employeeOrder:number;employeeNameMr:string;designationCode:string;salaryPayable:boolean;
 basicPay:number;gradePay:number;daAmount:number;hraAmount:number;taAmount:number;
 approvedDifferenceAmount:number;otherAllowancesAmount:number;grossAmount:number;
 gpfAmount:number;ndstAmount:number;dcpsNpsAmount:number;ptaxAmount:number;incomeTaxAmount:number;
 otherDeductionsAmount:number;groupInsuranceAmount:number;totalDeductions:number;netSalary:number;rtgsAmount:number;chequeAmount:number;
}
export interface MonthlySalaryPreview {
 salaryMonth:string;departmentCode:Department;lines:MonthlySalaryLine[];
 roleSummaries:Array<{roleGroupCode:string;roleGroupLabelMr:string;employeeCount:number;grossAmount:number}>;
 totals:{gross:number;deductions:number;net:number;rtgs:number;cheque:number};
}
export const getPayrollRate=(token:string,salaryMonth:string)=>api<{rate:PayrollRate|null}>(`/api/payroll/rates?salaryMonth=${salaryMonth}`,token);
export const savePayrollRate=(token:string,payload:{effectiveFrom:string;daPercentBp:number;hraPercentBp:number;taAmount:number;groupInsuranceAmount:number})=>api<{created:boolean;id:string}>("/api/payroll/rates",token,{method:"POST",body:JSON.stringify(payload)});
export const previewMonthlySalary=(token:string,departmentCode:Department,salaryMonth:string)=>api<{preview:MonthlySalaryPreview;rateSetId:string;employeeCount:number;missingPayCount:number}>("/api/payroll/preview",token,{method:"POST",body:JSON.stringify({departmentCode,salaryMonth})});

export const createSalaryBillDraft=(token:string,departmentCode:Department,salaryMonth:string,page2Note="")=>api<{created:boolean;billRunId:string;versionNumber:number;status:"DRAFT";employeeCount:number;totals:{gross:number;deductions:number;net:number;rtgs:number;cheque:number}}>("/api/payroll/drafts",token,{method:"POST",body:JSON.stringify({departmentCode,salaryMonth,page2Note})});

export interface MonthlyInputPayload {employeeId:string;salaryMonth:string;gpfAmount:number;ndstAmount:number;incomeTaxAmount:number;otherDeductionsAmount:number;otherAllowancesAmount:number;approvedDifferenceAmount:number;salaryPayable:boolean;notes?:string}
export const saveMonthlyEmployeeInput=(token:string,payload:MonthlyInputPayload)=>api<{saved:boolean;id:string;rowVersion:number}>("/api/payroll/inputs",token,{method:"POST",body:JSON.stringify(payload)});

export interface GroupInsuranceExemption {
 employeeId:string;employeeOrder:number;employeeNameMr:string;designationCode:string;
 exempt:boolean;exemption:{id:string;effectiveFrom:string;effectiveTo:string|null;reason:string}|null;
}
export const getGroupInsuranceExemptions=(token:string,departmentCode:Department,salaryMonth:string)=>
 api<{salaryMonth:string;departmentCode:Department;employees:GroupInsuranceExemption[]}>(
  `/api/payroll/group-insurance-exemptions?departmentCode=${departmentCode}&salaryMonth=${salaryMonth}`,token);
export const createGroupInsuranceExemption=(token:string,payload:{employeeId:string;effectiveFrom:string;effectiveTo?:string|null;reason:string})=>
 api<{created:boolean;id:string}>("/api/payroll/group-insurance-exemptions",token,{method:"POST",body:JSON.stringify(payload)});

export interface BillReviewData {
 bill:{id:string;salary_month:string;version_number:number;status:string;gross_total:number;deductions_total:number;net_total:number;department_code:Department;department_name:string;page2_note_snapshot:string|null};
 lines:Array<Record<string,unknown>>;
 reconciliation:Array<{reconciliation_code:string;expected_amount:number;actual_amount:number;difference_amount:number;passed:number}>;
 checklist:Array<{item_code:string;item_label_mr:string;is_passed:number;checked_at:string|null;details_json:string|null}>;
}
export const getBillReview=(token:string,billRunId:string)=>api<BillReviewData>(`/api/payroll/bills/${encodeURIComponent(billRunId)}/review`,token);
export const confirmBillChecklistItem=(token:string,billRunId:string,itemCode:string)=>api<{checked:boolean;itemCode:string;serverValidated:boolean}>(`/api/payroll/bills/${encodeURIComponent(billRunId)}/checklist`,token,{method:"POST",body:JSON.stringify({itemCode,confirmed:true})});

export interface SalaryBillPdfData {
 bill:{
  id:string;salary_month:string;version_number:number;status:string;gross_total:number;deductions_total:number;net_total:number;
  department_code:Department;department_name:string;page2_note_snapshot:string|null;
 };
 lines:Array<{
  employeeOrder:number;employeeNameMr:string;designation:string;basicPay:number;gradePay:number;daAmount:number;hraAmount:number;
  taAmount:number;approvedDifferenceAmount:number;otherAllowancesAmount:number;grossAmount:number;gpfAmount:number;ndstAmount:number;
  dcpsNpsAmount:number;ptaxAmount:number;incomeTaxAmount:number;otherDeductionsAmount:number;groupInsuranceAmount:number;
  totalDeductions:number;netSalary:number;rtgsAmount:number;chequeAmount:number;salaryPayable:boolean;
  bankAccountNumber:string|null;gpfAccountNumber:string|null;
 }>;
 roleSummaries:Array<{role_group_code:string;role_group_label_mr:string;gross_total:number;employee_count:number}>;
 rateSnapshot:{da_percent_bp:number;hra_percent_bp:number;ta_amount:number;group_insurance_amount:number}|null;
}
export const getSalaryBillPdfData=(token:string,billRunId:string)=>
 api<SalaryBillPdfData>(`/api/payroll/bills/${encodeURIComponent(billRunId)}/pdf-data`,token);
export const verifySalaryBillPdf=(token:string,billRunId:string,pdfBase64:string)=>api<{verified:boolean;pageCount:number;pdfHash:string;page1Hash:string;page2Hash:string}>(`/api/payroll/bills/${encodeURIComponent(billRunId)}/pdf-verify`,token,{method:"POST",body:JSON.stringify({pdfBase64})});


export type PayBankImportKind = "pay" | "bank" | "pension";
export interface PayBankImportPreviewRow {
  rowNumber:number; employeeId:string|null; sevarthId:string; employeeName:string;
  rowVersion:number|null; values:Record<string,unknown>; errors:string[];
}
export interface PayBankImportPreview {
  kind:PayBankImportKind; valid:boolean; totalRows:number; validRows:number; invalidRows:number;
  duplicateSevarthIds:string[]; unmatchedSevarthIds:string[]; rows:PayBankImportPreviewRow[];
}
export const previewPayBankImport=(token:string,kind:PayBankImportKind,rows:Record<string,unknown>[]) =>
  api<{preview:PayBankImportPreview;canCommit:boolean;message:string}>(
    "/api/employees/pay-bank-import/preview",token,{method:"POST",body:JSON.stringify({kind,rows})});
export const commitPayBankImport=(token:string,kind:PayBankImportKind,rows:Record<string,unknown>[]) =>
  api<{created:boolean;kind:PayBankImportKind;imported:number}>(
    "/api/employees/pay-bank-import/commit",token,{method:"POST",body:JSON.stringify({confirm:true,kind,rows})});
