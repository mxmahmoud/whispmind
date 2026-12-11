/** Synthetic saved views shared by conversion and later HTTP import fixtures. */
const mixedFilter = { and: [
  { property: "score", number: { greater_than: 2 } },
  { or: [
    { property: "Status", status: { equals: "Todo" } },
    { property: "score", number: { greater_than: 7 } },
  ] },
] } as const;

/** The same expression with a predicate that has no native equivalent: it can only be omitted as a whole. */
const unsupportedFilter = { and: [
  { property: "score", number: { greater_than: 2 } },
  { or: [
    { property: "Status", status: { equals: "Todo" } },
    { property: "score", number: { greater_than: 7 } },
    { property: "Missing", number: { greater_than: 1 } },
  ] },
] } as const;

export const viewFixture = {
  mixedFilter,
  properties: [
    { id: "title", name: "Name", type: "title" },
    { id: "score", name: "Score", type: "number" },
    { id: "status", name: "Status", type: "status", options: [{ id: "todo", name: "Todo" }, { id: "done", name: "Done" }], groups: [{ name: "To-do" }, { name: "Complete" }] },
    { id: "date", name: "Due", type: "date" },
    { id: "files", name: "Images", type: "files" },
  ],
  views: [
    {
      object: "view", id: "10000000-0000-4000-8000-000000000001",
      parent: { type: "database_id", database_id: "20000000-0000-4000-8000-000000000001" },
      data_source_id: "30000000-0000-4000-8000-000000000001",
      name: "Scored tasks", type: "table",
      filter: { and: [{ property: "score", number: { greater_than: 2 } }, { property: "Status", status: { equals: "Todo" } }] },
      sorts: [{ property: "score", direction: "descending" }],
      configuration: { type: "table", properties: [
        { property_id: "title", visible: true, width: 260 },
        { property_id: "Score", visible: true, width: 110 },
        { property_id: "status", visible: false },
      ] },
    },
    {
      object: "view", id: "10000000-0000-4000-8000-000000000002",
      parent: { type: "database_id", database_id: "20000000-0000-4000-8000-000000000002" },
      data_source_id: "30000000-0000-4000-8000-000000000001",
      name: "Mixed conditions", type: "gallery",
      filter: unsupportedFilter,
      sorts: [{ property: "score", direction: "ascending" }, { property: "Missing", direction: "descending" }],
      configuration: { type: "gallery", properties: [
        { property_id: "title", visible: true }, { property_id: "score", visible: false },
      ], cover: { type: "property", property_id: "files" }, cover_size: "large" },
    },
    {
      object: "view", id: "10000000-0000-4000-8000-000000000003",
      parent: { type: "database_id", database_id: "20000000-0000-4000-8000-000000000002" },
      data_source_id: "30000000-0000-4000-8000-000000000001",
      name: "Schedule", type: "calendar", filter: null, sorts: null,
      configuration: { type: "calendar", date_property_id: "date", view_range: "week", properties: [
        { property_id: "title", visible: true }, { property_id: "score", visible: false },
      ] },
    },
    {
      object: "view", id: "10000000-0000-4000-8000-000000000004",
      parent: { type: "database_id", database_id: "20000000-0000-4000-8000-000000000001" },
      data_source_id: "30000000-0000-4000-8000-000000000001",
      name: "Mixed ordinary table", type: "table", filter: unsupportedFilter,
      sorts: [{ property: "score", direction: "descending" }],
      configuration: { type: "table", properties: [
        { property_id: "title", visible: true, width: 280 },
        { property_id: "status", visible: false, width: 140 },
        { property_id: "score", visible: true, width: 100 },
      ] },
    },
    {
      object: "view", id: "10000000-0000-4000-8000-000000000005",
      parent: { type: "database_id", database_id: "20000000-0000-4000-8000-000000000002" },
      data_source_id: "30000000-0000-4000-8000-000000000001",
      name: "Mixed linked table", type: "table", filter: unsupportedFilter,
      sorts: [{ property: "score", direction: "ascending" }],
      configuration: { type: "table", properties: [
        { property_id: "title", visible: true, width: 240 },
        { property_id: "Score", visible: false, width: 180 },
        { property_id: "status", visible: true, width: 200 },
      ] },
    },
  ],
  // Independent source oracle: score > 2 AND (status = Todo OR score > 7) selects A and D.
  rows: [
    { title: "A", score: 5, status: "todo" },
    { title: "B", score: 4, status: "done" },
    { title: "C", score: 1, status: "todo" },
    { title: "D", score: 9, status: "done" },
    { title: "E", score: null, status: "todo" },
  ],
  expectedMixedRows: ["A", "D"],
} as const;
