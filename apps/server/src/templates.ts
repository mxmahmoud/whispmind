import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import * as Y from "yjs";
import { z } from "zod";
import type { Db, DbLike } from "./db/index.js";
import { attachments, automations, databaseProperties, databaseViews, formerColumnNames, pages, users } from "./db/schema.js";
import { fileStore, holdFiles } from "./files.js";
import { appendContent, encodeContent, readContent, setProsemirrorJSON, writeContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { listDescendants } from "./pages.js";
import { noteCopies } from "./ai-outside.js";
import { carryWords } from "./ai-words.js";
import {
  atLeast,
  automationTriggerSchema,
  buttonStepSchema,
  hasRelationIdentityFilters,
  listText,
  readConditions,
  t,
  tIn,
  viewConfigSchema,
  withoutChosenSources,
  type AutomationAccess,
  type Locale,
  type TemplateAutomationsAdded,
} from "@whispmind/shared";
import { accessOf } from "./automations.js";
import { canReadAs, listProperties, validateIdentityConfig } from "./databases.js";
import { editorsOf, editorsOfSpace, getPageRole } from "./permissions.js";
import { namedIn } from "./property-conversion.js";
import { syncedBlocksForCopy } from "./synced-blocks.js";
import { knownNames } from "./routine-list.js";
import { HttpError, notFound } from "./http.js";
import { recordSnapshot } from "./history.js";
import { assertUnlocked } from "./locks.js";
import { currentTokenScope, spacesForLater } from "./api-tokens.js";
import { isGuest } from "./guests.js";
import { audit, automationTarget } from "./audit.js";
import { writtenBy } from "./writers.js";
import { buttonForCopy, stepTargets } from "./step-targets.js";

/**
 * The people who may edit a template, a page above it or one below, but not the place its copies go to. A copy that nobody makes
 * by hand is made with the rights of whoever set it up (a schedule, a routine, a form): these people would write there through
 * the template, where they can't themselves, maybe without anybody noticing.
 */
export function templateOutsiders(db: Db, templateId: string, targetId: string): string[] {
  const there = editorsOf(db, targetId);
  // A place that is gone: the copy says so itself.
  if (!there.size) return [];
  // What copyTree takes along.
  const below = listDescendants(db, templateId, { keptRows: true }).map((page) => page.id);
  return [...editorsOf(db, templateId, below)].filter((id) => !there.has(id));
}

/** Names said of those who stand in the way of a copy. */
const OUTSIDERS_NAMED = 5;

/**
 * Why a schedule or a routine of this person doesn't copy a template there, in `locale`; null when it may (templateOutsiders). Also
 * null when they can't open one of the two themselves: the copy fails for that, and who may edit such a page is not for them to know.
 */
export function whyNotCopied(db: Db, owner: Pick<typeof users.$inferSelect, "id" | "role">, locale: Locale, templateId: string, targetId: string): string | null {
  if (!getPageRole(db, owner.id, templateId) || !getPageRole(db, owner.id, targetId)) return null;
  // Their own right to write there is asked when the copy is made.
  const outsiders = templateOutsiders(db, templateId, targetId).filter((id) => id !== owner.id);
  if (!outsiders.length) return null;
  const known = [...knownNames(db, owner, outsiders).values()].sort((a, b) => a.localeCompare(b)).slice(0, OUTSIDERS_NAMED);
  const names = known.length ? listText(outsiders.length > known.length ? [...known, "…"] : known, locale) : tIn(locale, "mentions.someone");
  return tIn(locale, "recurrence.templateEditors", { names });
}

export interface CopyTarget {
  workspaceId: string;
  parentId: string | null;
  position: number;
  userId: string;
  /** Whether the copy's root is itself a template (making a template from a page). */
  template?: boolean;
  /** Reserved identity of a new bulk row; ordinary copies still allocate their own UUID. */
  rootId?: string;
  /** The caller tells the people mentioned in what a template makes (tellMentioned), or leaves it: the copy has no title of its own yet, or is one of many. */
  tellsLater?: boolean;
  /**
   * The template was chosen by a person for what is made here, as a row of its database or a daily note: its buttons come along whole,
   * also when a token sets it off, but for the steps of button columns that notify people (keepsNotifySteps).
   */
  keepsButtons?: boolean;
}

/**
 * What a copy made with an API token, or by a run that was set up with one, goes without: steps of buttons, choices that their
 * questions take from a column (only there when some are), and the names of the button columns that had some of them.
 */
export interface LeftOutOfCopy {
  steps: number;
  choices?: number;
  columns: string[];
}

/**
 * Calendar blocks get a new id, so iCal links of the original don't follow the copy. Dates lose their reminder:
 * it was set for the original. With `writer`, the mentions are from this person: whoever uses the template.
 */
export function renewBlockIds(node: ProseMirrorNode, writer?: string): ProseMirrorNode {
  const attrs =
    (node.type === "calendarBlock" || node.type === "buttonBlock") && node.attrs
      ? { ...node.attrs, id: randomUUID() }
      : node.type === "dateMention" && node.attrs
        ? { ...node.attrs, id: randomUUID(), reminder: null, remindAt: null, remindUser: null }
        : node.type === "userMention" && node.attrs && writer
          ? { ...node.attrs, by: writer }
          : node.attrs;
  return { ...node, ...(attrs ? { attrs } : {}), ...(node.content ? { content: node.content.map((child) => renewBlockIds(child, writer)) } : {}) };
}

/**
 * Tells the people mentioned in pages that were just made from a template, as from the person who used it. Left for the next change of
 * such a page, they would be told that someone mentioned them: by then nobody can say any more whose the mention is (see writers.ts).
 */
export function tellMentioned(db: Db, collab: Collab, pageIds: readonly string[], userId: string): void {
  const made = db
    .select({ id: pages.id, json: pages.contentJson })
    .from(pages)
    // One value for all ids: a template can hold more pages than a statement takes values.
    .where(and(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify(pageIds)}))`, sql`instr(${pages.contentJson}, '"userMention"') > 0`))
    .all();
  for (const page of made) collab.afterStored(page.id, page.json as ProseMirrorNode, writtenBy(userId));
}

// Blocks that hold text: with none inside, they are empty lines. Any other node with nothing inside (an image, a
// divider, a database, a mention, a line break) is something on the page.
const TEXT_BLOCKS = new Set(["paragraph", "heading", "codeBlock", "detailsSummary"]);

/** Whether content shows nothing, as the app's editor judges a page empty: no text, and no block of another kind. */
export function isBlankContent(node: ProseMirrorNode): boolean {
  if (node.type === "text") return !node.text;
  if (node.content?.length) return node.content.every(isBlankContent);
  return node.type === "doc" || TEXT_BLOCKS.has(node.type);
}

/**
 * A template fills only a page that shows nothing yet, as the app offers it: what a page holds is never replaced
 * (409 otherwise). People typing in it count.
 */
export function assertBlankPage(collab: Collab, db: Db, pageId: string): void {
  if (!isBlankContent(readContent(collab, db, pageId))) throw new HttpError(409, "page_not_empty", t("error.pageNotEmpty"));
}

/**
 * Whether what a copy or a template brings may keep the steps of its button columns that notify people. Such steps are
 * set up by members in the app (checkNotifySteps refuses them to a guest and to an API token), and a copy is no way
 * around that: made by a guest, with a token (an agent, a script), or later by a run that was set up with one, button columns
 * come without them.
 */
export function keepsNotifySteps(db: Db, userId: string): boolean {
  // Set for a token's own requests as well as for such a run.
  if (spacesForLater() !== null) return false;
  const user = db.select({ role: users.role }).from(users).where(eq(users.id, userId)).get();
  return !!user && !isGuest(user);
}

/** A column's settings without the notify steps of its button; any other column's as they are. */
export function withoutNotifySteps<T extends object>(config: T): T {
  const button = (config as { button?: { steps?: unknown } }).button;
  if (!button || !Array.isArray(button.steps)) return config;
  const steps = (button.steps as unknown[]).filter((s) => (s as { type?: unknown } | null)?.type !== "notify");
  return steps.length === button.steps.length ? config : { ...config, button: { ...button, steps } };
}

/**
 * Whether a copy or a template file made by `userId` may hold this automation: only when they may change it, as its owner, or
 * as an editor of its database where `access` leaves it to those. To anyone else the app shows little more than its name
 * (reducedView in routine-list.ts), and a copy, which is theirs and so shown whole, would tell the rest: what it asks an AI,
 * whom it tells, the addresses it calls, the values it writes. Nothing of it is taken along then, not even a part. This is
 * asked of the automation as stored, and not of rightsOf, which also weighs what a token may do now.
 */
export function mayTakeAlong(db: Db, userId: string, a: Pick<typeof automations.$inferSelect, "databaseId" | "createdBy" | "access">): boolean {
  if (!a.databaseId) return false;
  return a.createdBy === userId || (accessOf(a).edit === "editors" && atLeast(getPageRole(db, userId, a.databaseId), "editor"));
}

/**
 * Who may do what with the automations that a copy or a template brings for `userId`, the person they will run as. That
 * person alone changes them, and decides anew whether they ask first: what the author allowed was allowed for the
 * original. A guest's are open to the editors of their database instead. A guest may not turn on one that tells people
 * or uses AI, and nobody turns on another person's, so only a member who takes it over by saving it can ever turn it
 * on; it then runs with that member's rights (routes/automations.ts).
 */
export function broughtAccess(db: Db, userId: string): AutomationAccess {
  const user = db.select({ role: users.role }).from(users).where(eq(users.id, userId)).get();
  return { edit: isGuest(user) ? "editors" : "owner", ask: false };
}

/**
 * Writes "automation created" in the activity log for each automation a template or a copy brought (`via`), as the
 * person who used it or copied it, and with the token's name when it was done with one, as for one saved by hand.
 */
export function auditBroughtAutomations(db: Db, userId: string, made: readonly { id: string; name: string; databaseId: string }[], via: "template" | "copy"): void {
  if (!made.length) return;
  const actor = db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, userId)).get() ?? null;
  const token = currentTokenScope()?.name;
  for (const a of made)
    audit(db, null, { action: "automation.created", actor, target: automationTarget(a), details: { database: a.databaseId, via, ...(token ? { token } : {}) } });
}

/**
 * The existing page that a template fills: one that shows nothing yet, with the title, icon and cover it has; or, with `add`, a row that
 * may hold something. That one is read again when everything is written, as somebody may have typed in it while the files were copied:
 * only what it lacks then comes from the template, and the content after its own, which its history keeps as it was.
 */
export type FilledPage = { pageId: string; title: string; icon: string | null; cover: string | null; add?: false } | { pageId: string; add: true };

/** A page as it is now, for a template that adds to it: refused when it was locked meanwhile, or is gone. */
function openPage(tx: DbLike, pageId: string) {
  const page = tx.select({ kind: pages.kind, title: pages.title, icon: pages.icon, cover: pages.cover, locked: pages.locked, deletedAt: pages.deletedAt }).from(pages).where(eq(pages.id, pageId)).get();
  if (!page || page.deletedAt) throw notFound();
  assertUnlocked(page);
  return page;
}

/** Puts the blocks of a template after those of a page, whose history keeps what it was. */
async function addContent(collab: Collab, db: Db, pageId: string, content: ProseMirrorNode, userId: string, tells: boolean) {
  if (isBlankContent(content)) return;
  const blocks = [...(content.content ?? [])];
  // The page has its own line to type on at the end.
  if (!isBlankContent(readContent(collab, db, pageId))) while (isBlankContent(blocks.at(-1)!)) blocks.pop();
  const before = () => {
    const now = readContent(collab, db, pageId);
    if (!isBlankContent(now)) recordSnapshot(db, pageId, { content: now, force: true });
  };
  await appendContent(collab, db, pageId, blocks, userId, { beforeBlankLine: true, before, tells });
}

/**
 * Copies a page with everything under it: subpages, databases (columns, views, rows, row templates, automations),
 * content and attached files. Every id inside the copy (pages, columns, views, files) is replaced by the new one,
 * wherever it appears: links between pages, cells, view settings, file links, automations. Links to pages outside the
 * copy are kept.
 *
 * Of the automations of the copied databases, those the person copying may change come along (mayTakeAlong), as they are but
 * for the pages and databases chosen for their AI steps to read. They are added paused, and run as that person once turned
 * on; who may change them is said by broughtAccess. Made with a token, or from one that was set up with a token, a copy keeps to
 * the token's spaces; made in the app, also to the space it is put in. All others stay behind, and so does one whose steps write to a page
 * outside the copy that the person can't read (or a token can't reach). Each that comes is written in the activity log.
 * Button columns lose their notify steps when copied by a guest, with a token, or later by a schedule or a routine that was set up
 * with one (keepsNotifySteps). In the last two cases, a copy also goes without the steps of buttons that lead beyond the token's
 * spaces, and says so (`leftOut`). Synced blocks from outside the copy that somebody may have put there who can't read them are left
 * out of it (syncedBlocksForCopy).
 *
 * With `into`, the root's content goes into that existing page (applying a template), and its subpages under it. What such a page holds
 * already stays, see FilledPage.
 * Returns the id of the copy's root.
 */
export async function copyTree(
  db: Db,
  collab: Collab,
  dataDir: string,
  sourceId: string,
  target: CopyTarget,
  into?: FilledPage,
): Promise<string> {
  return (await copyTreeCounted(db, collab, dataDir, sourceId, target, into)).pageId;
}

/**
 * copyTree, telling also how many automations came with the copy (all of them paused), and how many stayed behind. With `filled`, for a row
 * that was added to: whether it got its title, and the cells of the template as they are for it, which the caller puts there.
 */
export async function copyTreeCounted(
  db: Db,
  collab: Collab,
  dataDir: string,
  sourceId: string,
  target: CopyTarget,
  into?: FilledPage,
): Promise<{ pageId: string; automations: TemplateAutomationsAdded; leftOut?: LeftOutOfCopy; filled?: { cells: Record<string, unknown>; titled: boolean } }> {
  const root = db.select().from(pages).where(eq(pages.id, sourceId)).get();
  if (!root) throw new Error("Unknown page");
  const below = listDescendants(db, sourceId, { keptRows: true });
  const sources = [
    root,
    ...db
      .select()
      .from(pages)
      .where(
        inArray(
          pages.id,
          below.map((p) => p.id),
        ),
      )
      .all(),
  ];
  const pageIds = sources.map((p) => p.id);

  const ids = new Map<string, string>(pageIds.map((id) => [id, randomUUID()]));
  if (into) ids.set(sourceId, into.pageId);
  else if (target.rootId) ids.set(sourceId, target.rootId);
  const databases = sources.filter((p) => p.kind === "database").map((p) => p.id);
  const props = databases.length ? db.select().from(databaseProperties).where(inArray(databaseProperties.databaseId, databases)).all() : [];
  const formerNames = props.length
    ? db.select().from(formerColumnNames).where(inArray(formerColumnNames.propertyId, props.map((p) => p.id))).orderBy(asc(sql`rowid`)).all()
    : [];
  // Whoever may only read a database isn't told what its columns were called before, and the copy is theirs.
  const onlyRead = new Set(formerNames.length ? databases.filter((id) => !atLeast(getPageRole(db, target.userId, id) ?? "viewer", "editor")) : []);
  const keptFrom = new Set(props.flatMap((p) => (onlyRead.has(p.databaseId) ? [p.id] : [])));
  const views = db
    .select()
    .from(databaseViews)
    .where(
      or(
        databases.length ? inArray(databaseViews.databaseId, databases) : undefined,
        // Linked views in the copied pages, of databases elsewhere: their filters are copied too.
        inArray(databaseViews.ownerPageId, pageIds),
      ),
    )
    .all();
  const canRead = canReadAs(db, target.userId);
  const keepNotify = keepsNotifySteps(db, target.userId);
  const access = broughtAccess(db, target.userId);
  // Asked before anything is written, while the ids are those of the original: what is copied along is in reach with it.
  const leftOut: LeftOutOfCopy = { steps: 0, columns: [] };
  // Also in a run that was set up with a token: what it copies then, the token could have copied itself.
  const limited = spacesForLater() !== null && !target.keepsButtons;
  const inReach = (button: unknown, databaseId: string | null) => {
    const copied = buttonForCopy(db, target.userId, button, { databaseId });
    leftOut.steps += copied.left;
    if (copied.choices) leftOut.choices = (leftOut.choices ?? 0) + copied.choices;
    return copied.button;
  };
  const withButtonsInReach = (node: ProseMirrorNode, databaseId: string | null): ProseMirrorNode => ({
    ...node,
    ...(node.type === "buttonBlock" && node.attrs ? { attrs: { ...node.attrs, config: inReach(node.attrs.config, databaseId) } } : {}),
    ...(node.content ? { content: node.content.map((child) => withButtonsInReach(child, databaseId)) } : {}),
  });
  if (limited) {
    for (const p of sources) if (p.contentJson) p.contentJson = withButtonsInReach(p.contentJson as ProseMirrorNode, p.kind === "row" ? p.parentId : null);
    for (const prop of props) {
      const before = leftOut.steps + (leftOut.choices ?? 0);
      const config = prop.config as { button?: unknown };
      if (config.button) prop.config = { ...config, button: inReach(config.button, prop.databaseId) };
      if (leftOut.steps + (leftOut.choices ?? 0) > before) leftOut.columns.push(prop.name);
    }
  }
  const checkOriginalIdentity = () => {
    for (const v of views) {
      if ((v.ownerPageId && !ids.has(v.ownerPageId)) || !hasRelationIdentityFilters(v.config)) continue;
      const config = viewConfigSchema.safeParse(v.config);
      if (!config.success || !canRead(v.databaseId) || (v.ownerPageId && !canRead(v.ownerPageId))) {
        throw new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
      }
      validateIdentityConfig(db, listProperties(db, v.databaseId), config.data, canRead);
    }
  };
  checkOriginalIdentity();
  const files = db.select().from(attachments).where(inArray(attachments.pageId, pageIds)).all();
  for (const x of [...props, ...views, ...files]) ids.set(x.id, randomUUID());

  // The automations that come along, read before anything is written (see above).
  const original = databases.length ? db.select().from(automations).where(inArray(automations.databaseId, databases)).orderBy(asc(automations.createdAt)).all() : [];
  const carried = original
    .map(({ databaseId, ...saved }) => {
      // Never one without a database: they were looked up by theirs.
      if (!databaseId || !mayTakeAlong(db, target.userId, { databaseId, ...saved })) return null;
      const a = { ...saved, databaseId };
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      const steps = z.array(buttonStepSchema).min(1).safeParse(a.steps);
      const conditions = readConditions(a.conditions);
      if (!trigger.success || !steps.success || !conditions) return null;
      if (steps.data.some((s) => stepTargets(s).some((id) => !ids.has(id) && !getPageRole(db, target.userId, id)))) return null;
      return { ...a, trigger: trigger.data, steps: steps.data, conditions };
    })
    .filter((a) => a !== null);

  const pattern = new RegExp([...ids.keys()].map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  const remap = <T>(value: T): T =>
    value === null || value === undefined ? value : (JSON.parse(JSON.stringify(value).replace(pattern, (m) => ids.get(m)!)) as T);

  const contents = new Map<string, ProseMirrorNode>();
  // Made from a template (a template page, or one filling a page), and not the copy of an ordinary page nor another template.
  const used = !!into || (root.template && !target.template);
  const place = into?.pageId ?? target.parentId;
  const readable = syncedBlocksForCopy(db, (id) => ids.has(id), () => (place ? editorsOf(db, place) : editorsOfSpace(db, target.workspaceId)));
  // Files are copied first (outside the transaction, which can't wait), and kept from the orphan cleaner until their
  // rows are in.
  const store = fileStore(dataDir);
  const copied = new Set<string>();
  const newFileIds = files.map((f) => ids.get(f.id)!);
  const made: { id: string; name: string; databaseId: string }[] = [];
  let titled = false;
  const writeRows = () => {
    db.transaction((tx) => {
      const filled = into?.add ? openPage(tx, into.pageId) : into;
      checkOriginalIdentity();
      const pagesCopied: ProseMirrorNode[] = [];
      for (const p of sources) {
        const id = ids.get(p.id)!;
        const content = p.contentJson ? renewBlockIds(remap(readable(p.id, p.contentJson as ProseMirrorNode)), used ? target.userId : undefined) : null;
        if (content && keptFrom.size) pagesCopied.push(content);
        if (p.id === sourceId && into) {
          if (content) contents.set(id, content);
          continue;
        }
        let encoded: ReturnType<typeof encodeContent> | null = null;
        if (content) {
          const doc = new Y.Doc();
          setProsemirrorJSON(doc, content);
          encoded = encodeContent(doc);
        }
        const isRoot = p.id === sourceId;
        tx.insert(pages)
          .values({
            id,
            workspaceId: target.workspaceId,
            parentId: isRoot ? target.parentId : ids.get(p.parentId!)!,
            kind: p.kind,
            title: p.title,
            icon: p.icon,
            description: p.description,
            fullWidth: p.fullWidth,
            compact: p.compact,
            font: p.font,
            propertiesDisplay: p.propertiesDisplay,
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
            defaultTemplateId: p.defaultTemplateId ? (ids.get(p.defaultTemplateId) ?? null) : null,
          })
          .run();
      }
      for (const prop of props) {
        const config = keepNotify ? { ...(prop.config as Record<string, unknown>) } : withoutNotifySteps({ ...(prop.config as Record<string, unknown>) });
        // A two-way relation to a database left out of the copy stays one-way.
        if (typeof config.twinPropertyId === "string" && !ids.has(config.twinPropertyId)) config.twinPropertyId = null;
        tx.insert(databaseProperties)
          .values({
            id: ids.get(prop.id)!,
            databaseId: ids.get(prop.databaseId)!,
            name: prop.name,
            type: prop.type,
            config: remap(config),
            position: prop.position,
          })
          .run();
      }
      // The buttons in its pages, copied as they are, may name a column by a name of before. One that stands there is no secret.
      const stands = namedIn(pagesCopied);
      for (const { propertyId, ...former } of formerNames)
        if (!keptFrom.has(propertyId) || stands(former.name))
          tx.insert(formerColumnNames)
            .values({ ...former, propertyId: ids.get(propertyId)! })
            .run();
      for (const v of views) {
        // A linked view's views go with its page: copied with it, left behind when it isn't copied.
        if (v.ownerPageId && !ids.has(v.ownerPageId)) continue;
        const config = remap(v.config);
        if (hasRelationIdentityFilters(config)) {
          const parsed = viewConfigSchema.safeParse(config);
          const databaseId = ids.get(v.databaseId) ?? v.databaseId;
          if (!parsed.success || !canRead(databaseId)) throw new HttpError(400, "unavailable_relation_reference", "Relation filter reference unavailable.");
          validateIdentityConfig(tx, listProperties(tx, databaseId), parsed.data, canRead);
        }
        tx.insert(databaseViews)
          .values({
            id: ids.get(v.id)!,
            databaseId: ids.get(v.databaseId) ?? v.databaseId,
            name: v.name,
            type: v.type,
            config,
            position: v.position,
            ownerPageId: v.ownerPageId ? ids.get(v.ownerPageId)! : null,
            ownerBlockId: v.ownerBlockId,
          })
          .run();
      }
      for (const a of carried) {
        const id = randomUUID();
        const databaseId = ids.get(a.databaseId)!;
        made.push({ id, name: a.name, databaseId });
        tx.insert(automations)
          .values({
            id,
            databaseId,
            name: a.name,
            enabled: false,
            trigger: remap(a.trigger),
            // Pages and databases to read were chosen with the author's rights, and web pages to read at every run by the author:
            // the copy starts with none.
            steps: remap(a.steps.map(withoutChosenSources)),
            conditions: a.conditions.length ? remap(a.conditions) : null,
            access,
            timeZone: a.timeZone,
            createdBy: target.userId,
            spaces: spacesForLater(a.spaces && [...a.spaces, target.workspaceId]),
          })
          .run();
      }
      for (const f of files) {
        const id = ids.get(f.id)!;
        if (!copied.has(f.id)) continue;
        tx.insert(attachments)
          .values({
            id,
            pageId: ids.get(f.pageId)!,
            filename: f.filename,
            mimeType: f.mimeType,
            size: f.size,
            createdBy: target.userId,
            text: f.text,
            textStatus: f.textStatus,
          })
          .run();
      }
      if (into && filled) {
        titled = !filled.title && !!root.title;
        // How a page with something in it looks is its own matter.
        const looks = !into.add || isBlankContent(readContent(collab, db, into.pageId));
        tx.update(pages)
          .set({
            title: filled.title || root.title,
            icon: filled.icon ?? root.icon,
            cover: filled.cover ?? remap(root.cover),
            coverPosition: filled.cover ? undefined : root.coverPosition,
            coverCredit: filled.cover ? undefined : root.coverCredit,
            ...(looks ? { fullWidth: root.fullWidth, compact: root.compact, font: root.font, propertiesDisplay: root.kind === "row" ? root.propertiesDisplay : undefined } : {}),
            updatedAt: new Date(),
            ...(into.add ? { updatedBy: target.userId } : {}),
          })
          .where(eq(pages.id, into.pageId))
          .run();
      }
    });
  };

  await holdFiles(newFileIds, async () => {
    for (const f of files) if (await store.copy(f.id, ids.get(f.id)!)) copied.add(f.id);
    writeRows();
  });

  const copies = new Map(pageIds.map((id) => [id, ids.get(id)!]));
  noteCopies(db, sourceId, copies);
  carryWords(db, target.userId, copies);
  // The page being filled may be open in an editor: its content goes through the live document.
  for (const [pageId, content] of contents) {
    if (into?.add) await addContent(collab, db, pageId, content, target.userId, !target.tellsLater);
    else await writeContent(collab, db, pageId, content, target.userId);
  }
  if (used && !target.tellsLater) tellMentioned(db, collab, sources.map((p) => ids.get(p.id)!).filter((id) => id !== into?.pageId), target.userId);
  // From a template (a template page, or one filling a page), or a copy of an ordinary page.
  auditBroughtAutomations(db, target.userId, made, root.template || into ? "template" : "copy");
  return { pageId: ids.get(sourceId)!, automations: { added: carried.length, paused: carried.length, left: original.length - carried.length }, ...(leftOut.steps || leftOut.choices ? { leftOut } : {}), ...(into?.add ? { filled: { cells: remap(root.props ?? {}), titled } } : {}) };
}
