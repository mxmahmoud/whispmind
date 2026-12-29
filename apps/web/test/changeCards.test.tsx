import * as React from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDateString, intlLocale, LOCALES, setLocaleResolver, t, type AiOwnRun, type AiSpaceTrust, type AiStays, type AiProposalCell, type AiProposalChange, type AiProposalPreview, type AiRunProposalView, type Locale, type PublicUser } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// What a quick answer changed or would change, as cards under it: what they say, Undo and Redo, Apply and Dismiss, why one
// waits, the offer to have changes made at once, and the list of the last days in the account.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/ai/Sheet", () => ({ Sheet: ({ title, children }: { title: string; children: React.ReactNode }) => <div data-dialog={title}>{children}</div> }));
vi.mock("../src/lib/session", async () => {
  const { useQuery } = await import("@tanstack/react-query");
  return { useSession: () => ({ user: useQuery<PublicUser | null>({ queryKey: ["me"], queryFn: () => null, enabled: false }).data ?? null }) };
});

import { aiRunsApi } from "../src/ai/api";
import { MyAiActivity, useAiActivity } from "../src/ai/AiActivity";
import { ApplyAtOnce } from "../src/ai/ApplyAtOnce";
import { ChangeCards } from "../src/ai/ChangeCards";
import { changeLine, changeText } from "../src/ai/changeText";
import { ProposalList } from "../src/ai/ProposalList";
import { RunMode, StepsButton } from "../src/ai/RunMode";
import { aiRunKey } from "../src/lib/live";

let locale: Locale = "en";
setLocaleResolver(() => locale);

const shopping = { kind: "database", id: "d1", title: "Shopping", icon: null } as const;
const dentist = { kind: "row", id: "r1", title: "Dentist", icon: null, database: "Appointments" } as const;
const cell = (name: string, type: string, current: unknown, proposed: unknown, effect: string) => ({ property: { id: name, name, type, config: {}, position: 0 }, current, proposed, effect }) as AiProposalCell;
const row = (title: string, ...more: AiProposalCell[]): AiProposalChange => ({ kind: "row", cells: [cell("Name", "title", null, title, "fill"), ...more], markdown: "" });

function change(id: string, over: Partial<AiRunProposalView> = {}, rest: Partial<AiProposalPreview> = {}): AiProposalPreview {
  const status = over.status ?? "applied";
  const place = rest.place === undefined ? shopping : rest.place;
  const proposal: AiRunProposalView = {
    id,
    seq: 0,
    tool: "add_database_row",
    targetId: "d1",
    place,
    summary: "",
    leftOut: null,
    status,
    appliedRef: null,
    added: 0,
    error: null,
    createdAt: "2030-01-01T12:00:00.000Z",
    decidedAt: status === "applied" ? "2030-01-01T12:00:00.000Z" : null,
    waits: [],
    undo: status === "applied" ? "ready" : null,
    left: [],
    trust: [],
    stays: [],
    ...over,
  };
  return { proposal, changes: [row("Milk"), row("Bread")], overwrites: 0, web: false, problem: null, revision: `r-${id}`, ...rest, place };
}
const moved = (over: Partial<AiRunProposalView> = {}, rest: Partial<AiProposalPreview> = {}) =>
  change("p1", { tool: "update_database_row", targetId: "r1", ...over }, { place: dentist, changes: [{ kind: "cells", cells: [cell("Time", "text", "9:00", "15:00", "replace")] }], ...rest });

const reminder = (over: Partial<AiRunProposalView> = {}, rest: Partial<AiProposalPreview> = {}) =>
  change("p1", { tool: "add_reminder", targetId: null, appliedRef: "n1", ...over }, { place: null, changes: [{ kind: "reminder", text: "Call the plumber", date: "2030-01-08T08:00" }], ...rest });

describe("the line of a change", () => {
  afterEach(() => void (locale = "en"));
  /** The line as an interface in that language words it. */
  const changeTextIn = (language: Locale, of: AiProposalPreview) => {
    locale = language;
    try {
      return changeText(of);
    } finally {
      locale = "en";
    }
  };
  it("says what was done, or what would be, and links to the place or to what was made", () => {
    expect(changeLine(change("p1"))).toEqual({ before: "Added to ", link: "Shopping", href: "/page/d1", after: ": Milk, Bread" });
    expect(changeText(change("p1", { status: "open" }))).toBe("Add to Shopping: Milk, Bread");
    expect(changeText(change("p1", {}, { changes: ["1", "2", "3", "4", "5", "6", "7"].map((n) => row(n)) }))).toBe("Added to Shopping: 1, 2, 3, 4, 5 +2");
    expect(changeText(moved())).toBe("Changed: Dentist (Appointments)");
    const space = { kind: "space", id: "w1", title: "Home", icon: null } as const;
    const made = change("p1", { tool: "create_page", appliedRef: "n1" }, { place: space, changes: [{ kind: "page", title: "Packing", icon: null, markdown: "" }] });
    expect(changeLine(made)).toEqual({ before: "New page in Home: ", link: "Packing", href: "/page/n1", after: "" });
    // Taken back, it is in the trash: there is nothing to open.
    expect(changeLine({ ...made, proposal: { ...made.proposal, undo: "undone" } }).href).toBeNull();
    const trashed = change("p1", { tool: "trash_row" }, { place: null, changes: [{ kind: "trash", title: "Old list", icon: null, what: "page" }] });
    expect(changeLine(trashed)).toEqual({ before: "Moved to the trash: ", link: "Old list", href: null, after: "" });
    // Its place is gone, or a later server knows a change this app doesn't.
    expect(changeText(change("p1", { summary: "Adds milk" }, { place: null }))).toBe("Add rows: Adds milk");
    expect(changeText(change("p1", { tool: "paint_page", summary: "Paints it" }))).toBe("Change: Paints it");
  });

  it("names the day of a row after its title, so that rows of the same name can be told apart", () => {
    const yoga = (date: string) => ({ kind: "row", id: "r1", title: "Yoga", icon: null, database: "Classes", date }) as const;
    expect(changeText(moved({}, { place: yoga("2030-01-10T18:00") }))).toBe(`Changed: Yoga, ${formatDateString("2030-01-10T18:00")} (Classes)`);
    expect(changeText(moved({}, { place: yoga("2030-01-17") }))).toBe("Changed: Yoga, Jan 17, 2030 (Classes)");
    // The link is the row with its day, and a row that is shared without its database is named so too.
    expect(changeLine(moved({ status: "open" }, { place: { kind: "row", id: "r1", title: "Yoga", icon: null, date: "2030-01-17" } }))).toEqual({ before: "Change: ", link: "Yoga, Jan 17, 2030", href: "/page/r1", after: "" });
    locale = "de";
    expect(changeText(moved({}, { place: yoga("2030-01-17") }))).toBe("Geändert: Yoga, 17. Jan. 2030 (Classes)");
  });

  it("is worded in the language asked for, whatever the interface speaks", () => {
    // Somebody reads English and speaks German: the voice names the change in German, the card beside it stays English.
    expect(changeText(change("p1"), "de")).toBe("Zu Shopping hinzugefügt: Milk, Bread");
    expect(changeText(change("p1"))).toBe("Added to Shopping: Milk, Bread");
    expect(changeLine(change("p1", { status: "open" }), "fr")).toEqual({ before: "Ajouter à ", link: "Shopping", href: "/page/d1", after: "\u00a0: Milk, Bread" });
    // The day of a row is written as that language writes it, and what has no title is named in it.
    const yoga = { kind: "row", id: "r1", title: "Yoga", icon: null, database: "Classes", date: "2030-01-17" } as const;
    expect(changeText(moved({}, { place: yoga }), "de")).toBe("Geändert: Yoga, 17. Jan. 2030 (Classes)");
    expect(changeText(moved({}, { place: { ...yoga, title: "" } }), "de")).toBe("Geändert: Ohne Titel, 17. Jan. 2030 (Classes)");
    expect(changeText(change("p1", {}, { changes: [row("")] }), "de")).toBe("Zu Shopping hinzugefügt: Ohne Titel");
    // What only its kind is known of, and what is there already.
    expect(changeText(change("p1", { tool: "paint_page", summary: "Paints it" }), "de")).toBe("Änderung: Paints it");
    const same = [{ kind: "cells" as const, cells: [cell("Time", "text", "15:00", "15:00", "same")] }];
    expect(changeText(moved({ status: "open" }, { changes: same }), "it")).toBe(changeTextIn("it", moved({ status: "open" }, { changes: same })));
    // The language of the interface is the same as none.
    expect(changeLine(change("p1"), "en")).toEqual(changeLine(change("p1")));
  });

  it("names a reminder with its day and its time, that of a day alone too, and opens its note", () => {
    expect(changeLine(reminder())).toEqual({ before: `Reminder set for ${formatDateString("2030-01-08T08:00")}: `, link: "Call the plumber", href: "/page/n1", after: "" });
    expect(changeText(reminder({ status: "open", appliedRef: null }))).toBe(`Remind you on ${formatDateString("2030-01-08T08:00")}: Call the plumber`);
    expect(changeText(reminder({}, { changes: [{ kind: "reminder", text: "Call the plumber", date: "2030-01-08" }] }))).toBe(`Reminder set for ${formatDateString("2030-01-08T09:00")}: Call the plumber`);
    expect(changeLine(reminder({ undo: "undone" })).href).toBeNull();
    expect(changeText(reminder(), "de")).toBe(`Erinnerung für ${formatDateString("2030-01-08T08:00", intlLocale("de"))} gesetzt: Call the plumber`);
  });

  it("says of a change to values that are already there that it is so already", () => {
    const same = [{ kind: "cells" as const, cells: [cell("Time", "text", "15:00", "15:00", "same"), cell("Room", "text", null, null, "same")] }];
    // Nothing was written, so there is nothing to undo either.
    expect(changeText(moved({ undo: null, decidedAt: new Date(Date.now()).toISOString() }, { changes: same }))).toBe("Already so: Dentist (Appointments)");
    expect(changeText(moved({ status: "open" }, { changes: same }))).toBe("Already so: Dentist (Appointments)");
    // What it wrote is no longer known after 30 days, and one cell is enough for a change.
    expect(changeText(moved({ undo: null, decidedAt: "2020-01-01T12:00:00.000Z" }, { changes: same }))).toBe("Changed: Dentist (Appointments)");
    expect(changeText(moved({}, { changes: [{ kind: "cells", cells: [...same[0]!.cells, cell("Day", "text", "Mo", "Tu", "replace")] }] }))).toBe("Changed: Dentist (Appointments)");
  });

  it("keeps the words of each language around the link", () => {
    const lines = LOCALES.map((l) => ((locale = l), changeText(change("p1"))));
    expect(new Set(lines).size).toBe(LOCALES.length);
    for (const line of lines) expect(line).toMatch(/Shopping.*Milk, Bread|Shopping.*Milk\u2069، \u2068Bread/);
    for (const line of lines) expect(line).not.toMatch(/[{}\u0001]/);
  });
});

let doc: FakeDocument;
let qc: QueryClient;
let box: FakeNode;
let leave = async () => {};
/** The changes as the server has them, and what it is asked. */
let server: { changes: AiProposalPreview[]; refuse: Record<string, Response>; lose: "nothing" | "reply" | "all"; spaces: AiSpaceTrust[]; me: Partial<PublicUser>; runs: AiOwnRun[] };
let asked: { path: string; body?: unknown }[];
let clock: number;

beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  server = { changes: [], refuse: {}, lose: "nothing", spaces: [], me: { id: "u1", applyAiChanges: false }, runs: [] };
  asked = [];
  clock = 1_900_000_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => clock);
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string } = {}) => {
    const path = url.replace(/^\/api/, "");
    if (server.lose === "all") throw new TypeError("network error");
    const res = await answered(path, init);
    // The server has done what was asked, and nobody hears of it. It is away from then on, until the test says otherwise.
    if (server.lose === "reply" && init.method && init.method !== "GET") {
      server.lose = "all";
      throw new TypeError("network error");
    }
    return res;
  });
  const answered = async (path: string, init: { method?: string; body?: string }): Promise<Response> => {
    if (init.method && init.method !== "GET") asked.push({ path, ...(init.body ? { body: JSON.parse(init.body) as unknown } : {}) });
    if (server.refuse[path]) return server.refuse[path]!.clone();
    const [, , , , pid, what] = /^\/ai\/runs\/(\w+)(\/(proposals)\/(\w+))?\/(\w+)$/.exec(path) ?? [];
    const set = (id: string | undefined, over: Partial<AiRunProposalView>) => {
      server.changes = server.changes.map((c) => (!id || c.proposal.id === id ? { ...c, proposal: { ...c.proposal, ...over } } : c));
      return id ? { proposal: server.changes.find((c) => c.proposal.id === id)!.proposal } : { changes: server.changes, left: [] };
    };
    if (path === "/auth/me") return Response.json({ user: (server.me = { ...server.me, ...(JSON.parse(init.body!) as object) }) });
    const space = /^\/ai\/spaces\/(\w+)$/.exec(path)?.[1];
    if (space) server.spaces = server.spaces.map((s) => (s.id === space ? { ...s, ...(JSON.parse(init.body!) as { trusted: boolean }) } : s));
    if (path.startsWith("/ai/spaces")) return Response.json({ spaces: server.spaces });
    if (what === "trash") return Response.json(set(pid, { undo: "undone", left: [], stays: [] }));
    if (path === "/ai/info") return Response.json({ available: true, usage: { open: 0, openMax: 3, usedDay: 0, perDay: 20, usedHour: 0, perHour: 10 } });
    if (path.startsWith("/ai/runs?")) return Response.json({ runs: server.runs });
    if (path.startsWith("/ai/changes")) return Response.json({ changes: server.changes.map((c) => ({ answer: "a1", via: "quick", question: "Add milk and bread", proposal: c.proposal })) });
    if (path === "/ai/runs/a1") return Response.json({ run: { id: "a1" }, proposals: server.changes.map((c) => c.proposal), runsOn: true });
    if (what === "preview") return Response.json(server.changes.find((c) => c.proposal.id === pid));
    if (what === "changes") return Response.json({ changes: server.changes });
    if (what === "apply") return Response.json(set(pid, { status: "applied", undo: "ready", waits: [] }));
    if (what === "dismiss") return Response.json(set(pid, { status: "dismissed", waits: [] }));
    if (what === "undo") return Response.json(set(pid, { undo: "undone" }));
    if (what === "redo") return Response.json(set(pid, { undo: "redone" }));
    throw new Error(`nothing answers ${path}`);
  };
  qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(async () => {
  await leave();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function draw(what: React.ReactNode) {
  const { createRoot } = await import("react-dom/client");
  qc.setQueryData(["me"], server.me);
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
const cards = async (changes: AiProposalPreview[]) => {
  server.changes = changes;
  await draw(<ChangeCards answer="a1" changes={changes} />);
};
const button = (label: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent === label);
/** A press a while after the last one, not the second of a double click. */
const click = async (label: string) => {
  clock += 1000;
  await React.act(async () => press(button(label)));
  await settled();
};

/** The server can be reached again, and the browser says so. */
const back = async () => {
  server.lose = "nothing";
  await React.act(async () => void window.dispatchEvent(new Event("online")));
  await settled();
};

describe("the changes under a quick answer", () => {
  it("shows what was done, takes it back with one press and makes it again with another, on the same button", async () => {
    await cards([change("p1")]);
    expect(box.querySelector("[data-ai-change-line]")!.textContent).toBe("Added to Shopping: Milk, Bread");
    expect(propsOf(box.querySelector("[data-ai-change-line]")!.querySelector("a")!).href).toBe("/page/d1");
    const turn = button("Undo")!;
    turn.focus();
    await click("Undo");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/undo" }]);
    expect(box.textContent).toContain("Undone");
    expect(button("Redo")).toBe(turn);
    expect(doc.activeElement).toBe(turn);
    await click("Redo");
    // The last time: no button any more, and the focus stays with the change.
    expect(box.textContent).toContain("Done again");
    expect([button("Undo"), button("Redo")]).toEqual([undefined, undefined]);
    expect(doc.activeElement.getAttribute("data-ai-undo")).toBe("redone");
    // One change needs no button for all.
    expect(box.querySelector("[data-ai-turn]")).toBeNull();
  });

  it("does one thing at a double click: the second press doesn't make again what the first took back", async () => {
    await cards([change("p1")]);
    await React.act(async () => (press(button("Undo")), press(button("Undo"))));
    // Right after it was drawn.
    expect(asked).toEqual([]);
    clock += 1000;
    await React.act(async () => (press(button("Undo")), press(button("Undo"), 2)));
    await settled();
    clock += 150;
    await React.act(async () => press(button("Redo"), 2));
    await settled();
    expect(asked.map((a) => a.path)).toEqual(["/ai/runs/a1/proposals/p1/undo"]);
    await click("Redo");
    expect(asked).toHaveLength(2);
    await leave();

    // Undo stands where Apply stood.
    asked = [];
    await cards([change("p1", { status: "open", waits: ["off"] })]);
    await React.act(async () => (press(button("Apply")), press(button("Apply"), 2)));
    await settled();
    clock += 150;
    await React.act(async () => press(button("Undo"), 2));
    await settled();
    expect(asked.map((a) => a.path)).toEqual(["/ai/runs/a1/proposals/p1/apply"]);
  });

  it("names the other cells of one new row, and only the rows of several", async () => {
    await cards([change("p1", {}, { changes: [row("Dentist", cell("Time", "text", null, "15:00", "fill"))] })]);
    expect(box.textContent).toContain("Added to Shopping: DentistTime:15:00");
    expect(box.querySelector("del")).toBeNull();
    expect(button("Details")).toBeUndefined();
    await leave();
    await cards([change("p1", {}, { changes: [row("Dentist", cell("Time", "text", null, "15:00", "fill")), row("Bank")] })]);
    expect(box.textContent).not.toContain("15:00");
    await click("Details");
    expect(box.querySelector("[data-dialog]")!.textContent).toContain("15:00");
  });

  it("shows what a cell held and what it holds now, and names what could not be taken back", async () => {
    await cards([moved({ undo: "undone", left: ["Time", "Room"] })]);
    const [was, is] = [box.querySelector("del")!, box.querySelector("dd")!];
    expect(was.textContent).toBe("9:00");
    expect(is.textContent).toBe("9:00 →  becomes 15:00");
    // Each reads by itself: between two Latin values, the arrow of an interface from right to left would point at the old one.
    expect(box.all().flatMap((n) => (n.nodeName === "BDI" ? [n.textContent] : []))).toEqual(["9:00", "15:00"]);
    expect(box.querySelector("[data-ai-left]")!.textContent).toBe("This stayed as it was: Time, Room.");
  });

  it("takes several changes back together, or each alone", async () => {
    await cards([change("p1"), change("p2", {}, { changes: [row("Eggs")] })]);
    expect(box.all().filter((n) => n.nodeName === "BUTTON" && n.textContent === "Undo")).toHaveLength(2);
    await click("Undo all");
    expect(asked).toEqual([{ path: "/ai/runs/a1/undo" }]);
    expect(button("Undo")).toBeUndefined();
    expect(button("Redo all")).toBeTruthy();
    await click("Redo");
    expect(asked[1]).toEqual({ path: "/ai/runs/a1/proposals/p1/redo" });
    // One is left to be made again: its own button is enough.
    expect(button("Redo all")).toBeUndefined();
    expect(button("Redo")).toBeTruthy();
  });

  it("says why it can't be undone, as the server words it", async () => {
    await cards([change("p1")]);
    server.refuse["/ai/runs/a1/proposals/p1/undo"] = Response.json({ error: "proposal_undone", message: "This was undone already." }, { status: 409 });
    await click("Undo");
    expect(box.textContent).toContain("This was undone already.");
  });

  it("reads again what became of it when the answer to a press was lost, and leaves no error behind", async () => {
    await cards([change("p1", { status: "open", waits: ["off"] })]);
    server.lose = "reply";
    await click("Apply");
    // Applied, for all the server knows; here nobody knows yet, and no press is taken meanwhile.
    expect(box.textContent).toContain("The connection broke. Checking whether this was done…");
    expect(box.textContent).not.toContain("offline");
    await click("Apply");
    await click("Dismiss");
    expect(asked).toHaveLength(1);
    await back();
    expect(box.textContent).toContain("Added to Shopping: Milk, Bread");
    expect(box.textContent).not.toMatch(/connection|offline/);

    server.lose = "reply";
    await click("Undo");
    expect(box.textContent).toContain("Checking whether this was done…");
    await click("Undo");
    expect(asked).toHaveLength(2);
    await back();
    expect(box.textContent).toContain("Undone");
    expect(box.textContent).not.toMatch(/connection|offline/);
    server.lose = "reply";
    await click("Redo");
    await back();
    expect(box.textContent).toContain("Done again");
    expect(box.textContent).not.toMatch(/connection|offline/);
    expect(asked.map((a) => a.path.split("/").at(-1))).toEqual(["apply", "undo", "redo"]);
  });

  it("offers a press again that never arrived, and says nothing of a connection that is back", async () => {
    await cards([change("p1"), change("p2")]);
    server.lose = "all";
    await click("Undo all");
    expect(box.textContent).toContain("Checking whether this was done…");
    expect(asked).toEqual([]);
    await back();
    expect(box.textContent).not.toMatch(/connection|offline/);
    await click("Undo all");
    expect(asked).toEqual([{ path: "/ai/runs/a1/undo" }]);
    expect(button("Redo all")).toBeTruthy();
  });

  it("lets go of an old error once the change is in another state", async () => {
    await cards([change("p1")]);
    server.refuse["/ai/runs/a1/proposals/p1/undo"] = Response.json({ error: "proposal_undone", message: "This was undone already." }, { status: 409 });
    await click("Undo");
    server.changes = [change("p1", { undo: "undone" })];
    await React.act(async () => void qc.invalidateQueries({ queryKey: aiRunKey("a1") }));
    await settled();
    expect(box.textContent).toContain("Undone");
    expect(box.textContent).not.toContain("This was undone already.");
    await leave();

    // Sent twice by a browser whose connection broke, the second one is refused, after the live event told of the first.
    server.refuse["/ai/runs/a1/undo"] = server.refuse["/ai/runs/a1/proposals/p1/undo"]!.clone();
    const answers = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: { method?: string }) => {
      if (init?.method === "POST") {
        await qc.invalidateQueries({ queryKey: aiRunKey("a1") });
        await new Promise((r) => setTimeout(r, 0));
      }
      return answers(url, init as RequestInit);
    });
    await cards([change("p1"), change("p2")]);
    server.changes = [change("p1", { undo: "undone" }), change("p2")];
    await click("Undo");
    expect(box.textContent).toContain("Undone");
    expect(box.textContent).not.toContain("This was undone already.");
    await leave();
    await cards([change("p1"), change("p2")]);
    server.changes = server.changes.map((c) => ({ ...c, proposal: { ...c.proposal, undo: "undone" } }));
    await click("Undo all");
    expect(button("Redo all")).toBeTruthy();
    expect(box.textContent).not.toContain("This was undone already.");
  });

  it("waits for a press, applies exactly what it shows, and keeps the focus with the change", async () => {
    await cards([moved({ status: "open", waits: ["off"] }, { overwrites: 1 })]);
    expect(box.textContent).toContain("Change: Dentist (Appointments)");
    // Something would be lost: the button says so.
    await click("Apply and replace");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/apply", body: { revision: "r-p1" } }]);
    expect(box.textContent).toContain("Changed: Dentist (Appointments)");
    expect(button("Undo")).toBeTruthy();
    expect(doc.activeElement.getAttribute("data-ai-change")).toBe("applied");
  });

  it("asks to look again when things have changed since, and shows them as they are now", async () => {
    await cards([moved({ status: "open", waits: ["off"] }, { overwrites: 1 })]);
    server.refuse["/ai/runs/a1/proposals/p1/apply"] = Response.json({ error: "proposal_changed", message: "Changed." }, { status: 409 });
    server.changes = [moved({ status: "open", waits: ["off"] }, { overwrites: 1, revision: "r-new", changes: [{ kind: "cells", cells: [cell("Time", "text", "11:00", "15:00", "replace")] }] })];
    await click("Apply and replace");
    expect(box.textContent).toContain("Check it again before applying.");
    expect(box.querySelector("del")!.textContent).toBe("11:00");
    server.refuse = {};
    await click("Apply and replace");
    expect(asked.at(-1)!.body).toEqual({ revision: "r-new" });
  });

  it("is dismissed, and can't be applied when something is in the way", async () => {
    await cards([change("p1", { status: "open", waits: ["off", "problem"] }, { problem: "The page is locked." }), change("p2", { status: "open", waits: ["off"] })]);
    expect(box.textContent).toContain("The page is locked.");
    expect(button("Apply")!.hasAttribute("disabled")).toBe(true);
    await click("Dismiss");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/dismiss" }]);
    expect(box.querySelector("[data-ai-change='dismissed']")!.textContent).toContain("Dismissed");
  });

  it("asks about what is there already whether it is wanted twice", async () => {
    const twice = change("p1", { status: "open", waits: ["there"] }, { changes: [row("Milk")] });
    await cards([twice, change("p2", {}, { changes: [row("Bread")] })]);
    expect(changeText(twice)).toBe("Already in Shopping: Milk");
    expect(box.querySelector("[data-ai-waits]")!.textContent).toBe(`Waits for your press. ${t("ai.waits.there")}`);
    expect([button("Apply"), box.querySelector("[data-ai-at-once-offer]")]).toEqual([undefined, null]);
    await click("Add again");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/apply", body: { revision: "r-p1" } }]);
    // Trusting a space would change nothing about that.
    const trust = [{ id: "w1", name: "Household" }];
    await leave();
    server.me.applyAiChanges = true;
    await cards([change("p1", { status: "open", waits: ["there", "untrusted"], trust })]);
    expect(box.querySelector("[data-ai-trust-offer]")).toBeNull();
    // Decided, it reads like any other.
    expect(changeText({ ...twice, proposal: { ...twice.proposal, status: "applied", waits: [] } })).toBe("Added to Shopping: Milk");
  });

  it("shows a reminder with its time and its note, and has it undone like any other change", async () => {
    await cards([reminder()]);
    expect(box.querySelector("[data-ai-change-line]")!.textContent).toBe(`Reminder set for ${formatDateString("2030-01-08T08:00")}: Call the plumber`);
    expect(box.querySelector("[data-ai-change-line]")!.querySelector("a")!.getAttribute("href")).toBe("/page/n1");
    await click("Undo");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/undo" }]);
    await leave();
    // One for a time that is over says so, and can't be set.
    await cards([reminder({ status: "open", waits: ["problem"], appliedRef: null }, { problem: "Choose a time in the future." })]);
    expect(box.textContent).toContain("Choose a time in the future.");
    expect(button("Apply")!.hasAttribute("disabled")).toBe(true);
  });

  it("says why a change waits although changes are made at once, in every language", async () => {
    server.me.applyAiChanges = true;
    await cards([change("p1", { status: "open", waits: ["many", "shared"] })]);
    const why = box.querySelector("[data-ai-waits]")!;
    expect(why.textContent).toBe(`Waits for your press. It changes a lot at a time (more than 20 rows or 5 changes). ${t("ai.waits.shared")}`);
    expect(propsOf(button("Apply")!)["aria-describedby"]).toBe(why.getAttribute("id"));
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeNull();
  });

  it("says that others read or write there, and offers to trust the space with what that means", async () => {
    server.me.applyAiChanges = true;
    const home = { id: "w1", name: "Household" };
    server.spaces = [{ ...home, people: 1, readers: 0, guests: false, trusted: false }];
    const waiting = (over: Partial<AiRunProposalView>) => change("p1", { status: "open", waits: ["untrusted"], trust: [home], ...over });
    await cards([waiting({}), { ...waiting({}), proposal: { ...waiting({}).proposal, id: "p2" } }]);
    expect(box.querySelector("[data-ai-waits]")!.textContent).toBe(`Waits for your press. ${t("ai.waits.untrusted")}`);
    // Once for the answer, with the plain sentence.
    const offer = () => box.querySelector("[data-ai-trust-offer]");
    expect(offer()!.textContent).toBe(`${t("ai.trust.plain")}Trust Household`);
    server.changes = server.changes.map((c) => ({ ...c, proposal: { ...c.proposal, waits: [], trust: [] } }));
    await click("Trust Household");
    expect(asked).toEqual([{ path: "/ai/spaces/w1", body: { trusted: true } }]);
    // This one still waits for its press, and says no more why.
    expect(offer()).toBeNull();
    expect(box.querySelector("[data-ai-waits]")).toBeNull();
    expect(button("Apply")).toBeTruthy();
    expect(doc.activeElement).not.toBe(doc.body);
    await leave();

    // A page shared out of a space one isn't in; something from outside; and who is asked each time anyway.
    for (const [over, says] of [
      [{ trust: [] }, "ai.waits.untrusted"],
      // Nobody else sees a reminder, or one's own list: it waits only for what was read, and says no more than that.
      [{ trust: [], onlyRead: true }, "ai.waits.untrustedRead"],
      [{ waits: ["outside"], trust: [] }, "ai.waits.outside"],
      [{ waits: ["off", "untrusted"] }, null],
    ] as [Partial<AiRunProposalView>, "ai.waits.untrusted" | "ai.waits.untrustedRead" | "ai.waits.outside" | null][]) {
      server.me.applyAiChanges = !over.waits?.includes("off");
      await cards([waiting(over)]);
      expect(offer()).toBeNull();
      expect(box.querySelector("[data-ai-waits]")?.textContent ?? null).toBe(says && `Waits for your press. ${t(says)}`);
      // The setting comes first: only with it does trust make a difference.
      expect(!!box.querySelector("[data-ai-at-once-offer]")).toBe(says === null);
      await leave();
    }
  });

  it("names what an undo left because others added to it, and moves it to the trash all the same at a press", async () => {
    const stays: AiStays[] = [
      { id: "r1", kind: "row", title: "Milk", added: ["cells", "comments"], pages: [], more: 0, mayTrash: true, revision: "v1" },
      { id: "r2", kind: "row", title: "Bread", added: ["pages"], pages: ["Recipes", "Baker"], more: 3, mayTrash: true, revision: "v2" },
      { id: "r3", kind: "row", title: "Eggs", added: ["text"], pages: [], more: 0, mayTrash: false, revision: "v3" },
    ];
    await cards([change("p1")]);
    server.refuse["/ai/runs/a1/proposals/p1/undo"] = Response.json({ error: "proposal_stays", message: "Others have changed Milk since.", details: { left: ["Milk"], stays } }, { status: 409 });
    server.changes = [change("p1", { left: ["Milk", "Bread", "Eggs", "Fish"], stays })];
    await click("Undo");
    const items = () => box.querySelectorAll("[data-ai-stays]");
    expect(items().map((n) => n.querySelector("p")!.textContent)).toEqual([
      "“Milk” stays, because somebody else has changed it or added to it since (values, comments).",
      "“Bread” stays, because somebody else has changed it or added to it since (pages below). This would go to the trash with it: Recipes, Baker +3.",
      "“Eggs” stays, because somebody else has changed it or added to it since (text).",
    ]);
    // Said once: neither as an error too, nor among the names of what stayed.
    expect(box.textContent).not.toContain("Others have changed Milk since.");
    expect(box.querySelector("[data-ai-left]")!.textContent).toBe("This stayed as it was: Fish.");
    const trash = (n: number) => items()[n]!.querySelector("button");
    expect(trash(2)).toBeNull();
    expect(trash(1)!.textContent).toBe("Move to the trash all the same");

    clock += 1000;
    await React.act(async () => press(trash(1)!));
    await settled();
    expect(asked.at(-1)).toEqual({ path: "/ai/runs/a1/proposals/p1/trash", body: { pages: [{ id: "r2", revision: "v2" }] } });
    expect(items()).toHaveLength(0);
    expect(button("Redo")).toBeTruthy();
  });

  it("gives no reason that doesn't hold any more, when the others have taken back what they added", async () => {
    const stays: AiStays[] = [{ id: "r1", kind: "row", title: "Milk", added: [], pages: ["Recipes"], more: 0, mayTrash: true, revision: "v1" }];
    await cards([change("p1", { undo: "undone", left: ["Milk"], stays })]);
    expect(box.querySelector("[data-ai-stays]")!.querySelector("p")!.textContent).toBe("This stayed as it was: Milk. This would go to the trash with it: Recipes.");
    // Named once, and it can still go.
    expect(box.querySelector("[data-ai-left]")).toBeNull();
    await click("Move to the trash all the same");
    expect(asked.at(-1)).toEqual({ path: "/ai/runs/a1/proposals/p1/trash", body: { pages: [{ id: "r1", revision: "v1" }] } });
    expect(box.querySelector("[data-ai-stays]")).toBeNull();
  });

  it("looks again when more was added before the press, and when the answer to it was lost", async () => {
    const stays = (revision: string, added: AiStays["added"]): AiStays[] => [{ id: "r1", kind: "row", title: "Milk", added, pages: [], more: 0, mayTrash: true, revision }];
    await cards([change("p1", { stays: stays("v1", ["cells"]) })]);
    server.refuse["/ai/runs/a1/proposals/p1/trash"] = Response.json({ error: "proposal_stays", message: "More was added since." }, { status: 409 });
    server.changes = [change("p1", { stays: stays("v2", ["cells", "files"]) })];
    await click("Move to the trash all the same");
    expect(box.querySelector("[data-ai-stays]")!.textContent).toContain("(values, files)");
    expect(box.textContent).toContain("More was added since.");
    server.refuse = {};
    server.lose = "reply";
    await click("Move to the trash all the same");
    expect(asked.at(-1)!.body).toEqual({ pages: [{ id: "r1", revision: "v2" }] });
    expect(box.textContent).toContain("Checking whether this was done…");
    await back();
    expect(box.querySelector("[data-ai-stays]")).toBeNull();
    expect(box.textContent).not.toMatch(/connection|More was added/);
    expect(button("Redo")).toBeTruthy();
  });

  it("offers once to have such changes made at once, and keeps the answer", async () => {
    const waiting = [change("p1", { status: "open", waits: ["off"] })];
    await cards(waiting);
    expect(box.querySelector("[data-ai-waits]")).toBeNull();
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeTruthy();
    await click("Keep asking me");
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeNull();
    expect(asked).toEqual([]);
    await leave();
    await cards(waiting);
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeNull();
    await leave();

    localStorage.removeItem("whispmind-ai-at-once");
    await cards(waiting);
    await click("Yes, make them at once");
    expect(asked).toEqual([{ path: "/auth/me", body: { applyAiChanges: true } }]);
    expect(qc.getQueryData<PublicUser>(["me"])!.applyAiChanges).toBe(true);
    // From now on: this one still waits for its press.
    expect(button("Apply")).toBeTruthy();
    await leave();

    // It would wait all the same: the setting is no help.
    localStorage.removeItem("whispmind-ai-at-once");
    server.me = { ...server.me, applyAiChanges: false };
    await cards([change("p1", { status: "open", waits: ["off", "trash"] })]);
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeNull();
  });

  it("reads the changes of an answer opened again later, and shows nothing where they are gone", async () => {
    server.changes = [change("p1", { undo: "undone" })];
    await draw(<ChangeCards answer="a1" />);
    expect(button("Redo")).toBeTruthy();
    // Undone in another tab, or by "undo that": the live event has them read again.
    server.changes = [change("p1", { undo: "redone" })];
    await React.act(async () => void qc.invalidateQueries({ queryKey: aiRunKey("a1") }));
    await settled();
    expect(box.textContent).toContain("Done again");
    await leave();
    server.refuse["/ai/runs/a1/changes"] = Response.json({ error: "not_found", message: "Not found" }, { status: 404 });
    await draw(<ChangeCards answer="a1" />);
    expect(box.textContent).toBe("");
  });

  it("shows all of a new page or of several rows at a press", async () => {
    await cards([change("p1", { status: "open", tool: "create_page" }, { changes: [{ kind: "page", title: "Packing", icon: null, markdown: "Take the **tent**." }] })]);
    expect(box.textContent).not.toContain("Take the");
    await click("Preview");
    expect(box.querySelector("[data-dialog]")!.textContent).toContain("Take the tent.");
  });
});

describe("the switch above the field", () => {
  const pressed = () => box.all().flatMap((n) => (n.hasAttribute("aria-pressed") ? [[n.textContent, n.getAttribute("aria-pressed")]] : []));
  it("has the quick answer first, where the server gives them, and work in steps where it is offered", async () => {
    const onChange = vi.fn();
    await draw(<RunMode mode="quick" depth="standard" quick onChange={onChange} />);
    expect(pressed()).toEqual([["Quick", "true"], ["Direct answer", "false"], ["Work in steps", "false"]]);
    await click("Direct answer");
    expect(onChange).toHaveBeenLastCalledWith({ mode: "direct", depth: "standard" });
    await leave();
    // Steps can't be chosen just now: the quick answer isn't what was chosen, a direct one is given.
    await draw(<RunMode mode="direct" depth="standard" quick onChange={onChange} blocked="Used up." />);
    expect(pressed()).toEqual([["Quick", "false"], ["Direct answer", "true"], ["Work in steps", "false"]]);
    expect(box.textContent).toContain("Used up.");
    await leave();
    await draw(<RunMode mode="quick" depth="standard" quick runs={false} onChange={onChange} blocked="Used up." />);
    expect(pressed()).toEqual([["Quick", "true"], ["Direct answer", "false"]]);
    expect(box.textContent).not.toContain("Used up.");
    await leave();
    await draw(<RunMode mode="direct" depth="standard" onChange={onChange} />);
    expect(pressed()).toEqual([["Direct answer", "true"], ["Work in steps", "false"]]);
  });
});

describe("the buttons of the chat on a touch screen", () => {
  it("are as tall as a finger needs: the switch, the depth, and work in steps", async () => {
    const tall = () => box.all().flatMap((n) => (["BUTTON", "SELECT"].includes(n.nodeName) ? [[n.textContent, (n.getAttribute("class") ?? "").split(" ").includes("touch:min-h-11")]] : []));
    await draw(<RunMode mode="steps" depth="standard" quick onChange={() => {}} />);
    expect(tall()).toHaveLength(4);
    expect(tall().filter(([, is]) => !is)).toEqual([]);
    await leave();
    await draw((["hint", "after", "needed"] as const).map((kind) => <StepsButton key={kind} kind={kind} onClick={() => {}} />));
    expect(tall()).toHaveLength(3);
    expect(tall().filter(([, is]) => !is)).toEqual([]);
    await leave();
    server.changes = [change("p1", { status: "open" })];
    await draw(<ProposalList runId="a1" proposals={server.changes.map((c) => c.proposal)} />);
    expect(tall()).toHaveLength(3);
    expect(tall().filter(([, is]) => !is)).toEqual([]);
  });
});

describe("a change of work in steps", () => {
  it("is read again too when the answer to Apply was lost", async () => {
    server.changes = [change("p1", { status: "open" })];
    function List() {
      const run = useQuery({ queryKey: aiRunKey("a1"), queryFn: () => aiRunsApi.run("a1") });
      return <ProposalList runId="a1" proposals={run.data?.proposals ?? []} />;
    }
    await draw(<List />);
    server.lose = "reply";
    await click("Apply");
    expect(box.textContent).toContain("Checking whether this was done…");
    await back();
    expect(button("Undo")).toBeTruthy();
    expect(box.textContent).not.toMatch(/connection|offline/);
  });

  it("is taken back in its list too, also while AI runs are off", async () => {
    server.changes = [change("p1")];
    const proposals = server.changes.map((c) => c.proposal);
    await draw(<ProposalList runId="a1" proposals={proposals} />);
    await click("Undo");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/undo" }]);
    await leave();
    asked = [];
    await draw(<ProposalList runId="a1" proposals={proposals} locked />);
    await click("Undo");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/undo" }]);
    await leave();
    // What waits is only there to read then.
    await draw(<ProposalList runId="a1" proposals={[change("p2", { status: "open" }).proposal]} locked />);
    expect([button("Apply"), button("Undo")]).toEqual([undefined, undefined]);
  });
});

describe("the account", () => {
  /** The section of the account page, which isn't there while it has nothing to show. */
  function Section() {
    const activity = useAiActivity();
    return activity.shown ? <MyAiActivity activity={activity} /> : <p>No section</p>;
  }

  it("lists what the assistant changed in the last days, with Undo", async () => {
    server.changes = [change("p1", { summary: "Adds milk and bread" })];
    await draw(<Section />);
    expect(box.textContent).toContain("Changes made by the assistant");
    expect(box.textContent).toMatch(/Shopping.*Adds milk and bread.*Add milk and bread/);
    await click("Undo");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/undo" }]);
    expect(box.textContent).toContain("Undone");
    expect(button("Redo")).toBeTruthy();
    await leave();
    server.changes = [];
    await draw(<Section />);
    // Also what it changed before the update to 6.2.3, which can't be undone: the text doesn't say that nothing was changed.
    expect(box.textContent).toContain("There is nothing to undo from the last 30 days.");
    expect(box.querySelector("[data-ai-at-once]")).toBeTruthy();
  });

  it("still lets them be undone where AI runs are off, or a guest may not start any, without the setting", async () => {
    for (const refused of [Response.json({ error: "ai_runs_off", message: "Off." }, { status: 404 }), Response.json({ error: "forbidden", message: "No." }, { status: 403 })]) {
      asked = [];
      server.refuse["/ai/info"] = refused;
      server.changes = [change("p1", { summary: "Adds milk and bread" })];
      await draw(<Section />);
      expect(box.querySelector("[data-ai-at-once]")).toBeNull();
      // No runs of one's own: nothing is said of them.
      expect(box.querySelector("[data-ai-activity]")).toBeNull();
      await click("Undo");
      expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/undo" }]);
      expect(button("Redo")).toBeTruthy();
      await leave();
    }
    // Nothing was changed: the section isn't there, and with runs of before it has them alone.
    server.changes = [];
    await draw(<Section />);
    expect(box.textContent).toBe("No section");
    await leave();
    const past = { id: "r1", title: "Plan the move", origin: "chat", status: "done", error: null, cancelRequested: false, pageId: null, createdAt: "2030-01-01T12:00:00.000Z", calls: 3, maxCalls: 12, effort: "default" };
    server.runs = [past as unknown as AiOwnRun];
    await draw(<Section />);
    expect(box.querySelector("[data-ai-activity]")!.textContent).toContain("Plan the move");
    expect(box.querySelector("[data-ai-recent-changes]")).toBeNull();
  });

  it("lists below the setting the spaces in which others write or read, each with a tick", async () => {
    server.spaces = [
      { id: "w1", name: "Household", people: 2, readers: 0, guests: false, trusted: false },
      { id: "w2", name: "Club", people: 1, readers: 3, guests: true, trusted: true },
      { id: "w3", name: "Mine", people: 0, readers: 1, guests: false, trusted: false },
    ];
    await draw(<ApplyAtOnce />);
    // It makes no difference while one is asked each time.
    expect(box.querySelector("[data-ai-trust]")).toBeNull();
    await leave();
    server.me.applyAiChanges = true;
    await draw(<ApplyAtOnce />);
    const ticks = () => box.querySelectorAll("[data-ai-trust-space]").map((n) => propsOf(n));
    expect(ticks().map((p) => p.checked)).toEqual([false, true, false]);
    const said = box.querySelector("[data-ai-trust]")!.textContent;
    expect(said).toContain(t("ai.trust.plain"));
    expect(said).toContain("Household2 others can write here");
    expect(said).toContain("Club1 other person can write here · 3 others can read here · Guests can write here");
    expect(said).toContain("Mine1 other person can read here");
    expect(said).toContain("Where a guest can write, changes wait all the same.");
    await React.act(async () => ticks()[0]!.onChange({ target: { checked: true } }));
    await settled();
    expect(asked).toEqual([{ path: "/ai/spaces/w1", body: { trusted: true } }]);
    expect(ticks().map((p) => p.checked)).toEqual([true, true, false]);
    server.refuse["/ai/spaces/w1"] = Response.json({ error: "internal", message: "Not saved." }, { status: 500 });
    await React.act(async () => ticks()[0]!.onChange({ target: { checked: false } }));
    await settled();
    expect(ticks()[0]!.checked).toBe(true);
    expect(box.textContent).toContain("Not saved.");
    await leave();
    server.spaces = [];
    await draw(<ApplyAtOnce />);
    expect(box.querySelector("[data-ai-trust]")).toBeNull();
  });

  it("has the setting, off at first, with what it means", async () => {
    await draw(<ApplyAtOnce />);
    const toggle = () => propsOf(box.querySelector("[data-ai-at-once]")!);
    expect(toggle().checked).toBe(false);
    expect(box.textContent).toContain("you can undo it for 30 days");
    await React.act(async () => toggle().onChange({ target: { checked: true } }));
    await settled();
    expect(toggle().checked).toBe(true);
    server.refuse["/auth/me"] = Response.json({ error: "internal", message: "Not saved." }, { status: 500 });
    await React.act(async () => toggle().onChange({ target: { checked: false } }));
    await settled();
    // Not saved: as it is on the server, and it says so.
    expect(toggle().checked).toBe(true);
    expect(box.textContent).toContain("Not saved.");
  });
});
