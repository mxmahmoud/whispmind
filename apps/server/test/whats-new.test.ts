import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { changelog, notesOutline, parseChangelog, releasesSince, translatedReleases } from "../src/whats-new.js";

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
    expect(note).toMatch(/^Whispmind 5\.0\.1 /);
    for (const name of [".whispmind-template.json", ".whispmind-theme.json", "Whispmind › Open plugins folder"]) expect(note).toContain(name);
  });

  it("opens the original's 6.x notes with what Whispmind holds of them", () => {
    // After an update from 5.0.1: the three releases as the original project wrote them, under a paragraph of
    // Whispmind's own that names what it leaves out or does differently.
    const releases = releasesSince(changelog(), "5.0.1", "6.1.0");
    expect(releases.map((r) => r.version)).toEqual(["6.1.0", "6.0.1", "6.0.0"]);
    const note = releases[0]!.markdown.split("\n\n")[0]!;
    expect(note).toMatch(/^Whispmind 6\.1\.0 /);
    for (const name of ["Discover Whispmind", "Android", "Docker", "delete_attachment", "**Delete file**"]) expect(note).toContain(name);
  });
});

describe("translated changelog", () => {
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
    for (const locale of LOCALES) {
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
      for (const name of ["Whispmind", "Android", "Docker", "delete_attachment", "(#112)"]) expect(note, locale).toContain(name);
    }
  });

  it("opens the translated 5.0.1 notes with the names Whispmind uses too", () => {
    for (const locale of LOCALES) {
      const note = changelog(locale)
        .find((r) => r.version === "5.0.1")!
        .markdown.split("\n\n")[0]!;
      expect(note, locale).toMatch(/^Whispmind 5\.0\.1 /);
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

  it("stays quiet in development and for visitors", async () => {
    process.env.WHISPMIND_VERSION = "develop";
    app.db.update(users).set({ seenVersion: "3.0.0" }).run();
    expect((await boris.get("/api/whats-new")).json().releases).toEqual([]);
    expect((await app.inject({ method: "GET", url: "/api/whats-new" })).statusCode).toBe(401);
  });
});
