import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { randomBytes } from "node:crypto";
import { Store } from "./store.mjs";
import { Extractor, sniff } from "./ocr.mjs";
import { Refusal } from "./domain.mjs";
process.umask(0o077);
const port = 8800,
  origin = "http://127.0.0.1:" + port,
  root = resolve("frontend/dist");
let store,
  extractor,
  ready = false;
const csrf = randomBytes(32).toString("hex");
let pending = 0,
  chain = Promise.resolve(),
  closing = false;
function enqueue(id) {
  pending++;
  chain = chain.then(async () => {
    const r = store.raw(id);
    try {
      const result = await extractor.extract(
        Buffer.from(r.original),
        r.mime,
        store.reference(),
      );
      store.finish(id, result);
    } catch (e) {
      store.fail(id, String(e.message).slice(0, 300));
    } finally {
      pending--;
    }
  });
}
async function body(req, max) {
  let count = 0;
  const chunks = [];
  for await (const c of req) {
    count += c.length;
    if (count > max)
      throw new Refusal("Request exceeds the local size limit.", 413);
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
async function json(req, max = 65536) {
  if ((req.headers["content-type"] ?? "").split(";")[0] !== "application/json")
    throw new Refusal("Use a JSON reviewer action.", 415);
  try {
    return JSON.parse((await body(req, max)).toString());
  } catch (e) {
    if (e instanceof Refusal) throw e;
    throw new Refusal("Malformed JSON.", 400);
  }
}
const server = createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
  const send = (code, data, type = "application/json") => {
    res.writeHead(code, { "Content-Type": type });
    res.end(type === "application/json" ? JSON.stringify(data) : data);
  };
  try {
    if (req.headers.host !== "127.0.0.1:" + port)
      throw new Refusal("Use the configured local address.", 400);
    if (closing) throw new Refusal("Workspace is stopping.", 503);
    if (!ready) throw new Refusal("Local OCR is initializing.", 503);
    const url = new URL(req.url, origin),
      path = url.pathname;
    const match = path.match(
      /^\/api\/documents\/([0-9a-f-]{36})(?:\/(original|evidence|pages\/\d+|retry))?$/,
    );
    if (req.method === "GET") {
      if (path === "/api/health") {
        send(200, { ready: true, pending });
        return;
      }
      if (path === "/api/state") {
        send(200, {
          csrf,
          documents: store.list(),
          reference: store.reference(),
          pending,
          scope:
            "Local OCR reference. Synthetic examples. No accounting connection or payment execution.",
        });
        return;
      }
      if (path === "/api/export.csv") {
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="invoicedock-approved.csv"',
        );
        send(200, store.exportCsv(), "text/csv; charset=utf-8");
        return;
      }
      if (match) {
        const [, id, suffix] = match;
        if (suffix === "original") {
          const d = store.raw(id);
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="original' +
              (d.mime === "application/pdf" ? ".pdf" : ".png") +
              '"',
          );
          send(200, Buffer.from(d.original), d.mime);
          return;
        }
        if (suffix?.startsWith("pages/")) {
          const row = store.db
            .prepare("SELECT image FROM pages WHERE document=? AND number=?")
            .get(id, Number(suffix.split("/")[1]));
          if (!row) throw new Refusal("Page not found.", 404);
          send(200, Buffer.from(row.image), "image/png");
          return;
        }
        if (suffix === "evidence") {
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="invoicedock-evidence.json"',
          );
          send(200, {
            document: store.inspect(id),
            reference: store.reference(),
            scope:
              "Original OCR evidence and local reviewer decisions; no accounting posting.",
          });
          return;
        }
        if (!suffix) {
          send(200, store.inspect(id));
          return;
        }
      }
      if (path.startsWith("/api/")) throw new Refusal("Not found.", 404);
      const file = resolve(
        root,
        "." + decodeURIComponent(path === "/" ? "/index.html" : path),
      );
      if (!file.startsWith(root + "/")) throw new Refusal("Not found.", 404);
      const mime = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".png": "image/png",
        ".svg": "image/svg+xml",
      };
      send(
        200,
        await readFile(file),
        mime[extname(file)] ?? "application/octet-stream",
      );
      return;
    }
    if (req.method !== "POST") throw new Refusal("Method not supported.", 405);
    if (
      req.headers["x-csrf-token"] !== csrf ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      throw new Refusal("Refresh the local workspace before acting.", 403);
    if (path === "/api/documents") {
      if (pending >= 4)
        throw new Refusal(
          "The OCR queue is full. Wait for a document to finish.",
          429,
        );
      const name = url.searchParams.get("name");
      if (!name || name.length > 100 || /[\x00-\x1f/\\]/.test(name))
        throw new Refusal("Use a simple filename of at most 100 characters.");
      const bytes = await body(req, 8 * 1024 * 1024);
      const mime = sniff(bytes);
      const d = store.create(name, mime, bytes);
      if (!d.duplicate) enqueue(d.id);
      send(d.duplicate ? 200 : 202, d);
      return;
    }
    if (path === "/api/reference") {
      send(200, store.importReference(await json(req, 131072)));
      return;
    }
    if (match) {
      const [, id, suffix] = match;
      if (suffix === "retry") {
        if (pending >= 4) throw new Refusal("The OCR queue is full.", 429);
        const input = await json(req);
        store.retry(id, input.version);
        enqueue(id);
        send(202, { id });
        return;
      }
      if (!suffix) {
        send(200, store.act(id, await json(req)));
        return;
      }
    }
    throw new Refusal("Not found.", 404);
  } catch (e) {
    send(e.status ?? (e.code === "ENOENT" ? 404 : 422), {
      detail:
        e.code === "ENOENT"
          ? "Not found."
          : (e.message ?? "Local operation refused."),
    });
  }
});
// Acquire the fixed listener before opening/mutating the workspace. A second
// server cannot mark an active extraction as interrupted or alter its database.
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(port, "127.0.0.1", resolve);
});
try {
  store = new Store(
    process.env.INVOICEDOCK_DATA ?? ".artifacts/workspace.sqlite",
  );
  extractor = new Extractor();
  await extractor.start();
  if (!store.list().length && process.env.INVOICEDOCK_NO_SEED !== "1")
    for (const name of [
      "northstar-clean.pdf",
      "price-exception.pdf",
      "receipt-shortfall.pdf",
    ]) {
      const bytes = await readFile("fixtures/invoices/" + name);
      const d = store.create(name, sniff(bytes), bytes);
      if (!d.duplicate) enqueue(d.id);
    }
  ready = true;
  console.log(
    "InvoiceDock ready at " +
      origin +
      "; local OCR, no external document service.",
  );
} catch (e) {
  server.close();
  await extractor?.close();
  store?.close();
  throw e;
}
async function close() {
  if (closing) return;
  closing = true;
  server.close(async () => {
    await chain;
    await extractor.close();
    store.close();
    process.exit(0);
  });
}
process.on("SIGTERM", close);
process.on("SIGINT", close);
