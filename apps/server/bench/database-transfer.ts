/**
 * Measures exporting one database losslessly and importing it as a new database
 * (pnpm --filter @whispmind/server bench:transfer [rows]). Default 100000 rows with text, number, select, date and
 * checkbox cells, a formula and a self-relation on every tenth row. All data is synthetic.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { pages } from "../src/db/schema.js";

const ROWS = Number(process.argv.slice(2).filter((a) => !a.startsWith("--"))[0] ?? 100_000);

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-bench-"));
const db = openDb(path.join(dataDir, "nootion.db"));
const config = loadConfig({
  APP_SECRET: "bench-secret-0123456789",
  APP_URL: "http://localhost:3000",
  DATA_DIR: dataDir,
  DEMO_PAGE: "false",
  UPDATE_CHECK: "false",
});
const app = await buildApp({ db, config });

let cookie = "";
const call = async (method: string, url: string, body?: unknown) => {
  const res = await app.inject({ method: method as "GET", url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = res.cookies.find((c) => c.name === "whispmind_session");
  if (set?.value) cookie = `whispmind_session=${set.value}`;
  if (res.statusCode >= 400) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body.slice(0, 300)}`);
  return res;
};
const time = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
  const start = performance.now();
  const out = await fn();
  console.log(`${label}: ${Math.round(performance.now() - start)} ms`);
  return out;
};

await call("POST", "/api/setup", { name: "Bench", email: "bench@example.com", password: "motdepasse-bench", locale: "en" });
const workspaceId = (await call("GET", "/api/workspaces")).json().workspaces.find((w: { kind: string }) => w.kind === "personal").id;
const user = (await call("GET", "/api/auth/me")).json().user.id;
const database = (await call("POST", "/api/databases", { workspaceId, parentId: null, title: "Bench" })).json().database.id as string;
const prop = async (name: string, type: string, config: object = {}) =>
  (await call("POST", `/api/databases/${database}/properties`, { name, type, config })).json().property.id as string;
const amount = await prop("Amount", "number");
const note = await prop("Note", "text");
const phase = await prop("Phase", "select", {
  options: [
    { id: "a", name: "Draft", color: "gray" },
    { id: "b", name: "Live", color: "green" },
  ],
});
const due = await prop("Due", "date");
const done = await prop("Done", "checkbox");
const before = await prop("Blocked by", "relation", { databaseId: database });
await prop("Double", "formula", { expression: 'prop("Amount") * 2' });

const ids: string[] = [];
db.transaction((tx) => {
  for (let i = 0; i < ROWS; i++) {
    const id = randomUUID();
    const values: Record<string, unknown> = {
      [amount]: i,
      [note]: `Note ${i}`,
      [phase]: i % 2 ? "b" : "a",
      [due]: { start: "2030-01-15" },
      [done]: i % 3 === 0,
    };
    if (i % 10 === 0 && i > 0) values[before] = [ids[i - 1]];
    ids.push(id);
    tx.insert(pages)
      .values({ id, kind: "row", workspaceId, parentId: database, title: `Row ${i}`, props: values, position: i, createdBy: user })
      .run();
  }
});
console.log(`${ROWS} rows built`);
// Rows written straight to the database are queued for the search index, which then works through them in the
// background (slowly on bulk writes, and not part of this feature) and would distort the timings: drop the queue.
const dropIndexQueue = () => db.$client.exec("DELETE FROM search_stale");
dropIndexQueue();

const zip = await time("export", async () => (await call("GET", `/api/databases/${database}/export?format=whispmind`)).rawPayload);
console.log(`export size: ${(zip.length / 1024 / 1024).toFixed(1)} MiB`);
const page = (await call("POST", "/api/pages", { workspaceId, parentId: null, title: "Transfers" })).json().page.id as string;
const ticket = (await call("POST", `/api/pages/${page}/upload-urls`, {})).json() as { url: string };
const boundary = "----bench";
const body = Buffer.concat([
  Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="export.zip"\r\nContent-Type: application/zip\r\n\r\n`),
  zip,
  Buffer.from(`\r\n--${boundary}--\r\n`),
]);
const sent = await app.inject({
  method: "POST",
  url: `/api/uploads/${ticket.url.split("/api/uploads/")[1]}`,
  payload: body,
  headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
});
if (sent.statusCode !== 200) throw new Error(`upload: ${sent.statusCode} ${sent.body.slice(0, 200)}`);
const attachmentId = sent.json().attachment.id as string;
const input = { attachmentId, workspaceId, parentId: null };
await time("dry run", () => call("POST", "/api/databases/import?dryRun=true", input));
const report = (await time("import", () => call("POST", "/api/databases/import", input))).json().report;
dropIndexQueue();
const count = (id: string) => (db.$client.prepare("select count(*) as n from pages where parent_id = ? and kind = 'row'").get(id) as { n: number }).n;
console.log(`rows: ${count(database)} -> ${count(report.databaseId)}; relations inside: ${report.relations.inside}; missing: ${report.relations.missing}`);
if (count(database) !== count(report.databaseId)) throw new Error("row counts differ");
await app.close();
fs.rmSync(dataDir, { recursive: true, force: true });
