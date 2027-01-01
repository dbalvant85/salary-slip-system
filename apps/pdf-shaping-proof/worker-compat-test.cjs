const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { execFileSync } = require("node:child_process");

const root = __dirname;
const output = path.join(root, "artifacts");
fs.mkdirSync(output, { recursive: true });
const pdfPath = path.join(output, "marathi-worker-proof.pdf");
const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const server = spawn(process.execPath, [
  wrangler, "dev", "--config", path.join(root, "wrangler.worker.toml"),
  "--local", "--ip", "127.0.0.1", "--port", "8787", "--log-level", "error"
], {
  cwd: root,
  env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  stdio: ["ignore", "pipe", "pipe"],
});

let logs = "";
server.stdout.on("data", (chunk) => { logs += chunk.toString(); });
server.stderr.on("data", (chunk) => { logs += chunk.toString(); });

async function waitForWorker() {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error("Wrangler exited early.\n" + logs);
    try {
      const response = await fetch("http://127.0.0.1:8787/health");
      if (response.ok) {
        const health = await response.json();
        assert.equal(health.runtime, "cloudflare-workers");
        assert.equal(health.pdfkit, "0.21.0");
        assert.equal(health.fontkit, "3.1.1");
        return;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Cloudflare Worker did not become ready.\n" + logs);
}

(async () => {
  try {
    await waitForWorker();
    const response = await fetch("http://127.0.0.1:8787/proof.pdf");
    assert.equal(response.status, 200, "Worker PDF endpoint must succeed: " + await response.clone().text());
    assert.match(response.headers.get("content-type") || "", /application\/pdf/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.length > 10000, "Worker PDF output must contain the embedded fonts and page content");
    fs.writeFileSync(pdfPath, bytes);

    const info = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
    assert.match(info, /Pages:\s+2/, "Worker PDF must contain exactly two pages");
    assert.match(info, /Page size:\s+841\.89 x 595\.28 pts \(A4\)/, "Worker PDF must use A4 landscape pages");
    const extracted = execFileSync("pdftotext", [pdfPath, "-"], { encoding: "utf8" });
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
    for (const fixture of fixtures) {
      assert.ok(extracted.includes(fixture), "Worker PDF ActualText extraction mismatch: " + fixture);
    }
    const fonts = execFileSync("pdffonts", [pdfPath], { encoding: "utf8" });
    assert.match(fonts, /yes\s+yes\s+yes/, "Worker PDF fonts must be embedded, subsetted and Unicode-mapped");
    execFileSync("pdftoppm", ["-png", "-r", "150", pdfPath, path.join(output, "worker-page")]);
    console.log(JSON.stringify({
      result: "CLOUDFLARE_WORKERS_RUNTIME_PDFKIT_FONTKIT_PASSED",
      pdf: pdfPath,
      bytes: bytes.length,
      pages: 2,
      extractedTextChecks: fixtures.length,
      embeddedFontReport: fonts.trim(),
    }, null, 2));
  } catch (error) {
    console.error(error);
    console.error(logs);
    process.exitCode = 1;
  } finally {
    server.kill("SIGTERM");
  }
})();
