import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  FilesIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ArrowSquareOutIcon,
  CrosshairIcon,
  CheckCircleIcon,
  WarningCircleIcon,
  PlusIcon,
  XIcon,
  DownloadSimpleIcon,
  UploadSimpleIcon,
  DotsThreeIcon,
  ArrowCounterClockwiseIcon,
} from "@phosphor-icons/react";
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
    [notice, setNotice] = useState(""),
    [pendingSelection, setPendingSelection] = useState<string | null>(null);
  const upload = useRef<HTMLInputElement>(null),
    referenceUpload = useRef<HTMLInputElement>(null),
    discardDialog = useRef<HTMLDialogElement>(null);
  const selectedRef = useRef("");
  useEffect(() => {
    if (pendingSelection) discardDialog.current?.showModal();
  }, [pendingSelection]);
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
  function choose(id: string, discard = false) {
    if (selectedRef.current !== id && changed && !discard) {
      setPendingSelection(id);
      return;
    }
    setPendingSelection(null);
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
  const position = docs.findIndex((d) => d.id === selected);
  const locked = doc?.status !== "review" || busy;
  const checkGroup = (codes: string[]) =>
    doc?.checks.filter((c) => codes.includes(c.code)) ?? [];
  const groups = [
    {
      name: "Amounts balance",
      codes: ["totals", "lines"],
      detail: "Items, subtotal, tax and total",
    },
    {
      name: "Reference and identity",
      codes: [
        "required",
        "identity",
        "vendor",
        "order",
        "currency",
        "duplicate",
      ],
      detail: doc?.fields.po || "Purchase order and supplier",
    },
    {
      name: "Received quantities and price",
      codes: ["match"],
      detail:
        doc?.matching
          .map((m) => `${m.sku}: ${m.available} available`)
          .join(" · ") || "No matching invoice lines",
    },
  ];
  return (
    <div className="app-shell">
      <header className="bench-header">
        <a className="brand" href="/" aria-label="InvoiceDock home">
          <FilesIcon size={25} weight="regular" />
          <span>InvoiceDock</span>
        </a>
        <details className="queue-menu">
          <summary aria-label="Open document queue">
            Review queue <CaretDownIcon size={14} />
          </summary>
          <section className="queue-popover" aria-label="Document queue">
            <div className="list-heading">
              <h2>Incoming documents</h2>
              <span>{filtered.length}</span>
            </div>
            <input
              aria-label="Search documents"
              placeholder="Search invoice, file or PO…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="filter-tabs">
              {["All records", "review", "approved", "rejected"].map((f) => (
                <button
                  key={f}
                  className={filter === f ? "active" : ""}
                  onClick={() => setFilter(f)}
                >
                  {f === "All records" ? f : label(f)}
                </button>
              ))}
            </div>
            <div className="queue-records">
              {!filtered.length ? (
                <p className="empty">No records match this view.</p>
              ) : (
                filtered.map((d) => (
                  <button
                    key={d.id}
                    className={
                      "document-card " + (d.id === selected ? "selected" : "")
                    }
                    disabled={busy}
                    onClick={(e) => {
                      choose(d.id);
                      e.currentTarget
                        .closest("details")
                        ?.removeAttribute("open");
                      setView("Review queue");
                    }}
                  >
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
                      {d.fields.total
                        ? `${d.fields.currency} ${d.fields.total}`
                        : "—"}
                      <small>
                        {d.status === "review"
                          ? d.canApprove
                            ? "Checks clear"
                            : `${d.issues} checks to resolve`
                          : d.fields.po}
                      </small>
                    </span>
                  </button>
                ))
              )}
            </div>
            <p className="queue-foot">
              Local documents · Every approval requires a human decision.
            </p>
          </section>
        </details>
        <span className="breadcrumb-slash">/</span>
        <span className="breadcrumb-current">
          {view === "Review queue"
            ? doc?.fields.invoice || "Document review"
            : view}
        </span>
        <div className="header-right">
          <div className="queue-pager">
            <button
              aria-label="Previous document"
              disabled={position <= 0 || busy}
              onClick={() => {
                choose(docs[position - 1].id);
                setView("Review queue");
              }}
            >
              <CaretLeftIcon size={16} />
            </button>
            <span>
              {position + 1} of {docs.length} in queue
            </span>
            <button
              aria-label="Next document"
              disabled={position < 0 || position >= docs.length - 1 || busy}
              onClick={() => {
                choose(docs[position + 1].id);
                setView("Review queue");
              }}
            >
              <CaretRightIcon size={16} />
            </button>
          </div>
          <span className="today">
            Today: {new Date().toLocaleDateString("en-CA")}
          </span>
          <details className="workspace-menu">
            <summary aria-label="Workspace actions">
              <DotsThreeIcon size={24} />
            </summary>
            <nav aria-label="Workspace">
              {["Review queue", "Purchase orders", "How review works"].map(
                (v) => (
                  <button
                    key={v}
                    onClick={(e) => {
                      setView(v);
                      e.currentTarget
                        .closest("details")
                        ?.removeAttribute("open");
                    }}
                  >
                    {v}
                  </button>
                ),
              )}
              <hr />
              <button
                disabled={busy || !!changed}
                onClick={() => upload.current?.click()}
              >
                <UploadSimpleIcon />
                Upload document
              </button>
              <a href="/api/export.csv" download>
                <DownloadSimpleIcon />
                Export approved
              </a>
              <a
                href="https://github.com/SemmAlexx/invoicedock"
                target="_blank"
                rel="noreferrer"
              >
                Source & verified scope <ArrowSquareOutIcon />
              </a>
            </nav>
          </details>
        </div>
      </header>
      <input
        ref={upload}
        className="file-input"
        type="file"
        accept=".pdf,.png"
        aria-label="Upload invoice"
        disabled={!!changed}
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
      <main>
        {pendingSelection && (
          <dialog
            ref={discardDialog}
            className="draft-dialog"
            role="alertdialog"
            aria-label="Unsaved corrections"
            onCancel={() => setPendingSelection(null)}
          >
            <div>
              <h2>Keep your corrections?</h2>
              <p>
                Save this record before switching, or discard the unsaved
                fields.
              </p>
              <div className="dialog-actions">
                <button
                  className="secondary"
                  onClick={() => setPendingSelection(null)}
                  autoFocus
                >
                  Keep reviewing
                </button>
                <button
                  className="primary"
                  onClick={() => choose(pendingSelection, true)}
                >
                  Discard and switch
                </button>
              </div>
            </div>
          </dialog>
        )}
        {error && (
          <div role="alert" className="error">
            <WarningCircleIcon />
            <div>
              <strong>Operation refused</strong>
              <p>{error}</p>
            </div>
            <button aria-label="Dismiss error" onClick={() => setError("")}>
              <XIcon />
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className="notice">
            <CheckCircleIcon />
            {notice}
            <button
              aria-label="Dismiss notification"
              onClick={() => setNotice("")}
            >
              <XIcon />
            </button>
          </div>
        )}
        {view === "Review queue" &&
          (!doc ? (
            <div className="empty">
              <h2>{state ? "Select a document" : "Opening workspace…"}</h2>
              <p>Upload a PDF or PNG to begin local OCR.</p>
              <button
                className="primary"
                disabled={!state || busy}
                onClick={() => upload.current?.click()}
              >
                Upload document
              </button>
            </div>
          ) : (
            <div className="document-bench">
              <section className="source-view" aria-label="Original invoice">
                {doc.pages.length > 0 ? (
                  <div className="source-paper">
                    <img
                      alt={`Original rasterized page ${pageNo} of ${doc.name}`}
                      src={`/api/documents/${doc.id}/pages/${pageNo}`}
                    />
                    {evidenceLine && evidenceLine.page === pageNo && (
                      <span
                        className="source-highlight"
                        data-testid="source-highlight"
                        style={{
                          left: evidenceLine.bbox.x * 100 + "%",
                          top: evidenceLine.bbox.y * 100 + "%",
                          width: evidenceLine.bbox.width * 100 + "%",
                          height: evidenceLine.bbox.height * 100 + "%",
                        }}
                      />
                    )}
                  </div>
                ) : (
                  <div className="source-placeholder">
                    <FilesIcon size={40} />
                    <p>
                      {doc.status === "processing"
                        ? "Rendering original document…"
                        : "No rendered page available."}
                    </p>
                  </div>
                )}
                <div className="source-toolbar">
                  <span>{doc.name}</span>
                  <div>
                    <select
                      aria-label="Source page"
                      value={pageNo}
                      disabled={!doc.pages.length}
                      onChange={(e) => setPageNo(Number(e.target.value))}
                    >
                      {doc.pages.map((n) => (
                        <option value={n} key={n}>
                          Page {n}
                        </option>
                      ))}
                    </select>
                    <a href={`/api/documents/${doc.id}/original`} download>
                      Original <ArrowSquareOutIcon size={14} />
                    </a>
                  </div>
                </div>
                {evidenceLine && (
                  <div className="source-quote">
                    <small>ORIGINAL OCR SOURCE LINE</small>
                    <p>{evidenceLine.text}</p>
                    <button
                      aria-label="Close source highlight"
                      onClick={() => setSource(null)}
                    >
                      <XIcon />
                    </button>
                  </div>
                )}
                {doc.extraction && (
                  <p className="source-caption">
                    OCR engine score{" "}
                    <b>{doc.extraction.confidence.toFixed(1)} / 100</b> · Not
                    calibrated field accuracy.
                  </p>
                )}
              </section>
              <section className="review-panel" aria-label="Invoice review">
                <div className="document-heading">
                  <div>
                    <h1>{doc.fields.invoice || doc.name}</h1>
                    <p>
                      Version {doc.version} ·{" "}
                      {doc.status === "review"
                        ? "Human review required"
                        : label(doc.status)}
                    </p>
                  </div>
                  <span className={"badge " + doc.status}>
                    {label(doc.status)}
                  </span>
                </div>
                {doc.status === "processing" ? (
                  <div className="empty processing-state">
                    <h2>Reading the document locally…</h2>
                    <p>
                      Pages are rendered and passed through the installed
                      English OCR model.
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
                          await post(`/api/documents/${doc.id}/retry`, {
                            version: doc.version,
                          });
                          await load(doc.id);
                          await refresh();
                        } catch (e) {
                          setError(
                            e instanceof Error ? e.message : "Retry refused.",
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <ArrowCounterClockwiseIcon />
                      Retry local OCR
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="review-tabs" aria-label="Review sections">
                      {["Fields", "Match evidence", "Decision history"].map(
                        (t) => (
                          <button
                            key={t}
                            className={tab === t ? "active" : ""}
                            onClick={() => setTab(t)}
                          >
                            {t}
                          </button>
                        ),
                      )}
                      <span className="record-version">
                        Version {doc.version}
                      </span>
                    </div>
                    {tab === "Fields" && draft && (
                      <section className="field-editor">
                        <h2
                          className="section-title"
                          aria-label="Extracted fields"
                        >
                          Invoice details
                        </h2>
                        <label className="detail-row">
                          <span>Supplier</span>
                          <div className="field-row">
                            <select
                              aria-label="Supplier"
                              value={draft.vendor}
                              disabled={locked}
                              onChange={(e) =>
                                setDraft({ ...draft, vendor: e.target.value })
                              }
                            >
                              <option value="">Choose supplier…</option>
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
                              disabled={
                                doc.extraction?.sources.vendor === undefined
                              }
                              onClick={() => reveal("vendor")}
                            >
                              <CrosshairIcon size={15} />
                            </button>
                          </div>
                        </label>
                        {(
                          [
                            "invoice",
                            "date",
                            "po",
                            "currency",
                            "subtotal",
                            "tax",
                            "total",
                          ] as const
                        ).map((k) => (
                          <label
                            className={
                              "detail-row " + (k === "total" ? "total-row" : "")
                            }
                            key={k}
                          >
                            <span>
                              {
                                {
                                  invoice: "Invoice number",
                                  date: "Invoice date",
                                  po: "Purchase order",
                                  currency: "Currency",
                                  subtotal: "Subtotal",
                                  tax: "Tax",
                                  total: "Total",
                                }[k]
                              }
                            </span>
                            <div className="field-row">
                              <input
                                aria-label={k}
                                value={draft[k]}
                                disabled={locked}
                                spellCheck={false}
                                onChange={(e) =>
                                  setDraft({ ...draft, [k]: e.target.value })
                                }
                              />
                              <button
                                className="source-link"
                                aria-label={`Show ${k} source`}
                                disabled={
                                  doc.extraction?.sources[k] === undefined
                                }
                                onClick={() => reveal(k)}
                              >
                                <CrosshairIcon size={15} />
                              </button>
                            </div>
                          </label>
                        ))}
                        <section className="line-items">
                          <div className="section-heading">
                            <h2>Line items</h2>
                            <button
                              className="text-button add-line"
                              disabled={locked || draft.lines.length >= 30}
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
                              <PlusIcon size={13} />
                              Add line
                            </button>
                          </div>
                          <div className="line-column-head">
                            <span>SKU</span>
                            <span>Quantity</span>
                            <span>Unit price</span>
                            <span>Amount</span>
                            <span />
                          </div>
                          {draft.lines.map((l, i) => (
                            <div className="line-editor" key={i}>
                              <div className="line-grid">
                                {(
                                  [
                                    "sku",
                                    "quantity",
                                    "unitPrice",
                                    "amount",
                                  ] as const
                                ).map((k) => (
                                  <input
                                    key={k}
                                    aria-label={`Line ${i + 1} ${k}`}
                                    value={l[k]}
                                    disabled={locked}
                                    spellCheck={false}
                                    onChange={(e) =>
                                      setDraft({
                                        ...draft,
                                        lines: draft.lines.map((line, n) =>
                                          n === i
                                            ? { ...line, [k]: e.target.value }
                                            : line,
                                        ),
                                      })
                                    }
                                  />
                                ))}
                                <button
                                  className="remove-line"
                                  title={`Remove line ${i + 1}`}
                                  aria-label={`Remove line ${i + 1}`}
                                  disabled={locked}
                                  onClick={() =>
                                    setDraft({
                                      ...draft,
                                      lines: draft.lines.filter(
                                        (_, n) => n !== i,
                                      ),
                                    })
                                  }
                                >
                                  <XIcon size={12} />
                                </button>
                              </div>
                              <button
                                className="line-source"
                                title={`Show source · line ${i + 1}`}
                                disabled={
                                  doc.extraction?.sources[`line-${i}`] ===
                                  undefined
                                }
                                onClick={() => reveal(`line-${i}`)}
                              >
                                <CrosshairIcon size={12} />
                                Show source · line {i + 1}
                              </button>
                            </div>
                          ))}
                        </section>
                        <section className="matching-summary">
                          <div className="section-heading">
                            <h2>Matching summary</h2>
                            <button
                              className="text-button"
                              onClick={() => setTab("Match evidence")}
                            >
                              Details <CaretRightIcon size={12} />
                            </button>
                          </div>
                          {groups.map((g) => {
                            const checks = checkGroup(g.codes);
                            const ok =
                              checks.length === g.codes.length &&
                              checks.every((c) => c.ok);
                            return (
                              <div
                                className={
                                  "summary-check " +
                                  (ok ? "check-pass" : "check-fail")
                                }
                                key={g.name}
                              >
                                {ok ? (
                                  <CheckCircleIcon size={22} weight="duotone" />
                                ) : (
                                  <WarningCircleIcon
                                    size={22}
                                    weight="duotone"
                                  />
                                )}
                                <div>
                                  <strong>{g.name}</strong>
                                  <small>
                                    {ok
                                      ? g.detail
                                      : checks
                                          .filter((c) => !c.ok)
                                          .map((c) => c.label)
                                          .join(" · ") || "Needs review"}
                                  </small>
                                </div>
                              </div>
                            );
                          })}
                        </section>
                      </section>
                    )}
                    {tab === "Match evidence" && (
                      <section className="match-evidence">
                        <div className="match-summary">
                          <h2>
                            {doc.canApprove
                              ? "Deterministic checks are clear."
                              : "Resolve these checks before approval."}
                          </h2>
                          <p>
                            Saved values · Reference revision{" "}
                            {reference?.revision} · Current allocations
                          </p>
                        </div>
                        <div className="checks">
                          {doc.checks.map((c) => (
                            <article
                              key={c.code}
                              className={c.ok ? "check-pass" : "check-fail"}
                            >
                              {c.ok ? (
                                <CheckCircleIcon size={20} />
                              ) : (
                                <WarningCircleIcon size={20} />
                              )}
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
                                {[
                                  "SKU",
                                  "Invoice qty",
                                  "Ordered",
                                  "Received",
                                  "Already approved",
                                  "Available",
                                  "PO unit price",
                                ].map((h) => (
                                  <th key={h}>{h}</th>
                                ))}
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
                          Tax is checked arithmetically. Rates, deductibility
                          and legal compliance require separate review.
                        </p>
                      </section>
                    )}
                    {tab === "Decision history" && (
                      <section className="history">
                        <div className="fingerprint">
                          <small>ORIGINAL FILE / SHA-256</small>
                          <code>{doc.sha256}</code>
                          <a
                            className="text-button"
                            href={`/api/documents/${doc.id}/evidence`}
                            download
                          >
                            Export review evidence{" "}
                            <DownloadSimpleIcon size={15} />
                          </a>
                        </div>
                        {doc.events.map((e) => (
                          <article key={e.id}>
                            <CheckCircleIcon size={17} />
                            <div>
                              <strong>
                                {{
                                  extracted: "Local OCR completed",
                                  save: "Fields corrected",
                                  approve: "Human approval recorded",
                                  reopen: "Decision reopened",
                                  reject: "Record rejected",
                                }[e.kind] ?? e.kind}
                              </strong>
                              <p>{e.note}</p>
                              <small>
                                {new Date(e.created).toLocaleString()} · Local
                                workspace operator
                              </small>
                            </div>
                          </article>
                        ))}
                      </section>
                    )}
                    <section className="decision-bar">
                      <div className="decision-state">
                        {changed ? (
                          <>
                            <WarningCircleIcon size={16} />
                            <span>
                              Unsaved corrections. Save to recalculate checks.
                            </span>
                            <button
                              className="text-button"
                              onClick={() =>
                                setDraft(structuredClone(doc.fields))
                              }
                            >
                              Discard edits
                            </button>
                          </>
                        ) : (
                          !doc.canApprove && (
                            <>
                              <WarningCircleIcon size={16} />
                              <span>
                                {doc.checks.filter((c) => !c.ok).length} checks
                                require attention before approval.
                              </span>
                            </>
                          )
                        )}
                      </div>
                      <label className="reason-label">
                        Review reason <span aria-hidden="true">*</span>
                        <textarea
                          aria-label="Review reason"
                          placeholder="Describe what you checked or corrected…"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          maxLength={500}
                          required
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
                            <ArrowCounterClockwiseIcon size={16} />
                            Reopen for review
                          </button>
                        )}
                      </div>
                      <p className="decision-hint">
                        A reason of at least 5 characters is required. Approval
                        records a review; it does not post or pay an invoice.
                      </p>
                    </section>
                  </>
                )}
              </section>
            </div>
          ))}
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
                disabled={busy || !!changed}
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
              those decisions first. The current release supports USD and whole
              item quantities; it does not connect to an ERP.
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
                This is a local single-operator workspace without sign-in, role
                separation or production hosting. All bundled examples are
                synthetic. OCR scores are not accuracy probabilities; benchmark
                results are limited to the published fixtures. Handwriting,
                arbitrary layouts, languages beyond English, tax decisions,
                email ingestion and live accounting integrations are outside
                this release.
              </p>
            </div>
          </section>
        )}
        <footer>
          <span>Synthetic examples · Local OCR · No payment execution</span>
          <div>
            <button onClick={() => setView("Purchase orders")}>
              Purchase orders
            </button>
            <button onClick={() => setView("How review works")}>
              How review works
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
