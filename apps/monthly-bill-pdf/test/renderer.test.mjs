import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {execFileSync} from "node:child_process";
import {renderMonthlySalaryBillPdf} from "../src/renderer.mjs";
const assets=new URL("../assets/",import.meta.url);
const devanagariFont=fs.readFileSync(new URL("NotoSansDevanagari-Regular.ttf",assets));
const latinFont=fs.readFileSync(new URL("NotoSans-Regular.ttf",assets));
const primaryRoles=["मुख्याध्यापक","शिक्षक","व. अधीक्षक","स्वयंपाकी","कामाठी","मदतनीस"];
const secondaryRoles=["मुख्याध्यापक","शिक्षक","लिपीक","प्र. परिचर","शिपाई","स्वयंपाकी","कामाठी"];
function makeFixture(department_code,count=35){
 const roles=department_code==="PRIMARY"?primaryRoles:secondaryRoles;
 const lines=Array.from({length:count},(_,i)=>{
  const designation=roles[i%roles.length],basicPay=25000+i*100;
  const daAmount=12500+i*50,hraAmount=2500,taAmount=1000,grossAmount=basicPay+daAmount+hraAmount+taAmount;
  const gpfAmount=3000,ndstAmount=500,dcpsNpsAmount=0,ptaxAmount=200,otherDeductionsAmount=100;
  const groupInsuranceAmount=50;
  const totalDeductions=gpfAmount+ndstAmount+dcpsNpsAmount+ptaxAmount+otherDeductionsAmount+groupInsuranceAmount;
  return {employeeOrder:i+1,employeeNameMr:"कर्मचारी क्रमांक "+(i+1),designation,bankAccountNumber:"1234567890"+String(i).padStart(2,"0"),gpfAccountNumber:"GPF-"+String(i+1).padStart(3,"0"),basicPay,gradePay:0,daAmount,hraAmount,taAmount,approvedDifferenceAmount:0,otherAllowancesAmount:0,grossAmount,gpfAmount,ndstAmount,dcpsNpsAmount,ptaxAmount,incomeTaxAmount:0,otherDeductionsAmount,groupInsuranceAmount,totalDeductions,netSalary:grossAmount-totalDeductions,rtgsAmount:grossAmount-totalDeductions,chequeAmount:ndstAmount,salaryPayable:grossAmount-totalDeductions};
 });
 const roleSummaries=roles.map(role=>{const selected=lines.filter(x=>x.designation===role);return{role_group_code:role,role_group_label_mr:role,gross_total:selected.reduce((s,x)=>s+x.grossAmount,0),employee_count:selected.length};});
 return {bill:{id:"fixture-"+department_code+"-2027-01",salary_month:"2027-01",version_number:1,department_code,department_name:department_code,page2_note_snapshot:"टीप : चाचणी बिल"},lines,roleSummaries,rateSnapshot:null};
}
test("rejects invalid and duplicate employee ordering",()=>{const f=makeFixture("PRIMARY",2);assert.throws(()=>renderMonthlySalaryBillPdf({...f,lines:[f.lines[0],f.lines[0]]},{devanagariFont,latinFont}),/duplicate employee order/);});
for(const [department,count] of [["PRIMARY",11],["SECONDARY",12]]) {
 test("renders supplied sample employee count for "+department,async()=>{
  const pdf=await renderMonthlySalaryBillPdf(makeFixture(department,count),{devanagariFont,latinFont});
  const path="/tmp/monthly-salary-sample-"+department.toLowerCase()+".pdf";fs.writeFileSync(path,pdf);
  const info=execFileSync("pdfinfo",[path],{encoding:"utf8"});
  assert.match(info,/Pages:\\s+2/);
  const page1=execFileSync("pdftotext",["-f","1","-l","1",path,"-"],{encoding:"utf8"});
  const page2=execFileSync("pdftotext",["-f","2","-l","2",path,"-"],{encoding:"utf8"});
  assert.match(page1,/एकूण वेतन/);
  assert.match(page1,/Part 2 : कपात व खात्यावर जमा/);
  assert.match(page2,/टीप/);
  assert.doesNotMatch(page2,/मुख्याध्यापक\\s+अधीक्षक|स्वाक्षरी/);
  assert.match(page1,new RegExp("कर्मचारी क्रमांक "+count));
 });
}
for(const department of ["PRIMARY","SECONDARY"]){
 test("renders "+department+" 35-employee bill as exactly two A4 landscape pages",async()=>{
  const pdf=await renderMonthlySalaryBillPdf(makeFixture(department,35),{devanagariFont,latinFont});
  assert.equal(pdf.subarray(0,5).toString(),"%PDF-");
  const path="/tmp/monthly-salary-"+department.toLowerCase()+"-35.pdf";fs.writeFileSync(path,pdf);
  const info=execFileSync("pdfinfo",[path],{encoding:"utf8"});
  assert.match(info,/Pages:\s+2/);assert.match(info,/Page size:\s+841\.89 x 595\.28 pts \(A4\)/);
  const page1=execFileSync("pdftotext",["-f","1","-l","1",path,"-"],{encoding:"utf8"});
  const page2=execFileSync("pdftotext",["-f","2","-l","2",path,"-"],{encoding:"utf8"});
  assert.match(page1,/किर्द खतावणी तपशील — Part 1/);
  assert.match(page1,/किर्द खतावणी तपशील — Part 2 : कपात व खात्यावर जमा/);
  assert.match(page2,/GPF Ac/);
  assert.match(page2,/इतर/);
  assert.match(page2,/एकूण कपात/);
  const extracted=page1+"\\n"+page2;
  assert.match(extracted,/कर्मचारी क्रमांक 1/);assert.match(extracted,/कर्मचारी क्रमांक 35/);
  assert.match(extracted,/श्रीभिमाशंकर/);assert.match(extracted,/टीप/);
  assert.match(extracted,/1,05,000/);assert.match(extracted,/17,500/);assert.match(page2,/₹ 150/);assert.match(extracted,/1,34,750/);assert.match(extracted,/13,89,500/);
  const fonts=execFileSync("pdffonts",[path],{encoding:"utf8"});assert.match(fonts,/yes\s+yes\s+yes/);
 });
}
