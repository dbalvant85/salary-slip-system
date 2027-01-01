-- Salary Slip System: initial relational schema
-- SQLite / Cloudflare D1 compatible. Synthetic schema only; no real employee data.
PRAGMA foreign_keys = ON;

CREATE TABLE departments (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (code IN ('PRIMARY','SECONDARY')),
  name_mr TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);

CREATE TABLE employees (
  id TEXT PRIMARY KEY,
  sevarth_id TEXT NOT NULL UNIQUE,
  department_id TEXT NOT NULL REFERENCES departments(id),
  employee_order INTEGER NOT NULL,
  full_name_mr TEXT NOT NULL,
  designation_code TEXT NOT NULL,
  employee_class TEXT NOT NULL CHECK (employee_class IN ('CLASS_3','CLASS_4')),
  gender TEXT,
  mobile TEXT,
  aadhaar_encrypted TEXT,
  pan_encrypted TEXT,
  date_of_birth TEXT NOT NULL,
  appointment_date TEXT NOT NULL,
  salary_effective_month TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RETIRED','RELEASED')),
  retirement_date TEXT,
  retirement_reason TEXT,
  row_version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_employees_department_order ON employees(department_id, employee_order);
CREATE INDEX idx_employees_status ON employees(status);

CREATE TABLE employee_pay_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  pay_commission TEXT NOT NULL CHECK (pay_commission IN ('6TH_CPC','7TH_CPC')),
  basic_pay INTEGER NOT NULL CHECK (basic_pay >= 0),
  grade_pay INTEGER,
  pay_level TEXT,
  pay_scale TEXT,
  change_reason TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  UNIQUE(employee_id, effective_from),
  CHECK ((pay_commission = '6TH_CPC' AND grade_pay IS NOT NULL) OR
         (pay_commission = '7TH_CPC' AND (grade_pay IS NULL OR grade_pay = 0)))
);

CREATE TABLE employee_bank_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  bank_name TEXT NOT NULL,
  branch_name TEXT,
  account_number_encrypted TEXT NOT NULL,
  ifsc TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  UNIQUE(employee_id, effective_from)
);

CREATE TABLE employee_pension_history (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  pension_type TEXT NOT NULL CHECK (pension_type IN ('GPF','DCPS','NPS','NOT_APPLICABLE')),
  gpf_account_encrypted TEXT,
  dcps_account_encrypted TEXT,
  pran_encrypted TEXT,
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  UNIQUE(employee_id, effective_from)
);

CREATE TABLE rate_sets (
  id TEXT PRIMARY KEY,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  da_percent_bp INTEGER NOT NULL CHECK (da_percent_bp >= 0),
  hra_percent_bp INTEGER NOT NULL CHECK (hra_percent_bp >= 0),
  ta_amount INTEGER NOT NULL DEFAULT 1350 CHECK (ta_amount >= 0),
  group_insurance_amount INTEGER NOT NULL DEFAULT 0 CHECK (group_insurance_amount >= 0),
  approved_by TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  UNIQUE(effective_from)
);

CREATE TABLE monthly_employee_inputs (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  salary_month TEXT NOT NULL,
  ndst_amount INTEGER NOT NULL DEFAULT 0 CHECK (ndst_amount >= 0),
  gpf_amount INTEGER NOT NULL DEFAULT 0 CHECK (gpf_amount >= 0),
  income_tax_amount INTEGER NOT NULL DEFAULT 0 CHECK (income_tax_amount >= 0),
  group_insurance_amount INTEGER NOT NULL DEFAULT 0 CHECK (group_insurance_amount >= 0),
  other_deductions_amount INTEGER NOT NULL DEFAULT 0 CHECK (other_deductions_amount >= 0),
  other_allowances_amount INTEGER NOT NULL DEFAULT 0,
  approved_difference_amount INTEGER NOT NULL DEFAULT 0,
  salary_payable INTEGER NOT NULL DEFAULT 1 CHECK (salary_payable IN (0,1)),
  notes TEXT,
  row_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  UNIQUE(employee_id, salary_month)
);

CREATE TABLE salary_bill_runs (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  salary_month TEXT NOT NULL,
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','IN_REVIEW','FINAL_LOCKED','SUPERSEDED')),
  gross_total INTEGER NOT NULL DEFAULT 0,
  deductions_total INTEGER NOT NULL DEFAULT 0,
  net_total INTEGER NOT NULL DEFAULT 0,
  pdf_page1_hash TEXT,
  pdf_page2_hash TEXT,
  locked_by TEXT,
  locked_at TEXT,
  correction_reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(department_id, salary_month, version_number)
);

CREATE TABLE salary_bill_lines (
  id TEXT PRIMARY KEY,
  bill_run_id TEXT NOT NULL REFERENCES salary_bill_runs(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  employee_order_snapshot INTEGER NOT NULL,
  employee_name_mr_snapshot TEXT NOT NULL,
  designation_snapshot TEXT NOT NULL,
  basic_pay INTEGER NOT NULL DEFAULT 0,
  grade_pay INTEGER NOT NULL DEFAULT 0,
  da_amount INTEGER NOT NULL DEFAULT 0,
  hra_amount INTEGER NOT NULL DEFAULT 0,
  ta_amount INTEGER NOT NULL DEFAULT 0,
  approved_difference_amount INTEGER NOT NULL DEFAULT 0,
  other_allowances_amount INTEGER NOT NULL DEFAULT 0,
  gross_amount INTEGER NOT NULL DEFAULT 0,
  gpf_amount INTEGER NOT NULL DEFAULT 0,
  ndst_amount INTEGER NOT NULL DEFAULT 0,
  dcps_nps_amount INTEGER NOT NULL DEFAULT 0,
  ptax_amount INTEGER NOT NULL DEFAULT 0,
  income_tax_amount INTEGER NOT NULL DEFAULT 0,
  other_deductions_amount INTEGER NOT NULL DEFAULT 0,
  group_insurance_amount INTEGER NOT NULL DEFAULT 0 CHECK (group_insurance_amount >= 0),
  total_deductions INTEGER NOT NULL DEFAULT 0,
  net_salary INTEGER NOT NULL DEFAULT 0,
  salary_payable INTEGER NOT NULL DEFAULT 1 CHECK (salary_payable IN (0,1)),
  UNIQUE(bill_run_id, employee_id)
);

CREATE TABLE difference_bill_runs (
  id TEXT PRIMARY KEY,
  department_id TEXT NOT NULL REFERENCES departments(id),
  period_from TEXT NOT NULL,
  period_to TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('DRAFT','APPROVED','INCLUDED','CANCELLED')),
  created_at TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT
);

CREATE TABLE difference_bill_lines (
  id TEXT PRIMARY KEY,
  difference_bill_run_id TEXT NOT NULL REFERENCES difference_bill_runs(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  due_amount INTEGER NOT NULL DEFAULT 0,
  drawn_amount INTEGER NOT NULL DEFAULT 0,
  difference_amount INTEGER NOT NULL DEFAULT 0,
  UNIQUE(difference_bill_run_id, employee_id)
);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  reason TEXT,
  occurred_at TEXT NOT NULL
);
CREATE INDEX idx_audit_entity ON audit_events(entity_type, entity_id, occurred_at);

CREATE TABLE sync_mutations (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  base_version INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','APPLIED','CONFLICT','REJECTED')),
  created_at TEXT NOT NULL,
  resolved_at TEXT
);


-- Difference Bill effective-dated history and immutable snapshots.
CREATE TABLE difference_history_entries (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  side TEXT NOT NULL CHECK (side IN ('DRAWN','DUE')),
  component TEXT NOT NULL CHECK (component IN ('BASIC','DA','HRA','TA')),
  effective_from TEXT NOT NULL CHECK (length(effective_from)=7),
  effective_to TEXT NOT NULL CHECK (length(effective_to)=7 AND effective_to>=effective_from),
  value REAL NOT NULL CHECK (value>=0),
  grade_pay INTEGER NOT NULL DEFAULT 0 CHECK (grade_pay>=0),
  row_version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_difference_history_lookup ON difference_history_entries(employee_id,side,component,effective_from,effective_to);
CREATE INDEX idx_difference_history_period ON difference_history_entries(effective_from,effective_to);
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
CREATE INDEX idx_difference_snapshots_period ON difference_bill_snapshots(period_from,period_to,status,created_at);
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
