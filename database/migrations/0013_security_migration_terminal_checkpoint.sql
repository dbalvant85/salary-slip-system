-- Migration 0013: allow the terminal checkpoint after the fourth encrypted column.
ALTER TABLE security_migration_jobs RENAME TO security_migration_jobs_old;
CREATE TABLE security_migration_jobs (
 id TEXT PRIMARY KEY,
 job_type TEXT NOT NULL CHECK (job_type IN ('ENCRYPTION_KEY_ROTATION')),
 status TEXT NOT NULL CHECK (status IN ('RUNNING','PAUSED','COMPLETED','FAILED')),
 active_key_id TEXT NOT NULL,
 table_index INTEGER NOT NULL DEFAULT 0 CHECK (table_index BETWEEN 0 AND 4),
 last_record_id TEXT,
 scanned_count INTEGER NOT NULL DEFAULT 0 CHECK (scanned_count >= 0),
 migrated_count INTEGER NOT NULL DEFAULT 0 CHECK (migrated_count >= 0),
 conflict_count INTEGER NOT NULL DEFAULT 0 CHECK (conflict_count >= 0),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, completed_at TEXT,
 started_by TEXT NOT NULL, reason TEXT NOT NULL, lease_token TEXT,
 lease_expires_at TEXT, row_version INTEGER NOT NULL DEFAULT 1
);
INSERT INTO security_migration_jobs
 (id,job_type,status,active_key_id,table_index,last_record_id,scanned_count,migrated_count,conflict_count,
  created_at,updated_at,completed_at,started_by,reason,lease_token,lease_expires_at,row_version)
SELECT id,job_type,status,active_key_id,table_index,last_record_id,scanned_count,migrated_count,conflict_count,
 created_at,updated_at,completed_at,started_by,reason,lease_token,lease_expires_at,row_version
FROM security_migration_jobs_old;
DROP TABLE security_migration_jobs_old;
CREATE INDEX IF NOT EXISTS idx_security_migration_status ON security_migration_jobs(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_security_migration_lease ON security_migration_jobs(status, lease_expires_at);
