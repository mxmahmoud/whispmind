import { describe, expect, it } from "vitest";
import { reminderInput, reminderPatch, snoozeInput, SNOOZE_MAX_DAYS, t, type Reminder } from "@whispmind/shared";
import {
  freshReminders,
  fromInputValue,
  goesOffAt,
  keptShown,
  laterPresets,
  laterProblem,
  reminderBody,
  shownKey,
  toInputValue,
  whenError,
} from "../src/lib/reminders";

const reminder = (over: Partial<Reminder> = {}): Reminder => ({
  id: "r1",
  pageId: "p1",
  pageTitle: "Page",
  pageIcon: null,
  date: "2026-11-15T09:00",
  remindAt: "2026-11-15T08:00:00.000Z",
  text: "",
  source: "mention",
  snoozedUntil: null,
  due: true,
  ...over,
});

// A Wednesday afternoon, in whatever time zone the tests run in.
const now = new Date(2026, 10, 11, 14, 37, 20);

describe("times of reminders on this device", () => {
  it("writes and reads the value of a datetime-local field", () => {
    expect(toInputValue(new Date(2026, 0, 5, 7, 3))).toBe("2026-01-05T07:03");
    expect(fromInputValue("2026-01-05T07:03")?.getTime()).toBe(new Date(2026, 0, 5, 7, 3).getTime());
  });

  it("refuses what is not a real date and time", () => {
    for (const value of ["", "2026-01-05", "2026-13-05T07:03", "2026-02-30T07:03", "2026-01-05T25:00", "tomorrow"]) expect(fromInputValue(value)).toBeNull();
  });

  it("offers an hour, tomorrow at 9:00 and next week at 9:00, all in the future", () => {
    const [hour, tomorrow, week] = laterPresets(now);
    expect([hour!.key, tomorrow!.key, week!.key]).toEqual(["hour", "tomorrow", "nextWeek"]);
    expect(hour!.at.getTime()).toBe(new Date(2026, 10, 11, 15, 37).getTime());
    expect(toInputValue(tomorrow!.at)).toBe("2026-11-12T09:00");
    expect(toInputValue(week!.at)).toBe("2026-11-18T09:00");
    for (const p of laterPresets(now)) expect(p.at.getTime()).toBeGreaterThan(now.getTime());
  });

  it("offers tomorrow at 9:00 late at night as well, and an hour across midnight", () => {
    const late = new Date(2026, 11, 31, 23, 50);
    const [hour, tomorrow] = laterPresets(late);
    expect(toInputValue(hour!.at)).toBe("2027-01-01T00:50");
    expect(toInputValue(tomorrow!.at)).toBe("2027-01-01T09:00");
  });

  it("checks a time: past, and for Later more than a year ahead", () => {
    const day = 86_400_000;
    expect(laterProblem(new Date(now.getTime() - 1), now)).toBe("past");
    expect(laterProblem(now, now)).toBe("past");
    expect(laterProblem(new Date(now.getTime() + 60_000), now)).toBeNull();
    expect(laterProblem(new Date(now.getTime() + SNOOZE_MAX_DAYS * day), now)).toBeNull();
    expect(laterProblem(new Date(now.getTime() + SNOOZE_MAX_DAYS * day + 1), now)).toBe("range");
    // A new reminder may be set further ahead.
    expect(laterProblem(new Date(now.getTime() + 400 * day), now, false)).toBeNull();
  });

  it("says what is wrong in words", () => {
    expect(whenError(null)).toBe(t("reminders.timeNeeded"));
    expect(whenError(new Date(now.getTime() - 1000), false, now)).toBe(t("reminders.pastTime"));
    expect(whenError(new Date(now.getTime() + 400 * 86_400_000), true, now)).toBe(t("reminders.snoozeRange"));
    expect(whenError(new Date(now.getTime() + 3_600_000), true, now)).toBeNull();
  });
});

describe("what is sent to the server", () => {
  it("builds a reminder the server accepts, with the time worked out from the written date", () => {
    const at = new Date(2026, 10, 12, 9, 0);
    const body = reminderBody(at, "  Call the dentist  ", "p1");
    expect(body).toEqual({ text: "Call the dentist", date: "2026-11-12T09:00", remindAt: at.toISOString(), pageId: "p1" });
    expect(reminderInput.safeParse(body).success).toBe(true);
    expect(reminderPatch.safeParse({ text: body.text, date: body.date, remindAt: body.remindAt }).success).toBe(true);
  });

  it("leaves out the page of a note of its own, which needs a text", () => {
    const body = reminderBody(new Date(2026, 10, 12, 9, 0), "Water the plants");
    expect("pageId" in body).toBe(false);
    expect(reminderInput.safeParse(body).success).toBe(true);
    expect(reminderInput.safeParse(reminderBody(new Date(2026, 10, 12, 9, 0), "")).success).toBe(false);
  });

  it("keeps the text within its limit", () => {
    const body = reminderBody(new Date(2026, 10, 12, 9, 0), "x".repeat(500), "p1");
    expect(body.text).toHaveLength(300);
    expect(reminderInput.safeParse(body).success).toBe(true);
  });

  it("builds the time of Later as an instant the server accepts", () => {
    const until = laterPresets(now)[0]!.at.toISOString();
    expect(snoozeInput.safeParse({ until }).success).toBe(true);
  });
});

describe("reminders shown as notifications", () => {
  const nowMs = new Date("2026-11-15T08:30:00.000Z").getTime();

  it("goes by the time of Later when there is one", () => {
    expect(goesOffAt(reminder())).toBe("2026-11-15T08:00:00.000Z");
    expect(goesOffAt(reminder({ snoozedUntil: "2026-11-15T10:00:00.000Z" }))).toBe("2026-11-15T10:00:00.000Z");
  });

  it("shows a due reminder once", () => {
    const r = reminder();
    expect(freshReminders([r], [], nowMs)).toEqual([r]);
    expect(freshReminders([r], [shownKey(r)], nowMs)).toEqual([]);
  });

  it("shows it again when it was postponed and its new time has come", () => {
    const first = reminder();
    const later = reminder({ snoozedUntil: "2026-11-15T08:20:00.000Z" });
    expect(shownKey(first)).not.toBe(shownKey(later));
    expect(freshReminders([later], [shownKey(first)], nowMs)).toEqual([later]);
    expect(freshReminders([later], [shownKey(first), shownKey(later)], nowMs)).toEqual([]);
  });

  it("does not show one that is not due, or more than a day late", () => {
    expect(freshReminders([reminder({ due: false })], [], nowMs)).toEqual([]);
    expect(freshReminders([reminder()], [], nowMs + 25 * 3600_000)).toEqual([]);
    // Late is counted from the time of Later.
    const postponed = reminder({ snoozedUntil: "2026-11-16T08:00:00.000Z" });
    expect(freshReminders([postponed], [], new Date("2026-11-16T09:00:00.000Z").getTime())).toEqual([postponed]);
  });

  it("does not show one that came while the person was kept out", () => {
    expect(freshReminders([reminder({ quiet: true })], [], nowMs)).toEqual([]);
  });

  it("counts a remembered bare id (from before Later) as shown for a reminder not postponed only", () => {
    expect(freshReminders([reminder()], ["r1"], nowMs)).toEqual([]);
    const postponed = reminder({ snoozedUntil: "2026-11-15T08:20:00.000Z" });
    expect(freshReminders([postponed], ["r1"], nowMs)).toEqual([postponed]);
  });

  it("forgets reminders that are no longer listed or have a new time", () => {
    const old = reminder();
    const moved = reminder({ snoozedUntil: "2026-11-15T08:20:00.000Z" });
    const gone = reminder({ id: "r2" });
    const kept = keptShown([moved], [shownKey(old), shownKey(gone)], [moved]);
    expect(kept).toEqual([shownKey(moved)]);
  });
});
