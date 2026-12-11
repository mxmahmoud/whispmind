import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { contentRevision, placementTarget, checkNestedRetry } from "../src/dashboard-blocks.js";
import { widgetKinds, widgetUpdate } from "../src/dashboard-widget-contract.js";
import { fields } from "../src/routes/dashboard-widgets.js";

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
