import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiProposalPreview, AiRunProposalView } from "@whispmind/shared";
import { FakeDocument, press, type FakeNode } from "./fakeDom";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
// The dialog as a plain part of the page: the fake page has no layout, focus order or keys (dialogFocus.test.tsx).
vi.mock("../src/ai/Sheet", () => ({
  Sheet: ({ title, children, footer }: { title: string; children: React.ReactNode; footer: React.ReactNode }) => (
    <div data-dialog={title}>
      <div data-body>{children}</div>
      <div data-footer>{footer}</div>
    </div>
  ),
}));

import { ProposalList } from "../src/ai/ProposalList";
import { aiRunKey, refreshPage } from "../src/lib/live";

const proposal: AiRunProposalView = {
  id: "p1",
  seq: 0,
  tool: "update_database_row",
  targetId: "row1",
  place: { kind: "row", id: "row1", title: "Order the soil", icon: null, database: "Garden tasks" },
  summary: "Marks it as done",
  leftOut: null,
  status: "open",
  appliedRef: null,
  added: 0,
  error: null,
  createdAt: "2030-01-01T12:00:00.000Z",
  decidedAt: null,
  waits: [],
  undo: null,
  left: [],
  trust: [],
  stays: [],
};
/** A change that fills an empty cell, or that replaces a value. */
const previewOf = (over: Partial<AiProposalPreview> = {}, replaces = false): AiProposalPreview => ({
  proposal,
  place: proposal.place,
  changes: [
    {
      kind: "cells",
      cells: [{ property: { id: "s", name: "State", type: "text", config: {}, position: 0 }, current: replaces ? "Open" : null, proposed: "Done", effect: replaces ? "replace" : "fill" }],
    },
  ],
  overwrites: replaces ? 1 : 0,
  web: false,
  problem: null,
  revision: "r1",
  ...over,
});
const refused = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

let doc: FakeDocument;
let qc: QueryClient;
let leave = async () => {};
/** What the server is asked, and how it answers. */
let asked: string[];
let server: { preview: () => Response | Promise<Response>; apply: () => Response | Promise<Response>; dismiss: () => Response | Promise<Response> };

beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  asked = [];
  const ok = () => Response.json({ proposal });
  server = { preview: () => Response.json(previewOf()), apply: ok, dismiss: ok };
  vi.stubGlobal("fetch", async (url: string) => {
    const what = url.split("/").at(-1) as keyof typeof server;
    asked.push(what);
    return server[what]();
  });
  qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
});
afterEach(async () => {
  await leave();
  vi.unstubAllGlobals();
});

const settle = () => React.act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function act(fn: () => void) {
  await React.act(async () => fn());
  for (let i = 0; i < 4; i++) await settle();
}

async function open(proposals = [proposal]) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  const root = createRoot(box as unknown as Element);
  await React.act(async () =>
    root.render(
      <QueryClientProvider client={qc}>
        <ProposalList runId="r1" proposals={proposals} />
      </QueryClientProvider>,
    ),
  );
  leave = async () => {
    await React.act(async () => root.unmount());
    qc.clear();
    leave = async () => {};
  };
  const dialog = () => box.querySelector("[data-dialog]");
  const button = (label: string, within: FakeNode | null = box) => within?.all().find((n) => n.nodeName === "BUTTON" && n.textContent === label);
  return { box, dialog, button };
}

describe("a suggestion being decided", () => {
  it("is applied once when its button is pressed twice", async () => {
    const { button, dialog, box } = await open();
    await act(() => {
      press(button("Apply"));
      press(button("Apply"));
    });
    expect(asked).toEqual(["preview", "apply"]);
    expect(dialog()).toBeNull();
    expect(box.textContent).not.toContain("already applied");
    // Once that is over, it can be decided again (as after an error).
    await act(() => press(button("Dismiss")));
    expect(asked).toEqual(["preview", "apply", "dismiss"]);
  });

  it("isn't dismissed while it is being applied, in its preview", async () => {
    server.preview = () => Response.json(previewOf({}, true));
    const { button, dialog } = await open();
    await act(() => press(button("Preview")));
    await act(() => {
      press(button("Apply and replace", dialog()));
      press(button("Dismiss", dialog()));
    });
    expect(asked).toEqual(["preview", "apply"]);
    expect(dialog()).toBeNull();
  });

  it("was decided in another tab: that is shown, not told as an error", async () => {
    const read = vi.spyOn(qc, "invalidateQueries");
    server.apply = server.dismiss = () => refused(409, "proposal_decided", "Already decided.");
    const { button, box, dialog } = await open();
    await act(() => press(button("Preview")));
    await act(() => press(button("Apply", dialog())));
    expect(dialog()).toBeNull();
    expect(box.textContent).not.toContain("Already decided.");
    expect(read).toHaveBeenCalledWith({ queryKey: aiRunKey("r1") });
    await act(() => press(button("Dismiss")));
    expect(box.textContent).not.toContain("Already decided.");
  });

  it("is shown again when something changed since, with one message about it beside the buttons", async () => {
    server.preview = () => Response.json(previewOf({}, true));
    server.apply = () => refused(409, "proposal_changed", "Something has changed.");
    const { button, box, dialog } = await open();
    await act(() => press(button("Preview")));
    await act(() => press(button("Apply and replace", dialog())));
    expect(asked).toEqual(["preview", "apply", "preview"]);
    const footer = dialog()!.querySelector("[data-footer]")!;
    expect(footer.textContent).toContain("changed");
    expect(footer.querySelectorAll("[role]").map((n) => n.getAttribute("role"))).toEqual(["alert"]);
    expect(box.textContent).not.toContain("Something has changed.");

    // Any other refusal is said as it is.
    server.apply = () => refused(500, "internal", "The server failed.");
    await act(() => press(button("Apply and replace", dialog())));
    expect(footer.textContent).toContain("The server failed.");
  });

  it("leaves the open pages and databases to what the server tells every tab", async () => {
    const read = vi.spyOn(qc, "invalidateQueries");
    const { button } = await open();
    await act(() => press(button("Apply")));
    expect(read.mock.calls.map(([filter]) => filter)).toEqual([{ queryKey: aiRunKey("r1") }]);
    read.mockClear();
    void refreshPage(qc, "row1");
    // A row open as a page reads its cells as a row, not as a database.
    expect(read.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([["page", "row1"], ["database-row", "row1"], ["database", "row1"]]);
  });
});

describe("the preview of a suggestion", () => {
  it("has its buttons outside what scrolls", async () => {
    const { button, dialog } = await open();
    await act(() => press(button("Preview")));
    const [body, footer] = [dialog()!.querySelector("[data-body]"), dialog()!.querySelector("[data-footer]")];
    for (const label of ["Close", "Dismiss", "Apply"]) {
      expect(button(label, footer)).toBeDefined();
      expect(button(label, body)).toBeUndefined();
    }
  });

  it("can't be applied without its place, nor once it was refused", async () => {
    server.preview = () => Response.json(previewOf({ proposal: { ...proposal, place: null }, place: null, problem: "Gone." }));
    const gone = await open([{ ...proposal, place: null }]);
    await act(() => press(gone.button("Preview")));
    expect(gone.button("Apply")).toBeUndefined();
    expect(gone.button("Dismiss", gone.dialog())).toBeDefined();
    expect(gone.dialog()!.textContent).toContain("Gone.");
    await leave();

    const failed = { ...proposal, status: "failed" as const, error: "Refused." };
    server.preview = () => Response.json(previewOf({ proposal: failed }));
    const partly = await open([failed]);
    await act(() => press(partly.button("Preview")));
    expect(partly.dialog()!.textContent).toContain("Refused.");
    for (const label of ["Apply", "Dismiss"]) expect(partly.button(label)).toBeUndefined();
  });
});
