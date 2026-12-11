import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A deterministic synthetic Notion workspace of configurable size, served through the pinned API version
 * (2026-03-11) with Notion's page size. Shapes are [rows, properties, hasUniqueId] per database.
 */
const PAGE_SIZE = 100;
const VERSION = "2026-03-11";
// A mix of wide and narrow databases, 2070 rows in total.
export const DEFAULT_SHAPES: [number, number, boolean][] = [
  [641, 22, false], [407, 34, false], [330, 7, false], [155, 35, false], [120, 9, true],
  ...Array.from({ length: 14 }, (_, i): [number, number, boolean] => [i < 13 ? 30 : 27, 6 + (i % 5), false]),
];
const PROP_TYPES = ["rich_text", "number", "select", "multi_select", "date", "checkbox", "url", "rich_text", "status"] as const;

export async function startScaledNotion(shapes: [number, number, boolean][] = DEFAULT_SHAPES) {
  const uid = (kind: string, i: number) => {
    const h = createHash("sha1").update(`${kind}:${i}`).digest("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
  const rt = (text: string) => ({
    type: "text", plain_text: text, href: null,
    annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" },
    text: { content: text, link: null },
  });

  type Prop = { id: string; name: string; type: string; schema: Record<string, unknown> };
  type Db = { id: string; sourceId: string; title: string; props: Prop[]; rows: string[]; relationTo?: number };
  const options = (n: number, p: string) => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, name: `${p} option ${i}`, color: "default" }));
  const dbs: Db[] = shapes.map(([rows, count, unique], d) => {
    const props: Prop[] = [{ id: "title", name: "Name", type: "title", schema: { title: {} } }];
    for (let p = 1; p < count; p++) {
      const type = PROP_TYPES[p % PROP_TYPES.length];
      const id = `p${p}`;
      const schema: Record<string, unknown> =
        type === "select" ? { select: { options: options(12, `s${p}`) } }
        : type === "multi_select" ? { multi_select: { options: options(10, `m${p}`) } }
        : type === "status" ? { status: { options: options(3, `t${p}`), groups: [
            { id: `g${p}a`, name: "To do", color: "gray", option_ids: [`t${p}0`] },
            { id: `g${p}b`, name: "In progress", color: "blue", option_ids: [`t${p}1`] },
            { id: `g${p}c`, name: "Complete", color: "green", option_ids: [`t${p}2`] }] } }
        : type === "number" ? { number: { format: "number" } }
        : { [type]: {} };
      props.push({ id, name: `${type} ${p}`, type, schema });
    }
    if (unique) props.push({ id: "uid", name: "Ref", type: "unique_id", schema: { unique_id: { prefix: "REF" } } });
    return { id: uid("db", d), sourceId: uid("src", d), title: `Database ${d + 1}`, props, rows: Array.from({ length: rows }, (_, i) => uid(`row${d}`, i)) };
  });
  dbs.forEach((d, i) => {
    // One relation per database to the next one, resolved by identity.
    const target = dbs[(i + 1) % dbs.length];
    d.props.push({ id: "rel", name: "Related", type: "relation", schema: { relation: { database_id: target.id, data_source_id: target.sourceId, type: "single_property", single_property: {} } } });
    d.relationTo = (i + 1) % dbs.length;
  });
  const pageIds = Array.from({ length: 16 }, (_, i) => uid("page", i));
  const TIME = "2024-01-03T09:00:00.000Z";
  const user = { id: uid("user", 0) };
  const rowOf = (d: Db, di: number, i: number) => {
    const properties: Record<string, unknown> = {};
    for (const p of d.props) {
      const k = `${di}:${i}:${p.id}`;
      const n = createHash("sha1").update(k).digest()[0];
      switch (p.type) {
        case "title": properties[p.name] = { id: p.id, type: "title", title: [rt(`Row ${i + 1} of ${d.title}`)] }; break;
        case "rich_text": properties[p.name] = { id: p.id, type: "rich_text", rich_text: [rt(`Synthetic text ${n} `.repeat(6))] }; break;
        case "number": properties[p.name] = { id: p.id, type: "number", number: n }; break;
        case "select": properties[p.name] = { id: p.id, type: "select", select: { id: `s${p.id.slice(1)}${n % 12}`, name: `s${p.id.slice(1)} option ${n % 12}`, color: "default" } }; break;
        case "multi_select": properties[p.name] = { id: p.id, type: "multi_select", multi_select: [0, 1].map((j) => ({ id: `m${p.id.slice(1)}${(n + j) % 10}`, name: `m${p.id.slice(1)} option ${(n + j) % 10}`, color: "default" })) }; break;
        case "date": properties[p.name] = { id: p.id, type: "date", date: { start: "2024-02-01", end: null } }; break;
        case "checkbox": properties[p.name] = { id: p.id, type: "checkbox", checkbox: n % 2 === 0 }; break;
        case "url": properties[p.name] = { id: p.id, type: "url", url: `https://example.org/${n}` }; break;
        case "status": properties[p.name] = { id: p.id, type: "status", status: { id: `t${p.id.slice(1)}${n % 3}`, name: `t${p.id.slice(1)} option ${n % 3}`, color: "gray" } }; break;
        case "unique_id": properties[p.name] = { id: p.id, type: "unique_id", unique_id: { prefix: "REF", number: i + 1 } }; break;
        case "relation": {
          const t = dbs[d.relationTo!];
          properties[p.name] = { id: p.id, type: "relation", relation: [{ id: t.rows[i % t.rows.length] }], has_more: false };
          break;
        }
      }
    }
    return {
      object: "page", id: d.rows[i], parent: { type: "data_source_id", data_source_id: d.sourceId, database_id: d.id },
      created_time: TIME, last_edited_time: TIME, created_by: user, last_edited_by: user, icon: null, cover: null, in_trash: false, properties,
    };
  };
  const dataSource = (d: Db) => ({
    object: "data_source", id: d.sourceId, parent: { type: "database_id", database_id: d.id }, database_parent: { type: "workspace", workspace: true },
    created_time: TIME, last_edited_time: TIME, in_trash: false, title: [rt(d.title)], icon: null,
    properties: Object.fromEntries(d.props.map((p) => [p.name, { id: p.id, name: p.name, type: p.type, ...p.schema }])),
  });
  const container = (d: Db) => ({
    object: "database", id: d.id, parent: { type: "workspace", workspace: true }, created_time: TIME, last_edited_time: TIME, in_trash: false,
    title: [rt(d.title)], is_inline: false, icon: null, data_sources: [{ id: d.sourceId, name: d.title }],
  });
  const plainPage = (id: string, i: number) => ({
    object: "page", id, parent: { type: "workspace", workspace: true }, created_time: TIME, last_edited_time: TIME, created_by: user, last_edited_by: user,
    icon: null, cover: null, in_trash: false, properties: { title: { id: "title", type: "title", title: [rt(`Page ${i + 1}`)] } },
  });
  const paragraph = (id: string) => ({
    object: "block", id: `${id}-b`.replace(/^(.{8})-(.{4})-(.{4})-(.{4})-(.{12})-b$/, (_m, a, b, c, d2, e) => `${a}-${b}-${c}-${d2}-${e.slice(0, 11)}1`), type: "paragraph", has_children: false,
    paragraph: { rich_text: [rt("Synthetic body text for the page.")] },
  });
  const list = (all: unknown[], cursor: string | null) => {
    const start = cursor ? Number(cursor) : 0;
    const end = start + PAGE_SIZE;
    return { object: "list", results: all.slice(start, end), has_more: end < all.length, next_cursor: end < all.length ? String(end) : null };
  };
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const url = new URL(req.url!, "http://x");
    const send = (status: number, data: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    if (req.headers["notion-version"] !== VERSION) return send(400, { code: "invalid_version", message: "Only the pinned version is served" });
    const cursor = body.start_cursor ?? url.searchParams.get("start_cursor");
    const p = url.pathname;
    if (p === "/v1/users/me") return send(200, { object: "user", id: "bot", type: "bot", bot: {} });
    if (p === "/v1/users") return send(200, list([{ object: "user", id: user.id, name: "Ada", type: "person", person: { email: "ada@example.org" } }], cursor));
    if (p === "/v1/search") {
      const all = [...dbs.map(dataSource), ...pageIds.map(plainPage), ...dbs.flatMap((d, di) => d.rows.map((_, i) => rowOf(d, di, i)))];
      return send(200, list(all, cursor));
    }
    let m = /^\/v1\/databases\/([^/]+)$/.exec(p);
    if (m) { const d = dbs.find((x) => x.id === m![1]); if (d) return send(200, container(d)); }
    m = /^\/v1\/data_sources\/([^/]+)(\/query)?$/.exec(p);
    if (m) {
      const di = dbs.findIndex((x) => x.sourceId === m![1]);
      if (di >= 0) return send(200, m[2] ? list(dbs[di].rows.map((_, i) => rowOf(dbs[di], di, i)), cursor) : dataSource(dbs[di]));
    }
    if (p === "/v1/views") return send(200, list([], cursor));
    m = /^\/v1\/blocks\/([^/]+)\/children$/.exec(p);
    if (m) return send(200, list([paragraph(m[1])], cursor));
    send(404, { code: "object_not_found", message: `Not found: ${p}` });
  });

  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
