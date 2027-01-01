/**
 * Historical DRAWN vs DUE salary-difference calculation.
 * All money values are integer INR. DA/HRA rates are percentage points.
 * Each month requires exactly one covering record for all eight history streams.
 */
export type DifferenceSide = "DRAWN" | "DUE";
export type DifferenceComponent = "BASIC" | "DA" | "HRA" | "TA";
export interface DifferenceHistoryEntry {
  employeeId: string;
  side: DifferenceSide;
  component: DifferenceComponent;
  from: string; // inclusive YYYY-MM
  to: string;   // inclusive YYYY-MM
  value: number; // Basic/TA INR, DA/HRA percent
  gradePay?: number; // only for BASIC, INR
}
export interface DifferenceEmployee {
  id: string;
  name: string;
  department: "PRIMARY" | "SECONDARY";
  designation: string;
  employeeOrder: number;
  gradePayApplicable: boolean;
}
export interface DifferenceMonthLine {
  employeeId: string; employeeName: string; department: "PRIMARY" | "SECONDARY";
  designation: string; month: string;
  drawnBasic: number; dueBasic: number; drawnGrade: number; dueGrade: number;
  drawnDaPercent: number; dueDaPercent: number;
  drawnDa: number; dueDa: number; drawnHraPercent: number; dueHraPercent: number;
  drawnHra: number; dueHra: number; drawnTa: number; dueTa: number;
  drawnTotal: number; dueTotal: number;
  basicDifference: number; gradeDifference: number; daDifference: number;
  hraDifference: number; taDifference: number; difference: number;
}
export interface DifferenceTotals {
  basic: number; grade: number; da: number; hra: number; ta: number; difference: number;
}
export interface DifferenceBillResult {
  from: string; to: string; months: string[];
  employees: DifferenceEmployee[];
  rows: DifferenceMonthLine[];
  totals: DifferenceTotals;
  positiveArrears: number;
  recovery: number;
  netDifference: number;
}
export interface MissingDifferenceHistory {
  employeeId: string; employeeName: string; month: string;
  missing: string[];
}
const components: DifferenceComponent[] = ["BASIC","DA","HRA","TA"];
const validMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const integer = (v: number) => Number.isSafeInteger(v) && v >= 0;
const roundRupee = (v: number) => Math.floor(v + 0.5);
export function differenceMonthSequence(from: string, to: string): string[] {
  if (!validMonth(from) || !validMonth(to) || from > to) throw new Error("Invalid difference period.");
  const [fy,fm]=from.split("-").map(Number), [ty,tm]=to.split("-").map(Number);
  const out:string[]=[];
  let y=fy,m=fm;
  while(y<ty || (y===ty && m<=tm)) {
    out.push(`${y}-${String(m).padStart(2,"0")}`);
    if(++m===13){m=1;y++;}
    if(out.length>720)throw new Error("Difference period cannot exceed 720 months.");
  }
  return out;
}
function validateEntries(entries: DifferenceHistoryEntry[]) {
  for(const e of entries) {
    if(!e.employeeId || !["DRAWN","DUE"].includes(e.side) || !components.includes(e.component))
      throw new Error("Invalid history identity.");
    if(!validMonth(e.from)||!validMonth(e.to)||e.from>e.to)throw new Error("Invalid history effective period.");
    if(!Number.isFinite(e.value)||e.value<0)throw new Error("History value must be non-negative.");
    if((e.component==="BASIC"||e.component==="TA")&&!integer(e.value))throw new Error("Basic and TA must be whole rupees.");
    if((e.component==="DA"||e.component==="HRA")&&e.value>500)throw new Error("Percentage is outside the allowed range.");
    if(e.component==="BASIC"&&!integer(e.gradePay??0))throw new Error("Grade Pay must be a non-negative whole rupee amount.");
  }
}
function at(index: Map<string,DifferenceHistoryEntry[]>, employeeId: string, side: DifferenceSide, component: DifferenceComponent, month: string) {
  const found=(index.get(employeeId+"|"+side+"|"+component)??[]).filter(e=>e.from<=month&&e.to>=month);
  if(found.length>1)throw new Error(`Overlapping ${side} ${component} history for ${employeeId} in ${month}.`);
  return found[0]??null;
}
const blankTotals=():DifferenceTotals=>({basic:0,grade:0,da:0,hra:0,ta:0,difference:0});
export function calculateDifferenceBill(input:{
  from:string;to:string;employees:DifferenceEmployee[];history:DifferenceHistoryEntry[];
}):{result:DifferenceBillResult|null;missing:MissingDifferenceHistory[]} {
  const months=differenceMonthSequence(input.from,input.to);
  validateEntries(input.history);
  const ids=new Set<string>();
  for(const e of input.employees){
    if(!e.id||ids.has(e.id))throw new Error("Employee IDs must be unique.");
    ids.add(e.id);
  }
  const employees=[...input.employees].sort((a,b)=>a.department.localeCompare(b.department)||a.employeeOrder-b.employeeOrder);
  const missing:MissingDifferenceHistory[]=[];
  const rows:DifferenceMonthLine[]=[];
  const historyIndex=new Map<string,DifferenceHistoryEntry[]>();
  for(const entry of input.history){
    const key=entry.employeeId+"|"+entry.side+"|"+entry.component;
    const list=historyIndex.get(key)??[];list.push(entry);historyIndex.set(key,list);
  }
  for(const list of historyIndex.values())list.sort((a,b)=>a.from.localeCompare(b.from));
  for(const e of employees)for(const month of months){
    const found={} as Record<string,DifferenceHistoryEntry|null>;
    for(const side of ["DRAWN","DUE"] as const)for(const component of components)
      found[`${side}_${component}`]=at(historyIndex,e.id,side,component,month);
    const absent=Object.entries(found).filter(([,v])=>!v).map(([k])=>k.replace("_"," "));
    if(absent.length){missing.push({employeeId:e.id,employeeName:e.name,month,missing:absent});continue;}
    const get=(side:DifferenceSide,component:DifferenceComponent)=>found[`${side}_${component}`]!;
    const db=get("DRAWN","BASIC"),ub=get("DUE","BASIC");
    const drawnBasic=db.value,dueBasic=ub.value;
    const drawnGrade=db.gradePay??0,dueGrade=ub.gradePay??0;
    const drawnDa=roundRupee((drawnBasic+drawnGrade)*get("DRAWN","DA").value/100);
    const dueDa=roundRupee((dueBasic+dueGrade)*get("DUE","DA").value/100);
    const drawnHra=roundRupee(drawnBasic*get("DRAWN","HRA").value/100);
    const dueHra=roundRupee(dueBasic*get("DUE","HRA").value/100);
    const drawnTa=get("DRAWN","TA").value,dueTa=get("DUE","TA").value;
    const drawnTotal=drawnBasic+drawnGrade+drawnDa+drawnHra+drawnTa;
    const dueTotal=dueBasic+dueGrade+dueDa+dueHra+dueTa;
    const basicDifference=dueBasic-drawnBasic,gradeDifference=dueGrade-drawnGrade;
    const daDifference=dueDa-drawnDa,hraDifference=dueHra-drawnHra,taDifference=dueTa-drawnTa;
    rows.push({employeeId:e.id,employeeName:e.name,department:e.department,designation:e.designation,month,
      drawnBasic,dueBasic,drawnGrade,dueGrade,drawnDaPercent:get("DRAWN","DA").value,dueDaPercent:get("DUE","DA").value,
      drawnDa,dueDa,drawnHraPercent:get("DRAWN","HRA").value,dueHraPercent:get("DUE","HRA").value,
      drawnHra,dueHra,drawnTa,dueTa,drawnTotal,dueTotal,basicDifference,gradeDifference,daDifference,hraDifference,taDifference,
      difference:dueTotal-drawnTotal});
  }
  if(missing.length)return {result:null,missing};
  const totals=rows.reduce((a,r)=>({basic:a.basic+r.basicDifference,grade:a.grade+r.gradeDifference,da:a.da+r.daDifference,
    hra:a.hra+r.hraDifference,ta:a.ta+r.taDifference,difference:a.difference+r.difference}),blankTotals());
  const positiveArrears=rows.reduce((n,r)=>n+Math.max(0,r.difference),0);
  const recovery=rows.reduce((n,r)=>n+Math.max(0,-r.difference),0);
  return {missing:[],result:{from:input.from,to:input.to,months,employees,rows,totals,positiveArrears,recovery,netDifference:totals.difference}};
}
