import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import { t } from "@whispmind/shared";
import { HttpError } from "./http.js";
import { outboundRequest } from "./net.js";
import { allowedRedirect, plainAppName } from "./oauth.js";
import { rateLimiter } from "./rate-limiter.js";

/**
 * Apps that identify themselves by an address (OAuth Client ID Metadata Documents): the client id is the https address of a small
 * document that names the app and where it may be sent back to. Nothing is registered, so nothing can be forgotten.
 *
 * The address is a stranger's choice: it is only loaded for somebody who is signed in, a few times each, never from a private address,
 * without redirections, and little of it. The endpoint for tokens, which anyone may ask, never loads one.
 */

/** Those that there are take less than 500 bytes. */
const MAX_BYTES = 16 * 1024;
const TIMEOUT_MS = 5_000;
const MINUTE = 60_000;
/** How long a document is kept: as long as its own server says, but within these, and this long when it says nothing. */
const KEPT = { least: 5 * MINUTE, most: 24 * 60 * MINUTE, unsaid: 60 * MINUTE };
const MOST_KEPT = 200;
/** Documents that are loaded for one person in ten minutes. */
const PER_PERSON = 10;
/** How long apps aren't offered this way once a document couldn't be read. */
const NOT_OFFERED = 60 * MINUTE;

/** Secrets that both sides know have no place in a public document. */
const appDocument = z.object({
  client_id: z.string(),
  client_name: z.string().transform((name) => [...plainAppName(name)].slice(0, 100).join("")).pipe(z.string().min(1)),
  redirect_uris: z.array(z.string()).min(1).max(100),
  client_secret: z.never().optional(),
  token_endpoint_auth_method: z.string().regex(/^(?!client_secret)/).optional(),
});

export interface DocumentedApp {
  id: string;
  name: string;
  redirectUris: string[];
}

/** Whether a client id can be such an address: with a path, written as a browser would write it, and nothing in it that hides where it leads. */
export function isAppAddress(id: string): boolean {
  if (!id.startsWith("https://") || id.includes("#")) return false;
  try {
    const url = new URL(id);
    return url.href === id && url.pathname !== "/" && !url.port && !url.username && !url.password;
  } catch {
    return false;
  }
}

function keptFor(cacheControl = ""): number {
  if (/\bno-(store|cache)\b/i.test(cacheControl)) return KEPT.least;
  const said = /\bmax-age=(\d{1,9})\b/i.exec(cacheControl)?.[1];
  return said === undefined ? KEPT.unsaid : Math.min(KEPT.most, Math.max(KEPT.least, Number(said) * 1000));
}

export function appDocuments() {
  const kept = new Map<string, { app: DocumentedApp; until: number }>();
  const loads = rateLimiter(PER_PERSON, 10 * MINUTE);
  let offeredFrom = 0;

  async function load(id: string): Promise<{ app: DocumentedApp; until: number }> {
    const res = await outboundRequest(id, { headers: { accept: "application/json", "user-agent": "Whispmind" }, timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    // A text that anyone may leave on a site isn't served as JSON.
    if (!/^application\/([\w.-]+\+)?json\b/i.test(res.headers["content-type"] ?? "")) throw new Error("not JSON");
    if (res.interrupted || res.body.length >= MAX_BYTES) throw new Error("too large, or cut short");
    const said = appDocument.parse(JSON.parse(res.body.toString("utf8")));
    if (said.client_id !== id) throw new Error("the document is about another address");
    return { app: { id, name: said.client_name, redirectUris: said.redirect_uris.filter(allowedRedirect) }, until: Date.now() + keptFor(res.headers["cache-control"]) };
  }

  return {
    /**
     * Whether apps are told that they may come this way. Not for a while after a document couldn't be read, as on a server that doesn't
     * reach the internet: the app then registers at its next try, as it would have before.
     */
    offered: () => Date.now() >= offeredFrom,
    /** The app at an address (isAppAddress), for the person who is asked to allow it. */
    async read(id: string, userId: string, log: FastifyBaseLogger): Promise<DocumentedApp> {
      const known = kept.get(id);
      if (known && known.until > Date.now()) return known.app;
      if (loads(userId) !== true) throw new HttpError(429, "too_many_requests", t("error.tooManyRequests"));
      try {
        const read = await load(id);
        kept.delete(id);
        kept.set(id, read);
        if (kept.size > MOST_KEPT) kept.delete(kept.keys().next().value!);
        offeredFrom = 0;
        return read.app;
      } catch (err) {
        offeredFrom = Date.now() + NOT_OFFERED;
        log.info({ err, address: id }, "The document of an app couldn't be read");
        throw new HttpError(400, "app_document", t("error.appDocument", { host: new URL(id).host }));
      }
    },
  };
}
export type AppDocuments = ReturnType<typeof appDocuments>;
