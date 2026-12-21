import { describe, expect, it } from "vitest";
import { escapeStep, initialSize, restingSize, saveSize, savedSize, toggleFull, toggleWide } from "../src/plugins/panelSize";
import { anchoredPage, availablePanels, currentHostPage, hostPageById, hostPages, panelContext, publishHostPage, type HostPage } from "../src/plugins/panelHost";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe("panel sizes", () => {
  it("opens at the remembered size, compact when there is none or it is not one", () => {
    expect(initialSize(undefined)).toEqual({ size: "compact", back: "compact" });
    expect(initialSize("wide")).toEqual({ size: "wide", back: "wide" });
    // Full is never a starting size.
    expect(initialSize("full")).toEqual({ size: "compact", back: "compact" });
    expect(initialSize({ size: "wide" })).toEqual({ size: "compact", back: "compact" });
  });

  it("the wide button toggles compact and wide, and leaves full for wide", () => {
    let s = initialSize(undefined);
    s = toggleWide(s);
    expect(s.size).toBe("wide");
    s = toggleWide(s);
    expect(s.size).toBe("compact");
    s = toggleWide(toggleFull(s));
    expect(s).toEqual({ size: "wide", back: "wide" });
  });

  it("the full-size button goes full from either size and back to it", () => {
    for (const start of ["compact", "wide"] as const) {
      const s = initialSize(start);
      const full = toggleFull(s);
      expect(full).toEqual({ size: "full", back: start });
      expect(toggleFull(full)).toEqual(s);
    }
  });

  it("Escape steps full, then the size before it, then closed", () => {
    let s = toggleFull(toggleWide(initialSize(undefined)));
    expect(s.size).toBe("full");
    const first = escapeStep(s);
    expect(first).toEqual({ state: { size: "wide", back: "wide" }, close: false });
    const second = escapeStep(first.state);
    expect(second.close).toBe(true);
    s = toggleFull(initialSize(undefined));
    expect(escapeStep(escapeStep(s).state).close).toBe(true);
    expect(escapeStep(s).state.size).toBe("compact");
  });

  it("remembers compact or wide, never full, per panel", () => {
    const storage = memory();
    expect(savedSize("assistant", storage)).toBeUndefined();
    saveSize("assistant", restingSize(toggleFull(toggleWide(initialSize(undefined)))), storage);
    saveSize("other", "compact", storage);
    expect(savedSize("assistant", storage)).toBe("wide");
    expect(savedSize("other", storage)).toBe("compact");
    expect(savedSize("none", storage)).toBeUndefined();
  });

  it("copes with a store that is broken, full or missing", () => {
    const broken = { getItem: () => "{not json", setItem: () => {} };
    expect(savedSize("a", broken)).toBeUndefined();
    expect(() => saveSize("a", "wide", broken)).not.toThrow();
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => saveSize("a", "wide", full)).not.toThrow();
    expect(savedSize("a", null)).toBeUndefined();
    expect(() => saveSize("a", "wide", null)).not.toThrow();
    // Values of another shape are ignored and not copied on.
    const odd = memory();
    odd.setItem("whispmind.panelSizes", JSON.stringify({ a: "huge", b: 3, c: "wide" }));
    expect(savedSize("a", odd)).toBeUndefined();
    saveSize("d", "compact", odd);
    expect(JSON.parse(odd.getItem("whispmind.panelSizes")!)).toEqual({ c: "wide", d: "compact" });
  });
});

const page = (over: Partial<HostPage> = {}): HostPage => ({
  pageId: "p1",
  title: "A page",
  canEdit: true,
  text: () => "body",
  insert: () => {},
  typing: false,
  ...over,
});

describe("which panels a screen shows", () => {
  const list = [
    { id: "chat", panel: { scope: "app" as const } },
    { id: "notes", panel: {} },
    { id: "pages", panel: { scope: "page" as const } },
  ];

  it("shows every panel beside a page with text, as before", () => {
    expect(availablePanels(list, page()).map((p) => p.id)).toEqual(["chat", "notes", "pages"]);
  });

  it("shows only the panels of the app on a database and on screens with no page", () => {
    expect(availablePanels(list, page({ text: null, insert: null })).map((p) => p.id)).toEqual(["chat"]);
    expect(availablePanels(list, null).map((p) => p.id)).toEqual(["chat"]);
  });

  it("gives a panel of pages the page's text and insert, and a panel of the app nulls where there are none", () => {
    const close = () => {};
    const ctx = panelContext(undefined, page(), close);
    expect(ctx).toMatchObject({ pageId: "p1", canEdit: true });
    expect(ctx.text!()).toBe("body");
    expect(typeof ctx.insert).toBe("function");

    const onDatabase = panelContext("app", page({ pageId: "db", text: null, insert: null }), close);
    expect(onDatabase).toMatchObject({ pageId: "db", text: null, insert: null });
    const nowhere = panelContext("app", null, close);
    expect(nowhere).toMatchObject({ pageId: null, text: null, insert: null, canEdit: false });
    expect(nowhere.title()).toBe("");
    expect(nowhere.close).toBe(close);
  });
});

describe("the page the panels belong to", () => {
  it("is the latest page published, and the one before it again when that goes", () => {
    expect(currentHostPage()).toBeNull();
    const main = publishHostPage(page({ pageId: "main", title: "Main" }));
    expect(currentHostPage()?.pageId).toBe("main");
    const row = publishHostPage(page({ pageId: "row", title: "Row" }));
    expect(currentHostPage()?.pageId).toBe("row");
    // The page below changes its title: the one on top stays.
    main.update(page({ pageId: "main", title: "Main, renamed" }));
    expect(currentHostPage()?.pageId).toBe("row");
    row.remove();
    expect(currentHostPage()).toMatchObject({ pageId: "main", title: "Main, renamed" });
    main.remove();
    main.remove();
    expect(currentHostPage()).toBeNull();
  });

  it("tells its listeners of a change, and not of an update that changes nothing", () => {
    const handle = publishHostPage(page());
    const a = currentHostPage();
    handle.update(page({ text: a!.text, insert: a!.insert }));
    expect(currentHostPage()).toBe(a);
    handle.update({ ...a!, title: "New" });
    expect(currentHostPage()).not.toBe(a);
    expect(currentHostPage()?.title).toBe("New");
    handle.remove();
  });

  it("reads the title as it is now", () => {
    const handle = publishHostPage(page({ title: "One" }));
    const ctx = panelContext(undefined, currentHostPage(), () => {});
    handle.update({ ...currentHostPage()!, title: "Two" });
    expect(ctx.title()).toBe("Two");
    handle.remove();
  });
});

describe("a row opened over a page", () => {
  it("keeps the page on the stack, so a panel beside it knows it is still there", () => {
    const main = publishHostPage(page({ pageId: "main", title: "Main" }));
    const row = publishHostPage(page({ pageId: "row", title: "Row" }));
    expect(hostPages().map((p) => p.pageId)).toEqual(["main", "row"]);
    // The panel was opened beside the page: the row on top does not take it away.
    expect(anchoredPage(hostPages(), "main")?.title).toBe("Main");
    expect(anchoredPage(hostPages(), "row")?.title).toBe("Row");
    // The row goes: a panel opened beside it has nothing left to belong to, the one beside the page still has.
    row.remove();
    expect(anchoredPage(hostPages(), "row")).toBeNull();
    expect(anchoredPage(hostPages(), "main")?.pageId).toBe("main");
    main.remove();
    expect(anchoredPage(hostPages(), "main")).toBeNull();
    expect(hostPages()).toEqual([]);
  });

  it("belongs to no page when it was opened with none, and the page that replaced it is not its page", () => {
    expect(anchoredPage([page({ pageId: "x" })], null)).toBeNull();
    const a = publishHostPage(page({ pageId: "a" }));
    a.remove();
    const b = publishHostPage(page({ pageId: "b" }));
    expect(anchoredPage(hostPages(), "a")).toBeNull();
    b.remove();
  });

  it("gives a panel the title of the page it is beside, not of the row on top", () => {
    const main = publishHostPage(page({ pageId: "main", title: "Main" }));
    const ctx = panelContext(undefined, currentHostPage(), () => {});
    const row = publishHostPage(page({ pageId: "row", title: "Row" }));
    expect(ctx.title()).toBe("Main");
    main.update(page({ pageId: "main", title: "Main, renamed" }));
    expect(ctx.title()).toBe("Main, renamed");
    expect(hostPageById("row")?.title).toBe("Row");
    row.remove();
    main.remove();
  });

  it("changes the list when a page below the top changes, so a screen reading it draws again", () => {
    const main = publishHostPage(page({ pageId: "main", title: "Main" }));
    const row = publishHostPage(page({ pageId: "row" }));
    const before = hostPages();
    main.update(page({ pageId: "main", title: "Other" }));
    expect(hostPages()).not.toBe(before);
    row.remove();
    main.remove();
  });
});
