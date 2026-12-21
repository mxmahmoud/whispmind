import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { REMINDER_TEXT_MAX, t, type CommentNotification, type Reminder } from "@whispmind/shared";
import { WhenPicker } from "../src/components/ReminderDialog";
import { entryText, FeedEntry, feedReminderBody, RemindersHeader } from "../src/pages/RemindersPage";
import { fromInputValue, reminderChange, timeKept, toInputValue } from "../src/lib/reminders";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

const entry = (over: Partial<CommentNotification> = {}): CommentNotification => ({
  id: "n1",
  kind: "automation",
  pageId: "p1",
  pageTitle: "Weekly plan",
  pageIcon: null,
  threadId: null,
  actorName: "",
  title: "Backup finished",
  excerpt: "First line\nSecond line",
  createdAt: "2026-11-11T10:00:00.000Z",
  read: false,
  ...over,
});

const render = (n: CommentNotification) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ul>
        <FeedEntry n={n} />
      </ul>
    </MemoryRouter>,
  );

describe("the time field of a reminder", () => {
  it("has no minimum of its own, so that the text of a reminder that is due can still be saved", () => {
    expect(renderToStaticMarkup(<WhenPicker value="2020-01-01T09:00" onChange={() => {}} />)).not.toMatch(/\smin=/);
  });
});

describe("changing one of one's own reminders", () => {
  const past: Pick<Reminder, "remindAt"> = { remindAt: new Date(2020, 0, 1, 9, 0).toISOString() };

  it("sends only the text when the time was left as it is, even though it has passed", () => {
    const when = toInputValue(new Date(past.remindAt));
    expect(timeKept(past, when)).toBe(true);
    expect(reminderChange(past, fromInputValue(when)!, when, "  New text ")).toEqual({ text: "New text" });
  });

  it("sends the time too when it was changed", () => {
    const when = "2030-05-06T07:08";
    const body = reminderChange(past, fromInputValue(when)!, when, "Text");
    expect(timeKept(past, when)).toBe(false);
    expect(body.date).toBe(when);
    expect(body.remindAt).toBe(new Date(2030, 4, 6, 7, 8).toISOString());
  });
});

describe("the button for a reminder of one's own", () => {
  it("is shown to members and hidden from guests, who have no inbox", () => {
    expect(renderToStaticMarkup(<RemindersHeader guest={false} onNew={() => {}} />)).toContain("data-new-reminder");
    const guest = renderToStaticMarkup(<RemindersHeader guest onNew={() => {}} />);
    expect(guest).not.toContain("data-new-reminder");
    expect(guest).toContain(t("reminders.title"));
  });
});

describe("the feed", () => {
  it("shows a notice with a bell, its heading and its text with the line breaks kept", () => {
    const out = render(entry());
    expect(out).toContain("lucide-bell");
    expect(out).toContain("Backup finished");
    expect(out).toContain("whitespace-pre-line");
    expect(out).toContain("First line\nSecond line");
    expect(out).toContain('data-remind-later="n1"');
  });

  it("shows a notice of Whispmind itself the same way", () => {
    const out = render(entry({ kind: "system", title: "Update available", excerpt: "Version 2" }));
    expect(out).toContain("lucide-bell");
    expect(out).toContain("Update available");
  });

  it("shows a mention by who wrote it, with no heading of its own, and still offers a reminder", () => {
    const out = render(entry({ kind: "mention", title: undefined, actorName: "Sam", excerpt: "Look at this", threadId: "t1" }));
    expect(out).toContain(t("comments.mentionedYou", { name: "Sam" }));
    expect(out).not.toContain("whitespace-pre-line");
    expect(out).toContain("/page/p1?comment=t1");
    expect(out).toContain('data-remind-later="n1"');
  });
});

describe("remind me later on a feed entry", () => {
  const at = new Date(2026, 10, 12, 9, 0);

  it("names the reminder by the heading, about the entry's page", () => {
    expect(feedReminderBody(entry(), at)).toEqual({ text: "Backup finished", date: "2026-11-12T09:00", remindAt: at.toISOString(), pageId: "p1" });
  });

  it("uses the start of the text when there is no heading, on one line and cut to the length of a reminder", () => {
    expect(entryText(entry({ title: null, excerpt: "First line\n\nSecond   line" }))).toBe("First line Second line");
    expect(entryText(entry({ title: undefined, excerpt: "x".repeat(REMINDER_TEXT_MAX + 50) }))).toHaveLength(REMINDER_TEXT_MAX);
  });

  it("has no limit of a year, so a time far ahead is fine", () => {
    const far = new Date(2030, 0, 1, 9, 0);
    expect(feedReminderBody(entry(), far).remindAt).toBe(far.toISOString());
  });
});

describe("a time that does not exist on this device", () => {
  it("is read as the time just after it, not refused, where the clocks go forward", () => {
    const before = process.env.TZ;
    process.env.TZ = "Europe/Berlin";
    try {
      // 2026-03-29 02:30 does not exist in Berlin: the clocks go from 02:00 to 03:00.
      const gap = new Date(2026, 2, 29, 2, 30);
      const at = fromInputValue("2026-03-29T02:30");
      expect(at).not.toBeNull();
      expect(at!.getTime()).toBe(gap.getTime());
      // Only when the zone could be set is the time moved to 03:30.
      if (gap.getHours() === 3) expect(toInputValue(at!)).toBe("2026-03-29T03:30");
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it("is still refused when the parts are not a real date and time", () => {
    for (const value of ["2026-02-30T07:03", "2026-13-05T07:03", "2026-01-05T24:00", "2026-01-05T07:60", "2026-04-31T10:00"])
      expect(fromInputValue(value)).toBeNull();
  });
});
