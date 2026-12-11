import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  money,
  checksFor,
  validateReference,
  extractInvoice,
  csv,
} from "../server/domain.mjs";
import { Store } from "../server/store.mjs";
import { sniff, spatialRows } from "../server/ocr.mjs";
const ref = JSON.parse(readFileSync("fixtures/reference.json")),
  fixture = JSON.parse(readFileSync("fixtures/expected.json"))[0].fields;
const copy = (v) => structuredClone(v);
function using(fn) {
  const dir = mkdtempSync(join(tmpdir(), "invoicedock-test-")),
    path = join(dir, "workspace.sqlite"),
    s = new Store(path);
  try {
    fn(s, path);
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
function add(s, f = fixture, content = "unique-file") {
  const { id } = s.create(
    "synthetic.pdf",
    "application/pdf",
    Buffer.from(content),
  );
  s.finish(id, {
    fields: copy(f),
    pages: [],
    lines: [],
    rawLines: [],
    sources: {},
    engine: { name: "unit fixture; not OCR" },
    confidence: 0,
    durationMs: 0,
  });
  return s.inspect(id);
}
const act = (s, d, kind, extra = {}) =>
  s.act(d.id, {
    kind,
    version: d.version,
    note: "Checked synthetic reference",
    ...extra,
  });
test("money parsing uses exact cents and rejects ambiguous/negative/exponential inputs", () => {
  assert.equal(money("123.45"), 12345);
  assert.equal(money("0.01"), 1);
  for (const v of ["-1.00", "1.0", "1,000.00", "1e2", "NaN", 1])
    assert.throws(() => money(v));
});
test("all required fields and exact clean invoice reconcile", () => {
  assert.equal(checksFor(fixture, ref).canApprove, true);
});
test("invalid calendar dates produce a failed check, not an exception", () => {
  for (const date of ["2026-02-30", "2026-99-99", "2026-13-01", "invalid"]) {
    const f = { ...fixture, date };
    assert.equal(
      checksFor(f, ref).checks.find((c) => c.code === "identity").ok,
      false,
    );
  }
});
test("arithmetic mismatch is blocked even when the OCR score could be high", () => {
  assert.equal(
    checksFor({ ...fixture, total: "660.01" }, ref).canApprove,
    false,
  );
});
test("unknown vendor, wrong PO and unsupported currency cannot pass", () => {
  for (const extra of [
    { vendor: "unknown" },
    { po: "PO-1043" },
    { currency: "EUR" },
  ])
    assert.equal(checksFor({ ...fixture, ...extra }, ref).canApprove, false);
});
test("quantity must fit receipts as well as order", () => {
  const f = copy(fixture);
  f.lines = [
    { sku: "PUMP-01", quantity: "9", unitPrice: "100.00", amount: "900.00" },
  ];
  Object.assign(f, { subtotal: "900.00", tax: "90.00", total: "990.00" });
  assert.equal(
    checksFor(f, ref).checks.find((c) => c.code === "match").ok,
    false,
  );
});
test("price mismatch fails even with correct total and available quantity", () => {
  const f = copy(fixture);
  f.lines[0].unitPrice = "101.00";
  f.lines[0].amount = "505.00";
  f.subtotal = "605.00";
  f.total = "665.00";
  assert.equal(
    checksFor(f, ref).checks.find((c) => c.code === "match").ok,
    false,
  );
});
test("duplicate SKUs and unsafe or fractional quantities do not pass", () => {
  for (const quantity of ["1.5", "0", "999999999999"]) {
    const f = copy(fixture);
    f.lines[0].quantity = quantity;
    assert.equal(checksFor(f, ref).canApprove, false);
  }
  const f = copy(fixture);
  f.lines.push(f.lines[0]);
  assert.equal(checksFor(f, ref).canApprove, false);
});
test("spatial OCR row assembly uses coordinates and keeps separate pages", () => {
  const l = (text, x, y, page = 1) => ({
    page,
    text,
    confidence: 90,
    bbox: { x, y, width: 0.1, height: 0.02 },
  });
  const r = spatialRows([
    l("100.00", 0.5, 0.2),
    l("SKU-01 2", 0.1, 0.2),
    l("200.00", 0.7, 0.2),
    l("other", 0.1, 0.2, 2),
  ]);
  assert.equal(r.length, 2);
  assert.equal(r[0].text, "SKU-01 2    100.00    200.00");
  assert.equal(r[1].page, 2);
});
test("extraction never substitutes unknown vendor or missing totals", () => {
  const r = extractInvoice(
    [
      { text: "Supplier: Unknown", bbox: {}, page: 1 },
      { text: "Invoice: XX-123", bbox: {}, page: 1 },
    ],
    ref,
  );
  assert.equal(r.fields.vendor, "");
  assert.equal(r.fields.total, "");
  assert.equal(r.fields.invoice, "XX-123");
});
test("reference import rejects duplicate orders, unknown vendors and excess receipts", () => {
  for (const change of [
    (r) => r.orders.push(r.orders[0]),
    (r) => (r.orders[0].vendor = "unknown"),
    (r) => (r.orders[0].lines[0].received = 11),
  ]) {
    const r = copy(ref);
    change(r);
    assert.throws(() => validateReference(r));
  }
});
test("file sniffing refuses unsupported files and oversized PNG dimensions", () => {
  assert.throws(() => sniff(Buffer.from("<html>untrusted</html>")));
  const b = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b);
  b.write("IHDR", 12);
  b.writeUInt32BE(99999, 16);
  b.writeUInt32BE(99999, 20);
  assert.throws(() => sniff(b));
});
test("CSV protects formula-leading values and quote boundaries", () => {
  assert.equal(
    csv([['=HYPERLINK("x")', "normal", "a,b"]]),
    '"\'=HYPERLINK(""x"")","normal","a,b"\r\n',
  );
});
test("identical upload is deduplicated before a second OCR record is created", () =>
  using((s) => {
    const a = s.create("one.pdf", "application/pdf", Buffer.from("same"));
    const b = s.create("different.pdf", "application/pdf", Buffer.from("same"));
    assert.equal(a.id, b.id);
    assert.equal(b.duplicate, true);
    assert.equal(s.list().length, 1);
  }));
test("approval allocates receipts, repeat approval cannot allocate again", () =>
  using((s) => {
    const d = add(s);
    const approved = act(s, d, "approve");
    assert.equal(approved.status, "approved");
    assert.equal(s.allocations("").length, 2);
    assert.throws(() => act(s, approved, "approve"));
    assert.equal(s.allocations("").length, 2);
  }));
test("stale version refuses a concurrent reviewer change", () =>
  using((s) => {
    const d = add(s);
    act(s, d, "save", { fields: { ...d.fields, invoice: "NS-NEW" } });
    assert.throws(() => act(s, d, "approve"), /changed/);
    assert.equal(s.allocations("").length, 0);
  }));
test("separate invoices cannot overallocate the same received units", () =>
  using((s) => {
    const a = add(s);
    const b = add(s, { ...fixture, invoice: "NS-SECOND" }, "second-file");
    act(s, a, "approve");
    assert.equal(s.inspect(b.id).canApprove, false);
    assert.throws(() => act(s, b, "approve"));
    assert.equal(
      s
        .allocations("")
        .filter((a) => a.sku === "PUMP-01")
        .reduce((n, a) => n + a.quantity, 0),
      5,
    );
  }));
test("business duplicates are blocked and rejecting the extra record clears the survivor", () =>
  using((s) => {
    const a = add(s);
    const b = add(s, { ...fixture, invoice: "ns-2048" }, "changed-bytes");
    assert.equal(s.inspect(a.id).canApprove, false);
    act(s, b, "reject");
    assert.equal(s.inspect(a.id).canApprove, true);
  }));
test("reopening releases allocations and records history", () =>
  using((s) => {
    const d = add(s);
    const a = act(s, d, "approve");
    const reopened = act(s, a, "reopen");
    assert.equal(reopened.status, "review");
    assert.equal(s.allocations("").length, 0);
    assert.deepEqual(
      reopened.events.map((e) => e.kind),
      ["uploaded", "extracted", "approve", "reopen"],
    );
  }));
test("approved data is immutable until reopened; export excludes unapproved data", () =>
  using((s) => {
    const d = add(s);
    assert.equal(s.exportCsv().split("\r\n").filter(Boolean).length, 1);
    const a = act(s, d, "approve");
    assert.throws(() =>
      act(s, a, "save", { fields: { ...a.fields, total: "0.00" } }),
    );
    assert.equal(s.exportCsv().split("\r\n").filter(Boolean).length, 2);
  }));
test("reference replacement is blocked while approvals exist", () =>
  using((s) => {
    const d = add(s);
    const a = act(s, d, "approve");
    assert.throws(() => s.importReference(ref));
    act(s, a, "reopen");
    assert.equal(s.importReference(ref).revision, 2);
  }));
test("review reason and payload validation leave original evidence untouched", () =>
  using((s) => {
    const d = add(s);
    assert.throws(() => act(s, d, "save", { fields: d.fields, note: "x" }));
    assert.throws(() => act(s, d, "save", { fields: null }));
    assert.deepEqual(s.inspect(d.id).fields, d.fields);
    assert.equal(s.inspect(d.id).version, d.version);
  }));
test("SQLite evidence survives close/reopen and interrupted OCR becomes retryable", () => {
  const dir = mkdtempSync(join(tmpdir(), "invoicedock-restart-")),
    path = join(dir, "workspace.sqlite");
  let s = new Store(path);
  const d = add(s);
  act(s, d, "approve");
  const pending = s.create(
    "pending.pdf",
    "application/pdf",
    Buffer.from("pending"),
  );
  s.close();
  s = new Store(path);
  try {
    assert.equal(s.inspect(d.id).status, "approved");
    assert.equal(s.inspect(d.id).events.length, 3);
    assert.equal(s.inspect(pending.id).status, "failed");
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(s.allocations("").length, 2);
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
