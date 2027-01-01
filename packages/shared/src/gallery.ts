import { z } from "zod";
import { coverCreditSchema } from "./covers.js";
import { coverSchema, iconSchema, titleSchema, DESCRIPTION_MAX } from "./pages.js";
import { PEOPLE_TYPES, PROPERTY_TYPES, propertyConfigSchema, viewConfigSchema, type PropertyType } from "./databases.js";
import { filterGroupLeaves, VIEW_TYPES } from "./views.js";
import { automationConditionsSchema, automationInput, isTimeZone, type AutomationCondition, type AutomationTrigger } from "./automations.js";
import { aiStepProblem, type ButtonStep } from "./buttons.js";

// The template gallery: ready-made templates that come with Whispmind, templates administrators share with the whole
// server, and template files (.whispmind-template.json) to carry a template from one server to another.

export const TEMPLATE_FILE_FORMAT = "whispmind-template";
/** The format written before the rename to Whispmind: older files and shared templates stored on the server still say it. */
export const LEGACY_TEMPLATE_FILE_FORMAT = "nootion-template";
export const TEMPLATE_FILE_VERSION = 1;
/** The largest template file accepted, in bytes (files inside it included). */
export const TEMPLATE_FILE_MAX_BYTES = 20 * 1024 * 1024;
/** The longest name and description of a template in the gallery. */
export const TEMPLATE_NAME_MAX = 80;
export const TEMPLATE_DESCRIPTION_MAX = 300;
/** How many templates administrators may share with the whole server. */
export const SERVER_TEMPLATES_MAX = 200;

const id = z.string().uuid();

/** A page of the template: the root, a subpage, a database or a row (with its cells). */
export const templateFilePageSchema = z.object({
  id,
  parentId: id.nullable(),
  kind: z.enum(["page", "database", "row"]),
  title: titleSchema,
  icon: iconSchema.default(null),
  description: z.string().max(DESCRIPTION_MAX).default(""),
  fullWidth: z.boolean().default(false),
  /** Absent from files older than compact pages. */
  compact: z.boolean().default(false),
  /** Only "sans", "serif" or "mono": the fonts added on a server don't travel. */
  font: z.enum(["sans", "serif", "mono"]).nullable().default(null),
  cover: coverSchema.default(null),
  coverPosition: z.number().int().min(0).max(100).default(50),
  coverCredit: coverCreditSchema.nullable().default(null),
  position: z.number().int().default(0),
  /** Rows only: cell values by column id. */
  props: z.record(z.string(), z.unknown()).nullable().default(null),
  /** For a row, a row template of its database. */
  template: z.boolean().default(false),
  defaultTemplateId: id.nullable().default(null),
  /** ProseMirror JSON of the content; null for an empty page. */
  content: z
    .object({ type: z.literal("doc") })
    .passthrough()
    .nullable()
    .default(null),
});
export type TemplateFilePage = z.infer<typeof templateFilePageSchema>;

export const templateFilePropertySchema = z.object({
  id,
  databaseId: id,
  name: z.string().min(1).max(200),
  type: z.enum(PROPERTY_TYPES),
  config: propertyConfigSchema.strip().default({}),
  position: z.number().int().default(0),
});

export const templateFileViewSchema = z.object({
  id,
  databaseId: id,
  name: z.string().max(200),
  type: z.enum(VIEW_TYPES),
  config: viewConfigSchema.default({}),
  position: z.number().int().default(0),
  /** Views of a linked view (a database shown inside a page): that page and its block. */
  ownerPageId: id.nullable().default(null),
  ownerBlockId: z.string().max(100).nullable().default(null),
});

/** A file attached to one of the pages (an image, a cover…), its content in base64. */
export const templateFileAttachmentSchema = z.object({
  id,
  pageId: id,
  filename: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  data: z.string().max(TEMPLATE_FILE_MAX_BYTES * 2),
});

/** How many automations a template file carries, at most. */
export const TEMPLATE_AUTOMATIONS_MAX = 50;

/**
 * An automation of one of the template's databases. It names only columns, databases, pages and options of the file
 * (see templateAutomationProblem). `enabled` is kept only for the ready-made templates: from any other file it is added
 * paused. Who may change it and whether it asks first (`access`) belong to its owner: whoever uses the file decides
 * anew, so a file that brings them is refused.
 */
export const templateFileAutomationSchema = automationInput.extend({
  id,
  databaseId: id,
  enabled: z.boolean().default(false),
  access: z.never().optional(),
  conditions: automationConditionsSchema.default([]),
  timeZone: z.string().min(1).max(64).nullable().default(null),
});
export type TemplateFileAutomation = z.infer<typeof templateFileAutomationSchema>;

/** What portableAutomation reads and gives back of an automation. */
interface AutomationParts {
  steps: ButtonStep[];
  conditions: AutomationCondition[];
}

/**
 * A step without the pages and databases its author chose for an AI step to read, and without what they wrote about
 * themselves: they were chosen with the author's rights, for the author. Nor does it keep the web pages its author named
 * to be read at every run: whoever takes the step over would have their server ask for addresses that somebody else picked,
 * without having typed one. Any other step is given back as it is.
 */
export function withoutChosenSources(step: ButtonStep): ButtonStep {
  if (step.type !== "ai") return step;
  const { pages, databases, about, addresses, ...sources } = step.sources;
  return pages || databases || about !== undefined || addresses ? { ...step, sources } : step;
}

/**
 * An automation as it can leave its server: without webhooks and links to open (an address of that server, or a
 * secret), without people chosen by name, without the pages and databases an AI step was told to read, the web pages
 * named for it and what its author wrote about themselves, without
 * `access`, and only without weather conditions (a place is personal data, and leaving the condition out would make
 * it run when it shouldn't). Null when nothing is left to run, or a weather condition would have to go.
 */
export function portableAutomation<T extends AutomationParts>(a: T): Omit<T, "access"> | null {
  if (a.conditions.some((c) => c.type === "weather")) return null;
  const steps: ButtonStep[] = [];
  for (const step of a.steps) {
    if (step.type === "webhook" || step.type === "open") continue;
    if (step.type === "notify") {
      const to = step.to.filter((target) => target.kind !== "users");
      if (to.length) steps.push({ ...step, to });
      continue;
    }
    steps.push(withoutChosenSources(step));
  }
  if (!steps.length) return null;
  const kept: T & { access?: unknown } = { ...a, steps };
  delete kept.access;
  return kept;
}

/**
 * A step that reads or changes the current row, which a schedule or a start by hand doesn't have (as the automations
 * route checks).
 */
const stepNeedsRow = (s: ButtonStep) =>
  s.type === "update_row" ||
  (s.type === "append_page" && !s.pageId) ||
  (s.type === "notify" && s.to.some((target) => target.kind === "people")) ||
  (s.type === "ai" && (s.sources.row || !!s.sources.rowUrl));

const UUIDS = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** What a template file holds that an automation may name: its pages, columns (with their options), views and files. */
interface TemplateParts {
  pages: TemplateFilePage[];
  properties: z.infer<typeof templateFilePropertySchema>[];
  views: z.infer<typeof templateFileViewSchema>[];
  files: z.infer<typeof templateFileAttachmentSchema>[];
}

/**
 * Why a template file can't carry this automation, or null when it can. As relations, an automation stays inside the
 * file: its database, the columns its trigger, steps and conditions use, the databases and pages its steps write to
 * are all of the file, and any other id it holds (in a text too) is one of the file or an option of its columns. It
 * keeps to what portableAutomation leaves, and to the rules the app checks when an automation is saved.
 */
export function templateAutomationProblem(file: TemplateParts, a: Pick<TemplateFileAutomation, "databaseId" | "trigger" | "steps" | "conditions" | "timeZone">): string | null {
  const pages = new Map(file.pages.map((p) => [p.id, p]));
  if (pages.get(a.databaseId)?.kind !== "database") return "Routine outside a database";
  const columnsOf = (databaseId: string) => new Map(file.properties.filter((p) => p.databaseId === databaseId).map((p) => [p.id, p.type as PropertyType]));
  const columns = columnsOf(a.databaseId);
  const isPage = (pageId: string | null) => pageId === null || pages.has(pageId);

  const trigger: AutomationTrigger = a.trigger;
  if (trigger.type === "property_changed" && !columns.has(trigger.propertyId)) return "Routine outside the file";
  if (trigger.type === "row_changed" && trigger.propertyIds.some((key) => !columns.has(key))) return "Routine outside the file";
  if (trigger.type === "date_reached" && columns.get(trigger.propertyId) !== "date") return "Routine outside the file";
  if (trigger.type === "schedule" && !isTimeZone(trigger.timeZone)) return "Bad time zone";
  if (trigger.type === "schedule" && trigger.endDate && trigger.endDate < trigger.startDate) return "Bad end date";
  if (a.timeZone !== null && !isTimeZone(a.timeZone)) return "Bad time zone";
  const noRow = trigger.type === "schedule" || trigger.type === "manual";

  if (aiStepProblem(a.steps)) return "Bad AI step";
  for (const step of a.steps) {
    if (step.type === "ai") {
      const { sources, output } = step;
      if (sources.pages?.length || sources.databases?.length || sources.about) return "Routine step not allowed in a file";
      // Nor an address to read at every run: whoever uses the file names the pages their server asks for.
      if (sources.addresses?.length) return "Routine step not allowed in a file";
      if (sources.rowUrl && columns.get(sources.rowUrl) !== "url") return "Routine outside the file";
      if (sources.viewId && !file.views.some((v) => v.id === sources.viewId)) return "Routine outside the file";
      if (output.kind === "rows") {
        const target = columnsOf(output.databaseId);
        if (pages.get(output.databaseId)?.kind !== "database" || Object.keys(output.values).some((key) => !target.has(key))) return "Routine outside the file";
        const { each, rate } = output;
        const named = [each?.propertyId, rate?.propertyId, rate?.reasonId, rate?.overId, rate?.marks?.propertyId].filter((key) => key !== undefined);
        if (named.some((key) => !target.has(key))) return "Routine outside the file";
        if (rate?.viewId && file.views.find((v) => v.id === rate.viewId)?.databaseId !== output.databaseId) return "Routine outside the file";
        const optionsOf = (key: string) => new Set((file.properties.find((p) => p.id === key)?.config.options ?? []).map((o) => o.id));
        const chosen = [
          ...(each?.optionIds ?? []).map((option) => [each!.propertyId, option] as const),
          ...(rate?.marks ? [...rate.marks.liked, ...rate.marks.disliked].map((option) => [rate.marks!.propertyId, option] as const) : []),
        ];
        if (chosen.some(([key, option]) => !optionsOf(key).has(option))) return "Routine outside the file";
      }
    }
    if (step.type === "webhook" || step.type === "open" || (step.type === "notify" && step.to.some((target) => target.kind === "users")))
      return "Routine step not allowed in a file";
    if (noRow && stepNeedsRow(step)) return "Routine step needs a row";
    if (trigger.type === "row_removed" && (step.type === "update_row" || (step.type === "append_page" && !step.pageId))) return "Routine step needs a row";
    if (step.type === "update_row" && Object.keys(step.values).some((key) => !columns.has(key))) return "Routine outside the file";
    if (step.type === "add_row") {
      if (pages.get(step.databaseId)?.kind !== "database") return "Routine outside the file";
      const target = columnsOf(step.databaseId);
      if (Object.keys(step.values).some((key) => !target.has(key))) return "Routine outside the file";
    }
    if (step.type === "create_page" && (!isPage(step.parentId) || !isPage(step.templateId))) return "Routine outside the file";
    if (step.type === "append_page" && !isPage(step.pageId)) return "Routine outside the file";
    if (step.type === "notify") {
      for (const target of step.to) {
        const type = target.kind === "people" ? columns.get(target.propertyId) : undefined;
        if (target.kind === "people" && !(type && PEOPLE_TYPES.includes(type))) return "Routine outside the file";
      }
    }
  }
  for (const c of a.conditions) {
    if (c.type === "weather") return "Routine condition not allowed in a file";
    if (noRow) return "Routine condition needs a row";
    if (filterGroupLeaves(c.filter).some((f) => !columns.has(f.propertyId))) return "Routine outside the file";
  }

  const known = new Set([...file.pages, ...file.properties, ...file.views, ...file.files].map((x) => x.id.toLowerCase()));
  for (const p of file.properties) for (const o of p.config.options ?? []) known.add(o.id.toLowerCase());
  const named = JSON.stringify([a.trigger, a.steps, a.conditions]).match(UUIDS) ?? [];
  if (named.some((x) => !known.has(x.toLowerCase()))) return "Routine outside the file";
  return null;
}

export const templateFileSchema = z
  .object({
    format: z.enum([TEMPLATE_FILE_FORMAT, LEGACY_TEMPLATE_FILE_FORMAT]),
    version: z.literal(TEMPLATE_FILE_VERSION),
    name: z.string().trim().min(1).max(TEMPLATE_NAME_MAX),
    description: z.string().trim().max(TEMPLATE_DESCRIPTION_MAX).default(""),
    icon: iconSchema.default(null),
    /** The id of the template's own page, among `pages`. */
    root: id,
    pages: z.array(templateFilePageSchema).min(1).max(5000),
    properties: z.array(templateFilePropertySchema).max(5000).default([]),
    views: z.array(templateFileViewSchema).max(2000).default([]),
    files: z.array(templateFileAttachmentSchema).max(500).default([]),
    /** Absent from files written before templates carried automations. */
    automations: z.array(templateFileAutomationSchema).max(TEMPLATE_AUTOMATIONS_MAX).optional(),
  })
  .superRefine((file, ctx) => {
    // One tree: the root has no parent, every other page hangs from a page of the file, and ids are unique.
    const ids = new Set<string>();
    const all = [...file.pages, ...file.properties, ...file.views, ...file.files, ...(file.automations ?? [])].map((x) => x.id);
    for (const x of all) {
      if (ids.has(x)) return ctx.addIssue({ code: "custom", message: "Duplicate id" });
      ids.add(x);
    }
    const pages = new Map(file.pages.map((p) => [p.id, p]));
    const root = pages.get(file.root);
    if (!root || root.kind !== "page" || root.parentId !== null) return ctx.addIssue({ code: "custom", message: "Bad root" });
    for (const p of file.pages) {
      if (p.id === file.root) continue;
      const parent = p.parentId ? pages.get(p.parentId) : undefined;
      if (!parent) return ctx.addIssue({ code: "custom", message: "Page outside the tree" });
      if ((p.kind === "row") !== (parent.kind === "database")) return ctx.addIssue({ code: "custom", message: "Bad row" });
    }
    // No loops: every page reaches the root.
    for (const p of file.pages) {
      let at: TemplateFilePage | undefined = p;
      for (let steps = 0; at && at.id !== file.root; steps++) {
        if (steps > file.pages.length) return ctx.addIssue({ code: "custom", message: "Loop" });
        at = at.parentId ? pages.get(at.parentId) : undefined;
      }
    }
    for (const x of [...file.properties, ...file.views]) {
      if (pages.get(x.databaseId)?.kind !== "database") return ctx.addIssue({ code: "custom", message: "Column or view outside a database" });
    }
    // Relations stay inside the file, as an export writes them: a template never names a database or a column of the
    // server it is used on (a relation's twin is written to when a cell changes).
    const properties = new Map(file.properties.map((p) => [p.id, p]));
    for (const p of file.properties) {
      if (p.type !== "relation") continue;
      const { databaseId, twinPropertyId } = p.config;
      if (!databaseId || pages.get(databaseId)?.kind !== "database") return ctx.addIssue({ code: "custom", message: "Relation outside the file" });
      if (twinPropertyId && properties.get(twinPropertyId)?.databaseId !== databaseId) return ctx.addIssue({ code: "custom", message: "Relation outside the file" });
    }
    for (const v of file.views) if (v.ownerPageId && !pages.has(v.ownerPageId)) return ctx.addIssue({ code: "custom", message: "Bad view" });
    for (const f of file.files) if (!pages.has(f.pageId)) return ctx.addIssue({ code: "custom", message: "File outside the tree" });
    for (const a of file.automations ?? []) {
      const problem = templateAutomationProblem(file, a);
      if (problem) return ctx.addIssue({ code: "custom", message: problem });
    }
  });
export type TemplateFile = z.infer<typeof templateFileSchema>;

/** Reads a template file's text; null when it isn't one. `look` sees what the text holds before its shape is checked, and may refuse it. */
export function parseTemplateFile(text: string, look?: (data: unknown) => void): TemplateFile | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  look?.(data);
  const parsed = templateFileSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** A file name for an exported template: its name in plain letters, like themes (see themeFileName). */
export function templateFileName(name: string) {
  const base =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Za-z0-9._ -]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "") || "template";
  return `${base}.whispmind-template.json`;
}

/** The ready-made templates that come with Whispmind. */
export const BUILTIN_TEMPLATES = ["project", "crm", "meeting", "wiki", "journal", "reading", "budget", "hub"] as const;
export type BuiltinTemplate = (typeof BUILTIN_TEMPLATES)[number];

export type GallerySource = "builtin" | "server" | "space";

/** A template as the gallery lists it. */
export interface GalleryTemplate {
  /** "builtin:<key>", the id of a server template, or the id of a template page of a space. */
  id: string;
  source: GallerySource;
  name: string;
  description: string;
  icon: string | null;
  /** Ready-made ones only: work, personal, or both (it suits a team and a household alike). */
  category: "work" | "personal" | "both" | null;
  /** What it holds: subpages and databases (with how many rows), at its first level. */
  contents: { kind: "page" | "database"; title: string; icon: string | null; rows?: number }[];
  /** Ready-made and server templates: how many automations come with it. */
  automations?: number;
  /** Server templates: the template page it was shared from, if it still exists and the reader can open it. */
  sourcePageId?: string | null;
  updatedAt?: number;
  /** Template pages of a space: that space. */
  workspaceId?: string;
}

export interface GalleryList {
  templates: GalleryTemplate[];
}

/**
 * "Use this template": in an empty page (`pageId`), or as a new page at the top of a space. `timeZone`, the browser's,
 * is the one of the automations it brings (and the day their schedules start from). They keep the state the template
 * gives them only for a ready-made template used in the app; `automations: "paused"` adds them all paused anyway.
 */
export const useGalleryTemplateInput = z
  .object({
    id: z.string().min(1).max(100),
    pageId: z.string().min(1).optional(),
    workspaceId: z.string().min(1).optional(),
    timeZone: z.string().min(1).max(64).optional(),
    automations: z.enum(["paused"]).optional(),
  })
  .refine((v) => !!v.pageId !== !!v.workspaceId);

/**
 * The automations a template or a copy brought: how many, how many of them were added paused, and how many of the original's
 * were `left` behind, as the person may not change them, or not open a page they write to. A template file or a ready-made
 * template leaves none: it holds only what was taken along when it was made.
 */
export interface TemplateAutomationsAdded {
  added: number;
  paused: number;
  left: number;
}

/**
 * On the answer with a page as a template file: how many routines of its databases aren't in it, as the person may not change them, they
 * name something outside the page or nothing would be left of them; and how many of the person's own fill it without belonging to a
 * database. The file itself says nothing of them.
 */
export const ROUTINES_LEFT_HEADER = "x-whispmind-routines-left";

/** Shares a template page with the whole server (or updates the copy shared before). */
export const publishTemplateInput = z.object({
  pageId: z.string().min(1),
  description: z.string().trim().max(TEMPLATE_DESCRIPTION_MAX).optional(),
});

export const updateServerTemplateInput = z.object({
  name: z.string().trim().min(1).max(TEMPLATE_NAME_MAX).optional(),
  description: z.string().trim().max(TEMPLATE_DESCRIPTION_MAX).optional(),
  icon: iconSchema.optional(),
});
