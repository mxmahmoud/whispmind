import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { WhatsNew } from "@whispmind/shared";
import { users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { changelog, notesOutline, ownNotes, parseChangelog, releasesSince, SEEN_MARK, translatedReleases } from "../src/whats-new.js";

const CHANGELOG = `# Changelog

## [Unreleased]

- Not out yet.

## [3.3.0] - 2026-11-03

### Added

- Block menu.

## [3.2.1] - 2026-11-03

### Fixed

- Dark drop-downs.

## [3.2.0] - 2026-11-01

- SSO.
`;

/** Releases of Whispmind from its first on: its own notes, then the original's notes for the release it holds. */
const WHISPMIND = `# Changelog

## [Unreleased]

## [6.1.1] - 2027-01-04

### Fixed

- Whispmind's fix.

## [6.1.0] - 2026-12-19

Whispmind's first release.

### Added

- Whispmind's feature.

### The original's notes for 6.1.0

#### Added

- The original's feature.

## [6.0.1] - 2026-12-16

### Fixed

- The original's fix.
`;

/** As many entries in an outline. */
const entries = (n: number) => Array.from({ length: n }, () => "-");

describe("changelog", () => {
  it("reads the releases, newest first, without Unreleased", () => {
    const all = parseChangelog(CHANGELOG);
    expect(all.map((r) => r.version)).toEqual(["3.3.0", "3.2.1", "3.2.0"]);
    expect(all[0]).toEqual({ version: "3.3.0", date: "2026-11-03", markdown: "### Added\n\n- Block menu." });
  });

  it("picks the releases since the last one seen", () => {
    const all = parseChangelog(CHANGELOG);
    const versions = (seen: string | null, current: string) => releasesSince(all, seen, current).map((r) => r.version);
    expect(versions("3.2.0", "3.3.0")).toEqual(["3.3.0", "3.2.1"]);
    expect(versions("3.3.0", "3.3.0")).toEqual([]);
    expect(versions(null, "3.3.0")).toEqual(["3.3.0"]);
    expect(versions("3.2.0", "3.2.1")).toEqual(["3.2.1"]);
  });

  it("finds the repository's CHANGELOG.md", () => {
    expect(changelog().length).toBeGreaterThan(5);
    expect(changelog().some((r) => r.version === "3.3.0")).toBe(true);
  });

  it("opens Nootion's 5.0.x notes with the names Whispmind uses", () => {
    // After an update from 4.4.0, "What's new" shows them as Nootion wrote them, under a paragraph of Whispmind's own.
    const [latest, previous] = releasesSince(changelog(), "4.4.0", "5.0.1");
    expect([latest?.version, previous?.version]).toEqual(["5.0.1", "5.0.0"]);
    const note = latest!.markdown.split("\n\n")[0]!;
    // No release of Whispmind's is called 5.0.1: its first is 6.1.0.
    expect(note).toMatch(/^Whispmind holds Nootion's releases 5\.0\.0 and 5\.0\.1, /);
    for (const name of [".whispmind-template.json", ".whispmind-theme.json", "Whispmind › Open plugins folder"]) expect(note).toContain(name);
  });

  it("opens the original's 6.x notes with what Whispmind holds of them", () => {
    // After an update from 5.0.1: Whispmind's first release, which opens with a paragraph of its own that names what
    // it does differently, then the original's 6.0.1 and 6.0.0 as the original project wrote them.
    const releases = releasesSince(changelog(), "5.0.1", "6.1.0");
    expect(releases.map((r) => r.version)).toEqual(["6.1.0", "6.0.1", "6.0.0"]);
    const note = releases[0]!.markdown.split("\n\n")[0]!;
    expect(note).toMatch(/^Whispmind 6\.1\.0 /);
    for (const name of ["Discover Whispmind", "Android", "delete_attachment", "**Delete file**", "(#112)"]) expect(note).toContain(name);
  });

  it("reads Whispmind's first release as one, with the original's notes for 6.1.0 nested in it", () => {
    const all = changelog();
    const i = all.findIndex((r) => r.version === "6.1.0");
    expect([all[i]?.date, all[i + 1]?.version]).toEqual(["2026-12-19", "6.0.1"]);
    const notes = all[i]!.markdown;
    const outline = notesOutline(notes);
    // Whispmind's paragraph and sections, then the original's notes under a heading of their own, as the original
    // wrote them: three entries added and seven fixed.
    expect(outline[0]).toBe("p");
    expect(outline.filter((o) => o.startsWith("#"))).toEqual(["# added", "# changed", "# fixed", "# *", "## added", "## fixed"]);
    const nested = outline.indexOf("# *");
    expect(outline.slice(nested)).toEqual(["# *", "## added", ...entries(3), "## fixed", ...entries(7)]);
    expect(notesOutline(ownNotes(notes))).toEqual(outline.slice(0, nested));
    expect(ownNotes(notes)).toMatch(/^Whispmind 6\.1\.0 /);
    expect(ownNotes(notes)).not.toContain("Rename a PDF from its preview");
    expect(notes).toContain("Rename a PDF from its preview");
  });

  it("tells Whispmind's own notes in a release from the original's", () => {
    expect(ownNotes("Intro.\n\n### Added\n\n- Ours.\n\n### The original's notes\n\n#### Fixed\n\n- Theirs.")).toBe("Intro.\n\n### Added\n\n- Ours.");
    // Keep a Changelog's sections, in any case, and deeper headings are Whispmind's; without another heading, all is.
    expect(ownNotes("### Fixed\n\n- Ours.\n\n#### Fixed\n\n- Ours too.")).toBe("### Fixed\n\n- Ours.\n\n#### Fixed\n\n- Ours too.");
    expect(ownNotes("### SECURITY\r\n\r\n- Ours.")).toBe("### SECURITY\n\n- Ours.");
    // Nothing before the original's notes: nothing of Whispmind's.
    expect(ownNotes("### The original's notes\n\n#### Added\n\n- Theirs.")).toBe("");
  });

  it("gives whoever read the original's notes on the same data folder what Whispmind adds to them", () => {
    const all = parseChangelog(WHISPMIND);
    expect(all.map((r) => r.version)).toEqual(["6.1.1", "6.1.0", "6.0.1"]);
    const shown = (seen: string | null, current: string) => releasesSince(all, seen, current).map((r) => `${r.version}: ${r.markdown.replace(/\n+/g, " ")}`);
    const whole = "6.1.0: Whispmind's first release. ### Added - Whispmind's feature. ### The original's notes for 6.1.0 #### Added - The original's feature.";
    const own = "6.1.0: Whispmind's first release. ### Added - Whispmind's feature.";
    const fix = "6.1.1: ### Fixed - Whispmind's fix.";
    // Recorded by Whispmind: the releases since, whole.
    expect(shown(`6.1.0${SEEN_MARK}`, "6.1.0")).toEqual([]);
    expect(shown(`6.1.0${SEEN_MARK}`, "6.1.1")).toEqual([fix]);
    expect(shown(`6.1.1${SEEN_MARK}`, "6.1.1")).toEqual([]);
    // Recorded by the original: also what Whispmind adds to the releases up to it, from its first release on.
    expect(shown("6.1.0", "6.1.0")).toEqual([own]);
    expect(shown("6.1.0", "6.1.1")).toEqual([fix, own]);
    expect(shown("6.1.1", "6.1.1")).toEqual([fix, own]);
    expect(shown("6.0.1", "6.1.0")).toEqual([whole]);
    expect(shown("6.0.0", "6.1.1")).toEqual([fix, whole, "6.0.1: ### Fixed - The original's fix."]);
    // Never seen: the current release, whole. Not a version: nothing.
    expect(shown(null, "6.1.0")).toEqual([whole]);
    expect(shown("develop", "6.1.0")).toEqual([]);
  });

  it("reads a release that holds an original release whose number Whispmind already used", () => {
    // Whispmind's 6.1.1 had only its own fix: the original's 6.1.1 comes in Whispmind's 6.1.2, each of the original's
    // releases under a heading of its own, newest first.
    const later = [
      "## [6.1.2] - 2027-02-01",
      "### Fixed",
      "- Whispmind's later fix.",
      "### The original's notes for 6.1.2",
      "#### Fixed",
      "- The original's 6.1.2 fix.",
      "### The original's notes for 6.1.1",
      "#### Added",
      "- The original's 6.1.1 feature.",
      "## [6.1.1]",
    ].join("\n\n");
    const all = parseChangelog(WHISPMIND.replace("## [6.1.1]", later));
    expect(all.map((r) => r.version)).toEqual(["6.1.2", "6.1.1", "6.1.0", "6.0.1"]);
    expect(notesOutline(all[0]!.markdown)).toEqual(["# fixed", "-", "# *", "## fixed", "-", "# *", "## added", "-"]);
    expect(ownNotes(all[0]!.markdown)).toBe("### Fixed\n\n- Whispmind's later fix.");
    const shown = (seen: string | null, current: string) => releasesSince(all, seen, current).map((r) => `${r.version}: ${r.markdown.replace(/\n+/g, " ")}`);
    const whole = "6.1.2: ### Fixed - Whispmind's later fix. ### The original's notes for 6.1.2 #### Fixed - The original's 6.1.2 fix. ### The original's notes for 6.1.1 #### Added - The original's 6.1.1 feature.";
    expect(shown(`6.1.1${SEEN_MARK}`, "6.1.2")).toEqual([whole]);
    // Recorded by the original at its 6.1.1: Whispmind's 6.1.2 whole, and what Whispmind's own 6.1.1 and 6.1.0 add.
    expect(shown("6.1.1", "6.1.2")).toEqual([whole, "6.1.1: ### Fixed - Whispmind's fix.", "6.1.0: Whispmind's first release. ### Added - Whispmind's feature."]);
  });
});

describe("translated changelog", () => {
  /** Those whose files hold releases before 6.4.1; Turkish and Arabic begin with that one. */
  const LOCALES = ["fr", "de", "es", "it"];
  /** The releases of changelog/CHANGELOG.<locale>.md, as the file has them. */
  const translationFile = (locale: string) => parseChangelog(fs.readFileSync(fileURLToPath(new URL(`../../../changelog/CHANGELOG.${locale}.md`, import.meta.url)), "utf8"));

  it("takes each release from the translation when it has it, English otherwise", () => {
    const english = parseChangelog(CHANGELOG);
    const french = parseChangelog("# Journal\n\n## [3.3.0] - 2026-11-03\n\n### Added\n\n- Menu des blocs.\n");
    const all = translatedReleases(english, french);
    expect(all.map((r) => r.markdown)).toEqual(["### Added\n\n- Menu des blocs.", "### Fixed\n\n- Dark drop-downs.", "- SSO."]);
    expect(all[0]!.date).toBe("2026-11-03");
    expect(translatedReleases(english, [])).toBe(english);
  });

  it("reads the outline of a release's notes: its sections, paragraphs and entries", () => {
    const notes = "An opening paragraph,\nwrapped.\n\n### Added\n\n- One entry,\n  wrapped.\n  - A nested one.\n- Another.\n\n### Fixed\nA word first.\n\n* A fix.";
    expect(notesOutline(notes)).toEqual(["p", "# added", "-", "-", "# fixed", "p", "-"]);
    expect(notesOutline(notes.replace(/\n/g, "\r\n"))).toEqual(notesOutline(notes));
    expect(notesOutline("")).toEqual([]);
  });

  it("reads the original's notes nested in a release by their depth, whatever their heading says", () => {
    const notes = "Ours.\n\n### Fixed\n\n- A fix.\n\n### The original's notes for 6.1.0\n\n#### Added\n\n- Theirs.\n\n#### Fixed\n\n- Theirs too.";
    expect(notesOutline(notes)).toEqual(["p", "# fixed", "-", "# *", "## added", "-", "## fixed", "-"]);
    // That heading is translated; Keep a Changelog's stay in English, at their depth.
    expect(notesOutline(notes.replace("The original's notes for 6.1.0", "Les notes de l'original pour la 6.1.0"))).toEqual(notesOutline(notes));
    expect(notesOutline(notes.replace("#### Added", "#### Ajouts"))).not.toEqual(notesOutline(notes));
    expect(notesOutline(notes.replace("#### Added", "### Added"))).not.toEqual(notesOutline(notes));
  });

  it("keeps a release in English when its translation lags behind: nothing is shown in part", () => {
    const english = parseChangelog(CHANGELOG);
    const stale = [
      // An entry more, an entry less, another section, a paragraph the English notes don't have.
      "### Added\n\n- Menu des blocs.\n- Autre chose.",
      "### Added",
      "### Changed\n\n- Menu des blocs.",
      "Un mot d'abord.\n\n### Added\n\n- Menu des blocs.",
    ];
    for (const markdown of stale) {
      const all = translatedReleases(english, parseChangelog(`## [3.3.0] - 2026-11-03\n\n${markdown}\n`));
      expect(all[0]!.markdown, markdown).toBe("### Added\n\n- Block menu.");
    }
    // A translated release the English file doesn't have is not shown at all.
    expect(translatedReleases(english, parseChangelog("## [9.9.9] - 2027-01-01\n\n- Rien.\n"))).toEqual(english);
  });

  it("has every translated release in English too, with the same outline, and shows it", () => {
    const english = new Map(changelog().map((r) => [r.version, r]));
    for (const locale of [...LOCALES, "tr", "ar"]) {
      const file = translationFile(locale);
      expect(file.length, locale).toBeGreaterThan(0);
      const shown = changelog(locale);
      expect(shown.map((r) => r.version)).toEqual([...english.keys()]);
      for (const r of file) {
        expect(english.has(r.version), `${locale} ${r.version}`).toBe(true);
        expect(notesOutline(r.markdown), `${locale} ${r.version}`).toEqual(notesOutline(english.get(r.version)!.markdown));
        expect(shown.find((s) => s.version === r.version)!.markdown).toBe(r.markdown);
        expect(r.markdown).not.toBe(english.get(r.version)!.markdown);
      }
    }
  });

  it("begins Turkish and Arabic with 6.4.1, and shows the releases before it in English", () => {
    const english = changelog();
    for (const locale of ["tr", "ar"]) {
      expect(translationFile(locale).at(-1)?.version, locale).toBe("6.4.1");
      const first = english.findIndex((r) => r.version === "6.4.1");
      expect(changelog(locale).slice(first + 1), locale).toEqual(english.slice(first + 1));
    }
  });

  it("leaves the releases that have no translation, and the languages that have no file, in English", () => {
    const english = changelog();
    for (const locale of LOCALES) {
      const translated = new Set(translationFile(locale).map((r) => r.version));
      const shown = changelog(locale);
      english.forEach((r, i) => {
        if (!translated.has(r.version)) expect(shown[i]).toEqual(r);
      });
      // 5.0.0 was never translated: it stays as written.
      expect(translated.has("5.0.0")).toBe(false);
    }
    for (const locale of ["en", "xx", "../CHANGELOG", "FR", ""]) expect(changelog(locale)).toBe(english);
    expect(changelog(undefined)).toBe(english);
  });

  it("opens the translated 6.1.0 notes with what Whispmind holds of them too", () => {
    for (const locale of LOCALES) {
      const note = changelog(locale)
        .find((r) => r.version === "6.1.0")!
        .markdown.split("\n\n")[0]!;
      expect(note, locale).toMatch(/^Whispmind 6\.1\.0 /);
      for (const name of ["Whispmind", "Android", "delete_attachment", "(#112)"]) expect(note, locale).toContain(name);
    }
  });

  it("opens the translated 5.0.1 notes with the names Whispmind uses too", () => {
    for (const locale of LOCALES) {
      const note = changelog(locale)
        .find((r) => r.version === "5.0.1")!
        .markdown.split("\n\n")[0]!;
      expect(note, locale).toMatch(/^Whispmind \p{L}/u);
      for (const name of [".whispmind-template.json", ".whispmind-theme.json", "Whispmind › "]) expect(note, locale).toContain(name);
    }
  });
});

describe("what's new", () => {
  let app: FastifyInstance;
  let boris: Client;
  beforeEach(async () => {
    process.env.WHISPMIND_VERSION = "3.3.0";
    app = await makeApp();
    boris = await setupAdmin(app);
  });
  afterEach(async () => {
    delete process.env.WHISPMIND_VERSION;
    await app.close();
  });

  it("shows nothing to a new account, then the releases it missed, once", async () => {
    expect((await boris.get("/api/whats-new")).json()).toEqual({ version: "", releases: [] });

    // Updated from 3.2.0 to 3.3.0.
    app.db.update(users).set({ seenVersion: "3.2.0" }).run();
    const res = (await boris.get("/api/whats-new")).json();
    expect(res.releases.map((r: { version: string }) => r.version)).toEqual(["3.3.0", "3.2.1"]);
    expect(res.releases[0].markdown).toContain("###");
    expect(res.version).toBe("3.3.0");

    // Shown until closed.
    expect((await boris.get("/api/whats-new")).json().releases).toHaveLength(2);
    expect((await boris.post("/api/whats-new/seen")).statusCode).toBe(200);
    expect((await boris.get("/api/whats-new")).json().releases).toEqual([]);
  });

  it("shows the current release once to accounts from before", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    app.db.update(users).set({ seenVersion: null }).run();
    const res = (await alice.get("/api/whats-new")).json();
    expect(res.releases.map((r: { version: string }) => r.version)).toEqual(["3.3.0"]);
    await alice.post("/api/whats-new/seen");
    expect((await alice.get("/api/whats-new")).json().releases).toEqual([]);
    // Each account has its own.
    expect((await boris.get("/api/whats-new")).json().releases).toHaveLength(1);
  });

  it("speaks the reader's language when the release is translated, English otherwise", async () => {
    process.env.WHISPMIND_VERSION = "5.0.1";
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
    const anna = await inviteUser(app, boris, { name: "Anna", email: "anna@example.com", password: "anna-password", locale: "de" });
    app.db.update(users).set({ seenVersion: "4.4.0" }).run();
    // The administrator of the tests reads French.
    const french = (await boris.get("/api/whats-new")).json().releases;
    const english = (await alice.get("/api/whats-new")).json().releases;
    const german = (await anna.get("/api/whats-new")).json().releases;
    for (const releases of [french, english, german]) expect(releases.map((r: { version: string }) => r.version)).toEqual(["5.0.1", "5.0.0"]);
    expect(french[0].markdown).toContain("Graphe sur téléphone et tablette");
    expect(german[0].markdown).toContain("Graph auf Telefonen und Tablets");
    expect(english[0].markdown).toContain("Graph on phones and tablets");
    // 5.0.0 has no translation: everyone reads it as it was written.
    expect(french[1].markdown).toBe(english[1].markdown);
    expect(german[1]).toEqual(english[1]);
  });

  it("shows Whispmind's first release to those who read 5.0.1, or the original's 6.1.0, on this data folder", async () => {
    process.env.WHISPMIND_VERSION = "6.1.0";
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password", locale: "en" });
    const notes = async () => (await alice.get("/api/whats-new")).json() as WhatsNew;
    const seen = () => app.db.select().from(users).where(eq(users.email, "alice@example.com")).get()!.seenVersion;
    const setSeen = (version: string | null) => app.db.update(users).set({ seenVersion: version }).where(eq(users.email, "alice@example.com")).run();

    // A new account starts on this version: nothing to show, and recorded as Whispmind's.
    expect(await notes()).toEqual({ version: "", releases: [] });
    expect(seen()).toBe(`6.1.0${SEEN_MARK}`);
    expect((await notes()).releases).toEqual([]);

    // An account from before "What's new": the release, whole, with the original's notes nested in it.
    setSeen(null);
    let res = await notes();
    expect(res.releases.map((r) => r.version)).toEqual(["6.1.0"]);
    expect(res.releases[0]!.markdown).toMatch(/^Whispmind 6\.1\.0 /);
    expect(res.releases[0]!.markdown).toContain("\n#### Added\n");

    // Last saw 5.0.1: the release and the original's 6.0.1 and 6.0.0.
    setSeen("5.0.1");
    res = await notes();
    expect(res.version).toBe("6.1.0");
    expect(res.releases.map((r) => r.version)).toEqual(["6.1.0", "6.0.1", "6.0.0"]);
    expect(res.releases[0]!.markdown).toContain("#### Fixed");

    // Read the original's 6.1.0 on this data folder: what Whispmind adds, without the original's notes, once.
    setSeen("6.1.0");
    res = await notes();
    expect(res.releases.map((r) => r.version)).toEqual(["6.1.0"]);
    expect(res.releases[0]!.markdown).toMatch(/^Whispmind 6\.1\.0 /);
    expect(res.releases[0]!.markdown).toContain("### Changed");
    expect(res.releases[0]!.markdown).not.toContain("####");
    expect((await alice.post("/api/whats-new/seen")).statusCode).toBe(200);
    expect(seen()).toBe(`6.1.0${SEEN_MARK}`);
    expect((await notes()).releases).toEqual([]);
  });

  it("stays quiet in development and for visitors", async () => {
    process.env.WHISPMIND_VERSION = "develop";
    app.db.update(users).set({ seenVersion: "3.0.0" }).run();
    expect((await boris.get("/api/whats-new")).json().releases).toEqual([]);
    expect((await app.inject({ method: "GET", url: "/api/whats-new" })).statusCode).toBe(401);
  });
});
