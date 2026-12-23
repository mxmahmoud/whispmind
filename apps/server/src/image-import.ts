import { createHash, createHmac } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { COVER_IMAGE_TYPES, cutFileName, type DatabaseProperty } from "@whispmind/shared";
import { attachments, imageImports, pages } from "./db/schema.js";
import { listProperties } from "./databases.js";
import { downloadImage } from "./covers.js";
import { fileStore, keepFiles } from "./files.js";
import { requirePageRole } from "./permissions.js";
import { assertUnlocked } from "./locks.js";
import { fromAutomation, rowSnapshot } from "./automations.js";
import { changeOrigin } from "./origin.js";
import { recordActivity } from "./api-tokens.js";
import { getInstanceSettings } from "./settings.js";
import { decodeComponent, HttpError, notFound } from "./http.js";
import { secretKey } from "./secrets.js";

/**
 * Images copied from addresses into database rows (`POST /api/databases/:id/image-imports`, MCP
 * `import_images_from_urls`), or set as their covers (`POST /api/databases/:id/cover-imports`, MCP `set_page_covers`).
 * Downloads are off until an administrator turns them on (Administration › Security), optionally for a list of hosts.
 * The download is a cover's (public addresses only, checked as the connection is made and on each redirection; images
 * only, read from their bytes), on the default ports only, and bounded for the whole server.
 */

/** Images per call. */
export const MAX_IMAGE_IMPORTS = 100;
/** No new download starts after this long; the ones running finish (each within ITEM_TIMEOUT_MS). */
const START_BUDGET_MS = 12_000;
const ITEM_TIMEOUT_MS = 8_000;
/** Downloads running at once on the whole server, whoever asked. */
export const DOWNLOAD_SLOTS = 4;
/** Bytes one call may receive in all, failed downloads included; the items after that fail with `byte_budget_exhausted`. */
export const CALL_BYTE_BUDGET = 500 * 1024 * 1024;
/** Same cap as any cell of files. */
const MAX_FILES_IN_CELL = 50;
/** A claim whose call never finished (the server stopped meanwhile) is taken over after this long. */
const CLAIM_STALE_MS = 5 * 60_000;
/** http and https on their default ports only: a port elsewhere is often a service not meant for the internet. */
const DEFAULT_PORTS = new Set(["", "80", "443"]);

export const imageImportItem = z
  .object({
    rowId: z.string().min(1).max(64),
    url: z.string().min(1).max(2048),
    name: z.string().max(100).optional(),
    propertyId: z.string().min(1).max(200).optional(),
    operationKey: z.string().min(1).max(64),
  })
  .strict();
export const imageImportInput = z.object({ items: z.array(imageImportItem).min(1).max(MAX_IMAGE_IMPORTS) }).strict();
export type ImageImportItem = z.infer<typeof imageImportItem>;

/** What became of one item of a call. */
interface ItemResult {
  index: number;
  rowId: string;
  status: "attached" | "applied" | "replayed" | "rejected" | "failed" | "not_attempted";
  attachmentId?: string;
  code?: string;
  retryable?: boolean;
}

export interface ImageImportResult extends Omit<ItemResult, "status"> {
  status: "attached" | "replayed" | "rejected" | "failed" | "not_attempted";
}

type Outcome = Omit<ItemResult, "index" | "rowId">;
const rejected = (code: string): Outcome => ({ status: "rejected", code, retryable: false });

/**
 * The attachment an operation key stands for: the same person, row and key always give the same id, so a repeat finds
 * its file. Keyed by a secret of the server, so that nobody can work it out and take the id first (through sync).
 */
export function importedAttachmentId(appSecret: string, userId: string, rowId: string, operationKey: string): string {
  const h = createHmac("sha256", secretKey(appSecret, "whispmind-image-import")).update(`${userId}\0${rowId}\0${operationKey}`).digest();
  // A version 8 (custom) UUID, as file cells expect.
  h[6] = (h[6]! & 0x0f) | 0x80;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** Whether an address is on the administrators' list (empty list: any public host). A name also allows its subdomains. */
export function hostAllowed(allowed: readonly string[], url: URL): boolean {
  if (!allowed.length) return true;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  return allowed.some((h) => host === h || host.endsWith(`.${h}`));
}

/** The property an item names, by id or else by name (any case). */
export function findFileProperty(properties: DatabaseProperty[], wanted: string): DatabaseProperty | "unknown_property" | "ambiguous_property" | "not_a_file_property" {
  const byId = properties.find((p) => p.id === wanted);
  const matches = byId ? [byId] : properties.filter((p) => p.name.toLowerCase() === wanted.toLowerCase());
  if (!matches.length) return "unknown_property";
  if (matches.length > 1) return "ambiguous_property";
  return matches[0]!.type === "file" ? matches[0]! : "not_a_file_property";
}

/** The file's name without its extension: the one given, or the address's last segment (escapes decoded when valid). */
function baseName(item: { name?: string | undefined }, url: URL): string {
  const raw = item.name ?? decodeComponent(url.pathname.split("/").pop() ?? "");
  const name = raw
    .replace(/[\\/\r\n\0]/g, "_")
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .trim();
  return cutFileName(name, 100) || "image";
}

function failureOf(err: unknown): Outcome {
  if (err instanceof HttpError) {
    switch (err.code) {
      case "host_not_allowed":
        return rejected("host_not_allowed");
      case "cover_private":
        return rejected("url_not_allowed");
      case "too_large":
        return { status: "failed", code: "too_large", retryable: false };
      case "cover_not_image":
        return { status: "failed", code: "not_an_image", retryable: false };
      case "cover_download_failed":
        return { status: "failed", code: "download_failed", retryable: true };
      default:
        return rejected(/^[a-z0-9_]{1,64}$/.test(err.code ?? "") ? err.code : "rejected");
    }
  }
  return { status: "failed", code: "internal_error", retryable: false };
}

/** Downloads running on the whole server. A waiter gives up at its deadline, a time of `performance.now()`. */
class Slots {
  private free: number;
  private readonly waiting: ((got: boolean) => void)[] = [];
  constructor(size: number) {
    this.free = size;
  }
  take(deadline: number): Promise<boolean> {
    if (this.free > 0) {
      this.free--;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const waiter = (got: boolean) => {
        clearTimeout(timer);
        resolve(got);
      };
      const timer = setTimeout(
        () => {
          const i = this.waiting.indexOf(waiter);
          if (i >= 0) this.waiting.splice(i, 1);
          resolve(false);
        },
        Math.max(0, deadline - performance.now()),
      );
      this.waiting.push(waiter);
    });
  }
  give(): void {
    const next = this.waiting.shift();
    if (next) next(true);
    else this.free++;
  }
}

/** What one call may use: the time during which items start, and the bytes it may receive. */
export interface ImportBudgets {
  startMs: number;
  callBytes: number;
}

/**
 * Per server: the download slots, who has a call running (one each), and the budgets of a call. Kept by the server's
 * database, which all its route plugins share (each plugin sees a Fastify instance of its own).
 */
const state = new WeakMap<object, { slots: Slots; running: Set<string>; budgets: ImportBudgets }>();
function stateOf(app: FastifyInstance) {
  let s = state.get(app.db);
  if (!s) state.set(app.db, (s = { slots: new Slots(DOWNLOAD_SLOTS), running: new Set(), budgets: { startMs: START_BUDGET_MS, callBytes: CALL_BYTE_BUDGET } }));
  return s;
}

/** Tests only: smaller budgets for one server, so that running out of them can be tried. The server never calls it. */
export function setImportBudgetsForTests(app: FastifyInstance, budgets: Partial<ImportBudgets>): void {
  Object.assign(stateOf(app).budgets, budgets);
}

/** Who a call counts against, for its rate limit and for "one call at a time": the token, or else the person. */
export function importCaller(req: FastifyRequest): string {
  if (req.tokenScope) return `token:${req.tokenScope.tokenId}`;
  if (req.user) return `user:${req.user.id}`;
  return `ip:${req.ip}`;
}

/** Marks a call as running for its caller until `run` ends; null when one is already running (the caller gets 429). */
export async function oneCallAtATime<T>(app: FastifyInstance, caller: string, run: () => Promise<T>): Promise<T | null> {
  const { running } = stateOf(app);
  if (running.has(caller)) return null;
  running.add(caller);
  try {
    return await run();
  } finally {
    running.delete(caller);
  }
}

/** What a destination does with an image once it is attached to its row. */
interface Destination {
  /** A refusal known before anything is claimed or downloaded (a full cell), or null. */
  refuse?(id: string): Outcome | null;
  /** Checked again once the image is downloaded, right before it is saved: throws an HttpError to refuse it. */
  recheck?(id: string): void;
  /** Puts the attachment in place: `fresh` when it was just downloaded, otherwise a repeat of its key found it. */
  place(id: string, filename: string, fresh: boolean): Outcome;
}

/** What one item names to download: its row, the address, a file name and the key of the intent. */
type Fetch = { rowId: string; url: string; name?: string | undefined; operationKey: string };

/**
 * One call that may download images (image imports, cover imports): the server's download slots, the call's time and
 * byte budgets, the claims of operation keys, and what the call changed. `stopped` says the caller went away: no new
 * item starts.
 */
function importCall(app: FastifyInstance, req: FastifyRequest, opts: { userId: string; databaseId: string; stopped: () => boolean }) {
  const { db } = app;
  const { userId, databaseId, stopped } = opts;
  const { slots, budgets } = stateOf(app);
  const store = fileStore(app.config.dataDir);
  const hosts = getInstanceSettings(db).imageImportHosts;
  const maxBytes = Math.min(app.config.maxUploadMb, 25) * 1024 * 1024;
  // Measured with the clock that only moves forward: setting the server's time neither stretches nor cuts a call's time.
  const deadline = performance.now() + budgets.startMs;
  /** Bytes this call has received, or may still receive for the items running. */
  let reserved = 0;
  /** Rows that received a file, for the token's activity. */
  const changedRows = new Set<string>();
  /** Automations set off by the call: they start at once, and the call waits for them once, after its downloads. */
  const automations: Promise<unknown>[] = [];

  /** A port or host the address may not use, checked on the address and on each redirection. */
  function refusal(url: URL): "port_not_allowed" | "host_not_allowed" | null {
    // Tests' stand-in servers listen on other ports (see buildApp's testPrivateOrigins).
    if (!DEFAULT_PORTS.has(url.port) && !app.allowTestOrigin(url)) return "port_not_allowed";
    return hostAllowed(hosts, url) ? null : "host_not_allowed";
  }

  /** The row as the caller may change it now: an editable, unlocked, live row of this database (throws otherwise). */
  function checkRow(rowId: string) {
    const { page: row } = requirePageRole(db, userId, rowId, "editor");
    if (row.kind !== "row" || row.parentId !== databaseId || row.template) throw notFound();
    assertUnlocked(row);
  }

  /**
   * Who holds the operation key: this call from now on ("claimed"), an earlier call that finished (the attachment, to
   * replay), or a call still running. Claimed before any byte is written, so that two calls never write the same file.
   */
  function claim(id: string, rowId: string, urlDigest: string): "claimed" | { replay: string } | Outcome {
    const now = new Date();
    const inserted = db.insert(imageImports).values({ id, pageId: rowId, userId, urlDigest, claimedAt: now }).onConflictDoNothing().returning({ id: imageImports.id }).get();
    if (inserted) {
      // An attachment can't have this id unless the key was claimed: refused rather than overwritten.
      if (db.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, id)).get()) {
        db.delete(imageImports).where(eq(imageImports.id, id)).run();
        return rejected("operation_key_conflict");
      }
      return "claimed";
    }
    const held = db.select().from(imageImports).where(eq(imageImports.id, id)).get();
    if (!held) return { status: "failed", code: "operation_in_progress", retryable: true };
    if (held.urlDigest !== urlDigest || held.pageId !== rowId) return rejected("operation_key_conflict");
    if (held.completedAt) {
      const done = db.select({ pageId: attachments.pageId, filename: attachments.filename }).from(attachments).where(eq(attachments.id, id)).get();
      if (done?.pageId === rowId) return { replay: done.filename };
      if (done) return rejected("operation_key_conflict");
      // Its file was deleted since: downloaded again under the same id, by one call only.
      const retaken = db
        .update(imageImports)
        .set({ completedAt: null, claimedAt: now })
        .where(and(eq(imageImports.id, id), eq(imageImports.completedAt, held.completedAt)))
        .run();
      return retaken.changes ? "claimed" : { status: "failed", code: "operation_in_progress", retryable: true };
    }
    if (now.getTime() - held.claimedAt.getTime() < CLAIM_STALE_MS) return { status: "failed", code: "operation_in_progress", retryable: true };
    const retaken = db
      .update(imageImports)
      .set({ claimedAt: now })
      .where(and(eq(imageImports.id, id), eq(imageImports.claimedAt, held.claimedAt), isNull(imageImports.completedAt)))
      .run();
    return retaken.changes ? "claimed" : { status: "failed", code: "operation_in_progress", retryable: true };
  }

  /**
   * Downloads the image of an item whose row was just checked (nothing awaited since), attaches it to the row and hands
   * it to `to`; a repeat of its key hands over the file attached before, without downloading anything. Everything that
   * can be refused is, before the download; the row and what `to` checks are checked again before anything is written.
   */
  async function fetchInto(item: Fetch, to: Destination): Promise<Outcome> {
    let url: URL;
    try {
      url = new URL(item.url);
    } catch {
      return rejected("invalid_url");
    }
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return rejected("invalid_url");
    const refused = refusal(url);
    if (refused) return rejected(refused);
    const name = baseName(item, url);
    const id = importedAttachmentId(app.config.appSecret, userId, item.rowId, item.operationKey);
    const early = to.refuse?.(id);
    if (early) return early;

    const claimed = claim(id, item.rowId, createHash("sha256").update(url.href).digest("hex"));
    // Already attached (nothing was awaited since the checks above): only its place may still lack it.
    if (claimed !== "claimed" && "replay" in claimed) return to.place(id, claimed.replay, false);
    if (claimed !== "claimed") return claimed;

    const unclaim = () => db.delete(imageImports).where(and(eq(imageImports.id, id), isNull(imageImports.completedAt))).run();
    const remaining = budgets.callBytes - reserved;
    if (remaining <= 0) {
      unclaim();
      return { status: "failed", code: "byte_budget_exhausted", retryable: true };
    }
    const cap = Math.min(maxBytes, remaining);
    reserved += cap;
    // What arrives for this item counts against the call's budget, whether it turns out an image or not.
    let received = 0;
    // The orphan cleaner leaves the file alone until its attachment row is written (or the file removed).
    const release = keepFiles([id]);
    let stored = false;
    try {
      if (!(await slots.take(deadline))) {
        unclaim();
        return { status: "not_attempted", code: "time_budget_exhausted", retryable: true };
      }
      let image: Awaited<ReturnType<typeof downloadImage>>;
      try {
        if (stopped()) {
          unclaim();
          return { status: "not_attempted", code: "stopped", retryable: true };
        }
        let why: "port_not_allowed" | "host_not_allowed" | null = null;
        image = await downloadImage(url.href, cap, app.allowTestOrigin, {
          timeoutMs: ITEM_TIMEOUT_MS,
          acceptUrl: (u) => {
            why = refusal(u);
            return why === null;
          },
          onReceived: (bytes) => {
            received += bytes;
          },
        }).catch((err: unknown) => {
          if (err instanceof HttpError && err.code === "host_not_allowed" && why) throw new HttpError(400, why, err.message);
          if (err instanceof HttpError && err.code === "too_large" && cap < maxBytes) throw new HttpError(413, "byte_budget_exhausted", err.message);
          throw err;
        });
      } finally {
        slots.give();
      }
      const filename = cutFileName(`${name}${image.ext}`);
      await store.putBuffer(id, image.data, image.mime);
      stored = true;
      // From here to the writes nothing waits: what was checked before the download is checked again as it is now.
      checkRow(item.rowId);
      to.recheck?.(id);
      db.transaction((tx) => {
        tx.insert(attachments).values({ id, pageId: item.rowId, filename, mimeType: image.mime, size: image.data.length, createdBy: userId }).run();
        tx.update(imageImports).set({ completedAt: new Date() }).where(eq(imageImports.id, id)).run();
      });
      stored = false;
      changedRows.add(item.rowId);
      const outcome = to.place(id, filename, true);
      app.extractor.wake();
      return outcome;
    } catch (err) {
      unclaim();
      if (err instanceof HttpError && err.code === "byte_budget_exhausted") return { status: "failed", code: "byte_budget_exhausted", retryable: true };
      if (!(err instanceof HttpError)) req.log.warn({ err }, "Image import failed");
      return failureOf(err);
    } finally {
      reserved += received - cap;
      // Refused after the download: nothing of it stays.
      if (stored) await store.remove(id).catch((err) => req.log.warn({ err }, "Couldn't remove a refused image"));
      release();
    }
  }

  /**
   * Runs every item, as many at a time as the server has download slots; no item starts once the call's time is up or
   * its caller has gone. Then records the rows that received a file in the token's activity and waits for automations.
   */
  async function runAll<I extends { rowId: string }>(items: I[], run: (item: I) => Promise<Outcome>) {
    const results: ItemResult[] = new Array(items.length);
    let next = 0;
    async function worker() {
      for (;;) {
        const index = next++;
        if (index >= items.length) return;
        const item = items[index]!;
        if (stopped() || performance.now() >= deadline) {
          results[index] = { index, rowId: item.rowId, status: "not_attempted", code: stopped() ? "stopped" : "time_budget_exhausted", retryable: true };
          continue;
        }
        results[index] = { index, rowId: item.rowId, ...(await run(item)) };
      }
    }
    await Promise.all(Array.from({ length: Math.min(DOWNLOAD_SLOTS, items.length) }, worker));

    // What a token changed is in its activity, row by row.
    if (req.tokenScope) for (const rowId of changedRows) recordActivity(db, { userId, agent: req.tokenScope.name, action: "file.upload", pageId: rowId });
    await Promise.all(automations);
    const summary: Record<string, number> = {};
    for (const r of results) summary[r.status] = (summary[r.status] ?? 0) + 1;
    return { databaseId, results, summary };
  }

  return { checkRow, fetchInto, runAll, changedRows, automations };
}

/**
 * Copies images from addresses into rows. Each item is checked and run on its own, with the caller's rights on its
 * row, so one failure never stops the others; the rights, the row, its lock and the property are checked again, with
 * nothing awaited in between, right before anything is written. `stopped` says the caller went away: no new item starts.
 */
export async function importImages(
  app: FastifyInstance,
  req: FastifyRequest,
  opts: { userId: string; databaseId: string; items: ImageImportItem[]; stopped: () => boolean },
): Promise<{ databaseId: string; results: ImageImportResult[]; summary: Record<string, number> }> {
  const { db } = app;
  const { userId, databaseId, items } = opts;
  const call = importCall(app, req, opts);

  function cellOf(rowId: string, propertyId: string): { id: string; name: string }[] {
    const cell = db.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get()?.props?.[propertyId];
    return Array.isArray(cell) ? (cell as { id: string; name: string }[]) : [];
  }

  /** The cell has no room for this file: full, and not holding it already (a repeat finds its file there). */
  function cellFull(rowId: string, propertyId: string, id: string): boolean {
    const cell = cellOf(rowId, propertyId);
    return cell.length >= MAX_FILES_IN_CELL && !cell.some((f) => f.id === id);
  }

  /** Adds the file to the cell unless it is there; reads and writes without waiting. Reports whether the cell changed. */
  function addToCell(rowId: string, propertyId: string, file: { id: string; name: string }): boolean {
    const current = db.select({ props: pages.props }).from(pages).where(eq(pages.id, rowId)).get();
    const props = { ...(current?.props ?? {}) };
    const cell = Array.isArray(props[propertyId]) ? (props[propertyId] as { id: string; name: string }[]) : [];
    if (cell.some((f) => f.id === file.id)) return false;
    props[propertyId] = [...cell, file];
    db.update(pages)
      .set({ props, updatedAt: new Date(), updatedBy: userId })
      .where(eq(pages.id, rowId))
      .run();
    return true;
  }

  /** Puts the attachment in the cell, telling automations when the cell changed. Runs without waiting. */
  function fillCell(rowId: string, propertyId: string, file: { id: string; name: string }) {
    const before = fromAutomation(req) ? null : rowSnapshot(db, databaseId, rowId);
    if (!addToCell(rowId, propertyId, file)) return;
    call.changedRows.add(rowId);
    const after = before && rowSnapshot(db, databaseId, rowId);
    // Not awaited per item: they start now, and the call waits for them once, after its downloads.
    if (before && after) call.automations.push(app.automations.rowChanged({ databaseId, rowId, before, after, ...changeOrigin(req) }).catch((err) => req.log.warn({ err }, "Automations after an image import failed")));
  }

  async function run(item: ImageImportItem): Promise<Outcome> {
    // Everything that can be refused is, before the download.
    try {
      call.checkRow(item.rowId);
    } catch (err) {
      return failureOf(err);
    }
    let propertyId: string | null = null;
    if (item.propertyId !== undefined) {
      const found = findFileProperty(listProperties(db, databaseId), item.propertyId);
      if (typeof found === "string") return rejected(found);
      propertyId = found.id;
    }
    const column = propertyId;
    return call.fetchInto(item, {
      refuse: (id) => (column && cellFull(item.rowId, column, id) ? rejected("file_cell_full") : null),
      recheck: (id) => {
        if (!column) return;
        const prop = listProperties(db, databaseId).find((p) => p.id === column);
        if (!prop || prop.type !== "file") throw new HttpError(400, "not_a_file_property", "Not a file property.");
        if (cellFull(item.rowId, column, id)) throw new HttpError(400, "file_cell_full", "The cell is full.");
      },
      place: (id, filename, fresh) => {
        if (column) {
          if (!fresh && cellFull(item.rowId, column, id)) return { ...rejected("file_cell_full"), attachmentId: id };
          fillCell(item.rowId, column, { id, name: cutFileName(filename) });
        }
        return { status: fresh ? "attached" : "replayed", attachmentId: id };
      },
    });
  }

  return (await call.runAll(items, run)) as { databaseId: string; results: ImageImportResult[]; summary: Record<string, number> };
}

/** Page covers of rows set in bulk (`POST /api/databases/:id/cover-imports`, MCP `set_page_covers`). */
export const pageCoverItem = z
  .object({
    rowId: z.string().min(1).max(64),
    attachmentId: z.string().uuid().optional(),
    url: z.string().min(1).max(2048).optional(),
    name: z.string().max(100).optional(),
    coverPosition: z.number().int().min(0).max(100).optional(),
    operationKey: z.string().min(1).max(64),
  })
  .strict()
  .refine((item) => (item.attachmentId === undefined) !== (item.url === undefined), { message: "Give either attachmentId or url." });
export const pageCoversInput = z.object({ items: z.array(pageCoverItem).min(1).max(MAX_IMAGE_IMPORTS) }).strict();
export type PageCoverItem = z.infer<typeof pageCoverItem>;

export interface PageCoverResult extends Omit<ItemResult, "status"> {
  status: "applied" | "replayed" | "rejected" | "failed" | "not_attempted";
}

/**
 * Sets the page covers of rows, each from an image already attached to the row or from an address. An address is
 * downloaded and attached to the row exactly as an image import does it (the same switch, hosts, ports, slots, budgets
 * and keys); `downloads` false (image imports off) refuses those items only. Each item is checked and run on its own,
 * with the caller's rights on its row.
 */
export async function setPageCovers(
  app: FastifyInstance,
  req: FastifyRequest,
  opts: { userId: string; databaseId: string; items: PageCoverItem[]; stopped: () => boolean; downloads: boolean },
): Promise<{ databaseId: string; results: PageCoverResult[]; summary: Record<string, number> }> {
  const { db } = app;
  const { userId, items, downloads } = opts;
  const call = importCall(app, req, opts);
  /** Rows whose cover changed, for the token's activity. */
  const changed = new Set<string>();

  /**
   * Makes the attachment the row's cover, at the position given, or else the one it has when the cover stays, or 50.
   * Reads and writes without waiting. As for a cover set on the page, a credit goes and a replaced cover's file stays.
   */
  function setCover(rowId: string, id: string, position: number | undefined, fresh: boolean): Outcome {
    const cover = `/api/attachments/${id}`;
    const row = db.select({ cover: pages.cover, coverPosition: pages.coverPosition }).from(pages).where(eq(pages.id, rowId)).get();
    const kept = row && row.cover === cover ? row.coverPosition : null;
    const coverPosition = position ?? kept ?? 50;
    if (!fresh && kept === coverPosition) return { status: "replayed", attachmentId: id };
    db.update(pages).set({ cover, coverPosition, coverCredit: null, updatedAt: new Date(), updatedBy: userId }).where(eq(pages.id, rowId)).run();
    changed.add(rowId);
    return { status: "applied", attachmentId: id };
  }

  async function run(item: PageCoverItem): Promise<Outcome> {
    try {
      call.checkRow(item.rowId);
    } catch (err) {
      return failureOf(err);
    }
    if (item.attachmentId !== undefined) {
      // A file of this row a browser shows, as PATCH /api/pages/:id asks of a cover.
      const file = db.select({ pageId: attachments.pageId, mimeType: attachments.mimeType }).from(attachments).where(eq(attachments.id, item.attachmentId)).get();
      if (file?.pageId !== item.rowId) return rejected("attachment_not_found");
      if (!(COVER_IMAGE_TYPES as readonly string[]).includes(file.mimeType)) return rejected("not_a_cover_image");
      return setCover(item.rowId, item.attachmentId, item.coverPosition, false);
    }
    if (!downloads) return rejected("image_imports_off");
    const fetch: Fetch = { rowId: item.rowId, url: item.url ?? "", name: item.name, operationKey: item.operationKey };
    return call.fetchInto(fetch, { place: (id, _filename, fresh) => setCover(item.rowId, id, item.coverPosition, fresh) });
  }

  const answer = await call.runAll(items, run);
  if (req.tokenScope) for (const rowId of changed) recordActivity(db, { userId, agent: req.tokenScope.name, action: "page.update", pageId: rowId });
  return answer as { databaseId: string; results: PageCoverResult[]; summary: Record<string, number> };
}
