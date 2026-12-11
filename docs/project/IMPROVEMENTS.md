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
  equations, groups and guests, moving a page between spaces, the guided tour, status and column types, the AI chat)
  have no picture yet: each can be added to `capture.mjs` and to the documentation.

## Privacy and network

- **Content Security Policy.** `connect-src` allows any `https:`, `wss:` and `ws:` address, because plugins and
  embeds may connect to services the administrator chooses. A list built from the enabled plugins and
  settings would be narrower.
- **Third-party services in the browser.** Some optional features (cover search, link previews, maps) contact
  outside services when used. Each one should be listed in the administration with its switch, and
  [DEPLOYMENT.md](../DEPLOYMENT.md) should keep a complete table of outbound connections.

## Dependencies and build

- **css-what through node-html-parser.** The server's HTML parser depends on a css-what version with
  advisories that do not apply here (fixed selectors only; see `osv-scanner.toml`). Update when
  node-html-parser moves to css-what 8.1 or later.
- **GTK 3 bindings in the desktop app.** Tauri 2.12 on Linux uses the GTK 3 bindings with glib 0.18, which
  carries an unsoundness advisory, and some unmaintained crates. Tauri 2.13 moves to glib 0.22 (webkit2gtk 3):
  update the Rust crates and the `@tauri-apps/*` npm packages together, check the release notes for changes
  to permissions (capabilities) and the Linux system libraries, build the installers, then remove the glib
  entry from `osv-scanner.toml`.
- **dompurify override.** The root `package.json` asks for dompurify 3.5.1 or a later 3.x, to keep old
  advisories out. Mermaid now brings a fixed version itself; the override can go once no dependency asks for
  an older one.
- **pnpm.** Move to the current pnpm major (lockfile verification, `allowBuilds`), as its own verified change.
- **TypeScript 7.** typescript-eslint supports TypeScript up to 6.0 only (peer range `<6.1.0`): TypeScript
  stays on 6.0 until it supports 7.
- **Major updates waiting.** `@vitejs/plugin-react` 6 and `@types/node` 26 (the server runs on Node 26).
  Resolving them now would also re-resolve packages that are still inside the 7-day release-age delay.
- **Notion importer comparison test.** `notion-fidelity-comparison.test.ts` compares with a commit of the
  original project's history, which this repository cannot contain, so it is skipped. Recorded fixtures of
  the expected result would make it run again.

## Platforms

- **Signed desktop installers** for Windows and macOS, and an opt-in desktop updater.
- **Android and iOS** builds from the Tauri shell ([PLATFORMS.md](PLATFORMS.md)).
