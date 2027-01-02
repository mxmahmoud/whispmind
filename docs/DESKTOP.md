# The desktop app

Whispmind for Windows, macOS and Linux, in `apps/desktop`. It is a [Tauri 2](https://tauri.app) app: a small native
program in Rust that shows the system's own web view (WebView2 on Windows, WebKit on macOS and Linux), so an
installer weighs a few megabytes. The same app is built for Android and for iPhone and iPad, where it connects to
Whispmind servers (see [Android](#android) and [iPhone and iPad](#iphone-and-ipad)).

- [What it does today](#what-it-does-today)
- [How it works](#how-it-works)
- [Coming from Nootion's desktop app](#coming-from-nootions-desktop-app)
- [Running it from the code](#running-it-from-the-code)
- [Building the installers](#building-the-installers)
- [Signing](#signing)
- [Android](#android)
- [iPhone and iPad](#iphone-and-ipad)
- [What comes next](#what-comes-next)

## What it does today

- **Connect to a server.** The first window asks for the address of a Whispmind server (`notes.example.org`,
  `http://192.168.1.20:3000`). The app checks that a Whispmind server answers there (`/api/health`) before saving it.
  Without `https://` or `http://`, it tries HTTPS first, and HTTP only when that fails: the server can't be reached over
  HTTPS, doesn't speak it there or answers with something that isn't HTTP, or its redirects never end or lead to a host
  that isn't there. A certificate that the app refuses is an error, never a reason to try HTTP, and so is a server that
  doesn't answer in time: to open such a server over plain HTTP all the same, type `http://`. A server without HTTPS
  outside this computer gets a warning, and is saved only on a second press. The app follows redirects and saves the
  address they lead to. When that is another host than the one typed, it shows the address and saves it only on a second
  press; it doesn't mention a redirect to HTTPS or to another port of the same host. When the server leads elsewhere at
  the moment of saving than it did in the check before, nothing is saved.
- **On this computer.** *Open* under "On this computer" starts Whispmind on the computer itself, with no server and no
  connection needed, and signs in at once (no account to create, no password). It is the same Whispmind as on a server,
  run in the background by the app; quitting the app stops it.
- **Sync with a server.** On this computer, *Sync* (bottom of the sidebar) links spaces of a Whispmind server: type its
  address, sign in there and pick the spaces. They come to the computer, work without a connection, and changes made
  on either side are merged every few seconds when the server can be reached, attached files and comments included.
  Who has access to a space is still managed on the server. A computer on which the app did not reach the server for
  more than 90 days has to link the server again: *Sync* says that the server refused; nothing on the computer is lost,
  and what was written there is sent once the same spaces are linked again.
- <a id="new-versions"></a>**New versions.** The app never updates itself. For *On this computer*, Administration › Security
  has a switch that tells you when a new version is out (off at first; GitHub is asked while it is on). To update,
  download the new version from the [releases](https://github.com/mxmahmoud/whispmind/releases) and install it over the
  one you have: your servers and what you wrote on this computer stay. With spaces that are synced, update the server
  first, then the app.
- **Several servers.** Each one is kept with a name; *Whispmind > Switch server…* (Ctrl/Cmd+Shift+O) goes back to the
  list. The last server opens by itself at start.
- **Like the browser, in its own window.** The interface is the server's own web app: sign-in (password, SSO, 2FA,
  passkeys where the system's web view offers them, as on Windows), updates of the server and the offline mode work as in a browser. Sessions are kept between launches.
- **Native touches.** A loading screen while the app opens; launcher and menus in English, French, German, Spanish,
  Italian, Turkish or Arabic (from the system's language), copy and paste shortcuts on macOS,
  zoom (Ctrl/Cmd + = / - / 0), reload, one window only (launching again brings it to the front), size and position
  remembered, links that open a new tab go to the default browser (on phones those to other websites, see
  [Android](#android)).
- **Microphone.** The voice chat with the assistant works in the app where the system's web view gives a page the
  microphone. Nothing listens before the press in the page, and the app asks for nothing at start. As in a browser, the
  server needs HTTPS for it; the space on this computer doesn't, and neither does the speech recognition of an Android
  device.
  - Android asks the person at the first press. The device itself can hear and read aloud there, free of charge and
    without HTTPS (see [Speech of the device](#speech-of-the-device)).
  - macOS asks at the first press whether Whispmind may use the microphone. Where the voice chat uses the web view's own
    speech recognition, macOS asks for that too, in a question of its own, and may send what is said to Apple. Both
    answers can be changed in System Settings, Privacy & Security, under Microphone and Speech Recognition.
  - Windows: WebView2 asks for each server, as a browser does. Windows' own settings (Privacy & security, Microphone)
    must allow it for desktop apps. WebView2 has no free speech recognition: without a speech service, open the server
    in the browser instead (Edge and Chrome have one).
  - Linux: WebKitGTK refuses the microphone without a question when an app doesn't answer the page's request, and this
    app doesn't. The voice chat says so: use the browser there.

  On Windows and macOS, a speech service that the server's administrator sets for the assistant is the sure way to be
  heard. Without one, and when the administrator allows it, the macOS app uses its web view's own recognition and the
  Android app the device's.
- **Notifications** come in the Android app (see [Notifications of the Android app](#notifications-of-the-android-app)).
  The app for computers shows none yet: open the server in a browser for them. On an iPhone or iPad they come to Whispmind
  on the home screen, not to the app ([iPhone and iPad](#iphone-and-ipad)).
- **Widgets** for the home screen come with the Android app (see [Widgets on the home screen](#widgets-on-the-home-screen)).

## How it works

```
apps/desktop/
  launcher/           The server picker: plain HTML, CSS and JavaScript, no build step.
  src-tauri/
    src/lib.rs        The window, the commands the picker calls, links to the browser.
    src/profiles.rs   The saved servers (profiles.json in the app's config folder).
    src/probe.rs      Checking an address before saving it.
    src/menu.rs       The menu bar.
    src/opener.rs     Links and folders, opened in the system's own programs.
    src/links.js      What hands links to other websites to the apps for phones, on the pages of a server.
    src/ios.rs        What the app for iPhone and iPad adds, with links-ios.js (the way out for links) and safe-area.js
                      (the room around the page).
    src/single_instance.rs   One app at a time on Linux (Windows and macOS: tauri-plugin-single-instance).
    build.rs          The app's commands, each with a permission of its own.
    Info.plist        What macOS tells the person when it asks for the microphone and for speech recognition. Tauri
                      merges it into the app's own.
    Info.ios.plist    The same for iPhone and iPad, with the network settings.
    Entitlements.plist   What the signed macOS app may do.
    capabilities/     What the picker may call.
    tauri.conf.json   Name, identifier, icons, installers. The version is read from apps/desktop/package.json.
    tauri.android.conf.json   What differs in the Android build.
    tauri.ios.conf.json   What differs in the build for iPhone and iPad.
  ios/                What iOS shows when it asks for a permission, in each language, and the icon.
  android/            What the Android build puts into Tauri's project: the window (MainActivity.kt), the device's
                      speech for the pages of a server (Speech.kt), the way to the phone's browser for links to other
                      websites (Links.kt), notifications (Notices.kt, what a page may ask;
                      NoticeKeeper.kt, what asks the servers and shows them; ic_notice.xml, their sign), the widgets
                      (Widgets.kt draws them, WidgetKeeper.kt fills them, WidgetKept.kt decides what is kept,
                      WidgetRows.kt works out what they show; WidgetSetup.kt is the setup of a list, WidgetChoices.kt
                      decides in it; res/ has their layouts, colours and texts), what both share (Servers.kt), network
                      settings, the icon (icon/), tests (test/).
```

The window first shows `launcher/`, then loads the chosen server's address.

**A second launch** brings the open window to the front and ends. On Linux, the app takes the name
`app.whispmind.desktop.SingleInstance` on the session's D-Bus, and a second launch calls the app that has it
(`src/single_instance.rs`). Names and call are those of the Tauri plugin that versions up to 6.3.3 use there, so an older
and a newer app see each other. Any program of the session can make that call; it shows the window and does nothing else.

- Without a session bus, or when another program has the name, the app starts and doesn't look for another one.
- When the open app doesn't answer within 5 seconds, the second launch says so on standard error and ends with status 1.
  It doesn't start beside it: two apps would run two local servers on the same data, and the second server would take
  another port for good, which leaves the web app's session and offline data behind.

**On this computer**, the app runs Whispmind's own server (`apps/server`) with a Node binary it ships, in the
background (`src/local.rs`):

- It listens on `127.0.0.1` only, on a port chosen at the first launch and kept: the web app's session and offline
  data belong to that address.
- Its data (database and files) lives in `local/data` in the app's data folder (`%APPDATA%\app.whispmind.desktop`,
  `~/Library/Application Support/app.whispmind.desktop`, `~/.local/share/app.whispmind.desktop`), next to its log
  (`local/server.log`) and its settings (`local/settings.json`: the port, and the `APP_SECRET` drawn at the first
  launch).
- Signing in needs no password: at each launch the app gives the server a random token (`WHISPMIND_DESKTOP_TOKEN`),
  asks it for a ticket with that token, then opens `/api/desktop/session?ticket=…`, which signs in to the computer's
  account (created at the first launch) and ends the sign-ins of earlier launches. A ticket is good for a minute. Once
  used, it gives the same sign-in for 15 more seconds, as a web view may open the address twice (that of macOS does).
  See `apps/server/src/routes/desktop.ts`. The token never reaches the web view; a server started without it has none of
  these routes.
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

Until that push, an uploaded file belongs to the person and the space that sent it (`apps/server/src/files-ahead.ts`),
and a push takes only the files its own person sent to its space. A file waits under a name of its own, `ahead-…`,
beside the attached files (in `uploads/` or the bucket) and is left out of backups. One that no push took is removed
after 7 days, so a computer that falls asleep between the upload and the push can still finish.

A page often reaches the server before the files it names, as the changes go 100 at a time, and an attachment's id is
there once on the whole server. So until the attachment is there, its id belongs to whoever brought it to the server
first, with a pushed page that names the file or with a file (noted in `sync_state`, for 7 days). A push by somebody
else adds no attachment under it to another space, and none to the same space while another file of the first person
waits. Two cases remain in which the attachment that comes second is left out: somebody who can edit the same space adds
one before the first person's file is sent, or somebody knew the id before the server did and used it first.

What is deleted from the text of a page on one side is deleted on the other too, also when nothing was added. Nothing
deleted comes back, and what was written stays, with two exceptions, as in the live editor: words written in a block that
the other side deleted go with it, and of two captions written for the same picture at the same time, one stays. When a
sync takes something away, the page's history on that side keeps the page as it was before: always when what a block held
goes, or such a caption, and the last version doesn't have it, also when nobody on the other side saw it, otherwise at
most every ten minutes.

Up to 6.2.2 the sync dropped an edit that only deletes, until something was added to the page, so a page could show more
on one side than on the other. A computer or a server of such a version still does. Once both are newer, the computer
compares the texts of each linked space with the server's one time, at its next sync, and by the same rule: what was
deleted on either side is then deleted on both (`compareTexts` in `apps/server/src/desktop-sync.ts`). It does so again
when such a version ran on either side in between. While the comparison fails, the space shows the error, but changes go
both ways all the same, and the next sync goes on with it. A newer server says `takesDeletions` when it is asked for
changes, and `sync_state` on the computer notes how far the comparison came.

The computer and the server also tell each other which kinds of block they know, as a number (`contentVersion`, see
`packages/shared/src/content.ts`). An editor that doesn't know a block would delete it from the page, and the sync would
take that to the other side. Only pages with a newer kind of block are held back: those with
[blocks indented under another one](EDITOR.md#blocks-indented-under-another-block) and, since 6.8.0, with
[a reference to a block](EDITOR.md#moving-blocks-to-another-page):

- **The app is older than the server.** Once a page of the space has a block that the app doesn't know, that space stops
  syncing, and *Sync* says to update the app (the server answers `426 app_outdated`). Other spaces go on. Nothing is lost:
  what was written on the computer stays there and is sent after the update. An app up to 6.2.5 doesn't know this answer
  yet. It says "The server refused: sign in again by linking it once more." Linking doesn't help then, updating does.
- **The server is older than the app.** Everything is synced but the text of such a page, which waits on the computer: the
  page is on the server with its title, its cells, its files and what is below it. *Sync* names the pages (noted in
  `sync_state`), and sends their texts once the server is updated. On a server before 6.8.0, views that were added to a
  linked database in the app become tabs of the database itself, for everybody.

On a server, a push never adds or changes a button column's steps that notify people, as an API token can't. A pushed
notify step that the server's column has, unchanged, is kept where the push puts it. One that differs, because it was
changed or added on the computer, gives way to the server's own next notify step in that place, or is left out when
there is none. So a notify step changed on the computer keeps the server's version, and one added there stays only on
the computer until it is set up in the web app. A notify step removed on the computer is removed on the server.

A pushed page stays in the space it is pushed to. With a parent in another space, a new page is left out, and so is
everything pushed with it below it; of a page the server already has, only the move is left out and its other changes
are taken. The app sends 100 changes at a time, in the order they were made, so a page can come before its parent. A
page, database, row or synced block whose parent isn't on the server yet is stored with the parent it names and takes
its place when that parent arrives. Until then a page or a database shows at the top of the space, and a row shows in no
database. While pages of a space wait for a page, another space can't come to wait for it too: what names it there is
left out, whoever pushes. Only somebody who may push into the space that waits, with a token that covers it, can add that
page to another space; the pages that waited then stay in their own space without a parent, and the computers of that
space take the change. What a push adds or puts in the trash is credited to the person who pushes, whoever the computer
names, so the pages of a space sent for the first time all name that person as their author. The same holds for files
that it adds, for comment threads that it resolves and for mentions in the text of pages, and it sets reminders for that
person only.

When a page or a database is moved to another space on the server, the app follows if both spaces are linked. What was
added right below it on the computer meanwhile (rows, subpages, their files and comments) is not taken by the server: it
stays on that computer, and the app shows no message. Later changes of it are left out too. With both spaces linked, the
computer shows such a row in its database in the new space, and such a subpage at the top of its old space. With the
other space not linked, the subpage shows at the top of its space, and the row is found only by search. A row shown in
its database that way stays in it when the database is put in the trash on that computer, and is there again when it is
restored; so does a synced block added to the page. When the database or the page is then deleted for good on that
computer, they are not deleted with it: they go to the top of their old space, where the server takes them and the row is
found by search. Only the row's own page (title, text and cells) or the text of the block reaches the server then:
files, comments and subpages that the server left out earlier stay on that computer.

What was added further down, such as the rows of a new database on the moved page, is left out as well when it comes in
the same push as what it hangs on. What comes in a later push, because there were more than 100 changes or because it
was changed by itself afterwards, is stored like anything whose parent isn't on the server yet: a page shows at the top
of the space there, a row is found only by search, until the page or database above it is moved to a place in its own
space and arrives.

To get it to the server, add it again in the new place. With both spaces linked, duplicating the row on the computer
sends the copy. A subpage can be moved to a place in its own space, which sends that page alone, and a database without
its columns, its views and the rows that were left out with it; a duplicate made after the move takes everything below
it along. The server decides all of this, so it is the same for older versions of the app. Changes made offline to a
page that was moved to another space meanwhile don't reach the server.

Nor does a push set up columns in these ways, which the app refuses to the person who pushes:

- A new relation needs their role as a reader of the database it leads to, and as an editor when it is two-way. It is
  the person's own role that counts, also where the token of that space doesn't cover the other database's space. A
  lock on the other database, or its being in the trash, does not count here.
- An existing relation keeps its database.
- The other side of a two-way relation must be a relation of the database it leads to, which leads back and isn't
  another column's. One that isn't there yet may come later; until then, links aren't mirrored. Somebody who can't edit
  the other database can't remove the other side with a push; they can still rename or move the relation.
- A column doesn't change its type to or from relation, rollup, formula, button, plugin or the title. A push doesn't
  delete a database's title column, unless the database goes in the same push, and adds no second one.

What is left out changes nothing; the rest of the push is applied, and the answer stays 200, with `applied` counting only
what changed. The computer keeps its own version of what was left out, until that column is changed on the server later.
A relation into a database of another synced space may be sent before that database: the app sends it again once the
database has reached the server. A relation left out because the person lacked the role isn't sent again when the role
is given: change the column once more on the computer.

A view with a condition that names a row of a relation goes along as it is, also when that row is in the trash or deleted
for good: both sides then say that the condition can't be used, until the row is restored or the condition changed. Only
when the row or its database belongs to another space does the view stay on the side where it was made, and the rest of
the space is synced without it (`apps/server/src/relation-identity-sync.ts`). If both sides had the view already, the
computer keeps such a condition only until somebody changes that view on the server: then the server's version replaces
it, and the condition is gone. The server's version is never replaced this way. A computer with version 6.2.3 or earlier
gets such views too; but once a view whose row is gone is changed there, its syncs of that space stop until the app is
updated, the row is restored or the condition is changed. A server with such a version still refuses the
space, whatever version the computer has.

A push stores cells as they are sent: a person, multi-select, relation, file or date cell of the wrong shape reads as
empty, and what doesn't belong in a list is left out of it. A token that may write in a space can also delete its pages
for good with a push, also pages that were never in the trash, as the desktop app has to; the activity log has a "Page
deleted for good" line for each page and row deleted this way.

A column is kept whole from the side that changed it last, its name and its type together. So if its type is changed on
one side and its name on the other between two syncs, and the type change is the earlier of the two, the column keeps
its old type under the new name, while the cells that were converted keep their new form: they can lose their words. Sync
both sides before and after changing a column's type.

The order of a column's choices is part of the column. Choices put in order on the server while a computer is offline
reach the computer at its next sync, unless the same column was changed on the computer after that (its name, a setting,
a choice, the order): then the computer's column replaces the server's whole, and the order made on the server is gone.
A column changed later on the server keeps the server's version. Either way, a choice that only the losing side had
added is no longer in the column, and the cells that held it show nothing for it. Sync both sides before putting choices
in order where the other side may have added some.

Rows that somebody put into a database of another space through the sync of an earlier version belong to their own space
alone. On a server, that database doesn't show or count them, whoever reads it, and its copies and exports don't hold
them. Somebody with a role in the space the rows belong to, or with a share of the row itself, finds them with a search
and can open or remove them; the export of that space holds their pages. Their cells are kept but not shown. When the
database is moved into their space, they are its rows again, with their cells, for everybody who can read it. When it is
moved to any other space, put in the trash, restored or deleted for good, in the app or by a sync, they stay in their
own space and are in no database any more.

[Routines](ROUTINES.md) are not synced, and a row that arrives through the sync sets off none that wait for a change. A
column renamed on either side is renamed in the steps of the other side's routines and button columns when the change
arrives (see [Renaming a column](BUTTONS.md#renaming-a-column)). A push never moves a column or a view to another
database: a change that names one of another database is ignored.

The people named by the changes come with them: the computer gets a disabled account, which can't sign in, for each
author it doesn't know, and the account the space was linked with on the server is taken as the computer's own.

The computer's Whispmind links a space through the server's OAuth, as Claude's connectors do
(`apps/server/src/desktop-sync.ts`): it registers as an app, opens the server's consent page, and gets back a token
limited to the spaces picked there (stored encrypted with `APP_SECRET`). The space is created on the computer with the
same id, then synced every 20 seconds, and 4 seconds after a change made on the computer. *Stop syncing* forgets the
token on both sides and keeps the space, as it is, on the computer.

The server forgets such a link after 90 days without a request or a renewal (`REFRESH_IDLE_MS` in
`apps/server/src/oauth.ts`). An app that is opened and reaches the server now and then never gets there: it syncs every
20 seconds and renews every hour. After that the renewal is refused, and the link keeps `server_refused` as its last
error, with its unsent changes. Linking again registers anew and starts both counters from zero, so everything on the
computer is pushed and merged. A space left out when linking again stays in that error until it is linked or *Stop
syncing* is chosen.

`scripts/prepare-local-server.mjs` gathers what is shipped, before each build: the server with its production
dependencies and the web app in `local-server/`, and Node in `src-tauri/binaries/`: the release the Docker images use
(their tags name it, and `apps/server/test/node-version.test.ts` fails when the script names another), checked against
the checksums written in the script, copied from Node's signed list. It runs by itself before `tauri build` and
`tauri dev`. **Pages from a server get no access to the app**: the app's commands are listed in `build.rs`, so that
Tauri refuses each one to a page that no capability allows it to, and the only capability, `capabilities/default.json`,
allows them to the built-in picker alone: to the app's own local pages, in its window, and nothing beyond these
commands. A page from a server, loaded in that same window, matches no capability, and its calls are refused. A
Whispmind server, or a page pretending to be one, can't read the list of servers or open anything on the computer.

**The microphone goes to the servers of the list only.** On Android, macOS and iOS the web view asks nobody which page may
listen: once the system lets the app use the microphone, every page in the window could, also a website that a link led
to in the same window. So the app answers for it (`may_listen` in `src/lib.rs`): it lets a page listen when its address
is that of a server in the list, the same host with HTTPS if the server was saved without, or the space on this
computer, and refuses every other page. On macOS and iOS, the web view's own speech recognition asks the app in the same way.
The web view doesn't tell the app which frame of the page asks; a frame from another site gets the microphone only if
the page hands it on, and Whispmind's pages hand it to none. On Windows, WebView2 asks the person and names the site.

**So does the speech of an Android device.** `Speech.kt` puts one object on the page, `whispmindSpeech`, which takes
small JSON messages: what the device can do in a language, ask for the microphone, listen, stop, read a text aloud, be
silent. It can do nothing else. Each message is held to the same rule in Rust (`may_speak` in `src/lib.rs`): the main
frame of a page of a server in the list, the address in the window being that server's too, and none of the pages that
anybody can open (`/p/`, `/f/`, `/form/`, `/oauth/`), to which the server gives no microphone either. Everybody else
gets no answer. The object is a listener of the web view (`addWebMessageListener`), as only a listener says with each message
which origin sent it and whether it was the main frame, and answers that frame alone. A JavaScript interface of Android
is there for every frame without saying which one calls, and Tauri's own commands would have to be opened to addresses
that are not known when the app is built. `Notices.kt` puts a second such object there, `whispmindNotices`, under the same
rule: a page can turn notifications on and off, ask how they stand, have the app look at the server, and open Android's
settings for the app. It can't give the app a text to show. The widgets go by the same messages: a
page neither sets one up nor learns that there is one. The app stops listening and reading when another page takes the
place of the one in the window, when the app leaves the screen and when the screen is locked.

`Links.kt` adds a third, `whispmindLinks`, which takes the address of a link and opens it in the phone's browser or mail
app: `http`, `https` and `mailto`, and no other, as those could reach into the device or start any app. The rule
(`may_lead_out` in `src/lib.rs`) is the same but for the pages that anybody can open, whose links lead out too. The
app's script on the page (`src/links.js`) does nothing until the app has said that the page is one of a server in the
list. So nothing changes on the page of a sign-in service, which is in the same window for a while.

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

Rust (stable, 1.94 or newer) and, on Linux, the WebKitGTK libraries:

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

A pull request that changes `apps/desktop` or the workflow builds the Windows and macOS installers and the app for iPhone
and iPad too, only to see that they can be built: without the `release` environment, unsigned, and none of them is kept.

| System  | Files                                                                                  | Runs on                  |
| ------- | -------------------------------------------------------------------------------------- | ------------------------ |
| Windows | `.exe` (installs for the user), `.msi`                                                 | Windows 10 or 11, 64-bit |
| macOS   | `.dmg`, one for Apple chips, one for Intel                                             | macOS 13.5 or later      |
| Linux   | `.AppImage`, `.deb`, `.rpm`                                                            | 64-bit                   |
| Android | `.apk`, one for x86_64 and arm64, once its signing key is set up ([Android](#android)) | Android 7.0 or later     |
| iPhone, iPad | `.ipa`, unsigned: to be signed with your own Apple account ([iPhone and iPad](#iphone-and-ipad)) | iOS or iPadOS 16.4 or later |

The oldest macOS is the one the Node shipped for the local server runs on (13.5 for Node 26, as Node's `BUILDING.md`
says): `minimumSystemVersion` in `tauri.conf.json` follows it, so that macOS refuses to open the app rather than leave
"On this computer" and Sync without a server. `apps/server/test/node-version.test.ts` holds them, and the download
pages in `site/`, together. The apps for phones ship no Node and have no local server.

"Run workflow" on the Actions tab builds them too, without a release: they are kept as the run's artifacts, for a
week. On a public repository, GitHub Actions runners (macOS included) cost nothing.

The Android app asks for a second approval: its .apk is built without the release environment, then a job of its own
in that environment signs it, so the build gets no key (see [Android](#android)). The draft release waits for that
job: approve it, or reject it to publish the other installers without the Android app. Do so within a week: GitHub lets
the job wait for 30 days, but the unsigned .apk and the installers of the run are kept for 7 only. After that, run the
workflow again. A failed Android build or signing leaves the .apk out too, with a warning in the run, and the other
installers are published all the same. The same goes for the app for iPhone and iPad.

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
([Entitlements.plist](../apps/desktop/src-tauri/Entitlements.plist): Node compiles JavaScript as it runs, and the voice
chat needs the microphone), and has Apple notarize it: a green build means Apple accepted it. The certificate can be
made without a Mac, with OpenSSL.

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

## Android

The Desktop workflow also builds the app for Android: one `.apk` for x86_64 and arm64 processors (phones, tablets,
and laptops that run Android apps), installed by opening it on the device. The web app is also a PWA, which Chrome on
Android installs without it ([DEPLOYMENT.md](DEPLOYMENT.md#installing-the-app-on-a-phone-or-computer)).

- It connects to Whispmind servers, as on a computer, and checks an address the same way before saving it, except
  where it can't confirm the server's certificate (see "Certificates of your own authority" below). "On this
  computer" isn't offered: Android has no Node to run the server. There is no menu bar, and Android gives the app's
  one window the whole screen: the system's back button leads from a server back to the list of servers, and so does
  "Switch server", in the sidebar, under the card of the sign-in page (and of the other pages drawn with it) and in
  the command palette.
- Plain HTTP servers (`http://192.168.1.20:3000`) can be opened, as on a computer: Android refuses them in an app
  unless it allows them, and servers on a home network are often reached that way. The app allows them for every
  address: Android's network settings can only name, when the app is built, the addresses allowed without HTTPS, and
  here people type their own. As on a computer, the app warns before saving a server outside the device that has no
  HTTPS.
- **Certificates of your own authority.** A server whose HTTPS certificate comes from a certificate authority you
  added to the device opens in the app. Install the authority's certificate (not the server's) as a CA certificate in
  Android's settings first.
  - How an address is checked: the app compares certificates with a list of authorities it ships, and can't read
    Android's. It never asks a server without checking its certificate, so when it doesn't know the authority, it can't
    tell whether Whispmind answers there: it warns, and saves the address only on a second press, with a note that the
    authority was unknown (see "When a server does not open" below). Any other fault it finds (an expired certificate,
    one of a known authority for another name) is an error, as on a computer, where an unknown authority is one too. An
    address typed without `https://` is asked over plain HTTP in the same cases as on a computer (see
    [What it does today](#what-it-does-today)), so neither after this warning nor after such an error. One typed with
    `https://` is asked over plain HTTP only when the server itself redirects there. The warning about the missing
    HTTPS comes in both cases. For a server that also answers on HTTPS but is to be opened over plain HTTP, type
    `http://`. A redirect to another host is shown before the address is saved, as on a computer, but not when it is
    that host's certificate whose authority the app doesn't know: the warning then names no other host, and the address
    saved is the one typed (asked over plain HTTP, such an address gives an error instead).
  - Who decides: Android's web view loads every page and checks the certificate each time. There is no "accept
    anyway": with a certificate it doesn't trust (an authority that isn't installed, another name, an expired one)
    nothing opens, and the app stays on "Connecting to…".
  - What trusting added authorities means: whoever can add one to the device (its owner, someone holding it unlocked,
    a device manager) and also sits on the network path can read and change what the app exchanges with a server over
    HTTPS. The same holds for a browser that trusts such authorities; other apps gain nothing. It applies to every
    server opened in the app, which has no switch for it: removing the authority in Android's settings ends it.
- **When a server does not open.** After a server that doesn't answer or can't be reached, the app adds where Android 17
  allows it to reach the home network: from that version on, it needs a permission for that (Android's settings, Apps,
  Whispmind, Permissions, nearby devices). A server still opening after eight seconds, on a computer too, gets the
  likely reasons (it is off or out of reach, or the device doesn't trust its certificate) beside "Choose another
  server". For a server whose authority the app didn't know when it was saved, the certificate comes first: the device
  may not trust it, so install the authority's certificate as a "CA certificate" in Android's settings, unless it is
  there already, come back and choose the server again. The app goes by its own list of authorities each time the
  server is saved. So for an authority of your own the note stays, also once its certificate is installed on the
  device: the app can't read Android's list, and isn't told whether a page opened or failed to. The note goes when the
  server is saved again with a certificate from an authority the app knows. A server saved before the app wrote such
  notes gets one when it is saved again (*Edit*, then *Save*).
- **Links to other websites** open in the phone's browser, and mail addresses in its mail app: the app's window has no
  tabs and no address bar. That holds for links that open a new tab, in a page as in an answer of the assistant. What
  goes elsewhere in the same tab stays in the window, so signing in with SSO or connecting a Google account works there
  from the first step to the last. Pages and files of the server open in the window, too. A link to anything else, such
  as a phone number (`tel:`), does nothing in the app. A web view that is too old for all this (Android System WebView:
  update it) opens links in the window, as versions up to 6.3.6 of the app do; the back button leads back from there.
- The Android project (`src-tauri/gen/android`) isn't in the repository: the workflow generates it with
  `tauri android init`, with the icon that [icon.json](../apps/desktop/android/icon/icon.json) names. What differs
  from the desktop build is in
  [tauri.android.conf.json](../apps/desktop/src-tauri/tauri.android.conf.json) (identifier `app.whispmind.android`,
  no local server, no Node) and behind `#[cfg(desktop)]` in the Rust code. Pull requests that change the app run
  clippy for Android too, so that a change breaking that build shows there. In the generated project, the workflow
  then changes these things, through
  [prepare-android-project.sh](../apps/desktop/scripts/prepare-android-project.sh): the app's activity
  ([MainActivity.kt](../apps/desktop/android/MainActivity.kt), with [Speech.kt](../apps/desktop/android/Speech.kt),
  [Links.kt](../apps/desktop/android/Links.kt),
  [Notices.kt](../apps/desktop/android/Notices.kt), [NoticeKeeper.kt](../apps/desktop/android/NoticeKeeper.kt),
  [Servers.kt](../apps/desktop/android/Servers.kt) and the six files of the widgets beside it), the resources of the
  widgets and of the icon's shortcuts ([res/](../apps/desktop/android/res)), the network settings
  ([network_security_config.xml](../apps/desktop/android/network_security_config.xml)) and the manifest, which gets the
  permissions for the local network, the microphone and notifications, says that the app looks for speech recognition,
  voices and a camera app, and names what Android starts without the app's window (`NoticesReceiver`, `NoticesJob`, the
  widgets, what takes their presses, and `WidgetSetup`, the setup of a list).
  The script checks each place before it replaces anything, and the build stops with a message when Tauri's template
  changed.
- Gradle, run by `tauri android build`, is the version Tauri's project template names, checked against the
  checksums Gradle publishes, as is the template's wrapper JAR: the workflow stops if the template names another
  version or ships another JAR, until its checksums are set in the workflow. Gradle then downloads the Android build tools and libraries from Google's and Maven Central's
  repositories, in the versions the template names: they have no lockfile in this repository
  ([SUPPLY-CHAIN.md](project/SUPPLY-CHAIN.md#android-app-gradle)).
- **The whole screen.** Android draws the app behind the status bar, the navigation bar and the camera cutout. The app
  gives the page the space between them, and the space above the keyboard while it is open. The strips behind the
  bars take the system's light or dark colour, not the theme chosen in Whispmind, and the signs and navigation buttons in
  them the one that is seen on it, also when the system changes while the app is open. (With three buttons, the plain
  Android 16 image of the emulator, `default`, draws them white on white in other apps too, Android's settings among
  them; the one with Google's apps, `google_apis`, draws them right.)
- **The oldest web view.** The pages are shown by Android System WebView (on Android 7 to 9 usually by Chrome), which is
  updated in the Play Store. It has to be version 111 (March 2023) or later: the web app is built for the browsers that
  [Vite](https://vite.dev/guide/build#browser-compatibility) calls widely available, Chrome 111 the oldest of its kind
  among them. Tried with Chromium: from 105 to 110 the web app opens, but colours are missing, so that some buttons can't
  be seen: a line above the page says so, and can be closed; older ones don't get further than the sign-in page, or show all
  without any styling; up to 92 no script of the app runs. Where the scripts can't start, on a server's page or in the app's
  list of servers, one sentence says what to update ([old-browser.js](../apps/web/src/old-browser.js), which also speaks to
  old browsers outside the app).
- **Local network.** From Android 17 on, the app reaches a server on the home network only with the permission to
  access nearby devices. It asks for it at start; after a refusal, allow it in Android's settings for the app. On
  Android 16 and earlier nothing is asked. A server at home needs the permission also when it is opened by a name
  (`https://notes.example.org`) that leads to an address in the home network. A server on the internet doesn't need
  it, and refusing is fine then.
- **Microphone.** The app asks for it only when somebody presses the voice chat or the voice command in a page, never at
  start: Android then asks whether Whispmind may record audio. After "Only this time" it asks again another time. After
  a refusal, press again, or allow it in Android's settings (Apps, Whispmind, Permissions, Microphone): from Android 11
  on, the question no longer comes once it was refused twice. Only pages of servers in the app's list get it, and only
  over HTTPS (see [How it works](#how-it-works)); the speech recognition of the device, below, hears without it. The
  app's manifest names two permissions for it: `RECORD_AUDIO`, the one that is asked for, and `MODIFY_AUDIO_SETTINGS`,
  which the web view needs to record and which Android grants without a question. It also says that the app runs without
  a microphone, so that a store doesn't keep it from devices without one.
- **Photos.** **Take a photo** in the form of a button ([BUTTONS.md](BUTTONS.md#photos-and-files)) opens the phone's own
  camera app, and the photo goes into the form. So the app needs no permission for the camera, and its manifest names
  none: named there, the web view would ask for it. The app up to 6.4.1 offers the list of files instead, and so does this
  one on a device without a camera app.
- **Network settings.** One file allows plain HTTP for every address, as described above, and makes the app trust the
  certificate authorities that the device's owner added, besides the system's (what that means: "Certificates of your
  own authority", above).
- **What the app looks for.** The manifest says that the app looks for speech recognition, for voices and for a camera app
  (`<queries>`): from Android 11 on, an app is told that there are none otherwise. It is no permission.
- **Checks of the build.** The workflow stops when the runner's newest NDK is older than r28, the first that prepares
  native libraries for devices with 16 KB memory pages. The finished .apk is checked before it is kept: its package,
  Android levels, permissions (the internet, the local network, the two for the microphone, the five for notifications
  and one that AndroidX adds for its own use; any other stops the build), that it looks for speech recognition, voices and
  a camera app, the file provider of Tauri's template that gives the camera app a place for a photo, the parts for
  notifications and widgets, that other apps can start none of its parts but the window, that the widgets are kept off
  the lock screen, network settings, processors, and the alignment of its libraries.
  [check-android-apk.sh](../apps/desktop/scripts/check-android-apk.sh) does this, and also runs on a downloaded file. The
  workflow also runs the tests in [android/test](../apps/desktop/android/test): what a widget shows in which case,
  what is kept for it and when it goes, which networks count as the same, and which addresses a link may open.

### Speech of the device

Android's web view can't turn speech into text or read aloud, but the device can do both. The app lends that to the
pages of the servers in its list, for the [voice chat, the voice command and answers read
aloud](AI_ASSISTANT.md#talking-with-the-assistant). It costs nothing, and works on a server opened over `http://` or
with a certificate of your own.

- Listening needs the administrator's switch **Use the browser's or the device's speech recognition**, in the settings
  of the assistant. Where a speech service that understands speech is set as well, the service is used, except on a page
  without HTTPS, which gets no microphone for a recording: there the device hears.
- The app uses the recognition on the device itself when Android has one with your language (Android 13 or later;
  languages are added in Android's settings for speech recognition). Else it uses the recognition service of the device,
  often Google's: its maker may process what you say on its own servers, and you are told so once, before the first use.
  If the device loses its own recognition for your language while a voice chat is open, the app stops listening and says
  so; it goes on with the service only once you have been told.
- Reading aloud needs no switch. Where no speech service reads aloud, the app reads with a voice of the device for its
  language, and only with one that needs no network. When that voice is gone, the answer is only shown. Voices are chosen
  and added in Android's settings for text-to-speech. It reads as fast as these settings say, times the **Speed** chosen
  in the voice window; an app from before 6.5.0 takes no notice of that choice.
- On Android 13 or later, the recognition is given the **Names and words the speech recognition should know** that administrators
  typed in the assistant's settings, from version 6.6.0 of the app on. How much it makes of them is up to it.
- Some devices play a short sound each time they begin to listen. It is Android's, not the app's. Android stops listening
  after a few seconds of silence, and the app begins again: in a voice command with long pauses, the sound comes each time.
- A device without a recognition service (some come without Google's apps) has none to lend: the buttons then appear only
  with a speech service that understands speech. An app from before 6.2.3 lends nothing either, and neither does an older
  web view (Android System WebView): update them.

| | On the device itself | With the device's recognition service | With a speech service that understands speech |
|---|---|---|---|
| What you say | Stays on the device. Your server gets the text. | Goes from the device to the maker of the service, often Google. Your server gets the text. | The recording goes to your server, and from there to the service. |
| The answer read aloud | Stays on the device, unless a service for reading aloud is set up; then its text goes from your server to that service. | Stays on the device, unless a service for reading aloud is set up; then its text goes from your server to that service. | Its text goes from your server to the service that reads aloud, which may be another one than the one that understands you. Without one, it stays on the device. |
| Needs HTTPS | no | no | yes, for the microphone |

The app keeps no sound and logs nothing. **Without HTTPS**, whoever sits on the network path between the device and the
server can read what is sent and change the page itself, and a changed page can ask the app to listen once you have
given it the microphone, for as long as it is open on the screen. In a home network you trust that may be fine; for a
server reached over the internet use HTTPS. Android 12 and later show a green sign while an app listens.

### Notifications of the Android app

Android's web view has no Web Push, and a push service would send every notification by way of its maker. So the app asks
your servers by itself. Turn it on for each server: open the server in the app, then **Notifications** in the sidebar, and
press **Get notifications on this device**. From Android 13 on, Android asks whether Whispmind may send notifications;
after a second refusal only its settings help, and the page has a button that opens them. It works over `http://` and with
a certificate of your own too. The server and the app both have to know this: with an older app the page says to update it.

- **Reminders come at their time**, also with the app closed and without a connection. The app keeps the reminders of the
  next 14 days (the next 100) and sets an alarm of Android's for the next one. The alarm is set again after a restart of
  the device (once it has been unlocked), an update of the app, and a new time or time zone. A reminder that is changed,
  done or deleted elsewhere is taken back the next time the app reaches the server. One that came due while the device was
  off is shown at the next start, up to a day late.
- **Mentions, replies, and messages from routines and buttons** come within about a quarter of an hour. Android lets an
  app look that often, only with a network (on Android 7 and 8 only with one that reaches the internet), and picks the
  moment itself, together with the work of other apps: now and then it takes half an hour. While the device lies unused
  for long, and for an app that is hardly ever opened, it waits longer. When the app comes to the front, it looks at
  once. What was sent *quietly* isn't shown, nor is what you have read elsewhere meanwhile, and what you read later goes
  from the device at the next look. That the assistant finished an answer in the chat is told by Web Push only.
- **Pressing one** opens its page in the app, also when that is on another of your servers. The notifications of a
  server are grouped. On the lock screen, Android's own setting decides whether their text shows: where it hides what is
  private, they say only "Reminder", "New message" or "Sign in again". Android's settings for the app list two kinds,
  reminders and the rest, to silence each on its own.
- **If nothing comes**, the device probably stops apps in the background. The page has a button that opens Android's
  settings for the app: allow it to run without restrictions under *Battery* (the words differ from maker to maker). An
  app that was stopped by force in the settings gets nothing until it is opened again. If the page says that its address
  isn't among the servers in the app, the server has moved to another one: add that under **Switch server**.
- **It ends** with **Turn off**, with signing out, and with removing the server from the app's list: the app forgets the
  reminders it kept and takes its notifications away. A sign-in is prolonged when you open the app, up to a year
  ([How long a sign-in lasts](DEPLOYMENT.md#how-long-a-sign-in-lasts)); asking in the background doesn't prolong it. The
  app learns of its end when it next reaches the server: a phone without a connection goes on showing the reminders it
  holds until then, for 14 days at most. When it ends by itself, or from another
  device, the app forgets them too, says once that you are signed out there, and goes on when you sign in again as the
  same person. When somebody else signs in, it is off. While Android's settings don't allow the app any notifications,
  it asks no server for them; what widgets show is asked for all the same.

How it works, and what leaves the device: the app asks `GET /api/reminders/device` of each server on which this is on, with
the cookies its web view holds for that server and under the same network settings, so it trusts the same certificates. It
follows no redirect, as that could lead the cookies elsewhere. Nothing goes to Google or anyone else. The reminders are
kept in the app's own folder, which other apps can't read and which is left out of Android's backups; no cookie is written
there, and nothing is logged. **Without HTTPS**, whoever sits on the network path can read these requests as they can read
the pages. In a strange network, another device may even have the server's address. So a server whose address begins with
`http://` is asked only in the network in which you last opened it; reminders that the device already has still come at
their time. After you used it somewhere else, by a VPN for example, open it once at home, and it is asked there again. The
same goes for an app that was updated from version 6.3.1 or earlier, which didn't note the network yet.

Android tells the name of a Wi-Fi only to apps that may know where the device is, and this one doesn't ask for that. It
compares what Android tells every app: the kind of network (Wi-Fi or cable, mobile, VPN), the addresses of the router and
of the name server, the range of addresses, the network's domain, and the router's own IPv6 address where it has one. Two
networks laid out alike in all of this, such as two routers of one model with their factory settings and without IPv6,
can't be told apart. Only HTTPS is a real protection: use it if you carry the device around.

The manifest names five permissions for this. Only `POST_NOTIFICATIONS` is asked for. The others are granted without a
question: `RECEIVE_BOOT_COMPLETED` (to set the alarm again after a restart), `USE_EXACT_ALARM`, on Android 12
`SCHEDULE_EXACT_ALARM` (so that a reminder comes at its minute), and `ACCESS_NETWORK_STATE` (so that Android waits for a
network before it starts the app). Google Play allows `USE_EXACT_ALARM` only to apps whose purpose is alarms or a calendar
with reminders; whoever publishes the app there has to declare that. Without it reminders still come, but later.

### Widgets on the home screen

Hold a finger on an empty place of the home screen, choose **Widgets**, look for Whispmind, and drag one out:

- **Today** shows what is overdue, today and tomorrow: appointments, to-dos and reminders. The appointments are those of
  the calendars on your home page, and on the page you chose to open at start: put the block *Calendar* or *Upcoming
  events* there and choose its databases (the first five count). A calendar that comes in through the Google or CalDAV
  plugin is a database too. An entry whose status is done is left out, and an appointment that is over is only called
  overdue where its database has a status. Overdue goes back 30 days.
- **Tasks** shows your planned to-dos: those with a date or a repeat, or that mention you, the soonest first, 50 at most.
  The last line says how many others there are, and opens the page *Tasks*.
- **A list** shows one view of one of your databases: a shopping list, or ideas sorted by their rating. It has the view's
  filters and its order, its first 50 entries, and says how many others there are. Boards, galleries and calendars are
  shown as a plain list, without groups. Below the name of an entry stand up to two columns that you choose. The **+**
  opens the database in the app, where you add an entry.
- **Quick** has three buttons: a note, the search and the assistant.

Only **A list** has a setup: it opens when you put the widget on the home screen. A database is chosen already, one of your
favorites or the one you opened last, with a view, two columns and the box to tick off, so **Done** may be enough. Or
choose another one, with a search, and give the widget a name of its own. To change it later, hold the widget and press the
pencil (Android 12 and later); before Android 12, remove it and add it again.

The other widgets belong to the server you opened last when you put them there; for another server, open
that one, then add the widget. With more than one server, its address follows the title. Holding a finger on the app's icon
shows *New note*, *Search*, *Tasks* and *Assistant* (Android 7.1 and later).

- **Press the box** to tick a to-do off; it stays there for a moment, and pressing the box again takes it back. Without
  a connection nothing changes, and the row says so: nothing is kept to be sent later. If somebody changed the to-do or
  locked its page meanwhile, it says that too. To-dos on a page that you may only read, or that is locked, have a dot in
  place of the box. Pressing the text opens the page.
- **In a list**, the box ticks a checkbox column, or gives a status column its first choice that counts as done. Pressing it
  again gives the status back what it was. A status that somebody else changed meanwhile is left as it is, and the row
  says so. Ticking an entry starts the routines that wait for it, as in the app.
- **How fresh it is** always stands below the title. The app asks about every quarter of an hour, when Android lets it,
  a few seconds after you leave the app, and when you press the round arrow. Without a connection a widget keeps what it
  had for 7 days, and **Today** goes on with the days ahead that came with it. Where a day is missing, it says so. With
  *Battery saver*, or on a device that lay unused for long, it can take longer. Only if widgets stay old for hours, let
  the app run without restrictions (Android's settings, Apps, Whispmind, Battery).
- **"Please sign in again"** means that the sign-in ended there. It is prolonged each time you open the app, not by a
  widget ([How long a sign-in lasts](DEPLOYMENT.md#how-long-a-sign-in-lasts)).
- "This server needs an update for widgets": the server is older than the app.
- "This list is no longer available": the database or the view was deleted, or you may no longer open it. "Somebody else is
  signed in now": a list belongs to whoever set it up. Press either to choose a list anew.

Whoever holds the unlocked device sees what is on its home screen. The app asks Android to keep the widgets off the lock
screen, where some devices offer widgets from Android 16 on.

How it works, and what lies on the device: in the round of the notifications, and also where those are off, the app asks
`POST /api/device/widgets` ([API.md](API.md#comments)) of each server that has a widget, once for
all of them, ticks a to-do off with `POST /api/tasks/check`, and an entry of a list with
`PATCH /api/databases/:id/rows/:rowId`. The setup asks `GET /api/device/widget-choices`. All that is said above about the cookies, certificates and
servers without HTTPS holds here too. The last answer, with what comes in the next 8 days, is kept in the app's own
folder, left out of Android's backups. It is deleted when you sign out, when somebody else signs in, when the server is
removed from the list, when you take its widget off the home screen, and after 7 days. What you chose for a list stays as
long as its widget: which database, view and columns, by their ids, and the name you gave it. No other app can open the
setup. The widgets need no permission of their own.

### Signing the Android app

Android only installs signed apps, and only updates an installed app with one signed by the same key. So the key is
made once and kept: an .apk signed with another key can't update the app, and losing the key means everyone has to
uninstall the app (and sign in again) to update it. Until the key is set up, the workflow leaves the Android app out
and says so in its log, rather than sign it with a key made for the run.

1. Make the key, once, on a computer with a JDK (`keytool`), and keep the file and its password safe, outside the
   repository:

   ```sh
   keytool -genkeypair -keystore whispmind-android.p12 -storetype PKCS12 -alias whispmind \
     -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Whispmind"
   base64 -w0 whispmind-android.p12 > whispmind-android.p12.b64   # macOS: base64 -i whispmind-android.p12
   ```

2. In Settings › Environments › `release`, add three environment secrets: `ANDROID_KEYSTORE` (the content of
   `whispmind-android.p12.b64`), `ANDROID_KEYSTORE_PASSWORD` (the password `keytool` asked for) and
   `ANDROID_KEY_ALIAS` (`whispmind`). Delete the `.b64` file afterwards.

The `android` job builds the .apk without any secret; the `android-sign` job, in the `release` environment, gets the
key, runs no code of the project or its dependencies, and signs the .apk with `zipalign` and `apksigner` from the
runner's Android SDK, then checks the signature. `apksigner verify --print-certs` in its log shows the key's
fingerprint, the same for every release. `zipalign` aligns the .apk for 16 KB memory pages, and checks the signed
file for it again.

To build the Android app on a computer: Android Studio (the SDK and the NDK, r28 or later, with `ANDROID_HOME` and
`NDK_HOME` set), then `pnpm --filter @whispmind/desktop tauri android init` once; in `apps/desktop`, also once,
`pnpm tauri icon android/icon/icon.json` (it writes over the icons in `src-tauri/icons` too: put them back with Git) and
(a second run stops) `bash scripts/prepare-android-project.sh src-tauri/gen/android` with `ANDROID_ACTIVITY_SHA256` set
to the value in `.github/workflows/desktop.yml`; then `pnpm --filter @whispmind/desktop tauri android build --apk`.

## iPhone and iPad

There are two ways. For nearly everybody the first is the better one: it takes a minute, costs nothing, stays, and is
the only one with notifications. What Apple and the makers of the tools say below was read on 29 December 2026.

| | On the home screen, with Safari | The app (`.ipa`), free Apple account | The app, paid Apple account |
| --- | --- | --- | --- |
| Costs | nothing | nothing | 99 USD a year |
| Needs | the server over HTTPS | a computer, at least the first time | a computer, at least the first time |
| Lasts | until you remove it | 7 days, then it has to be signed again | up to a year |
| Notifications with the app closed | yes | no | no |
| Pages without a connection | yes | no | no |
| Servers without HTTPS (`http://192.168.1.20:3000`) | opens, but without notifications, microphone and offline pages | opens, but without the microphone | as before it |
| Several servers | an icon for each | a list in the app | a list in the app |

### On the home screen

The server needs an `https://` address with a certificate that the device trusts, and the device iOS or iPadOS 16.4 or
later.

1. Open your Whispmind server in **Safari**.
2. Tap **Share** (the square with the arrow; on newer versions first the button beside the address), scroll down, and
   tap **Add to Home Screen**. If it isn't there: **Edit Actions**, at the very bottom, adds it.
3. Leave **Open as Web App** on, if you are asked, and tap **Add**.
4. Open Whispmind **from the new icon** and sign in, if it asks: it keeps its own data, apart from Safari's.
5. For notifications: **Notifications** in the sidebar, then **Get notifications on this device**, then **Allow**.

What works there, and what doesn't:

- **Notifications** come with the app closed too ([Web Push, since iOS
  16.4](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)), and only from the icon, never in a
  tab of Safari. No Apple account of a developer is needed for it. Whispmind shows no number on its icon.
- **The microphone** works for the voice chat with a speech service. The free speech recognition of the system is less
  sure: on iOS 27.2 people report that it [stops hearing after the first
  sentence](https://bugs.webkit.org/show_bug.cgi?id=321436), in Safari and on the home screen. That is WebKit's to
  correct.
- **Sharing into Whispmind** from another app isn't possible: Safari [doesn't offer
  it](https://bugs.webkit.org/show_bug.cgi?id=194593) to web apps, as Android does. Copy and paste instead.
- **Storage**: pages you opened stay readable and can be edited without a connection. When the device runs short of
  space, iOS may clear what a web app keeps; your pages are on the server. Removing the icon removes what it kept.

### The app, and what to expect of it

The same shell as the Android app, for those who want Whispmind as an app of its own, with its list of servers. It is
**not in the App Store**. The releases have it as `Whispmind_<version>_ios-unsigned.ipa`, and iOS refuses that file as
it is: every app outside the App Store has to be signed with an Apple account. A tool on your computer does that with
**your own** account.

- **7 days.** With a free account Apple lets an app run for 7 days, then it no longer opens until it is signed again.
  Nothing is lost by that: your pages are on the server, and the app stays signed in. A free account can have [3 such
  apps on a device, and 10 app IDs within 7 days](https://developer.apple.com/support/compare-memberships/). AltStore
  and SideStore count as one of the 3.
- **No notifications, for nobody.** The web view of an app has no Web Push, and Apple gives [no push messages to free
  accounts](https://developer.apple.com/help/account/reference/supported-capabilities-ios/). The app has none for paid
  ones either. *Notifications* in the app says so and leads to the home screen. You can have both side by side.
- **No pages without a connection**, no widgets, no shortcuts, and no speech of the device as on Android: it hears
  with the web view's recognition, or with a speech service, over HTTPS.
- **The Apple account.** The tools ask for its address and password to sign in with Apple. AltStore says that these go to
  Apple alone. None of the tools belongs to Apple or to Whispmind, and nobody here has checked them: an Apple account
  made only for this keeps your own out of it.
- iOS or iPadOS 16.4 or later. An update of iOS can stop the tools until their makers have caught up.

Choose one tool:

| | Sideloadly | SideStore | AltStore Classic |
| --- | --- | --- | --- |
| Computer | each time, or left on at home: it signs again by itself over Wi-Fi | only for the first time | has to be on in the same Wi-Fi now and then |
| Signs again | from the computer | on the device, with a VPN app switched on | on the device, with the help of the computer |
| iTunes on Windows | [from Apple's website](https://sideloadly.io/), with iCloud; not the ones of the Microsoft Store | [either](https://docs.sidestore.io/docs/installation/prerequisites) | [from the Microsoft Store](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) |

**Sideloadly** is the shortest way to try it. **SideStore** suits a device that isn't near the computer later on.

#### With Sideloadly, on Windows

1. Download the `.ipa` from the [releases](https://github.com/mxmahmoud/whispmind/releases).
2. Remove iTunes and iCloud if they come from the Microsoft Store. Install both from the links that
   [sideloadly.io](https://sideloadly.io/) shows, then Sideloadly itself.
3. Connect the iPhone with a cable, unlock it, and tap **Trust** on it.
4. Open Sideloadly, drag the `.ipa` into it, choose the iPhone, type the address of the Apple account and press
   **Start**. It asks for the password, and then for the code that Apple sends.
5. On the iPhone, open **Settings › General › VPN & Device Management**, tap the Apple account and then **Trust**.
6. Open **Settings › Privacy & Security › Developer Mode** (at the bottom; it is there only after step 4), turn it on,
   and let the iPhone restart.
7. Open Whispmind and type the address of your server. For one at home, **allow** the local network when iOS asks.
8. Within 7 days, do step 4 again with the same Apple account, over the app that is there. Or let Sideloadly's
   automatic refresh do it: the computer is on, and the iPhone is in the same Wi-Fi.

#### With SideStore

1. Follow [SideStore's own instructions](https://docs.sidestore.io/docs/installation/prerequisites): on the computer,
   iTunes and the program *iloader*, which puts SideStore on the iPhone; on the iPhone, a VPN app that leads nowhere
   but to the device itself, *Trust* and *Developer Mode* as in steps 5 and 6 above.
2. On the iPhone, download the `.ipa` with Safari. In SideStore, with the VPN on, open **My Apps**, press **+** and
   choose it.
3. Within 7 days, turn the VPN on in a Wi-Fi and refresh in **My Apps**. SideStore also tries by itself.

#### With AltStore Classic

Set up AltServer on the computer and AltStore on the iPhone with [AltStore's
instructions](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows), then go on as in step 2 with
SideStore, without a VPN: AltServer runs on the computer, in the same Wi-Fi.

A new version is installed in the same way, over the old one: servers and sign-ins stay.

### With a paid Apple account, and the ways in the EU

- **The Apple Developer Program** (99 USD a year) makes the 7 days up to a year: the tools above take such an account
  too. For others, there is *ad hoc* distribution (up to [100 iPhones a
  year](https://developer.apple.com/help/account/devices/devices-overview/), each registered by its number) and
  TestFlight, an invitation by link: a build lasts [90 days, and Apple looks at the first one for testers from
  outside](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/). Both need a
  build signed with that account, which this project's workflow doesn't make.
- **In the EU**, iOS also installs apps from other marketplaces and from a developer's website. That is no way around
  an account: every such app is checked and signed by Apple (notarization), and to offer one, a developer has to [meet
  one of several conditions](https://developer.apple.com/support/apps-in-the-eu/), such as an audited balance, a
  financial rating, or a letter of credit of 1,000,000 USD. An unsigned `.ipa` can't be installed that way.

### How the app is built

- It connects to Whispmind servers, as the Android app does, and has no local server and no menu bar: "Switch server"
  is in the sidebar, on the sign-in page and in the command palette. A swipe from the left edge goes back, also to the
  list.
- **Servers without HTTPS** can be opened, for the reasons given under [Android](#android), and with the same warning.
  iOS is told so for the pages in the window only (`NSAllowsArbitraryLoadsInWebContent` in
  [Info.ios.plist](../apps/desktop/src-tauri/Info.ios.plist)).
- **Certificates of your own authority**: install the authority's certificate on the device and turn it on under
  *Settings › General › About › Certificate Trust Settings*. The app checks an address as on Android, and iOS decides
  each time a page opens.
- **Links to other websites** open in Safari, mail addresses in the mail app. WebKit tells an app of no new window, so
  the page hands the address over as one that begins with `whispmind-link:`, which the app keeps the web view from
  opening ([ios.rs](../apps/desktop/src-tauri/src/ios.rs),
  [links-ios.js](../apps/desktop/src-tauri/src/links-ios.js)). It takes `http`, `https` and `mailto` only, from the
  page of a server in the list, and with a key that a frame of another site in that page doesn't have. Pages and files
  of the server open in the window.
- **Files** you download go into the app's folder, *On My iPhone › Whispmind* in the Files app, which opens then.
- **The microphone** goes to the servers of the list only, as on macOS (see [How it works](#how-it-works)).
- **The room around the page**: Whispmind's pages ask for the whole screen. The app takes that request out
  ([safe-area.js](../apps/desktop/src-tauri/src/safe-area.js)), so that WebKit keeps them clear of the clock, the
  camera and the bar at the bottom.
- **What iOS asks** (microphone, speech recognition, camera, adding a picture to Photos, local network) comes in the
  language of the device: the sentences are in [apps/desktop/ios](../apps/desktop/ios), a folder for each language. A new
  language of Whispmind needs one there, and its texts in [launcher/ios.js](../apps/desktop/launcher/ios.js).
- What differs in the configuration is in [tauri.ios.conf.json](../apps/desktop/src-tauri/tauri.ios.conf.json)
  (identifier `app.whispmind.ios`). The tools above change that identifier to one of the account they sign with.

The `ios` job of the [Desktop workflow](../.github/workflows/desktop.yml) builds it on a Mac of GitHub's, without a
secret or an Apple account, also for a pull request. The Xcode project (`src-tauri/gen/apple`) isn't in the
repository: the job generates it with `tauri ios init`, gives it the [icon](../apps/desktop/ios/icon/icon.png) and the
sentences ([prepare-ios-project.sh](../apps/desktop/scripts/prepare-ios-project.sh)), and builds with `--no-sign` for
`aarch64-apple-ios`, real devices alone. [check-ios-ipa.mjs](../apps/desktop/scripts/check-ios-ipa.mjs) then looks at
the finished file: processor and platform (nothing for the simulator), identifier, version, the oldest iOS, the
sentences in every language, the network settings, and that it holds no profile and no program nobody expects. If the
job fails, the other installers are published all the same.

To build it on a Mac, with Xcode, `rustup target add aarch64-apple-ios` and XcodeGen: in `apps/desktop`, once, `pnpm
tauri ios init`, `pnpm tauri icon ios/icon/icon.png` (it writes over the icons in `src-tauri/icons` too: put them back
with Git) and `bash scripts/prepare-ios-project.sh src-tauri/gen/apple`; then `pnpm tauri ios build --no-sign`.

## What comes next

System notifications in the app for computers, a global shortcut for quick capture, signed installers, and an updater
that stays off until it is turned on. See the [roadmap](project/PLAN.md) and
[platforms](project/PLATFORMS.md).
