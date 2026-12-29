import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, apiIfChanged, fromOfflineCopy, getConnectivityGeneration, isOfflineError } from "../src/lib/api";
import { LOCALES, readTypedNumber, setLocaleResolver, type Locale, type PageSummary } from "@whispmind/shared";
import { formatNumber, numberInputText, parseNumberInput, readsAsGrouped } from "../src/database/format";
import { blockHostLocation, buildTree, pageTitle } from "../src/lib/tree";

// Error messages show in the app's dialogs, which draw in a page these tests don't have.
vi.mock("../src/lib/confirm", () => ({ showAlert: vi.fn() }));

const page = (id: string, parentId: string | null, position: number) => ({ id, parentId, position, title: id }) as PageSummary;

describe("the page tree", () => {
  it("nests pages under their parent, in order", () => {
    const tree = buildTree([page("b", null, 2), page("a", null, 1), page("a2", "a", 2), page("a1", "a", 1), page("a1x", "a1", 1)]);
    expect(tree.map((n) => n.page.id)).toEqual(["a", "b"]);
    expect(tree[0]!.children.map((n) => n.page.id)).toEqual(["a1", "a2"]);
    expect(tree[0]!.children[0]!.children.map((n) => n.page.id)).toEqual(["a1x"]);
  });

  it("shows a page whose parent can't be seen at the top", () => {
    expect(buildTree([page("shared", "hidden", 1)]).map((n) => n.page.id)).toEqual(["shared"]);
  });

  it("names a page without a title", () => {
    expect(pageTitle("  Factures ")).toBe("Factures");
    expect(pageTitle("   ")).not.toBe("");
  });

  it("opens a link to a synced block's hidden page in the page it lives in, on what the link asks for", () => {
    // A comment thread, a highlight in a PDF, a block: what older links and notifications point at.
    expect(blockHostLocation("host", { search: "?comment=t1", hash: "" })).toEqual({ pathname: "/page/host", search: "?comment=t1", hash: "" });
    expect(blockHostLocation("host", { search: "?pdf=f1&hl=h1", hash: "#b2" })).toEqual({ pathname: "/page/host", search: "?pdf=f1&hl=h1", hash: "#b2" });
  });
});

describe("numbers typed in a cell", () => {
  it("are read with a comma or a point, spaces and units", () => {
    expect(parseNumberInput("1 234,5")).toBe(1234.5);
    expect(parseNumberInput("12.5 €")).toBe(12.5);
    expect(parseNumberInput("20 %")).toBe(20);
    expect(parseNumberInput("1 234")).toBe(1234);
  });

  it("are empty or refused otherwise", () => {
    expect(parseNumberInput("  ")).toBeNull();
    expect(parseNumberInput("douze")).toBeNaN();
  });

  afterEach(() => setLocaleResolver(() => "en"));

  /** What is typed, and what it is in German, Spanish, Italian and Turkish, in French, and in English and Arabic. */
  const TYPED: [text: string, de: number, fr: number, en: number][] = [
    ["1.234", 1234, 1.234, 1.234],
    ["1,234", 1.234, 1.234, 1234],
    ["-1.234", -1234, -1.234, -1.234],
    ["1.234 €", 1234, 1.234, 1.234],
    ...["1.234,5", "1,234.5", "1'234.5", "1’234,5", "1234.5", "1234,5", "1 234,5", "1\u202f234,5", "1.234,5 €"].map((text): [string, number, number, number] => [text, 1234.5, 1234.5, 1234.5]),
    ["-1.234,56", -1234.56, -1234.56, -1234.56],
    ["\u22121.234,56", -1234.56, -1234.56, -1234.56],
    ["12.34", 12.34, 12.34, 12.34],
    ["0.5", 0.5, 0.5, 0.5],
    [".5", 0.5, 0.5, 0.5],
    ["0.125", 0.125, 0.125, 0.125],
    ["0,125", 0.125, 0.125, 0.125],
    ["1234.567", 1234.567, 1234.567, 1234.567],
    ["1.234.567", 1234567, 1234567, 1234567],
    ["1,234,567", 1234567, 1234567, 1234567],
    ["1.234.567,89", 1234567.89, 1234567.89, 1234567.89],
    ["1'234'567", 1234567, 1234567, 1234567],
    ["1e3", 1000, 1000, 1000],
    ["5,", 5, 5, 5],
    ["¥1,234.5", 1234.5, 1234.5, 1234.5],
    ...["1.2.3", "12,34,56", "12.34,5", "1.234,5,6", "1.234.", "1.234.5", "0.123.456", "0.123,5", "1'23", "1'2345"].map((text): [string, number, number, number] => [text, NaN, NaN, NaN]),
  ];
  it.each(LOCALES)("are read as the person's language writes them (%s)", (locale) => {
    setLocaleResolver(() => locale);
    for (const [text, de, fr, en] of TYPED) expect(parseNumberInput(text), text).toBe({ de, es: de, it: de, tr: de, fr, en, ar: en }[locale]);
  });

  it("are read in the digits and marks of an Arabic keyboard, and with the signs that keep them on their side", () => {
    setLocaleResolver(() => "ar");
    for (const text of ["١٢٣٤٫٥", "١٬٢٣٤٫٥", "۱۲۳۴٫۵", "1,234.5"]) expect(parseNumberInput(text), text).toBe(1234.5);
    expect(parseNumberInput("٢٠٪")).toBe(20);
    expect(parseNumberInput(new Intl.NumberFormat("ar-u-ca-gregory-nu-latn").format(-1234.5))).toBe(-1234.5);
  });

  it("say when their only mark was read as grouping", () => {
    const grouped = (locale: Locale) => {
      setLocaleResolver(() => locale);
      return ["1.234", "1,234", "-12.345", "1.234,5", "1.234.567", "1.2345", "12.34", "0.125", "1234", "", "abc", "1.2.3"].filter(readsAsGrouped);
    };
    for (const locale of ["de", "es", "it", "tr"] as const) expect(grouped(locale), locale).toEqual(["1.234", "-12.345"]);
    for (const locale of ["en", "ar"] as const) expect(grouped(locale), locale).toEqual(["1,234"]);
    expect(grouped("fr")).toEqual([]);
  });

  it.each(LOCALES)("are the same number when the text a field opens with is read again (%s)", (locale) => {
    setLocaleResolver(() => locale);
    expect(numberInputText(1234.5)).toBe(locale === "en" || locale === "ar" ? "1234.5" : "1234,5");
    expect(numberInputText(1234567)).toBe("1234567");
    const values = [0, 0.1, 0.125, 1.234, 12.345, 123.456, 1234.567, 1e-7, 1.234e-7, 5e-324, 1e21, 1.234e21, 1.7976931348623157e308, Number.MAX_SAFE_INTEGER];
    // Every number of thousandths there is up to 5, and some of each size.
    for (let i = 1; i <= 5000; i++) values.push(i / 1000, i * 1000, i ** 3 / 1000, 1 / i);
    const all = values.flatMap((n) => (n ? [n, -n] : [n]));
    expect(all.filter((n) => parseNumberInput(numberInputText(n)) !== n || readsAsGrouped(numberInputText(n)))).toEqual([]);
  });

  it.each(LOCALES)("are read as the app itself writes them (%s)", (locale) => {
    setLocaleResolver(() => locale);
    for (const type of ["number", "currency", "percent"] as const)
      for (const value of [5, 1234, 12345, 1234567, 1234.5, -1234, -0.25]) expect(parseNumberInput(formatNumber(value, { type, config: {} } as never)), `${type} ${value}`).toBe(value);
  });

  it("are read without a language where it is not known: either mark can group", () => {
    expect([readTypedNumber("1.234", "."), readTypedNumber("1.234", ","), readTypedNumber("1.234", null)]).toEqual([1234, 1.234, 1.234]);
    expect([readTypedNumber("1,234", "."), readTypedNumber("1,234", ","), readTypedNumber("1,234", null)]).toEqual([1.234, 1234, 1.234]);
    expect(readTypedNumber(" ", ".")).toBeNull();
  });
});

describe("native conditional response provenance", () => {
  it("distinguishes a cached offline response from a real response or conditional confirmation", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ value: 7 }), { headers: { "content-type": "application/json", "etag": "cached", "x-whispmind-offline": "1" } }))
      // An older service worker still marks its copy with the header's name from before the rename.
      .mockResolvedValueOnce(new Response(JSON.stringify({ value: 6 }), { headers: { "content-type": "application/json", "etag": "old", "x-nootion-offline": "1" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ value: 8 }), { headers: { "content-type": "application/json", "etag": "live" } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    vi.stubGlobal("fetch", fetch);
    try {
      expect(await apiIfChanged("/databases/example", null)).toEqual({ data: { value: 7 }, etag: "cached", fromOffline: true, nativeGeneration: null });
      expect(await apiIfChanged("/databases/example", null)).toEqual({ data: { value: 6 }, etag: "old", fromOffline: true, nativeGeneration: null });
      expect(await apiIfChanged("/databases/example", null)).toEqual({ data: { value: 8 }, etag: "live", fromOffline: false, nativeGeneration: getConnectivityGeneration() });
      expect(await apiIfChanged("/databases/example", "live")).toEqual({ data: null, etag: "live", fromOffline: false, nativeGeneration: getConnectivityGeneration() });
    } finally { vi.unstubAllGlobals(); }
  });

  it("shows a 502 the server wrote itself (a mail server refused) as that error, and a proxy's 502 as offline", async () => {
    const json = { "content-type": "application/json" };
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "mail_failed", message: "Couldn't send the e-mail: Invalid login" }), { status: 502, headers: json }))
      .mockResolvedValueOnce(new Response("<html>Bad Gateway</html>", { status: 502, headers: { "content-type": "text/html" } }))
      // The server's framework while it shuts down, and a proxy answering in the same format: offline.
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Service Unavailable", message: "Service Unavailable", statusCode: 503 }), { status: 503, headers: json }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Bad Gateway", message: "upstream", statusCode: 502 }), { status: 502, headers: json }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { headers: json }));
    vi.stubGlobal("fetch", fetch);
    try {
      const before = getConnectivityGeneration();
      const refused = await api("/admin/mail/test", { method: "POST", body: {} }).catch((e: unknown) => e);
      expect(refused).toBeInstanceOf(ApiError);
      expect(refused).toMatchObject({ status: 502, code: "mail_failed", message: "Couldn't send the e-mail: Invalid login" });
      expect(isOfflineError(refused)).toBe(false);
      expect(getConnectivityGeneration()).toBe(before);
      const proxy = await api("/admin/mail/test", { method: "POST", body: {} }).catch((e: unknown) => e);
      expect(isOfflineError(proxy)).toBe(true);
      expect(getConnectivityGeneration()).toBe(before + 1);
      expect(isOfflineError(await api("/pages/x", { method: "PATCH", body: {} }).catch((e: unknown) => e))).toBe(true);
      expect(isOfflineError(await api("/pages/x", { method: "PATCH", body: {} }).catch((e: unknown) => e))).toBe(true);
      // Reachable again for the tests after this one.
      expect(await api("/health")).toEqual({ ok: true });
    } finally { vi.unstubAllGlobals(); }
  });

  it("says when an answer is the offline copy, and takes one that breaks off on its way for none", async () => {
    const json = { "content-type": "application/json" };
    const brokenOff = new ReadableStream({ start: (stream) => (stream.enqueue(new TextEncoder().encode('{"auto')), stream.error(new TypeError("network error"))) });
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('{"value":6}', { headers: { ...json, "x-whispmind-offline": "1" } }))
      .mockResolvedValueOnce(new Response('{"value":7}', { headers: json }))
      .mockResolvedValueOnce(new Response(brokenOff, { headers: json }))
      .mockResolvedValueOnce(new Response("{auto", { headers: json }));
    vi.stubGlobal("fetch", fetch);
    try {
      const onCopy = vi.fn();
      expect(await api("/x", { onCopy })).toEqual({ value: 6 });
      expect(onCopy).toHaveBeenCalledTimes(1);
      expect(await api("/x", { onCopy })).toEqual({ value: 7 });
      expect(onCopy).toHaveBeenCalledTimes(1);
      expect(isOfflineError(await api("/x", { method: "POST", body: {} }).catch((e: unknown) => e))).toBe(true);
      // This one came whole: trying again would only bring the same.
      expect(await api("/x").catch((e: unknown) => e)).toBeInstanceOf(SyntaxError);
    } finally { vi.unstubAllGlobals(); }
  });

  it("doesn't take the server for away because a request was cancelled", async () => {
    const fetch = vi.fn((_url: string, { signal }: { signal: AbortSignal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason))));
    vi.stubGlobal("fetch", fetch);
    try {
      const before = getConnectivityGeneration();
      const request = new AbortController();
      const answer = api("/x", { signal: request.signal }).catch((e: unknown) => e);
      request.abort();
      expect(isOfflineError(await answer)).toBe(true);
      expect(getConnectivityGeneration()).toBe(before);
    } finally { vi.unstubAllGlobals(); }
  });

  it("recognises the offline copy's mark under its current name and its name before the rename", () => {
    expect(fromOfflineCopy(new Headers({ "x-whispmind-offline": "1" }))).toBe(true);
    expect(fromOfflineCopy(new Headers({ "x-nootion-offline": "1" }))).toBe(true);
    expect(fromOfflineCopy(new Headers({ etag: "live" }))).toBe(false);
  });
});

describe("database refresh after a change", () => {
  it("keeps asking with the server's version once React Query has merged a changed answer", async () => {
    const { replaceEqualDeep } = await import("@tanstack/react-query");
    const { readDatabaseSnapshot } = await import("../src/database/hooks");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const response = (rows: string[], etag: string) => new Response(JSON.stringify({ database: { id: "a", rows } }), {
      headers: { "content-type": "application/json", etag },
    });
    try {
      fetch.mockResolvedValueOnce(response(["one"], "v1"));
      let current = await readDatabaseSnapshot("/databases/a", undefined);
      // The answer changes: the cache keeps a merged copy, not the object that was read.
      fetch.mockResolvedValueOnce(response(["one", "two"], "v2"));
      const read = await readDatabaseSnapshot("/databases/a", current);
      expect(fetch.mock.lastCall?.[1].headers["if-none-match"]).toBe("v1");
      current = replaceEqualDeep(current, read);
      expect(current).not.toBe(read);
      fetch.mockResolvedValueOnce(new Response(null, { status: 304 }));
      const again = await readDatabaseSnapshot("/databases/a", current);
      expect(fetch.mock.lastCall?.[1].headers["if-none-match"]).toBe("v2");
      expect(again).toBe(current);
      // A copy changed here is always asked for in full.
      fetch.mockResolvedValueOnce(response(["one", "two"], "v3"));
      await readDatabaseSnapshot("/databases/a", { ...current, nativeSnapshotGeneration: null } as typeof current);
      expect(fetch.mock.lastCall?.[1].headers["if-none-match"]).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("calculated snapshot reconnect lifecycle", () => {
  it("requires each database to be natively revalidated after observed disconnects", async () => {
    // Import with browser events installed before the transport is initialized.
    // The test uses the same native query reader and eligibility predicate as the widgets.
    vi.resetModules();
    const browser = new EventTarget();
    const network = { onLine: true };
    vi.stubGlobal("window", browser);
    vi.stubGlobal("navigator", network);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const response = (id: string, etag: string, offline = false) => new Response(JSON.stringify({ database: { id } }), {
      headers: { "content-type": "application/json", etag, ...(offline ? { "x-whispmind-offline": "1" } : {}) },
    });
    try {
      const { api, isOnline, getConnectivityGeneration } = await import("../src/lib/api");
      const { readDatabaseSnapshot, isNativeDatabaseSnapshot } = await import("../src/database/hooks");
      fetch.mockResolvedValueOnce(response("a", "a1")).mockResolvedValueOnce(response("b", "b1"));
      let a = await readDatabaseSnapshot("/databases/a", undefined);
      let b = await readDatabaseSnapshot("/databases/b", undefined);
      const eligible = (snapshot: typeof a) => isOnline() && isNativeDatabaseSnapshot(snapshot, getConnectivityGeneration());
      expect(eligible(a)).toBe(true);
      expect(eligible(b)).toBe(true);

      // A cached response for B observes a server disconnect; unrelated recovery must not certify A.
      fetch.mockResolvedValueOnce(response("b", "cached-b", true));
      b = await readDatabaseSnapshot("/databases/b", b);
      expect(isOnline()).toBe(false);
      expect(eligible(a)).toBe(false);
      expect(eligible(b)).toBe(false);
      fetch.mockResolvedValueOnce(new Response("{}", { headers: { "content-type": "application/json" } }));
      await api("/health");
      expect(isOnline()).toBe(true);
      expect(eligible(a)).toBe(false);
      expect(eligible(b)).toBe(false);

      // A real native conditional confirmation can renew A alone.
      fetch.mockResolvedValueOnce(new Response(null, { status: 304 }));
      a = await readDatabaseSnapshot("/databases/a", a);
      expect(fetch.mock.lastCall?.[1].headers["if-none-match"]).toBe("a1");
      expect(eligible(a)).toBe(true);
      expect(eligible(b)).toBe(false);
      // An offline snapshot cannot supply an ETag; B needs a full native response.
      fetch.mockResolvedValueOnce(response("b", "b2"));
      b = await readDatabaseSnapshot("/databases/b", b);
      expect(fetch.mock.lastCall?.[1].headers["if-none-match"]).toBeUndefined();
      expect(eligible(b)).toBe(true);

      // Observe a browser-only offline/online pair, with no request or render in between.
      network.onLine = false;
      browser.dispatchEvent(new Event("offline"));
      network.onLine = true;
      browser.dispatchEvent(new Event("online"));
      expect(isOnline()).toBe(true);
      expect(eligible(a)).toBe(false);
      expect(eligible(b)).toBe(false);

      // Even a native response from a request started before a later disconnect
      // cannot confirm the generation that followed it.
      let finish!: (value: Response) => void;
      fetch.mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
      const inFlight = readDatabaseSnapshot("/databases/a", a);
      network.onLine = false;
      browser.dispatchEvent(new Event("offline"));
      network.onLine = true;
      browser.dispatchEvent(new Event("online"));
      finish(new Response(null, { status: 304 }));
      a = await inFlight;
      expect(eligible(a)).toBe(false);
      fetch.mockResolvedValueOnce(response("a", "a2"));
      a = await readDatabaseSnapshot("/databases/a", a);
      expect(fetch.mock.lastCall?.[1].headers["if-none-match"]).toBeUndefined();
      expect(eligible(a)).toBe(true);
      expect(eligible(b)).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
});
