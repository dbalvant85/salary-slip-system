import { prepareReEncryptionBatch, type ReEncryptionRecord } from "./crypto.js";

export const RE_ENCRYPTION_BATCH_LIMIT = 100;

export const ENCRYPTED_COLUMNS = [
  { table: "employee_bank_history", column: "account_number_encrypted" },
  { table: "employee_pension_history", column: "gpf_account_encrypted" },
  { table: "employee_pension_history", column: "dcps_account_encrypted" },
  { table: "employee_pension_history", column: "pran_encrypted" }
] as const;

export type ReEncryptionCheckpoint = {
  tableIndex: number;
  lastRecordId: string | null;
  scannedCount: number;
  migratedCount: number;
};

export interface ReEncryptionStore {
  readPage(table: string, column: string, afterId: string | null, limit: number):
    Promise<ReEncryptionRecord[]>;
  compareAndSwap(table: string, column: string, id: string, oldValue: string, newValue: string):
    Promise<boolean>;
  saveCheckpoint(next: ReEncryptionCheckpoint): Promise<void>;
}

export type ReEncryptionStepResult =
  | { status: "PROGRESSED"; checkpoint: ReEncryptionCheckpoint; pageScanned: number; pageMigrated: number }
  | { status: "COMPLETED"; checkpoint: ReEncryptionCheckpoint }
  | { status: "CONFLICT"; checkpoint: ReEncryptionCheckpoint; recordId: string }
  | { status: "EMPTY_PAGE"; checkpoint: ReEncryptionCheckpoint };

export async function runReEncryptionStep(
  store: ReEncryptionStore,
  checkpoint: ReEncryptionCheckpoint,
  keyringJson: string,
  legacyKey?: string
): Promise<ReEncryptionStepResult> {
  if (!Number.isSafeInteger(checkpoint.tableIndex) || checkpoint.tableIndex < 0 ||
      checkpoint.tableIndex > ENCRYPTED_COLUMNS.length ||
      !Number.isSafeInteger(checkpoint.scannedCount) || checkpoint.scannedCount < 0 ||
      !Number.isSafeInteger(checkpoint.migratedCount) || checkpoint.migratedCount < 0) {
    throw new Error("Re-encryption checkpoint is invalid.");
  }
  if (checkpoint.tableIndex === ENCRYPTED_COLUMNS.length) {
    return { status: "COMPLETED", checkpoint };
  }

  const target = ENCRYPTED_COLUMNS[checkpoint.tableIndex];
  const records = await store.readPage(target.table, target.column, checkpoint.lastRecordId, RE_ENCRYPTION_BATCH_LIMIT);
  if (records.length > RE_ENCRYPTION_BATCH_LIMIT) throw new Error("Store returned more than 100 records.");
  if (!records.length) {
    const next = { ...checkpoint, tableIndex: checkpoint.tableIndex + 1, lastRecordId: null };
    await store.saveCheckpoint(next);
    return next.tableIndex === ENCRYPTED_COLUMNS.length
      ? { status: "COMPLETED", checkpoint: next }
      : { status: "EMPTY_PAGE", checkpoint: next };
  }

  // Prepare and authenticate every replacement before writing any row in this page.
  const prepared = await prepareReEncryptionBatch(records, keyringJson, legacyKey);
  const replacements = new Map(prepared.updates.map((item) => [item.id, item.encryptedValue]));
  let migrated = 0;
  for (const record of records) {
    const replacement = replacements.get(record.id);
    if (!replacement) continue;
    const updated = await store.compareAndSwap(target.table, target.column, record.id, record.encryptedValue, replacement);
    if (!updated) {
      // Do not advance the cursor. A retry rereads this page and safely skips rows
      // already on the active key, while rechecking the concurrently changed row.
      const conflicted = { ...checkpoint };
      return { status: "CONFLICT", checkpoint: conflicted, recordId: record.id };
    }
    migrated++;
  }

  const next: ReEncryptionCheckpoint = {
    tableIndex: checkpoint.tableIndex,
    lastRecordId: records[records.length - 1].id,
    scannedCount: checkpoint.scannedCount + records.length,
    migratedCount: checkpoint.migratedCount + migrated
  };
  // If the process crashes before this write, replay is safe: active-key rows are skipped.
  await store.saveCheckpoint(next);
  return { status: "PROGRESSED", checkpoint: next, pageScanned: records.length, pageMigrated: migrated };
}
