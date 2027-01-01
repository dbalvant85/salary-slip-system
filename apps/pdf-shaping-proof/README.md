# Marathi PDF shaping proof

This isolated Node 22 harness tests PDFKit 0.21.0 with its resolved Fontkit 3.1.1 IndicShaper, local Noto Sans Devanagari and Noto Sans Latin TTF fonts, and PDF marked-content `ActualText` spans.

## Run

```sh
npm install
npm test
```

The workflow fetches both pinned Noto fonts from the same immutable Noto repository commit and retains the OFL license.

The test checks:
- PDFKit and the registered Fontkit/IndicShaper resolve from the same dependency tree.
- Devanagari and Latin fallback font assets are present.
- Every fixture is rendered inside a marked-content Span with its original Unicode string as `ActualText`.
- The PDF has exactly two A4 landscape pages.
- Every original Marathi, Latin, numeral and currency fixture is returned exactly by Poppler text extraction.
- All used fonts are embedded, subsetted and Unicode-mapped.
- Both pages are rasterized for visual review.

The workflow uploads the PDF and page images as the `marathi-pdf-shaping-proof` artifact.

**Important:** passing structural and text checks does not certify correct visual shaping. A reviewer must inspect both rendered pages and compare the output in at least two independent PDF viewers against a browser-shaped reference. Production PDF rendering remains blocked until visual review passes.

Font assets: Noto Sans Devanagari Regular TTF and Noto Sans Regular TTF, fetched from the pinned `notofonts/noto-fonts` commit in CI with its OFL license.
