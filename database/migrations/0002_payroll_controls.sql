-- Migration 0002: payroll rules, approvals, role summaries, and immutable archives.
-- SQLite / Cloudflare D1 compatible. Apply after schema.sql.
PRAGMA foreign_keys = ON;

CREATE TABLE employee_allowance_rules (
  id TEXT PRIMARY KEY,
  employee_id TEXT REFERENCES employees(id),
  department_id TEXT REFERENCES departments(id),
  code TEXT NOT NULL,
  label_mr TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  percent_bp INTEGER,
  calculation_base TEXT,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  CHECK ((employee_id IS NOT NULL) OR (department_id IS NOT NULL))
);

CREATE TABLE employee_deduction_rules (
  id TEXT PRIMARY KEY,
  employee_id TEXT REFERENCES employees(id),
  department_id TEXT REFERENCES departments(id),
  code TEXT NOT NULL,
  label_mr TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  percent_bp INTEGER,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  CHECK ((employee_id IS NOT NULL) OR (department_id IS NOT NULL))
);

CREATE TABLE employee_exemptions (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  exemption_code TEXT NOT NULL CHECK (exemption_code IN ('GROUP_INSURANCE','PTAX','TA','OTHER')),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  reason TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL
);

CREATE TABLE monthly_bill_notes (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT NOT NULL REFERENCES salary_bill_runs(id),
  note_mr TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE bill_approval_checklist (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT NOT NULL REFERENCES salary_bill_runs(id),
  item_code TEXT NOT NULL,
  item_label_mr TEXT NOT NULL,
  is_passed INTEGER NOT NULL DEFAULT 0 CHECK (is_passed IN (0,1)),
  checked_by TEXT,
  checked_at TEXT,
  details_json TEXT,
  UNIQUE(bill_run_id, item_code)
);

CREATE TABLE kirda_role_summary (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT NOT NULL REFERENCES salary_bill_runs(id),
  role_group_code TEXT NOT NULL,
  role_group_label_mr TEXT NOT NULL,
  gross_total INTEGER NOT NULL CHECK (gross_total >= 0),
  employee_count INTEGER NOT NULL CHECK (employee_count >= 0),
  UNIQUE(bill_run_id, role_group_code)
);

CREATE TABLE bill_lock_events (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT NOT NULL REFERENCES salary_bill_runs(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('LOCK','UNLOCK','RELOCK','SUPERSEDE')),
  reason TEXT,
  actor_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  prior_version_number INTEGER,
  new_version_number INTEGER
);

CREATE TABLE archived_documents (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT REFERENCES salary_bill_runs(id),
  difference_bill_run_id TEXT REFERENCES difference_bill_runs(id),
  document_kind TEXT NOT NULL CHECK (document_kind IN ('SALARY_PAGE_1','SALARY_PAGE_2','DIFFERENCE_EMPLOYEE','DIFFERENCE_SUMMARY','REPORT','DATABASE_BACKUP')),
  version_number INTEGER NOT NULL,
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('GOOGLE_DRIVE','LOCAL')),
  storage_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  CHECK ((bill_run_id IS NOT NULL) OR (difference_bill_run_id IS NOT NULL) OR (document_kind IN ('REPORT','DATABASE_BACKUP')))
);

CREATE TABLE backup_history (
  id TEXT PRIMARY KEY,
  backup_kind TEXT NOT NULL CHECK (backup_kind IN ('DAILY','FINAL_LOCK','EMPLOYEE_MASTER_CHANGE','PRE_RESTORE')),
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('GOOGLE_DRIVE','LOCAL')),
  storage_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  encryption_algorithm TEXT NOT NULL,
  created_at TEXT NOT NULL,
  verified_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING','VERIFIED','FAILED','RESTORED'))
);

CREATE TABLE administrator_settings (
  id TEXT PRIMARY KEY,
  setting_key TEXT NOT NULL,
  setting_value_json TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(setting_key, effective_from)
);

CREATE TABLE monthly_rate_snapshots (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT NOT NULL REFERENCES salary_bill_runs(id),
  da_percent_bp INTEGER NOT NULL,
  hra_percent_bp INTEGER NOT NULL,
  ta_amount INTEGER NOT NULL,
  group_insurance_amount INTEGER NOT NULL,
  source_rate_set_id TEXT REFERENCES rate_sets(id),
  UNIQUE(bill_run_id)
);

CREATE TABLE salary_bill_reconciliation (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT NOT NULL REFERENCES salary_bill_runs(id),
  reconciliation_code TEXT NOT NULL CHECK (reconciliation_code IN ('ROLE_GROSS_TO_EMPLOYEE_GROSS','GROSS_MINUS_DEDUCTIONS_EQUALS_NET','NET_EQUALS_RTGS','CHEQUE_EQUALS_NDST','DEPARTMENT_TOTALS')),
  expected_amount INTEGER NOT NULL,
  actual_amount INTEGER NOT NULL,
  difference_amount INTEGER NOT NULL,
  passed INTEGER NOT NULL CHECK (passed IN (0,1)),
  checked_at TEXT NOT NULL,
  UNIQUE(bill_run_id, reconciliation_code)
);

CREATE INDEX idx_pay_history_employee_effective ON employee_pay_history(employee_id, effective_from);
CREATE INDEX idx_bank_history_employee_effective ON employee_bank_history(employee_id, effective_from);
CREATE INDEX idx_pension_history_employee_effective ON employee_pension_history(employee_id, effective_from);
CREATE INDEX idx_monthly_inputs_month ON monthly_employee_inputs(salary_month);
CREATE INDEX idx_bill_runs_month_department ON salary_bill_runs(salary_month, department_id);
CREATE INDEX idx_difference_runs_period ON difference_bill_runs(period_from, period_to);
CREATE INDEX idx_archive_bill_version ON archived_documents(bill_run_id, version_number);
CREATE INDEX idx_backup_created_at ON backup_history(created_at);
