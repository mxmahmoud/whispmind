import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ABOUT_ME_MAX, LOCALES, setLocaleResolver, t, tIn, type AiAboutMe, type Locale } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// "About me" in the account: what is written is kept, what is typed isn't lost, and what is said of where it goes.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { AboutMe, AboutMeLink, useAboutMe } from "../src/ai/AboutMe";

let locale: Locale = "en";
setLocaleResolver(() => locale);

let doc: FakeDocument;
let box: FakeNode;
let kept: AiAboutMe | null;
let refuse: string | null;
let sent: unknown[];
const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  kept = { text: "Likes jazz.", offered: true };
  refuse = null;
  sent = [];
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string } = {}) => {
    if (url !== "/api/ai/about-me") return Response.json({ error: "not_found", message: "Nothing." }, { status: 404 });
    if (init.method !== "PUT") return kept ? Response.json(kept) : Response.json({ error: "forbidden", message: "No." }, { status: 403 });
    const { text } = JSON.parse(init.body!) as { text: string };
    sent.push(text);
    if (refuse) return Response.json({ error: "internal", message: refuse }, { status: 500 });
    kept = { ...kept!, text: text.trim() };
    return Response.json(kept);
  });
});
let leave = async () => {};
afterEach(async () => {
  await leave();
  locale = "en";
  vi.unstubAllGlobals();
});

function Section() {
  const { data, shown } = useAboutMe();
  return shown ? <AboutMe about={data!} /> : <p>Nothing</p>;
}
async function draw(what: React.ReactNode) {
  const { createRoot } = await import("react-dom/client");
  box = doc.body.appendChild(doc.createElement("div"));
  const root = createRoot(box as unknown as Element);
  await React.act(async () => root.render(<QueryClientProvider client={qc}>{what}</QueryClientProvider>));
  await settled();
  leave = async () => {
    await React.act(async () => root.unmount());
    qc.clear();
    leave = async () => {};
  };
}
const field = () => propsOf(box.querySelector("[data-about-me-text]")!);
const type = (value: string) => React.act(async () => field().onChange({ target: { value } }));
const save = async () => {
  await React.act(async () => propsOf(box.querySelector("[data-about-me]")!).onSubmit({ preventDefault() {} }));
  await settled();
};
const status = () => box.all().find((n) => propsOf(n)?.role === "status")!.textContent;

describe("About me", () => {
  it("shows the text, keeps what is typed once saved, and says so", async () => {
    await draw(<Section />);
    expect(field().value).toBe("Likes jazz.");
    expect(field().maxLength).toBe(ABOUT_ME_MAX);
    // Nothing changed: nothing is sent.
    await save();
    expect(sent).toEqual([]);
    await type("Likes jazz, and long walks. ");
    expect(box.textContent).toContain(t("ai.about.left", { count: ABOUT_ME_MAX - 28 }));
    expect(status()).toBe("");
    await save();
    expect(sent).toEqual(["Likes jazz, and long walks. "]);
    expect(field().value).toBe("Likes jazz, and long walks.");
    expect(status()).toBe("Saved.");
    await type("Likes jazz");
    expect(status()).toBe("");
  });

  it("keeps what is typed when it can't be saved", async () => {
    refuse = "The server is full.";
    await draw(<Section />);
    await type("Something new");
    await save();
    expect(field().value).toBe("Something new");
    expect(box.textContent).toContain("The server is full.");
    expect(status()).toBe("");
  });

  it("is there with a service, or with a text to delete, and says in every language where it goes", async () => {
    kept = { text: "", offered: false };
    await draw(<Section />);
    expect(box.textContent).toBe("Nothing");
    await leave();
    kept = null;
    await draw(<Section />);
    expect(box.textContent).toBe("Nothing");
    await leave();
    for (const one of LOCALES) {
      locale = one;
      kept = { text: "Likes jazz.", offered: false };
      await draw(<Section />);
      for (const key of ["ai.about.help", "ai.about.sent", "ai.about.private"] as const) expect(box.textContent).toContain(tIn(one, key));
      await leave();
    }
  });

  it("is linked to from the chat's settings, inside the app", async () => {
    await draw(<AboutMeLink />);
    const link = box.querySelector("[data-about-me-link]")!;
    expect(propsOf(link).href).toBe("/account#about-me");
    const pushed: string[] = [];
    Object.assign(window, { history: { state: null, pushState: (_: unknown, __: string, to: string) => pushed.push(to) } });
    vi.stubGlobal("PopStateEvent", Event);
    await React.act(async () => press(link));
    expect(pushed).toEqual(["/account#about-me"]);
  });
});
