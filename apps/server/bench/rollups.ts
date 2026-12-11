/**
 * Measures reading a database whose rollups combine many related rows
 * (pnpm --filter @whispmind/server bench:rollups [rows] [runs]).
 * Builds 50 projects and `rows` tasks (each task linked to one project), then times reading the projects:
 * first with plain rollups (sum, count, average), then with a filtered rollup, a latest value by date,
 * distinct values and a rollup of a rollup added. All data is synthetic.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { pages } from "../src/db/schema.js";

const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const ROWS = Number(args[0] ?? 5000);
const RUNS = Number(args[1] ?? 7);
const PROJECTS = 50;

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-bench-"));
const db = openDb(path.join(dataDir, "nootion.db"));
const config = loadConfig({ APP_SECRET: "bench-secret-0123456789", APP_URL: "http://localhost:3000", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false" });
const app = await buildApp({ db, config });

let cookie = "";
const call = async (method: string, url: string, body?: unknown) => {
  const res = await app.inject({ method: method as "GET", url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = res.cookies.find((c) => c.name === "whispmind_session");
  if (set?.value) cookie = `whispmind_session=${set.value}`;
  if (res.statusCode >= 400) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body.slice(0, 300)}`);
  return res;
};

await call("POST", "/api/setup", { name: "Bench", email: "bench@example.com", password: "motdepasse-bench", locale: "en" });
const workspaceId = (await call("GET", "/api/workspaces")).json().workspaces.find((w: { kind: string }) => w.kind === "personal").id;
const user = (await call("GET", "/api/auth/me")).json().user.id;

const makeDb = async (title: string) => (await call("POST", "/api/databases", { workspaceId, parentId: null, title })).json().database;
const propOf = (dbId: string) => async (name: string, type: string, cfg: object = {}) =>
  (await call("POST", `/api/databases/${dbId}/properties`, { name, type, config: cfg })).json().property.id as string;
const fill = (dbId: string, count: number, label: string, values: (i: number) => Record<string, unknown>) => {
  const ids: string[] = [];
  db.transaction((tx) => {
    for (let i = 0; i < count; i++) {
      const id = randomUUID();
      ids.push(id);
      tx.insert(pages).values({ id, kind: "row", workspaceId, parentId: dbId, title: `${label} ${i + 1}`, props: values(i), position: i, createdBy: user }).run();
    }
  });
  return ids;
};

const projects = await makeDb("Projects");
const tasks = await makeDb("Tasks");
const task = propOf(tasks.id);
const project = propOf(projects.id);
const hours = await task("Hours", "number");
const status = await task("Status", "select", { options: [{ id: "open", name: "Open", color: "gray" }, { id: "done", name: "Done", color: "green" }] });
const due = await task("Due", "date");
const rel = await project("Tasks", "relation", { databaseId: tasks.id });
const projectIds = fill(projects.id, PROJECTS, "Project", () => ({}));
const taskIds = fill(tasks.id, ROWS, "Task", (i) => ({
  [hours]: (i % 9) + 1,
  [status]: i % 3 === 0 ? "done" : "open",
  [due]: { start: `2030-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}` },
}));
// Link through the API so both sides are stored as the app stores them.
for (const [p, id] of projectIds.entries()) {
  await call("PATCH", `/api/databases/${projects.id}/rows/${id}`, { values: { [rel]: taskIds.filter((_, i) => i % PROJECTS === p) } });
}

const time = async (label: string) => {
  const samples: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await call("GET", `/api/databases/${projects.id}`);
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  const median = samples[Math.floor(samples.length / 2)]!;
  console.log(`${label.padEnd(28)} median ${median.toFixed(1)} ms  (min ${samples[0]!.toFixed(1)}, max ${samples.at(-1)!.toFixed(1)})`);
  return median;
};

await project("Total hours", "rollup", { relationPropertyId: rel, targetPropertyId: hours, rollupFunction: "sum" });
await project("Average hours", "rollup", { relationPropertyId: rel, targetPropertyId: hours, rollupFunction: "average" });
await project("Task count", "rollup", { relationPropertyId: rel, targetPropertyId: hours, rollupFunction: "count_all" });
console.log(`${PROJECTS} projects, ${ROWS} related tasks, ${RUNS} runs`);
await time("plain rollups");

try {
  await project("Done hours", "rollup", { relationPropertyId: rel, targetPropertyId: hours, rollupFunction: "sum", rollupFilter: { propertyId: status, operator: "is", value: "done" } });
  await project("Latest hours", "rollup", { relationPropertyId: rel, targetPropertyId: hours, rollupFunction: "latest_value", rollupDateProperty: due });
  await project("Statuses", "rollup", { relationPropertyId: rel, targetPropertyId: status, rollupFunction: "unique_values" });
  const portfolios = await makeDb("Portfolios");
  const link = await propOf(portfolios.id)("Projects", "relation", { databaseId: projects.id });
  const total = (await call("GET", `/api/databases/${projects.id}`)).json().database.properties.find((p: { name: string }) => p.name === "Total hours").id;
  await propOf(portfolios.id)("All hours", "rollup", { relationPropertyId: link, targetPropertyId: total, rollupFunction: "sum" });
  await time("with new rollup options");
} catch (error) {
  console.log(`new rollup options unavailable: ${(error as Error).message.slice(0, 120)}`);
}

await app.close();
fs.rmSync(dataDir, { recursive: true, force: true });
