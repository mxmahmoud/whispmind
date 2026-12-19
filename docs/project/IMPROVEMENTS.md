# Known imperfections and ideas

A running list of things that work but could work better, found while combining and reviewing the code.
Each item says where it is and what a fix could look like. Pick one, open an issue to discuss the approach,
then send a pull request ([CONTRIBUTING.md](../../CONTRIBUTING.md)). Security problems are not listed here:
report them privately ([SECURITY.md](../../SECURITY.md)).

Items move to the [changelog](../../CHANGELOG.md) when they are done.

## Data integrity

- **Unique constraints on every write path.** A database can require unique values, and the server checks them
  when rows are created, edited (one by one or in bulk) or imported from CSV, and when a row is restored from the
  trash. Desktop offline sync and re-importing from Notion still write rows without that check. Both should
  refuse, or report, a duplicate in the same way.
- **Cost of the uniqueness check on very large databases.** The check reads the database's rows, which adds a
  few milliseconds per write at 10,000 rows. If databases of 100,000 rows and more become common, a key table
  maintained by triggers would make it constant-time.
- **Lossless database export.** The database export carries properties, views and settings, but not the page
  content of each row, and not attached files. An option to include both would make it a full backup of one
  database.

## User interface

- **Errors in dialogs.** Some failures are shown with the browser's `alert()`, in English, while the rest of
  the app uses translated messages. They should use the app's own notifications.
- **Screens for existing features.** Property-type conversion keeps snapshots that can be restored, and
  databases can be exported and imported, but only through the API and MCP. Both need screens.
- **Unique-constraint editor.** Uniqueness is set through the API; the database settings could offer it.
- **Screenshots.** `scripts/screenshots/run.sh` takes the documentation's main screenshots again, in Docker, from
  a fresh server with the demo content. Scenes that need more set-up (tabs, block selection, images, synced blocks,
  equations, groups and guests, moving a page between spaces, the guided tour, status and column types, the AI chat,
  the PDF viewer with highlights, restoring one block from the history, dragging a card on a board, colour themes,
  daily notes, a database's public form and its settings, the local graph, a mini-site, a row in the side panel, the
  template gallery) have no picture yet: each can be added to `capture.mjs` and to the documentation.

## Privacy and network

- **Content Security Policy.** `connect-src` allows any `https:`, `wss:` and `ws:` address, because plugins and
  embeds may connect to services the administrator chooses. A list built from the enabled plugins and
  settings would be narrower.
- **Third-party services in the browser.** Some optional features (cover search, link previews, maps) contact
  outside services when used. Each one should be listed in the administration with its switch, and
  [DEPLOYMENT.md](../DEPLOYMENT.md) should keep a complete table of outbound connections.

## Dependencies and build

- **dompurify override.** `pnpm-workspace.yaml` asks for dompurify 3.5.1 or a later 3.x, to keep old
  advisories out. Mermaid now brings a fixed version itself; the override can go once no dependency asks for
  an older one.
- **esbuild override.** `pnpm-workspace.yaml` gives the loader that drizzle-kit still uses
  (`@esbuild-kit/core-utils`, deprecated) esbuild 0.25 instead of 0.18, which has an advisory. The override can
  go once drizzle-kit no longer depends on that loader.
- **pnpm 12.** The project uses pnpm 11. pnpm 12 is a native program, one package per platform, put in place by
  an install script, while the images install pnpm with npm and install scripts turned off. Moving to it means
  installing it another way (its release binaries, checked against pinned checksums, for example).
- **TypeScript 7.** typescript-eslint supports TypeScript up to 6.0 only (peer range `<6.1.0`): TypeScript
  stays on 6.0 until it supports 7.
- **Node 22 in the desktop app.** The desktop app's local mode runs the server on the Node it ships, 22
  (`apps/desktop/scripts/prepare-local-server.mjs`), while CI and the Docker images use Node 26. The server is
  built for Node 22 and type-checked against Node 22's definitions (`@types/node`, whose major updates
  Dependabot leaves out), so that it uses nothing Node 22 lacks; `node-version.test.ts` keeps the three on one
  major. Moving the desktop app to Node 26 is a change of its own, tested on Windows, macOS and Linux.
- **reqwest 0.13 in the desktop app.** Tauri uses reqwest 0.13 while the app's own requests use 0.12, so both
  are built. 0.13 changes the TLS setup (aws-lc-rs and the system's certificate verifier, or a crypto provider
  the app installs itself): a change of its own, tested on Windows, macOS and Linux.
- **Notion importer comparison test.** `notion-fidelity-comparison.test.ts` compares with a commit of the
  original project's history, which this repository cannot contain, so it is skipped. Recorded fixtures of
  the expected result would make it run again.

## Platforms

- **Signed desktop installers** for Windows and macOS, and an opt-in desktop updater.
- **Android and iOS** builds from the Tauri shell ([PLATFORMS.md](PLATFORMS.md)).
