import { purgeOldAuditEvents } from "./audit.js";
import { purgeExpiredSessions } from "./auth/sessions.js";
import { purgeDownloadTickets } from "./database-transfer.js";
import { purgeOrphanViews } from "./databases.js";
import type { Db } from "./db/index.js";
import { purgeUploadTickets } from "./upload-urls.js";

const EVERY_MS = 60 * 60 * 1000;

/** What runs out by itself, and what clears it away. */
const CLEAN_UPS: [what: string, clear: (db: Db) => unknown][] = [
  ["expired sessions", purgeExpiredSessions],
  ["orphan views", purgeOrphanViews],
  ["old audit events", purgeOldAuditEvents],
  ["old upload addresses", purgeUploadTickets],
  ["old download addresses", purgeDownloadTickets],
];

/**
 * Clears away what has run out, now and every hour from now on. Nothing waits for it: an error thrown in a timer would end the
 * server, as when the disk is full for a while. So a failure is logged, the others go on, and the next hour tries again.
 */
export function startCleanUps(db: Db, log: { warn: (o: unknown, msg: string) => void }): NodeJS.Timeout {
  const run = () => {
    for (const [what, clear] of CLEAN_UPS) {
      try {
        clear(db);
      } catch (err) {
        log.warn({ err }, `Couldn't remove ${what}`);
      }
    }
  };
  run();
  return setInterval(run, EVERY_MS).unref();
}
