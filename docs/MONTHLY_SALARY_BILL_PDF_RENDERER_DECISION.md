# Monthly Salary Bill PDF Renderer — Technical Decision

Status: selected implementation direction; no renderer is considered production-ready until its output passes the contract tests.

## Decision

Do not convert the existing HTML preview into a raster-only PDF. The final salary bill must preserve legible Marathi text and should support text selection/search where the PDF technology permits it.

Use a deterministic PDFKit-based vector renderer (through a browser-compatible PDFMake integration) with a locally bundled, licensed Noto Sans Devanagari font. PDF generation must use the immutable API PDF-data snapshot. The renderer must explicitly register the font and use it for every Marathi text run. Do not depend on Google Fonts or another runtime font CDN.

## Why this direction

- The current `SalaryBillPdf.tsx` is a print-oriented HTML preview and does not generate PDF bytes.
- The current stylesheet imports Noto Sans Devanagari from Google Fonts, so output currently depends on an external runtime font.
- DOM overflow checks and browser Print / Save as PDF cannot supply an application-controlled PDF byte stream, page hashes, or an archive verification record.
- A raster-only canvas export would make Marathi appearance more predictable but would sacrifice selectable/searchable text and can create large, blurry output. It is not accepted as the default final document path.
- A vector PDF renderer can embed a font and expose actual PDF bytes for structural checks and hashing. Marathi shaping must still be proven with real glyph and conjunct tests; library choice alone is not proof.

## Implementation requirements

1. Pin compatible renderer and font package versions and commit the package lockfile update.
2. Bundle the font locally. Record its upstream license and attribution in the repository.
3. Verify font registration and embedding from generated PDF bytes; fail closed if font embedding cannot be confirmed.
4. Build both page templates from the same immutable `SalaryBillPdfData` payload and preserve employee order.
5. Use explicit A4 landscape page dimensions and fixed page breaks; produce exactly two pages.
6. Add Marathi shaping fixtures covering मात्रा, जोडाक्षरे, रेफ, र्‍य, and representative role/employee labels. Compare extracted text and visual render output.
7. Add automated PDF checks for page count, page dimensions/orientation, font embedding, required headings, employee count/order, and financial reconciliation.
8. Compute whole-file SHA-256 after successful validation. Compute page-specific hashes from canonical page render payloads and record the hash algorithm and canonicalization version.
9. Upload the exact validated PDF bytes to Google Drive, download them again, and verify byte length and whole-file SHA-256 before recording the archive as VERIFIED.
10. Keep Final Lock blocked until the verified archive is bound to the exact bill-run ID, version, and snapshot digest.

## Explicitly rejected shortcuts

- Treating two HTML page nodes as proof of a two-page PDF.
- Treating `window.print()` or a browser dialog as an archived PDF.
- Accepting non-empty page hashes without a verified archive record.
- Runtime-only Google Fonts dependency.
- Raster-only PDF as the default final output.
- Re-rendering an old bill from current employee or pay data.
- Modifying the Difference Bill module.

## Delivery sequence

A. Add local font with license and build-time checks.
B. Implement the vector PDF renderer and deterministic two-page layout.
C. Add PDF structure, font, text, page, and financial verification tests.
D. Add Google Drive upload/download verification and immutable archive metadata.
E. Strengthen Final Lock to require the verified archive association.
F. Integrate review, preview, download, and history actions in Web and Android.

Do not enable Final Lock against an incomplete stage.
