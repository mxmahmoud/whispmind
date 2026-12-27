import { createHash } from "node:crypto";
import fs from "node:fs";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { t, updatePluginInput } from "@whispmind/shared";
import { fileStore, streamToTemp } from "../files.js";
import { HttpError, notFound, parseBody, requireAdmin, requireUser } from "../http.js";
import { audit, settingsTarget } from "../audit.js";

/** The ETags of the plugin files sent, each with the state of the file it was made from. */
const etags = new Map<string, { state: string; etag: string }>();

/** Made of what the file holds: the date and the size can be the same in two releases. Null when there is no such file. */
async function etagOf(file: string): Promise<string | null> {
  const stat = await fs.promises.stat(file).catch(() => null);
  if (!stat?.isFile()) return null;
  const state = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  const known = etags.get(file);
  if (known?.state === state) return known.etag;
  const hash = createHash("sha256");
  for await (const part of fs.createReadStream(file)) hash.update(part as Buffer);
  const etag = `"${hash.digest("base64url")}"`;
  etags.set(file, { state, etag });
  return etag;
}

/**
 * Sends a file of a plugin. Its address stays the same when the plugin is updated, so the browser asks each time whether
 * the file has changed: a page must not run new code with an old library.
 */
async function sendFile(req: FastifyRequest, reply: FastifyReply, file: string, contentType: string) {
  const etag = await etagOf(file);
  if (!etag) throw notFound();
  reply.header("etag", etag).header("cache-control", "no-cache");
  // A proxy that compresses the answer makes the ETag a weak one (W/"…").
  const known = (req.headers["if-none-match"] ?? "").split(",").map((tag) => tag.trim().replace(/^W\//, ""));
  if (known.includes(etag)) return reply.code(304).send();
  return reply.header("content-type", contentType).header("x-content-type-options", "nosniff").send(fs.createReadStream(file));
}

/** Plugins as every page sees them, their browser code, and their own API routes. */
export const pluginRoutes: FastifyPluginAsync = async (app) => {
  // A recording (what is said to the AI assistant) reaches a plugin's route as it came, as a Buffer, and is kept in memory
  // only. It may be as large as any other body (bodyLimit in app.ts).
  app.addContentTypeParser(/^audio\//, { parseAs: "buffer" }, (_req, body, done) => done(null, body));

  // Public: shared pages need the blocks and code of plugins too.
  app.get("/", async () => ({ plugins: app.plugins.clientList() }));

  // The user's accounts on other services, kept by plugins ("My account").
  app.get("/accounts", async (req) => ({ accounts: app.plugins.userAccounts(requireUser(req).id) }));
  app.delete<{ Params: { id: string } }>("/accounts/:id", async (req) => {
    await app.plugins.disconnectAccount(req.params.id, requireUser(req).id);
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>("/:id/client.js", async (req, reply) => {
    const file = app.plugins.clientFile(req.params.id);
    if (!file) throw notFound();
    return sendFile(req, reply, file, "text/javascript; charset=utf-8");
  });

  // Static files a plugin ships in its assets/ folder (public too: shared pages may need them).
  app.get<{ Params: { id: string; "*": string } }>("/:id/assets/*", async (req, reply) => {
    const asset = app.plugins.assetFile(req.params.id, req.params["*"]);
    if (!asset) throw notFound();
    return sendFile(req, reply, asset.file, asset.contentType);
  });

  app.all<{ Params: { id: string; "*": string } }>("/:id/*", async (req, reply) => app.plugins.handle(req.params.id, req.params["*"], req, reply));
};

export const pluginAdminRoutes: FastifyPluginAsync = async (app) => {
  app.addHook("preHandler", async (req) => {
    requireAdmin(req);
  });
  app.get("/", async () => ({
    plugins: app.plugins.adminList(),
    broken: app.plugins.broken,
    canInstall: app.plugins.canInstall,
    folder: app.plugins.installDir,
    desktop: !!app.config.desktop,
  }));

  // Installs or updates a plugin from a .zip (one file, MAX_UPLOAD_MB at most), without restarting.
  app.post("/install", async (req) => {
    if (!app.plugins.canInstall) throw new HttpError(403, "plugin_install_off", t("plugins.installError.off"));
    const file = await req.file();
    if (!file) throw new HttpError(400, "no_file", t("error.noFile"));
    const store = fileStore(app.config.dataDir);
    const tooLarge = () => new HttpError(413, "too_large", t("error.fileTooLarge", { max: app.config.maxUploadMb }));
    const tmp = await streamToTemp(store, file.file, Infinity, tooLarge);
    try {
      if (file.file.truncated) throw tooLarge();
      const { plugin, updated } = await app.plugins.install(tmp.file);
      audit(app.db, req, {
        action: "settings.changed",
        target: settingsTarget("plugins", plugin.id),
        details: { change: updated ? "plugin_updated" : "plugin_installed", version: plugin.version },
      });
      return { plugin, updated };
    } finally {
      await fs.promises.rm(tmp.file, { force: true });
    }
  });

  // Reads the plugin folders again, after plugins were copied or removed by hand.
  app.post("/rescan", async (req) => {
    const result = await app.plugins.rescan();
    if (result.added.length || result.updated.length || result.removed.length) {
      audit(app.db, req, { action: "settings.changed", target: settingsTarget("plugins"), details: { change: "plugins_rescanned", ...result } });
    }
    return { ...result, plugins: app.plugins.adminList(), broken: app.plugins.broken };
  });

  app.delete<{ Params: { id: string } }>("/:id", async (req) => {
    await app.plugins.uninstall(req.params.id);
    audit(app.db, req, { action: "settings.changed", target: settingsTarget("plugins", req.params.id), details: { change: "plugin_uninstalled" } });
    return { ok: true };
  });
  app.patch<{ Params: { id: string } }>("/:id", async (req) => {
    const input = parseBody(updatePluginInput, req.body);
    // `dropped`: saved secrets removed because a setting they are tied to changed (their address…).
    const { dropped } = await app.plugins.update(req.params.id, input);
    audit(app.db, req, {
      action: "settings.changed",
      target: settingsTarget("plugins", req.params.id),
      details: { keys: Object.keys(input).sort(), ...(dropped.length ? { dropped } : {}) },
    });
    return { plugin: app.plugins.adminList().find((p) => p.id === req.params.id), dropped };
  });
};
