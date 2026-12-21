import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { HttpError } from "../src/http.js";
import { RECORD_MAX_BYTES, RECORD_TITLE_MAX, RECORDS_MAX, RECORDS_MAX_BYTES, type ServerPluginApi } from "../src/plugins.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Each test plugin hands the object it receives to the test, which then calls `records` and `pages` directly.
const SERVER = `export function activate(w) { (globalThis.__wmRecordsTest ??= {})[w.id] = w; }`;
const handed = () => (globalThis as { __wmRecordsTest?: Record<string, ServerPluginApi> }).__wmRecordsTest!;

let app: FastifyInstance;
let dataDir = "";
let boris: Client;
let alice: Client;
let borisId = "";
let aliceId = "";

function writePlugin(id: string, name: string) {
  const dir = path.join(dataDir, "plugins", id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id, name, version: "1.0.0", server: "server.js" }));
  fs.writeFileSync(path.join(dir, "server.js"), SERVER);
}

async function enable(id: string) {
  const res = await boris.patch(`/api/admin/plugins/${id}`, { enabled: true });
  expect(res.statusCode, res.body).toBe(200);
}

/** The records of a test plugin, as it is running now. */
const records = (id: string) => handed()[id]!.records;

/** What a call throws. */
function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error("nothing was thrown");
}

const rowsOf = (userId: string) => (app.db.$client.prepare("SELECT count(*) AS n FROM plugin_records WHERE user_id = ?").get(userId) as { n: number }).n;

beforeEach(async () => {
  delete (globalThis as { __wmRecordsTest?: unknown }).__wmRecordsTest;
  app = await makeApp((d) => {
    dataDir = d;
    writePlugin("alpha", "Alpha");
    writePlugin("beta", "Beta");
  });
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  borisId = await boris.id();
  aliceId = await alice.id();
  await enable("alpha");
  await enable("beta");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

describe("records a plugin keeps for each user", () => {
  it("keeps any JSON value, and replaces a record in place", async () => {
    const r = records("alpha");
    const kept = r.put(aliceId, "chat", "c1", { text: "é", n: [1, 2] }, { title: "Holidays" });
    expect(kept).toMatchObject({ kind: "chat", id: "c1", parent: null, title: "Holidays", data: { text: "é", n: [1, 2] } });
    // Bytes of the JSON as stored: "é" takes two.
    expect(kept.size).toBe(Buffer.byteLength(JSON.stringify({ text: "é", n: [1, 2] })));
    expect(kept.createdAt).toBe(kept.updatedAt);
    expect(r.get(aliceId, "chat", "c1")).toEqual(kept);
    expect(r.get(aliceId, "chat", "nope")).toBeNull();
    expect(r.get(aliceId, "msg", "c1")).toBeNull();

    // Any JSON value: text, numbers, null, lists.
    expect(r.put(aliceId, "value", "a", "text").data).toBe("text");
    expect(r.put(aliceId, "value", "b", null).data).toBeNull();
    expect(r.put(aliceId, "value", "c", 0).data).toBe(0);

    await new Promise((resolve) => setTimeout(resolve, 5));
    // Replaced: the title left out stays, the date it was made too.
    const again = r.put(aliceId, "chat", "c1", { text: "changed" });
    expect(again).toMatchObject({ title: "Holidays", parent: null, data: { text: "changed" }, createdAt: kept.createdAt });
    expect(again.updatedAt).toBeGreaterThan(kept.updatedAt);
    expect(r.count(aliceId, "chat")).toBe(1);

    // A parent given moves it; null takes it out; a new title replaces the old one.
    expect(r.put(aliceId, "chat", "c1", 1, { parent: "folder" })).toMatchObject({ parent: "folder", title: "Holidays" });
    expect(r.put(aliceId, "chat", "c1", 1, { parent: null, title: "" })).toMatchObject({ parent: null, title: "" });

    // A long title is cut, never in the middle of a character written with two code units.
    const long = "a".repeat(RECORD_TITLE_MAX - 1) + "😀" + "b";
    expect(r.put(aliceId, "chat", "c2", 1, { title: long }).title).toBe("a".repeat(RECORD_TITLE_MAX - 1));
    expect(r.put(aliceId, "chat", "c3", 1, { title: "x".repeat(500) }).title).toHaveLength(RECORD_TITLE_MAX);

    expect(r.delete(aliceId, "chat", "c1")).toBe(true);
    expect(r.delete(aliceId, "chat", "c1")).toBe(false);
    expect(r.get(aliceId, "chat", "c1")).toBeNull();
  });

  it("keeps users and plugins apart", () => {
    const alpha = records("alpha");
    const beta = records("beta");
    alpha.put(aliceId, "chat", "same", "alice's, alpha");
    alpha.put(borisId, "chat", "same", "boris's, alpha");
    beta.put(aliceId, "chat", "same", "alice's, beta");

    expect(alpha.get(aliceId, "chat", "same")!.data).toBe("alice's, alpha");
    expect(alpha.get(borisId, "chat", "same")!.data).toBe("boris's, alpha");
    expect(beta.get(aliceId, "chat", "same")!.data).toBe("alice's, beta");
    expect(beta.get(borisId, "chat", "same")).toBeNull();
    expect(alpha.list(aliceId, "chat").map((x) => x.data)).toEqual(["alice's, alpha"]);
    expect(beta.list(borisId, "chat")).toEqual([]);
    expect(alpha.users().sort()).toEqual([aliceId, borisId].sort());
    expect(beta.users()).toEqual([aliceId]);

    const size = Buffer.byteLength(JSON.stringify("alice's, alpha"));
    expect(alpha.usage(aliceId)).toEqual({
      records: 1,
      bytes: size,
      maxRecords: RECORDS_MAX,
      maxBytes: RECORDS_MAX_BYTES,
      maxRecordBytes: RECORD_MAX_BYTES,
    });

    // Deleting touches only the plugin's own records of that user.
    expect(beta.delete(aliceId, "chat", "same")).toBe(true);
    expect(alpha.get(aliceId, "chat", "same")).not.toBeNull();
    expect(alpha.clear(borisId)).toBe(1);
    expect(alpha.get(aliceId, "chat", "same")).not.toBeNull();
    expect(alpha.users()).toEqual([aliceId]);
    expect(beta.usage(aliceId)).toMatchObject({ records: 0, bytes: 0 });
  });

  it("lists records by parent, newest first, and reads on from a record", () => {
    const r = records("alpha");
    let at = 1_800_000_000_000;
    const now = vi.spyOn(Date, "now").mockImplementation(() => at);
    r.put(aliceId, "chat", "c1", { n: 1 }, { title: "First" });
    at += 10;
    r.put(aliceId, "chat", "c2", { n: 2 }, { title: "Second" });
    // Messages written in the same millisecond keep the order they were written in.
    at += 10;
    for (const id of ["m1", "m2", "m3", "m4", "m5"]) r.put(aliceId, "msg", id, { id }, { parent: "c1" });
    r.put(aliceId, "msg", "x1", { id: "x1" }, { parent: "c2" });
    r.put(aliceId, "msg", "loose", { id: "loose" });
    // Replacing one keeps its place.
    r.put(aliceId, "msg", "m2", { id: "m2", edited: true });
    now.mockRestore();

    const ids = (list: { id: string }[]) => list.map((x) => x.id);
    expect(ids(r.list(aliceId, "chat"))).toEqual(["c2", "c1"]);
    expect(ids(r.list(aliceId, "msg", { parent: "c1" }))).toEqual(["m5", "m4", "m3", "m2", "m1"]);
    expect(ids(r.list(aliceId, "msg", { parent: "c2" }))).toEqual(["x1"]);
    expect(ids(r.list(aliceId, "msg", { parent: null }))).toEqual(["loose"]);
    expect(ids(r.list(aliceId, "msg"))).toEqual(["loose", "x1", "m5", "m4", "m3", "m2", "m1"]);

    // A page of two, then on from the last one read.
    const first = r.list(aliceId, "msg", { parent: "c1", limit: 2 });
    expect(ids(first)).toEqual(["m5", "m4"]);
    const next = r.list(aliceId, "msg", { parent: "c1", limit: 2, before: first[1]!.id });
    expect(ids(next)).toEqual(["m3", "m2"]);
    expect(ids(r.list(aliceId, "msg", { parent: "c1", limit: 2, before: "m2" }))).toEqual(["m1"]);
    expect(r.list(aliceId, "msg", { parent: "c1", before: "m1" })).toEqual([]);
    expect(r.list(aliceId, "msg", { parent: "c1", before: "gone" })).toEqual([]);
    // At least one, at most RECORDS_LIST_MAX.
    expect(r.list(aliceId, "msg", { parent: "c1", limit: 0 })).toHaveLength(1);
    expect(r.list(aliceId, "msg", { parent: "c1", limit: Infinity })).toHaveLength(5);

    expect(r.count(aliceId, "msg")).toBe(7);
    expect(r.count(aliceId, "msg", { parent: "c1" })).toBe(5);
    expect(r.count(aliceId, "msg", { parent: null })).toBe(1);

    // Deleting a chat and its messages leaves the others.
    expect(r.delete(aliceId, "chat", "c1")).toBe(true);
    expect(r.deleteWhere(aliceId, "msg", { parent: "c1" })).toBe(5);
    expect(ids(r.list(aliceId, "msg"))).toEqual(["loose", "x1"]);
    expect(r.deleteWhere(aliceId, "msg", { parent: null })).toBe(1);
    expect(ids(r.list(aliceId, "msg"))).toEqual(["x1"]);

    // Everything of a kind, then everything.
    r.put(aliceId, "other", "o1", 1);
    expect(r.clear(aliceId, "msg")).toBe(1);
    expect(r.count(aliceId, "chat")).toBe(1);
    expect(r.clear(aliceId)).toBe(2);
    expect(r.usage(aliceId)).toMatchObject({ records: 0, bytes: 0 });
  });

  it("refuses a record that is too large, and keeps nothing then", () => {
    const r = records("alpha");
    // The JSON of a text is the text and its two quotes.
    const exact = "x".repeat(RECORD_MAX_BYTES - 2);
    expect(r.put(aliceId, "big", "fits", exact).size).toBe(RECORD_MAX_BYTES);

    const e = thrown(() => r.put(aliceId, "big", "over", exact + "x"));
    expect(e).toBeInstanceOf(HttpError);
    expect(e).toMatchObject({ statusCode: 413, code: "record_too_large" });
    expect((e as Error).message).toContain("Alpha");
    expect(r.get(aliceId, "big", "over")).toBeNull();
    // Replacing a record with one too large keeps the old one.
    expect(thrown(() => r.put(aliceId, "big", "fits", exact + "x"))).toMatchObject({ code: "record_too_large" });
    expect(r.get(aliceId, "big", "fits")!.size).toBe(RECORD_MAX_BYTES);
  });

  it("keeps at most RECORDS_MAX_BYTES per user and plugin", () => {
    const alpha = records("alpha");
    const big = "x".repeat(RECORD_MAX_BYTES - 2);
    const count = RECORDS_MAX_BYTES / RECORD_MAX_BYTES;
    for (let i = 0; i < count; i++) alpha.put(aliceId, "big", `b${i}`, big);
    expect(alpha.usage(aliceId)).toMatchObject({ records: count, bytes: RECORDS_MAX_BYTES });

    const e = thrown(() => alpha.put(aliceId, "small", "s", "a"));
    expect(e).toBeInstanceOf(HttpError);
    expect(e).toMatchObject({ statusCode: 409, code: "plugin_storage_full", details: { limit: "bytes" } });
    expect((e as Error).message).toContain("Alpha");
    expect(alpha.get(aliceId, "small", "s")).toBeNull();

    // A record that doesn't grow is kept: it frees room.
    expect(alpha.put(aliceId, "big", "b0", "short").data).toBe("short");
    expect(alpha.put(aliceId, "small", "s", "a").data).toBe("a");
    // One that grows past the limit is refused, and stays as it was.
    expect(thrown(() => alpha.put(aliceId, "big", "b0", big))).toMatchObject({ code: "plugin_storage_full" });
    expect(alpha.get(aliceId, "big", "b0")!.data).toBe("short");

    // Other users and other plugins have their own room.
    expect(alpha.put(borisId, "big", "b0", big).size).toBe(RECORD_MAX_BYTES);
    expect(records("beta").put(aliceId, "big", "b0", big).size).toBe(RECORD_MAX_BYTES);

    // Deleting makes room again.
    alpha.deleteWhere(aliceId, "big", { parent: null });
    expect(alpha.put(aliceId, "big", "b0", big).size).toBe(RECORD_MAX_BYTES);
  });

  it("keeps at most RECORDS_MAX records per user and plugin", () => {
    const alpha = records("alpha");
    // All but one, written straight into the table.
    app.db.$client
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
         INSERT INTO plugin_records (plugin_id, user_id, kind, id, data, size, created_at, updated_at)
         SELECT 'alpha', ?, 'bulk', 'r' || i, '1', 1, 1, 1 FROM n`,
      )
      .run(RECORDS_MAX - 1, aliceId);
    expect(alpha.usage(aliceId).records).toBe(RECORDS_MAX - 1);

    alpha.put(aliceId, "chat", "last", 1);
    const e = thrown(() => alpha.put(aliceId, "chat", "one-more", 1));
    expect(e).toMatchObject({ statusCode: 409, code: "plugin_storage_full", details: { limit: "records" } });
    expect(alpha.get(aliceId, "chat", "one-more")).toBeNull();
    // Replacing one is still possible.
    expect(alpha.put(aliceId, "bulk", "r1", { replaced: true }).data).toEqual({ replaced: true });
    // So is anything for someone else, or for another plugin.
    expect(alpha.put(borisId, "chat", "one-more", 1).id).toBe("one-more");
    expect(records("beta").put(aliceId, "chat", "one-more", 1).id).toBe("one-more");

    expect(alpha.clear(aliceId, "bulk")).toBe(RECORDS_MAX - 1);
    expect(alpha.put(aliceId, "chat", "one-more", 1).id).toBe("one-more");
  });

  it("deletes the records with the account, and keeps them when the plugin is uninstalled", async () => {
    const alpha = records("alpha");
    alpha.put(aliceId, "chat", "c1", "alice");
    alpha.put(borisId, "chat", "c1", "boris");
    records("beta").put(aliceId, "chat", "c1", "alice");

    // Uninstalled: the plugin is gone, its records stay, as its settings do.
    expect((await boris.delete("/api/admin/plugins/alpha")).statusCode).toBe(200);
    expect(rowsOf(aliceId)).toBe(2);
    expect(rowsOf(borisId)).toBe(1);
    // Installed again: it finds them.
    writePlugin("alpha", "Alpha");
    expect((await boris.post("/api/admin/plugins/rescan")).statusCode).toBe(200);
    await enable("alpha");
    expect(records("alpha").get(aliceId, "chat", "c1")!.data).toBe("alice");

    const res = await alice.request("DELETE", "/api/auth/me", { password: "alice-password" });
    expect(res.statusCode, res.body).toBe(200);
    expect(rowsOf(aliceId)).toBe(0);
    expect(records("alpha").get(borisId, "chat", "c1")!.data).toBe("boris");
    // Records can't be kept for someone who isn't there.
    expect(() => records("alpha").put(aliceId, "chat", "c2", 1)).toThrow("unknown user");
  });

  it("refuses wrong arguments", () => {
    const r = records("alpha");
    for (const kind of ["", "a b", "-a", "é", "k".repeat(65), 3]) expect(() => r.put(aliceId, kind as string, "id", 1)).toThrow(TypeError);
    expect(r.put(aliceId, "a.b:c-d_e", "id", 1).kind).toBe("a.b:c-d_e");
    expect(r.put(aliceId, "k".repeat(64), "id", 1).kind).toHaveLength(64);
    for (const id of ["", "a\nb", "a\u0000", "i".repeat(201), null]) expect(() => r.put(aliceId, "chat", id as string, 1)).toThrow(TypeError);
    expect(r.put(aliceId, "chat", "custom:é ü/ x", 1).id).toBe("custom:é ü/ x");
    expect(() => r.put(aliceId, "chat", "id", 1, { parent: "" })).toThrow(TypeError);
    expect(() => r.put(aliceId, "chat", "id", 1, { title: 3 as unknown as string })).toThrow(TypeError);
    // Not JSON.
    expect(() => r.put(aliceId, "chat", "id", undefined)).toThrow(TypeError);
    expect(() => r.put(aliceId, "chat", "id", () => 1)).toThrow(TypeError);
    expect(() => r.put("", "chat", "id", 1)).toThrow(TypeError);
    expect(() => r.put("nobody", "chat", "id", 1)).toThrow("unknown user");
    expect(() => r.deleteWhere(aliceId, "chat", {} as { parent: null })).toThrow(TypeError);
    expect(() => r.list(aliceId, "chat", { before: "" })).toThrow(TypeError);
    expect(() => r.clear(aliceId, "a b")).toThrow(TypeError);
  });
});

describe("whether a page is still there", () => {
  it("is true in the trash, false once deleted for good", async () => {
    const pages = handed().alpha!.pages;
    const ws = await alice.personalWorkspace();
    const id = await alice.createPage(ws, "Plans");
    // Whoever may read it: Boris can't, the page is there all the same.
    expect(pages.role(borisId, id)).toBeNull();
    expect(pages.exists(id)).toBe(true);

    expect((await alice.delete(`/api/pages/${id}`)).statusCode).toBe(200);
    expect(pages.exists(id)).toBe(true);
    expect(pages.readable(aliceId, [id])).toEqual([]);

    expect((await alice.delete(`/api/pages/${id}/permanent`)).statusCode).toBe(200);
    expect(pages.exists(id)).toBe(false);
    expect(pages.exists("no-such-page")).toBe(false);
    expect(pages.exists(42 as unknown as string)).toBe(false);
  });
});
