import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {AlertTriangle,CheckCircle2,FileDown,Printer,RefreshCw,ShieldCheck} from "lucide-react";
import {getSalaryBillPdfData,type SalaryBillPdfData} from "./api";

type Props={token:string;billRunId:string};
type MoneyKey=keyof Pick<SalaryBillPdfData["lines"][number],
 "basicPay"|"gradePay"|"daAmount"|"hraAmount"|"taAmount"|"approvedDifferenceAmount"|
 "otherAllowancesAmount"|"grossAmount"|"gpfAmount"|"ndstAmount"|"dcpsNpsAmount"|
 "ptaxAmount"|"incomeTaxAmount"|"otherDeductionsAmount"|"groupInsuranceAmount"|
 "totalDeductions"|"netSalary"|"rtgsAmount"|"chequeAmount">;

const money=(value:number)=>new Intl.NumberFormat("en-IN",{maximumFractionDigits:0}).format(value);
const monthLabel=(value:string)=>{const [year,month]=value.split("-");return new Date(Number(year),Number(month)-1,1).toLocaleDateString("en-IN",{month:"long",year:"numeric"});};
const school=(department:"PRIMARY"|"SECONDARY")=>department==="PRIMARY"
 ?"श्रीभीमाशंकर प्राथमिक आश्रमशाळा, श्रीपुरवडे. ता. बागलाण, जि. नाशिक."
 :"श्रीभीमाशंकर माध्यमिक आश्रमशाळा, श्रीपुरवडे. ता. बागलाण, जि. नाशिक.";
const roleOrder=["HEADMASTER","TEACHER_MALE","TEACHER_FEMALE","CLERK","LAB_ASSISTANT","PEON","ATTENDANT","COOK","KAMATHI","HELPER","OTHER"];
const moneyKeys:MoneyKey[]=["basicPay","gradePay","daAmount","hraAmount","taAmount","approvedDifferenceAmount","otherAllowancesAmount","grossAmount","gpfAmount","ndstAmount","dcpsNpsAmount","ptaxAmount","incomeTaxAmount","otherDeductionsAmount","groupInsuranceAmount","totalDeductions","netSalary","rtgsAmount","chequeAmount"];

export default function SalaryBillPdf({token,billRunId}:Props){
 const [data,setData]=useState<SalaryBillPdfData|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [capacity,setCapacity]=useState<{ready:boolean;issues:string[]}>({ready:false,issues:[]});
 const pages=useRef<HTMLDivElement>(null);

 const load=useCallback(async()=>{
  setBusy(true);setError("");setCapacity({ready:false,issues:[]});
  try{setData(await getSalaryBillPdfData(token,billRunId));}
  catch(e){setData(null);setError(e instanceof Error?e.message:"PDF माहिती मिळवता आली नाही.");}
  finally{setBusy(false);}
 },[token,billRunId]);
 useEffect(()=>{void load();},[load]);

 const totals=useMemo(()=>{
  const result={} as Record<MoneyKey,number>;
  for(const key of moneyKeys) result[key]=data?.lines.reduce((sum,line)=>sum+(Number(line[key])||0),0)??0;
  return result;
 },[data]);
 const orderedRoles=useMemo(()=>[...(data?.roleSummaries??[])].sort((a,b)=>{
  const ai=roleOrder.indexOf(a.role_group_code),bi=roleOrder.indexOf(b.role_group_code);
  return (ai<0?99:ai)-(bi<0?99:bi);
 }),[data]);

 useEffect(()=>{
  if(!data)return;
  let timer=0;let cancelled=false;
  void document.fonts.ready.then(()=>{
   if(cancelled)return;
   timer=window.setTimeout(()=>{
    const nodes=Array.from(pages.current?.querySelectorAll<HTMLElement>(".salary-print-page")??[]);
    const issues:string[]=[];
    if(nodes.length!==2)issues.push("अचूक दोन पानांची रचना उपलब्ध नाही.");
    nodes.forEach((node,index)=>{
     if(node.scrollHeight>node.clientHeight+2||node.scrollWidth>node.clientWidth+2)
      issues.push("पान "+(index+1)+" मध्ये काही माहिती निर्धारित जागेबाहेर जात आहे.");
    });
    if(data.lines.length===0)issues.push("वेतन बिलामध्ये कर्मचारी माहिती उपलब्ध नाही.");
    const seenOrders=new Set<number>();
    data.lines.forEach(line=>{
     if(!line.employeeNameMr?.trim()||!line.designation?.trim())issues.push("कर्मचारी नाव किंवा पदनाम अपूर्ण आहे (अ.क्र. "+line.employeeOrder+").");
     if(!Number.isSafeInteger(line.employeeOrder)||line.employeeOrder<1||seenOrders.has(line.employeeOrder))issues.push("कर्मचारी क्रमांक चुकीचा किंवा दुबार आहे.");
     seenOrders.add(line.employeeOrder);
     if(moneyKeys.some(key=>!Number.isSafeInteger(line[key])||line[key]<0))issues.push("कर्मचारी "+line.employeeOrder+" यांची एक किंवा अधिक रक्कम अवैध आहे.");
     const expectedGross=line.basicPay+line.gradePay+line.daAmount+line.hraAmount+line.taAmount+line.approvedDifferenceAmount+line.otherAllowancesAmount;
     const expectedDeductions=line.gpfAmount+line.ndstAmount+line.dcpsNpsAmount+line.ptaxAmount+line.incomeTaxAmount+line.otherDeductionsAmount+line.groupInsuranceAmount;
     if(line.grossAmount!==expectedGross)issues.push("कर्मचारी "+line.employeeOrder+" यांचे Gross Salary घटकांशी जुळत नाही.");
     if(line.totalDeductions!==expectedDeductions)issues.push("कर्मचारी "+line.employeeOrder+" यांची कपात घटकांशी जुळत नाही.");
     if(line.netSalary!==line.grossAmount-line.totalDeductions)issues.push("कर्मचारी "+line.employeeOrder+" यांचे Net Salary जुळत नाही.");
     if(line.rtgsAmount!==line.netSalary||line.chequeAmount!==line.ndstAmount)issues.push("कर्मचारी "+line.employeeOrder+" यांचे RTGS / CHEQUE मूल्य जुळत नाही.");
     if(!line.salaryPayable&&(line.grossAmount!==0||line.totalDeductions!==0||line.netSalary!==0))issues.push("वेतन देय नसलेल्या कर्मचारी "+line.employeeOrder+" यांची रक्कम शून्य नाही.");
    });
    if([...seenOrders].sort((a,b)=>a-b).some((order,index)=>order!==index+1))issues.push("कर्मचारी क्रमांक सलग नाहीत.");
    if(totals.grossAmount!==data.bill.gross_total)issues.push("Gross Salary एकूण जुळत नाही.");
    if(totals.totalDeductions!==data.bill.deductions_total)issues.push("एकूण कपात जुळत नाही.");
    if(totals.netSalary!==data.bill.net_total)issues.push("Net Salary एकूण जुळत नाही.");
    if(totals.rtgsAmount!==totals.netSalary)issues.push("RTGS आणि Net Salary जुळत नाही.");
    if(orderedRoles.reduce((sum,row)=>sum+row.gross_total,0)!==totals.grossAmount)issues.push("किर्द खतावणी आणि Gross Salary जुळत नाही.");
    if(orderedRoles.reduce((sum,row)=>sum+row.employee_count,0)!==data.lines.length)issues.push("किर्द खतावणीतील कर्मचारी संख्या जुळत नाही.");
    if(orderedRoles.some(row=>!row.role_group_label_mr?.trim()||!Number.isSafeInteger(row.gross_total)||row.gross_total<0||!Number.isSafeInteger(row.employee_count)||row.employee_count<0))issues.push("किर्द खतावणीतील पदनिहाय माहिती अवैध आहे.");
    if(data.bill.page2_note_snapshot&&data.bill.page2_note_snapshot.length>2000)issues.push("पान २ वरील टीप २००० अक्षरांच्या मर्यादेपेक्षा मोठी आहे.");
    if(!data.rateSnapshot)issues.push("महिन्याचा DA/HRA दर Snapshot उपलब्ध नाही.");
    else if([data.rateSnapshot.da_percent_bp,data.rateSnapshot.hra_percent_bp,data.rateSnapshot.ta_amount,data.rateSnapshot.group_insurance_amount].some(value=>!Number.isSafeInteger(value)||value<0))issues.push("महिन्याच्या दर Snapshot मध्ये अवैध रक्कम आहे.");
    setCapacity({ready:issues.length===0,issues});
   },180);
  });
  return()=>{cancelled=true;if(timer)window.clearTimeout(timer);};
 },[data,totals,orderedRoles]);

 const print=()=>{if(capacity.ready&&!busy)window.print();};
 if(!data)return <section className="panel salary-pdf-panel">
  <div className="salary-pdf-toolbar-head"><div><span className="salary-pdf-eyebrow">DOCUMENT STUDIO · PAYROLL</span><h3>Salary Bill PDF</h3><p>अधिकृत वेतन बिलाची सुरक्षित Snapshot माहिती</p></div><button className="icon-button" disabled={busy} onClick={()=>void load()} aria-label="Refresh"><RefreshCw size={16}/></button></div>
  {error&&<div className="salary-pdf-alert"><AlertTriangle size={17}/>{error}</div>}
  {busy&&<p className="monthly-info">वेतन बिलाची माहिती लोड होत आहे…</p>}
 </section>;

 const month=monthLabel(data.bill.salary_month);
 const daRate=(data.rateSnapshot?.da_percent_bp??0)/100;
 const hraRate=(data.rateSnapshot?.hra_percent_bp??0)/100;
 const rowCount=data.lines.length;
 const page1Columns=["महिना","अ.क्र.","कर्मचाऱ्याचे नाव","बँक खाते क्र.","हुद्दा","मूळपगार","ग्रेड पे","म.भत्ता","घरभाडे","वा.भत्ता","फरक","इतर भत्ते","एकूण"];
 const deductionsColumns=["अ.क्र.","कर्मचाऱ्याचे नाव","GPF Ac.No.","GPF Amount","NDST","DCPS","P.Tax","Inc.Tax","इतर","एकूण Deduction","Net Salary","RTGS","CHEQUE"];

 return <section className="panel salary-pdf-panel salary-document-studio">
  <div className="salary-pdf-toolbar-head">
   <div><span className="salary-pdf-eyebrow">DOCUMENT STUDIO · VERIFIED SNAPSHOT</span><h3>{data.bill.department_name} — वेतन बिल</h3><p>{month} <i/> आवृत्ती V{data.bill.version_number} <i/> {rowCount} कर्मचारी <i/> {data.bill.status}</p></div>
   <button className="icon-button" disabled={busy} onClick={()=>void load()} aria-label="Reload bill"><RefreshCw size={16}/></button>
  </div>
  <div className="salary-pdf-summary-strip">
   <div><span>एकूण कर्मचारी</span><b>{rowCount}</b></div>
   <div><span>Gross Salary</span><b>₹{money(totals.grossAmount)}</b></div>
   <div><span>एकूण कपात</span><b>₹{money(totals.totalDeductions)}</b></div>
   <div><span>Net Salary</span><b>₹{money(totals.netSalary)}</b></div>
  </div>
  <div className="salary-pdf-actionbar">
   <div className={capacity.ready?"salary-pdf-valid":"salary-pdf-pending"}>{capacity.ready?<><CheckCircle2 size={16}/> दोन पानांची आणि आर्थिक पडताळणी पूर्ण</>:<><ShieldCheck size={16}/> PDF गुणवत्ता तपासणी सुरू / अपूर्ण</>}</div>
   <button className="primary" disabled={!capacity.ready||busy} onClick={print}><Printer size={16}/> Print / Save as PDF</button>
  </div>
  {capacity.issues.length>0&&<div className="salary-pdf-alert"><AlertTriangle size={17}/><div><b>PDF तयार करणे सध्या रोखले आहे.</b>{capacity.issues.map((issue,index)=><p key={index}>• {issue}</p>)}</div></div>}
  <div className="salary-pdf-preview-label"><span>PRINT PREVIEW</span><small>A4 LANDSCAPE · 2 PAGES · 100% SCALE</small></div>
  <div className="salary-print-preview" ref={pages}>
   <article className="salary-print-page salary-page-one">
    <header className="salary-page-header">
     <div className="salary-page-brand"><span className="salary-brand-seal">श्री</span><div><b>{school(data.bill.department_code)}</b><small>मासिक वेतन देयक · {data.bill.department_code==="PRIMARY"?"प्राथमिक विभाग":"माध्यमिक विभाग"}</small></div><span className="salary-page-number">पृष्ठ १ / २</span></div>
     <div className="salary-page-title"><h2>मासिक वेतन बिल</h2><p>वेतन महिना : {month}</p></div>
     <div className="salary-page-meta"><span>बिल आवृत्ती : V{data.bill.version_number}</span><span>कर्मचारी संख्या : {rowCount}</span><span>DA : {daRate}%</span><span>HRA : {hraRate}%</span></div>
    </header>
    <table className="salary-pdf-table salary-main-table"><thead><tr>{page1Columns.map((label,index)=><th key={label} className={"salary-col-"+index}>{label}{index===7&&<small>{daRate}%</small>}{index===8&&<small>{hraRate}%</small>}</th>)}</tr></thead>
     <tbody>{data.lines.map(line=><tr key={line.employeeOrder}>
      <td>{month}</td><td>{line.employeeOrder}</td><td className="salary-person">{line.employeeNameMr}</td><td className="salary-account">{line.bankAccountNumber??"—"}</td><td>{line.designation}</td>
      <td>{money(line.basicPay)}</td><td>{money(line.gradePay)}</td><td>{money(line.daAmount)}</td><td>{money(line.hraAmount)}</td><td>{money(line.taAmount)}</td><td>{money(line.approvedDifferenceAmount)}</td><td>{money(line.otherAllowancesAmount)}</td><td className="salary-strong">{money(line.grossAmount)}</td>
     </tr>)}</tbody>
     <tfoot><tr><th colSpan={5}>एकूण वेतन (₹)</th>{(["basicPay","gradePay","daAmount","hraAmount","taAmount","approvedDifferenceAmount","otherAllowancesAmount","grossAmount"] as MoneyKey[]).map(key=><th key={key}>{money(totals[key])}</th>)}</tr></tfoot>
    </table>
    <section className="salary-ledger">
     <div className="salary-ledger-heading"><h3>किर्द खतावणी</h3><span>पदनिहाय वेतन व कपात सारांश</span></div>
     <div className="salary-ledger-grid">
      <table className="salary-ledger-table"><thead><tr><th>अ.क्र.</th><th>पद / संवर्ग</th><th>कर्मचारी</th><th>एकूण वेतन (₹)</th></tr></thead><tbody>
       {orderedRoles.map((role,index)=><tr key={role.role_group_code}><td>{index+1}</td><td>{role.role_group_label_mr}</td><td>{role.employee_count}</td><td>{money(role.gross_total)}</td></tr>)}
      </tbody><tfoot><tr><th colSpan={2}>एकूण Gross Salary</th><th>{rowCount}</th><th>{money(totals.grossAmount)}</th></tr></tfoot></table>
      <table className="salary-ledger-table salary-deduction-summary"><thead><tr><th>कपातीचा तपशील</th><th>रक्कम (₹)</th></tr></thead><tbody>
       <tr><td>GPF</td><td>{money(totals.gpfAmount)}</td></tr><tr><td>NDST</td><td>{money(totals.ndstAmount)}</td></tr>
       <tr><td>DCPS / NPS</td><td>{money(totals.dcpsNpsAmount)}</td></tr><tr><td>व्यवसाय कर</td><td>{money(totals.ptaxAmount)}</td></tr>
       <tr><td>आयकर</td><td>{money(totals.incomeTaxAmount)}</td></tr><tr><td>इतर व विमा</td><td>{money(totals.otherDeductionsAmount+totals.groupInsuranceAmount)}</td></tr>
      </tbody><tfoot><tr><th>एकूण कपात</th><th>{money(totals.totalDeductions)}</th></tr><tr><th>खात्यात जमा</th><th>{money(totals.netSalary)}</th></tr></tfoot></table>
     </div>
    </section>
    <footer className="salary-page-footer"><span>वेतन नोंद व आर्थिक ताळमेळ · {month}</span><b>©Balvant Dabhade™</b></footer>
   </article>
   <article className="salary-print-page salary-page-two">
    <header className="salary-page-header">
     <div className="salary-page-brand"><span className="salary-brand-seal">श्री</span><div><b>{school(data.bill.department_code)}</b><small>वेतन कपात व रक्कम वितरण विवरण</small></div><span className="salary-page-number">पृष्ठ २ / २</span></div>
     <div className="salary-page-title"><h2>कपात व वेतन वितरण पत्रक</h2><p>वेतन महिना : {month}</p></div>
     <div className="salary-page-meta"><span>बिल आवृत्ती : V{data.bill.version_number}</span><span>कर्मचारी संख्या : {rowCount}</span><span>सर्व रक्कम रुपये मध्ये</span></div>
    </header>
    <table className="salary-pdf-table salary-deduction-table"><thead><tr>{deductionsColumns.map((label,index)=><th key={label} className={"salary-dcol-"+index}>{label}</th>)}</tr></thead><tbody>
     {data.lines.map(line=><tr key={line.employeeOrder}><td>{line.employeeOrder}</td><td className="salary-person">{line.employeeNameMr}</td><td className="salary-account">{line.gpfAccountNumber??"—"}</td><td>{money(line.gpfAmount)}</td><td>{money(line.ndstAmount)}</td><td>{money(line.dcpsNpsAmount)}</td><td>{money(line.ptaxAmount)}</td><td>{money(line.incomeTaxAmount)}</td><td>{money(line.otherDeductionsAmount+line.groupInsuranceAmount)}</td><td className="salary-strong">{money(line.totalDeductions)}</td><td className="salary-strong">{money(line.netSalary)}</td><td>{money(line.rtgsAmount)}</td><td>{money(line.chequeAmount)}</td></tr>)}
    </tbody><tfoot><tr><th colSpan={3}>एकूण (₹)</th>{(["gpfAmount","ndstAmount","dcpsNpsAmount","ptaxAmount","incomeTaxAmount"] as MoneyKey[]).map(key=><th key={key}>{money(totals[key])}</th>)}<th>{money(totals.otherDeductionsAmount+totals.groupInsuranceAmount)}</th><th>{money(totals.totalDeductions)}</th><th>{money(totals.netSalary)}</th><th>{money(totals.rtgsAmount)}</th><th>{money(totals.chequeAmount)}</th></tr></tfoot></table>
    <section className="salary-remittance-strip"><div><span>एकूण कपात</span><b>₹{money(totals.totalDeductions)}</b></div><div><span>निव्वळ वेतन</span><b>₹{money(totals.netSalary)}</b></div><div><span>RTGS</span><b>₹{money(totals.rtgsAmount)}</b></div><div><span>CHEQUE</span><b>₹{money(totals.chequeAmount)}</b></div></section>
    <section className="salary-note"><div className="salary-note-title"><b>टीप / विशेष नोंद</b><small>बिलासोबत जतन केलेली नोंद</small></div><p>{data.bill.page2_note_snapshot?.trim()||"—"}</p></section>
    <footer className="salary-page-footer"><span>अधिकृत वेतन बिल · {month}</span><b>©Balvant Dabhade™</b></footer>
   </article>
  </div>
  <p className="salary-pdf-disclaimer"><FileDown size={14}/> सध्या हा पडताळलेला Browser Print Preview आहे. प्रत्यक्ष PDF file hash आणि Final Lock verification स्वतंत्रपणे जोडल्याशिवाय बिल Final Lock होऊ शकत नाही.</p>
 </section>;
}
