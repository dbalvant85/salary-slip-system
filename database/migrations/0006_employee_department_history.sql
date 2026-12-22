-- Migration 0006: effective-dated employee department transfer history.
CREATE TABLE employee_department_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  from_department_id TEXT NOT NULL REFERENCES departments(id),
  to_department_id TEXT NOT NULL REFERENCES departments(id),
  effective_date TEXT NOT NULL,
  transfer_reason TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  UNIQUE(employee_id, effective_date)
);
CREATE INDEX idx_employee_department_history_employee
ON employee_department_history(employee_id, effective_date);
