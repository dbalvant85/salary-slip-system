import test from "node:test";
import assert from "node:assert/strict";
import { previewEmployeeImport } from "./employee-import.js";

const employee = (id: string, order: number) => ({
  id: "sample-" + id.toLowerCase(), sevarthId: id, departmentCode: "PRIMARY",
  employeeOrder: order, fullNameMr: "नमुना कर्मचारी " + order, designationCode: "TEACHER",
  employeeClass: "CLASS_3", gender: "MALE", mobile: "9876543210",
  dateOfBirth: "1985-04-12", appointmentDate: "2010-06-15", salaryEffectiveMonth: "2026-07",
  status: "ACTIVE"
});

test("employee import preview validates rows without writing and counts valid records", () => {
  const result = previewEmployeeImport([employee("SYN-001", 1), employee("SYN-002", 2)]);
  assert.equal(result.valid, true);
  assert.equal(result.validRows, 2);
  assert.equal(result.invalidRows, 0);
});

test("employee import preview flags existing and in-file duplicate Sevarth IDs", () => {
  const result = previewEmployeeImport(
    [employee("SYN-001", 1), employee("SYN-001", 2), employee("SYN-003", 3)],
    new Set(["SYN-003"])
  );
  assert.equal(result.valid, false);
  assert.deepEqual(result.duplicateSevarthIds, ["SYN-001"]);
  assert.ok(result.rows[0].errors.some(error => error.includes("duplicated in this import")));
  assert.ok(result.rows[2].errors.some(error => error.includes("already exists")));
});

test("employee import preview rejects empty and oversized batches", () => {
  assert.throws(() => previewEmployeeImport([]));
  assert.throws(() => previewEmployeeImport(Array.from({ length: 501 }, (_, i) => employee("SYN-" + i, i + 1))));
});

test("employee import preview rejects malformed rows safely", () => {
  const result = previewEmployeeImport([null, { sevarthId: "bad", departmentCode: "UNKNOWN" }]);
  assert.equal(result.valid, false);
  assert.equal(result.invalidRows, 2);
});
