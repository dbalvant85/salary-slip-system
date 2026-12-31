import {useCallback,useEffect,useRef,useState} from "react";
import {CheckCircle2,AlertTriangle,ClipboardCheck,RefreshCw,LockKeyhole} from "lucide-react";
import {confirmBillChecklistItem,getBillReview,verifySalaryBillPdf,type BillReviewData} from "./api";

type Props={token:string;billRunId:string};
const items=[
 ["EMPLOYEE_COUNT_AND_ORDER","कर्मचारी संख्या आणि क्रम"],
 ["ROLE_GROSS_RECONCILIATION","पदनिहाय Gross ताळमेळ"],
 ["DEDUCTIONS_AND_NET","कपात आणि Net Salary"],
 ["RTGS_AND_CHEQUE","RTGS आणि CHEQUE"],
 ["NO_PAY_EMPLOYEES","वेतन देय नसलेले कर्मचारी"],
 ["AMOUNTS_VALID","रक्कम व गणना वैधता"],
 ["PDF_PAGE_1_REVIEWED","PDF पान १ तपासले"],
 ["PDF_PAGE_2_REVIEWED","PDF पान २ तपासले"]
] as const;
export default function ApprovalChecklist({token,billRunId}:Props){
 const [data,setData]=useState<BillReviewData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [pdfInfo,setPdfInfo]=useState("");const fileRef=useRef<HTMLInputElement>(null);
 const refresh=useCallback(async()=>{try{const r=await getBillReview(token,billRunId);setData(r);}catch(e){setError(e instanceof Error?e.message:"Approval Checklist लोड झाली नाही.");}},[token,billRunId]);
 useEffect(()=>{void refresh();},[refresh]);
 async function confirm(code:string){setBusy(true);setError("");try{await confirmBillChecklistItem(token,billRunId,code);await refresh();}catch(e){setError(e instanceof Error?e.message:"तपासणी नोंदवता आली नाही.");}finally{setBusy(false);}}
 async function verifyPdf(file?:File){if(!file)return;if(file.size>12*1024*1024){setError("PDF फाईल 12 MB पेक्षा मोठी आहे.");return;}setBusy(true);setError("");setPdfInfo("");try{const bytes=new Uint8Array(await file.arrayBuffer());let binary="";for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));const r=await verifySalaryBillPdf(token,billRunId,btoa(binary));setPdfInfo(`PDF पडताळणी यशस्वी · ${r.pageCount} पाने · SHA-256 ${r.pdfHash.slice(0,16)}…`);await refresh();}catch(e){setError(e instanceof Error?e.message:"PDF पडताळणी अयशस्वी.");}finally{setBusy(false);if(fileRef.current)fileRef.current.value="";}}
 const completed=new Set(data?.checklist.filter(x=>x.is_passed===1).map(x=>x.item_code)??[]);
 const pdfReady=!!data?.bill && items.slice(6).every(([code])=>completed.has(code));
 return <section className="panel monthly-review approval-checklist">
  <div className="panel-head"><div><h3><ClipboardCheck size={18}/> Approval Checklist</h3><p>प्रत्येक आर्थिक तपासणी server-side पडताळणीनंतरच पूर्ण म्हणून नोंदवली जाते.</p></div><button className="icon-button" disabled={busy} onClick={()=>void refresh()}><RefreshCw size={15}/></button></div>
  {data&&<p className="monthly-info">Draft V{data.bill.version_number} · {data.bill.department_name} · {data.bill.salary_month} · स्थिती: {data.bill.status}</p>}
  <div className="review-checks">{items.map(([code,label])=>{const done=completed.has(code);const pdf=code.startsWith("PDF_");return <div className="review-check" key={code}>
   {done?<CheckCircle2 className="review-ok" size={19}/>:<AlertTriangle className="review-fail" size={19}/>}
   <div><b>{label}</b><small>{done?"तपासणी नोंदवली":pdf?"नेमका २ पानांचा Professional PDF तयार झाल्यावरच तपासता येईल":"Server validation नंतर पुष्टी करा"}</small></div>
   <button className="secondary" disabled={busy||done||pdf} onClick={()=>void confirm(code)}>{done?"पूर्ण":"पुष्टी करा"}</button>
  </div>;})}</div>
  <div className="pdf-verify-panel"><b>Final PDF अपलोड व पडताळणी</b><p className="form-hint">Print / Save as PDF करून तयार झालेली PDF अपलोड करा. Server नेमकी २ पाने व SHA-256 पडताळेल.</p><input ref={fileRef} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={e=>void verifyPdf(e.target.files?.[0])}/>{pdfInfo&&<p className="status">{pdfInfo}</p>}<button className="secondary" disabled={busy||!pdfInfo||completed.has("PDF_PAGE_1_REVIEWED")} onClick={()=>void confirm("PDF_PAGE_1_REVIEWED")}>PDF पान १ तपासले – पुष्टी</button> <button className="secondary" disabled={busy||!pdfInfo||completed.has("PDF_PAGE_2_REVIEWED")} onClick={()=>void confirm("PDF_PAGE_2_REVIEWED")}>PDF पान २ तपासले – पुष्टी</button></div>
  {error&&<p className="error">{error}</p>}
  <p className="form-hint">Final Lock सध्या बंद आहे. नेमका २ पानांचा Professional PDF तयार होऊन दोन्ही पानांचे व संपूर्ण PDF चे SHA-256 integrity verification पूर्ण झाल्यानंतरच PDF तपासणी व Final Lock सक्षम होतील. सर्व माहिती वाचण्याजोगी बसत नसेल तर PDF तयार होणार नाही आणि Capacity Error दाखवला जाईल. त्यामुळे अपूर्ण PDF वर बिल Lock होणार नाही.</p>
  <div className="review-actions"><span className="status">{completed.size}/8 तपासण्या पूर्ण</span><button className="primary" disabled><LockKeyhole size={15}/> Final Lock (PDF बाकी)</button></div>
 </section>;
}
