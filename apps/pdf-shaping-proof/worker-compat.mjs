import { renderMonthlySalaryBillPdf } from "../monthly-bill-pdf/src/renderer.mjs";
import devanagariAsset from "./assets/NotoSansDevanagari-Regular.ttf";
import latinAsset from "./assets/NotoSans-Regular.ttf";

const asBytes = asset => asset instanceof Uint8Array ? asset : new Uint8Array(asset);

const snapshot = {
  bill: {
    id: "worker-proof-2026-12",
    salary_month: "2026-12",
    version_number: 1,
    department_code: "PRIMARY",
    department_name: "प्राथमिक",
    page2_note_snapshot: "",
  },
  lines: [
    {
      employeeOrder: 1,
      employeeNameMr: "श्री. दाभाडे बलवंत त्र्यंबक",
      designation: "मुख्याध्यापक",
      bankAccountNumber: "123456789012",
      gpfAccountNumber: "AS-TEST-01",
      basicPay: 77800, gradePay: 0, daAmount: 46680, hraAmount: 7780, taAmount: 1350,
      approvedDifferenceAmount: 0, otherAllowancesAmount: 0, grossAmount: 133610,
      gpfAmount: 0, ndstAmount: 0, dcpsNpsAmount: 0, ptaxAmount: 200, incomeTaxAmount: 0,
      otherDeductionsAmount: 0, groupInsuranceAmount: 0, totalDeductions: 200,
      netSalary: 133410, rtgsAmount: 133410, chequeAmount: 0, salaryPayable: 133410,
    },
    {
      employeeOrder: 2,
      employeeNameMr: "श्री. पाटील तुषार त्र्यंबक",
      designation: "शिक्षक",
      bankAccountNumber: "123456789013",
      gpfAccountNumber: "AS-TEST-02",
      basicPay: 64100, gradePay: 0, daAmount: 38460, hraAmount: 6410, taAmount: 1350,
      approvedDifferenceAmount: 0, otherAllowancesAmount: 0, grossAmount: 110320,
      gpfAmount: 0, ndstAmount: 0, dcpsNpsAmount: 0, ptaxAmount: 200, incomeTaxAmount: 0,
      otherDeductionsAmount: 0, groupInsuranceAmount: 0, totalDeductions: 200,
      netSalary: 110120, rtgsAmount: 110120, chequeAmount: 0, salaryPayable: 110120,
    },
  ],
  roleSummaries: [
    { role_group_code: "HEADMASTER", role_group_label_mr: "मुख्याध्यापक", gross_total: 133610, employee_count: 1 },
    { role_group_code: "TEACHER", role_group_label_mr: "शिक्षक", gross_total: 110320, employee_count: 1 },
  ],
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, runtime: "cloudflare-workers", renderer: "monthly-bill-pdf" });
    }
    if (url.pathname !== "/proof.pdf") return new Response("Not found", { status: 404 });
    try {
      const pdf = await renderMonthlySalaryBillPdf(snapshot, {
        devanagariFont: asBytes(devanagariAsset),
        latinFont: asBytes(latinAsset),
      });
      return new Response(pdf, {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": 'inline; filename="monthly-salary-worker-proof.pdf"',
          "cache-control": "no-store",
          "content-length": String(pdf.byteLength),
        },
      });
    } catch (error) {
      return Response.json({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }, { status: 500 });
    }
  },
};
