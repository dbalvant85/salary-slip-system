import { verifyBackupManifest, type BackupManifest } from "./backup-integrity.js";

export type RestoreVerificationExpectation = {
  schemaVersion: number;
  requiredTables: readonly string[];
  expectedRowCounts?: Readonly<Record<string, number>>;
};

export type IsolatedRestoreHandle = {
  integrityCheck(): Promise<string>;
  foreignKeyCheck(): Promise<readonly string[]>;
  getSchemaVersion(): Promise<number>;
  hasTable(name: string): Promise<boolean>;
  getRowCount(table: string): Promise<number>;
  closeAndDelete(): Promise<void>;
};

export type IsolatedRestoreAdapter = {
  /**
   * Must create a new isolated database from these bytes. It must never point
   * at, attach to, or mutate the production D1 database.
   */
  restoreToIsolatedDatabase(bytes: Uint8Array): Promise<IsolatedRestoreHandle>;
};

export type RestoreVerificationResult = {
  valid: boolean;
  stage: "manifest" | "restore" | "integrity" | "foreign_keys" | "schema" | "row_counts" | "complete";
  reason: string;
  checkedTables: number;
};

/**
 * Verifies the artifact and a real isolated restore. This function does not
 * promote or write to production. The adapter is responsible for implementing
 * a genuinely isolated SQLite/D1-compatible restore environment.
 */
export async function verifyBackupRestore(
  bytes: Uint8Array,
  manifest: BackupManifest,
  expectation: RestoreVerificationExpectation,
  adapter: IsolatedRestoreAdapter
): Promise<RestoreVerificationResult> {
  const manifestResult = await verifyBackupManifest(bytes, manifest);
  if (!manifestResult.valid) {
    return { valid: false, stage: "manifest", reason: manifestResult.reason, checkedTables: 0 };
  }

  let restored: IsolatedRestoreHandle;
  try {
    restored = await adapter.restoreToIsolatedDatabase(bytes);
  } catch {
    return { valid: false, stage: "restore", reason: "Backup could not be restored in an isolated database.", checkedTables: 0 };
  }

  let stage: RestoreVerificationResult["stage"] = "integrity";
  let checkedTables = 0;
  try {
    const integrity = await restored.integrityCheck();
    if (integrity.trim().toLowerCase() !== "ok") {
      return { valid: false, stage, reason: "SQLite integrity_check did not return ok.", checkedTables };
    }

    stage = "foreign_keys";
    const foreignKeyErrors = await restored.foreignKeyCheck();
    if (foreignKeyErrors.length) {
      return { valid: false, stage, reason: "Foreign-key check found violations.", checkedTables };
    }

    stage = "schema";
    const schemaVersion = await restored.getSchemaVersion();
    if (schemaVersion !== expectation.schemaVersion) {
      return { valid: false, stage, reason: "Restored schema version does not match the expected version.", checkedTables };
    }

    stage = "row_counts";
    for (const table of expectation.requiredTables) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table) || !(await restored.hasTable(table))) {
        return { valid: false, stage, reason: "A required table is missing or has an invalid identifier.", checkedTables };
      }
      checkedTables++;
      const expectedCount = expectation.expectedRowCounts?.[table];
      if (expectedCount !== undefined) {
        if (!Number.isSafeInteger(expectedCount) || expectedCount < 0 ||
            (await restored.getRowCount(table)) !== expectedCount) {
          return { valid: false, stage, reason: "A representative table row count does not match the expected value.", checkedTables };
        }
      }
    }

    return { valid: true, stage: "complete", reason: "Checksum, isolated restore, SQLite integrity, foreign keys, schema version and required table checks passed.", checkedTables };
  } catch {
    return { valid: false, stage, reason: "Restore verification failed closed due to a database check error.", checkedTables };
  } finally {
    await restored.closeAndDelete();
  }
}
