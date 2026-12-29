import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import * as Y from "yjs";
import { z } from "zod";
import {
  automationTriggerSchema,
  buttonStepSchema,
  dayIn,
  daysBetween,
  filterGroupLeaves,
  hasRelationIdentityFilters,
  isFilterGroup,
  isRelationIdentityOperator,
  PEOPLE_TYPES,
  portableAutomation,
  pruneFilterGroup,
  readConditions,
  ROUTINE_LIMITS,
  shiftDate,
  t,
  TEMPLATE_AUTOMATIONS_MAX,
  TEMPLATE_FILE_FORMAT,
  TEMPLATE_FILE_MAX_BYTES,
  TEMPLATE_FILE_VERSION,
  templateAutomationProblem,
  usesAi,
  withoutChosenSources,
  type FilterGroup,
  type FilterNode,
  type GalleryTemplate,
  type PropertyConfig,
  type PropertyType,
  type TemplateAutomationsAdded,
  type TemplateFile,
  type TemplateFileAutomation,
  type ViewFilter,
} from "@whispmind/shared";
import { spacesForLater } from "./api-tokens.js";
import type { Db } from "./db/index.js";
import { attachments, automations, databaseProperties, databaseViews, pages } from "./db/schema.js";
import { fileStore, holdFiles } from "./files.js";
import { editContent, encodeContent, writeInParts, type Collab, type ProseMirrorNode } from "./collab.js";
import { withoutSources } from "./button-choices.js";
import { once } from "./once.js";
import { listDescendants } from "./pages.js";
import { getChain } from "./permissions.js";
import { canReadSynced, inlineSyncedBlocks } from "./synced-blocks.js";
import { auditBroughtAutomations, broughtAccess, keepsNotifySteps, mayTakeAlong, renewBlockIds, tellMentioned, withoutNotifySteps } from "./templates.js";
import { canReadAs, listProperties, validateIdentityConfig } from "./databases.js";
import { HttpError } from "./http.js";
import { ownedBy } from "./routine-list.js";
import { editRows, withoutGoneChoices } from "./routine-steps.js";
import { stepTargets } from "./step-targets.js";

/*
 * Template files (.whispmind-template.json, or .nootion-template.json from before the rename): a page with its subpages,
 * databases (columns, views, rows) and files, in a form that doesn't depend on the server it comes from. Every id in it
 * is a UUID, replaced by a new one when the template is used, wherever it appears (links between its pages, cells,
 * views, file links), as copyTree does.
 * The ready-made templates (gallery-builtins.ts) and the server's templates (server_templates) are kept in this form.
 * The automations of its databases travel too, those that the person making the file may change (mayTakeAlong), without what
 * only makes sense on the server they come from (portableAutomation). They are added paused unless a ready-made template is
 * used in the app. One with an AI step is added paused even then. Who may change what a template brings is said by
 * broughtAccess (templates.ts): the person using it, and for a guest the database's editors.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A filter or filter group without the conditions `keep` turns away; null when none is left. */
function pruneFilterNode(node: FilterNode, keep: (filter: ViewFilter) => boolean): FilterNode | null {
  return isFilterGroup(node) ? pruneFilterGroup(node, keep) : keep(node) ? node : null;
}

/** A view's settings without the conditions `keep` turns away (chips, advanced filters, filter tree). */
function keepConditions(config: Record<string, unknown>, keep: (filter: ViewFilter) => boolean): Record<string, unknown> {
  const out = { ...config };
  for (const key of ["filters", "simpleFilters"]) if (Array.isArray(config[key])) out[key] = (config[key] as ViewFilter[]).filter(keep);
  if (config.filterGroup && typeof config.filterGroup === "object") {
    out.filterGroup = pruneFilterGroup(config.filterGroup as FilterGroup, keep);
    // The tree replaced the flat filters: with no tree left, the dormant ones don't come back (as mergeViewConfig).
    if (!out.filterGroup) {
      delete out.filters;
      delete out.filterMode;
    }
  }
  return out;
}

/** The columns a rollup reads: its relation, its target, the date that orders the rows and those its filter is on. */
function rollupReads(config: PropertyConfig): unknown[] {
  const filter = config.rollupFilter && typeof config.rollupFilter === "object" ? config.rollupFilter : null;
  const leaves = filter ? filterGroupLeaves(isFilterGroup(filter) ? filter : { mode: "and", children: [filter] }) : [];
  return [config.relationPropertyId, config.targetPropertyId, config.rollupDateProperty, ...leaves.map((f) => f.propertyId)];
}

/**
 * An automation as saved, read as a template file holds it; null when what is saved can't be read any more, and for a
 * personal routine, which belongs to no database and so to no template.
 */
function fileAutomation(a: typeof automations.$inferSelect): TemplateFileAutomation | null {
  const trigger = automationTriggerSchema.safeParse(a.trigger);
  const steps = z.array(buttonStepSchema).min(1).max(20).safeParse(a.steps);
  const conditions = readConditions(a.conditions);
  if (!a.databaseId || !trigger.success || !steps.success || !conditions) return null;
  return {
    id: a.id,
    databaseId: a.databaseId,
    name: a.name,
    enabled: a.enabled,
    trigger: trigger.data,
    steps: steps.data,
    conditions,
    timeZone: a.timeZone,
  };
}

/**
 * Makes a template file from a page and everything under it, as `userId` sees it. What would not mean anything on
 * another server is left out: people in cells, relations to databases outside the page, the server's own fonts, and
 * in automations webhooks, links to open, people chosen by name and weather conditions (portableAutomation); an
 * automation that names anything else outside the page goes, and so does one that `userId` may not change (mayTakeAlong):
 * the file would tell what the app doesn't show them.
 * `shared`: the file is for the whole server. A synced block from outside the page is then in it only if everyone who may edit
 * where it stands can read it, as on a public page.
 * Like copyTree, it doesn't carry the databases' unique constraints (a lossless copy of one database is its export).
 * `left`: how many automations it doesn't hold: those of its databases, and the personal routines of `userId` that fill it
 * (personalInto).
 */
export async function templateToFile(
  db: Db,
  dataDir: string,
  userId: string,
  rootId: string,
  meta: { name: string; description?: string },
  opts: { shared?: boolean } = {},
): Promise<{ file: TemplateFile; left: number }> {
  const root = db.select().from(pages).where(eq(pages.id, rootId)).get();
  if (!root || root.kind !== "page") throw new Error("Not a page");
  const below = listDescendants(db, rootId, { keptRows: true }).filter((p) => p.kind === "page" || p.kind === "database" || p.kind === "row");
  const sources = [
    root,
    ...(below.length
      ? db
          .select()
          .from(pages)
          .where(
            inArray(
              pages.id,
              below.map((p) => p.id),
            ),
          )
          .all()
      : []),
  ];
  const pageIds = new Set(sources.map((p) => p.id));
  // A page whose parent was left out (a synced block's page in between) goes too.
  const kept = sources.filter((p) => p.id === rootId || (p.parentId && pageIds.has(p.parentId)));
  const keptIds = new Set(kept.map((p) => p.id));
  const databases = kept.filter((p) => p.kind === "database").map((p) => p.id);

  let props = databases.length ? db.select().from(databaseProperties).where(inArray(databaseProperties.databaseId, databases)).all() : [];
  // Relations to databases outside the page go, and the rollups that read a column that went: through it, of it (a
  // rollup may read another rollup), or filtering or ordering the related rows on it; until nothing more goes.
  const goneProps = new Set(
    props.filter((p) => p.type === "relation" && !keptIds.has(String((p.config as { databaseId?: string }).databaseId ?? ""))).map((p) => p.id),
  );
  for (let more = true; more; ) {
    more = false;
    for (const p of props) {
      if (p.type !== "rollup" || goneProps.has(p.id)) continue;
      if (!rollupReads(p.config as PropertyConfig).some((id) => typeof id === "string" && goneProps.has(id))) continue;
      goneProps.add(p.id);
      more = true;
    }
  }
  props = props.filter((p) => !goneProps.has(p.id));
  const typeOf = new Map(props.map((p) => [p.id, p.type as PropertyType]));

  const views = db
    .select()
    .from(databaseViews)
    .where(inArray(databaseViews.databaseId, databases.length ? databases : ["-"]))
    .all()
    .concat(
      db
        .select()
        .from(databaseViews)
        .where(inArray(databaseViews.ownerPageId, [...keptIds]))
        .all(),
    )
    // Views of the database itself, or of a linked view showing a database of the page, in a page of the template.
    .filter((v, i, all) => all.findIndex((x) => x.id === v.id) === i)
    .filter((v) => keptIds.has(v.databaseId) && (!v.ownerPageId || keptIds.has(v.ownerPageId)) && !v.orphanedAt);
  // Their conditions on a column that went go too, and so do exact row conditions (relation identity filters) naming
  // a row that isn't in the template: a row of elsewhere never travels in a file, nor in a template of the server.
  const keepCondition = (f: ViewFilter) =>
    !goneProps.has(f.propertyId) && (!isRelationIdentityOperator(f.operator) || (typeof f.value === "string" && keptIds.has(f.value)));

  const canRead = canReadSynced(db, userId);
  const isInside = once((id: string) => getChain(db, id).some((page) => page.id === rootId));
  const cleanCells = (values: Record<string, unknown> | null) => {
    if (!values) return null;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      const type = typeOf.get(key);
      if (!type || PEOPLE_TYPES.includes(type)) continue;
      out[key] = type === "relation" && Array.isArray(value) ? value.filter((id) => typeof id === "string" && keptIds.has(id)) : value;
    }
    return out;
  };

  const fileRows = db
    .select()
    .from(attachments)
    .where(inArray(attachments.pageId, [...keptIds]))
    .all();
  const store = fileStore(dataDir);
  const files: TemplateFile["files"] = [];
  let total = 0;
  for (const f of fileRows) {
    const data = await store.read(f.id);
    if (!data) continue;
    total += data.length;
    if (total > (TEMPLATE_FILE_MAX_BYTES * 3) / 4) throw new HttpError(413, "template_too_large", t("gallery.tooLarge"));
    files.push({ id: f.id, pageId: f.pageId, filename: f.filename, mimeType: f.mimeType, data: data.toString("base64") });
  }

  // The choices of a button's question come from a column that is in the file, or go on as the names stored with the button.
  const isKept = (source: unknown) => {
    const { databaseId, propertyId } = Object(source) as Record<string, unknown>;
    return props.some((p) => p.id === propertyId && p.databaseId === databaseId);
  };
  const withOwnChoices = (node: ProseMirrorNode): ProseMirrorNode => ({
    ...node,
    ...(node.type === "buttonBlock" && node.attrs ? { attrs: { ...node.attrs, config: withoutSources(node.attrs.config, isKept).button } } : {}),
    ...(node.content ? { content: node.content.map(withOwnChoices) } : {}),
  });

  const builtinFont = (font: string | null) => (font === "sans" || font === "serif" || font === "mono" ? font : null);
  const file: TemplateFile = {
    format: TEMPLATE_FILE_FORMAT,
    version: TEMPLATE_FILE_VERSION,
    name: meta.name.trim().slice(0, 80) || t("template.untitled"),
    description: (meta.description ?? "").slice(0, 300),
    icon: root.icon,
    root: root.id,
    pages: kept.map((p) => ({
      id: p.id,
      parentId: p.id === rootId ? null : p.parentId,
      kind: p.kind as "page" | "database" | "row",
      title: p.title,
      icon: p.icon,
      description: p.description,
      fullWidth: p.fullWidth,
      compact: p.compact,
      font: builtinFont(p.font),
      cover: p.cover,
      coverPosition: p.coverPosition,
      coverCredit: p.coverCredit ?? null,
      position: p.position,
      props: p.kind === "row" ? cleanCells(p.props ?? null) : null,
      template: p.id === rootId ? false : p.template,
      defaultTemplateId: p.defaultTemplateId && keptIds.has(p.defaultTemplateId) ? p.defaultTemplateId : null,
      content: p.contentJson
        ? (withOwnChoices(inlineSyncedBlocks(db, p.contentJson as ProseMirrorNode, canRead, opts.shared ? { pageId: p.id, anyway: isInside } : undefined)) as { type: "doc" })
        : null,
    })),
    properties: props.map((p) => {
      const config = { ...(p.config as Record<string, unknown>) };
      if (typeof config.twinPropertyId === "string" && !typeOf.has(config.twinPropertyId)) config.twinPropertyId = null;
      if (config.button) config.button = withoutSources(config.button, isKept).button;
      return { id: p.id, databaseId: p.databaseId, name: p.name, type: p.type as PropertyType, config, position: p.position };
    }),
    views: views.map((v) => ({
      id: v.id,
      databaseId: v.databaseId,
      name: v.name,
      type: v.type as TemplateFile["views"][number]["type"],
      config: keepConditions(v.config, keepCondition),
      position: v.position,
      ownerPageId: v.ownerPageId,
      ownerBlockId: v.ownerBlockId,
    })),
    files,
  };

  // Automations of the databases kept, in the order they were made, as the file can hold them.
  const saved = databases.length
    ? db.select().from(automations).where(inArray(automations.databaseId, databases)).orderBy(asc(automations.createdAt)).all()
    : [];
  // A choice or a view that was deleted means nothing any more, and must not keep a routine out of the file. One whose kinds are all
  // gone has nothing left to look for: it stays out (templateAutomationProblem).
  const isGone = (viewId: string) =>
    !views.some((v) => v.id === viewId) && !db.select({ id: databaseViews.id }).from(databaseViews).where(and(eq(databaseViews.id, viewId), isNull(databaseViews.orphanedAt))).get();
  const withoutGone = (steps: TemplateFileAutomation["steps"]) =>
    editRows(
      withoutGoneChoices(steps, (_output, propertyId) => {
        const column = props.find((p) => p.id === propertyId);
        return column && ((column.config as PropertyConfig).options ?? []);
      }),
      (output) => {
        if (!output.rate?.viewId || !isGone(output.rate.viewId)) return output;
        const { viewId: _viewId, ...rate } = output.rate;
        return { ...output, rate };
      },
    );
  const carried: TemplateFileAutomation[] = [];
  for (const row of saved) {
    // Asked of the row as stored: a file says neither whose an automation is nor who may change it.
    const read = mayTakeAlong(db, userId, row) ? fileAutomation(row) : null;
    const a = read && portableAutomation({ ...read, steps: withoutGone(read.steps) });
    if (a && !templateAutomationProblem(file, a)) carried.push(a);
  }
  if (carried.length) file.automations = carried.slice(0, TEMPLATE_AUTOMATIONS_MAX);
  return { file, left: saved.length - (file.automations?.length ?? 0) + personalInto(db, userId, keptIds) };
}

/**
 * How many personal routines of this person add rows, text or pages to these pages and databases. They belong to no database, and
 * so to no template file. Nobody else is told of them.
 */
function personalInto(db: Db, userId: string, into: ReadonlySet<string>): number {
  const own = db.select({ steps: automations.steps }).from(automations).where(and(eq(automations.createdBy, userId), isNull(automations.databaseId))).all();
  // The template that a new page starts from is only read.
  const fills = (step: unknown) => {
    const read = buttonStepSchema.safeParse(step);
    return read.success && stepTargets(read.data.type === "create_page" ? { ...read.data, templateId: null } : read.data).some((id) => into.has(id));
  };
  return own.filter(({ steps }) => Array.isArray(steps) && steps.some(fills)).length;
}

export interface UseTarget {
  workspaceId: string;
  parentId: string | null;
  position: number;
  userId: string;
  /** Whether the new page is itself a template (a template file imported into a space). */
  template?: boolean;
  /**
   * The time zone of the automations it brings, and of their schedules, which start the day the template is used.
   * Absent, they keep the file's.
   */
  timeZone?: string | null;
  /**
   * Whether the automations keep the state the file gives them (a ready-made template used in the app); else all are
   * paused. One with an AI step is paused either way, and so are all when they take the person over the number they may have.
   */
  keepEnabled?: boolean;
}

export interface UsedTemplate {
  /** The page made, or the one filled. */
  pageId: string;
  automations: TemplateAutomationsAdded;
}

/**
 * Makes pages from a template file: a new page, or, with `into`, fills that existing empty page with the template's
 * content and puts its subpages under it. Its automations run as the person using it, and are written in the activity
 * log. Used by a guest or with a token, its button columns come without their notify steps (keepsNotifySteps). `file` is used up:
 * its pages have no content any more afterwards.
 */
export async function useTemplateFile(
  db: Db,
  collab: Collab,
  dataDir: string,
  file: TemplateFile,
  target: UseTarget,
  into?: { pageId: string; title: string; icon: string | null; cover: string | null },
): Promise<UsedTemplate> {
  const ids = new Map<string, string>();
  const fileAutomations = file.automations ?? [];
  for (const x of [...file.pages, ...file.properties, ...file.views, ...file.files, ...fileAutomations]) {
    if (!UUID.test(x.id)) throw new Error("Not a UUID");
    ids.set(x.id.toLowerCase(), randomUUID());
  }
  if (into) ids.set(file.root.toLowerCase(), into.pageId);
  const pattern = new RegExp([...ids.keys()].join("|"), "gi");
  const remap = <T>(value: T): T =>
    value === null || value === undefined ? value : (JSON.parse(JSON.stringify(value).replace(pattern, (m) => ids.get(m.toLowerCase())!)) as T);
  const newId = (id: string) => ids.get(id.toLowerCase())!;

  const decoded = file.files.map((f) => ({ ...f, buffer: Buffer.from(f.data, "base64") }));
  const store = fileStore(dataDir);
  const root = file.pages.find((p) => p.id === file.root)!;
  const canRead = canReadAs(db, target.userId);
  const today = new Date();
  const added: TemplateAutomationsAdded = { added: 0, paused: 0, left: 0 };
  const made: { id: string; name: string; databaseId: string }[] = [];
  // Button columns that notify people come without those steps for a guest or with a token, as in a copy.
  const keepNotify = keepsNotifySteps(db, target.userId);
  const access = broughtAccess(db, target.userId);
  // A file added to a space as a template tells nobody yet.
  const writer = target.template ? undefined : target.userId;

  // The content of a page. The file lets go of it once written: beside what is made of it, a long one would fill a small server's memory.
  const write = (doc: Y.Doc, p: TemplateFile["pages"][number]) => {
    writeInParts(doc, (p.content as ProseMirrorNode).content ?? [], (part) => remap(part).map((node) => renewBlockIds(node, writer)));
    p.content = null;
  };

  const writeRows = () =>
    db.transaction((tx) => {
      for (const p of file.pages) {
        const id = newId(p.id);
        const isRoot = p.id === file.root;
        if (isRoot && into) continue;
        let encoded: ReturnType<typeof encodeContent> | null = null;
        if (p.content) {
          const doc = new Y.Doc();
          write(doc, p);
          encoded = encodeContent(doc);
        }
        tx.insert(pages)
          .values({
            id,
            workspaceId: target.workspaceId,
            parentId: isRoot ? target.parentId : newId(p.parentId!),
            kind: p.kind,
            title: p.title,
            icon: p.icon,
            description: p.description,
            fullWidth: p.fullWidth,
            compact: p.compact,
            font: p.font,
            cover: remap(p.cover),
            coverPosition: p.coverPosition,
            coverCredit: p.coverCredit,
            position: isRoot ? target.position : p.position,
            createdBy: target.userId,
            contentState: encoded?.state ?? null,
            contentJson: encoded?.json ?? null,
            contentText: encoded?.text ?? null,
            props: remap(p.props),
            template: isRoot ? (target.template ?? false) : p.template,
            defaultTemplateId: p.defaultTemplateId ? (ids.get(p.defaultTemplateId.toLowerCase()) ?? null) : null,
          })
          .run();
      }
      for (const prop of file.properties) {
        const config = keepNotify ? remap(prop.config) : withoutNotifySteps(remap(prop.config));
        // A rollup's filter never names a particular row (the properties route refuses it): one a file brings goes.
        if (prop.type === "rollup" && config.rollupFilter) {
          config.rollupFilter = pruneFilterNode(config.rollupFilter, (f) => !isRelationIdentityOperator(f.operator));
        }
        tx.insert(databaseProperties)
          .values({
            id: newId(prop.id),
            databaseId: newId(prop.databaseId),
            name: prop.name,
            type: prop.type,
            config,
            position: prop.position,
          })
          .run();
      }
      for (const v of file.views) {
        const databaseId = newId(v.databaseId);
        let config: Record<string, unknown> = remap(v.config);
        // Exact row conditions (relation identity filters) are checked as when a view is saved, and as copyTree does:
        // one naming a row the user can't read, or no row of the related database, goes; the rest of the view stays.
        if (hasRelationIdentityFilters(config)) {
          const properties = listProperties(tx, databaseId);
          const available = (f: ViewFilter) => {
            try {
              validateIdentityConfig(tx, properties, { filters: [f] }, canRead);
              return true;
            } catch (error) {
              if (error instanceof HttpError) return false;
              throw error;
            }
          };
          config = keepConditions(config, (f) => !isRelationIdentityOperator(f.operator) || available(f));
        }
        tx.insert(databaseViews)
          .values({
            id: newId(v.id),
            databaseId,
            name: v.name,
            type: v.type,
            config,
            position: v.position,
            ownerPageId: v.ownerPageId ? newId(v.ownerPageId) : null,
            ownerBlockId: v.ownerBlockId,
          })
          .run();
      }
      for (const f of decoded) {
        tx.insert(attachments)
          .values({ id: newId(f.id), pageId: newId(f.pageId), filename: f.filename, mimeType: f.mimeType, size: f.buffer.length, createdBy: target.userId })
          .run();
      }
      const keepEnabled = !!target.keepEnabled && ownedBy(tx, target.userId) + fileAutomations.length <= ROUTINE_LIMITS.perPerson;
      for (const a of fileAutomations) {
        let trigger = remap(a.trigger);
        // A schedule starts the day the template is used, in the time zone of the person using it when known. One
        // with a last day keeps its length: the last day moves as much as the first.
        if (trigger.type === "schedule") {
          const timeZone = target.timeZone ?? trigger.timeZone;
          const startDate = dayIn(today, timeZone);
          const endDate = trigger.endDate && shiftDate(trigger.endDate, daysBetween(trigger.startDate, startDate));
          trigger = { ...trigger, timeZone, startDate, endDate };
        }
        // An AI step runs on requests of the person using the template and reads what they can read: only they turn it
        // on, where the server checks that AI in automations is allowed (routes/automations.ts).
        const enabled = keepEnabled && a.enabled && !usesAi(a.steps);
        made.push({ id: newId(a.id), name: a.name, databaseId: newId(a.databaseId) });
        tx.insert(automations)
          .values({
            id: newId(a.id),
            databaseId: newId(a.databaseId),
            name: a.name,
            enabled,
            trigger,
            // A file with chosen pages or databases, or with web pages named to be read, is refused when read; nothing written
            // here may hold them either.
            steps: remap(a.steps.map(withoutChosenSources)),
            conditions: a.conditions.length ? remap(a.conditions) : null,
            access,
            timeZone: target.timeZone ?? a.timeZone ?? null,
            createdBy: target.userId,
            spaces: spacesForLater(),
          })
          .run();
        added.added++;
        if (!enabled) added.paused++;
      }
      if (into) {
        tx.update(pages)
          .set({
            title: into.title || root.title,
            icon: into.icon ?? root.icon,
            cover: into.cover ?? remap(root.cover),
            coverPosition: into.cover ? undefined : root.coverPosition,
            coverCredit: into.cover ? undefined : root.coverCredit,
            fullWidth: root.fullWidth,
            compact: root.compact,
            font: root.font,
            updatedAt: new Date(),
          })
          .where(eq(pages.id, into.pageId))
          .run();
      }
    });

  // Files are written first (outside the transaction, which can't wait), and kept from the orphan cleaner until
  // their rows are in.
  await holdFiles(
    decoded.map((f) => newId(f.id)),
    async () => {
      for (const f of decoded) await store.putBuffer(newId(f.id), f.buffer, f.mimeType);
      writeRows();
    },
  );
  // The page being filled may be open in an editor: its content goes through the live document.
  if (into && root.content) await editContent(collab, db, into.pageId, (doc) => write(doc, root), target.userId);
  if (writer) tellMentioned(db, collab, file.pages.map((p) => newId(p.id)).filter((id) => id !== into?.pageId), writer);
  auditBroughtAutomations(db, target.userId, made, "template");
  return { pageId: newId(file.root), automations: added };
}

/** What a template holds at its first level, for the gallery's cards. */
export function templateContents(file: TemplateFile): GalleryTemplate["contents"] {
  const rows = new Map<string, number>();
  for (const p of file.pages) if (p.kind === "row" && !p.template && p.parentId) rows.set(p.parentId, (rows.get(p.parentId) ?? 0) + 1);
  return file.pages
    .filter((p) => p.parentId === file.root && (p.kind === "page" || p.kind === "database"))
    .sort((a, b) => a.position - b.position)
    .map((p) => ({
      kind: p.kind as "page" | "database",
      title: p.title,
      icon: p.icon,
      ...(p.kind === "database" ? { rows: rows.get(p.id) ?? 0 } : {}),
    }));
}
