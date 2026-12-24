import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/core";
import { t } from "@whispmind/shared";
import { insertFiles } from "../src/editor/upload";

// The app's dialogs draw in a page these tests don't have: here a message stays open until the test closes it.
const alerts = vi.hoisted(() => ({ shown: [] as string[], close: [] as Array<() => void> }));
vi.mock("../src/lib/confirm", () => ({
  showAlert: (message: string) =>
    new Promise<void>((resolve) => {
      alerts.shown.push(message);
      alerts.close.push(resolve);
    }),
}));

/** The server: a file whose name starts with "big" is refused as too large, the others are kept. */
const upload = vi.fn(async (_url: string, init: RequestInit) => {
  const file = (init.body as FormData).get("file") as File;
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (file.name.startsWith("big")) return new Response(JSON.stringify({ error: "too_large", message: "File too large" }), { status: 413, headers });
  const attachment = { id: file.name, filename: file.name, mimeType: "image/png", size: file.size, url: `/files/${file.name}` };
  return new Response(JSON.stringify({ attachment }), { status: 201, headers });
});

/** An editor that notes the images put in, by name. */
const editorNoting = (inserted: string[]) => {
  type Content = Array<{ attrs?: { alt?: string } }>;
  const chain = {
    focus: () => chain,
    insertContent: (content: Content) => (inserted.push(content[0]!.attrs!.alt!), chain),
    insertContentAt: (_pos: number, content: Content) => (inserted.push(content[0]!.attrs!.alt!), chain),
    run: () => true,
  };
  return { isDestroyed: false, chain: () => chain };
};

const png = (name: string) => new File(["x"], name, { type: "image/png" });
/** Lets the uploads under way go as far as they can. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("files put in the page", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", upload);
    upload.mockClear();
    alerts.shown.length = 0;
    alerts.close.length = 0;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("go in one after the other, the next one waiting until the message about one that failed is closed", async () => {
    const inserted: string[] = [];
    const done = insertFiles(editorNoting(inserted) as unknown as Editor, "page", [png("a.png"), png("big.png"), png("c.png")]);
    await vi.waitFor(() => expect(alerts.shown).toHaveLength(1));
    expect(alerts.shown[0]).toContain("big.png");
    await settle();
    // Nothing is uploaded nor put in the page behind the message while it is open.
    expect(upload).toHaveBeenCalledTimes(2);
    expect(inserted).toEqual(["a.png"]);
    alerts.close[0]!();
    await done;
    expect(inserted).toEqual(["a.png", "c.png"]);
  });

  it("stop when the page was left while a message was open", async () => {
    const inserted: string[] = [];
    const editor = editorNoting(inserted);
    const done = insertFiles(editor as unknown as Editor, "page", [png("big.png"), png("b.png")]);
    await vi.waitFor(() => expect(alerts.shown).toHaveLength(1));
    editor.isDestroyed = true;
    alerts.close[0]!();
    await done;
    expect(upload).toHaveBeenCalledTimes(1);
    expect(inserted).toEqual([]);
  });

  /** What the app says when nothing but `answer` comes of an upload. */
  const saidAfter = async (answer: () => Promise<Response>) => {
    vi.stubGlobal("fetch", answer);
    const inserted: string[] = [];
    const done = insertFiles(editorNoting(inserted) as unknown as Editor, "page", [png("a.png")]);
    await vi.waitFor(() => expect(alerts.shown).toHaveLength(1));
    alerts.close[0]!();
    await done;
    expect(inserted).toEqual([]);
    return alerts.shown[0];
  };

  it("say that the app is offline when there is no network, and not what the browser says of it", async () => {
    const said = await saidAfter(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(said).toBe(t("editor.uploadFailed", { name: "a.png", error: t("offline.unavailable") }));
  });

  it("say the status when a proxy refuses a file with a page of its own", async () => {
    const said = await saidAfter(async () => new Response("<h1>413 Request Entity Too Large</h1>", { status: 413, headers: { "content-type": "text/html" } }));
    expect(said).toBe(t("editor.uploadFailed", { name: "a.png", error: "Error 413" }));
  });
});
