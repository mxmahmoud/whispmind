import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";

// What the import from files says when its upload fails. It sends the files by itself, to follow their progress, and has
// to tell an answer of the server from one of something in between as every other request does (lib/api.ts).

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { FileImport } from "../src/components/FileImport";
import { press, propsOf } from "./fakeDom";
import { drawApp, find, pass, says, setup, teardown } from "./liveStandIn";

/** What comes back for the upload: a status, a type and a text, or nothing at all. */
let answer: { status: number; type?: string; text?: string } | null;
/** The fields of each upload, in order. */
const sent: string[][][] = [];
class FakeUpload {
  status = 0;
  responseText = "";
  upload = {};
  onload = () => {};
  onerror = () => {};
  open() {}
  send(form: FormData) {
    sent.push([...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : v.name]));
    setTimeout(() => {
      if (!answer) return this.onerror();
      this.status = answer.status;
      this.responseText = answer.text ?? "";
      this.onload();
    }, 5);
  }
  getResponseHeader = (name: string) => (name.toLowerCase() === "content-type" ? (answer?.type ?? null) : null);
}

beforeEach(async () => {
  setup();
  vi.stubGlobal("XMLHttpRequest", FakeUpload);
  await drawApp(<FileImport workspaceId="w1" />);
});
afterEach(teardown);

const startButton = () => find("div")!.querySelectorAll("button").find((b) => b.textContent === t("fileImport.start"));
/** Chooses a file and starts the import. Returns what the page says then. */
async function importFile() {
  act(() => void propsOf(find("input")!).onChange({ target: { files: [new File(["# Ideas"], "ideas.md")], value: "" } }));
  act(() => press(startButton()));
  await pass(100);
  return says();
}

const AWAY = t("offline.unavailable");
const JSON_TYPE = "application/json; charset=utf-8";
const PAGE = { type: "text/html; charset=utf-8", text: "<h1>Sign in to the proxy</h1>" };

describe("an import from files whose upload fails", () => {
  it.each<[string, typeof answer]>([
    ["nothing answers", null],
    ["a proxy says 502 for it", { status: 502, type: "text/html", text: "<h1>502 Bad Gateway</h1>" }],
    ["a proxy says 503, without a word", { status: 503 }],
    ["a proxy says 504 in a form of its own", { status: 504, type: JSON_TYPE, text: '{"message":"Gateway Timeout"}' }],
    ["a proxy answers with a page of its own", { status: 200, ...PAGE }],
  ])("says that the server can't be reached when %s", async (_, given) => {
    answer = given;
    const said = await importFile();
    expect(said).toContain(AWAY);
    expect(said).not.toContain("Error ");
    // It can be tried again, with the file still chosen.
    expect(said).toContain("ideas.md");
    expect(propsOf(startButton()).disabled).toBe(false);
  });

  it.each<[string, NonNullable<typeof answer>, string]>([
    ["the server refuses it", { status: 400, type: JSON_TYPE, text: '{"error":"invalid_input","message":"Nothing to import"}' }, "Nothing to import"],
    ["the server itself says 502", { status: 502, type: JSON_TYPE, text: '{"error":"import_failed","message":"The file could not be fetched"}' }, "The file could not be fetched"],
    ["a proxy finds it too large", { status: 413, ...PAGE }, "Error 413"],
  ])("says why when %s", async (_, given, why) => {
    answer = given;
    const said = await importFile();
    expect(said).toContain(why);
    expect(said).not.toContain(AWAY);
  });
});

it("says of the files whose they are, before them, only once the person has", async () => {
  answer = { status: 400, type: JSON_TYPE, text: '{"error":"invalid_input","message":"Nothing to import"}' };
  sent.length = 0;
  await importFile();
  const tick = find("div")!.querySelectorAll("[data-own-words]")[0]!.all().find((n) => n.nodeName === "INPUT")!;
  act(() => void propsOf(tick).onChange({ target: { checked: true } }));
  act(() => press(startButton()));
  await pass(100);
  expect(sent).toEqual([
    [["workspaceId", "w1"], ["files", "ideas.md"]],
    [["workspaceId", "w1"], ["own", "true"], ["files", "ideas.md"]],
  ]);
});
