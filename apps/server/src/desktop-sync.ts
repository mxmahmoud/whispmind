/**
 * Desktop app, local mode: keeps spaces of this Whispmind in sync with spaces of a Whispmind server (see sync.ts).
 *
 * Linking goes through the server's OAuth (as for Claude's connectors): this Whispmind registers itself as an app,
 * the user signs in on the server and picks the spaces, and gets back here with a code exchanged for a token
 * limited to those spaces. Each space is created here with the same id, then kept in sync every few seconds:
 * pull what changed on the server, push what changed here.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Collab } from "./collab.js";
import type { Config } from "./config.js";
import type { Db } from "./db/index.js";
import { CONTENT_VERSION, hasRelationIdentityFilters, isLocale, readContentVersion, t as translate } from "@whispmind/shared";
import { databaseProperties, databaseViews, pages, syncChanges, syncLinks, syncState, users, workspaceMembers, workspaces } from "./db/schema.js";
import { identityViewTravels } from "./relation-identity-sync.js";
import { getChain } from "./permissions.js";
import { pagesBeyond } from "./content-version.js";
import { withLocale } from "./i18n.js";
import { decryptSecret, encryptSecret, secretKey } from "./secrets.js";
import { fileStore } from "./files.js";
import { applyChanges, bringsContent, changesSince, contentOf, currentSeq, renameUser, type SyncChange, type SyncUser } from "./sync.js";

/** How often linked spaces are synced, and how often changes made here are looked for. */
const INTERVAL_MS = 20_000;
const LOCAL_CHECK_MS = 4_000;
/** The peer id the server's own changes are recorded under here. */
const SERVER = "server";
/** Where a space notes how far its texts were compared with the server's (compareTexts): up to a change of the server's, or all of them. */
const comparedKey = (workspaceId: string) => `texts:${workspaceId}`;
/**
 * The note once all were compared, with the last change pulled, which it follows from then on. When they differ, a version up to 6.2.2
 * has pulled in between: it dropped what was only deleted on the server, and knows nothing of the note.
 */
const allCompared = (pulledSeq: number) => `all:${pulledSeq}`;

/** Where a space notes the pages whose text the server didn't get, as it doesn't know a kind of block in them: their ids. */
const heldKey = (workspaceId: string) => `held:${workspaceId}`;

export interface SyncLinkStatus {
  workspaceId: string;
  name: string;
  serverUrl: string;
  lastSyncAt: string | null;
  /** A SyncError code, or the message of an unexpected error. */
  lastError: string | null;
  /** Changes made here not yet sent. */
  pending: number;
  syncing: boolean;
  /** Pages whose text stays on this computer until the server is updated: it wouldn't know all of their blocks. */
  held: { id: string; title: string }[];
}

interface PendingLink {
  serverUrl: string;
  clientId: string;
  verifier: string;
  userId: string;
  expiresAt: number;
}

interface Tokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export class SyncError extends Error {
  constructor(
    readonly code: "invalid_url" | "unreachable" | "not_whispmind" | "link_expired" | "server_refused" | "no_space" | "app_outdated",
    message: string,
  ) {
    super(message);
  }
}

const b64url = (b: Buffer) => b.toString("base64url");

export function normalizeServerUrl(input: string): string {
  const s = input.trim();
  const url = new URL(s.includes("://") ? s : `https://${s}`);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new SyncError("invalid_url", "Use an http(s) address.");
  return url.origin;
}

export function createDesktopSync(opts: {
  db: Db;
  collab: Collab;
  config: Config;
  log: { warn: (o: unknown, msg: string) => void };
  fetch?: typeof fetch;
}) {
  const { db, collab, config, log } = opts;
  const http = opts.fetch ?? fetch;
  const key = secretKey(config.appSecret, "desktop-sync");
  const pending = new Map<string, PendingLink>();
  const running = new Map<string, Promise<void>>();
  let timers: NodeJS.Timeout[] = [];
  const redirectUri = `${config.appUrl}/api/desktop/sync/callback`;

  const tokenOf = (link: typeof syncLinks.$inferSelect) => decryptSecret(key, link.accessToken) ?? "";

  /** Whether the server has a page or an attachment's file: a change of it in this space came from there, or was sent already. */
  const onServer = (entity: "page" | "attachment", workspaceId: string, id: string, pushedSeq: number) =>
    !!db
      .select({ seq: syncChanges.seq })
      .from(syncChanges)
      .where(
        and(
          eq(syncChanges.workspaceId, workspaceId),
          eq(syncChanges.entity, entity),
          eq(syncChanges.entityId, id),
          or(eq(syncChanges.origin, SERVER), lte(syncChanges.seq, pushedSeq)),
        ),
      )
      .get();

  /**
   * The relations that a push may have come too late for: they lead to a database that the server has only since this push, and
   * weren't part of it. The server leaves out a relation into a database that it doesn't have, and the spaces are synced side by
   * side, so one from another space may have been sent before.
   */
  function relationsToSendAgain(link: typeof syncLinks.$inferSelect, pushed: SyncChange[]): { id: string; workspaceId: string }[] {
    const arrived = pushed.flatMap((c) =>
      c.entity === "page" && !c.deleted && c.data.kind === "database" && !onServer("page", link.workspaceId, c.id, link.pushedSeq) ? [c.id] : [],
    );
    if (!arrived.length) return [];
    const along = new Set(pushed.flatMap((c) => (c.entity === "property" ? [c.id] : [])));
    return db
      .select({ id: databaseProperties.id, workspaceId: pages.workspaceId })
      .from(databaseProperties)
      .innerJoin(pages, eq(pages.id, databaseProperties.databaseId))
      .innerJoin(syncLinks, eq(syncLinks.workspaceId, pages.workspaceId))
      .where(
        and(
          eq(databaseProperties.type, "relation"),
          eq(syncLinks.serverUrl, link.serverUrl),
          inArray(sql<string>`json_extract(${databaseProperties.config}, '$.databaseId')`, arrived),
        ),
      )
      .all()
      .filter((r) => !along.has(r.id));
  }

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    try {
      return await http(url, { ...init, signal: AbortSignal.timeout(30_000) });
    } catch (err) {
      throw new SyncError("unreachable", (err as Error).message);
    }
  }

  /** Renews the access token of every space linked with this app registration. */
  async function refresh(link: typeof syncLinks.$inferSelect): Promise<typeof syncLinks.$inferSelect> {
    const res = await call(`${link.serverUrl}/api/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ grant_type: "refresh_token", refresh_token: decryptSecret(key, link.refreshToken), client_id: link.clientId }),
    });
    if (!res.ok) throw new SyncError("server_refused", `The server refused to renew access (${res.status}). Link the space again.`);
    const t = (await res.json()) as Tokens;
    const set = {
      accessToken: encryptSecret(key, t.access_token),
      refreshToken: encryptSecret(key, t.refresh_token),
      accessExpiresAt: new Date(Date.now() + t.expires_in * 1000),
    };
    db.update(syncLinks).set(set).where(eq(syncLinks.clientId, link.clientId)).run();
    return { ...link, ...set };
  }

  /** A request to the server with the space's token, renewed when needed. */
  async function request(
    link: typeof syncLinks.$inferSelect,
    path: string,
    init: RequestInit = {},
  ): Promise<{ link: typeof syncLinks.$inferSelect; res: Response }> {
    if (link.accessExpiresAt.getTime() < Date.now() + 60_000) link = await refresh(link);
    const type = typeof init.body === "string" ? "application/json" : "application/octet-stream";
    const send = (l: typeof syncLinks.$inferSelect) =>
      call(`${l.serverUrl}${path}`, {
        ...init,
        headers: { ...(init.headers ?? {}), authorization: `Bearer ${tokenOf(l)}`, ...(init.body ? { "content-type": type } : {}) },
      });
    let res = await send(link);
    if (res.status === 401) {
      link = await refresh(link);
      res = await send(link);
    }
    return { link, res };
  }

  async function api(
    link: typeof syncLinks.$inferSelect,
    path: string,
    init: RequestInit = {},
  ): Promise<{ link: typeof syncLinks.$inferSelect; body: unknown }> {
    const r = await request(link, path, init);
    // A page there holds a kind of block that this version doesn't know (refuseOutdated in routes/sync.ts).
    if (r.res.status === 426) throw new SyncError("app_outdated", "The server is newer than this app: update the app.");
    if (!r.res.ok) throw new SyncError("server_refused", `The server answered ${r.res.status}: ${(await r.res.text()).slice(0, 200)}`);
    return { link: r.link, body: await r.res.json() };
  }

  const linkOf = (workspaceId: string) => db.select().from(syncLinks).where(eq(syncLinks.workspaceId, workspaceId)).get();
  const comparedNote = (workspaceId: string) => db.select({ value: syncState.value }).from(syncState).where(eq(syncState.key, comparedKey(workspaceId))).get()?.value;
  const noteCompared = (tx: Pick<Db, "insert">, workspaceId: string, value: string) =>
    tx.insert(syncState).values({ key: comparedKey(workspaceId), value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();

  const heldPages = (workspaceId: string): string[] =>
    JSON.parse(db.select({ value: syncState.value }).from(syncState).where(eq(syncState.key, heldKey(workspaceId))).get()?.value ?? "[]") as string[];
  const noteHeld = (tx: Pick<Db, "insert" | "delete">, workspaceId: string, ids: string[]) => {
    const key = heldKey(workspaceId);
    if (!ids.length) return void tx.delete(syncState).where(eq(syncState.key, key)).run();
    const value = JSON.stringify(ids);
    tx.insert(syncState).values({ key, value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();
  };

  /**
   * Compares the text of every page of a space with the server's, one time. Up to 6.2.2 an edit that only deletes stayed on the side
   * where it was made: such pages differ although no change is left to send. What was deleted on either side is then deleted on both,
   * and what was written stays, as for any change. Where this computer has more to tell, the page is sent with the next push.
   *
   * Only the texts of pages that are here are looked at: everything else came with its change. After a break it goes on where it was.
   */
  async function compareTexts(link: typeof syncLinks.$inferSelect): Promise<typeof syncLinks.$inferSelect> {
    const { workspaceId } = link;
    // A note that all were compared is an old one: it starts again.
    let since = Number(comparedNote(workspaceId)) || 0;
    for (let more = true; more; ) {
      const r = await api(link, `/api/sync/${workspaceId}/changes?since=${since}&only=page&contentVersion=${CONTENT_VERSION}`);
      link = r.link;
      const body = r.body as { seq: number; more: boolean; changes: SyncChange[] };
      const texts: SyncChange[] = [];
      const toSend: string[] = [];
      for (const c of body.changes) {
        if (c.entity !== "page" || c.deleted || !c.data.content) continue;
        const here = db.select({ state: pages.contentState }).from(pages).where(and(eq(pages.id, c.id), eq(pages.workspaceId, workspaceId))).get();
        if (!here) continue;
        // Without the times of its fields, nothing but the text is taken.
        texts.push({ ...c, data: { ...c.data, fieldClock: {} } });
        if (bringsContent(contentOf(c.data), here.state)) toSend.push(c.id);
      }
      await applyChanges(db, collab, workspaceId, SERVER, texts);
      ({ seq: since, more } = body);
      db.transaction((tx) => {
        for (const id of toSend) tx.insert(syncChanges).values({ entity: "page", entityId: id, workspaceId, at: Date.now() }).run();
        noteCompared(tx, workspaceId, more ? String(since) : allCompared(link.pulledSeq));
      });
    }
    return link;
  }

  /** One round for a space: pull, then push. */
  async function syncSpace(workspaceId: string): Promise<void> {
    let link = linkOf(workspaceId);
    if (!link) return;
    try {
      let relationIdentityFilters = false;
      let takesDeletions = false;
      /** Which kinds of block the server knows. */
      let serverKnows = 1;
      /** Both sides are about to send everything they have. */
      const first = link.pulledSeq === 0 && link.pushedSeq === 0;
      const compared = comparedNote(workspaceId) === allCompared(link.pulledSeq);
      for (;;) {
        const r = await api(link, `/api/sync/${workspaceId}/changes?since=${link.pulledSeq}&peer=${encodeURIComponent(link.peerId)}&relationIdentityFilters=1&contentVersion=${CONTENT_VERSION}`);
        link = r.link;
        const body = r.body as { seq: number; more: boolean; changes: SyncChange[]; users?: SyncUser[]; relationIdentityFilters?: boolean; takesDeletions?: boolean; contentVersion?: number };
        serverKnows = readContentVersion(body.contentVersion);
        relationIdentityFilters = body.relationIdentityFilters === true;
        takesDeletions = body.takesDeletions === true;
        if (!relationIdentityFilters && body.changes.some(c => {
          if (c.entity !== "view") return false;
          const previous = db.select({ config: databaseViews.config }).from(databaseViews).where(eq(databaseViews.id, c.id)).get();
          return hasRelationIdentityFilters(previous?.config) || (!c.deleted && hasRelationIdentityFilters(c.data.config));
        })) throw new SyncError("server_refused", "Relation identity filter synchronization unavailable.");
        // The account the space was linked with is this computer's account.
        const me = link.remoteUserId && link.userId ? [link.remoteUserId, link.userId] : null;
        const changes = me ? renameUser(body.changes, me[0], me[1]) : body.changes;
        await applyChanges(db, collab, workspaceId, SERVER, changes, {
          users: (body.users ?? []).filter((u) => u.id !== me?.[0]),
          dataDir: config.dataDir,
          followMoves: true,
          fetchFile: async (id) => {
            const f = await request(link!, `/api/attachments/${id}?download=1`);
            link = f.link;
            return f.res.ok ? Buffer.from(await f.res.arrayBuffer()) : null;
          },
        });
        db.transaction((tx) => {
          tx.update(syncLinks).set({ pulledSeq: body.seq }).where(eq(syncLinks.workspaceId, workspaceId)).run();
          if (compared) noteCompared(tx, workspaceId, allCompared(body.seq));
        });
        link = { ...link, pulledSeq: body.seq };
        if (!body.more) break;
      }
      // A server up to 6.2.2 would drop what was only deleted here: the texts are compared once it is a later one.
      /** Why they couldn't be. What was written here is sent all the same, and the next round tries again. */
      let notCompared: unknown;
      if (!takesDeletions) db.delete(syncState).where(eq(syncState.key, comparedKey(workspaceId))).run();
      else if (first) noteCompared(db, workspaceId, allCompared(link.pulledSeq));
      else if (!compared) {
        try {
          link = await compareTexts(link);
        } catch (err) {
          notCompared = err;
          // Its access may have been renewed before that.
          link = linkOf(workspaceId);
          if (!link) return;
        }
      }
      // An older server would hand a block that it doesn't know to editors that delete it. The text of such a page waits here, and
      // everything else goes on: the page is there with its title, its cells and what is below it. Sent once the server knows it.
      let held = heldPages(workspaceId);
      const waiting = pagesBeyond(db, held, serverKnows, workspaceId);
      if (waiting.length < held.length) {
        const freed = held.filter((id) => !waiting.includes(id));
        db.transaction((tx) => {
          for (const id of freed) tx.insert(syncChanges).values({ entity: "page", entityId: id, workspaceId, at: Date.now() }).run();
          noteHeld(tx, workspaceId, waiting);
        });
        held = waiting;
      }
      for (;;) {
        const mine = changesSince(db, workspaceId, link.pushedSeq, SERVER, 100);
        const beyond = pagesBeyond(db, mine.changes.flatMap((c) => (c.entity === "page" && !c.deleted ? [c.id] : [])), serverKnows, workspaceId);
        const withheld = new Set(beyond);
        const { userId } = link;
        // Before anything is sent, files too. A view that names a row of another space stays here, and the others go on without it.
        const going = mine.changes.filter((change) => {
          if (change.entity !== "view" || change.deleted || !hasRelationIdentityFilters(change.data.config)) return true;
          if (!relationIdentityFilters) throw new SyncError("server_refused", "Relation identity filter synchronization unavailable.");
          return !!userId && identityViewTravels(db, db, workspaceId, userId, change.data);
        });
        const sent = going.map((c) => (c.entity === "page" && !c.deleted && withheld.has(c.id) ? { ...c, data: { ...c.data, content: null } } : c));
        const changes = link.remoteUserId && userId ? renameUser(sent, userId, link.remoteUserId) : sent;
        // Files go first: the server adds an attachment only once it has its file. A file it has already (it came
        // from there, or went there in an earlier round) is not sent again when it is renamed.
        for (const c of changes) {
          if (c.entity !== "attachment" || c.deleted || onServer("attachment", workspaceId, c.id, link.pushedSeq)) continue;
          const data = await fileStore(config.dataDir).read(c.id);
          if (!data) continue;
          const r = await request(link, `/api/sync/${workspaceId}/attachments/${c.id}`, {
            method: "PUT",
            body: new Uint8Array(data.buffer, data.byteOffset, data.length) as Uint8Array<ArrayBuffer>,
          });
          link = r.link;
          if (!r.res.ok) throw new SyncError("server_refused", `The server refused a file (${r.res.status}).`);
        }
        if (changes.length) {
          const r = await api(link, `/api/sync/${workspaceId}/push`, { method: "POST", body: JSON.stringify({ peer: link.peerId, changes, contentVersion: CONTENT_VERSION, ...(relationIdentityFilters ? { relationIdentityFilters: true } : {}) }) });
          link = r.link;
        }
        // Recorded as changed once more, with the time they have: a relation that the server took already changes nothing there.
        const again = relationsToSendAgain(link, changes);
        const nowHeld = [...new Set([...held, ...beyond])];
        db.transaction((tx) => {
          if (nowHeld.length > held.length) noteHeld(tx, workspaceId, nowHeld);
          for (const r of again) tx.insert(syncChanges).values({ entity: "property", entityId: r.id, workspaceId: r.workspaceId, at: Date.now() }).run();
          tx.update(syncLinks).set({ pushedSeq: mine.seq }).where(eq(syncLinks.workspaceId, workspaceId)).run();
        });
        link = { ...link, pushedSeq: mine.seq };
        held = nowHeld;
        if (!mine.more) break;
      }
      if (notCompared) throw notCompared;
      db.update(syncLinks).set({ lastSyncAt: new Date(), lastError: null }).where(eq(syncLinks.workspaceId, workspaceId)).run();
    } catch (err) {
      db.update(syncLinks)
        .set({ lastError: err instanceof SyncError ? err.code : (err as Error).message.slice(0, 500) })
        .where(eq(syncLinks.workspaceId, workspaceId))
        .run();
    }
  }

  /** Syncs a space now, or waits for the round already running. */
  function syncNow(workspaceId: string): Promise<void> {
    const current = running.get(workspaceId);
    if (current) return current;
    const p = syncSpace(workspaceId).finally(() => running.delete(workspaceId));
    running.set(workspaceId, p);
    return p;
  }

  const syncAll = async () =>
    Promise.all(
      db
        .select({ id: syncLinks.workspaceId })
        .from(syncLinks)
        .all()
        .map((l) => syncNow(l.id)),
    );

  /** The pages whose text waits for an update of the server, those that are still here. A synced block is named by the page it lives in. */
  function heldTitles(workspaceId: string): { id: string; title: string }[] {
    const ids = heldPages(workspaceId);
    if (!ids.length) return [];
    const held = db
      .select({ id: pages.id, title: pages.title, kind: pages.kind })
      .from(pages)
      .where(and(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`, eq(pages.workspaceId, workspaceId), isNull(pages.deletedAt)))
      .all();
    const named = held.map((page) => (page.kind === "block" ? (getChain(db, page.id).find((above) => above.kind !== "block") ?? page) : page));
    return [...new Map(named.map(({ id, title }) => [id, { id, title }])).values()];
  }

  /** Changes made here since the last push. */
  function pendingCount(link: typeof syncLinks.$inferSelect): number {
    return (
      db
        .select({ n: sql<number>`count(*)` })
        .from(syncChanges)
        .where(and(eq(syncChanges.workspaceId, link.workspaceId), gt(syncChanges.seq, link.pushedSeq), isNull(syncChanges.origin)))
        .get()?.n ?? 0
    );
  }

  return {
    /** Starts linking: registers with the server and returns the address of its consent page. */
    async start(serverUrlInput: string, userId: string): Promise<string> {
      let serverUrl: string;
      try {
        serverUrl = normalizeServerUrl(serverUrlInput);
      } catch (err) {
        throw err instanceof SyncError ? err : new SyncError("invalid_url", "Not a valid address.");
      }
      const health = await call(`${serverUrl}/api/health`);
      const ok = health.ok && ((await health.json().catch(() => null)) as { ok?: boolean } | null)?.ok;
      if (!ok) throw new SyncError("not_whispmind", "No Whispmind server answers at this address.");
      const reg = await call(`${serverUrl}/api/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client_name: "Whispmind pour ordinateur", redirect_uris: [redirectUri] }),
      });
      if (!reg.ok) throw new SyncError("server_refused", `The server refused the link (${reg.status}).`);
      const { client_id } = (await reg.json()) as { client_id: string };
      const verifier = b64url(randomBytes(32));
      const state = b64url(randomBytes(16));
      for (const [s, p] of pending) if (p.expiresAt < Date.now()) pending.delete(s);
      pending.set(state, { serverUrl, clientId: client_id, verifier, userId, expiresAt: Date.now() + 15 * 60_000 });
      const url = new URL(`${serverUrl}/oauth/authorize`);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("client_id", client_id);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("code_challenge", b64url(createHash("sha256").update(verifier).digest()));
      url.searchParams.set("code_challenge_method", "S256");
      url.searchParams.set("scope", "read write");
      url.searchParams.set("state", state);
      return url.toString();
    },

    /** Back from the server's consent page: links the spaces chosen and brings them here. Returns their ids. */
    async finish(code: string, state: string): Promise<string[]> {
      const p = pending.get(state);
      pending.delete(state);
      if (!p || p.expiresAt < Date.now()) throw new SyncError("link_expired", "This link expired. Start again.");
      const res = await call(`${p.serverUrl}/api/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grant_type: "authorization_code", code, client_id: p.clientId, redirect_uri: redirectUri, code_verifier: p.verifier }),
      });
      if (!res.ok) throw new SyncError("server_refused", `The server refused the link (${res.status}).`);
      const t = (await res.json()) as Tokens;
      const spaces = await call(`${p.serverUrl}/api/workspaces`, { headers: { authorization: `Bearer ${t.access_token}` } });
      if (!spaces.ok) throw new SyncError("server_refused", `The server refused to list the spaces (${spaces.status}).`);
      const list = ((await spaces.json()) as { workspaces: { id: string; name: string; kind?: string }[] }).workspaces;
      const me = await call(`${p.serverUrl}/api/auth/me`, { headers: { authorization: `Bearer ${t.access_token}` } });
      const remoteUserId = me.ok ? (((await me.json()) as { user?: { id?: string } }).user?.id ?? null) : null;
      if (!list.length) throw new SyncError("no_space", "No space was shared with this app.");
      const tokens = {
        clientId: p.clientId,
        accessToken: encryptSecret(key, t.access_token),
        refreshToken: encryptSecret(key, t.refresh_token),
        accessExpiresAt: new Date(Date.now() + t.expires_in * 1000),
      };
      // Here every linked space is a shared one: the personal space of the server gets a name telling it apart.
      const locale = db.select({ locale: users.locale }).from(users).where(eq(users.id, p.userId)).get()?.locale;
      const nameOf = (ws: (typeof list)[number]) =>
        ws.kind === "personal"
          ? withLocale(isLocale(locale) ? locale : "en", () => `${translate("workspace.personal")} · ${new URL(p.serverUrl).host}`)
          : ws.name;
      for (const ws of list) {
        db.transaction((tx) => {
          if (!tx.select().from(workspaces).where(eq(workspaces.id, ws.id)).get()) {
            tx.insert(workspaces)
              .values({ id: ws.id, name: nameOf(ws), kind: "shared", createdBy: p.userId })
              .run();
          }
          if (
            !tx
              .select()
              .from(workspaceMembers)
              .where(and(eq(workspaceMembers.workspaceId, ws.id), eq(workspaceMembers.userId, p.userId)))
              .get()
          ) {
            tx.insert(workspaceMembers).values({ workspaceId: ws.id, userId: p.userId, role: "owner" }).run();
          }
          tx.delete(syncLinks).where(eq(syncLinks.workspaceId, ws.id)).run();
          // What is already here is sent at the first round (pushedSeq 0), merged with what the server has.
          tx.insert(syncLinks)
            .values({
              workspaceId: ws.id,
              serverUrl: p.serverUrl,
              peerId: randomUUID(),
              pulledSeq: 0,
              pushedSeq: 0,
              userId: p.userId,
              remoteUserId,
              ...tokens,
            })
            .run();
        });
      }
      await Promise.all(list.map((ws) => syncNow(ws.id)));
      return list.map((ws) => ws.id);
    },

    status(): SyncLinkStatus[] {
      return db
        .select({ link: syncLinks, name: workspaces.name })
        .from(syncLinks)
        .innerJoin(workspaces, eq(workspaces.id, syncLinks.workspaceId))
        .all()
        .map(({ link, name }) => ({
          workspaceId: link.workspaceId,
          name,
          serverUrl: link.serverUrl,
          lastSyncAt: link.lastSyncAt?.toISOString() ?? null,
          lastError: link.lastError,
          pending: pendingCount(link),
          syncing: running.has(link.workspaceId),
          held: heldTitles(link.workspaceId),
        }));
    },

    syncNow,
    syncAll,

    /** Stops syncing a space; what is here stays. The server forgets the app's access. */
    async unlink(workspaceId: string): Promise<void> {
      const link = db.select().from(syncLinks).where(eq(syncLinks.workspaceId, workspaceId)).get();
      if (!link) return;
      db.delete(syncLinks).where(eq(syncLinks.workspaceId, workspaceId)).run();
      const others = db.select().from(syncLinks).where(eq(syncLinks.clientId, link.clientId)).all();
      if (!others.length) {
        await call(`${link.serverUrl}/api/oauth/revoke`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: decryptSecret(key, link.refreshToken) }),
        }).catch(() => {});
      }
    },

    /** Syncs every space regularly, and within a few seconds of a change made here. */
    startTimers() {
      if (timers.length) return;
      // Nothing waits for what a timer starts. A round notes its own failure with the link; what it can't note, or what
      // can't be read before it, is logged here, and the next tick tries again.
      const warn = (err: unknown) => log.warn({ err }, "Couldn't sync the linked spaces");
      const local = async () => {
        for (const link of db.select().from(syncLinks).all())
          if (!running.has(link.workspaceId) && pendingCount(link) > 0) syncNow(link.workspaceId).catch(warn);
      };
      timers = [setInterval(() => void syncAll().catch(warn), INTERVAL_MS), setInterval(() => void local().catch(warn), LOCAL_CHECK_MS)];
      for (const t of timers) t.unref();
    },

    stop() {
      for (const t of timers) clearInterval(t);
      timers = [];
    },

    /** For tests: the last change recorded here. */
    seq: () => currentSeq(db),
  };
}

export type DesktopSync = ReturnType<typeof createDesktopSync>;
