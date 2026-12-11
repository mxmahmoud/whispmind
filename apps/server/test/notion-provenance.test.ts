import { describe, expect, it } from "vitest";
import { decideImportMutation, importFingerprint, type ImportUnitState } from "../src/notion/provenance.js";

const baseline = importFingerprint({ title: "Synthetic", cells: [1, 2] });
const edited = importFingerprint({ title: "Local edit", cells: [1, 2] });
const complete: ImportUnitState = { status: "complete", baseline, sourceRevision: "r1" };
const pending: ImportUnitState = { status: "pending", baseline };
const decide = (target: Parameters<typeof decideImportMutation>[0]["target"], overrides: Partial<Parameters<typeof decideImportMutation>[0]> = {}) =>
  decideImportMutation({ target, sourceRevision: "r2", sourceComplete: true, refresh: false, mode: "transactional", ...overrides });

describe("Notion import provenance", () => {
  it("fingerprints a canonical projection without losing array order or nulls", () => {
    expect(importFingerprint({ cells: [1, 2], title: "Synthetic" })).toBe(baseline);
    expect(importFingerprint({ title: "Synthetic", cells: [2, 1] })).not.toBe(baseline);
    expect(importFingerprint({ value: null })).not.toBe(importFingerprint({}));
  });

  it("creates only for a new identity and never interprets incomplete discovery as absence", () => {
    expect(decide({ status: "new" })).toEqual({ action: "create" });
    expect(decide({ status: "new" }, { sourceComplete: false })).toEqual({ action: "conflict", reason: "incomplete_source" });
    for (const reason of ["unavailable", "moved", "locked"] as const) {
      expect(decide({ status: "blocked", reason })).toEqual({ action: "conflict", reason });
    }
  });

  it("does not adopt an unknown legacy baseline on a changed import or refresh", () => {
    const target = { status: "existing", state: null, current: baseline, legacyRevision: "r1" } as const;
    expect(decide(target)).toEqual({ action: "conflict", reason: "legacy" });
    expect(decide(target, { sourceRevision: "r1" })).toEqual({ action: "skip", reason: "unchanged" });
    expect(decide(target, { sourceRevision: "r1", refresh: true })).toEqual({ action: "conflict", reason: "legacy" });
  });

  it("applies only a matching baseline for changed or refresh SQL units", () => {
    expect(decide({ status: "existing", state: complete, current: baseline })).toEqual({ action: "apply" });
    expect(decide({ status: "existing", state: complete, current: edited })).toEqual({ action: "conflict", reason: "local_edit" });
    expect(decide({ status: "existing", state: complete, current: edited }, { sourceRevision: "r1" })).toEqual({ action: "skip", reason: "unchanged" });
    expect(decide({ status: "existing", state: complete, current: edited }, { sourceRevision: "r1", refresh: true })).toEqual({ action: "conflict", reason: "local_edit" });
  });

  it("resumes only a pending unit whose precondition still holds", () => {
    expect(decide({ status: "existing", state: pending, current: baseline })).toEqual({ action: "apply" });
    expect(decide({ status: "existing", state: pending, current: edited })).toEqual({ action: "conflict", reason: "local_edit" });
    expect(decide({ status: "existing", state: { status: "pending", baseline: "unknown" }, current: baseline })).toEqual({ action: "conflict", reason: "interrupted" });
  });

  it("does not treat a content fingerprint as an offline editing fence", () => {
    expect(decide({ status: "existing", state: complete, current: baseline }, { mode: "collaborative", canInitializeContent: true })).toEqual({ action: "conflict", reason: "collaborative_replacement" });
    expect(decide({ status: "existing", state: pending, current: baseline }, { mode: "collaborative" })).toEqual({ action: "conflict", reason: "collaborative_replacement" });
    expect(decide({ status: "existing", state: pending, current: baseline }, { mode: "collaborative", canInitializeContent: true })).toEqual({ action: "apply" });
  });
});
