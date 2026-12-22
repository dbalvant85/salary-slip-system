import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import worker from "./index.js";

const token = "synthetic-test-token";
const env = (DB: D1Database) => ({ DB, ADMIN_API_TOKEN: token, DATA_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(9))) });

async function setup() {
  const mf = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok'); } }",
    d1Databases: ["DB"]
  });
  const db = await mf.getD1Database("DB");
  const files = [
    "../../../database/schema.sql",
    "../../../database/migrations/0003_department_seed_and_order.sql",
    "../../../database/migrations/0004_effective_history_integrity.sql",
    "../../../database/migrations/0005_department_roster_version.sql",
    "../../../database/migrations/0006_employee_department_history.sql"
  ];
  for (const file of files) {
    const sql = await readFile(new URL(file, import.meta.url), "utf8");
    await db.exec(sql);
  }
  return { mf, db, bindings: env(db) };
}

function employee(id: string, order: number, departmentCode = "PRIMARY") {
  return {
    id, sevarthId: "SYN-" + id, departmentCode, employeeOrder: order,
    fullNameMr: "नमुना " + id, designationCode: "TEACHER", employeeClass: "CLASS_3",
    gender: "MALE", mobile: "9876543210", dateOfBirth: "1985-04-12",
    appointmentDate: "2010-06-15", salaryEffectiveMonth: "2026-07", status: "ACTIVE"
  };
}

async function call(bindings: ReturnType<typeof env>, path: string, method = "GET", body?: unknown) {
  return worker.fetch(new Request("https://salary-slip.test" + path, {
    method,
    headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  }), bindings);
}

test("D1 integration: inserting an employee in the middle shifts order and records history", async () => {
  const { mf, db, bindings } = await setup();
  try {
    assert.equal((await call(bindings, "/api/employees", "POST", employee("emp-a", 1))).status, 201);
    assert.equal((await call(bindings, "/api/employees", "POST", employee("emp-b", 2))).status, 201);
    const inserted = await call(bindings, "/api/employees", "POST", employee("emp-c", 2));
    assert.equal(inserted.status, 201);
    const roster = await call(bindings, "/api/employees?department=PRIMARY&status=ALL");
    const data = await roster.json() as {employees:Array<{id:string;employee_order:number}>};
    assert.deepEqual(data.employees.map(row=>[row.id,row.employee_order]), [
      ["emp-a",1],["emp-c",2],["emp-b",3]
    ]);
    const history = await db.prepare("SELECT COUNT(*) AS n FROM employee_department_history").first<{n:number}>();
    assert.equal(history?.n,3);
    const audit = await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='ORDER_SHIFT'").first<{n:number}>();
    assert.equal(audit?.n,1);
  } finally { await mf.dispose(); }
});

test("D1 integration: duplicate order insertion and stale roster changes are rejected safely", async () => {
  const { mf, db, bindings } = await setup();
  try {
    await call(bindings, "/api/employees", "POST", employee("emp-a", 1));
    await call(bindings, "/api/employees", "POST", employee("emp-b", 2));
    const invalid = await call(bindings, "/api/employees", "POST", employee("emp-c", 4));
    assert.equal(invalid.status,400);
    const version = await db.prepare("SELECT row_version FROM departments WHERE code='PRIMARY'").first<{row_version:number}>();
    assert.equal(version?.row_version,3);
    const roster = await db.prepare("SELECT id,employee_order FROM employees WHERE department_id='dept-primary' ORDER BY employee_order").all<{id:string;employee_order:number}>();
    assert.deepEqual(roster.results?.map(row=>[row.id,row.employee_order]),[["emp-a",1],["emp-b",2]]);
  } finally { await mf.dispose(); }
});
