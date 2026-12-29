import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { FastifyInstance, FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  atLeast,
  buttonChoicesInput,
  buttonConfigSchema,
  publicLinkProtectionInput,
  publicLinkUnlockInput,
  runButtonInput,
  t,
  tIn,
  type ButtonConfig,
  type FormField,
} from "@whispmind/shared";
import type { Db } from "../db/index.js";
import { choicesFor, publicFields } from "../button-choices.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { actingAs, approvedButton, askedInPublic, findButtonBlock, requestRunner, resolveButton, runButton } from "../buttons.js";
import { publicForms, users } from "../db/schema.js";
import { editorsOf, getChain, getPageRole, isTrashed, requirePageRole } from "../permissions.js";
import { getPageMeta } from "../pages.js";
import { isGuest } from "../guests.js";
import { addNotification } from "../notifications.js";
import type { UserRow } from "../users.js";
import { audit } from "../audit.js";
import { verifyPassword } from "../auth/password.js";
import { isExpired, protectionInfo, protectionUpdate, requireOpen, setUnlockCookie, tooManyAttempts, unlockLimiter } from "../public-access.js";

const blockInput = z.object({ pageId: z.string().min(1), blockId: z.string().min(1) });
const linkInput = blockInput.extend({
  ...publicLinkProtectionInput.shape,
  /** The button as the person sees it. Sent, it is what the form runs from now on, with their rights. */
  config: buttonConfigSchema.optional(),
  /**
   * The button as it was when the person began to change it. Sent, `config` is only published when the form is theirs and runs just
   * this: saving a button never takes somebody else's form over, nor publishes what somebody else changed before, nor makes a link
   * where there is none any more.
   */
  after: buttonConfigSchema.optional(),
  /** The link the person sees. Sent, only that one is changed: none is made in its place once somebody has taken it away. */
  token: z.string().min(1).max(100).optional(),
});

type FormLink = typeof publicForms.$inferSelect;

/** Whether a public form may run with this person's rights: a member with an open account who may edit the button's page. */
const mayRunForm = (db: Db, author: UserRow | undefined, pageId: string, opts?: { includeTrashed: boolean }): author is UserRow =>
  !!author && !author.disabled && !isGuest(author) && atLeast(getPageRole(db, author.id, pageId, opts), "editor");

/** The questions that visitors of a public form are asked; null when a column their choices come from can't be shown to them any more. */
function visitorFields(db: Db, link: FormLink, form: NonNullable<ButtonConfig["form"]>): FormField[] | null {
  try {
    return publicFields(db, link.userId, form, askedInPublic);
  } catch (err) {
    if (err instanceof HttpError) return null;
    throw err;
  }
}

/** Whether two buttons are the same, as they are stored: a setting that is there without a value is none. */
const sameButton = (a: ButtonConfig | null, b: ButtonConfig | null) => {
  const stored = (button: ButtonConfig | null): unknown => JSON.parse(JSON.stringify(button));
  return isDeepStrictEqual(stored(a), stored(b));
};

/**
 * Decides, once for each, about the links from before a public form ran a copy that somebody approved. What the page holds now is
 * approved when nobody can have used the author's rights by changing it: everyone who may edit the page may also edit each
 * database that the steps add to. Else the form is closed until somebody publishes it, and its author is told. Called before
 * the server answers anybody, so that nothing can be changed in between.
 */
export function decideOlderForms(app: FastifyInstance) {
  const { db } = app;
  for (const link of db.select().from(publicForms).where(isNull(publicForms.approved)).all()) {
    const button = findButtonBlock(app.collab, db, link.pageId, link.blockId);
    const author = db.select().from(users).where(eq(users.id, link.userId)).get();
    const editors = [...editorsOf(db, link.pageId)];
    const reached = (databaseId: string) => {
      const may = editorsOf(db, databaseId);
      return editors.every((id) => may.has(id));
    };
    // Of a page in the trash too, which may come back.
    const runs = mayRunForm(db, author, link.pageId, { includeTrashed: true });
    const approved = !!button?.form && runs && button.steps.every((step) => step.type !== "add_row" || reached(step.databaseId));
    db.update(publicForms)
      .set({ approved: approved ? button : false })
      .where(eq(publicForms.token, link.token))
      .run();
    // Without a button that asks something, there was no form before either.
    if (approved || !button?.form) continue;
    const title = button.form.title || button.label || getPageMeta(db, link.pageId)?.title;
    void addNotification(app, {
      userId: link.userId,
      pageId: link.pageId,
      key: `form:${link.token}`,
      kind: "system",
      title: (locale) => tIn(locale, "button.formClosedTitle", { title: title || tIn(locale, "common.untitled") }),
      body: (locale) => tIn(locale, runs ? "button.formClosedCheck" : "button.formClosedRights"),
    }).catch((err) => app.log.warn({ err }, "Couldn't tell the author of a public form that it is closed"));
  }
}

/** Buttons in pages and databases: their steps run on the server, as the person clicking. */
export const buttonRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;
  app.addHook("onReady", async () => decideOlderForms(app));

  app.post("/run", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req) => {
    const user = requireUser(req);
    const input = parseBody(runButtonInput, req.body);
    return runButton(app, requestRunner(req), resolveButton(app, user, input.source), input);
  });

  // What a question of the button's form offers whoever looks at the button. A search of rows asks at every pause in typing.
  app.post("/choices", { config: { rateLimit: { max: 240, timeWindow: "1 minute" } } }, async (req) => {
    const user = requireUser(req);
    const { source, fieldId, ...part } = parseBody(buttonChoicesInput, req.body);
    const field = resolveButton(app, user, source).config.form?.fields.find((f) => f.id === fieldId);
    if (!field?.source) throw notFound();
    return choicesFor(db, user.id, field, part);
  });

  /** The button of a form that visitors can be asked: not once a column its choices come from is gone, or leads to rows (publicFields). */
  const askable = (link: FormLink, button: ButtonConfig | null): ButtonConfig | null => (button?.form && visitorFields(db, link, button.form) ? button : null);

  const findLink = (pageId: string, blockId: string) =>
    db
      .select()
      .from(publicForms)
      .where(and(eq(publicForms.pageId, pageId), eq(publicForms.blockId, blockId)))
      .get();
  /**
   * What those who may edit the page are told of the link: whose rights the answers run with (`author`; guests aren't told the
   * names of people they don't know), whether the form is `closed` until somebody publishes it, and whether the button they see
   * has `changed` since it was published.
   */
  const linkInfo = (user: UserRow, link: FormLink | undefined, seen: ButtonConfig | null) => {
    if (!link) return { link: null };
    const author = db.select().from(users).where(eq(users.id, link.userId)).get();
    const approved = mayRunForm(db, author, link.pageId) ? askable(link, approvedButton(link)) : null;
    return {
      link: { token: link.token, url: `${app.config.appUrl}/f/${link.token}`, ...protectionInfo(link) },
      mine: link.userId === user.id,
      author: isGuest(user) ? null : (author?.name ?? null),
      closed: !approved,
      changed: !!approved && !sameButton(approved, seen),
    };
  };

  // The public link of a button's form: people without an account fill it in, and the steps that its author approved run with the
  // author's rights.
  app.get<{ Querystring: { pageId?: string; blockId?: string } }>("/public-link", async (req) => {
    const user = requireUser(req);
    const { pageId, blockId } = parseBody(blockInput, req.query);
    requirePageRole(db, user.id, pageId, "editor");
    return linkInfo(user, findLink(pageId, blockId), findButtonBlock(app.collab, db, pageId, blockId));
  });

  /**
   * Makes the link, or changes its password and end date (fields left out keep their value). With `config`, the person publishes
   * the button as they see it, which may not be what the page holds: it may have been changed by now, or not have their change yet.
   * The form then runs it with their rights. Without it, only the person whose rights it uses changes anything.
   */
  app.put("/public-link", async (req) => {
    const user = requireUser(req);
    const { pageId, blockId, config, after, token, ...input } = parseBody(linkInput, req.body);
    const { page } = requirePageRole(db, user.id, pageId, "editor");
    const button = findButtonBlock(app.collab, db, pageId, blockId);
    if (!button) throw notFound();
    const seen = config ?? button;
    if (!seen.form) throw new HttpError(400, "no_form", t("button.publicNeedsForm"));
    /** Says what a visitor couldn't be asked, before the button is published. */
    const checkFields = () => publicFields(db, user.id, seen.form!, askedInPublic);
    const protection = await protectionUpdate(input);
    const existing = findLink(pageId, blockId);
    const target = { type: "form" as const, id: pageId, label: page.title };
    const facts = (l: FormLink) => ({ blockId, password: !!l.passwordHash, expiresAt: l.expiresAt?.toISOString() ?? null });
    if (token !== undefined && existing?.token !== token) return linkInfo(user, existing, seen);
    if (existing) {
      const mine = existing.userId === user.id;
      const publishes = !!config && !(mine && sameButton(approvedButton(existing), config));
      // Also for one that is published as it is: a column its choices come from may have changed since, which closed the form.
      if (config && (mine || !after)) checkFields();
      if (!publishes && !Object.keys(protection).length) return linkInfo(user, existing, seen);
      if (!mine && (!config || after)) throw new HttpError(403, "not_form_author", t("button.publicAuthorOnly"));
      if (after && !sameButton(approvedButton(existing), after)) throw new HttpError(409, "form_changed", t("button.publicChanged"));
      const changed = db
        .update(publicForms)
        .set({ ...protection, ...(publishes ? { approved: config, userId: user.id } : {}) })
        .where(eq(publicForms.token, existing.token))
        .returning()
        .get();
      audit(db, req, { action: "form.public_link_changed", target, details: { ...facts(changed), ...(publishes ? { published: true, ...(mine ? {} : { takenOver: true }) } : {}) } });
      // The answers no longer come in with the rights of whoever published it before, who may be counting on them.
      if (publishes && !mine) {
        const title = seen.form.title || seen.label || page.title;
        void addNotification(app, {
          userId: existing.userId,
          pageId,
          key: `form:${existing.token}`,
          kind: "system",
          actorId: user.id,
          title: (locale) => tIn(locale, "button.formTakenTitle", { name: user.name, title: title || tIn(locale, "common.untitled") }),
          body: (locale) => tIn(locale, "button.formTakenText", { name: user.name }),
        }).catch((err) => app.log.warn({ err }, "Couldn't tell the author of a public form that somebody took it over"));
      }
      return linkInfo(user, changed, seen);
    }
    // Whoever took the link away closed the form: saving the button doesn't open it again.
    if (after) return linkInfo(user, undefined, seen);
    checkFields();
    const link = db
      .insert(publicForms)
      .values({ token: randomBytes(18).toString("base64url"), pageId, blockId, userId: user.id, approved: seen, ...protection })
      .returning()
      .get();
    audit(db, req, { action: "form.public_link_created", target, details: facts(link) });
    return linkInfo(user, link, seen);
  });

  app.delete("/public-link", async (req) => {
    const user = requireUser(req);
    const { pageId, blockId } = parseBody(blockInput, req.body);
    const { page } = requirePageRole(db, user.id, pageId, "editor");
    const removed = db
      .delete(publicForms)
      .where(and(eq(publicForms.pageId, pageId), eq(publicForms.blockId, blockId)))
      .run().changes;
    if (removed) audit(db, req, { action: "form.public_link_removed", target: { type: "form", id: pageId, label: page.title }, details: { blockId } });
    return { ok: true };
  });
};

/** Public forms, reached by their link without an account. */
export const publicFormRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  const find = (token: string) => {
    const link = db.select().from(publicForms).where(eq(publicForms.token, token)).get();
    if (!link || isTrashed(getChain(db, link.pageId))) throw notFound();
    return link;
  };

  const attempts = unlockLimiter();

  // The visitor types the form's password; the right one is remembered by a cookie for this form only.
  app.post<{ Params: { token: string } }>("/:token/unlock", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req, reply) => {
    const link = find(req.params.token);
    const { password } = parseBody(publicLinkUnlockInput, req.body);
    if (isExpired(link)) return requireOpen(app, req, reply, "form", link);
    if (!link.passwordHash) return { ok: true };
    if (!attempts(link.token)) throw tooManyAttempts();
    if (!(await verifyPassword(link.passwordHash, password))) throw new HttpError(403, "bad_password", t("public.badPassword"));
    setUnlockCookie(app, reply, "form", link);
    return { ok: true };
  });

  const resolve = (req: FastifyRequest<{ Params: { token: string } }>, reply: FastifyReply) => {
    const link = find(req.params.token);
    requireOpen(app, req, reply, "form", link);
    // Taken out of the page, or without its questions, the button has no form any more. What it runs is what was approved: the
    // page may hold what somebody else wrote since.
    const config = findButtonBlock(app.collab, db, link.pageId, link.blockId)?.form ? approvedButton(link) : null;
    const author = db.select().from(users).where(eq(users.id, link.userId)).get();
    const fields = config?.form && mayRunForm(db, author, link.pageId) ? visitorFields(db, link, config.form) : null;
    if (!config?.form || !author || !fields) throw notFound();
    return { link, config, form: config.form, author, fields };
  };

  app.get<{ Params: { token: string } }>("/:token", async (req, reply) => {
    const { link, config, form, fields } = resolve(req, reply);
    return {
      title: form.title || config.label || getPageMeta(db, link.pageId)?.title || "",
      submitLabel: config.label,
      color: config.color,
      fields,
    };
  });

  app.post<{ Params: { token: string } }>("/:token", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
    const { link, config, author } = resolve(req, reply);
    const input = parseBody(runButtonInput.omit({ source: true }), req.body);
    const ctx = { config, pageId: link.pageId, row: null };
    await runButton(app, actingAs(author, req.headers["accept-language"]), ctx, {
      ...input,
      source: { kind: "block", pageId: link.pageId, blockId: link.blockId },
    });
    return { ok: true };
  });
};
