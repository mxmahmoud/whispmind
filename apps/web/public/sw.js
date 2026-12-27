// Whispmind service worker: makes the app installable and usable offline.
// The app's code is cached as it loads. Answers of the API are always asked to the server first;
// the last one of each address is kept so the pages already seen still open without network.
// Live editing (/collab) always goes to the server: page contents are kept by the editor itself.

const CACHE = "whispmind-shell-v1";
// Cleared by the app at sign-out and when another account signs in.
const API_CACHE = "whispmind-api";
// Caches of earlier versions are deleted on activation, including those named before the rename from Nootion.
const OWN_CACHE = /^(whispmind|nootion)-/;
// The logo before the bird and the face: its files had these addresses. The new ones are asked for with "?v=2".
const OLD_LOGO = ["/favicon.svg", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-touch-icon.png"];
// Downloads, answers that depend on what is typed, and the live event stream are never kept.
const NOT_KEPT = /^\/api\/(health|events|search|covers\/search|auth\/(?!me$)|admin\/backup|import\/)|\/export(\/|$|\?)/;
// The other searches: of a plugin (addresses, files), of an address on the map, of a person by e-mail, of a synced block, of
// a place for the weather, in the activity log and on a public page, whose visitors never sign out, which is what clears the
// copies. The server asks the browser's own cache to keep none of these either (SEARCHES in apps/server/src/app.ts).
const TYPED = /^\/api\/(plugins\/[^/]+\/(search|reverse)|users\/lookup|synced-blocks|weather\/places|admin\/audit|public\/[^/]+\/search)\/?$/;
const ROW_PREVIEW = /^\/api\/databases\/[^/]+\/views\/[^/]+\/rows\/[^/]+\/preview\/?$/;
// Nor is what an open page asks about itself, without a visit, when its connection has ended: a copy can't say how things
// stand now, and it would stay behind, title and all, when the page's own copy goes.
const isKept = (url) =>
  !NOT_KEPT.test(url.pathname) &&
  !TYPED.test(url.pathname) &&
  !ROW_PREVIEW.test(url.pathname) &&
  !(/^\/api\/pages\/[^/]+$/.test(url.pathname) && url.searchParams.get("visit") === "false");

/**
 * Under which name the page at an address is kept for when the server is away; null: not at all. A public link, a form and
 * the page where apps are allowed come with headers of their own, which forbid the microphone among others: kept as the
 * app's page, they would go on applying to the app until it is loaded anew.
 */
const keptPage = (path) => (path.startsWith("/oauth/") ? null : /^\/(p|f|form)\//.test(path) ? "/public.html" : "/index.html");

const CHANGES = ["POST", "PUT", "PATCH", "DELETE"];

/**
 * Has the browser send changes straight to the server, without waking this worker, which does nothing for them anyway (see
 * "fetch"). A change sent as its page is closed or loaded anew went through the worker otherwise, and Chromium sometimes
 * dropped it on that way: the last words typed were lost. A page that is open while this version takes over from one
 * without this goes on in the old way until it is loaded the next time.
 */
async function letChangesPass(event) {
  // Not every browser can be told so. The others go on as they did.
  if (!event.addRoutes) return;
  try {
    await event.addRoutes(CHANGES.map((requestMethod) => ({ condition: { requestMethod }, source: "network" })));
  } catch {
    // Refused: the same. The worker is worth having without it.
  }
}

// A new version takes over from the one before at once, also for the pages that are open (see "activate").
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(letChangesPass(event));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => OWN_CACHE.test(n) && n !== CACHE && n !== API_CACHE).map((n) => caches.delete(n))))
      // An earlier version may have kept answers that this one doesn't.
      .then(() => caches.open(API_CACHE))
      .then((c) => c.keys().then((kept) => Promise.all(kept.filter((req) => !isKept(new URL(req.url))).map((req) => c.delete(req)))))
      .then(() => caches.open(CACHE))
      .then((c) => Promise.all(OLD_LOGO.map((path) => c.delete(path))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/collab")) return;
  // Parts of a file (pdf.js reads a large PDF piece by piece, players read media so): straight to the server. The
  // copies kept for offline use are whole answers, and a partial one can't be stored.
  if (req.headers.has("range")) return;

  if (url.pathname.startsWith("/api/")) {
    if (!isKept(url)) return;
    event.respondWith(
      fetch(req)
        .then((res) => {
          // A page of something in between, such as the sign-in page of a proxy: it says nothing about the copy.
          if ((res.headers.get("content-type") || "").toLowerCase().includes("text/html")) return res;
          // Answers the server asks not to keep (a public link with a password or an end date) stay out of the copy.
          const keep = !(res.headers.get("cache-control") || "").includes("no-store");
          if (res.ok && keep) {
            const copy = res.clone();
            caches.open(API_CACHE).then((c) => c.put(req, copy));
          } else if (!keep || res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410) {
            // No longer visible to this user: don't show the old copy offline.
            caches.open(API_CACHE).then((c) => c.delete(req));
          }
          return res;
        })
        .catch(() =>
          caches.match(req, { cacheName: API_CACHE }).then((hit) => {
            if (!hit) return Response.error();
            // Tells the app this answer comes from the offline copy.
            const headers = new Headers(hit.headers);
            headers.set("x-whispmind-offline", "1");
            return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
          }),
        ),
    );
    return;
  }

  // Pages of the app: the latest version from the server, or the saved one without network.
  if (req.mode === "navigate") {
    const page = keptPage(url.pathname);
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && page) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(page, copy));
          }
          return res;
        })
        .catch(async () => (page && (await caches.match(page))) || (await caches.match("/index.html")) || Response.error()),
    );
    return;
  }

  // Built files have a hash in their name and never change: the cached copy is enough.
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Icons and other static files: the server's version, the cached one when offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || Response.error())),
  );
});

// Reminders sent by the server (Web Push), shown even with the app closed.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Not one of ours.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Whispmind", {
      body: data.body || "",
      tag: data.tag,
      icon: "/icon-192.png?v=2",
      data: { url: data.url || "/" },
    }),
  );
});

// Opens the page of the reminder, in the app's window if one is open.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const win = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (win) return win.focus().then(() => win.navigate(url).catch(() => self.clients.openWindow(url)));
      return self.clients.openWindow(url);
    }),
  );
});
