# Translated release notes

The "What's new" window shown after an update reads each release from `CHANGELOG.<locale>.md` in this folder when the
reader's language has it, and from [CHANGELOG.md](../CHANGELOG.md), in English, otherwise.

- One file per language (`fr`, `de`, `es`, `it`, `tr`, `ar`), with the same `## [x.y.z] - date` headings as
  CHANGELOG.md. Only the releases that are translated need to be there, newest first. Those of Turkish and Arabic begin
  with 6.4.1.
- Section headings stay in English (`### Added`, `### Changed`, `### Fixed`…, and `#### Added`… one level down): the
  window shows them in the reader's language itself. Other headings are translated.
- A translated release must have the same sections, in the same order, with as many paragraphs and entries as the
  English one. One that doesn't (an entry added to CHANGELOG.md since) is shown in English until it is brought up to
  date, and `apps/server/test/whats-new.test.ts` fails to say so.
- From Whispmind's first release (6.1.0) on, a release opens with Whispmind's own notes, under Keep a Changelog's
  headings only (`### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed`, `### Security`). The
  original project's notes for each of its releases that the release brings follow, newest first, each under a `###`
  heading of another name, with their sections one level down (`#### Added`). On a data folder the original project
  last opened at that release's number or a later one, Whispmind shows only what comes before the first such heading.

The Docker image and the desktop app ship this folder next to CHANGELOG.md.
