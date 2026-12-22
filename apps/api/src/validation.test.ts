import test from "node:test";
import assert from "node:assert/strict";
import { validDate, validateEmployee } from "./validation.js";

const validEmployee = {
  id: "emp-001",
  sevarthId: "SVR-001",
  departmentCode: "PRIMARY",
  employeeOrder: 1,
  fullNameMr: "अमोल पाटील",
  designationCode: "TEACHER",
  employeeClass: "CLASS_3",
  gender: "MALE",
  mobile: "9876543210",
  dateOfBirth: "1985-04-12",
  appointmentDate: "2010-06-15",
  salaryEffectiveMonth: "2026-07",
  status: "ACTIVE"
};

test("validDate accepts real calendar dates only", () => {
  assert.equal(validDate("2024-02-29"), true);
  assert.equal(validDate("2025-02-29"), false);
  assert.equal(validDate("2026-13-01"), false);
  assert.equal(validDate("2026-1-01"), false);
});

test("validateEmployee accepts a valid employee record", () => {
  assert.deepEqual(validateEmployee(validEmployee), []);
});

test("validateEmployee rejects invalid department, class, order and mobile", () => {
  const errors = validateEmployee({
    ...validEmployee,
    departmentCode: "OTHER",
    employeeClass: "CLASS_5",
    employeeOrder: 0,
    mobile: "12345"
  });
  assert.equal(errors.length, 4);
});

test("validateEmployee rejects appointment before date of birth", () => {
  const errors = validateEmployee({
    ...validEmployee,
    appointmentDate: "1980-01-01"
  });
  assert.ok(errors.some((message) => message.includes("Appointment date")));
});

test("update validation requires optimistic concurrency version", () => {
  const { id, status, ...update } = validEmployee;
  assert.ok(validateEmployee({ ...update, baseVersion: 0 }, true)
    .some((message) => message.includes("baseVersion")));
  assert.deepEqual(validateEmployee({ ...update, baseVersion: 3 }, true), []);
});
