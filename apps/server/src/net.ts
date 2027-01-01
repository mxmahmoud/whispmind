import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/**
 * Requests the server makes to addresses people type (link previews, webhooks). Unless allowed, they only reach
 * the internet: never the server itself, its local network or the cloud's metadata addresses (SSRF).
 */

function isPrivateV4(ip: string): boolean {
  const [a = 0, b = 0, c = 0] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

/** The eight 16-bit groups of an IPv6 address, or null when it isn't one. */
function v6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/%.*$/, "");
  if (!net.isIPv6(s)) return null;
  // A dotted IPv4 tail ("::ffff:127.0.0.1") is two groups.
  const tail = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (tail) {
    const [a, b, c, d] = tail.slice(1).map(Number) as [number, number, number, number];
    s = s.slice(0, tail.index) + ((a << 8) | b).toString(16) + ":" + ((c << 8) | d).toString(16);
  }
  const [head = "", rest] = s.split("::");
  const left = head ? head.split(":") : [];
  const right = rest ? rest.split(":") : [];
  const groups = rest === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return groups.length === 8 ? groups.map((g) => parseInt(g, 16)) : null;
}

/** Loopback, private, link-local and other addresses that are not on the internet. Anything unreadable counts as private. */
export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return isPrivateV4(ip);
  const g = v6Groups(ip);
  if (!g) return true;
  const v4 = (hi: number, lo: number) => isPrivateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  const zeros = (n: number) => g.slice(0, n).every((x) => x === 0);
  // "::" and "::1".
  if (zeros(7) && g[7]! <= 1) return true;
  // An IPv4 address inside an IPv6 one: mapped (::ffff:a.b.c.d), translated (::ffff:0:a.b.c.d), compatible (::a.b.c.d), NAT64
  // (64:ff9b::/96), 6to4 (2002::/16).
  if (zeros(5) && g[5] === 0xffff) return v4(g[6]!, g[7]!);
  if (zeros(4) && g[4] === 0xffff && g[5] === 0) return v4(g[6]!, g[7]!);
  if (zeros(6)) return v4(g[6]!, g[7]!);
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return v4(g[6]!, g[7]!);
  // NAT64 within a network of one's own (64:ff9b:1::/48): where in it the IPv4 address stands is up to that network.
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true;
  if (g[0] === 0x2002) return v4(g[1]!, g[2]!);
  // Unique local (fc00::/7), link-local (fe80::/10), site-local (fec0::/10), multicast (ff00::/8).
  return (g[0]! & 0xfe00) === 0xfc00 || (g[0]! & 0xff80) === 0xfe80 || (g[0]! & 0xffc0) === 0xfec0 || (g[0]! & 0xff00) === 0xff00;
}

/** Thrown when an address is refused because it isn't on the internet. */
export class PrivateAddressError extends Error {
  constructor() {
    super("local network address refused");
  }
}

/** Thrown when an address is refused by the caller's own rule (see OutboundOptions.acceptUrl). */
export class AddressNotAllowedError extends Error {
  constructor() {
    super("address not allowed");
  }
}

export interface OutboundOptions {
  /** GET by default; any method, WebDAV ones (PROPFIND, REPORT…) included. */
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  timeoutMs?: number;
  /** Lets the request reach the server's own network; a function decides for each address (the first and each redirection). */
  allowPrivate?: boolean | ((url: URL) => boolean);
  /** Redirections followed (each checked like the first address). Default: none. */
  maxRedirects?: number;
  /** How much of the answer is read. Default: nothing (status and headers only). */
  maxBytes?: number;
  /** Told the size of each piece of an answer's body as it arrives, redirections' included, even when the request fails. */
  onReceived?: (bytes: number) => void;
  /**
   * Hands the answer over as it arrives (`stream`) instead of reading it: for answers written over time (a model
   * writing its text). `timeoutMs` then counts until the headers; after that, `idleMs` of silence ends it (default 60 s).
   */
  stream?: boolean;
  idleMs?: number;
  /** Checked on the first address and on each redirection, before connecting: false refuses it (AddressNotAllowedError). */
  acceptUrl?: (url: URL) => boolean;
  /**
   * Keeps the connection for the next request to the same place, for a minute: a new one costs several journeys to the service and back,
   * and somebody may be waiting. For a service that is asked again and again.
   */
  reuse?: boolean;
  /** Aborted, it ends the request at any time: it rejects or, with `stream`, the answer being read ends with an error. */
  signal?: AbortSignal;
}

export interface OutboundResponse {
  status: number;
  ok: boolean;
  /** The address that answered, after redirections. */
  url: URL;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  /**
   * The connection broke after part of the body arrived: `body` is only that part. (Reading stopped at `maxBytes` is
   * not an interruption.) Whoever keeps the body as a file should refuse it.
   */
  interrupted?: true;
  /** With `stream`: the answer, to read (or destroy) as it arrives. `body` is then empty. */
  stream?: http.IncomingMessage;
}

/** How long a connection that is kept waits for the next request (ms), and how many of them for each place. */
const KEPT = { keepAlive: true, timeout: 60_000, maxFreeSockets: 4 };
/**
 * The connections that are kept (see `reuse`). Where one leads was checked when it was made, by the rule of that request: those that may
 * lead to the local network are kept apart, and a request that may not go there never gets one.
 */
const kept = {
  "http:": { local: new http.Agent(KEPT), outside: new http.Agent(KEPT) },
  "https:": { local: new https.Agent(KEPT), outside: new https.Agent(KEPT) },
};
/** What a request meets on a kept connection that the other side has closed meanwhile. */
const CLOSED = /^(?:ECONNRESET|EPIPE)$/;

/** `follow`: a redirection this answer gives will be followed, so its body is never read. */
function requestOnce(url: URL, opts: OutboundOptions, deadline: number, follow: boolean): Promise<OutboundResponse> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const allowPrivate = typeof opts.allowPrivate === "function" ? opts.allowPrivate(url) : opts.allowPrivate === true;
    if (!allowPrivate && net.isIP(host) && isPrivateAddress(host)) return reject(new PrivateAddressError());
    const transport = url.protocol === "https:" ? https : http;
    // The address is checked as the connection is made, so that a name can't answer with a public address first
    // and a private one next (DNS rebinding).
    const lookup: net.LookupFunction = (hostname, options, callback) => {
      dns.lookup(hostname, { ...(options as dns.LookupOptions), all: true }, (err, addresses) => {
        if (err) return callback(err, "", 0);
        const list = addresses as dns.LookupAddress[];
        if (!list.length) return callback(new Error("address not found"), "", 0);
        if (!allowPrivate && list.some((a) => isPrivateAddress(a.address))) return callback(new PrivateAddressError(), "", 0);
        if ((options as dns.LookupOptions).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
        callback(null, list[0]!.address, list[0]!.family);
      });
    };
    let answered = false;
    const req = transport.request(
      url,
      {
        method: opts.method ?? "GET",
        headers: { ...opts.headers, ...(opts.body === undefined ? {} : { "content-length": String(Buffer.byteLength(opts.body)) }) },
        lookup,
        agent: opts.reuse ? kept[url.protocol as keyof typeof kept][allowPrivate ? "local" : "outside"] : false,
        signal: opts.signal,
      },
      (res) => {
        answered = true;
        if (opts.stream) {
          clearTimeout(timer);
          res.setTimeout(opts.idleMs ?? 60_000, () => res.destroy(new Error("timeout")));
          const status = res.statusCode ?? 0;
          return resolve({ status, ok: status >= 200 && status < 300, url, headers: res.headers, body: Buffer.alloc(0), stream: res });
        }
        const redirect = follow && (res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400 && !!res.headers.location;
        const max = redirect ? 0 : (opts.maxBytes ?? 0);
        const chunks: Buffer[] = [];
        let size = 0;
        const done = (interrupted = false) => {
          clearTimeout(timer);
          const status = res.statusCode ?? 0;
          resolve({ status, ok: status >= 200 && status < 300, url, headers: res.headers, body: Buffer.concat(chunks), ...(interrupted ? { interrupted: true as const } : {}) });
        };
        if (max <= 0) {
          res.destroy();
          return done();
        }
        res.on("data", (chunk: Buffer) => {
          opts.onReceived?.(chunk.length);
          chunks.push(chunk);
          size += chunk.length;
          if (size >= max) {
            res.destroy();
            done();
          }
        });
        res.on("end", () => done());
        // Node ends an answer cut short (the connection closed before its length or last chunk) with an error.
        res.on("error", (err) => (size && !opts.signal?.aborted ? done(true) : fail(err)));
      },
    );
    const fail = (err: Error) => {
      clearTimeout(timer);
      req.destroy();
      reject(err);
    };
    const timer = setTimeout(() => fail(new Error("timeout")), Math.max(1, deadline - Date.now()));
    req.on("error", (err: NodeJS.ErrnoException) => {
      if (answered || !opts.reuse || !req.reusedSocket || !CLOSED.test(err.code ?? "") || opts.signal?.aborted) return fail(err);
      // Nobody has read a word of it: it is sent once more, on a new connection.
      clearTimeout(timer);
      requestOnce(url, { ...opts, reuse: false }, deadline, follow).then(resolve, reject);
    });
    req.end(opts.body);
  });
}

/** An http(s) request to an address someone typed; throws PrivateAddressError when it leads to the local network. */
export async function outboundRequest(target: string | URL, opts: OutboundOptions = {}): Promise<OutboundResponse> {
  let url = new URL(target);
  const deadline = Date.now() + (opts.timeoutMs ?? 10_000);
  for (let hop = 0; ; hop++) {
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("http or https only");
    if (opts.acceptUrl && !opts.acceptUrl(url)) throw new AddressNotAllowedError();
    const res = await requestOnce(url, opts, deadline, hop < (opts.maxRedirects ?? 0));
    const location = res.headers.location;
    if (res.status < 300 || res.status >= 400 || !location || hop >= (opts.maxRedirects ?? 0)) return res;
    res.stream?.destroy();
    url = new URL(location, url);
  }
}
