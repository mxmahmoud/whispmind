import { z } from "zod";
import { AI_TASK_DEPTHS } from "./ai.js";
import { parseNaturalDate } from "./dates.js";
import { isTick } from "./yesno.js";

/**
 * Buttons: a block in pages, or a column in databases, that runs steps when clicked, optionally after a form.
 * Texts in steps may hold variables between double braces, e.g. {{today}} or {{form.Amount}}: see buttonVariables.
 */

/** Text that may hold variables. */
const template = z.string().max(5000);

// New step types go at the end: the MCP server picks the ones it offers by their place (mcp.ts).
export const BUTTON_STEP_TYPES = ["add_row", "update_row", "create_page", "open", "webhook", "notify", "append_page", "ai"] as const;
export type ButtonStepType = (typeof BUTTON_STEP_TYPES)[number];

/** A notify step tells at most this many people, from at most NOTIFY_TARGETS_MAX targets. */
export const NOTIFY_RECIPIENTS_MAX = 20;
export const NOTIFY_TARGETS_MAX = 3;
/** Notices a person gets from steps in an hour, at most; more are held back and noted in the run. */
export const NOTIFY_PER_HOUR = 30;
export const NOTIFY_TITLE_MAX = 200;
export const NOTIFY_BODY_MAX = 1000;

/**
 * Who a notify step tells:
 * - `runner`: the person the steps run as (the author of an automation, or whoever clicks a button);
 * - `people`: the people in a column of the current row; when it is empty, the runner (`fallback: "runner"`) or nobody;
 * - `users`: people chosen by name.
 */
export const notifyTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("runner") }),
  z.object({ kind: z.literal("people"), propertyId: z.string().min(1).max(64), fallback: z.enum(["runner", "none"]).default("none") }),
  z.object({ kind: z.literal("users"), userIds: z.array(z.string().min(1).max(64)).min(1).max(NOTIFY_RECIPIENTS_MAX) }),
]);
export type NotifyTarget = z.infer<typeof notifyTargetSchema>;

const id = z.string().min(1).max(64);

/** An AI step's instructions, the domains its web search keeps to, the values it works out and the rows it adds, at most. */
export const AI_STEP_INSTRUCTIONS_MAX = 5000;
export const AI_STEP_DOMAINS_MAX = 20;
export const AI_STEP_FIELDS_MAX = 10;
export const AI_STEP_ROWS_MAX = 10;
/** The pages and the databases an AI step's author may choose for it to read, at most. */
export const AI_STEP_PAGES_MAX = 5;
export const AI_STEP_DATABASES_MAX = 3;
/** The web pages an AI step's author may name for it to read at every run, and the characters of an address, at most. */
export const AI_STEP_ADDRESSES_MAX = 5;
export const AI_STEP_ADDRESS_MAX = 2048;
/** Rows looked for by kind (AiStepOutput rows `each`): the choices of a column looked for one by one, and the rows of a run, at most. */
export const AI_STEP_KINDS_MAX = 10;
export const AI_STEP_ROWS_ALL_MAX = 30;
/** Rows there already that a run rates anew, and the characters of a reason, at most. */
export const AI_STEP_RATED_MAX = 60;
export const AI_STEP_REASON_MAX = 200;
/** How many days ahead rows may be held to (AiStepOutput rows `within`), at most: a year. */
export const AI_STEP_WITHIN_MAX = 366;
/** The kinds of values an AI step works out. */
export const AI_STEP_FIELD_TYPES = ["text", "number", "date", "url", "boolean"] as const;
export type AiStepFieldType = (typeof AI_STEP_FIELD_TYPES)[number];

/** How many rows a kind may get when so many kinds are looked for. */
export const rowsEachMax = (kinds: number): number => Math.max(1, Math.min(AI_STEP_ROWS_MAX, Math.floor(AI_STEP_ROWS_ALL_MAX / Math.max(1, kinds))));

/**
 * Rows looked for by kind: up to `max` for each choice of a column (select or multi_select). `optionIds`: the ones chosen; left out:
 * all the column has when the routine runs, those added later too (the first AI_STEP_KINDS_MAX).
 */
export const aiStepEachSchema = z.object({
  propertyId: id,
  optionIds: z.array(id).min(1).max(AI_STEP_KINDS_MAX).optional(),
});
export type AiStepEach = z.infer<typeof aiStepEachSchema>;

/**
 * Rates the rows it adds, and at each run those there already, by what the owner likes: 0 to 100 in a number column. The other
 * settings are left out when they aren't used.
 */
export const aiStepRateSchema = z.object({
  /** The number column. */
  propertyId: id,
  /** A text column for one short reason. */
  reasonId: id.optional(),
  /** The view whose rows are rated anew. Left out: all rows that aren't over. */
  viewId: id.optional(),
  /** The date column after which a row is over, and sinks to 0. Left out: none is ever over. */
  overId: id.optional(),
  /** What the owner marked as liked or not: choices of a select or status column. */
  marks: z.object({ propertyId: id, liked: z.array(id).max(20), disliked: z.array(id).max(20) }).optional(),
  /** Of the rows there already only those without a rating are rated: new ones, and those whose number was taken out. Left out: at each run. */
  onlyNew: z.literal(true).optional(),
});
export type AiStepRate = z.infer<typeof aiStepRateSchema>;

/**
 * What an AI step gives the steps after it:
 * - `text`: {{ai.text}};
 * - `fields`: named values, {{ai.field.<name>}};
 * - `rows`: up to `max` rows added to a database. The model fills in the columns it can; `values` are the author's
 *   own, for the columns they set themselves (texts with variables, as in the step that adds a row). With `each`, `max`
 *   is the number for each kind.
 *
 * What was chosen beside that is written as true or a number, or left out, and never filled in with a default: a step of before stays
 * the step it was, and an older app that drops it has the routine run as without.
 */
export const aiStepOutputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    /** Nothing to report is a result too: the run ends without a word, and the steps after it don't run. */
    mayBeEmpty: z.literal(true).optional(),
  }),
  z.object({
    kind: z.literal("fields"),
    fields: z
      .array(z.object({ name: z.string().trim().min(1).max(60), type: z.enum(AI_STEP_FIELD_TYPES).default("text"), hint: z.string().max(300).default("") }))
      .min(1)
      .max(AI_STEP_FIELDS_MAX),
  }),
  z.object({
    kind: z.literal("rows"),
    databaseId: id,
    max: z.number().int().min(1).max(AI_STEP_ROWS_MAX).default(5),
    values: z.record(z.string(), template).default({}),
    // Left out when nothing was chosen, never filled in with a default (as sources.pages): steps of before stay as they are.
    each: aiStepEachSchema.optional(),
    rate: aiStepRateSchema.optional(),
    /** Only rows whose date begins within so many days from the day of the run; those without a date stay. */
    within: z.number().int().min(1).max(AI_STEP_WITHIN_MAX).optional(),
    /** A story that is there already, or found twice, is one also when each comes from the page of another website. */
    oneStory: z.literal(true).optional(),
  }),
]);
export type AiStepOutput = z.infer<typeof aiStepOutputSchema>;

/** What an AI step reads: all of it reaches the model as data, never as instructions. */
export const aiStepSourcesSchema = z.object({
  /** The row that set the automation off: its cells and its page's text. */
  row: z.boolean().default(false),
  /** A url column of that row whose address is read (unless the row came from a form). Needs the web. */
  rowUrl: id.nullable().default(null),
  /** The rows of a view. */
  viewId: id.nullable().default(null),
  /** The pages the automation's author can read. */
  workspace: z.boolean().default(false),
  /** A web search, and the pages found. */
  web: z.boolean().default(false),
  /** The only domains the web search and `rowUrl` read, when there are some. */
  domains: z.array(z.string().trim().min(1).max(300)).max(AI_STEP_DOMAINS_MAX).default([]),
  // The two below are left out when nothing was chosen, never filled in with a default: steps saved before they existed
  // stay as they are, and an older client that drops them narrows what the run reads.
  /** Pages the author chose; `subpages`: with the pages under them, those added later too. */
  pages: z
    .array(z.object({ id, subpages: z.boolean().default(false) }))
    .max(AI_STEP_PAGES_MAX)
    .optional(),
  /** Databases the author chose: all their rows, or those of one view. */
  databases: z
    .array(z.object({ id, viewId: id.nullable().default(null) }))
    .max(AI_STEP_DATABASES_MAX)
    .optional(),
  /** What the owner wrote about themselves (My account) is given too. Written as true or left out, never as false. */
  about: z.boolean().optional(),
  /**
   * Web pages the author named, by their addresses: read at every run, whatever the search finds, while `web` is on. Left out when
   * there are none, as the pages and databases above: an older client that drops the list has the run read fewer pages,
   * never more. The server checks each address when the step is saved (ai-step.ts); nothing else ever adds one.
   */
  addresses: z.array(z.string().trim().min(1).max(AI_STEP_ADDRESS_MAX)).max(AI_STEP_ADDRESSES_MAX).optional(),
});
export type AiStepSources = z.infer<typeof aiStepSourcesSchema>;
export const NO_AI_SOURCES: AiStepSources = { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] };

export const buttonStepSchema = z.discriminatedUnion("type", [
  /** Adds a row to a database: cell values by column id, and optionally page content (Markdown). */
  z.object({
    type: z.literal("add_row"),
    databaseId: z.string().min(1).max(64),
    values: z.record(z.string(), template).default({}),
    content: template.optional(),
    open: z.boolean().default(false),
  }),
  /** Changes cells of the current row (a button column, or a button in a row's page). */
  z.object({ type: z.literal("update_row"), values: z.record(z.string(), template).default({}) }),
  /** Creates a page inside a page (the current one when parentId is null), from a template or not. */
  z.object({
    type: z.literal("create_page"),
    parentId: z.string().min(1).max(64).nullable().default(null),
    templateId: z.string().min(1).max(64).nullable().default(null),
    title: template.default(""),
    content: template.optional(),
    open: z.boolean().default(false),
  }),
  /** Opens a page (/page/…) or a link (https://…). */
  z.object({ type: z.literal("open"), url: template }),
  /** Sends a POST request with JSON: the given body, or the button's context (user, page, row, form). */
  z.object({ type: z.literal("webhook"), url: template, body: template.optional() }),
  /**
   * Tells people, in their notification feed, on their devices and by e-mail, about the current page or row. Each is
   * told only if they can read it, and never about their own change. An empty title: the page's name.
   */
  z.object({
    type: z.literal("notify"),
    to: z.array(notifyTargetSchema).min(1).max(NOTIFY_TARGETS_MAX),
    title: z.string().max(NOTIFY_TITLE_MAX).default(""),
    body: z.string().max(NOTIFY_BODY_MAX).optional(),
    /** "changed": only when the run wrote something. Left out: always. */
    when: z.enum(["always", "changed"]).optional(),
    /**
     * In the notification feed only: nothing on devices, no e-mail. Written as true or left out, never as false, so that
     * a step rebuilt from a form equals the one stored.
     */
    quiet: z.boolean().optional(),
    /**
     * In a routine: while the notice before is unread and of the same day, the new one keeps what it said below its own text,
     * instead of taking its place without a word. Written as true or left out, as `quiet`.
     */
    daily: z.literal(true).optional(),
  }),
  /** Adds text (Markdown) at the end of a page: the current page or row when pageId is null. */
  z.object({ type: z.literal("append_page"), pageId: z.string().min(1).max(64).nullable().default(null), content: template }),
  /**
   * Has an AI run carry out the author's instructions, then goes on with the steps after it, which may use what it
   * worked out: {{ai.text}}, {{ai.field.<name>}}, {{ai.count}} (rows added) and {{ai.sources}}. In automations only,
   * as their first step (see aiStepProblem). `depth` "checked" adds a review and a correction.
   */
  z.object({
    type: z.literal("ai"),
    /** The author's text. Only {{today}} and {{now}} are filled in: what a row holds never becomes an instruction. */
    instructions: z.string().trim().min(1).max(AI_STEP_INSTRUCTIONS_MAX),
    sources: aiStepSourcesSchema.default(NO_AI_SOURCES),
    depth: z.enum(AI_TASK_DEPTHS).default("quick"),
    output: aiStepOutputSchema.default({ kind: "text" }),
  }),
]);
export type ButtonStep = z.infer<typeof buttonStepSchema>;
export type AiStep = Extract<ButtonStep, { type: "ai" }>;
export type NotifyStep = Extract<ButtonStep, { type: "notify" }>;

/**
 * Whether steps tell people something. Such steps can only be set up by members, in the app: not by guests, nor with
 * an API token (a script or an agent never decides on its own whom the server notifies).
 */
export const notifiesPeople = (steps: readonly { type: string }[] | undefined): boolean => !!steps?.some((s) => s.type === "notify");

/** Whether steps have an AI run work something out: set up by members, in the app, where administrators allow it. */
export const usesAi = (steps: readonly { type: string }[] | undefined): boolean => !!steps?.some((s) => s.type === "ai");

/** The variables an AI step's instructions may hold. */
export const AI_INSTRUCTION_VARIABLES = ["today", "now"] as const;

/**
 * What an automation's AI step can't be, or null: it is the first step and the only one of its kind (`place`), its
 * instructions hold no other variable than today's date and time (`variables`: a row's or a form's text would be read
 * as an instruction), and its values have names of their own, that a variable can hold (`names`).
 */
export function aiStepProblem(steps: readonly ButtonStep[]): "place" | "variables" | "names" | null {
  if (!usesAi(steps)) return null;
  const [step, ...rest] = steps;
  if (step?.type !== "ai" || usesAi(rest)) return "place";
  const named = [...step.instructions.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[1]!.trim().toLowerCase());
  if (named.some((name) => !(AI_INSTRUCTION_VARIABLES as readonly string[]).includes(name))) return "variables";
  if (step.output.kind === "fields") {
    const names = step.output.fields.map((f) => f.name.toLowerCase());
    if (names.some((name) => /[{}]/.test(name)) || new Set(names).size < names.length) return "names";
  }
  return null;
}

export const FORM_FIELD_TYPES = ["text", "long_text", "number", "date", "select", "checkbox", "person", "file"] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

/** The files that go with one answer to a form, all its questions together, at most. */
export const FORM_FILES_MAX = 10;

/** The characters of a choice typed in a question, and how many of them there are; and the choices that one answer holds, at most. */
const FORM_OPTION_MAX = 100;
const FORM_OPTIONS_MAX = 100;
export const FORM_CHOICES_MAX = 100;

/** A column whose choices a question offers (choiceKindOf): its options, or the rows that a relation leads to. */
export const choiceSourceSchema = z.object({ databaseId: id, propertyId: id });
export type ChoiceSource = z.infer<typeof choiceSourceSchema>;

export const formFieldSchema = z
  .object({
    id: z.string().min(1).max(64),
    label: z.string().trim().min(1).max(100),
    type: z.enum(FORM_FIELD_TYPES),
    required: z.boolean().default(false),
    /**
     * select: the choices. With a `source` that has options, their names as the button was saved: what an app offers that doesn't know
     * the setting. The server goes by the source.
     */
    options: z.array(z.string().trim().min(1).max(FORM_OPTION_MAX)).max(FORM_OPTIONS_MAX).optional(),
    // The three below are left out when they aren't used, never filled in with a default: questions of before stay as they are stored.
    /** select: the choices are those of a column, read as the form opens and again as the answer comes. */
    source: choiceSourceSchema.optional(),
    /** select: an answer may hold several choices. */
    multiple: z.boolean().optional(),
    /** What the question starts with: every choice ticked (a select with `multiple`), or the day it is for whoever fills it in (a date). */
    default: z.enum(["all", "today"]).optional(),
  })
  .refine((field) => field.type === "select" || (!field.source && !field.multiple), { error: "Only a question with choices takes them from a column, or several of them" })
  .refine((field) => !field.default || (field.default === "today" ? field.type === "date" : !!field.multiple), {
    error: "Only a date starts with today, and only several choices all ticked",
  });
export type FormField = z.infer<typeof formFieldSchema>;

/** The names of a column's options as a question can store them for apps that don't know its `source`: those that fit, the first ones. */
export const storedChoices = (options: readonly { name: string }[]): string[] =>
  [...new Set(options.map(({ name }) => name.trim()))].filter((name) => name && name.length <= FORM_OPTION_MAX).slice(0, FORM_OPTIONS_MAX);

/** A choice that a question offers: an option of a column, or a row (`icon`). */
export interface ButtonChoice {
  id: string;
  name: string;
  icon?: string | null;
}

/** POST /api/buttons/choices. */
export interface ButtonChoices {
  kind: "options" | "rows";
  choices: ButtonChoice[];
  /** There are more rows than these. */
  more: boolean;
}

export const BUTTON_COLORS = ["default", "blue", "green", "orange", "red", "purple"] as const;
export type ButtonColor = (typeof BUTTON_COLORS)[number];

/** Where a button in a page stands: on a line of its own, beside the button before it, or as a tile, three to a line. */
export const BUTTON_LAYOUTS = ["line", "inline", "tile"] as const;
export type ButtonLayout = (typeof BUTTON_LAYOUTS)[number];

export const BUTTON_LABEL_MAX = 100;
export const BUTTON_STEPS_MAX = 20;
export const BUTTON_FORM_TITLE_MAX = 200;
export const BUTTON_FORM_FIELDS_MAX = 30;

export const buttonConfigSchema = z.object({
  label: z.string().max(BUTTON_LABEL_MAX).default(""),
  color: z.enum(BUTTON_COLORS).default("default"),
  // Left out when nothing was chosen (a line of its own), never filled in with a default: settings of before stay as they are.
  layout: z.enum(BUTTON_LAYOUTS).optional(),
  steps: z
    .array(buttonStepSchema)
    .max(BUTTON_STEPS_MAX)
    .refine((steps) => !usesAi(steps), { error: "An AI step only runs in an automation" })
    .default([]),
  /** Filled in before the steps run; its answers are {{form.<label>}}. */
  form: z
    .object({
      title: z.string().max(BUTTON_FORM_TITLE_MAX).default(""),
      fields: z.array(formFieldSchema).min(1).max(BUTTON_FORM_FIELDS_MAX),
    })
    .nullable()
    .default(null),
});
export type ButtonConfig = z.infer<typeof buttonConfigSchema>;
/** Settings as written, before defaults are filled in. */
export type ButtonConfigInput = z.input<typeof buttonConfigSchema>;

export const emptyButtonConfig = (): ButtonConfig => ({ label: "", color: "default", steps: [], form: null });

/** Local date and time of the person clicking, so that {{today}} is their day. */
const localNow = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

/** Where a button is. */
const buttonPlace = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("block"), pageId: z.string().min(1), blockId: z.string().min(1) }),
  z.object({ kind: z.literal("column"), databaseId: z.string().min(1), propertyId: z.string().min(1), rowId: z.string().min(1) }),
]);

/**
 * The choices of a question of a button's form: of rows those whose names hold `q`, from the `offset`th on, or, with `ids`, which of
 * these are still there.
 */
export const buttonChoicesInput = z.object({
  source: buttonPlace,
  fieldId: z.string().min(1).max(64),
  q: z.string().max(200).default(""),
  offset: z.number().int().min(0).max(1_000_000).default(0),
  ids: z.array(z.string().max(64)).max(FORM_CHOICES_MAX).optional(),
});

export const runButtonInput = z.object({
  source: buttonPlace,
  /** Answers to the form, by field id; a choice of a column by its id, or an option's name. */
  form: z.record(z.string(), z.unknown()).default({}),
  now: localNow,
});
export type RunButtonInput = z.infer<typeof runButtonInput>;

export interface RunButtonResult {
  /** Where to go next (a page or a link), if a step asked for it. */
  open: string | null;
  /** Pages and rows the steps made. */
  created: { id: string; title: string }[];
  /** What went differently without failing (e.g. people not notified, over the hourly limit); absent when nothing did. */
  notes?: string[];
  /**
   * Where the files of the form go: for each question that asked for some, the Files columns of the rows the steps added. The answer to
   * such a question holds the names alone. Whoever asked sends the files themselves, as to any row. Absent when there are none.
   */
  files?: { fieldId: string; rowId: string; databaseId: string; propertyId: string }[];
}

/** The variables an AI step gives the steps after it; `ai.field.` is followed by a value's name. */
export const AI_STEP_VARIABLES = ["ai.text", "ai.count", "ai.sources"] as const;

/**
 * {{result}} in the title or text of a notify step: what the run did ("3 new rows in Ideas"), written by the app from
 * its counts, in the owner's language. Empty when nothing was written; never text of a model.
 */
export const RESULT_VARIABLE = "result";

/** The variables offered in steps, for the editor's suggestions. `row.` and `form.` are followed by a name. */
export const BUTTON_VARIABLES = ["today", "now", "user", "user.email", "me", "page.title", "page.url", "row.title", "created.url", "created.title"] as const;

/**
 * {{calc.<viewId>.<propertyId>.<function>}} in a step's text: a calculation over the rows of a database view, filtered as
 * the view is, like a column calculation of a table (e.g. sum, average, count_values). `{{calc.<viewId>.count_all}}` counts rows.
 */
export function parseCalcVariable(name: string): { viewId: string; propertyId: string | null; fn: string } | null {
  const m = /^calc\.([^.{}\s]+)\.(?:([^.{}\s]+)\.)?([a-z_]+)$/i.exec(name.trim());
  return m ? { viewId: m[1]!, propertyId: m[2] ?? null, fn: m[3]!.toLowerCase() } : null;
}

/** Names of the {{calc.…}} variables in a text, in order, without the spaces around them. */
export function calcVariables(text: string): string[] {
  // Read like fillTemplate's variables, the name trimmed afterwards: spaces matched by the pattern on both sides of a
  // part that also takes spaces made a long run of spaces after "{{calc." very slow to reject.
  return [...text.matchAll(/\{\{([^{}]+)\}\}/g)].map((m) => m[1]!.trim()).filter((name) => /^calc\./i.test(name));
}

/**
 * Every text of these steps, wherever it stands in them. Variables are looked for in each of them and never in the steps as
 * JSON, where a line break or a tab in the braces is a backslash and a letter: fillTemplate would fill in what wasn't seen.
 */
export const textsOf = (value: unknown): string[] =>
  typeof value === "string" ? [value] : value !== null && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [];

/** {{= formula}} in a step's text: computed on the row the step runs for (its columns read with prop("…")). */
export const FORMULA_TEMPLATE = /\{\{\s*=([^{}]*?)\}\}/g;

/** The variable that a text is, with nothing beside it, by its name; null for any other text. */
export const variableAlone = (text: string): string | null => /^\{\{([^{}]+)\}\}$/.exec(text.trim())?.[1]!.trim() ?? null;

/** Replaces {{variables}} in a text; unknown ones become empty. `escape` adapts values (e.g. to sit inside JSON). */
export function fillTemplate(text: string, vars: Record<string, string>, escape: (v: string) => string = (v) => v): string {
  // Spaces around the name are trimmed here rather than matched by the pattern: \s* on both sides of a part that
  // also takes spaces made a long run of spaces after "{{" very slow to reject.
  return text.replace(/\{\{([^{}]+)\}\}/g, (_, raw: string) => {
    const name = raw.trim();
    const key = Object.keys(vars).find((k) => k.toLowerCase() === name.toLowerCase());
    return escape(key === undefined ? "" : vars[key]!);
  });
}

/**
 * A cell value from the text a step gives for a column of this type, or undefined to leave the cell as it is
 * (empty text). Names of options are kept: the server matches them to the options.
 */
export function cellFromText(type: string, text: string, ctx: { now: Date; userId: string; order?: "dmy" | "mdy" }): unknown {
  const v = text.trim();
  if (!v) return undefined;
  const list = () =>
    v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  switch (type) {
    case "number":
    case "currency":
    case "percent": {
      const n = Number(v.replace(/\s/g, "").replace(",", "."));
      if (!Number.isFinite(n)) throw new Error(`"${v}" is not a number`);
      return n;
    }
    case "checkbox":
      return isTick(v) || v.toLowerCase() === "on";
    case "date": {
      if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v)) return { start: v, end: null };
      const parsed = parseNaturalDate(v, ctx.now, ctx.order ?? "dmy");
      if (!parsed) throw new Error(`"${v}" is not a date`);
      return { start: parsed.date, end: null };
    }
    case "multi_select":
    case "relation":
      return list();
    case "person":
      return list().map((id) => (id.toLowerCase() === "me" ? ctx.userId : id));
    default:
      return v;
  }
}
