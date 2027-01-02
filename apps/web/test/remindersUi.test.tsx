import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { REMINDER_TEXT_MAX, t, type CommentNotification, type Reminder } from "@whispmind/shared";
import { submitOnEnter } from "../src/components/QuickCapture";
import { menuStep, WhenPicker } from "../src/components/ReminderDialog";
import { entryText, FeedEntry, feedReminderBody, ReminderItem, RemindersHeader, RemindersPage } from "../src/pages/RemindersPage";
import { commentNotificationsKey } from "../src/comments/queries";
import { fromInputValue, remindersKey, reminderChange, timeKept, toInputValue } from "../src/lib/reminders";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});
const me = vi.hoisted(() => ({ role: "member" }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: me.role } }) }));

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

const render = (n: CommentNotification, guest = false) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ul>
        <FeedEntry n={n} guest={guest} />
      </ul>
    </MemoryRouter>,
  );

describe("the time field of a reminder", () => {
  it("has no minimum of its own, so that the text of a reminder that is due can still be saved", () => {
    expect(renderToStaticMarkup(<WhenPicker value="2020-01-01T09:00" onChange={() => {}} />)).not.toMatch(/\smin=/);
  });
});

describe("changing one of one's own reminders", () => {
  const past: Pick<Reminder, "remindAt" | "snoozedUntil"> = { remindAt: new Date(2020, 0, 1, 9, 0).toISOString(), snoozedUntil: null };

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

  it("takes the time a postponed one was put off to as its time", () => {
    const postponed = { ...past, snoozedUntil: new Date(2030, 0, 2, 9, 0).toISOString() };
    expect(timeKept(postponed, "2030-01-02T09:00")).toBe(true);
    expect(timeKept(postponed, "2020-01-01T09:00")).toBe(false);
    expect(reminderChange(postponed, new Date(2030, 0, 2, 9, 0), "2030-01-02T09:00", "Text")).toEqual({ text: "Text" });
  });
});

describe("a reminder in the list", () => {
  const reminder = (over: Partial<Reminder> = {}): Reminder => ({
    id: "r1",
    pageId: "p1",
    pageTitle: "Weekly plan",
    pageIcon: null,
    date: "2026-11-15T09:00",
    remindAt: "2026-11-15T08:00:00.000Z",
    text: "Water the plants",
    source: "custom",
    snoozedUntil: null,
    due: true,
    ...over,
  });
  const none = () => undefined;
  const item = (r: Reminder, laterOpen = false) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <ReminderItem r={r} laterOpen={laterOpen} onLater={none} onDone={none} onEdit={none} onDelete={none} />
      </MemoryRouter>,
    );
  const line = (html: string) => /data-reminder-when="true">(.*?)<\/a>/.exec(html)![1]!.split(/<[^>]*>/).join("");

  it("says the time before the page, whose title is what a narrow screen cuts off", () => {
    const at = t("reminders.at", { when: "" }).trim();
    expect(line(item(reminder()))).toMatch(new RegExp(`^${at} .+ · 📄 Weekly plan$`));
    const postponed = line(item(reminder({ source: "mention", snoozedUntil: "2026-12-29T08:00:00.000Z" })));
    expect(postponed.startsWith(t("reminders.snoozedTo", { when: "" }).trim())).toBe(true);
    expect(postponed.endsWith("Weekly plan")).toBe(true);
    // Named by the page already: only the time.
    expect(line(item(reminder({ text: "" })))).not.toContain("Weekly plan");
  });

  it("cuts the name of the page at its own end, whichever way it runs", () => {
    expect(item(reminder({ pageTitle: "خطة الأسبوع" }))).toContain('<span dir="rtl" class="truncate">📄 خطة الأسبوع</span>');
  });

  it("gives each of its buttons a finger's room on a phone, under the text and beside it", () => {
    const html = item(reminder());
    const buttons = [...html.matchAll(/<button [^>]*class="([^"]*)"/g)].map((m) => m[1]!.split(" "));
    // Later, Done, Edit, Delete.
    expect(buttons).toHaveLength(4);
    for (const classes of buttons) expect(classes).toEqual(expect.arrayContaining(["max-md:min-h-11", "max-md:min-w-11"]));
    // What the buttons grew by is taken from the margins around them, so that they don't push each other or the text.
    const row = /<span class="([^"]*)"><button/.exec(html)![1]!.split(" ");
    expect(row).toEqual(expect.arrayContaining(["gap-x-1", "max-sm:-mb-2", "sm:max-md:-my-1"]));
  });

  it("says that Later opens a menu, and whether it is open", () => {
    expect(item(reminder())).toMatch(/aria-haspopup="menu" aria-expanded="false" data-reminder-later="r1"/);
    expect(item(reminder(), true)).toMatch(/aria-expanded="true" data-reminder-later="r1"/);
    expect(item(reminder({ due: false }))).not.toContain("data-reminder-later");
  });
});

describe("the keys of the menu Later", () => {
  it("go through its entries and round at the ends", () => {
    expect(menuStep("ArrowDown", 0, 4)).toBe(1);
    expect(menuStep("ArrowDown", 3, 4)).toBe(0);
    expect(menuStep("ArrowUp", 0, 4)).toBe(3);
    expect(menuStep("ArrowUp", 2, 4)).toBe(1);
    expect(menuStep("Home", 2, 4)).toBe(0);
    expect(menuStep("End", 1, 4)).toBe(3);
    expect(menuStep("Enter", 1, 4)).toBeNull();
    expect(menuStep("ArrowDown", 0, 0)).toBeNull();
  });
});

describe("Enter in quick capture", () => {
  const press = (over: Record<string, unknown> = {}) => {
    const form = { requestSubmit: vi.fn() };
    const e = { key: "Enter", shiftKey: false, nativeEvent: { isComposing: false }, currentTarget: { form }, preventDefault: vi.fn(), ...over };
    submitOnEnter(e as unknown as Parameters<typeof submitOnEnter>[0]);
    return { sent: form.requestSubmit.mock.calls.length, kept: !e.preventDefault.mock.calls.length };
  };

  it("sends the form through the browser, which refuses a date filled in by half", () => {
    expect(press()).toEqual({ sent: 1, kept: false });
  });

  it("stays in the text with Shift, while a word is composed, and for other keys", () => {
    for (const over of [{ shiftKey: true }, { nativeEvent: { isComposing: true } }, { key: "a" }]) expect(press(over)).toEqual({ sent: 0, kept: true });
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
    expect(out).toContain('aria-haspopup="menu" aria-expanded="false" data-remind-later="n1"');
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

describe("a routine's notice in the feed", () => {
  const notice = (over: Partial<CommentNotification> = {}) =>
    entry({ kind: "system", pageId: null, pageTitle: "Watering", title: "Watering failed", link: "/routines/a1?tab=history", ...over });
  const words = (html: string) => html.split(/<[^>]*>/).join("");

  it("leads its owner to the routine's history, naming the routine", () => {
    const out = render(notice());
    expect(out).toContain('href="/routines/a1?tab=history"');
    expect(words(out)).toContain("⚡ Watering · ");
    expect(out).not.toContain("📄");
    // A reminder is about a page, and this has none.
    expect(out).not.toContain("data-remind-later");
  });

  it("is plain text with who sent it where a personal routine told someone else", () => {
    const out = render(notice({ kind: "automation", pageTitle: "", link: null, actorName: "Sam", title: "Put the bins out" }));
    expect(out).not.toContain("<a ");
    expect(out).toContain("Put the bins out");
    expect(words(out)).toContain("Sam · ");
    expect(out).not.toContain("Untitled");
    expect(out).not.toContain("data-remind-later");
  });

  it("is plain text for a guest, who has no page of routines to be led to", () => {
    const out = render(notice(), true);
    expect(out).not.toContain("<a ");
    expect(out).toContain("Watering failed");
    expect(words(out)).toContain("⚡ Watering · ");
    // Their notices about pages lead there as before.
    expect(render(entry({ link: null }), true)).toContain('href="/page/p1"');
  });

  it("leaves a notice about a page as it was", () => {
    const out = render(entry({ link: null }));
    expect(out).toContain('href="/page/p1"');
    expect(words(out)).toContain("📄 Weekly plan · ");
    expect(out).toContain('data-remind-later="n1"');
  });
});

describe("Notifications on a phone and in the dark", () => {
  /** The whole page, with what the server has already answered. */
  const page = (reminders: Reminder[], notices: CommentNotification[]) => {
    const client = new QueryClient();
    client.setQueryData(remindersKey, reminders);
    client.setQueryData(commentNotificationsKey, notices);
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <RemindersPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("explain the button for a new reminder only to those who have it", () => {
    expect(page([], [])).toContain(t("reminders.emptyHelp"));
    me.role = "guest";
    const guest = page([], []);
    me.role = "member";
    expect(guest).toContain(t("reminders.empty"));
    expect(guest).not.toContain(t("reminders.emptyHelp"));
  });

  /** The classes of each tag that matches. */
  const classesOf = (html: string, tag: RegExp) => [...html.matchAll(tag)].map((m) => /class="([^"]*)"/.exec(m[0])?.[1]?.split(" ") ?? []);
  const one: Reminder = {
    id: "r1",
    pageId: "p1",
    pageTitle: "Weekly plan",
    pageIcon: null,
    date: "2026-11-15T09:00",
    remindAt: "2026-11-15T08:00:00.000Z",
    text: "Water the plants",
    source: "custom",
    snoozedUntil: null,
    due: false,
  } as Reminder;

  it("draws headings, times and the empty text in the grey that can be read in the dark", () => {
    const full = page([one], [entry()]);
    const empty = page([], []);
    const greys = [
      ...classesOf(full, /<h2[^>]*>/g),
      ...classesOf(full, /<span[^>]*data-reminder-when[^>]*>/g),
      ...classesOf(full, /<span class="flex text-xs[^>]*>/g),
      ...classesOf(empty, /<p class="text-neutral-500[^>]*>/g),
    ];
    // Both headings, the line of the notice and the one of the reminder, and the empty text.
    expect(greys.length).toBeGreaterThanOrEqual(5);
    for (const classes of greys) expect(classes, classes.join(" ")).toEqual(expect.arrayContaining(["text-neutral-500", "dark:text-neutral-400"]));
  });

  it("gives New reminder and Remind me later the height of a finger", () => {
    const html = page([], [entry()]);
    expect(classesOf(html, /<button[^>]*data-new-reminder[^>]*>/g)[0]).toContain("max-md:min-h-11");
    expect(classesOf(html, /<button[^>]*data-remind-later[^>]*>/g)[0]).toEqual(expect.arrayContaining(["max-md:h-11", "max-md:w-11"]));
  });

  it("lets the title of a notice take two lines, so that its verb is not cut off", () => {
    const title = classesOf(render(entry({ title: "Routine “Send the list to another service” failed" })), /<span [^>]*class="[^"]*font-medium[^"]*">/g)[0]!;
    expect(title).toContain("line-clamp-2");
    expect(title).not.toContain("truncate");
    // "block" would override the display that cuts after two lines.
    expect(title).not.toContain("block");
  });
});
