-- Migration 0003: seed the two required departments and enforce employee ordering.
PRAGMA foreign_keys = ON;

INSERT INTO departments (id, code, name_mr, is_active)
VALUES
  ('dept-primary', 'PRIMARY', 'प्राथमिक विभाग', 1),
  ('dept-secondary', 'SECONDARY', 'माध्यमिक विभाग', 1)
ON CONFLICT(code) DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_department_order
ON employees(department_id, employee_order);
