import { spawn } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
await mkdir(".artifacts", { recursive: true, mode: 0o700 });
const directory = await mkdtemp(".artifacts/e2e-");
const child = spawn(process.execPath, ["server/index.mjs"], {
  stdio: "inherit",
  env: {
    ...process.env,
    INVOICEDOCK_DATA: resolve(directory, "workspace.sqlite"),
  },
});
process.on("SIGTERM", () => child.kill("SIGTERM"));
process.on("SIGINT", () => child.kill("SIGINT"));
child.on("exit", (code) => process.exit(code ?? 0));
