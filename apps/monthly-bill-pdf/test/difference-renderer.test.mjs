import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,unlinkSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {renderDifferenceBillPdf} from "../src/difference-renderer.mjs";

test("renders header-only cover, two employee tables per landscape page, department summaries, and grand summary",async()=>{
 const employees=Array.from({length:4},(_,i)=>({id:"e"+i,name:"कर्मचारी "+(i+1),department:i<2?"PRIMARY":"SECONDARY",designation:"शिक्षक",employeeOrder:i+1}));
 const rows=employees.flatMap(e=>["2026-06","2026-07"].map(month=>({
  employeeId:e.id,employeeName:e.name,department:e.department,designation:e.designation,month,
  drawnBasic:40000,dueBasic:42000,drawnGrade:0,dueGrade:0,drawnDa:20000,dueDa:23100,
  drawnHra:4000,dueHra:4200,drawnTa:1350,dueTa:1500,basicDifference:2000,gradeDifference:0,
  daDifference:3100,hraDifference:200,taDifference:150,drawnTotal:65350,dueTotal:70800,difference:5450
 })));
 const pdf=await renderDifferenceBillPdf({from:"2026-06",to:"2026-07",employees,rows,
  totals:{basic:16000,grade:0,da:24800,hra:1600,ta:1200,difference:43600},
  positiveArrears:43600,recovery:0,netDifference:43600},{
  devanagariFont:readFileSync(new URL("../assets/NotoSansDevanagari-Regular.ttf",import.meta.url)),
  latinFont:readFileSync(new URL("../assets/NotoSans-Regular.ttf",import.meta.url))
 });
 assert.ok(pdf.length>1000);
 assert.equal(new TextDecoder().decode(pdf.slice(0,4)),"%PDF");
 const path="/tmp/difference-bill-renderer-test.pdf";writeFileSync(path,pdf);writeFileSync("/tmp/difference-bill-sample.pdf",pdf);
 try{
  const info=execFileSync("pdfinfo",[path],{encoding:"utf8"});
  assert.match(info,/Page size:\s+841\.89 x 595\.28 pts \(A4\)/);
  assert.match(info,/Pages:\\s+6/);
  const extracted=execFileSync("pdftotext",["-layout",path,"-"],{encoding:"utf8"});
  assert.match(extracted,/प्राथमिक विभाग — वेतन फरक सारांश/);
  assert.match(extracted,/माध्यमिक विभाग — वेतन फरक सारांश/);
  assert.match(extracted,/विभागनिहाय आर्थिक सारांश/);
  assert.match(extracted,/Negative Difference \/ Recovery/);
  assert.match(extracted,/Consolidated Grand Total/);
 }finally{unlinkSync(path);}
});
