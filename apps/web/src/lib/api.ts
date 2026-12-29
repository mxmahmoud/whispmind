import { useSyncExternalStore } from "react";
import { t } from "@whispmind/shared";
import { isPageLeft } from "./pageLeft";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    /** More about the refusal than its message, when the server says more (`details` of its answer). */
    public details?: unknown,
  ) {
    super(message);
  }
}

/** The server couldn't be reached (no network, or the server is down behind its proxy). */
export const isOfflineError = (e: unknown): e is ApiError => e instanceof ApiError && e.status === 0;

/**
 * Whether an answer comes from the service worker's offline copy (public/sw.js marks it). The header's name before
 * the rename is accepted too, because an older service worker can still answer for a while after an update.
 */
export const fromOfflineCopy = (headers: Headers) => headers.has("x-whispmind-offline") || headers.has("x-nootion-offline");

// Whether the last request reached the server. Answers served from the offline copy don't count.
let reachable = true;
let connectivityGeneration = 0;
const listeners = new Set<() => void>();
function notifyConnectivity() {
  listeners.forEach((l) => l());
}
function invalidateConnectivity() {
  connectivityGeneration++;
  notifyConnectivity();
}
function setReachable(value: boolean) {
  if (value === reachable) return;
  reachable = value;
  if (!value) return invalidateConnectivity();
  notifyConnectivity();
  tellBack();
}
// Observe browser disconnects for the lifetime of the cache, even when no widget
// is mounted or an offline/online pair is batched into one React render.
if (typeof window !== "undefined") window.addEventListener("offline", invalidateConnectivity);
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("online", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("online", l);
  };
};
/** Who waits for the server to be back. */
const waiting = new Set<() => void>();
/** Something shows that the server can be reached again, or may be. */
export function tellBack() {
  waiting.forEach((l) => l());
}
/**
 * Calls `listener` at every such sign: a request is answered after some were not, the browser is online again, the tab is
 * looked at again, or the line with the news is open again (live.ts). For what else waits longer and longer between its
 * tries, so that it needn't try more often. Returns how to stop.
 */
export function onBack(listener: () => void): () => void {
  const page = window;
  const shown = () => {
    if (document.visibilityState === "visible") listener();
  };
  waiting.add(listener);
  page.addEventListener("online", listener);
  page.addEventListener("visibilitychange", shown);
  return () => {
    waiting.delete(listener);
    page.removeEventListener("online", listener);
    page.removeEventListener("visibilitychange", shown);
  };
}
export const isOnline = () => navigator.onLine && reachable;
/** False while the device is offline or the server can't be reached. */
export const useOnline = () => useSyncExternalStore(subscribe, isOnline);
/** A native snapshot belongs to the connectivity generation in which it was confirmed. */
export const getConnectivityGeneration = () => connectivityGeneration;
export const useConnectivityGeneration = () => useSyncExternalStore(subscribe, getConnectivityGeneration);

/**
 * Status codes of a reverse proxy whose server is down: same as being offline. From 521 on they are Cloudflare's, for a
 * server or a tunnel that it can't reach. Its 520 and 524 are left out: the server may have had the request by then, and a
 * queued change that always ends so would be sent for ever.
 */
const GATEWAY_ERRORS = new Set([502, 503, 504, 521, 522, 523, 525, 526, 530]);

/**
 * Whether a 502 comes from the server itself rather than from a proxy in front of it: the server writes one when an
 * outside service refuses (a mail server, a webhook), in JSON with its own error code ("mail_failed"). A proxy whose
 * server is down, or the server's framework answering while it shuts down (503, with a "statusCode" field and an
 * error such as "Service Unavailable"), counts as offline, so queued changes wait for the server instead of failing.
 */
async function fromServer(res: Response): Promise<boolean> {
  if (res.status !== 502 || !res.headers.get("content-type")?.includes("application/json")) return false;
  const data = (await res.clone().json().catch(() => null)) as Record<string, unknown> | null;
  return !!data && typeof data.error === "string" && /^[a-z][a-z0-9_]*$/.test(data.error) && !("statusCode" in data);
}

/**
 * Whether something in between, such as the sign-in page of a proxy, has answered a request with a page of its own as if
 * all were well: the server never answers the app with a page. It isn't reached then, as with a proxy's 502. A refusal
 * stays one whatever it is written in, or a queued change that something always refuses (413) would wait for ever.
 */
const isPageInstead = (res: Response) => res.ok && !!res.headers.get("content-type")?.toLowerCase().includes("text/html");

/** Whether an answer is not the server's own, but of something in between while the server can't be reached. */
export const isServerAway = async (res: Response) => isPageInstead(res) || (GATEWAY_ERRORS.has(res.status) && !(await fromServer(res)));

/** What a request takes besides its address. */
interface ApiInit {
  method?: string;
  /** Sent as JSON, but for a form with files (FormData), which goes as it is. */
  body?: unknown;
  headers?: Record<string, string>;
  /** Cancels it. */
  signal?: AbortSignal;
  /** Called with the headers of an answer that is no refusal: some say more than its body. */
  onHeaders?: (headers: Headers) => void;
}

/** `onCopy` is called when the answer is the service worker's offline copy: what was true once, not what is stored now. */
export async function api<T>(path: string, init: ApiInit & { onCopy?: () => void } = {}): Promise<T> {
  const { data, fromOffline } = await request<T>(path, init);
  if (fromOffline) init.onCopy?.();
  return data as T;
}

/**
 * A GET answered "not modified" (data: null) when the server's version is still `etag`, so that refreshing a large
 * answer that didn't change costs neither the download nor the parsing.
 */
export function apiIfChanged<T>(path: string, etag: string | null | undefined) {
  return request<T>(path, { etag });
}

/** An answer whose text breaks off on its way is none. One that came whole and can't be read is still an error of its own. */
function brokenOff(e: unknown): never {
  throw e instanceof SyntaxError ? e : new ApiError(0, "offline", t("offline.unavailable"));
}

/** The browsers let no more than 64 KiB outlive the page, all requests together, and refuse a request with more. */
const OUTLIVES_PAGE = 60_000;

async function request<T>(path: string, init: ApiInit & { etag?: string | null }): Promise<{ data: T | null; etag: string | null; fromOffline: boolean; nativeGeneration: number | null }> {
  const startedGeneration = getConnectivityGeneration();
  let res: Response;
  const headers: Record<string, string> = { ...init.headers };
  const method = init.method ?? "GET";
  // The browser names the type of a form itself, with the mark that parts its fields.
  const body = init.body instanceof FormData ? init.body : init.body !== undefined ? JSON.stringify(init.body) : undefined;
  if (typeof body === "string") headers["content-type"] = "application/json";
  if (init.etag) headers["if-none-match"] = init.etag;
  // A change made as the page is left would otherwise be dropped with the page it belongs to.
  const keepalive = method !== "GET" && typeof body === "string" && isPageLeft() && new TextEncoder().encode(body).length <= OUTLIVES_PAGE;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers,
      body,
      signal: init.signal,
      ...(keepalive && { keepalive }),
    });
  } catch {
    // One that was cancelled says nothing about the server.
    if (!init.signal?.aborted) setReachable(false);
    throw new ApiError(0, "offline", t("offline.unavailable"));
  }
  if (await isServerAway(res)) {
    setReachable(false);
    throw new ApiError(0, "offline", t("offline.unavailable"));
  }
  // The service worker marks the answers it takes from its offline copy.
  const fromOffline = fromOfflineCopy(res.headers);
  setReachable(!fromOffline);
  // A response crossing an observed disconnect cannot certify the new generation.
  const nativeGeneration = () => !fromOffline && startedGeneration === getConnectivityGeneration() ? startedGeneration : null;
  if (res.status === 304 && init.etag) return { data: null, etag: init.etag, fromOffline, nativeGeneration: nativeGeneration() };
  const data = res.headers.get("content-type")?.includes("application/json") ? await res.json().catch(brokenOff) : null;
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? "error", data?.message ?? t("common.errorStatus", { status: res.status }), data?.details);
  }
  init.onHeaders?.(res.headers);
  return { data: data as T, etag: res.headers.get("etag"), fromOffline, nativeGeneration: res.status === 200 ? nativeGeneration() : null };
}
