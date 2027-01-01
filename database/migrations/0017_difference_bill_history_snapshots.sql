-- Difference Bill: effective-dated DRAWN/DUE history and immutable calculation snapshots.
PRAGMA foreign_keys = ON;

CREATE TABLE difference_history_entries (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  side TEXT NOT NULL CHECK (side IN ('DRAWN','DUE')),
  component TEXT NOT NULL CHECK (component IN ('BASIC','DA','HRA','TA')),
  effective_from TEXT NOT NULL CHECK (length(effective_from)=7),
  effective_to TEXT NOT NULL CHECK (length(effective_to)=7 AND effective_to>=effective_from),
  value INTEGER NOT NULL CHECK (value>=0),
  grade_pay INTEGER NOT NULL DEFAULT 0 CHECK (grade_pay>=0),
  row_version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_difference_history_lookup
  ON difference_history_entries(employee_id,side,component,effective_from,effective_to);
CREATE INDEX idx_difference_history_period
  ON difference_history_entries(effective_from,effective_to);

CREATE TABLE difference_bill_snapshots (
  id TEXT PRIMARY KEY,
  department_scope TEXT NOT NULL CHECK (department_scope IN ('PRIMARY','SECONDARY','ALL','EMPLOYEE')),
  selected_employee_id TEXT REFERENCES employees(id),
  period_from TEXT NOT NULL,
  period_to TEXT NOT NULL CHECK (period_to>=period_from),
  status TEXT NOT NULL CHECK (status IN ('DRAFT','FINAL_LOCKED','SUPERSEDED')),
  employee_count INTEGER NOT NULL CHECK (employee_count>=0),
  employee_month_count INTEGER NOT NULL CHECK (employee_month_count>=0),
  positive_arrears INTEGER NOT NULL,
  recovery_amount INTEGER NOT NULL CHECK (recovery_amount>=0),
  net_difference INTEGER NOT NULL,
  totals_json TEXT NOT NULL,
  employees_json TEXT NOT NULL,
  rows_json TEXT NOT NULL,
  history_digest TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  locked_by TEXT,
  locked_at TEXT,
  version_number INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_difference_snapshots_period
  ON difference_bill_snapshots(period_from,period_to,status,created_at);

CREATE TABLE difference_bill_audit (
  id TEXT PRIMARY KEY,
  bill_id TEXT REFERENCES difference_bill_snapshots(id),
  employee_id TEXT REFERENCES employees(id),
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  reason TEXT,
  actor_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX idx_difference_audit_bill ON difference_bill_audit(bill_id,occurred_at);
