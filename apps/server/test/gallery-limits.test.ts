import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { attachments, pages } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// The limits of a server with 512 MB, however much memory the one that runs the tests has.
vi.mock("../src/input-size.js", async (original) => ({ ...(await original<typeof import("../src/input-size.js")>()), MEMORY_ROOM: 1 }));

let app: FastifyInstance;
let ada: Client;
let ws: string;

beforeAll(async () => {
  app = await makeApp();
  ada = await setupAdmin(app);
  ws = await ada.personalWorkspace();
});
afterAll(async () => {
  await app.close();
});

/** Imports a template of one page: with this JSON as its blocks, and with these files. */
async function importTemplate(blocks: string, files: { filename: string; data: string }[] = []) {
  const root = randomUUID();
  const file = {
    format: "whispmind-template",
    version: 1,
    name: "Large",
    root,
    pages: [{ id: root, parentId: null, kind: "page", title: "Large", content: { type: "doc", content: "BLOCKS" } }],
    files: files.map((f) => ({ ...f, id: randomUUID(), pageId: root, mimeType: "image/png" })),
  };
  const form = new FormData();
  form.append("workspaceId", ws);
  form.append("file", new Blob([JSON.stringify(file).replace('"BLOCKS"', () => blocks)]), "large.whispmind-template.json");
  const body = new Response(form);
  return ada.request("POST", "/api/gallery/import", Buffer.from(await body.arrayBuffer()), { "content-type": body.headers.get("content-type")! });
}

/** So many images, with so many attributes each. */
const images = (count: number, attrs: number) => {
  const image = JSON.stringify({ type: "image", attrs: Object.fromEntries(Array.from({ length: attrs }, (_, i) => [`a${i}`, i])) });
  return `[${Array.from({ length: count }, () => image).join()}]`;
};
const text = (length: number) => JSON.stringify([{ type: "paragraph", content: [{ type: "text", text: "a".repeat(length) }] }]);

it("refuses a template whose blocks have more attributes than a small server can hold", async () => {
  for (const blocks of [images(100_000, 4), images(30_000, 20)]) {
    const res = await importTemplate(blocks);
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({ error: "template_too_many_blocks", details: { maxBlocks: 120_000 } });
  }
  expect(app.db.select().from(pages).all().some((p) => p.title === "Large")).toBe(false);
  // As many images, with an address and a description, as an import puts in a page.
  expect((await importTemplate(images(99_999, 2))).statusCode).toBe(200);
}, 60_000);

it("refuses a template with more text than a small server can hold, but doesn't count the files attached to it", async () => {
  const long = await importTemplate(text(7_500_000));
  expect(long.statusCode).toBe(413);
  expect(long.json().error).toBe("template_too_many_blocks");
  expect((await importTemplate(text(1_000_000), [{ filename: "a.png", data: Buffer.alloc(9_000_000, 1).toString("base64") }])).statusCode).toBe(200);
  expect(app.db.select().from(attachments).all().map((a) => a.size)).toEqual([9_000_000]);
}, 60_000);
