import * as React from "react";
import { act } from "react";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusOnOpen, keepEditorUnfocused, notePress } from "../src/lib/mobile";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The browser side of the Map plugin: what leaves the page while somebody types, "Near me", what a tap does with the focus,
// and which rows are shown and when they are read again. Leaflet, which draws the map, and the server are stand-ins.

const CLIENT = pathToFileURL(fileURLToPath(new URL("../../server/plugins/map/client.js", import.meta.url))).href;

const finger = () => notePress({ type: "pointerdown", pointerType: "touch" });
const mouse = () => notePress({ type: "pointerdown", pointerType: "mouse" });

type Listener = { type?: string; listener?: (e: any) => void; capture: boolean };
/** An element that hears what a test presses, in the two phases of a browser. */
class Heard extends FakeNode {
  heard: Listener[] = [];
  addEventListener = (type?: string, listener?: Listener["listener"], capture = false) => void this.heard.push({ type, listener, capture });
  removeEventListener = (type?: string, listener?: Listener["listener"], capture = false) =>
    void (this.heard = this.heard.filter((one) => one.type !== type || one.listener !== listener || one.capture !== capture));
  scrollIntoView() {}
  append(...nodes: FakeNode[]) {
    for (const node of nodes) this.appendChild(node);
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  matches(selector: string): boolean {
    // What takes typing, as the guard of the app asks for it.
    if (selector.startsWith("textarea, select, [contenteditable='true'], input:not(")) return ["TEXTAREA", "SELECT", "INPUT"].includes(this.nodeName) || this.getAttribute("contenteditable") === "true";
    return super.matches(selector);
  }
}

/** Presses the mouse button on an element of the block, or taps it. Returns whether the browser was told to leave the focus where it is. */
function pressOn(target: FakeNode, press: { type: string; pointerType?: string } = { type: "mousedown" }): boolean {
  const path: Heard[] = [];
  for (let at: FakeNode | null = target; at; at = at.hasAttribute("data-map") ? null : at.parentNode) path.push(at as Heard);
  let stopped = false;
  const event = { ...press, target, defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true), stopPropagation: () => (stopped = true) };
  for (const capture of [true, false])
    for (const at of capture ? path.slice().reverse() : path) if (!stopped) at.heard.filter((one) => one.type === press.type && one.capture === capture).forEach((one) => one.listener?.(event));
  return event.defaultPrevented;
}

const place = (id: string, title: string, lat: number, lng: number) => ({ id, title, icon: null, lat, lng, address: null, country: "France", status: null });
const PLACES = [place("lyon", "Lyon", 45.764, 4.8357), place("paris", "Paris", 48.8566, 2.3522), place("nice", "Nice", 43.7102, 7.262)];
const found = (name: string) => ({ name, label: `${name}, France`, lat: 45.9, lng: 6.1, country: "France", kind: "city" });

let doc: FakeDocument;
let asked: string[];
let answers: (path: string) => unknown;
/** What the server says of the database for a view, "" for none, beside the places. */
let places: (view: string) => Record<string, unknown> | Promise<Record<string, unknown>>;
/** Every pin that was made, by its title: what its card holds, and how it is dragged somewhere. */
let pins: Map<string, { card: () => FakeNode; drag: (lat: number, lng: number) => void; at: [number, number]; movable: boolean }>;
let map: { center: { lat: number; lng: number }; moves: number; framed: number; moveTo: (lat: number, lng: number) => void; click: (lat: number, lng: number) => void; drag: (lat: number, lng: number) => void };
let markers: { at: [number, number]; html: string }[];
let where: (at: { latitude: number; longitude: number } | null) => void;
let unmount = async () => {};

/** Just enough of Leaflet for the block. */
function leaflet() {
  const on: Record<string, ((e?: object) => void)[]> = {};
  let dragged = (_: { lat: number; lng: number }) => {};
  const layer = { addTo: () => layer, clearLayers: () => (markers = markers.filter((m) => m.html)) };
  const drawn = {
    setView: ([lat, lng]: [number, number]) => {
      map.center = { lat, lng };
      map.moves++;
      on.moveend?.forEach((listener) => listener());
      return drawn;
    },
    fitBounds: () => void map.framed++,
    getCenter: () => map.center,
    getZoom: () => 5,
    invalidateSize: () => {},
    on: (type: string, listener: () => void) => void (on[type] ??= []).push(listener),
    remove: () => {},
  };
  map = { center: { lat: 46.6, lng: 2.4 }, moves: 0, framed: 0, moveTo: (lat, lng) => void drawn.setView([lat, lng]), click: (lat, lng) => on.click?.forEach((listener) => listener({ latlng: { lat, lng } })), drag: (lat, lng) => dragged({ lat, lng }) };
  return {
    map: () => drawn,
    tileLayer: () => layer,
    layerGroup: () => layer,
    divIcon: (icon: object) => icon,
    marker: (at: [number, number], { icon, title }: { icon: { html: string }; title?: string }) => {
      const one = { at, html: icon.html.includes("mp-me") ? icon.html : "" };
      const pin = { card: () => null as unknown as FakeNode, drag: (_lat: number, _lng: number) => {}, at, movable: false };
      if (title) pins.set(title, pin);
      const marker: Record<string, any> = {
        addTo: () => (markers.push(one), marker),
        remove: () => (markers = markers.filter((m) => m !== one)),
        openPopup: () => marker,
        closePopup: () => marker,
        bindPopup: (card: () => FakeNode) => ((pin.card = card), marker),
        dragging: { enable: () => (pin.movable = true), disable: () => (pin.movable = false) },
        setLatLng: (to: [number, number]) => ((pin.at = to), marker),
        once: (_: string, listener: () => void) => ((pin.drag = (lat, lng) => ((marker.getLatLng = () => ({ lat, lng })), (pin.at = [lat, lng]), listener())), marker),
        // Only the pin of a new place can be dragged.
        on: (_: string, listener: () => void) => ((dragged = (to) => ((marker.getLatLng = () => to), listener())), marker),
      };
      return marker;
    },
  };
}
/** Where the marker of the person's own position stands. */
const mine = () => markers.filter((m) => m.html).map((m) => m.at);

/** What the plugin registers with an app that offers it `ui`. */
async function plugin(ui: Record<string, unknown> = {}, locale = "en") {
  const { activate } = (await import(/* @vite-ignore */ CLIENT)) as { activate: (w: unknown) => void };
  let Block: any;
  let Cell: any;
  let dialog: ((close: (value?: unknown) => void) => React.ReactNode) | undefined;
  activate({
    id: "map",
    React,
    locale,
    api: async (path: string, init?: { method: string }) => {
      asked.push(init ? `${init.method} ${path}` : path);
      if (path === "/config") return { tileUrl: "", attribution: "" };
      if (path.startsWith("/places?")) {
        const view = new URLSearchParams(path.split("?")[1]).get("view") ?? "";
        return { database: { id: "db1", title: "Places", icon: null, canEdit: true }, columns: { place: "c1" }, statuses: [], places: PLACES, unplaced: 0, ...(await places(view)) };
      }
      return answers(path);
    },
    registerBlock: (_: string, component: unknown) => (Block = component),
    registerPropertyType: (_: string, type: { Cell: unknown }) => (Cell = type.Cell),
    ui: {
      Button: (props: object) => React.createElement("button", props),
      Modal: ({ children }: { children: React.ReactNode }) => React.createElement("section", null, children),
      showDialog: async (render: typeof dialog) => void (dialog = render),
      ...ui,
    },
  });
  return { Block, Cell, dialog: () => dialog!(() => {}) };
}

async function draw(what: React.ReactNode) {
  // In a page that is being edited.
  const page = doc.body.appendChild(doc.createElement("div"));
  page.setAttribute("contenteditable", "true");
  const block = page.appendChild(doc.createElement("div"));
  block.setAttribute("contenteditable", "false");
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(block as unknown as Element);
  unmount = async () => act(async () => root.unmount());
  await act(async () => root.render(what));
  await settled();
}
async function block(ui: Record<string, unknown> = { focusOnOpen, keepEditorUnfocused }) {
  const { Block } = await plugin(ui);
  await draw(React.createElement(Block, { data: { databaseId: "db1" }, setData: () => {}, editable: true, pageId: "p1" }));
}

const all = () => doc.body.all();
const field = () => all().find((n) => n.getAttribute("role") === "combobox")!;
const lines = () => all().filter((n) => n.getAttribute("role") === "option");
const words = () => lines().map((n) => (n.childNodes[0] as FakeNode).textContent);
const marked = () => lines().filter((n) => n.getAttribute("aria-selected") === "true").map((n) => (n.childNodes[0] as FakeNode).textContent);
const button = (name: string) => all().find((n) => n.nodeName === "BUTTON" && n.textContent.includes(name))!;
const says = () => all().find((n) => n.getAttribute("role") === "status")?.textContent;
const nearest = () => all().find((n) => n.getAttribute("class") === "mp-list-head")!.textContent;
const listed = () => all().filter((n) => n.getAttribute("class") === "mp-name").map((n) => (n.childNodes[0] as FakeNode).textContent);
const searches = () => asked.filter((path) => path.startsWith("/search")).map((path) => decodeURIComponent(path.split("=")[1]!));
const card = () => all().find((n) => n.getAttribute("aria-label") === "Name");

const type = async (value: string, pause?: number) => {
  await act(async () => propsOf(field()).onChange({ target: { value } }));
  await settled(pause);
};
async function key(name: string, more: object = {}, on: FakeNode = field()) {
  const preventDefault = vi.fn();
  await act(async () => propsOf(on).onKeyDown({ key: name, nativeEvent: {}, preventDefault, ...more }));
  await settled();
  return preventDefault.mock.calls.length > 0;
}
const click = async (node: FakeNode) => {
  await act(async () => press(node));
  await settled();
};

const heardByPage: Listener[] = [];
beforeEach(() => {
  asked = [];
  markers = [];
  pins = new Map();
  places = () => ({});
  heardByPage.length = 0;
  answers = (path) => (path.startsWith("/search") ? { results: [found("Annecy"), found("Annecy-le-Vieux")] } : { result: null });
  doc = new FakeDocument();
  doc.createElement = (name) => new Heard(doc, name.toUpperCase());
  Object.assign(doc, {
    visibilityState: "visible",
    addEventListener: (type: string, listener: Listener["listener"], capture = false) => void heardByPage.push({ type, listener, capture }),
    removeEventListener: (_: string, listener: Listener["listener"]) => void heardByPage.splice(0, heardByPage.length, ...heardByPage.filter((one) => one.listener !== listener)),
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, L: leaflet(), isSecureContext: true, matchMedia: () => ({ matches: false }) }));
  vi.stubGlobal("navigator", {
    userAgent: "",
    geolocation: {
      getCurrentPosition: (found: (at: object) => void, failed: (e: object) => void) => (where = (at) => (at ? found({ coords: at }) : failed({ code: 1 }))),
    },
  });
  vi.stubGlobal("HTMLElement", Heard);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mouse();
});
afterEach(async () => {
  await unmount();
  unmount = async () => {};
  vi.unstubAllGlobals();
});

describe("the search of the map", () => {
  it("sends nothing while one types, and shows the places of the list", async () => {
    await block();
    // With the pauses after which the text was sent once.
    for (const text of ["Par", "Paris"]) await type(text, 500);
    expect(words()).toEqual(["📍 Paris", "🔎 Search the address"]);
    await type("12 Main Street", 500);
    expect(words()).toEqual(["🔎 Search the address"]);
    expect([...asked].sort()).toEqual(["/config", "/places?db=db1"]);
    // One letter is no search yet.
    await type("P");
    expect(lines()).toEqual([]);
  });

  it("searches the address on Enter, once, and then takes what it found", async () => {
    await block();
    await type("annecy");
    expect(marked()).toEqual(["🔎 Search the address"]);
    await key("Enter");
    expect(searches()).toEqual(["annecy"]);
    expect(words()).toEqual(["Annecy", "Annecy-le-Vieux"]);
    expect(marked()).toEqual(["Annecy"]);
    await key("Enter");
    expect(searches()).toEqual(["annecy"]);
    expect(map.center).toEqual({ lat: 45.9, lng: 6.1 });
    expect(lines()).toEqual([]);
    expect(propsOf(card()).value).toBe("Annecy");
  });

  it("searches the address with the button, and goes to a place of the list without", async () => {
    await block();
    await type("nice");
    await click(button("Nice"));
    expect(map.center).toEqual({ lat: 43.7102, lng: 7.262 });
    expect(searches()).toEqual([]);
    await type("nice ");
    await click(button("Search the address"));
    expect(searches()).toEqual(["nice"]);
    expect(words()).toEqual(["📍 Nice", "Annecy", "Annecy-le-Vieux"]);
  });

  it.each([
    ["45.764, 4.8357", "45.764, 4.8357"],
    ["https://www.google.com/maps/place/Lyon/@45.7640,4.8357,13z", "45.764, 4.8357"],
    ["https://www.openstreetmap.org/?mlat=45.764&mlon=4.8357#map=15/45.764/4.8357", "45.764, 4.8357"],
    ["https://www.openstreetmap.org/#map=15/45.764/4.8357", "45.764, 4.8357"],
    ["https://www.google.com/maps/search/?api=1&query=45.764%2C4.8357", "45.764, 4.8357"],
  ])("reads %s at once and by itself", async (pasted, name) => {
    await block();
    await type(pasted);
    expect(words()).toEqual([name]);
    await key("Enter");
    expect(map.center).toEqual({ lat: 45.764, lng: 4.8357 });
    expect(searches()).toEqual([]);
  });

  it("says that a link holds no coordinates, and doesn't pass it on", async () => {
    await block();
    await type("https://maps.app.goo.gl/AbCdEf123");
    expect(says()).toBe("There are no coordinates in this link.");
    expect(lines()).toEqual([]);
    await key("Enter");
    expect(searches()).toEqual([]);
  });

  it("searches an address in which two numbers follow each other", async () => {
    await block();
    await type("Flat 3, 10 Downing Street, London");
    expect(words()).toEqual(["🔎 Search the address"]);
    await key("Enter");
    expect(searches()).toEqual(["Flat 3, 10 Downing Street, London"]);
  });

  it("shows an answer only for the words it was asked for", async () => {
    let answer!: (given: unknown) => void;
    answers = () => new Promise((given) => (answer = given));
    await block();
    await type("annecy");
    await key("Enter");
    expect(says()).toBe("Searching…");
    // Neither the button nor Enter asks a second time meanwhile.
    expect(lines()).toEqual([]);
    await key("Enter");
    await type("annecy 5");
    await act(async () => answer({ results: [found("Annecy")] }));
    expect(words()).toEqual(["🔎 Search the address"]);
    expect(says()).toBe("");
    await type("annecy");
    expect(words()).toEqual(["Annecy"]);
    expect(searches()).toEqual(["annecy"]);
  });

  it("says that nothing was found, and lets one try again after a refusal", async () => {
    answers = () => Promise.reject(new Error("Many are searching right now, try again in a moment."));
    await block();
    await type("annecy");
    await key("Enter");
    expect(says()).toBe("Many are searching right now, try again in a moment.");
    expect(marked()).toEqual(["🔎 Search the address"]);
    answers = () => ({ results: [] });
    await key("Enter");
    expect(says()).toBe("Nothing found.");
    expect(lines()).toEqual([]);
    expect(searches()).toEqual(["annecy", "annecy"]);
  });

  it("is used with the keyboard: the arrows go round, Escape closes the list only", async () => {
    await block();
    await type("pa");
    const control = field();
    const names = () => lines().find((n) => n.getAttribute("id") === control.getAttribute("aria-activedescendant"))?.textContent;
    expect(names()).toBe("🔎 Search the address");
    await key("ArrowDown");
    expect(names()).toContain("Paris");
    await key("ArrowUp");
    expect(names()).toBe("🔎 Search the address");
    await key("ArrowUp");
    expect(names()).toContain("Paris");
    expect(control.getAttribute("aria-expanded")).toBe("true");
    expect(await key("Escape")).toBe(true);
    expect(control.getAttribute("aria-expanded")).toBe("false");
    expect(lines()).toEqual([]);
    // The next one is for the dialog or the full screen around it.
    expect(await key("Escape")).toBe(false);
    expect(searches()).toEqual([]);
  });

  it("leaves an Enter to the input method that asks for it", async () => {
    await block();
    await type("京都");
    await key("Enter", { nativeEvent: { isComposing: true } });
    // Safari's.
    await key("Enter", { nativeEvent: { isComposing: false }, keyCode: 229 });
    expect(searches()).toEqual([]);
    await key("Enter", { keyCode: 13 });
    expect(searches()).toEqual(["京都"]);
    // In the name of a place it would save, and Escape would give up the place.
    await key("Enter");
    for (const name of ["Enter", "Escape"]) await key(name, { keyCode: 229 }, card()!);
    expect(card()).toBeDefined();
    expect(asked.filter((path) => path === "/places")).toEqual([]);
  });

  it("stays in full screen when an input method drops a word, and leaves it on Escape", async () => {
    await block();
    const box = () => all().find((n) => n.hasAttribute("data-map"))!.getAttribute("class");
    await click(all().find((n) => n.getAttribute("aria-label") === "Full screen")!);
    const escape = (more: object) => act(async () => heardByPage.filter((one) => one.type === "keydown").forEach((one) => one.listener?.({ key: "Escape", ...more })));
    // As the browsers say it, and Safari.
    for (const how of [{ isComposing: true, keyCode: 27 }, { isComposing: false, keyCode: 229 }]) await escape(how);
    expect(box()).toContain("mp-full");
    await escape({ isComposing: false, keyCode: 27 });
    expect(box()).not.toContain("mp-full");
  });

  it("closes its list when one turns to the map", async () => {
    await block();
    await type("pa");
    const beside = (target: FakeNode) => act(async () => heardByPage.filter((one) => one.type === "pointerdown").forEach((one) => one.listener?.({ target })));
    await beside(lines()[0]!);
    expect(lines()).toHaveLength(2);
    await beside(button("Near me"));
    expect(lines()).toEqual([]);
  });

  it("does the same in the dialog of a Place column", async () => {
    const { Cell, dialog } = await plugin({ focusOnOpen, keepEditorUnfocused });
    await draw(React.createElement(Cell, { value: null, setValue: () => {}, editable: true, variant: "table" }));
    await click(all().find((n) => n.nodeName === "BUTTON")!);
    await unmount();
    await draw(dialog());
    const coordinates = () => propsOf(all().filter((n) => n.nodeName === "INPUT")[1]).value;
    await type("annecy");
    expect(asked).toEqual([]);
    await click(button("Search the address"));
    expect(searches()).toEqual(["annecy"]);
    await click(button("Annecy"));
    expect(coordinates()).toBe("45.9, 6.1");
    await type("48.85837 2.29448");
    await key("Enter");
    expect(coordinates()).toBe("48.85837, 2.29448");
    expect(searches()).toEqual(["annecy"]);
  });
});

describe("Near me", () => {
  it("shows what is around the person, and with a second press what is around the map again", async () => {
    await block();
    await act(async () => map.moveTo(48.9, 2.3));
    expect(nearest()).toContain("around the middle of the map");
    expect(listed()).toEqual(["Paris"]);

    const near = button("Near me");
    await click(near);
    expect(near.getAttribute("aria-disabled")).toBe("true");
    await act(async () => where({ latitude: 45.75, longitude: 4.85 }));
    expect(near.getAttribute("aria-pressed")).toBe("true");
    expect(near.getAttribute("title")).toBe("End “Near me”");
    expect(mine()).toEqual([[45.75, 4.85]]);
    expect(nearest()).toContain("around you");
    // Also while one looks elsewhere on the map.
    await act(async () => map.moveTo(43.7, 7.2));
    expect(listed()).toEqual(["Lyon"]);

    const { center, moves } = map;
    await click(near);
    expect(near.getAttribute("aria-pressed")).toBe("false");
    expect(near.getAttribute("title")).toBe("Near me");
    expect(mine()).toEqual([]);
    expect(nearest()).toContain("around the middle of the map");
    expect(listed()).toEqual(["Nice"]);
    // The map stays where it was.
    expect([map.center, map.moves]).toEqual([center, moves]);
    await act(async () => map.moveTo(48.9, 2.3));
    expect(listed()).toEqual(["Paris"]);

    // And on again.
    await click(near);
    await act(async () => where({ latitude: 45.75, longitude: 4.85 }));
    expect(mine()).toHaveLength(1);
  });

  it("stays off when the position isn't given", async () => {
    await block();
    await click(button("Near me"));
    await act(async () => where(null));
    expect(button("Near me").getAttribute("aria-pressed")).toBe("false");
    expect(mine()).toEqual([]);
    expect(nearest()).toContain("around the middle of the map");
  });
});

describe("a tap in the map", () => {
  const canvas = () => all().find((n) => n.getAttribute("class") === "mp-map")!;

  it("asks the guard of the app, although the map keeps its presses to itself", async () => {
    const guard = vi.fn(keepEditorUnfocused);
    await block({ focusOnOpen, keepEditorUnfocused: guard });
    await act(async () => map.moveTo(48.9, 2.3));
    finger();
    for (const target of [button("Near me"), canvas(), button("Paris")]) expect(pressOn(target)).toBe(true);
    expect(guard).toHaveBeenCalledTimes(3);
    // A mouse goes on as before: it drags the map.
    mouse();
    expect(pressOn(canvas())).toBe(false);
  });

  it("leaves its text fields to the keyboard", async () => {
    await block();
    finger();
    expect(pressOn(field())).toBe(false);
    expect(pressOn(all().find((n) => n.nodeName === "SELECT")!)).toBe(false);
  });

  it("puts the keyboard away that was up for a field of the map, not for the editor's text", async () => {
    await block();
    finger();
    field().focus();
    pressOn(field());
    expect(doc.activeElement).toBe(field());
    pressOn(canvas());
    expect(doc.activeElement).toBe(doc.body);
    const page = all()[0]!;
    page.focus();
    pressOn(canvas());
    expect(doc.activeElement).toBe(page);
  });

  it("gives the focus to no field that appears, unlike a click", async () => {
    await block();
    for (const [pressed, words, focused] of [[finger, "annecy", false], [mouse, "annecy le vieux", true]] as const) {
      pressed();
      await type(words);
      await click(button("Search the address"));
      await click(button("Annecy"));
      expect(doc.activeElement === card()).toBe(focused);
      await click(button("Cancel"));
    }
  });

  it("puts the keyboard of a phone away also when its own Enter was pressed", async () => {
    // Whether the main pointer of the device is a finger, how the field is entered, and whether the person types on.
    for (const [coarse, pointerType, typesOn] of [[true, "touch", false], [false, "touch", true], [true, "mouse", true]] as const) {
      vi.stubGlobal("window", Object.assign(window, { matchMedia: (query: string) => ({ matches: coarse && query === "(pointer: coarse)" }) }));
      await block();
      pressOn(field(), { type: "pointerdown", pointerType });
      field().focus();
      // The last press was a key.
      notePress({ type: "keydown" });
      await type("annecy");
      await key("Enter");
      expect(words()).toEqual(["Annecy", "Annecy-le-Vieux"]);
      expect(doc.activeElement === field()).toBe(typesOn);
      // Taken with the same key, as pasted coordinates are.
      await type("45.764, 4.8357");
      await key("Enter");
      expect(card()).toBeDefined();
      expect(doc.activeElement === card()).toBe(typesOn);
      await unmount();
    }
  });

  it("works in an app from before, which doesn't offer the guard", async () => {
    await block({});
    finger();
    expect(pressOn(canvas())).toBe(false);
    await type("annecy");
    await key("Enter");
    await key("Enter");
    expect(doc.activeElement).toBe(card());
  });

  it("changes nothing for the blocks of other plugins, which are still selected with a tap", () => {
    // In the capture phase around every block, the editor would find each press prevented, and ignore it.
    const view = readFileSync(new URL("../src/plugins/PluginBlockView.tsx", import.meta.url), "utf8");
    expect(view).not.toMatch(/EditorUnfocused|addEventListener|onMouseDown/);
  });

  it("leaves no colour behind: those under the pointer are for a mouse", () => {
    const lines = readFileSync(fileURLToPath(CLIENT), "utf8").split("\n");
    const rules = lines.filter((line) => line.includes(":hover"));
    expect(rules).toHaveLength(7);
    // Leaflet has a colour of its own for the buttons + and -, for every pointer: taken back for a finger.
    const zoom = lines.findIndex((line) => line.startsWith("@media (hover: none) { .mp-map .leaflet-bar a"));
    expect(lines[zoom]).toContain(":hover { background-color: #fff; }");
    for (const rule of rules) if (rule !== lines[zoom]) expect(rule).toMatch(/^@media \(hover: hover\) \{ /);
    // The dark look has the last word.
    expect(lines.findIndex((line) => line.startsWith(".dark .mp-map .leaflet-control-zoom a, .dark .mp-map .leaflet-bar a {"))).toBeGreaterThan(zoom);
  });
});

describe("a place added with a click", () => {
  /** A click on the map after "Add a place". */
  async function add(lat: number, lng: number) {
    await click(button("Add a place"));
    await act(async () => map.click(lat, lng));
    await settled();
  }
  const says = () => all().find((n) => n.getAttribute("class") === "mp-card")!.textContent;
  const looked = () => asked.filter((path) => path.startsWith("/reverse"));

  it("gets the address of its point, also when the pin is dragged meanwhile", async () => {
    let answer!: (given: unknown) => void;
    answers = () => new Promise((given) => (answer = given));
    await block();
    await add(45.9, 6.1);
    expect(looked()).toEqual(["/reverse?lat=45.9&lng=6.1"]);
    expect(says()).toContain("Looking up the address…");
    await act(async () => map.drag(45.91, 6.11));
    await act(async () => answer({ result: { ...found("Annecy"), label: "Rue Royale, Annecy" } }));
    expect(says()).toContain("Rue Royale, Annecy");
    expect(propsOf(card()).value).toBe("Annecy");
    expect(button("Try again")).toBeUndefined();
  });

  it("says why there is no address, and lets one ask again or add the place without", async () => {
    answers = () => Promise.reject(new Error("Many are searching right now, try again in a moment."));
    await block();
    await add(45.9, 6.1);
    expect(says()).toContain("Many are searching right now, try again in a moment.");
    expect(button("Add to the list").getAttribute("disabled")).toBeNull();
    // Where the pin is by now.
    await act(async () => map.drag(45.91, 6.11));
    answers = () => ({ result: { ...found("Annecy"), label: "Rue Royale, Annecy" } });
    await click(button("Try again"));
    expect(looked()).toEqual(["/reverse?lat=45.9&lng=6.1", "/reverse?lat=45.91&lng=6.11"]);
    expect(says()).toContain("Rue Royale, Annecy");
    expect(says()).not.toContain("Many are searching");
    expect(button("Try again")).toBeUndefined();
  });
});

describe("which rows the map shows", () => {
  const VIEWS = [{ id: "v0", name: "Table" }, { id: "v1", name: "Italy 2027" }];
  const [LYON, PARIS, NICE] = PLACES as [(typeof PLACES)[0], (typeof PLACES)[0], (typeof PLACES)[0]];
  /** Everything, or what the view "Italy 2027" keeps; a view that nobody knows is gone. */
  const byView = (view: string) =>
    view === "v1" ? { views: VIEWS, viewId: "v1", places: [PARIS, NICE] } : { views: VIEWS, viewId: view === "v0" ? "v0" : null, ...(view && view !== "v0" ? { viewGone: true } : {}) };
  beforeEach(() => void (places = byView));

  /** What the page holds of the block, each time it was changed. */
  let kept: object[];
  /** The block on a page, which keeps what the block gives it. */
  async function blockWith(data: object, editable = true, locale?: string) {
    const { Block } = await plugin({ focusOnOpen, keepEditorUnfocused }, locale);
    kept = [];
    function Page() {
      const [now, setNow] = React.useState(data);
      return React.createElement(Block, { data: now, setData: (next: object) => (kept.push(next), setNow(next)), editable, pageId: "p1" });
    }
    await draw(React.createElement(Page));
  }
  const read = () => asked.filter((path) => path.startsWith("/places?"));
  const foot = () => all().find((n) => n.getAttribute("class") === "mp-foot")!;
  const select = () => foot().all().find((n) => n.nodeName === "SELECT");
  const choices = () => propsOf(select()).value;
  const options = () => select()!.options.filter((n) => n.getAttribute("hidden") === null).map((n) => n.textContent);
  const choose = async (value: string) => {
    await act(async () => propsOf(select()).onChange({ target: { value } }));
    await settled();
  };
  const notice = () => all().filter((n) => n.getAttribute("role") === "status").at(-1)!.textContent;
  const shownPins = () => markers.filter((m) => !m.html);
  /** Somebody comes back to the window, or a minute has passed. */
  const again = async () => {
    await act(async () => void window.dispatchEvent(new Event("focus")));
    await settled();
  };

  /** "Move the pin" in the card of a pin. */
  const move = async (pin: { card: () => FakeNode }) => {
    const found = pin.card().all().find((n) => n.nodeName === "BUTTON" && n.textContent.includes("Move the pin"));
    await act(async () => (found as unknown as { onclick: () => void }).onclick());
  };

  it("are those of the view chosen under it, or all of them", async () => {
    await blockWith({ databaseId: "db1", viewId: "v1", radius: 0, zoom: 4 });
    expect(read()).toEqual(["/places?db=db1&view=v1"]);
    expect(listed().sort()).toEqual(["Nice", "Paris"]);
    expect(foot().textContent).toContain("Shows");
    expect([choices(), options()]).toEqual(["v1", ["All places", "Table", "Italy 2027"]]);
    // What else the page keeps of the map stays.
    await choose("");
    expect(kept).toEqual([{ databaseId: "db1", radius: 0, zoom: 4 }]);
    expect(read().at(-1)).toBe("/places?db=db1");
    expect(listed().sort()).toEqual(["Lyon", "Nice", "Paris"]);
    await choose("v1");
    expect(kept.at(-1)).toEqual({ databaseId: "db1", radius: 0, zoom: 4, viewId: "v1" });
    expect(listed().sort()).toEqual(["Nice", "Paris"]);
    // Another distance keeps the view.
    await act(async () => propsOf(all().find((n) => n.nodeName === "SELECT")).onChange({ target: { value: "300" } }));
    expect(kept.at(-1)).toEqual({ databaseId: "db1", radius: 300, zoom: 4, viewId: "v1" });
    expect(notice()).toBe("");
  });

  it("are all of them for a map from before, which knows no view", async () => {
    await blockWith({ databaseId: "db1", radius: 0 });
    expect(read()).toEqual(["/places?db=db1"]);
    expect(listed()).toHaveLength(3);
    expect(choices()).toBe("");
    // And for an answer from before, kept for offline use, which tells of none.
    await unmount();
    places = () => ({});
    await blockWith({ databaseId: "db1", radius: 0 });
    expect(listed()).toHaveLength(3);
    expect(select()).toBeUndefined();
  });

  it("stand under a line with the comma of its language", async () => {
    const head = () => all().find((n) => n.getAttribute("class") === "mp-list-head")!.textContent;
    await blockWith({ databaseId: "db1" });
    expect(head()).toContain("around the middle of the map, within");
    await unmount();
    await blockWith({ databaseId: "db1" }, true, "ar");
    expect(head()).toContain("حول منتصف الخريطة، ضمن");
  });

  it("are told by the view's name to whoever can't edit the page", async () => {
    await blockWith({ databaseId: "db1", viewId: "v1" }, false);
    expect(select()).toBeUndefined();
    expect(foot().textContent).toContain("Shows: Italy 2027");
    await unmount();
    // French leaves a space before the colon, as in the rest of the app.
    await blockWith({ databaseId: "db1", viewId: "v1" }, false, "fr");
    expect(foot().textContent).toContain("Affiche\u00a0: Italy 2027");
    await unmount();
    await blockWith({ databaseId: "db1" }, false);
    expect(foot().textContent).not.toContain("Shows");
  });

  it("are all of them when the view is gone, which the map says until somebody chooses", async () => {
    await blockWith({ databaseId: "db1", viewId: "old", radius: 0 });
    expect(listed()).toHaveLength(3);
    expect(notice()).toBe("The view this map showed isn't there any more. The map now shows all places.");
    // The choice stands on all places, though the page still names the old view.
    const standing = select()!.options.find((n) => propsOf(n).value === choices())!;
    expect(standing.textContent).toBe("All places");
    expect(kept).toEqual([]);
    await choose("");
    expect(kept).toEqual([{ databaseId: "db1", radius: 0 }]);
    expect(notice()).toBe("");
    expect(options()).toEqual(["All places", "Table", "Italy 2027"]);
  });

  it("are not taken off and put back when the same is read again, so that an open card stays open", async () => {
    await blockWith({ databaseId: "db1" });
    const before = shownPins();
    expect(before).toHaveLength(3);
    await again();
    expect(read()).toHaveLength(2);
    expect(shownPins().every((pin, i) => pin === before[i])).toBe(true);
    // Something has changed: they are made anew, and the map stays where it is.
    places = (view) => ({ ...byView(view), places: [LYON, PARIS] });
    await again();
    expect(shownPins()).toHaveLength(2);
    expect(shownPins()[0]).not.toBe(before[0]);
    expect(map.framed).toBe(1);
    // Another view is shown whole.
    places = byView;
    await choose("v1");
    expect(map.framed).toBe(2);
    await again();
    expect(map.framed).toBe(2);
  });

  it("are not read again while somebody adds a place or moves a pin", async () => {
    await blockWith({ databaseId: "db1" });
    await click(button("Add a place"));
    await again();
    await act(async () => map.click(45.9, 6.1));
    await settled();
    await again();
    expect(read()).toHaveLength(1);
    await click(button("Cancel"));
    await again();
    expect(read()).toHaveLength(2);

    const pin = pins.get("Lyon")!;
    await move(pin);
    expect(pin.movable).toBe(true);
    await again();
    expect(read()).toHaveLength(2);
    expect(pins.get("Lyon")).toBe(pin);
    // An answer that was on its way as it began leaves the pin alone as well.
    answers = () => ({ place: LYON });
    places = (view) => ({ ...byView(view), places: [{ ...LYON, lat: 45.7 }, PARIS] });
    await act(async () => pin.drag(45.7, 4.8357));
    await settled();
    expect(asked).toContain("PATCH /places/lyon");
    expect(pins.get("Lyon")).not.toBe(pin);
    expect(pins.get("Lyon")!.at).toEqual([45.7, 4.8357]);
    const readBefore = read().length;
    await again();
    expect(read()).toHaveLength(readBefore + 1);
  });

  it("leave a pin alone whose move began while they were being read", async () => {
    await blockWith({ databaseId: "db1" });
    let answer!: (given: Record<string, unknown>) => void;
    places = () => new Promise((given) => (answer = given));
    await again();
    const pin = pins.get("Lyon")!;
    await move(pin);
    await act(async () => answer({ ...byView(""), places: [LYON] }));
    await settled();
    expect(pins.get("Lyon")).toBe(pin);
    expect(shownPins()).toHaveLength(3);
  });

  it("are read again after a pin that was to be moved is gone with its view", async () => {
    await blockWith({ databaseId: "db1" });
    const told = () => all().some((n) => n.getAttribute("class") === "mp-hint" && n.textContent.startsWith("Drag the pin"));
    await move(pins.get("Paris")!);
    expect(told()).toBe(true);
    await choose("v1");
    expect(told()).toBe(false);
    const before = read().length;
    await again();
    expect(read()).toHaveLength(before + 1);
  });

  it("are those of the view chosen while a pin or a place was being saved", async () => {
    const rome = place("rome", "Rome", 41.9, 12.5);
    let saved!: () => void;
    answers = (path) => (path.startsWith("/reverse") ? { result: null } : new Promise((given) => (saved = () => given({ place: rome }))));
    await blockWith({ databaseId: "db1", radius: 0 });
    await move(pins.get("Lyon")!);
    await act(async () => void pins.get("Lyon")!.drag(45.7, 4.8357));
    await choose("v1");
    await act(async () => saved());
    await settled();
    expect(read().at(-1)).toBe("/places?db=db1&view=v1");
    expect(listed().sort()).toEqual(["Nice", "Paris"]);
    await click(button("Add a place"));
    await act(async () => map.click(41.9, 12.5));
    await settled();
    await click(button("Add to the list"));
    await choose("");
    await act(async () => saved());
    await settled();
    expect(read().at(-1)).toBe("/places?db=db1");
    expect(listed()).toHaveLength(3);
  });

  it("have a pin go back whose move was refused", async () => {
    await blockWith({ databaseId: "db1" });
    const pin = pins.get("Lyon")!;
    await move(pin);
    answers = () => Promise.reject(new Error("This page is locked."));
    await act(async () => pin.drag(10, 10));
    await settled();
    expect(pin.at).toEqual([45.764, 4.8357]);
    expect(pin.movable).toBe(false);
    expect(all().find((n) => n.getAttribute("role") === "alert")!.textContent).toBe("This page is locked.");
  });

  it("are those of the view chosen last, whichever answer comes first", async () => {
    const late: Record<string, (given: Record<string, unknown>) => void> = {};
    await blockWith({ databaseId: "db1", radius: 0 });
    places = (view) => new Promise((given) => (late[view] = given));
    await choose("v1");
    await choose("");
    await act(async () => late[""]!(byView("")));
    await act(async () => late.v1!(byView("v1")));
    await settled();
    expect(listed()).toHaveLength(3);
    expect(choices()).toBe("");
  });

  it("may leave out a place that was just added, which the map says", async () => {
    const rome = place("rome", "Rome", 41.9, 12.5);
    answers = (path) => (path === "/places" ? { place: rome } : { result: null });
    const add = async () => {
      await click(button("Add a place"));
      await act(async () => map.click(41.9, 12.5));
      await settled();
      await click(button("Add to the list"));
    };
    await blockWith({ databaseId: "db1", viewId: "v1", radius: 0 });
    await add();
    expect(asked).toContain("POST /places");
    expect(notice()).toBe("Added. The view shown here leaves it out.");
    // Not once the view keeps it.
    places = (view) => ({ ...byView(view), places: [PARIS, rome] });
    await again();
    expect(notice()).toBe("");
    // Nor of one that the view kept, and that leaves it later or is deleted.
    await add();
    expect(notice()).toBe("");
    places = byView;
    await again();
    expect(notice()).toBe("");
    // Nor where every place is shown, or when it can't be told.
    await choose("");
    await add();
    expect(notice()).toBe("");
    await choose("v1");
    places = () => Promise.reject(new Error("There is no connection."));
    await add();
    expect(notice()).toBe("");
  });

  it("are found by their names as one types them on another keyboard", async () => {
    places = () => ({ views: VIEWS, viewId: null, places: [place("bazaar", "Kapalı Çarşı", 41.01, 28.97), place("house", "بيت أحمد", 33.3, 44.4), LYON] });
    await blockWith({ databaseId: "db1" });
    for (const [typed, name] of [["kapali", "Kapalı Çarşı"], ["KAPALI", "Kapalı Çarşı"], ["kapalı carsi", "Kapalı Çarşı"], ["احمد", "بيت أحمد"], ["أَحْمَد", "بيت أحمد"]] as const) {
      await type(typed);
      expect(words(), typed).toEqual([`📍 ${name}`, "🔎 Search the address"]);
    }
  });
});
