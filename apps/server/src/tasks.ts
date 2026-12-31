import * as Y from "yjs";
import { and, eq, gt, gte, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { atLeast, dayString, isCalendarDay, isPlannedTask, nextTaskDay, parseTaskRepeat, TASKS_DONE_DAYS, tasksByDate, type PageRole, type TaskEntry, type TasksResponse } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages, pageTasks } from "./db/schema.js";
import { CONTENT_FIELD, prosemirrorToText, type ProseMirrorNode } from "./collab.js";
import { groupIdsOf, memberWorkspaceIds, pageReader, sharedPageIdsOf } from "./permissions.js";
import { blockOf, idsBelow } from "./pages.js";

export interface FoundTask {
  position: number;
  blockId: string | null;
  text: string;
  checked: boolean;
  date: string | null;
  mentions: string[];
  repeat: string | null;
  /** Of a repeating one that is checked: the day from which it is to be done again. */
  repeatAt: string | null;
}

const DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
const TEXT_MAX = 500;

const isChecked = (v: unknown) => v === true || v === "true";

/** The to-dos of a page's content, in their order (a to-do nested in another comes after it). */
export function findTasks(content: ProseMirrorNode | null | undefined): FoundTask[] {
  const out: FoundTask[] = [];
  const walk = (node: ProseMirrorNode) => {
    if (node.type === "taskItem") {
      // Its own line: the first block in it (the to-dos nested under it are theirs).
      const line = node.content?.[0];
      const inline = line && line.type !== "taskList" ? (line.content ?? []) : [];
      let date: string | null = null;
      const mentions: string[] = [];
      for (const c of inline) {
        if (c.type === "dateMention" && !date && typeof c.attrs?.date === "string" && DATE.test(c.attrs.date)) date = c.attrs.date;
        if (c.type === "userMention" && typeof c.attrs?.userId === "string" && c.attrs.userId && !mentions.includes(c.attrs.userId))
          mentions.push(c.attrs.userId);
        // A group mentioned: "group:<id>", for everyone in it.
        if (c.type === "userMention" && typeof c.attrs?.groupId === "string" && c.attrs.groupId && !mentions.includes(`group:${c.attrs.groupId}`))
          mentions.push(`group:${c.attrs.groupId}`);
      }
      const text = line
        ? prosemirrorToText({ ...line, content: inline.filter((c) => c.type !== "dateMention") })
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, TEXT_MAX)
        : "";
      const repeat = parseTaskRepeat(node.attrs?.repeat) ? String(node.attrs!.repeat) : null;
      const checked = isChecked(node.attrs?.checked);
      const back = node.attrs?.repeatAt;
      out.push({
        position: out.length,
        blockId: typeof node.attrs?.blockId === "string" && node.attrs.blockId ? node.attrs.blockId : null,
        text,
        checked,
        date,
        mentions,
        repeat,
        repeatAt: checked && typeof back === "string" && isCalendarDay(back) ? back : null,
      });
    }
    for (const c of node.content ?? []) walk(c);
  };
  if (content) walk(content);
  return out;
}

/**
 * A to-do as it stands on a day: a repeating one that was checked is open again from its next day on, and has that day as its date. Its page
 * says so only once somebody opens it there, which writes it (resetDueTasks in the editor).
 */
export function taskOn<T extends Pick<FoundTask, "checked" | "date" | "repeat" | "repeatAt">>(task: T, today: string): T {
  if (!task.checked || !task.repeatAt || task.repeatAt > today) return task;
  return { ...task, checked: false, repeatAt: null, date: task.repeat && task.date ? task.repeatAt + task.date.slice(10) : task.date };
}

/** The key the list gives a to-do: its block id when no other to-do of the page has the same, else its rank. */
export function taskKey(task: FoundTask, all: FoundTask[]): string {
  if (task.blockId && all.filter((t) => t.blockId === task.blockId).length === 1) return `b:${task.blockId}`;
  return `i:${task.position}`;
}

export function findTaskByKey(all: FoundTask[], key: string): FoundTask | undefined {
  if (key.startsWith("b:")) {
    const matches = all.filter((t) => t.blockId === key.slice(2));
    return matches.length === 1 ? matches[0] : undefined;
  }
  if (key.startsWith("i:")) return all[Number(key.slice(2))];
  return undefined;
}

type TaskRow = typeof pageTasks.$inferSelect;

/**
 * Writes the to-dos of a page again from its content. The moment a to-do was checked is carried over from the
 * previous rows (the same block id, else the same text); a to-do seen checked for the first time gets "now",
 * except on the first reading of a page (the existing to-dos weren't checked just now).
 */
export function rebuildPageTasks(db: Db, pageId: string, content: ProseMirrorNode | null, now = new Date()) {
  const found = findTasks(content);
  const old = db.select().from(pageTasks).where(eq(pageTasks.pageId, pageId)).all();
  const firstTime = old.length === 0;
  const byBlock = new Map<string, TaskRow>();
  const byText = new Map<string, TaskRow[]>();
  for (const r of old) {
    if (r.blockId) byBlock.set(r.blockId, r);
    byText.set(r.text, [...(byText.get(r.text) ?? []), r]);
  }
  const used = new Set<TaskRow>();
  const rows = found.map((f) => {
    let prev = f.blockId ? byBlock.get(f.blockId) : undefined;
    if (prev && used.has(prev)) prev = undefined;
    if (!prev) prev = byText.get(f.text)?.find((r) => !used.has(r));
    if (prev) used.add(prev);
    const checkedAt = !f.checked ? null : prev ? (prev.checked ? prev.checkedAt : now) : firstTime ? null : now;
    return { pageId, ...f, checkedAt };
  });
  db.transaction((tx) => {
    tx.delete(pageTasks).where(eq(pageTasks.pageId, pageId)).run();
    // A few hundred at a time: SQLite limits the values of one statement.
    for (let i = 0; i < rows.length; i += 200)
      tx.insert(pageTasks)
        .values(rows.slice(i, i + 200))
        .run();
  });
}

/**
 * Reads again the to-dos of the pages the triggers marked, at most `max` of them. Templates have none (the pages made
 * from them do). Returns how many pages were done.
 */
export function refreshPageTasks(db: Db, max = 500): number {
  const client = db.$client;
  const stale = client
    .prepare(
      `SELECT s.page_id AS id, p.content_json AS json, p.template AS template
         FROM page_tasks_stale s LEFT JOIN pages p ON p.id = s.page_id
        LIMIT ?`,
    )
    .all(max) as { id: string; json: string | null; template: number | null }[];
  if (!stale.length) return 0;
  const done = client.prepare(`DELETE FROM page_tasks_stale WHERE page_id = ?`);
  for (const r of stale) {
    let content: ProseMirrorNode | null = null;
    if (r.json && !r.template && r.json.includes('"taskItem"')) {
      try {
        content = JSON.parse(r.json) as ProseMirrorNode;
      } catch {
        content = null;
      }
    }
    if (r.template !== null) rebuildPageTasks(db, r.id, content);
    done.run(r.id);
  }
  return stale.length;
}

/** Keeps the to-dos up to date in the background, a batch at a time (all existing pages after the upgrade). */
export function createTaskIndexer(db: Db, log?: { error: (obj: unknown, msg?: string) => void }) {
  let timer: NodeJS.Timeout | null = null;
  let stopped = false;
  let started = false;
  const run = () => {
    timer = null;
    if (stopped) return;
    let more = false;
    try {
      // An older version that ran on this data in between wrote them without the day a repeating one is open again: their pages are read again.
      if (!started)
        db.$client
          .prepare(`INSERT OR IGNORE INTO page_tasks_stale (page_id) SELECT DISTINCT page_id FROM page_tasks WHERE checked = 1 AND repeat IS NOT NULL AND repeat_at IS NULL`)
          .run();
      started = true;
      more = refreshPageTasks(db, 200) === 200;
    } catch (err) {
      log?.error({ err }, "tasks index");
    }
    timer = setTimeout(run, more ? 0 : 5000);
    timer.unref();
  };
  return {
    wake() {
      if (stopped) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, 0);
      timer.unref();
    },
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

/** The pages a user may be able to read: those of their spaces, and those shared with them with their subpages. */
function sharedPageIds(db: Db, userId: string): string[] {
  const ids = new Set<string>();
  for (const pageId of sharedPageIdsOf(db, userId)) {
    ids.add(pageId);
    for (const id of idsBelow(db, pageId)) ids.add(id);
  }
  return [...ids];
}

const MAX_TASKS = 2000;
const MAX_DONE = 100;

/**
 * Every to-do of the pages the user can read, outside the trash and templates: those still to do, and those checked
 * in the last days. Filters: a space, a page, only those mentioning the user, only those with a date, only those planned
 * (isPlannedTask). The last one leaves those checked lately as they are: a box ticked by mistake is found there.
 * `soonest` puts them by date instead of by page, so that no page changed long ago hides what is overdue. `today`: the day it is for
 * the person (the server's, when it isn't known), on which repeating ones may be open again (taskOn).
 */
export function listTasks(
  db: Db,
  userId: string,
  filters: { workspaceId?: string; pageId?: string; mine?: boolean; dated?: boolean; planned?: boolean; soonest?: boolean; today?: string } = {},
  now = new Date(),
): TasksResponse {
  const { today = dayString(now) } = filters;
  // Pages changed since the last reading first: the list is always up to date.
  while (refreshPageTasks(db, 500) === 500);

  const spaces = memberWorkspaceIds(db, userId).filter((id) => !filters.workspaceId || id === filters.workspaceId);
  const sharedIds = sharedPageIds(db, userId);
  const myGroups = new Set(groupIdsOf(db, userId));

  const since = new Date(now.getTime() - TASKS_DONE_DAYS * 86_400_000);
  const select = {
    task: pageTasks,
    title: pages.title,
    icon: pages.icon,
    workspaceId: pages.workspaceId,
    updatedAt: pages.updatedAt,
    locked: pages.locked,
  };
  // One value for all ids: a statement takes no more than 32,766, and everything below a shared page can be more.
  const inReach = (ids: string[], column: typeof pages.workspaceId | typeof pages.id) =>
    ids.length ? sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))` : undefined;
  // The to-dos of a page are also those of the synced blocks made in it, which are hidden pages of their own.
  const onPage = filters.pageId ? or(eq(pages.id, filters.pageId), and(blockOf(filters.pageId), eq(pages.kind, "block"))) : undefined;
  const read = (cond: SQL | undefined) => {
    const out: { task: TaskRow; title: string; icon: string | null; workspaceId: string; updatedAt: Date; locked: boolean }[] = [];
    for (const reach of [inReach(spaces, pages.workspaceId), inReach(sharedIds, pages.id)]) {
      if (!reach) continue;
      out.push(
        ...db
          .select(select)
          .from(pageTasks)
          .innerJoin(pages, eq(pages.id, pageTasks.pageId))
          .where(and(reach, onPage, eq(pages.template, false), cond))
          .all(),
      );
    }
    return out;
  };
  const again = read(and(eq(pageTasks.checked, true), lte(pageTasks.repeatAt, today))).map((r) => ({ ...r, task: { ...taskOn(r.task, today), checkedAt: null } }));
  const open = [...read(eq(pageTasks.checked, false)), ...again];
  const done = read(and(eq(pageTasks.checked, true), gte(pageTasks.checkedAt, since), or(isNull(pageTasks.repeatAt), gt(pageTasks.repeatAt, today))));

  // Who may read and edit each page, worked out once per page.
  const reader = pageReader(db, userId);
  const roles = new Map<string, PageRole | null>();
  const roleOf = (pageId: string) => {
    if (!roles.has(pageId)) roles.set(pageId, reader.role(pageId));
    return roles.get(pageId) ?? null;
  };

  const seen = new Set<string>();
  const toEntries = (rows: typeof open) => {
    const keysOf = new Map<string, Map<number, string>>();
    const keys = (pageId: string) => {
      let m = keysOf.get(pageId);
      if (!m) {
        // Block ids shared by several to-dos of the page (copied and pasted) don't find one: those use their rank.
        const all = db.select().from(pageTasks).where(eq(pageTasks.pageId, pageId)).all();
        const found = all.map((r) => ({ ...r, mentions: r.mentions ?? [] }));
        m = new Map(found.map((f) => [f.position, taskKey(f, found)]));
        keysOf.set(pageId, m);
      }
      return m;
    };
    const out: (TaskEntry & { updatedAt: number; position: number })[] = [];
    for (const r of rows) {
      const id = `${r.task.pageId}:${r.task.position}`;
      if (seen.has(id)) continue;
      seen.add(id);
      if (filters.workspaceId && r.workspaceId !== filters.workspaceId) continue;
      const mentionsMe = (r.task.mentions ?? []).some((m) => m === userId || (m.startsWith("group:") && myGroups.has(m.slice(6))));
      if (filters.mine && !mentionsMe) continue;
      if (filters.dated && !r.task.date) continue;
      const role = roleOf(r.task.pageId);
      if (!atLeast(role, "viewer")) continue;
      out.push({
        pageId: r.task.pageId,
        pageTitle: r.title,
        pageIcon: r.icon,
        workspaceId: r.workspaceId,
        key: keys(r.task.pageId).get(r.task.position) ?? `i:${r.task.position}`,
        text: r.task.text,
        checked: r.task.checked,
        date: r.task.date,
        mentionsMe,
        repeat: r.task.repeat,
        checkedAt: r.task.checkedAt?.toISOString() ?? null,
        // A locked page's to-dos are shown, but are checked only once it is unlocked.
        canEdit: atLeast(role, "editor") && !r.locked,
        updatedAt: r.updatedAt.getTime(),
        position: r.task.position,
      });
    }
    return out;
  };

  const all = toEntries(open);
  const tasks = (filters.planned ? all.filter(isPlannedTask) : all).sort((a, b) => b.updatedAt - a.updatedAt || a.pageId.localeCompare(b.pageId) || a.position - b.position);
  if (filters.soonest) tasks.sort(tasksByDate);
  const recent = toEntries(done).sort((a, b) => (b.checkedAt ?? "").localeCompare(a.checkedAt ?? ""));
  const strip = ({ updatedAt: _u, position: _p, ...e }: TaskEntry & { updatedAt: number; position: number }): TaskEntry => e;
  return { tasks: tasks.slice(0, MAX_TASKS).map(strip), done: recent.slice(0, MAX_DONE).map(strip), truncated: tasks.length > MAX_TASKS, hidden: all.length - tasks.length };
}

/** The to-do elements of a page's Yjs document, in the order findTasks gives them. */
function yTaskItems(doc: Y.Doc): Y.XmlElement[] {
  const out: Y.XmlElement[] = [];
  const walk = (el: Y.XmlFragment | Y.XmlElement) => {
    for (const child of el.toArray()) {
      if (!(child instanceof Y.XmlElement)) continue;
      if (child.nodeName === "taskItem") out.push(child);
      walk(child);
    }
  };
  walk(doc.getXmlFragment(CONTENT_FIELD));
  return out;
}

/** The date in a to-do's own line that counts as its (see findTasks). */
function yTaskDate(item: Y.XmlElement): Y.XmlElement | undefined {
  const line = item.toArray()[0];
  if (!(line instanceof Y.XmlElement) || line.nodeName === "taskList") return undefined;
  return line.toArray().find((c): c is Y.XmlElement => c instanceof Y.XmlElement && c.nodeName === "dateMention" && DATE.test(String(c.getAttribute("date"))));
}

/**
 * Checks or unchecks a to-do in its page's document, `task` being what the page holds. A repeating to-do checked gets the day it
 * unchecks, as in the editor (after today, or after its date when that is later). One that is open again since its last time (taskOn)
 * gets the date of this time with it; its reminder is left as it is, as there is nothing to remind of any more. Returns that day, null when
 * it has none, and undefined when the to-do isn't there any more.
 */
export function setTaskChecked(doc: Y.Doc, stored: FoundTask, checked: boolean, today = dayString(new Date())): string | null | undefined {
  const el = yTaskItems(doc)[stored.position];
  if (!el) return undefined;
  const task = taskOn(stored, today);
  // Open by now without a word in its page, which the editor writes there.
  if (task !== stored && !checked) return null;
  const rule = checked ? parseTaskRepeat(el.getAttribute("repeat")) : null;
  const day = task.date?.slice(0, 10);
  const repeatAt = rule && nextTaskDay(rule, day && day > today ? day : today);
  doc.transact(() => {
    if (task.date && task.date !== stored.date) yTaskDate(el)?.setAttribute("date", task.date);
    el.setAttribute("checked", checked as unknown as string);
    if (repeatAt) el.setAttribute("repeatAt", repeatAt);
    else if (el.getAttribute("repeatAt") !== undefined) el.removeAttribute("repeatAt");
  });
  return repeatAt;
}

/** Notes at once in the list that a to-do was checked from it (the page's content is saved a moment later): `task` as it stood, `repeatAt` as it was set. */
export function noteTaskChecked(db: Db, pageId: string, task: FoundTask, checked: boolean, repeatAt: string | null = null, now = new Date()) {
  db.update(pageTasks)
    .set({ checked, date: task.date, repeatAt, checkedAt: checked ? now : null })
    .where(and(eq(pageTasks.pageId, pageId), eq(pageTasks.position, task.position)))
    .run();
}
