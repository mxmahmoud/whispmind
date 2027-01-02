import type { FastifyPluginAsync } from "fastify";
import { placeOf, previewOf } from "../block-links.js";
import { notFound, requireUser } from "../http.js";
import { importCaller } from "../image-import.js";

/** Links to blocks (block-links.ts). */
export const blockLinkRoutes: FastifyPluginAsync = async (app) => {
  // Each reference in a page asks for itself, and a large page is read whole for it. Above this, a reference stays a link without its text.
  const limit = { config: { rateLimit: { max: 300, timeWindow: "1 minute", keyGenerator: importCaller } } };

  // Where the block is that a link names with its page (`page`), which it may have left since.
  app.get<{ Params: { id: string }; Querystring: { page?: string } }>("/blocks/:id/place", limit, async (req) => {
    const user = requireUser(req);
    const place = typeof req.query.page === "string" && placeOf(app.db, app.collab, user.id, req.query.page, req.params.id);
    if (!place) throw notFound();
    return place;
  });

  // What a reference to that block shows.
  app.get<{ Params: { id: string }; Querystring: { page?: string } }>("/blocks/:id/preview", limit, async (req) => {
    const user = requireUser(req);
    const block = typeof req.query.page === "string" && previewOf(app.db, app.collab, user.id, req.query.page, req.params.id);
    if (!block) throw notFound();
    return { block };
  });
};
