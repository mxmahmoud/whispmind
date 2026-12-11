/**
 * Measures a page that shows the same large database in several linked views
 * (pnpm --filter @whispmind/server bench:linked [rows] [runs] [--serve]).
 * Builds a ledger like a bank export: texts, numbers, selects, four relations, a rollup and formulas
 * (two read the clock), then pages with 1, 2 and 4 linked views of it, and times what the web app asks for.
 * All data is synthetic.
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
const ROWS = Number(args[0] ?? 3000);
const RUNS = Number(args[1] ?? 5);
const SERVE = process.argv.includes("--serve");

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-bench-"));
const db = openDb(path.join(dataDir, "nootion.db"));
const config = loadConfig({
  APP_SECRET: "bench-secret-0123456789",
  APP_URL: "http://localhost:3000",
  DATA_DIR: dataDir,
  DEMO_PAGE: "false",
  UPDATE_CHECK: "false",
  ...(SERVE ? { WEB_DIR: path.resolve(import.meta.dirname, "../../web/dist"), CONTENT_SECURITY_POLICY: "off" } : {}),
});
const app = await buildApp({ db, config });

let cookie = "";
const call = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await app.inject({ method: method as "GET", url, payload: body as object, headers: { ...(cookie ? { cookie } : {}), ...headers } });
  const set = res.cookies.find((c) => c.name === "whispmind_session");
  if (set?.value) cookie = `whispmind_session=${set.value}`;
  if (res.statusCode >= 400) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body.slice(0, 300)}`);
  return res;
};

await call("POST", "/api/setup", { name: "Bench", email: "bench@example.com", password: "motdepasse-bench", locale: "fr" });
const workspaceId = (await call("GET", "/api/workspaces")).json().workspaces.find((w: { kind: string }) => w.kind === "personal").id;
const user = (await call("GET", "/api/auth/me")).json().user.id;

const makeDb = async (title: string) => (await call("POST", "/api/databases", { workspaceId, parentId: null, title })).json().database;
const propOf = (dbId: string) => async (name: string, type: string, cfg: object = {}) =>
  (await call("POST", `/api/databases/${dbId}/properties`, { name, type, config: cfg })).json().property.id as string;
const fill = (dbId: string, count: number, label: string, values: (i: number) => Record<string, unknown> = () => ({})) => {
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

// Small databases the ledger links to.
const accounts = await makeDb("Accounts");
const assets = await makeDb("Assets");
const rules = await makeDb("Rules");
const categories = await makeDb("Categories");
const accountIds = fill(accounts.id, 8, "Account");
const assetIds = fill(assets.id, 60, "Asset");
const ruleIds = fill(rules.id, 120, "Rule");
const categoryIds = fill(categories.id, 30, "Category");
const categoryTitle = (await call("GET", `/api/databases/${categories.id}`)).json().database.properties.find((p: { type: string }) => p.type === "title").id;

const ledger = await makeDb("Ledger");
const id: string = ledger.id;
const prop = propOf(id);
const texts: string[] = [];
const opts = (names: string[]) => ({ options: names.map((name, i) => ({ id: `${name.slice(0, 4)}${i}`, name, color: "gray" })) });
// Many short texts, as an export from another tool has.
for (let i = 1; i <= 18; i++) texts.push(await prop(`Field ${i}`, "text"));
const operation = await prop("Type", "select", opts(["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "lambda", "other"]));
const tradeDate = await prop("Day", "text");
const numbers = [await prop("Page", "number"), await prop("Line", "number")];
const flow = await prop("Flow", "select", opts(["funding", "trade", "transfer", "spending", "income", "unclassified", "personal", "refund", "wallet"]));
const spending = "spen3";
const proof = await prop("State", "select", opts(["verified", "estimated", "unknown", "na", "stale", "partial", "conflict", "denied", "error"]));
const effect = await prop("Second state", "select", opts(["verified", "estimated", "unknown", "na", "stale", "partial", "conflict", "denied", "error"]));
const cash = await prop("Cents", "number");
const account = await prop("Account", "relation", { databaseId: accounts.id });
const asset = await prop("Asset", "relation", { databaseId: assets.id });
const rule = await prop("Rule", "relation", { databaseId: rules.id });
const category = await prop("Category", "relation", { databaseId: categories.id });
const categorySource = await prop("Source", "select", opts(["rule", "manual", "review"]));
await prop("Month", "formula", { expression: 'slice(prop("Day"), 0, 7)' });
await prop("Amount", "formula", { expression: 'prop("Cents") / 100', formulaFormat: "currency", currency: "EUR", decimals: 2 });
await prop("Category list", "rollup", { relationPropertyId: category, targetPropertyId: categoryTitle, rollupFunction: "show_original" });
const expense = await prop("Expense", "formula", { expression: 'if(prop("Flow") == "spending", 0 - prop("Cents") / 100, 0)', formulaFormat: "currency", currency: "EUR", decimals: 2 });
await prop("Income", "formula", { expression: 'if(prop("Flow") == "income", prop("Cents") / 100, 0)', formulaFormat: "currency", currency: "EUR", decimals: 2 });
const shownCategory = await prop("Shown category", "formula", { expression: 'if(empty(prop("Category")), "Unclassified", prop("Category list"))' });
await prop("Age in months", "formula", { expression: 'dateBetween(now(), parseDate(prop("Day")), "months")', formulaFormat: "number", decimals: 0 });
const monthAge = await prop("Month age", "formula", { expression: 'dateBetween(now(), parseDate(prop("Month") + "-01"), "months")', formulaFormat: "number", decimals: 0 });

const flowIds = ["fund0", "trad1", "tran2", spending, "inco4", "uncl5", "pers6", "refu7", "wall8"];
const start = Date.UTC(2020, 0, 1);
const t0 = performance.now();
fill(id, ROWS, "Payment example.org", (i) => {
  const day = new Date(start + Math.floor(i * 0.75) * 86_400_000).toISOString().slice(0, 10);
  const v: Record<string, unknown> = {
    [tradeDate]: day,
    [operation]: `${["depo", "buy", "sell", "with", "tran", "card", "debi", "inte", "divi", "fee", "carr", "othe"][i % 12]}${i % 12}`,
    [flow]: i % 3 === 0 ? flowIds[i % 9] : spending,
    [proof]: `veri0`,
    [effect]: `na3`,
    [categorySource]: "rule0",
    [cash]: ((i * 7919) % 20000) - 15000,
    [account]: [accountIds[i % accountIds.length]],
    [asset]: i % 4 === 0 ? [assetIds[i % assetIds.length]] : [],
    [rule]: [ruleIds[i % ruleIds.length]],
    [category]: i % 7 === 0 ? [] : [categoryIds[i % categoryIds.length]],
    [numbers[0]!]: (i % 40) + 1,
    [numbers[1]!]: (i % 60) + 1,
  };
  texts.forEach((t, j) => (v[t] = `value-${j}-${(i * 31 + j) % 997}-example`));
  return v;
});
console.log(`${ROWS} lignes créées en ${(performance.now() - t0).toFixed(0)} ms`);

// The four variants of the page: native columns only; plus a select filter; plus a formula column;
// formulas, footer totals, clock and identity filters, grouped by a formula.
// SERVE prints the host pages: open /page/<id> signed in as bench@example.com / motdepasse-bench.
const variants = {
  A: { sorts: [{ propertyId: tradeDate, direction: "desc" }], rowLimit: 10 },
  B: { sorts: [{ propertyId: tradeDate, direction: "desc" }], filters: [{ propertyId: flow, operator: "is", value: spending }], rowLimit: 10 },
  C: { sorts: [{ propertyId: tradeDate, direction: "desc" }], filters: [{ propertyId: flow, operator: "is", value: spending }], calculations: { [expense]: "sum" }, rowLimit: 10 },
  D: {
    sorts: [{ propertyId: tradeDate, direction: "desc" }],
    filters: [
      { propertyId: flow, operator: "is", value: spending },
      { propertyId: monthAge, operator: "lte", value: 13 },
      { propertyId: account, operator: "contains_id", value: accountIds[0] },
    ],
    groupBy: shownCategory,
    calculations: { [expense]: "sum" },
    rowLimit: 10,
  },
} as const;

const hosts: Record<string, { pageId: string; blocks: string[] }> = {};
for (const [name, keys] of Object.entries({ one: ["B"], two: ["A", "B"], four: ["A", "B", "C", "D"], dOnly: ["D"] })) {
  const page = (await call("POST", "/api/pages", { workspaceId, parentId: null, title: `Linked views ${name}` })).json().page;
  hosts[name] = { pageId: page.id, blocks: [] };
  for (const k of keys) {
    const cfg = variants[k as keyof typeof variants];
    await call("POST", `/api/pages/${page.id}/linked-database-views`, { databaseId: id, linkId: `view-${k}`, name: `Variant ${k}`, type: "table", config: cfg });
    hosts[name].blocks.push(`view-${k}`);
  }
}

const time = async (label: string, url: string, headers: Record<string, string> = {}) => {
  const times: number[] = [];
  let res = await call("GET", url, undefined, headers);
  for (let i = 0; i < RUNS; i++) {
    const s = performance.now();
    res = await call("GET", url, undefined, headers);
    times.push(performance.now() - s);
  }
  times.sort((a, b) => a - b);
  console.log(`${label.padEnd(48)} médiane ${times[Math.floor(times.length / 2)]!.toFixed(1).padStart(7)} ms  ${(res.body.length / 1024).toFixed(0).padStart(6)} Ko  (${res.statusCode}, ${res.headers["cache-control"]})`);
  return res;
};

const full = await time("GET base seule", `/api/databases/${id}`);
await time("GET base seule inchangée (304 ?)", `/api/databases/${id}`, { "if-none-match": full.headers.etag as string });
for (const k of ["A", "B", "C", "D"]) {
  const host = Object.values(hosts).find((h) => h.blocks.includes(`view-${k}`))!;
  const url = `/api/databases/${id}?page=${host.pageId}&block=view-${k}`;
  const r = await time(`GET vue liée ${k}`, url);
  await time(`GET vue liée ${k} inchangée (304 ?)`, url, { "if-none-match": r.headers.etag as string });
  // As the app asks for it: the view's first rows only, when it can be sliced.
  const slice = `${url}&view=&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;
  await time(`GET vue liée ${k}, tranche`, slice);
}
{
  // Does reading one linked view change what the others answer?
  const four = hosts.four!.pageId;
  const urlA = `/api/databases/${id}?page=${four}&block=view-A`;
  const a = await call("GET", urlA);
  await call("GET", `/api/databases/${id}?page=${four}&block=view-D`);
  const again = await call("GET", urlA, undefined, { "if-none-match": a.headers.etag as string });
  console.log(`A relu après D : ${again.statusCode}`);
}
console.log("HOSTS", JSON.stringify(Object.fromEntries(Object.entries(hosts).map(([k, v]) => [k, v.pageId]))));

if (SERVE) {
  await app.listen({ port: 3000, host: "127.0.0.1" });
  console.log(`SERVING ${id}`);
} else {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
