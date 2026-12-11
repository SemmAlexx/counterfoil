export class Refusal extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}
export const money = (s) => {
  if (typeof s !== "string" || !/^\d{1,8}\.\d{2}$/.test(s))
    throw new Refusal("Use a non-negative amount with exactly two decimals.");
  const [a, b] = s.split(".");
  return Number(a) * 100 + Number(b);
};
export const decimal = (c) => (c / 100).toFixed(2);
export function validateReference(ref) {
  if (
    !ref ||
    !Array.isArray(ref.vendors) ||
    !Array.isArray(ref.orders) ||
    !ref.vendors.length ||
    ref.vendors.length > 50 ||
    ref.orders.length > 100
  )
    throw new Refusal("Reference needs 1–50 vendors and at most 100 orders.");
  const vendors = new Set(),
    orders = new Set();
  for (const v of ref.vendors) {
    if (
      !/^[a-z0-9-]{1,40}$/.test(v.id) ||
      typeof v.name !== "string" ||
      v.name.length < 3 ||
      v.name.length > 80 ||
      v.currency !== "USD" ||
      vendors.has(v.id)
    )
      throw new Refusal(
        "Invalid or duplicate reference vendor. This release supports USD.",
      );
    vendors.add(v.id);
  }
  for (const p of ref.orders) {
    if (
      !/^[A-Z0-9-]{3,40}$/.test(p.number) ||
      orders.has(p.number) ||
      !vendors.has(p.vendor) ||
      p.currency !== "USD" ||
      !Array.isArray(p.lines) ||
      !p.lines.length ||
      p.lines.length > 30
    )
      throw new Refusal("Invalid or duplicate purchase order.");
    orders.add(p.number);
    const skus = new Set();
    for (const l of p.lines) {
      if (
        !/^[A-Z0-9-]{2,30}$/.test(l.sku) ||
        skus.has(l.sku) ||
        typeof l.description !== "string" ||
        l.description.length > 120 ||
        !Number.isInteger(l.ordered) ||
        !Number.isInteger(l.received) ||
        l.received < 0 ||
        l.ordered < 1 ||
        l.ordered > 1000000 ||
        l.received > l.ordered
      )
        throw new Refusal("Invalid reference line or received quantity.");
      money(l.unitPrice);
      skus.add(l.sku);
    }
  }
  return ref;
}
export function validateFields(f) {
  if (!f || typeof f !== "object" || Array.isArray(f))
    throw new Refusal("Expected invoice fields.");
  const result = {};
  for (const name of [
    "vendor",
    "invoice",
    "date",
    "currency",
    "po",
    "subtotal",
    "tax",
    "total",
  ]) {
    if (typeof f[name] !== "string" || f[name].length > 100)
      throw new Refusal("Invalid invoice field: " + name);
    result[name] = f[name].trim();
  }
  if (!Array.isArray(f.lines) || f.lines.length > 30)
    throw new Refusal("At most 30 invoice lines are supported.");
  result.lines = f.lines.map((l) => {
    if (
      typeof l.sku !== "string" ||
      l.sku.length > 30 ||
      typeof l.quantity !== "string" ||
      l.quantity.length > 10 ||
      typeof l.unitPrice !== "string" ||
      l.unitPrice.length > 20 ||
      typeof l.amount !== "string" ||
      l.amount.length > 20
    )
      throw new Refusal("Invalid invoice line.");
    return {
      sku: l.sku.trim(),
      quantity: l.quantity.trim(),
      unitPrice: l.unitPrice.trim(),
      amount: l.amount.trim(),
    };
  });
  return result;
}
export function extractInvoice(lines, reference) {
  const fields = {
    vendor: "",
    invoice: "",
    date: "",
    currency: "",
    po: "",
    subtotal: "",
    tax: "",
    total: "",
    lines: [],
  };
  const sources = {};
  const patterns = {
    vendor: /^Supplier\s*:\s*(.+)$/i,
    invoice: /^Invoice\s*:\s*([A-Z0-9-]+)$/i,
    date: /^Date\s*:\s*(\d{4}-\d{2}-\d{2})$/i,
    currency: /^Currency\s*:\s*([A-Z]{3})$/i,
    po: /^PO\s*:\s*([A-Z0-9-]+)$/i,
    subtotal: /^Subtotal\s*:\s*([\d,.]+)$/i,
    tax: /^Tax\s*:\s*([\d,.]+)$/i,
    total: /^Total\s*:\s*([\d,.]+)$/i,
  };
  for (const [index, line] of lines.entries()) {
    const text = line.text.trim();
    for (const [key, re] of Object.entries(patterns)) {
      const m = text.match(re);
      if (m && !fields[key]) {
        let value = m[1];
        if (key === "vendor") {
          const v = reference.vendors.find(
            (v) => v.name.toLowerCase() === value.toLowerCase(),
          );
          value = v?.id ?? "";
        }
        if (["subtotal", "tax", "total"].includes(key))
          value = value.replaceAll(",", "");
        fields[key] = value;
        sources[key] = index;
      }
    }
    const item = text.match(
      /^([A-Z][A-Z0-9-]{1,29})\s+(\d{1,6})\s+(\d{1,8}\.\d{2})\s+(\d{1,8}\.\d{2})$/,
    );
    if (item) {
      const n = fields.lines.length;
      fields.lines.push({
        sku: item[1],
        quantity: item[2],
        unitPrice: item[3],
        amount: item[4],
      });
      sources["line-" + n] = index;
    }
  }
  return { fields, sources };
}
export function checksFor(
  fields,
  reference,
  allocations = [],
  duplicates = [],
) {
  const checks = [];
  const add = (code, ok, label, detail) =>
    checks.push({ code, ok, label, detail });
  const required = [
    "vendor",
    "invoice",
    "date",
    "currency",
    "po",
    "subtotal",
    "tax",
    "total",
  ];
  add(
    "required",
    required.every((k) => fields[k]),
    "Required fields",
    required.filter((k) => !fields[k]).join(", ") ||
      "All required fields present",
  );
  const identifier = /^[A-Z0-9-]{2,40}$/.test(fields.invoice);
  const parsedDate = new Date(fields.date + "T00:00:00Z");
  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(fields.date) &&
    Number.isFinite(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === fields.date;
  add(
    "identity",
    identifier && date,
    "Invoice identity and date",
    identifier && date
      ? "Valid identifier and calendar date"
      : "Check invoice identifier and calendar date",
  );
  const vendor = reference.vendors.find((v) => v.id === fields.vendor);
  add(
    "vendor",
    !!vendor,
    "Known supplier",
    vendor?.name ?? "Choose a reference supplier",
  );
  const po = reference.orders.find((p) => p.number === fields.po);
  add(
    "order",
    !!po && po.vendor === fields.vendor,
    "Supplier / purchase order",
    po ? po.number + " belongs to " + po.vendor : "Purchase order not found",
  );
  add(
    "currency",
    fields.currency === "USD" && (!po || po.currency === fields.currency),
    "Currency agreement",
    "USD only; no currency conversion",
  );
  add(
    "duplicate",
    duplicates.length === 0,
    "Business duplicate",
    duplicates.length
      ? "Another active document has this supplier and invoice number"
      : "No active document with the same business key",
  );
  let subtotal, tax, total;
  try {
    subtotal = money(fields.subtotal);
    tax = money(fields.tax);
    total = money(fields.total);
    add(
      "totals",
      subtotal + tax === total && total > 0,
      "Subtotal + tax = total",
      decimal(subtotal) + " + " + decimal(tax) + " = " + decimal(total),
    );
  } catch {
    add("totals", false, "Subtotal + tax = total", "Use two-decimal amounts");
  }
  let sum = 0,
    valid = fields.lines.length > 0;
  const seen = new Set();
  const matching = [];
  for (const [i, line] of fields.lines.entries()) {
    const item = {
      sku: line.sku,
      quantity: line.quantity,
      received: 0,
      ordered: 0,
      allocated: 0,
      available: 0,
      unitPrice: "—",
      ok: false,
    };
    try {
      const qty = Number(line.quantity);
      if (!/^[1-9]\d{0,5}$/.test(line.quantity) || seen.has(line.sku))
        throw Error();
      seen.add(line.sku);
      const price = money(line.unitPrice),
        amount = money(line.amount);
      if (!Number.isSafeInteger(qty * price) || qty * price !== amount)
        throw Error();
      sum += amount;
      const p = po?.lines.find((l) => l.sku === line.sku);
      const used = allocations
        .filter((a) => a.po === fields.po && a.sku === line.sku)
        .reduce((n, a) => n + a.quantity, 0);
      if (p) {
        Object.assign(item, {
          received: p.received,
          ordered: p.ordered,
          allocated: used,
          available: Math.max(0, Math.min(p.received, p.ordered) - used),
          unitPrice: p.unitPrice,
        });
        item.ok = price === money(p.unitPrice) && qty <= item.available;
      }
    } catch {
      valid = false;
    }
    matching.push(item);
  }
  add(
    "lines",
    valid && Number.isSafeInteger(sum) && sum === subtotal,
    "Line arithmetic",
    valid
      ? "Line sum " + decimal(sum) + " must match subtotal"
      : "Need unique SKUs, positive whole quantities and exact line arithmetic",
  );
  add(
    "match",
    matching.length > 0 && matching.every((m) => m.ok),
    "Three-way quantity / price match",
    "Invoice price and quantity must fit ordered AND received quantities after existing approvals",
  );
  return { checks, matching, canApprove: checks.every((c) => c.ok) };
}
export function csv(rows) {
  const esc = (v) => {
    let s = String(v ?? "");
    if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return rows.map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}
