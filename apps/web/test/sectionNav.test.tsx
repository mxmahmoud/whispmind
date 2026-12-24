import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { Mail, Users } from "lucide-react";
import { describe, expect, it } from "vitest";
import { SectionCard, SectionNav, type NavSection } from "../src/components/SectionNav";

// The menu of a settings page, in its two modes: links to pages (Administration) and jumps down one page (My account).

const SECTIONS: NavSection[] = [
  { id: "users", icon: Users, label: () => "Users" },
  { id: "mail", icon: Mail, label: () => "Mail" },
];

/** The opening tags of the menu's entries: those of the wide list first, then those of the row of tabs. */
const entries = (html: string) => html.match(/<a [^>]*>/g) ?? [];
const attribute = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];

const pages = () =>
  renderToStaticMarkup(
    <MemoryRouter>
      <SectionNav sections={SECTIONS} label="Sections" current="mail" to={(id) => `/admin/${id}`} />
    </MemoryRouter>,
  );
/** Without a router: My account's menu needs none. */
const jumps = () => renderToStaticMarkup(<SectionNav sections={SECTIONS} label="Sections" current="mail" onPick={() => {}} />);

describe("the menu of a settings page", () => {
  it("with `to`, every entry is a link to its page and the current one is marked as the page", () => {
    const found = entries(pages());
    expect(found.map((tag) => attribute(tag, "href"))).toEqual(["/admin/users", "/admin/mail", "/admin/users", "/admin/mail"]);
    expect(found.map((tag) => attribute(tag, "data-nav-id"))).toEqual(["users", "mail", "users", "mail"]);
    expect(found.map((tag) => attribute(tag, "aria-current"))).toEqual([undefined, "page", undefined, "page"]);
  });

  it("without `to`, every entry jumps inside the page, and no router is needed", () => {
    const found = entries(jumps());
    expect(found.map((tag) => attribute(tag, "href"))).toEqual(["#users", "#mail", "#users", "#mail"]);
    expect(found.map((tag) => attribute(tag, "data-nav-id"))).toEqual(["users", "mail", "users", "mail"]);
    expect(found.map((tag) => attribute(tag, "aria-current"))).toEqual([undefined, "true", undefined, "true"]);
  });

  it("gives the entries of the row of tabs 44 px on a phone", () => {
    for (const html of [pages(), jumps()]) {
      const sizes = entries(html).map((tag) => attribute(tag, "class")!.split(" ").includes("max-md:min-h-11"));
      // The wide list is only shown from 1024 px on: its entries keep their height.
      expect(sizes).toEqual([false, false, true, true]);
    }
  });

  it("hides a card when told to, and not otherwise", () => {
    const card = (hidden?: boolean) =>
      renderToStaticMarkup(
        <SectionCard id="mail" prefix="admin-" hidden={hidden}>
          Mail
        </SectionCard>,
      );
    expect(card(true)).toContain(' hidden=""');
    expect(card(false)).not.toContain("hidden");
    expect(card()).not.toContain("hidden");
  });
});
