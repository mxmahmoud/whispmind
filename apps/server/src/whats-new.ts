import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ReleaseNotes } from "@whispmind/shared";
import { isNewer, parseVersion } from "./updates.js";

/** At most this many releases in the "What's new" window, newest first. */
const MAX_RELEASES = 10;

/**
 * Whispmind's first release. The sections of CHANGELOG.md before it are the original project's releases. From it on,
 * a section is a release of Whispmind: Whispmind's own notes, under Keep a Changelog's headings, then the original's
 * notes for each of its releases that the section brings, newest first, each under a heading of another name (see
 * ownNotes).
 */
export const FIRST_RELEASE = "6.1.0";

/**
 * Added to the version recorded as seen ("6.1.0+whispmind"): a build mark, which comparing versions ignores. A version
 * recorded without it comes from the original project, whose data folders Whispmind opens as they are: that reader
 * saw the original's notes up to that version, and none of Whispmind's own.
 */
export const SEEN_MARK = "+whispmind";

/** Keep a Changelog's section headings ("### Added"). Any other heading opens a part of its own. */
const SECTIONS = new Set(["added", "changed", "deprecated", "removed", "fixed", "security"]);

/**
 * The releases of a Keep a Changelog file: each "## [x.y.z] - date" section, newest first, with its Markdown, its
 * deeper headings ("###", "####") included. "Unreleased" and anything that isn't a version are left out.
 */
export function parseChangelog(text: string): ReleaseNotes[] {
  const releases: ReleaseNotes[] = [];
  let current: ReleaseNotes | null = null;
  let lines: string[] = [];
  const flush = () => {
    if (current) releases.push({ ...current, markdown: lines.join("\n").trim() });
    current = null;
    lines = [];
  };
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const heading = /^## \[?([^\]\s]+)\]?(?:\s*-\s*(\d{4}-\d{2}-\d{2}))?/.exec(line);
    if (heading) {
      flush();
      if (parseVersion(heading[1])) current = { version: heading[1]!.replace(/^v/, ""), date: heading[2] ?? null, markdown: "" };
    } else if (current) lines.push(line);
  }
  flush();
  return releases;
}

const cache = new Map<string, ReleaseNotes[]>();

/** The first of these files that can be read, parsed; [] when none can. */
function readChangelog(key: string, files: string[]): ReleaseNotes[] {
  const known = cache.get(key);
  if (known) return known;
  for (const file of files) {
    try {
      const releases = parseChangelog(fs.readFileSync(file, "utf8"));
      cache.set(key, releases);
      return releases;
    } catch {
      // Not there: the next one.
    }
  }
  cache.set(key, []);
  return [];
}

/** Where CHANGELOG.md and the changelog/ folder are: next to the code in the image (/app), at the root of the repository in development. */
function roots(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [path.join(here, ".."), path.join(here, "..", "..", "..")];
}

/**
 * CHANGELOG.md, in English. With a locale, each release is taken from changelog/CHANGELOG.<locale>.md when that file
 * has it, so the "What's new" window speaks the reader's language; a release it doesn't have, or has with other
 * sections or another number of entries than the English one, stays in English.
 */
export function changelog(locale?: string): ReleaseNotes[] {
  const english = readChangelog(
    "en",
    roots().map((root) => path.join(root, "CHANGELOG.md")),
  );
  if (!locale || locale === "en" || !/^[a-z]{2}$/.test(locale)) return english;
  const translated = readChangelog(
    locale,
    roots().map((root) => path.join(root, "changelog", `CHANGELOG.${locale}.md`)),
  );
  return translatedReleases(english, translated);
}

/**
 * The outline of a release's notes: its headings, and under each (and before the first) its paragraphs and its
 * entries, in order. A heading is noted by its depth ("#" for "###", "##" for a "####" nested in it) and its name when
 * it is one of Keep a Changelog's ("# added"), which stay in English; another heading, which a translation words in
 * its own language (the one over the original's notes in a release), by its depth only ("# *"). Wrapped lines, the
 * lines of an entry after its first and nested lists don't count.
 */
export function notesOutline(markdown: string): string[] {
  const outline: string[] = [];
  let blank = true;
  for (const line of markdown.replace(/\r/g, "").split("\n")) {
    if (!line.trim()) {
      blank = true;
      continue;
    }
    const heading = /^(#{3,})\s+(.*)/.exec(line);
    if (heading) {
      const name = heading[2]!.trim().toLowerCase();
      outline.push(`${"#".repeat(heading[1]!.length - 2)} ${SECTIONS.has(name) ? name : "*"}`);
      blank = true;
      continue;
    }
    if (/^[-*] /.test(line)) outline.push("-");
    else if (blank && !/^\s/.test(line)) outline.push("p");
    blank = false;
  }
  return outline;
}

/**
 * Whispmind's own notes in a release: what comes before its first "###" heading that isn't one of Keep a Changelog's,
 * the heading over the notes of the first of the original's releases it brings (their sections nested in it,
 * "#### Added"). The whole notes when there is no such heading; "" when nothing comes before it.
 */
export function ownNotes(markdown: string): string {
  const lines = markdown.replace(/\r/g, "").split("\n");
  const end = lines.findIndex((line) => {
    const heading = /^###\s+(.*)/.exec(line);
    return !!heading && !SECTIONS.has(heading[1]!.trim().toLowerCase());
  });
  return (end < 0 ? lines : lines.slice(0, end)).join("\n").trim();
}

/**
 * The English releases, each replaced by its translation when there is one for the same version with the same
 * outline. A translation that lags behind the English notes (an entry added since, a section missing) is left out
 * rather than shown in part: the reader then gets the whole release in English.
 */
export function translatedReleases(english: ReleaseNotes[], translated: ReleaseNotes[]): ReleaseNotes[] {
  if (!translated.length) return english;
  const byVersion = new Map(translated.map((r) => [r.version, r]));
  return english.map((r) => {
    const t = byVersion.get(r.version);
    return t?.markdown && notesOutline(t.markdown).join("\n") === notesOutline(r.markdown).join("\n") ? { ...r, markdown: t.markdown } : r;
  });
}

/**
 * The releases to show someone who last saw `seen` and now runs `current`: those newer than `seen`, up to `current`.
 * Never seen anything (an account from before this feature): only the current release. A `seen` recorded by the
 * original project (without SEEN_MARK) also brings Whispmind's own notes of the releases up to it, from FIRST_RELEASE
 * on: whoever read the original's 6.1.0 there still gets what Whispmind's 6.1.0 adds, without the original's notes.
 */
export function releasesSince(all: ReleaseNotes[], seen: string | null, current: string): ReleaseNotes[] {
  const fromOriginal = !!seen && !seen.endsWith(SEEN_MARK) && !!parseVersion(seen);
  const shown: ReleaseNotes[] = [];
  for (const r of all) {
    if (isNewer(r.version, current)) continue;
    if (!seen) {
      if (r.version === current) shown.push(r);
    } else if (isNewer(r.version, seen)) shown.push(r);
    else if (fromOriginal && !isNewer(FIRST_RELEASE, r.version)) {
      const own = ownNotes(r.markdown);
      if (own) shown.push({ ...r, markdown: own });
    }
  }
  return shown.slice(0, MAX_RELEASES);
}
