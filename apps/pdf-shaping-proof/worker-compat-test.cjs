const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");

const root = __dirname;
const output = path.join(root, "artifacts");
fs.mkdirSync(output, { recursive: true });
const pdfPath = path.join(output, "monthly-salary-worker-proof.pdf");
const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const runtimeMode = process.env.WORKER_REMOTE === "1" ? "--remote" : "--local";
const server = spawn(process.execPath, [
  wrangler, "dev", "--config", path.join(root, "wrangler.worker.toml"),
  runtimeMode, "--ip", "127.0.0.1", "--port", "8787", "--log-level", "error"
], {
  cwd: root,
  env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  stdio: ["ignore", "pipe", "pipe"],
});

let logs = "";
server.stdout.on("data", chunk => { logs += chunk.toString(); });
server.stderr.on("data", chunk => { logs += chunk.toString(); });

async function waitForWorker() {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error("Wrangler exited early.\n" + logs);
    try {
      const response = await fetch("http://127.0.0.1:8787/health");
      if (response.ok) {
        const health = await response.json();
        assert.equal(health.runtime, "cloudflare-workers");
        assert.equal(health.renderer, "monthly-bill-pdf");
        return;
      }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error("Cloudflare Worker did not become ready.\n" + logs);
}

(async () => {
  try {
    await waitForWorker();
    const response = await fetch("http://127.0.0.1:8787/proof.pdf");
    if (!response.ok) throw new Error("Worker PDF endpoint failed: " + await response.text());
    assert.match(response.headers.get("content-type") || "", /application\/pdf/);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.length > 10000, "Worker PDF output must contain embedded fonts and bill content");
    fs.writeFileSync(pdfPath, bytes);

    const info = execFileSync("pdfinfo", [pdfPath], { encoding: "utf8" });
    assert.match(info, /Pages:\s+2/, "Worker PDF must contain exactly two pages");
    assert.match(info, /Page size:\s+841\.89 x 595\.28 pts \(A4\)/, "Worker PDF must use A4 landscape pages");

    const page1 = execFileSync("pdftotext", ["-f", "1", "-l", "1", pdfPath, "-"], { encoding: "utf8" });
    const page2 = execFileSync("pdftotext", ["-f", "2", "-l", "2", pdfPath, "-"], { encoding: "utf8" });
    for (const fixture of [
      "मासिक पगार पत्रक",
      "श्रीभिमाशंकर प्राथमिक आश्रमशाळा",
      "श्री. दाभाडे बलवंत त्र्यंबक",
      "श्री. पाटील तुषार त्र्यंबक",
      "एकूण वेतन",
      "Part 1 : पदनिहाय वेतन",
      "Part 2 : कपात व खात्यावर जमा",
    ]) assert.ok(page1.includes(fixture), "Worker Page 1 extraction mismatch: " + fixture);
    assert.ok(page2.includes("टीप"), "Worker Page 2 note must be present");
    assert.ok(page2.includes("श्री. दाभाडे बलवंत त्र्यंबक"), "Worker Page 2 must include the first employee name");
    assert.ok(page2.includes("श्री. पाटील सागर रमेश"), "Worker Page 2 must include the twelfth employee name");

    const fonts = execFileSync("pdffonts", [pdfPath], { encoding: "utf8" });
    assert.match(fonts, /yes\s+yes\s+yes/, "Worker PDF fonts must be embedded, subsetted and Unicode-mapped");
    execFileSync("pdftoppm", ["-png", "-r", "150", pdfPath, path.join(output, "worker-page")]);
    console.log(JSON.stringify({
      result: "CLOUDFLARE_WORKERS_MONTHLY_BILL_RENDERER_PASSED",
      pdf: pdfPath,
      bytes: bytes.length,
      pages: 2,
      extractedTextChecks: 8,
      employees: 12,
      renderDurationMs: Number(response.headers.get("x-render-duration-ms") || 0),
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
