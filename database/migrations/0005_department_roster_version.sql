-- Migration 0005: department-level versioning for safe roster reordering.
ALTER TABLE departments ADD COLUMN row_version INTEGER NOT NULL DEFAULT 1;
