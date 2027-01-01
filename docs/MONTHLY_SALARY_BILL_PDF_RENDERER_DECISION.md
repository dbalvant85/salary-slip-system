# Monthly Salary Bill PDF Renderer — Technical Decision

Status: selected implementation direction, subject to an automated Marathi-shaping proof before production use.

## Decision

Use PDFKit with its Fontkit integration and explicitly register Fontkit's IndicShaper for Devanagari. Bundle a licensed, local Noto Sans Devanagari font. Do not use PDFMake as the selected renderer unless it independently proves the same Indic shaping requirements.

Fontkit documents specialized shapers, including IndicShaper, and its `font.layout()` API returns shaped glyphs and positions. PDFKit uses Fontkit for embedded fonts. The integration must be tested end-to-end: the existence of an Indic shaper in Fontkit does not by itself prove that the exact PDFKit build and dependency version registers and uses it correctly.

## Why this direction

- The current `SalaryBillPdf.tsx` is a print-oriented HTML preview and does not generate PDF bytes.
- The current stylesheet imports Noto Sans Devanagari from Google Fonts, so it depends on an external runtime font.
- DOM overflow checks and browser Print / Save as PDF cannot supply application-controlled PDF bytes, page hashes, or an archive verification record.
- A raster-only canvas export is not accepted as the default because it sacrifices selectable/searchable text and can create large, blurry output.
- Fontkit exposes an Indic shaping engine, including Devanagari script support, glyph substitution and positioning. PDFKit integrates Fontkit for font layout and embedding. This is a promising vector-PDF path, but it must pass the actual output tests below before it can be used for salary bills.

## Mandatory Marathi shaping proof

Before implementing the production bill layout:

1. Pin exact compatible PDFKit and Fontkit versions.
2. Explicitly register Fontkit's IndicShaper for Devanagari in the same runtime used by the PDF renderer. Confirm the dependency graph does not silently resolve an older Fontkit without this shaper.
3. Generate a small two-page test PDF using the actual Noto Sans Devanagari font asset and the production PDFKit code path.
4. Include fixtures covering मात्रा reordering, half forms, रेफ, जोडाक्षरे (क्ष, त्र, ज्ञ, स्त्र, द्ध), mixed Marathi/Latin/numerals, and representative names/designations.
5. Render the generated PDF in at least two independent PDF viewers and visually compare every fixture against a browser-shaped reference.
6. Inspect the PDF to confirm the font is embedded and the text extraction/search layer is usable. If shaping is correct visually but text extraction is not, document and resolve the Unicode mapping before approval.
7. If any fixture fails, stop. Do not fall back silently to PDFMake, unshaped PDFKit text, or raster-only pages. Re-evaluate a renderer with a proven HarfBuzz integration.

## Rendering contract

1. Use the two authored salary bill page templates, one page 1 and one page 2, in A4 landscape.
2. Render only from the immutable API PDF-data snapshot. Never rebuild an old bill from current employee master, pay history, or rates.
3. Wait for the local font to load and verify all required Marathi glyphs are present.
4. Produce exactly two A4-landscape pages. If either page overflows or cannot be captured, block export and report the failing page.
5. Verify the generated PDF structure and page count from the actual PDF bytes. DOM node count or CSS overflow checks alone are not PDF verification.
6. Calculate SHA-256 of the complete PDF bytes after successful validation. Calculate page-specific hashes from canonical page-render payloads and record the algorithm and canonicalization version.
7. Keep source data and rendered output tied to the same bill-run ID, version, and snapshot digest.

## Google Drive archive protocol

Reuse the existing Google Drive OAuth credential store and Drive API integration; do not introduce a paid storage service.

1. Require an authenticated administrator session for archive creation and retrieval.
2. Upload the exact validated PDF bytes as an actual PDF file, with a unique non-reused name containing department, salary month, bill version, and bill-run identifier.
3. Store only Drive file ID, byte length, MIME type, whole-PDF SHA-256, page hashes, bill-run ID, bill version, snapshot digest, verification status, and timestamps in D1. Never store employee account values in archive metadata.
4. Download the just-uploaded file and verify byte length, MIME type, whole-PDF SHA-256, PDF signature, and two-page A4-landscape structure. Upload success alone is not verification.
5. Insert an immutable archive row only after download verification succeeds.
6. If upload or download verification fails, do not create a verified archive row and do not permit Final Lock.

## Final Lock gate

Final Lock must query the archive record by exact bill-run ID and require:

- Archive status VERIFIED and Drive file ID present.
- Positive byte length and valid whole-PDF SHA-256.
- Matching bill version and immutable snapshot digest.
- Two valid page hashes and verified two-page A4-landscape metadata.
- All eight existing approval checklist items pass.
- Administrator confirmation and PIN verification succeed.

The lock transaction must re-check archive association and bill status in the same atomic transition that writes lock and audit events. Hash presence on `salary_bill_runs` alone is insufficient.

## Failure and recovery

- Any upload/download failure, hash mismatch, invalid PDF, page-count/orientation mismatch, shaping failure, or snapshot mismatch blocks Final Lock.
- Retry must not overwrite a verified Drive file or archive row.
- Never include PINs, OAuth tokens, employee bank/GPF account values, or secrets in logs or API errors.

## Required automated tests

- Reject non-PDF bytes, empty files, and PDFs with other than two pages.
- Reject pages that are not A4 landscape.
- Verify the Marathi shaping fixtures and embedded font.
- Verify whole-file and page-payload hashes against independently computed values.
- Reject a Drive download whose bytes differ from the uploaded bytes.
- Reject duplicate or mismatched bill-run/version/snapshot associations.
- Prove Final Lock is rejected when hashes exist but no verified archive row exists.
- Prove Final Lock succeeds only with a matching verified archive and all eight checklist items.
- Prove locked bill and archive cannot be overwritten or deleted through application APIs.

## Delivery sequence

A. Prove PDFKit + Fontkit IndicShaper on the actual build/runtime and pin dependencies.
B. Add local font assets with license and glyph coverage checks.
C. Implement deterministic two-page vector PDF layout and structural/financial tests.
D. Add Google Drive upload/download verification and immutable archive metadata.
E. Strengthen Final Lock to require verified archive association.
F. Integrate review, preview, download, and history actions in Web and Android.

Do not enable Final Lock against an incomplete stage.
