import { test } from "node:test";
import assert from "node:assert/strict";
import { encryptSensitiveValue, encryptSensitiveValueWithKeyring } from "./crypto.js";
import { runReEncryptionStep, type ReEncryptionCheckpoint, type ReEncryptionStore } from "./re-encryption-runner.js";

const key = (n: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(n)));

class MemoryStore implements ReEncryptionStore {
  rows = new Map<string, string>();
  checkpoint: ReEncryptionCheckpoint | null = null;
  conflictId: string | null = null;
  async readPage(_table: string, _column: string, afterId: string | null, limit: number) {
    return [...this.rows.entries()].filter(([id]) => afterId === null || id > afterId)
      .sort(([a],[b])=>a.localeCompare(b)).slice(0,limit).map(([id,encryptedValue])=>({id,encryptedValue}));
  }
  async compareAndSwap(_table: string, _column: string, id: string, oldValue: string, newValue: string) {
    if (id === this.conflictId) return false;
    if (this.rows.get(id) !== oldValue) return false;
    this.rows.set(id,newValue);
    return true;
  }
  async saveCheckpoint(next: ReEncryptionCheckpoint) { this.checkpoint = { ...next }; }
}

const initial = (): ReEncryptionCheckpoint => ({tableIndex:0,lastRecordId:null,scannedCount:0,migratedCount:0});

test("checkpoint runner migrates a page and safely replays after checkpoint interruption", async () => {
  const oldKey=key(41),newKey=key(42),ring=JSON.stringify({activeKeyId:"new",keys:{old:oldKey,new:newKey}});
  const store=new MemoryStore();
  store.rows.set("bank-1",await encryptSensitiveValue("SYNTHETIC-111",oldKey));
  store.rows.set("bank-2",await encryptSensitiveValue("SYNTHETIC-222",oldKey));
  const first=await runReEncryptionStep(store,initial(),ring,oldKey);
  assert.equal(first.status,"PROGRESSED");
  if(first.status!=="PROGRESSED") return;
  assert.equal(first.pageScanned,2);
  assert.equal(first.pageMigrated,2);
  // Simulate a crash before the caller persisted its local checkpoint.
  const replay=await runReEncryptionStep(store,initial(),ring,oldKey);
  assert.equal(replay.status,"PROGRESSED");
  if(replay.status==="PROGRESSED") assert.equal(replay.pageMigrated,0);
});

test("checkpoint runner fails closed before writes when any source envelope is corrupt", async () => {
  const oldKey=key(43),newKey=key(44),ring=JSON.stringify({activeKeyId:"new",keys:{old:oldKey,new:newKey}});
  const store=new MemoryStore();
  const valid=await encryptSensitiveValue("SYNTHETIC-333",oldKey);
  store.rows.set("a-valid",valid);
  store.rows.set("b-corrupt","v1:broken:broken");
  await assert.rejects(()=>runReEncryptionStep(store,initial(),ring,oldKey));
  assert.equal(store.rows.get("a-valid"),valid);
  assert.equal(store.checkpoint,null);
});

test("checkpoint runner does not advance cursor on compare-and-swap conflict", async () => {
  const oldKey=key(45),newKey=key(46),ring=JSON.stringify({activeKeyId:"new",keys:{old:oldKey,new:newKey}});
  const store=new MemoryStore();
  store.rows.set("a",await encryptSensitiveValue("SYNTHETIC-444",oldKey));
  store.rows.set("b",await encryptSensitiveValue("SYNTHETIC-555",oldKey));
  store.conflictId="b";
  const result=await runReEncryptionStep(store,initial(),ring,oldKey);
  assert.equal(result.status,"CONFLICT");
  assert.equal(store.checkpoint,null);
  // Retry after conflict resolution skips already migrated row a and processes b.
  store.conflictId=null;
  const retry=await runReEncryptionStep(store,initial(),ring,oldKey);
  assert.equal(retry.status,"PROGRESSED");
  if(retry.status==="PROGRESSED") assert.equal(retry.pageMigrated,1);
});

test("checkpoint runner advances through empty tables and completes", async () => {
  const ring=JSON.stringify({activeKeyId:"new",keys:{new:key(47)}});
  const store=new MemoryStore();
  let checkpoint=initial();
  for(let i=0;i<4;i++){
    const result=await runReEncryptionStep(store,checkpoint,ring);
    assert.ok(result.status==="EMPTY_PAGE" || result.status==="COMPLETED");
    checkpoint=result.checkpoint;
  }
  assert.equal(checkpoint.tableIndex,4);
});
