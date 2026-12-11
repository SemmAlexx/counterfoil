# Architecture

```mermaid
flowchart LR
  UI[React review workspace] -->|loopback / bounded bytes| API[Node HTTP boundary]
  API --> Queue[Serial local extraction queue]
  Queue --> PDF[PDF.js rasterizer]
  PDF --> OCR[Tesseract.js English OCR]
  Queue -->|PNG pixels| OCR
  OCR --> Parser[Label parser / observed spatial rows]
  Parser --> DB[(Private SQLite workspace)]
  UI --> Review[Versioned human review]
  Review --> Match[Integer cents / duplicate / three-way checks]
  Match -->|atomic approval and allocation| DB
  DB --> Export[Approved CSV / evidence JSON]
```

`server/ocr.mjs` uses installed PDF.js, canvas and Tesseract.js packages. PDF pages
are rasterized at scale 2, then processed as pixels by the same OCR path as PNG
files. The English model lives in the pinned installed language-data package.
There is no external model service or API credential. OCR fragments that share a
baseline are joined spatially to handle column segmentation; observed text is not
replaced with expected fixture values. Both raw fragments and assembled rows stay
in the evidence, with normalized page coordinates.

`server/domain.mjs` extracts supported labels, validates amounts and constructs
explainable checks. A receipt/order line's availability is the smaller of ordered
and received quantities minus all other approved allocations. Tax is checked only
as subtotal plus tax equals total; no jurisdictional tax logic is implemented.

`server/store.mjs` persists original bytes, hashes, fields, OCR, rendered pages,
reference data, allocations and events. Every reviewer write supplies an expected
version. Approval rechecks inside BEGIN IMMEDIATE before inserting allocations;
reopening removes those allocations. SQLite survives normal restart. Processing
records interrupted by a previous process become explicitly failed/retryable.

The HTTP server accepts local uploads and reads only the local workspace. Test
workspaces are separate directories below ignored `.artifacts`; the browser suite
does not remove or replace a person's manually used database. No email, third-party
account, ERP, OAuth, banking endpoint or n8n engine is connected.

Primary implementation references: [Tesseract.js API](https://github.com/naptha/tesseract.js/blob/master/docs/api.md),
[PDF.js Node examples](https://github.com/mozilla/pdf.js/tree/master/examples/node),
[Node SQLite](https://nodejs.org/api/sqlite.html),
[SQLite transactions](https://www.sqlite.org/lang_transaction.html).
