-- Migration 0014: enforce one active security migration even under concurrent starts.
CREATE UNIQUE INDEX IF NOT EXISTS idx_security_migration_single_running
  ON security_migration_jobs((1))
  WHERE status='RUNNING';
