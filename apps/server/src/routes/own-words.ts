import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { eq } from "drizzle-orm";
import type { OutsideMarks, OutsideMarksTaken } from "@whispmind/shared";
import { marksBelow, takeMarksOff } from "../ai-outside.js";
import { placesOf } from "../ai-words.js";
import { audit, type AuditEntry } from "../audit.js";
import type { Db } from "../db/index.js";
import { workspaces } from "../db/schema.js";
import { guestForbidden, isGuest } from "../guests.js";
import { forbidden, requireUser } from "../http.js";
import { isInternal } from "../internal.js";
import { getPageMeta } from "../pages.js";
import { requirePageRole } from "../permissions.js";
import type { UserRow } from "../users.js";
import { hasAssistant } from "./ai.js";

/**
 * Texts from outside make the assistant's changes wait (ai-outside.ts). That one isn't from outside, only a person can say, in the app: no
 * script with their token, no plugin and nothing that the server does for them, which such a text could itself be behind.
 */
function requireThemselves(req: FastifyRequest): UserRow {
  const user = requireUser(req);
  if (req.tokenScope || isInternal(req.headers)) throw forbidden();
  if (isGuest(user)) throw guestForbidden();
  return user;
}

const note = (req: FastifyRequest, target: AuditEntry["target"], details: Record<string, unknown>) => audit(req.server.db, req, { action: "ai.own_words", target, details });

/** Whether the person says of what they import that they wrote it themselves (`own`): it is then not noted as from outside. Refused for anybody else. */
export function saysOwn(req: FastifyRequest, own: boolean | undefined): boolean {
  if (own) requireThemselves(req);
  return !!own;
}
/** Where an import goes, for that line of the activity log: a page, or the top of a space. */
export function importTarget(db: Db, workspaceId: string, parentId: string | null | undefined): AuditEntry["target"] {
  if (parentId) return { type: "page", id: parentId, label: getPageMeta(db, parentId)?.title };
  return { type: "workspace", id: workspaceId, label: db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, workspaceId)).get()?.name };
}
/** The line itself, once the import begins. */
export const noteOwnImport = (req: FastifyRequest, target: AuditEntry["target"]) => note(req, target, { via: "import" });

/**
 * The mark of a page and all below it, for the entry of the page's menu that takes it off. A menu asks for any page there is, so whoever
 * can read it gets an answer: that there is none, where they may not take it off or have no assistant that goes by it.
 */
export const ownWordsRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  app.get<{ Params: { id: string } }>("/:id/outside", async (req): Promise<OutsideMarks> => {
    if (req.tokenScope || isInternal(req.headers)) throw forbidden();
    const user = requireUser(req);
    const { page, role } = requirePageRole(db, user.id, req.params.id, "viewer");
    return { marks: role === "full" && !isGuest(user) && hasAssistant(app, user) ? marksBelow(db, page.id) : 0 };
  });

  app.delete<{ Params: { id: string } }>("/:id/outside", async (req): Promise<OutsideMarksTaken> => {
    const user = requireThemselves(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    const marks = takeMarksOff(db, page.id);
    if (marks) note(req, { type: "page", id: page.id, label: page.title }, { pages: marks });
    return { marks, still: placesOf(db, user.id).page(page.id).outside };
  });
};
