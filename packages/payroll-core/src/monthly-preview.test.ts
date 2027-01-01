import test from "node:test";
import assert from "node:assert/strict";
import {buildMonthlySalaryPreview} from "./monthly-preview.ts";

const employees=[
 {employeeId:"a",employeeOrder:1,employeeNameMr:"मुख्याध्यापक",designationCode:"HEADMASTER",payCommission:"7TH_CPC" as const,basicPay:50000,pensionType:"GPF" as const,gpfAmount:2000,ndstAmount:400},
 {employeeId:"b",employeeOrder:2,employeeNameMr:"शिक्षक एक",designationCode:"TEACHER_MALE",payCommission:"7TH_CPC" as const,basicPay:40000,pensionType:"NPS" as const,ndstAmount:300},
 {employeeId:"c",employeeOrder:3,employeeNameMr:"शिक्षिका दोन",designationCode:"TEACHER_FEMALE",payCommission:"6TH_CPC" as const,basicPay:30000,gradePay:4200,pensionType:"DCPS" as const},
 {employeeId:"d",employeeOrder:4,employeeNameMr:"शिपाई",designationCode:"PEON",payCommission:"7TH_CPC" as const,basicPay:20000,pensionType:"NOT_APPLICABLE" as const,salaryPayable:false,ndstAmount:100,gpfAmount:0},
];

test("builds monthly salary lines, automatic PT, role summaries and department totals",()=>{
 const preview=buildMonthlySalaryPreview("2026-02","PRIMARY",employees,{daPercentBp:5000,hraPercentBp:1000,taAmount:1350});
 assert.equal(preview.lines.length,4);
 assert.equal(preview.lines[0].ptaxAmount,300);
 assert.equal(preview.lines[3].grossAmount,0);
 assert.equal(preview.lines[3].totalDeductions,0);
 const teachers=preview.roleSummaries.find(x=>x.roleGroupCode==="TEACHER");
 assert.equal(teachers?.employeeCount,2);
 assert.equal(teachers?.grossAmount,preview.lines[1].grossAmount+preview.lines[2].grossAmount);
 assert.equal(preview.totals.gross,preview.lines.reduce((s,x)=>s+x.grossAmount,0));
 assert.equal(preview.totals.net,preview.totals.gross-preview.totals.deductions);
 assert.equal(preview.totals.rtgs,preview.totals.net);
 assert.equal(preview.totals.cheque,preview.lines.reduce((s,x)=>s+x.ndstAmount,0));
});

test("keeps salary rows in employee order",()=>{
 const preview=buildMonthlySalaryPreview("2026-01","SECONDARY",[...employees].reverse(),{daPercentBp:0,hraPercentBp:0,taAmount:1350});
 assert.deepEqual(preview.lines.map(x=>x.employeeOrder),[1,2,3,4]);
});

test("rejects duplicate employee IDs and invalid month",()=>{
 assert.throws(()=>buildMonthlySalaryPreview("2026-13","PRIMARY",employees,{daPercentBp:0,hraPercentBp:0,taAmount:0}),/YYYY-MM/);
 assert.throws(()=>buildMonthlySalaryPreview("2026-02","PRIMARY",[employees[0],employees[0]],{daPercentBp:0,hraPercentBp:0,taAmount:0}),/unique/);
});

test("keeps परिचर and शिपाई in separate Kirda Khatawani categories",()=>{
 const staff=[
  {employeeId:"peon",employeeOrder:1,employeeNameMr:"शिपाई",designationCode:"PEON",payCommission:"7TH_CPC" as const,basicPay:18000,pensionType:"NOT_APPLICABLE" as const},
  {employeeId:"attendant",employeeOrder:2,employeeNameMr:"परिचर",designationCode:"ATTENDANT",payCommission:"7TH_CPC" as const,basicPay:18000,pensionType:"NOT_APPLICABLE" as const},
 ];
 const preview=buildMonthlySalaryPreview("2026-10","SECONDARY",staff,{daPercentBp:0,hraPercentBp:0,taAmount:0});
 const peon=preview.roleSummaries.find(x=>x.roleGroupCode==="PEON");
 const attendant=preview.roleSummaries.find(x=>x.roleGroupCode==="ATTENDANT");
 assert.equal(peon?.roleGroupLabelMr,"शिपाई");
 assert.equal(attendant?.roleGroupLabelMr,"प्र. परिचर");
 assert.equal(peon?.employeeCount,1);
 assert.equal(attendant?.employeeCount,1);
 assert.equal(peon?.grossAmount,preview.lines[0].grossAmount);
 assert.equal(attendant?.grossAmount,preview.lines[1].grossAmount);
});


test("groups उपशिक्षक and उपशिक्षिका into शिक्षक in Kirda Khatawani",()=>{
 const staff=[
  {employeeId:"teacher",employeeOrder:1,employeeNameMr:"शिक्षक",designationCode:"TEACHER_MALE",payCommission:"7TH_CPC" as const,basicPay:30000,pensionType:"NOT_APPLICABLE" as const},
  {employeeId:"assistant-m",employeeOrder:2,employeeNameMr:"उपशिक्षक",designationCode:"ASSISTANT_TEACHER_MALE",payCommission:"7TH_CPC" as const,basicPay:28000,pensionType:"NOT_APPLICABLE" as const},
  {employeeId:"assistant-f",employeeOrder:3,employeeNameMr:"उपशिक्षिका",designationCode:"ASSISTANT_TEACHER_FEMALE",payCommission:"7TH_CPC" as const,basicPay:29000,pensionType:"NOT_APPLICABLE" as const},
  {employeeId:"upashikshak",employeeOrder:4,employeeNameMr:"उपशिक्षक",designationCode:"UPASHIKSHAK",payCommission:"7TH_CPC" as const,basicPay:27000,pensionType:"NOT_APPLICABLE" as const},
 ];
 const preview=buildMonthlySalaryPreview("2026-10","PRIMARY",staff,{daPercentBp:0,hraPercentBp:0,taAmount:0});
 assert.equal(preview.roleSummaries.length,1);
 const teachers=preview.roleSummaries[0];
 assert.equal(teachers.roleGroupCode,"TEACHER");
 assert.equal(teachers.roleGroupLabelMr,"शिक्षक");
 assert.equal(teachers.employeeCount,4);
 assert.equal(teachers.grossAmount,preview.lines.reduce((sum,line)=>sum+line.grossAmount,0));
});
