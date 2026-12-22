import { useEffect, useMemo, useState } from "react";
import { api, ApiError, Employee, Department, EmployeeStatus, login, listEmployees } from "./api";
import { BadgeIndianRupee, Building2, ChevronRight, CircleUserRound, FileSpreadsheet, Fingerprint, LayoutDashboard, LockKeyhole, LogOut, RefreshCw, Search, ShieldCheck, Users } from "lucide-react";

const money = (n:number) => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n);
const nav = [
  {label:"Dashboard",icon:LayoutDashboard},
  {label:"Employee Master",icon:Users},
  {label:"Monthly Salary Bill",icon:BadgeIndianRupee},
  {label:"Difference Bill",icon:FileSpreadsheet},
  {label:"Salary Bill History",icon:Building2}
];

export default function App() {
  const [token,setToken] = useState<string>(()=>sessionStorage.getItem("salary-admin-session") ?? "");
  const [pin,setPin] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [department,setDepartment] = useState<Department>("PRIMARY");
  const [status,setStatus] = useState<EmployeeStatus|"ALL">("ACTIVE");
  const [employees,setEmployees] = useState<Employee[]>([]);
  const [query,setQuery] = useState("");
  const [section,setSection] = useState("Employee Master");
  const [loading,setLoading] = useState(false);

  async function signIn(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { const result=await login(pin); sessionStorage.setItem("salary-admin-session",result.token); setToken(result.token); setPin(""); }
    catch(err) { setError(err instanceof Error ? err.message : "Login failed"); }
    finally { setBusy(false); }
  }
  async function refresh() {
    if(!token) return;
    setLoading(true); setError("");
    try { const result=await listEmployees(token,department,status); setEmployees(result.employees ?? []); }
    catch(err) {
      if(err instanceof ApiError && err.status===401) { sessionStorage.removeItem("salary-admin-session"); setToken(""); }
      setError(err instanceof Error ? err.message : "Could not load employees");
    } finally { setLoading(false); }
  }
  useEffect(()=>{ void refresh(); },[token,department,status]);
  const visible=useMemo(()=>employees.filter(e=>
    [e.fullNameMr,e.sevarthId,e.designationCode].some(v=>v?.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  ),[employees,query]);
  function signOut(){ sessionStorage.removeItem("salary-admin-session"); setToken(""); setEmployees([]); }

  if(!token) return <main className="login-shell"><div className="login-card">
    <div className="brand-mark"><ShieldCheck size={30}/></div><p className="eyebrow">SECURE ADMIN ACCESS</p>
    <h1>Salary Slip System</h1><p className="muted">प्रशासक लॉगिन</p>
    <form onSubmit={signIn}><label>Administrator PIN</label><div className="pin-wrap"><LockKeyhole size={18}/><input autoFocus inputMode="numeric" type="password" maxLength={12} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,""))} placeholder="6–12 अंकी PIN"/></div>
    {error && <p className="error">{error}</p>}<button className="primary wide" disabled={busy||pin.length<6}>{busy?"कृपया थांबा…":"सुरक्षित लॉगिन"}</button></form>
    <p className="security-note"><Fingerprint size={16}/> PIN सुरक्षित सर्व्हरवर पडताळला जातो.</p>
  </div></main>;

  return <div className="app-shell"><aside className="sidebar">
    <div className="brand"><div className="brand-mark small"><ShieldCheck/></div><div><b>Salary Slip</b><small>Management System</small></div></div>
    <div className="nav-caption">MAIN MENU</div>{nav.map(item=>{const Icon=item.icon;return <button key={item.label} className={section===item.label?"nav-item active":"nav-item"} onClick={()=>setSection(item.label)}><Icon size={18}/>{item.label}<ChevronRight size={15}/></button>})}
    <div className="side-footer"><div className="admin"><CircleUserRound size={19}/><span>Administrator<small>Secure session</small></span></div><button className="logout" onClick={signOut}><LogOut size={17}/> Sign out</button></div>
  </aside>
  <main className="main"><header className="topbar"><div><p className="eyebrow">SALARY MANAGEMENT / २०२६–२७</p><h2>{section}</h2></div><div className="secure-chip"><span/> सुरक्षित सत्र</div></header>
  {section==="Employee Master" ? <><section className="welcome"><div><h1>कर्मचारी मास्टर</h1><p>कर्मचारी नोंद, विभागनिहाय यादी आणि सेवा माहिती व्यवस्थापन</p></div><div className="welcome-icon"><Users size={28}/></div></section>
    <div className="stats"><div className="stat"><span>दाखवलेले कर्मचारी</span><b>{visible.length}</b><small>निवडलेल्या फिल्टरनुसार</small></div><div className="stat"><span>विभाग</span><b>{department==="PRIMARY"?"प्राथमिक":"माध्यमिक"}</b><small>स्वतंत्र कर्मचारी क्रम</small></div><div className="stat"><span>नोंद स्थिती</span><b>{status==="ACTIVE"?"सेवेत":"सर्व स्थिती"}</b><small>डेटा सर्व्हरवरून</small></div></div>
    <section className="panel"><div className="panel-head"><div><h3>कर्मचारी यादी</h3><p>Sevarth ID, नाव आणि पदानुसार शोधा</p></div><button className="icon-button" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={17}/></button></div>
      <div className="toolbar"><div className="segmented"><button className={department==="PRIMARY"?"selected":""} onClick={()=>setDepartment("PRIMARY")}>प्राथमिक</button><button className={department==="SECONDARY"?"selected":""} onClick={()=>setDepartment("SECONDARY")}>माध्यमिक</button></div>
      <select value={status} onChange={e=>setStatus(e.target.value as EmployeeStatus|"ALL")}><option value="ACTIVE">सेवेत</option><option value="RETIRED">सेवानिवृत्त</option><option value="RELEASED">कार्यमुक्त</option><option value="ALL">सर्व</option></select>
      <div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="नाव / Sevarth ID शोधा"/></div></div>
      {error && <p className="error inline-error">{error}</p>}
      <div className="table-wrap"><table><thead><tr><th>अ.क्र.</th><th>कर्मचारी नाव</th><th>Sevarth ID</th><th>पदनाम</th><th>वर्ग</th><th>स्थिती</th></tr></thead><tbody>
      {loading?<tr><td colSpan={6} className="empty">माहिती लोड होत आहे…</td></tr>:visible.length===0?<tr><td colSpan={6} className="empty">कर्मचारी माहिती उपलब्ध नाही.</td></tr>:visible.map(e=><tr key={e.id}><td>{e.employeeOrder}</td><td className="person">{e.fullNameMr}</td><td className="mono">{e.sevarthId}</td><td>{e.designationCode}</td><td>{e.employeeClass==="CLASS_3"?"वर्ग ३":"वर्ग ४"}</td><td><span className="status">{e.status==="ACTIVE"?"सेवेत":e.status==="RETIRED"?"सेवानिवृत्त":"कार्यमुक्त"}</span></td></tr>)}
      </tbody></table></div><div className="panel-foot">एकूण {visible.length} नोंदी <span>माहिती अद्ययावत ठेवण्यासाठी refresh वापरा.</span></div>
    </section></> : <section className="panel placeholder"><div className="welcome-icon"><LayoutDashboard size={28}/></div><h3>{section}</h3><p>या विभागाचे काम पुढील टप्प्यात जोडले जाईल. Employee Master प्रथम सुरक्षितपणे पूर्ण केला जात आहे.</p></section>}
  <footer>© Balvant Dabhade™ <span>Salary Slip System · Secure Administration</span></footer></main></div>;
}