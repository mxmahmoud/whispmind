import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { trashEntriesInput, t, type TrashResult } from "@whispmind/shared";
import { HttpError, parseBody, requireUser } from "../http.js";
import type { PageMeta } from "../pages.js";
import { getChain, requirePageRole } from "../permissions.js";
import { deleteForGood, restoreFromTrash, unlinkDeleted } from "../trash.js";

/** Lets the server answer others: many entries, or large ones, take a while on a small one. */
const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * Several entries of the trash at once, for the app. Each is asked for its rights and changed by itself: one that can't be doesn't keep the
 * others. API tokens have no access to these (api-tokens.ts): they don't delete for good.
 */
export const trashRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  /** `change` with each of the entries, those further up first: a page comes back below the one it was in, when that is among them. */
  async function each(req: FastifyRequest, ids: string[], change: (id: string) => void): Promise<TrashResult> {
    const depths = new Map(ids.map((id) => [id, getChain(db, id).length]));
    const result: TrashResult = { done: 0, failed: [] };
    for (const id of [...depths.keys()].sort((a, b) => depths.get(a)! - depths.get(b)!)) {
      try {
        change(id);
        result.done++;
      } catch (err) {
        if (!(err instanceof HttpError)) req.log.error(err);
        result.failed.push({ id, reason: err instanceof HttpError ? err.message : t("error.internal") });
      }
      await nextTurn();
    }
    return result;
  }

  app.post("/restore", async (req) => {
    const user = requireUser(req);
    const { ids } = parseBody(trashEntriesInput, req.body);
    return each(req, ids, (id) => {
      const { page, chain } = requirePageRole(db, user.id, id, "full", { includeTrashed: true });
      // Somebody else brought it back a moment before: that is what was asked for.
      if (page.deletedAt) restoreFromTrash(app, req, user, page, chain);
    });
  });

  app.post("/delete", async (req) => {
    const user = requireUser(req);
    const { ids } = parseBody(trashEntriesInput, req.body);
    const deleted: PageMeta[] = [];
    const gone = new Set<string>();
    const result = await each(req, ids, (id) => {
      // It went along with a page above it.
      if (gone.has(id)) return;
      const { page } = requirePageRole(db, user.id, id, "full", { includeTrashed: true });
      for (const one of deleteForGood(app, req, page)) gone.add(one);
      // Everybody's editors are closed, and the files removed (app.ts), once for all of them.
      req.pagesGone = true;
      deleted.push(page);
    });
    await unlinkDeleted(app, deleted);
    return result;
  });
};
