// "embed" plugin, server side: preview of a link (title, description, image) read from the linked page.
const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 6000;
const INVALID = {
  en: "Invalid address (http or https only).",
  fr: "Adresse invalide (http ou https uniquement).",
  de: "Ungültige Adresse (nur http oder https).",
  es: "Dirección no válida (solo http o https).",
  it: "Indirizzo non valido (solo http o https).",
  tr: "Geçersiz adres (yalnızca http veya https).",
  ar: "عنوان غير صالح (http أو https فقط).",
};
const cache = new Map();

export function activate(whispmind) {
  const allowPrivate = whispmind.settings.allowPrivateNetworks === true;

  whispmind.route("GET", "/preview", async ({ query, user }) => {
    const url = parseUrl(query.url);
    if (!url)
      throw new whispmind.HttpError(
        400,
        "bad_url",
        INVALID[whispmind.locale()] ?? INVALID.en,
      );
    // Guests, people from outside, never make the server read the local network.
    const local = allowPrivate && user?.role !== "guest";
    // What was read on the local network is only given to those who may read it.
    const key = `${local ? "local" : "public"} ${url.href}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.data;
    const data = await preview(whispmind, url, local);
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), data });
    return data;
  });

  return () => cache.clear();
}

function parseUrl(raw) {
  try {
    const url = new URL(String(raw ?? ""));
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

async function preview(whispmind, start, allowPrivate) {
  const fallback = { url: start.href, title: start.hostname, description: "", image: null, site: start.hostname };
  try {
    // Each address on the way (redirections included) is checked as the connection is made: see whispmind.net.
    const res = await whispmind.net.request(start, {
      allowPrivate,
      maxRedirects: 3,
      maxBytes: MAX_BYTES,
      timeoutMs: TIMEOUT_MS,
      headers: { "user-agent": "Mozilla/5.0 (compatible; Whispmind link preview)", accept: "text/html,application/xhtml+xml" },
    });
    if (!res.ok || !String(res.headers["content-type"] ?? "").includes("html")) return fallback;
    return { ...fallback, ...extractMeta(new TextDecoder().decode(res.body), res.url) };
  } catch {
    // Unreachable or refused: the block still shows the link itself.
  }
  return fallback;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(s) {
  const sign = (all, code) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all);
  return s
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, decimal, name) =>
      name ? (ENTITIES[name.toLowerCase()] ?? all) : sign(all, hex ? parseInt(hex, 16) : Number(decimal)),
    )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Title, description, image and site name from the page's meta tags (Open Graph first). Any page may be looked at, and the server
 * does nothing else meanwhile: each expression goes over the page once, whatever is in it.
 */
export function extractMeta(page, base) {
  // Behind the last ">" no tag ends: looked for there, each beginning of one would be followed to the end of the page.
  const html = page.slice(0, page.lastIndexOf(">") + 1);
  const meta = {};
  for (const tag of html.match(/<meta\s[^>]*>/gi) ?? []) {
    const attrs = {};
    for (const m of tag.matchAll(/(?<![a-zA-Z:_-])([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attrs[m[1].toLowerCase()] = m[3] ?? m[4];
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    if (key && attrs.content !== undefined && !(key in meta)) meta[key] = decode(attrs.content);
  }
  const title = meta["og:title"] ?? meta["twitter:title"] ?? decode(html.match(/<title[^<>]*>([^<]*)<\/title>/i)?.[1] ?? "");
  let image = meta["og:image"] ?? meta["twitter:image"] ?? null;
  try {
    image = image ? new URL(image, base).href : null;
    if (image && (image.length > 2000 || !/^https?:/.test(image))) image = null;
  } catch {
    image = null;
  }
  return {
    url: base.href,
    title: (title || base.hostname).slice(0, 300),
    description: (meta["og:description"] ?? meta["description"] ?? meta["twitter:description"] ?? "").slice(0, 500),
    image,
    site: (meta["og:site_name"] ?? base.hostname).slice(0, 200),
  };
}
