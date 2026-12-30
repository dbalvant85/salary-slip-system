import test from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";

async function createTestDatabase() {
  const miniflare = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok'); } };",
    d1Databases: { DB: "pay-bank-import-isolated-test" }
  });
  const db = await miniflare.getD1Database("DB");
  try {
    await db.prepare(`CREATE TABLE employees (
      id TEXT PRIMARY KEY,
      row_version INTEGER NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT
    )`).run();
    await db.prepare(`CREATE TABLE employee_pay_history (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      effective_from TEXT NOT NULL,
      effective_to TEXT
    )`).run();
    await db.prepare(`CREATE TABLE audit_events (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL
    )`).run();
    await db.prepare("INSERT INTO employees(id,row_version,status) VALUES ('emp-1',4,'ACTIVE')").run();
    await db.prepare("INSERT INTO employee_pay_history(id,employee_id,effective_from,effective_to) VALUES ('history-1','emp-1','2025-07-01',NULL)").run();
    return { miniflare, db };
  } catch (error) {
    await miniflare.dispose();
    throw error;
  }
}

function guard(db: D1Database) {
  return db.prepare("SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('invalid-json','$') END");
}

test("D1 import batch commits employee, history and audit together on success", async () => {
  const { miniflare, db } = await createTestDatabase();
  try {
    await db.batch([
      db.prepare("UPDATE employees SET row_version=row_version+1,updated_at='now' WHERE id='emp-1' AND row_version=4 AND status='ACTIVE'"),
      guard(db),
      db.prepare("UPDATE employee_pay_history SET effective_to='2026-06-30' WHERE employee_id='emp-1' AND effective_from='2025-07-01' AND effective_to IS NULL"),
      guard(db),
      db.prepare("INSERT INTO employee_pay_history(id,employee_id,effective_from) VALUES ('history-2','emp-1','2026-07-01')"),
      db.prepare("INSERT INTO audit_events(id,entity_id,action) VALUES ('audit-1','emp-1','BULK_HISTORY_IMPORT')")
    ]);
    const employee = await db.prepare("SELECT row_version FROM employees WHERE id='emp-1'").first<{row_version:number}>();
    const history = await db.prepare("SELECT effective_to FROM employee_pay_history WHERE id='history-1'").first<{effective_to:string}>();
    const count = await db.prepare("SELECT COUNT(*) AS count FROM audit_events").first<{count:number}>();
    assert.equal(employee?.row_version,5);
    assert.equal(history?.effective_to,"2026-06-30");
    assert.equal(count?.count,1);
  } finally {
    await miniflare.dispose();
  }
});

test("D1 import batch rolls back every write when employee row-version CAS fails", async () => {
  const { miniflare, db } = await createTestDatabase();
  try {
    await assert.rejects(db.batch([
      db.prepare("UPDATE employees SET row_version=row_version+1 WHERE id='emp-1' AND row_version=99 AND status='ACTIVE'"),
      guard(db),
      db.prepare("UPDATE employee_pay_history SET effective_to='2026-06-30' WHERE employee_id='emp-1' AND effective_from='2025-07-01' AND effective_to IS NULL"),
      guard(db),
      db.prepare("INSERT INTO employee_pay_history(id,employee_id,effective_from) VALUES ('history-2','emp-1','2026-07-01')"),
      db.prepare("INSERT INTO audit_events(id,entity_id,action) VALUES ('audit-1','emp-1','BULK_HISTORY_IMPORT')")
    ]));
    const employee = await db.prepare("SELECT row_version FROM employees WHERE id='emp-1'").first<{row_version:number}>();
    const history = await db.prepare("SELECT effective_to FROM employee_pay_history WHERE id='history-1'").first<{effective_to:string|null}>();
    const count = await db.prepare("SELECT COUNT(*) AS count FROM employee_pay_history").first<{count:number}>();
    const audits = await db.prepare("SELECT COUNT(*) AS count FROM audit_events").first<{count:number}>();
    assert.equal(employee?.row_version,4);
    assert.equal(history?.effective_to,null);
    assert.equal(count?.count,1);
    assert.equal(audits?.count,0);
  } finally {
    await miniflare.dispose();
  }
});

test("D1 import batch rolls back when prior history close no longer matches", async () => {
  const { miniflare, db } = await createTestDatabase();
  try {
    await assert.rejects(db.batch([
      db.prepare("UPDATE employees SET row_version=row_version+1 WHERE id='emp-1' AND row_version=4 AND status='ACTIVE'"),
      guard(db),
      db.prepare("UPDATE employee_pay_history SET effective_to='2026-06-30' WHERE employee_id='emp-1' AND effective_from='2024-07-01' AND effective_to IS NULL"),
      guard(db),
      db.prepare("INSERT INTO employee_pay_history(id,employee_id,effective_from) VALUES ('history-2','emp-1','2026-07-01')"),
      db.prepare("INSERT INTO audit_events(id,entity_id,action) VALUES ('audit-1','emp-1','BULK_HISTORY_IMPORT')")
    ]));
    const employee = await db.prepare("SELECT row_version FROM employees WHERE id='emp-1'").first<{row_version:number}>();
    const count = await db.prepare("SELECT COUNT(*) AS count FROM employee_pay_history").first<{count:number}>();
    const audits = await db.prepare("SELECT COUNT(*) AS count FROM audit_events").first<{count:number}>();
    assert.equal(employee?.row_version,4);
    assert.equal(count?.count,1);
    assert.equal(audits?.count,0);
  } finally {
    await miniflare.dispose();
  }
});
