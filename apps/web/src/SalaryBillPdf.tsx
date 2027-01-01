import {useEffect,useRef,useState} from "react";
import {Printer,RefreshCw,AlertTriangle} from "lucide-react";
import {getSalaryBillPdfData,type SalaryBillPdfData} from "./api";

type Props={token:string;billRunId:string};
const money=(v:number)=>"₹ "+new Intl.NumberFormat("en-IN",{maximumFractionDigits:0}).format(v||0);
const marathiMonths=["जानेवारी","फेब्रुवारी","मार्च","एप्रिल","मे","जून","जुलै","ऑगस्ट","सप्टेंबर","ऑक्टोबर","नोव्हेंबर","डिसेंबर"];
const monthLabel=(v:string)=>{const [y,m]=v.split("-").map(Number);return marathiMonths[(m||1)-1]+" "+String(y);};
const school=(d:string)=>d==="PRIMARY"?"श्रीभिमाशंकर प्राथमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक":"श्रीभिमाशंकर माध्यमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक";
const primaryRoles=["मुख्याध्यापक","शिक्षक","व. अधीक्षक","स्वयंपाकी","कामाठी","मदतनीस"];
const secondaryRoles=["मुख्याध्यापक","शिक्षक","लिपीक","प्र. परिचर","शिपाई","स्वयंपाकी","कामाठी"];
export default function SalaryBillPdf({token,billRunId}:Props){
 const [data,setData]=useState<SalaryBillPdfData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [checked,setChecked]=useState(false);const pages=useRef<HTMLDivElement>(null);
 async function load(){setBusy(true);setError("");setChecked(false);try{setData(await getSalaryBillPdfData(token,billRunId));}catch(e){setError(e instanceof Error?e.message:"PDF माहिती मिळाली नाही.");}finally{setBusy(false);}}
 useEffect(()=>{void load();},[token,billRunId]);
 useEffect(()=>{if(!data)return;let id=0;let cancelled=false;void document.fonts.ready.then(()=>{if(cancelled)return;id=window.setTimeout(()=>{const nodes=pages.current?.querySelectorAll<HTMLElement>(".salary-print-page")??[];setChecked(nodes.length===2&&Array.from(nodes).every(n=>n.scrollHeight<=n.clientHeight+2&&n.scrollWidth<=n.clientWidth+2));},100);});return()=>{cancelled=true;if(id)window.clearTimeout(id);};},[data]);
 function print(){if(checked&&data)window.print();}
 if(!data)return <section className="panel salary-pdf-panel"><div className="panel-head"><div><h3>Salary Bill PDF</h3><p>Immutable Draft snapshot वरून दोन पानांचा Preview.</p></div><button className="icon-button" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/></button></div>{error&&<p className="error">{error}</p>}{busy&&<p className="monthly-info">PDF माहिती लोड होत आहे…</p>}</section>;
 const month=monthLabel(data.bill.salary_month),total=(key:"basicPay"|"gradePay"|"daAmount"|"hraAmount"|"taAmount"|"approvedDifferenceAmount"|"grossAmount"|"gpfAmount"|"ndstAmount"|"dcpsNpsAmount"|"ptaxAmount"|"incomeTaxAmount"|"otherDeductionsAmount"|"groupInsuranceAmount"|"totalDeductions"|"netSalary"|"rtgsAmount"|"chequeAmount")=>data.lines.reduce((s,l)=>s+(l[key]||0),0);
 const gross=total("grossAmount"),deductions=total("totalDeductions"),net=total("netSalary");
 const roleLabels=data.bill.department_code==="PRIMARY"?primaryRoles:secondaryRoles;
 const roleRows=roleLabels.map(label=>{const match=data.roleSummaries.find(r=>r.role_group_label_mr===label);return {label,count:match?.employee_count??0,gross:match?.gross_total??0};});
 const otherTotal=total("otherDeductionsAmount")+total("groupInsuranceAmount");
 const fy=Number(data.bill.salary_month.slice(5))>=4?Number(data.bill.salary_month.slice(0,4))+"–"+String(Number(data.bill.salary_month.slice(0,4))+1).slice(-2):String(Number(data.bill.salary_month.slice(0,4))-1)+"–"+String(data.bill.salary_month.slice(0,4)).slice(-2);
 return <section className="panel salary-pdf-panel">
  <div className="panel-head"><div><h3>Salary Bill PDF – {data.bill.department_name}</h3><p>{month} · Version {data.bill.version_number} · {data.lines.length} कर्मचारी</p></div><button className="icon-button" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/></button></div>
  <div className="salary-pdf-toolbar"><span className={checked?"status":"import-error"}>{checked?"२ पानांचा Preview तपासला":"मांडणी / क्षमता तपासत आहे"}</span><button className="primary" disabled={!checked||busy} onClick={print}><Printer size={15}/> Print / Save as PDF</button></div>
  {!checked&&<p className="error"><AlertTriangle size={15}/> सर्व माहिती दोन A4 Landscape पानांत वाचण्याजोगी बसली नाही तर Print बंद राहील. Browser print preview मध्ये 100% scale ठेवा.</p>}
  <div className="salary-print-preview" ref={pages}>
   <article className="salary-print-page">
    <header className="salary-pdf-head"><div className="salary-pdf-title">मासिक पगार पत्रक<span>Page 1</span></div><div className="salary-pdf-school">{school(data.bill.department_code)}<span>माहे {month}<br/>आर्थिक वर्ष {fy}</span></div></header>
    <table className="salary-pdf-table"><thead><tr>{["अ.क्र.","कर्मचारी नाव","बँक खाते क्रमांक","हुद्दा","मूळ वेतन","ग्रेड पे","महागाई भत्ता","घरभाडे","वाहन भत्ता","फरक","एकूण वेतन"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
     {data.lines.map(l=><tr key={l.employeeOrder}><td>{l.employeeOrder}</td><td className="salary-person">{l.employeeNameMr}</td><td>{l.bankAccountNumber??"—"}</td><td>{l.designation}</td><td>{money(l.basicPay)}</td><td>{money(l.gradePay)}</td><td>{money(l.daAmount)}</td><td>{money(l.hraAmount)}</td><td>{money(l.taAmount)}</td><td>{money(l.approvedDifferenceAmount)}</td><td>{money(l.grossAmount)}</td></tr>)}
    </tbody><tfoot><tr><th colSpan={4}>एकूण वेतन</th>{(["basicPay","gradePay","daAmount","hraAmount","taAmount","approvedDifferenceAmount","grossAmount"] as const).map(k=><th key={k}>{money(total(k))}</th>)}</tr></tfoot></table>
    <div className="salary-kirda"><div><h4>किर्द खतावणी तपशील — Part 1 : पदनिहाय वेतन</h4><table><thead><tr><th>पदनाम</th><th>कर्मचारी संख्या</th><th>एकूण वेतन रक्कम</th></tr></thead><tbody>{roleRows.map(r=><tr key={r.label}><th>{r.label}</th><td>{r.count}</td><td>{money(r.gross)}</td></tr>)}</tbody><tfoot><tr><th>एकूण</th><td>{data.lines.length}</td><td>{money(gross)}</td></tr></tfoot></table></div>
     <div><h4>किर्द खतावणी तपशील — Part 2 : कपात व खात्यावर जमा</h4><table><thead><tr><th>तपशील</th><th>एकूण रक्कम</th></tr></thead><tbody>{[["GPF",total("gpfAmount")],["DCPS/NPS",total("dcpsNpsAmount")],["NDST",total("ndstAmount")],["P. Tax",total("ptaxAmount")],["Income Tax",total("incomeTaxAmount")],["इतर कपात",otherTotal],["एकूण कपात",deductions],["खात्यावर जमा",net]].map(([label,value])=><tr key={String(label)}><th>{label}</th><td>{money(Number(value))}</td></tr>)}</tbody><tfoot><tr><th>एकूण (कपात + जमा)</th><td>{money(deductions+net)}</td></tr></tfoot></table></div></div>
    <footer className="salary-pdf-footer">©Balvant Dabhade™</footer>
   </article>
   <article className="salary-print-page">
    <header className="salary-pdf-head"><div className="salary-pdf-title">मासिक पगार पत्रक<span>Page 2</span></div><div className="salary-pdf-school">{school(data.bill.department_code)}<span>माहे {month}<br/>आर्थिक वर्ष {fy}</span></div></header>
    <table className="salary-pdf-table salary-deduction-table"><thead><tr>{["GPF Ac.No.","GPF Amount","NDST","DCPS/NPS","P.Tax","Inc.Tax","इतर","एकूण कपात","Net Salary","RTGS","CHEQUE"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{data.lines.map(l=><tr key={l.employeeOrder}><td>{l.gpfAccountNumber??"—"}</td><td>{money(l.gpfAmount)}</td><td>{money(l.ndstAmount)}</td><td>{money(l.dcpsNpsAmount)}</td><td>{money(l.ptaxAmount)}</td><td>{money(l.incomeTaxAmount)}</td><td>{money(l.otherDeductionsAmount+l.groupInsuranceAmount)}</td><td>{money(l.totalDeductions)}</td><td>{money(l.netSalary)}</td><td>{money(l.rtgsAmount)}</td><td>{money(l.chequeAmount)}</td></tr>)}</tbody><tfoot><tr><th>एकूण</th>{(["gpfAmount","ndstAmount","dcpsNpsAmount","ptaxAmount","incomeTaxAmount"] as const).map(k=><th key={k}>{money(total(k))}</th>)}<th>{money(otherTotal)}</th><th>{money(deductions)}</th><th>{money(net)}</th><th>{money(total("rtgsAmount"))}</th><th>{money(total("chequeAmount"))}</th></tr></tfoot></table>
    <section className="salary-note"><b>टीप :</b><p>{data.bill.page2_note_snapshot||""}</p></section><footer className="salary-pdf-footer">©Balvant Dabhade™</footer>
   </article>
  </div>
  <p className="form-hint">हा दोन पानांचा Print-ready HTML preview आहे. PDF hash verification आणि Final Lock अजून स्वतंत्रपणे जोडलेले नाहीत. NDST = CHEQUE; CHEQUE ही स्वतंत्र कपात नाही.</p>
 </section>;
}
