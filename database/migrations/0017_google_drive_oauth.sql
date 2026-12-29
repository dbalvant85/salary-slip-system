CREATE TABLE IF NOT EXISTS google_drive_oauth_states (
  state_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS google_drive_credentials (
  id TEXT PRIMARY KEY CHECK (id='administrator'),
  encrypted_refresh_token TEXT NOT NULL,
  account_email TEXT,
  account_name TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
