import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CALC_FUNCTIONS } from "@whispmind/shared";
import { makeApp, setupAdmin, type Client } from "./helpers.js";

/**
 * Golden results of existing formulas and rollups over a synthetic corpus. The fixture was written before the calculation
 * changes of #147, so any change to an existing result fails here. The one allowed difference: a type error on a value
 * read straight from a property now ends by naming that property. Regenerate only on purpose: UPDATE_GOLDEN=1.
 */
const fixture = path.join(import.meta.dirname, "fixtures", "calculation-golden.json");

async function corpus(c: Client) {
  const ws = await c.personalWorkspace();
  const database = async (title: string) => (await c.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database;
  const property = async (db: string, name: string, type: string, config: Record<string, unknown> = {}) => {
    const res = await c.post(`/api/databases/${db}/properties`, { name, type, config });
    if (res.statusCode !== 200) throw new Error(`${name}: ${res.body}`);
    return res.json().property;
  };
  const row = async (db: string, values: Record<string, unknown>) => {
    const res = await c.post(`/api/databases/${db}/rows`, { values });
    if (res.statusCode !== 200) throw new Error(res.body);
    return res.json().row.id as string;
  };
  const tasks = await database("Tasks");
  const projects = await database("Projects");
  const tTitle = tasks.properties.find((p: { type: string }) => p.type === "title").name;
  const pTitle = projects.properties.find((p: { type: string }) => p.type === "title").name;
  await property(tasks.id, "Hours", "number");
  await property(tasks.id, "Rate", "currency", { currency: "EUR", decimals: 2 });
  await property(tasks.id, "Share", "percent");
  await property(tasks.id, "Due", "date");
  await property(tasks.id, "Done", "checkbox");
  await property(tasks.id, "Kind", "select", { options: [{ id: "a", name: "Alpha", color: "blue" }, { id: "b", name: "Beta", color: "red" }] });
  await property(tasks.id, "Tags", "multi_select", { options: [{ id: "x", name: "X", color: "gray" }, { id: "y", name: "Y", color: "green" }] });
  await property(tasks.id, "Note", "text");
  const formulas: Record<string, string> = {
    Cost: 'prop("Hours") * prop("Rate")',
    Ratio: 'if(prop("Hours") > 0, prop("Share") / prop("Hours"), 0)',
    Label: `concat(prop("${tTitle}"), " · ", format(prop("Hours")))`,
    Late: 'prop("Due") < parseDate("2030-02-01")',
    Days: 'if(empty(prop("Due")), "", dateBetween(prop("Due"), parseDate("2030-01-01"), "days"))',
    Bucket: 'ifs(prop("Hours") >= 5, "high", prop("Hours") >= 2, "mid", "low")',
    Rounded: 'round(prop("Hours") / 3, 2)',
    Divide: 'prop("Hours") / prop("Share")',
    Tagged: 'length(prop("Tags"))',
    Kind2: 'lower(prop("Kind"))',
    Shifted: 'formatDate(dateAdd(prop("Due"), 3, "days"), "YYYY-MM-DD")',
    Empty: 'empty(prop("Note"))',
    Mixed: 'if(prop("Done"), prop("Hours"), "open")',
  };
  for (const [name, expression] of Object.entries(formulas)) await property(tasks.id, name, "formula", { expression });
  await property(tasks.id, "Pct", "formula", { expression: 'prop("Share")', formulaFormat: "percent" });
  const rel = await property(projects.id, "Tasks", "relation", { databaseId: tasks.id });
  const tp = Object.fromEntries((await c.get(`/api/databases/${tasks.id}`)).json().database.properties.map((p: { name: string; id: string }) => [p.name, p.id]));
  for (const [target, fns] of [
    ["Hours", CALC_FUNCTIONS.filter(f => !["earliest", "latest", "date_range", "checked", "unchecked", "percent_checked", "percent_unchecked"].includes(f))],
    ["Due", ["earliest", "latest", "date_range", "count_values", "count_unique"]],
    ["Done", ["checked", "unchecked", "percent_checked", "percent_unchecked"]],
    ["Kind", ["count_unique", "count_empty", "show_original"]],
    ["Cost", ["sum", "average", "min", "max", "show_original"]],
    ["Bucket", ["count_unique", "show_original"]],
    ["Late", ["checked", "percent_checked"]],
    ["Tags", ["count_values", "show_original"]],
  ] as const) {
    for (const fn of fns) await property(projects.id, `${target} ${fn}`, "rollup", { relationPropertyId: rel.id, targetPropertyId: tp[target], rollupFunction: fn });
  }
  await property(projects.id, "Margin", "formula", { expression: 'prop("Hours sum") * 2 - prop("Hours count_all")' });
  await property(projects.id, "Summary", "formula", { expression: 'join(map(prop("Tasks"), current.prop("Bucket")), "/")' });

  const values = [
    [1, 10, 25, "2030-01-05", true, "a", ["x"], "n"],
    [2.5, 12.5, 0, "2030-01-20", false, "b", ["x", "y"], ""],
    [0, 8, 50, null, false, null, [], null],
    [5, null, 100, "2030-03-01", true, "a", ["y"], "z"],
    [null, 20, null, "2029-12-31", false, "b", null, null],
    [7, 9.99, 12.5, "2030-02-01", true, null, ["x"], "q"],
  ] as const;
  const ids: string[] = [];
  for (const [i, v] of values.entries()) {
    ids.push(await row(tasks.id, {
      [tTitle]: `Task ${i + 1}`, Hours: v[0], Rate: v[1], Share: v[2], Due: v[3] ? { start: v[3] } : null, Done: v[4], Kind: v[5], Tags: v[6], Note: v[7],
    }));
  }
  await row(projects.id, { [pTitle]: "All", Tasks: ids });
  await row(projects.id, { [pTitle]: "Some", Tasks: ids.slice(1, 4) });
  await row(projects.id, { [pTitle]: "None", Tasks: [] });
  return [tasks.id, projects.id];
}

describe("calculation golden results", () => {
  it("keeps every existing formula and rollup result", async () => {
    const app = await makeApp(undefined, { DEMO_PAGE: "true" });
    const c = await setupAdmin(app);
    await c.get("/api/home");
    const dbs = await corpus(c);
    const out: Record<string, Record<string, Record<string, unknown>>> = {};
    for (const id of dbs) {
      const { database } = (await c.get(`/api/databases/${id}`)).json();
      const computed = database.properties.filter((p: { type: string }) => p.type === "formula" || p.type === "rollup");
      out[database.title] = Object.fromEntries(database.rows.map((r: { title: string; values: Record<string, unknown> }) =>
        [r.title, Object.fromEntries(computed.map((p: { id: string; name: string }) => [p.name, r.values[p.id] ?? null]))]));
    }
    const text = JSON.stringify(out, null, 2) + "\n";
    if (process.env.UPDATE_GOLDEN === "1") {
      fs.mkdirSync(path.dirname(fixture), { recursive: true });
      fs.writeFileSync(fixture, text);
    }
    const golden = JSON.parse(fs.readFileSync(fixture, "utf8"));
    const named = / Propriété\s: «\s[^»]+\s»\.$/;
    let renamed = 0;
    for (const [db, rows] of Object.entries(out)) for (const [row, cells] of Object.entries(rows)) for (const [name, value] of Object.entries(cells)) {
      const before = golden[db][row][name];
      const v = value as { kind?: string; value?: string } | null;
      if (v?.kind === "error" && named.test(v.value!) && before?.kind === "error") {
        expect(v.value!.replace(named, "")).toBe(before.value);
        renamed++;
      } else expect(value, `${db} / ${row} / ${name}`).toEqual(before);
    }
    expect(renamed).toBe(1);
    expect(JSON.stringify(Object.keys(out))).toBe(JSON.stringify(Object.keys(golden)));
  });
});
