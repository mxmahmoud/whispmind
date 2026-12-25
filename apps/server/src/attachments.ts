import type { FastifyInstance, FastifyReply } from "fastify";
import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import type { MultipartFile } from "@fastify/multipart";
import * as Y from "yjs";
import { HttpError, notFound } from "./http.js";
import type { Db } from "./db/index.js";
import { eq, inArray } from "drizzle-orm";
import { attachments, pages } from "./db/schema.js";
import { appendContent, readContent, type AppendOptions, type Collab, type ProseMirrorNode } from "./collab.js";
import { attachmentUses } from "./attachment-uses.js";
import { recordAgentVersion } from "./history.js";
import { parseMarkdown } from "./markdown-in.js";
import { assertUnlocked, assertUnlockedId } from "./locks.js";
import { attachmentIdFromUrl, cutFileName, isPlayableAudio, plainFileName, t } from "@whispmind/shared";
import { fileStore, isFileBusy, removeStoredFile, streamToTemp } from "./files.js";
import { countNotRemoved, isAheadFile, notAllRemoved, type NotRemoved } from "./files-ahead.js";

export type AttachmentRow = typeof attachments.$inferSelect;

export { uploadsDir } from "./files.js";

// Types the browser may display inline. Anything else (HTML, SVG, scripts…) is always downloaded,
// so an uploaded file can never run code in the app's origin.
const INLINE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "application/pdf",
  "video/mp4",
  "video/webm",
  // Sounds, under every name isPlayableAudio takes ("audio/mp4", "audio/x-m4a" or "audio/m4a" for ".m4a", four names
  // for ".wav"…), so that audio blocks play them instead of downloading them.
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/opus",
  "audio/mp4",
  "audio/x-m4a",
  "audio/m4a",
  "audio/aac",
  "audio/x-aac",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/vnd.wave",
  "audio/webm",
  "audio/flac",
  "audio/x-flac",
  "text/plain",
]);

/** Sound files by the end of their name, for those a browser sends without a type ("application/octet-stream"). */
const AUDIO_EXTENSIONS: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  weba: "audio/webm",
  flac: "audio/flac",
};

/** The type an uploaded file is kept under: the browser's, or a sound's own when the browser gave none. */
export function uploadedMimeType(mimeType: string | undefined, filename: string): string {
  const given = (mimeType ?? "").trim();
  if (given && given !== "application/octet-stream") return given;
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  return (ext && Object.hasOwn(AUDIO_EXTENSIONS, ext) && AUDIO_EXTENSIONS[ext]) || "application/octet-stream";
}

/**
 * The type a file is shown under by the browser, or null when it is only ever downloaded. Read as isPlayableAudio
 * reads it (in lower case, without parameters such as "; codecs=opus"); a file kept without a type, as sounds were
 * before uploads got one from their name, is served under the type its name tells, when that is a sound's.
 */
export function inlineType(file: Pick<AttachmentRow, "mimeType" | "filename">): string | null {
  const type = uploadedMimeType(file.mimeType.toLowerCase().split(";")[0], file.filename);
  return INLINE_TYPES.has(type) ? type : null;
}

/**
 * Sends an attached file. A `range` header ("bytes=0-1023") gets that part only, so that videos can be played from
 * any point without being downloaded whole first. With a bucket that allows it (FILES_S3_REDIRECT), the browser is
 * sent to a link signed for a few minutes instead: access has been checked by then. `redirect: false` sends the file
 * from here all the same, for a script of the page that reads it (the PDF reader): it can't follow a link to another
 * site that doesn't allow it.
 */
export async function sendAttachment(
  reply: FastifyReply,
  dataDir: string,
  a: AttachmentRow,
  forceDownload = false,
  range?: string,
  { redirect = true }: { redirect?: boolean } = {},
) {
  const store = fileStore(dataDir);
  const shown = forceDownload ? null : inlineType(a);
  const inline = !!shown;
  const contentType = shown ?? "application/octet-stream";
  // Cleaned as it goes out too: files kept before uploads were cleaned, or brought in another way (a sync, an import, a
  // template), can still have control characters or marks that reorder text in their stored name.
  const name = plainFileName(a.filename);
  const signed = redirect ? store.signedUrl(a.id, { filename: name, contentType, inline }) : null;
  if (signed) return reply.header("cache-control", "private, no-store").redirect(signed, 302);
  let part: ReturnType<typeof byteRange> = null;
  let size: number | null = null;
  if (range) {
    size = await store.size(a.id);
    if (size === null) return notFoundFile(reply);
    part = byteRange(range, size);
    if (part === "unsatisfiable") return reply.status(416).header("content-range", `bytes */${size}`).send();
  }
  const opened = await store.open(a.id, part ?? undefined);
  if (!opened) return notFoundFile(reply);
  size = opened.size;
  if (part) reply.status(206).header("content-range", `bytes ${part.start}-${part.end}/${size}`);
  reply
    .header("content-type", contentType)
    .header("content-length", part ? part.end - part.start + 1 : size)
    .header("accept-ranges", "bytes")
    .header("content-disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`)
    .header("x-content-type-options", "nosniff")
    .header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
    .header("cache-control", "private, max-age=3600");
  return reply.send(opened.stream);
}


export type GalleryAttachment = Pick<AttachmentRow, "id" | "pageId" | "filename" | "mimeType" | "size">;

export const GALLERY_RASTER_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

function rasterSignature(mime: string, prefix: Buffer): boolean {
  if (prefix.length !== 12) return false;
  switch (mime) {
    case "image/png": return prefix.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case "image/jpeg": return prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255;
    case "image/gif": return prefix.subarray(0, 6).equals(Buffer.from("GIF87a")) || prefix.subarray(0, 6).equals(Buffer.from("GIF89a"));
    case "image/webp": return prefix.subarray(0, 4).equals(Buffer.from("RIFF")) && prefix.subarray(8, 12).equals(Buffer.from("WEBP"));
    default: return false;
  }
}

/** Consume only a bounded prefix, keeping the native stream paused for final authorization. */
function rasterPrefix(stream: Readable): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      stream.off("readable", readable);
      stream.off("end", ended);
      stream.off("close", ended);
      stream.off("error", failed);
    };
    const ended = () => { cleanup(); resolve(null); };
    const failed = (error: Error) => { cleanup(); reject(error); };
    const readable = () => {
      const value = stream.read(12) as Buffer | null;
      if (value !== null) { cleanup(); resolve(value); }
    };
    stream.on("readable", readable);
    stream.once("end", ended);
    stream.once("close", ended);
    stream.once("error", failed);
    if (stream.destroyed || stream.readableEnded) ended();
    else readable();
  });
}

/** Stream an original raster without ranges, storage redirects or reusable cached authorization. */
export async function sendGalleryPreview(reply: FastifyReply, dataDir: string, a: GalleryAttachment, authorized: () => boolean) {
  reply.header("cache-control", "private, no-store");
  let source: Readable | undefined;
  const controller = new AbortController();
  let handedOff = false;
  const cancel = () => { controller.abort(); source?.destroy(); };
  reply.raw.once("close", cancel);
  try {
    if (!GALLERY_RASTER_TYPES.has(a.mimeType)) throw notFound();
    if (reply.raw.destroyed) cancel();
    controller.signal.throwIfAborted();
    const opened = await fileStore(dataDir).open(a.id, undefined, controller.signal);
    if (!opened) throw notFound();
    source = opened.stream;
    // Keep a storage failure between prefix validation and stream consumption from becoming an unhandled event.
    source.on("error", () => {});
    if (controller.signal.aborted || reply.raw.destroyed || opened.size !== a.size || opened.size < 12) throw notFound();
    const prefix = await rasterPrefix(source);
    if (!prefix || !rasterSignature(a.mimeType, prefix) || controller.signal.aborted || source.destroyed || !authorized()) throw notFound();
    const stream = source;
    const output = Readable.from((async function* () {
      try {
        yield prefix;
        for await (const chunk of stream) yield chunk;
      } finally { stream.destroy(); }
    })(), { objectMode: false });
    output.once("close", () => {
      stream.destroy();
      reply.raw.off("close", cancel);
    });
    reply
      .header("content-type", a.mimeType)
      .header("content-length", opened.size)
      .header("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(plainFileName(a.filename))}`)
      .header("x-content-type-options", "nosniff")
      .header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    handedOff = true;
    return reply.send(output);
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    // The transport is already gone; do not try to serialize an error response.
    reply.hijack();
  } finally {
    if (!handedOff) {
      source?.destroy();
      reply.raw.off("close", cancel);
    }
  }
}

const notFoundFile = (reply: FastifyReply) => reply.status(404).send({ error: "not_found", message: t("error.fileNotFound") });

/** A single range of bytes ("bytes=500-", "bytes=-500", "bytes=0-99"); null when the header isn't one we take. */
export function byteRange(header: string, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start: number;
  let end: number;
  if (!m[1]) {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  }
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

let cleaning: Promise<number> | null = null;

const isGone = (db: Db, id: string) => !db.select({ id: attachments.id }).from(attachments).where(eq(attachments.id, id)).get();

/**
 * Removes the stored file of an attachment whose row was just deleted: at once, or once the backups and exports
 * reading the files are done (removeStoredFile), if its row is still gone then.
 */
export function removeDeletedFile(db: Db, dataDir: string, id: string): Promise<void> {
  return removeStoredFile(fileStore(dataDir), id, () => isGone(db, id));
}

/**
 * Removes files whose attachment row is gone (deleted pages or workspaces). Runs in the background: one pass at a time,
 * and a call during a pass waits for it. Files being written are left alone (`isFileBusy`): their row comes next.
 * While a backup or an export reads the files, they are removed once it is done (removeStoredFile). Files that wait for a
 * sync push have no row yet: they go in their own time (files-ahead.ts). Fails once it is through when some couldn't be
 * removed (notAllRemoved).
 */
export function cleanOrphanFiles(db: Db, dataDir: string): Promise<number> {
  cleaning ??= (async () => {
    const store = fileStore(dataDir);
    const ids: string[] = [];
    for await (const f of store.list()) if (!isAheadFile(f.id)) ids.push(f.id);
    if (!ids.length) return 0;
    // A file whose writing just ended gets its row in the same turn: let that turn finish, then read the rows.
    await new Promise((r) => setImmediate(r));
    const known = new Set(
      db
        .select({ id: attachments.id })
        .from(attachments)
        .all()
        .map((r) => r.id),
    );
    const failed: NotRemoved = { count: 0 };
    let removed = 0;
    for (const id of ids) {
      try {
        // Asked again for each: a sync push may have added the attachment since the rows were read.
        if (known.has(id) || isFileBusy(id) || !isGone(db, id)) continue;
        await removeDeletedFile(db, dataDir, id);
        removed++;
      } catch (err) {
        countNotRemoved(failed, err);
      }
    }
    if (failed.count) throw notAllRemoved(failed, removed + failed.count);
    return removed;
  })().finally(() => {
    cleaning = null;
  });
  return cleaning;
}

/**
 * Stores an uploaded file as an attachment of a page: streamed to a temporary file (nothing is kept if it is too large),
 * then recorded. Callers have already checked that `userId` may edit the page. `sha256` is that of the stored bytes.
 */
export async function storeAttachment(
  app: FastifyInstance,
  { pageId, userId, file, maxBytes = Infinity, insert = false }: { pageId: string; userId: string; file: MultipartFile; maxBytes?: number; insert?: boolean },
) {
  // A locked page takes no changes, uploads included; a database has no content to insert into.
  const page = app.db.select({ locked: pages.locked, kind: pages.kind }).from(pages).where(eq(pages.id, pageId)).get();
  if (page) {
    assertUnlocked(page);
    if (insert && page.kind === "database") throw new HttpError(400, "not_a_page", t("error.notAPage"));
  }
  const id = randomUUID();
  const store = fileStore(app.config.dataDir);
  const tooLarge = () => new HttpError(413, "too_large", t("error.fileTooLarge", { max: app.config.maxUploadMb }));
  const hash = createHash("sha256");
  const tmp = await streamToTemp(store, file.file, maxBytes, tooLarge, hash);
  if (file.file.truncated) {
    await fs.promises.rm(tmp.file, { force: true });
    throw tooLarge();
  }
  const filename = cutFileName(plainFileName((file.filename || "file").replace(/[\\/\r\n]/g, "_")));
  const mimeType = uploadedMimeType(file.mimetype, filename);
  const size = await store.putFile(id, tmp.file, mimeType);
  const row = app.db.insert(attachments).values({ id, pageId, filename, mimeType, size, createdBy: userId }).returning().get();
  app.extractor.wake();
  if (insert) {
    // Stored and shown, or neither: a failed insertion (or a lock set meanwhile) leaves no orphan to retry around.
    try {
      assertUnlockedId(app.db, pageId);
      if (isPlayableAudio(row.mimeType, row.filename)) await appendDocToPage(app, pageId, userId, [attachmentAudio(row)]);
      else await appendToPage(app, pageId, userId, attachmentMarkdown(row));
    } catch (error) {
      app.db.delete(attachments).where(eq(attachments.id, id)).run();
      await store.remove(id).catch(() => undefined);
      throw error;
    }
  }
  return {
    attachment: { id: row.id, filename: row.filename, mimeType: row.mimeType, size: row.size, url: `/api/attachments/${row.id}` },
    sha256: hash.digest("hex"),
  };
}

/** The Markdown that shows an attachment: an image block for an image, a link for any other file (a sound: attachmentAudio). */
export function attachmentMarkdown(file: { id: string; filename: string; mimeType: string }) {
  // Plain text only: control and bidirectional characters go, Markdown syntax is escaped, and an empty name falls back.
  const name = plainFileName(file.filename).replace(/[\\[\]()*_`<>!~|]/g, "\\$&");
  return `${file.mimeType.startsWith("image/") ? "!" : ""}[${name}](/api/attachments/${file.id})`;
}

/** The audio block that plays an attached sound, which Markdown has no way to write. Its name is plain text, as above. */
export function attachmentAudio(file: { id: string; filename: string }): ProseMirrorNode {
  return { type: "audio", attrs: { src: `/api/attachments/${file.id}`, name: plainFileName(file.filename) } };
}

/** Adds Markdown to the end of a page's content, as a change made by `userId`. */
export async function appendToPage(app: FastifyInstance, pageId: string, userId: string, markdown: string) {
  await appendDocToPage(app, pageId, userId, parseMarkdown(markdown).content ?? []);
}

/**
 * The one append path: content, history entry and page update, shared by the content route and uploads.
 * `opts`: see appendContent.
 */
export async function appendDocToPage(
  app: FastifyInstance,
  pageId: string,
  userId: string,
  content: ProseMirrorNode[],
  opts: AppendOptions = {},
) {
  await appendContent(app.collab, app.db, pageId, content, userId, opts);
  recordAgentVersion(app.db, pageId, readContent(app.collab, app.db, pageId), userId);
  app.db.update(pages).set({ updatedAt: new Date(), updatedBy: userId }).where(eq(pages.id, pageId)).run();
}

/**
 * Pages that still use an attachment (attachmentUses: their cover, content, cells, mini-site image…, trashed ones
 * included, as they can be restored). With `collab`, the pages being edited right now count as they are on screen: a
 * block put in a moment ago is not in the stored content yet. Saved versions in a page's history are not searched.
 * At most `limit` are returned.
 */
export function attachmentReferences(db: Db, id: string, limit = 20, collab: Collab | null = null): { id: string; title: string; kind: string }[] {
  const ids = [...attachmentUses(db, collab, id, { history: false }).pageIds];
  return ids.length ? db.select({ id: pages.id, title: pages.title, kind: pages.kind }).from(pages).where(inArray(pages.id, ids)).limit(limit).all() : [];
}

/**
 * The file blocks of a page's content that show an attached file under the name `name` (the blocks whose title
 * follows the file's name: one given a title of its own keeps it when the file is renamed).
 */
export function countFileBlocks(node: ProseMirrorNode, attachmentId: string, name: string): number {
  const own = node.type === "fileAttachment" && attachmentIdFromUrl(node.attrs?.url) === attachmentId && node.attrs?.name === name ? 1 : 0;
  return own + (node.content ?? []).reduce((n, c) => n + countFileBlocks(c, attachmentId, name), 0);
}

/** Gives the file blocks counted by countFileBlocks the file's new name, in a page's collaborative document. */
export function renameFileBlocks(parent: Y.XmlFragment | Y.XmlElement, attachmentId: string, from: string, to: string): number {
  let renamed = 0;
  for (const child of parent.toArray()) {
    if (!(child instanceof Y.XmlElement)) continue;
    if (child.nodeName === "fileAttachment" && attachmentIdFromUrl(child.getAttribute("url")) === attachmentId && child.getAttribute("name") === from) {
      child.setAttribute("name", to);
      renamed++;
    }
    renamed += renameFileBlocks(child, attachmentId, from, to);
  }
  return renamed;
}

/** A page's attachments, oldest first. */
export function listAttachments(db: Db, pageId: string) {
  return db
    .select()
    .from(attachments)
    .where(eq(attachments.pageId, pageId))
    .orderBy(attachments.createdAt)
    .all()
    .map((a) => ({ id: a.id, filename: plainFileName(a.filename), mimeType: a.mimeType, size: a.size, url: `/api/attachments/${a.id}`, createdAt: a.createdAt.toISOString() }));
}
