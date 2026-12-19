# The desktop app

Whispmind for Windows, macOS and Linux, in `apps/desktop`. It is a [Tauri 2](https://tauri.app) app: a small native
program in Rust that shows the system's own web view (WebView2 on Windows, WebKit on macOS and Linux), so an
installer weighs a few megabytes.

- [What it does today](#what-it-does-today)
- [How it works](#how-it-works)
- [Coming from Nootion's desktop app](#coming-from-nootions-desktop-app)
- [Running it from the code](#running-it-from-the-code)
- [Building the installers](#building-the-installers)
- [Signing](#signing)
- [What comes next](#what-comes-next)

## What it does today

- **Connect to a server.** The first window asks for the address of a Whispmind server (`notes.example.org`,
  `http://192.168.1.20:3000`). The app checks that a Whispmind server answers there (`/api/health`) before saving it.
  Without `https://` or `http://`, it tries HTTPS first, then HTTP; a server without HTTPS outside this computer gets
  a warning before connecting.
- **On this computer.** *Open* under "On this computer" starts Whispmind on the computer itself, with no server and no
  connection needed, and signs in at once (no account to create, no password). It is the same Whispmind as on a server,
  run in the background by the app; quitting the app stops it.
- **Sync with a server.** On this computer, *Sync* (bottom of the sidebar) links spaces of a Whispmind server: type its
  address, sign in there and pick the spaces. They come to the computer, work without a connection, and changes made
  on either side are merged every few seconds when the server can be reached, attached files and comments included.
  Who has access to a space is still managed on the server.
- **Several servers.** Each one is kept with a name; *Whispmind > Switch server…* (Ctrl/Cmd+Shift+O) goes back to the
  list. The last server opens by itself at start.
- **Like the browser, in its own window.** The interface is the server's own web app: sign-in (password, SSO, 2FA,
  passkeys where the system's web view offers them, as on Windows), updates of the server and the offline mode work as in a browser. Sessions are kept between launches.
- **Native touches.** A loading screen while the app opens; launcher and menus in English, French, German, Spanish
  or Italian (from the system's language), copy and paste shortcuts on macOS,
  zoom (Ctrl/Cmd + = / - / 0), reload, one window only (launching again brings it to the front), size and position
  remembered, links that open a new tab go to the default browser.

## How it works

```
apps/desktop/
  launcher/           The server picker: plain HTML, CSS and JavaScript, no build step.
  src-tauri/
    src/lib.rs        The window, the commands the picker calls, links to the browser.
    src/profiles.rs   The saved servers (profiles.json in the app's config folder).
    src/probe.rs      Checking an address before saving it.
    src/menu.rs       The menu bar.
    capabilities/     What the picker may call.
    tauri.conf.json   Name, identifier, icons, installers. The version is read from apps/desktop/package.json.
```

The window first shows `launcher/`, then loads the chosen server's address.

**On this computer**, the app runs Whispmind's own server (`apps/server`) with a Node binary it ships, in the
background (`src/local.rs`):

- It listens on `127.0.0.1` only, on a port chosen at the first launch and kept: the web app's session and offline
  data belong to that address.
- Its data (database and files) lives in `local/data` in the app's data folder (`%APPDATA%\app.whispmind.desktop`,
  `~/Library/Application Support/app.whispmind.desktop`, `~/.local/share/app.whispmind.desktop`), next to its log
  (`local/server.log`) and its settings (`local/settings.json`: the port, and the `APP_SECRET` drawn at the first
  launch).
- Signing in needs no password: at each launch the app gives the server a random token (`WHISPMIND_DESKTOP_TOKEN`),
  asks it for a one-time ticket with that token, then opens `/api/desktop/session?ticket=…`, which signs in to the
  computer's account (created at the first launch). See `apps/server/src/routes/desktop.ts`. The token never reaches
  the web view; a server started without it has none of these routes.
- Plugins are read from `local/data/plugins`, as from `/data/plugins` on a server: install them from
  Administration › Plugins (a .zip), or copy their folder there and click "Look for new plugins". The menu
  **Whispmind › Open plugins folder** (`src/menu.rs`) creates the folder if needed and opens it in the system's file
  manager; it is greyed out in builds without the local server. See [PLUGINS.md](PLUGINS.md#installing-a-plugin).
- Quitting asks the server to close its database (`/api/desktop/quit`); if the app crashes, the server notices that
  its parent is gone and stops within 5 seconds.

### Sync

Any Whispmind records, in `sync_changes`, every change made to the pages, database columns, views, attached files,
comment threads and comments of a space (SQLite triggers, `migrations/0034_sync.sql` and `0035_sync_comments.sql`),
with the time of each field and each cell; what existed before is recorded once by the migration. Two routes give and take
them, for the members of the space: `GET /api/sync/:space/changes?since=…` and `POST /api/sync/:space/push`
(`apps/server/src/routes/sync.ts`). Merging (`apps/server/src/sync.ts`) keeps the latest change of each field or cell,
and merges the text of pages as the live editor does (Yjs), so that two people writing in the same page both keep
what they wrote. A change is never sent back to where it came from. Files are uploaded before the push that adds
them (`PUT /api/sync/:space/attachments/:id`) and downloaded from `/api/attachments/:id`; a file renamed on either side
keeps the name given last, and is not sent again for it. A push can only add, change or delete the pusher's own
comments.

The people named by the changes come with them: the computer gets a disabled account, which can't sign in, for each
author it doesn't know, and the account the space was linked with on the server is taken as the computer's own.

The computer's Whispmind links a space through the server's OAuth, as Claude's connectors do
(`apps/server/src/desktop-sync.ts`): it registers as an app, opens the server's consent page, and gets back a token
limited to the spaces picked there (stored encrypted with `APP_SECRET`). The space is created on the computer with the
same id, then synced every 20 seconds, and 4 seconds after a change made on the computer. *Stop syncing* forgets the
token on both sides and keeps the space, as it is, on the computer.

`scripts/prepare-local-server.mjs` gathers what is shipped, before each build: the server with its production
dependencies and the web app in `local-server/`, and Node in `src-tauri/binaries/`: the release the Docker images use
(their tags name it, and `apps/server/test/node-version.test.ts` fails when the script names another), checked against
the checksums written in the script, copied from Node's signed list. It runs by itself before `tauri build` and
`tauri dev`. **Pages from a server get no access to the app**: Tauri only lets the built-in picker call the app's
commands (`capabilities/default.json` lists local pages only), and a page from a server that tries is refused. A
Whispmind server, or a page pretending to be one, can't read the list of servers or open anything on the computer.

Saved servers live in `profiles.json`, in `%APPDATA%\app.whispmind.desktop` (Windows),
`~/Library/Application Support/app.whispmind.desktop` (macOS) or `~/.config/app.whispmind.desktop` (Linux). No password
is stored there: the session is the web view's cookie, as in a browser.

## Coming from Nootion's desktop app

Whispmind's desktop app is a separate app from Nootion's, the project Whispmind started from: it installs next to
it, with its own data folder (`app.whispmind.desktop`), and reads nothing from Nootion's (`app.nootion.desktop`).
Nootion's app and its data stay as they are until you uninstall it.

- **Servers**: add them again in Whispmind's first window (or copy `profiles.json` from Nootion's config folder into
  Whispmind's while both apps are closed). Sign in again: sessions belong to each app's web view.
- **A space kept "On this computer"**: close both apps, then copy the whole `local` folder from Nootion's data folder
  into Whispmind's (`%APPDATA%\app.nootion.desktop\local` to `%APPDATA%\app.whispmind.desktop\local` on Windows, the
  same under `~/Library/Application Support/` on macOS and `~/.local/share/` on Linux). Copy it whole: next to the
  database (`local/data/nootion.db`, a name kept for compatibility) and the files, `local/settings.json` holds the key
  that encrypts the space's stored secrets. Spaces synced with a server can simply be linked again from *Sync*.

## Running it from the code

Rust (stable, 1.90 or newer) and, on Linux, the WebKitGTK libraries:

```sh
# Debian, Ubuntu
sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev
```

Windows needs WebView2 (already there on Windows 10 and 11) and the Visual Studio C++ build tools; macOS needs the
Xcode command line tools. See [Tauri's prerequisites](https://tauri.app/start/prerequisites/).

```sh
git clone https://github.com/mxmahmoud/whispmind.git && cd whispmind
pnpm install
pnpm --filter @whispmind/desktop desktop:dev     # the app, with a server to connect to (see below)
cd apps/desktop/src-tauri && cargo test        # tests of the Rust side
```

A development server to connect to runs in Docker, on :5173: `docker compose -f docker/compose.dev.yml up` (see
[CONTRIBUTING.md](../CONTRIBUTING.md)). The desktop app itself needs the host's web view, so it runs outside Docker.

## Building the installers

`pnpm --filter @whispmind/desktop desktop:build` builds the installers of the current system in
`apps/desktop/src-tauri/target/release/bundle/`.

For the three systems at once, the [Desktop workflow](../.github/workflows/desktop.yml) builds them on GitHub
Actions, in the protected `release` environment: a maintainer approves each run before it starts. A version tag
(`v1.2.3`) attaches them to that release on GitHub, created as a draft if it doesn't exist yet. A `desktop-v…` tag
builds them for a test, in a separate draft pre-release:

```sh
git tag desktop-v1.2.3-test && git push origin desktop-v1.2.3-test
```

| System  | Files                                      | Runs on                  |
| ------- | ------------------------------------------ | ------------------------ |
| Windows | `.exe` (installs for the user), `.msi`     | Windows 10 or 11, 64-bit |
| macOS   | `.dmg`, one for Apple chips, one for Intel | macOS 13.5 or later      |
| Linux   | `.AppImage`, `.deb`, `.rpm`                | 64-bit                   |

The oldest macOS is the one the Node shipped for the local server runs on (13.5 for Node 26, as Node's `BUILDING.md`
says): `minimumSystemVersion` in `tauri.conf.json` follows it, so that macOS refuses to open the app rather than leave
"On this computer" and Sync without a server. `apps/server/test/node-version.test.ts` holds them, and the website's
download pages, together.

"Run workflow" on the Actions tab builds them too, without a release: they are kept as the run's artifacts. On a
public repository, GitHub Actions runners (macOS included) cost nothing.

## Signing

Whispmind's installers are **unsigned** until signing is set up for the project. Unsigned, Windows shows a
SmartScreen warning ("More info > Run anyway") and macOS refuses to open the app at first (right-click > Open, or
System Settings > Privacy & Security > Open Anyway). The Desktop workflow already knows how to sign both: it signs
once the settings below exist in the repository (Settings > Secrets and variables > Actions), and only in its
protected `release` environment.

### macOS

An Apple Developer account, a "Developer ID Application" certificate and four secrets: `APPLE_CERTIFICATE` (the
certificate with its private key, as a .p12 file in base64), `APPLE_CERTIFICATE_PASSWORD` (the .p12's password),
`APPLE_ID` (the Apple account's e-mail) and `APPLE_PASSWORD` (an app-specific password from account.apple.com, for
notarization). The signing identity and the team ID are read from the certificate. The workflow signs the local
server's native modules, then the app and Node with the hardened runtime
([Entitlements.plist](../apps/desktop/src-tauri/Entitlements.plist): Node compiles JavaScript as it runs), and has
Apple notarize it: a green build means Apple accepted it. The certificate can be made without a Mac, with OpenSSL.

### Windows

The workflow can send the installers to [SignPath](https://about.signpath.io) (free code signing for open-source
projects that are accepted, or a paid plan) and put the signed ones in the release (or in the run's artifacts).
Setting it up, once a SignPath project exists:

1. On SignPath, the project (slug `whispmind`, or the one in the `SIGNPATH_PROJECT_SLUG` variable) with:
   - its repository linked through the SignPath GitHub app (trusted build system: GitHub.com);
   - an artifact configuration `windows-installers`, whose content is
     [.signpath/artifact-configuration.xml](../.signpath/artifact-configuration.xml);
   - the signing policies `test-signing` (builds without a release tag) and `release-signing` (tags `v1.2.3`),
     the latter approved by a person for each release.
2. In the repository: the secret `SIGNPATH_API_TOKEN` (a SignPath CI user's token, submitter on both policies) and
   the variable `SIGNPATH_ORGANIZATION_ID`. Without that variable, Windows installers stay unsigned.

A release then waits on GitHub until its signing request is approved on SignPath (two hours at most). The setup
program and the .msi are signed; the app it installs isn't yet, which SmartScreen doesn't check.

## What comes next

System notifications for reminders, a global shortcut for quick capture, signed installers and an updater that stays
off until it is turned on. See the [roadmap](project/PLAN.md) and [platforms](project/PLATFORMS.md).
