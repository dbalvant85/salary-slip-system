import { test } from "node:test";
import assert from "node:assert/strict";
import { createBackupManifest, verifyBackupManifest } from "./backup-integrity.js";

test("Backup integrity: valid manifest verifies byte length and SHA-256", async () => {
  const bytes=new TextEncoder().encode("synthetic sqlite backup payload");
  const manifest=await createBackupManifest(bytes,{
    backupId:"backup-test-0001",createdAt:"2026-12-22T10:00:00.000Z",databaseName:"salary-slip-test"
  });
  assert.equal(manifest.byteLength,bytes.length);
  assert.equal(manifest.sha256.length,64);
  assert.deepEqual(await verifyBackupManifest(bytes,manifest),{
    valid:true,reason:"Backup checksum and byte length verified."
  });
});

test("Backup integrity: changed, truncated and malformed backups fail verification", async () => {
  const bytes=new TextEncoder().encode("synthetic sqlite backup payload");
  const manifest=await createBackupManifest(bytes,{
    backupId:"backup-test-0002",createdAt:"2026-12-22T10:00:00.000Z",databaseName:"salary-slip-test"
  });
  const changed=new TextEncoder().encode("synthetic sqlite backup payloae");
  assert.equal((await verifyBackupManifest(changed,manifest)).valid,false);
  assert.equal((await verifyBackupManifest(bytes.slice(0,-1),manifest)).valid,false);
  assert.equal((await verifyBackupManifest(bytes,{...manifest,sha256:"bad"})).valid,false);
});

test("Backup integrity: invalid metadata and empty backups are rejected", async () => {
  await assert.rejects(()=>createBackupManifest(new Uint8Array(),{
    backupId:"backup-test-0003",createdAt:"2026-12-22T10:00:00.000Z",databaseName:"salary-slip-test"
  }));
  await assert.rejects(()=>createBackupManifest(new Uint8Array([1]),{
    backupId:"bad",createdAt:"not-a-date",databaseName:"salary-slip-test"
  }));
});
