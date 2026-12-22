-- Migration 0008: one-time Administrator Gmail OTP recovery challenges.
CREATE TABLE IF NOT EXISTS administrator_otp_challenges (
  id TEXT PRIMARY KEY,
  otp_hmac TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  used_at TEXT,
  delivery_status TEXT NOT NULL CHECK (delivery_status IN ('PENDING','SENT','FAILED'))
);
CREATE INDEX IF NOT EXISTS idx_admin_otp_created ON administrator_otp_challenges(created_at);
CREATE INDEX IF NOT EXISTS idx_admin_otp_expiry ON administrator_otp_challenges(expires_at);
