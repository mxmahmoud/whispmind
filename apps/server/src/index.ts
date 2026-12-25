import path from "node:path";
import { buildApp } from "./app.js";
import { cleanOrphanFiles } from "./attachments.js";
import { fileStore } from "./files.js";
import { startCleanUps, startFileSweeps } from "./clean-ups.js";
import { loadConfig } from "./config.js";
import { FolderRefused, openDb, type Db } from "./db/index.js";

// Retired or unsupported commands must not start a writable server.
if (process.argv.length > 2) throw new Error("Unsupported server command");

const config = loadConfig();
// The database file keeps its name from Nootion, for compatibility with existing data folders and backups.
let db: Db;
try {
  db = openDb(path.join(config.dataDir, "nootion.db"));
} catch (err) {
  if (!(err instanceof FolderRefused)) throw err;
  console.error(err.message);
  process.exit(1);
}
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

startCleanUps(db, app.log);
void cleanOrphanFiles(db, config.dataDir).catch((err) => app.log.warn({ err }, "Couldn't remove orphan files"));
startFileSweeps(app);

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
