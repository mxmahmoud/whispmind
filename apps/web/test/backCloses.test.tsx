import { act, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, type PageDetail } from "@whispmind/shared";

// The browser's Back with something open over the page: it goes, and the page stays. The app's own kind of router, on a
// history that is a stand-in, with the layers drawn where the app draws them: the picture beside the app, the search, the
// gallery and quick capture in its frame, and the page's history and a PDF in the page itself.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  const answers: Record<string, unknown> = {
    "/search/saved": { searches: [] },
    "/search/databases": { databases: [] },
    "/workspaces": { workspaces: [] },
    "/users": { users: [] },
    "/gallery": { enabled: true, templates: [] },
    "/pages/page1/history": { versions: [] },
  };
  return {
    ...real,
    api: async (path: string) => {
      if (!(path in answers)) throw new real.ApiError(404, "not_found", "Not found");
      return answers[path];
    },
  };
});
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
// Nothing of a PDF is read here: the reader of such files doesn't load without a browser.
vi.mock("../src/pdf/pdfjs", () => ({ openPdf: () => ({ doc: new Promise(() => {}), release: () => {} }) }));

import { HistoryDialog } from "../src/components/HistoryDialog";
import { QuickCaptureDialog } from "../src/components/QuickCapture";
import { SearchDialog } from "../src/components/SearchDialog";
import { openTemplateGallery, TemplateGalleryHost } from "../src/components/TemplateGallery";
import { openImageViewer } from "../src/editor/imageViewer";
import { watchHistory } from "../src/lib/leaving";
import { Popover } from "../src/database/Popover";
import { PdfViewer } from "../src/pdf/PdfViewer";
import { Overlay } from "../src/routines/Overlay";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled, turns } from "./settled";

const matches = FakeNode.prototype.matches;
Object.assign(FakeNode.prototype, {
  getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
  scrollIntoView() {},
  blur() {},
  // The picture's holder is taken off the page with it.
  remove(this: FakeNode) {
    this.parentNode?.removeChild(this);
  },
  matches(this: FakeNode, selector: string): boolean {
    return selector.split(/,\s*/).some((one) => matches.call(this, one.replace(/"/g, "'")));
  },
});

/** The browser's history, one step behind like the real one: going somewhere happens a moment later. */
class FakeHistory {
  /** The pages a to e, visited in this order, and the browser is at d. */
  entries: { state: any; href: string }[] = ["a", "b", "c", "d", "e"].map((name, idx) => ({ state: { usr: null, key: name, idx }, href: `http://app/page/${name}` }));
  index = 3;
  /** The steps asked of it, in order. */
  steps: number[] = [];
  get state() {
    return this.entries[this.index]!.state;
  }
  get href() {
    return this.entries[this.index]!.href;
  }
  pushState(state: unknown, _title: string, href = "") {
    this.entries.splice(this.index + 1, Infinity, { state, href: new URL(href, this.href).href });
    this.index++;
  }
  replaceState(state: unknown, _title: string, href = "") {
    this.entries[this.index] = { state, href: new URL(href, this.href).href };
  }
  go(delta: number) {
    this.steps.push(delta);
    setTimeout(() => {
      if (!this.entries[this.index + delta]) return;
      this.index += delta;
      // Browsers name the event being handled, also in the microtasks after a listener. By that React draws what Back
      // changed before the next step has arrived.
      const [event, at] = [new Event("popstate"), window];
      Object.assign(at, { event });
      at.dispatchEvent(event);
      queueMicrotask(() => Object.assign(at, { event: undefined }));
    });
  }
  back() {
    this.go(-1);
  }
}

let doc: FakeDocument;
let history: FakeHistory;
let client: QueryClient;
let root: { unmount: () => void } | null = null;
/** The person asked for less motion: what is closed goes at once. */
let still: boolean;
/** The window is as wide as a phone. */
let phone: boolean;

beforeEach(() => {
  doc = new FakeDocument();
  history = new FakeHistory();
  still = true;
  phone = false;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("Element", FakeNode);
  vi.stubGlobal("Node", { DOCUMENT_POSITION_PRECEDING: 2, DOCUMENT_POSITION_FOLLOWING: 4 });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("PopStateEvent", class extends Event {});
  vi.stubGlobal("navigator", { platform: "Linux" });
  const media = (query: string) => ({ matches: (query.includes("reduced-motion") && still) || (query.includes("max-width") && phone), addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal(
    "window",
    Object.defineProperties(Object.assign(new EventTarget(), { document: doc, history, matchMedia: media, getSelection: () => null, innerWidth: 1280, innerHeight: 800 }), {
      location: { get: () => new URL(history.href) },
    }),
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // As the app does as it starts, before there is a router.
  watchHistory();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  // A picture that is still open has a root of its own.
  const picture = one(PICTURE);
  if (picture) await does(() => press(picture.querySelectorAll("button").at(0)));
  await act(async () => root?.unmount());
  root = null;
  await settled();
  client.clear();
  vi.unstubAllGlobals();
});

async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}
const one = (selector: string) => doc.body.querySelector(selector);
const shown = (selector: string) => !!one(selector);

const page = { id: "page1", title: "Ideas", kind: "page", role: "editor", locked: false } as unknown as PageDetail;
type InFrame = "search" | "capture";
type InPage = "history" | "pdf" | "sheet";
let openInFrame: (layer: InFrame) => void;
let openInPage: (layer: InPage) => void;
let address = "";
/** Goes to another page, as a page chosen in the search does. */
let follow: NavigateFunction;

/** What belongs to a page goes with it. */
function Page() {
  const [open, setOpen] = useState<InPage | null>(null);
  openInPage = setOpen;
  const close = () => setOpen(null);
  return (
    <>
      {open === "history" && <HistoryDialog page={page} onClose={close} />}
      {open === "pdf" && <PdfViewer attachmentId="00000000-0000-4000-8000-000000000001" currentPageId="page1" onOpenThread={() => {}} onClose={close} />}
      {open === "sheet" && <Popover sheet="Stage" anchor={null} onClose={close}>Planned</Popover>}
    </>
  );
}

const asked = vi.fn();
/** A routine whose name was changed: leaving it asks first, and the answer is to stay. */
function Routine() {
  const [name, setName] = useState("Weekly note");
  return (
    <Overlay title="Routine" canClose={() => (asked(), false)} onClose={() => {}}>
      <input data-name value={name} onChange={(e) => setName(e.target.value)} />
    </Overlay>
  );
}

function Frame({ routine }: { routine: boolean }) {
  const { pathname } = useLocation();
  address = pathname;
  follow = useNavigate();
  const [open, setOpen] = useState<InFrame | null>(null);
  openInFrame = setOpen;
  const close = () => setOpen(null);
  return (
    <>
      <Page key={pathname} />
      {routine && <Routine />}
      {open === "search" && <SearchDialog onClose={close} />}
      <TemplateGalleryHost />
      {open === "capture" && <QuickCaptureDialog onClose={close} />}
    </>
  );
}

async function openApp({ routine = false } = {}) {
  const { createRoot } = await import("react-dom/client");
  const drawn = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  root = drawn;
  await does(() =>
    drawn.render(
      <QueryClientProvider client={client}>
        <BrowserRouter window={window}>
          <Frame routine={routine} />
        </BrowserRouter>
      </QueryClientProvider>,
    ),
  );
  history.steps.length = 0;
}

/** A move in the browser's history. Not inside act, which holds back what React draws until all the steps have arrived. */
async function moves(fn: () => void) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
  fn();
  await turns();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await settled();
}
const back = () => moves(() => history.back());
const steps = (delta: number) => moves(() => history.go(delta));

const PICTURE = "[aria-label='A plan']";
const layers: [string, () => void, string][] = [
  ["a picture", () => openImageViewer([{ src: "/api/attachments/a", alt: "A plan" }]), PICTURE],
  ["a PDF", () => openInPage("pdf"), "[data-pdf-viewer]"],
  ["the page's history", () => openInPage("history"), "[data-history]"],
  ["the search", () => openInFrame("search"), "[data-command-palette]"],
  ["the gallery", () => openTemplateGallery(), "[data-template-gallery]"],
  ["quick capture with nothing in it", () => openInFrame("capture"), "[data-quick-capture]"],
  ["the sheet of a cell on a phone", () => ((phone = true), openInPage("sheet")), "[data-sheet-done]"],
];

const layer = (name: string) => layers.find(([one]) => one === name)!;
/** What a key of the app opens over what is open already. */
const pairs = [
  ["the search", "the page's history"],
  ["the search", "a PDF"],
  ["the search", "a picture"],
  ["the search", "the gallery"],
  ["quick capture with nothing in it", "the gallery"],
  ["quick capture with nothing in it", "a picture"],
];

describe("the browser's Back", () => {
  it.each(layers)("closes %s and leaves the page where it is; the next one is the page's", async (_name, open, what) => {
    await openApp();
    await does(open);
    expect(shown(what)).toBe(true);
    await back();
    expect(shown(what)).toBe(false);
    expect([address, history.index]).toEqual(["/page/d", 3]);
    await back();
    expect([address, history.index]).toEqual(["/page/c", 2]);
  });

  it.each(layers)("over several pages closes %s and ends at the page too", async (_name, open, what) => {
    await openApp();
    await does(open);
    await steps(-3);
    expect(shown(what)).toBe(false);
    expect([address, history.index]).toEqual(["/page/d", 3]);
  });

  it.each(layers)("Forward goes where it leads, without %s", async (_name, open, what) => {
    await openApp();
    await does(open);
    await steps(1);
    expect(shown(what)).toBe(false);
    expect([address, history.index]).toEqual(["/page/e", 4]);
    expect(history.steps).toEqual([1]);
  });

  it("closes what is opened again too", async () => {
    await openApp();
    for (let i = 0; i < 2; i++) {
      await does(() => openInFrame("search"));
      await back();
      expect(shown("[data-command-palette]")).toBe(false);
      expect([address, history.index]).toEqual(["/page/d", 3]);
    }
  });

  // The page after this one is in the history: a step too many would lead there.
  describe.each([
    ["", true],
    [", each on its way out for a moment", false],
  ])("closes what was opened last, alone%s", (_name, atOnce) => {
    const gone = () => settled(atOnce ? 0 : 200);

    it.each(pairs)("%s over %s", async (upper, lower) => {
      still = atOnce;
      const [, openUpper, over] = layer(upper);
      const [, openLower, under] = layer(lower);
      await openApp();
      await does(openLower);
      await does(openUpper);
      expect([shown(over), shown(under)]).toEqual([true, true]);
      await back();
      await gone();
      expect([shown(over), shown(under)]).toEqual([false, true]);
      expect([address, history.index, history.steps]).toEqual(["/page/d", 3, [-1, 1]]);
      await back();
      await gone();
      expect(shown(under)).toBe(false);
      expect([address, history.index, history.steps]).toEqual(["/page/d", 3, [-1, 1, -1, 1]]);
      await back();
      expect([address, history.index]).toEqual(["/page/c", 2]);
    });
  });

  it.each(["a picture", "a PDF"])("closes the search and %s under it when it is pressed twice at once", async (lower) => {
    const [, openLower, under] = layer(lower);
    await openApp();
    await does(openLower);
    await does(layer("the search")[1]);
    await moves(() => {
      history.back();
      history.back();
    });
    expect([shown("[data-command-palette]"), shown(under)]).toEqual([false, false]);
    expect([address, history.index]).toEqual(["/page/d", 3]);
  });

  it("closes what was opened last alone where the page under it has changed since", async () => {
    await openApp();
    await does(layer("the gallery")[1]);
    await does(layer("quick capture with nothing in it")[1]);
    await does(() => follow("/page/f"));
    await back();
    expect([shown("[data-quick-capture]"), shown("[data-template-gallery]")]).toEqual([false, true]);
    expect([address, history.index, history.steps]).toEqual(["/page/f", 4, [-1, 1]]);
    await back();
    expect(shown("[data-template-gallery]")).toBe(false);
    expect([address, history.index, history.steps]).toEqual(["/page/f", 4, [-1, 1, -1, 1]]);
  });

  it("closes the layer and leaves the page when it is pressed twice at once", async () => {
    await openApp();
    await does(layer("the search")[1]);
    await moves(() => {
      history.back();
      history.back();
    });
    expect(shown("[data-command-palette]")).toBe(false);
    expect([address, history.index]).toEqual(["/page/c", 2]);
  });

  it("is heard again after a step forward that led nowhere", async () => {
    // As above an entry without a place, here as the last one: from there no step leads forward.
    history.entries.splice(4, 1, { state: null, href: "http://app/page/d#part" });
    await openApp();
    await does(layer("the search")[1]);
    await steps(1);
    expect([history.index, history.steps]).toEqual([4, [1, 1]]);
    await act(async () => void (await new Promise((done) => setTimeout(done, 1100))));
    await does(layer("a picture")[1]);
    await back();
    expect(shown(PICTURE)).toBe(false);
    expect(history.index).toBe(4);
  });

  it("is the page's while the search is on its way out", async () => {
    still = false;
    await openApp();
    await does(() => openInFrame("search"));
    const backdrop = one("[data-command-palette]")!.parentNode!;
    await act(async () => propsOf(backdrop).onMouseDown({ stopPropagation: () => {} }));
    expect(backdrop.hasAttribute("data-closing")).toBe(true);
    await back();
    expect([address, history.index]).toEqual(["/page/c", 2]);
    await act(async () => void (await new Promise((done) => setTimeout(done, 200))));
    expect(shown("[data-command-palette]")).toBe(false);
  });

  it("never loads the app again where an entry says nothing of its place", async () => {
    // An address with something after # typed by hand: the browser adds an entry the router knows nothing of.
    history.entries[2]!.state = null;
    await openApp();
    await does(() => openInFrame("search"));
    await back();
    expect(history.steps).toEqual([-1, 1]);
    expect(shown("[data-command-palette]")).toBe(false);
    expect([address, history.index]).toEqual(["/page/d", 3]);
  });
});

describe("the browser's Back over a routine that was changed", () => {
  it("closes the search alone: the routine keeps its changes, and is asked about at the next one", async () => {
    asked.mockClear();
    await openApp({ routine: true });
    const name = () => propsOf(one("[data-name]")!).value;
    await does(() => propsOf(one("[data-name]")!).onChange({ target: { value: "Water the plants" } }));
    // The entry the routine adds has the place of the page's own.
    expect(history.entries.map((entry) => entry.state.idx)).toEqual([0, 1, 2, 3, 3]);
    await does(() => openInFrame("search"));
    await back();
    // Never a step of 0, which would load the app again.
    expect(history.steps).toEqual([-1, 1]);
    expect(shown("[data-command-palette]")).toBe(false);
    expect(asked).not.toHaveBeenCalled();
    expect(name()).toBe("Water the plants");
    expect([address, history.index]).toEqual(["/page/d", 4]);
    await back();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(name()).toBe("Water the plants");
    expect(address).toBe("/page/d");
  });

  it("closes the search alone over a picture too", async () => {
    await openApp({ routine: true });
    await does(layer("a picture")[1]);
    await does(layer("the search")[1]);
    await back();
    expect([shown("[data-command-palette]"), shown(PICTURE)]).toEqual([false, true]);
    expect([address, history.index, history.steps]).toEqual(["/page/d", 4, [-1, 1]]);
  });

  it("asks about the routine too when it is pressed twice at once over the search", async () => {
    asked.mockClear();
    await openApp({ routine: true });
    await does(() => propsOf(one("[data-name]")!).onChange({ target: { value: "Water the plants" } }));
    await does(() => openInFrame("search"));
    await moves(() => {
      history.back();
      history.back();
    });
    expect(shown("[data-command-palette]")).toBe(false);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(propsOf(one("[data-name]")!).value).toBe("Water the plants");
    expect(address).toBe("/page/d");
  });
});

describe("the browser's Back with a note in quick capture", () => {
  const type = (value: string) => does(() => propsOf(one("[data-quick-capture]")!.querySelector("textarea")!).onChange({ target: { value } }));

  it("goes on to the page before, and the note stays", async () => {
    await openApp();
    await does(() => openInFrame("capture"));
    await type("Water the plants");
    await back();
    expect([address, history.index]).toEqual(["/page/c", 2]);
    expect(propsOf(one("[data-quick-capture]")!.querySelector("textarea")!).value).toBe("Water the plants");
    // Emptied there, it closes like the others.
    await type("");
    await back();
    expect(shown("[data-quick-capture]")).toBe(false);
    expect([address, history.index]).toEqual(["/page/c", 2]);
  });
});
