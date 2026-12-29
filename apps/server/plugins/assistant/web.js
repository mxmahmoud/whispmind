// The web search of AI runs: the search service the administrator set up is asked with a few words, and gives back
// addresses with their titles and a few lines of each. Three kinds of service: a server that answers as SearXNG does, at
// the administrator's address, and Brave Search and DeepSeek Search, with a key. Nothing here reads the pages found (the
// server does, see ai-web.ts), and the key goes to the service only: it is taken out of the errors, which administrators
// and the log see.

/** Where Brave Search is asked. Its key goes to no other address. */
export const BRAVE_URL = "https://api.search.brave.com/res/v1/web/search";
/** The version of Brave's web search the requests are written for. */
const BRAVE_VERSION = "2023-10-11";
/** Languages Brave is asked for results in: those of the app. In any other, it is asked in its own default. */
const BRAVE_LANGUAGES = new Set(["en", "fr", "de", "es", "it", "tr", "ar"]);
/** Where DeepSeek is asked. The key goes to no other address. */
export const DEEPSEEK_URL = "https://api.deepseek.com/v1/tools/search";

/** The time a service has for its whole answer (ms): SearXNG waits for several engines itself. */
export const SEARCH_MS = 15_000;
/** Longest answer read, in bytes: a longer one isn't used. */
export const SEARCH_BYTES = 2 * 1024 * 1024;
/** Most results asked for: what Brave gives at once. */
const MOST_RESULTS = 20;
/** Longest search, in characters. The server cuts it at a word before (ai-web.ts, searchQuery). */
const MAX_QUERY = 120;
/** As the pages found are read with (ai-web.ts). SearXNG takes a request without a name for an unwanted robot. */
const USER_AGENT = "Whispmind";

const LOCAL = "the search service is on the local network, which its settings don't allow";

/**
 * Why a search didn't work, in the kinds the server knows (ai-types.ts, AI_ERROR_KINDS). The words are for the log and
 * for administrators, who read `code` in their language (ai.admin.searchError.<code> in the app's texts), with `detail`:
 * a status, or words of the service or of the system.
 */
const failure = (kind, message, code, { detail, retryAfterMs = 0 } = {}) =>
  Object.assign(new Error(message), { kind, reason: detail ? { code, detail } : { code } }, retryAfterMs > 0 ? { retryAfterMs } : {});

/**
 * The search service of the settings: { service, host, problem, error, reason, search }, or null when there is none.
 * `problem` says why it can't be used as it is set up (null when it can), `error` why the last search didn't work (null
 * when it did), and `reason` is the same as { code, detail }: all are for administrators. `net` is the plugin API's:
 * { request, isPrivateAddress }. `model` is the assistant's own service, { base, apiKey }: DeepSeek takes the same key
 * for its models and its search, so the model's serves both when the model is there.
 */
export function createSearch(settings, net, model = null) {
  const id = settings.webService;
  if (id !== "searx" && id !== "brave" && id !== "deepseek") return null;
  const own = typeof settings.webKey === "string" ? settings.webKey.trim() : "";
  const key = own || (id === "deepseek" && atDeepSeek(model?.base) ? model.apiKey : "");
  const service =
    id === "brave" ? brave(key) : id === "deepseek" ? deepseek(key) : searx(settings.webAddress, key, settings.webAllowPrivate === true, net);
  /** What may be said of an error: a service could repeat the key it was sent. */
  const said = (message) => (key ? message.split(key).join("…") : message).slice(0, 300);
  let error = null;
  let reason = null;

  /**
   * Searches the web: { results: [{ url, title, snippet }] }, at most `max`, in the order of the service. `language`
   * ("de") is the one the person reads. Throws an error with a `kind` when the service can't be asked or refuses.
   */
  async function search({ query, max, language, signal }) {
    if (service.problem) throw failure("refused", service.problem.message, service.problem.code);
    const line = String(query ?? "").replace(/\s+/g, " ");
    const words = service.words(line).slice(0, MAX_QUERY).trim();
    const most = Math.min(MOST_RESULTS, Math.max(1, Math.floor(Number(max)) || 1));
    if (!words) return { results: [] };
    try {
      const { url, ...sent } = service.request(words, { most, language: /^[a-z]{2}/i.exec(language ?? "")?.[0].toLowerCase() ?? null });
      const json = await answer(net, url, { ...sent, allowPrivate: service.allowPrivate, signal }, service.refusal);
      const results = service.results(json).filter((r) => typeof r.url === "string" && /^https?:\/\//i.test(r.url));
      error = null;
      reason = null;
      return { results: results.slice(0, most).map((r) => ({ url: r.url, title: plain(r.title), snippet: plain(r.snippet) })) };
    } catch (e) {
      if (signal?.aborted) throw signal.reason;
      error = said(e instanceof Error ? e.message : String(e));
      const { code = "failed", detail } = e?.reason ?? {};
      const failed = failure(e?.kind ?? "down", error, code, { detail: detail && said(detail), retryAfterMs: e?.retryAfterMs });
      reason = failed.reason;
      throw failed;
    }
  }

  return {
    service: id,
    host: service.host,
    problem: service.problem?.message ?? null,
    get error() {
      return error;
    },
    get reason() {
      return service.problem ? { code: service.problem.code } : reason;
    },
    search,
  };
}

/**
 * The JSON answer of a service. A redirection isn't followed: the key and the words go to the address the
 * administrator gave, and nowhere else. `refusal(status, body, headers)` gives the error of an answer that isn't one.
 */
async function answer(net, url, { headers, allowPrivate, signal, method, body }, refusal) {
  let res;
  try {
    res = await net.request(url, {
      ...(method ? { method, body } : {}),
      headers: { "user-agent": USER_AGENT, ...headers },
      allowPrivate,
      signal,
      timeoutMs: SEARCH_MS,
      maxBytes: SEARCH_BYTES,
    });
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (why === "timeout") throw failure("timeout", "the search service took too long to answer", "timeout");
    if (why === "local network address refused") throw failure("refused", LOCAL, "private_address");
    throw failure("down", `the search service can't be reached (${why})`, "unreachable", { detail: why });
  }
  const raw = res.body.toString("utf8");
  if (!res.ok) throw refusal(res.status, raw, res.headers);
  if (res.interrupted) throw failure("down", "the search service stopped in the middle of its answer", "bad_answer");
  if (res.body.length >= SEARCH_BYTES) throw failure("refused", "the answer of the search service is too long", "bad_answer");
  const json = parsed(raw);
  if (!json) throw failure("refused", "the search service didn't answer in JSON", "bad_answer");
  return json;
}

/** The JSON object of an answer, or null. */
function parsed(raw) {
  try {
    const json = JSON.parse(raw);
    return json && typeof json === "object" && !Array.isArray(json) ? json : null;
  } catch {
    return null;
  }
}

/** The refusals the services say the same way. */
function commonRefusal(status) {
  const detail = `HTTP ${status}`;
  if (status >= 500) return failure("down", `the search service is unavailable (${detail})`, "unavailable", { detail });
  if (status >= 300 && status < 400) return failure("refused", `the search service sends requests on to another address (${detail}): give that one`, "redirected", { detail });
  return failure("refused", `the search service refused the search (${detail})`, "refused", { detail });
}

/** A number of seconds, in ms; 0 when it isn't one. */
const seconds = (value) => (/^\s*\d+(?:\.\d+)?\s*$/.test(String(value ?? "")) ? Math.round(Number(value) * 1000) : 0);

// ---------------------------------------------------------------------------------------------------------------------
// SearXNG (https://docs.searxng.org/dev/search_api.html), and servers that answer as it does

/**
 * The administrator's address: the server's own ("https://search.example.org") or its search page ("…/search"), with
 * the parameters it may have ("?engines=wikipedia"). A server that asks for a key gets it as a bearer token.
 */
function searx(address, key, allowPrivate, net) {
  const { url, problem } = searxAddress(address, allowPrivate, net);
  return {
    host: url?.host ?? "",
    problem,
    allowPrivate,
    // SearXNG reads words that start with these signs as commands: another engine or language, another site to go to.
    words: (query) => query.replace(/(^|\s)[!:<?]+/g, "$1"),
    request: (words, { language }) => {
      const to = new URL(url);
      to.searchParams.set("q", words);
      to.searchParams.set("format", "json");
      return {
        url: to,
        headers: {
          accept: "application/json",
          // The language of the results, unless the server has a default of its own (or the address names one).
          ...(language ? { "accept-language": language } : {}),
          ...(key ? { authorization: `Bearer ${key}` } : {}),
        },
      };
    },
    refusal: (status, _raw, headers) => {
      if (status === 401) return failure("key", "the search service asks for a key, or refused the one it was given (HTTP 401)", "key");
      if (status === 403) return failure("refused", 'the search service refused the search (HTTP 403): its settings.yml must list "json" under search.formats', "json_off");
      if (status === 429) {
        // SearXNG's own limiter also refuses this way every program it wasn't told to let through.
        const message =
          "the search service takes no more searches for the moment (HTTP 429): if this stays, its limiter.toml must let this server through (pass_ip)";
        return failure("rate_limited", message, "limiter", { retryAfterMs: seconds(headers["retry-after"]) });
      }
      return commonRefusal(status);
    },
    results: (json) => {
      if (!Array.isArray(json.results)) throw failure("refused", "the answer of the search service has no results in it", "bad_answer");
      const found = json.results.map((r) => ({ url: r?.url, title: r?.title, snippet: r?.content }));
      // Nothing found because no engine answered isn't nothing found.
      const silent = Array.isArray(json.unresponsive_engines) ? json.unresponsive_engines : [];
      if (!found.length && silent.length) {
        const names = silent.map((engine) => (Array.isArray(engine) ? engine.join(": ") : String(engine))).join(", ");
        throw failure("down", `the engines of the search service didn't answer (${names})`, "engines", { detail: names });
      }
      return found;
    },
  };
}

function searxAddress(address, allowPrivate, net) {
  const text = typeof address === "string" ? address.trim() : "";
  const refused = (code, message) => ({ url: null, problem: { code, message } });
  if (!text) return refused("no_address", "the search service has no address");
  let url;
  try {
    url = new URL(text);
  } catch {
    return refused("bad_address", "the address of the search service can't be read");
  }
  if (!/^https?:$/.test(url.protocol)) return refused("bad_address", "the address of the search service must start with https:// or http://");
  // It would be shown to administrators as it is: a key has its own setting, stored encrypted.
  if (url.username || url.password) return refused("password_address", "the address of the search service holds a password");
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/(?:\/search)?$/, "/search");
  // A name is checked when the connection is made; an address as it stands needs no search to be refused.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const literal = /^[\d.]+$/.test(host) || host.includes(":");
  return { url, problem: literal && !allowPrivate && net.isPrivateAddress(host) ? { code: "private_address", message: LOCAL } : null };
}

// ---------------------------------------------------------------------------------------------------------------------
// Brave Search (https://api-dashboard.search.brave.com/documentation)

/** What Brave's error codes mean, when the status alone doesn't tell: the kind, the words and the code of a failure. */
const BRAVE_ERRORS = {
  SUBSCRIPTION_TOKEN_INVALID: ["key", "the search service refused the key", "key"],
  SUBSCRIPTION_NOT_FOUND: ["key", "the key of the search service has no plan", "plan"],
  RESOURCE_NOT_ALLOWED: ["key", "the plan of the search service's key doesn't include web search", "plan"],
  OPTION_NOT_IN_PLAN: ["refused", "the plan of the search service's key doesn't include an option of the search", "plan"],
  QUOTA_LIMITED: ["quota_exhausted", "the month's searches of the search service are used up", "quota"],
  USAGE_LIMIT_EXCEEDED: ["quota_exhausted", "the search service's account has reached its usage limit", "quota"],
  CREDIT_EXHAUSTED: ["quota_exhausted", "the search service's account has no credit left", "quota"],
};

function brave(key) {
  return {
    host: new URL(BRAVE_URL).host,
    problem: key ? null : { code: "no_key", message: "the search service has no key" },
    allowPrivate: false,
    words: (query) => query,
    request: (words, { most, language }) => {
      const url = new URL(BRAVE_URL);
      const params = {
        q: words,
        count: String(most),
        // Without these two, Brave searches for someone in the United States who reads English.
        country: "ALL",
        ...(BRAVE_LANGUAGES.has(language) ? { search_lang: language } : {}),
        result_filter: "web",
        text_decorations: "false",
      };
      for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
      return { url, headers: { accept: "application/json", "api-version": BRAVE_VERSION, "x-subscription-token": key } };
    },
    refusal: (status, raw, headers) => {
      const known = parsed(raw)?.error?.code;
      if (typeof known === "string" && Object.hasOwn(BRAVE_ERRORS, known)) {
        const [kind, message, code] = BRAVE_ERRORS[known];
        return failure(kind, `${message} (${known})`, code);
      }
      if (status === 401 || status === 403) return failure("key", `the search service refused the key (HTTP ${status})`, "key");
      if (status === 402) return failure("quota_exhausted", "the search service's account has no credit left (HTTP 402)", "quota");
      if (status === 429) {
        // Brave counts by the second, and tells the seconds left of each of its limits, that one first.
        const wait = seconds(String(headers["x-ratelimit-reset"] ?? "").split(",")[0]);
        return failure("rate_limited", "the search service takes no more searches for the moment (HTTP 429)", "rate_limited", { retryAfterMs: wait || 1000 });
      }
      return commonRefusal(status);
    },
    // Nothing found: no `web` in the answer. Plans with more excerpts of a page give them beside its description.
    results: (json) =>
      (Array.isArray(json.web?.results) ? json.web.results : []).map((r) => ({
        url: r?.url,
        title: r?.title,
        snippet: [r?.description, ...(Array.isArray(r?.extra_snippets) ? r.extra_snippets : [])].filter((s) => typeof s === "string").join("\n"),
      })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// DeepSeek Search (https://api-docs.deepseek.com/guides/search)

/** Whether an address is DeepSeek's own, over https: where a key given for the model may go for a search too. */
function atDeepSeek(base) {
  try {
    return new URL(base).origin === new URL(DEEPSEEK_URL).origin;
  } catch {
    return false;
  }
}

function deepseek(key) {
  return {
    host: new URL(DEEPSEEK_URL).host,
    problem: key ? null : { code: "no_key", message: "the search service has no key" },
    allowPrivate: false,
    words: (query) => query,
    // The language isn't told: DeepSeek only knows it as a filter (lang:de), which would hide every other page.
    request: (words, { most }) => ({
      url: new URL(DEEPSEEK_URL),
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ query: words, count: most }),
    }),
    refusal: (status, _raw, headers) => {
      if (status === 401) return failure("key", "the search service refused the key (HTTP 401)", "key");
      if (status === 402) return failure("quota_exhausted", "the search service's account has no credit left (HTTP 402)", "quota");
      if (status === 408) return failure("timeout", "the search service took too long to answer (HTTP 408)", "timeout");
      if (status === 429) {
        const wait = seconds(headers["retry-after"]);
        return failure("rate_limited", "the search service takes no more searches for the moment (HTTP 429)", "rate_limited", { retryAfterMs: wait || 1000 });
      }
      return commonRefusal(status);
    },
    // `summary` is written for a model to read, `snippet` (shorter) for a list of results.
    results: (json) => {
      if (!Array.isArray(json.results)) throw failure("refused", "the answer of the search service has no results in it", "bad_answer");
      return json.results.map((r) => ({ url: r?.url, title: r?.title, snippet: r?.summary || r?.snippet }));
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** A title or an excerpt as plain text: without the marks around the words found, its HTML entities read. */
function plain(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/<\/?(?:strong|b|em|i|mark|span|br)(?:\s[^<>]*)?\/?>/gi, "")
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi, (all, dec, hex, name) => {
      if (name) return ENTITIES[name.toLowerCase()];
      const code = dec ? Number(dec) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : all;
    })
    .trim();
}
