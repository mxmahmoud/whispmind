import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { RELEASES_URL, type UpdateStatus } from "@whispmind/shared";
import { users } from "../db/schema.js";
import { parseBody, requireAdmin } from "../http.js";
import { currentVersion, isNewer } from "../updates.js";

/** Whether a newer Whispmind is out, for administrators; each can stop being told about a given version. */
export const updateRoutes: FastifyPluginAsync = async (app) => {
  const { db, updates, config } = app;

  /** The address that is asked, without what may be secret in it. */
  const address = (() => {
    const url = config.updateCheckUrl ?? RELEASES_URL;
    if (!URL.canParse(url)) return url;
    const { origin, pathname } = new URL(url);
    return origin + pathname;
  })();

  const status = (dismissed: string | null): UpdateStatus => {
    const current = currentVersion();
    const latest = updates.latest();
    const available = !!latest && isNewer(latest.version, current);
    return {
      current,
      checking: updates.enabled(),
      fixed: config.updateCheck ?? null,
      address,
      checkedAt: updates.checkedAt()?.toISOString() ?? null,
      failed: updates.failed(),
      latest,
      available,
      dismissed: available && dismissed === latest.version,
    };
  };

  app.get("/", async (req) => status(requireAdmin(req).dismissedUpdate));

  // "Check now".
  app.post(
    "/check",
    { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } },
    async (req) => {
      const admin = requireAdmin(req);
      await updates.check();
      return status(admin.dismissedUpdate);
    },
  );

  // Hides the warning for this version; a newer one shows it again.
  app.post("/dismiss", async (req) => {
    const admin = requireAdmin(req);
    const { version } = parseBody(
      z.object({ version: z.string().trim().min(1).max(50).nullable() }),
      req.body,
    );
    db.update(users)
      .set({ dismissedUpdate: version })
      .where(eq(users.id, admin.id))
      .run();
    return status(version);
  });
};
