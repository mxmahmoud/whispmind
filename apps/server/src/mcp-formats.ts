import { z } from "zod";
import { BUTTON_COLORS, CALC_FUNCTIONS, DEFAULT_VALUE_TYPES, FILTER_GROUP_MAX_DEPTH, FILTER_GROUP_MAX_LEAVES, FILTER_OPERATORS_BY_KIND, FORM_FIELD_TYPES, OPTION_COLORS, type FilterKind, type PropertyType } from "@whispmind/shared";

/**
 * Settings that a tool of the MCP server takes and that are too large for the list of its tools, which some clients give to the model
 * before the first word: there each is named with a line about it (`brief`), and describe_format says all of it. What is taken is
 * checked as ever, by the schema the form here is written from.
 */
export const FORMAT_KINDS = ["view", "widget", "property", "automation", "block"] as const;
export type FormatKind = (typeof FORMAT_KINDS)[number];

/** An argument as it is announced, in place of all it takes, and where the rest is said. */
export interface Brief {
  kind: FormatKind;
  shown: z.ZodType;
}

const anything = z.record(z.string(), z.unknown());
const more = (kind: FormatKind) => ` All of it: describe_format, kind ${kind}.`;

export const VIEW_BRIEF: Brief = {
  kind: "view",
  shown: anything.describe(
    `Settings, by property ID: columns [{propertyId, width, hidden, wrap}], filters [{propertyId, operator, value}], filterMode, filterGroup, sorts [{propertyId, direction}], groupBy, dateProperty, calculations, rowLimit, cardSize, previewPropertyId, formatRules…${more("view")}`,
  ),
};
export const WIDGET_BRIEF: Brief = {
  kind: "widget",
  shown: anything.describe(
    `{kind, …}: databaseRows, chart, metric, progressBar and quoteOfDay with databaseId and viewId; calendarBlock and upcomingEvents with sources [{databaseId, propertyId, color}].${more("widget")}`,
  ),
};
export const PROPERTY_BRIEF: Brief = {
  kind: "property",
  shown: anything.describe(
    `Settings of the type: options [{id, name, color}]; currency, decimals; includeTime; prefix; databaseId (relation); relationPropertyId, targetPropertyId, rollupFunction (rollup); expression (formula). Of any type: description, pageVisibility, default.${more("property")}`,
  ),
};
/** One line for the three says where the rest is. */
export const AUTOMATION_BRIEFS = {
  trigger: {
    kind: "automation",
    shown: anything.describe(
      `{type, …}: row_added, row_removed, row_changed {propertyIds}, property_changed {propertyId, to}, date_reached {propertyId, offset, time}, schedule {frequency, interval, weekdays, monthDay, time, timeZone, startDate, endDate, alsoAt} or manual. All of it, and of steps and conditions: describe_format, kind automation.`,
    ),
  },
  steps: {
    kind: "automation",
    shown: z.array(anything).describe("1 to 20, in order: {type: add_row, databaseId, values}, {type: update_row, values} or {type: create_page, parentId, templateId, title, content}. Values by property ID, as texts."),
  },
  conditions: {
    kind: "automation",
    shown: z.array(anything).describe("Only if all hold, at most 5: {type: row, filter} or {type: weather, place, day, is, value}. On an update, left out keeps those saved and [] removes them."),
  },
} satisfies Record<string, Brief>;

type Json = Record<string, unknown>;

/** Forms that stand in several places: written once, under a name (FILTERS, LISTS). */
const FORMS: Readonly<Record<string, string>> = { "propertyId operator value": "Filter", "mode children": "FilterGroup" };
const LISTS: readonly [name: string, values: readonly string[]][] = [["Color", OPTION_COLORS], ["Calculation", CALC_FUNCTIONS]];
/** What a text looks like, for the patterns that say it least. */
const PATTERNS: Readonly<Record<string, string>> = { "^([01]\\d|2[0-3]):[0-5]\\d$": "HH:MM", "^\\d{4}-\\d{2}-\\d{2}$": "YYYY-MM-DD" };
/** Ids have at most this many characters, which nobody has to be told. */
const ID_MAX = 64;

const limits = (low: unknown, high: unknown, unit = "") => {
  const given = (n: unknown): n is number => typeof n === "number" && Math.abs(n) < Number.MAX_SAFE_INTEGER;
  if (given(low) && given(high)) return ` (${low} to ${high}${unit})`;
  return given(high) ? ` (at most ${high}${unit})` : given(low) ? ` (at least ${low}${unit})` : "";
};

/** What a schema takes, in the way of TypeScript: a fifth of what its JSON schema needs, and plain at a glance. */
export function writtenForm(schema: z.ZodType): string {
  const lists = new Set<string>();
  const write = (part: Json, indent: string): string => {
    if ("const" in part) return JSON.stringify(part.const);
    if (Array.isArray(part.enum)) {
      const [list] = LISTS.find(([, values]) => values.join() === (part.enum as unknown[]).join()) ?? [];
      if (list) lists.add(list);
      return list ?? part.enum.map((value) => JSON.stringify(value)).join(" | ");
    }
    const forms = (part.anyOf ?? part.oneOf) as Json[] | undefined;
    if (forms) {
      const written = forms.map((form) => write(form, indent));
      return written.some((form) => form.includes("\n")) ? written.map((form) => `\n${indent}| ${form}`).join("") : written.join(" | ");
    }
    if (part.type === "array") {
      const item = write(part.items as Json, indent);
      return `${item.includes("|") && !item.startsWith("{") ? `(${item})` : item}[]${limits(part.minItems, part.maxItems)}`;
    }
    if (part.type !== "object") {
      const { type, pattern, maxLength, minimum, maximum } = part;
      if (pattern) return `${String(type)} (${PATTERNS[String(pattern)] ?? String(pattern)})`;
      return `${String(type ?? "anything")}${maxLength === ID_MAX ? "" : limits(minimum, maximum ?? maxLength, maxLength ? " characters" : "")}`;
    }
    if (!part.properties) return `{ [name]: ${write((part.additionalProperties ?? {}) as Json, indent)} }`;
    const properties = part.properties as Record<string, Json>;
    const name = FORMS[Object.keys(properties).join(" ")];
    if (name) return name;
    const required = new Set(part.required as string[] | undefined);
    const inner = `${indent}  `;
    // What tells this form from others comes first.
    const entries = Object.entries(properties).sort(([, a], [, b]) => Number("const" in b) - Number("const" in a));
    const lines = entries.map(([key, value]) => `${key}${required.has(key) ? "" : "?"}: ${write(value, inner)}${value.default === undefined ? "" : ` = ${JSON.stringify(value.default)}`}${value.description ? `  // ${String(value.description)}` : ""}`);
    const line = `{ ${lines.join(", ")} }`;
    return line.length > 160 || line.includes("\n") || line.includes("  // ") ? `{\n${lines.map((text) => inner + text).join("\n")}\n${indent}}` : line;
  };
  const form = write(z.toJSONSchema(schema, { io: "input" }) as Json, "").trimStart();
  return [form, ...LISTS.filter(([name]) => lists.has(name)).map(([name, values]) => `${name}: ${values.map((value) => JSON.stringify(value)).join(" | ")}`)].join("\n");
}

/** The types of property behind each way of filtering (filterKind). */
const FILTERED: Readonly<Record<FilterKind, string>> = {
  text: "title, text, url, email, phone, place",
  number: "number, currency, percent, unique_id",
  date: "date, created_time, last_edited_time",
  checkbox: "checkbox",
  select: "select, status",
  multi_select: "multi_select",
  people: "person, created_by, last_edited_by",
  list: "relation, file",
};
const FILTERS = `Filter: { propertyId, operator, value }. FilterGroup: { mode: "and" | "or", children: [a Filter or a FilterGroup, …] }, at most ${FILTER_GROUP_MAX_DEPTH} deep and ${FILTER_GROUP_MAX_LEAVES} conditions in all.
Operators by type of property (a formula or a rollup takes those of its result):
${Object.entries(FILTER_OPERATORS_BY_KIND).map(([kind, operators]) => `- ${FILTERED[kind as FilterKind]}: ${operators.join(", ")}`).join("\n")}
A relation takes contains_id and not_contains_id too, with the id of one row. checked, unchecked, is_empty and is_not_empty take no value.
Values: a text, a number, a choice by name or id, a person by id or "me". Dates: 2026-11-15, today, tomorrow, yesterday, one_week_ago, one_week_from_now, one_month_ago, one_month_from_now; between takes 2026-11-01/2026-11-30; within takes this:week, past:7:day, next:2:month.`;

/**
 * An example for each kind, as the tools take it. A name between < and > stands for an id: of a property by its name, or of what it names.
 */
export const FORMAT_EXAMPLES = {
  view: {
    columns: [{ propertyId: "<Status>", width: 160 }, { propertyId: "<Notes>", hidden: true }],
    filters: [{ propertyId: "<Status>", operator: "is_not", value: "Done" }, { propertyId: "<Due>", operator: "within", value: "this:week" }],
    filterMode: "and",
    sorts: [{ propertyId: "<Due>", direction: "asc" }],
    groupBy: "<Status>",
    calculations: { "<Hours>": "sum" },
    rowLimit: 50,
  },
  widget: [
    { kind: "chart", databaseId: "<database>", chartType: "column", groupBy: "<Status>", measure: "<Hours>", fn: "sum" },
    { kind: "metric", databaseId: "<database>", property: "<Hours>", fn: "sum", label: "Hours", rules: [{ op: "gt", value: "40", color: "red" }] },
    { kind: "databaseRows", databaseId: "<database>", limit: 10, properties: ["<Due>", "<Status>"] },
    { kind: "calendarBlock", sources: [{ databaseId: "<database>", propertyId: "<Due>", color: "blue" }], mode: "week" },
  ],
  property: [
    { type: "select", config: { options: [{ id: "low", name: "Low", color: "gray" }, { id: "high", name: "High", color: "red" }], default: "low" } },
    { type: "number", config: { decimals: 1, description: "Hours it is likely to take" } },
    { type: "date", config: { includeTime: true, default: { kind: "today", plusDays: 7 } } },
    { type: "formula", config: { expression: 'prop("Hours") * 60', formulaFormat: "number", decimals: 0 } },
  ],
  automation: [
    {
      trigger: { type: "property_changed", propertyId: "<Status>", to: "<Done>" },
      conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: "<Hours>", operator: "gt", value: 2 }] } }],
      steps: [{ type: "update_row", values: { "<Notes>": "Finished on {{today}}" } }],
    },
    {
      trigger: { type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Europe/Berlin", startDate: "2027-01-04" },
      steps: [{ type: "add_row", databaseId: "<database>", values: { "<Name>": "Plan the week of {{today}}", "<Due>": "{{today}}" } }],
    },
  ],
} as const;

/** Blocks that Markdown can't write: what each is, and one of them. */
export const BLOCK_EXAMPLES: readonly { about: string; example: Json }[] = [
  {
    about: "columns: blocks side by side, two or more columns. width is a share of the row (all of them add up to 1); keepRow: true keeps them side by side on a phone.",
    example: { type: "columns", content: [{ type: "column", attrs: { width: 0.6 }, content: [{ type: "paragraph", content: [{ type: "text", text: "Left" }] }] }, { type: "column", attrs: { width: 0.4 }, content: [{ type: "paragraph" }] }] },
  },
  { about: "countdown: the days to a date, or to a time on it (2027-03-20T18:00).", example: { type: "countdown", attrs: { target: "2027-03-20", label: "Opening" } } },
  { about: `habitTracker: a year of days to tick; days has those ticked. color: ${OPTION_COLORS.join(", ")}.`, example: { type: "habitTracker", attrs: { name: "Read", days: ["2027-01-04"], color: "green" } } },
  { about: "progressBar: of the year, month, week or day that goes by (mode), or by hand (mode manual, with value and goal). Of a database: create_dashboard_widget.", example: { type: "progressBar", attrs: { mode: "manual", label: "Pages read", value: 120, goal: 300 } } },
  { about: 'clock: the time in a time zone, "" for the reader\'s own.', example: { type: "clock", attrs: { timeZone: "Europe/Paris", label: "Paris", seconds: false } } },
  { about: "pomodoro: a timer, in minutes.", example: { type: "pomodoro", attrs: { work: 25, rest: 5, longRest: 15, rounds: 4 } } },
  { about: "weather: the forecast of a place.", example: { type: "weather", attrs: { city: "Paris", latitude: 48.85, longitude: 2.35 } } },
  { about: "imageCarousel: images that take turns, by their addresses (/api/attachments/<id> for a file here); interval in seconds, 0 for by hand.", example: { type: "imageCarousel", attrs: { images: ["https://example.com/pool.jpg"], interval: 5, ratio: "16 / 9" } } },
  { about: "tasksList: the reader's open to-dos. recentPages, favoritesList and tableOfContents take nothing.", example: { type: "tasksList", attrs: { limit: 5 } } },
  {
    about: `buttonBlock: a button that does its steps, after a form if it has one. steps: those of an automation (kind automation), or {type: open, url}. A form's answers are {{form.<label>}} in the steps. Fields: id, label, required, options (the choices of a select), type: ${FORM_FIELD_TYPES.join(", ")}. color: ${BUTTON_COLORS.join(", ")}. Steps that call an address or tell people are set up in the app.`,
    example: {
      type: "buttonBlock",
      attrs: {
        config: {
          label: "Report a fault",
          color: "blue",
          form: { title: "What is broken?", fields: [{ id: "what", label: "What", type: "text", required: true }, { id: "where", label: "Where", type: "select", options: ["Pool", "Lobby"] }] },
          steps: [{ type: "add_row", databaseId: "<database>", values: { "<Name>": "{{form.What}}", "<Notes>": "{{form.Where}}" } }],
        },
      },
    },
  },
  { about: "A date within a line, as people write it with @.", example: { type: "paragraph", content: [{ type: "text", text: "Ready by " }, { type: "dateMention", attrs: { date: "2027-01-15" } }] } },
  {
    about: `Color: of a block (paragraph, heading, listItem, taskItem, blockquote, callout, details) a name as above, or with -bg behind it for the background; of words, the marks textColor and highlight.`,
    example: { type: "paragraph", attrs: { color: "yellow-bg" }, content: [{ type: "text", text: "Note", marks: [{ type: "textColor", attrs: { color: "red" } }] }] },
  },
];

const examples = (list: readonly unknown[]) => `${list.length > 1 ? "Examples" : "Example"} (<…> stands for an id):\n${list.map((one) => JSON.stringify(one)).join("\n")}`;

/** What describe_format answers: fixed text of the server, whoever asks. `schemas` are those the tools check with. */
export function describeFormat(
  kind: FormatKind,
  schemas: { view: z.ZodType; widget: z.ZodType; property: z.ZodType; automation: z.ZodType; settingsOf: (type: PropertyType) => readonly string[] },
): string {
  switch (kind) {
    case "view":
      return [
        "config of create_database_view, update_database_view, create_linked_database_view, add_linked_database_view and update_linked_database_view. All of it may be left out. An update keeps what isn't given; a list that is given takes the place of the one there. Property IDs: get_database_schema.",
        writtenForm(schemas.view),
        "filterGroup takes the place of filters with filterMode; simpleFilters always count besides. groupBy puts a table or a board into groups, dateProperty (date, created_time or last_edited_time) the rows into a calendar or a timeline, and previewPropertyId (a file property) pictures into a gallery. bodyPreview: excerpt in a list or gallery, full in a list. Keys of calculations are property IDs.",
        FILTERS,
        examples([FORMAT_EXAMPLES.view]),
      ].join("\n\n");
    case "widget":
      return [
        "config of create_dashboard_widget. viewId: a saved view of the database, whose rows alone count. update_dashboard_widget takes the same with every key but kind left out at will: what isn't given stays. Of the retired stat tile it can change databaseId, viewId, calc, propertyId, ratio, label and format, or make it a metric.",
        writtenForm(schemas.widget),
        "groupBy, property, dateProp and the like are property IDs (get_database_schema). measure: count, or the ID of a numeric property.",
        examples(FORMAT_EXAMPLES.widget),
      ].join("\n\n");
    case "property": {
      const types = ["select", "multi_select", "status", "number", "currency", "percent", "date", "unique_id", "relation", "rollup", "formula"] as const satisfies readonly PropertyType[];
      const plain = DEFAULT_VALUE_TYPES.filter((type) => !(types as readonly string[]).includes(type));
      return [
        "config of create_database_property and update_database_property, all of it optional. Settings of each type; another is refused:",
        `${types.map((type) => `- ${type}: ${schemas.settingsOf(type).join(", ")}`).join("\n")}\n- ${plain.join(", ")}: default\n- any type: description; any but the title: pageVisibility`,
        writtenForm(schemas.property),
        "options is the whole list: send those that stay with their ids, as get_database_schema gives them. The id of a new one is yours to choose. A status option also has its group. A relation takes only databaseId, when it is made. A rollup follows relationPropertyId, a relation of this database, and reads targetPropertyId, a property of the other one; rollupFilter keeps only some of its rows, and rollupDateProperty is for latest_value and earliest_value. formulaFormat percent_ratio shows 0.25 as 25 %. default: null removes it.",
        FILTERS,
        examples(FORMAT_EXAMPLES.property),
      ].join("\n\n");
    }
    case "automation":
      return [
        "trigger, conditions and steps of create_database_automation and update_database_automation.",
        writtenForm(schemas.automation),
        `Triggers:
- row_added. row_removed: moved to the trash; steps read its last values and can't change it. row_changed: any column that a person fills in, or one of propertyIds.
- property_changed: with to, only when it becomes that: the id of a choice, "true" or "false", a text.
- date_reached: when the date in propertyId comes, offset before it. A day without a time counts at time, 09:00 if that is left out.
- schedule: every interval days, weeks (on weekdays) or months (on monthDay) from startDate to endDate. alsoAt: further times, on the same days, or with a frequency of their own on days of their own. Of times missed while the server was off, the last one is caught up within 24 h.
- manual: only when the person it runs as starts it in the app.
from, of the triggers about a row: counts only changes made by these. agent is you.
A schedule and manual have no row: no condition row, and no step update_row.
Conditions: a row's filter is a FilterGroup; weather asks the forecast of a place, day days ahead, and the last three compare degrees Celsius with value.`,
        `Steps: values by property ID, as texts: a choice by name, a date as 2027-01-15, several things with commas. parentId null: under the row, or under the database when there is no row.
Texts may hold {{today}}, {{now}}, {{row.<name of a column>}} and {{= formula }}. On a schedule also {{calc.<viewId>.<propertyId>.<function>}}, a calculation over the rows of that view (${CALC_FUNCTIONS.filter((fn) => fn !== "count_all").join(", ")}), and {{calc.<viewId>.count_all}} for their number; empty when the view has no rows.
Steps that call an address, open a link, tell people, add to a page or ask the AI are set up in the app.`,
        FILTERS,
        examples(FORMAT_EXAMPLES.automation),
      ].join("\n\n");
    case "block":
      return [
        'Blocks that Markdown can\'t write, for `content` of create_page, append_to_page, replace_page_content and add_database_row: {"type": "doc", "content": [ …blocks ]}. Text: {"type": "paragraph", "content": [{"type": "text", "text": "…"}]}; read_page with format json shows how any other block looks. An attribute that a block doesn\'t have is named in the answer (unknownAttributes) and does nothing.',
        "Charts, figures, rows, calendars and events of a database: create_dashboard_widget. A view of a database: create_linked_database_view. A map: create_map_block. They go into a column by its id.",
        ...BLOCK_EXAMPLES.map(({ about, example }) => `${about}\n${JSON.stringify(example)}`),
        "<…> stands for an id.",
      ].join("\n\n");
  }
}
