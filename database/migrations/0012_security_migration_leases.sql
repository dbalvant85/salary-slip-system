-- Migration 0012: lease and optimistic version fields for exclusive migration workers.
ALTER TABLE security_migration_jobs ADD COLUMN lease_token TEXT;
ALTER TABLE security_migration_jobs ADD COLUMN lease_expires_at TEXT;
ALTER TABLE security_migration_jobs ADD COLUMN row_version INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_security_migration_lease
  ON security_migration_jobs(status, lease_expires_at);
