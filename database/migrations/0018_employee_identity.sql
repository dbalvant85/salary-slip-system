-- Encrypted employee identity fields.
ALTER TABLE employees ADD COLUMN aadhaar_encrypted TEXT;
ALTER TABLE employees ADD COLUMN pan_encrypted TEXT;
