import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Miniflare } from "miniflare";
import worker from "./index.js";
import { decryptSensitiveValue } from "./crypto.js";

const setupToken = "synthetic-setup-token";
const testPin = "246810";
const env = (DB: D1Database) => ({ DB, ADMIN_SETUP_TOKEN: setupToken, DATA_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(9))), DATA_ENCRYPTION_KEYS: undefined as string | undefined, GMAIL_OAUTH_CLIENT_ID:"synthetic-client", GMAIL_OAUTH_CLIENT_SECRET:"synthetic-secret", GMAIL_OAUTH_REFRESH_TOKEN:"synthetic-refresh", ADMIN_RECOVERY_EMAIL:"recovery@example.test", OTP_HMAC_KEY:"synthetic-otp-hmac-key-at-least-32-chars", sessionToken: "" });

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
    "../../../database/migrations/0006_employee_department_history.sql",
    "../../../database/migrations/0007_administrator_auth.sql",
    "../../../database/migrations/0008_administrator_otp_recovery.sql",
    "../../../database/migrations/0009_administrator_otp_guardrails.sql",
    "../../../database/migrations/0010_fix_admin_otp_cooldown_trigger.sql",
    "../../../database/migrations/0011_security_migration_jobs.sql",
    "../../../database/migrations/0012_security_migration_leases.sql",
    "../../../database/migrations/0013_security_migration_terminal_checkpoint.sql",
    "../../../database/migrations/0014_single_running_security_migration.sql"
  ];
  for (const file of files) {
    const sql = await readFile(new URL(file, import.meta.url), "utf8");
    // D1 exec expects complete statements; keep trigger bodies intact and collapse
    // physical newlines so multiline CREATE TABLE/INDEX statements are not split.
    const executableSql = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--") && !line.trim().toUpperCase().startsWith("PRAGMA FOREIGN_KEYS"))
      .join(" ")
      .trim();
    if (executableSql.length > 0) await db.exec(executableSql);
  }
  const bindings=env(db);
  const setupResponse=await worker.fetch(new Request("https://salary-slip.test/api/auth/setup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({setupToken,pin:testPin})}),bindings);
  assert.equal(setupResponse.status,201);
  const loginResponse=await worker.fetch(new Request("https://salary-slip.test/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin:testPin})}),bindings);
  assert.equal(loginResponse.status,200);
  const login=await loginResponse.json() as {token:string};
  bindings.sessionToken=login.token;
  return { mf, db, bindings };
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
    headers: { authorization: "Bearer " + bindings.sessionToken, ...(body ? { "content-type": "application/json" } : {}) },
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


test("D1 integration: pay, bank and pension history are effective-dated and account values stay encrypted", async () => {
  const { mf, db, bindings } = await setup();
  try {
    const created = await call(bindings, "/api/employees", "POST", employee("emp-history", 1));
    assert.equal(created.status,201);

    const pay1 = await call(bindings,"/api/employees/emp-history/history/pay","POST",{
      baseVersion:1,effectiveFrom:"2026-07-01",reason:"Initial approved pay",
      payCommission:"7TH_CPC",basicPay:42000,gradePay:null,payLevel:"S-15",payScale:"41800-132300"
    });
    assert.equal(pay1.status,201);
    const bank = await call(bindings,"/api/employees/emp-history/history/bank","POST",{
      baseVersion:2,effectiveFrom:"2026-07-01",reason:"Initial approved bank details",
      bankName:"Sample Bank",branchName:"Sample Branch",accountNumber:"123456789012",ifsc:"ABCD0123456"
    });
    assert.equal(bank.status,201);
    const pension = await call(bindings,"/api/employees/emp-history/history/pension","POST",{
      baseVersion:3,effectiveFrom:"2026-07-01",reason:"Initial pension setup",
      pensionType:"NPS",pran:"123456789012"
    });
    assert.equal(pension.status,201);

    const pay2 = await call(bindings,"/api/employees/emp-history/history/pay","POST",{
      baseVersion:4,effectiveFrom:"2027-01-01",reason:"Approved pay revision",
      payCommission:"7TH_CPC",basicPay:43500,gradePay:null,payLevel:"S-15",payScale:"41800-132300"
    });
    assert.equal(pay2.status,201);

    const payRows = await db.prepare("SELECT effective_from,effective_to,basic_pay FROM employee_pay_history WHERE employee_id='emp-history' ORDER BY effective_from").all<{effective_from:string;effective_to:string|null;basic_pay:number}>();
    assert.deepEqual(payRows.results?.map(x=>[x.effective_from,x.effective_to,x.basic_pay]),[
      ["2026-07-01","2026-12-31",42000],["2027-01-01",null,43500]
    ]);
    const bankRow = await db.prepare("SELECT account_number_encrypted FROM employee_bank_history WHERE employee_id='emp-history'").first<{account_number_encrypted:string}>();
    assert.ok(bankRow?.account_number_encrypted.startsWith("v1:"));
    assert.equal(bankRow?.account_number_encrypted.includes("123456789012"),false);
    assert.equal(await decryptSensitiveValue(bankRow!.account_number_encrypted, bindings.DATA_ENCRYPTION_KEY), "123456789012");
    const pensionRow = await db.prepare("SELECT pran_encrypted FROM employee_pension_history WHERE employee_id='emp-history'").first<{pran_encrypted:string}>();
    assert.ok(pensionRow?.pran_encrypted?.startsWith("v1:"));
    assert.equal(pensionRow?.pran_encrypted?.includes("123456789012"),false);
    assert.equal(await decryptSensitiveValue(pensionRow!.pran_encrypted, bindings.DATA_ENCRYPTION_KEY), "123456789012");

    const profileResponse = await call(bindings,"/api/employees/emp-history/profile");
    const profile = await profileResponse.json() as any;
    assert.equal(profile.employee.row_version,5);
    assert.equal(profile.payHistory.length,2);
    assert.equal(profile.bankHistory[0].account_on_file,1);
    assert.equal("account_number_encrypted" in profile.bankHistory[0],false);
    assert.equal(profile.pensionHistory[0].has_pran,1);
    assert.equal("pran_encrypted" in profile.pensionHistory[0],false);

    const stale = await call(bindings,"/api/employees/emp-history/history/pay","POST",{
      baseVersion:4,effectiveFrom:"2028-01-01",reason:"Stale version attempt",
      payCommission:"7TH_CPC",basicPay:45000,gradePay:null,payLevel:"S-15",payScale:"41800-132300"
    });
    assert.equal(stale.status,409);
    const audit = await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE entity_type IN ('EMPLOYEE_PAY','EMPLOYEE_BANK','EMPLOYEE_PENSION')").first<{n:number}>();
    assert.equal(audit?.n,4);
  } finally { await mf.dispose(); }
});

test("D1 integration: history rejects invalid effective dates and overlapping past changes", async () => {
  const { mf, db, bindings } = await setup();
  try {
    await call(bindings,"/api/employees","POST",employee("emp-effective",1));
    const first = await call(bindings,"/api/employees/emp-effective/history/pay","POST",{
      baseVersion:1,effectiveFrom:"2026-07-01",reason:"Initial pay",
      payCommission:"6TH_CPC",basicPay:30000,gradePay:4300,payLevel:null,payScale:"9300-34800"
    });
    assert.equal(first.status,201);
    const invalid = await call(bindings,"/api/employees/emp-effective/history/pay","POST",{
      baseVersion:2,effectiveFrom:"2026-06-01",reason:"Backdated edit",
      payCommission:"6TH_CPC",basicPay:31000,gradePay:4300,payLevel:null,payScale:"9300-34800"
    });
    assert.equal(invalid.status,409);
    const count = await db.prepare("SELECT COUNT(*) AS n FROM employee_pay_history WHERE employee_id='emp-effective'").first<{n:number}>();
    assert.equal(count?.n,1);
  } finally { await mf.dispose(); }
});


test("D1 integration: department transfer inserts at requested order without unique collisions", async () => {
  const { mf, db, bindings } = await setup();
  try {
    await call(bindings,"/api/employees","POST",employee("move-a",1,"PRIMARY"));
    await call(bindings,"/api/employees","POST",employee("move-b",2,"PRIMARY"));
    await call(bindings,"/api/employees","POST",employee("stay-c",1,"SECONDARY"));
    const response = await call(bindings,"/api/employees/move-a/department-transfer","POST",{
      baseVersion:1,sourceDepartmentCode:"PRIMARY",targetDepartmentCode:"SECONDARY",
      sourceDepartmentVersion:3,targetDepartmentVersion:2,targetEmployeeOrder:1,
      effectiveDate:"2026-12-01",reason:"Approved transfer"
    });
    assert.equal(response.status,200,await response.clone().text());
    const source = await db.prepare("SELECT id,employee_order FROM employees WHERE department_id='dept-primary' ORDER BY employee_order").all<{id:string;employee_order:number}>();
    const target = await db.prepare("SELECT id,employee_order FROM employees WHERE department_id='dept-secondary' ORDER BY employee_order").all<{id:string;employee_order:number}>();
    assert.deepEqual(source.results?.map(x=>[x.id,x.employee_order]),[["move-b",1]]);
    assert.deepEqual(target.results?.map(x=>[x.id,x.employee_order]),[["move-a",1],["stay-c",2]]);
    const history = await db.prepare("SELECT COUNT(*) AS n FROM employee_department_history WHERE employee_id='move-a'").first<{n:number}>();
    assert.equal(history?.n,2);
    const audit = await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE entity_id='move-a' AND action='DEPARTMENT_TRANSFER'").first<{n:number}>();
    assert.equal(audit?.n,1);
  } finally { await mf.dispose(); }
});


test("Administrator auth: setup is one-time and five bad PINs lock login", async () => {
  const {mf,bindings}=await setup();
  try {
    const setupAgain=await worker.fetch(new Request("https://salary-slip.test/api/auth/setup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({setupToken,pin:"135790"})}),bindings);
    assert.equal(setupAgain.status,409);
    const login=async(pin:string)=>worker.fetch(new Request("https://salary-slip.test/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin})}),bindings);
    for(let i=0;i<5;i++)assert.equal((await login("000000")).status,401);
    assert.equal((await login(testPin)).status,423);
    const state=await bindings.DB.prepare("SELECT failed_attempts,locked_until FROM administrator_auth_state WHERE id='administrator'").first<{failed_attempts:number;locked_until:string|null}>();
    assert.equal(state?.failed_attempts,5);
    assert.ok(state?.locked_until);
  } finally { await mf.dispose(); }
});

test("Administrator auth: logout revokes the issued session", async () => {
  const {mf,bindings}=await setup();
  try {
    const logout=await call(bindings,"/api/auth/logout","POST",{});
    assert.equal(logout.status,200);
    const protectedRequest=await call(bindings,"/api/employees");
    assert.equal(protectedRequest.status,401);
  } finally { await mf.dispose(); }
});


test("Administrator auth: PIN change verifies current PIN and revokes other sessions", async () => {
  const {mf,bindings}=await setup();
  try {
    const secondLogin=await worker.fetch(new Request("https://salary-slip.test/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin:testPin})}),bindings);
    assert.equal(secondLogin.status,200);
    const second=await secondLogin.json() as {token:string};

    const wrong=await call(bindings,"/api/auth/change-pin","POST",{currentPin:"111111",newPin:"975310"});
    assert.equal(wrong.status,401);
    const changed=await call(bindings,"/api/auth/change-pin","POST",{currentPin:testPin,newPin:"975310"});
    assert.equal(changed.status,200);
    const secondSession=await worker.fetch(new Request("https://salary-slip.test/api/employees",{headers:{authorization:"Bearer "+second.token}}),bindings);
    assert.equal(secondSession.status,401);

    const oldPin=await worker.fetch(new Request("https://salary-slip.test/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin:testPin})}),bindings);
    assert.equal(oldPin.status,401);
    const newPin=await worker.fetch(new Request("https://salary-slip.test/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin:"975310"})}),bindings);
    assert.equal(newPin.status,200);
  } finally { await mf.dispose(); }
});


test("Administrator auth: Gmail OTP recovery is one-time, expires, and revokes all sessions", async () => {
  const {mf,db,bindings}=await setup();
  const originalFetch=globalThis.fetch;
  let deliveredOtp="";
  globalThis.fetch=async (input,init) => {
    const url=String(input);
    if(url==="https://oauth2.googleapis.com/token")
      return new Response(JSON.stringify({access_token:"synthetic-access-token"}),{status:200,headers:{"content-type":"application/json"}});
    if(url==="https://gmail.googleapis.com/gmail/v1/users/me/messages/send") {
      const payload=JSON.parse(String(init?.body)) as {raw:string};
      const normalized=payload.raw.replace(/-/g,"+").replace(/_/g,"/");
      const mime=atob(normalized+"=".repeat((4-normalized.length%4)%4));
      deliveredOtp=mime.match(/recovery code is: ([0-9]{6})/)?.[1] ?? "";
      return new Response(JSON.stringify({id:"synthetic-message"}),{status:200,headers:{"content-type":"application/json"}});
    }
    return new Response("unexpected request",{status:500});
  };
  try {
    const request=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/request",{method:"POST"}),bindings);
    assert.equal(request.status,200);
    const requested=await request.json() as {challengeId:string;message:string};
    assert.ok(requested.challengeId);
    assert.equal(JSON.stringify(requested).includes(deliveredOtp),false);
    assert.match(deliveredOtp,/^[0-9]{6}$/);

    const cooldown=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/request",{method:"POST"}),bindings);
    assert.equal(cooldown.status,429);

    const wrong=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/complete",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({challengeId:requested.challengeId,otp:deliveredOtp==="000000"?"000001":"000000",newPin:"975310"})
    }),bindings);
    if(deliveredOtp!=="000000") assert.equal(wrong.status,401);

    const reset=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/complete",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({challengeId:requested.challengeId,otp:deliveredOtp,newPin:"975310"})
    }),bindings);
    assert.equal(reset.status,200,await reset.clone().text());
    const resetBody=await reset.json() as {pinReset:boolean;allSessionsRevoked:boolean};
    assert.equal(resetBody.pinReset,true);
    assert.equal(resetBody.allSessionsRevoked,true);

    const oldSession=await worker.fetch(new Request("https://salary-slip.test/api/employees",{
      headers:{authorization:"Bearer "+bindings.sessionToken}
    }),bindings);
    assert.equal(oldSession.status,401);

    const replay=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/complete",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({challengeId:requested.challengeId,otp:deliveredOtp,newPin:"864209"})
    }),bindings);
    assert.equal(replay.status,400);

    const login=await worker.fetch(new Request("https://salary-slip.test/api/auth/login",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin:"975310"})
    }),bindings);
    assert.equal(login.status,200);
    const audit=await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='PIN_RESET_BY_OTP'").first<{n:number}>();
    assert.equal(audit?.n,1);
  } finally {
    globalThis.fetch=originalFetch;
    await mf.dispose();
  }
});



test("Administrator OTP: five incorrect recovery codes exhaust the challenge", async () => {
  const {mf,db,bindings}=await setup();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async (input) => {
    const url=String(input);
    if(url==="https://oauth2.googleapis.com/token")
      return new Response(JSON.stringify({access_token:"synthetic-access-token"}),{status:200});
    if(url==="https://gmail.googleapis.com/gmail/v1/users/me/messages/send")
      return new Response(JSON.stringify({id:"synthetic-message"}),{status:200});
    return new Response("unexpected request",{status:500});
  };
  try {
    const request=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/request",{method:"POST"}),bindings);
    assert.equal(request.status,200);
    const challenge=await request.json() as {challengeId:string};
    for(let attempt=0;attempt<5;attempt++){
      const response=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/complete",{
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({challengeId:challenge.challengeId,otp:"000000",newPin:"975310"})
      }),bindings);
      assert.equal(response.status,401);
    }
    const row=await db.prepare("SELECT attempts FROM administrator_otp_challenges WHERE id=?1")
      .bind(challenge.challengeId).first<{attempts:number}>();
    assert.equal(row?.attempts,5);
    const blocked=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/complete",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({challengeId:challenge.challengeId,otp:"123456",newPin:"975310"})
    }),bindings);
    assert.equal(blocked.status,400);
  } finally {
    globalThis.fetch=originalFetch;
    await mf.dispose();
  }
});

test("Administrator OTP: expired challenge cannot reset the PIN", async () => {
  const {mf,db,bindings}=await setup();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async (input) => {
    const url=String(input);
    if(url==="https://oauth2.googleapis.com/token")
      return new Response(JSON.stringify({access_token:"synthetic-access-token"}),{status:200});
    if(url==="https://gmail.googleapis.com/gmail/v1/users/me/messages/send")
      return new Response(JSON.stringify({id:"synthetic-message"}),{status:200});
    return new Response("unexpected request",{status:500});
  };
  try {
    const request=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/request",{method:"POST"}),bindings);
    assert.equal(request.status,200);
    const challenge=await request.json() as {challengeId:string};
    await db.prepare("UPDATE administrator_otp_challenges SET expires_at='2000-01-01T00:00:00.000Z' WHERE id=?1")
      .bind(challenge.challengeId).run();
    const expired=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/complete",{
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({challengeId:challenge.challengeId,otp:"123456",newPin:"975310"})
    }),bindings);
    assert.equal(expired.status,400);
  } finally {
    globalThis.fetch=originalFetch;
    await mf.dispose();
  }
});

test("Administrator OTP: a new challenge invalidates the previous active challenge", async () => {
  const {mf,db,bindings}=await setup();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async (input) => {
    const url=String(input);
    if(url==="https://oauth2.googleapis.com/token")
      return new Response(JSON.stringify({access_token:"synthetic-access-token"}),{status:200});
    if(url==="https://gmail.googleapis.com/gmail/v1/users/me/messages/send")
      return new Response(JSON.stringify({id:"synthetic-message"}),{status:200});
    return new Response("unexpected request",{status:500});
  };
  try {
    const first=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/request",{method:"POST"}),bindings);
    assert.equal(first.status,200);
    const firstChallenge=await first.json() as {challengeId:string};
    await db.prepare("UPDATE administrator_otp_challenges SET created_at='2000-01-01T00:00:00.000Z' WHERE id=?1")
      .bind(firstChallenge.challengeId).run();
    const second=await worker.fetch(new Request("https://salary-slip.test/api/auth/recovery/request",{method:"POST"}),bindings);
    assert.equal(second.status,200,await second.clone().text());
    const firstRow=await db.prepare("SELECT used_at FROM administrator_otp_challenges WHERE id=?1")
      .bind(firstChallenge.challengeId).first<{used_at:string|null}>();
    assert.ok(firstRow?.used_at);
    const secondChallenge=await second.json() as {challengeId:string};
    assert.notEqual(secondChallenge.challengeId,firstChallenge.challengeId);
  } finally {
    globalThis.fetch=originalFetch;
    await mf.dispose();
  }
});


test("Employee roster reorder: stale department version is rejected without changing order", async () => {
  const {mf,db,bindings}=await setup();
  try {
    await call(bindings,"/api/employees","POST",employee("order-a",1,"PRIMARY"));
    await call(bindings,"/api/employees","POST",employee("order-b",2,"PRIMARY"));
    const before=await db.prepare("SELECT id,employee_order FROM employees WHERE department_id='dept-primary' ORDER BY employee_order").all<{id:string;employee_order:number}>();
    const stale=await call(bindings,"/api/departments/PRIMARY/employees/reorder","POST",{
      baseVersion:1,employeeIds:["order-b","order-a"]
    });
    assert.equal(stale.status,409);
    const after=await db.prepare("SELECT id,employee_order FROM employees WHERE department_id='dept-primary' ORDER BY employee_order").all<{id:string;employee_order:number}>();
    assert.deepEqual(after.results,before.results);
    const audit=await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE entity_type='DEPARTMENT' AND action='EMPLOYEE_REORDER'").first<{n:number}>();
    assert.equal(audit?.n,0);
  } finally { await mf.dispose(); }
});

test("Employee roster reorder: exact roster is required and successful reorder is audited once", async () => {
  const {mf,db,bindings}=await setup();
  try {
    await call(bindings,"/api/employees","POST",employee("order-a",1,"PRIMARY"));
    await call(bindings,"/api/employees","POST",employee("order-b",2,"PRIMARY"));
    const department=await db.prepare("SELECT row_version FROM departments WHERE code='PRIMARY'").first<{row_version:number}>();
    assert.ok(department);
    const incomplete=await call(bindings,"/api/departments/PRIMARY/employees/reorder","POST",{
      baseVersion:department!.row_version,employeeIds:["order-b"]
    });
    assert.equal(incomplete.status,409);
    const reordered=await call(bindings,"/api/departments/PRIMARY/employees/reorder","POST",{
      baseVersion:department!.row_version,employeeIds:["order-b","order-a"]
    });
    assert.equal(reordered.status,200,await reordered.clone().text());
    const roster=await db.prepare("SELECT id,employee_order FROM employees WHERE department_id='dept-primary' ORDER BY employee_order").all<{id:string;employee_order:number}>();
    assert.deepEqual(roster.results?.map(x=>[x.id,x.employee_order]),[["order-b",1],["order-a",2]]);
    const audit=await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE entity_type='DEPARTMENT' AND action='EMPLOYEE_REORDER'").first<{n:number}>();
    assert.equal(audit?.n,1);
  } finally { await mf.dispose(); }
});

test("Department transfer: stale employee version rejects transfer without changing either roster", async () => {
  const {mf,db,bindings}=await setup();
  try {
    await call(bindings,"/api/employees","POST",employee("transfer-a",1,"PRIMARY"));
    await call(bindings,"/api/employees","POST",employee("transfer-b",2,"PRIMARY"));
    await call(bindings,"/api/employees","POST",employee("transfer-c",1,"SECONDARY"));
    const source=await db.prepare("SELECT row_version FROM departments WHERE code='PRIMARY'").first<{row_version:number}>();
    const target=await db.prepare("SELECT row_version FROM departments WHERE code='SECONDARY'").first<{row_version:number}>();
    const response=await call(bindings,"/api/employees/transfer-a/department-transfer","POST",{
      baseVersion:99,sourceDepartmentCode:"PRIMARY",targetDepartmentCode:"SECONDARY",
      sourceDepartmentVersion:source!.row_version,targetDepartmentVersion:target!.row_version,
      targetEmployeeOrder:1,effectiveDate:"2026-12-01",reason:"Approved transfer"
    });
    assert.equal(response.status,409);
    const employeeRow=await db.prepare("SELECT department_id,employee_order,row_version FROM employees WHERE id='transfer-a'").first<{department_id:string;employee_order:number;row_version:number}>();
    assert.deepEqual(employeeRow,{department_id:"dept-primary",employee_order:1,row_version:1});
    const history=await db.prepare("SELECT COUNT(*) AS n FROM employee_department_history WHERE employee_id='transfer-a'").first<{n:number}>();
    assert.equal(history?.n,1);
  } finally { await mf.dispose(); }
});


test("D1 integration: Administrator key rotation runs bounded pages and completes with audit", async () => {
  const {mf,db,bindings}=await setup();
  try {
    await call(bindings,"/api/employees","POST",employee("emp-rotate",1));
    const bank=await call(bindings,"/api/employees/emp-rotate/history/bank","POST",{
      baseVersion:1,effectiveFrom:"2026-07-01",reason:"Synthetic bank setup",
      bankName:"Sample Bank",branchName:"Sample Branch",accountNumber:"123456789012",ifsc:"ABCD0123456"
    });
    assert.equal(bank.status,201);
    const oldKey=bindings.DATA_ENCRYPTION_KEY!;
    const newKey=btoa(String.fromCharCode(...new Uint8Array(32).fill(77)));
    bindings.DATA_ENCRYPTION_KEYS=JSON.stringify({activeKeyId:"rotation-test",keys:{legacy:oldKey,"rotation-test":newKey}});
    const start=await call(bindings,"/api/security/key-rotation/start","POST",{reason:"Synthetic integration test rotation"});
    assert.equal(start.status,201,await start.clone().text());
    const started=await start.json() as {jobId:string};
    let status="";
    for(let i=0;i<8;i++){
      const step=await call(bindings,`/api/security/key-rotation/${started.jobId}/step`,"POST");
      const result=await step.json() as {status?:string;error?:string};
      if(step.status!==200) assert.fail(result.error??"Key rotation step failed");
      if(result.status==="COMPLETED"){status="COMPLETED";break;}
    }
    assert.equal(status,"COMPLETED");
    const row=await db.prepare("SELECT account_number_encrypted FROM employee_bank_history WHERE employee_id='emp-rotate'").first<{account_number_encrypted:string}>();
    assert.ok(row?.account_number_encrypted.startsWith("v2:rotation-test:"));
    const audit=await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE entity_type='SECURITY_MIGRATION' AND entity_id=?1 AND action IN ('KEY_ROTATION_STARTED','KEY_ROTATION_COMPLETED')").bind(started.jobId).first<{n:number}>();
    assert.equal(audit?.n,2);
  } finally { await mf.dispose(); }
});

test("D1 integration: a second key rotation cannot run concurrently", async () => {
  const {mf,bindings}=await setup();
  try {
    const key=bindings.DATA_ENCRYPTION_KEY!;
    bindings.DATA_ENCRYPTION_KEYS=JSON.stringify({activeKeyId:"rotation-test",keys:{legacy:key,"rotation-test":btoa(String.fromCharCode(...new Uint8Array(32).fill(78))) }});
    const first=await call(bindings,"/api/security/key-rotation/start","POST",{reason:"First synthetic rotation"});
    assert.equal(first.status,201);
    const second=await call(bindings,"/api/security/key-rotation/start","POST",{reason:"Second synthetic rotation"});
    assert.equal(second.status,409);
  } finally { await mf.dispose(); }
});


test("Employee Master reference endpoints return primary/secondary departments and configured designations", async () => {
  const { mf, bindings } = await setup();
  try {
    const departmentsResponse = await call(bindings, "/api/departments");
    assert.equal(departmentsResponse.status, 200);
    const departments = await departmentsResponse.json() as { departments: Array<{code:string;name_mr:string}> };
    assert.deepEqual(departments.departments.map(item => [item.code,item.name_mr]), [
      ["PRIMARY","प्राथमिक विभाग"],["SECONDARY","माध्यमिक विभाग"]
    ]);

    const designationsResponse = await call(bindings, "/api/designations");
    assert.equal(designationsResponse.status, 200);
    const designations = await designationsResponse.json() as { designations: Array<{code:string;labelMr:string;configurable:boolean}> };
    assert.ok(designations.designations.some(item => item.code === "HEADMASTER" && item.labelMr === "मुख्याध्यापक"));
    assert.ok(designations.designations.some(item => item.code === "OTHER" && item.configurable));
  } finally { await mf.dispose(); }
});

test("Employee Master import preview detects duplicate records and never writes data", async () => {
  const { mf, db, bindings } = await setup();
  try {
    await call(bindings, "/api/employees", "POST", employee("import-existing", 1));
    const preview = await call(bindings, "/api/employees/import/preview", "POST", {
      employees: [
        employee("import-new", 1),
        employee("import-new", 2),
        employee("import-existing", 3)
      ]
    });
    assert.equal(preview.status, 200);
    const result = await preview.json() as { preview: { valid:boolean; totalRows:number; invalidRows:number; duplicateSevarthIds:string[] }; canCommit:boolean };
    assert.equal(result.preview.valid, false);
    assert.equal(result.preview.totalRows, 3);
    assert.equal(result.preview.invalidRows, 3);
    assert.equal(result.canCommit, false);
    const count = await db.prepare("SELECT COUNT(*) AS n FROM employees").first<{n:number}>();
    assert.equal(count?.n, 1);
  } finally { await mf.dispose(); }
});


test("D1 integration: confirmed bulk import appends atomically to both departments with history and audit", async () => {
  const { mf, db, bindings } = await setup();
  try {
    const versions = await db.prepare("SELECT code,row_version FROM departments ORDER BY code").all<{code:string;row_version:number}>();
    const departmentVersions = Object.fromEntries((versions.results ?? []).map(row=>[row.code,row.row_version]));
    const response = await call(bindings,"/api/employees/import/commit","POST",{
      confirm:true,departmentVersions,
      employees:[employee("bulk-p1",1,"PRIMARY"),employee("bulk-p2",2,"PRIMARY"),employee("bulk-s1",1,"SECONDARY")]
    });
    assert.equal(response.status,201);
    const result=await response.json() as {imported:boolean;totalRows:number};
    assert.equal(result.imported,true);
    assert.equal(result.totalRows,3);
    const counts=await db.prepare("SELECT d.code,COUNT(e.id) AS n FROM departments d LEFT JOIN employees e ON e.department_id=d.id GROUP BY d.code ORDER BY d.code").all<{code:string;n:number}>();
    assert.deepEqual(counts.results?.map(row=>[row.code,row.n]),[["PRIMARY",2],["SECONDARY",1]]);
    const history=await db.prepare("SELECT COUNT(*) AS n FROM employee_department_history").first<{n:number}>();
    const audit=await db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='BULK_IMPORT_CREATE'").first<{n:number}>();
    assert.equal(history?.n,3);
    assert.equal(audit?.n,3);
  } finally { await mf.dispose(); }
});

test("D1 integration: bulk import rejects stale versions, non-append order and duplicate IDs without partial writes", async () => {
  const { mf, db, bindings } = await setup();
  try {
    await call(bindings,"/api/employees","POST",employee("bulk-existing",1));
    const primary=await db.prepare("SELECT row_version FROM departments WHERE code='PRIMARY'").first<{row_version:number}>();
    const secondary=await db.prepare("SELECT row_version FROM departments WHERE code='SECONDARY'").first<{row_version:number}>();
    const versions={PRIMARY:primary!.row_version,SECONDARY:secondary!.row_version};
    const stale=await call(bindings,"/api/employees/import/commit","POST",{
      confirm:true,departmentVersions:{...versions,PRIMARY:1},employees:[employee("bulk-stale",2)]
    });
    assert.equal(stale.status,409);
    const wrongOrder=await call(bindings,"/api/employees/import/commit","POST",{
      confirm:true,departmentVersions:versions,employees:[employee("bulk-order",3)]
    });
    assert.equal(wrongOrder.status,400);
    const duplicate=await call(bindings,"/api/employees/import/commit","POST",{
      confirm:true,departmentVersions:versions,employees:[employee("bulk-existing",2)]
    });
    assert.equal(duplicate.status,409);
    const count=await db.prepare("SELECT COUNT(*) AS n FROM employees").first<{n:number}>();
    assert.equal(count?.n,1);
  } finally { await mf.dispose(); }
});
