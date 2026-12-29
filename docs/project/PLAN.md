# Roadmap

Where Whispmind is going, in order. Each step lands as reviewed commits with passing CI.

## 1. Foundation (in progress)

- [x] Import both sources and merge them, recording every decision ([MERGE-DECISIONS.md](MERGE-DECISIONS.md)).
- [x] One migration history that upgrades databases coming from either source.
- [x] Rename to Whispmind everywhere; new logo and icons.
- [ ] No outbound connections unless an administrator configures them (no update checks by default).
- [ ] CI that runs every check in containers, with supply-chain safeguards ([SUPPLY-CHAIN.md](SUPPLY-CHAIN.md)).
- [ ] Contributor documentation and review process ([CONTRIBUTING.md](../../CONTRIBUTING.md),
      [UPSTREAM-WATCH.md](UPSTREAM-WATCH.md)).

## 2. Quality

- [ ] Unique constraints enforced on every write path (offline sync, restoring from trash, re-imports),
      with an editor in the database settings and translated error messages.
- [ ] Database export that also carries row page content and, optionally, the attached files.
- [ ] Screens for property-type conversion snapshots and for database export/import.
- [ ] Security review of the combined code; fixes for what it finds.
- [ ] Dependencies on current major versions.
- See [IMPROVEMENTS.md](IMPROVEMENTS.md) for the running list of known imperfections and ideas.

## 3. Platforms

- [ ] Signed desktop builds for Windows and macOS.
- [x] Android app built from the Tauri shell, connecting to servers ([DESKTOP.md](../DESKTOP.md#android)).
- [x] Notifications in the Android app, without a push service
      ([DESKTOP.md](../DESKTOP.md#notifications-of-the-android-app)).
- [x] Widgets of the Android app for the home screen, one of them with a view of a database
      ([DESKTOP.md](../DESKTOP.md#widgets-on-the-home-screen)).
- [x] App for iPhone and iPad built from the Tauri shell, unsigned ([DESKTOP.md](../DESKTOP.md#iphone-and-ipad)).
- [ ] Opt-in desktop updater (off by default).

## 4. Community

- [ ] Regular, reviewed adoption of improvements from related projects ([UPSTREAM-WATCH.md](UPSTREAM-WATCH.md)).
- [ ] Good-first-issue list and contributor guide for each area.
- [ ] Published documentation site.
