import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import * as Y from "yjs";
import { contentRevision, placementTarget, checkNestedRetry } from "../src/dashboard-blocks.js";
import { widgetConfig, widgetCreate, widgetKinds, widgetUpdate, ROWS_COLUMNS_MAX } from "../src/dashboard-widget-contract.js";
import { fields } from "../src/routes/dashboard-widgets.js";
import { makeApp, setupAdmin } from "./helpers.js";

describe("dashboard widget contract", () => {
  it("lets a patch name exactly the fields the route writes and lists back", () => {
    const options = widgetUpdate.shape.config.options;
    expect(options.map((o) => o.shape.kind.value).sort()).toEqual([...widgetKinds].sort());
    for (const option of options) {
      expect(Object.keys(option.shape).filter((k) => k !== "kind").sort(), option.shape.kind.value).toEqual([...fields[option.shape.kind.value]].sort());
    }
  });
});

describe("dashboard content revision", () => {
  it("ignores only object key insertion order, including nested native attributes", () => {
    const first = { type: "doc", content: [{ type: "chart", attrs: { databaseId: "db", kind: "bar", future: { a: 1, b: 2 } } }, { type: "paragraph" }] };
    const reordered = { type: "doc", content: [{ type: "chart", attrs: { future: { b: 2, a: 1 }, kind: "bar", databaseId: "db" } }, { type: "paragraph" }] };
    expect(contentRevision(first)).toBe(contentRevision(reordered));
    expect(contentRevision({ ...first, content: [...first.content].reverse() })).not.toBe(contentRevision(first));
    expect(contentRevision({ type: "doc", content: [{ type: "chart", attrs: { databaseId: "db", kind: "line", future: { a: 1, b: 2 } } }, { type: "paragraph" }] })).not.toBe(contentRevision(first));
  });
});

describe("native nested dashboard placement", () => {
  const doc = { type: "doc", content: [
    { type: "columns", content: [
      { type: "column", attrs: { blockId: "left" }, content: [{ type: "paragraph", attrs: { blockId: "anchor" } }] },
      { type: "column", attrs: { blockId: "right" }, content: [{ type: "paragraph", attrs: { blockId: "other" } }] },
    ] },
    { type: "callout", content: [{ type: "columns", content: [{ type: "column", attrs: { blockId: "unsupported" }, content: [{ type: "paragraph" }] }] }] },
  ] };
  const expectedRevision = contentRevision(doc);
  it("uses physical direct-child positions, never arbitrary container paths", () => {
    expect(placementTarget(doc, { parentColumnId: "left", index: 1, expectedRevision })).toEqual({ parentPath: [0, 0], index: 1 });
    expect(placementTarget(doc, { parentColumnId: "right", beforeBlockId: "other", expectedRevision }, () => true)).toEqual({ parentPath: [0, 1], index: 0 });
    for (const placement of [
      { parentColumnId: "left", index: 0 },
      { parentColumnId: "left", index: 0, expectedRevision: "stale" },
      { parentColumnId: "left", index: 2, expectedRevision },
      { parentColumnId: "unsupported", index: 0, expectedRevision },
      { parentColumnId: "left", beforeBlockId: "other", expectedRevision },
      { parentColumnId: "left", beforeBlockId: "anchor", expectedRevision },
    ]) expect(() => placementTarget(doc, placement)).toThrow();
  });
  it("rejects duplicated physical IDs and nested retry relocation", () => {
    const duplicate = { ...doc, content: [...doc.content, { type: "paragraph", attrs: { blockId: "left" } }] };
    expect(() => placementTarget(duplicate, { parentColumnId: "left", index: 0, expectedRevision: contentRevision(duplicate) })).toThrow();
    expect(() => checkNestedRetry(doc, [0, 0, 0], { parentColumnId: "right", index: 0, expectedRevision })).toThrow();
    expect(() => checkNestedRetry(doc, [0, 0, 0], { parentColumnId: "left", index: 0, expectedRevision })).not.toThrow();
  });
});

describe("native CRDT relocation boundary", () => {
  const identity = (type: Y.XmlElement | Y.XmlText) => Y.createRelativePositionFromTypeIndex(type, 0).type;
  const element = (doc: Y.Doc) => doc.getXmlFragment("default").get(0) as Y.XmlElement;
  const text = (el: Y.XmlElement) => el.get(0) as Y.XmlText;
  const replica = (doc: Y.Doc) => {
    const next = new Y.Doc();
    Y.applyUpdate(next, Y.encodeStateAsUpdate(doc));
    return next;
  };
  const merge = (a: Y.Doc, b: Y.Doc) => {
    const au = Y.encodeStateAsUpdate(a), bu = Y.encodeStateAsUpdate(b);
    Y.applyUpdate(a, bu);
    Y.applyUpdate(b, au);
  };

  it("retaining a logical ID across delete/reinsert loses an independently edited old CRDT subtree", () => {
    const a = new Y.Doc();
    const original = new Y.XmlElement("paragraph");
    original.setAttribute("blockId", "synthetic-stable-id");
    original.insert(0, [new Y.XmlText("original")]);
    const root = a.getXmlFragment("default");
    root.insert(0, [original]);
    const b = replica(a);
    const oldId = identity(original), oldText = identity(text(original));
    expect(oldId).not.toBeNull();
    expect(identity(element(b))).toEqual(oldId);
    text(element(b)).insert(8, " delayed");
    element(b).setAttribute("color", "red");
    a.transact(() => {
      const copy = original.clone();
      root.delete(0, 1);
      root.insert(0, [copy]);
    });
    expect(element(a).getAttribute("blockId")).toBe("synthetic-stable-id");
    expect(identity(element(a))).not.toEqual(oldId);
    expect(identity(text(element(a)))).not.toEqual(oldText);
    merge(a, b);
    expect(element(a).toString()).toEqual(element(b).toString());
    expect(text(element(a)).toString()).toBe("original");
    expect(element(a).getAttribute("color")).toBeUndefined();
    const reopened = replica(a);
    expect(identity(element(reopened))).toEqual(identity(element(a)));
    expect(text(element(reopened)).toString()).toBe("original");
    a.destroy(); b.destroy(); reopened.destroy();
  });

  it("in-place native width conflicts converge while retaining delayed text and attribute edits", () => {
    const a = new Y.Doc();
    const column = new Y.XmlElement("column");
    column.setAttribute("blockId", "synthetic-column");
    column.setAttribute("width", "0.5");
    const paragraph = new Y.XmlElement("paragraph");
    paragraph.insert(0, [new Y.XmlText("seed")]);
    column.insert(0, [paragraph]);
    a.getXmlFragment("default").insert(0, [column]);
    const b = replica(a);
    const ids = [identity(column), identity(paragraph), identity(text(paragraph))];
    const other = element(b);
    column.setAttribute("width", "0.3");
    other.setAttribute("width", "0.7");
    other.setAttribute("color", "blue");
    text(other.get(0) as Y.XmlElement).insert(4, " delayed");
    merge(a, b);
    const reopened = replica(a);
    expect(["0.3", "0.7"]).toContain(element(a).getAttribute("width"));
    for (const doc of [a, b, reopened]) {
      const el = element(doc), child = el.get(0) as Y.XmlElement;
      expect([identity(el), identity(child), identity(text(child))]).toEqual(ids);
      expect(el.getAttribute("width")).toBe(element(a).getAttribute("width"));
      expect(el.getAttribute("color")).toBe("blue");
      expect(text(child).toString()).toBe("seed delayed");
    }
    a.destroy(); b.destroy(); reopened.destroy();
  });
});

describe("rows widget columns", () => {
  const rowsPatch = (config: object) => widgetUpdate.safeParse({ blockId: "b", expectedRevision: "r", config: { kind: "databaseRows", ...config } });

  it("lists at most three distinct extra columns and defaults to none", () => {
    expect(ROWS_COLUMNS_MAX).toBe(3);
    expect(widgetConfig.parse({ kind: "databaseRows", databaseId: "db" })).toMatchObject({ properties: [] });
    expect(widgetConfig.parse({ kind: "databaseRows", databaseId: "db", properties: ["a", "b", "c"] })).toMatchObject({ properties: ["a", "b", "c"] });
    for (const properties of [["a", "b", "c", "d"], ["a", "a"], [""], [1], "a"]) {
      expect(widgetConfig.safeParse({ kind: "databaseRows", databaseId: "db", properties }).success, JSON.stringify(properties)).toBe(false);
      expect(rowsPatch({ properties }).success, JSON.stringify(properties)).toBe(false);
    }
    const create = (properties: unknown) => widgetCreate.safeParse({ blockId: randomUUID(), expectedRevision: "r", config: { kind: "databaseRows", databaseId: "db", properties } });
    expect(create(["a"]).success).toBe(true);
    expect(create(["a", "b", "c", "d"]).success).toBe(false);
  });

  it("keeps the columns out of a patch that does not name them and refuses them on other kinds", () => {
    const patch = rowsPatch({ limit: 10 });
    expect(patch.success && "properties" in patch.data.config).toBe(false);
    expect(rowsPatch({ properties: [] }).success).toBe(true);
    expect(widgetUpdate.safeParse({ blockId: "b", expectedRevision: "r", config: { kind: "chart", properties: ["a"] } }).success).toBe(false);
  });
});

const apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const app of apps.splice(0)) {
    await app.close();
    if (app.db.$client.open) app.db.$client.close();
  }
});

describe("rows widget columns on the page routes", () => {
  async function fixture() {
    const app = await makeApp();
    apps.push(app);
    const admin = await setupAdmin(app);
    const space = await admin.personalWorkspace();
    const made = async (title: string) => (await admin.post("/api/databases", { workspaceId: space, title })).json().database;
    const source = await made("Synthetic source");
    const other = await made("Synthetic other");
    const prop = async (database: { id: string }, name: string, type: string) => {
      const res = await admin.post(`/api/databases/${database.id}/properties`, { name, type });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().property.id as string;
    };
    const ids = { title: source.properties.find((p: { type: string }) => p.type === "title").id as string, status: await prop(source, "Stage", "text"), due: await prop(source, "Due", "date"), score: await prop(source, "Score", "number"), extra: await prop(source, "Extra", "text"), button: await prop(source, "Go", "button"), foreign: await prop(other, "Elsewhere", "text") };
    const pageId = await admin.createPage(space, "Synthetic home");
    const endpoint = `/api/pages/${pageId}/dashboard-widgets`;
    const revision = async () => (await admin.get(endpoint)).json().revision as string;
    const create = async (config: object, blockId = randomUUID()) => ({ blockId, res: await admin.post(endpoint, { blockId, expectedRevision: await revision(), config: { kind: "databaseRows", databaseId: source.id, ...config } }) });
    const patch = async (blockId: string, config: object) => admin.patch(endpoint, { blockId, expectedRevision: await revision(), config: { kind: "databaseRows", ...config } });
    const listed = async () => (await admin.get(endpoint)).json().blocks as { blockId: string; valid: boolean; config: { properties?: string[]; limit?: number } | null }[];
    return { app, admin, source, other, ids, create, patch, listed };
  }

  it("stores up to three columns of the source database in order, lists them back and keeps them on another patch", async () => {
    const f = await fixture();
    const created = await f.create({ properties: [f.ids.score, f.ids.status, f.ids.due] });
    expect(created.res.statusCode, created.res.body).toBe(200);
    expect(created.res.json().config.properties).toEqual([f.ids.score, f.ids.status, f.ids.due]);
    expect((await f.listed())[0]).toMatchObject({ blockId: created.blockId, valid: true, config: { properties: [f.ids.score, f.ids.status, f.ids.due] } });
    const limited = await f.patch(created.blockId, { limit: 10 });
    expect(limited.statusCode, limited.body).toBe(200);
    expect(limited.json().config).toMatchObject({ limit: 10, properties: [f.ids.score, f.ids.status, f.ids.due] });
    const fewer = await f.patch(created.blockId, { properties: [f.ids.due] });
    expect(fewer.json().config).toMatchObject({ limit: 10, properties: [f.ids.due] });
    expect((await f.patch(created.blockId, { properties: [] })).json().config.properties).toEqual([]);
  });

  it("refuses a fourth column, a duplicate, the title, a button and the property of another database", async () => {
    const f = await fixture();
    const four = await f.create({ properties: [f.ids.score, f.ids.status, f.ids.due, f.ids.extra] });
    expect(four.res.statusCode).toBe(400);
    for (const bad of [[f.ids.score, f.ids.score], [f.ids.title], [f.ids.button], [f.ids.foreign], ["missing"]]) {
      expect((await f.create({ properties: bad })).res.statusCode, JSON.stringify(bad)).toBe(400);
    }
    const ok = await f.create({ properties: [f.ids.score] });
    expect(ok.res.statusCode, ok.res.body).toBe(200);
    for (const bad of [[f.ids.foreign], [f.ids.score, f.ids.status, f.ids.due, f.ids.extra], [f.ids.title]]) {
      expect((await f.patch(ok.blockId, { properties: bad })).statusCode, JSON.stringify(bad)).toBe(400);
    }
    expect((await f.listed())[0]!.config!.properties).toEqual([f.ids.score]);
  });

  it("starts without columns when the widget is pointed at another database, unless it names new ones", async () => {
    const f = await fixture();
    const created = await f.create({ properties: [f.ids.score] });
    const moved = await f.patch(created.blockId, { databaseId: f.other.id });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(moved.json().config).toMatchObject({ databaseId: f.other.id, properties: [] });
    const named = await f.patch(created.blockId, { databaseId: f.source.id, properties: [f.ids.due] });
    expect(named.statusCode, named.body).toBe(200);
    expect(named.json().config).toMatchObject({ databaseId: f.source.id, properties: [f.ids.due] });
  });

  it("shows a widget that names no columns as one without columns", async () => {
    const f = await fixture();
    const created = await f.create({});
    expect(created.res.json().config.properties).toEqual([]);
    expect((await f.listed())[0]).toMatchObject({ valid: true, config: { limit: 5, properties: [] } });
  });
});
