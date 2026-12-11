# Platforms

| Platform | How | Status |
| --- | --- | --- |
| Server | Docker image (linux/amd64, linux/arm64), one container, data in `/data` | works |
| Web | Any current browser (Chrome, Edge, Firefox, Safari) | works |
| Android | Install from the browser (PWA): offline pages, sync when back online | works |
| iPhone / iPad | Safari › Share › Add to Home Screen (PWA): offline pages | works, with Safari's PWA limits |
| Windows | Desktop app (Tauri): NSIS installer and MSI | builds; unsigned |
| macOS | Desktop app (Tauri): DMG / .app | builds; unsigned, not notarised |
| Linux | Desktop app (Tauri): AppImage, .deb, .rpm | builds |

The desktop app can keep whole spaces on the computer: it starts a bundled local server and syncs with a
Whispmind server when one is reachable. Phones use the web app installed as a PWA.

## Gaps and plan

1. **Signed desktop builds.** Unsigned apps trigger SmartScreen (Windows) and Gatekeeper (macOS) warnings.
   - Windows: a free code-signing programme for open source (for example SignPath Foundation) or a paid
     certificate; signing runs only in the release workflow, behind a protected environment.
   - macOS: an Apple Developer account is required for signing and notarisation.
2. **Native mobile apps.** Tauri 2 can build Android and iOS apps from the existing desktop shell. A first
   version would be a thin client that opens a Whispmind server (like the PWA) and adds what browsers
   cannot: share-sheet target, push notifications, file access. Offline spaces on phones would need the
   local server ported to run without Node (a larger project, see [ADR 0001](adr/0001-rust.md)).
3. **Desktop updates without phoning home.** The desktop app does not check for updates by itself. An
   opt-in updater (Tauri updater with our own signing key) can be added; it must stay off by default.

## Where things are built

- Server image, web app, tests: Docker (`docker/Dockerfile`, `docker/Dockerfile.ci`), locally and in CI.
- Linux desktop packages: can be built in Docker.
- Windows and macOS desktop packages: need Windows and macOS runners (GitHub Actions); they cannot be
  produced or signed inside a Linux container.
- Android: can be built in Docker (Android SDK image). iOS: needs macOS with Xcode.
