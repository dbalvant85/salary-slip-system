import { validDate, validateEmployee } from "./validation.js";
import { encryptSensitiveValue } from "./crypto.js";
export interface Env {
  DB: D1Database;
  ADMIN_API_TOKEN: string;
  DATA_ENCRYPTION_KEY: string;
}
type EmployeeStatus = "ACTIVE" | "RETIRED" | "RELEASED";
type EmployeeClass = "CLASS_3" | "CLASS_4";
type DepartmentCode = "PRIMARY" | "SECONDARY";
type EmployeeCreate = {
  id: string; sevarthId: string; departmentCode: DepartmentCode; employeeOrder: number;
  fullNameMr: string; designationCode: string; employeeClass: EmployeeClass;
  gender?: string | null; mobile?: string | null; dateOfBirth: string;
  appointmentDate: string; salaryEffectiveMonth: string; status?: EmployeeStatus;
  retirementDate?: string | null; retirementReason?: string | null;
};
type EmployeeUpdate = Omit<EmployeeCreate, "id" | "status" | "retirementDate" | "retirementReason"> & { baseVersion: number };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
export default {
 async fetch(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, service: "salary-slip-api" });
  if (!env.ADMIN_API_TOKEN || request.headers.get("authorization") !== `Bearer ${env.ADMIN_API_TOKEN}`) {
    return json({ error: "Unauthorized" }, 401);
  }
  if (url.pathname === "/api/employees" && request.method === "GET") {
    const department = url.searchParams.get("department");
    const status = url.searchParams.get("status") ?? "ACTIVE";
    if (department && !["PRIMARY","SECONDARY"].includes(department)) return json({error:"Invalid department"},400);
    if (!["ACTIVE","RETIRED","RELEASED","ALL"].includes(status)) return json({error:"Invalid status"},400);
    const result = await env.DB.prepare(`
      SELECT e.id,e.sevarth_id,e.employee_order,e.full_name_mr,e.designation_code,
        e.employee_class,e.gender,e.mobile,e.date_of_birth,e.appointment_date,
        e.salary_effective_month,e.status,e.retirement_date,e.retirement_reason,
        d.code AS department_code,e.row_version
      FROM employees e JOIN departments d ON d.id=e.department_id
      WHERE (?1 IS NULL OR d.code=?1) AND (?2='ALL' OR e.status=?2)
      ORDER BY d.code,e.employee_order,e.full_name_mr
    `).bind(department,status).all();
    return json({ employees: result.results ?? [] });
  }
  const profileMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/profile$/);
  const historyMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/history\/(pay|bank|pension)$/);
  if (profileMatch && request.method === "GET") {
    const id = profileMatch[1];
    const employee = await env.DB.prepare(`SELECT e.id,e.sevarth_id,e.employee_order,e.full_name_mr,
      e.designation_code,e.employee_class,e.gender,e.mobile,e.date_of_birth,e.appointment_date,
      e.salary_effective_month,e.status,e.retirement_date,e.retirement_reason,e.row_version,
      d.code AS department_code FROM employees e JOIN departments d ON d.id=e.department_id WHERE e.id=?1`)
      .bind(id).first();
    if (!employee) return json({error:"Employee not found."},404);
    const [pay,bank,pension,departmentHistory] = await Promise.all([
      env.DB.prepare("SELECT id,effective_from,effective_to,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at FROM employee_pay_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,bank_name,branch_name,ifsc,approved_by,approved_at,1 AS account_on_file FROM employee_bank_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare("SELECT id,effective_from,effective_to,pension_type,CASE WHEN gpf_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_gpf_account,CASE WHEN dcps_account_encrypted IS NULL THEN 0 ELSE 1 END AS has_dcps_account,CASE WHEN pran_encrypted IS NULL THEN 0 ELSE 1 END AS has_pran,approved_by,approved_at FROM employee_pension_history WHERE employee_id=?1 ORDER BY effective_from DESC").bind(id).all(),
      env.DB.prepare(`SELECT h.id,h.effective_date,h.transfer_reason,h.approved_by,h.approved_at,
        s.code AS from_department_code,s.name_mr AS from_department_name,
        t.code AS to_department_code,t.name_mr AS to_department_name
        FROM employee_department_history h
        JOIN departments s ON s.id=h.from_department_id JOIN departments t ON t.id=h.to_department_id
        WHERE h.employee_id=?1 ORDER BY h.effective_date DESC`).bind(id).all()
    ]);
    return json({employee,payHistory:pay.results ?? [],bankHistory:bank.results ?? [],pensionHistory:pension.results ?? [],departmentHistory:departmentHistory.results ?? []});
  }
  if (historyMatch && request.method === "POST") {
    const id = historyMatch[1], kind = historyMatch[2];
    let body: any;
    try { body = await request.json(); } catch { return json({error:"Invalid JSON"},400); }
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !validDate(body.effectiveFrom) || typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"baseVersion, effectiveFrom and a reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status !== "ACTIVE") return json({error:"History cannot be changed for an inactive employee."},409);
    if (employee.row_version !== body.baseVersion) return json({error:"Version conflict.",currentVersion:employee.row_version},409);
    const latest = await env.DB.prepare(`SELECT effective_from FROM employee_${kind}_history WHERE employee_id=?1 ORDER BY effective_from DESC LIMIT 1`).bind(id).first<{effective_from:string}>();
    if (latest && body.effectiveFrom <= latest.effective_from) return json({error:"New history must start after the latest effective date. Past history is immutable."},409);
    const prior = latest?.effective_from ?? null;
    const endDate = prior ? new Date(Date.parse(body.effectiveFrom + "T00:00:00Z") - 86400000).toISOString().slice(0,10) : null;
    const now = new Date().toISOString(), historyId = crypto.randomUUID();
    let insert: D1PreparedStatement;
    if (kind === "pay") {
      if (!["6TH_CPC","7TH_CPC"].includes(body.payCommission) || !Number.isSafeInteger(body.basicPay) || body.basicPay < 0 ||
          (body.payCommission === "6TH_CPC" && (!Number.isSafeInteger(body.gradePay) || body.gradePay < 0)) ||
          (body.payCommission === "7TH_CPC" && body.gradePay != null && body.gradePay !== 0) ||
          (body.payCommission === "7TH_CPC" && (typeof body.payLevel !== "string" || !body.payLevel.trim())) ||
          typeof body.payScale !== "string") return json({error:"Invalid pay history fields for selected pay commission."},400);
      insert = env.DB.prepare(`INSERT INTO employee_pay_history
        (id,employee_id,effective_from,pay_commission,basic_pay,grade_pay,pay_level,pay_scale,change_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,'administrator',?10 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?11 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.payCommission,body.basicPay,body.payCommission==="6TH_CPC"?body.gradePay:null,
          body.payLevel ?? null,body.payScale,body.reason.trim(),now,body.baseVersion+1);
    } else if (kind === "bank") {
      if (typeof body.bankName !== "string" || !body.bankName.trim() || typeof body.branchName !== "string" ||
          typeof body.accountNumber !== "string" || !/^[0-9]{6,24}$/.test(body.accountNumber.trim()) ||
          typeof body.ifsc !== "string" || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(body.ifsc))
        return json({error:"Bank name, branch, 6–24 digit account number and valid IFSC are required."},400);
      if (!env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let encryptedAccount: string;
      try { encryptedAccount = await encryptSensitiveValue(body.accountNumber,env.DATA_ENCRYPTION_KEY); }
      catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_bank_history
        (id,employee_id,effective_from,bank_name,branch_name,account_number_encrypted,ifsc,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.bankName.trim(),body.branchName.trim(),encryptedAccount,body.ifsc,now,body.baseVersion+1);
    } else {
      if (!["GPF","DCPS","NPS","NOT_APPLICABLE"].includes(body.pensionType) ||
          (body.pensionType==="GPF" && (typeof body.gpfAccount!=="string" || !body.gpfAccount.trim())) ||
          (body.pensionType==="DCPS" && (typeof body.dcpsAccount!=="string" || !body.dcpsAccount.trim())) ||
          (body.pensionType==="NPS" && (typeof body.pran!=="string" || !body.pran.trim())))
        return json({error:"Pension type and its corresponding account value are required."},400);
      if (!env.DATA_ENCRYPTION_KEY) return json({error:"Sensitive-data encryption is not configured."},503);
      let gpfEncrypted:string|null=null,dcpsEncrypted:string|null=null,pranEncrypted:string|null=null;
      try {
        if(body.gpfAccount) gpfEncrypted=await encryptSensitiveValue(body.gpfAccount,env.DATA_ENCRYPTION_KEY);
        if(body.dcpsAccount) dcpsEncrypted=await encryptSensitiveValue(body.dcpsAccount,env.DATA_ENCRYPTION_KEY);
        if(body.pran) pranEncrypted=await encryptSensitiveValue(body.pran,env.DATA_ENCRYPTION_KEY);
      } catch { return json({error:"Sensitive-data encryption failed; no data was saved."},503); }
      insert = env.DB.prepare(`INSERT INTO employee_pension_history
        (id,employee_id,effective_from,pension_type,gpf_account_encrypted,dcps_account_encrypted,pran_encrypted,approved_by,approved_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,'administrator',?8 WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?9 AND status='ACTIVE')`)
        .bind(historyId,id,body.effectiveFrom,body.pensionType,gpfEncrypted,dcpsEncrypted,pranEncrypted,now,body.baseVersion+1);
    }
    const table = `employee_${kind}_history`;
    const bump = env.DB.prepare("UPDATE employees SET row_version=row_version+1,updated_at=?1 WHERE id=?2 AND row_version=?3 AND status='ACTIVE'")
      .bind(now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE_${kind.toUpperCase()}',?2,'HISTORY_ADD',?3,?4,?5
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({historyId,effectiveFrom:body.effectiveFrom}),body.reason.trim(),now,body.baseVersion+1);
    const guardedPriorUpdate = prior ? env.DB.prepare(`UPDATE ${table} SET effective_to=?1 WHERE employee_id=?2 AND effective_from=?3 AND effective_to IS NULL
      AND EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?4)`).bind(endDate,id,prior,body.baseVersion+1) : null;
    try {
      const results = await env.DB.batch([bump,...(guardedPriorUpdate?[guardedPriorUpdate]:[]),insert,audit]);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Version conflict; reload employee profile and retry."},409);
      return json({created:true,historyId,kind,rowVersion:body.baseVersion+1},201);
    } catch {
      return json({error:"History write failed; no changes were accepted. Check duplicate effective dates and retry with a fresh profile version."},409);
    }
  }
  const transferMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/department-transfer$/);
  if (transferMatch && request.method === "POST") {
    const id = transferMatch[1];
    let body: {baseVersion:number;sourceDepartmentCode:"PRIMARY"|"SECONDARY";targetDepartmentCode:"PRIMARY"|"SECONDARY";sourceDepartmentVersion:number;targetDepartmentVersion:number;targetEmployeeOrder:number;effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion<1 ||
        !["PRIMARY","SECONDARY"].includes(body.sourceDepartmentCode) ||
        !["PRIMARY","SECONDARY"].includes(body.targetDepartmentCode) ||
        body.sourceDepartmentCode===body.targetDepartmentCode ||
        !Number.isSafeInteger(body.sourceDepartmentVersion) || body.sourceDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetDepartmentVersion) || body.targetDepartmentVersion<1 ||
        !Number.isSafeInteger(body.targetEmployeeOrder) || body.targetEmployeeOrder<1 ||
        !validDate(body.effectiveDate) || typeof body.reason!=="string" || body.reason.trim().length<3) {
      return json({error:"Valid employee/department versions, different departments, target order, effective date and reason are required."},400);
    }
    const employee = await env.DB.prepare("SELECT id,department_id,employee_order,row_version,status FROM employees WHERE id=?1").bind(id)
      .first<{id:string;department_id:string;employee_order:number;row_version:number;status:string}>();
    if (!employee) return json({error:"Employee not found."},404);
    if (employee.status!=="ACTIVE") return json({error:"Only active employees can be transferred."},409);
    if (employee.row_version!==body.baseVersion) return json({error:"Employee version conflict.",currentVersion:employee.row_version},409);
    const depts = await env.DB.prepare("SELECT id,code,row_version FROM departments WHERE code IN (?1,?2) AND is_active=1")
      .bind(body.sourceDepartmentCode,body.targetDepartmentCode).all<{id:string;code:string;row_version:number}>();
    const source=depts.results?.find(d=>d.code===body.sourceDepartmentCode), target=depts.results?.find(d=>d.code===body.targetDepartmentCode);
    if (!source || !target || employee.department_id!==source.id) return json({error:"Source department does not match the employee's current department."},409);
    if(source.row_version!==body.sourceDepartmentVersion || target.row_version!==body.targetDepartmentVersion)
      return json({error:"Department roster version conflict.",sourceVersion:source.row_version,targetVersion:target.row_version},409);
    const [sourceRoster,targetRoster]=await Promise.all([
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(source.id).all<{id:string;employee_order:number}>(),
      env.DB.prepare("SELECT id,employee_order FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(target.id).all<{id:string;employee_order:number}>()
    ]);
    const sourceRows=sourceRoster.results??[], targetRows=targetRoster.results??[];
    if(body.targetEmployeeOrder>targetRows.length+1) return json({error:"Target employee order is outside the allowed range."},400);
    const maxOrder=Math.max(0,...sourceRows.map(x=>x.employee_order),...targetRows.map(x=>x.employee_order));
    const offset=maxOrder+sourceRows.length+targetRows.length+10;
    if(!Number.isSafeInteger(offset*2)) return json({error:"Roster order is outside the supported range."},409);
    const now=new Date().toISOString(), nextSource=source.row_version+1,nextTarget=target.row_version+1;
    const statements:D1PreparedStatement[]=[
      env.DB.prepare(`UPDATE departments SET row_version=row_version+1
        WHERE id IN (?1,?2) AND (
          (id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)
        ) AND (SELECT COUNT(*) FROM departments WHERE id IN (?1,?2) AND
          ((id=?1 AND row_version=?3) OR (id=?2 AND row_version=?4)))=2`)
        .bind(source.id,target.id,body.sourceDepartmentVersion,body.targetDepartmentVersion),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?3) AND EXISTS (SELECT 1 FROM departments WHERE id=?4 AND row_version=?5)")
        .bind(offset,source.id,nextSource,target.id,nextTarget),
      env.DB.prepare("UPDATE employees SET employee_order=employee_order+?1 WHERE department_id=?2 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4) AND EXISTS (SELECT 1 FROM departments WHERE id=?5 AND row_version=?6)")
        .bind(offset,target.id,source.id,nextSource,target.id,nextTarget)
    ];
    const remainingSource=sourceRows.filter(x=>x.id!==id);
    remainingSource.forEach((row,index)=>statements.push(
      env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4").bind(index+1,row.id,source.id,maxOrder)
    ));
    statements.push(env.DB.prepare("UPDATE employees SET department_id=?1,employee_order=?2,row_version=row_version+1,updated_at=?3 WHERE id=?4 AND department_id=?5 AND row_version=?6 AND status='ACTIVE'")
      .bind(target.id,offset*2,now,id,source.id,body.baseVersion));
    const targetFinal=[...targetRows.map(x=>x.id)];
    targetFinal.splice(body.targetEmployeeOrder-1,0,id);
    targetFinal.forEach((employeeId,index)=>{
      if(employeeId!==id) statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order>?4")
        .bind(index+1,employeeId,target.id,maxOrder));
    });
    statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND employee_order=?4")
      .bind(body.targetEmployeeOrder,id,target.id,offset*2));
    const historyId=crypto.randomUUID();
    statements.push(env.DB.prepare(`INSERT INTO employee_department_history
      (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
      SELECT ?1,?2,?3,?4,?5,?6,'administrator',?7
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?4 AND row_version=?8)`)
      .bind(historyId,id,source.id,target.id,body.effectiveDate,body.reason.trim(),now,body.baseVersion+1));
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'DEPARTMENT_TRANSFER',?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND department_id=?7 AND row_version=?8)`)
      .bind(crypto.randomUUID(),id,JSON.stringify({departmentCode:body.sourceDepartmentCode,employeeOrder:employee.employee_order}),
        JSON.stringify({departmentCode:body.targetDepartmentCode,employeeOrder:body.targetEmployeeOrder,effectiveDate:body.effectiveDate}),
        body.reason.trim(),now,target.id,body.baseVersion+1));
    try {
      const results=await env.DB.batch(statements);
      if(!(results[0]?.meta?.changes??0) || !(results[1]?.meta?.changes??0) || !(results[3+remainingSource.length]?.meta?.changes??0))
        return json({error:"Transfer version conflict; reload both department rosters and employee profile."},409);
      return json({transferred:true,id,from:body.sourceDepartmentCode,to:body.targetDepartmentCode,
        employeeRowVersion:body.baseVersion+1,sourceDepartmentVersion:nextSource,targetDepartmentVersion:nextTarget,historyId});
    } catch {
      return json({error:"Department transfer failed; no changes were accepted. Check effective date and reload both rosters."},409);
    }
  }
  const reorderMatch = url.pathname.match(/^\/api\/departments\/(PRIMARY|SECONDARY)\/employees\/reorder$/);
  if (reorderMatch && request.method === "POST") {
    let body: {baseVersion:number; employeeIds:string[]};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!body || !Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !Array.isArray(body.employeeIds) || body.employeeIds.some((id) => typeof id !== "string" || !id.trim()) ||
        new Set(body.employeeIds).size !== body.employeeIds.length) {
      return json({error:"baseVersion and a unique ordered employeeIds array are required."},400);
    }
    const departmentCode = reorderMatch[1];
    const department = await env.DB.prepare("SELECT id,row_version FROM departments WHERE code=?1 AND is_active=1")
      .bind(departmentCode).first<{id:string;row_version:number}>();
    if (!department) return json({error:"Department not found."},404);
    if (department.row_version !== body.baseVersion) return json({error:"Department roster version conflict.",currentVersion:department.row_version},409);
    const roster = await env.DB.prepare("SELECT id FROM employees WHERE department_id=?1 ORDER BY employee_order").bind(department.id).all<{id:string}>();
    const currentIds = (roster.results ?? []).map((row) => row.id);
    if (currentIds.length !== body.employeeIds.length || currentIds.some((id) => !body.employeeIds.includes(id))) {
      return json({error:"The submitted order must contain every employee in this department exactly once. Reload the roster."},409);
    }
    const nextVersion = body.baseVersion + 1;
    const statements: D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2 AND is_active=1")
        .bind(department.id,body.baseVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order WHERE department_id=?1 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,nextVersion)
    ];
    body.employeeIds.forEach((employeeId,index) => {
      statements.push(env.DB.prepare("UPDATE employees SET employee_order=?1 WHERE id=?2 AND department_id=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?4)")
        .bind(index+1,employeeId,department.id,nextVersion));
    });
    const now = new Date().toISOString();
    statements.push(env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','DEPARTMENT',?2,'EMPLOYEE_REORDER',?3,'Administrator-approved roster reorder',?4
      WHERE EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),department.id,JSON.stringify({employeeIds:body.employeeIds}),now,nextVersion));
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0)) return json({error:"Department roster version conflict; reload and retry."},409);
      return json({updated:true,department:departmentCode,rowVersion:nextVersion,count:body.employeeIds.length});
    } catch {
      return json({error:"Roster reorder failed; no changes were accepted. Reload the department roster and retry."},409);
    }
  }
  const employeeMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)$/);
  const lifecycleMatch = url.pathname.match(/^\/api\/employees\/([A-Za-z0-9-]+)\/lifecycle$/);
  if (employeeMatch && request.method === "PUT") {
    const id = employeeMatch[1];
    let body: EmployeeUpdate;
    try { body = await request.json() as EmployeeUpdate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body, true);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const currentEmployee = await env.DB.prepare("SELECT department_id,employee_order FROM employees WHERE id=?1 AND status='ACTIVE'")
      .bind(id).first<{department_id:string;employee_order:number}>();
    if (!currentEmployee) return json({error:"Employee not found or inactive."},404);
    if (currentEmployee.department_id !== department.id || currentEmployee.employee_order !== body.employeeOrder) {
      return json({error:"Department transfer and employee reordering must use their dedicated controlled workflows."},409);
    }
    const now = new Date().toISOString();
    const updated = env.DB.prepare(`UPDATE employees SET
      sevarth_id=?1,department_id=?2,employee_order=?3,full_name_mr=?4,designation_code=?5,
      employee_class=?6,gender=?7,mobile=?8,date_of_birth=?9,appointment_date=?10,
      salary_effective_month=?11,row_version=row_version+1,updated_at=?12
      WHERE id=?13 AND row_version=?14 AND status='ACTIVE'`)
      .bind(body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
        body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
        body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,'UPDATE',?3,'Administrator-approved master update',?4
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?5)`)
      .bind(crypto.randomUUID(),id,JSON.stringify(body),now,body.baseVersion+1);
    const results = await env.DB.batch([updated,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,rowVersion:body.baseVersion+1});
  }
  if (lifecycleMatch && request.method === "POST") {
    const id = lifecycleMatch[1];
    let body: {baseVersion:number;status:"RETIRED"|"RELEASED";effectiveDate:string;reason:string};
    try { body = await request.json() as typeof body; } catch { return json({error:"Invalid JSON"},400); }
    if (!Number.isSafeInteger(body.baseVersion) || body.baseVersion < 1 ||
        !["RETIRED","RELEASED"].includes(body.status) || !validDate(body.effectiveDate) ||
        typeof body.reason !== "string" || body.reason.trim().length < 3) {
      return json({error:"Valid baseVersion, status, effectiveDate and reason are required."},400);
    }
    const now = new Date().toISOString();
    const result = env.DB.prepare(`UPDATE employees SET status=?1,retirement_date=?2,
      retirement_reason=?3,row_version=row_version+1,updated_at=?4
      WHERE id=?5 AND row_version=?6 AND status='ACTIVE'`)
      .bind(body.status,body.effectiveDate,body.reason.trim(),now,id,body.baseVersion);
    const audit = env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      SELECT ?1,'administrator','EMPLOYEE',?2,?3,?4,?5,?6
      WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?7)`)
      .bind(crypto.randomUUID(),id,body.status,JSON.stringify(body),body.reason.trim(),now,body.baseVersion+1);
    const results = await env.DB.batch([result,audit]);
    if (!(results[0]?.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    return json({updated:true,id,status:body.status,rowVersion:body.baseVersion+1});
  }
  if (url.pathname === "/api/employees" && request.method === "POST") {
    let body: EmployeeCreate;
    try { body = await request.json() as EmployeeCreate; } catch { return json({error:"Invalid JSON"},400); }
    const errors = validateEmployee(body);
    if (errors.length) return json({error:"Validation failed",details:errors},400);
    const department = await env.DB.prepare("SELECT id FROM departments WHERE code=?1 AND is_active=1")
      .bind(body.departmentCode).first<{id:string}>();
    if (!department) return json({error:"Department is not configured"},409);
    const departmentVersion = await env.DB.prepare("SELECT row_version FROM departments WHERE id=?1")
      .bind(department.id).first<{row_version:number}>();
    if (!departmentVersion) return json({error:"Department not found."},404);
    const rosterResult = await env.DB.prepare("SELECT id,employee_order,row_version FROM employees WHERE department_id=?1 ORDER BY employee_order")
      .bind(department.id).all<{id:string;employee_order:number;row_version:number}>();
    const roster = rosterResult.results ?? [];
    if (body.employeeOrder > roster.length + 1) return json({error:"Employee order must be between 1 and the next available position."},400);
    if (roster.some((row,index)=>row.employee_order!==index+1))
      return json({error:"Department roster order is not contiguous. Repair roster ordering before adding an employee."},409);
    const departmentNextVersion = departmentVersion.row_version + 1;
    const now = new Date().toISOString();
    const affected = roster.filter(row=>row.employee_order>=body.employeeOrder);
    const statements:D1PreparedStatement[] = [
      env.DB.prepare("UPDATE departments SET row_version=row_version+1 WHERE id=?1 AND row_version=?2")
        .bind(department.id,departmentVersion.row_version),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order,row_version=row_version+1,updated_at=?1 WHERE department_id=?2 AND employee_order>=?3 AND EXISTS (SELECT 1 FROM departments WHERE id=?2 AND row_version=?4)")
        .bind(now,department.id,body.employeeOrder,departmentNextVersion),
      env.DB.prepare("UPDATE employees SET employee_order=-employee_order+1 WHERE department_id=?1 AND employee_order<0 AND EXISTS (SELECT 1 FROM departments WHERE id=?1 AND row_version=?2)")
        .bind(department.id,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employees
        (id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,employee_class,
         gender,mobile,date_of_birth,appointment_date,salary_effective_month,status,retirement_date,
         retirement_reason,row_version,created_at,updated_at)
        SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,1,?16,?16
        WHERE EXISTS (SELECT 1 FROM departments WHERE id=?3 AND row_version=?17)`)
        .bind(body.id,body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
          body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
          body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,body.status ?? "ACTIVE",
          body.retirementDate ?? null,body.retirementReason ?? null,now,departmentNextVersion),
      env.DB.prepare(`INSERT INTO employee_department_history
        (id,employee_id,from_department_id,to_department_id,effective_date,transfer_reason,approved_by,approved_at)
        SELECT ?1,?2,?3,?3,?4,'Initial department assignment','administrator',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,department.id,body.appointmentDate,now),
      env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,after_json,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'CREATE',?3,?4
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2)`)
        .bind(crypto.randomUUID(),body.id,JSON.stringify(body),now)
    ];
    for (const row of affected) {
      statements.push(env.DB.prepare(`INSERT INTO audit_events
        (id,actor_id,entity_type,entity_id,action,before_json,after_json,reason,occurred_at)
        SELECT ?1,'administrator','EMPLOYEE',?2,'ORDER_SHIFT',?3,?4,'Employee inserted before this employee',?5
        WHERE EXISTS (SELECT 1 FROM employees WHERE id=?2 AND row_version=?6)`)
        .bind(crypto.randomUUID(),row.id,JSON.stringify({employeeOrder:row.employee_order}),
          JSON.stringify({employeeOrder:row.employee_order+1}),now,row.row_version+1));
    }
    try {
      const results = await env.DB.batch(statements);
      if (!(results[0]?.meta?.changes ?? 0) || !(results[3]?.meta?.changes ?? 0))
        return json({error:"Department roster changed; reload and retry employee creation."},409);
      return json({created:true,id:body.id,employeeOrder:body.employeeOrder,
        departmentRowVersion:departmentNextVersion,shiftedEmployees:affected.length},201);
    } catch (error) {
      const message = String(error);
      if (/UNIQUE constraint failed: employees.sevarth_id/i.test(message)) return json({error:"Sevarth ID already exists."},409);
      if (/UNIQUE constraint failed/i.test(message)) return json({error:"Duplicate employee or ordering constraint."},409);
      return json({error:"Could not create employee."},500);
    }
  }
  return json({error:"Not found"},404);
 }
};
