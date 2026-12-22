import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateSalary,
  professionalTaxForMonth,
  roundIncrementedBasic,
} from "./calculation.ts";

test("calculates DA, HRA, gross, DCPS, deductions, net, RTGS and cheque", () => {
  const result = calculateSalary({
    payCommission: "7TH_CPC",
    basicPay: 30000,
    daPercentBp: 5000,
    hraPercentBp: 1000,
    taAmount: 1350,
    pensionType: "DCPS",
    ndstAmount: 500,
    ptaxAmount: 200,
  });
  assert.equal(result.gradePay, 0);
  assert.equal(result.daAmount, 15000);
  assert.equal(result.hraAmount, 3000);
  assert.equal(result.dcpsNpsAmount, 4500);
  assert.equal(result.grossAmount, 49350);
  assert.equal(result.totalDeductions, 5200);
  assert.equal(result.netSalary, 44150);
  assert.equal(result.rtgsAmount, 44150);
  assert.equal(result.chequeAmount, 500);
});

test("includes Grade Pay only for 6th CPC", () => {
  const result = calculateSalary({
    payCommission: "6TH_CPC",
    basicPay: 10000,
    gradePay: 1900,
    daPercentBp: 0,
    hraPercentBp: 0,
    taAmount: 1350,
    pensionType: "GPF",
    gpfAmount: 1000,
  });
  assert.equal(result.gradePay, 1900);
  assert.equal(result.grossAmount, 13250);
  assert.equal(result.totalDeductions, 1000);
});

test("rounds paise at 50 upward", () => {
  const up = calculateSalary({
    payCommission: "7TH_CPC", basicPay: 101, daPercentBp: 5000,
    hraPercentBp: 0, taAmount: 0, pensionType: "NOT_APPLICABLE",
  });
  const down = calculateSalary({
    payCommission: "7TH_CPC", basicPay: 99, daPercentBp: 5000,
    hraPercentBp: 0, taAmount: 0, pensionType: "NOT_APPLICABLE",
  });
  assert.equal(up.daAmount, 51);
  assert.equal(down.daAmount, 50);
});

test("does not calculate DCPS/NPS for GPF or not-applicable employees", () => {
  const result = calculateSalary({
    payCommission: "7TH_CPC", basicPay: 20000, daPercentBp: 5000,
    hraPercentBp: 0, taAmount: 0, pensionType: "GPF", gpfAmount: 500,
  });
  assert.equal(result.dcpsNpsAmount, 0);
  assert.equal(result.gpfAmount, 500);
});

test("returns zero salary components when salary is not payable", () => {
  const result = calculateSalary({
    payCommission: "7TH_CPC", basicPay: 20000, daPercentBp: 5000,
    hraPercentBp: 1000, taAmount: 1350, pensionType: "NPS",
    salaryPayable: false,
  });
  assert.equal(result.grossAmount, 0);
  assert.equal(result.totalDeductions, 0);
  assert.equal(result.netSalary, 0);
});

test("applies professional tax monthly schedule", () => {
  assert.equal(professionalTaxForMonth(1, true), 200);
  assert.equal(professionalTaxForMonth(2, true), 300);
  assert.equal(professionalTaxForMonth(3, true), 200);
  assert.equal(professionalTaxForMonth(4, true), 200);
  assert.equal(professionalTaxForMonth(12, true), 200);
  assert.equal(professionalTaxForMonth(2, false), 0);
});

test("rounds July incremented basic to nearest 100", () => {
  assert.equal(roundIncrementedBasic(10000), 10300);
  assert.equal(roundIncrementedBasic(10100), 10400);
});

test("includes Group Insurance separately in total deductions without double counting",()=>{
 const result=calculateSalary({payCommission:"7TH_CPC",basicPay:30000,daPercentBp:0,hraPercentBp:0,
  taAmount:1350,pensionType:"GPF",gpfAmount:1000,groupInsuranceAmount:250});
 assert.equal(result.groupInsuranceAmount,250);
 assert.equal(result.totalDeductions,1250);
 assert.equal(result.netSalary,result.grossAmount-1250);
});
