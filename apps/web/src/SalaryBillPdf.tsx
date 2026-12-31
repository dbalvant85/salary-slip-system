import {useEffect,useRef,useState} from "react";
import {Printer,RefreshCw,AlertTriangle} from "lucide-react";
import {getSalaryBillPdfData,type SalaryBillPdfData} from "./api";

type Props={token:string;billRunId:string};
const money=(v:number)=>new Intl.NumberFormat("en-IN",{maximumFractionDigits:0}).format(v);
const monthLabel=(v:string)=>{const [y,m]=v.split("-");return new Date(Number(y),Number(m)-1,1).toLocaleDateString("en-IN",{month:"short",year:"2-digit"});};
const monthLong=(v:string)=>{const [y,m]=v.split("-");return new Date(Number(y),Number(m)-1,1).toLocaleDateString("mr-IN",{month:"long",year:"numeric"});};
const fyLabel=(v:string)=>{const y=Number(v.slice(0,4));const m=Number(v.slice(5,7));const start=m>=4?y:y-1;return `${start}–${String(start+1).slice(-2)}`;};
const school=(d:string)=>d==="PRIMARY"?"श्रीभीमाशंकर प्राथमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक":"श्रीभिमाशंकर माध्यमिक आश्रमशाळा, श्रीपुरवडे, ता - बागलाण, जि - नाशिक";
export default function SalaryBillPdf({token,billRunId}:Props){
 const [data,setData]=useState<SalaryBillPdfData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [checked,setChecked]=useState(false);
 const pages=useRef<HTMLDivElement>(null);
 async function load(){setBusy(true);setError("");setChecked(false);try{setData(await getSalaryBillPdfData(token,billRunId));}catch(e){setError(e instanceof Error?e.message:"PDF माहिती मिळाली नाही.");}finally{setBusy(false);}}
 useEffect(()=>{void load();},[token,billRunId]);
 useEffect(()=>{if(!data)return;let id=0;let cancelled=false;void document.fonts.ready.then(()=>{if(cancelled)return;id=window.setTimeout(()=>{if(cancelled)return;const nodes=Array.from(pages.current?.querySelectorAll<HTMLElement>(".salary-print-page")??[]);const fits=nodes.length===2&&data.lines.length>0&&nodes.every(n=>{const tables=Array.from(n.querySelectorAll("table"));const page=n.getBoundingClientRect();return tables.length>0&&tables.every(t=>{const r=t.getBoundingClientRect();return r.left>=page.left-1&&r.right<=page.right+1;})&&n.scrollHeight<=n.clientHeight+3;});setChecked(fits);if(!fits)setError("माहिती दोन A4 पानांत पूर्ण बसत नाही. कृपया बिलातील कर्मचारी व तपशील तपासा.");},350);});return()=>{cancelled=true;if(id)window.clearTimeout(id);};},[data]);
 function print(){
  if(!checked||!data||!pages.current)return;
  const printWindow=window.open("","_blank");
  if(!printWindow){setError("Print विंडो उघडता आली नाही. Browser मध्ये Pop-ups परवानगी द्या आणि पुन्हा प्रयत्न करा.");return;}
  try{
   const doc=printWindow.document;doc.open();doc.write("<!doctype html><html lang=\"mr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Salary Bill PDF</title></head><body></body></html>");doc.close();
   document.querySelectorAll('link[rel="stylesheet"],style').forEach(node=>doc.head.appendChild(node.cloneNode(true)));
   const preview=pages.current.cloneNode(true) as HTMLDivElement;preview.classList.add("salary-print-document");doc.body.appendChild(preview);
   const runPrint=()=>{printWindow.focus();printWindow.print();};void doc.fonts.ready.then(()=>window.setTimeout(runPrint,500));
   printWindow.addEventListener("afterprint",()=>printWindow.close(),{once:true});
  }catch(e){printWindow.close();setError(e instanceof Error?e.message:"Print Document तयार करता आला नाही.");}
 }
 if(!data)return <section className="panel salary-pdf-panel"><div className="panel-head"><div><h3>Salary Bill PDF</h3><p>Draft मधील सुरक्षित snapshot वरून PDF preview तयार होत आहे.</p></div><button className="icon-button" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/></button></div>{error&&<p className="error">{error}</p>}{busy&&<p className="monthly-info">PDF माहिती लोड होत आहे…</p>}</section>;
 const month=monthLabel(data.bill.salary_month),monthHeading=monthLong(data.bill.salary_month),financialYear=fyLabel(data.bill.salary_month);
 const total=(key:"basicPay"|"gradePay"|"daAmount"|"hraAmount"|"taAmount"|"approvedDifferenceAmount"|"grossAmount"|"gpfAmount"|"ndstAmount"|"dcpsNpsAmount"|"ptaxAmount"|"incomeTaxAmount"|"otherDeductionsAmount"|"groupInsuranceAmount"|"totalDeductions"|"netSalary"|"rtgsAmount"|"chequeAmount")=>data.lines.reduce((s,l)=>s+(l[key]||0),0);
 const gross=total("grossAmount"),deductions=total("totalDeductions"),net=total("netSalary");
 const summary=data.roleSummaries;
 const header=(page:number)=><header className="salary-pdf-head"><div className="salary-pdf-title">पगार पत्रक माहे - {month}<span>Page No {page}</span></div><div className="salary-pdf-school"><b>शाळेचे नाव: {school(data.bill.department_code)}</b><span>माहे : {month}</span></div><div className="salary-pdf-period">माहे {monthHeading} · आर्थिक वर्ष {financialYear}</div></header>;
 return <section className="panel salary-pdf-panel">
  <div className="panel-head"><div><h3>Salary Bill PDF – {data.bill.department_name}</h3><p>{month} · Draft V{data.bill.version_number} · {data.lines.length} कर्मचारी</p></div><button className="icon-button" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/></button></div>
  <div className="salary-pdf-toolbar"><span className={checked?"status":"import-error"}>{checked?"२ पानांचा Preview तपासला":"मांडणी / क्षमता तपासत आहे"}</span><button className="primary" disabled={!checked||busy} onClick={print}><Printer size={15}/> Print / Save as PDF</button></div>
  {!checked&&<p className="error"><AlertTriangle size={15}/> दोन्ही A4 पानांमध्ये सर्व माहिती पूर्ण बसल्याची तपासणी सुरू आहे.</p>}
  <div className="salary-print-preview" ref={pages}>
   <article className="salary-print-page">
    {header(1)}
    <table className="salary-pdf-table salary-income-table"><colgroup><col style={{width:"5%"}}/><col style={{width:"4%"}}/><col style={{width:"17%"}}/><col style={{width:"9%"}}/><col style={{width:"10%"}}/><col style={{width:"8%"}}/><col style={{width:"6%"}}/><col style={{width:"9%"}}/><col style={{width:"8%"}}/><col style={{width:"7%"}}/><col style={{width:"6%"}}/><col style={{width:"11%"}}/></colgroup><thead><tr>{["महिना","अ.क्र.","कर्मचाऱ्याचे नाव","बँक खाते क्र.","हुद्दा","मूळपगार","ग्रेड पे",`म.भत्ता ${(data.rateSnapshot?.da_percent_bp??0)/100}%`,"घरभाडे","वा.भत्ता","फरक","एकूण"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
     {data.lines.map(l=><tr key={l.employeeOrder}><td>{month}</td><td>{l.employeeOrder}</td><td className="salary-person">{l.employeeNameMr}</td><td>{l.bankAccountNumber??"—"}</td><td>{l.designation}</td><td>{money(l.basicPay)}</td><td>{money(l.gradePay)}</td><td>{money(l.daAmount)}</td><td>{money(l.hraAmount)}</td><td>{money(l.taAmount)}</td><td>{money(l.approvedDifferenceAmount)}</td><td>{money(l.grossAmount)}</td></tr>)}
    </tbody><tfoot><tr><th colSpan={5}>एकूण →</th>{(["basicPay","gradePay","daAmount","hraAmount","taAmount","approvedDifferenceAmount","grossAmount"] as const).map(k=><th key={k}>{money(total(k))}</th>)}</tr></tfoot></table>
    <section className="salary-kirda"><h4>किर्द खतावणी</h4><table className="salary-role-summary"><tbody>{summary.map(r=><tr key={r.role_group_code}><th>{r.role_group_label_mr} वेतन</th><td>{money(r.gross_total)}</td></tr>)}</tbody><tfoot><tr><th>एकूण Gross</th><td>{money(gross)}</td></tr></tfoot></table><table className="salary-deduction-summary"><tbody><tr><th>GPF कपात</th><td>{money(total("gpfAmount"))}</td><th>DCPS/NPS कपात</th><td>{money(total("dcpsNpsAmount"))}</td><th>एकूण कपात</th><td>{money(deductions)}</td></tr><tr><th>NDST कपात</th><td>{money(total("ndstAmount"))}</td><th>व्यवसाय कर</th><td>{money(total("ptaxAmount"))}</td><th>खात्यात जमा</th><td>{money(net)}</td></tr></tbody></table></section>
    <footer className="salary-pdf-footer">©Balvant Dabhade™</footer>
   </article>
   <article className="salary-print-page">
    {header(2)}
    <table className="salary-pdf-table salary-deduction-table"><colgroup>{["11%","11%","8%","9%","8%","8%","7%","11%","11%","8%","8%"].map((w,i)=><col key={i} style={{width:w}}/>)}</colgroup><thead><tr>{["GPF Ac.No.","GPF Amount","NDST","DCPS","P.Tax","Inc.Tax","इतर","एकूण Deduction","Net Salary","RTGS","CHEQUE"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{data.lines.map(l=><tr key={l.employeeOrder}><td>{l.gpfAccountNumber??"—"}</td><td>{money(l.gpfAmount)}</td><td>{money(l.ndstAmount)}</td><td>{money(l.dcpsNpsAmount)}</td><td>{money(l.ptaxAmount)}</td><td>{money(l.incomeTaxAmount)}</td><td>{money(l.otherDeductionsAmount+l.groupInsuranceAmount)}</td><td>{money(l.totalDeductions)}</td><td>{money(l.netSalary)}</td><td>{money(l.rtgsAmount)}</td><td>{money(l.chequeAmount)}</td></tr>)}</tbody><tfoot><tr><th>एकूण</th>{(["gpfAmount","ndstAmount","dcpsNpsAmount","ptaxAmount","incomeTaxAmount"] as const).map(k=><th key={k}>{money(total(k))}</th>)}<th>{money(total("otherDeductionsAmount")+total("groupInsuranceAmount"))}</th><th>{money(deductions)}</th><th>{money(net)}</th><th>{money(total("rtgsAmount"))}</th><th>{money(total("chequeAmount"))}</th></tr></tfoot></table>
    <section className="salary-note"><b>टीप:-</b><p>{data.bill.page2_note_snapshot||""}</p></section><footer className="salary-pdf-footer">©Balvant Dabhade™</footer>
   </article>
  </div>
  <p className="form-hint">मंजूर दोन-पानांच्या HTML बिलाच्या रचनेनुसार Print-ready output. Browser Print मध्ये A4 Landscape आणि 100% scale निवडा.</p>
 </section>;
}
