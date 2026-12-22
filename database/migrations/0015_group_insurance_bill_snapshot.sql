-- Migration 0015: persist the separate Group Insurance deduction in locked bill snapshots.
-- Existing rows default to zero; historical bill totals are not recalculated.
ALTER TABLE salary_bill_lines
  ADD COLUMN group_insurance_amount INTEGER NOT NULL DEFAULT 0
  CHECK (group_insurance_amount >= 0);
