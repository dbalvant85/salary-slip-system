# Marathi PDF shaping proof

This isolated Node 22 harness checks the exact PDFKit-resolved Fontkit instance, registers its IndicShaper, embeds the locally installed Noto Sans Devanagari font, and generates a two-page A4 landscape PDF.

## Run

```sh
npm install
npm test
```

The test asserts:
- PDFKit and the registered Fontkit/IndicShaper resolve from the same dependency tree.
- The local Noto Sans Devanagari WOFF2 asset is present.
- The generated PDF has exactly two A4 landscape pages.
- Every authored Marathi/Latin/numeral fixture survives PDF text extraction.
- The PDF reports an embedded, subsetted font with a Unicode mapping.
- Both pages are rasterized for visual review.

The workflow uploads the PDF and page images as the `marathi-pdf-shaping-proof` artifact.

**Important:** passing structural checks and text extraction does not certify correct visual shaping. A reviewer must inspect both rendered page images and the PDF in at least two independent viewers against a browser-shaped reference. Production PDF rendering remains blocked until that visual review passes. If the actual PDFKit-resolved Fontkit version lacks the public IndicShaper API, the test intentionally fails rather than silently using fallback shaping.

Font package: `@fontsource/noto-sans-devanagari` 5.3.2, SIL Open Font License 1.1.
Renderer packages are pinned exactly in `package.json`; the workflow generates and uses the lockfile before installation.
