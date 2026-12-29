# Platforms

| Platform | How | Status |
| --- | --- | --- |
| Server | Docker image (linux/amd64, linux/arm64), one container, data in `/data` | works |
| Web | Any current browser (Chrome, Edge, Firefox, Safari) | works |
| Android | Install from the browser (PWA): offline pages, sync when back online | works |
| Android | App (Tauri): one .apk for x86_64 and arm64, connects to Whispmind servers | builds; published once its signing key is set up |
| iPhone / iPad | Safari › Share › Add to Home Screen (PWA): offline pages, notifications | works, with Safari's PWA limits |
| iPhone / iPad | App (Tauri): an unsigned .ipa, connects to Whispmind servers | new; everybody signs it with their own Apple account ([DESKTOP.md](../DESKTOP.md#iphone-and-ipad)) |
| Windows | Desktop app (Tauri): NSIS installer and MSI | builds; unsigned |
| macOS | Desktop app (Tauri): DMG / .app | builds; unsigned, not notarised |
| Linux | Desktop app (Tauri): AppImage, .deb, .rpm | builds |

The desktop app can keep whole spaces on the computer: it starts a bundled local server and syncs with a
Whispmind server when one is reachable. Phones use the web app installed as a PWA, or the app for
Android or for iPhone and iPad, which connects to servers only ([DESKTOP.md](../DESKTOP.md#android)).

## Gaps and plan

1. **Signed desktop builds.** Unsigned apps trigger SmartScreen (Windows) and Gatekeeper (macOS) warnings.
   - Windows: a free code-signing programme for open source (for example SignPath Foundation) or a paid
     certificate; signing runs only in the release workflow, behind a protected environment.
   - macOS: an Apple Developer account is required for signing and notarisation.
   - Android: the workflow signs the .apk once the project's key is stored in the `release` environment
     ([DESKTOP.md](../DESKTOP.md#signing-the-android-app)); until then, no .apk is published.
2. **Native mobile apps.** The apps for Android and for iPhone and iPad are thin clients that open a Whispmind server, like
   the PWA. Next, what browsers cannot do: share-sheet target, file access. The Android app shows
   notifications without a push service ([DESKTOP.md](../DESKTOP.md#notifications-of-the-android-app)) and has widgets for
   the home screen ([DESKTOP.md](../DESKTOP.md#widgets-on-the-home-screen)). Offline spaces on phones would need the local
   server ported to run without Node (a larger project, see [ADR 0001](adr/0001-rust.md)).
3. **Desktop updates without phoning home.** The desktop app does not check for updates by itself. An
   opt-in updater (Tauri updater with our own signing key) can be added; it must stay off by default.

## Where things are built

- Server image, web app, tests: Docker (`docker/Dockerfile`, `docker/Dockerfile.ci`), locally and in CI.
- Release images: each platform on a GitHub runner of its own kind (amd64 and arm64, no emulation), pushed by
  digest, then joined under the version's tags (`.github/workflows/release.yml`). GitHub gives public repositories
  its arm64 runners (`ubuntu-24.04-arm`); check that the repository can use them before a release.
- Linux desktop packages: can be built in Docker.
- Windows and macOS desktop packages: need Windows and macOS runners (GitHub Actions); they cannot be
  produced or signed inside a Linux container.
- Android: built on a GitHub Linux runner with its Android SDK and NDK (`.github/workflows/desktop.yml`).
  iPhone and iPad: on a GitHub macOS runner with its Xcode, in the same workflow, unsigned.
