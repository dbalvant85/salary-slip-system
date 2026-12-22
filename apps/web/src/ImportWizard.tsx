import { useState } from "react";
import * as XLSX from "xlsx";
import { Department, EmployeeDraft, getDepartments, listEmployees, previewEmployeeImport, commitEmployeeImport, ImportPreview } from "./api";
import { Download, FileSpreadsheet, Upload, X, ShieldCheck } from "lucide-react";

type Props={token:string;onClose:()=>void;onComplete:()=>void};
const headers=["sevarthId","departmentCode","employeeOrder","fullNameMr","designationCode","employeeClass","gender","mobile","dateOfBirth","appointmentDate","salaryEffectiveMonth"];
const templateRows=[headers,["SYN-001","PRIMARY","","नमुना कर्मचारी","TEACHER_MALE","CLASS_3","MALE","9000000001","1985-04-12","2010-06-15","2026-12"]];
function dateValue(v:unknown):string{
 if(v instanceof Date&&!Number.isNaN(v.valueOf()))return v.toISOString().slice(0,10);
 if(typeof v==="number"){const d=XLSX.SSF.parse_date_code(v);if(d)return [d.y,String(d.m).padStart(2,"0"),String(d.d).padStart(2,"0")].join("-");}
 if(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.trim()))return v.trim();
 return "";
}
function downloadTemplate(){const wb=XLSX.utils.book_new();const ws=XLSX.utils.aoa_to_sheet(templateRows);XLSX.utils.book_append_sheet(wb,ws,"Employee Import");XLSX.writeFile(wb,"Salary_Slip_Employee_Import_Template.xlsx");}
export default function ImportWizard({token,onClose,onComplete}:Props){
 const [rows,setRows]=useState<EmployeeDraft[]>([]),[preview,setPreview]=useState<ImportPreview|null>(null);
 const [versions,setVersions]=useState<Record<string,number>>({}),[fileName,setFileName]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false);
 async function parseFile(file:File){
  setError("");setPreview(null);setRows([]);setFileName(file.name);
  if(file.size>5*1024*1024){setError("Excel फाईल 5 MB पेक्षा मोठी नसावी.");return;}
  try{
   const buffer=await file.arrayBuffer();const wb=XLSX.read(buffer,{type:"array",cellDates:true});
   const sheet=wb.Sheets[wb.SheetNames[0]];if(!sheet)throw new Error("पहिली worksheet उपलब्ध नाही.");
   const data=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:"",raw:true});
   if(!data.length)throw new Error("Excel मध्ये कर्मचारी नोंदी आढळल्या नाहीत.");
   if(data.length>500)throw new Error("एका import मध्ये जास्तीत जास्त 500 कर्मचारी नोंदी स्वीकारल्या जातात.");
   const departments=await getDepartments(token);const active=(departments.departments??[]).filter(d=>d.is_active!==0);
   const versionMap:Record<string,number>={};for(const d of active)versionMap[d.code]=d.row_version;
   const counts:Record<string,number>={PRIMARY:0,SECONDARY:0};
   for(const dep of ["PRIMARY","SECONDARY"] as Department[]){const roster=await listEmployees(token,dep,"ALL");counts[dep]=roster.employees.length;}
   const next:EmployeeDraft[]=data.map((r,index)=>{
    const departmentCode=String(r.departmentCode??"").trim().toUpperCase() as Department;
    const order=String(r.employeeOrder??"").trim();
    return {id:crypto.randomUUID(),sevarthId:String(r.sevarthId??"").trim(),departmentCode,
     employeeOrder:order?Number(order):((counts[departmentCode]??0)+1+data.slice(0,index).filter(x=>String(x.departmentCode??"").trim().toUpperCase()===departmentCode).length),
     fullNameMr:String(r.fullNameMr??"").trim(),designationCode:String(r.designationCode??"").trim().toUpperCase(),
     employeeClass:String(r.employeeClass??"").trim().toUpperCase() as "CLASS_3"|"CLASS_4",
     gender:String(r.gender??"").trim().toUpperCase(),mobile:String(r.mobile??"").trim(),
     dateOfBirth:dateValue(r.dateOfBirth),appointmentDate:dateValue(r.appointmentDate),
     salaryEffectiveMonth:String(r.salaryEffectiveMonth??"").trim()};
   });
   setVersions(versionMap);setRows(next);
   const result=await previewEmployeeImport(token,next);setPreview(result.preview);
  }catch(e){setError(e instanceof Error?e.message:"Excel फाईल वाचता आली नाही.");}
 }
 async function commit(){if(!preview?.valid||!rows.length)return;setBusy(true);setError("");try{await commitEmployeeImport(token,rows,versions);setDone(true);onComplete();}catch(e){setError(e instanceof Error?e.message:"Import अयशस्वी झाला. डेटा बदललेला नाही.");}finally{setBusy(false);}}
 return <div className="modal-backdrop"><section className="editor-modal import-modal"><div className="modal-head"><div><p className="eyebrow">EMPLOYEE MASTER / BULK IMPORT</p><h2>Excel मधून कर्मचारी Import</h2></div><button className="close-button" onClick={onClose}><X/></button></div>
 <div className="import-steps"><div className="import-step"><b>1</b><span>Template डाउनलोड</span></div><div className="import-step"><b>2</b><span>Excel भरा व निवडा</span></div><div className="import-step"><b>3</b><span>Preview तपासा</span></div><div className="import-step"><b>4</b><span>Admin Import</span></div></div>
 <button className="template-button" onClick={downloadTemplate}><Download size={16}/> Excel Template डाउनलोड करा</button>
 <label className="upload-zone"><Upload size={25}/><b>Excel फाईल निवडा</b><span>.xlsx / .xls · कमाल 5 MB · 500 कर्मचारी</span><input type="file" accept=".xlsx,.xls" onChange={e=>{const file=e.target.files?.[0];if(file)void parseFile(file);}}/></label>
 {fileName&&<p className="import-filename"><FileSpreadsheet size={16}/>{fileName}</p>}
 {error&&<p className="error">{error}</p>}
 {preview&&<><div className="import-summary"><div><b>{preview.totalRows}</b><span>एकूण</span></div><div><b>{preview.validRows}</b><span>वैध</span></div><div><b>{preview.invalidRows}</b><span>चुका</span></div></div><div className="import-table-wrap"><table><thead><tr><th>Excel Row</th><th>Sevarth ID</th><th>नाव</th><th>विभाग</th><th>Validation</th></tr></thead><tbody>{preview.rows.map(row=><tr key={row.rowNumber}><td>{row.rowNumber+1}</td><td>{String(row.employee.sevarthId??"")}</td><td>{String(row.employee.fullNameMr??"")}</td><td>{String(row.employee.departmentCode??"")}</td><td>{row.errors.length?<span className="import-error">{row.errors.join(" · ")}</span>:<span className="import-valid">वैध</span>}</td></tr>)}</tbody></table></div></>}
 {done&&<p className="import-valid success-line"><ShieldCheck size={16}/> Import यशस्वी. कर्मचारी नोंदी आणि audit/history entries जतन झाल्या.</p>}
 <p className="form-hint">Import सध्या विभागनिहाय शेवटीच नवीन कर्मचारी जोडतो. रिकामा कर्मचारी क्रमांक आपोआप पुढील क्रमांक घेतो. Sevarth ID, पदनाम कोड आणि विभाग कोड template प्रमाणे द्या. Preview फक्त तपासणी करतो; अंतिम Import साठी स्पष्ट Admin confirmation आवश्यक आहे.</p>
 <div className="modal-actions"><button className="secondary" onClick={onClose}>बंद करा</button><button className="primary" disabled={!preview?.valid||busy||done} onClick={()=>void commit()}>{busy?"Import होत आहे…":"Admin Confirm करून Import करा"}</button></div>
 </section></div>;
}
