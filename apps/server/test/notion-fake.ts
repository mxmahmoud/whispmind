import http from "node:http";
import type { AddressInfo } from "node:net";
import { viewFixture } from "./notion-view-fixture.js";

/** A small stand-in for Notion's API, serving a fixed workspace. */

const rt = (text: string, extra: Record<string, unknown> = {}) => ({
  type: "text",
  plain_text: text,
  href: null,
  annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" },
  text: { content: text, link: null },
  ...extra,
});
const bold = (text: string) => ({ ...rt(text), annotations: { ...rt(text).annotations, bold: true } });
const block = (id: string, type: string, data: Record<string, unknown>, children?: unknown[]) => ({
  object: "block",
  id,
  type,
  has_children: !!children?.length,
  [type]: data,
  _children: children ?? [],
});

export const IDS = {
  home: "11111111-1111-1111-1111-111111111111",
  notes: "22222222-2222-2222-2222-222222222222",
  tasks: "33333333-3333-3333-3333-333333333333",
  projects: "44444444-4444-4444-4444-444444444444",
  task1: "55555555-5555-5555-5555-555555555551",
  task2: "55555555-5555-5555-5555-555555555552",
  house: "66666666-6666-6666-6666-666666666666",
  ada: "77777777-7777-7777-7777-777777777777",
  wiki: "88888888-8888-8888-8888-888888888888",
};

const titleProp = (text: string) => ({ id: "title", type: "title", title: [rt(text)] });

const fidelityDbId = viewFixture.views[0].parent.database_id;
const fidelityLinkedId = viewFixture.views[1].parent.database_id;
const fidelityLinkedSecondId = "20000000-0000-4000-8000-000000000003";
const SOURCE_IDS: Record<string, string> = {
  [fidelityDbId]: viewFixture.views[0].data_source_id,
  [IDS.tasks]: "33333333-3333-4333-8333-333333333331",
  [IDS.projects]: "44444444-4444-4444-8444-444444444441",
  [IDS.wiki]: "88888888-8888-4888-8888-888888888881",
};

export function fakeNotion() {
  let withViews = false;
  let changedViews = false;
  let linkedMode: "available" | "unavailable" | "incomplete" | "mixed" = "available";
  let singleLinkedView = false;
  let linkedOnly = false;
  let reportExtras = false;
  let reportCollisions = false;
  let sameTitleRows = false;
  let emptyDiscovery = false;
  const versions = new Set<string>();
  const savedViews = () => [
    ...viewFixture.views.filter(v => !singleLinkedView || v.parent.database_id !== fidelityLinkedId || v.name === "Mixed linked table").map(v => changedViews
      ? { ...v, filter: { property: "score", number: { greater_than: 4 } } } : v),
    ...(reportCollisions ? [
      { ...viewFixture.views[3], id: "10000000-0000-4000-8000-000000000008", name: "Mixed ordinary table 2" },
      ...(!singleLinkedView ? [{ ...viewFixture.views[4], id: "10000000-0000-4000-8000-000000000009", name: "Mixed linked table 2" }] : []),
      { ...viewFixture.views[4], id: "10000000-0000-4000-8000-000000000010", parent: { type: "database_id", database_id: fidelityLinkedSecondId } },
      { ...viewFixture.views[0], id: "10000000-0000-4000-8000-000000000011", name: "Unresolved source one", data_source_id: "30000000-0000-4000-8000-000000000099" },
      { ...viewFixture.views[0], id: "10000000-0000-4000-8000-000000000012", name: "Unresolved source two", data_source_id: "30000000-0000-4000-8000-000000000099" },
    ] : []),
    ...(reportExtras ? [
      { ...viewFixture.views[0], id: "10000000-0000-4000-8000-000000000006", name: "Synthetic unsupported chart", type: "chart", filter: null, sorts: null, configuration: null },
      { ...viewFixture.views[0], id: "10000000-0000-4000-8000-000000000007", name: "Synthetic incomplete view", sorts: undefined },
    ] : []),
  ];
  let notesEdited = "2024-01-02T10:00:00.000Z";
  let notesText = "First notes.";
  let notesTitle = "Notes";
  let price: unknown = 120;
  let priceEdited = "2024-01-03T10:00:00.000Z";
  let task1Ref: unknown = { id: "rf", type: "unique_id", unique_id: { prefix: "TASK", number: 7 } };
  let task2Ref: unknown = { id: "rf", type: "unique_id", unique_id: { prefix: "TASK", number: null } };
  let task1Formula: unknown = { type: "string", string: "Buy paint" };
  let task2Formula: unknown = { type: "string", string: "Call plumber" };
  let task2Edited = "2024-01-03T10:00:00.000Z";
  let homeEdited = "2024-01-02T09:00:00.000Z";
  let homeCover: "file" | "omitted" | "empty" = "file";
  const nextRevision = (revision: string) => new Date(Date.parse(revision) + 86_400_000).toISOString();
  let added = false;
  let omitted = false;
  let brokenPagination = false;
  let brokenFile = false;
  type Gate = { enter: () => void; released: Promise<void> };
  let searchGate: Gate | undefined;
  let viewsGate: Gate | undefined;
  let collectionGate: Gate | undefined;
  let linkedGate: Gate | undefined;
  let fileGate: Gate | undefined;
  let contentFileGate: Gate | undefined;
  function pause() {
    let enter!: () => void;
    let release!: () => void;
    const entered = new Promise<void>((resolve) => { enter = resolve; });
    const released = new Promise<void>((resolve) => { release = resolve; });
    return { gate: { enter, released }, entered, release };
  }
  let breakContent = false;
  const page = (id: string, parent: unknown, title: string, edited: string, icon: unknown = null, cover: unknown = null) => ({
    object: "page",
    id,
    parent,
    created_time: "2024-01-01T09:00:00.000Z",
    last_edited_time: edited,
    created_by: { id: IDS.ada },
    icon,
    cover,
    archived: false,
    properties: { title: titleProp(title) },
  });

  const tasksSchema = {
    Name: { id: "title", name: "Name", type: "title", title: {} },
    Status: {
      id: "st",
      name: "Status",
      type: "status",
      status: {
        options: [
          { id: "s1", name: "To do", color: "gray" },
          { id: "s2", name: "Doing", color: "blue" },
          { id: "s3", name: "Shipped", color: "green" },
        ],
        // Groups named in another language: their order tells the category.
        groups: [
          { id: "g1", name: "À faire", color: "gray", option_ids: ["s1"] },
          { id: "g2", name: "En cours", color: "blue", option_ids: ["s2"] },
          { id: "g3", name: "Terminé", color: "green", option_ids: ["s3"] },
        ],
      },
    },
    Tags: {
      id: "tg",
      name: "Tags",
      type: "multi_select",
      multi_select: {
        options: [
          { id: "t1", name: "paint", color: "default" },
          { id: "t2", name: "urgent", color: "red" },
        ],
      },
    },
    Due: { id: "du", name: "Due", type: "date", date: {} },
    Done: { id: "dn", name: "Done", type: "checkbox", checkbox: {} },
    Price: { id: "pr", name: "Price", type: "number", number: { format: "euro" } },
    Progress: { id: "pg", name: "Progress", type: "number", number: { format: "percent" } },
    Assignee: { id: "as", name: "Assignee", type: "people", people: {} },
    Project: {
      id: "pj",
      name: "Project",
      type: "relation",
      relation: { database_id: IDS.projects, type: "dual_property", dual_property: { synced_property_id: "tk", synced_property_name: "Tasks" } },
    },
    Double: {
      id: "db",
      name: "Double",
      type: "formula",
      formula: { expression: "{{notion:block_property:pr:00000000-0000-0000-0000-000000000000:aaaa}} * 2" },
    },
    Label: { id: "lb", name: "Label", type: "formula", formula: { expression: 'prop("Name").upper()' } },
    TagList: { id: "tl", name: "TagList", type: "formula", formula: { expression: 'prop("Tags").map(current.name).join(",")' } },
    Weird: { id: "wd", name: "Weird", type: "formula", formula: { expression: 'link(prop("Name"), "https://example.org")' } },
    Link: { id: "ln", name: "Link", type: "url", url: {} },
    Created: { id: "cr", name: "Created", type: "created_time", created_time: {} },
    Button: { id: "bt", name: "Button", type: "button", button: {} },
    Phone: { id: "ph", name: "Phone", type: "phone_number", phone_number: {} },
    Ref: { id: "rf", name: "Ref", type: "unique_id", unique_id: { prefix: "TASK" } },
    Editor: { id: "ed", name: "Editor", type: "last_edited_by", last_edited_by: {} },
  };
  const projectsSchema = {
    Name: { id: "title", name: "Name", type: "title", title: {} },
    Tasks: {
      id: "tk",
      name: "Tasks",
      type: "relation",
      relation: { database_id: IDS.tasks, type: "dual_property", dual_property: { synced_property_id: "pj", synced_property_name: "Project" } },
    },
    Total: {
      id: "to",
      name: "Total",
      type: "rollup",
      rollup: { relation_property_id: "tk", relation_property_name: "Tasks", rollup_property_id: "pr", rollup_property_name: "Price", function: "sum" },
    },
    // Notion 2: a column of the related pages, as Notion's API writes it.
    Spent: {
      id: "sp",
      name: "Spent",
      type: "formula",
      formula: { expression: "{{notion:block_property:tk:00000000-0000-0000-0000-000000000000:aaaa}}.filter(current.{{notion:block_property:dn:00000000-0000-0000-0000-000000000000:aaaa}}).map(current.{{notion:block_property:pr:00000000-0000-0000-0000-000000000000:aaaa}}).sum()" },
    },
  };
  const database = (id: string, parent: unknown, title: string, properties: unknown, inline: boolean) => ({
    object: "database",
    id,
    parent,
    created_time: "2024-01-01T09:00:00.000Z",
    last_edited_time: "2024-01-02T09:00:00.000Z",
    icon: { type: "emoji", emoji: "✅" },
    title: [rt(title)],
    is_inline: inline,
    archived: false,
    properties,
  });
  const row = (id: string, dbId: string, properties: Record<string, unknown>) => ({
    object: "page",
    id,
    parent: { type: "database_id", database_id: dbId },
    created_time: "2024-01-03T09:00:00.000Z",
    last_edited_time: id === IDS.task1 ? priceEdited : id === IDS.task2 ? task2Edited : "2024-01-03T10:00:00.000Z",
    created_by: { id: IDS.ada },
    last_edited_by: { id: IDS.ada },
    icon: null,
    cover: null,
    archived: false,
    properties,
  });
  const tasksRows = () => [
    row(IDS.task1, IDS.tasks, {
      Name: { id: "title", type: "title", title: [rt("Buy paint")] },
      Status: { id: "st", type: "status", status: { id: "s2", name: "Doing", color: "blue" } },
      Tags: {
        id: "tg",
        type: "multi_select",
        multi_select: [
          { id: "t1", name: "paint", color: "default" },
          { id: "t2", name: "urgent", color: "red" },
        ],
      },
      Due: { id: "du", type: "date", date: { start: "2024-02-01", end: null } },
      Done: { id: "dn", type: "checkbox", checkbox: false },
      Price: { id: "pr", type: "number", number: price },
      Progress: { id: "pg", type: "number", number: 0.5 },
      Assignee: { id: "as", type: "people", people: [{ object: "user", id: IDS.ada, name: "Ada", person: { email: "boris@example.com" } }] },
      Project: { id: "pj", type: "relation", relation: [{ id: IDS.house }], has_more: false },
      Double: { id: "db", type: "formula", formula: { type: "number", number: 240 } },
      Label: { id: "lb", type: "formula", formula: { type: "string", string: "BUY PAINT" } },
      TagList: { id: "tl", type: "formula", formula: { type: "string", string: "paint,urgent" } },
      Weird: { id: "wd", type: "formula", formula: task1Formula },
      Link: { id: "ln", type: "url", url: "https://example.org" },
      Created: { id: "cr", type: "created_time", created_time: "2024-01-03T09:00:00.000Z" },
      Phone: { id: "ph", type: "phone_number", phone_number: "+33 6 12 34 56 78" },
      Ref: task1Ref,
    }),
    row(IDS.task2, IDS.tasks, {
      Name: { id: "title", type: "title", title: [rt(sameTitleRows ? "Buy paint" : "Call plumber")] },
      Status: { id: "st", type: "status", status: null },
      Tags: { id: "tg", type: "multi_select", multi_select: [] },
      Due: { id: "du", type: "date", date: null },
      Progress: { id: "pg", type: "number", number: null },
      Assignee: { id: "as", type: "people", people: [] },
      Weird: { id: "wd", type: "formula", formula: task2Formula },
      Link: { id: "ln", type: "url", url: null },
      Phone: { id: "ph", type: "phone_number", phone_number: null },
      Ref: task2Ref,
      Done: { id: "dn", type: "checkbox", checkbox: true },
      Price: { id: "pr", type: "number", number: 80 },
      // More than 25 related rows: Notion sends them on their own.
      Project: { id: "pj", type: "relation", relation: [], has_more: true },
    }),
  ];
  const projectRows = () => [
    row(IDS.house, IDS.projects, {
      Name: { id: "title", type: "title", title: [rt("House")] },
      Tasks: { id: "tk", type: "relation", relation: [{ id: IDS.task1 }, { id: IDS.task2 }], has_more: false },
    }),
  ];

  // A database inside the Tasks database (as in Notion's wikis): listed by its query too.
  const wiki = () =>
    database(IDS.wiki, { type: "database_id", database_id: IDS.tasks }, "Glossary", { Term: { id: "title", name: "Term", type: "title", title: {} } }, false);

  let base = "";
  const fidelityDb = () => database(fidelityDbId, linkedOnly ? { type: "workspace", workspace: true } : { type: "page_id", page_id: IDS.home }, "Synthetic view source", {
    Name: { id: "title", name: "Name", type: "title", title: {} },
    Score: { id: "score", name: "Score", type: "number", number: { format: "number" } },
    Status: { id: "status", name: "Status", type: "status", status: {
      options: [{ id: "todo", name: "Todo", color: "gray" }, { id: "done", name: "Done", color: "green" }],
      groups: [{ id: "g1", name: "To-do", option_ids: ["todo"] }, { id: "g2", name: "In progress", option_ids: [] }, { id: "g3", name: "Complete", option_ids: ["done"] }],
    } },
    Due: { id: "date", name: "Due", type: "date", date: {} },
    Images: { id: "files", name: "Images", type: "files", files: {} },
  }, !linkedOnly);
  const fidelityRows = () => viewFixture.rows.map((r, i) => row(
    "50000000-0000-4000-8000-00000000000" + (i + 1), fidelityDbId, {
      Name: titleProp(r.title),
      Score: { id: "score", type: "number", number: r.score },
      Status: { id: "status", type: "status", status: { id: r.status, name: r.status === "todo" ? "Todo" : "Done", color: "gray" } },
      Due: { id: "date", type: "date", date: null },
      Images: { id: "files", type: "files", files: i === 0
        ? [{ name: "fixture.png", type: "file", file: { url: `${base}/files/pic.png?X-Amz=fixture` } }]
        : i === 4 ? [{ name: "external.png", type: "external", external: { url: "https://example.org/external.png" } }] : [] },
    }));
  const homeBlocks = () => [
    block("b1", "heading_1", { rich_text: [rt("Welcome")] }),
    block("b2", "paragraph", {
      rich_text: [
        rt("See "),
        bold("my notes"),
        rt(" and "),
        { type: "mention", plain_text: "Notes", href: null, annotations: rt("").annotations, mention: { type: "page", page: { id: IDS.notes } } },
        rt(" or "),
        { ...rt("the site"), href: "https://example.org", text: { content: "the site", link: { url: "https://example.org" } } },
      ],
    }),
    block("b3", "bulleted_list_item", { rich_text: [rt("one")] }, [block("b3a", "bulleted_list_item", { rich_text: [rt("one.a")] })]),
    block("b4", "bulleted_list_item", { rich_text: [rt("two")] }),
    block("b5", "to_do", { rich_text: [rt("done task")], checked: true }),
    block("b6", "toggle", { rich_text: [rt("More")] }, [block("b6a", "paragraph", { rich_text: [rt("Hidden text")] })]),
    block("b6b", "heading_2", { rich_text: [rt("Folded")], is_toggleable: true }, [block("b6c", "paragraph", { rich_text: [rt("Under the heading")] })]),
    block("b7", "callout", { rich_text: [rt("Careful")], icon: { type: "emoji", emoji: "⚠️" } }),
    // A callout used as a box: no text of its own, no icon, a heading and links inside.
    block("b7b", "callout", { rich_text: [], icon: null }, [
      block("b7c", "heading_2", { rich_text: [rt("Boxed")] }),
      block("b7d", "bulleted_list_item", { rich_text: [rt("in the box")] }),
    ]),
    block("b8", "code", { rich_text: [rt("let x = 1;")], language: "javascript" }),
    block("b9", "quote", { rich_text: [rt("Quoted")] }),
    block("b10", "divider", {}),
    block("b11", "image", { type: "file", file: { url: `${base}/files/pic.png?X-Amz=1` }, caption: [rt("A picture")] }),
    block("b12", "table", { table_width: 2, has_column_header: true, has_row_header: false }, [
      block("r1", "table_row", { cells: [[rt("A")], [rt("B")]] }),
      block("r2", "table_row", { cells: [[rt("1")], [rt("2")]] }),
    ]),
    { ...block(IDS.notes, "child_page", { title: "Notes" }), has_children: true },
    { ...block(IDS.tasks, "child_database", { title: "Tasks" }), has_children: true },
    ...(withViews ? [
      ...(!linkedOnly ? [{ ...block(fidelityDbId, "child_database", { title: "Synthetic view source" }), has_children: true }] : []),
      { ...block(fidelityLinkedId, "child_database", { title: "Synthetic linked source" }), has_children: true,
        parent: { type: "page_id", page_id: IDS.home }, in_trash: false },
      ...(reportCollisions ? [{ ...block(fidelityLinkedSecondId, "child_database", { title: "Synthetic linked source" }), has_children: true,
        parent: { type: "page_id", page_id: IDS.home }, in_trash: false }] : []),
    ] : []),
    block("b13", "column_list", {}, [
      block("c1", "column", { width_ratio: 0.3 }, [block("c1p", "paragraph", { rich_text: [rt("Left")] })]),
      block("c2", "column", { width_ratio: 0.7 }, [block("c2p", "paragraph", { rich_text: [rt("Right")] })]),
    ]),
    block("b14", "table_of_contents", {}),
    block("b15", "file", { type: "external", external: { url: "https://example.org/doc.pdf" }, name: "doc.pdf" }),
    // A synced block: the original here, a copy in Notes.
    block("s1", "synced_block", { synced_from: null }, [block("s1p", "paragraph", { rich_text: [rt("Shared notice")] })]),
  ];
  const notesBlocks = () => [
    block("n1", "paragraph", { rich_text: [rt(notesText)] }),
    // Notion lists a copy's content as the original's.
    block("s2", "synced_block", { synced_from: { type: "block_id", block_id: "s1" } }, [block("s1p", "paragraph", { rich_text: [rt("Shared notice")] })]),
    // A copy of a synced block whose original is in a page left out of the import.
    block("s3", "synced_block", { synced_from: { type: "block_id", block_id: "s9" } }, [block("s9p", "paragraph", { rich_text: [rt("From elsewhere")] })]),
  ];
  const blocksOf = (id: string): ReturnType<typeof block>[] => {
    if (id === IDS.home) return homeBlocks();
    if (id === IDS.notes) return notesBlocks();
    if (id === IDS.task1) return [block("t1p", "paragraph", { rich_text: [rt("Two coats.")] })];
    const all = (list: ReturnType<typeof block>[]): ReturnType<typeof block>[] => list.flatMap((b) => [b, ...all(b._children as ReturnType<typeof block>[])]);
    return (all([...homeBlocks(), ...notesBlocks()]).find((b) => b.id === id)?._children as ReturnType<typeof block>[]) ?? [];
  };
  const strip = (b: ReturnType<typeof block>) => {
    const { _children: _, ...rest } = b;
    return rest;
  };
  const list = (results: unknown[], cursor: string | null) => {
    const start = cursor ? Number(cursor) : 0;
    // Two results per page, to go through pagination.
    const slice = results.slice(start, start + 2);
    return { object: "list", results: slice, has_more: start + 2 < results.length, next_cursor: start + 2 < results.length ? String(start + 2) : null };
  };

  // Both representations come from the same mutable semantic fixture. The historical baseline uses
  // the legacy header and endpoints; the candidate must use the current source endpoints.
  function modernParent(value: unknown) {
    const p = value as { type?: string; database_id?: string };
    return p?.type === "database_id" && p.database_id && SOURCE_IDS[p.database_id]
      ? { type: "data_source_id", data_source_id: SOURCE_IDS[p.database_id], database_id: p.database_id } : value;
  }
  function modernPage<T extends { parent: unknown; archived: boolean }>(value: T) {
    const { archived, ...rest } = value;
    return { ...rest, parent: modernParent(value.parent), in_trash: archived };
  }
  function modernContainer(value: Omit<ReturnType<typeof database>, "icon"> & { icon: unknown }) {
    const { properties: _properties, archived, ...rest } = value;
    return { ...rest, parent: modernParent(value.parent), in_trash: archived, data_sources: [{ id: SOURCE_IDS[value.id], name: value.title[0]?.plain_text }] };
  }
  function modernSource(value: Omit<ReturnType<typeof database>, "icon"> & { icon: unknown }) {
    const properties = Object.fromEntries(Object.entries(value.properties as Record<string, Record<string, unknown>>).map(([name, property]) => {
      const relation = property.relation as { database_id: string } | undefined;
      return [name, relation ? { ...property, relation: { ...relation, data_source_id: SOURCE_IDS[relation.database_id] } } : property];
    }));
    return { object: "data_source", id: SOURCE_IDS[value.id], parent: { type: "database_id", database_id: value.id },
      database_parent: modernParent(value.parent), created_time: value.created_time, last_edited_time: value.last_edited_time,
      in_trash: value.archived, title: value.title, properties };
  }
  const databases = () => [
    database(IDS.tasks, { type: "page_id", page_id: IDS.home }, "Tasks", tasksSchema, true),
    { ...database(IDS.projects, { type: "workspace", workspace: true }, "Projects", projectsSchema, false),
      icon: { type: "file", file: { url: `${base}/files/pic.png?icon=1` } }, description: [rt("Every project, "), rt("by client.")] },
    wiki(),
    ...(withViews ? [fidelityDb()] : []),
  ];

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const url = new URL(req.url!, "http://x");
    const send = (status: number, data: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url.pathname === "/files/pic.png") {
      if (url.searchParams.get("X-Amz") === "1" && contentFileGate) {
        const gate = contentFileGate;
        contentFileGate = undefined;
        gate.enter(); await gate.released;
      }
      if (url.searchParams.has("X-Amz")) {
        const gate = fileGate;
        fileGate = undefined;
        if (gate) { gate.enter(); await gate.released; }
        if (brokenFile) return send(404, { message: "Unavailable" });
      }
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]));
    }
    if (req.headers.authorization !== "Bearer secret_good_token") return send(401, { code: "unauthorized", message: "API token is invalid." });
    const version = req.headers["notion-version"];
    if (version !== "2022-06-28" && version !== "2026-03-11") return send(400, { code: "invalid_version", message: "Unexpected API version" });
    const modern = version === "2026-03-11";
    versions.add(version);
    const p = url.pathname;
    const cursor = body.start_cursor ?? url.searchParams.get("start_cursor");
    if (p === "/v1/users/me") return send(200, { object: "user", id: "bot", type: "bot", bot: {} });
    if (p === "/v1/users")
      return send(200, list([{ object: "user", id: IDS.ada, name: "Ada", type: "person", person: { email: "boris@example.com" } }], cursor));
    if (p === "/v1/search") {
      const gate = searchGate;
      searchGate = undefined;
      if (gate) { gate.enter(); await gate.released; }
      if (brokenPagination) return send(200, { object: "list", results: [], has_more: true, next_cursor: null });
      if (emptyDiscovery) return send(200, list([], cursor));
      return send(
        200,
        list(
          [
            {
              ...page(IDS.home, { type: "workspace", workspace: true }, "Home", homeEdited, { type: "emoji", emoji: "🏠" }, { type: "file", file: { url: `${base}/files/pic.png?cover=1` } }),
              ...(homeCover === "omitted" ? { cover: undefined } : homeCover === "empty" ? { cover: null } : {}),
            },
            page(IDS.notes, { type: "page_id", page_id: IDS.home }, notesTitle, notesEdited, { type: "external", external: { url: "https://x/i.png" } }, {
              type: "external",
              external: { url: "/images/page-cover/gradients_8.png" },
            }),
            database(IDS.tasks, { type: "page_id", page_id: IDS.home }, "Tasks", tasksSchema, true),
            {
              ...database(IDS.projects, { type: "workspace", workspace: true }, "Projects", projectsSchema, false),
              icon: { type: "file", file: { url: `${base}/files/pic.png?icon=1` } },
              description: [rt("Every project, "), rt("by client.")],
            },
            wiki(),
            ...(withViews ? [fidelityDb(), ...fidelityRows()] : []),
            ...tasksRows(),
            ...(added ? [page("99999999-9999-9999-9999-999999999999", { type: "workspace", workspace: true }, "Incremental page", "2024-02-01T10:00:00.000Z")] : []),
          ].filter((x) => !omitted || x.id !== IDS.notes).map(x => !modern ? x : x.object === "database"
            ? modernSource(x as ReturnType<typeof database>) : modernPage(x)),
          cursor,
        ),
      );
    }
    let m = /^\/v1\/databases\/([^/]+)\/query$/.exec(p);
    if (m && !modern) return send(200, list(m[1] === IDS.tasks ? [...tasksRows(), wiki()] : m[1] === IDS.wiki ? [] : m[1] === fidelityDbId && withViews ? fidelityRows() : projectRows(), cursor));
    m = /^\/v1\/databases\/([^/]+)$/.exec(p);
    if (m && modern) {
      if (withViews && (m[1] === fidelityLinkedId || (reportCollisions && m[1] === fidelityLinkedSecondId))) {
        const gate = linkedGate;
        linkedGate = undefined;
        if (gate) { gate.enter(); await gate.released; }
        if (linkedMode === "unavailable") return send(404, { code: "object_not_found", message: "Synthetic linked source unavailable" });
        return send(200, { object: "database", id: m[1],
          parent: { type: "page_id", page_id: IDS.home }, in_trash: false, data_sources: linkedMode === "mixed"
            ? [{ id: SOURCE_IDS[fidelityDbId] }, { id: SOURCE_IDS[IDS.tasks] }] : [] });
      }
      const found = databases().find(d => d.id === m![1]);
      if (found) return send(200, modernContainer(found));
    }
    m = /^\/v1\/data_sources\/([^/]+)(\/query)?$/.exec(p);
    if (m && modern) {
      const found = databases().find(d => SOURCE_IDS[d.id] === m![1]);
      if (found) {
        if (!m[2]) return send(200, modernSource(found));
        const rows = found.id === IDS.tasks ? [...tasksRows().map(modernPage), modernSource(wiki())]
          : found.id === IDS.projects ? projectRows().map(modernPage) : found.id === fidelityDbId ? fidelityRows().map(modernPage) : [];
        return send(200, list(rows, cursor));
      }
    }
    if (modern && p === "/v1/views") {
      const gate = viewsGate;
      viewsGate = undefined;
      if (gate) { gate.enter(); await gate.released; }
      const containerId = url.searchParams.get("database_id");
      const sourceId = url.searchParams.get("data_source_id");
      if (containerId === fidelityLinkedId && linkedMode === "incomplete") return send(200, { object: "list", results: [], has_more: true, next_cursor: null });
      const views = withViews ? savedViews().filter(v => containerId ? v.parent.database_id === containerId : v.data_source_id === sourceId) : [];
      return send(200, list(views.map(v => ({ object: "view", id: v.id, parent: v.parent, type: v.type })), cursor));
    }
    m = /^\/v1\/views\/([^/]+)$/.exec(p);
    if (m && modern && withViews) {
      const view = savedViews().find(v => v.id === m![1]);
      if (view) return send(200, view);
    }
    m = /^\/v1\/blocks\/([^/]+)\/children$/.exec(p);
    if (m && breakContent) return send(400, { code: "validation_error", message: "Broken on purpose." });
    if (m) {
      const gate = collectionGate;
      collectionGate = undefined;
      if (gate) { gate.enter(); await gate.released; }
      return send(200, list(blocksOf(m[1]!).map(strip), cursor));
    }
    m = /^\/v1\/pages\/([^/]+)\/properties\/([^/]+)$/.exec(p);
    if (m) return send(200, list([{ object: "property_item", type: "relation", relation: { id: IDS.house } }], cursor));
    send(404, { code: "object_not_found", message: `Not found: ${p}` });
  });

  return {
    async start() {
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      return base;
    },
    stop: () => new Promise<void>((r) => server.close(() => r())),
    /** Page contents fail to load, which stops an import halfway. */
    breakContent(broken: boolean) {
      breakContent = broken;
    },
    pauseCollection() {
      const { gate, ...control } = pause();
      collectionGate = gate;
      return control;
    },
    pauseLinkedDiscovery() {
      const { gate, ...control } = pause();
      linkedGate = gate;
      return control;
    },
    pauseViews() {
      const { gate, ...control } = pause();
      viewsGate = gate;
      return control;
    },
    pauseSearch() {
      const { gate, ...control } = pause();
      searchGate = gate;
      return control;
    },
    pauseFile() {
      const { gate, ...control } = pause();
      fileGate = gate;
      return control;
    },
    enableViews(single = false, onlyLinked = false) { withViews = true; singleLinkedView = single; linkedOnly = onlyLinked; },
    linkedAvailability(mode: typeof linkedMode) { linkedMode = mode; },
    enableReportExtras() { reportExtras = true; },
    enableReportCollisions() { reportCollisions = true; },
    duplicateRowTitles() { sameTitleRows = true; },
    emptyDiscovery(value: boolean) { emptyDiscovery = value; },
    pauseContentFile() {
      const { gate, ...control } = pause();
      contentFileGate = gate;
      return control;
    },
    editViews() { changedViews = true; },
    observedVersions() { return [...versions]; },
    addPage() { added = true; },
    omitNotes(value: boolean) { omitted = value; },
    breakPagination(value: boolean) { brokenPagination = value; },
    breakFile(value: boolean) { brokenFile = value; },
    editPrice(value: number | string) { price = value; priceEdited = nextRevision(priceEdited); },
    editRef(row: 1 | 2, property: unknown) {
      if (row === 1) { task1Ref = property; priceEdited = nextRevision(priceEdited); }
      else { task2Ref = property; task2Edited = nextRevision(task2Edited); }
    },
    editSnapshot(row: 1 | 2, formula: unknown) {
      if (row === 1) { task1Formula = formula; priceEdited = nextRevision(priceEdited); }
      else { task2Formula = formula; task2Edited = nextRevision(task2Edited); }
    },
    editHomeCover(value: "file" | "omitted" | "empty") {
      homeCover = value;
      homeEdited = nextRevision(homeEdited);
    },
    editNotes(text: string, title = notesTitle) {
      notesText = text;
      notesTitle = title;
      notesEdited = "2024-02-01T10:00:00.000Z";
    },
  };
}
