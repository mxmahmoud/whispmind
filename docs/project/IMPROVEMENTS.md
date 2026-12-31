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
- **Long pages in a right-to-left interface.** Where most blocks run against the interface, each has a decoration
  (`apps/web/src/editor/blockDirection.ts`), and ProseMirror looks through all of them for every block: with 3,000 blocks a
  key press takes about 20 ms of script instead of 7, on a computer. Only the changed blocks are drawn anew already.
- **Arabic vowel signs in the search.** The index parts a word at each sign, so that "مُحَمَّد" in a page is found when it is
  typed with its signs, but not as "محمد". The signs would have to go from the text before it is indexed, with a migration
  that fills the index anew.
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
  advisories out. Mermaid, its only user, accepts dompurify 3.4.17 and later (12.4.1, the latest 12.x), which
  still lets in releases with advisories fixed in 3.4.18 and 3.5.0. Without the override the lockfile would stay
  as it is (3.5.1): it only keeps a later resolution from going lower. It can go once mermaid asks for 3.5 or
  later; mermaid 13 splits into packages of its own, to look at when the web app moves to it.
- **glob override.** `pnpm-workspace.yaml` gives @fastify/static 11 glob 15 instead of 14, which has two advisories.
  The server uses it once, at its start, to list the files of the web app. It can go with @fastify/static 12, whose
  release candidates ask for glob 15 themselves.
- **esbuild override.** `pnpm-workspace.yaml` gives the loader that drizzle-kit still uses
  (`@esbuild-kit/core-utils`, deprecated) esbuild 0.25 instead of 0.18, which has an advisory. drizzle-kit 0.31.11,
  its latest release, still depends on that loader; the 1.0 release candidates no longer do. The override can go
  with the move to drizzle-kit 1.0.
- **pnpm 12.** The project uses pnpm 11. pnpm 12 is a native program, one package per platform, put in place by
  an install script, while the images install pnpm with npm and install scripts turned off. Moving to it means
  installing it another way (its release binaries, checked against pinned checksums, for example).
- **TypeScript 7.** typescript-eslint supports TypeScript up to 6.0 only (peer range `<6.1.0`, still so in
  8.76.0): TypeScript stays on 6.0 until it supports 7.
- **reqwest 0.13 in the desktop app.** Tauri uses reqwest 0.13 while the app's own requests (checking a server's
  address, starting the local server) use 0.12, so both are built. 0.12 checks certificates against the roots it
  ships (Mozilla's, `webpki-roots`) on every system. 0.13 checks them with the system's own verifier
  (`rustls-platform-verifier`) unless the app gives it its own roots, and on Android that verifier stops the app
  (the release build aborts on a panic) unless the app first hands it the Android context through JNI and its
  Gradle project includes the verifier's Kotlin part, which the generated project lacks. Moving means: that set-up
  on Android, or roots of the app's own there; a crypto provider (aws-lc-rs, or ring installed by the app); about a
  dozen crates new to Cargo.lock (the verifier and what it uses on each system); and tests on Windows, macOS, Linux
  and Android. Until then Dependabot proposes no minor or major reqwest update, while patches, security fixes for
  Tauri's reqwest 0.13 among them, still come (`.github/dependabot.yml`).
- **Notion importer comparison test.** `notion-fidelity-comparison.test.ts` compares with a commit of the
  original project's history, which this repository cannot contain, so it is skipped. Recorded fixtures of
  the expected result would make it run again.

## Platforms

- **Signed desktop installers** for Windows and macOS, and an opt-in desktop updater.
- **The app for iPhone and iPad on real devices.** The workflow builds and checks it, but nothing there runs it. In the
  simulators of an iPhone and an iPad it starts, shows its list in four languages, light and dark, and refuses an address
  that isn't a Whispmind server. Some pictures of the iPad were drawn only in part there, on a very busy Mac. To be tried
  by hand: links that leave for Safari, the swipe back to the list of servers, a download that opens the Files app, the
  room around the page in both orientations and with the keyboard, the voice chat, and the question for the local network.
  The strip behind the clock takes the colour of the page, and the clock that of the system's light or dark theme.
- **Notifications in the app for iPhone and iPad.** Reminders could be set on the device (local notifications), without
  Apple's push service, as the Android app sets its alarms. It needs a Swift part like `Notices.kt`.
- **Verified Gradle libraries for the Android app.** The Desktop workflow checks Gradle itself, but not the
  libraries Gradle downloads (Android Gradle plugin, Kotlin, AndroidX), which have no lockfile here
  ([SUPPLY-CHAIN.md](SUPPLY-CHAIN.md#android-app-gradle)). Gradle's dependency verification file
  (`gradle/verification-metadata.xml`, a SHA-256 for every artifact), kept in the repository and copied into the
  generated project, would pin them, and OSV-Scanner can read it. It has to be written again, in a container,
  whenever a Tauri update changes the template's versions; pull requests don't build the Android app, so a stale
  file would show only at release time.
- **More checks of the Android build.** A pull request compiles no Kotlin and builds no .apk, so a fault in the app's
  Kotlin (`apps/desktop/android/`) shows only in a build started by hand. The strips behind the system
  bars follow the system's light or dark theme, not the one chosen in Whispmind.
- **Links that open a new tab in the desktop app, on Windows and macOS.** The opener plugin's script, which Tauri adds
  to every page, sends a click on such a link (`target="_blank"`) to the plugin's `open_url` command, which no page is
  allowed to call: the click does nothing, while links the web app opens itself (`window.open`) reach the browser through
  the window's `on_new_window`. Turning the script off
  (`tauri_plugin_opener::Builder::new().open_js_links_on_click(false)`) would send both through `on_new_window`, as on
  Linux, where the app doesn't use the plugin. On Android it is off already, where the app has a script of its own for
  such links (`src/links.js`). To be tried in the app on both systems.
- **One way for single instance and links on every system.** On Linux the app does without two Tauri plugins, because
  they need zbus 5 there ([SUPPLY-CHAIN.md](SUPPLY-CHAIN.md#rust-crates-desktop-shell)). Once both have a release with
  zbus 6, zbus 5 leaves `Cargo.lock` with that update, and `src/single_instance.rs` and the Linux part of `src/opener.rs`
  can go, if the plugin by then sets a time limit for an app that doesn't answer.
- **Starting the desktop app again while it is closing.** The app keeps its name on D-Bus until its local server has
  stopped, which may take up to about 8 seconds (`stop` in `src/local.rs`). A second launch in that time calls the closing
  app, which answers as if it had shown its window, and ends: afterwards no app is open. Seen on Linux, where the plugin
  did the same. The closing app could answer with an error instead, and the second launch wait until the name is free,
  with a time limit.
- **A bridge from the launcher to Android.** The list of servers checks a certificate with the authorities the app
  ships, not with Android's, so on Android it can only warn about one it can't confirm and leave the decision to the
  web view, which then opens nothing ([DESKTOP.md](../DESKTOP.md#android)). A small Kotlin part called from Rust
  (Tauri's mobile plugins) would let it check with Android's own HTTPS client, and refuse a certificate the device
  doesn't trust before the server is saved. It would also let the app ask for the local network permission only when
  the address it connects to is on the local network (the address, not the text typed: a name can lead there too).
  Nothing compiles Kotlin on a pull request: a mistake would show only in a build started by hand or at release time.
