import { describe, expect, it, vi } from "vitest";
import { t, type AuditEvent } from "@whispmind/shared";
import { auditDetails } from "../src/pages/AuditLogAdmin";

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
});
