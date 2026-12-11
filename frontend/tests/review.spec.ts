import { test, expect, APIRequestContext } from "@playwright/test";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
const base = "http://127.0.0.1:8800";
const getState = async (r: APIRequestContext) =>
  (await r.get("/api/state")).json();
const detail = async (r: APIRequestContext, id: string) =>
  (await r.get("/api/documents/" + id)).json();
async function post(
  r: APIRequestContext,
  path: string,
  data: unknown,
  headers: Record<string, string> = {},
) {
  const s = await getState(r);
  return r.post(path, {
    headers: { Origin: base, "X-CSRF-Token": s.csrf, ...headers },
    data,
  });
}
async function find(r: APIRequestContext, name: string) {
  const s = await getState(r);
  return detail(r, s.documents.find((d: any) => d.name === name).id);
}
async function act(
  r: APIRequestContext,
  d: any,
  kind: string,
  extra: Record<string, unknown> = {},
) {
  return post(r, "/api/documents/" + d.id, {
    kind,
    version: d.version,
    note: "Checked against synthetic source and reference",
    ...extra,
  });
}
async function upload(r: APIRequestContext, name: string, bytes: Buffer) {
  return post(r, "/api/documents?name=" + encodeURIComponent(name), bytes, {
    "Content-Type": "application/octet-stream",
  });
}
async function waitRecord(r: APIRequestContext, id: string, status = "review") {
  await expect
    .poll(async () => (await detail(r, id)).status, { timeout: 20000 })
    .toBe(status);
  return detail(r, id);
}
test.describe.configure({ mode: "serial" });
test("fresh workspace performs real OCR and retains all three synthetic records", async ({
  page,
  request,
}) => {
  await expect.poll(async () => (await getState(request)).pending).toBe(0);
  const s = await getState(request);
  expect(s.documents.length).toBe(3);
  const d = await find(request, "northstar-clean.pdf");
  expect(d.fields.invoice).toBe("NS-2048");
  expect(d.fields.lines.length).toBe(2);
  expect(d.canApprove).toBe(true);
  expect(d.extraction.engine.name).toBe("Tesseract.js");
  expect(d.extraction.rawLines.length).toBeGreaterThan(10);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Extracted fields", exact: true }),
  ).toBeVisible();
  await mkdir(".artifacts/screenshots", { recursive: true });
  await page.screenshot({
    path: ".artifacts/screenshots/overview.png",
    fullPage: true,
  });
});
test("switching documents preserves unsaved fields until explicitly discarded", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("total", { exact: true }).fill("661.00");
  await page
    .getByRole("button", { name: "Previous document", exact: true })
    .click();
  await expect(
    page.getByRole("alertdialog", { name: "Unsaved corrections" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Keep reviewing", exact: true })
    .click();
  await expect(page.getByLabel("total", { exact: true })).toHaveValue("661.00");
  await page
    .getByRole("button", { name: "Previous document", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Discard and switch", exact: true })
    .click();
  await expect(page.getByLabel("invoice", { exact: true })).toHaveValue(
    "NS-2049",
  );
  await page
    .getByRole("button", { name: "Next document", exact: true })
    .click();
  await expect(page.getByLabel("total", { exact: true })).toHaveValue("660.00");
});
test("source marker highlights an observed OCR line on the original rendered page", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Show total source", exact: true })
    .click();
  await expect(page.getByTestId("source-highlight")).toBeVisible();
  await expect(page.locator(".source-quote")).toContainText("Total: 660.00");
  const img = page.locator(".source-paper img");
  expect(
    await img.evaluate((e: HTMLImageElement) => e.naturalWidth),
  ).toBeGreaterThan(1000);
  await page.screenshot({
    path: ".artifacts/screenshots/source-evidence.png",
    fullPage: true,
  });
});
test("human reason enables approval; only approved record appears in real CSV download", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Approve record", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Review reason", { exact: true })
    .fill("Checked source lines, totals and received quantities.");
  await page
    .getByRole("button", { name: "Approve record", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Review recorded");
  expect((await find(request, "northstar-clean.pdf")).status).toBe("approved");
  const promise = page.waitForEvent("download");
  await page.getByLabel("Workspace actions", { exact: true }).click();
  await page
    .getByRole("link", { name: "Export approved", exact: false })
    .click();
  const dl = await promise;
  expect(dl.suggestedFilename()).toBe("invoicedock-approved.csv");
  const csv = await (await request.get("/api/export.csv")).text();
  expect(csv).toContain("NS-2048");
  expect(csv).not.toContain("NS-2049");
  expect(csv).not.toContain("NS-2050");
});
test("identical source bytes reopen the existing record without a second extraction", async ({
  request,
}) => {
  const before = await getState(request);
  const d = await find(request, "northstar-clean.pdf");
  const r = await upload(
    request,
    "copied-name.pdf",
    await readFile("fixtures/invoices/northstar-clean.pdf"),
  );
  expect(r.status()).toBe(200);
  expect(await r.json()).toEqual({ id: d.id, duplicate: true });
  expect((await getState(request)).documents.length).toBe(
    before.documents.length,
  );
});
test("different bytes with the same supplier/invoice key are blocked", async ({
  request,
}) => {
  const pdf = await PDFDocument.load(
    await readFile("fixtures/invoices/northstar-clean.pdf"),
  );
  pdf.setTitle("Changed metadata, same invoice");
  const r = await upload(
    request,
    "business-duplicate.pdf",
    Buffer.from(await pdf.save()),
  );
  expect(r.status()).toBe(202);
  const d = await waitRecord(request, (await r.json()).id);
  expect(d.checks.find((c: any) => c.code === "duplicate").ok).toBe(false);
  expect((await act(request, d, "approve")).status()).toBe(422);
  expect((await act(request, d, "reject")).status()).toBe(200);
});
test("received units already consumed by approval reduce the next invoice availability", async ({
  page,
  request,
}) => {
  const d = await find(request, "receipt-shortfall.pdf");
  expect(d.matching[0].received).toBe(8);
  expect(d.matching[0].allocated).toBe(5);
  expect(d.matching[0].available).toBe(3);
  expect((await act(request, d, "approve")).status()).toBe(422);
  await page.goto("/");
  await page.getByLabel("Open document queue", { exact: true }).click();
  await page.locator(".document-card").filter({ hasText: "NS-2050" }).click();
  await page
    .getByRole("button", { name: "Match evidence", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Resolve these checks before approval.",
      exact: true,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: ".artifacts/screenshots/quantity-exception.png",
    fullPage: true,
  });
});
test("price correction is saved with a reason and original OCR remains inspectable", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByLabel("Open document queue", { exact: true }).click();
  await page.locator(".document-card").filter({ hasText: "NS-2049" }).click();
  await expect(
    page.getByLabel("Line 1 unitPrice", { exact: true }),
  ).toHaveValue("105.00");
  await page.getByLabel("Line 1 unitPrice", { exact: true }).fill("100.00");
  await page.getByLabel("Line 1 amount", { exact: true }).fill("200.00");
  await page.getByLabel("subtotal", { exact: true }).fill("200.00");
  await page.getByLabel("tax", { exact: true }).fill("20.00");
  await page.getByLabel("total", { exact: true }).fill("220.00");
  await page
    .getByLabel("Review reason", { exact: true })
    .fill("Adjusted synthetic fixture values to test the correction trail.");
  await page
    .getByRole("button", { name: "Save corrections", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Edits saved");
  const d = await find(request, "price-exception.pdf");
  expect(d.canApprove).toBe(true);
  expect(d.extraction.lines.some((l: any) => l.text.includes("105.00"))).toBe(
    true,
  );
  expect(d.events.at(-1).details.after.lines[0].unitPrice).toBe("100.00");
  await page
    .getByRole("button", { name: "Approve record", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Review recorded");
});
test("stale reviewer version cannot overwrite a newer saved record", async ({
  request,
}) => {
  const d = await find(request, "receipt-shortfall.pdf");
  expect((await act(request, d, "save", { fields: d.fields })).status()).toBe(
    200,
  );
  const stale = await act(request, d, "save", {
    fields: { ...d.fields, total: "0.00" },
  });
  expect(stale.status()).toBe(409);
  expect((await detail(request, d.id)).fields.total).toBe("990.00");
});
test("browser PNG upload runs actual OCR and opens the resulting record", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page
    .getByLabel("Upload invoice", { exact: true })
    .setInputFiles("fixtures/invoices/harbor-raster.png");
  await expect(page.getByLabel("invoice", { exact: true })).toHaveValue(
    "HO-3044",
    { timeout: 20000 },
  );
  await expect(page.getByLabel("total", { exact: true })).toHaveValue("68.75");
  const d = await find(request, "harbor-raster.png");
  expect(d.fields.lines[0].sku).toBe("PAPER-01");
  expect(d.canApprove).toBe(true);
  expect(d.extraction.rawLines.length).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});
test("incorrect total is refused then a versioned correction can reconcile it", async ({
  request,
}) => {
  const r = await upload(
    request,
    "arithmetic-exception.pdf",
    await readFile("fixtures/invoices/arithmetic-exception.pdf"),
  );
  let d = await waitRecord(request, (await r.json()).id);
  expect(d.canApprove).toBe(false);
  expect((await act(request, d, "approve")).status()).toBe(422);
  const saved = await act(request, d, "save", {
    fields: { ...d.fields, total: "137.50" },
    note: "Corrected deliberately inconsistent synthetic fixture total.",
  });
  expect(saved.status()).toBe(200);
  d = await saved.json();
  expect(d.canApprove).toBe(true);
  expect(d.extraction.lines.some((l: any) => l.text.includes("140.00"))).toBe(
    true,
  );
});
test("unparseable PDF becomes an explicit failed record without guessed values", async ({
  request,
}) => {
  const r = await upload(
    request,
    "malformed.pdf",
    Buffer.from("%PDF-1.7\ninvalid reference fixture\n"),
  );
  expect(r.status()).toBe(202);
  const id = (await r.json()).id;
  const d = await waitRecord(request, id, "failed");
  expect(d.error).toBeTruthy();
  expect(d.fields.total).toBe("");
  expect((await act(request, d, "approve")).status()).toBe(409);
});
test("unknown layout and empty page retain missing values and block approval", async ({
  request,
}) => {
  for (const name of ["unseen-layout.png", "blank-page.png"]) {
    const r = await upload(
      request,
      name,
      await readFile("fixtures/invoices/" + name),
    );
    expect(r.status()).toBe(202);
    const d = await waitRecord(request, (await r.json()).id);
    expect(d.canApprove).toBe(false);
    expect(d.fields.total).toBe("");
    expect((await act(request, d, "approve")).status()).toBe(422);
  }
});
test("reference replacement is blocked while approved quantities are allocated", async ({
  request,
}) => {
  const s = await getState(request);
  expect((await post(request, "/api/reference", s.reference)).status()).toBe(
    409,
  );
  expect((await getState(request)).reference.revision).toBe(
    s.reference.revision,
  );
});
test("origin, CSRF, content, identifier and binary upload bounds are enforced", async ({
  request,
}) => {
  expect((await request.post("/api/reference", { data: {} })).status()).toBe(
    403,
  );
  expect(
    (
      await post(
        request,
        "/api/reference",
        {},
        { Origin: "https://untrusted.invalid" },
      )
    ).status(),
  ).toBe(403);
  expect(
    (
      await post(request, "/api/reference", "not-json", {
        "Content-Type": "text/plain",
      })
    ).status(),
  ).toBe(415);
  expect(
    (
      await post(request, "/api/reference", Buffer.from("{"), {
        "Content-Type": "application/json",
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await upload(request, "../../file.pdf", Buffer.from("%PDF-test content"))
    ).status(),
  ).toBe(422);
  expect(
    (
      await upload(
        request,
        "page.html",
        Buffer.from("<html>unsupported file</html>"),
      )
    ).status(),
  ).toBe(422);
  expect(
    (
      await upload(request, "large.pdf", Buffer.alloc(8 * 1024 * 1024 + 1, 65))
    ).status(),
  ).toBe(413);
  expect((await request.delete("/api/state")).status()).toBe(405);
  const r = await request.get("/");
  expect(r.headers()["content-security-policy"]).toContain("object-src 'none'");
  expect(r.headers()["x-content-type-options"]).toBe("nosniff");
});
test("reopening a prior approval releases its quantities and removes it from export", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page
    .getByLabel("Review reason", { exact: true })
    .fill("Reopened for a new source review.");
  await page
    .getByRole("button", { name: "Reopen for review", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Decision recorded");
  const s = await find(request, "receipt-shortfall.pdf");
  expect(s.matching[0].allocated).toBe(2);
  expect(s.matching[0].available).toBe(6);
  const csv = await (await request.get("/api/export.csv")).text();
  expect(csv).not.toContain("NS-2048");
  expect(csv).toContain("NS-2049");
});
test("evidence download retains original OCR, corrections and human decisions", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByLabel("Open document queue", { exact: true }).click();
  await page.locator(".document-card").filter({ hasText: "NS-2049" }).click();
  await page
    .getByRole("button", { name: "Decision history", exact: true })
    .click();
  await expect(
    page.getByText("Fields corrected", { exact: true }),
  ).toBeVisible();
  const promise = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Export review evidence", exact: false })
    .click();
  const dl = await promise;
  expect(dl.suggestedFilename()).toBe("invoicedock-evidence.json");
  const d = await find(request, "price-exception.pdf"),
    e = await (
      await request.get("/api/documents/" + d.id + "/evidence")
    ).json();
  expect(e.csrf).toBeUndefined();
  expect(e.document.events.some((v: any) => v.kind === "approve")).toBe(true);
  expect(e.document.extraction.rawLines.length).toBeGreaterThan(0);
  expect(e.document.sha256).toMatch(/^[0-9a-f]{64}$/);
  await writeFile(
    ".artifacts/review-evidence.json",
    JSON.stringify(e, null, 2) + "\n",
  );
  await page.screenshot({
    path: ".artifacts/screenshots/decision-history.png",
    fullPage: true,
  });
});
for (const width of [1600, 1440, 768, 390, 320])
  test(
    "review and reference views fit " + width + "px without page overflow",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 950 });
      await page.goto("/");
      await expect(
        page.getByRole("heading", { name: "Extracted fields", exact: true }),
      ).toBeVisible();
      for (const tab of ["Fields", "Match evidence", "Decision history"]) {
        await page.getByRole("button", { name: tab, exact: true }).click();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      for (const view of ["Purchase orders", "How review works"]) {
        await page.getByRole("button", { name: view, exact: true }).click();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      if (width === 390) {
        await page.getByLabel("Workspace actions", { exact: true }).click();
        await page
          .getByRole("button", { name: "Review queue", exact: true })
          .click();
        await page.getByRole("button", { name: "Fields", exact: true }).click();
        await page.screenshot({
          path: ".artifacts/screenshots/mobile.png",
          fullPage: true,
        });
      }
    },
  );
