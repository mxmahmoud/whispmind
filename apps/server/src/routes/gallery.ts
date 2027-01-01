import { randomUUID } from "node:crypto";
import { StringDecoder } from "node:string_decoder";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import {
  BUILTIN_TEMPLATES,
  currentLocale,
  isTimeZone,
  parseTemplateFile,
  publishTemplateInput,
  ROUTINES_LEFT_HEADER,
  SERVER_TEMPLATES_MAX,
  t,
  TEMPLATE_FILE_MAX_BYTES,
  templateFileSchema,
  updateServerTemplateInput,
  useGalleryTemplateInput,
  type GalleryTemplate,
  type Locale,
  type TemplateAutomationsAdded,
  type TemplateFile,
} from "@whispmind/shared";
import { pages, serverTemplates } from "../db/schema.js";
import { HttpError, notFound, parseBody, requireAdmin, requireUser } from "../http.js";
import { CAN_CREATE_ROOT_PAGES, getPageRole, pageReader, requirePageRole, requireWorkspaceRole } from "../permissions.js";
import { nextPosition, pageMeta, sortPages, toSummary } from "../pages.js";
import { getInstanceSettings } from "../settings.js";
import { assertBlankPage, copyTreeCounted } from "../templates.js";
import { builtinCategory, builtinTemplate, isBuiltinTemplate } from "../gallery-builtins.js";
import { templateContents, templateToFile, useTemplateFile } from "../gallery.js";
import { noteOutside } from "../ai-outside.js";
import { assertUnlocked } from "../locks.js";
import { audit, settingsTarget } from "../audit.js";
import { isGuest } from "../guests.js";
import { countOpened, MEMORY_ROOM } from "../input-size.js";
import { INTERNAL_HEADER, INTERNAL_SECRET } from "../internal.js";

/** What the card of a server template shows. Not its data: with the files in it that may be some 27 million characters. */
const cardColumns = {
  id: serverTemplates.id,
  name: serverTemplates.name,
  description: serverTemplates.description,
  icon: serverTemplates.icon,
  contents: serverTemplates.contents,
  sourcePageId: serverTemplates.sourcePageId,
  updatedAt: serverTemplates.updatedAt,
};
type CardRow = Pick<typeof serverTemplates.$inferSelect, keyof typeof cardColumns>;

/** The cards of the ready-made templates, by language (their contents don't change from one use to the next). */
const builtinCards = new Map<Locale, GalleryTemplate[]>();
function builtinList(locale: Locale): GalleryTemplate[] {
  let list = builtinCards.get(locale);
  if (!list) {
    list = BUILTIN_TEMPLATES.map((key) => {
      const file = builtinTemplate(key, locale);
      return {
        id: `builtin:${key}`,
        source: "builtin" as const,
        name: file.name,
        description: file.description,
        icon: file.icon,
        category: builtinCategory(key),
        contents: templateContents(file),
        automations: file.automations?.length ?? 0,
      };
    });
    builtinCards.set(locale, list);
  }
  return list;
}

/**
 * Whether someone uses a template themselves, in the app: not with an API token, nor through a call the server makes
 * for an automation, a plugin or an assistant. Only then may a ready-made template's automations start on.
 */
const inTheApp = (req: FastifyRequest) => !req.tokenScope && req.headers[INTERNAL_HEADER] !== INTERNAL_SECRET;

/** The time zone sent with a request, checked; undefined when none was sent. */
function requestTimeZone(value: string | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  if (!isTimeZone(value)) throw new HttpError(400, "bad_time_zone", t("recurrence.badTimeZone"));
  return value;
}

/**
 * How many parts a template file may hold, over all its pages: blocks and pieces of text, and whatever else stands in a list (pages,
 * columns, choices, strokes of a drawing). On a server with 512 MB so many of them just fit, and a page as long as an import makes it
 * (100,000 parts) still comes in; a server with more memory takes more.
 */
export const TEMPLATE_MAX_PARTS = Math.floor(120 * MEMORY_ROOM) * 1000;
/**
 * What the parts may be made of: lists and objects in the file, and attributes of blocks, at most. A piece of text alone is one, with a
 * bold link on it five; an image with an address and a description is four, and a page of 100,000 of them still comes in.
 */
const MAX_PIECES = TEMPLATE_MAX_PARTS * 4;
/**
 * Characters of a file, at most, without the files attached to its pages and without 20 for each list and object, which the JSON itself
 * needs. Measured with 512 MB: 50,000 long links, as many as an import puts in a page, fit (13.4 million characters in all), and so do
 * 118,000 parts of plain text with 10.7 million, but not with 11.8 where the text has signs outside of Latin-1, which take twice the memory.
 */
const MAX_CHARS = 7_500_000 * MEMORY_ROOM;

/** Whether a template file holds more than TEMPLATE_MAX_PARTS, or its blocks more than `maxAttrs` attributes. The styles of a piece of text aren't parts. */
function hasTooMuch(data: unknown, maxAttrs: number): boolean {
  let parts = 0;
  let attrs = 0;
  const pending: unknown[] = [data];
  while (pending.length) {
    const value = pending.pop();
    if (value === null || typeof value !== "object") continue;
    if (Array.isArray(value)) {
      for (const part of value) {
        if (part === null || typeof part !== "object") continue;
        if (++parts > TEMPLATE_MAX_PARTS) return true;
        pending.push(part);
      }
    } else
      for (const key in value) {
        if (key === "marks") continue;
        const inside = (value as Record<string, unknown>)[key];
        pending.push(inside);
        if (key !== "attrs" || inside === null || typeof inside !== "object") continue;
        for (const name in inside) if ((inside as Record<string, unknown>)[name] !== null && ++attrs > maxAttrs) return true;
      }
  }
  return false;
}

/** How many characters of a template file are the contents of the files attached to its pages. */
function attachedChars(data: unknown): number {
  const files = (data as { files?: unknown } | null)?.files;
  if (!Array.isArray(files)) return 0;
  return files.reduce<number>((sum, f: { data?: unknown } | null) => sum + (typeof f?.data === "string" ? f.data.length : 0), 0);
}

/** Reads the template file sent as the "file" field of a form, and the other fields. */
async function readUpload(req: FastifyRequest): Promise<{ file: TemplateFile; fields: Record<string, string> }> {
  const part = await req.file();
  if (!part) throw new HttpError(400, "no_file", t("error.noFile"));
  // Read as text at once: its bytes, too, would take as much memory as it does.
  const decoder = new StringDecoder("utf8");
  let text = "";
  let size = 0;
  for await (const chunk of part.file) {
    size += chunk.length;
    if (size > TEMPLATE_FILE_MAX_BYTES) throw new HttpError(413, "template_too_large", t("gallery.tooLarge"));
    text += decoder.write(chunk);
  }
  const fields: Record<string, string> = {};
  for (const [name, field] of Object.entries(part.fields)) {
    if (field && !Array.isArray(field) && field.type === "field") fields[name] = String(field.value);
  }
  text += decoder.end();
  const refuse = () => {
    throw new HttpError(413, "template_too_many_blocks", t("gallery.tooManyBlocks", { max: TEMPLATE_MAX_PARTS }), { maxBlocks: TEMPLATE_MAX_PARTS });
  };
  const opened = countOpened(text, MAX_PIECES);
  if (opened > MAX_PIECES) refuse();
  const file = parseTemplateFile(text, (data) => {
    if (hasTooMuch(data, MAX_PIECES - opened) || text.length - attachedChars(data) - 20 * opened > MAX_CHARS) refuse();
  });
  if (!file) throw new HttpError(400, "bad_template_file", t("gallery.notATemplateFile"));
  return { file, fields };
}

/**
 * The template gallery: the ready-made templates, those administrators share with the whole server, and the
 * template pages of the spaces; using one in an empty page or as a new page; template files to carry a template
 * elsewhere.
 */
export const galleryRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  const dataDir = app.config.dataDir;

  const settings = () => getInstanceSettings(db);
  const requireGallery = () => {
    if (!settings().templateGallery) throw new HttpError(403, "gallery_off", t("gallery.off"));
  };

  // Template pages of the spaces, as the user can read them.
  const spaceTemplates = (userId: string) => {
    const reader = pageReader(db, userId);
    return sortPages(
      db
        .select(pageMeta)
        .from(pages)
        .where(and(eq(pages.template, true), eq(pages.kind, "page"), isNull(pages.deletedAt)))
        .all()
        .filter((p) => reader.role(p.id)),
    );
  };

  /** The template behind a gallery id, as a file (ready-made or server ones); null for a template page. */
  const fileOf = (id: string): TemplateFile | null => {
    if (id.startsWith("builtin:")) {
      const key = id.slice(8);
      if (!isBuiltinTemplate(key) || !settings().builtinTemplates) throw notFound();
      return builtinTemplate(key, currentLocale());
    }
    const row = db.select().from(serverTemplates).where(eq(serverTemplates.id, id)).get();
    if (!row) return null;
    const parsed = templateFileSchema.safeParse(row.data);
    if (!parsed.success) throw new HttpError(500, "bad_template_file", t("gallery.notATemplateFile"));
    return { ...parsed.data, name: row.name, description: row.description, icon: row.icon };
  };

  /**
   * How many automations a server template brings. SQLite counts them, one template at a time, and only once for each version of it: for
   * that it reads the data from end to end.
   */
  const counted = new Map<string, { version: number; automations: number }>();
  const automationsIn = ({ id, updatedAt }: CardRow): number => {
    const version = updatedAt.getTime();
    let known = counted.get(id);
    if (known?.version !== version) {
      const count = sql<number>`coalesce(json_array_length(${serverTemplates.data}, '$.automations'), 0)`;
      known = { version, automations: db.select({ count }).from(serverTemplates).where(eq(serverTemplates.id, id)).get()?.count ?? 0 };
      counted.set(id, known);
    }
    return known.automations;
  };

  const serverCard = (row: CardRow, userId: string): GalleryTemplate => ({
    id: row.id,
    source: "server",
    name: row.name,
    description: row.description,
    icon: row.icon,
    category: null,
    contents: row.contents as GalleryTemplate["contents"],
    automations: automationsIn(row),
    // The page it came from, for those who can open it.
    sourcePageId: row.sourcePageId && getPageRole(db, userId, row.sourcePageId) ? row.sourcePageId : null,
    updatedAt: row.updatedAt.getTime(),
  });
  const cardOf = (id: string, userId: string) => serverCard(db.select(cardColumns).from(serverTemplates).where(eq(serverTemplates.id, id)).get()!, userId);

  app.get("/gallery", async (req) => {
    const user = requireUser(req);
    const s = settings();
    const spaces: GalleryTemplate[] = spaceTemplates(user.id).map((p) => ({
      id: p.id,
      source: "space",
      name: p.title,
      description: "",
      icon: p.icon,
      category: null,
      contents: [],
      workspaceId: p.workspaceId,
    }));
    if (!s.templateGallery) return { enabled: false, templates: spaces };
    const server = db
      .select(cardColumns)
      .from(serverTemplates)
      .orderBy(desc(serverTemplates.updatedAt))
      .all()
      .map((row) => serverCard(row, user.id));
    return { enabled: true, templates: [...(s.builtinTemplates ? builtinList(currentLocale()) : []), ...server, ...spaces] };
  });

  // Uses a template: fills an empty page with it, or makes a new page at the top of a space. The automations it brings
  // are added paused, unless a ready-made template is used in the app by a member, who didn't ask for them paused.
  app.post("/gallery/use", async (req): Promise<{ pageId: string; automations: TemplateAutomationsAdded }> => {
    const user = requireUser(req);
    const input = parseBody(useGalleryTemplateInput, req.body);
    const timeZone = requestTimeZone(input.timeZone);
    let target: { workspaceId: string; parentId: string | null; position: number };
    let into: { pageId: string; title: string; icon: string | null; cover: string | null } | undefined;
    if (input.pageId) {
      const { page, chain } = requirePageRole(db, user.id, input.pageId, "editor");
      if (page.kind !== "page" || page.template) throw new HttpError(400, "bad_template", t("error.badTemplate"));
      if (chain.some((c) => c.id === input.id)) throw new HttpError(400, "bad_template", t("error.badTemplate"));
      assertUnlocked(page);
      assertBlankPage(app.collab, db, page.id);
      target = { workspaceId: page.workspaceId, parentId: page.id, position: 0 };
      into = { pageId: page.id, title: page.title, icon: page.icon, cover: page.cover };
    } else {
      requireWorkspaceRole(db, user.id, input.workspaceId!, CAN_CREATE_ROOT_PAGES);
      target = { workspaceId: input.workspaceId!, parentId: null, position: nextPosition(db, input.workspaceId!, null) };
    }

    // A template page of a space: copied as "Start from a template" does. Of its automations come those the person may
    // change, paused, and the answer says how many stayed behind.
    if (!input.id.startsWith("builtin:") && !db.select({ id: serverTemplates.id }).from(serverTemplates).where(eq(serverTemplates.id, input.id)).get()) {
      const { page: template } = requirePageRole(db, user.id, input.id, "viewer");
      if (!template.template || template.kind !== "page") throw new HttpError(400, "bad_template", t("error.badTemplate"));
      return copyTreeCounted(db, app.collab, dataDir, template.id, { ...target, userId: user.id }, into);
    }
    requireGallery();
    const file = fileOf(input.id);
    if (!file) throw notFound();
    const keepEnabled = input.id.startsWith("builtin:") && input.automations !== "paused" && inTheApp(req) && !isGuest(user);
    return useTemplateFile(db, app.collab, dataDir, file, { ...target, userId: user.id, timeZone, keepEnabled }, into);
  });

  // A template as a file to download: a ready-made one, a server one, or a template page of a space.
  app.get<{ Params: { id: string } }>("/gallery/:id/file", async (req, reply) => {
    const user = requireUser(req);
    let file =
      req.params.id.startsWith("builtin:") || db.select({ id: serverTemplates.id }).from(serverTemplates).where(eq(serverTemplates.id, req.params.id)).get()
        ? (requireGallery(), fileOf(req.params.id))
        : null;
    if (!file) {
      const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
      if (page.kind !== "page") throw new HttpError(400, "not_a_page", t("error.notAPage"));
      const made = await templateToFile(db, dataDir, user.id, page.id, { name: page.title });
      file = made.file;
      void reply.header(ROUTINES_LEFT_HEADER, made.left);
      audit(db, req, { action: "export.page", target: { type: "page", id: page.id, label: page.title }, details: { format: "template" } });
    }
    return reply.header("Content-Type", "application/json; charset=utf-8").header("Cache-Control", "no-store").send(JSON.stringify(file));
  });

  // A template file, imported as a template page at the top of a space ("workspaceId" field). Its automations are
  // added paused, in the time zone of the "timeZone" field when there is one.
  app.post("/gallery/import", async (req) => {
    const user = requireUser(req);
    const { file, fields } = await readUpload(req);
    const workspaceId = fields.workspaceId ?? "";
    const timeZone = requestTimeZone(fields.timeZone);
    requireWorkspaceRole(db, user.id, workspaceId, CAN_CREATE_ROOT_PAGES);
    const used = await useTemplateFile(db, app.collab, dataDir, file, {
      workspaceId,
      parentId: null,
      position: nextPosition(db, workspaceId, null),
      userId: user.id,
      template: true,
      timeZone,
    });
    noteOutside(db, [used.pageId], "import");
    // The page is named after the template, whatever its own title was.
    db.update(pages).set({ title: file.name }).where(eq(pages.id, used.pageId)).run();
    const page = db.select(pageMeta).from(pages).where(eq(pages.id, used.pageId)).get()!;
    return { page: toSummary(page), automations: used.automations };
  });

  /* ---------- Templates of the whole server, for administrators ---------- */

  const countServer = () => db.select({ id: serverTemplates.id }).from(serverTemplates).all().length;
  const logChange = (req: FastifyRequest, details: Record<string, unknown>) =>
    audit(db, req, { action: "settings.changed", target: settingsTarget("templates"), details: { keys: ["serverTemplates"], ...details } });

  app.get("/admin/gallery", async (req) => {
    const user = requireAdmin(req);
    return {
      templates: db
        .select(cardColumns)
        .from(serverTemplates)
        .orderBy(desc(serverTemplates.updatedAt))
        .all()
        .map((row) => serverCard(row, user.id)),
    };
  });

  // Shares a template page with every space: a copy, updated when shared again. `left`: how many automations aren't in it (see templateToFile).
  app.post("/admin/gallery/publish", async (req) => {
    const user = requireAdmin(req);
    const input = parseBody(publishTemplateInput, req.body);
    const { page } = requirePageRole(db, user.id, input.pageId, "viewer");
    if (page.kind !== "page" || !page.template) throw new HttpError(400, "bad_template", t("error.badTemplate"));
    const existing = db.select(cardColumns).from(serverTemplates).where(eq(serverTemplates.sourcePageId, page.id)).get();
    if (!existing && countServer() >= SERVER_TEMPLATES_MAX) throw new HttpError(400, "too_many_templates", t("gallery.tooMany", { max: SERVER_TEMPLATES_MAX }));
    const name = page.title.trim() || t("template.untitled");
    const description = input.description ?? existing?.description ?? "";
    const { file, left } = await templateToFile(db, dataDir, user.id, page.id, { name, description }, { shared: true });
    const values = { name: file.name, description, icon: page.icon, data: file, contents: templateContents(file), updatedAt: new Date() };
    let id: string;
    if (existing) {
      id = existing.id;
      db.update(serverTemplates).set(values).where(eq(serverTemplates.id, id)).run();
    } else {
      id = randomUUID();
      db.insert(serverTemplates)
        .values({ id, ...values, sourcePageId: page.id, createdBy: user.id })
        .run();
    }
    logChange(req, { [existing ? "updated" : "added"]: name });
    return { template: cardOf(id, user.id), left };
  });

  // Whether a template page is shared with the whole server, for its banner.
  app.get<{ Params: { pageId: string } }>("/gallery/shared/:pageId", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.pageId, "viewer");
    const row = db.select(cardColumns).from(serverTemplates).where(eq(serverTemplates.sourcePageId, req.params.pageId)).get();
    return { template: row ? serverCard(row, user.id) : null };
  });

  // A template file, added to the server's templates.
  app.post("/admin/gallery/import", async (req) => {
    const user = requireAdmin(req);
    if (countServer() >= SERVER_TEMPLATES_MAX) throw new HttpError(400, "too_many_templates", t("gallery.tooMany", { max: SERVER_TEMPLATES_MAX }));
    const { file } = await readUpload(req);
    const id = randomUUID();
    db.insert(serverTemplates)
      .values({
        id,
        name: file.name,
        description: file.description,
        icon: file.icon,
        data: file,
        contents: templateContents(file),
        sourcePageId: null,
        createdBy: user.id,
      })
      .run();
    logChange(req, { added: file.name });
    return { template: cardOf(id, user.id) };
  });

  app.patch<{ Params: { id: string } }>("/admin/gallery/:id", async (req) => {
    const user = requireAdmin(req);
    const input = parseBody(updateServerTemplateInput, req.body);
    const row = db.select(cardColumns).from(serverTemplates).where(eq(serverTemplates.id, req.params.id)).get();
    if (!row) throw notFound();
    db.update(serverTemplates)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(serverTemplates.id, row.id))
      .run();
    logChange(req, { updated: input.name ?? row.name });
    return { template: cardOf(row.id, user.id) };
  });

  // Pages already made from it stay as they are.
  app.delete<{ Params: { id: string } }>("/admin/gallery/:id", async (req) => {
    requireAdmin(req);
    const row = db.select(cardColumns).from(serverTemplates).where(eq(serverTemplates.id, req.params.id)).get();
    if (!row) throw notFound();
    db.delete(serverTemplates).where(eq(serverTemplates.id, row.id)).run();
    counted.delete(row.id);
    logChange(req, { removed: row.name });
    return { ok: true };
  });
};
