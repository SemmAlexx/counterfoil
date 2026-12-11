import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import {
  Refusal,
  validateReference,
  validateFields,
  checksFor,
  csv,
} from "./domain.mjs";
const empty = () => ({
  vendor: "",
  invoice: "",
  date: "",
  currency: "",
  po: "",
  subtotal: "",
  tax: "",
  total: "",
  lines: [],
});
const now = () => new Date().toISOString();
export class Store {
  constructor(path = ".artifacts/workspace.sqlite") {
    const parent = dirname(resolve(path));
    mkdirSync(parent, { recursive: true, mode: 0o700 });
    chmodSync(parent, 0o700);
    this.db = new DatabaseSync(path);
    chmodSync(path, 0o600);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS reference(id INTEGER PRIMARY KEY CHECK(id=1),data TEXT NOT NULL,version INTEGER NOT NULL);
   CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY,name TEXT NOT NULL,mime TEXT NOT NULL,sha TEXT UNIQUE NOT NULL,original BLOB NOT NULL,status TEXT NOT NULL,version INTEGER NOT NULL,fields TEXT NOT NULL,extraction TEXT,error TEXT,created TEXT NOT NULL,updated TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS pages(document TEXT NOT NULL REFERENCES documents(id),number INTEGER NOT NULL,image BLOB NOT NULL,PRIMARY KEY(document,number));
   CREATE TABLE IF NOT EXISTS allocations(document TEXT NOT NULL REFERENCES documents(id),po TEXT NOT NULL,sku TEXT NOT NULL,quantity INTEGER NOT NULL,PRIMARY KEY(document,sku));
   CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT,document TEXT REFERENCES documents(id),kind TEXT NOT NULL,note TEXT NOT NULL,details TEXT NOT NULL,created TEXT NOT NULL);`);
    if (!this.db.prepare("SELECT id FROM reference").get())
      this.db
        .prepare("INSERT INTO reference VALUES(1,?,1)")
        .run(
          JSON.stringify(
            validateReference(
              JSON.parse(
                readFileSync(
                  new URL("../fixtures/reference.json", import.meta.url),
                ),
              ),
            ),
          ),
        );
    this.db
      .prepare(
        "UPDATE documents SET status='failed',error='OCR was interrupted. Retry this document explicitly.',version=version+1 WHERE status='processing'",
      )
      .run();
  }
  event(id, kind, note, details = {}) {
    this.db
      .prepare(
        "INSERT INTO events(document,kind,note,details,created) VALUES(?,?,?,?,?)",
      )
      .run(id, kind, note, JSON.stringify(details), now());
  }
  raw(id) {
    const r = this.db.prepare("SELECT * FROM documents WHERE id=?").get(id);
    if (!r) throw new Refusal("Document not found.", 404);
    return r;
  }
  reference() {
    const r = this.db.prepare("SELECT * FROM reference WHERE id=1").get();
    return { ...JSON.parse(r.data), revision: r.version };
  }
  allocations(except) {
    return this.db
      .prepare("SELECT * FROM allocations WHERE document<>?")
      .all(except ?? "");
  }
  duplicates(id, f) {
    if (!f.vendor || !f.invoice) return [];
    return this.db
      .prepare(
        "SELECT id,fields FROM documents WHERE id<>? AND status NOT IN ('rejected','processing','failed')",
      )
      .all(id)
      .filter((r) => {
        const x = JSON.parse(r.fields);
        return (
          x.vendor === f.vendor &&
          x.invoice.toUpperCase() === f.invoice.toUpperCase()
        );
      })
      .map((r) => r.id);
  }
  inspect(id) {
    const r = this.raw(id),
      fields = JSON.parse(r.fields),
      extraction = r.extraction ? JSON.parse(r.extraction) : null;
    return {
      id: r.id,
      name: r.name,
      mime: r.mime,
      sha256: r.sha,
      status: r.status,
      version: r.version,
      fields,
      extraction,
      error: r.error,
      created: r.created,
      updated: r.updated,
      ...checksFor(
        fields,
        this.reference(),
        this.allocations(id),
        this.duplicates(id, fields),
      ),
      events: this.db
        .prepare(
          "SELECT id,kind,note,details,created FROM events WHERE document=? ORDER BY id",
        )
        .all(id)
        .map((e) => ({ ...e, details: JSON.parse(e.details) })),
      pages: this.db
        .prepare("SELECT number FROM pages WHERE document=? ORDER BY number")
        .all(id)
        .map((p) => p.number),
    };
  }
  list() {
    return this.db
      .prepare("SELECT id FROM documents ORDER BY created DESC,id")
      .all()
      .map((r) => {
        const d = this.inspect(r.id);
        return {
          id: d.id,
          name: d.name,
          status: d.status,
          version: d.version,
          fields: d.fields,
          error: d.error,
          confidence: d.extraction?.confidence ?? null,
          canApprove: d.canApprove,
          issues: d.checks.filter((c) => !c.ok).length,
          created: d.created,
        };
      });
  }
  create(name, mime, bytes) {
    const sha = createHash("sha256").update(bytes).digest("hex");
    const old = this.db
      .prepare("SELECT id FROM documents WHERE sha=?")
      .get(sha);
    if (old) return { id: old.id, duplicate: true };
    if (this.db.prepare("SELECT COUNT(*) AS n FROM documents").get().n >= 100)
      throw new Refusal("The local laboratory is limited to 100 documents.");
    const id = randomUUID(),
      time = now();
    this.db
      .prepare("INSERT INTO documents VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(
        id,
        name,
        mime,
        sha,
        bytes,
        "processing",
        1,
        JSON.stringify(empty()),
        null,
        null,
        time,
        time,
      );
    this.event(id, "uploaded", "Local file accepted", {
      sha256: sha,
      bytes: bytes.length,
      mime,
    });
    return { id, duplicate: false };
  }
  finish(id, result) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = this.raw(id);
      if (r.status !== "processing")
        throw new Refusal("Document no longer processing.", 409);
      for (const p of result.pages)
        this.db
          .prepare("INSERT INTO pages VALUES(?,?,?)")
          .run(id, p.number, p.image);
      this.db
        .prepare(
          "UPDATE documents SET status='review',fields=?,extraction=?,error=NULL,version=version+1,updated=? WHERE id=?",
        )
        .run(
          JSON.stringify(result.fields),
          JSON.stringify({
            engine: result.engine,
            confidence: result.confidence,
            lines: result.lines,
            rawLines: result.rawLines,
            sources: result.sources,
            durationMs: result.durationMs,
          }),
          now(),
          id,
        );
      this.event(id, "extracted", "Actual local OCR completed", {
        engine: result.engine,
        pages: result.pages.length,
        confidence: result.confidence,
      });
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  fail(id, message) {
    this.db
      .prepare(
        "UPDATE documents SET status='failed',error=?,version=version+1,updated=? WHERE id=?",
      )
      .run(message, now(), id);
    this.event(id, "failed", "Local extraction refused", { message });
  }
  retry(id, version) {
    const r = this.raw(id);
    if (r.status !== "failed" || r.version !== version)
      throw new Refusal(
        "Only the current failed document can be retried.",
        409,
      );
    this.db
      .prepare(
        "UPDATE documents SET status='processing',error=NULL,version=version+1,updated=? WHERE id=?",
      )
      .run(now(), id);
    this.event(id, "retry", "Extraction explicitly retried");
    return id;
  }
  act(id, input) {
    if (
      !input ||
      !Number.isInteger(input.version) ||
      typeof input.kind !== "string"
    )
      throw new Refusal("Expected a versioned reviewer action.");
    if (
      typeof input.note !== "string" ||
      input.note.trim().length < 5 ||
      input.note.length > 500
    )
      throw new Refusal("Add a review reason of 5–500 characters.");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const raw = this.raw(id);
      if (raw.version !== input.version)
        throw new Refusal(
          "This record changed. Refresh before reviewing.",
          409,
        );
      if (["processing", "failed"].includes(raw.status))
        throw new Refusal("Wait for successful extraction before review.", 409);
      const old = JSON.parse(raw.fields);
      let fields = old,
        status = raw.status;
      if (input.kind === "save") {
        if (raw.status !== "review")
          throw new Refusal("Reopen before editing a completed decision.", 409);
        fields = validateFields(input.fields);
      } else if (input.kind === "approve") {
        if (raw.status !== "review")
          throw new Refusal(
            "Only a record awaiting review can be approved.",
            409,
          );
        const check = checksFor(
          old,
          this.reference(),
          this.allocations(id),
          this.duplicates(id, old),
        );
        if (!check.canApprove)
          throw new Refusal(
            "Resolve every deterministic check before approval.",
          );
        for (const line of old.lines)
          this.db
            .prepare("INSERT INTO allocations VALUES(?,?,?,?)")
            .run(id, old.po, line.sku, Number(line.quantity));
        status = "approved";
      } else if (input.kind === "reject") {
        if (raw.status !== "review")
          throw new Refusal(
            "Reopen before changing a completed decision.",
            409,
          );
        status = "rejected";
      } else if (input.kind === "reopen") {
        if (raw.status === "review")
          throw new Refusal("This record is already awaiting review.", 409);
        this.db.prepare("DELETE FROM allocations WHERE document=?").run(id);
        status = "review";
      } else throw new Refusal("Unsupported review action.");
      this.db
        .prepare(
          "UPDATE documents SET fields=?,status=?,version=version+1,updated=? WHERE id=?",
        )
        .run(JSON.stringify(fields), status, now(), id);
      const detail = {
        from: raw.status,
        to: status,
        before: old,
        after: fields,
        referenceRevision: this.reference().revision,
      };
      this.event(id, input.kind, input.note.trim(), detail);
      this.db.exec("COMMIT");
      return this.inspect(id);
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  importReference(ref) {
    validateReference(ref);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (
        this.db
          .prepare("SELECT id FROM documents WHERE status='approved' LIMIT 1")
          .get()
      )
        throw new Refusal(
          "Reopen approved records before replacing reference data.",
          409,
        );
      this.db
        .prepare("UPDATE reference SET data=?,version=version+1 WHERE id=1")
        .run(JSON.stringify(ref));
      this.event(null, "reference", "Reference data replaced", {
        orders: ref.orders.length,
        vendors: ref.vendors.length,
      });
      this.db.exec("COMMIT");
      return this.reference();
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  exportCsv() {
    const rows = [
      [
        "supplier",
        "invoice",
        "date",
        "currency",
        "purchase_order",
        "subtotal",
        "tax",
        "total",
        "document_sha256",
      ],
    ];
    for (const d of this.list().filter((d) => d.status === "approved")) {
      const f = d.fields;
      rows.push([
        f.vendor,
        f.invoice,
        f.date,
        f.currency,
        f.po,
        f.subtotal,
        f.tax,
        f.total,
        this.raw(d.id).sha,
      ]);
    }
    return csv(rows);
  }
  close() {
    this.db.close();
  }
}
