import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  lstatSync,
} from "node:fs";
import { dirname, resolve, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const c = JSON.parse(readFileSync(join(root, "product.json"), "utf8"));
const out = join(root, ".artifacts/showcase-site");
mkdirSync(join(out, "media"), { recursive: true });
const e = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (x) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        x
      ],
  );
function media(p) {
  const source = resolve(root, p);
  if (
    !source.startsWith(root + "/") ||
    !lstatSync(source).isFile() ||
    lstatSync(source).isSymbolicLink()
  )
    throw Error("Media must be a regular project file.");
  const name = basename(p);
  copyFileSync(source, join(out, "media", name));
  return "media/" + name;
}
const shots = c.screens.map(([p, label]) => ({ src: media(p), label }));
const video = media(c.video),
  repo = "https://github.com/SemmAlexx/invoicedock";
writeFileSync(
  join(out, "index.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${e(c.summary)}"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"><title>InvoiceDock · Document Bench ${e(c.version)}</title><link rel="stylesheet" href="style.css"><script src="site.js" defer></script></head><body><header class="masthead"><a class="brand" href="#top">InvoiceDock</a><span>Document review / ${e(c.version)}</span><nav aria-label="Product"><a href="#evidence">Inspect the product</a><a href="#run">Run locally</a><a href="${repo}">Source ↗</a></nav></header><main id="top"><section class="introduction"><p class="eyebrow">A local invoice review workspace</p><div class="intro-row"><h1>The document.<br>The checks.<br>Your decision.</h1><div><p>Read the original invoice while you review its extracted fields. Reconcile the amounts, compare received quantities, and leave a decision with its evidence intact.</p><a class="primary" href="${repo}/releases/tag/v${e(c.version)}">Download ${e(c.version)} ↗</a><p class="fine">A self-initiated portfolio product. Actual application captures below use synthetic examples.</p></div></div><div class="release-strip"><span>PDF / PNG → local OCR</span><span>Purchase orders × receipts</span><span>Reasoned human decisions</span><span>Approved-only CSV</span></div></section><figure class="bench-capture"><img src="${shots[0].src}" alt="Actual InvoiceDock 1.1 Document Bench: original synthetic invoice beside fields, matching checks and human review controls"><figcaption><span>01 / Document Bench</span><span>Current application capture · original locally rendered invoice</span></figcaption></figure><section id="evidence" class="evidence"><div class="section-heading"><p class="eyebrow">Follow the evidence</p><h2>A clear trail from source to decision.</h2></div><div class="evidence-row"><div class="step-copy"><span class="number">02</span><h3>Read what was actually recognized.</h3><p>A source marker highlights the observed OCR row on the actual rendered page. Human corrections keep the original recognized text and coordinates.</p><p class="fine">Tesseract engine scores are not calibrated field-accuracy probabilities.</p></div><figure><img src="${shots[1].src}" alt="Actual total source row highlighted on the original synthetic invoice" loading="lazy"></figure></div><div class="evidence-row"><div class="step-copy"><span class="number">03</span><h3>Stop at the exception.</h3><p>The invoice requests 9 units; only 8 were received in this captured state. Matching refuses approval until the discrepancy is resolved. Previously approved quantities also reduce availability.</p><a href="${repo}/blob/main/server/domain.mjs">Read the matching rules ↗</a></div><figure><img src="${shots[2].src}" alt="Actual quantity exception: 9 requested, 8 received and approval blocked" loading="lazy"></figure></div></section><section class="inspection"><div class="section-heading"><p class="eyebrow">Inspect every view</p><h2>The original, the checks and the record.</h2><p>These are current browser captures of the real local application, not clickable simulations.</p></div><div class="gallery"><div role="tablist" aria-label="Actual product screens">${shots.map((s, i) => `<button type="button" id="shot-${i}" role="tab" aria-controls="product-screen" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-src="${s.src}" data-label="${e(s.label)}">${e(s.label)}</button>`).join("")}</div><div id="product-screen" role="tabpanel" aria-labelledby="shot-0"><img id="gallery-image" src="${shots[0].src}" alt="${e(shots[0].label)} — actual InvoiceDock screen with synthetic data" loading="lazy"><p id="gallery-caption" class="fine">${e(shots[0].label)}</p></div></div><details class="previous-recording"><summary>Earlier workflow recording · version 1.0 interface</summary><p>The 1.0 recording below preserves a real local workflow before the Document Bench redesign. Use the current captures above to assess the 1.1 interface.</p><video controls preload="none" aria-label="Historical InvoiceDock 1.0 local workflow recording"><source src="${video}" type="video/webm">Your browser cannot play this video. <a href="${video}">Download version 1.0 recording.</a></video></details></section><section class="verification"><p class="eyebrow">Inspectable implementation</p><h2>Built on a working local stack.</h2><p>${e(c.stack)}. Matching is deterministic; OCR proposes fields from pixels. SQLite retains original files, corrections and review events.</p><div class="verification-links"><a href="${repo}/blob/main/docs/VERIFICATION.md">Verification record ↗</a><a href="${repo}/actions">Automated checks ↗</a><a href="${repo}/blob/main/design-qa.md">Design comparison ↗</a></div></section><section id="run" class="installation"><div><p class="eyebrow">Run the full application</p><h2>Your files stay on your machine.</h2><p>Install Node.js 26.7+ and npm 11+. Download and extract the source release or clone the repository, then open a terminal in that project folder.</p><p>The public page hosts captures and the historical recording. The backend runs locally; there is no sign-in, hosted OCR endpoint or payment service.</p><a href="${repo}/blob/main/docs/USER_GUIDE.md">Complete user guide ↗</a></div><div class="commands"><pre><code id="install-command">node scripts/product.mjs check\nnode scripts/product.mjs install\nnode scripts/product.mjs start</code></pre><button type="button" id="copy-command">Copy commands</button><p id="copy-status" role="status" class="fine"></p><p class="fine">Open <code>${e(c.localUrl)}</code>. Ctrl-C stops the local app. Private workspace data remains outside Git.</p></div></section><section class="boundary"><p class="eyebrow">Declared scope</p><p>${e(c.boundary)}</p><p>Single-operator loopback workspace. Original self-initiated work developed with AI assistance. All public examples are synthetic. Client contracts, customer use, revenue and independent certification are not claimed.</p></section></main><footer><span>InvoiceDock ${e(c.version)} · Document Bench</span><a href="${repo}/blob/main/LICENSE">MIT application license</a><a href="${repo}/blob/main/THIRD_PARTY_NOTICES.md">Dependency attribution</a><a href="${repo}/blob/main/SECURITY.md">Security boundary</a></footer></body></html>`,
);
for (const p of ["style.css", "site.js"])
  copyFileSync(join(root, "showcase", p), join(out, p));
writeFileSync(join(out, ".nojekyll"), "");
console.log(
  "InvoiceDock: current 1.1 captures, bespoke document-review presentation, labelled historical 1.0 recording.",
);
