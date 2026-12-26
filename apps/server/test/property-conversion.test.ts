import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { automations, pages } from "../src/db/schema.js";
import { makeApp, setupAdmin } from "./helpers.js";

type Cell = Record<string, unknown>;

async function setup() {
  const app = await makeApp();
  const c = await setupAdmin(app);
  const ws = await c.personalWorkspace();
  const database = async (title: string) => (await c.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database;
  const property = async (db: string, name: string, type: string, config: Cell = {}) => {
    const res = await c.post(`/api/databases/${db}/properties`, { name, type, config });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().property as { id: string; type: string; config: { options?: { id: string; name: string; color: string }[] } };
  };
  const row = async (db: string, values: Cell) => (await c.post(`/api/databases/${db}/rows`, { values })).json().row.id as string;
  const read = async (db: string) => (await c.get(`/api/databases/${db}`)).json().database as { properties: { id: string; name: string; type: string; config: { options?: { id: string; name: string; color: string }[] } }[]; rows: { id: string; title: string; values: Cell }[]; views: { id: string; config: Cell }[] };
  const convert = (db: string, prop: string, body: Cell, preview = false) => c.post(`/api/databases/${db}/properties/${prop}/convert${preview ? "/preview" : ""}`, body);
  return { app, c, database, property, row, read, convert };
}

const SPELLINGS = ["r", "red", "rouge", "g", "green", "vert", "b", "blue", "navy", "gold", "teal", "violet"];
const MAPPING = { r: "Red", red: "Red", rouge: "Red", g: "Green", green: "Green", vert: "Green", b: "Blue", blue: "Blue", navy: "Blue", gold: "Gold" };

describe("property type conversion", () => {
  it("refuses a mapping with too many entries before it checks them", async () => {
    const { convert } = await setup();
    // Wrong entries, so that checking them would name the first.
    const mapping = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, {}]));
    const many = await convert("none", "none", { type: "select", mapping: mapping(501) }, true);
    expect(many.statusCode).toBe(400);
    expect(many.json().message).toContain("At most 500 mapping entries.");
    const few = await convert("none", "none", { type: "select", mapping: mapping(500) }, true);
    expect(few.statusCode).toBe(400);
    expect(few.json().message).toContain("mapping.k0");
  });

  it("previews, converts with a mapping, then restores the exact previous cells", async () => {
    const { c, database, property, row, read, convert } = await setup();
    const db = await database("Synthetic items");
    const color = await property(db.id, "Color", "text");
    for (let i = 0; i < 300; i++) await row(db.id, { Color: i % 25 === 0 ? "" : ` ${SPELLINGS[i % 12]!.toUpperCase()} ` });
    const before = (await read(db.id)).rows.map((r) => [r.id, r.values[color.id] ?? null]);

    const preview = await convert(db.id, color.id, { type: "select", mapping: MAPPING }, true);
    expect(preview.statusCode, preview.body).toBe(200);
    const report = preview.json();
    expect(report).toMatchObject({ dryRun: true, from: "text", to: "select", resultingOptions: 6, blocked: null });
    expect(report.targets.map((t: { value: string }) => t.value).sort()).toEqual(["Blue", "Gold", "Green", "Red"]);
    expect(report.unmatched.map((u: { value: string }) => u.value.toLowerCase()).sort()).toEqual(["teal", "violet"]);
    // A merge no row uses is not held back.
    expect((await read(db.id)).properties.find((p) => p.id === color.id)!.type).toBe("text");

    const applied = await convert(db.id, color.id, { type: "select", mapping: MAPPING });
    expect(applied.statusCode, applied.body).toBe(200);
    expect(applied.json().snapshotId).toBeTruthy();
    const after = await read(db.id);
    const prop = after.properties.find((p) => p.id === color.id)!;
    expect(prop.type).toBe("select");
    expect(prop.config.options!.map((o) => o.name.toLowerCase()).sort()).toEqual(["blue", "gold", "green", "red", "teal", "violet"]);
    const name = new Map(prop.config.options!.map((o) => [o.id, o.name]));
    const spelled = new Map(before.map(([id, v]) => [id as string, (v as string | null)?.trim().toLowerCase() ?? null]));
    for (const r of after.rows) {
      const word = spelled.get(r.id);
      const got = r.values[color.id] ? name.get(r.values[color.id] as string) : null;
      if (!word) expect(got).toBeNull();
      else expect(got!.toLowerCase()).toBe(((MAPPING as Record<string, string>)[word] ?? word).toLowerCase());
    }

    // Only a column of the database can be restored: other names find nothing, and no row changes.
    for (const name of ["__proto__", "constructor", "toString"]) {
      const res = await c.post(`/api/databases/${db.id}/properties/${name}/restore`, { confirm: true });
      expect(res.statusCode, name).toBe(404);
      expect(res.json().error).toBe("not_found");
    }
    expect((await read(db.id)).rows).toEqual(after.rows);

    const restored = await c.post(`/api/databases/${db.id}/properties/${color.id}/restore`, {});
    expect(restored.statusCode, restored.body).toBe(200);
    const back = await read(db.id);
    expect(back.properties.find((p) => p.id === color.id)!.type).toBe("text");
    expect(back.rows.map((r) => [r.id, r.values[color.id] ?? null])).toEqual(before);
    expect((await c.post(`/api/databases/${db.id}/properties/${color.id}/restore`, {})).statusCode).toBe(404);
  });

  it("refuses conversions that are not offered, and clears or refuses unmatched values on request", async () => {
    const { database, property, row, read, convert } = await setup();
    const db = await database("Synthetic notes");
    const text = await property(db.id, "Label", "text");
    const date = await property(db.id, "When", "date");
    await row(db.id, { Label: "10", When: { start: "2030-01-01" } });
    await row(db.id, { Label: "twelve" });
    await row(db.id, { Label: "7,5" });
    const unsupported = await convert(db.id, date.id, { type: "text" });
    expect(unsupported.statusCode).toBe(400);
    expect(unsupported.json().message).toContain("Allowed:");
    // Text to number: the word with no number stops the conversion by default.
    const refused = await convert(db.id, text.id, { type: "number" });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().message).toContain("twelve");
    expect((await convert(db.id, text.id, { type: "number", unmatched: "keep_as_option" })).statusCode).toBe(400);
    expect((await convert(db.id, text.id, { type: "number", unmatched: "clear" })).statusCode).toBe(409);
    const mapped = await convert(db.id, text.id, { type: "number", mapping: { twelve: 12 }, unmatched: "clear" });
    expect(mapped.statusCode, mapped.body).toBe(200);
    const rows = (await read(db.id)).rows;
    expect(rows.map((r) => r.values[text.id]).sort()).toEqual([10, 12, 7.5]);
    // Number to text and back.
    expect((await convert(db.id, text.id, { type: "text" })).statusCode).toBe(200);
    expect((await read(db.id)).rows.map((r) => r.values[text.id]).sort()).toEqual(["10", "12", "7.5"]);
  });

  it("moves between select and multi-select, adapting view conditions and warning about lost options", async () => {
    const { c, database, property, row, read, convert } = await setup();
    const db = await database("Synthetic tags");
    const options = [{ id: "a", name: "A", color: "red" }, { id: "b", name: "B", color: "blue" }];
    const tag = await property(db.id, "Tag", "select", { options });
    await row(db.id, { Tag: "a" });
    await row(db.id, { Tag: "b" });
    const view = (await read(db.id)).views[0]!;
    const patched = await c.patch(`/api/databases/${db.id}/views/${view.id}`, { config: { filters: [{ propertyId: tag.id, operator: "is", value: "a" }] } });
    expect(patched.statusCode, patched.body).toBe(200);

    const stopped = await convert(db.id, tag.id, { type: "multi_select" });
    expect(stopped.statusCode).toBe(409);
    expect(stopped.json().message).toContain("confirm");
    const done = await convert(db.id, tag.id, { type: "multi_select", confirm: true });
    expect(done.statusCode, done.body).toBe(200);
    const multi = await read(db.id);
    expect(multi.rows.map((r) => r.values[tag.id]).sort()).toEqual([["a"], ["b"]]);
    expect(multi.views.find((v) => v.id === view.id)!.config.filters).toEqual([{ propertyId: tag.id, operator: "contains", value: "a" }]);

    // Several options become one only with a confirmation, keeping the first.
    const first = multi.rows[0]!.id;
    expect((await c.patch(`/api/databases/${db.id}/rows/${first}`, { values: { [tag.id]: ["a", "b"] } })).statusCode).toBe(200);
    expect((await convert(db.id, tag.id, { type: "select" }, true)).json()).toMatchObject({ lossyRows: 1, blocked: expect.stringContaining("confirm") });
    expect((await convert(db.id, tag.id, { type: "select", confirm: true })).statusCode).toBe(200);
    expect((await read(db.id)).views.find((v) => v.id === view.id)!.config.filters).toEqual([{ propertyId: tag.id, operator: "is", value: "a" }]);
    // Restoring brings the multi-select back, view included.
    expect((await c.post(`/api/databases/${db.id}/properties/${tag.id}/restore`, {})).statusCode).toBe(200);
    const restored = await read(db.id);
    expect(restored.properties.find((p) => p.id === tag.id)!.type).toBe("multi_select");
    expect(restored.views.find((v) => v.id === view.id)!.config.filters).toEqual([{ propertyId: tag.id, operator: "contains", value: "a" }]);
  });

  it("adapts the conditions of form questions on the converted property, and puts them back on restore", async () => {
    const { c, database, property, row, read, convert } = await setup();
    const db = await database("Synthetic sign-ups");
    const tag = await property(db.id, "Tag", "select", { options: [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }] });
    const color = await property(db.id, "Color", "text");
    const why = await property(db.id, "Why", "text");
    const shade = await property(db.id, "Shade", "text");
    const hue = await property(db.id, "Hue", "text");
    await row(db.id, { Tag: "b", Color: "rouge" });
    await row(db.id, { Color: "Teal" });
    const put = await c.put(`/api/databases/${db.id}/form`, {
      config: {
        questions: [
          { propertyId: tag.id },
          { propertyId: color.id },
          { propertyId: why.id, condition: { propertyId: tag.id, op: "is", value: "b" } },
          { propertyId: shade.id, label: "Which red?", condition: { propertyId: color.id, op: "is", value: "ROUGE" } },
          { propertyId: hue.id, condition: { propertyId: color.id, op: "is_not", value: " teal" } },
        ],
      },
    });
    expect(put.statusCode, put.body).toBe(200);
    const conditions = async () => ((await c.get(`/api/databases/${db.id}/form`)).json().form.config.questions as { condition: { op: string; value: string } | null }[]).map((q) => q.condition?.value ?? null);

    // Select to text: the option id becomes the option's name.
    const preview = (await convert(db.id, tag.id, { type: "text" }, true)).json();
    expect(preview.formQuestions).toEqual([{ propertyId: why.id, label: "Why", adapted: true }]);
    expect(preview.blocked).toContain("confirm");
    expect((await convert(db.id, tag.id, { type: "text" })).statusCode).toBe(409);
    expect((await convert(db.id, tag.id, { type: "text", confirm: true })).statusCode).toBe(200);
    expect(await conditions()).toEqual([null, null, "Beta", "ROUGE", " teal"]);
    const restored = await c.post(`/api/databases/${db.id}/properties/${tag.id}/restore`, {});
    expect(restored.statusCode, restored.body).toBe(200);
    expect(restored.json()).toMatchObject({ forms: 1 });
    expect(await conditions()).toEqual([null, null, "b", "ROUGE", " teal"]);

    // Text to select: a typed text becomes the id of the option it is mapped or kept as.
    const done = await convert(db.id, color.id, { type: "select", mapping: { rouge: "Red" }, confirm: true });
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json().formQuestions.map((q: { label: string }) => q.label)).toEqual(["Which red?", "Hue"]);
    const options = (await read(db.id)).properties.find((p) => p.id === color.id)!.config.options!;
    const id = (name: string) => options.find((o) => o.name === name)!.id;
    expect(await conditions()).toEqual([null, null, "b", id("Red"), id("Teal")]);
  });

  it("keeps the values a form condition compares with as options, and reports the conditions it cannot adapt", async () => {
    const { c, database, property, row, read, convert } = await setup();
    const db = await database("Synthetic tickets");
    const category = await property(db.id, "Category", "text");
    const details = await property(db.id, "Details", "text");
    const reason = await property(db.id, "Reason", "text");
    const amount = await property(db.id, "Amount", "text");
    const note = await property(db.id, "Note", "text");
    await row(db.id, { Category: "Bug", Amount: "10" });
    await row(db.id, { Category: "Feature", Amount: "12" });
    const put = await c.put(`/api/databases/${db.id}/form`, {
      config: {
        questions: [
          { propertyId: category.id },
          { propertyId: details.id, condition: { propertyId: category.id, op: "is", value: "Other" } },
          { propertyId: reason.id, condition: { propertyId: category.id, op: "is_not", value: "wish" } },
          { propertyId: amount.id },
          { propertyId: note.id, condition: { propertyId: amount.id, op: "is", value: "ten" } },
        ],
      },
    });
    expect(put.statusCode, put.body).toBe(200);
    const conditions = async () => ((await c.get(`/api/databases/${db.id}/form`)).json().form.config.questions as { condition: { value: string } | null }[]).map((q) => q.condition?.value ?? null);

    // Text to select: no row holds "Other" or "wish", yet the form can still be answered with them.
    const mapping = { wish: "Wish" };
    const cleared = (await convert(db.id, category.id, { type: "select", mapping, unmatched: "clear" }, true)).json();
    expect(cleared.formQuestions).toEqual([{ propertyId: details.id, label: "Details", adapted: false }, { propertyId: reason.id, label: "Reason", adapted: true }]);
    const kept = (await convert(db.id, category.id, { type: "select", mapping }, true)).json();
    expect(kept).toMatchObject({ resultingOptions: 4, blocked: expect.stringContaining("confirm") });
    expect(kept.formQuestions.map((q: { adapted: boolean }) => q.adapted)).toEqual([true, true]);
    const done = await convert(db.id, category.id, { type: "select", mapping, confirm: true });
    expect(done.statusCode, done.body).toBe(200);
    const options = (await read(db.id)).properties.find((p) => p.id === category.id)!.config.options!;
    expect(options.map((o) => o.name).sort()).toEqual(["Bug", "Feature", "Other", "Wish"]);
    const id = (name: string) => options.find((o) => o.name === name)!.id;
    expect(await conditions()).toEqual([null, id("Other"), id("Wish"), null, "ten"]);

    // Text to number: a word is no number until the mapping gives it one.
    const unmapped = (await convert(db.id, amount.id, { type: "number" }, true)).json();
    expect(unmapped.formQuestions).toEqual([{ propertyId: note.id, label: "Note", adapted: false }]);
    expect(unmapped.blocked).toContain('except those of "Note"');
    const mapped = await convert(db.id, amount.id, { type: "number", mapping: { ten: 10 }, confirm: true });
    expect(mapped.statusCode, mapped.body).toBe(200);
    expect(mapped.json().formQuestions).toEqual([{ propertyId: note.id, label: "Note", adapted: true }]);
    expect(await conditions()).toEqual([null, id("Other"), id("Wish"), null, "10"]);
  });

  it("puts the form's conditions back one question at a time, whatever else changed in the form", async () => {
    const { c, database, property, row, convert } = await setup();
    const db = await database("Synthetic surveys");
    const tag = await property(db.id, "Tag", "select", { options: [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }] });
    const why = await property(db.id, "Why", "text");
    const more = await property(db.id, "More", "text");
    await row(db.id, { Tag: "a" });
    type Config = { title: string; questions: { propertyId: string; condition: { propertyId: string; op: string; value: string } | null }[] };
    const form = async () => (await c.get(`/api/databases/${db.id}/form`)).json().form.config as Config;
    const put = await c.put(`/api/databases/${db.id}/form`, {
      config: {
        questions: [
          { propertyId: tag.id },
          { propertyId: why.id, condition: { propertyId: tag.id, op: "is", value: "a" } },
          { propertyId: more.id, condition: { propertyId: tag.id, op: "is_not", value: "b" } },
        ],
      },
    });
    expect(put.statusCode, put.body).toBe(200);
    expect((await convert(db.id, tag.id, { type: "text", confirm: true })).statusCode).toBe(200);
    const converted = await form();
    expect(converted.questions.map((q) => q.condition?.value ?? null)).toEqual([null, "Alpha", "Beta"]);

    // Since the conversion, the form got a title and one of the two conditions was changed by hand.
    const questions = converted.questions.map((q) => (q.propertyId === more.id ? { ...q, condition: { ...q.condition!, value: "Gamma" } } : q));
    const edited = await c.put(`/api/databases/${db.id}/form`, { config: { ...converted, title: "Synthetic survey", questions } });
    expect(edited.statusCode, edited.body).toBe(200);
    const restored = await c.post(`/api/databases/${db.id}/properties/${tag.id}/restore`, {});
    expect(restored.statusCode, restored.body).toBe(200);
    expect(restored.json()).toMatchObject({ forms: 1 });
    const back = await form();
    expect(back.title).toBe("Synthetic survey");
    expect(back.questions.map((q) => q.condition?.value ?? null)).toEqual([null, "a", "Gamma"]);
  });

  it("refuses while a formula or rollup reads the property, and a stale or filled-in restore", async () => {
    const { c, database, property, row, read, convert } = await setup();
    const db = await database("Synthetic scores");
    const score = await property(db.id, "Score", "text");
    await property(db.id, "Double", "formula", { expression: 'prop("Score") + "!"' });
    await row(db.id, { Score: "1" });
    const used = await convert(db.id, score.id, { type: "number" });
    expect(used.statusCode).toBe(409);
        expect(used.json().message).toContain('formula "Double"');
    expect((await convert(db.id, score.id, { type: "number" }, true)).json().dependents).toHaveLength(1);

    const other = await database("Synthetic other");
    const kind = await property(other.id, "Kind", "text");
    await row(other.id, { Kind: "x" });
    expect((await convert(other.id, kind.id, { type: "select" })).statusCode).toBe(200);
    const late = await row(other.id, { Kind: (await read(other.id)).properties.find((p) => p.id === kind.id)!.config.options![0]!.id });
    const filled = await c.post(`/api/databases/${other.id}/properties/${kind.id}/restore`, {});
    expect(filled.statusCode).toBe(409);
    expect(filled.json().message).toContain("filled in after the conversion");
    expect((await c.post(`/api/databases/${other.id}/properties/${kind.id}/restore`, { confirm: true })).statusCode).toBe(200);
    expect((await read(other.id)).rows.find((r) => r.id === late)!.values[kind.id] ?? null).toBeNull();
    // After another conversion whose options are then edited, the snapshot is stale.
    expect((await convert(other.id, kind.id, { type: "select" })).statusCode).toBe(200);
    const props = await read(other.id);
    const current = props.properties.find((p) => p.id === kind.id)!;
    expect((await c.patch(`/api/databases/${other.id}/properties/${kind.id}`, { config: { options: [...current.config.options!, { id: "z", name: "Z", color: "red" }] } })).statusCode).toBe(200);
    expect((await c.post(`/api/databases/${other.id}/properties/${kind.id}/restore`, {})).json().message).toContain("no longer");
  });

  it("restores after the options were only put in another order, not after one was renamed", async () => {
    const { c, database, property, row, read, convert } = await setup();
    const db = await database("Synthetic order");
    const kind = await property(db.id, "Kind", "text");
    const cells = async () => (await read(db.id)).rows.map((r) => r.values[kind.id]);
    const options = async () => (await read(db.id)).properties.find((p) => p.id === kind.id)!.config.options!;
    const restore = () => c.post(`/api/databases/${db.id}/properties/${kind.id}/restore`, {});
    for (const value of ["Alpha", "Beta", "Gamma"]) await row(db.id, { Kind: value });

    expect((await convert(db.id, kind.id, { type: "select" })).statusCode).toBe(200);
    const produced = (await options()).map((o) => o.id);
    expect(produced).toHaveLength(3);
    const reversed = [...produced].reverse();
    expect((await c.patch(`/api/databases/${db.id}/properties/${kind.id}`, { optionOrder: reversed })).statusCode).toBe(200);
    expect((await options()).map((o) => o.id)).toEqual(reversed);
    const restored = await restore();
    expect(restored.statusCode, restored.body).toBe(200);
    expect(await cells()).toEqual(["Alpha", "Beta", "Gamma"]);

    // A renamed option is no longer what the conversion produced.
    expect((await convert(db.id, kind.id, { type: "select" })).statusCode).toBe(200);
    const [first, ...others] = await options();
    const renamed = await c.patch(`/api/databases/${db.id}/properties/${kind.id}`, { config: { options: [{ ...first!, name: "Delta" }, ...others] } });
    expect(renamed.statusCode, renamed.body).toBe(200);
    const stale = await restore();
    expect([stale.statusCode, stale.json().error]).toEqual([409, "snapshot_stale"]);
  });

  it("keeps the last five snapshots of a property", async () => {
    const { c, database, property, row, convert } = await setup();
    const db = await database("Synthetic cycles");
    const p = await property(db.id, "Value", "text");
    await row(db.id, { Value: "1" });
    for (let i = 0; i < 6; i++) {
      expect((await convert(db.id, p.id, { type: i % 2 === 0 ? "number" : "text" })).statusCode).toBe(200);
    }
    // Six conversions made, five kept: five restores work, the sixth finds none.
    for (let i = 0; i < 5; i++) {
      const res = await c.post(`/api/databases/${db.id}/properties/${p.id}/restore`, {});
      expect(res.statusCode, res.body).toBe(200);
    }
    expect((await c.post(`/api/databases/${db.id}/properties/${p.id}/restore`, {})).statusCode).toBe(404);
  });
});

describe("a converted column's default value", () => {
  it("follows the conversion as the cells do, and goes when it no longer fits", async () => {
    const { database, property, read, convert } = await setup();
    const db = await database("Synthetic defaults");
    const options = [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }];
    const color = await property(db.id, "Color", "text", { default: " rouge " });
    const size = await property(db.id, "Size", "text", { default: "large" });
    const kind = await property(db.id, "Kind", "select", { options, default: "b" });
    const many = await property(db.id, "Many", "multi_select", { options, default: ["b", "a"] });
    const count = await property(db.id, "Count", "number", { default: 3 });
    const kept = await property(db.id, "Kept", "text", { default: "teal" });
    const cleared = await property(db.id, "Cleared", "text", { default: "violet" });
    const defaultOf = async (id: string) => {
      const prop = (await read(db.id)).properties.find((p) => p.id === id)!;
      const value = (prop.config as Cell).default;
      return typeof value === "string" && prop.config.options ? prop.config.options.find((o) => o.id === value)?.name : value;
    };
    const converted = async (prop: { id: string }, body: Cell) => {
      const res = await convert(db.id, prop.id, body);
      expect(res.statusCode, res.body).toBe(200);
    };

    await converted(color, { type: "select", mapping: MAPPING });
    expect(await defaultOf(color.id)).toBe("Red");
    // A text that isn't a number: no default left.
    await converted(size, { type: "number", unmatched: "clear", confirm: true });
    expect(await defaultOf(size.id)).toBeUndefined();
    await converted(kind, { type: "text" });
    expect(await defaultOf(kind.id)).toBe("Beta");
    await converted(many, { type: "select" });
    expect(await defaultOf(many.id)).toBe("Beta");
    await converted(count, { type: "text" });
    expect(await defaultOf(count.id)).toBe("3");
    // A text no row holds is kept as an option for the default, as for a form's condition; cleared otherwise.
    await converted(kept, { type: "select" });
    expect(await defaultOf(kept.id)).toBe("teal");
    await converted(cleared, { type: "select", unmatched: "clear" });
    expect(await defaultOf(cleared.id)).toBeUndefined();
  });
});

describe("merging select options", () => {
  it("moves every cell to the target, drops the merged options and follows the views", async () => {
    const { c, database, property, row, read } = await setup();
    const db = await database("Synthetic states");
    const options = [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }, { id: "c", name: "Gamma", color: "green" }];
    const state = await property(db.id, "State", "select", { options });
    const many = await property(db.id, "Tags", "multi_select", { options });
    const x = await row(db.id, { State: "b", Tags: ["a", "b"] });
    await row(db.id, { State: "a", Tags: ["c"] });
    await row(db.id, { State: "c" });
    const view = (await read(db.id)).views[0]!;
    await c.patch(`/api/databases/${db.id}/views/${view.id}`, { config: { filterGroup: { mode: "and", children: [{ propertyId: state.id, operator: "is", value: "b" }] }, groupBy: state.id, collapsedGroups: ["b", "c"] } });

    const merged = await c.post(`/api/databases/${db.id}/properties/${state.id}/merge-options`, { from: ["b"], into: "a" });
    expect(merged.statusCode, merged.body).toBe(200);
    expect(merged.json()).toMatchObject({ rows: 1, merged: ["b"], into: "a" });
    const after = await read(db.id);
    expect(after.properties.find((p) => p.id === state.id)!.config.options).toEqual([options[0], options[2]]);
    expect(after.rows.map((r) => r.values[state.id] ?? null).sort()).toEqual(["a", "a", "c"]);
    expect(after.views.find((v) => v.id === view.id)!.config).toMatchObject({ filterGroup: { children: [{ value: "a" }] }, collapsedGroups: ["a", "c"] });

    // A multi-select cell holding both ends with the target once.
    expect((await c.post(`/api/databases/${db.id}/properties/${many.id}/merge-options`, { from: ["b"], into: "a" })).statusCode).toBe(200);
    expect((await read(db.id)).rows.find((r) => r.id === x)!.values[many.id]).toEqual(["a"]);

    expect((await c.post(`/api/databases/${db.id}/properties/${state.id}/merge-options`, { from: ["a"], into: "a" })).statusCode).toBe(400);
    expect((await c.post(`/api/databases/${db.id}/properties/${state.id}/merge-options`, { from: ["nope"], into: "a" })).statusCode).toBe(400);
  });

  it("moves the kinds and the marks of routines to the target, once, wherever they belong", async () => {
    const { app, c, database, property } = await setup();
    const [db, elsewhere] = [await database("Synthetic events"), await database("Synthetic notes")];
    const options = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), color: "red" }));
    const [kind, opinion] = [await property(db.id, "Kind", "select", { options }), await property(db.id, "Opinion", "select", { options })];
    const createdBy = await c.id();
    const routine = (each: object | undefined, marks?: object, databaseId: string | null = db.id) => {
      const id = randomUUID();
      const output = { kind: "rows", databaseId: db.id, max: 2, values: {}, ...(each ? { each } : {}), ...(marks ? { rate: { propertyId: "n", marks: { propertyId: opinion.id, ...marks } } } : {}) };
      const steps = [{ type: "ai", instructions: "Look.", sources: { web: true }, depth: "quick", output }, { type: "notify", to: [{ kind: "runner" }], title: "b" }];
      app.db.insert(automations).values({ id, databaseId, name: "", trigger: { type: "manual" }, steps, createdBy, updatedAt: new Date(1000) }).run();
      return id;
    };
    const stored = (id: string) => app.db.select().from(automations).all().find((a) => a.id === id)!;
    const outputOf = (id: string) => (stored(id).steps as { output: { each?: object; rate?: { marks: object } } }[])[0]!.output;
    const both = routine({ propertyId: kind.id, optionIds: ["c", "b", "a"] });
    const personal = routine({ propertyId: kind.id, optionIds: ["b"] }, undefined, null);
    const ofAnother = routine({ propertyId: kind.id, optionIds: ["b", "d"] }, undefined, elsewhere.id);
    const all = routine({ propertyId: kind.id });
    const otherColumn = routine({ propertyId: opinion.id, optionIds: ["b", "a"] });
    const before = [all, otherColumn].map(stored);
    const merge = async (propertyId: string, from: string[], into: string) =>
      expect((await c.post(`/api/databases/${db.id}/properties/${propertyId}/merge-options`, { from, into })).statusCode).toBe(200);
    await merge(kind.id, ["b"], "a");
    expect([both, personal, ofAnother].map((id) => outputOf(id).each)).toEqual([["c", "a"], ["a"], ["a", "d"]].map((optionIds) => ({ propertyId: kind.id, optionIds })));
    expect([all, otherColumn].map(stored)).toEqual(before);
    // The rest of the routine is as it was, and so is when it was last changed.
    expect(stored(both)).toMatchObject({ createdBy, updatedAt: new Date(1000), steps: [{ instructions: "Look." }, { title: "b" }] });

    const marked = [
      { liked: ["a", "b"], disliked: ["d"] },
      // A choice says one of the two: the target keeps to what it said.
      { liked: ["a"], disliked: ["b", "d"] },
      { liked: ["b"], disliked: ["a"] },
      { liked: ["c"], disliked: ["b"] },
    ].map((marks) => routine(undefined, marks));
    // Made of a liked and a disliked one, it says neither.
    const mixed = routine(undefined, { liked: ["b", "d"], disliked: ["c"] });
    await merge(opinion.id, ["b"], "a");
    const marksOf = (id: string) => outputOf(id).rate!.marks;
    const says = (liked: string[], disliked: string[]) => ({ propertyId: opinion.id, liked, disliked });
    expect(marked.map(marksOf)).toEqual([says(["a"], ["d"]), says(["a"], ["d"]), says([], ["a"]), says(["c"], ["a"])]);
    await merge(opinion.id, ["a", "c"], "d");
    expect(marksOf(mixed)).toEqual(says(["d"], []));
    const unmarked = routine(undefined, { liked: ["d"], disliked: ["e"] });
    expect((await c.patch(`/api/databases/${db.id}/properties/${opinion.id}`, { config: { options: ["d", "e", "f"].map((id) => ({ id, name: id, color: "red" })) } })).statusCode).toBe(200);
    await merge(opinion.id, ["d", "e"], "f");
    expect(marksOf(unmarked)).toEqual(says([], []));
  });

  it("moves what sets a routine off, and its conditions, to the target", async () => {
    const { app, c, database, property } = await setup();
    const db = await database("Synthetic tasks");
    const options = [["a", "Open"], ["b", "New"], ["c", "Done"]].map(([id, name]) => ({ id, name, color: "red" }));
    const [state, other] = [await property(db.id, "State", "select", { options }), await property(db.id, "Other", "multi_select", { options })];
    const createdBy = await c.id();
    const is = (propertyId: string, value: string) => ({ propertyId, operator: "is", value });
    const routine = (trigger: object, conditions: object[] | null = null) => {
      const id = randomUUID();
      app.db.insert(automations).values({ id, databaseId: db.id, name: "", trigger, steps: [{ type: "notify", to: [{ kind: "runner" }], title: "b" }], conditions, createdBy, updatedAt: new Date(1000) }).run();
      return id;
    };
    const stored = (id: string) => app.db.select().from(automations).all().find((a) => a.id === id)!;
    const becomes = (propertyId: string, to: string | null) => ({ type: "property_changed", propertyId, to });
    const only = (...children: object[]) => [{ type: "row", filter: { mode: "and", children } }];
    const byId = routine(becomes(state.id, "b"), only(is(state.id, "c"), { mode: "or", children: [is(state.id, "b"), is(other.id, "b")] }));
    // As a routine of version 6.1.0 or earlier holds it.
    const byName = routine(becomes(state.id, "new"));
    const others = [routine(becomes(state.id, "c")), routine(becomes(state.id, null)), routine(becomes(other.id, "b"), only(is(other.id, "b")))];
    const before = others.map(stored);
    expect((await c.post(`/api/databases/${db.id}/properties/${state.id}/merge-options`, { from: ["b"], into: "a" })).statusCode).toBe(200);
    expect(stored(byId)).toMatchObject({
      trigger: becomes(state.id, "a"),
      conditions: only(is(state.id, "c"), { mode: "or", children: [is(state.id, "a"), is(other.id, "b")] }),
      updatedAt: new Date(1000),
    });
    expect(stored(byName).trigger).toEqual(becomes(state.id, "a"));
    expect(others.map(stored)).toEqual(before);
  });

  it("moves a default that names a merged option to the target", async () => {
    const { c, database, property, read } = await setup();
    const db = await database("Synthetic defaults");
    const options = [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }, { id: "c", name: "Gamma", color: "green" }];
    const state = await property(db.id, "State", "select", { options, default: "b" });
    const tags = await property(db.id, "Tags", "multi_select", { options, default: ["a", "b", "c"] });
    const other = await property(db.id, "Other", "select", { options, default: "c" });
    const defaultOf = async (id: string) => ((await read(db.id)).properties.find((p) => p.id === id)!.config as Cell).default;
    for (const prop of [state, tags, other]) expect((await c.post(`/api/databases/${db.id}/properties/${prop.id}/merge-options`, { from: ["b"], into: "a" })).statusCode).toBe(200);
    expect(await defaultOf(state.id)).toBe("a");
    expect(await defaultOf(tags.id)).toEqual(["a", "c"]);
    expect(await defaultOf(other.id)).toBe("c");
    // A new row gets the target.
    const added = (await c.post(`/api/databases/${db.id}/rows`, { values: {} })).json().row;
    expect([added.values[state.id], added.values[tags.id]]).toEqual(["a", ["a", "c"]]);
  });

  it("moves the form questions asked on a merged option to the target", async () => {
    const { c, database, property } = await setup();
    const db = await database("Synthetic requests");
    const options = [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }, { id: "c", name: "Gamma", color: "green" }];
    const kind = await property(db.id, "Kind", "select", { options });
    const detail = await property(db.id, "Detail", "text");
    const other = await property(db.id, "Other", "text");
    const note = await property(db.id, "Note", "text");
    const put = await c.put(`/api/databases/${db.id}/form`, {
      config: {
        questions: [
          { propertyId: kind.id },
          { propertyId: detail.id, condition: { propertyId: kind.id, op: "is", value: "b" } },
          { propertyId: other.id, condition: { propertyId: kind.id, op: "is_not", value: "b" } },
          { propertyId: note.id, condition: { propertyId: kind.id, op: "is", value: "c" } },
        ],
      },
    });
    expect(put.statusCode, put.body).toBe(200);
    const merged = await c.post(`/api/databases/${db.id}/properties/${kind.id}/merge-options`, { from: ["Beta"], into: "Alpha" });
    expect(merged.statusCode, merged.body).toBe(200);
    expect(merged.json()).toMatchObject({ rows: 0, forms: 1 });
    const { form } = (await c.get(`/api/databases/${db.id}/form`)).json();
    expect(form.config.questions.map((q: { condition: { op: string; value: string } | null }) => q.condition && `${q.condition.op} ${q.condition.value}`)).toEqual([null, "is a", "is_not a", "is c"]);
  });

  it("takes options by id or by name, ignoring case and accents, and refuses unknown or ambiguous names", async () => {
    const { c, database, property, row, read } = await setup();
    const db = await database("Synthetic sizes");
    const options = [{ id: "s", name: "S", color: "red" }, { id: "small", name: "Small", color: "blue" }, { id: "xl", name: "Très grand", color: "green" }, { id: "xl2", name: "Extra", color: "gray" }, { id: "x3", name: "extra", color: "gray" }];
    const size = await property(db.id, "Size", "select", { options });
    await row(db.id, { Size: "s" });
    await row(db.id, { Size: "xl" });
    const merge = (from: string[], into: string) => c.post(`/api/databases/${db.id}/properties/${size.id}/merge-options`, { from, into });

    const unknown = await merge(["nope"], "Small");
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().message).toContain('"nope"');
    expect(unknown.json().message).toContain('"Small" (small)');
    const ambiguous = await merge(["EXTRA"], "Small");
    expect(ambiguous.statusCode).toBe(400);
    expect(ambiguous.json().message).toContain("xl2");

    const byName = await merge(["s"], "SMALL");
    expect(byName.statusCode, byName.body).toBe(200);
    expect(byName.json()).toMatchObject({ merged: ["s"], into: "small", rows: 1 });
    const mixed = await merge(["tres GRAND"], "small");
    expect(mixed.statusCode, mixed.body).toBe(200);
    const after = await read(db.id);
    expect(after.rows.map((r) => r.values[size.id])).toEqual(["small", "small"]);
    expect(after.properties.find((p) => p.id === size.id)!.config.options!.map((o) => o.id)).toEqual(["small", "xl2", "x3"]);
  });

  it("is refused by name too while a rollup reads the property and rows use a merged option", async () => {
    const { c, database, property, row } = await setup();
    const [tasks, projects] = [await database("Synthetic tasks"), await database("Synthetic projects")];
    const flag = await property(tasks.id, "Flag", "select", { options: [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }] });
    const link = await property(projects.id, "Tasks", "relation", { databaseId: tasks.id });
    await property(projects.id, "Flags", "rollup", { relationPropertyId: link.id, targetPropertyId: flag.id, rollupFunction: "unique_values" });
    await row(tasks.id, { Flag: "b" });
    const res = await c.post(`/api/databases/${tasks.id}/properties/${flag.id}/merge-options`, { from: ["Beta"], into: "Alpha" });
    expect(res.statusCode, res.body).toBe(409);
    expect(res.json().message).toContain("Flags");
    // A merge no row uses is not held back.
    expect((await c.post(`/api/databases/${tasks.id}/properties/${flag.id}/merge-options`, { from: ["Alpha"], into: "Beta" })).statusCode).toBe(200);
  });

  it("is refused while a formula reads the property and rows use a merged option", async () => {
    const { c, database, property, row } = await setup();
    const db = await database("Synthetic flags");
    const options = [{ id: "a", name: "Alpha", color: "red" }, { id: "b", name: "Beta", color: "blue" }];
    const flag = await property(db.id, "Flag", "select", { options });
    await property(db.id, "Label", "formula", { expression: 'prop("Flag")' });
    await row(db.id, { Flag: "b" });
    const res = await c.post(`/api/databases/${db.id}/properties/${flag.id}/merge-options`, { from: ["b"], into: "a" });
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toContain('formula "Label"');
  });
});

describe("renaming a column", () => {
  type Step = { type: string; values?: Cell; title?: string };
  const automationSteps = async (c: Awaited<ReturnType<typeof setup>>["c"], db: string) =>
    ((await c.get(`/api/databases/${db}/automations`)).json().automations as { name: string; steps: Step[] }[]).map((a) => a.steps);

  it("follows it in prop() and {{row.<name>}} of the steps of automations and button columns", async () => {
    const { app, c, database, property, read } = await setup();
    const db = await database("Synthetic bills");
    const amount = await property(db.id, "Amount", "number");
    const note = await property(db.id, "Note", "text");
    const text = '{{row.Amount}} / {{ ROW.amount }} / {{= prop("Amount") * 2}} / {{row.title}}';
    const made = await c.post(`/api/databases/${db.id}/automations`, { name: "Note", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note.id]: text } }] });
    expect(made.statusCode, made.body).toBe(200);
    const button = await property(db.id, "Copy", "button", { button: { label: "Copy", steps: [{ type: "update_row", values: { [note.id]: "{{row.Amount}}" } }] } });

    expect((await c.patch(`/api/databases/${db.id}/properties/${amount.id}`, { name: "Sum" })).statusCode).toBe(200);
    expect((await automationSteps(c, db.id))[0]![0]!.values![note.id]).toBe('{{row.Sum}} / {{row.Sum}} / {{= prop("Sum") * 2}} / {{row.title}}');
    const steps = (((await read(db.id)).properties.find((p) => p.id === button.id)!.config as Cell).button as { steps: Step[] }).steps;
    expect(steps[0]!.values![note.id]).toBe("{{row.Sum}}");

    // The automation still reads the column.
    const row = (await c.post(`/api/databases/${db.id}/rows`, { title: "Rent", values: { [amount.id]: 12 } })).json().row.id as string;
    await app.automations.idle();
    expect((await c.get(`/api/databases/${db.id}/rows/${row}`)).json().row.values[note.id]).toBe("12 / 12 / 24 / Rent");
  });

  it("names the column by id when {{row.<new name>}} would read something else, and leaves a name another column has", async () => {
    const { c, database, property } = await setup();
    const db = await database("Synthetic names");
    const amount = await property(db.id, "Amount", "number");
    const price = await property(db.id, "Price", "number");
    const link = await property(db.id, "URL", "url");
    const twin = await property(db.id, "Twin", "text");
    await property(db.id, "twin", "text");
    await property(db.id, "Total", "number");
    const note = await property(db.id, "Note", "text");
    const text = "{{row.Amount}} | {{row.Price}} | {{row.Twin}} | {{row.url}}";
    const made = await c.post(`/api/databases/${db.id}/automations`, { name: "Note", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note.id]: text } }] });
    expect(made.statusCode, made.body).toBe(200);
    const rename = async (id: string, name: string) => expect((await c.patch(`/api/databases/${db.id}/properties/${id}`, { name })).statusCode).toBe(200);
    await rename(amount.id, "total"); // another column's name
    await rename(price.id, "Url"); // the row's own link
    await rename(twin.id, "Single"); // {{row.Twin}} reads the other "twin" too
    await rename(link.id, "Site"); // {{row.url}} is the row's link, not this column
    expect((await automationSteps(c, db.id))[0]![0]!.values![note.id]).toBe(`{{row.${amount.id}}} | {{row.${price.id}}} | {{row.Twin}} | {{row.url}}`);
  });
});

describe("conversion at scale", () => {
  it("converts 10,000 rows in one transaction, in about the time it takes to write them", async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-test-"));
    const db = openDb(":memory:");
    const app = await buildApp({ db, config: loadConfig({ APP_SECRET: "test-secret-0123456789", APP_URL: "http://localhost:3000", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false" }) });
    const c = await setupAdmin(app);
    const ws = await c.personalWorkspace();
    const user = await c.id();
    const database = (await c.post("/api/databases", { workspaceId: ws, parentId: null, title: "Synthetic big" })).json().database;
    const prop = (await c.post(`/api/databases/${database.id}/properties`, { name: "Kind", type: "text", config: {} })).json().property;
    // Writing the rows is the yardstick: it slows down with the machine and with test files running alongside.
    const written = performance.now();
    db.transaction((tx) => {
      for (let i = 0; i < 10_000; i++) {
        tx.insert(pages).values({ id: randomUUID(), kind: "row", workspaceId: ws, parentId: database.id, title: `Row ${i}`, props: { [prop.id]: `kind ${i % 40}` }, position: i, createdBy: user }).run();
      }
    });
    const writing = performance.now() - written;
    const convert = async (type: string) => {
      const start = performance.now();
      const res = await c.post(`/api/databases/${database.id}/properties/${prop.id}/convert`, { type });
      const took = performance.now() - start;
      expect(res.statusCode, res.body).toBe(200);
      return { took, res };
    };
    // Three conversions of all 10,000 rows (to select, back to text, to select again); the fastest one counts.
    // Measured: a conversion takes about as long as writing the rows (1.3 s against 1.5 s in the CI image).
    const first = await convert("select");
    expect(first.res.json().resultingOptions).toBe(40);
    const back = await convert("text");
    const again = await convert("select");
    expect(again.res.json().resultingOptions).toBe(40);
    expect(Math.min(first.took, back.took, again.took)).toBeLessThan(Math.max(5000, 3 * writing));
  }, 90_000);
});
