import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { atLeast, t } from "@whispmind/shared";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { ensureHomePage, homePageOf, recentPages, setStartPage, startPageOf, usableAsStart } from "../home.js";
import { guestForbidden, isGuest } from "../guests.js";
import { getPageRole } from "../permissions.js";
import { createDemo } from "../demo.js";

const startInput = z.object({ pageId: z.string().min(1).max(100).nullable() });

/** Each user's home page, the page they chose to open instead of it, and the pages they visited lately. */
export const homeRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  /**
   * What opens at start: `pageId` is the chosen page while the person can still use it, else the personal home
   * (`personalPageId`, always made). `custom` says which of the two it is.
   */
  const homeOf = (userId: string) => {
    const personalPageId = ensureHomePage(db, userId);
    const chosen = startPageOf(db, userId);
    return { pageId: chosen ?? personalPageId, personalPageId, custom: chosen !== null };
  };

  app.get("/home", async (req) => {
    const user = requireUser(req);
    // A user's very first visit also gets the demo page.
    const first = !homePageOf(db, user.id);
    const result = homeOf(user.id);
    if (first && app.config.demoPage !== false) {
      try {
        await createDemo(db, app.config.dataDir, user.id);
      } catch (err) {
        req.log.error(err, "demo page not created");
      }
    }
    return result;
  });

  // Opens this page (or database) at start instead of the personal home; null goes back to the home. Guests have no home.
  app.put("/home", async (req) => {
    const user = requireUser(req);
    if (isGuest(user)) throw guestForbidden();
    const { pageId } = parseBody(startInput, req.body);
    if (pageId !== null) {
      // Not readable, in the trash or unknown: 404, as for any page. Readable but of the wrong kind: said plainly.
      if (!usableAsStart(db, user.id, pageId)) {
        if (!atLeast(getPageRole(db, user.id, pageId), "viewer")) throw notFound();
        throw new HttpError(400, "not_a_start_page", t("error.notStartPage"));
      }
    }
    setStartPage(db, user.id, pageId);
    return homeOf(user.id);
  });

  // The demo page again, on request (from the account page).
  app.post("/demo", async (req) => ({ pageId: await createDemo(db, app.config.dataDir, requireUser(req).id) }));

  app.get<{ Querystring: { limit?: string } }>("/recent", async (req) => {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    return { pages: recentPages(db, requireUser(req).id, limit) };
  });
};
