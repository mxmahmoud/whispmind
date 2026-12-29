import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setLocaleResolver, type Locale } from "@whispmind/shared";
import { EditedAt } from "../src/components/EditedAt";
import { FakeDocument, FakeNode } from "./fakeDom";

const NOW = new Date(2027, 3, 4, 14, 30);
let doc: FakeDocument;
let root: { render: (node: React.ReactNode) => void; unmount: () => void };

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW });
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, setTimeout, clearTimeout, setInterval, clearInterval }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body as unknown as Element) as typeof root;
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setLocaleResolver(() => "en");
});
async function draw(at: Date): Promise<FakeNode> {
  await act(async () => root.render(<EditedAt pageId="p1" updatedAt={at.toISOString()} />));
  return doc.body.querySelector("[data-edited-at]")!;
}

it.each<[Locale, string]>([
  ["en", "Edited at 8:58 AM"],
  ["de", "Bearbeitet um 08:58"],
])("says the hour as it is written in the language (%s)", async (language, text) => {
  setLocaleResolver(() => language);
  // Some versions of Node put a narrow space before AM.
  expect((await draw(new Date(2027, 3, 4, 8, 58))).textContent.replace(/\u202f/g, " ")).toBe(text);
});

it("shows by the room of the header, not of the window, which is wider by the sidebar", async () => {
  const classes = (await draw(NOW)).getAttribute("class")!.split(" ");
  expect(classes).toEqual(expect.arrayContaining(["hidden", "@[45rem]:flex"]));
  expect(classes).not.toContain("md:flex");
});

it("makes way for the page's comments, which open over the end of the header", async () => {
  expect((await draw(NOW)).getAttribute("class")!.split(" ")).toContain("[body:has([data-comments-panel])_&]:hidden");
});

it("makes way for the state of the connection, and unless the header is wide for what the person may do with the page", async () => {
  expect((await draw(NOW)).getAttribute("class")!.split(" ")).toEqual(
    expect.arrayContaining(["[header:has([data-sync-status])_&]:hidden", "@max-[56rem]:[header:has([data-page-rights])_&]:hidden"]),
  );
});
