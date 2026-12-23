import path from "node:path";
import { buildApp } from "./app.js";
import { purgeExpiredSessions } from "./auth/sessions.js";
import { purgeOldAuditEvents } from "./audit.js";
import { cleanOrphanFiles } from "./attachments.js";
import { SWEEP_FIRST_DELAY, SWEEP_INTERVAL, sweepUnusedAttachments } from "./attachment-uses.js";
import { fileStore } from "./files.js";
import { clearFilesAhead } from "./files-ahead.js";
import { purgeUploadTickets } from "./upload-urls.js";
import { purgeDownloadTickets } from "./database-transfer.js";
import { purgeOrphanViews } from "./databases.js";
import { loadConfig } from "./config.js";
import { openDb } from "./db/index.js";

// Retired or unsupported commands must not start a writable server.
if (process.argv.length > 2) throw new Error("Unsupported server command");

const config = loadConfig();
// The database file keeps its name from Nootion, for compatibility with existing data folders and backups.
const db = openDb(path.join(config.dataDir, "nootion.db"));
const app = await buildApp({ db, config, logger: true });

// A bucket that can't be reached is said at once, rather than at the first upload.
const files = fileStore(config.dataDir);
try {
  await files.check();
} catch (err) {
  app.log.error(`Attached files: ${(err as Error).message}`);
  process.exit(1);
}
if (files.kind === "s3") app.log.info(`Attached files are kept in ${files.describe()}`);

purgeExpiredSessions(db);
void cleanOrphanFiles(db, config.dataDir).catch((err) => app.log.warn({ err }, "Couldn't remove orphan files"));
purgeOrphanViews(db);
purgeOldAuditEvents(db);
purgeUploadTickets(db);
purgeDownloadTickets(db);
// Files nothing shows any more (deleted blocks, emptied cells): noted at each pass, deleted after 7 days, unless an
// administrator turned it off (Administration › Security). In the same pass, always, files that a computer sent ahead of
// a sync push that never came.
const sweepFiles = () => {
  void sweepUnusedAttachments(app)
    .then((r) => r.deleted && app.log.info(`Deleted ${r.deleted} attached file(s) no longer used`))
    .catch((err) => app.log.warn({ err }, "Couldn't delete unused attached files"));
  void clearFilesAhead(db, config.dataDir)
    .then((n) => n && app.log.info(`Deleted ${n} file(s) sent ahead of a sync that never came`))
    .catch((err) => app.log.warn({ err }, "Couldn't delete files sent ahead of a sync"));
};
setTimeout(sweepFiles, SWEEP_FIRST_DELAY).unref();
setInterval(sweepFiles, SWEEP_INTERVAL).unref();
setInterval(
  () => {
    purgeExpiredSessions(db);
    purgeOrphanViews(db);
    purgeOldAuditEvents(db);
    purgeUploadTickets(db);
    purgeDownloadTickets(db);
  },
  60 * 60 * 1000,
).unref();

let stopping = false;
const shutdown = async () => {
  if (stopping) return;
  stopping = true;
  app.bulkLifecycle?.stopAdmission();
  await app.close();
  db.$client.close();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// Started by the desktop app: stop with it, even if it crashed and couldn't say so.
const parent = Number(process.env.WHISPMIND_DESKTOP_PARENT_PID);
if (config.desktop && parent > 0) {
  setInterval(() => {
    try {
      process.kill(parent, 0);
    } catch {
      void shutdown();
    }
  }, 5000).unref();
}

await app.listen({ port: config.port, host: config.host });
