# Translated release notes

The "What's new" window shown after an update reads each release from `CHANGELOG.<locale>.md` in this folder when the
reader's language has it, and from [CHANGELOG.md](../CHANGELOG.md), in English, otherwise.

- One file per language (`fr`, `de`, `es`, `it`), with the same `## [x.y.z] - date` headings as CHANGELOG.md. Only
  the releases that are translated need to be there, newest first.
- Section headings stay in English (`### Added`, `### Changed`, `### Fixed`…): the window shows them in the reader's
  language itself.
- A translated release must have the same sections, in the same order, with as many paragraphs and entries as the
  English one. One that doesn't (an entry added to CHANGELOG.md since) is shown in English until it is brought up to
  date, and `apps/server/test/whats-new.test.ts` fails to say so.

The Docker image and the desktop app ship this folder next to CHANGELOG.md.
