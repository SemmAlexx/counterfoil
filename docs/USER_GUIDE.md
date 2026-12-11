# Counterfoil 1.1 — user guide

A local OCR invoice review tool with source highlights, purchase-order and receipt matching, versioned human decisions and approved-only exports.

## Install and start

Requirements: Node.js 26.7+ and npm 11+. Use the source ZIP from the release, or clone the repository. Open a terminal in that project directory.

```sh
node scripts/product.mjs check
node scripts/product.mjs install
node scripts/product.mjs start
```

Open **http://127.0.0.1:8800**. The installer restores the committed dependency locks and builds the original frontend/backend; it does not replace the backend with a browser simulation. First installation needs internet access. No paid provider account or runtime API key is required for the included synthetic examples. The launcher does not install or modify system-wide PostgreSQL/.NET services. Existing occupied ports are refused by the owned stack.

The original detailed setup route remains in the root README. Supported/verified operating-system conditions are described in [VERIFICATION.md](VERIFICATION.md).

## Access

No sign-in is required on loopback. This is a single-operator tool; do not expose it to other devices.

## Complete the workflow

Use **Review queue** in the header to search/filter records or the adjacent arrows
to step through them. The **Workspace actions** menu contains upload, approved CSV
export and reference/help navigation. Source crosshairs inspect original OCR rows;
**Match evidence** and **Decision history** open the retained supporting details.
Unsaved edits must be kept or explicitly discarded before switching documents.

1. Open a synthetic invoice recognized through actual local PDF/PNG rasterization and OCR.
2. Inspect the source markers and compare the proposal against purchase orders and received units.
3. Record corrections with a reason; approve only after all deterministic checks pass.
4. Inspect retained original OCR, human decision history and approved-only CSV exports.

## Stop, keep and recover work

Use Ctrl-C in the terminal that owns the app. Stop the app before copying its private .artifacts workspace. It contains original uploads, SQLite state and OCR cache. Keep source records with their corresponding decision history.

Retain private state outside Git and public releases. Do not delete or replace it to fix a startup error. Read the visible error, confirm required versions and free ports, then retry. The launcher never automatically resets a working database. After a crash, follow the existing recovery semantics in the root README and architecture record.

## Release boundary

Printed-English labels, simple item rows, USD and whole quantities. Unknown layouts need manual review. No external accounting/email/payment integration or general OCR accuracy guarantee.

This is an original self-initiated product developed with AI assistance. Public examples are synthetic. No customer deployment, paid contract, customer usage or commercial outcome is claimed.

## Evidence and handover

[23 domain/persistence checks and 22 browser/HTTP scenarios; 63/63 field groups on seven controlled synthetic documents](VERIFICATION.md) are described with their actual conditions and limits. The public release walkthrough presents current 1.1 captures and a separately labelled historical 1.0 recording. It is separate from the locally installed application.

Read [release scope](RELEASE_SCOPE.md), [architecture](ARCHITECTURE.md), the root README and SECURITY.md before adapting the product to other environments. Application code and original synthetic examples use MIT; third-party packages keep their upstream licenses and notices.

## Current 1.2 release

**Counterfoil 1.2.0** uses a distinct working interface: Document Bench: original invoice beside fields, source coordinates, matching exceptions and retained decisions. Current captures come from the actual local application. [Paired design QA](../design-qa.md) and [implementation CI](https://github.com/SemmAlexx/counterfoil/actions/runs/48831520672) record the observations; the original verification below remains historical evidence. The retained 1.0 video shows the earlier name/interface.

23 domain/contract checks and 22 browser scenarios passed on the implementation commit. Printed-English labels, simple item rows, USD and whole quantities. Unknown layouts need manual review. No external accounting/email/payment integration or general OCR accuracy guarantee.
