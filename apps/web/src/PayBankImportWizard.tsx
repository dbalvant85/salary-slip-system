import { useState } from "react";
import * as XLSX from "xlsx";
import { Download, FileSpreadsheet, Upload, X, ShieldCheck } from "lucide-react";
import { PayBankImportKind, PayBankImportPreview, previewPayBankImport, commitPayBankImport } from "./api";

type Props={token:string;onClose:()=>void;onComplete:()=>void};
const fields:Record<PayBankImportKind,string[]> = {
 pay:["sevarthId","effectiveFrom","reason","payCommission","basicPay","gradePay","payLevel","payScale"],
 bank:["sevarthId","effectiveFrom","reason","bankName","branchName","accountNumber","ifsc"],
 pension:["sevarthId","effectiveFrom","reason","pensionType","gpfAccount","dcpsAccount","pran"]
};
const labels:Record<PayBankImportKind,string>={pay:"वेतन तपशील",bank:"बँक तपशील",pension:"पेन्शन तपशील"};
function normalizeExcelDate(value:unknown):unknown{
 if(value instanceof Date&&!Number.isNaN(value.valueOf())){
  const y=value.getFullYear(),m=String(value.getMonth()+1).padStart(2,"0"),d=String(value.getDate()).padStart(2,"0");
  return `${y}-${m}-${d}`;
 }
 if(typeof value==="number"&&Number.isFinite(value)){
  const parts=XLSX.SSF.parse_date_code(value);
  if(parts)return `${parts.y}-${String(parts.m).padStart(2,"0")}-${String(parts.d).padStart(2,"0")}`;
 }
 return value;
}
function downloadTemplate(kind:PayBankImportKind){
 const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet([fields[kind],fields[kind].map(()=> "")]);
 XLSX.utils.book_append_sheet(wb,ws,"Import");XLSX.writeFile(wb,"Salary_Slip_"+kind.toUpperCase()+"_Import_Template.xlsx");
}
export default function PayBankImportWizard({token,onClose,onComplete}:Props){
 const [kind,setKind]=useState<PayBankImportKind>("pay");
 const [rows,setRows]=useState<Record<string,unknown>[]>([]);
 const [preview,setPreview]=useState<PayBankImportPreview|null>(null);
 const [fileName,setFileName]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false);
 async function readFile(file:File){
  setError("");setPreview(null);setRows([]);setDone(false);setFileName(file.name);
  if(file.size>5*1024*1024){setError("Excel फाईल 5 MB पेक्षा मोठी नसावी.");return;}
  try{
   const buffer=new Uint8Array(await file.arrayBuffer());
   if(buffer.length<4||buffer[0]!==0x50||buffer[1]!==0x4b)throw new Error("ही वैध .xlsx फाईल नाही. Excel Template पुन्हा डाउनलोड करून त्यात माहिती भरून सेव्ह करा.");
   const wb=XLSX.read(buffer,{type:"array",cellDates:true,WTF:true});
   const sheet=wb.Sheets[wb.SheetNames[0]];if(!sheet)throw new Error("Worksheet उपलब्ध नाही.");
   const imported=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:"",raw:true});
   const data:Record<string,unknown>[]=imported.map(row=>({...row,effectiveFrom:normalizeExcelDate(row.effectiveFrom)}));
   if(!data.length||data.length>500)throw new Error("Excel मध्ये 1 ते 500 नोंदी असणे आवश्यक आहे.");
   const missing=fields[kind].filter(k=>!Object.prototype.hasOwnProperty.call(data[0],k));
   if(missing.length)throw new Error("Template columns missing: "+missing.join(", "));
   const result=await previewPayBankImport(token,kind,data);
   const withVersions=data.map(row=>{
    const p=result.preview.rows.find(x=>x.sevarthId===String(row.sevarthId??"").trim().toUpperCase());
    return {...row,baseVersion:p?.rowVersion};
   });
   setRows(withVersions);setPreview(result.preview);
  }catch(e){setError(e instanceof Error?e.message:"Excel Preview अयशस्वी.");}
 }
 async function commit(){
  if(!preview?.valid||!rows.length)return;
  setBusy(true);setError("");
  try{await commitPayBankImport(token,kind,rows);setDone(true);onComplete();}
  catch(e){setError(e instanceof Error?e.message:"Import अयशस्वी. पुन्हा Preview करा.");}
  finally{setBusy(false);}
 }
 return <div className="modal-backdrop"><section className="editor-modal import-modal">
  <div className="modal-head"><div><p className="eyebrow">EMPLOYEE MASTER / SECURE BULK IMPORT</p><h2>Pay · Bank · Pension Excel Import</h2></div><button className="close-button" onClick={onClose}><X/></button></div>
  <div className="form-grid"><label>Import प्रकार<select value={kind} onChange={e=>{setKind(e.target.value as PayBankImportKind);setPreview(null);setRows([]);setFileName("");setError("");setDone(false);}}><option value="pay">वेतन तपशील</option><option value="bank">बँक तपशील</option><option value="pension">पेन्शन तपशील</option></select></label></div>
  <button className="template-button" onClick={()=>downloadTemplate(kind)}><Download size={16}/> {labels[kind]} Excel Template डाउनलोड</button>
  <label className="upload-zone"><Upload size={25}/><b>Excel फाईल निवडा</b><span>.xlsx / .xls · कमाल 5 MB · 500 नोंदी</span><input type="file" accept=".xlsx,.xls" onChange={e=>{const f=e.target.files?.[0];if(f)void readFile(f);}}/></label>
  {fileName&&<p className="import-filename"><FileSpreadsheet size={16}/>{fileName}</p>}
  {error&&<p className="error">{error}</p>}
  {preview&&<><div className="import-summary"><div><b>{preview.totalRows}</b><span>एकूण</span></div><div><b>{preview.validRows}</b><span>वैध</span></div><div><b>{preview.invalidRows}</b><span>चुका</span></div></div>
   <div className="import-table-wrap"><table><thead><tr><th>Excel Row</th><th>Sevarth ID</th><th>कर्मचारी</th><th>Validation</th></tr></thead><tbody>{preview.rows.map(r=><tr key={r.rowNumber}><td>{r.rowNumber}</td><td className="mono">{r.sevarthId||"—"}</td><td>{r.employeeName||"—"}</td><td>{r.errors.length?<span className="import-error">{r.errors.join(" · ")}</span>:<span className="import-valid">वैध</span>}</td></tr>)}</tbody></table></div>
  </>}
  {done&&<p className="import-valid success-line"><ShieldCheck size={16}/> {preview?.validRows} कर्मचारी नोंदी यशस्वीपणे जतन झाल्या.</p>}
  <p className="form-hint">सर्व नोंदी आधी server-side validate होतात. Bank Account, GPF/DCPS खाते आणि PRAN हे preview मध्ये उघड दाखवले जात नाहीत; साठवताना encryption लागू होते. आधीचा इतिहास बदलून पुसला जात नाही. Commit साठी स्पष्ट Admin confirmation आवश्यक आहे.</p>
  <div className="modal-actions"><button className="secondary" onClick={onClose}>बंद करा</button><button className="primary" disabled={!preview?.valid||busy||done} onClick={()=>void commit()}>{busy?"Import होत आहे…":"Admin Confirm करून Import करा"}</button></div>
 </section></div>;
}
