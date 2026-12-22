export interface Env {
  DB: D1Database;
  ADMIN_API_TOKEN: string;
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
const validDate = (s: unknown): s is string => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === s;
};
function validateEmployee(x: any, isUpdate = false): string[] {
  const errors: string[] = [];
  if (!x || typeof x !== "object" || Array.isArray(x)) return ["Request body must be a JSON object."];
  for (const key of (isUpdate ? ["sevarthId","fullNameMr","designationCode"] : ["id","sevarthId","fullNameMr","designationCode"]))
    if (typeof x[key] !== "string" || !x[key].trim()) errors.push(`${key} is required.`);
  if (x.sevarthId && !/^[A-Za-z0-9-]{3,40}$/.test(x.sevarthId)) errors.push("Sevarth ID format is invalid.");
  if (!["PRIMARY","SECONDARY"].includes(x.departmentCode)) errors.push("Department must be PRIMARY or SECONDARY.");
  if (!["CLASS_3","CLASS_4"].includes(x.employeeClass)) errors.push("Employee class must be CLASS_3 or CLASS_4.");
  if (!Number.isSafeInteger(x.employeeOrder) || x.employeeOrder < 1) errors.push("Employee order must be a positive integer.");
  for (const key of ["dateOfBirth","appointmentDate"]) if (!validDate(x[key])) errors.push(`${key} must be a valid YYYY-MM-DD date.`);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(x.salaryEffectiveMonth ?? "")) errors.push("salaryEffectiveMonth must use YYYY-MM.");
  if (x.mobile != null && !/^\d{10}$/.test(x.mobile)) errors.push("Mobile number must contain 10 digits.");
  if (x.appointmentDate && x.dateOfBirth && x.appointmentDate < x.dateOfBirth) errors.push("Appointment date cannot precede date of birth.");
  if (isUpdate && (!Number.isSafeInteger(x.baseVersion) || x.baseVersion < 1)) errors.push("baseVersion is required for concurrency protection.");
  return errors;
}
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
    const now = new Date().toISOString();
    const updated = await env.DB.prepare(`UPDATE employees SET
      sevarth_id=?1,department_id=?2,employee_order=?3,full_name_mr=?4,designation_code=?5,
      employee_class=?6,gender=?7,mobile=?8,date_of_birth=?9,appointment_date=?10,
      salary_effective_month=?11,row_version=row_version+1,updated_at=?12
      WHERE id=?13 AND row_version=?14 AND status='ACTIVE'`)
      .bind(body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
        body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
        body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,now,id,body.baseVersion).run();
    if (!(updated.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    await env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      VALUES (?1,'administrator','EMPLOYEE',?2,'UPDATE',?3,'Administrator-approved master update',?4)`)
      .bind(crypto.randomUUID(),id,JSON.stringify(body),now).run();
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
    const result = await env.DB.prepare(`UPDATE employees SET status=?1,retirement_date=?2,
      retirement_reason=?3,row_version=row_version+1,updated_at=?4
      WHERE id=?5 AND row_version=?6 AND status='ACTIVE'`)
      .bind(body.status,body.effectiveDate,body.reason.trim(),now,id,body.baseVersion).run();
    if (!(result.meta?.changes ?? 0)) {
      const current = await env.DB.prepare("SELECT row_version,status FROM employees WHERE id=?1").bind(id).first<{row_version:number,status:string}>();
      return current ? json({error:"Version conflict or employee is not active.",currentVersion:current.row_version,status:current.status},409)
        : json({error:"Employee not found."},404);
    }
    await env.DB.prepare(`INSERT INTO audit_events
      (id,actor_id,entity_type,entity_id,action,after_json,reason,occurred_at)
      VALUES (?1,'administrator','EMPLOYEE',?2,?3,?4,?5,?6)`)
      .bind(crypto.randomUUID(),id,body.status,JSON.stringify(body),body.reason.trim(),now).run();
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
    const now = new Date().toISOString();
    try {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO employees
          (id,sevarth_id,department_id,employee_order,full_name_mr,designation_code,employee_class,
           gender,mobile,date_of_birth,appointment_date,salary_effective_month,status,retirement_date,
           retirement_reason,row_version,created_at,updated_at)
          VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,1,?16,?16)`)
          .bind(body.id,body.sevarthId.trim(),department.id,body.employeeOrder,body.fullNameMr.trim(),
            body.designationCode,body.employeeClass,body.gender ?? null,body.mobile ?? null,
            body.dateOfBirth,body.appointmentDate,body.salaryEffectiveMonth,body.status ?? "ACTIVE",
            body.retirementDate ?? null,body.retirementReason ?? null,now),
        env.DB.prepare(`INSERT INTO audit_events
          (id,actor_id,entity_type,entity_id,action,after_json,occurred_at)
          VALUES (?1,'administrator','EMPLOYEE',?2,'CREATE',?3,?4)`)
          .bind(crypto.randomUUID(),body.id,JSON.stringify(body),now)
      ]);
      return json({created:true,id:body.id},201);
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
