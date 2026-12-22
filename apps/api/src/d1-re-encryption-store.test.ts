import { test } from "node:test";
import assert from "node:assert/strict";
import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { D1ReEncryptionStore } from "./d1-re-encryption-store.js";

test("D1 re-encryption adapter enforces allowlisted columns, compare-and-swap and lease", async () => {
  const mf=new Miniflare({modules:true,script:"export default { fetch(){return new Response('ok')} }",d1Databases:["DB"]});
  try {
    const db=await mf.getD1Database("DB");
    await db.exec("CREATE TABLE employee_bank_history (id TEXT PRIMARY KEY, account_number_encrypted TEXT); CREATE TABLE security_migration_jobs (id TEXT PRIMARY KEY,status TEXT,lease_token TEXT,lease_expires_at TEXT,table_index INTEGER,last_record_id TEXT,scanned_count INTEGER,migrated_count INTEGER,row_version INTEGER,updated_at TEXT);");
    await db.prepare("INSERT INTO employee_bank_history VALUES ('a','old')").run();
    await db.prepare("INSERT INTO security_migration_jobs VALUES ('job','RUNNING','lease','2999-01-01T00:00:00.000Z',0,NULL,0,0,1,'2026-12-22T00:00:00.000Z')").run();
    const store=new D1ReEncryptionStore(db,"job","lease");
    assert.deepEqual(await store.readPage("employee_bank_history","account_number_encrypted",null,100),[{id:"a",encryptedValue:"old"}]);
    assert.equal(await store.compareAndSwap("employee_bank_history","account_number_encrypted","a","old","new"),true);
    assert.equal(await store.compareAndSwap("employee_bank_history","account_number_encrypted","a","old","again"),false);
    await store.saveCheckpoint({tableIndex:0,lastRecordId:"a",scannedCount:1,migratedCount:1});
    await assert.rejects(()=>store.readPage("employee_bank_history","not_a_column",null,10));
    await assert.rejects(()=>store.readPage("employee_bank_history","account_number_encrypted",null,101));
  } finally { await mf.dispose(); }
});
