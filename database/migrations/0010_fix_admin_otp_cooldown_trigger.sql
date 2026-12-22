-- Migration 0010: compare timestamps numerically to avoid ISO/SQLite separator ordering errors.
DROP TRIGGER IF EXISTS trg_admin_otp_cooldown;
CREATE TRIGGER trg_admin_otp_cooldown
BEFORE INSERT ON administrator_otp_challenges
WHEN EXISTS (
  SELECT 1 FROM administrator_otp_challenges
  WHERE julianday(created_at) > julianday(NEW.created_at) - (60.0 / 86400.0)
)
BEGIN
  SELECT RAISE(ABORT, 'Administrator OTP cooldown active');
END;
