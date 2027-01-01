import { renderMonthlySalaryBillPdf } from "../monthly-bill-pdf/src/renderer.mjs";
import devanagariAsset from "./assets/NotoSansDevanagari-Regular.ttf";
import latinAsset from "./assets/NotoSans-Regular.ttf";

const asBytes = asset => asset instanceof Uint8Array ? asset : new Uint8Array(asset);
const employees = [
  ["श्री. दाभाडे बलवंत त्र्यंबक","मुख्याध्यापक",77800,46680,7780,1350,"AS-TEST-01"],
  ["श्री. पाटील तुषार त्र्यंबक","शिक्षक",64100,38460,6410,1350,"AS-TEST-02"],
  ["श्री. मोरे संजय गणपत","शिक्षक",58300,34980,5830,1350,"AS-TEST-03"],
  ["श्री. जाधव विजय रामदास","शिक्षक",55200,33120,5520,1350,"AS-TEST-04"],
  ["श्री. निकम महेश बाळू","व. अधीक्षक",48900,29340,4890,1350,"AS-TEST-05"],
  ["श्री. पवार गणेश शंकर","शिक्षक",46200,27720,4620,1350,"AS-TEST-06"],
  ["श्री. शिंदे अमोल दत्तात्रय","शिक्षक",42100,25260,4210,1350,"AS-TEST-07"],
  ["श्री. गायकवाड राहुल अशोक","शिक्षक",39900,23940,3990,1350,"AS-TEST-08"],
  ["श्री. अहिरे नितीन बाळासाहेब","स्वयंपाकी",35400,21240,3540,1350,"AS-TEST-09"],
  ["श्री. सोनवणे संदीप नारायण","कामाठी",32100,19260,3210,1350,"AS-TEST-10"],
  ["श्री. बच्छाव प्रशांत नामदेव","मदतनीस",28600,17160,2860,1350,"AS-TEST-11"],
  ["श्री. पाटील सागर रमेश","शिक्षक",51200,30720,5120,1350,"AS-TEST-12"],
];
const lines = employees.map(([employeeNameMr,designation,basicPay,daAmount,hraAmount,taAmount,gpfAccountNumber], index) => {
  const grossAmount = basicPay + daAmount + hraAmount + taAmount;
  const ptaxAmount = 200;
  const totalDeductions = ptaxAmount;
  const netSalary = grossAmount - totalDeductions;
  return {
    employeeOrder:index+1,employeeNameMr,designation,bankAccountNumber:"1234567890"+String(index).padStart(2,"0"),gpfAccountNumber,
    basicPay,gradePay:0,daAmount,hraAmount,taAmount,approvedDifferenceAmount:0,otherAllowancesAmount:0,grossAmount,
    gpfAmount:0,ndstAmount:0,dcpsNpsAmount:0,ptaxAmount,incomeTaxAmount:0,otherDeductionsAmount:0,groupInsuranceAmount:0,
    totalDeductions,netSalary,rtgsAmount:netSalary,chequeAmount:0,salaryPayable:netSalary,
  };
});
const roleSummaries = [...new Set(lines.map(line=>line.designation))].map(label => {
  const group = lines.filter(line=>line.designation===label);
  return {role_group_code:label,role_group_label_mr:label,gross_total:group.reduce((n,line)=>n+line.grossAmount,0),employee_count:group.length};
});
const snapshot = {
  bill:{id:"worker-proof-2026-12",salary_month:"2026-12",version_number:1,department_code:"PRIMARY",department_name:"प्राथमिक",page2_note_snapshot:""},
  lines,roleSummaries,
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ok:true,runtime:"cloudflare-workers",renderer:"monthly-bill-pdf"});
    if (url.pathname !== "/proof.pdf") return new Response("Not found",{status:404});
    try {
      const started = performance.now();
      const pdf = await renderMonthlySalaryBillPdf(snapshot,{
        devanagariFont:asBytes(devanagariAsset),
        latinFont:asBytes(latinAsset),
      });
      const renderMs = performance.now()-started;
      return new Response(pdf,{
        headers:{
          "content-type":"application/pdf",
          "content-disposition":'inline; filename="monthly-salary-worker-proof.pdf"',
          "cache-control":"no-store",
          "content-length":String(pdf.byteLength),
          "x-render-duration-ms":renderMs.toFixed(2),
        },
      });
    } catch(error) {
      return Response.json({ok:false,error:error instanceof Error?error.message:String(error)},{status:500});
    }
  },
};
