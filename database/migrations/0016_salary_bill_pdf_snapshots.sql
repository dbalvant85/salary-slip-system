-- Migration 0016: immutable, encrypted source snapshots required by the two-page salary bill PDF.
-- Existing draft/locked rows remain valid; null means the historical source value was not captured.
-- Account numbers are encrypted at rest and must never be exposed by ordinary review APIs.
ALTER TABLE salary_bill_lines ADD COLUMN bank_account_encrypted_snapshot TEXT;
ALTER TABLE salary_bill_lines ADD COLUMN gpf_account_encrypted_snapshot TEXT;
ALTER TABLE salary_bill_runs ADD COLUMN page2_note_snapshot TEXT;
