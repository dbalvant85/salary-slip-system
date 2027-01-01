const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');

const root = __dirname;
const pdfkitEntry = require.resolve('pdfkit');
const pdfkitRequire = createRequire(pdfkitEntry);
const fontkitEntry = pdfkitRequire.resolve('fontkit');
const fontkit = pdfkitRequire('fontkit');
const { IndicShaper } = pdfkitRequire('fontkit/shapers/IndicShaper');
const PDFDocument = require('pdfkit');

assert.equal(typeof fontkit.registerShaper, 'function');
assert.equal(typeof IndicShaper, 'function');
fontkit.registerShaper(IndicShaper);

const devanagariFont = path.join(root, 'assets', 'NotoSansDevanagari-Regular.ttf');
const latinFont = path.join(root, 'assets', 'NotoSans-Regular.ttf');
assert.ok(fs.existsSync(devanagariFont), 'Devanagari font must exist');
assert.ok(fs.existsSync(latinFont), 'Latin fallback font must exist');

function packageVersion(entry, expectedName) {
  let dir = path.dirname(entry);
  while (dir !== path.dirname(dir)) {
    const manifest = path.join(dir, 'package.json');
    if (fs.existsSync(manifest)) {
      const parsed = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      if (parsed.name === expectedName) return parsed.version;
    }
    dir = path.dirname(dir);
  }
  throw new Error('Cannot locate ' + expectedName + ' package version');
}

const fixtures = [
  'श्रीभिमाशंकर प्राथमिक आश्रमशाळा',
  'महागाई भत्ता आणि घरभाडे',
  'कर्मचारी नाव आणि हुद्दा',
  'किर्द खतावणी — एकूण वेतन',
  'क्ष त्र ज्ञ स्त्र द्ध',
  'प्र. परिचर आणि व. अधीक्षक',
  'फेब्रुवारी २०२७ — ₹ १,२५,६७८',
  'कर्मचाऱ्यांचे मूळ वेतन, ग्रेड पे, कपात व खात्यावर जमा',
  'अंक: 1234567890 | Sevarth ID: 15ABC123',
  'मात्रा: कि, की, कु, कू, के, कै, को, कौ; रेफ: र्क, र्त, र्थ',
];

const output = path.join(root, 'artifacts');
fs.mkdirSync(output, { recursive: true });
const pdfPath = path.join(output, 'marathi-shaping-proof.pdf');
const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 42, compress: false });
const stream = fs.createWriteStream(pdfPath);
doc.pipe(stream);
doc.registerFont('NotoDevanagari', devanagariFont);
doc.registerFont('NotoLatin', latinFont);

function drawActualTextLine(line, size = 16) {
  doc.markContent('Span', { actual: line, lang: 'mr-IN' });
  const runs = line.match(/[^\u0900-\u097F]*[\u0900-\u097F]+[^\u0900-\u097F]*/gu) || [line];
  let consumed = '';
  for (const run of runs) {
    const index = line.indexOf(run, consumed.length);
    if (index > consumed.length) {
      const gap = line.slice(consumed.length, index);
      doc.font('NotoLatin').fontSize(size).text(gap, { continued: true, lineGap: 8 });
    }
    const isDevanagari = /[\u0900-\u097F]/u.test(run);
    doc.font(isDevanagari ? 'NotoDevanagari' : 'NotoLatin')
      .fontSize(size)
      .text(run, { continued: true, lineGap: 8 });
    consumed = line.slice(0, index + run.length);
  }
  if (consumed.length < line.length) {
    doc.font('NotoLatin').fontSize(size).text(line.slice(consumed.length), { continued: true });
  }
  // End the continued text flow before closing the marked-content span.
  doc.text('', { continued: false });
  doc.endMarkedContent();
}

doc.font('NotoLatin').fontSize(17).text('Marathi PDF Shaping Proof — Page 1', { underline: true });
doc.moveDown();
fixtures.slice(0, 5).forEach((line) => drawActualTextLine(line));
doc.addPage({ size: 'A4', layout: 'landscape', margin: 42 });
doc.font('NotoLatin').fontSize(17).text('Marathi PDF Shaping Proof — Page 2', { underline: true });
doc.moveDown();
fixtures.slice(5).forEach((line) => drawActualTextLine(line));
doc.end();

stream.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
stream.on('finish', () => {
  try {
    const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    assert.match(info, /Pages:\\s+2/, 'PDF must contain exactly two pages');
    assert.match(info, /Page size:\\s+841\\.89 x 595\\.28 pts \\(A4\\)/, 'PDF must use A4 landscape pages');
    const extracted = execFileSync('pdftotext', [pdfPath, '-'], { encoding: 'utf8' });
    console.log('PDFTOTEXT_OUTPUT_JSON=' + JSON.stringify(extracted));
    for (const line of fixtures) {
      assert.ok(extracted.includes(line), 'ActualText extraction mismatch: ' + line);
    }
    const fonts = execFileSync('pdffonts', [pdfPath], { encoding: 'utf8' });
    assert.match(fonts, /yes\\s+yes\\s+yes/, 'Fonts must be embedded, subsetted and Unicode-mapped');
    const renderPrefix = path.join(output, 'page');
    execFileSync('pdftoppm', ['-png', '-r', '150', pdfPath, renderPrefix]);
    console.log(JSON.stringify({
      result: 'STRUCTURAL_AND_ACTUALTEXT_CHECKS_PASSED_VISUAL_REVIEW_REQUIRED',
      pdf: pdfPath,
      pdfkitVersion: packageVersion(pdfkitEntry, 'pdfkit'),
      fontkitVersion: packageVersion(fontkitEntry, 'fontkit'),
      registeredShaper: IndicShaper.name,
      fonts: [path.basename(devanagariFont), path.basename(latinFont)],
      pages: 2,
      fixtures: fixtures.length,
      extractedTextChecks: fixtures.length,
      embeddedFontReport: fonts.trim(),
      renderedPages: [renderPrefix + '-1.png', renderPrefix + '-2.png']
    }, null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
});
