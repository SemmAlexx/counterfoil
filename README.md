# Counterfoil

**Current release: [Counterfoil 1.2.0](https://github.com/SemmAlexx/counterfoil/releases/tag/v1.2.0).** Document Bench: original invoice beside fields, source coordinates, matching exceptions and retained decisions. [Current product captures](https://semmalexx.github.io/counterfoil/) · [Design checks](design-qa.md) · [Name and compatibility](docs/NAME_CHANGE.md).

The full application runs locally. Public pages contain actual captures and a clearly labelled historical 1.0 recording. Printed-English labels, simple item rows, USD and whole quantities. Unknown layouts need manual review. No external accounting/email/payment integration or general OCR accuracy guarantee.


**Local product release 1.2** · [Watch the real product](https://semmalexx.github.io/counterfoil/) · [Download release](https://github.com/SemmAlexx/counterfoil/releases/tag/v1.2.0) · [User guide](docs/USER_GUIDE.md) · [Released scope](docs/RELEASE_SCOPE.md)

The public walkthrough contains current 1.1 application captures. Its separately labelled 1.0 recording preserves the earlier workflow. Install the full application on your own machine with the prerequisite check, installer and launcher in the user guide.

### Reviewed, before recorded.

An original Node.js / React workspace for **actual local OCR**, invoice review and
three-way matching. Read a PDF or PNG, inspect the observed source rows, reconcile
against purchase orders and goods received, and record an explicit human decision.

![Actual Counterfoil interface with locally recognized synthetic invoice](docs/images/overview.png)

This is a **local, single-operator reference** with synthetic examples. It has no
email account, accounting connection, payment execution or production hosting.
It does not assess tax compliance or claim universal document-extraction accuracy.

## Document Bench · 1.1

The original invoice takes the left side of the workspace. A continuous inspector
holds the fields, line items, matching summary and required review reason beside
it. The queue opens from the header; previous/next controls move between records.
Source markers, detailed checks and decision history remain available. Switching
records protects unsaved corrections. The mobile layout stacks the actual source
above its inspector.

The original PDF/PNG is rendered from uploaded bytes. It is never replaced by a
generated invoice illustration. [Design comparison and browser checks](design-qa.md).

## Implemented

- PDF.js renders actual PDF pages; Tesseract.js recognizes English text from
  pixels. PNG input also runs through the installed OCR model. No hidden text-layer
  extraction, canned OCR response, LLM or external document service is used.
- Label-based field proposals and spatial assembly of OCR table fragments.
  Original OCR fragments, reconstructed rows, coordinates and scores remain in
  the evidence. Clicking a source marker highlights its observed row.
- Integer-cent amount checks, supplier/currency/PO agreement, unique line SKUs,
  line arithmetic and exact unit-price matching.
- Quantity matching against both ordered **and received** units, less allocations
  from already approved invoices. Approval rechecks inside a SQLite transaction.
- Original-file SHA-256 deduplication and supplier/invoice business-key checks.
- Versioned corrections with a reason, human approval/rejection, reopening with
  quantity release, and persistent local decision history.
- Approved-only CSV and per-record JSON evidence exports. CSV cells are quoted
  and protected against formula-leading values.
- Bounded PDF/PNG input, same-origin write checks and an isolated test workspace.
  Existing services on the fixed loopback port are not replaced.

![Actual quantity exception: invoice quantity exceeds received units](docs/images/quantity-exception.png)

## Run

Requirements: Node.js **26.7.0 or later**, npm 11+, macOS Apple Silicon or Linux x64
(the verified platforms). No Python, API key, cloud account or system OCR install
is required. Pinned npm packages include the English OCR language data.

```sh
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:8800**. The first start reads three synthetic documents
through actual OCR. Startup may take a few seconds. Stop with Ctrl-C.

The private local SQLite workspace, OCR cache and original uploads are under
ignored `.artifacts/`. Restart retains documents, decisions and allocations.
Interrupted extraction becomes explicitly retryable rather than inventing values.
Do not expose this unauthenticated local server to other devices.

The interface accepts PDF or PNG files up to 8 MiB, at most two PDF pages, and
12-megapixel rendered pages/images. Parsing supports the published printed-English
labels and simple SKU / whole-quantity / unit-price / amount rows. Unknown layouts
may leave fields empty or incorrect; review the source and correct them manually.
Only USD and whole item quantities are supported in this release.

## Walk through a review

1. Select `NS-2048`, inspect source markers and the matching checks.
2. Enter a review reason and approve. Only approved records enter the CSV export.
3. Select `NS-2050`: it exceeds received quantity, with availability reduced by the
   previous approval. It cannot be approved while that check fails.
4. Review `NS-2049`: its source has a deliberate price exception. Corrections need
   a reason and are recorded separately from original OCR evidence. Do not silently
   change a real supplier invoice to force a match; clarify the discrepancy first.
5. Reopen an approval to release its allocated units. Export the decision evidence.

Additional fixtures include arithmetic/currency exceptions, a direct PNG invoice,
an unsupported layout and an empty page. These are not real supplier documents.
Reference JSON import replaces synthetic purchase-order/receipt data; it is blocked
while approved records exist so those decisions cannot silently change basis.

## Verify

```sh
npm test
node scripts/evaluate.mjs
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
```

The browser suite creates a fresh separate database and owns its server lifecycle;
stop a manually running instance first. Linux CI installs browser prerequisites
with `npx playwright install --with-deps chromium`.

Recorded results: **23 domain/persistence checks**, **22 actual Chromium/HTTP
workflows**, and **63/63 extraction field groups** on seven controlled synthetic
documents. The groups include eight header fields and one entire line-item array
per document; this is not a count of individual cells or general invoice accuracy.
Two additional negative documents verify that missing fields block approval.

- [Verification and evaluation limits](docs/VERIFICATION.md)
- [Recorded OCR evaluation](docs/evidence/ocr-evaluation.json)
- [Actual corrected-record evidence](docs/evidence/review-evidence.json)
- [Architecture](docs/ARCHITECTURE.md) · [Security boundary](SECURITY.md)
- [Licenses and attribution](THIRD_PARTY_NOTICES.md)

## Portfolio scope

New independently authored reference work, not a past client engagement. The
market analysis considered document-processing jobs, but this project does not
fulfill their email, handwritten-ticket, QuickBooks, ERP or deployment scope.
Existing private projects and trading code are not included.

OCR is a machine-learning component; field parsing and matching are deterministic.
Passing arithmetic and reference checks does not prove an invoice is authentic,
payable, correctly taxed or free of OCR errors. Human review remains required.
Original repository code and synthetic fixtures are MIT licensed; installed
third-party software keeps its upstream licenses.
