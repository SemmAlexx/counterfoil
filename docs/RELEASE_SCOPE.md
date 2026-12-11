# Counterfoil 1.1 — released scope

## Delivered product

A local OCR invoice review tool with source highlights, purchase-order and receipt matching, versioned human decisions and approved-only exports.

This release completes the documented local workflow below. Version 1.1 identifies this declared scope, not unlimited features or production certification.

- Open a synthetic invoice recognized through actual local PDF/PNG rasterization and OCR.
- Inspect the source markers and compare the proposal against purchase orders and received units.
- Record corrections with a reason; approve only after all deterministic checks pass.
- Inspect retained original OCR, human decision history and approved-only CSV exports.

## Installation and delivery

- Original application and backend, committed dependency locks, readable source and MIT application license.
- Prerequisite check, explicit installation/production build and local launch through `node scripts/product.mjs`.
- [User guide](USER_GUIDE.md), persistence/recovery notes, security boundary and architecture.
- Public release walkthrough using current 1.1 screenshots and a separately labelled historical 1.0 recording. No hosted backend is implied by that page.
- Source release archive with generated credentials, private workspaces, models, SDKs, node_modules, database files and build caches excluded.

## Acceptance and limits

The verification record documents 23 domain/persistence checks and 22 browser/HTTP scenarios; 63/63 field groups on seven controlled synthetic documents. Read [the actual record](VERIFICATION.md) for native/CI differences, bounded fixtures and retained limitations. Automated checks are not an independent audit or a guarantee for all possible inputs.

Printed-English labels, simple item rows, USD and whole quantities. Unknown layouts need manual review. No external accounting/email/payment integration or general OCR accuracy guarantee.

Original self-initiated portfolio work developed with AI assistance. All public example data is synthetic; customer contracts, revenue and external deployment are not fabricated.

## Current 1.2 release

**Counterfoil 1.2.0** uses a distinct working interface: Document Bench: original invoice beside fields, source coordinates, matching exceptions and retained decisions. Current captures come from the actual local application. [Paired design QA](../design-qa.md) and [implementation CI](https://github.com/SemmAlexx/counterfoil/actions/runs/48831520672) record the observations; the original verification below remains historical evidence. The retained 1.0 video shows the earlier name/interface.

23 domain/contract checks and 22 browser scenarios passed on the implementation commit. Printed-English labels, simple item rows, USD and whole quantities. Unknown layouts need manual review. No external accounting/email/payment integration or general OCR accuracy guarantee.
