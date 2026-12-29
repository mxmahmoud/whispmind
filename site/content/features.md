# Features

Everything Whispmind does today, by theme. Each guide of the documentation goes into the details.

## Pages and editor

![A Whispmind page with its sidebar, a callout, a table of contents and formatted text](../../docs/screenshots/editor.png)

- **Block editor** with "/" commands: to-do lists, tables, callouts, toggles, columns, images and files, videos,
  links between pages with "@", people mentions and a table of contents.
- **Real-time collaboration**: several people edit the same page at once; comments on a passage or on the whole page,
  with replies, and @mentions that notify.
- **Synced blocks**: the same content in several pages, edited from any of them.
- **Equations** in LaTeX, in a line or as a block, and **Mermaid diagrams** drawn as you type.
- **Code blocks** coloured for about 35 languages, a **drawing block** with a full-screen whiteboard.
- **Page history** with authors and highlighted changes, any version or a single block restored, backlinks, a graph
  of the links between pages (and, if you wish, between database rows), filtered by space or tag, or around one page.
- **PDFs** shown in the page and read full screen, with highlights, comments on a passage and quotes in other pages.
  See [Reading and annotating PDFs](../../docs/EDITOR.md#reading-and-annotating-pdfs).
- **Daily notes**, a **template gallery** with ready-made templates, and **fonts** chosen for each page.
- **Tabs** to keep several pages open, **quick capture** (Ctrl+Alt+N) to drop a note in your inbox.
- **Lock** a page against accidental edits, **print** or save it as PDF.

See [Writing and finding](../../docs/EDITOR.md).

## Databases

![A database shown as a board grouped by status](../../docs/screenshots/database-board.png)

- **Typed columns**: text, number, currency, percent and progress bars, dates, select, status, checkbox, link, e-mail,
  phone, person, files, numbered IDs, created and edited times and authors.
- **Six views**, each with its own filters, sorts and groups: table, board, list, gallery, calendar and timeline.
- **Relations** both ways, **rollups** and **formulas**, with an editor that checks them as you type.
- **Sub-items and dependencies**, drawn as arrows on the timeline.
- Rows open in a **side panel** beside the page; board cards glide into place as you drag them.
- **Public forms**: each answer becomes a row, with questions that depend on earlier answers. See
  [Public forms](../../docs/DATABASES.md#public-forms).
- **Linked views** of a database in any page, **calculations** under columns, **templates** that can repeat.
- A **calendar block** gathering several databases, with a private iCal link for your phone.

See [Databases](../../docs/DATABASES.md).

## Home page, widgets and routines

![Clock, weather, donut and bar chart widgets](../../docs/screenshots/widgets.png)

- A personal **home page** with recent pages, to-dos, favorites, upcoming events and database views.
- **Widgets** in any page: charts, progress bars, countdown, Pomodoro timer, habit tracker, clock and weather.
- **Routines**: things Whispmind does by itself, at set times, before a date, when a row changes or when rain is
  forecast. A routine sends a message, runs steps, or gives the AI a task that reads only what you choose, and can ask
  you before it writes.
- **Buttons and forms** that add rows, fill in values, create pages from templates or call a webhook.
- **Dates in plain words** (`@tomorrow 9am`) with reminders, by notification and by e-mail.
- **Tasks**: every to-do of every page in one list, by page or by date.

See [Routines](../../docs/ROUTINES.md) and [Buttons](../../docs/BUTTONS.md).

## Search

- Full-text search in titles and content (Ctrl+K), accent-insensitive, limited to what each person can read.
- Search inside attached files: PDFs, images and scans (OCR), text files.
- Search inside database values, with filters and saved searches.
- A **command palette** in the same box: type ">" for actions only.

## Sharing and security

![The share window of a page, with a guest who can comment and the public link](../../docs/screenshots/share-guests.png)

- A private **personal space** for each user, and **shared spaces** with roles: owner, editor, commenter, viewer.
- **Groups** of people, **guests** from outside invited on one page, **public links** with an optional password and
  end date, and **mini-sites** made from a public page. Every access is checked on the server.
- **Two-factor authentication**, **passkeys**, **single sign-on** with Microsoft Entra ID, Google, Okta, Keycloak or
  any OpenID Connect provider, and **SCIM**.
- An **activity log** for administrators, with filters and a CSV export.
- Hardened by default: security headers, a content security policy, limited sign-in attempts.

See [Single sign-on](../../docs/SSO.md) and [Securing your instance](../../docs/DEPLOYMENT.md#securing-your-instance).

## Import, export and backups

- **Import from other tools** through their API, or from Markdown, HTML, Word, text and CSV files: pages,
  databases, relations, rollups, formulas, files and links between pages come along.
- **Export** a page or a space as Markdown, a database as CSV or JSON.
- **Automatic backups** every day or week, to a folder of the server or a WebDAV share such as Nextcloud.

## Phone, desktop and offline

- Works on phones and **installs as an app**, with a toolbar above the keyboard and database rows as cards.
- **Works offline**: pages already opened stay readable and editable, and changes sync when the connection comes back.
- **Desktop app** for Windows, macOS and Linux. See [Install the desktop app](install-desktop.md).
- **Android app** with notifications and widgets for the home screen: the `.apk` file in the
  [releases](https://github.com/mxmahmoud/whispmind/releases). See [Android](../../docs/DESKTOP.md#android).
- **iPhone and iPad**: on the home screen with Safari, notifications included. See
  [iPhone and iPad](../../docs/DESKTOP.md#iphone-and-ipad).

## Extend it

![The AI assistant's chat beside a page, answering a question about it](../../docs/screenshots/ai-assistant-chat.png)

- **Plugins**: editor blocks, column types, API routes, scheduled tasks and formula functions. Whispmind ships with
  Embeds, Nextcloud, Google Calendar, CalDAV calendars, Ratings, Test management, Map and an AI assistant. Others
  install from a .zip in Administration › Plugins, with no restart.
- **AI assistant** (off by default): summarise, translate, improve or ask about a selection, or ask about everything you
  can read with the pages cited, with your own key or a model on your network. It looks things up in your pages and,
  after your yes, on the web, where an administrator has set up a web search. Nothing is sent without a click, except
  by routines that someone set up with the AI and by the search by meaning, which indexes the pages, once an
  administrator allows them.
- **REST API** with personal tokens, and a built-in **MCP server** for AI agents.

See [Writing plugins](../../docs/PLUGINS.md), [CalDAV calendars](../../docs/CALDAV.md), [AI assistant](../../docs/AI_ASSISTANT.md), [REST API](../../docs/API.md)
and [MCP server](../../docs/MCP.md).

## For administrators

- One container, amd64 and arm64, data in one folder; attached files can go to **S3-compatible storage**.
- A **setup assistant** after the first launch, a **guided tour** for each new account.
- Your **own name and logo** for the instance.
- The interface in **English, German, French, Spanish, Italian, Turkish and Arabic**, chosen by each user, and
  **colour themes** each person makes and shares as files.
- A "What's new" window after each update.
