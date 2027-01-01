import { calculateSalary, professionalTaxForMonth, type PayCommission, type PensionType, type SalaryResult } from "./calculation.ts";

export interface MonthlyEmployeeSource {
  employeeId:string;
  employeeOrder:number;
  employeeNameMr:string;
  designationCode:string;
  payCommission:PayCommission;
  basicPay:number;
  gradePay?:number|null;
  pensionType:PensionType;
  gpfAmount?:number;
  ndstAmount?:number;
  incomeTaxAmount?:number;
  otherDeductionsAmount?:number;
  groupInsuranceAmount?:number;
  otherAllowancesAmount?:number;
  approvedDifferenceAmount?:number;
  salaryPayable?:boolean;
}
export interface MonthlyRates {daPercentBp:number;hraPercentBp:number;taAmount:number}
export interface MonthlySalaryLine extends SalaryResult {
  employeeId:string;employeeOrder:number;employeeNameMr:string;designationCode:string;salaryPayable:boolean;
}
export interface MonthlyRoleSummary {roleGroupCode:string;roleGroupLabelMr:string;employeeCount:number;grossAmount:number}
export interface MonthlySalaryPreview {
  salaryMonth:string;departmentCode:"PRIMARY"|"SECONDARY";
  lines:MonthlySalaryLine[];roleSummaries:MonthlyRoleSummary[];
  totals:{gross:number;deductions:number;net:number;rtgs:number;cheque:number};
}
const ROLE_GROUPS:Record<string,{code:string;label:string}>={
 HEADMASTER:{code:"HEADMASTER",label:"मुख्याध्यापक"},
 SENIOR_SUPERINTENDENT:{code:"SENIOR_SUPERINTENDENT",label:"व. अधीक्षक"},
 SR_SUPERINTENDENT:{code:"SENIOR_SUPERINTENDENT",label:"व. अधीक्षक"},
 SUPERINTENDENT:{code:"SENIOR_SUPERINTENDENT",label:"व. अधीक्षक"},
 V_SUPERINTENDENT:{code:"SENIOR_SUPERINTENDENT",label:"व. अधीक्षक"},
 TEACHER_MALE:{code:"TEACHER",label:"शिक्षक"},
 TEACHER_FEMALE:{code:"TEACHER",label:"शिक्षक"},
 ASSISTANT_TEACHER:{code:"TEACHER",label:"शिक्षक"},
 ASSISTANT_TEACHER_MALE:{code:"TEACHER",label:"शिक्षक"},
 ASSISTANT_TEACHER_FEMALE:{code:"TEACHER",label:"शिक्षक"},
 UPASHIKSHAK:{code:"TEACHER",label:"शिक्षक"},
 UPA_SHIKSHAK:{code:"TEACHER",label:"शिक्षक"},
 UPA_SHIKSHIKA:{code:"TEACHER",label:"शिक्षक"},
 UPSHIKSHAK:{code:"TEACHER",label:"शिक्षक"},
 UPSHIKSHIKA:{code:"TEACHER",label:"शिक्षक"},
 CLERK:{code:"CLERK",label:"लिपीक"},
 LAB_ASSISTANT:{code:"LAB_ASSISTANT",label:"प्रयोगशाळा सहाय्यक"},
 PEON:{code:"PEON",label:"शिपाई"},
 ATTENDANT:{code:"ATTENDANT",label:"प्र. परिचर"},
 COOK:{code:"COOK",label:"स्वयंपाकी"},
 KAMATHI:{code:"KAMATHI",label:"कामाठी"},
 HELPER:{code:"HELPER",label:"मदतनीस"},
 OTHER:{code:"OTHER",label:"इतर पदनाम"},
};
export function buildMonthlySalaryPreview(
 salaryMonth:string,departmentCode:"PRIMARY"|"SECONDARY",
 employees:readonly MonthlyEmployeeSource[],rates:MonthlyRates
):MonthlySalaryPreview {
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(salaryMonth))throw new Error("salaryMonth must use YYYY-MM.");
 const month=Number(salaryMonth.slice(5,7));
 const seen=new Set<string>();
 const lines=employees.map((employee):MonthlySalaryLine=>{
  if(!employee.employeeId||seen.has(employee.employeeId))throw new Error("Employee IDs must be unique and non-empty.");
  seen.add(employee.employeeId);
  const payable=employee.salaryPayable!==false;
  const result=calculateSalary({payCommission:employee.payCommission,basicPay:employee.basicPay,
   gradePay:employee.gradePay,daPercentBp:rates.daPercentBp,hraPercentBp:rates.hraPercentBp,
   taAmount:rates.taAmount,pensionType:employee.pensionType,gpfAmount:employee.gpfAmount,
   ndstAmount:employee.ndstAmount,incomeTaxAmount:employee.incomeTaxAmount,
   otherDeductionsAmount:employee.otherDeductionsAmount,groupInsuranceAmount:employee.groupInsuranceAmount,
   otherAllowancesAmount:employee.otherAllowancesAmount,approvedDifferenceAmount:employee.approvedDifferenceAmount,
   ptaxAmount:professionalTaxForMonth(month,payable),salaryPayable:payable});
  return {...result,employeeId:employee.employeeId,employeeOrder:employee.employeeOrder,
   employeeNameMr:employee.employeeNameMr,designationCode:employee.designationCode,salaryPayable:payable};
 }).sort((a,b)=>a.employeeOrder-b.employeeOrder);
 const grouped=new Map<string,MonthlyRoleSummary>();
 for(const line of lines){
  const role=ROLE_GROUPS[line.designationCode]??ROLE_GROUPS.OTHER;
  const current=grouped.get(role.code)??{roleGroupCode:role.code,roleGroupLabelMr:role.label,employeeCount:0,grossAmount:0};
  current.employeeCount++;current.grossAmount+=line.grossAmount;grouped.set(role.code,current);
 }
 return {salaryMonth,departmentCode,lines,roleSummaries:[...grouped.values()],
  totals:lines.reduce((t,line)=>({gross:t.gross+line.grossAmount,deductions:t.deductions+line.totalDeductions,
   net:t.net+line.netSalary,rtgs:t.rtgs+line.rtgsAmount,cheque:t.cheque+line.chequeAmount}),
   {gross:0,deductions:0,net:0,rtgs:0,cheque:0})};
}
