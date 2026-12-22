-- Migration 0007: single-Administrator PIN authentication and revocable sessions.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS administrator_credentials (
  id TEXT PRIMARY KEY CHECK (id='administrator'),
  pin_salt TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  hash_iterations INTEGER NOT NULL CHECK (hash_iterations >= 100000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS administrator_auth_state (
  id TEXT PRIMARY KEY CHECK (id='administrator'),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS administrator_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_used_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON administrator_sessions(expires_at);
