import * as React from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDateString, intlLocale, LOCALES, setLocaleResolver, t, type AiChangeLeft, type AiOwnRun, type AiPressReason, type AiSpaceTrust, type AiStays, type AiProposalCell, type AiProposalChange, type AiProposalPreview, type AiRunProposalView, type Locale, type PublicUser } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// What a quick answer changed or would change, as cards under it: what they say, Undo and Redo, Apply and Dismiss, why one
// waits, several that wait in one list with a press for all that are ticked, the offer to have changes made at once, and the
// list of the last days in the account.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/ai/Sheet", () => ({
  Sheet: ({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) => (
    <div data-dialog={title}>
      {children}
      <div data-footer>{footer}</div>
    </div>
  ),
}));
/** What the person was asked, and says yes to. */
const questions = vi.hoisted(() => [] as string[]);
vi.mock("../src/lib/confirm", () => ({ askConfirm: async (text: string) => (questions.push(text), true), showAlert: async () => {} }));
vi.mock("../src/lib/session", async () => {
  const { useQuery } = await import("@tanstack/react-query");
  return { useSession: () => ({ user: useQuery<PublicUser | null>({ queryKey: ["me"], queryFn: () => null, enabled: false }).data ?? null }) };
});

import { aiRunsApi } from "../src/ai/api";
import { MyAiActivity, useAiActivity } from "../src/ai/AiActivity";
import { ApplyAtOnce } from "../src/ai/ApplyAtOnce";
import { useByWord } from "../src/ai/byWord";
import { ChangeCards } from "../src/ai/ChangeCards";
import { ApplyAll } from "../src/ai/ChangeList";
import { changeLine, changeText, stateText } from "../src/ai/changeText";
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
    // What goes along is said with it, before and after, in the language that is asked for.
    const along = (pages: number) => ({ ...trashed, proposal: { ...trashed.proposal, along: { pages, above: [] } } });
    expect(changeText(along(3))).toBe("Moved to the trash: Old list (with 3 pages below)");
    expect(changeText(along(1), "de")).toBe("In den Papierkorb verschoben: Old list (mit 1 Unterseite)");
    expect(changeText(along(0))).toBe("Moved to the trash: Old list");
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
let server: { changes: AiProposalPreview[]; refuse: Record<string, Response>; lose: "nothing" | "reply" | "all"; spaces: AiSpaceTrust[]; me: Partial<PublicUser>; runs: AiOwnRun[]; marks: Record<string, number>; fails: string[]; /** What a word isn't enough for. */ press: Record<string, AiPressReason[]> };
let asked: { path: string; body?: unknown }[];
let clock: number;

beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  server = { changes: [], refuse: {}, lose: "nothing", spaces: [], me: { id: "u1", applyAiChanges: false }, runs: [], marks: {}, fails: [], press: {} };
  asked = [];
  questions.length = 0;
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
    if (path === "/auth/me") {
      server.me = { ...server.me, ...(JSON.parse(init.body!) as object) };
      // Once it is on, that they are asked first is no reason any more.
      if (server.me.applyAiChanges) server.changes = server.changes.map((c) => ({ ...c, proposal: { ...c.proposal, waits: c.proposal.waits.filter((why) => why !== "off") } }));
      return Response.json({ user: server.me });
    }
    const page = /^\/pages\/(\w+)\/outside$/.exec(path)?.[1];
    if (page && init.method === "DELETE") return Response.json({ marks: server.marks[page], still: !delete server.marks[page] });
    if (page) return Response.json({ marks: server.marks[page] ?? 0 });
    // Several at one press: what isn't as it was shown stays open and says why.
    if (!pid && (what === "apply" || what === "dismiss")) {
      const { proposals, ids, byWords } = JSON.parse(init.body!) as { proposals?: { id: string; revision: string }[]; ids?: string[]; byWords?: true };
      const left: AiChangeLeft[] = [];
      for (const one of server.changes) {
        const { id } = one.proposal;
        const shown = proposals?.find((p) => p.id === id);
        if (one.proposal.status !== "open" || (!shown && !ids?.includes(id))) continue;
        if (shown && shown.revision !== one.revision) left.push({ id, reason: "Something has changed here." });
        else if (byWords && server.press[id]) left.push({ id, reason: "It takes a press.", press: server.press[id] });
        else if (shown && server.fails.includes(id)) set(id, { status: "failed", error: "You may not write here.", waits: [] });
        else set(id, what === "apply" ? { status: "applied", undo: "ready", waits: [] } : { status: "dismissed", waits: [] });
      }
      return Response.json({ changes: server.changes, ...(proposals ? { left } : {}) });
    }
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
    expect(is.all().flatMap((n) => (n.nodeName === "BDI" ? [n.textContent] : []))).toEqual(["9:00", "15:00"]);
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
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/apply", body: { revision: "r-p1", today: expect.any(String) } }]);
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
    expect(asked.at(-1)!.body).toEqual({ revision: "r-new", today: new Date().toLocaleDateString("sv-SE") });
  });

  it("is dismissed, and can't be applied when something is in the way", async () => {
    await cards([change("p1", { status: "open", waits: ["off", "problem"] }, { problem: "The page is locked." })]);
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
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/p1/apply", body: { revision: "r-p1", today: expect.any(String) } }]);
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
    await cards([waiting({})]);
    expect(box.querySelector("[data-ai-waits]")!.textContent).toBe(`Waits for your press. ${t("ai.waits.untrusted")}`);
    // With the plain sentence.
    const offer = () => box.querySelector("[data-ai-trust-offer]");
    expect(offer()!.textContent).toBe(`${t("ai.trust.plain")}Trust Household`);
    server.changes = server.changes.map((c) => ({ ...c, proposal: { ...c.proposal, waits: [], trust: [] } }));
    await click("Trust Household");
    expect(asked).toEqual([{ path: "/ai/spaces/w1", body: { trusted: true } }]);
    // This one still waits for its press, and says that nothing else holds it back.
    expect(offer()).toBeNull();
    expect(box.querySelector("[data-ai-waits]")!.textContent).toBe("Waits for your press. Nothing stands in the way any more.");
    expect(button("Apply")).toBeTruthy();
    expect(doc.activeElement).not.toBe(doc.body);
    await leave();

    // A page shared out of a space one isn't in; something from outside; and who is asked each time anyway.
    for (const [over, says] of [
      [{ trust: [] }, "ai.waits.untrusted"],
      // Nobody else sees a reminder, or one's own list: it waits only for what was read, and says no more than that.
      [{ trust: [], onlyRead: true }, "ai.waits.untrustedRead"],
      [{ waits: ["outside"], trust: [] }, "ai.waits.outside"],
      [{ waits: ["off", "untrusted"] }, "ai.waits.off"],
    ] as [Partial<AiRunProposalView>, "ai.waits.untrusted" | "ai.waits.untrustedRead" | "ai.waits.outside" | "ai.waits.off"][]) {
      server.me.applyAiChanges = !over.waits?.includes("off");
      await cards([waiting(over)]);
      expect(offer()).toBeNull();
      expect(box.querySelector("[data-ai-waits]")!.textContent).toBe(`Waits for your press. ${t(says)}`);
      // The setting comes first: only with it does trust make a difference.
      expect(!!box.querySelector("[data-ai-at-once-offer]")).toBe(says === "ai.waits.off");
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
    // It says why it waits, also when only the person's own choice holds it back.
    expect(box.querySelector("[data-ai-waits]")!.textContent).toBe("Waits for your press. You are asked before each change.");
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeTruthy();
    await click("Keep asking me");
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeNull();
    expect(asked).toEqual([]);
    await leave();
    await cards(waiting);
    expect(box.querySelector("[data-ai-at-once-offer]")).toBeNull();
    await leave();

    // The yes was said under this change: it is made too.
    localStorage.removeItem("whispmind-ai-at-once");
    await cards(waiting);
    await click("Yes, make them at once");
    expect(asked).toEqual([
      { path: "/auth/me", body: { applyAiChanges: true } },
      { path: "/ai/runs/a1/apply", body: { proposals: [{ id: "p1", revision: "r-p1" }], today: expect.any(String) } },
    ]);
    expect(qc.getQueryData<PublicUser>(["me"])!.applyAiChanges).toBe(true);
    expect(box.textContent).toContain("Added to Shopping: Milk, Bread");
    expect(button("Undo")).toBeTruthy();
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

/** Several open changes, by what they are. */
const home = { kind: "space", id: "w1", title: "Hotel", icon: null } as const;
const newPage = (n: number, over: Partial<AiRunProposalView> = {}, rest: Partial<AiProposalPreview> = {}) =>
  change(`n${n}`, { status: "open", tool: "create_page", targetId: "w1", waits: ["many"], ...over }, { place: home, changes: [{ kind: "page", title: `Room ${n}`, icon: null, markdown: `Notes on room ${n}` }], ...rest });
const toTrash = (n: number, over: Partial<AiRunProposalView> = {}) =>
  change(`t${n}`, { status: "open", tool: "trash_row", targetId: `x${n}`, waits: ["trash"], ...over }, { place: { kind: "page", id: `x${n}`, title: `Old list ${n}`, icon: null }, changes: [{ kind: "trash", title: `Old list ${n}`, icon: null, what: "page" }] });
const ten = (one: (n: number) => AiProposalPreview) => Array.from({ length: 10 }, (_, i) => one(i + 1));

describe("several changes of an answer that wait", () => {
  const list = () => box.querySelector("[data-ai-change-list]");
  const applies = () => box.querySelector("[data-ai-apply-ticked]")!;
  const dismisses = () => box.querySelector("[data-ai-dismiss-ticked]")!;
  const state = () => box.querySelector("[data-ai-state]")?.textContent;
  const boxOf = (id: string) => box.all().find((n) => n.getAttribute("data-ai-tick") === id);
  const isTicked = (id: string) => propsOf(boxOf(id)).checked as boolean;
  const tick = async (id: string) => {
    await React.act(async () => propsOf(boxOf(id)).onChange({ target: { checked: !isTicked(id) } }));
    await settled();
  };
  const tickAll = async () => {
    await React.act(async () => propsOf(box.querySelector("[data-ai-tick-all]")!).onChange());
    await settled();
  };
  const pressIt = async (node: FakeNode) => {
    clock += 1000;
    await React.act(async () => press(node));
    await settled();
  };
  const sent = () => asked.at(-1) as { path: string; body: { proposals?: { id: string; revision: string }[]; ids?: string[] } };

  it("stand in one list, and one press applies all of them, or those that are ticked", async () => {
    await cards([newPage(1)]);
    // One alone is a card, as ever.
    expect(list()).toBeNull();
    expect(button("Apply")).toBeTruthy();
    expect(state()).toBe("Not done yet: 1 change waits for you");
    await leave();

    await cards(ten(newPage));
    expect(button("Apply")).toBeUndefined();
    expect(state()).toBe("Not done yet: 10 changes wait for you");
    // Why they wait is said once.
    expect(box.querySelectorAll("[data-ai-waits]").map((n) => n.textContent)).toEqual(["Waits for your press. It changes a lot at a time (more than 20 rows or 5 changes)."]);
    expect(applies().textContent).toBe("Apply all (10)");
    expect(propsOf(applies())["aria-describedby"]).toBe(box.querySelector("[data-ai-waits]")!.getAttribute("id"));
    await tick("n4");
    expect(applies().textContent).toBe("Apply 9 of 10");
    expect(dismisses().textContent).toBe("Dismiss 9");
    await pressIt(applies());
    expect(asked).toHaveLength(1);
    expect(sent().path).toBe("/ai/runs/a1/apply");
    expect(sent().body.proposals).toEqual([1, 2, 3, 5, 6, 7, 8, 9, 10].map((n) => ({ id: `n${n}`, revision: `r-n${n}` })));
    // The one that is left is a card again, and those that are made are one line.
    expect(state()).toBe("9 done, 1 still waits for you");
    expect(list()).toBeNull();
    expect(box.querySelectorAll("[data-ai-change]").map((n) => n.getAttribute("data-ai-change"))).toEqual(["open"]);
    await click("Dismiss");
    expect(state()).toBe("9 applied, 1 not");
    expect(box.querySelectorAll("[data-ai-change]")).toHaveLength(0);
    expect(button("Undo all")).toBeTruthy();
  });

  it("are one line afterwards, with Undo for all of them, and each by itself at a press", async () => {
    await cards(ten(newPage));
    await pressIt(applies());
    expect(state()).toBe("Done");
    expect(box.querySelectorAll("[data-ai-change]")).toHaveLength(0);
    expect(doc.activeElement.getAttribute("data-ai-change-cards")).toBe("a1");
    const more = button("Show all")!;
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await click("Show all");
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(box.querySelectorAll("[data-ai-change]")).toHaveLength(10);
    await click("Collapse");
    // What stays when they are taken back is in sight, however short the rest is.
    server.changes = server.changes.map((c) => (c.proposal.id === "n2" ? { ...c, proposal: { ...c.proposal, left: ["Room 2"] } } : c));
    await click("Undo all");
    expect(state()).toBe("Undone");
    expect(box.querySelector("[data-ai-left]")!.textContent).toBe("This stayed as it was: Room 2.");
    expect(box.querySelectorAll("[data-ai-change]")).toHaveLength(1);
    await leave();
    // Read again later, so many are one line at once: they were all pressed for.
    await draw(<ChangeCards answer="a1" />);
    expect(box.querySelectorAll("[data-ai-change]")).toHaveLength(1);
    await leave();
    // The few that were made at once are all listed: nobody has seen them yet.
    await cards([change("p1"), change("p2")]);
    expect(state()).toBe("Done");
    expect(box.querySelectorAll("[data-ai-change]")).toHaveLength(2);
    expect(button("Show all")).toBeUndefined();
  });

  it("say how many pages go to the trash with those that are ticked, each counted once", async () => {
    // The second one is below the first, which counts it among its three.
    await cards([toTrash(1, { along: { pages: 3, above: [] } }), toTrash(2, { along: { pages: 1, above: ["x0", "x1"] } }), toTrash(3, { along: { pages: 0, above: [] } })]);
    expect(box.querySelectorAll("[data-ai-change-line]").map((n) => n.textContent)).toEqual([
      "Move to the trash: Old list 1 (with 3 pages below)",
      "Move to the trash: Old list 2 (with 1 page below)",
      "Move to the trash: Old list 3",
    ]);
    // A name of somebody else can't turn the words behind it round.
    expect(box.querySelectorAll("[data-ai-change-line]").map((n) => n.querySelector("bdi")?.textContent)).toEqual(["Old list 1", "Old list 2", "Old list 3"]);
    expect(applies().textContent).toBe("Move 3 items to the trash (with 2 pages below)");
    await tick("t2");
    expect(applies().textContent).toBe("Move 2 items to the trash (with 3 pages below)");
    await tick("t1");
    expect(applies().textContent).toBe("Move 1 item to the trash");
    await tick("t2");
    expect(applies().textContent).toBe("Move 2 items to the trash (with 1 page below)");
    await leave();
    await cards([newPage(1), newPage(2), toTrash(1, { along: { pages: 3, above: [] } })]);
    await tick("t1");
    expect(applies().textContent).toBe("Apply 3, 1 of them to the trash (with 3 pages below)");
    await leave();
    // In a run's list, and in all of one change.
    const [one] = [toTrash(1, { along: { pages: 3, above: [] } })];
    server.changes = [one];
    await draw(<ProposalList runId="a1" proposals={[one.proposal]} />);
    expect(box.querySelector("[data-proposal]")!.textContent).toContain("Move to the trash (with 3 pages below)");
  });

  it("start ticked where they only add, and are the person's to tick where something would go, or come twice", async () => {
    const twice = change("p1", { status: "open", waits: ["off", "there"] }, { changes: [row("Milk")] });
    const replaces = { ...moved({ status: "open", waits: ["off"] }, { overwrites: 1 }) };
    const mixed = [newPage(1, { waits: ["off"] }), newPage(2, { waits: ["off"] }), toTrash(1, { waits: ["off", "trash"] }), { ...replaces, proposal: { ...replaces.proposal, id: "p2" } }, twice];
    await cards(mixed);
    expect(mixed.map((c) => isTicked(c.proposal.id))).toEqual([true, true, false, false, false]);
    expect(applies().textContent).toBe("Apply 2 of 5");
    expect(applies().getAttribute("class")).not.toContain("bg-red-700");
    // A value that goes is shown beside the new one, and what is there already says so on its line alone. The line of the trash says it.
    expect(box.querySelector("del")!.textContent).toBe("9:00");
    expect(box.querySelectorAll("[data-ai-waits]").map((n) => n.textContent)).toEqual([`Waits for your press. ${t("ai.waits.off")}`, t("ai.waits.there")]);
    await tick("p2");
    expect(box.querySelector("[data-ai-list-foot]")!.textContent).toContain("1 value that is there now would be lost.");
    expect(applies().getAttribute("class")).toContain("bg-red-700");
    await tick("p2");
    await tick("t1");
    expect(applies().textContent).toBe("Apply 3, 1 of them to the trash");
    expect(applies().getAttribute("class")).toContain("bg-red-700");
    await tickAll();
    expect(applies().textContent).toBe("Apply 5, 1 of them to the trash");
    await tickAll();
    expect(applies().hasAttribute("disabled")).toBe(true);
    // Nothing is ticked: what is left over goes at one press.
    expect(dismisses().textContent).toBe("Dismiss all");
    await pressIt(dismisses());
    expect(sent()).toEqual({ path: "/ai/runs/a1/dismiss", body: { ids: ["n1", "n2", "t1", "p2", "p1"] } });
    expect(state()).toBe("Dismissed");
  });

  it("name how many go to the trash when an answer does nothing else, with every title in sight", async () => {
    await cards(ten(toTrash));
    expect(box.querySelectorAll("[data-ai-waits]").map((n) => n.textContent)).toEqual([`Waits for your press. ${t("ai.waits.trash")}`]);
    expect(box.querySelectorAll("[data-ai-change-line]").map((n) => n.textContent)).toEqual(ten(toTrash).map((_, i) => `Move to the trash: Old list ${i + 1}`));
    // Asking is what the list is for: there is no way to fold it.
    expect(box.querySelector("[aria-expanded]")).toBeNull();
    expect(applies().textContent).toBe("Move 10 items to the trash");
    expect(applies().getAttribute("class")).toContain("bg-red-700");
    await tick("t1");
    expect(applies().textContent).toBe("Move 9 items to the trash");
    await pressIt(applies());
    expect(asked).toHaveLength(1);
    expect(sent().body.proposals).toHaveLength(9);
    await leave();
    // Something from outside may have asked for it.
    await cards(ten((n) => toTrash(n, { waits: ["trash", "outside"] })));
    expect(applies().hasAttribute("disabled")).toBe(true);
  });

  it("show the beginning of each text that may be somebody else's, and tick none of those by themselves", async () => {
    server.me.applyAiChanges = true;
    const added = change("p1", { status: "open", tool: "append_to_page", targetId: "g1", waits: ["outside"] }, { place: { kind: "page", id: "g1", title: "Notes", icon: null }, changes: [{ kind: "append", end: "", markdown: "The pool opens at 7" }] });
    const noted = change("p2", { status: "open", waits: ["outside"] }, { changes: [{ ...row("Sauna"), markdown: "Closed on Monday" } as AiProposalChange] });
    await cards([newPage(1, { waits: ["outside"] }), added, noted]);
    const texts = () => box.querySelectorAll("[data-ai-text]").map((n) => n.textContent);
    expect(texts()).toEqual(["Notes on room 1", "The pool opens at 7", "Closed on Monday"]);
    // The texts are there, and only then is there something to press.
    expect(applies().hasAttribute("disabled")).toBe(true);
    expect(() => press(applies())).toThrow("can't be pressed");
    await tickAll();
    expect(applies().textContent).toBe("Apply all (3)");
    await pressIt(applies());
    expect(state()).toBe("Done");
    await leave();
    // Of several rows each stands there with what it holds, and not only the names of the first ones.
    const rows = ["1", "2", "3", "4", "5", "6"].map((n) => row(`Guest ${n}`, cell("Note", "text", null, `Says ${n}`, "fill")));
    await cards([change("p1", { status: "open", waits: ["outside"] }, { changes: rows }), change("p2", { status: "open", waits: ["many"] }, { changes: rows })]);
    expect(texts()).toEqual(["1", "2", "3", "4", "5", "6"].map((n) => `Guest ${n}Note:Says ${n}`));
    await leave();
    // The words of others in a space, and a change that rests on the web, whatever else is said of it.
    await cards([newPage(1, { waits: ["untrusted"] }), newPage(2, { waits: [] }, { web: true })]);
    expect(texts()).toHaveLength(2);
    expect(applies().hasAttribute("disabled")).toBe(true);
    await leave();
    // The person's own: the title is enough, but what is added to a page has none.
    await cards([newPage(1), { ...added, proposal: { ...added.proposal, waits: ["many"] } }]);
    expect(texts()).toEqual(["The pool opens at 7"]);
    expect(applies().textContent).toBe("Apply all (2)");
  });

  it("say why nothing is ticked where others may have a hand in it, also while each change is asked about, and offer to trust the space", async () => {
    const hotel = [{ id: "w9", name: "Hotel team" }];
    const theirs = (n: number) => toTrash(n, { waits: ["off", "trash", "untrusted"], trust: hotel });
    await cards([theirs(1), theirs(2)]);
    expect([isTicked("t1"), isTicked("t2"), applies().hasAttribute("disabled")]).toEqual([false, false, true]);
    expect(box.querySelectorAll("[data-ai-waits]").map((n) => n.textContent)).toEqual([`Waits for your press. ${t("ai.waits.trash")} ${t("ai.waits.untrusted")} So nothing is ticked at first: tick what you want.`]);
    // Once it is trusted, as in the settings, the list starts as any of one's own.
    server.changes = [toTrash(1, { waits: ["off", "trash"] }), toTrash(2, { waits: ["off", "trash"] })];
    await click("Trust Hotel team");
    expect(asked.at(-1)).toEqual({ path: "/ai/spaces/w9", body: { trusted: true } });
    expect(applies().textContent).toBe("Move 2 items to the trash");
    expect(box.querySelector("[data-ai-trust-offer]")).toBeNull();
    await leave();
    // One alone has its button all the same: whom they trust makes no difference there while they are asked each time.
    await cards([theirs(1)]);
    expect([box.querySelector("[data-ai-waits]")!.textContent, box.querySelector("[data-ai-trust-offer]")]).toEqual([`Waits for your press. ${t("ai.waits.trash")}`, null]);
    await leave();
    // Something is ticked: then nothing has to be said of it.
    await cards([theirs(1), newPage(1, { waits: ["off"] })]);
    expect(box.textContent).not.toContain("So nothing is ticked");
  });

  it("count what went to the trash with a page above it as done, and say so", async () => {
    await cards([toTrash(1, { along: { pages: 1, above: [] } }), toTrash(2, { along: { pages: 0, above: ["x1"] } })]);
    // Applied alone, as the server then has it.
    server.changes = [server.changes[0]!, { ...toTrash(2, { status: "applied", waits: [], along: { pages: 0, above: ["x1"], went: "Old list 1" } }), place: null, problem: "gone" }];
    await pressIt(box.querySelectorAll("[data-ai-preview]")[0]!);
    await click("Apply");
    expect(state()).toBe("Done");
    expect(box.querySelectorAll("[data-ai-change]").map((n) => n.getAttribute("data-ai-change"))).toEqual(["applied", "applied"]);
    expect(box.querySelectorAll("[data-ai-went-along]").map((n) => n.textContent)).toEqual(["It went to the trash with the page above it, “Old list 1”."]);
    expect(box.textContent).not.toContain("gone");
    await leave();
    await draw(<ProposalList runId="a1" proposals={[server.changes[1]!.proposal]} />);
    expect(box.querySelector("[data-ai-went-along]")!.textContent).toContain("Old list 1");
  });

  describe("told to apply them in the text field", () => {
    let typed: ReturnType<typeof useByWord>;
    const Field = ({ changes }: { changes: AiProposalPreview[] }) => {
      typed = useByWord([{ role: "user" }, { role: "assistant", answer: "a1", changes }]);
      return (
        <>
          <ChangeCards answer="a1" changes={changes} />
          <p data-note>{typed.note}</p>
        </>
      );
    };
    const chat = async (changes: AiProposalPreview[]) => {
      server.changes = changes;
      await draw(<Field changes={changes} />);
    };
    const enter = async (words: string) => {
      expect([words, typed.takes(words)]).toEqual([words, true]);
      await React.act(async () => typed.apply());
      await settled();
    };
    const note = () => box.querySelector("[data-note]")!.textContent;

    it("sends those that are open as they are shown, but for what was unticked, and says so to the server", async () => {
      await chat([newPage(1), newPage(2), newPage(3)]);
      for (const words of ["Apply the paint on Monday", "Yes", "What is left?"]) expect([words, typed.takes(words)]).toEqual([words, false]);
      await tick("n2");
      await enter("Apply all");
      expect(asked).toEqual([{ path: "/ai/runs/a1/apply", body: { proposals: [{ id: "n1", revision: "r-n1" }, { id: "n3", revision: "r-n3" }], byWords: true, today: expect.any(String) } }]);
      expect(state()).toBe("2 done, 1 still waits for you");
      // All that was asked for is made: the cards say so.
      expect(note()).toBe("");
      // Only what was unticked is left.
      await enter("Übernehmen");
      expect([asked.length, note()]).toEqual([1, "One change is waiting for your press."]);
      await click("Apply");
      expect([state(), note()]).toEqual(["Done", ""]);
      // Nothing waits any more: the words are a message like any other.
      expect(typed.takes("Apply")).toBe(false);
    });

    it("says what takes a press, and why, until that is decided", async () => {
      await chat([newPage(1), newPage(2, { waits: ["outside"] })]);
      server.press = { n2: ["outside"] };
      await enter("Apply them all");
      expect(state()).toBe("1 done, 1 still waits for you");
      expect(note()).toBe("One change is done. One change waits for your press: Something from outside was read for it.");
      await click("Dismiss");
      expect(note()).toBe("");
    });

    it("applies those further up that the newest answer says wait, and none beside them", async () => {
      let undo = () => {};
      const Talk = ({ changes }: { changes: AiProposalPreview[] }) => {
        const [undone, setUndone] = React.useState(false);
        undo = () => setUndone(true);
        const talk = [{ role: "user" }, { role: "assistant", answer: "a1", changes }, { role: "user" }, { role: "assistant", content: "Rooms 1 and 2 were waiting already.", speaksOf: [{ answer: "a1", change: "n1" }, { answer: "a1", change: "n2" }, { answer: "a1", change: "n9" }] }];
        typed = useByWord(undone ? [...talk, { role: "user" }, { role: "assistant", content: "Taken back.", answer: "a1", changes }] : talk);
        return (
          <>
            <ChangeCards answer="a1" changes={changes} />
            <p data-note>{typed.note}</p>
          </>
        );
      };
      server.changes = [newPage(1), newPage(2, { waits: ["outside"] }), newPage(3)];
      server.press = { n2: ["outside"] };
      await draw(<Talk changes={server.changes} />);
      await enter("Apply them");
      expect(asked).toEqual([{ path: "/ai/runs/a1/apply", body: { proposals: [{ id: "n1", revision: "r-n1" }, { id: "n2", revision: "r-n2" }], byWords: true, today: expect.any(String) } }]);
      expect([state(), note()]).toEqual(["1 done, 2 still wait for you", "One change is done. One change waits for your press: Something from outside was read for it."]);
      // The cards are out of sight, so it is said that all is done; and there is nothing left to apply.
      server.press = {};
      await enter("Apply");
      expect([note(), typed.takes("Apply")]).toEqual(["Done.", false]);
      expect(state()).toBe("2 done, 1 still waits for you");
      // "Undo that" brings a message with the same changes: what was said before isn't true of it.
      server.changes = server.changes.slice(0, 2);
      qc.setQueryData([...aiRunKey("a1"), "changes"], server.changes);
      await React.act(async () => undo());
      await settled();
      expect(note()).toBe("");
    });

    it("tells what still waits further up, and makes that at the same word once more", async () => {
      const cards: Record<string, AiProposalPreview[]> = { a1: [newPage(1)], a2: [newPage(2)], a3: [newPage(3)] };
      const rest: { speaksOf?: { answer: string; change: string }[] } = {};
      let again = () => {};
      const Talk = () => {
        const [, setTimes] = React.useState(0);
        again = () => setTimes((n) => n + 1);
        const talk = Object.entries(cards).flatMap(([answer, changes]) => [{ role: "user" }, { role: "assistant", content: "A page.", answer, changes, ...(answer === "a3" ? rest : {}) }]);
        typed = useByWord(talk);
        return (
          <>
            {Object.keys(cards).map((answer) => (
              <ChangeCards key={answer} answer={answer} changes={cards[answer]!} />
            ))}
            <p data-note>{typed.note}</p>
          </>
        );
      };
      const sent: [string, string[]][] = [];
      const spies = [vi.spyOn(aiRunsApi, "changes").mockImplementation(async (answer) => cards[answer]!), vi.spyOn(aiRunsApi, "applySome").mockImplementation(async (answer, shown) => {
        sent.push([answer, shown.map((c) => c.proposal.id)]);
        const changes = (cards[answer] = shown.map((c) => ({ ...c, proposal: { ...c.proposal, status: "applied" as const, undo: "ready" as const, waits: [] } })));
        return { changes, left: [], ...(answer === "a3" ? { above: [{ answer: "a1", change: "n1" }, { answer: "a2", change: "n2" }] } : {}) };
      })];
      await draw(<Talk />);
      await enter("Apply");
      expect([sent, note()]).toEqual([[["a3", ["n3"]]], "One change is done. 2 more changes still wait."]);
      expect(typed.takes("Apply")).toBe(true);
      await enter("Apply");
      expect([sent.slice(1), note()]).toEqual([[["a1", ["n1"]], ["a2", ["n2"]]], "Done."]);
      expect(typed.takes("Apply")).toBe(false);
      // The rest of a list that broke off is made, and the part before it waits: one word is for that, and says that it is done, as those cards are out of sight.
      sent.length = 0;
      Object.assign(cards, { a1: [newPage(1)], a2: [] });
      rest.speaksOf = [{ answer: "a1", change: "n1" }];
      for (const [answer, changes] of Object.entries(cards)) qc.setQueryData([...aiRunKey(answer), "changes"], changes);
      await React.act(async () => again());
      await enter("Apply");
      expect([sent, note()]).toEqual([[["a1", ["n1"]]], "Done."]);
      for (const spy of spies) spy.mockRestore();
    });

    it("says what went wrong", async () => {
      await chat([newPage(1), newPage(2)]);
      server.refuse["/ai/runs/a1/apply"] = Response.json({ error: "internal", message: "The server failed." }, { status: 500 });
      await enter("Apply");
      expect(note()).toBe("The server failed.");
      expect(state()).toBe("Not done yet: 2 changes wait for you");
    });
  });

  it("leave open what has changed since, unticked and with the reason, while the others are made", async () => {
    await cards(ten(newPage));
    server.changes = server.changes.map((c) => (["n3", "n7"].includes(c.proposal.id) ? { ...c, revision: "r-new" } : c));
    await pressIt(applies());
    expect(state()).toBe("8 done, 2 still wait for you");
    expect(box.querySelectorAll("[data-ai-stayed-open]").map((n) => n.textContent)).toEqual(["Something has changed here.", "Something has changed here."]);
    expect([isTicked("n3"), isTicked("n7")]).toEqual([false, false]);
    await tickAll();
    await pressIt(applies());
    expect(sent().body.proposals).toEqual([{ id: "n3", revision: "r-new" }, { id: "n7", revision: "r-new" }]);
    expect(state()).toBe("Done");
  });

  it("start anew when a change is another one than was ticked", async () => {
    await cards([newPage(1), moved({ status: "open", waits: ["many"] })]);
    await tick("n1");
    await tick("p1");
    expect([isTicked("n1"), isTicked("p1")]).toEqual([false, false]);
    await tick("p1");
    // By now it would replace something that nobody has ticked.
    server.changes = [server.changes[0]!, { ...server.changes[1]!, revision: "r-new", overwrites: 1 }];
    await React.act(async () => void qc.invalidateQueries({ queryKey: aiRunKey("a1") }));
    await settled();
    expect([isTicked("n1"), isTicked("p1")]).toEqual([false, false]);
  });

  it("keep out what the person took the tick from, whatever becomes of it since", async () => {
    await cards(ten(newPage));
    await tick("n4");
    server.changes = server.changes.map((c) => (["n4", "n5"].includes(c.proposal.id) ? { ...c, revision: "r-new" } : c));
    await React.act(async () => void qc.invalidateQueries({ queryKey: aiRunKey("a1") }));
    await settled();
    expect([isTicked("n4"), isTicked("n5")]).toEqual([false, true]);
    expect(applies().textContent).toBe("Apply 9 of 10");
    await pressIt(applies());
    expect(sent().body.proposals!.map((p) => p.id)).not.toContain("n4");
    expect(server.changes.filter((c) => c.proposal.status === "open").map((c) => c.proposal.id)).toEqual(["n4"]);
  });

  it("can't take one that can't be made, which says why", async () => {
    const locked = newPage(2, { waits: ["many", "problem"] }, { problem: "The page is locked." });
    await cards([newPage(1), locked, newPage(3)]);
    expect(boxOf("n2")!.hasAttribute("disabled")).toBe(true);
    expect(box.textContent).toContain("The page is locked.");
    await tickAll();
    await tickAll();
    expect(applies().textContent).toBe("Apply 2 of 3");
    await pressIt(applies());
    expect(sent().body.proposals!.map((p) => p.id)).toEqual(["n1", "n3"]);
  });

  it("are applied or dismissed one by one from the preview of each", async () => {
    await cards([newPage(1), newPage(2), toTrash(1)]);
    const look = (n: number) => box.querySelectorAll("[data-ai-preview]")[n]!;
    expect(look(1).getAttribute("aria-label")).toBe("Preview: Create a page in Hotel: Room 2");
    await pressIt(look(1));
    expect(box.querySelector("[data-dialog]")!.textContent).toContain("Notes on room 2");
    await click("Apply");
    expect(asked).toEqual([{ path: "/ai/runs/a1/proposals/n2/apply", body: { revision: "r-n2", today: expect.any(String) } }]);
    expect(box.querySelector("[data-dialog]")).toBeNull();
    // It stands below as a card, with its own Undo; the others still wait.
    expect(state()).toBe("1 done, 2 still wait for you");
    expect(button("Undo")).toBeTruthy();
    await pressIt(look(1));
    await click("Dismiss");
    expect(asked.at(-1)!.path).toBe("/ai/runs/a1/proposals/t1/dismiss");
    expect(list()).toBeNull();
    expect(button("Apply")).toBeTruthy();
  });

  it("are read again when the answer to the press was lost, and take no second press meanwhile", async () => {
    await cards(ten(newPage));
    server.lose = "reply";
    await pressIt(applies());
    expect(box.textContent).toContain("Checking whether this was done…");
    expect(state()).toBe("Applying…");
    await pressIt(applies());
    expect(asked).toHaveLength(1);
    await back();
    expect(state()).toBe("Done");
    expect(box.textContent).not.toMatch(/connection|offline/);
  });

  it("say what went wrong, and can be pressed again", async () => {
    await cards(ten(newPage));
    server.refuse["/ai/runs/a1/apply"] = Response.json({ error: "internal", message: "The server failed." }, { status: 500 });
    await pressIt(applies());
    expect(box.querySelector("[data-ai-list-foot]")!.textContent).toContain("The server failed.");
    server.refuse = {};
    await pressIt(applies());
    expect(state()).toBe("Done");
  });

  it("are made with the yes to have such changes made at once: those that are ticked, and wait for nothing else", async () => {
    await cards([newPage(1, { waits: ["off"] }), newPage(2, { waits: ["off"] }), newPage(3, { waits: ["off"] }), newPage(4, { waits: ["off", "shared"] })]);
    await tick("n3");
    await click("Yes, make them at once");
    expect(asked.map((a) => a.path)).toEqual(["/auth/me", "/ai/runs/a1/apply"]);
    expect(sent().body.proposals!.map((p) => p.id)).toEqual(["n1", "n2"]);
    expect(state()).toBe("2 done, 2 still wait for you");
    // Each says why it waits now.
    expect(box.querySelectorAll("[data-ai-waits]").map((n) => n.textContent)).toEqual(["Nothing stands in the way any more.", t("ai.waits.shared")]);
  });

  it("are counted below the setting when it is turned on beside them, and applied by a press alone", async () => {
    server.changes = [newPage(1, { waits: ["off"] }), newPage(2, { waits: ["off"] }), newPage(3, { waits: ["off"] }), toTrash(1, { waits: ["off", "trash"] })];
    await draw(
      <>
        <ApplyAtOnce />
        <ChangeCards answer="a1" />
      </>,
    );
    const still = () => box.querySelector("[data-ai-still-waiting]");
    expect(still()).toBeNull();
    await React.act(async () => propsOf(box.querySelector("[data-ai-at-once]")!).onChange({ target: { checked: true } }));
    await settled();
    // The tick itself applies nothing.
    expect(asked.map((a) => a.path)).toEqual(["/auth/me"]);
    expect(still()!.textContent).toBe("3 suggestions still waitApply all (3)");
    await pressIt(still()!.querySelector("button")!);
    expect(sent().body.proposals!.map((p) => p.id)).toEqual(["n1", "n2", "n3"]);
    expect(still()!.textContent).toBe("Done");
    expect(state()).toBe("3 done, 1 still waits for you");
  });

  it("are applied below the setting only as the list has them ticked at that moment, and what became of them is said as it is", async () => {
    server.changes = [1, 2, 3, 4].map((n) => newPage(n, { waits: ["off"] }));
    await draw(
      <>
        <ApplyAtOnce />
        <ChangeCards answer="a1" />
      </>,
    );
    const still = () => box.querySelector("[data-ai-still-waiting]")!;
    await tick("n1");
    await React.act(async () => propsOf(box.querySelector("[data-ai-at-once]")!).onChange({ target: { checked: true } }));
    await settled();
    // The one that isn't ticked waits as well.
    expect(still().textContent).toBe("4 suggestions still waitApply 3 of 4");
    // Another one is taken out after the setting was turned on.
    await tick("n2");
    expect(still().textContent).toBe("4 suggestions still waitApply 2 of 4");
    // One of the two has changed since it was shown.
    server.changes = server.changes.map((c) => (c.proposal.id === "n4" ? { ...c, revision: "r-new" } : c));
    await pressIt(still().querySelector("button")!);
    expect(sent().body.proposals!.map((p) => p.id)).toEqual(["n3", "n4"]);
    expect(state()).toBe("1 done, 3 still wait for you");
    expect(["n1", "n2", "n4"].map(isTicked)).toEqual([false, false, false]);
    expect(still().textContent).toBe("3 suggestions still wait");
    // Those that are ticked again: one of them can't be made, and nothing says that all is done.
    server.fails = ["n2"];
    await tickAll();
    expect(still().textContent).toBe("3 suggestions still waitApply all (3)");
    await pressIt(still().querySelector("button")!);
    expect(still().textContent).toBe("3 applied, 1 not");
    expect(state()).toBe("3 applied, 1 not");
    expect(box.textContent).toContain("You may not write here.");
  });

  it("need no number on the button below the setting when there is only one", async () => {
    server.changes = [newPage(1, { waits: ["off"] })];
    await draw(
      <>
        <ApplyAtOnce />
        <ChangeCards answer="a1" />
      </>,
    );
    await React.act(async () => propsOf(box.querySelector("[data-ai-at-once]")!).onChange({ target: { checked: true } }));
    await settled();
    expect(box.querySelector("[data-ai-still-waiting]")!.textContent).toBe("1 suggestion still waitsApply");
  });

  it("have the same button elsewhere on the screen, which goes by the ticks of the list", async () => {
    server.changes = ten(newPage);
    await draw(
      <>
        <ChangeCards answer="a1" />
        <aside>
          <ApplyAll answer="a1" />
        </aside>
      </>,
    );
    const other = () => box.querySelector("aside")!.querySelector("button");
    await tick("n1");
    expect(other()!.textContent).toBe("Apply 9 of 10");
    server.changes = server.changes.map((c) => (c.proposal.id === "n2" ? { ...c, revision: "r-new" } : c));
    await pressIt(other()!);
    expect(sent().body.proposals!.map((p) => p.id)).not.toContain("n1");
    expect(state()).toBe("8 done, 2 still wait for you");
    // What has changed since is looked at first, wherever the button was.
    expect([isTicked("n1"), isTicked("n2")]).toEqual([false, false]);
    expect(other()!.hasAttribute("disabled")).toBe(true);
    await pressIt(dismisses());
    expect(other()).toBeNull();
  });

  it("name their number, and what became of them, in every language", async () => {
    const all = ten(newPage);
    const seen = new Set<string>();
    for (const l of LOCALES) {
      locale = l;
      await cards(all);
      const [waiting, press, group] = [state()!, applies().textContent, list()!.getAttribute("aria-label")!];
      for (const text of [waiting, press, group]) expect(text).toMatch(/10/);
      // What is made is one short line everywhere.
      const over = stateText(all.map((c, i) => ({ ...c.proposal, status: i ? "applied" : "dismissed", undo: i ? "ready" : null })));
      expect(over).toMatch(/9/);
      expect(over).toMatch(/1/);
      seen.add([waiting, press, over].join());
      await leave();
      await cards(ten(toTrash));
      expect(applies().textContent).toMatch(/10/);
      await leave();
    }
    locale = "en";
    expect(seen.size).toBe(LOCALES.length);
  });
});

describe("the line above the changes of an answer", () => {
  const line = (...all: [AiRunProposalView["status"], AiRunProposalView["undo"]?][]) => stateText(all.map(([status, undo = null]) => ({ status, undo })));
  it("says how things are now, whatever was done before", () => {
    expect(line(["open"], ["open"])).toBe("Not done yet: 2 changes wait for you");
    // Pressed for in another tab: it waits for nobody any more, and isn't made yet.
    expect(line(["applying"], ["applied", "ready"])).toBe("Applying…");
    expect(line(["open"], ["applying"], ["applied", "ready"])).toBe("1 done, 1 still waits for you");
    expect(line(["applied", "ready"], ["applied", "redone"])).toBe("Done");
    expect(line(["applied", "undone"], ["applied", "final"])).toBe("Undone");
    expect(line(["applied", "undone"], ["applied", "redone"])).toBe("1 applied, 1 not");
    expect(line(["applied", "ready"], ["failed"], ["dismissed"])).toBe("1 applied, 2 not");
    // Closed by the app, as a newer one has taken their place: nobody dismissed them.
    const closed = { status: "dismissed", undo: null, replaced: true } as const;
    expect([stateText([closed, closed]), stateText([closed, { status: "dismissed", undo: null }])]).toEqual(["Replaced by a newer suggestion", "Dismissed"]);
  });
});

describe("what was read from outside for a change", () => {
  afterEach(() => void (locale = "en"));
  const read = [
    { kind: "page", id: "s1", title: "Supplier prices", icon: null },
    { kind: "row", id: "s2", title: "Fair", icon: null, database: "Events" },
  ] as const;
  const added = (over: Partial<AiRunProposalView> = {}) =>
    change("p1", { status: "open", tool: "append_to_page", targetId: "g1", waits: ["outside"], outsideRead: [...read], ...over }, { place: { kind: "page", id: "g1", title: "Kitchen notes", icon: null }, changes: [{ kind: "append", end: "", markdown: "Flour is dearer" }] });

  it("is named with the way there, with the comma of the language", async () => {
    server.me.applyAiChanges = true;
    await cards([added()]);
    const names = () => box.querySelector("[data-ai-outside-read]")!;
    expect(names().textContent).toBe("Read for it: Supplier prices, Fair (Events)");
    expect(names().all().flatMap((n) => (n.nodeName === "A" ? [n.getAttribute("href")] : []))).toEqual(["/page/s1", "/page/s2"]);
    await leave();
    // Once for all of them where they stand in a list.
    await cards([added(), { ...added(), proposal: { ...added().proposal, id: "p2" } }]);
    expect(box.querySelectorAll("[data-ai-outside-read]")).toHaveLength(1);
    await leave();
    locale = "ar";
    await cards([added()]);
    expect(names().textContent).toBe("ما قُرئ: \u2068Supplier prices\u2069، \u2068Fair (Events)\u2069");
    await leave();
    // An answer of an earlier version doesn't say.
    locale = "en";
    await cards([added({ outsideRead: undefined })]);
    expect(names()).toBeNull();
  });

  it("can be said to be one's own once the change is made, by a press and after a question", async () => {
    server.me.applyAiChanges = true;
    server.marks = { s1: 3, g1: 1 };
    await cards([added()]);
    const offer = () => box.querySelector("[data-own-words-offer]");
    expect(offer()).toBeNull();
    await click("Apply");
    // The page that was read, and the one written into: not one that has no mark the person may take off.
    expect(offer()!.all().flatMap((n) => (n.nodeName === "BUTTON" ? [n.textContent] : []))).toEqual(["“Supplier prices”: no longer count as from outside…", "“Kitchen notes”: no longer count as from outside…"]);
    expect(questions).toEqual([]);
    await click("“Supplier prices”: no longer count as from outside…");
    expect(questions).toEqual([expect.stringContaining("3 pages and rows are marked")]);
    expect(asked.at(-1)!.path).toBe("/pages/s1/outside");
    expect(offer()!.textContent).not.toContain("Supplier prices");
    // Read again later, it is no news any more: the page's menu has it.
    await leave();
    await draw(<ChangeCards answer="a1" />);
    expect(offer()).toBeNull();
    expect(button("Undo")).toBeTruthy();
    await leave();
    // Taken back, there is nothing of it left to say.
    await cards([added()]);
    await click("Apply");
    expect(offer()).toBeTruthy();
    await click("Undo");
    expect(offer()).toBeNull();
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

  it("stands with the others that are open in one list, unticked and with its text, once that is known", async () => {
    server.changes = [newPage(1, { waits: [] }), newPage(2, { waits: [] }), change("p3")];
    const views = () => server.changes.map((c) => c.proposal);
    let answer = () => {};
    const answers = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/changes")) await new Promise<void>((go) => (answer = go));
      return answers(url, init);
    });
    function List() {
      const run = useQuery({ queryKey: aiRunKey("a1"), queryFn: () => aiRunsApi.run("a1"), initialData: { run: {}, proposals: views(), runsOn: true } as never, staleTime: Infinity });
      return <ProposalList runId="a1" proposals={run.data?.proposals ?? []} />;
    }
    await draw(<List />);
    // Nothing to press before what it would write is on the screen.
    expect(box.querySelector("[data-ai-apply-ticked]")).toBeNull();
    expect(button("Apply")).toBeUndefined();
    vi.stubGlobal("fetch", answers);
    await React.act(async () => answer());
    await settled();
    expect(box.querySelectorAll("[data-ai-text]").map((n) => n.textContent)).toEqual(["Notes on room 1", "Notes on room 2"]);
    expect(box.querySelector("[data-ai-apply-ticked]")!.hasAttribute("disabled")).toBe(true);
    // A run doesn't say why each waits.
    expect(box.querySelector("[data-ai-waits]")).toBeNull();
    await React.act(async () => propsOf(box.querySelector("[data-ai-tick-all]")!).onChange());
    await settled();
    await click("Apply all (2)");
    expect(asked).toEqual([{ path: "/ai/runs/a1/apply", body: { proposals: [{ id: "n1", revision: "r-n1" }, { id: "n2", revision: "r-n2" }], today: expect.any(String) } }]);
    expect(box.querySelector("[data-ai-state]")!.textContent).toBe("Done");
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
    server.changes = [change("p1", { tool: "trash_row", place: null, summary: "The old hotel", along: { pages: 2, above: [] } })];
    await draw(<Section />);
    expect(box.textContent).toContain("Move to the trash (with 2 pages below)");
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
