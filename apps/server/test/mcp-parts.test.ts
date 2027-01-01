import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { pages } from "../src/db/schema.js";
import { PAGES_AT_ONCE, partOf, READ_AT_ONCE, treeBelow } from "../src/mcp-parts.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// Long pages and large spaces, in parts: nothing is lost on the way, and nobody takes a part for the whole.

let app: FastifyInstance;
let boris: Client;
let personal: string;
let hotel: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  hotel = (await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

async function agent(workspaceIds = [personal, hotel], readOnly = false) {
  const { token } = (await boris.post("/api/tokens", { name: "Agent", workspaceIds, readOnly, expiresInDays: null })).json();
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  const say = async (name: string, args: object = {}) => {
    const { isError, content } = (await client.callTool({ name, arguments: args as Record<string, unknown> })) as { isError?: boolean; content: { text: string }[] };
    if (isError) throw new Error(content[0]!.text);
    return content[0]!.text;
  };
  return {
    say,
    does: async (name: string, args: object = {}) => JSON.parse(await say(name, args)),
    /** What read_page and read_page_version say of a page, and the page itself. */
    read: async (args: object, name = "read_page") => {
      const said = await say(name, args);
      const at = said.indexOf("\n\n");
      return { head: JSON.parse(said.slice(0, at)), text: said.slice(at + 2) };
    },
    refused: (name: string, args: object) => say(name, args).then(() => "not refused", (err: Error) => err.message),
  };
}

const rooms = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `Room ${from + i} has a view of the sea and two beds.`).join("\n\n");
/** A page of rather more than is given at once, with a heading twice, and one that is only code. */
const handbook = () => `Welcome.\n\n# House rules\n\nClosed at ten.\n\n## Pool\n\nTwo lanes.\n\n\`\`\`bash\n# Rooms\n\n## Pool\n\`\`\`\n\n# Rooms\n\n${rooms(0, 1200)}\n\n## Pool\n\nFor guests.\n\n# Rooms of the annex\n\n${rooms(1200, 2600)}\n\nThe end.`;

describe("a long page", () => {
  it("comes in parts that make the whole again", async () => {
    const { does, read, refused } = await agent();
    const { id: pageId } = await does("create_page", { spaceId: hotel, title: "Handbook", markdown: handbook() });
    const whole = await read({ pageId, maxChars: READ_AT_ONCE.most });
    expect(whole.text.length).toBeGreaterThan(READ_AT_ONCE.usual);
    expect(whole.head).toMatchObject({ contentRevision: expect.stringMatching(/^[0-9a-f]{64}$/), offset: 0, nextOffset: null, totalChars: whole.text.length });
    expect(whole.head).not.toHaveProperty("part");

    const first = await read({ pageId });
    expect(first.text.length).toBeLessThanOrEqual(READ_AT_ONCE.usual);
    expect(first.head).toMatchObject({ offset: 0, nextOffset: first.text.length, totalChars: whole.text.length, part: expect.stringMatching(/^Only a part of the page, characters 0 to \d+ of \d+\. To change the page use replace_page_section/) });
    expect(first.head).not.toHaveProperty("contentRevision");
    expect(first.head.headings.map((h: { text: string }) => h.text)).toEqual(["House rules", "Pool", "Rooms", "Pool", "Rooms of the annex"]);

    let text = first.text;
    for (let next = first.head.nextOffset; next; ) {
      const more = await read({ pageId, offset: next, maxChars: 30_000 });
      expect(more.head.offset).toBe(text.length);
      for (const key of ["contentRevision", "headings", "sectionRevision", "attachments"]) expect(more.head).not.toHaveProperty(key);
      // Each begins with a line.
      expect(more.text).toMatch(/^\n*(Room|#|The end)/);
      text += more.text;
      next = more.head.nextOffset;
    }
    expect(text).toBe(whole.text);
    expect(await refused("read_page", { pageId, offset: 10_000_000 })).toContain(`the Markdown has ${whole.text.length} characters`);
    // A connection that only reads isn't told how to write.
    expect((await (await agent([hotel], true)).read({ pageId })).head.part).toMatch(/^Only a part of the page, characters 0 to \d+ of \d+\.$/);
  });

  it("says its headings, and where they stand", async () => {
    const { does, read } = await agent();
    const { id: pageId } = await does("create_page", { spaceId: hotel, title: "Handbook", markdown: handbook() });
    const { text } = await read({ pageId, maxChars: READ_AT_ONCE.most });
    const { head, text: nothing } = await read({ pageId, outline: true });
    expect(nothing).toBe("");
    expect(head).toMatchObject({ title: "Handbook", part: expect.stringContaining("Only the headings"), totalChars: text.length });
    expect(head).not.toHaveProperty("contentRevision");
    expect(head.headings.map(({ level, text }: { level: number; text: string }) => `${level} ${text}`)).toEqual(["1 House rules", "2 Pool", "1 Rooms", "2 Pool", "1 Rooms of the annex"]);
    for (const { level, text: words, offset } of head.headings) expect(text.slice(offset).startsWith(`${"#".repeat(level)} ${words}\n`), words).toBe(true);
    // Not the one within the code.
    expect(text.slice(0, head.headings[2].offset).trimEnd().endsWith("```")).toBe(true);
    expect((await read({ pageId, offset: head.headings[3].offset, maxChars: 40 })).text).toMatch(/^## Pool\n\nFor guests\./);
  });

  it("can be read and changed by one of its headings", async () => {
    const { does, read, refused } = await agent();
    const { id: pageId } = await does("create_page", { spaceId: hotel, title: "Rules", markdown: "# Pool\n\nTwo lanes.\n\n## Hours\n\nUntil ten.\n\n# Kitchen\n\nOpen." });
    const pool = await read({ pageId, heading: "Pool" });
    expect(pool.text).toBe("Two lanes.\n\n## Hours\n\nUntil ten.");
    expect(pool.head).toMatchObject({ heading: "Pool", part: expect.stringMatching(/^Only what stands under this heading\. .*replace_page_section/), sectionRevision: expect.stringMatching(/^[0-9a-f]{64}$/) });
    for (const key of ["contentRevision", "offset", "totalChars"]) expect(pool.head).not.toHaveProperty(key);
    // As the whole page, it isn't taken.
    expect(await refused("replace_page_content", { pageId, markdown: pool.text, expectedRevision: pool.head.sectionRevision })).toContain("changed");
    // What changed elsewhere is no reason against it, what changed here is.
    await does("replace_page_section", { pageId, heading: "Kitchen", markdown: "Closed." });
    await does("replace_page_section", { pageId, heading: "Pool", markdown: "Three lanes.\n\n## Hours\n\nUntil ten.", expectedRevision: pool.head.sectionRevision });
    expect(await refused("replace_page_section", { pageId, heading: "Pool", markdown: "x", expectedRevision: pool.head.sectionRevision })).toContain("Page content changed");
    expect((await read({ pageId })).text).toBe("# Pool\n\nThree lanes.\n\n## Hours\n\nUntil ten.\n\n# Kitchen\n\nClosed.");
    // Of a part of it, there is none.
    const cut = await read({ pageId, heading: "Pool", maxChars: 14 });
    expect(cut.head).toMatchObject({ offset: 0, nextOffset: 14, totalChars: 34 });
    expect(cut.head).not.toHaveProperty("sectionRevision");

    const json = await read({ pageId, heading: "Hours", format: "json" });
    expect(JSON.parse(json.text)).toMatchObject({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Until ten." }] }] });
    expect(await refused("read_page", { pageId, format: "json", maxChars: 10 })).toContain("characters of Markdown");
    expect(await refused("read_page", { pageId, heading: "Sauna" })).toBe('No top-level heading has this exact text. The headings are ["Pool","Hours","Kitchen"].');
    expect(await refused("replace_page_section", { pageId, heading: "Sauna", markdown: "x" })).toContain('The headings are ["Pool"');
  });

  it("has a heading with a date by the words of that date, or as it was read", async () => {
    const { does, read, refused } = await agent();
    const { id: pageId } = await does("create_page", { spaceId: hotel, title: "Log", markdown: "# Week of [Mon](date:2027-01-04)\n\nFull.\n\n# Week of [Mon](date:2027-01-11)\n\nEmpty.\n\n# [Fri 8 Jan](date:2027-01-08T09:00)\n\nThe lift.\n\n# Staff [Fri](date:2027-01-08)\n\nTwo." });
    const { head } = await read({ pageId, outline: true });
    expect(head.headings.map((h: { text: string }) => h.text)).toEqual(["Week of 2027-01-04", "Week of 2027-01-11", "2027-01-08 09:00", "Staff 2027-01-08"]);
    for (const { text } of head.headings) expect((await read({ pageId, heading: text })).text, text).toMatch(/^\w+( \w+)?\.$/);
    await does("replace_page_section", { pageId, heading: "Week of [2027-01-11](date:2027-01-11)", markdown: "Half full." });
    // As it was named before, without the date.
    await does("replace_page_section", { pageId, heading: "Staff", markdown: "Three." });
    expect((await read({ pageId })).text).toBe("# Week of [2027-01-04](date:2027-01-04)\n\nFull.\n\n# Week of [2027-01-11](date:2027-01-11)\n\nHalf full.\n\n# [2027-01-08 09:00](date:2027-01-08T09:00)\n\nThe lift.\n\n# Staff [2027-01-08](date:2027-01-08)\n\nThree.");
    expect(await refused("replace_page_section", { pageId, heading: "Week of", markdown: "x" })).toContain("Several top-level headings");
  });

  it("tells no more of its headings than there is room for, however long they are", async () => {
    const { read, refused } = await agent();
    const heading = (words: string) => ({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: words }] });
    const create = async (content: object[]) => (await boris.post("/api/pages", { workspaceId: hotel, parentId: null, title: "Headings", content: { type: "doc", content } })).json().page.id as string;
    const long = await create(Array.from({ length: 12 }, (_, i) => heading(`${i} ${"long ".repeat(10_000)}`)));
    const { head } = await read({ pageId: long });
    expect(JSON.stringify(head).length).toBeLessThan(25_000);
    expect(head.headings[11].text).toMatch(/^11 long/);
    expect(JSON.stringify((await read({ pageId: long, outline: true })).head).length).toBeLessThan(25_000);
    for (const [name, more] of [["read_page", {}], ["replace_page_section", { markdown: "x" }]] as const) expect((await refused(name, { pageId: long, heading: "Sauna", ...more })).length).toBeLessThan(25_000);

    // Of very many, the outline goes on where it ended.
    const many = await create(Array.from({ length: 4_000 }, (_, i) => heading(`Room ${i}`)));
    const told: string[] = [];
    for (let offset = 0; told.length < 4_000; ) {
      const { head: part } = await read({ pageId: many, outline: true, offset });
      expect(JSON.stringify(part).length).toBeLessThan(READ_AT_ONCE.usual + 2_000);
      told.push(...part.headings.map((h: { text: string }) => h.text));
      expect(part.moreHeadings ?? 0).toBe(4_000 - told.length);
      offset = part.nextOffset;
    }
    expect(told).toEqual(Array.from({ length: 4_000 }, (_, i) => `Room ${i}`));
  });

  it("is looked through for its headings without writing out more of its synced blocks than a page shows", async () => {
    const { read } = await agent();
    const host = (await boris.post("/api/pages", { workspaceId: hotel, parentId: null, title: "Host" })).json().page.id;
    const words = { type: "paragraph", content: [{ type: "text", text: "lorem ipsum ".repeat(150_000) }] };
    const sourceId = (await boris.post(`/api/pages/${host}/synced-blocks`, { content: [words] })).json().id;
    const content = [...Array.from({ length: 2_000 }, () => ({ type: "syncedBlock", attrs: { sourceId } })), { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "End" }] }];
    const pageId = (await boris.post("/api/pages", { workspaceId: hotel, parentId: null, title: "Many times", content: { type: "doc", content } })).json().page.id;
    const began = performance.now();
    const { head } = await read({ pageId, outline: true });
    expect(head.headings).toEqual([{ level: 1, text: "End", offset: head.totalChars - "# End".length }]);
    expect(performance.now() - began).toBeLessThan(4_000);
  });

  it("names the blocks without Markdown where they are in the page", async () => {
    const { does, read } = await agent();
    const text = (words: string) => [{ type: "text", text: words }];
    const content = { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: text("One") }, { type: "paragraph" }, { type: "heading", attrs: { level: 1 }, content: text("Two") }, { type: "countdown", attrs: { target: "2027-03-20" } }] };
    const { id: pageId } = await does("create_page", { spaceId: hotel, title: "Dates", content });
    expect((await read({ pageId, heading: "Two" })).head.hiddenBlocks).toEqual([{ type: "countdown", path: [3] }]);
    expect((await read({ pageId, heading: "One" })).head).not.toHaveProperty("hiddenBlocks");
  });

  it("is as it was when it isn't long", async () => {
    const { does, read, say } = await agent();
    const { id: pageId } = await does("create_page", { spaceId: hotel, title: "Rules", markdown: "# Pool\n\nTwo lanes." });
    const { head, text } = await read({ pageId });
    expect(Object.keys(head)).toEqual(["id", "title", "kind", "path", "spaceId", "parentId", "url", "linkedFrom", "openComments", "updatedAt", "contentRevision"]);
    expect(text).toBe("# Pool\n\nTwo lanes.");
    // One line of JSON, in every answer.
    expect((await say("list_pages", { spaceId: hotel })).includes("\n")).toBe(false);
    expect((await say("read_page", { pageId })).split("\n\n")[0]!.includes("\n")).toBe(false);
  });

  it("can be read in parts as it was before, too", async () => {
    const { does, read, refused } = await agent();
    const { id: pageId } = await does("create_page", { spaceId: hotel, title: "Rules", markdown: "# Pool\n\nTwo lanes.\n\n# Kitchen\n\nOpen." });
    await does("replace_page_content", { pageId, markdown: "New." });
    const { versions } = await does("list_page_versions", { pageId });
    const args = { pageId, versionId: versions[1].id };
    const version = (more: object) => read({ ...args, ...more }, "read_page_version");
    expect(await version({})).toEqual({ head: { versionId: args.versionId, title: "Rules" }, text: "# Pool\n\nTwo lanes.\n\n# Kitchen\n\nOpen." });
    expect(await version({ heading: "Kitchen" })).toEqual({ head: { versionId: args.versionId, title: "Rules", heading: "Kitchen" }, text: "Open." });
    expect((await version({ outline: true })).head.headings).toEqual([{ level: 1, text: "Pool", offset: 0 }, { level: 1, text: "Kitchen", offset: 20 }]);
    expect((await version({ offset: 20, maxChars: 11 }))).toMatchObject({ text: "# Kitchen\n\n", head: { offset: 20, nextOffset: 31, totalChars: 36 } });
    expect(await refused("read_page_version", { ...args, heading: "Sauna" })).toContain('The headings are ["Pool","Kitchen"]');
  });
});

describe("a large space", () => {
  it("is listed by parts of its tree", async () => {
    const { does, refused } = await agent();
    const page = async (title: string, parentId?: string) => (await does("create_page", { title, ...(parentId ? { parentId } : { spaceId: hotel }) })).id as string;
    const rules = await page("Rules");
    const pool = await page("Pool", rules);
    await page("Lanes", pool);
    const towels = await page("Towels", pool);
    await page("Kitchen", rules);
    await page("Staff");
    const { id: database } = await does("create_database", { spaceId: hotel, title: "Rooms" });
    const titles = (answer: { pages: { title: string }[] }) => answer.pages.map((p) => p.title);

    const all = await does("list_pages", { spaceId: hotel });
    expect(all.map((p: { title: string }) => p.title).sort()).toEqual(["Kitchen", "Lanes", "Pool", "Rooms", "Rules", "Staff", "Towels"]);
    expect(Object.keys(all[0])).toEqual(["id", "parentId", "kind", "title"]);

    const below = await does("list_pages", { parentId: rules });
    expect(below).toMatchObject({ total: 4, nextOffset: null });
    expect(titles(below)).toEqual(["Pool", "Lanes", "Towels", "Kitchen"]);
    expect(below.pages[0]).toEqual({ id: pool, parentId: rules, kind: "page", title: "Pool", updatedAt: expect.stringMatching(/^\d{4}-/) });
    const top = await does("list_pages", { spaceId: hotel, depth: 1 });
    expect(titles(top)).toEqual(["Rules", "Staff", "Rooms"]);
    expect(top.pages.map((p: { below?: number }) => p.below)).toEqual([4, undefined, undefined]);
    expect((await does("list_pages", { parentId: rules, depth: 1 })).pages.map((p: { below?: number }) => p.below)).toEqual([2, undefined]);
    expect((await does("list_pages", { parentId: towels })).pages).toEqual([]);

    const seen: string[] = [];
    for (let offset: number | null = 0; offset !== null; ) {
      const answer: { pages: { title: string }[]; total: number; nextOffset: number | null } = await does("list_pages", { spaceId: hotel, limit: 3, offset });
      expect(answer.total).toBe(7);
      seen.push(...titles(answer));
      offset = answer.nextOffset;
    }
    expect(seen).toEqual(["Rules", "Pool", "Lanes", "Towels", "Kitchen", "Staff", "Rooms"]);

    expect(await refused("list_pages", {})).toContain("Give spaceId");
    expect(await refused("list_pages", { parentId: database })).toContain("query_database");
    expect(await refused("list_pages", { parentId: rules, spaceId: personal })).toContain("isn't in the space");
    // Out of reach, and not there: the same words.
    const limited = await agent([personal]);
    expect(await limited.refused("list_pages", { parentId: rules })).toBe(await limited.refused("list_pages", { parentId: randomUUID() }));
  });

  it("lists the notes in the inbox", async () => {
    const { does } = await agent();
    await does("capture_to_inbox", { text: "Call the plumber" });
    const { places } = await does("whoami");
    expect((await does("list_pages", { parentId: places.inbox })).pages.map((p: { title: string }) => p.title)).toEqual(["Call the plumber"]);
  });

  it("comes in parts by itself when it is very large", async () => {
    const { does } = await agent();
    const now = new Date();
    const many = (from: number, to: number) => app.db.insert(pages).values(Array.from({ length: to - from }, (_, i) => ({ id: `p${from + i}`, workspaceId: hotel, kind: "page" as const, title: `Page ${from + i}`, position: from + i, createdAt: now, updatedAt: now }))).run();
    for (let i = 0; i < PAGES_AT_ONCE.whole; i += 250) many(i, i + 250);
    expect(await does("list_pages", { spaceId: hotel })).toHaveLength(PAGES_AT_ONCE.whole);
    many(PAGES_AT_ONCE.whole, PAGES_AT_ONCE.whole + 1);
    const first = await does("list_pages", { spaceId: hotel });
    expect(first).toMatchObject({ total: PAGES_AT_ONCE.whole + 1, nextOffset: PAGES_AT_ONCE.usual });
    expect(first.pages).toHaveLength(PAGES_AT_ONCE.usual);
  });

  it("is searched beyond the first fifty", async () => {
    const { does, refused } = await agent();
    for (let i = 0; i < 7; i++) await does("create_page", { spaceId: hotel, title: `Towel ${i}` });
    const ids = ({ results }: { results: { id: string }[] }) => results.map((r) => r.id);
    const all = ids(await does("search", { query: "towel" }));
    expect(all).toHaveLength(7);
    expect([...ids(await does("search", { query: "towel", limit: 3 })), ...ids(await does("search", { query: "towel", limit: 3, offset: 3 })), ...ids(await does("search", { query: "towel", limit: 3, offset: 6 }))]).toEqual(all);
    expect(await does("search", { query: "towel", offset: 7 })).toEqual({ results: [] });
    // Where to go on is said while there may be more.
    const parts: (number | undefined)[] = [];
    for (let offset: number | undefined = 0; offset !== undefined; parts.push(offset)) offset = (await does("search", { query: "towel", limit: 3, offset })).nextOffset;
    expect(parts).toEqual([3, 6, undefined]);
    expect(ids(await does("search", { spaceId: hotel, offset: 2 }))).toEqual(ids(await does("search", { spaceId: hotel })).slice(2));
    expect(await refused("search", { query: "towel", offset: 1001 })).toContain("at offset");
  });

  it("has its databases and templates listed for one space, or in parts", async () => {
    const { does, refused } = await agent();
    for (const title of ["Rooms", "Guests", "Towels"]) await does("create_database", { spaceId: hotel, title });
    await does("create_database", { spaceId: personal, title: "Books" });
    const titles = (list: { title: string }[]) => list.map((d) => d.title).sort();
    expect(titles(await does("list_databases"))).toEqual(["Books", "Guests", "Rooms", "Towels"]);
    expect(titles(await does("list_databases", { spaceId: hotel }))).toEqual(["Guests", "Rooms", "Towels"]);
    const [one, two] = [await does("list_databases", { spaceId: hotel, limit: 2 }), await does("list_databases", { spaceId: hotel, limit: 2, offset: 2, includeBulkContract: true })];
    expect([one.total, one.nextOffset, two.nextOffset]).toEqual([3, 2, null]);
    expect(titles([...one.databases, ...two.databases])).toEqual(["Guests", "Rooms", "Towels"]);
    expect(two.bulkContract).toBeTruthy();
    expect(await refused("list_databases", { spaceId: "nowhere" })).toContain('reaches no space with the id "nowhere"');

    const { id } = await does("create_page", { spaceId: hotel, title: "Checklist" });
    await does("update_page", { pageId: id, template: true });
    const own = await does("list_templates", { spaceId: hotel });
    expect(own.templates.map((t: { id: string }) => t.id)).toEqual([id]);
    expect(own).not.toHaveProperty("total");
    const all = await does("list_templates");
    const some = await does("list_templates", { limit: 2, offset: all.templates.length - 1 });
    expect(some).toMatchObject({ total: all.templates.length, nextOffset: null, templates: [all.templates.at(-1)] });
  });
});

describe("the parts themselves", () => {
  it("end behind a line, or at least not within a character", async () => {
    const part = async (text: string, asked: object) => (await partOf(text, asked, () => []))!;
    expect(await part("one\ntwo\nthree", { maxChars: 9 })).toMatchObject({ text: "one\ntwo\n", about: { nextOffset: 8 } });
    // A long line is cut where it has to be.
    expect((await part("one\n" + "x".repeat(50), { maxChars: 20 })).text).toHaveLength(20);
    expect((await part("ab😀cd", { maxChars: 3 })).text).toBe("ab");
    // It always goes on.
    expect((await part("😀", { maxChars: 1 })).about.nextOffset).toBe(1);
    expect(await partOf("abc", { offset: 3 }, () => [])).toBeNull();
    expect(await part("", {})).toMatchObject({ text: "", whole: true, about: {} });
  });

  it("list each page once, whatever its parents are", () => {
    const page = (id: string, parentId: string | null) => ({ id, parentId });
    const titles = (list: ReturnType<typeof treeBelow>) => list.map(({ page, below }) => `${page.id}${below || ""}`).join(" ");
    // Below one that isn't in the list, and in a circle.
    const space = [page("a", null), page("b", "a"), page("c", "home"), page("d", "c"), page("x", "y"), page("y", "x")];
    expect(titles(treeBelow(space, null))).toBe("a b c d");
    expect(titles(treeBelow(space, null, 1))).toBe("a1 c1");
    expect(titles(treeBelow(space, "home"))).toBe("c d");
    expect(titles(treeBelow(space, "x"))).toBe("y x");
    const deep = Array.from({ length: 20_000 }, (_, i) => page(`${i}`, i ? `${i - 1}` : null));
    expect(titles(treeBelow(deep, null, 1))).toBe("019999");
  });
});
