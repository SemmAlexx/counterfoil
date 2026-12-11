# Verification record

Recorded 11 December 2026 on Apple Silicon macOS, Node.js 26.7.0, Tesseract.js
7.0.0, PDF.js 6.5.438 and Playwright 1.64.1. Pinned Linux CI runs the same commands.

## Document Bench 1.1 redesign verification

On 11 December 2026, the native production build and all **23 domain/persistence
checks passed** after the UI change. The real app was opened in the Codex in-app
browser against an isolated local SQLite workspace. Observed interactions included
source-row highlights, approval with a required reason, immutable approved fields,
reopening, a versioned price/total correction, original OCR retained after edits,
quantity exceptions, queue search/empty results, and protection of unsaved edits.
All three review tabs plus the reference/help views fitted 320, 768 and 1440 CSS
pixel widths without horizontal page overflow; 390px mobile was also captured.
The browser console returned no warnings or errors during those checks.

The current automated browser suite **passed all 22 scenarios with no retries**
in [Linux CI](https://github.com/SemmAlexx/counterfoil/actions/runs/48792858976), adding a regression for keeping/discarding unsaved edits while switching records. The original 1.0
21-scenario result below is retained as historical evidence; the linked CI run records the new suite result.
The download event could not be completed through the in-app browser automation;
CSV/JSON download behavior remains covered by the automated browser suite.

See [design QA](../design-qa.md) for paired comparisons at 1487 × 1058 CSS pixels.
The new captures show the actual 1.1 app. The older video remains explicitly labelled
as the 1.0 interface and is not presented as a recording of the redesign.

## Actual OCR evaluation

Seven controlled synthetic printed-English fixtures: six actual PDFs rendered to
pixels and one direct PNG. **63/63 field groups matched** expected values: eight
header fields plus one whole line-item-array comparison per document. This is not
63 independent documents, a cell-level count or general OCR accuracy. All layouts
and labels are known, and the parser was developed with these fixtures. This is
an in-distribution regression evaluation, not a held-out production benchmark.

An initial run found 62/63 groups because Tesseract segmented a two-row table into
columns. Spatial baseline assembly fixed that observed case without changing OCR
word values. Raw fragments remain in exported evidence. The seven-case suite was
then rerun. The negative layout/blank documents are separately checked through the
actual HTTP/OCR pipeline; their missing totals remain empty and cannot be approved.

The [recorded evaluation](evidence/ocr-evaluation.json) includes expected and
observed values, scores, durations and deterministic checks. Amount/price/currency
exceptions may be extracted correctly but deliberately fail matching. OCR scores
are engine scores, not calibrated probabilities or measured field accuracy.

## Domain and persistence

**23 checks passed**: exact cents, dates, missing fields, vendor/PO/currency
agreement, amount arithmetic, received/order limits, prices, invalid quantities,
duplicate SKUs, spatial rows, unknown labels, reference validation, file bounds,
CSV formula protection, byte/business duplicates, repeat/stale approvals,
cumulative allocations, reopening, approved immutability, reference freezing,
reason validation, SQLite permissions and persistence/restart behavior.

## Chromium and HTTP · historical 1.0 result

**21 workflows passed**, one worker and no retries. Includes actual seeded OCR,
source-row highlight on a rendered page, human approval and real CSV download,
same-byte deduplication, changed-byte business duplicate, cumulative receipt
availability, versioned price correction with original OCR retained, stale update
refusal, actual PNG upload/OCR, corrected arithmetic, malformed PDF failure,
unknown-layout/blank blocking, frozen approved references, CSRF/origin/content and
upload bounds, reopening and real JSON download. Five layout cases cover all
review tabs and reference pages at widths 1600, 1440, 768, 390 and 320 pixels.

The [review evidence](evidence/review-evidence.json) is an actual export after
correcting and approving a synthetic price-exception fixture. It includes original
OCR, corrected values, reviewer reasons, source hash and local decision history.
The 1.0 evidence JSON is retained; current screenshots are browser captures from the 1.1 native review. Operator labels represent the
unauthenticated local workspace, not independently verified identities.

TypeScript checking, production build, Node syntax checks and a full lockfile npm
audit passed. The audit found zero known vulnerabilities at the recorded time;
this is not proof that dependencies are flaw-free. Source/history secret scans and
a license/private-file inventory precede publication.

No live email, arbitrary handwriting accuracy, external accounting API, tax/legal
validation, payment execution, production load or independent security audit was
performed. The project is independently authored reference work, not a client case.

## Current 1.2 release

**Counterfoil 1.2.0** uses a distinct working interface: Document Bench: original invoice beside fields, source coordinates, matching exceptions and retained decisions. Current captures come from the actual local application. [Paired design QA](../design-qa.md) and [implementation CI](https://github.com/SemmAlexx/counterfoil/actions/runs/48831520672) record the observations; the original verification below remains historical evidence. The retained 1.0 video shows the earlier name/interface.

23 domain/contract checks and 22 browser scenarios passed on the implementation commit. Printed-English labels, simple item rows, USD and whole quantities. Unknown layouts need manual review. No external accounting/email/payment integration or general OCR accuracy guarantee.
