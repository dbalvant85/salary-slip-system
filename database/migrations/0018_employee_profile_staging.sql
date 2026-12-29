-- Migration 0018: additive staging layer for incomplete employee profiles.
-- Existing payroll employees and all historical payroll records remain untouched.
-- Payroll-eligible employees continue to use the existing employees table.
CREATE TABLE IF NOT EXISTS employee_profile_staging (
  employee_id TEXT PRIMARY KEY,
  sevarth_id TEXT,
  department_id TEXT REFERENCES departments(id),
  employee_order INTEGER,
  full_name_mr TEXT,
  designation_code TEXT,
  employee_class TEXT CHECK (employee_class IS NULL OR employee_class IN ('CLASS_3','CLASS_4')),
  gender TEXT,
  mobile TEXT,
  date_of_birth TEXT,
  appointment_date TEXT,
  retirement_date TEXT,
  profile_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (profile_status IN ('PENDING','READY','ARCHIVED')),
  source TEXT NOT NULL DEFAULT 'HTML_LOCAL_MASTER',
  row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- A Sevarth ID is optional, but when supplied it must be unique (case/space insensitive).
CREATE UNIQUE INDEX IF NOT EXISTS idx_employee_profile_staging_sevarth_unique
  ON employee_profile_staging(upper(trim(sevarth_id)))
  WHERE sevarth_id IS NOT NULL AND trim(sevarth_id) <> '';

CREATE INDEX IF NOT EXISTS idx_employee_profile_staging_department_order
  ON employee_profile_staging(department_id, employee_order);

CREATE INDEX IF NOT EXISTS idx_employee_profile_staging_status
  ON employee_profile_staging(profile_status, updated_at);
