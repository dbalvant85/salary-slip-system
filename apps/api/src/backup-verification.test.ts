import { test } from "node:test";
import assert from "node:assert/strict";
import { createBackupManifest } from "./backup-integrity.js";
import { verifyBackupRestore, type IsolatedRestoreAdapter, type IsolatedRestoreHandle } from "./backup-verification.js";

function adapter(overrides: Partial<IsolatedRestoreHandle> = {}, restoreFails = false): IsolatedRestoreAdapter & { cleaned: () => boolean } {
  let cleaned = false;
  return {
    cleaned: () => cleaned,
    async restoreToIsolatedDatabase() {
      if (restoreFails) throw new Error("restore failed");
      return {
        async integrityCheck() { return "ok"; },
        async foreignKeyCheck() { return []; },
        async getSchemaVersion() { return 14; },
        async hasTable() { return true; },
        async getRowCount() { return 3; },
        async closeAndDelete() { cleaned = true; },
        ...overrides
      };
    }
  };
}

test("restore verification requires checksum and isolated database checks", async () => {
  const bytes = new TextEncoder().encode("synthetic backup bytes");
  const manifest = await createBackupManifest(bytes, {
    backupId: "backup-test-0101", createdAt: "2026-12-22T10:00:00.000Z", databaseName: "salary-slip-test"
  });
  const isolated = adapter();
  const result = await verifyBackupRestore(bytes, manifest, {
    schemaVersion: 14, requiredTables: ["employees", "salary_bill_runs"], expectedRowCounts: { employees: 3 }
  }, isolated);
  assert.equal(result.valid, true);
  assert.equal(result.checkedTables, 2);
  assert.equal(isolated.cleaned(), true);
});

test("restore verification rejects integrity, foreign-key and schema failures", async () => {
  const bytes = new TextEncoder().encode("synthetic backup bytes");
  const manifest = await createBackupManifest(bytes, {
    backupId: "backup-test-0102", createdAt: "2026-12-22T10:00:00.000Z", databaseName: "salary-slip-test"
  });
  const badIntegrity = adapter({ async integrityCheck() { return "corrupt"; } });
  assert.equal((await verifyBackupRestore(bytes, manifest, { schemaVersion: 14, requiredTables: [] }, badIntegrity)).stage, "integrity");
  assert.equal(badIntegrity.cleaned(), true);
  const badForeignKeys = adapter({ async foreignKeyCheck() { return ["violation"]; } });
  assert.equal((await verifyBackupRestore(bytes, manifest, { schemaVersion: 14, requiredTables: [] }, badForeignKeys)).stage, "foreign_keys");
  const badSchema = adapter({ async getSchemaVersion() { return 13; } });
  assert.equal((await verifyBackupRestore(bytes, manifest, { schemaVersion: 14, requiredTables: [] }, badSchema)).stage, "schema");
});

test("restore verification fails closed on missing tables, row count mismatch and restore errors", async () => {
  const bytes = new TextEncoder().encode("synthetic backup bytes");
  const manifest = await createBackupManifest(bytes, {
    backupId: "backup-test-0103", createdAt: "2026-12-22T10:00:00.000Z", databaseName: "salary-slip-test"
  });
  const missing = adapter({ async hasTable() { return false; } });
  assert.equal((await verifyBackupRestore(bytes, manifest, { schemaVersion: 14, requiredTables: ["employees"] }, missing)).valid, false);
  const mismatch = adapter({ async getRowCount() { return 2; } });
  assert.equal((await verifyBackupRestore(bytes, manifest, { schemaVersion: 14, requiredTables: ["employees"], expectedRowCounts: { employees: 3 } }, mismatch)).valid, false);
  const failed = adapter({}, true);
  assert.equal((await verifyBackupRestore(bytes, manifest, { schemaVersion: 14, requiredTables: [] }, failed)).stage, "restore");
});
