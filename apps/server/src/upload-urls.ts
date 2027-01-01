import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { and, eq, gt, isNotNull, isNull, lte, or, count } from "drizzle-orm";
import { z } from "zod";
import { t } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { uploadTickets, users } from "./db/schema.js";
import { mayStillEnter } from "./guests.js";
import { HttpError, notFound, parseBody, requireUser } from "./http.js";
import { requirePageRole } from "./permissions.js";
import { storeAttachment } from "./attachments.js";
import { currentTokenScope, recordActivity, tokenScopeById, withTokenScope } from "./api-tokens.js";

/**
 * Single-use upload addresses: an editor asks for one for a page, and whoever holds the address (an agent that cannot
 * send a large body through its own tools) can send one file there, with no session. The secret in the address is the
 * only credential; only its hash is stored, and it stops working once used or expired.
 */
const DEFAULT_TTL_SECONDS = 5 * 60;
const MAX_TTL_SECONDS = 15 * 60;

const issueInput = z.object({ expiresInSeconds: z.number().int().min(30).max(MAX_TTL_SECONDS).optional(), insertIntoPage: z.boolean().optional() });

const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** A text without its escapes of plain characters, a letter written as two bytes ("%c1%a1") included. A broken escape stays. */
const unescaped = (text: string) =>
  text.replace(/%([0-7][0-9a-f])|%c([01])%([89ab][0-9a-f])/gi, (_, plain?: string, high?: string, low?: string) =>
    String.fromCharCode(plain ? parseInt(plain, 16) : Number(high) * 64 + (parseInt(low!, 16) & 63)),
  );

/**
 * A request address with the secret that follows `prefix` hidden, for logs. In whatever spelling, also one that leads nowhere
 * (escaped once or more, in capitals, with doubled slashes, with something in front, in the query of another address): the
 * request is refused and logged, and its secret goes on working. So everything after `prefix` goes, up to the query, or to
 * the end of a query that holds it itself.
 */
export function redactSecretAfter(url: string, prefix: "/api/uploads/" | "/api/downloads/"): string {
  // No "+" for the first slash: with one, a long row of slashes would be read again from each of them on.
  const secretFollows = new RegExp(`(^|/)${prefix.slice(1).replaceAll("/", "/+")}`, "i");
  const hide = (part: string) => {
    const read = unescaped(unescaped(unescaped(part)));
    const found = secretFollows.exec(read);
    // Only a part with a secret is written as read; any other stays as it was sent.
    return found ? `${read.slice(0, found.index + found[0].length)}[redacted]` : part;
  };
  const path = url.split(/[?#]/)[0]!;
  return hide(path) + hide(url.slice(path.length));
}

/** The request address with an upload secret hidden, for logs. */
export function redactRequestUrl(url: string): string {
  return redactSecretAfter(url, "/api/uploads/");
}

export function purgeUploadTickets(db: Db) {
  db.delete(uploadTickets)
    .where(or(lte(uploadTickets.expiresAt, new Date()), isNotNull(uploadTickets.consumedAt)))
    .run();
}

export const uploadRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const maxBytes = app.config.maxUploadMb * 1024 * 1024;
  const maxOutstanding = app.config.uploadUrlLimit ?? 20;
  const uploadsPerMinute = app.config.uploadRatePerMinute ?? 30;

  app.post<{ Params: { id: string } }>("/pages/:id/upload-urls", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "editor");
    const { expiresInSeconds = DEFAULT_TTL_SECONDS, insertIntoPage = false } = parseBody(issueInput, req.body ?? {});
    const now = new Date();
    db.delete(uploadTickets).where(and(eq(uploadTickets.userId, user.id), lte(uploadTickets.expiresAt, now))).run();
    const open = db
      .select({ n: count() })
      .from(uploadTickets)
      .where(and(eq(uploadTickets.userId, user.id), isNull(uploadTickets.consumedAt)))
      .get()!.n;
    if (open >= maxOutstanding) throw new HttpError(429, "too_many_requests", t("error.tooManyRequests"));
    const secret = randomBytes(24).toString("base64url");
    const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000);
    db.insert(uploadTickets)
      .values({ id: randomUUID(), secretHash: hashSecret(secret), userId: user.id, pageId: req.params.id, maxBytes, expiresAt, insertIntoPage, tokenId: currentTokenScope()?.tokenId })
      .run();
    return { url: `${app.config.appUrl}/api/uploads/${secret}`, method: "POST", field: "file", maxBytes, expiresAt: expiresAt.toISOString() };
  });

  app.post<{ Params: { secret: string } }>("/uploads/:secret", { config: { rateLimit: { max: uploadsPerMinute, timeWindow: "1 minute" } } }, async (req) => {
    // Consumed first, atomically: a second request with the same secret, or a failed upload, never reuses it.
    const ticket = db
      .update(uploadTickets)
      .set({ consumedAt: new Date() })
      .where(and(eq(uploadTickets.secretHash, hashSecret(req.params.secret)), isNull(uploadTickets.consumedAt), gt(uploadTickets.expiresAt, new Date())))
      .returning()
      .get();
    if (!ticket) throw notFound();
    const issuer = db.select().from(users).where(eq(users.id, ticket.userId)).get();
    if (!mayStillEnter(db, issuer)) throw notFound();
    // Asked for with a token, it reaches no more than that does, and what comes of it carries the name of the connection.
    const scope = ticket.tokenId ? tokenScopeById(db, ticket.tokenId) : null;
    return withTokenScope(scope, async () => {
      requirePageRole(db, ticket.userId, ticket.pageId, "editor");
      const file = await req.file();
      if (!file) throw new HttpError(400, "no_file", t("error.noFile"));
      const stored = await storeAttachment(app, { pageId: ticket.pageId, userId: ticket.userId, file, maxBytes: ticket.maxBytes, insert: ticket.insertIntoPage });
      if (scope) recordActivity(db, { userId: ticket.userId, agent: scope.name, action: "file.upload", pageId: ticket.pageId });
      return stored;
    });
  });
};
