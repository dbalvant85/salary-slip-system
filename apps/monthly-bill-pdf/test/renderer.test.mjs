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
const sampleRows={
 PRIMARY:[
 ["श्री. भदाणे साहेबराव दगा","मुख्याध्यापक",77800,46680,7780,1350,133610,"As-18/1",0,0,200,133410],
 ["श्री. पगार भूषण वामनराव","शिक्षक",64100,38460,6410,1350,110320,"As-18/3",0,0,200,110120],
 ["श्री. सांगळे दिनेश शंकर","शिक्षक",64100,38460,6410,1350,110320,"As-18/4",0,0,200,110120],
 ["श्रीम. देवरे वैशाली नानाजी","शिक्षक",62200,37320,6220,1350,107090,"As-18/5",0,0,200,106890],
 ["श्रीम. हेबारे विजया दगडुजी","शिक्षक",62200,37320,6220,1350,107090,"As-18/6",0,0,200,106890],
 ["श्री. पाटील तुषार त्र्यंबक","शिक्षक",73300,43980,7330,1350,125960,"As-18/9",0,0,200,125760],
 ["श्री. पाटील विजय श्रीराम","व. अधीक्षक",68000,40800,6800,1350,116950,"As-18/7",0,0,200,116750],
 ["श्री. गायकवाड हिम्मत दगा","स्वयंपाकी",35000,21000,3500,1350,60850,"As-18/10",0,0,200,60650],
 ["श्रीम. गायकवाड मिनाबाई धर्मा","स्वयंपाकी",29900,17940,2990,1350,52180,"—",4784,0,200,47196],
 ["श्री. गांगुर्डे कै लास भिका","कामाठी",35100,21060,3510,1350,61020,"As-18/8",0,0,200,60820],
 ["श्री. ठाकरे सचिन प्रभाकर","मदतनीस",22100,13260,2210,1350,38920,"—",3536,0,200,35184]
 ],
 SECONDARY:[
 ["कोकणे राजेश चंद्रकांत","मुख्याध्यापक",72000,43200,7200,1350,123750,"MASXVIII/01",0,0,200,123550],
 ["गायकवाड सतीश सोनू","शिक्षक",73300,43980,7330,1350,125960,"MASXVIII/02",0,0,200,125760],
 ["मोरे शरद लक्ष्मण","शिक्षक",69100,41460,6910,1350,118820,"—",11056,0,200,107564],
 ["दाभाडे बलवंत त्र्यंबक","शिक्षक",69100,41460,6910,1350,118820,"—",11056,0,200,107564],
 ["चौरे कु णाल वसंत","शिक्षक",65100,39060,6510,1350,112020,"—",10416,0,200,101404],
 ["गांगुर्डे विलास वसंतराव","लिपीक",38300,22980,3830,1350,66460,"MASXVIII/03",0,0,200,66260],
 ["भदाणे प्रशांत अरुण","प्र. परिचर",37200,22320,3720,1350,64590,"MASXVIII/04",0,0,200,64390],
 ["पवार वाल्मिक धर्मा","शिपाई",31200,18720,3120,1350,54390,"MASXVIII/05",0,0,200,54190],
 ["काकु ळते गोकु ळ बारकू","शिपाई",29100,17460,2910,1350,50820,"MASXVIII/06",0,0,200,50620],
 ["गांगुर्डे अनिल हरिभाऊ","शिपाई",28500,17100,2850,1350,49800,"—",4560,0,200,45040],
 ["श्रीम. देवरे कल्पना वनाजी","स्वयंपाकी",32700,19620,3270,1350,56940,"MASXVIII/07",0,0,200,56740],
 ["पिंपळसे महेंद्र दशरथ","कामाठी",28500,17100,2850,1350,49800,"—",4560,0,200,45040]
 ]
};
function makeFixture(department_code,count){
 const source=sampleRows[department_code];
 const selected=source.slice(0,count??source.length);
 const lines=selected.map(([employeeNameMr,designation,basicPay,daAmount,hraAmount,taAmount,grossAmount,gpfAccountNumber,dcpsNpsAmount,ndstAmount,ptaxAmount,netSalary],i)=>({
  employeeOrder:i+1,employeeNameMr,designation,bankAccountNumber:"—",gpfAccountNumber,basicPay,gradePay:0,daAmount,hraAmount,taAmount,approvedDifferenceAmount:0,otherAllowancesAmount:0,grossAmount,gpfAmount:0,ndstAmount,dcpsNpsAmount,ptaxAmount,incomeTaxAmount:0,otherDeductionsAmount:0,groupInsuranceAmount:0,totalDeductions:grossAmount-netSalary,netSalary,rtgsAmount:netSalary,chequeAmount:0,salaryPayable:netSalary
 }));
 const roles=[...new Set(selected.map(x=>x[1]))];
 const roleSummaries=roles.map(role=>{const chosen=lines.filter(x=>x.designation===role);return{role_group_code:role,role_group_label_mr:role,gross_total:chosen.reduce((a,x)=>a+x.grossAmount,0),employee_count:chosen.length};});
 return {bill:{id:"sample-"+department_code+"-2026-12",salary_month:"2026-12",version_number:1,department_code,department_name:department_code,page2_note_snapshot:""},lines,roleSummaries,rateSnapshot:null};
}

test("rejects invalid and duplicate employee ordering",()=>{const f=makeFixture("PRIMARY",2);assert.throws(()=>renderMonthlySalaryBillPdf({...f,lines:[f.lines[0],f.lines[0]]},{devanagariFont,latinFont}),/duplicate employee order/);});
for(const [department,count] of [["PRIMARY",11],["SECONDARY",12]]) {
 test("renders supplied sample employee count for "+department,async()=>{
  const pdf=await renderMonthlySalaryBillPdf(makeFixture(department,count),{devanagariFont,latinFont});
  const path="/tmp/monthly-salary-sample-"+department.toLowerCase()+".pdf";fs.writeFileSync(path,pdf);
  const info=execFileSync("pdfinfo",[path],{encoding:"utf8"});
  assert.match(info,/Pages:\s+2/);
  const page1=execFileSync("pdftotext",["-f","1","-l","1",path,"-"],{encoding:"utf8"});
  const page2=execFileSync("pdftotext",["-f","2","-l","2",path,"-"],{encoding:"utf8"});
  assert.match(page1,/एकूण वेतन/);
  assert.match(page1,/Part 2 : कपात व खात्यावर जमा/);
  assert.match(page1,/Part 1 : पदनिहाय वेतन/);
  assert.match(page2,/टीप/);
  assert.doesNotMatch(page2,/मुख्याध्यापक\s+अधीक्षक|स्वाक्षरी/);
  assert.match(page1,department==="PRIMARY"?/श्री\. भदाणे साहेबराव दगा/:/कोकणे राजेश चंद्रकांत/);
 });
}
for(const department of ["PRIMARY","SECONDARY"]){
 test("blocks "+department+" 35-employee bill when two-page layout cannot fit legibly",()=>{
  assert.throws(()=>renderMonthlySalaryBillPdf(makeFixture(department,35),{devanagariFont,latinFont}),/Page 1 employee table exceeds capacity/);
 });
}
