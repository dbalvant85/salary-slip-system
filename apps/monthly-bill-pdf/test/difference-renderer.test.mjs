import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,unlinkSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {renderDifferenceBillPdf} from "../src/difference-renderer.mjs";

test("renders header-only cover, two employee tables per landscape page, department summaries, and grand summary",async()=>{
 const employees=Array.from({length:4},(_,i)=>({id:"e"+i,name:"कर्मचारी "+(i+1),department:i<2?"PRIMARY":"SECONDARY",designation:"शिक्षक",employeeOrder:i+1}));
 const rows=employees.flatMap(e=>["2026-06","2026-07"].map(month=>({
  employeeId:e.id,employeeName:e.name,department:e.department,designation:e.designation,month,
  drawnBasic:40000,dueBasic:42000,drawnGrade:0,dueGrade:0,drawnDaPercent:50,dueDaPercent:55,drawnDa:20000,dueDa:23100,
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
  assert.match(info,/Pages:\s+6/);
  const extracted=execFileSync("pdftotext",["-layout",path,"-"],{encoding:"utf8"});
  const cover=execFileSync("pdftotext",["-f","1","-l","1","-layout",path,"-"],{encoding:"utf8"});
  assert.match(cover,/Statement Showing the Difference of Pay and Allowances/);
  assert.match(cover,/कालावधी/);
  assert.doesNotMatch(cover,/शिक्षक|Total Arrears|70,800/);
  assert.doesNotMatch(cover,/शिक्षक|Total Arrears|70,800/);

  assert.match(extracted,/43,600/);
  assert.match(extracted,/70,800/);
  assert.match(extracted,/65,350/);
  assert.match(extracted,/G Pay/);
  assert.doesNotMatch(extracted,/Grade Pay/);
  assert.match(extracted,/Total Arrears/);
 }finally{unlinkSync(path);}
});


test("keeps two seven-month employee blocks within the landscape detail page",async()=>{
 const employees=Array.from({length:2},(_,i)=>({id:"e"+i,name:"कर्मचारी "+(i+1),department:i===0?"PRIMARY":"SECONDARY",designation:"मुख्याध्यापक",employeeOrder:i+1}));
 const months=["2026-06","2026-07","2026-08","2026-09","2026-10","2026-11","2026-12"];
 const rows=employees.flatMap(e=>months.map(month=>({
  employeeId:e.id,employeeName:e.name,department:e.department,designation:e.designation,month,
  drawnBasic:40000,dueBasic:42000,drawnGrade:0,dueGrade:0,drawnDaPercent:50,dueDaPercent:55,drawnDa:20000,dueDa:23100,
  drawnHra:4000,dueHra:4200,drawnTa:1350,dueTa:1500,basicDifference:2000,gradeDifference:0,
  daDifference:3100,hraDifference:200,taDifference:150,drawnTotal:65350,dueTotal:70800,difference:5450
 })));
 const pdf=await renderDifferenceBillPdf({from:"2026-06",to:"2026-12",employees,rows,
  positiveArrears:76300,recovery:0,netDifference:76300},{
  devanagariFont:readFileSync(new URL("../assets/NotoSansDevanagari-Regular.ttf",import.meta.url)),
  latinFont:readFileSync(new URL("../assets/NotoSans-Regular.ttf",import.meta.url))
 });
 const path="/tmp/difference-bill-seven-month-fit.pdf";writeFileSync(path,pdf);
 try{
  const info=execFileSync("pdfinfo",[path],{encoding:"utf8"});
  assert.match(info,/Pages:\s+5/);
  const extracted=execFileSync("pdftotext",["-f","2","-l","2","-layout",path,"-"],{encoding:"utf8"});
  assert.match(extracted,/क\S*चारी 1/);
  assert.match(extracted,/क\S*चारी 2/);
  assert.match(extracted,/क\S*चारी एकूण/);
  assert.match(extracted,/Total Arrears/);
  const bbox=execFileSync("pdftotext",["-f","2","-l","2","-bbox",path,"-"],{encoding:"utf8"});
  const page=bbox.match(/<page width="([0-9.]+)" height="([0-9.]+)">/);
  assert.ok(page,"detail page bounding box is present");
  const pageWidth=Number(page[1]),pageHeight=Number(page[2]);
  const words=[...bbox.matchAll(/<word xMin="([0-9.]+)" yMin="([0-9.]+)" xMax="([0-9.]+)" yMax="([0-9.]+)"/g)];
  assert.ok(words.length>100,"detail page text is extractable");
  for(const word of words){
   const [,x1,y1,x2,y2]=word.map(Number);
   assert.ok(x1>=0 && y1>=0 && x2<=pageWidth+0.5 && y2<=pageHeight+0.5,"detail text stays within the page");
  }
 }finally{unlinkSync(path);}
});
