-- Migration 0009: enforce recovery OTP cooldown and single-active-challenge at the database boundary.
CREATE TRIGGER IF NOT EXISTS trg_admin_otp_cooldown
BEFORE INSERT ON administrator_otp_challenges
WHEN EXISTS (
  SELECT 1 FROM administrator_otp_challenges
  WHERE created_at > datetime(NEW.created_at, '-60 seconds')
)
BEGIN
  SELECT RAISE(ABORT, 'Administrator OTP cooldown active');
END;

CREATE TRIGGER IF NOT EXISTS trg_admin_otp_single_active
AFTER INSERT ON administrator_otp_challenges
BEGIN
  UPDATE administrator_otp_challenges
  SET used_at = NEW.created_at
  WHERE id <> NEW.id
    AND used_at IS NULL
    AND delivery_status = 'SENT'
    AND expires_at > NEW.created_at;
END;
