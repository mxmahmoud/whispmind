import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import type { WhatsNew } from "@whispmind/shared";
import { users } from "../db/schema.js";
import { requireUser } from "../http.js";
import { currentVersion } from "../updates.js";
import { changelog, releasesSince, SEEN_MARK } from "../whats-new.js";

/** A release version ("3.3.0"), not a development build ("3.3.0-dev", "dev"). */
const isRelease = (v: string) => /^\d+\.\d+\.\d+$/.test(v);

/**
 * "What's new": the release notes of the versions this user hasn't seen yet, shown once after an update.
 * seenVersion is "" for an account created since this feature (nothing to show: it starts on this version)
 * and null for one from before (it sees the notes of the current version once). Whispmind records it with
 * SEEN_MARK ("6.1.0+whispmind"); one without was recorded by the original project, before the data folder
 * came to Whispmind.
 */
export const whatsNewRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  const markSeen = (userId: string, version: string) =>
    db.update(users).set({ seenVersion: version + SEEN_MARK }).where(eq(users.id, userId)).run();

  // The running version is sent only with release notes to show (it titles the window), not on every visit.
  app.get("/", async (req): Promise<WhatsNew> => {
    const user = requireUser(req);
    const current = currentVersion();
    if (!isRelease(current)) return { version: "", releases: [] };
    if (user.seenVersion === "") {
      markSeen(user.id, current);
      return { version: "", releases: [] };
    }
    const releases = releasesSince(changelog(user.locale), user.seenVersion, current);
    return { version: releases.length ? current : "", releases };
  });

  // "Got it": not shown again until the next update.
  app.post("/seen", async (req) => {
    const user = requireUser(req);
    const current = currentVersion();
    if (isRelease(current)) markSeen(user.id, current);
    return { ok: true };
  });
};
