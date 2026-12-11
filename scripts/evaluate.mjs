import { Extractor, sniff } from "../server/ocr.mjs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { checksFor } from "../server/domain.mjs";
const fixtures = JSON.parse(await readFile("fixtures/expected.json")),
  ref = JSON.parse(await readFile("fixtures/reference.json"));
const extractor = new Extractor();
await extractor.start();
const results = [];
let correct = 0,
  total = 0;
try {
  for (const f of fixtures) {
    const bytes = await readFile("fixtures/invoices/" + f.file);
    const result = await extractor.extract(bytes, sniff(bytes), ref);
    const fields = Object.keys(f.fields).map((key) => ({
      field: key,
      expected: f.fields[key],
      observed: result.fields[key],
      pass:
        JSON.stringify(f.fields[key]) === JSON.stringify(result.fields[key]),
    }));
    correct += fields.filter((f) => f.pass).length;
    total += fields.length;
    results.push({
      file: f.file,
      confidence: result.confidence,
      durationMs: result.durationMs,
      fields,
      validation: checksFor(result.fields, ref).checks,
    });
  }
} finally {
  await extractor.close();
}
await mkdir(".artifacts", { recursive: true, mode: 0o700 });
await writeFile(
  ".artifacts/ocr-evaluation.json",
  JSON.stringify(
    {
      date: "2026-12-11",
      scope:
        "Seven synthetic printed English documents, six PDFs and one PNG. Matching the generator layout is an in-distribution test, not independent evidence of arbitrary invoice accuracy.",
      correct,
      total,
      results,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({
    correct,
    total,
    documents: results.length,
    failed: results.flatMap((r) =>
      r.fields
        .filter((f) => !f.pass)
        .map((f) => ({
          file: r.file,
          field: f.field,
          observed: f.observed,
          expected: f.expected,
        })),
    ),
  }),
);
if (correct !== total) process.exitCode = 1;
