import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { installDragGuard, opensAddressOnDrop, takesText } from "../src/lib/dragGuard";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

/** The data types the app puts in its drags (dataTransfer.setData), constants resolved. */
function appDragTypes(): string[] {
  const files = sources(join(__dirname, "../src")).map((file) => readFileSync(file, "utf8"));
  const constant = /\bconst\s+([A-Z_]+)\s*=\s*"([^"]+)"/g;
  const everywhere = new Map(files.flatMap((text) => [...text.matchAll(constant)].map(([, name, value]) => [name, value] as const)));
  const types = new Set<string>();
  for (const text of files) {
    const here = new Map([...text.matchAll(constant)].map(([, name, value]) => [name, value] as const));
    for (const [, arg] of text.matchAll(/\.setData\(\s*([A-Za-z_]+|"[^"]+")/g)) {
      types.add(arg.startsWith('"') ? arg.slice(1, -1) : (here.get(arg) ?? everywhere.get(arg) ?? arg));
    }
  }
  return [...types];
}

describe("opensAddressOnDrop", () => {
  it("stops the drags of the app's own rows", () => {
    expect(opensAddressOnDrop(["application/x-whispmind-page", "text/uri-list"], true)).toBe(true);
    expect(opensAddressOnDrop(["application/x-whispmind-favorite"], false)).toBe(true);
  });

  it("stops a link of the app dragged by the browser itself", () => {
    expect(opensAddressOnDrop(["text/x-moz-url", "text/plain"], true)).toBe(true);
    expect(opensAddressOnDrop(["text/uri-list"], true)).toBe(true);
  });

  it("leaves other drags alone", () => {
    // Dragged text, files, and links from another window.
    expect(opensAddressOnDrop(["text/plain", "text/html"], true)).toBe(false);
    expect(opensAddressOnDrop(["Files"], false)).toBe(false);
    expect(opensAddressOnDrop(["text/uri-list"], false)).toBe(false);
  });

  it("knows every drag data type of the app's own", () => {
    const own = appDragTypes().filter((type) => !type.startsWith("text/"));
    // Pages and favorites of the sidebar, a page's space, tabs, board cards, calendar rows.
    expect(own.length).toBeGreaterThanOrEqual(6);
    expect(own.filter((type) => !opensAddressOnDrop([type], false))).toEqual([]);
  });
});

describe("takesText", () => {
  it("knows the fields where the browser puts a dropped text instead of opening it", () => {
    expect(takesText({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(takesText({ tagName: "INPUT", type: "search" } as unknown as EventTarget)).toBe(true);
    expect(takesText({ tagName: "P", isContentEditable: true } as unknown as EventTarget)).toBe(true);
  });

  it("leaves out the rest: other inputs, fields that can't be changed, the page", () => {
    expect(takesText({ tagName: "INPUT", type: "checkbox" } as unknown as EventTarget)).toBe(false);
    expect(takesText({ tagName: "INPUT", type: "text", readOnly: true } as unknown as EventTarget)).toBe(false);
    expect(takesText({ tagName: "TEXTAREA", disabled: true } as unknown as EventTarget)).toBe(false);
    expect(takesText({ tagName: "DIV", isContentEditable: false } as unknown as EventTarget)).toBe(false);
    expect(takesText(null)).toBe(false);
  });
});

/** A drag event as the guard reads it, over `over` when given (an element of the page). */
function dragEvent(type: string, types: string[], over?: object) {
  const event = new Event(type, { cancelable: true }) as Event & { dataTransfer: { types: string[]; dropEffect: string } };
  Object.defineProperty(event, "dataTransfer", { value: { types, dropEffect: "move" } });
  if (over) Object.defineProperty(event, "target", { value: over });
  return event;
}

describe("installDragGuard", () => {
  const target = new EventTarget();
  installDragGuard(target as unknown as Window);

  it("cancels a drop of the app's rows that nothing took, and says so while dragging over", () => {
    target.dispatchEvent(new Event("dragstart"));
    const over = dragEvent("dragover", ["application/x-whispmind-page", "text/uri-list"]);
    target.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(over.dataTransfer.dropEffect).toBe("none");
    const drop = dragEvent("drop", ["application/x-whispmind-page", "text/uri-list"]);
    target.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
  });

  it("leaves alone a drop that a zone of the page took", () => {
    const drop = dragEvent("drop", ["application/x-whispmind-tab"]);
    drop.preventDefault();
    drop.dataTransfer.dropEffect = "move";
    target.dispatchEvent(drop);
    expect(drop.dataTransfer.dropEffect).toBe("move");
  });

  it("lets a text field take a page or a link of the app", () => {
    target.dispatchEvent(new Event("dragstart"));
    const over = dragEvent("dragover", ["application/x-whispmind-page", "text/uri-list", "text/plain"], { tagName: "TEXTAREA" });
    target.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    expect(over.dataTransfer.dropEffect).toBe("move");
    const drop = dragEvent("drop", ["application/x-whispmind-page", "text/uri-list", "text/plain"], { tagName: "TEXTAREA" });
    target.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(false);
    target.dispatchEvent(new Event("dragend"));
  });

  it("lets a link from another window or a file be dropped", () => {
    target.dispatchEvent(new Event("dragend"));
    const link = dragEvent("drop", ["text/uri-list"]);
    target.dispatchEvent(link);
    expect(link.defaultPrevented).toBe(false);
    const files = dragEvent("drop", ["Files"]);
    target.dispatchEvent(files);
    expect(files.defaultPrevented).toBe(false);
  });

  it("stops a link of the app the browser dragged, until the drag ends", () => {
    target.dispatchEvent(new Event("dragstart"));
    const link = dragEvent("drop", ["text/uri-list", "text/x-moz-url"]);
    target.dispatchEvent(link);
    expect(link.defaultPrevented).toBe(true);
    // The drop ended that drag: a link coming next from another window is left to the browser.
    const next = dragEvent("drop", ["text/uri-list"]);
    target.dispatchEvent(next);
    expect(next.defaultPrevented).toBe(false);
  });
});
