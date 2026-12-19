import http from "node:http";
import type { AddressInfo } from "node:net";

/** A Google Calendar event, as the fake keeps it. */
export interface FakeEvent {
  id: string;
  status: "confirmed" | "cancelled";
  summary?: string;
  description?: string;
  location?: string;
  start: { date?: string; dateTime?: string; timeZone?: string };
  end: { date?: string; dateTime?: string; timeZone?: string };
  updated: string;
  extendedProperties?: { private?: Record<string, string> };
  recurringEventId?: string;
  seq: number;
}

/** A calendar of the account's list. */
export interface FakeCalendar {
  id: string;
  summary: string;
  timeZone: string;
  accessRole: "owner" | "writer" | "reader";
  backgroundColor?: string;
}

/** A tiny stand-in for Google: OAuth (token, revoke) and Calendar (calendar list, events with sync tokens). */
export interface FakeGoogle {
  url: string;
  /** Requests received, as "METHOD path". */
  calls: string[];
  /** The calendar list; events are those of the first calendar. */
  calendars: FakeCalendar[];
  events: Map<string, FakeEvent>;
  /** Adds or changes an event as if someone did it in Google. */
  put: (e: Partial<FakeEvent> & { id: string }) => void;
  /** Deletes an event as if someone did it in Google. */
  remove: (id: string) => void;
  revoked: string[];
  /**
   * Answers the next `times` Calendar requests that `match` (all of them, without `match`) with this status instead
   * of doing them: 503 (busy), 429 or 403 with `reason` (rate limits, "forbidden"…), with a Retry-After header.
   */
  fail: (times: number, status: number, opts?: { reason?: string; retryAfter?: string; match?: (call: string) => boolean }) => void;
  /** Forgets the failures asked for with `fail`. */
  calm: () => void;
  /** Does the next Calendar request that `match`, then closes the connection without answering it. */
  drop: (match: (call: string) => boolean) => void;
  /** Events per page of a listing (all of them by default). */
  pageSize: number;
  /** The calendar was deleted, or is no longer shared with the account. */
  gone: boolean;
  /** What refreshing the access token answers instead of a token ({ status: 401, error: "invalid_client" }…). */
  tokenError: { status: number; error: string } | null;
  close: () => Promise<void>;
}

const CALENDAR: FakeCalendar = { id: "famille@group.calendar.google.com", summary: "Famille", timeZone: "Europe/Paris", accessRole: "owner", backgroundColor: "#7986cb" };

export async function startFakeGoogle(): Promise<FakeGoogle> {
  const calls: string[] = [];
  const revoked: string[] = [];
  const calendars: FakeCalendar[] = [{ ...CALENDAR }];
  const events = new Map<string, FakeEvent>();
  const failures: { times: number; status: number; reason?: string; retryAfter?: string; match: (call: string) => boolean }[] = [];
  const drops: ((call: string) => boolean)[] = [];
  let seq = 0;
  let clock = Date.parse("2026-11-01T08:00:00Z");
  const now = () => new Date((clock += 1000)).toISOString();
  let nextId = 1;
  let url = "";

  const put = (e: Partial<FakeEvent> & { id: string }) => {
    const old = events.get(e.id);
    const merged = {
      ...(old ?? { status: "confirmed" }),
      ...e,
      extendedProperties: { private: { ...old?.extendedProperties?.private, ...e.extendedProperties?.private } },
      updated: now(),
      seq: ++seq,
    } as FakeEvent;
    events.set(e.id, merged);
    return merged;
  };
  const shown = ({ seq: _seq, ...e }: FakeEvent) => e;

  const fake: FakeGoogle = {
    url: "",
    calls,
    calendars,
    events,
    revoked,
    put: (e) => void put(e),
    remove: (id) => void put({ id, status: "cancelled" }),
    fail: (times, status, opts = {}) => void failures.push({ times, status, reason: opts.reason, retryAfter: opts.retryAfter, match: opts.match ?? (() => true) }),
    calm: () => void (failures.length = 0),
    drop: (match) => void drops.push(match),
    pageSize: 0,
    gone: false,
    tokenError: null,
    close: () => new Promise((r) => server.close(() => r())),
  };

  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const u = new URL(req.url!, url);
      const call = `${req.method} ${u.pathname}`;
      calls.push(call);
      let lost = false;
      const json = (status: number, data: unknown, headers: Record<string, string> = {}) => {
        if (lost) return void req.socket.destroy();
        res.writeHead(status, { "content-type": "application/json", ...headers });
        res.end(JSON.stringify(data));
      };
      // The page where people sign in and allow access: here it says yes right away.
      if (req.method === "GET" && u.pathname === "/auth") {
        const back = new URL(u.searchParams.get("redirect_uri")!);
        back.searchParams.set("code", "good-code");
        back.searchParams.set("state", u.searchParams.get("state")!);
        res.writeHead(302, { location: back.href });
        return res.end();
      }
      if (req.method === "POST" && u.pathname === "/token") {
        const form = new URLSearchParams(body);
        if (form.get("client_id") !== "client-id" || form.get("client_secret") !== "client-secret") return json(401, { error: "invalid_client" });
        if (form.get("grant_type") === "authorization_code") {
          if (form.get("code") !== "good-code") return json(400, { error: "invalid_grant" });
          const idToken = `x.${Buffer.from(JSON.stringify({ email: "boris@gmail.com" })).toString("base64url")}.y`;
          return json(200, { access_token: "access-1", refresh_token: "refresh-1", expires_in: 3600, id_token: idToken });
        }
        if (fake.tokenError) return json(fake.tokenError.status, { error: fake.tokenError.error });
        if (form.get("refresh_token") !== "refresh-1" || revoked.includes("refresh-1")) return json(400, { error: "invalid_grant" });
        return json(200, { access_token: "access-2", expires_in: 3600 });
      }
      if (req.method === "POST" && u.pathname === "/revoke") {
        revoked.push(new URLSearchParams(body).get("token")!);
        return json(200, {});
      }
      if (!/^Bearer access-\d$/.test(req.headers.authorization ?? "") || revoked.includes("refresh-1"))
        return json(401, { error: { message: "Invalid Credentials" } });
      const failure = failures.find((f) => f.times > 0 && f.match(call));
      if (failure) {
        failure.times--;
        return json(
          failure.status,
          { error: { message: failure.reason ?? `HTTP ${failure.status}`, errors: failure.reason ? [{ reason: failure.reason }] : [] } },
          failure.retryAfter ? { "retry-after": failure.retryAfter } : {},
        );
      }
      const dropped = drops.findIndex((match) => match(call));
      if (dropped >= 0) {
        drops.splice(dropped, 1);
        lost = true;
      }
      const path = u.pathname.replace(/^\/calendar\/v3/, "");
      if (path === "/users/me/calendarList") {
        const wanted = u.searchParams.get("minAccessRole");
        return json(200, { items: calendars.filter((c) => wanted !== "writer" || c.accessRole !== "reader") });
      }
      const listed = calendars.find((c) => path === `/users/me/calendarList/${encodeURIComponent(c.id)}` || path === `/users/me/calendarList/${c.id}`);
      if (listed) return json(200, listed);
      const m = decodeURIComponent(path).match(/^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/);
      if (!m || m[1] !== CALENDAR.id || fake.gone) return json(404, { error: { message: "Not Found" } });
      const id = m[2];
      if (!id && req.method === "GET") {
        const token = u.searchParams.get("syncToken");
        if (token === "expired") return json(410, { error: { message: "Sync token is no longer valid" } });
        const since = token ? Number(token.slice(1)) : -1;
        const all = [...events.values()].filter((e) => (token ? e.seq > since : e.status !== "cancelled")).sort((a, b) => a.seq - b.seq);
        const from = Number(u.searchParams.get("pageToken") ?? 0);
        const size = fake.pageSize || all.length || 1;
        const more = from + size < all.length;
        return json(200, { items: all.slice(from, from + size).map(shown), ...(more ? { nextPageToken: String(from + size) } : { nextSyncToken: `s${seq}` }) });
      }
      if (!id && req.method === "POST") {
        const input = JSON.parse(body);
        // An id chosen by the caller can't be used twice, even after the event was deleted.
        if (input.id && events.has(input.id)) return json(409, { error: { message: "The requested identifier already exists.", errors: [{ reason: "duplicate" }] } });
        return json(200, shown(put({ ...input, id: input.id ?? `evt${nextId++}`, status: "confirmed" })));
      }
      const existing = id ? events.get(id) : undefined;
      if (!existing) return json(404, { error: { message: "Not Found" } });
      if (req.method === "GET") return json(200, shown(existing));
      if (req.method === "PATCH") {
        if (existing.status === "cancelled" && JSON.parse(body).status !== "confirmed") return json(410, { error: { message: "Deleted" } });
        return json(200, shown(put({ ...JSON.parse(body), id: id! })));
      }
      if (req.method === "DELETE") {
        if (existing.status === "cancelled") return json(410, { error: { message: "Deleted" } });
        put({ id: id!, status: "cancelled" });
        if (lost) return void req.socket.destroy();
        res.writeHead(204);
        return res.end();
      }
      json(405, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.url = url;
  return fake;
}
