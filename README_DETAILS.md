<div align="center">

# Whispmind in detail

**Your pages, wikis and real databases, on your own server.**<br>
An open-source, self-hosted workspace that fits in a single Docker container.

[![Latest release](https://img.shields.io/github/v/release/mxmahmoud/whispmind?label=release&color=7c3aed)](CHANGELOG.md)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![CI](https://github.com/mxmahmoud/whispmind/actions/workflows/ci.yml/badge.svg)](https://github.com/mxmahmoud/whispmind/actions/workflows/ci.yml)
[![Docker image](https://img.shields.io/badge/docker-ghcr.io%2Fmxmahmoud%2Fwhispmind-2496ED?logo=docker&logoColor=white)](https://github.com/mxmahmoud/whispmind/pkgs/container/whispmind)
[![amd64 | arm64](https://img.shields.io/badge/platforms-amd64%20%7C%20arm64-555)](docs/DEPLOYMENT.md)
<br>
[![Languages](https://img.shields.io/badge/languages-EN%20%C2%B7%20FR%20%C2%B7%20DE%20%C2%B7%20ES%20%C2%B7%20IT%20%C2%B7%20TR%20%C2%B7%20AR-0f766e)](docs/TRANSLATING.md)
[![Desktop app](https://img.shields.io/badge/desktop-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-444)](docs/DESKTOP.md)
[![PWA](https://img.shields.io/badge/phone-installable%20app%20%C2%B7%20offline-5a0fc8)](docs/DEPLOYMENT.md#installing-the-app-on-a-phone-or-computer)
[![Self-hosted](https://img.shields.io/badge/self--hosted-no%20telemetry-success)](#why-whispmind)
[![Node.js 26](https://img.shields.io/badge/node-26-339933?logo=node.js&logoColor=white)](#development)

[Getting started](#getting-started) · [Screenshots](#screenshots) · [All features](#all-features) ·
[Documentation](#documentation) · [What's new](CHANGELOG.md) · [Credits](#credits)

</div>

> See [CHANGELOG.md](CHANGELOG.md) for what changed in each version. In a hurry? [README.md](README.md) shows the main
> things in short clips.

![A Whispmind page with its sidebar, a callout, a table of contents and formatted text](docs/screenshots/editor.png)

## Why Whispmind

Most workspace apps are closed cloud services: your notes live on their servers, under their terms and prices. The
open-source ones you can host yourself are often built for wikis only. Whispmind brings the two together: the freedom of
an open-source app you host yourself, and the databases that make a workspace really useful.

- **Your data stays at home.** One container and one data folder (a SQLite file and your attached files):
  backing up Whispmind is copying a folder. No telemetry, no external service needed, and no update check or photo
  library search until an administrator turns them on.
- **Real databases.** Typed columns, relations in both directions, rollups, formulas, filters, sorts, groups and
  calculations, table, board, list, gallery, calendar and timeline views, embedded in any page. Enough to run
  invoices, projects, a reading list or a CRM.
- **Move in without losing anything.** Import from other tools (through their API, or from Markdown, HTML, Word and
  CSV files): pages, databases, relations, rollups, formulas, files and links between pages come along.
- **Write together.** Real-time collaborative editing, comments and @mentions, shared spaces with roles, groups,
  guests from outside, and public links with an optional password and end date, every access checked on the server.
- **Secure by default.** Two-factor authentication, passkeys, single sign-on and SCIM, and an activity log for
  administrators.
- **Let it run by itself.** Routines that remind, add rows, or have the AI sum up what you chose, at set times or when
  something changes; recurring templates, buttons, and automatic backups to a NAS or Nextcloud.
- **On the phone and the desktop, even offline.** Installs as an app on phones, with an Android app that brings
  notifications and widgets for the home screen; a desktop app for Windows, macOS and Linux keeps whole spaces on the
  computer. Pages stay readable and editable offline and sync when the connection comes back, merged with others'
  changes.
- **Yours to extend.** Plugins add editor blocks, database column types, entries in the selection menu, API routes,
  scheduled tasks and formula functions. An optional AI assistant works with your own key or a model on your network.
- **Open for good.** Licensed under the AGPL-3.0: the code, and the code of any hosted version of it, stays open.
- **Light.** Runs on a small home server or NAS (amd64 and arm64), no separate database server or Redis.

The interface is available in English, French, German, Spanish, Italian, Turkish and Arabic; each user picks their
language.

## Screenshots

### Write

| | |
| --- | --- |
| ![The summary of a paragraph, written under it, with "Insert below", "Replace", "Try again" and "Discard"](docs/screenshots/ai-assistant.png) | ![The command palette in German, listing the actions of the open page](docs/screenshots/languages.png) |
| **AI assistant** (optional plugin): summarise, translate, rewrite or chat about a page, with your own key or a local model. | **Seven languages** and a **command palette** (Ctrl+K) for pages and actions. Here in German. |

- **Tabs of open pages** (optional), as in a web browser: go back and forth between pages, Ctrl+click a link to open
  it in a new tab, pin tabs on the left and drag them to reorder.
- **Select several blocks** with a rectangle, Shift+click or Escape, then copy, move, colour or delete them
  together, or turn them into another kind.
- **Images**: resize from their sides, align, caption, comment and crop them, and go through a page's images full
  screen.
- **Synced blocks**: the same content in several pages, edited from any of them.
- **Equations and diagrams**: LaTeX in a line or as a block, and Mermaid diagrams drawn as you type.
- **PDFs in pages**: read them where they are or full screen, highlight, comment on a passage and quote it in another
  page.

### Organise

| | |
| --- | --- |
| ![The Projects database as a table, with status, priority, date range and owner columns](docs/screenshots/database-table.png) | ![The same database as a board grouped by status](docs/screenshots/database-board.png) |
| **Databases**: one database, many views (table, board, calendar, timeline, gallery, list). | **Board** view, grouped by any select or status column. |
| ![The database as a monthly calendar, with multi-day entries shown as bars](docs/screenshots/database-calendar.png) | ![Two clocks, a donut chart of the projects by status and a bar chart of hours by priority](docs/screenshots/widgets.png) |
| **Calendar** with date ranges and times. | **Widgets** for dashboards: charts, progress, weather, clock and more. |

- **Status** columns: choices sorted into To do, In progress and Done.
- **Column types** for tracking: IDs, progress bars, phone numbers, last edited by and more.

### Share and administer

| | |
| --- | --- |
| ![The share window of a page: invite a person or a guest, and the public link](docs/screenshots/share-guests.png) | ![The activity log with its filters and the CSV export](docs/screenshots/activity-log.png) |
| **Guests**: invite someone from outside on one page, nothing else. | **Activity log**: who signed in, shared, exported or changed what, with filters and a CSV export. |

- **Groups**: share a space or a page with a whole team at once.
- **Move pages between spaces**: write a draft privately, then share it by dragging it.

### Get started and make it yours

| | |
| --- | --- |
| ![The setup assistant: eight steps from the server to the team, the first one open](docs/screenshots/setup-assistant.png) | ![The sidebar showing "Acme Studio" and "Powered by Whispmind", and the Name and logo settings with a preview](docs/screenshots/branding.png) |
| **Setup assistant** for administrators: e-mail, sign-in, backups, AI, plugins and team, one step at a time. | **Your own name and logo**, in the sidebar, the sign-in page, the browser tab, the installed app and e-mails. |

![The demo page in dark mode](docs/screenshots/dark.png)

**Dark mode**, following the system or picked by hand. A **guided tour** for each new account, shown once and
available again at any time.

## Getting started

```bash
mkdir whispmind && cd whispmind
curl -O https://raw.githubusercontent.com/mxmahmoud/whispmind/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/mxmahmoud/whispmind/main/.env.example
# Set APP_SECRET (openssl rand -hex 32) and APP_URL in .env, then:
docker compose up -d
```

Then open `APP_URL` and create the administrator account: the setup assistant takes you through the main settings.
The image, `ghcr.io/mxmahmoud/whispmind`, runs on amd64 and arm64.
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers `docker run`, updates, backups, HTTPS, S3 storage, installing the app
on a phone, offline use and imports. Coming from Nootion? Whispmind starts on its data folder as it is: see
[Upgrading from Nootion](docs/DEPLOYMENT.md#upgrading-from-nootion).

## All features

### Accounts and spaces

- First launch: creation of the administrator account, then a setup assistant for the main settings (e-mail, sign-in,
  backups, AI assistant, plugins, team), which can be skipped and opened again from Administration.
- A guided tour of the features for each new account, shown once and available again from My account or the palette.
- Sign in / sign out, secure sessions (httpOnly cookie, argon2 password hashes).
- Two-factor authentication with an authenticator app (6-digit codes), with recovery codes; administrators can
  turn it off for someone who lost their phone.
- Passkeys (fingerprint, face, phone, password manager or security key): sign in without typing anything; a passkey
  counts as both steps of two-factor authentication, and the password still works.
- Invitations by link (valid 7 days, optionally restricted to one email), admin / member roles, account disabling.
- Guests: people from outside invited on one page from its share window, who only see the pages shared with them
  (no spaces, no people directory, no API tokens); administrators list them apart, make them members or forbid them.
- Activity log for administrators: sign-ins, shares, public links, exports, deletions, roles and settings, with filters,
  a CSV export and a chosen retention time.
- A private personal space for each user, and shared spaces with roles (owner, editor, commenter, viewer).
- Groups of people made by administrators (or by the company's directory through SCIM): share a space or a page with
  a whole group, and `@group` in a page tells everyone in it.
- Pages move between spaces with their subpages (drag and drop in the sidebar, or "Move to…"): write a draft in
  your personal space, then share it by moving it into a shared space.
- Single sign-on with Microsoft Entra ID, Google, Okta, Keycloak or any OpenID Connect provider, and SCIM so that
  people who leave the company are disabled automatically. See [docs/SSO.md](docs/SSO.md).
- Branding: your own name and logo instead of Whispmind's (sidebar, sign-in page, browser tab, installed app and
  e-mails), set in Administration, with a discreet "Powered by Whispmind" under it.
- "My account" page, with a menu to reach each section: name, email, password, profile picture, language, light / dark /
  system theme, keyboard shortcuts, the devices you are signed in on, with a sign-out for each, imports, emptying a
  space and deleting the account with its data.
- Colour themes of one's own (My account › Themes): a background, a text colour and an accent on a light or dark
  base, six ready-made ones to start from, exported and imported as `.whispmind-theme.json` files. See
  [docs/EDITOR.md](docs/EDITOR.md#colour-themes).
- Interface in English, French, German, Spanish, Italian, Turkish and Arabic, chosen per user; dates, numbers and
  plurals follow the language, and a partly translated language falls back to English text by text.

### Pages and editor

- Page tree (subpages, drag and drop, icons), cover images (uploaded, linked or found in free photo libraries),
  trash with restore (also several entries at once), where links to a page in it say so, favorites at the top of the
  sidebar.
- Pages are private by default: share a page with a user (inherited by subpages), or through a revocable read-only public link, optionally protected by a password and an end date.
  A public page and its subpages can be published as a mini-site, with a search, its own colour and a domain of
  its own. See [docs/EDITOR.md](docs/EDITOR.md#mini-sites).
  Every access check is done on the server (`apps/server/src/permissions.ts`) and covered by tests.
- Block editor ("/" commands, to-do lists, tables, callouts, toggles, columns, images and attached files,
  links to pages and database rows with "@", people mentions, table of contents), with real-time collaborative editing.
- Several blocks selected at once (a rectangle drawn from the margin, Shift+click, Escape, or Ctrl+A twice) to copy,
  cut, delete, duplicate, colour or move them together, or to turn them into another kind. See
  [docs/EDITOR.md](docs/EDITOR.md#selecting-several-blocks).
- Blocks move to another page from their menu (**Move to…**) or by dropping them on a link, and links to them follow.
  Pasted into a text, a link to a block shows the block's text. See
  [docs/EDITOR.md](docs/EDITOR.md#moving-blocks-to-another-page).
- Repeating to-dos: checked, their date moves on to the next day, week, month or chosen days, reminder included.
- Tasks: every to-do of every page you can read in one list, by page or by date (overdue, today, this week…), checked
  from there, with a home page widget. See [docs/EDITOR.md](docs/EDITOR.md#tasks-all-your-to-dos-in-one-list).
- Headings in four sizes, and text colour and highlight on a selection (Ctrl+Shift+H for yellow), on the computer and on
  the phone.
- Code blocks coloured by their language (about 35, chosen or guessed), with a copy button and line wrapping.
- Equations in LaTeX, in a line (`$…$`) or as a centred block (`/equation`), edited with a live preview and kept in
  Markdown export and import. See [docs/EDITOR.md](docs/EDITOR.md#equations).
- Synced blocks: the same blocks in several pages, edited from any of them ("Turn into synced block", then paste it
  elsewhere, or `/synced`). See [docs/EDITOR.md](docs/EDITOR.md#synced-blocks-the-same-content-in-several-pages).
- Mermaid diagrams (`/mermaid`, or any code block set to "Mermaid"): flowcharts, sequences, Gantt charts… drawn as
  you type.
- Lock a page or a database against accidental edits, from its menu or the command palette. See
  [docs/EDITOR.md](docs/EDITOR.md#locking-a-page-or-a-database).
- Columns side by side with a bar to resize them.
- Print a page or save it as PDF (Ctrl+P): only the page, toggles open, every row of its databases, optional new
  sheet before headings. See [docs/EDITOR.md](docs/EDITOR.md).
- Images: a handle on each side to resize them, and a bar to align, caption, comment, crop (free or 1:1, 4:3,
  16:9, 3:4, the file stays whole), download or reset them. They open full screen to go through a page's images.
- Videos (`/video`): YouTube, Vimeo, Dailymotion, Loom, PeerTube, Twitch or Google Drive links, or video files.
- Audio block (`/audio`): voice notes, interviews and recordings (MP3, M4A, WAV, OGG, Opus, AAC, FLAC) played in the
  page, with play/pause, seek, time and playback speed. Dropped or pasted sounds land in one.
- Drawing block (`/drawing`): pen, highlighter, shapes, arrows and text boxes, saved with the page, with a
  full-screen whiteboard and an SVG download.
- Comments on a passage or on the whole page: threads with replies, resolved and reopened, that follow their
  passage as the page is edited. "@" mentions someone, in a comment or in the page, and notifies them.
- Quick capture (Ctrl+Alt+N or ⌘⌥N, or shared from another app to the installed app): a note dropped in your inbox,
  to file later.
- Daily notes (optional, off by default; Ctrl+Alt+J, or ⌃⌥J on a Mac): one page per day under *Journal* in your
  personal space, made from the template you choose, with the previous and next notes and a calendar to go to any day.
- Template gallery: ready-made templates in your language (project tracking, CRM, meeting notes, wiki, journal,
  reading list, budget, planning hub), templates shared with the whole server by administrators, and template files
  (`.whispmind-template.json`) to carry a template from one server to another.
- Page history: versions kept automatically with their authors, changes highlighted, any version restored, or only
  one block of it (a deleted paragraph, or the older wording of a changed one). See
  [docs/EDITOR.md](docs/EDITOR.md#restoring-one-block-from-the-history).
- PDFs shown in the page and read full screen (zoom, text selection), with highlights in four colours, comments on a
  passage and quotes in other pages that link back to it. See
  [docs/EDITOR.md](docs/EDITOR.md#reading-and-annotating-pdfs).
- Fonts of pages: Default, Sans, Serif, Mono, or fonts added by administrators (a font file or a font installed on the
  computers). See [docs/EDITOR.md](docs/EDITOR.md#fonts-of-pages).
- Backlinks: each page lists the pages that mention it.
- Page graph: the pages of your spaces and the links between them, as a map to explore, with the rows of your
  databases too if you wish (tied to their database, and to each other by their relations). Filter it by space or by
  a database tag, or open the local graph of a page: only the pages around it, 1 to 3 links away.
- "Full width" and "Compact" options per page. See [docs/EDITOR.md](docs/EDITOR.md#compact-pages).
- Tabs of open pages, as in a web browser (optional, in My account › Appearance): Ctrl+click or middle-click a link to
  open it in a new tab, pin tabs, drag them to reorder, close the others or those on the right. Remembered on the
  device for each account.

### Databases

- Databases: typed columns (text, number, currency amount, percent (optionally as a progress bar), date, select,
  multi-select, status (choices in To do / In progress / Done), checkbox, link, email, phone, person, files, ID
  (numbered rows with an optional prefix), created time, last edited time, created by, last edited by), table view
  (column order, width and visibility), each row opens as a page with its properties. Rows have a full menu (right click
  or ⋮⋮: favorite, icon, open, copy link, duplicate, trash), a "+" to add one just below, and can be dragged to reorder
  them. A row opens in a side panel beside the page, or as a full page, as on a phone. A table can be worked through
  with the keyboard, a column follows the mouse as you move it, and the choices of a select, multi-select or status
  column can be added, renamed, colored and put in order in the column's menu. One value can be given to several
  selected rows at once, with an Undo, also on a phone, where rows show as cards. A column of files can give each row
  its cover. A database can be a page of its own or embedded in a page (`/database` command), shows read-only on public
  links, and can be turned into a simple table.
- Database pages are easy to spot: a small mark on their icon everywhere, a "Database" badge that explains them, and a
  short description under the title.
- Public forms on databases: anyone with the link answers questions (one per column, some asked only depending on an
  earlier answer), and each answer becomes a row; a thank-you page, a password, an end date, and a code to show it in
  another site. See [docs/DATABASES.md](docs/DATABASES.md#public-forms).
- Linked views (`/linked view`): an existing database shown in any page, with its own filters, sorts and views. See
  [docs/EDITOR.md](docs/EDITOR.md#linked-views-a-database-shown-in-another-page).
- Calculations under columns (sum, average, median, min, max, count, percent checked, dates…); results show at most 2 decimals unless the column sets its own precision.
- Relations between databases (one way or both ways, kept up to date automatically) and rollups
  (e.g. the total of a supplier's invoices), which can keep only the related rows matching a filter, take the latest
  or earliest value by date, list distinct values, or roll up another rollup (clients → projects → tasks).
- Sub-items and dependencies: rows shown under their parent in tables, folded or not, with the share of sub-items
  done; "Blocked by" / "Blocking" drawn as arrows on the timeline, with the rows that wait moving along with the
  dates if wanted. See [docs/DATABASES.md](docs/DATABASES.md).
- Formulas: `prop("Price") * 1.2`, `if(prop("Paid"), "OK", "To pay")`, `dateBetween(now(), prop("Due"), "days")`…
  Editor with live checking and function help; formulas work with relations, rollups and calculations. The newer
  formula syntax works too: lists `[1, 2]`, methods `prop("Name").upper()`, `let`/`lets`, and `map`, `filter`, `find`,
  `some`, `every`, `sort` with `current`, including the columns of related pages:
  `prop("Invoices").filter(current.prop("Paid")).map(current.prop("Total")).sum()`. `coalesce`, `ifEmpty` and
  `divide` (empty rather than an error on division by zero) help with missing values, and a formula can show a ratio
  as a percentage (0.25 as 25 %).
- Several views per database (table, board, list, gallery, calendar or timeline), each with its own filters (and / or,
  relative dates such as "the next week"), sorts, groups and visible columns. Drag and drop between board columns
  (animated, and between two cards), between calendar days to change a date, and along the timeline to move or stretch a
  date range. A search box in the bar filters the rows of a view as you type. The tabs of the views have an order and
  icons of your choice.
- A `/calendar` block for any page: the dated rows of several databases on one calendar, each in its colour,
  with a private iCal link to follow them in a phone or desktop calendar (Google, Apple, Outlook, Thunderbird).
- Templates: row templates (content and default values, one used for every new row if chosen, and for rows that exist, up
  to 100 at once) and page templates
  offered on any empty page, copied with their subpages, databases and files. A template can repeat: a new page or
  row every N days, on some days of the week or on a day of the month; an AI agent can set that up, too.

### Home page and widgets

- A personal home page with widgets: recently visited pages, your to-dos, favorites, upcoming events, the first rows of a
  database view (e.g. the open to-dos), arranged by each user.
- A start page of your choice: any page or database you can read opens at start instead of the home page, if you wish.
- Widgets for any page, from the "/" menu: charts of a database (bars, columns, line, donut), progress bars (of the
  year, of a goal, of the rows checked), countdown, Pomodoro timer, habit tracker, clock, weather, quote of the day and
  image carousel. Charts sum, average or take the minimum or maximum of a column, group dates by day, week, month,
  quarter or year, and can draw a running total.
- Value tiles for dashboards (`/value`): one figure of a database shown large, either a calculation over a view's rows
  (sum, average, count, % checked…) or a cell of one row, with a label, an icon, three sizes, a color set by
  thresholds, and a small curve over the days, weeks or months with the change since the previous period. They update
  live. See [docs/EDITOR.md](docs/EDITOR.md#value-block-one-figure-of-a-database).

### Routines and buttons

- Routines (formerly Automations): at set times, also several a day, before a date, when a row is added, changed or
  removed, when certain weather is forecast, or by hand. A routine sends a message, runs steps (e.g. "Status set to
  Paid → fill in the payment date"), or gives the AI a task in words that reads only what you allow: pages, databases,
  the web. From the web it can collect several entries of each kind without doubles, with prices and dates, and rate
  them by what you like. It can keep silent when there is nothing to report, and collect the day's news in one notice.
  It can ask you before it writes, be tried out first, and shows what its last runs did. Each person has routines of
  their own on a Routines page, and a database lists those that belong to it. AI agents can manage a database's through
  MCP (without webhooks, messages and AI), e.g. a monthly row of a view's totals into a history database with
  `{{calc.<view>.<column>.sum}}`. Steps can hold formulas (`{{= dateAdd(prop("Due"), 1, "weeks")}}`). See
  [docs/ROUTINES.md](docs/ROUTINES.md).
- Buttons with steps and forms: add a row, change the current row, create a page from a template, add text to a page,
  notify people, open a link, call a webhook, after an optional form that can also be opened by a public link. The
  choices of a question can come from a column of a database, and a question can ask for photos or files (not in a
  public form). Values such as a column or today's date are picked from a list and stand in the text by their names. See
  [docs/BUTTONS.md](docs/BUTTONS.md).
- Dates written in plain words (`@tomorrow 9am`, `@vendredi`, `@in 3 days`) with reminders, sent as notifications
  to the phone or computer, and by e-mail. The Android app shows them without a push service, over plain HTTP too.
- E-mail through any SMTP server or Resend, set in Administration: reminders, mentions, replies, invitations and
  "Forgot password"; each user picks the e-mails they get.

### Search

- Full-text search in page titles and content (Ctrl+K or ⌘K), accent-insensitive, limited to the pages the user can
  read. Words in quotation marks are found as they stand.
- Search inside attached files: PDFs, images and scans (OCR), text files.
- Search inside database values ("Dupont" finds the invoice whose customer is Dupont), with filters (space, type,
  database, author, edited since) and searches saved under a name.
- Command palette: the same Ctrl+K box lists actions too (new page, go to…, theme, the open page's share, history,
  move, print…); type ">" for actions only. Each person can choose other keys for it, the
  sidebar, today's note and quick capture. See [docs/EDITOR.md](docs/EDITOR.md#your-own-keyboard-shortcuts).

### Integrations and extensions

- REST API with personal tokens (per space, read-only or read and write): pages as Markdown, database queries,
  rows, files, search. See [docs/API.md](docs/API.md).
- Built-in MCP server: connect Claude, ChatGPT, Codex, VS Code, Cursor or another AI agent to search, read and write
  your pages and databases, change up to 100 rows in one step, bring CSV files in and out, tick off to-dos, read
  attached files, answer comments and set reminders for you. You choose the spaces it reaches, whether it may write and
  which groups of tools it gets; every change it makes is logged. Where the agent's app can show a question, Whispmind
  asks you before something that can't be undone. See [docs/MCP.md](docs/MCP.md).
- Plugins: editor blocks, database column types, API routes, scheduled tasks and formula functions, turned on and
  set up in the administration. Install one by sending its .zip in Administration › Plugins, with no restart, or copy
  its folder into the plugins folder and click "Look for new plugins" (the desktop app opens that folder from its
  Whispmind menu). See [docs/PLUGINS.md](docs/PLUGINS.md) to write your own. Whispmind ships with:
  - "Embeds" (`/embed`: YouTube, Vimeo, Spotify, Google Maps, Figma, link previews);
  - "Nextcloud": each person connects their account, then copies files into pages and "File" columns, or links to
    them ([docs/NEXTCLOUD.md](docs/NEXTCLOUD.md));
  - "Google Calendar": syncs a database with a Google calendar, both ways or only one, with the administrator's OAuth
    client or each person's own ([docs/GOOGLE_CALENDAR.md](docs/GOOGLE_CALENDAR.md));
  - "CalDAV calendar": syncs a database both ways with a calendar of any CalDAV server (Radicale, Nextcloud, Baïkal,
    iCloud, Fastmail…), on your network or not ([docs/CALDAV.md](docs/CALDAV.md));
  - "Ratings": a column of one to five stars;
  - "Test management (QA)": test cases, runs and results kept in ordinary databases, over several products at once
    ([docs/QA.md](docs/QA.md));
  - "Map": the rows of a database, or of one of its views, as pins on a map, places added by address or with a click,
    the nearest ones to you ([docs/MAP.md](docs/MAP.md));
  - "AI assistant" (off by default): summarise, translate, improve or continue a selection, or ask about it, chat about
    a page or about everything one can read, with your own key (Anthropic, OpenAI, Mistral) or a model on your network
    (Ollama). The chat has one way to ask: the assistant looks up what an answer needs by itself, in the pages and
    databases one can read (the answer cites the pages, rights checked) and in the help of the app, and shows what it
    looks up. An answer goes on when one leaves, and is there when one comes back. When an administrator allows it, the
    chat also sets reminders and makes the changes one asks for, which wait for Apply (several at one press, and said or
    typed for what only adds something) or are made at once with Undo, as each person chooses; notes go to the page that
    the earlier ones of the conversation went to; it looks things up on the web, once the person has said yes; and
    routines can give the AI a task. One can also talk with it, interrupt it by a tap or, with a speech service, by
    speaking, and dictate into the field of the chat. Two clips show it: [asking and deleting](README.md#ask-your-own-pages) and
    [talking](README.md#or-just-say-it). Under "About me" each person can write once what they like, for the assistant to go by. Nothing is sent
    without a click, except by routines that someone set up with the AI and by the search by meaning, which indexes the
    pages, once an administrator allows them. Administrators see how many tokens each person uses, and about what they
    cost ([docs/AI_ASSISTANT.md](docs/AI_ASSISTANT.md)).

### Import, export and backups

- Import from files: Markdown, HTML, Word (.docx), text or CSV files, or a zip of them (a folder of notes, an export
  from another tool). Folders become pages with subpages, CSV files databases, links and `[[wiki links]]` links
  between pages; the import can be undone as a whole. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#importing-from-files).
- Import from other tools through their API: pages, databases with their columns (status, IDs and phone numbers
  included), relations, rollups and formulas, files and links between pages, with a report of what was imported
  differently. Imported pages can then be moved to other spaces; importing again keeps updating them there.
  See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- Export a page or a space as Markdown (.zip: subpages, attached files, databases as CSV and JSON),
  export a database as CSV (or CSV for Excel) and JSON with computed formulas (in CSV, a text that looks like a
  formula gets a `'` before it, so that no spreadsheet runs it), import a CSV into a database
  (columns and choices created as needed), a lossless export of one database (schema, views, rows and relations by
  id) that imports again as a new database, with a dry run and a report, full backup downloadable by the admin, and automatic backups every
  day or week to a folder of the server or a WebDAV folder (Nextcloud), keeping the last copies.
  See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Phone and offline

- Works on phones and installs as an app (PWA, over HTTPS): sidebar as a drawer, editing toolbar above the keyboard,
  database rows as cards, and the choices, dates and files of a cell in a sheet from below. See
  [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#installing-the-app-on-a-phone-or-computer).
- An Android app with notifications and widgets for the home screen: appointments, to-dos and reminders of today and
  tomorrow, to-dos to tick off, a view of a database such as a shopping list, and buttons for a note, the search and the
  assistant. See [docs/DESKTOP.md](docs/DESKTOP.md#widgets-on-the-home-screen).
- On iPhone and iPad, Whispmind goes on the home screen with Safari, notifications included. There is also an app without
  them, an unsigned `.ipa` to sign with your own Apple account. See [docs/DESKTOP.md](docs/DESKTOP.md#iphone-and-ipad).
- Works offline: pages already opened stay readable and editable, and changes sync when the connection comes back
  (page content is merged with others' changes, database cells are sent in order).

### Desktop app

- For Windows, macOS and Linux: connect to one or more Whispmind servers, or keep a space on the computer with no
  server at all. Spaces of a server can be synced to the computer, to work on them without a connection; changes
  from both sides are merged. Plugins of the space on the computer are installed from a .zip or from the folder that
  Whispmind › Open plugins folder opens. The app sends nothing to anyone but the servers its user connects it to. See
  [docs/DESKTOP.md](docs/DESKTOP.md).

### Hosting

- Single Docker image (amd64 and arm64), data in `/data`.
- Attached files in the data folder, or in S3-compatible storage (AWS S3, MinIO, Garage, Backblaze B2, Cloudflare
  R2…) for larger instances. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#attached-files-in-s3-compatible-storage).
- Hardened by default: security headers and a content security policy, sign-in attempts limited, requests to
  addresses people type (webhooks, link previews) kept away from the server's own network, and a people directory
  limited to those one works with. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#securing-your-instance).
- "What's new" window after an update: the release notes of the versions each person hasn't seen yet.

## Documentation

| Guide | |
| --- | --- |
| [Deployment](docs/DEPLOYMENT.md) | Docker, variables, updates, HTTPS and security, S3 storage, passkeys, e-mail, imports, activity log |
| [Writing, finding and printing](docs/EDITOR.md) | Editor, daily notes, templates, themes, fonts, PDFs, history, graph, search, palette, guests, groups, public links, mini-sites |
| [Databases](docs/DATABASES.md) | Side panel, boards, templates for rows, covers, public forms, sub-items and dependencies |
| [Routines](docs/ROUTINES.md) | What Whispmind does by itself: reminders, steps, tasks for the AI, and their limits |
| [Buttons](docs/BUTTONS.md) | Buttons, their steps and values, and forms |
| [AI assistant](docs/AI_ASSISTANT.md) | Services, settings and privacy |
| [Desktop app](docs/DESKTOP.md) | Windows, macOS and Linux, offline spaces |
| [Single sign-on](docs/SSO.md) | OpenID Connect and SCIM |
| [API](docs/API.md) and [MCP](docs/MCP.md) | REST API with tokens, and AI agents |
| [Plugins](docs/PLUGINS.md) | Writing your own; [Nextcloud](docs/NEXTCLOUD.md), [Google Calendar](docs/GOOGLE_CALENDAR.md), [CalDAV](docs/CALDAV.md), [QA](docs/QA.md), [Map](docs/MAP.md) |
| [Translating](docs/TRANSLATING.md) | Adding or finishing a language |
| [Architecture](docs/ARCHITECTURE.md) | Finding your way in the code |

## Development

Everything builds and runs in Docker, so you only need Docker and git:

```bash
scripts/docker/check.sh                        # every check the CI runs: typecheck, lint, translations, build, tests
docker compose -f docker/compose.dev.yml up    # a development server with live reload, on http://localhost:5173
```

[CONTRIBUTING.md](CONTRIBUTING.md) explains the setup, database migrations and how pull requests are reviewed.
Interface texts live in `packages/shared/src/i18n/` (see [docs/TRANSLATING.md](docs/TRANSLATING.md)), and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) helps you find your way in the code.

## Project layout

```
apps/server      Fastify API + Drizzle + SQLite
apps/web         React + Vite + Tailwind interface
apps/desktop     Desktop app for Windows, macOS and Linux (Tauri), see docs/DESKTOP.md
packages/shared  Types, validation, formulas, views and translations shared by both
docker/          Production image (Dockerfile), CI and development images
docs/            Documentation (deployment, editor and search, architecture, API, SSO, plugins…)
docs/project/    Provenance, roadmap, supply chain and platforms
site/            The guides of docs/ as web pages, for reading them locally (site/build.mjs); not the project's website
```

## Contributing

Bug reports, ideas, translations, documentation and code are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md). For a security issue: [SECURITY.md](SECURITY.md).

## Credits

Whispmind builds on [Nootion](https://github.com/btronquo/Nootion), by btronquo and its contributors, and on
[a fork of it](https://github.com/borotj/Nootion) by borotj, both under the AGPL-3.0.
[docs/project/PROVENANCE.md](docs/project/PROVENANCE.md) records the imported code and how the two were combined.

## License

[AGPL-3.0](LICENSE)
