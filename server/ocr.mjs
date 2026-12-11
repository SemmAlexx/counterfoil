import { createWorker, OEM, PSM } from "tesseract.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { extractInvoice, Refusal } from "./domain.mjs";
const maxPixels = 12000000;
// Join observed same-baseline OCR fragments. Keep raw lines as evidence.
export function spatialRows(raw) {
  const rows = [];
  for (const line of [...raw].sort(
    (a, b) =>
      a.page - b.page ||
      a.bbox.y + a.bbox.height / 2 - (b.bbox.y + b.bbox.height / 2),
  )) {
    const center = line.bbox.y + line.bbox.height / 2;
    const row = rows.find(
      (r) =>
        r.page === line.page &&
        Math.abs(r.center - center) <=
          Math.max(r.height, line.bbox.height) * 0.6,
    );
    if (row) {
      row.parts.push(line);
      row.height = Math.max(row.height, line.bbox.height);
    } else
      rows.push({
        page: line.page,
        center,
        height: line.bbox.height,
        parts: [line],
      });
  }
  return rows.map((r) => {
    const parts = r.parts.sort((a, b) => a.bbox.x - b.bbox.x);
    const x = Math.min(...parts.map((p) => p.bbox.x)),
      y = Math.min(...parts.map((p) => p.bbox.y));
    return {
      page: r.page,
      text: parts.map((p) => p.text).join("    "),
      confidence: parts.reduce((n, p) => n + p.confidence, 0) / parts.length,
      bbox: {
        x,
        y,
        width: Math.max(...parts.map((p) => p.bbox.x + p.bbox.width)) - x,
        height: Math.max(...parts.map((p) => p.bbox.y + p.bbox.height)) - y,
      },
    };
  });
}
export function sniff(bytes) {
  if (bytes.length < 12) throw new Refusal("File is too short.");
  if (bytes.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  if (
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    if (bytes.length < 24 || bytes.subarray(12, 16).toString() !== "IHDR")
      throw new Refusal("Invalid PNG header.");
    const w = bytes.readUInt32BE(16),
      h = bytes.readUInt32BE(20);
    if (!w || !h || w * h > maxPixels)
      throw new Refusal("PNG exceeds the 12-megapixel laboratory limit.");
    return "image/png";
  }
  throw new Refusal(
    "Upload a PDF or PNG. Other formats are outside this release.",
  );
}
async function rasterize(bytes, mime) {
  if (mime === "image/png") {
    const im = await loadImage(bytes);
    const c = createCanvas(im.width, im.height);
    c.getContext("2d").drawImage(im, 0, 0);
    return [
      {
        number: 1,
        image: c.toBuffer("image/png"),
        width: im.width,
        height: im.height,
      },
    ];
  }
  const loading = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    useSystemFonts: false,
    standardFontDataUrl:
      resolve("node_modules/pdfjs-dist/standard_fonts") + "/",
    disableAutoFetch: true,
  });
  const doc = await loading.promise;
  try {
    if (doc.numPages > 2)
      throw new Refusal("At most two PDF pages are supported.");
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      const viewport = p.getViewport({ scale: 2 });
      const w = Math.ceil(viewport.width),
        h = Math.ceil(viewport.height);
      if (w * h > maxPixels)
        throw new Refusal("PDF page exceeds the 12-megapixel limit.");
      const canvas = createCanvas(w, h);
      await p.render({
        canvasContext: canvas.getContext("2d"),
        viewport,
        canvas,
      }).promise;
      pages.push({
        number: i,
        image: canvas.toBuffer("image/png"),
        width: w,
        height: h,
      });
    }
    return pages;
  } finally {
    await loading.destroy();
  }
}
export class Extractor {
  async start() {
    await mkdir(".artifacts/ocr-cache", { recursive: true, mode: 0o700 });
    this.worker = await createWorker("eng", OEM.LSTM_ONLY, {
      langPath: resolve("node_modules/@tesseract.js-data/eng/4.0.0"),
      cachePath: resolve(".artifacts/ocr-cache"),
      logger: () => {},
    });
    await this.worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: "1",
    });
  }
  async extract(bytes, mime, reference) {
    const start = performance.now(),
      pages = await rasterize(bytes, mime),
      lines = [];
    let confidence = 0;
    for (const p of pages) {
      const { data } = await this.worker.recognize(
        p.image,
        {},
        { text: true, blocks: true },
      );
      confidence += data.confidence;
      for (const block of data.blocks ?? [])
        for (const paragraph of block.paragraphs ?? [])
          for (const line of paragraph.lines ?? []) {
            lines.push({
              page: p.number,
              text: line.text.trim(),
              confidence: line.confidence,
              bbox: {
                x: line.bbox.x0 / p.width,
                y: line.bbox.y0 / p.height,
                width: (line.bbox.x1 - line.bbox.x0) / p.width,
                height: (line.bbox.y1 - line.bbox.y0) / p.height,
              },
            });
          }
    }
    const rows = spatialRows(lines);
    const parsed = extractInvoice(rows, reference);
    return {
      ...parsed,
      pages,
      lines: rows,
      rawLines: lines,
      engine: {
        name: "Tesseract.js",
        version: "7.0.0",
        language: "eng",
        model: "@tesseract.js-data/eng 1.0.0 / 4.0.0",
        pdf: "PDF.js 6.5.438",
      },
      confidence: confidence / pages.length,
      durationMs: Math.round(performance.now() - start),
    };
  }
  async close() {
    await this.worker?.terminate();
  }
}
