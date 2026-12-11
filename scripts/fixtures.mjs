import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { writeFile, mkdir } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
await mkdir("fixtures/invoices", { recursive: true });
const cases = [
  {
    name: "northstar-clean",
    invoice: "NS-2048",
    supplier: "Northstar Components",
    po: "PO-1042",
    lines: [
      ["PUMP-01", "5", "100.00", "500.00"],
      ["VALVE-02", "4", "25.00", "100.00"],
    ],
    subtotal: "600.00",
    tax: "60.00",
    total: "660.00",
  },
  {
    name: "price-exception",
    invoice: "NS-2049",
    supplier: "Northstar Components",
    po: "PO-1042",
    lines: [["PUMP-01", "2", "105.00", "210.00"]],
    subtotal: "210.00",
    tax: "21.00",
    total: "231.00",
  },
  {
    name: "receipt-shortfall",
    invoice: "NS-2050",
    supplier: "Northstar Components",
    po: "PO-1042",
    lines: [["PUMP-01", "9", "100.00", "900.00"]],
    subtotal: "900.00",
    tax: "90.00",
    total: "990.00",
  },
  {
    name: "arithmetic-exception",
    invoice: "HO-3041",
    supplier: "Harbor Office Supply",
    po: "PO-1043",
    lines: [["PAPER-01", "10", "12.50", "125.00"]],
    subtotal: "125.00",
    tax: "12.50",
    total: "140.00",
  },
  {
    name: "harbor-clean",
    invoice: "HO-3042",
    supplier: "Harbor Office Supply",
    po: "PO-1043",
    lines: [["PAPER-01", "12", "12.50", "150.00"]],
    subtotal: "150.00",
    tax: "15.00",
    total: "165.00",
  },
  {
    name: "currency-exception",
    invoice: "HO-3043",
    supplier: "Harbor Office Supply",
    po: "PO-1043",
    currency: "EUR",
    lines: [["PAPER-01", "3", "12.50", "37.50"]],
    subtotal: "37.50",
    tax: "3.75",
    total: "41.25",
  },
];
const expected = [];
for (const c of cases) {
  const doc = await PDFDocument.create();
  doc.setTitle("Synthetic Counterfoil fixture");
  doc.setAuthor("SemmAlexx");
  doc.setCreationDate(new Date("2026-12-11T00:00:00Z"));
  doc.setModificationDate(new Date("2026-12-11T00:00:00Z"));
  const page = doc.addPage([612, 792]),
    font = await doc.embedFont(StandardFonts.Helvetica),
    mono = await doc.embedFont(StandardFonts.Courier);
  const text = (s, x, y, size = 12, f = font, color = rgb(0.12, 0.19, 0.27)) =>
    page.drawText(s, { x, y, size, font: f, color });
  page.drawRectangle({
    x: 0,
    y: 704,
    width: 612,
    height: 88,
    color: rgb(0.14, 0.23, 0.33),
  });
  text("INVOICE", 42, 740, 27, font, rgb(1, 1, 1));
  text(
    "SYNTHETIC DOCUMENT / NO PAYMENT DUE",
    42,
    719,
    9,
    font,
    rgb(0.75, 0.84, 0.9),
  );
  let y = 666;
  for (const s of [
    "Supplier: " + c.supplier,
    "Invoice: " + c.invoice,
    "Date: 2026-12-10",
    "Currency: " + (c.currency ?? "USD"),
    "PO: " + c.po,
  ]) {
    text(s, 42, y, 13);
    y -= 26;
  }
  text("ITEM CODE       QTY      UNIT PRICE       AMOUNT", 42, 487, 12, mono);
  page.drawLine({
    start: { x: 42, y: 475 },
    end: { x: 570, y: 475 },
    thickness: 1,
    color: rgb(0.8, 0.84, 0.88),
  });
  y = 445;
  for (const l of c.lines) {
    const s = l[0].padEnd(16) + l[1].padEnd(9) + l[2].padEnd(17) + l[3];
    text(s, 42, y, 12, mono);
    y -= 30;
  }
  for (const [label, value] of [
    ["Subtotal", c.subtotal],
    ["Tax", c.tax],
    ["Total", c.total],
  ]) {
    text(label + ": " + value, 330, y - 50, 14);
    y -= 30;
  }
  text("Reference fixture. Not a real supplier invoice.", 42, 67, 10);
  text("No bank details or customer information.", 42, 49, 10);
  await writeFile("fixtures/invoices/" + c.name + ".pdf", await doc.save());
  expected.push({
    file: c.name + ".pdf",
    fields: {
      vendor: c.supplier.startsWith("Northstar") ? "northstar" : "harbor",
      invoice: c.invoice,
      date: "2026-12-10",
      currency: c.currency ?? "USD",
      po: c.po,
      subtotal: c.subtotal,
      tax: c.tax,
      total: c.total,
      lines: c.lines.map((l) => ({
        sku: l[0],
        quantity: l[1],
        unitPrice: l[2],
        amount: l[3],
      })),
    },
  });
}
// A PNG uses a different layout and native raster input; no hidden text layer.
const canvas = createCanvas(1224, 1584),
  ctx = canvas.getContext("2d");
ctx.fillStyle = "#fff";
ctx.fillRect(0, 0, 1224, 1584);
ctx.fillStyle = "#263f54";
ctx.fillRect(0, 0, 1224, 180);
ctx.fillStyle = "#fff";
ctx.font = "bold 48px sans-serif";
ctx.fillText("HARBOR / INVOICE", 80, 95);
ctx.font = "18px sans-serif";
ctx.fillText("SYNTHETIC DOCUMENT - NO PAYMENT DUE", 80, 145);
ctx.fillStyle = "#142d41";
ctx.font = "28px sans-serif";
let y = 270;
for (const s of [
  "Supplier: Harbor Office Supply",
  "Invoice: HO-3044",
  "Date: 2026-12-10",
  "Currency: USD",
  "PO: PO-1043",
]) {
  ctx.fillText(s, 80, y);
  y += 54;
}
ctx.font = "26px monospace";
ctx.fillText("ITEM CODE     QTY    UNIT PRICE    AMOUNT", 80, 640);
ctx.fillText("PAPER-01      5      12.50         62.50", 80, 710);
ctx.font = "30px sans-serif";
ctx.fillText("Subtotal: 62.50", 650, 850);
ctx.fillText("Tax: 6.25", 650, 910);
ctx.fillText("Total: 68.75", 650, 970);
ctx.font = "20px sans-serif";
ctx.fillText("No real customer information. Reference fixture only.", 80, 1400);
await writeFile(
  "fixtures/invoices/harbor-raster.png",
  canvas.toBuffer("image/png"),
);
expected.push({
  file: "harbor-raster.png",
  fields: {
    vendor: "harbor",
    invoice: "HO-3044",
    date: "2026-12-10",
    currency: "USD",
    po: "PO-1043",
    subtotal: "62.50",
    tax: "6.25",
    total: "68.75",
    lines: [
      { sku: "PAPER-01", quantity: "5", unitPrice: "12.50", amount: "62.50" },
    ],
  },
});
const unseen = createCanvas(1224, 1584),
  u = unseen.getContext("2d");
u.fillStyle = "#fff";
u.fillRect(0, 0, 1224, 1584);
u.fillStyle = "#263f54";
u.font = "bold 45px sans-serif";
u.fillText("HARBOR OFFICE / STATEMENT", 75, 140);
u.font = "30px sans-serif";
for (const [i, s] of [
  "From Harbor Office Supply",
  "Invoice #HO-UNKNOWN",
  "Issued 10 December 2026",
  "Amount due USD 99.00",
  "This layout deliberately uses unsupported field labels.",
  "Synthetic holdout. No payment due.",
].entries())
  u.fillText(s, 75, 270 + i * 75);
await writeFile(
  "fixtures/invoices/unseen-layout.png",
  unseen.toBuffer("image/png"),
);
const blank = createCanvas(800, 1000),
  b = blank.getContext("2d");
b.fillStyle = "#fff";
b.fillRect(0, 0, 800, 1000);
await writeFile(
  "fixtures/invoices/blank-page.png",
  blank.toBuffer("image/png"),
);
await writeFile(
  "fixtures/expected.json",
  JSON.stringify(expected, null, 2) + "\n",
);
console.log(
  "Generated 7 controlled extraction fixtures and 2 negative layout/blank fixtures.",
);
