import { expect, it } from "vitest";
import { isCalculationReady, type SnapshotState } from "../src/editor/widgets/calculation";

const confirmed: SnapshotState = { online: true, success: true, fetchedAfterMount: true, native: true, invalidated: false, pending: 0, mutating: 0 };

it("keeps a confirmed native snapshot ready during a background refresh", () => {
  // The refresh state is not an input: a poll of unchanged data must not hide calculated values.
  expect(isCalculationReady(confirmed)).toBe(true);
});

it("is not ready for cached, offline, queued, optimistic or invalidated snapshots", () => {
  expect(isCalculationReady({ ...confirmed, fetchedAfterMount: false })).toBe(false);
  expect(isCalculationReady({ ...confirmed, online: false })).toBe(false);
  expect(isCalculationReady({ ...confirmed, success: false })).toBe(false);
  expect(isCalculationReady({ ...confirmed, native: false })).toBe(false);
  expect(isCalculationReady({ ...confirmed, invalidated: true })).toBe(false);
  expect(isCalculationReady({ ...confirmed, pending: 1 })).toBe(false);
  expect(isCalculationReady({ ...confirmed, mutating: 1 })).toBe(false);
});
