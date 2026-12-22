-- Migration 0004: prevent overlapping effective-dated employee history records.
-- Apply after migrations 0002 and 0003.
PRAGMA foreign_keys = ON;

CREATE TRIGGER IF NOT EXISTS trg_pay_history_no_overlap_insert
BEFORE INSERT ON employee_pay_history
WHEN EXISTS (
  SELECT 1 FROM employee_pay_history h
  WHERE h.employee_id=NEW.employee_id
    AND NEW.effective_from <= COALESCE(h.effective_to,'9999-12-31')
    AND COALESCE(NEW.effective_to,'9999-12-31') >= h.effective_from
)
BEGIN SELECT RAISE(ABORT,'Overlapping employee pay history period'); END;

CREATE TRIGGER IF NOT EXISTS trg_pay_history_no_overlap_update
BEFORE UPDATE OF effective_from,effective_to,employee_id ON employee_pay_history
WHEN EXISTS (
  SELECT 1 FROM employee_pay_history h
  WHERE h.employee_id=NEW.employee_id AND h.id<>NEW.id
    AND NEW.effective_from <= COALESCE(h.effective_to,'9999-12-31')
    AND COALESCE(NEW.effective_to,'9999-12-31') >= h.effective_from
)
BEGIN SELECT RAISE(ABORT,'Overlapping employee pay history period'); END;

CREATE TRIGGER IF NOT EXISTS trg_bank_history_no_overlap_insert
BEFORE INSERT ON employee_bank_history
WHEN EXISTS (
  SELECT 1 FROM employee_bank_history h
  WHERE h.employee_id=NEW.employee_id
    AND NEW.effective_from <= COALESCE(h.effective_to,'9999-12-31')
    AND COALESCE(NEW.effective_to,'9999-12-31') >= h.effective_from
)
BEGIN SELECT RAISE(ABORT,'Overlapping employee bank history period'); END;

CREATE TRIGGER IF NOT EXISTS trg_bank_history_no_overlap_update
BEFORE UPDATE OF effective_from,effective_to,employee_id ON employee_bank_history
WHEN EXISTS (
  SELECT 1 FROM employee_bank_history h
  WHERE h.employee_id=NEW.employee_id AND h.id<>NEW.id
    AND NEW.effective_from <= COALESCE(h.effective_to,'9999-12-31')
    AND COALESCE(NEW.effective_to,'9999-12-31') >= h.effective_from
)
BEGIN SELECT RAISE(ABORT,'Overlapping employee bank history period'); END;

CREATE TRIGGER IF NOT EXISTS trg_pension_history_no_overlap_insert
BEFORE INSERT ON employee_pension_history
WHEN EXISTS (
  SELECT 1 FROM employee_pension_history h
  WHERE h.employee_id=NEW.employee_id
    AND NEW.effective_from <= COALESCE(h.effective_to,'9999-12-31')
    AND COALESCE(NEW.effective_to,'9999-12-31') >= h.effective_from
)
BEGIN SELECT RAISE(ABORT,'Overlapping employee pension history period'); END;

CREATE TRIGGER IF NOT EXISTS trg_pension_history_no_overlap_update
BEFORE UPDATE OF effective_from,effective_to,employee_id ON employee_pension_history
WHEN EXISTS (
  SELECT 1 FROM employee_pension_history h
  WHERE h.employee_id=NEW.employee_id AND h.id<>NEW.id
    AND NEW.effective_from <= COALESCE(h.effective_to,'9999-12-31')
    AND COALESCE(NEW.effective_to,'9999-12-31') >= h.effective_from
)
BEGIN SELECT RAISE(ABORT,'Overlapping employee pension history period'); END;
