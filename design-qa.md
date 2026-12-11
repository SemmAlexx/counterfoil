# InvoiceDock · Document Bench design QA

final result: passed

## Target and evidence

- Source visual truth: [selected option 1](docs/design/selected-concept.png), an AI-generated **design concept**, not an application screenshot or proof of product capability.
- Implementation: http://127.0.0.1:8800, real Node/SQLite/OCR application. Browser-rendered [current capture](docs/images/overview.png).
- [Full-view paired comparison](docs/design/comparison-final.jpg) and [focused inspector comparison](docs/design/inspector-comparison.jpg) place the reference and implementation together in each input.
- Source pixels: 1487 × 1058. Browser viewport: 1487 × 1058 CSS pixels, devicePixelRatio 1. Full-page implementation capture: 1487 × 1189; comparison uses its unscaled top 1487 × 1058 crop. No browser chrome. Screenshot JPEG was converted to PNG for documentation without redrawing content.
- Matched state: NS-2048, needs review, two line items, total USD 660.00, review reason filled. Actual record version 4 after approval/reopen verification; concept does not depict a version. Original PDF aspect ratio is preserved.

## Findings and iteration history

1. **Iteration 1 — blocked, P2:** version text plus separate tabs pushed the invoice details down; per-row source text pushed the line items and decision controls lower than the reference. Input and line typography was also too small. Evidence: local `.artifacts/design-qa/comparison-1.jpg` (paired source/application capture).
2. **Fix:** move the actual version into the existing compact tab row; integrate original-row crosshairs into the SKU controls; increase desktop fields/line typography to 14px and summary text to 13px. Retain the original source asset and real checks.
3. **Final comparison — passed:** full-view and inspector comparisons linked above were opened and inspected together. The two major columns align with the source: paper starts at x92, inspector near x886; header 57px, document top87px, invoice details top171px. Primary action starts at y934px versus approximately y927px in the concept. No actionable P0/P1/P2 visual findings remain.

## Required fidelity surfaces

- **Fonts/typography:** Arial/Helvetica/system sans matches the restrained UI direction, 25px invoice identity, 17px section labels, 14px desktop inputs. No paid/web font dependency. Original invoice typography intentionally remains exactly as rasterized from source bytes; the generated concept's serif invoice is not substituted.
- **Spacing/layout:** warm full-width bench, large portrait original, continuous right inspector, thin rules and compact rows. No sidebar, KPI cards or marketing hero in the working app. Actual PDF has a longer aspect ratio, so its file tools and workspace footer sit below the reference crop. This is an intentional source-preservation constraint, not hidden content.
- **Colors/tokens:** ivory #f7f5f1, dark ink #192d3d/#203747, warm amber review badges and checks, restrained red exceptions. Thin neutral borders, small control radii, paper-only elevation.
- **Image/assets:** actual server-rendered PDF/PNG, no generated document substitution or custom glyph drawing. Phosphor MIT icons provide controls and the document mark. The decorative hatch concept mark is replaced by a relevant licensed document icon. Source highlights remain coordinates over the actual page.
- **Copy/content:** real supplier, identifiers and amounts match the controlled fixture. The concept's unsupported “Not paid” text is omitted. Availability shows backend-derived 8 PUMP/20 VALVE units at this state, rather than the concept's unverified 5/4. Required review reasons, original-row evidence, actual status, immutable approvals and correction history are preserved.

## Interaction and responsive checks

The real browser verified: initial approval disabled without a reason; approval with reason; locked approved fields; persisted history after reload; reopening; correction of NS-2049 price/totals with recalculation; original 105.00 OCR row retained after saving 100.00; NS-2050 blocked by received quantity; queue search and empty state; keep/discard guard before record switching. CSV/JSON download events could not be completed in in-app automation and are verified by the passing Linux CI browser regression tests instead.

Fields, match evidence, history, purchase orders and help had no page overflow at 320, 768 and 1440px. A full 390px capture is [included](docs/images/mobile.png). Large reference tables scroll inside their container. Browser error/warning logs were empty. Original/source controls retain accessible names; native modal dialog contains the keyboard focus for unsaved edits.

## Implementation checklist

- [x] Real source document on the left, continuous review on the right.
- [x] Queue, search, filters, previous/next, upload/export, reference/help navigation.
- [x] Existing OCR, validation, correction, approval/rejection/reopen and evidence persistence.
- [x] Required reason and unsaved-field protection.
- [x] Matched viewport, paired full/focused comparisons, phone/tablet checks.
- [x] 23 local domain tests and production build passed; all 22 automated browser/HTTP scenarios passed in [Linux CI](https://github.com/SemmAlexx/invoicedock/actions/runs/48792858976).

## Follow-up polish

P3: on narrow phones the full original is scaled down above the inspector; open/download Original for full-size reading. No alternate invoice artwork is generated to disguise that source constraint.

## 1.2 name and current captures

The user delegated a new product name: Counterfoil. The original selected reference retains its historical wordmark. Current 1.2 full and focused paired comparisons were reviewed with the real application; the working composition is retained. New screenshots were recaptured after the real build and backend restart. Canonical repository links use the new name; compatibility identifiers and private state remain stable. The current 390-pixel view passed without document overflow. No new P0/P1/P2 visual issue was introduced by the name change.

The current overview/source/matching captures use actual NS-2050: 9 PUMP-01 units versus 8 received, with approval blocked. The separate decision-history capture is NS-2048, retaining its prior approval and reopening. Synthetic PDF text/fonts and actual OCR pixels are preserved, rather than altered to match the generated reference. The approved CSV download now uses counterfoil-approved.csv. The 23 domain/persistence checks passed again.
