import { eq, inArray, or } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  aiNoticeKey,
  buttonConfigSchema,
  calcVariables,
  cellFromText,
  fillTemplate,
  FormulaError,
  isCalendarDay,
  FORMULA_TEMPLATE,
  NOTIFY_PER_HOUR,
  NOTIFY_RECIPIENTS_MAX,
  notifiesPeople,
  parseCalcVariable,
  PEOPLE_TYPES,
  type CalcResult,
  uniqueIdText,
  type CellValue,
  t,
  tIn,
  type ButtonConfig,
  type ChangeOrigin,
  type ButtonStep,
  type DatabaseProperty,
  type DatabaseRow,
  type FormField,
  type FormulaResult,
  type Locale,
  type RunButtonInput,
  type RunButtonResult,
} from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { databaseForms, databaseViews, pages, publicForms, users } from "./db/schema.js";
import { readContent, type Collab, type ProseMirrorNode } from "./collab.js";
import { canReadAs, evaluateExpression, listProperties, getRowPage, toRow } from "./databases.js";
import { getPageMeta } from "./pages.js";
import { requirePageRole } from "./permissions.js";
import { HttpError, notFound } from "./http.js";
import type { UserRow } from "./users.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "./internal.js";
import { originHeader } from "./origin.js";
import { outboundRequest, PrivateAddressError, type OutboundResponse } from "./net.js";
import { getInstanceSettings } from "./settings.js";
import { addNotification, countTold, toldLately } from "./notifications.js";
import { addRoutineNotice } from "./routine-notices.js";
import { guestForbidden, isGuest } from "./guests.js";
import { addAiRows } from "./ai-rows.js";
import { aiAddress, aiMarkdown, aiUrlCell, aiVariables, holdsAi, noticeVariables, type AiOutcome } from "./ai-step.js";
import { sanitizeText } from "./ai-sanitize.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEBHOOK_TIMEOUT_MS = 10_000;

/** A button block's settings, found in its page's content by id. */
export function findButtonBlock(collab: Collab, db: Db, pageId: string, blockId: string): ButtonConfig | null {
  let found: unknown = null;
  const walk = (n: ProseMirrorNode) => {
    if (found) return;
    if (n.type === "buttonBlock" && n.attrs?.id === blockId) found = n.attrs.config ?? {};
    n.content?.forEach(walk);
  };
  walk(readContent(collab, db, pageId));
  if (!found) return null;
  const parsed = buttonConfigSchema.safeParse(found);
  return parsed.success ? parsed.data : null;
}

/**
 * Whether people without an account may choose what a column holds: the database's public form asks for it, or a
 * button's public form writes an answer in it. Rows don't say whether a form made them, so an automation that must not
 * trust such a value asks this of the column.
 */
export function publicFormFills(app: FastifyInstance, databaseId: string, propertyId: string): boolean {
  const { db } = app;
  const form = db.select({ config: databaseForms.config }).from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get();
  if (form?.config.questions?.some((q) => q.propertyId === propertyId)) return true;
  return db
    .select({ pageId: publicForms.pageId, blockId: publicForms.blockId })
    .from(publicForms)
    .all()
    .some(({ pageId, blockId }) =>
      findButtonBlock(app.collab, db, pageId, blockId)?.steps.some(
        (s) => s.type === "add_row" && s.databaseId === databaseId && /\{\{\s*form\./i.test(s.values[propertyId] ?? ""),
      ),
    );
}

/** Where a button was clicked: its page (or row), and the row when there is one. */
export interface ButtonContext {
  config: ButtonConfig;
  /** Null for the steps of a personal routine, which has no page: `routine` says which one it is. */
  pageId: string | null;
  /**
   * The row, if any. `removed`: a row gone to the trash, as it was just before (automations.ts, rowRemoved). Its values
   * are read from there, since the row itself no longer is; {{= }} formulas can't read it, and steps can't change it.
   */
  row: { databaseId: string; id: string; removed?: DatabaseRow } | null;
  /**
   * Names the notices its notify steps send, "<source>:<id>" (`button:<block or column id>`, `automation:<id>`): a
   * person has one entry per page and source, which a newer notice replaces. Absent: `button:<page id>`.
   */
  source?: string;
  /**
   * The person whose own action set the steps off, if any: the click, or their change to a row that set off an
   * automation. A notify step never tells them about it. Null when no person did it themselves: a form's answer, an
   * API token, an integration or a schedule.
   */
  actor?: string | null;
  /** More variables for the steps, e.g. an automation's {{weather.summary}}; the others win over them. */
  vars?: Record<string, string>;
  /** What the automation's AI step worked out, for that step and those after it. Its run ended before the steps start. */
  ai?: AiOutcome;
  /**
   * The automation these are the steps of, and its run's line in the log: they name the notices of a notify step that has
   * no page to tell about (routine-notices.ts).
   */
  routine?: { automationId: string; runId: string };
}

/** A notice key from an id: on one line and not too long (see notifications.ts). */
const noticeKey = (source: string, id: string) => `${source}:${id.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, "").slice(0, 200) || "-"}`;

/** Finds the button clicked and checks the user may see it. */
export function resolveButton(app: FastifyInstance, user: UserRow, source: RunButtonInput["source"]): ButtonContext {
  const { db } = app;
  if (source.kind === "block") {
    const { page } = requirePageRole(db, user.id, source.pageId, "viewer");
    const config = findButtonBlock(app.collab, db, page.id, source.blockId);
    if (!config) throw notFound();
    return {
      config,
      pageId: page.id,
      row: page.kind === "row" && page.parentId ? { databaseId: page.parentId, id: page.id } : null,
      source: noticeKey("button", source.blockId),
      actor: user.id,
    };
  }
  const { page } = requirePageRole(db, user.id, source.rowId, "viewer");
  if (page.kind !== "row" || page.parentId !== source.databaseId) throw notFound();
  const prop = listProperties(db, source.databaseId).find((p) => p.id === source.propertyId);
  if (prop?.type !== "button") throw notFound();
  return {
    config: buttonConfigSchema.parse(prop.config.button ?? {}),
    pageId: page.id,
    row: { databaseId: source.databaseId, id: page.id },
    source: noticeKey("button", source.propertyId),
    actor: user.id,
  };
}

/** A form answer as text, checked against its field. */
function answerText(field: FormField, value: unknown): string {
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) {
    if (field.required) throw new HttpError(400, "form_required", t("button.fieldRequired", { name: field.label }));
    return field.type === "checkbox" ? "false" : "";
  }
  switch (field.type) {
    case "checkbox":
      return value === true ? "true" : "false";
    case "number": {
      const n = Number(String(value).replace(",", "."));
      if (!Number.isFinite(n)) throw new HttpError(400, "form_invalid", t("button.fieldInvalid", { name: field.label }));
      return String(n);
    }
    case "select":
      if (!field.options?.includes(String(value))) throw new HttpError(400, "form_invalid", t("button.fieldInvalid", { name: field.label }));
      return String(value);
    case "date":
      if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(String(value))) throw new HttpError(400, "form_invalid", t("button.fieldInvalid", { name: field.label }));
      return String(value);
    case "person":
      return (Array.isArray(value) ? value : [value]).map(String).join(", ");
    default:
      return String(value).slice(0, 100_000);
  }
}

/** A cell's value as text, for {{row.<column>}}: option and people names, dates as written. */
export function cellText(prop: DatabaseProperty, value: unknown, names: Map<string, string>): string {
  if (value === null || value === undefined) return "";
  const option = (id: string) => prop.config.options?.find((o) => o.id === id)?.name ?? "";
  switch (prop.type) {
    case "select":
    case "status":
      return option(String(value));
    case "multi_select":
      return (value as string[]).map(option).filter(Boolean).join(", ");
    case "person":
    case "created_by":
    case "last_edited_by":
      return (value as string[]).map((id) => names.get(id) ?? id).join(", ");
    case "unique_id":
      return uniqueIdText(prop, value as CellValue);
    case "date": {
      const d = value as { start: string; end?: string | null };
      return d.start;
    }
    case "checkbox":
      return value ? "true" : "false";
    case "file":
      return (value as { name: string }[]).map((f) => f.name).join(", ");
    case "relation":
      return (value as string[]).join(", ");
    default:
      return typeof value === "object" ? "" : String(value);
  }
}

/** The names of these people, by id; those whose account is gone are left out. */
export function peopleNames(db: Db, ids: readonly string[]): Map<string, string> {
  if (!ids.length) return new Map();
  const found = db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [...ids]))
    .all();
  return new Map(found.map((u) => [u.id, u.name]));
}

type Call = <T>(method: "GET" | "POST" | "PATCH", url: string, body?: unknown) => Promise<T>;

/** Who the steps run as: the person clicking, or (public forms) the author of the form's link. */
export interface Runner {
  user: UserRow;
  /** Headers that authenticate the API calls the steps make. */
  headers: Record<string, string>;
  /** Answers from someone without an account: only adding rows and webhooks run. */
  anonymous: boolean;
}

/** The person making this request. */
export function requestRunner(req: FastifyRequest): Runner {
  const headers: Record<string, string> = {};
  for (const h of ["cookie", "authorization", "accept-language"] as const) if (req.headers[h]) headers[h] = String(req.headers[h]);
  return { user: req.user!, headers, anonymous: false };
}

/**
 * A user the server acts as, with a secret only this process knows (see app.ts). What it changes counts as coming from
 * `origin` (origin.ts): a form's answer unless told otherwise, as public forms are what act this way.
 */
export function actingAs(user: UserRow, locale: string | undefined, origin: ChangeOrigin = "form"): Runner {
  return {
    user,
    headers: { [ACT_AS_HEADER]: user.id, [INTERNAL_HEADER]: INTERNAL_SECRET, ...originHeader(origin), ...(locale ? { "accept-language": locale } : {}) },
    anonymous: true,
  };
}

/** Steps a public form runs: the others need someone signed in. */
export const PUBLIC_STEPS: readonly ButtonStep["type"][] = ["add_row", "webhook"];

/**
 * Steps that notify people are set up by members, in the app: never by a guest, nor with an API token (a script or an
 * agent doesn't decide on its own whom the server notifies). Checked for automations and button columns; a button in
 * a page's content is not checked when saved, so a guest's click on one tells nobody (see runButton).
 */
export function checkNotifySteps(req: FastifyRequest, user: UserRow, steps: readonly ButtonStep[] | undefined) {
  if (!notifiesPeople(steps)) return;
  if (isGuest(user)) throw guestForbidden();
  if (req.tokenScope) throw new HttpError(403, "notify_token", t("button.notifyToken"));
}

/** The people a notify step tells from a column: it must be a person column of the database. */
export function checkNotifyColumns(properties: readonly DatabaseProperty[], steps: readonly ButtonStep[]) {
  for (const step of steps) {
    if (step.type !== "notify") continue;
    for (const target of step.to) {
      if (target.kind !== "people") continue;
      const prop = properties.find((p) => p.id === target.propertyId);
      if (!prop || !PEOPLE_TYPES.includes(prop.type)) throw new HttpError(400, "bad_step", t("button.notifyNoColumn"));
    }
  }
}

/** Calls the API as the runner, with the same checks as their own requests. */
export function caller(app: FastifyInstance, auth: Record<string, string>): Call {
  return async (method, url, body) => {
    const res = await app.inject({
      method,
      url: `/api${url}`,
      headers: { ...auth, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });
    const json = res.body ? JSON.parse(res.body) : {};
    if (res.statusCode >= 400) throw new HttpError(res.statusCode, json.error ?? "step_failed", json.message ?? `HTTP ${res.statusCode}`);
    return json;
  };
}

/** Runs a button's steps in order, as the user; stops at the first step that fails, saying which. */
export async function runButton(app: FastifyInstance, runner: Runner, ctx: ButtonContext, input: RunButtonInput): Promise<RunButtonResult> {
  const { user, anonymous } = runner;
  const { db } = app;
  const { config } = ctx;
  const call = caller(app, runner.headers);
  const base = app.config.appUrl;
  const now = new Date(`${input.now}:00`);

  // Variables offered to the steps.
  const vars: Record<string, string> = {
    ...ctx.vars,
    today: input.now.slice(0, 10),
    now: input.now,
    user: anonymous ? "" : user.name,
    "user.email": anonymous ? "" : user.email,
    me: anonymous ? "" : user.id,
  };
  const page = ctx.pageId === null ? undefined : getPageMeta(db, ctx.pageId);
  if (page) Object.assign(vars, { "page.id": page.id, "page.title": page.title, "page.url": `${base}/page/${page.id}` });
  const form: Record<string, string> = {};
  for (const field of config.form?.fields ?? []) {
    form[field.label] = answerText(field, input.form[field.id]);
    vars[`form.${field.label}`] = form[field.label]!;
  }
  // The variables that hold the title of a page or a row: a notice says "Untitled" for one that is empty.
  const titleVars = new Set(["page.title", "row.title", "created.title"]);
  let rowValues: Record<string, string> = {};
  /** The row as it is now, or as it was before it was removed. */
  const readRow = (properties: DatabaseProperty[]): DatabaseRow | null => {
    if (!ctx.row) return null;
    if (ctx.row.removed) return ctx.row.removed;
    const rowPage = getRowPage(db, ctx.row.databaseId, ctx.row.id);
    return rowPage ? toRow(rowPage, properties) : null;
  };
  // The row's values, read again after a step changed it.
  const loadRow = () => {
    if (!ctx.row) return;
    const properties = listProperties(db, ctx.row.databaseId);
    const row = readRow(properties);
    if (row) {
      const names = peopleNames(
        db,
        properties.filter((p) => PEOPLE_TYPES.includes(p.type)).flatMap((p) => (row.values[p.id] as string[] | null) ?? []),
      );
      rowValues = Object.fromEntries(properties.map((p) => [p.name, cellText(p, row.values[p.id], names)]));
      Object.assign(vars, { "row.id": row.id, "row.title": row.title, "row.url": `${base}/page/${row.id}` });
      for (const [name, value] of Object.entries(rowValues)) vars[`row.${name}`] = value;
      // {{row.<column id>}} too, which a column's new name doesn't break; a column named like another's id keeps its name.
      const named = new Set(["row.id", "row.title", "row.url", ...properties.map((p) => `row.${p.name}`)].map((k) => k.toLowerCase()));
      for (const p of properties) if (!named.has(`row.${p.id}`.toLowerCase())) vars[`row.${p.id}`] = cellText(p, row.values[p.id], names);
      const title = properties.find((p) => p.type === "title");
      if (title) [title.name, title.id].forEach((key) => titleVars.add(`row.${key}`));
    }
  };
  loadRow();

  const result: RunButtonResult = { open: null, created: [] };
  const note = (text: string) => (result.notes ??= []).push(text);
  /**
   * {{= formula}}: computed as a formula column of the current row would be, e.g. {{= dateAdd(prop("Due"), 1, "weeks")}}.
   * Someone without an account gets none: a formula reads the row's columns.
   */
  const formulas = (text: string, escape: (v: string) => string = (v) => v) =>
    text.replace(FORMULA_TEMPLATE, (_, expression: string) => {
      if (anonymous) return "";
      try {
        return escape(formulaText(evaluateExpression(db, expression, ctx.row ?? null, canReadAs(db, user.id))));
      } catch (err) {
        if (err instanceof FormulaError) throw new HttpError(400, "bad_formula", t("button.formulaFailed", { expression: expression.trim(), message: err.message }));
        throw err;
      }
    });
  const fill = (text: string) => fillTemplate(formulas(text), vars);
  /** A notice's text, in the reader's language: a page or a row without a title is "Untitled" there. It is plain text. */
  const fillNotice = (text: string) => {
    const computed = formulas(text);
    const known = ctx.ai && holdsAi(text) ? noticeVariables(vars) : vars;
    const empty = [...titleVars].filter((name) => vars[name]?.trim() === "");
    return (locale: Locale) => fillTemplate(computed, { ...known, ...Object.fromEntries(empty.map((name) => [name, tIn(locale, "common.untitled")])) });
  };
  /** A text written into a page as Markdown. */
  const markdown = (text: string) => (ctx.ai && holdsAi(text) ? aiMarkdown(formulas(text), vars, ctx.ai.scope) : fill(text));
  const created = (id: string, title: string) => {
    result.created.push({ id, title });
    Object.assign(vars, { "created.id": id, "created.title": title, "created.url": `${base}/page/${id}` });
  };

  /** Cell values from a step's texts, by column id; people may be named by name or email. */
  const cells = (databaseId: string, values: Record<string, string>) => {
    const properties = listProperties(db, databaseId);
    const out: Record<string, unknown> = {};
    for (const [key, text] of Object.entries(values)) {
      const prop = properties.find((p) => p.id === key);
      if (!prop) continue;
      if (ctx.ai && prop.type === "url" && holdsAi(text)) {
        // An address the AI's run didn't gather, on a server the author didn't write, stays out.
        const address = aiUrlCell(formulas(text), vars, ctx.ai.scope);
        if (address) out[key] = address;
        continue;
      }
      let value: unknown;
      try {
        value = cellFromText(prop.type, fill(text), { now, userId: anonymous ? "" : user.id, order: user.locale === "en" ? "mdy" : "dmy" });
        if (value === undefined) continue;
        // "me" is nobody for an answer without an account.
        if (prop.type === "person") value = (value as string[]).filter(Boolean).map((v) => (UUID.test(v) ? v : findUser(db, v)));
      } catch (err) {
        // These errors say the value, and everyone who can open the database reads them in the automation's log. What an
        // AI wrote may rest on pages that only the automation's author can read.
        if (ctx.ai && text.includes("{{")) throw new HttpError(400, "invalid_value", t("error.invalidValue", { name: prop.name }));
        throw err;
      }
      out[key] = value;
    }
    return out;
  };

  /**
   * {{calc.<view>.<column>.<function>}}: the calculation, over the view's filtered rows, as the runner reads them
   * (the same answer as the table's column calculation); empty when the view has no rows. A view that is gone, or a
   * calculation the column cannot make, fails the step before it writes anything. Not for someone without an account, nor
   * for a personal routine, which has no database whose views it could name: there they are empty.
   */
  const calculations = async (step: ButtonStep) => {
    if (anonymous || ctx.pageId === null) return;
    for (const name of calcVariables(JSON.stringify(step))) {
      if (name in vars) continue;
      const parsed = parseCalcVariable(name);
      if (!parsed) throw new HttpError(400, "bad_calculation", t("button.calcBad", { name }));
      const view = db.select({ databaseId: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, parsed.viewId)).get();
      if (!view) throw new HttpError(404, "not_found", t("button.calcMissing", { name }));
      const { calc } = await call<{ calc: CalcResult | null }>("POST", `/databases/${view.databaseId}/query`, {
        viewId: parsed.viewId,
        calc: { propertyId: parsed.propertyId, fn: parsed.fn },
      });
      vars[name] = calcText(calc);
    }
  };

  const addRow = async (databaseId: string, values: Record<string, unknown>, content = "") => {
    // The day of the click, or in the automation's time zone: the columns' default dates count from it.
    const today = input.now.slice(0, 10);
    const { row } = await call<{ row: { id: string; title: string } }>("POST", `/databases/${databaseId}/rows`, {
      values,
      ...(content.trim() ? { markdown: content } : {}),
      ...(isCalendarDay(today) ? { today } : {}),
    });
    created(row.id, row.title);
    return row;
  };

  const run = async (step: ButtonStep, index: number) => {
    await calculations(step);
    switch (step.type) {
      case "ai": {
        const { ai } = ctx;
        // Only the automation engine has one work, before the steps; its result is of the kind the step asks for.
        if (!ai || ai.result.output.kind !== step.output.kind) throw new HttpError(400, "bad_step", t("ai.runError.delivery_failed"));
        for (const notice of ai.result.notices) note(t(aiNoticeKey(notice)));
        if (step.output.kind === "rows" && ai.result.output.kind === "rows") {
          const { databaseId } = step.output;
          const { added, known } = await addAiRows(db, {
            output: step.output,
            rows: ai.result.output.rows,
            // The author's own values, before the AI's variables exist: they can't be put in them.
            values: cells(databaseId, step.output.values),
            scope: ai.scope,
            add: (values) => addRow(databaseId, values),
          });
          Object.assign(vars, aiVariables(ai), {
            "ai.count": String(added.length),
            "ai.text": sanitizeText(added.flatMap((row) => (row.title ? [`- ${row.title}`] : [])).join("\n"), ai.scope),
          });
          if (known) note(t("automation.aiKnown", { count: known }));
          else if (!added.length) note(t("automation.aiNothing"));
        } else Object.assign(vars, aiVariables(ai));
        return;
      }
      case "add_row": {
        const row = await addRow(step.databaseId, cells(step.databaseId, step.values), step.content ? markdown(step.content) : "");
        if (step.open) result.open = `/page/${row.id}`;
        return;
      }
      case "update_row": {
        if (!ctx.row) throw new HttpError(400, "no_row", t("button.noRow"));
        await call("PATCH", `/databases/${ctx.row.databaseId}/rows/${ctx.row.id}`, { values: cells(ctx.row.databaseId, step.values) });
        loadRow();
        return;
      }
      case "create_page": {
        const parentId = step.parentId ?? ctx.pageId;
        if (parentId === null) throw new HttpError(400, "no_page", t("routine.notice.noParent"));
        const parent = getPageMeta(db, parentId);
        if (!parent) throw notFound();
        const title = fill(step.title).trim().slice(0, 500);
        const { page: made } = await call<{ page: { id: string; title: string } }>("POST", "/pages", { workspaceId: parent.workspaceId, parentId, title });
        if (step.templateId) await call("POST", `/pages/${made.id}/apply-template`, { templateId: step.templateId });
        const content = step.content ? markdown(step.content) : "";
        if (content.trim()) await call("POST", `/pages/${made.id}/content`, { markdown: content });
        const final = db.select({ title: pages.title }).from(pages).where(eq(pages.id, made.id)).get();
        created(made.id, final?.title ?? title);
        if (step.open) result.open = `/page/${made.id}`;
        return;
      }
      case "open": {
        const url = fill(step.url).trim().replace(base, "");
        if (!/^(\/page\/[\w-]+|https?:\/\/\S+)$/i.test(url)) throw new HttpError(400, "bad_url", t("button.badUrl"));
        result.open = url;
        return;
      }
      case "webhook": {
        // Administrators can turn webhooks off: nothing of the step is even read.
        if (!getInstanceSettings(db).webhooks) throw new HttpError(403, "webhooks_off", t("button.webhooksOff"));
        // What an AI worked out is only ever a part of the address: it never chooses the server called.
        const url = ctx.ai && holdsAi(step.url) ? (aiAddress(formulas(step.url), vars) ?? "") : fill(step.url).trim();
        if (!/^https?:\/\/\S+$/i.test(url)) throw new HttpError(400, "bad_url", t("button.badUrl"));
        // Someone without an account never chooses the server called: the host is the one the author wrote.
        if (anonymous && hostOf(url) !== hostOf(fillTemplate(step.url, {}).trim())) throw new HttpError(400, "bad_url", t("button.badUrl"));
        const body = step.body?.trim()
          ? fillTemplate(
              formulas(step.body, (v) => JSON.stringify(v).slice(1, -1)),
              vars,
              (v) => JSON.stringify(v).slice(1, -1),
            )
          : JSON.stringify({
              button: config.label,
              user: anonymous ? null : { id: user.id, name: user.name, email: user.email },
              page: page ? { id: page.id, title: page.title, url: vars["page.url"] } : null,
              row: ctx.row ? { id: ctx.row.id, values: rowValues } : null,
              form,
              created: result.created,
            });
        // The address may hold what a stranger typed in a public form: it only leads to the internet, unless administrators allow the local network.
        let res: OutboundResponse;
        try {
          res = await outboundRequest(url, {
            method: "POST",
            headers: { "content-type": "application/json", "user-agent": "Whispmind" },
            body,
            timeoutMs: WEBHOOK_TIMEOUT_MS,
            maxRedirects: 3,
            allowPrivate: getInstanceSettings(db).webhookPrivateNetworks,
          });
        } catch (err) {
          if (err instanceof PrivateAddressError) throw new HttpError(400, "webhook_private", t("button.webhookPrivate"));
          // People without an account aren't told why: the reason would describe the server's network.
          throw new HttpError(502, "webhook_failed", t("button.webhookFailed", { reason: anonymous ? "…" : (err as Error).message }));
        }
        if (!res.ok) throw new HttpError(502, "webhook_failed", t("button.webhookFailed", { reason: `HTTP ${res.status}` }));
        return;
      }
      case "notify": {
        // Guests can't set such a step up; one written into a page they edit doesn't tell anyone when they click it.
        if (isGuest(user)) {
          note(t("button.notifyGuest"));
          return;
        }
        const recipients = new Set<string>();
        for (const target of step.to) {
          if (target.kind === "runner") recipients.add(user.id);
          else if (target.kind === "users") target.userIds.forEach((id) => recipients.add(id));
          else {
            if (!ctx.row) throw new HttpError(400, "no_row", t("button.notifyNoRow"));
            const properties = listProperties(db, ctx.row.databaseId);
            const prop = properties.find((p) => p.id === target.propertyId);
            if (!prop || !PEOPLE_TYPES.includes(prop.type)) throw new HttpError(400, "bad_step", t("button.notifyNoColumn"));
            const people = (readRow(properties)?.values[prop.id] as string[] | null | undefined) ?? [];
            people.forEach((id) => recipients.add(id));
            if (!people.length && target.fallback === "runner") recipients.add(user.id);
          }
        }
        // Nobody is told about what they did themselves.
        if (ctx.actor) recipients.delete(ctx.actor);
        // Without a page, a notice has nothing its reader's rights could be checked against: only the runner gets one.
        const list = [...recipients].filter((id) => ctx.pageId !== null || id === user.id);
        if (list.length > NOTIFY_RECIPIENTS_MAX) note(t("button.notifyCapped", { count: list.length - NOTIFY_RECIPIENTS_MAX, max: NOTIFY_RECIPIENTS_MAX }));
        const title = fillNotice(step.title);
        const body = step.body ? fillNotice(step.body) : "";
        let held = 0;
        for (const userId of list.slice(0, NOTIFY_RECIPIENTS_MAX)) {
          if (toldLately(app, userId, Date.now()).length >= NOTIFY_PER_HOUR) {
            held++;
            continue;
          }
          const quiet = step.quiet === true;
          if (ctx.pageId === null) {
            // The notice of a routine that has no page, counted there. A run tells once for each of its notify steps.
            if (ctx.routine) {
              const { automationId, runId } = ctx.routine;
              await addRoutineNotice(app, { automationId, userId, key: `step${index}:${runId}`, kind: "automation", title, body, quiet });
            }
            continue;
          }
          // Each is told only if they may read the page (checked there), in the feed and, unless the step is quiet, on
          // their devices and by e-mail.
          const told = await addNotification(app, {
            userId,
            pageId: ctx.pageId,
            key: ctx.source ?? noticeKey("button", ctx.pageId),
            kind: "automation",
            title,
            body,
            actorId: ctx.actor ?? user.id,
            quiet,
          });
          if (told) countTold(app, userId, Date.now());
        }
        if (held) note(t("button.notifyHeld", { count: held, max: NOTIFY_PER_HOUR }));
        return;
      }
      case "append_page": {
        const target = step.pageId ?? ctx.pageId;
        if (target === null) throw new HttpError(400, "no_page", t("routine.notice.noTarget"));
        const content = markdown(step.content);
        if (!content.trim()) return;
        // As the runner, who must be able to edit the page: the current page or row when none is chosen.
        await call("POST", `/pages/${encodeURIComponent(target)}/content`, { markdown: content });
        return;
      }
    }
  };

  for (const [i, step] of config.steps.entries()) {
    if (anonymous && !PUBLIC_STEPS.includes(step.type)) continue;
    try {
      await run(step, i);
    } catch (err) {
      // Someone without an account is not told which row already holds a value declared unique.
      if (anonymous && err instanceof HttpError && err.code === "unique_violation") {
        throw new HttpError(409, "unique_violation", t("button.stepFailed", { number: i + 1, message: t("dbForm.duplicate") }));
      }
      const message = err instanceof Error ? err.message : String(err);
      const status = err instanceof HttpError ? err.statusCode : 400;
      throw new HttpError(status, err instanceof HttpError ? err.code : "step_failed", t("button.stepFailed", { number: i + 1, message }));
    }
  }
  return result;
}

/** A calculation as a step writes it: a plain number (no float noise), a date as written, nothing when there is none. */
function calcText(result: CalcResult | null): string {
  if (!result) return "";
  if (typeof result.value === "number") return Number.isFinite(result.value) ? String(Number(result.value.toFixed(10))) : "";
  return result.value;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A formula's result as a step writes it: a date as "2026-11-18" or "2026-11-18T09:00" (local time), a list with commas. */
export function formulaText(result: FormulaResult | null): string {
  if (!result) return "";
  switch (result.kind) {
    case "date": {
      if (result.value.length <= 10) return result.value;
      const d = new Date(result.value);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    case "list":
      return result.value.join(", ");
    case "error":
      return "";
    default:
      return String(result.value);
  }
}

/** The host of an address, or null when it has none. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** A user named by email or name, for person columns. */
function findUser(db: Db, nameOrEmail: string): string {
  const key = nameOrEmail.trim().toLowerCase();
  const found = db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(or(eq(users.email, key), eq(users.name, nameOrEmail.trim())))
    .get();
  if (!found) throw new HttpError(400, "unknown_person", t("button.unknownPerson", { name: nameOrEmail }));
  return found.id;
}
