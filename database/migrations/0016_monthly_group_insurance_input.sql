-- Migration 0016: store employee-wise Group Insurance deductions per salary month.
-- The API reads and writes this value from monthly_employee_inputs.
-- Existing rows remain valid and receive the neutral default of zero.
ALTER TABLE monthly_employee_inputs
  ADD COLUMN group_insurance_amount INTEGER NOT NULL DEFAULT 0
  CHECK (group_insurance_amount >= 0);
