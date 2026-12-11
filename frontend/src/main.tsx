import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
type Fields = {
  vendor: string;
  invoice: string;
  date: string;
  currency: string;
  po: string;
  subtotal: string;
  tax: string;
  total: string;
  lines: { sku: string; quantity: string; unitPrice: string; amount: string }[];
};
type Summary = {
  id: string;
  name: string;
  status: string;
  version: number;
  fields: Fields;
  confidence: number | null;
  canApprove: boolean;
  issues: number;
  error: string | null;
};
type Line = {
  page: number;
  text: string;
  confidence: number;
  bbox: { x: number; y: number; width: number; height: number };
};
type Detail = Summary & {
  sha256: string;
  extraction: {
    confidence: number;
    lines: Line[];
    sources: Record<string, number>;
    durationMs: number;
    engine: { name: string; version: string };
  } | null;
  checks: { code: string; ok: boolean; label: string; detail: string }[];
  matching: {
    sku: string;
    quantity: string;
    ordered: number;
    received: number;
    allocated: number;
    available: number;
    unitPrice: string;
    ok: boolean;
  }[];
  pages: number[];
  events: { id: number; kind: string; note: string; created: string }[];
};
type Reference = {
  revision: number;
  vendors: { id: string; name: string; currency: string }[];
  orders: {
    number: string;
    vendor: string;
    currency: string;
    lines: {
      sku: string;
      description: string;
      ordered: number;
      received: number;
      unitPrice: string;
    }[];
  }[];
};
type State = {
  csrf: string;
  documents: Summary[];
  reference: Reference;
  pending: number;
  scope: string;
};
const short = (s: string) => s.slice(0, 10) + "…" + s.slice(-6);
const label = (s: string) =>
  ({
    review: "Needs review",
    approved: "Approved",
    rejected: "Rejected",
    processing: "Reading document",
    failed: "Extraction stopped",
  })[s] ?? s;
async function api(path: string, init?: RequestInit) {
  const r = await fetch(path, init);
  const d = await r.json();
  if (!r.ok) throw Error(d.detail ?? "Local request refused.");
  return d;
}
function App() {
  const [state, setState] = useState<State | null>(null),
    [selected, setSelected] = useState(""),
    [doc, setDoc] = useState<Detail | null>(null),
    [draft, setDraft] = useState<Fields | null>(null),
    [note, setNote] = useState(""),
    [view, setView] = useState("Review queue"),
    [tab, setTab] = useState("Fields"),
    [filter, setFilter] = useState("All records"),
    [search, setSearch] = useState(""),
    [source, setSource] = useState<string | null>(null),
    [pageNo, setPageNo] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const upload = useRef<HTMLInputElement>(null),
    referenceUpload = useRef<HTMLInputElement>(null);
  const selectedRef = useRef("");
  async function refresh() {
    const s: State = await api("/api/state");
    setState(s);
    if (!selectedRef.current && s.documents.length) {
      selectedRef.current = s.documents[s.documents.length - 1].id;
      setSelected(selectedRef.current);
    }
    return s;
  }
  async function load(id: string, replace = true) {
    const d = await api("/api/documents/" + id);
    if (selectedRef.current === id) {
      setDoc(d);
      if (replace) setDraft(structuredClone(d.fields));
    }
    return d;
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (selected) {
      setSource(null);
      setPageNo(1);
      setNote("");
      load(selected).catch((e) => setError(e.message));
    }
  }, [selected]);
  useEffect(() => {
    if (!state?.pending) return;
    const timer = setInterval(async () => {
      try {
        await refresh();
        if (selectedRef.current) {
          const d = await api("/api/documents/" + selectedRef.current);
          setDoc((old) => {
            if (old?.status === "processing") {
              setDraft(structuredClone(d.fields));
            }
            return old?.status === "processing" ? d : old;
          });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Refresh failed.");
      }
    }, 800);
    return () => clearInterval(timer);
  }, [state?.pending]);
  function choose(id: string) {
    if (selectedRef.current !== id) {
      setDoc(null);
      setDraft(null);
    }
    selectedRef.current = id;
    setSelected(id);
    setError("");
    setNotice("");
    setTab("Fields");
  }
  async function post(path: string, input: unknown) {
    if (!state) throw Error("Workspace not ready.");
    return api(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": state.csrf,
      },
      body: JSON.stringify(input),
    });
  }
  async function review(kind: string) {
    if (!doc) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const d = await post("/api/documents/" + doc.id, {
        kind,
        version: doc.version,
        note,
        fields: kind === "save" ? draft : undefined,
      });
      setDoc(d);
      setDraft(structuredClone(d.fields));
      await refresh();
      setNotice(
        kind === "approve"
          ? "Review recorded. This is not an accounting posting."
          : kind === "save"
            ? "Edits saved and checks recalculated."
            : "Decision recorded.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Review refused.");
    } finally {
      setBusy(false);
    }
  }
  async function ingest(file?: File) {
    if (!file || !state) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await api(
        "/api/documents?name=" + encodeURIComponent(file.name),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-CSRF-Token": state.csrf,
          },
          body: file,
        },
      );
      await refresh();
      choose(r.id);
      setNotice(
        r.duplicate
          ? "Identical file already exists; opened the original record."
          : "File accepted for local OCR.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload refused.");
    } finally {
      setBusy(false);
      if (upload.current) upload.current.value = "";
    }
  }
  async function importReference(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await post("/api/reference", JSON.parse(await file.text()));
      await refresh();
      if (selected) await load(selected);
      setNotice(
        "Reference data replaced. All open records use the current reference.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reference refused.");
    } finally {
      setBusy(false);
      if (referenceUpload.current) referenceUpload.current.value = "";
    }
  }
  const docs = state?.documents ?? [],
    reference = state?.reference;
  const filtered = docs.filter(
    (d) =>
      (filter === "All records" || d.status === filter) &&
      (d.name + " " + d.fields.invoice + " " + d.fields.po)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const changed =
    doc && draft && JSON.stringify(doc.fields) !== JSON.stringify(draft);
  const lineIndex = source ? doc?.extraction?.sources[source] : undefined;
  const evidenceLine =
    lineIndex !== undefined ? doc?.extraction?.lines[lineIndex] : undefined;
  function reveal(key: string) {
    setSource(key);
    const index = doc?.extraction?.sources[key];
    if (index !== undefined) setPageNo(doc!.extraction!.lines[index].page);
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/">
          <span className="brand-icon">▧</span>InvoiceDock
        </a>
        <div className="workspace-mark">
          <span>W</span>
          <div>
            Reference workspace<small>Local document operations</small>
          </div>
        </div>
        <p className="nav-caption">WORKSPACE</p>
        <nav aria-label="Workspace">
          {["Review queue", "Purchase orders", "How review works"].map(
            (v, i) => (
              <button
                aria-label={v}
                className={view === v ? "active" : ""}
                onClick={() => setView(v)}
                key={v}
              >
                <span aria-hidden="true">{["▤", "▦", "⊙"][i]}</span>
                {v}
                {i === 0 && (
                  <b>{docs.filter((d) => d.status === "review").length}</b>
                )}
              </button>
            ),
          )}
        </nav>
        <div className="side-note">
          <span className="status-dot" />
          Documents stay local
          <p>
            OCR runs on this machine.
            <br />
            No external AI endpoint.
          </p>
          <a
            href="https://github.com/SemmAlexx/invoicedock"
            target="_blank"
            rel="noreferrer"
          >
            Source & verified scope ↗
          </a>
        </div>
      </aside>
      <main>
        <header>
          <div>
            Workspace <span>/</span> {view}
          </div>
          <span className="environment">
            <i />
            LOCAL REFERENCE
          </span>
        </header>
        <div className="page-content">
          <div className="page-title">
            <div>
              <p className="eyebrow">DOCUMENT OPERATIONS / INVOICE REVIEW</p>
              <h1>
                {view === "Review queue"
                  ? "Reviewed, before recorded."
                  : view === "Purchase orders"
                    ? "A reference behind every match."
                    : "Evidence before approval."}
              </h1>
              <p className="subtitle">
                {view === "Review queue"
                  ? "Read the source. Resolve the exception. Leave a clear decision."
                  : view === "Purchase orders"
                    ? "Match invoice lines against ordered and received quantities."
                    : "Local OCR, deterministic rules and a deliberate human decision."}
              </p>
            </div>
            <div className="top-actions">
              <a className="secondary" href="/api/export.csv" download>
                Export approved ↗
              </a>
              <button
                className="primary"
                disabled={busy}
                onClick={() => upload.current?.click()}
              >
                ＋ Upload document
              </button>
            </div>
          </div>
          <input
            ref={upload}
            className="file-input"
            type="file"
            accept=".pdf,.png"
            aria-label="Upload invoice"
            onChange={(e) => ingest(e.target.files?.[0])}
          />
          <input
            ref={referenceUpload}
            className="file-input"
            type="file"
            accept=".json"
            aria-label="Import purchase-order reference"
            onChange={(e) => importReference(e.target.files?.[0])}
          />
          <div className="scope-banner">
            <span>SYNTHETIC EXAMPLES</span>
            <p>
              Local review reference · No accounting connection or payment
              execution · PDF / PNG, printed English
            </p>
          </div>
          {error && (
            <div role="alert" className="error">
              <strong>Operation refused</strong>
              <p>{error}</p>
              <button onClick={() => setError("")}>Dismiss</button>
            </div>
          )}
          {notice && (
            <div role="status" className="notice">
              ✓ {notice}
            </div>
          )}
          <div className="metrics">
            <Metric
              title="Documents received"
              value={String(docs.length)}
              text={
                state?.pending
                  ? state.pending + " in the local OCR queue"
                  : "Source files retained with SHA-256 fingerprints"
              }
            />
            <Metric
              title="Awaiting review"
              value={String(docs.filter((d) => d.status === "review").length)}
              text="Every record needs a human decision"
            />
            <Metric
              title="Approved records"
              value={String(docs.filter((d) => d.status === "approved").length)}
              text="Eligible for the reviewed CSV export"
            />
          </div>
          {view === "Review queue" && (
            <>
              <div className="queue-toolbar">
                <div className="filter-tabs">
                  {["All records", "review", "approved", "rejected"].map(
                    (f) => (
                      <button
                        key={f}
                        className={filter === f ? "active" : ""}
                        onClick={() => setFilter(f)}
                      >
                        {f === "All records" ? f : label(f)}
                      </button>
                    ),
                  )}
                </div>
                <input
                  aria-label="Search documents"
                  placeholder="Search invoice, file or PO…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="review-layout">
                <section className="document-list" aria-label="Document queue">
                  <div className="list-heading">
                    <h2>Incoming documents</h2>
                    <span>{filtered.length}</span>
                  </div>
                  {!filtered.length ? (
                    <p className="empty">No records match this view.</p>
                  ) : (
                    filtered.map((d) => (
                      <button
                        key={d.id}
                        className={
                          "document-card " +
                          (d.id === selected ? "selected" : "")
                        }
                        onClick={() => choose(d.id)}
                      >
                        <span className="file-mark">
                          {d.name.endsWith(".png") ? "PNG" : "PDF"}
                        </span>
                        <div>
                          <strong>{d.fields.invoice || d.name}</strong>
                          <small>
                            {reference?.vendors.find(
                              (v) => v.id === d.fields.vendor,
                            )?.name ?? d.name}
                          </small>
                          <span className={"badge " + d.status}>
                            {label(d.status)}
                          </span>
                        </div>
                        <span className="card-amount">
                          {d.fields.total ? (
                            <>
                              {d.fields.currency} {d.fields.total}
                            </>
                          ) : (
                            "—"
                          )}
                          <small>
                            {d.status === "review"
                              ? d.canApprove
                                ? "Checks clear"
                                : d.issues + " checks to resolve"
                              : d.fields.po}
                          </small>
                        </span>
                      </button>
                    ))
                  )}
                  <div className="queue-foot">
                    <span>◇</span>
                    <p>
                      Matching checks help the reviewer. They never approve a
                      document automatically.
                    </p>
                  </div>
                </section>
                <section className="review-panel">
                  {!doc ? (
                    <div className="empty">
                      <h2>Select a document</h2>
                      <p>Upload a PDF or PNG to begin actual local OCR.</p>
                    </div>
                  ) : (
                    <>
                      <div className="document-heading">
                        <div>
                          <p className="eyebrow">REVIEW RECORD</p>
                          <h2>{doc.fields.invoice || doc.name}</h2>
                          <p>
                            {doc.name} <span>·</span> Version {doc.version}
                          </p>
                        </div>
                        <span className={"badge " + doc.status}>
                          {label(doc.status)}
                        </span>
                      </div>
                      {doc.status === "processing" ? (
                        <div className="empty processing-state">
                          <span className="spinner" />
                          <h2>Reading the document locally…</h2>
                          <p>
                            Pages are rasterized and passed through the
                            installed English OCR model.
                          </p>
                        </div>
                      ) : doc.status === "failed" ? (
                        <div className="empty">
                          <h2>Extraction stopped</h2>
                          <p>{doc.error}</p>
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await post(
                                  "/api/documents/" + doc.id + "/retry",
                                  { version: doc.version },
                                );
                                const d = await load(doc.id);
                                setDoc(d);
                                await refresh();
                              } catch (e) {
                                setError(
                                  e instanceof Error
                                    ? e.message
                                    : "Retry refused.",
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Retry local OCR
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="review-tabs">
                            {[
                              "Fields",
                              "Match evidence",
                              "Decision history",
                            ].map((t) => (
                              <button
                                key={t}
                                className={t === tab ? "active" : ""}
                                onClick={() => setTab(t)}
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                          {tab === "Fields" && (
                            <div className="extraction-layout">
                              <section className="source-view">
                                <div className="source-toolbar">
                                  <strong>Source document</strong>
                                  <div>
                                    <select
                                      aria-label="Source page"
                                      value={pageNo}
                                      onChange={(e) =>
                                        setPageNo(Number(e.target.value))
                                      }
                                    >
                                      {doc.pages.map((n) => (
                                        <option value={n} key={n}>
                                          Page {n}
                                        </option>
                                      ))}
                                    </select>
                                    <a
                                      href={
                                        "/api/documents/" + doc.id + "/original"
                                      }
                                      download
                                    >
                                      Original ↗
                                    </a>
                                  </div>
                                </div>
                                <div className="source-paper">
                                  <img
                                    alt={
                                      "Original rasterized page " +
                                      pageNo +
                                      " of " +
                                      doc.name
                                    }
                                    src={
                                      "/api/documents/" +
                                      doc.id +
                                      "/pages/" +
                                      pageNo
                                    }
                                  />
                                  {evidenceLine &&
                                    evidenceLine.page === pageNo && (
                                      <span
                                        className="source-highlight"
                                        data-testid="source-highlight"
                                        style={{
                                          left: evidenceLine.bbox.x * 100 + "%",
                                          top: evidenceLine.bbox.y * 100 + "%",
                                          width:
                                            evidenceLine.bbox.width * 100 + "%",
                                          height:
                                            evidenceLine.bbox.height * 100 +
                                            "%",
                                        }}
                                      />
                                    )}
                                </div>
                                <div className="source-caption">
                                  <span>
                                    OCR engine score{" "}
                                    <b>
                                      {doc.extraction?.confidence.toFixed(1)} /
                                      100
                                    </b>
                                  </span>
                                  <small>
                                    This score is not calibrated field accuracy.
                                  </small>
                                </div>
                                {evidenceLine && (
                                  <div className="source-quote">
                                    <small>ORIGINAL OCR SOURCE LINE</small>
                                    <p>{evidenceLine.text}</p>
                                  </div>
                                )}
                              </section>
                              <section className="field-editor">
                                <div className="field-head">
                                  <h3>Extracted fields</h3>
                                  <span>REVIEW REQUIRED</span>
                                </div>
                                <p className="field-hint">
                                  Click a source marker to inspect the original
                                  line. Human edits keep the original OCR
                                  evidence.
                                </p>
                                {draft && (
                                  <>
                                    <label>
                                      Supplier
                                      <div className="field-row">
                                        <select
                                          aria-label="Supplier"
                                          value={draft.vendor}
                                          disabled={
                                            doc.status !== "review" || busy
                                          }
                                          onChange={(e) =>
                                            setDraft({
                                              ...draft,
                                              vendor: e.target.value,
                                            })
                                          }
                                        >
                                          <option value="">
                                            Choose supplier…
                                          </option>
                                          {reference?.vendors.map((v) => (
                                            <option value={v.id} key={v.id}>
                                              {v.name}
                                            </option>
                                          ))}
                                        </select>
                                        <button
                                          className="source-link"
                                          title="Show supplier source line"
                                          aria-label="Show supplier source"
                                          onClick={() => reveal("vendor")}
                                        >
                                          ⊡
                                        </button>
                                      </div>
                                    </label>
                                    <div className="field-grid">
                                      {(
                                        [
                                          "invoice",
                                          "date",
                                          "currency",
                                          "po",
                                          "subtotal",
                                          "tax",
                                          "total",
                                        ] as const
                                      ).map((k) => (
                                        <label key={k}>
                                          {
                                            {
                                              invoice: "Invoice number",
                                              date: "Invoice date",
                                              currency: "Currency",
                                              po: "Purchase order",
                                              subtotal: "Subtotal",
                                              tax: "Tax amount",
                                              total: "Invoice total",
                                            }[k]
                                          }
                                          <div className="field-row">
                                            <input
                                              aria-label={k}
                                              value={draft[k]}
                                              disabled={
                                                doc.status !== "review" || busy
                                              }
                                              onChange={(e) =>
                                                setDraft({
                                                  ...draft,
                                                  [k]: e.target.value,
                                                })
                                              }
                                            />
                                            <button
                                              className="source-link"
                                              aria-label={
                                                "Show " + k + " source"
                                              }
                                              onClick={() => reveal(k)}
                                            >
                                              ⊡
                                            </button>
                                          </div>
                                        </label>
                                      ))}
                                    </div>
                                    <div className="line-heading">
                                      <h3>Line items</h3>
                                      <button
                                        className="text-button"
                                        disabled={
                                          doc.status !== "review" ||
                                          busy ||
                                          draft.lines.length >= 30
                                        }
                                        onClick={() =>
                                          setDraft({
                                            ...draft,
                                            lines: [
                                              ...draft.lines,
                                              {
                                                sku: "",
                                                quantity: "",
                                                unitPrice: "",
                                                amount: "",
                                              },
                                            ],
                                          })
                                        }
                                      >
                                        ＋ Add line
                                      </button>
                                    </div>
                                    {draft.lines.map((l, i) => (
                                      <div className="line-editor" key={i}>
                                        <div className="line-id">
                                          <span>LINE {i + 1}</span>
                                          <button
                                            className="text-button"
                                            onClick={() => reveal("line-" + i)}
                                          >
                                            Show source ⊡
                                          </button>
                                          <button
                                            className="remove-line"
                                            aria-label={
                                              "Remove line " + (i + 1)
                                            }
                                            disabled={
                                              doc.status !== "review" || busy
                                            }
                                            onClick={() =>
                                              setDraft({
                                                ...draft,
                                                lines: draft.lines.filter(
                                                  (_, n) => n !== i,
                                                ),
                                              })
                                            }
                                          >
                                            ×
                                          </button>
                                        </div>
                                        <div className="line-grid">
                                          {(
                                            [
                                              "sku",
                                              "quantity",
                                              "unitPrice",
                                              "amount",
                                            ] as const
                                          ).map((k) => (
                                            <label key={k}>
                                              {
                                                {
                                                  sku: "SKU",
                                                  quantity: "Qty",
                                                  unitPrice: "Unit price",
                                                  amount: "Amount",
                                                }[k]
                                              }
                                              <input
                                                aria-label={
                                                  "Line " + (i + 1) + " " + k
                                                }
                                                value={l[k]}
                                                disabled={
                                                  doc.status !== "review" ||
                                                  busy
                                                }
                                                onChange={(e) =>
                                                  setDraft({
                                                    ...draft,
                                                    lines: draft.lines.map(
                                                      (line, n) =>
                                                        n === i
                                                          ? {
                                                              ...line,
                                                              [k]: e.target
                                                                .value,
                                                            }
                                                          : line,
                                                    ),
                                                  })
                                                }
                                              />
                                            </label>
                                          ))}
                                        </div>
                                      </div>
                                    ))}
                                  </>
                                )}
                              </section>
                            </div>
                          )}
                          {tab === "Match evidence" && (
                            <section className="match-evidence">
                              <div className="match-summary">
                                <span
                                  className={
                                    doc.canApprove ? "pass-icon" : "issue-icon"
                                  }
                                >
                                  {doc.canApprove ? "✓" : "!"}
                                </span>
                                <div>
                                  <h3>
                                    {doc.canApprove
                                      ? "Deterministic checks are clear."
                                      : "Resolve these checks before approval."}
                                  </h3>
                                  <p>
                                    Validation uses saved values and current
                                    purchase-order availability.
                                  </p>
                                </div>
                              </div>
                              <div className="checks">
                                {doc.checks.map((c) => (
                                  <article
                                    key={c.code}
                                    className={
                                      c.ok ? "check-pass" : "check-fail"
                                    }
                                  >
                                    <span>{c.ok ? "✓" : "!"}</span>
                                    <div>
                                      <strong>{c.label}</strong>
                                      <p>{c.detail}</p>
                                    </div>
                                    <b>{c.ok ? "PASS" : "REVIEW"}</b>
                                  </article>
                                ))}
                              </div>
                              <h3 className="table-title">
                                Invoice × purchase order × goods received
                              </h3>
                              <div className="table-scroll">
                                <table>
                                  <thead>
                                    <tr>
                                      <th>SKU</th>
                                      <th>Invoice qty</th>
                                      <th>Ordered</th>
                                      <th>Received</th>
                                      <th>Already approved</th>
                                      <th>Available</th>
                                      <th>PO unit price</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {doc.matching.map((m, i) => (
                                      <tr key={i}>
                                        <td>{m.sku}</td>
                                        <td>{m.quantity}</td>
                                        <td>{m.ordered}</td>
                                        <td>{m.received}</td>
                                        <td>{m.allocated}</td>
                                        <td>{m.available}</td>
                                        <td>{m.unitPrice}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                              <p className="field-hint">
                                Tax is checked arithmetically. Tax rates,
                                deductibility and legal invoice compliance are
                                not determined.
                              </p>
                            </section>
                          )}
                          {tab === "Decision history" && (
                            <section className="history">
                              <div className="fingerprint">
                                <span>ORIGINAL FILE / SHA-256</span>
                                <code>{doc.sha256}</code>
                                <a
                                  className="secondary"
                                  href={
                                    "/api/documents/" + doc.id + "/evidence"
                                  }
                                  download
                                >
                                  Export review evidence ↗
                                </a>
                              </div>
                              {doc.events.map((e) => (
                                <article key={e.id}>
                                  <span className="event-dot" />
                                  <div>
                                    <strong>
                                      {e.kind === "extracted"
                                        ? "Local OCR completed"
                                        : e.kind === "save"
                                          ? "Fields corrected"
                                          : e.kind === "approve"
                                            ? "Human approval recorded"
                                            : e.kind === "reopen"
                                              ? "Decision reopened"
                                              : e.kind === "reject"
                                                ? "Record rejected"
                                                : e.kind}
                                    </strong>
                                    <p>{e.note}</p>
                                    <small>
                                      {new Date(e.created).toLocaleString()} ·
                                      Local workspace operator
                                    </small>
                                  </div>
                                </article>
                              ))}
                            </section>
                          )}
                          <div className="decision-bar">
                            <div className="decision-state">
                              <span
                                className={
                                  doc.canApprove ? "pass-icon" : "issue-icon"
                                }
                              >
                                {doc.canApprove ? "✓" : "!"}
                              </span>
                              <div>
                                <strong>
                                  {changed
                                    ? "Unsaved corrections"
                                    : doc.canApprove
                                      ? "Checks clear · human review still required"
                                      : doc.checks.filter((c) => !c.ok).length +
                                        " checks require attention"}
                                </strong>
                                <p>
                                  {changed
                                    ? "Save corrections to recalculate validation."
                                    : "Approval rechecks current references and allocations atomically."}
                                </p>
                              </div>
                            </div>
                            <label className="reason-label">
                              Review reason
                              <textarea
                                aria-label="Review reason"
                                placeholder="Describe what you checked or corrected…"
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                maxLength={500}
                              />
                            </label>
                            <div className="decision-actions">
                              {doc.status === "review" ? (
                                <>
                                  <button
                                    className="secondary"
                                    disabled={
                                      busy || !changed || note.trim().length < 5
                                    }
                                    onClick={() => review("save")}
                                  >
                                    Save corrections
                                  </button>
                                  <button
                                    className="text-button reject"
                                    disabled={busy || note.trim().length < 5}
                                    onClick={() => review("reject")}
                                  >
                                    Reject record
                                  </button>
                                  <button
                                    className="primary"
                                    disabled={
                                      busy ||
                                      !!changed ||
                                      !doc.canApprove ||
                                      note.trim().length < 5
                                    }
                                    onClick={() => review("approve")}
                                  >
                                    Approve record
                                  </button>
                                </>
                              ) : (
                                <button
                                  className="secondary"
                                  disabled={busy || note.trim().length < 5}
                                  onClick={() => review("reopen")}
                                >
                                  Reopen for review
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </section>
              </div>
            </>
          )}
          {view === "Purchase orders" && (
            <section className="reference-panel">
              <div className="section-heading">
                <div>
                  <h2>Purchase-order reference</h2>
                  <p>
                    Revision {reference?.revision} · Synthetic ordered and
                    received quantities
                  </p>
                </div>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => referenceUpload.current?.click()}
                >
                  Import reference JSON
                </button>
              </div>
              {reference?.orders.map((p) => (
                <article className="purchase-order" key={p.number}>
                  <div>
                    <h3>{p.number}</h3>
                    <span>
                      {reference.vendors.find((v) => v.id === p.vendor)?.name} ·{" "}
                      {p.currency}
                    </span>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Description</th>
                          <th>Ordered</th>
                          <th>Received</th>
                          <th>Unit price</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.lines.map((l) => (
                          <tr key={l.sku}>
                            <td>{l.sku}</td>
                            <td>{l.description}</td>
                            <td>{l.ordered}</td>
                            <td>{l.received}</td>
                            <td>{l.unitPrice}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              ))}
              <p className="field-hint">
                Replacing references is blocked while approvals exist. Reopen
                those decisions first. The current release supports USD and
                whole item quantities; it does not connect to an ERP.
              </p>
            </section>
          )}
          {view === "How review works" && (
            <section className="how-panel">
              <div className="how-grid">
                {[
                  [
                    "01",
                    "Read the actual source",
                    "PDF pages are rendered locally. Tesseract recognizes printed English text from pixels. Label-based parsing proposes fields; it is not an LLM and does not understand arbitrary invoice layouts.",
                  ],
                  [
                    "02",
                    "Check every relationship",
                    "Amounts use integer cents. Supplier, currency, line arithmetic and duplicate keys are checked. Quantities must fit both the order and goods received, after previous approvals.",
                  ],
                  [
                    "03",
                    "Record a human decision",
                    "Corrections require a reason. Approval revalidates inside a SQLite transaction. Stale decisions are refused. Reopening releases allocated quantities and preserves history.",
                  ],
                  [
                    "04",
                    "Export only reviewed records",
                    "CSV includes approved documents. The evidence export retains original OCR, line coordinates, file hash and reviewer actions. No invoice is posted to an accounting service or paid.",
                  ],
                ].map(([n, h, p]) => (
                  <article key={n}>
                    <span>{n}</span>
                    <h2>{h}</h2>
                    <p>{p}</p>
                  </article>
                ))}
              </div>
              <div className="limitations">
                <h3>Reference boundary</h3>
                <p>
                  This is a local single-operator workspace without sign-in,
                  role separation or production hosting. All bundled examples
                  are synthetic. OCR scores are not accuracy probabilities;
                  benchmark results are limited to the published fixtures.
                  Handwriting, arbitrary layouts, languages beyond English, tax
                  decisions, email ingestion and live accounting integrations
                  are outside this release.
                </p>
              </div>
            </section>
          )}
          <footer>
            <span>
              InvoiceDock <b>·</b> A source, a check, a decision.
            </span>
            <span>Local OCR / SQLite evidence / Human review</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
function Metric({
  title,
  value,
  text,
}: {
  title: string;
  value: string;
  text: string;
}) {
  return (
    <section className="metric">
      <p>{title}</p>
      <strong>{value}</strong>
      <small>{text}</small>
    </section>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
