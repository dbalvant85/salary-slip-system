import { ENCRYPTED_COLUMNS, type ReEncryptionCheckpoint, type ReEncryptionStore } from "./re-encryption-runner.js";

const ALLOWED = new Set(ENCRYPTED_COLUMNS.map((item) => item.table + "." + item.column));

export class D1ReEncryptionStore implements ReEncryptionStore {
  constructor(
    private readonly db: D1Database,
    private readonly jobId: string,
    private readonly leaseToken: string
  ) {}

  async readPage(table: string, column: string, afterId: string | null, limit: number) {
    if (!ALLOWED.has(table + "." + column) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new Error("Unsupported re-encryption query.");
    }
    const rows = await this.db.prepare(
      `SELECT id, ${column} AS encryptedValue FROM ${table}
       WHERE ${column} IS NOT NULL AND (?1 IS NULL OR id > ?1)
       ORDER BY id LIMIT ?2`
    ).bind(afterId, limit).all<{id:string;encryptedValue:string}>();
    return rows.results ?? [];
  }

  async compareAndSwap(table: string, column: string, id: string, oldValue: string, newValue: string) {
    if (!ALLOWED.has(table + "." + column)) throw new Error("Unsupported re-encryption target.");
    const result = await this.db.prepare(
      `UPDATE ${table} SET ${column}=?1 WHERE id=?2 AND ${column}=?3
       AND EXISTS (SELECT 1 FROM security_migration_jobs
         WHERE id=?4 AND status='RUNNING' AND lease_token=?5
           AND lease_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now'))`
    ).bind(newValue,id,oldValue,this.jobId,this.leaseToken).run();
    return (result.meta.changes ?? 0) === 1;
  }

  async saveCheckpoint(next: ReEncryptionCheckpoint) {
    const result = await this.db.prepare(
      `UPDATE security_migration_jobs SET table_index=?1,last_record_id=?2,
         scanned_count=?3,migrated_count=?4,row_version=row_version+1,
         updated_at=?5
       WHERE id=?6 AND status='RUNNING' AND lease_token=?7
         AND lease_expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')`
    ).bind(next.tableIndex,next.lastRecordId,next.scannedCount,next.migratedCount,
      new Date().toISOString(),this.jobId,this.leaseToken).run();
    if ((result.meta.changes ?? 0) !== 1) throw new Error("Migration lease expired or checkpoint changed.");
  }
}
