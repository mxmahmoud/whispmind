import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type AuditEvent, type MessageKey } from "@whispmind/shared";
import { AuditLogAdmin, auditDetails, unnamedTarget } from "../src/pages/AuditLogAdmin";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

const line = (action: string, details: Record<string, unknown>): AuditEvent => ({
  id: "e1",
  createdAt: "2026-11-11T10:00:00.000Z",
  actor: { id: "u1", name: "Alice", email: "alice@example.com" },
  action,
  target: { type: "ai_run", id: "r1", label: null },
  details,
  ip: null,
});

describe("the details of an AI run in the activity log", () => {
  it("say where it came from, how it ended and how many requests it made", () => {
    expect(auditDetails(line("ai.run_started", { via: "chat" }))).toEqual([t("audit.via.chat")]);
    expect(auditDetails(line("ai.run_finished", { via: "chat", status: "done", calls: 4, durationMs: 90_000 }))).toEqual([
      t("audit.via.chat"),
      t("audit.detail.modelCalls", { count: 4 }),
    ]);
    expect(auditDetails(line("ai.run_finished", { via: "automation", automation: "a1", status: "failed", error: "time_limit", calls: 1 }))).toEqual([
      t("audit.via.automation"),
      t("ai.runError.time_limit"),
      t("audit.detail.modelCalls", { count: 1 }),
    ]);
    // An error a newer server knows.
    expect(auditDetails(line("ai.run_finished", { via: "chat", status: "failed", error: "unheard_of", calls: 0 }))[1]).toBe(t("ai.runError.error"));
    expect(auditDetails(line("ai.run_stopped", { via: "chat", member: "Alice" }))).toEqual([t("audit.via.chat"), t("audit.detail.member", { value: "Alice" })]);
  });

  it("say what an applied suggestion did, and how many rows it added", () => {
    expect(auditDetails(line("ai.proposal_applied", { tool: "create_page" }))).toEqual([t("ai.changes.tool.create_page")]);
    expect(auditDetails(line("ai.proposal_applied", { tool: "add_database_row", rows: 3 }))).toEqual([
      t("ai.changes.tool.add_database_row"),
      t("gallery.rows", { count: 3 }),
    ]);
    // A tool a newer server knows.
    expect(auditDetails(line("ai.proposal_applied", { tool: "unheard_of" }))).toEqual([t("ai.changes.tool.other")]);
  });
});

describe("a public link or form in the activity log", () => {
  it("says that its button was published anew, and that somebody took it over", () => {
    const facts = { blockId: "b1", password: false, expiresAt: null };
    expect(auditDetails(line("form.public_link_changed", { ...facts, published: true }))).toEqual([t("audit.detail.published")]);
    expect(auditDetails(line("form.public_link_changed", { ...facts, published: true, takenOver: true }))).toEqual([t("audit.detail.published"), t("audit.detail.takenOver")]);
    expect(auditDetails(line("page.public_link_changed", { includeSubpages: true, password: true, expiresAt: null, takenOver: true }))).toEqual([t("audit.detail.takenOver"), t("audit.detail.password")]);
    expect(auditDetails(line("form.public_link_changed", facts))).toEqual([]);
  });
});

describe("an automation in the activity log", () => {
  const titles = new Map([
    ["db1", "Payments"],
    ["db2", ""],
  ]);
  const said = (database: string, databases?: ReadonlyMap<string, string>) => auditDetails(line("automation.created", { database, via: "template" }), databases);

  it("says which database it belongs to, once the titles are known", () => {
    expect(said("db1", titles)).toEqual([t("audit.via.template"), t("audit.detail.database", { value: "Payments" })]);
    expect(said("db2", titles)[1]).toBe(t("audit.detail.database", { value: t("common.untitled") }));
    expect(said("db1")).toEqual([t("audit.via.template")]);
  });

  it("doesn't name a database the reader can't open, nor show its id", () => {
    expect(said("db3", titles)[1]).toBe(t("audit.detail.databaseUnknown"));
  });

  it("says why it was paused, also on a line from before the reason was written with it", () => {
    const paused = (details: Record<string, unknown>) => auditDetails(line("automation.paused", details), titles);
    expect(paused({ database: "db1", reason: "errors" })).toEqual(["after repeated errors", t("audit.detail.database", { value: "Payments" })]);
    expect(paused({ database: "db1", reason: "column" })[0]).toBe(t("audit.reason.column"));
    // Then a routine was paused for one reason only, and the line's own words said it.
    expect(paused({ database: "db1" })).toEqual(["after repeated errors", t("audit.detail.database", { value: "Payments" })]);
    expect(paused({ personal: true })).toEqual(["after repeated errors"]);
    // No other line gets a reason that it doesn't have.
    expect(auditDetails(line("automation.disabled", { database: "db1" }), titles)).toEqual([t("audit.detail.database", { value: "Payments" })]);
  });

  it("is said to have no name when it has none", () => {
    expect(unnamedTarget("automation")).toBe(t("audit.unnamedAutomation"));
    expect(unnamedTarget("page")).toBe(t("common.untitled"));
    expect(unnamedTarget("user")).toBe("—");
  });
});

describe("a line the server wrote by itself, or about somebody's own routine", () => {
  const event = (patch: Partial<AuditEvent>): AuditEvent => ({
    id: "e1",
    createdAt: "2026-11-11T10:00:00.000Z",
    actor: null,
    action: "automation.paused",
    target: { type: "automation", id: "a1", label: null },
    details: { personal: true },
    ip: null,
    ...patch,
  });
  /** The whole log, drawn with these lines. */
  const drawn = (...events: AuditEvent[]) => {
    const client = new QueryClient();
    client.setQueryData(["admin", "audit", { category: "", actorId: "", q: "", from: "", to: "" }], { pages: [{ events, next: null }], pageParams: [""] });
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(AuditLogAdmin))));
  };
  /** The words of its one line, without the tags. */
  const said = (patch: Partial<AuditEvent>) => drawn(event(patch)).match(/<li[^>]*data-audit-event[^>]*>(.*?)<\/li>/)![1]!.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'");

  it("says that a pause was made automatically, of somebody's own routine", () => {
    const line = said({});
    expect(line).toContain("Automatically");
    expect(line).not.toContain("Unknown person");
    expect(line).toContain("Somebody's own routine");
    expect(line).not.toContain("without a name");
  });

  it("says the same of every line that is the server's own doing", () => {
    expect(said({ action: "automation.paused", details: { database: "db1" }, target: { type: "automation", id: "a1", label: "Water the plants" } })).toContain("Automatically");
    // A file that was deleted because nothing showed it any more.
    expect(said({ action: "file.deleted", target: { type: "page", id: "p1", label: "Ideas" }, details: { file: "a.png", automatic: true } })).toContain("Automatically");
  });

  it("keeps the old words where a person is unknown, or a routine of a database has no name", () => {
    const failed = said({ action: "auth.login_failed", target: null, details: { email: "nobody@example.com" } });
    expect(failed).toContain("Unknown person");
    expect(failed).not.toContain("Automatically");
    const unnamed = said({ action: "automation.deleted", actor: { id: "u1", name: "Alex", email: null }, details: { database: "db1" } });
    expect(unnamed).toContain("Routine without a name");
    expect(unnamed).not.toContain("own routine");
    // From the company directory, as before.
    expect(said({ action: "user.disabled", target: { type: "user", id: "u2", label: "Alex" }, details: { via: "scim" } })).toContain("Company directory (SCIM)");
  });
});

describe("what was changed of a routine, in the activity log", () => {
  const all = ["access", "conditions", "enabled", "name", "readScope", "readsAll", "runsAs", "steps", "timeZone", "trigger"];
  const said = (keys: string[], action = "automation.changed") => auditDetails(line(action, { keys }));

  afterEach(() => setLocaleResolver(() => "en"));

  it.each(["en", "de", "fr", "es", "it"] as const)("is said in words, not as the fields are called: %s", (locale) => {
    setLocaleResolver(() => locale);
    const words = all.map((key) => t(`audit.part.${key}` as MessageKey));
    for (const [at, word] of words.entries()) expect(word, all[at]).not.toBe(`audit.part.${all[at]}`);
    expect(new Set(words).size).toBe(all.length);
    expect(said(all)).toEqual([t("audit.detail.keys", { value: words.join(", ") })]);
  });

  it("reads as a sentence in English", () => {
    expect(said(["steps", "trigger"])).toEqual(["changed: steps, when"]);
  });

  it("keeps the raw name of a field a newer server knows, and of what is changed in the settings", () => {
    expect(said(["steps", "somethingNew"])).toEqual([t("audit.detail.keys", { value: `${t("audit.part.steps" as MessageKey)}, somethingNew` })]);
    expect(said(["name", "steps"], "settings.changed")).toEqual([t("audit.detail.keys", { value: "name, steps" })]);
  });
});
