import type { FastifyInstance } from "fastify";
import { forgetOldUndo } from "./ai-undo.js";
import { SWEEP_FIRST_DELAY, SWEEP_INTERVAL, sweepUnusedAttachments } from "./attachment-uses.js";
import { purgeOldAuditEvents } from "./audit.js";
import { purgeExpiredSessions } from "./auth/sessions.js";
import { purgeDownloadTickets } from "./database-transfer.js";
import { purgeOrphanViews } from "./databases.js";
import type { Db } from "./db/index.js";
import { clearFilesAhead } from "./files-ahead.js";
import { purgeUploadTickets } from "./upload-urls.js";

const EVERY_MS = 60 * 60 * 1000;

/** What runs out by itself, and what clears it away. */
const CLEAN_UPS: [what: string, clear: (db: Db) => unknown][] = [
  ["expired sessions", purgeExpiredSessions],
  ["orphan views", purgeOrphanViews],
  ["old audit events", purgeOldAuditEvents],
  ["old upload addresses", purgeUploadTickets],
  ["old download addresses", purgeDownloadTickets],
  ["what old changes of the assistant can be undone with", forgetOldUndo],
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

/**
 * Clears away attached files, a minute after the server starts and every 6 hours. Those that nothing shows any more (deleted
 * blocks, emptied cells): noted at each pass, deleted after 7 days, unless an administrator turned it off (Administration ›
 * Security). And always those that a computer sent ahead of a sync push that never came: nothing else removes them, as the
 * orphan cleaner leaves them alone. A failure is logged, and the next pass tries again.
 */
export function startFileSweeps(app: FastifyInstance): void {
  const sweep = () => {
    void sweepUnusedAttachments(app)
      .then((r) => r.deleted && app.log.info(`Deleted ${r.deleted} attached file(s) no longer used`))
      .catch((err) => app.log.warn({ err }, "Couldn't delete unused attached files"));
    void clearFilesAhead(app.db, app.config.dataDir)
      .then((n) => n && app.log.info(`Deleted ${n} file(s) sent ahead of a sync that never came`))
      .catch((err) => app.log.warn({ err }, "Couldn't delete files sent ahead of a sync"));
  };
  setTimeout(sweep, SWEEP_FIRST_DELAY).unref();
  setInterval(sweep, SWEEP_INTERVAL).unref();
}
