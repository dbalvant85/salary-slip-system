-- Migration 0011: resumable, audited security data migration checkpoints.
CREATE TABLE IF NOT EXISTS security_migration_jobs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL CHECK (job_type IN ('ENCRYPTION_KEY_ROTATION')),
  status TEXT NOT NULL CHECK (status IN ('RUNNING','PAUSED','COMPLETED','FAILED')),
  active_key_id TEXT NOT NULL,
  table_index INTEGER NOT NULL DEFAULT 0 CHECK (table_index BETWEEN 0 AND 3),
  last_record_id TEXT,
  scanned_count INTEGER NOT NULL DEFAULT 0 CHECK (scanned_count >= 0),
  migrated_count INTEGER NOT NULL DEFAULT 0 CHECK (migrated_count >= 0),
  conflict_count INTEGER NOT NULL DEFAULT 0 CHECK (conflict_count >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  started_by TEXT NOT NULL,
  reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_security_migration_status
  ON security_migration_jobs(status, updated_at);
