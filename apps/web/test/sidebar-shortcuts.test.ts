import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";
import { SidebarShortcuts } from "../src/components/SidebarShortcuts";
import { shortcutsFolded, shortcutsStyleOf, SHORTCUTS_FOLDED_KEY } from "../src/lib/shortcuts";

const { screen } = vi.hoisted(() => {
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => {} };
  return { screen: { phone: false } };
});
vi.mock("../src/lib/mobile", () => ({ useIsMobile: () => screen.phone }));

describe("sidebar shortcuts", () => {
  it("default to icons on phones and to the list elsewhere", () => {
    expect(shortcutsStyleOf(null, true)).toBe("icons");
    expect(shortcutsStyleOf(null, false)).toBe("list");
    expect(shortcutsStyleOf("", true)).toBe("icons");
    expect(shortcutsStyleOf("garbage", false)).toBe("list");
  });

  it("keep a saved choice on any screen", () => {
    expect(shortcutsStyleOf("list", true)).toBe("list");
    expect(shortcutsStyleOf("icons", false)).toBe("icons");
  });

  it("are shown unless folded, and survive unreadable storage", () => {
    expect(shortcutsFolded({ getItem: () => null })).toBe(false);
    expect(shortcutsFolded({ getItem: (k) => (k === SHORTCUTS_FOLDED_KEY ? "1" : null) })).toBe(true);
    expect(
      shortcutsFolded({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe(false);
  });
});

const render = (guest: boolean, phone: boolean) => {
  screen.phone = phone;
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(SidebarShortcuts, { guest, due: 2, onCapture: () => {}, captureHint: null, dailyNote: { run: () => {}, hint: null } }),
    ),
  );
};

describe("the shortcut to Routines", () => {
  it("is there for members, as a row and as an icon, and not for guests", () => {
    for (const phone of [false, true]) {
      const member = render(false, phone);
      expect(member).toMatch(/<a [^>]*data-routines-link=""[^>]*href="\/routines"|<a [^>]*href="\/routines"[^>]*data-routines-link=""/);
      expect(member.indexOf('href="/routines"')).toBeGreaterThan(member.indexOf('href="/tasks"'));
      const guest = render(true, phone);
      expect(guest).not.toContain("data-routines-link");
      expect(guest).not.toContain('href="/routines"');
    }
  });

  it("is one of a grid of four on phones, each with its name under the icon", () => {
    const out = render(false, true);
    expect(out).toContain("grid grid-cols-4 gap-1 md:flex");
    const names = [...out.matchAll(/<span class="[^"]*text-\[11px\][^"]*md:hidden">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(names).toEqual(
      [
        t("inbox.capture"),
        t("journal.today"),
        t("home.title"),
        t("reminders.title"),
        t("tasks.title"),
        t("routine.nav.title"),
        t("library.title"),
        t("graph.title"),
      ].map((name) => name.replaceAll("'", "&#x27;")),
    );
    // A touch target each.
    expect(out.match(/min-h-11/g)).toHaveLength(8);
  });
});

describe("sidebar shortcuts as icons with their names, on a phone", () => {
  const html = () => {
    screen.phone = true;
    const drawn = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(SidebarShortcuts, { guest: false, due: 0, onCapture: () => {}, captureHint: null })));
    screen.phone = false;
    return drawn;
  };

  it("give a name two lines, and a word that is too long an ellipsis, with the whole name for screen readers", () => {
    const names = [...html().matchAll(/<span class="([^"]*md:hidden[^"]*)">([^<]*)<\/span>/g)];
    expect(names.map((n) => n[2])).toContain(t("reminders.title"));
    for (const [, classes, name] of names) {
      expect(classes!.split(" ")).toEqual(expect.arrayContaining(["line-clamp-2", "text-ellipsis", "hyphens-auto"]));
      expect(classes!.split(" ")).not.toContain("truncate");
      expect(html()).toContain(`aria-label="${name}"`);
    }
  });

  it("leave the four columns as wide as the drawer allows, and the desktop as it was", () => {
    const grid = /<div class="([^"]*grid-cols-4[^"]*)"/.exec(html())![1]!.split(" ");
    expect(grid).toEqual(expect.arrayContaining(["mx-2", "gap-1", "md:flex", "max-md:mx-1", "max-md:gap-x-0.5"]));
  });
});
