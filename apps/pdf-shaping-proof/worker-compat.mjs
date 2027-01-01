import PDFDocument, { registerStdFonts } from "pdfkit";
import Helvetica from "pdfkit/standard-fonts/Helvetica";
import * as fontkit from "fontkit";
import { IndicShaper } from "fontkit/shapers/IndicShaper";
import devanagariAsset from "./assets/NotoSansDevanagari-Regular.ttf";
import latinAsset from "./assets/NotoSans-Regular.ttf";

registerStdFonts(Helvetica);
fontkit.registerShaper(IndicShaper);

const asBytes = (asset) => asset instanceof Uint8Array ? asset : new Uint8Array(asset);

const fixtures = [
  "श्रीभिमाशंकर प्राथमिक आश्रमशाळा",
  "महागाई भत्ता आणि घरभाडे",
  "कर्मचारी नाव आणि हुद्दा",
  "किर्द खतावणी — एकूण वेतन",
  "क्ष त्र ज्ञ स्त्र द्ध",
  "प्र. परिचर आणि व. अधीक्षक",
  "फेब्रुवारी २०२७ — ₹ १,२५,६७८",
  "कर्मचाऱ्यांचे मूळ वेतन, ग्रेड पे, कपात व खात्यावर जमा",
  "अंक: 1234567890 | Sevarth ID: 15ABC123",
  "मात्रा: कि, की, कु, कू, के, कै, को, कौ; रेफ: र्क, र्त, र्थ",
];

async function createProofPdf() {
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 42,
    compress: false,
    tagged: true,
    lang: "mr-IN",
  });
  doc.registerFont("NotoDevanagari", asBytes(devanagariAsset));
  doc.registerFont("NotoLatin", asBytes(latinAsset));

  const chunks = [];
  const collect = (async () => {
    for await (const chunk of doc) chunks.push(chunk);
  })();

  const drawLine = (line, size = 16) => {
    doc.markContent("Span", { actual: line, lang: "mr-IN" });
    const runs = line.match(/[\u0900-\u097F]+|[^\u0900-\u097F]+/gu) || [line];
    runs.forEach((run, index) => {
      const isDevanagari = /[\u0900-\u097F]/u.test(run);
      doc.font(isDevanagari ? "NotoDevanagari" : "NotoLatin")
        .fontSize(size)
        .text(run, { continued: index < runs.length - 1, lineGap: 8 });
    });
    doc.endMarkedContent();
    doc.moveDown(0.5);
  };

  doc.font("NotoLatin").fontSize(17).text("Marathi PDF Shaping Proof — Page 1", { underline: true });
  doc.moveDown();
  fixtures.slice(0, 5).forEach((line) => drawLine(line));
  doc.addPage({ size: "A4", layout: "landscape", margin: 42 });
  doc.font("NotoLatin").fontSize(17).text("Marathi PDF Shaping Proof — Page 2", { underline: true });
  doc.moveDown();
  fixtures.slice(5).forEach((line) => drawLine(line));
  doc.end();

  await collect;
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, runtime: "cloudflare-workers", pdfkit: "0.21.0", fontkit: "3.1.1" });
    }
    if (url.pathname !== "/proof.pdf") return new Response("Not found", { status: 404 });
    try {
      const pdf = await createProofPdf();
      return new Response(pdf, {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": 'inline; filename="marathi-worker-proof.pdf"',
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
