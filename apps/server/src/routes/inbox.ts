import type { FastifyPluginAsync } from "fastify";
import { captureInput, t } from "@whispmind/shared";
import { HttpError, parseBody, requireUser } from "../http.js";
import { currentTokenScope } from "../api-tokens.js";
import { capture, ensureInbox, findInbox, inboxItems, inboxSpace } from "../inbox.js";
import { requirePageRole } from "../permissions.js";

/** Each user's inbox: quick notes, filed later. */
export const inboxRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  /** The inbox, for whoever may write in it: with an API token, one that reaches the personal space, read and write. */
  const inboxOf = (userId: string, min: "viewer" | "editor") => {
    const pageId = ensureInbox(db, userId);
    requirePageRole(db, userId, pageId, min);
    return pageId;
  };

  app.get("/inbox", async (req) => {
    const user = requireUser(req);
    // Reading with a token makes nothing: it only looks at an inbox that exists (the first note sent makes it).
    if (currentTokenScope() && !findInbox(db, user.id)) {
      inboxSpace(db, user.id);
      throw new HttpError(404, "no_inbox", t("error.notFound"));
    }
    const pageId = inboxOf(user.id, "viewer");
    return { pageId, items: inboxItems(db, pageId) };
  });

  app.post("/inbox", async (req) => {
    const user = requireUser(req);
    inboxOf(user.id, "editor");
    return { page: await capture(db, app.collab, user.id, parseBody(captureInput, req.body)) };
  });
};
