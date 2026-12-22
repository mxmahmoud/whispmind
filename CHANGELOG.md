# Changelog

Whispmind continues [Nootion](https://github.com/btronquo/Nootion). Its first release, 6.1.0, holds Nootion's releases
up to 6.1.0 and Whispmind's own changes; the sections before it are Nootion's releases, which is why they name Nootion.
They are kept as they were written, but for a few entries of 3.6.0 and earlier. A paragraph at the top of 6.1.0 and of
5.0.1 says what Whispmind holds of them and gives the names it uses instead. Issue numbers such as (#81) refer to
Nootion's issue tracker. [docs/project/PROVENANCE.md](docs/project/PROVENANCE.md) records where Whispmind's code comes
from.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Version numbers follow Nootion's, which use
[Semantic Versioning](https://semver.org/): a release carries the number of Nootion's latest release it holds; one with
only Whispmind's own changes, or holding a release of Nootion whose number Whispmind already used, takes the next free
patch number (see [CONTRIBUTING.md](CONTRIBUTING.md#releases)).

## [Unreleased]

### Added

- AI assistant: while the model thinks before its first word, the selection panel and the chat show "Thinking…" with
  the time waited (screen readers hear "Thinking…" once). What the model thinks is never shown or kept.
- CalDAV calendar: a calendar can be followed by its address (an .ics link, such as the secret address many calendars
  offer for sharing), read only, into a database's date column, with no CalDAV account. The address is read every 15
  minutes: new and changed events become rows, and an event removed from the calendar, or cancelled, sends its row to
  the trash. The address is kept encrypted and never shown again, and the first import of a big calendar runs in the
  background. The plugin goes to version 1.2.0 (docs/CALDAV.md).
- The Database rows block can show up to three extra columns (a due date or an owner, for example) after each row's
  title, read only; choose them in the block's settings. The dashboard widget tools and API take them as a
  `properties` list.
- Plugins can draw Markdown with `whispmind.ui.Markdown`: headings, nested lists and to-do lists, quotes, code with a
  copy button, tables, bold, italics, strikethrough and links. Raw HTML is shown as text, images become labelled links,
  only web, e-mail and page links are followed, and a link to another site shows its host and asks before it opens.
- Plugin panels (the round buttons at the bottom right) can be made wider or full size. Escape steps back one size,
  then closes the panel, and the size is remembered per panel on the device. A panel can also show a dot on its button,
  and can be set to appear on every screen of the app, databases included (docs/PLUGINS.md).
- Migration 0077 adds the database columns that custom reminders, notices from automations, automation conditions,
  time zones and pausing, and a start page of one's choice will use. Nothing changes for existing data.
- AI assistant: a thinking effort for each use ("Thinking effort: selection menu", "Thinking effort: chat"), from
  "Service default" (nothing sent, the service decides) through Off, Low, Medium and High to Maximum. Each service is
  told in its own terms: Claude's effort and adaptive thinking, the reasoning_effort of OpenAI's reasoning models,
  DeepSeek's thinking, a compatible server's reasoning_effort when "How a compatible server is told the effort" says
  so, and Ollama's think (a level for GPT-OSS models). A level a service lacks becomes the nearest one below. In a
  conversation, people may choose Fast, Thorough or Maximum, up to the "Highest effort a person may choose" (High by
  default). Guests always get the administrator's level. A heavier effort still counts as one request
  (docs/AI_ASSISTANT.md).
- AI assistant: "Requests per day for the whole server", a limit for everyone and every use together next to the one
  per person (0: no limit).
- Reminders no longer need a date in a page. A person can add one about any page they can read (viewer is enough), or,
  without a page, about a new note put in their inbox; guests choose a page shared with them. Each person can have 500
  such reminders not done yet. Any reminder, including one set on a date, can be put off until later, up to a year
  ahead: saving the page keeps it put off, and a new date in the page ends it (`POST`, `PATCH`,
  `DELETE /api/reminders`, `POST /api/reminders/:id/snooze`).
- The Notifications page has a "New reminder" button, and the reminders you added can be changed or deleted there. The
  text of a reminder that is already due can be changed without choosing a new time. Guests, who have no inbox, add
  theirs from a page or from the feed.
- "Later" on a due reminder: in an hour, tomorrow at 9:00, next week at 9:00, or any date up to a year ahead. A
  reminder put off shows again in an open app and as a notification when its new time comes.
- "Remind me about this page…" in a page's menu in the sidebar, and an optional reminder time in quick capture: the
  note goes to the inbox with a reminder about it.
- Notices from automations and buttons show in the Notifications page's feed with a bell, a title, a text and their
  page, and any entry of the feed can become a reminder with "Remind me later".
- When the server's clock is more than ten minutes behind the last reminder sent, reminders wait until it is right,
  for half an hour at most, and the server logs it. If the clock is still behind after half an hour, the time stored
  is taken to be the wrong one and set back, so the next start does not wait again. This can happen on a small board
  without a clock battery that starts with an old time.
- The notification feed can hold notices about a page or row, sent by automations, by buttons and by Whispmind itself,
  beside mentions and replies. A newer notice about the same thing replaces the older one and shows as unread again.
  Read notices are removed after 90 days, and at most 500 are kept per person.
- A new e-mail choice in My account, "Notifications from automations and buttons, and notices about your automations".
  It is on by default, also for existing accounts.
- Migration 0078 adds a store where plugins can keep small records per person, grouped by kind and parent. Deleting an
  account removes its records.
- Plugins can keep small records for each person in Whispmind's database with `whispmind.records` (a chat and its
  messages, for example), with no files or tables of their own. Each plugin sees only its own records. They are
  deleted with the person's account and kept when the plugin is turned off or uninstalled. A plugin may keep up to
  1 MB a record, and 20,000 records and 20 MB per person (docs/PLUGINS.md).
- Plugins can ask with `whispmind.pages.exists` whether a page is still there, in the trash or not, so what they keep
  about a page can wait while it is in the trash and be deleted once it is deleted for good.
- Buttons and automations can notify people: the people of a person column of the row, chosen people, or the
  automation's author. They are told under Notifications, on their devices and by e-mail, if they can see the page or
  row. Nobody is told about their own change or click. Each button or automation keeps one entry per page and person,
  which the next notice replaces and marks unread again (docs/BUTTONS.md).
- A new step for buttons and automations, "Add to a page", adds text (Markdown) at the end of a chosen page or of the
  current page or row, with the rights of the person the steps run as.
- A person gets at most 30 notices an hour from buttons and automations, and one step tells at most 20 people. Those
  held back are noted in the automation's run, which still counts as a success.
- Automations: a "date reached" trigger can go off minutes, hours, days or weeks before a date, up to a year, at a
  chosen time of day for dates without a time (09:00 by default). Days and weeks follow the calendar of the automation's
  time zone, so a change of summer time keeps the time of day (docs/BUTTONS.md).
- "Remind before…" in the menu of a date column. A short form (who is told, how long before, time of day, only if)
  sets up an ordinary automation that tells people before the date arrives, and the same form changes or removes your
  own reminder on that column. Guests can't set up reminders.
- Quarterly and Yearly in the repeat dialog of templates and in the schedule of automations. They are stored as
  monthly repeats every 3 or 12 months, so the API is unchanged; in a month too short for the day, the last day is
  used.
- Automations can hold up to five "only if" conditions that must all hold: filters over the row (with "me" meaning the
  person the automation runs as), and the weather forecast at a place for today or one of the next four days (rain,
  snow, storm, wet, dry, or a temperature above or below a value). Weather conditions need the weather turned on by an
  administrator.
- Automations that watch rows can be limited to changes made by people, forms, connected services (plugins), agents (API
  tokens and MCP) or schedules.
- Automations can run when a row is removed. Removing rows from a database (one or many at once) or moving a row to the
  trash as a page sets off "When a row is removed" automations on each row. They read the row as it was (their
  conditions, {{row.*}} variables and the people of its person columns) and can't change it. Their notices lead to the
  database, one entry per row. The request answers once their runs are done, or after 2 seconds.
- A calendar sync that moves a row to the trash, for example for an event cancelled in Google Calendar, counts as a
  connected service's removal. A "When a row is removed" automation can therefore tell the row's people about a
  cancelled appointment, and can be limited to removals by people, connected services or agents.
- An automation can have its own time zone for {{today}}, {{now}}, relative dates in its conditions and the days of its
  date triggers.
- Steps of automations can read {{row.<column id>}}, which keeps working after a column is renamed, and, with a weather
  condition, {{weather.date}}, {{weather.summary}}, {{weather.max}}, {{weather.min}} and {{weather.place}}.
- The automations window is laid out as "When", "Only if" and "Do". "When" sets how long before a date (on the day, 1
  day, 2 days, 1 week, or any number of minutes, hours, days or weeks) and the time of day, and for triggers that watch
  rows, the kinds of change that count; "Only if" holds up to five row or weather conditions, with a place search for
  the weather; a time zone choice starts new automations in the device's zone. The API takes the same fields
  (`trigger.offset`, `trigger.time`, `trigger.from`, `conditions`, `timeZone`; docs/API.md).
- "Run now" runs a scheduled automation once, for the person it runs as or an administrator
  (`POST /api/automations/:id/run`, 6 a minute; not with API tokens).
- The automations list shows who each automation runs as, the runs that are queued, running or waiting, why a run was
  skipped, and a mark on an automation paused after repeated errors, with "Turn on again". With no automation yet, it
  offers three examples to start from: a reminder a day before a date, a notice about new rows, and a weekly reminder.
- Automation runs go through a queue. Each run shows in the run log at once as queued, then as running while its steps
  run. Changes people make and "Run now" go before dates and schedules. Automations that call a webhook or check the
  weather run in a lane of their own, which holds at most 20 waiting runs; further runs are skipped as "busy", and dates
  wait for a later check.
- An automation that fails five times in a row is paused, and the person it runs as is told; the first failure after a
  good run tells them too. Skipped runs don't count as failures.
- A loop guard skips an automation that already ran six times on the same row in the past hour, also when many rows loop
  at once.
- The activity log records changes to a database's automations (created, changed with the names of the settings changed,
  turned on, turned off, deleted, and paused after five failures in a row) under a new "Automations" filter. Single runs
  stay in each automation's own run log.
- Choose a page or a database as your start page: "Use as my start page" in a page's menu in the sidebar opens it
  instead of your personal home, and "Back to my personal home" undoes it. If the page goes to the trash or you lose
  access to it, your personal home opens until it is back.
- AI assistant: it answers questions about Whispmind itself from a built-in help, in every language of the interface,
  and cites it as Help. The help is the same for everyone and holds nothing of anyone's pages; the setting "Help about
  the app" turns it off.
- AI assistant: conversations about a page or about everything can be kept on the server, through new plugin routes
  (`/api/plugins/assistant/chats`; `/chat` and `/ask` take a `chatId`), so that they can be picked up again on any
  device. Only their author sees them. A question and its answer are kept when the answer ends, also when it is stopped.
  A conversation about a page is hidden while its page can't be read and is deleted with the page. Administrators have
  the settings "Keep conversations" and "Delete conversations after (days)" (docs/AI_ASSISTANT.md).
- AI assistant chat: a History view lists your saved conversations (about this page or about everything first, then the
  others). Open one, rename it, delete it or delete them all. A conversation about another page opens that page with the
  chat still beside it, and opening the one still being written keeps the live answer and its Stop button. With "Keep
  conversations" off, the saved ones can still be read, renamed or deleted, but not continued. The plugin goes to
  version 1.8.1.
- AI assistant chat: answers are shown as formatted text (headings, lists, tables, code with a copy button, links that
  ask before leaving the app). The help sections used are named under the answer, and pages you can no longer read keep
  their number and title without a link.
- AI assistant chat: a menu in its header chooses the thinking effort (Standard, Fast, Thorough, Maximum, as far as the
  service offers them). The choice is kept with the conversation and the footer names it. Administrators are told once
  that the selection menu now uses the model's own effort.
- AI assistant chat: it opens on databases and on screens with no page, where it asks about everything. It can be made
  wider or fill the window, an answer goes on being written when the chat is closed, and a dot on the button says when
  one has come.
- Database columns can have a default value that new rows start with: a value for text, number, currency, percent,
  select, multi-select, status, checkbox, link, e-mail and phone columns, "Person who adds the row" for person columns,
  and today or some days later for date columns. Set it under "Default value" in the column's menu (docs/DATABASES.md).
- Rows added by public forms, buttons, automations, recurring templates, the API, MCP and plugins get the columns'
  default values too; a value given, or a cell of the row template, wins over the default. CSV and Notion imports and
  the desktop sync don't apply them.
- `POST /api/databases/:id/rows` takes an optional `today` (YYYY-MM-DD, the caller's own day), which default dates count
  from; the app, forms, buttons, automations and recurring templates send their own day.
- Templates, template files and copies of pages carry the automations of their databases. Automations from a template
  file, a server template, a copied page or an API token are added paused and run as the person who used the template or
  made the copy. A ready-made template used in the app keeps the on/off state it sets.
- The template gallery sends the browser's time zone for the automations a template brings. Their schedules start the
  day the template is used and keep their length. The gallery says how many automations were added paused, and shows how
  many automations a template comes with.
- `POST /api/gallery/use` takes `timeZone` and `automations: "paused"` and answers `automations: { added, paused }`.
  `POST /api/gallery/import` takes a `timeZone` form field and answers the same count.
- A "Planning hub" ready-made template, listed under Work and under Personal, in all five languages: tasks, payments,
  appointments, and ideas and events, with a dashboard and a "Getting started" page. Its reminders (the day before a
  deadline, before and on a payment's due day, an hour before an appointment), a notice when a task is given to
  someone, the payment date stamped when a payment is marked paid, the next payment of a monthly, quarterly or yearly
  payment, and a planned idea added to the appointments come on when it is used in the app; the weekly review is added
  paused. The sample rows name nobody, so using the template notifies no one (docs/EDITOR.md).
- The activity log records the automations a template or a copy adds, noting where they came from and the API token
  used, if any.
- The MCP tools `create_database_property` and `update_database_property` can set or remove a column's default value,
  and `use_template` reports how many automations it added and paused.
- "Use as my start page" (or "Back to my personal home") and "Remind me about this page…" are also in the page header's
  menu and in the command palette. Templates are no longer offered as a start page.
- Groundwork for assistant runs: database tables for runs, their steps and the changes they propose (migration 0079).
- Groundwork for assistant runs: a page reader on the server. It reads only public http(s) addresses on the default
  ports, never the local network (also after each of at most 3 redirections), within the allowed and refused domains;
  an IP address in those lists counts however it is typed. It reads 300 KB and 10 seconds at most, HTML and plain text
  only, in time in proportion to the page's size whatever its markup, and returns at most 8,000 characters of the
  visible text, without scripts, hidden parts, images, addresses or invisible characters. The server reads 2 pages at a
  time.
- Groundwork for assistant runs: one core fence for the text of pages, web results and rows given to a model (the
  assistant plugin uses it too, with a tag drawn at random for each request that a text can't close), and a cleaner for
  text a model writes. The cleaner removes images and keeps their text, keeps a link only when it leads to an address
  the run gathered or to a page it retrieved, accepts in a url cell only a gathered address, and removes HTML that could
  load or open something, read as a browser reads it. In document blocks, plugin blocks (such as embeds) become their
  text, and any other block attribute that holds an address is removed.
- Groundwork for assistant runs: an engine that works through a run's steps in the background. A run goes on with its
  next step after a restart, fails after three interruptions, and never hands its result over twice. It keeps to its
  model calls, its working time and the text a call may send, and starts keep to the limits per person, conversation and
  automation, also after runs are deleted. When the service is busy, a step is tried again twice; when it refuses one of
  several calls made at once, the others are stopped. While the assistant plugin restarts, runs wait for it for up to
  ten minutes. A run ends when its owner's account is disabled or may no longer have runs. Each automation keeps its
  last 20 finished runs.
- Groundwork for assistant runs: server settings, with every switch off by default: runs from the chat, AI automations,
  runs for guests and reading the web, with allowed and refused domains (an entry that isn't a domain is refused). They
  also set the runs a day per person and per automation author (10 each), the model calls (12) and minutes of work (20)
  of a run, the runs (1) and calls (2) at work at once, and the days what a run read is kept (7). Turning runs off
  stops those under way at once. Settings that can't be read keep every AI switch off (docs/AI_ASSISTANT.md).
- Groundwork for assistant runs: the live events channel tells only a run's owner that it moved on, at most once a
  second for each run, and the web app then reloads it.
- Groundwork for assistant runs: the assistant plugin gives runs its model, its search in the pages a person may read
  (all of them, or one page and what is under it at that moment) and the built-in help. Each model call counts as one
  request of the person's day and of the server's, at most 30 a minute per person, and is given back when the service
  refuses it. With Ollama or a server of your own, a call may wait at least two minutes for its answer to begin.
- Groundwork for assistant runs: a run plans what to find out, searches the pages, the help and, if allowed, the web,
  writes a text with numbered sources, reviews and corrects it, and checks its links and references. An automation's
  instructions can be worked out the same way into a text, typed values or rows for the columns of a database. The
  result says what its reader should know, for example that it was not reviewed, that nothing was found, that a long
  page was only read in part, or that a source holds instructions meant for an AI. A run always works with its owner's
  own rights.
- Groundwork for assistant runs: a run can suggest changes (a new page, text added to a page, new or changed rows, a
  ready-made template), only where the person may make them. Nothing is changed by the run itself.
- Groundwork for assistant runs: routes under `/api/ai` with which a person sees what they may start and how much they
  have left, previews a run before it starts, and reads, stops and deletes their own runs. Administrators can list
  everyone's runs under `/api/admin/ai`, without any of their text, and stop them. While AI runs are turned
  off they answer 404, except for reading and deleting one's own runs, and API tokens can't use them
  (docs/AI_ASSISTANT.md).
- Groundwork for assistant runs: the owner of a run from the chat gets a notification on their devices when it is over,
  only while no Whispmind tab of theirs is open. It doesn't show the question or the answer, and no e-mail is sent.
- Activity log: a new "AI runs" filter shows when a run started and ended, whose it is, whether it came from the chat or
  from an automation, how it ended, its model calls and the time it worked, and which administrator stopped it. What was
  asked or answered is never logged.
- AI assistant: administrators can set a thinking effort for AI runs ("Thinking effort: AI runs"), apart from the
  selection menu's and the chat's. The plugin goes to version 1.9.0 (docs/AI_ASSISTANT.md).
- Plugins can provide the AI service that runs use (`whispmind.ai.provide`), start, follow, stop and delete the runs of
  a person's conversations (`whispmind.ai.runs`), and keep untrusted text apart from a request (`whispmind.ai.fence`). A
  request made with an API token can't start runs (docs/PLUGINS.md).
- Plugins can ask for a page and everything under it as they are at that moment, with `whispmind.pages.within`, and end
  a request of `whispmind.net.request` while it is under way, with its `signal` option (docs/PLUGINS.md).
- AI assistant: a web search service for AI runs, set in Administration › Plugins › AI assistant (plugin version
  1.10.0): a SearXNG-compatible server at your address, or Brave Search with your own key. None is set by default, and
  runs only use it once administrators allow the web for them; guests never do. The service gets a few search words, and
  the server then reads the pages found itself. A server on the local network has to be allowed by its own setting
  (docs/AI_ASSISTANT.md).
- AI assistant: `GET /api/plugins/assistant/info` tells administrators whether the web search service can be used, and
  why it can't or why the last search failed.
- AI assistant: the changes a run suggests can be looked at, applied or dismissed by the person who asked. The preview
  shows what would be written beside what is there now, and marks what replaces or empties a cell. A suggestion can
  create a page, add to a page, add up to 20 rows, change a row, or start from a ready-made template with its
  automations paused; it never shares, deletes or administers anything. Nothing is written before its owner applies it,
  with the rights they have at that moment, and each suggestion is decided once.
- Suggested changes that a person applies carry the AI assistant's name in My account's activity and in the page
  history, and the administrators' activity log records them with what they did (a new page, rows added…). Automations
  count them as changes made by an agent.
- Plugins that start AI runs get the app's interface for them (`whispmind.ui.ai`): the consent asked before a run,
  with its steps and cost; a timeline of its steps with Stop and Try again; the answer with its sources and notices; and
  suggested changes to preview, apply or dismiss. A change that would empty or replace a value is shown before it can be
  applied (docs/PLUGINS.md).
- Automations can start with an AI step: it follows the instructions of the person who set it up, reading what they
  choose (the row, an address in the row, a view, their pages, the web), and gives the steps after it a text or named
  values as variables. It is off until an administrator allows AI runs and AI in automations. Members set it up in the
  app; guests and API tokens can't (docs/BUTTONS.md).
- An AI step can add rows to a database, up to 10 at a time: values are fitted to the columns, the author can set
  columns themselves, and an item whose link or title is already there is left out.
- The API can run an automation's failed or skipped run again on the same row (`POST /api/automations/:id/run` with
  `runId`), for the person the automation runs as or an administrator.
- AI assistant chat: a longer question can be worked out in steps, about a page or about everything you can read, where
  an administrator allows AI runs and conversations are kept. You choose "Work in steps" and Standard or Thorough, see
  what may be read before it starts, and can close the app while it works: a dot on the round button tells you about the
  answer. The plugin goes to version 1.11.0 (docs/AI_ASSISTANT.md).
- AI assistant chat: "Work this out in steps" under a direct answer asks the same question again as work in steps, and a
  request that looks like a bigger task gets a hint.
- Administration has an "AI" section for AI runs: the switches (runs, AI steps in automations, guests, web), the allowed
  and refused web domains, the limits of runs, the state of the web search service, and everyone's runs without their
  text, which administrators can stop (docs/AI_ASSISTANT.md).
- My account has an "AI activity" list of one's own AI runs: stop those under way, and delete one or all of them with
  their answers and suggested changes. Each run is named by the start of its question or by its automation, with a link
  to the page or database it came from while you can open it (docs/AI_ASSISTANT.md).
- In a database's automations, members can set up the "Ask the AI" step (instructions, what it may read, its depth, and a
  text, named values or new rows as the result), where an administrator allows AI in automations (docs/BUTTONS.md).
- The list of automations can run a failed or skipped run again, and shows the last AI run to the person it works for.
- The Planning hub template has two automations that ask the AI, switched off: a Monday summary of the open tasks due
  soon, and a weekly web search for events nearby, added as new ideas marked as suggested (docs/EDITOR.md).
- MCP: `create_database_automation` and `update_database_automation` take `conditions` and `timeZone`. An update that
  leaves them out keeps those saved, and an empty list removes the conditions.
- AI assistant: questions about what is in databases ("Which payments are still open, and what do they add up to?") are
  answered from their rows, with counts and sums that Whispmind works out over all rows, and the database is named as
  the source. Rows are read with your rights at that moment (docs/AI_ASSISTANT.md).
- Work in steps has a step that reads the rows of up to three databases that fit the request. A question may take one
  model call more for it: 3 to 6 at Standard, 3 to 12 at Thorough. About one row, a run is given all the values of that
  row as they are now, and nothing of the other rows of its database.
- Plugins can list the databases a person may read and get their rows as text for a model (`content.databases`,
  `content.databasesOn`, `content.rows`; docs/PLUGINS.md).
- Plugins can give a number setting a smallest and a largest value (`min` and `max` in the manifest). The form and the
  server refuse other numbers and name the bounds (docs/PLUGINS.md).
- Plugins can copy text with `whispmind.ui.copyText`, also at a plain http address, and get the `details` of the
  server's errors in their browser code (docs/PLUGINS.md).
- API: the answer to adding, changing or copying a row says `automationsRan` when steps of automations ran for the
  change, as other rows may then have changed too (docs/API.md).
- Suggested changes name where they go: the page, the row with its database, the database or the space, in the list and
  in the preview.
- Suggested changes say what was left out of them: whole changes, rows past the 20th, and values that don't fit their
  column.

### Changed

- Plugin panels now live in the app shell instead of in each page, so there is one set of round buttons for the whole
  app. They stay usable while a row is open in a side peek, and using them no longer closes the peek; a panel opened
  beside a page stays open when a row is opened over that page. Other panels behave as before: beside pages with text,
  closing when another page is opened unless the plugin keeps them open.
- Pointing a Database rows block at another database clears its extra columns, which belong to the previous database.
- CalDAV calendar: the setting "Allow servers on the local network" also decides whether people may follow calendar
  addresses on the local network or over plain `http://`, even when the administrator fixed a CalDAV server.
- AI assistant: Claude is no longer asked for a low effort on every request. "Service default" leaves the effort to
  the model, which can be slower and cost more. To keep the speed of earlier versions for the selection menu, choose
  Low under "Thinking effort: selection menu".
- AI assistant: at a higher effort an answer may take longer: 1.5 times the longest time at Medium, twice at High, 4
  times at Maximum, an hour at most. A service that stays silent while its model thinks is waited for longer (5
  minutes at High, 10 at Maximum). At Maximum, Claude models that can write 128,000 tokens are allowed to.
- AI assistant: a service's rate limit and a spent quota or credit now get different messages, and the refusal says
  how long to wait when the service gives that. A rate limit that only links to the service's billing page, or that
  gives a time to wait, is told as a rate limit. A service or model that refuses the effort is asked once more without
  it, and from then on until the settings change.
- Reminders that came due more than a day earlier while the server was stopped are no longer dropped without a word.
  Each person gets one notification that names them (and one e-mail, if they receive reminders by e-mail), and they
  stay listed as due. A reminder whose time was moved to more than a day ago is only listed.
- When a device does not take a notification (for example, its push service is briefly unreachable), it is tried again
  three times within ten minutes, that device alone. The e-mail is still sent once.
- Automations on a schedule refuse, when saved, the steps that need the current row: changing the row, adding to the
  row's page, and notifying the people of one of its columns.
- An automation watching a select or status option matches the option by its id, so renaming the option keeps it
  working.
- A run skipped because its conditions did not hold, or because no forecast was available, is logged as skipped with its
  reason and does not count as a failure. A row change whose conditions do not hold leaves no line in the log.
- Changing an automation through the API keeps the conditions and the time zone the request leaves out.
- Saving someone else's automation in the automations window asks first, because it then runs as the person saving. A
  trigger on an option is saved by the option's id.
- After a restart, automation runs that were still queued run after all. Runs the stop cut off are logged as failed,
  with an explanation in the language of the automation's author, and are not run again.
- Saving an automation turned on clears its "paused after repeated errors" mark, as turning it on does.
- Automation run logs keep runs for 400 days at most. The minute check reads a date automation's rows again only when
  they or it changed, when a time it waits for comes, or every 15 minutes.
- A column that must stay unique can't have a default value, and `PUT /api/databases/:id/unique-constraints` refuses a
  column that has one (400 `default_unique`).
- AI assistant chat: a full conversation, one still being written in another window, saved conversations that take up
  all the room, and the limit of 500 conversations each say so and offer the way on, and a question the server refused
  is put back in the text box.
- AI assistant: the answers of the selection panel use the same formatted text as the chat.
- `GET /api/home` also returns `personalPageId` and `custom`, and `PUT /api/home` sets or clears the start page (native
  session).
- Automations: a trigger on a removed row offers only the changes made by people, connected services, and apps and
  agents under "Changes made by"; forms and schedules never remove rows.
- "Add a weather condition" shows in the automations window only while an administrator has the weather turned on.
  Weather conditions already saved stay visible and can be changed. Signed-in people learn only whether the weather is
  on (`GET /api/buttons/webhook-policy` also answers `weather`).
- AI assistant: when the service takes more than a minute to begin its answer, the error's `details.kind` is now
  `timeout` instead of `down`. The message is the same.
- Changing an automation's trigger, steps or author, or turning it off, stops the AI work it is waiting for; that run is
  logged as skipped.
- Deleting a conversation of the AI assistant, or all of them, also deletes the work in steps in them, with its answers
  and suggested changes.
- AI assistant: the built-in help covers work in steps, web search, suggested changes and the AI step of automations, and
  administrators see in the chat why the web search doesn't work.
- The guided tour, the README and the website say what is sent to the AI service without a click once an administrator
  allows it: by automations with an AI step, and by the search by meaning. The plugin's description names the
  automations.
- MCP: the descriptions of the automation tools name the trigger for removed rows, the time before a date, and whose
  changes a trigger may count.
- AI assistant: the built-in help also covers weekdays and schedules, weather conditions, your own reminders, start
  pages, the planning hub and calendars followed by their address, and says how to create a page. It finds the right
  sections for more ways of asking in all five languages, and one for each part of a question.
- AI assistant: only sections of the help that are clearly about the question are named under an answer, with a title
  in your language.
- AI assistant: answers are asked to write dates the way their language does.
- Work in steps: the review of a short answer uses one thinking effort less than the answer, but not less than the
  lowest one administrators chose.
- AI assistant: the number settings refuse impossible values, such as a negative number of requests or more than 3,600
  seconds. The plugin goes to version 1.12.0.
- AI assistant chat: the dot for a new answer stays until its conversation is on screen. Opened on another one, the
  chat names that conversation and offers to open it, and the history marks it.
- While AI runs are turned off, you can still read and delete your own earlier runs, also in old conversations. Their
  suggested changes can be read, but not applied.
- An automation's AI step that adds rows from the web adds nothing when it could read no web page. The run is logged as
  skipped, with the reason, instead of adding ideas from the model's memory or from the few words a search says of a
  page (docs/BUTTONS.md).
- AI steps are given the currency of amounts, for currency columns, formulas shown as a currency and rollups of them.
- Automations: the trigger on a Person column offers the people to choose from, and the list of automations shows their
  names instead of ids.
- The editor of an automation offers the variables of the forecast once a weather condition is set.
- The steps of automations and buttons show select and status options by name, and the planning hub's automations refer
  to columns by name.
- The activity log says which database an automation belongs to, when the reader can open it, and marks automations
  without a name.
- Imported HTML is read with the exact names of styles: text that Word marks as bold only for scripts written from
  right to left is no longer bold.
- While a run works, the round button of the AI assistant says "at work"; "something new" is only said for an answer not
  looked at yet.
- AI assistant chat: the thinking effort of a conversation and the depth of work in steps have visible names.
- While AI runs are turned off, their routes answer 404 with the code `ai_runs_off` and a text that says so, instead of
  `not_found`.
- The preview of a suggested change keeps its buttons in sight, counts the rows to add, and fits on a phone.
- A suggestion that was applied only in part can still be looked at, with the rows already added marked.
- Pages, rows and databases inside a template are no longer suggested as places for changes, unless the page being read
  is in that template.
- The refusal of a value that must be unique names the columns and the row in the reader's language. The ids are in
  `details` of the API's answer, and the MCP tools add them to their message (docs/API.md).
- Choosing another trigger for an automation keeps its steps, including the instructions of an AI step. Saving says
  which step doesn't fit the new trigger (docs/BUTTONS.md).
- An automation whose AI step can't run because an administrator turned AI steps off says so, and the list of
  automations says it beforehand.
- Named values of an AI step added to a page as `{{ai.text}}` are a list, with yes and no in the author's language.
- An AI step that is to add rows from the web stops before writing any when no web page could be read, and its card no
  longer shows rows that were not added.
- The list of automations gives the time the last run took in seconds or minutes from one second on.
- The lists of websites for AI runs take one entry per line (or separated by commas) and refuse text that is no domain
  or address, such as a single word.
- A step that uses a variable its AI step doesn't give can't be saved; the message names the step and the variable.
- The variables of an AI step come first in the list of variables.
- AI assistant: questions about Whispmind with several parts ("on weekdays or in bad weather, and can it search the
  web?") get the section of the help that fits each part best.
- AI assistant: a database named in another of the app's languages is found too: "Which tasks are overdue?" finds
  "Aufgaben". This works for common names such as tasks, payments, appointments, contacts, projects, notes, ideas and
  shopping (docs/AI_ASSISTANT.md).
- Closing the editor of an automation or a button (Escape, Cancel or a click beside it) asks first when there are
  unsaved changes (docs/BUTTONS.md).

### Fixed

- AI assistant: a reverse proxy no longer cuts an answer whose model thinks for a long time before writing. Until the
  first word, the server sends a short mark every 10 seconds. It recognises Anthropic's thinking, the
  `reasoning_content` of DeepSeek and other compatible servers, and Ollama's thinking; a service that sends nothing
  while it thinks gets the marks too.
- AI assistant: answers of Mistral's reasoning models, which arrive in pieces, are read correctly instead of being
  lost.
- A page with a custom icon no longer shows the icon's id in the title of its reminder notifications.
- Dates and schedules of automations no longer go off early or twice when the server's clock is behind; they wait until
  it is right, for 30 minutes at most, and the server logs it.
- Renaming a column now updates the steps of the database's automations and button columns: `prop()` in their
  `{{= formula}}` parts and `{{row.<column name>}}` variables follow the new name, also when the rename comes through
  the desktop sync. A Planning hub's next payment keeps being made after its Due column is renamed (docs/BUTTONS.md).
- Merging select options moves a default value that named a merged option to the target option, and converting a
  column carries its default value along, or drops one that no longer fits.
- Importing a database export reads column settings as the app saves them: unknown settings are left out, unreadable
  ones block the import, and a default value the column doesn't take, or one on a unique column, is dropped.
- Automation summaries and the choice of a target value show an option's name; an option deleted since is described
  as such instead of showing its internal id.
- An image import keeps to its time limit when the server's clock is corrected while it runs.
- The list of changes made with API tokens and by the assistant keeps their order when the server's clock is corrected.
- An automation that is turned off, changed or deleted while its AI step gathers what to read no longer asks the AI, and
  an AI run whose automation is gone makes no further requests.
- Changes to a plugin at the same moment no longer leave an older copy of it running with the previous settings, and a
  plugin that is turned off, replaced or removed while it is still stopping stays stopped.
- A file named only in a private conversation with the assistant, or in an AI run, can be deleted. Before, it was refused
  as still in use.
- AI assistant: a database is no longer treated as empty, and numbers of unrelated pages are no longer added up in its
  place.
- Work in steps: a run that suggests changes no longer says that nothing was done or that it can't change anything.
- Work in steps: tasks and requests to people in notes are no longer reported as instructions hidden in a source.
- In rows added by an automation's AI step, the review no longer objects to links given as source numbers, and the
  pages those rows link to are marked as used.
- The round button of the AI assistant no longer covers Send in the comments panel, and comments opened beside the chat
  come in front of it.
- AI assistant chat: the keyboard stays in the chat after History, Stop, Send, a suggestion or a deleted conversation,
  so Escape still closes it.
- AI assistant chat: Copy under an answer works on servers opened at a plain http address, and says when the browser
  refuses.
- AI assistant chat: tables in answers keep their words whole and scroll sideways when they are too wide.
- AI assistant chat: a full conversation says so once, and starting a new one keeps the question that was typed.
- AI assistant chat: when the AI service or the server says how long to wait, the chat shows the time.
- AI assistant chat: small grey text is readable in the dark look, and the bar at the top stays on one row when the
  thinking effort is shown.
- A number among a plugin's settings can be emptied to type another one, and long addresses in the help of a setting
  are no longer cut on phones.
- CalDAV calendar: the tabs of the set-up keep the keyboard focus, and its text fields line up with the lists beside
  them. The plugin goes to version 1.2.1.
- A dialog taller than the window scrolls. On small screens, the last buttons of the list of automations and of "Remind
  before…" could not be reached.
- Dialogs keep the keyboard: the focus goes into a dialog as it opens, Tab stays in it, Escape closes the one on top,
  and closing it gives the focus back to where it was.
- A dialog opened from a column's menu covers the whole window; a strip of it stayed uncovered.
- After a template with automations is used, the notice about them has the focus. Keys typed there went into the new
  page's title.
- A small menu that grows after it opened, such as Later with its date field, no longer runs out of the window.
- The menu Later of a reminder and of a notification works by keyboard: arrow keys, Home, End, Tab and Escape.
- Editing a postponed reminder shows the time it was postponed to.
- Enter in quick capture no longer drops a reminder date that is filled in by half; the browser points at the field, as
  with the Add button.
- In quick capture and in the reminder dialog, the message about an earlier try goes away with the next change.
- On phones, a reminder's buttons are under its text, its time is always readable, and long headings and addresses no
  longer run out of the page.
- When marking a reminder as done or changing an e-mail setting fails, the app says so and shows what is still the
  case.
- In the repeat dialog, typing a number of months such as 36 no longer turns the choice into Quarterly on the way, and
  a number field can be emptied while typing.
- Home opens at once after the page chosen as start page was moved to the trash or is no longer shared.
- The app no longer asks the server for a guest's start page, which guests don't have.
- A checkbox of a public database form that the visitor did not tick is never stored as ticked, even when its column's
  default value or the row template says so.
- An automation that waits for a person in a Person column goes off when that person is added to the cell, also next to
  others, and when the person was saved by name.
- Rows that an automation adds or changes right after an edit show in the table at once, without reloading the page.
- Saving an automation says what is missing: a step, the database, the webhook address or whom to notify.
- Notices about a row or page without a title call it "Untitled", in the language of the person told.
- Filter rules and the conditions of automations wrap in narrow windows, so dates and values stay readable.
- Long automation names show in full in the list, and German group headings keep the capital letter of the column's
  name.
- Texts about reminders, notifications, automation steps and the weather fit what the app does now.
- Planning hub: a repeating payment set back to Open and marked Paid again no longer creates a second next payment. The
  new date "Next one added on" on the payment records it (docs/EDITOR.md).
- Upcoming events keeps names readable in a narrow column, and no longer lists rows whose status is in the Done group,
  such as paid payments and finished tasks.
- The settings of a Database rows block stay beside the block after you choose its database, instead of jumping to the
  corner of the window.
- Planning hub: key figures and lists are no longer cut or wrapped, and Getting started says where to type the calendar
  commands.
- HTML files with elements nested thousands of levels deep can be imported. Elements deeper than 100 levels are read
  without the ones around them.
- When an administrator turns AI runs off, the AI assistant's chat says so: on the consent that is open, on a run that
  was stopped by it, and when a run is started.
- AI assistant chat: stopping a run keeps the keyboard focus on its card, so that Escape still reaches the chat.
- AI assistant chat: the text box goes back to one line once a run has started.
- AI assistant chat: the buttons of the consent for work in steps stay in view while the card fills in, and sending the
  same question again keeps the card with what was chosen on it.
- AI assistant chat: a second run in a conversation that has one at work is refused before the consent, and the question
  stays in the text box.
- A run that waits for the AI service says in the chat that it goes on by itself, instead of asking to try again.
- A chat in full size goes back to its size before when another page is opened from it, instead of hiding that page.
- On a phone, the steps opened while a run works are closed again once it is over, and step numbers of two digits are no
  longer cut.
- The card of a run takes the whole width of the chat, and the number and site of a source stay beside a long title.
- An applied change shows at once in the person's open tabs, also in a row open as a page.
- The written answer of a run from the chat is kept when the review, the corrections or the suggested changes after it
  fail, when the run's time ends, and when the AI service goes away and doesn't come back (docs/AI_ASSISTANT.md).
- Pressing Apply twice, or deciding on a suggestion in two tabs, no longer shows an error, and a suggestion that changed
  since it was shown gives one message instead of two.
- A suggestion whose page, row or database is gone says so, still shows what it would have written, and no longer offers
  to apply it.
- Red buttons, error texts and small grey text of suggested changes have enough contrast in the dark look.
- Notices from automations show what an AI step wrote as plain text instead of raw Markdown.
- Too many requests in a short time are refused in the person's language instead of in English.
- Administration describes problems of the web search service in the reader's language, and names the service when it
  has no address.
- Variables in the editor of buttons and automations can be inserted with the keyboard.
- The keyboard focus is kept after adding or removing a step or a value of an AI step, and after stopping or deleting AI
  runs. The Stop button in Administration names the person whose run it stops.
- The most rows an AI step may add can be typed over.
- My account › AI activity says that its count of runs is of those started from the chat.
- Small grey text and links in AI activity, AI administration and the AI step editor have more contrast in the dark
  look.
- AI assistant: asked about a column that nobody filled in, the assistant is told that the column exists and is empty,
  so that it no longer answers that there is no such column.
- In My account and Administration, an AI run that waits says that it goes on by itself, and a cancelled one says why
  when that is known.
- AI assistant chat: administrators read what is wrong with the web search service in their language instead of in
  English. The plugin goes to version 1.12.2.
- Administration no longer asks for the list of AI runs after AI runs are turned off.

### Security

- Steps that notify people can't be set up with an API token or by a guest, in automations or in button columns. They
  never run from a public form, a guest's click on such a button tells nobody, and people who can't edit a database see
  only that such a step exists, not whom it tells or what.
- The origin of a row change (a person, a form, a plugin, an agent or a schedule) is taken from an internal header only
  when the request carries the server's own secret. Changes made with API tokens always count as an agent's.
- Template files never carry webhooks, links to open, people chosen by name or weather places. A file whose automations
  name a page, column, database or person outside the file is refused. Someone who copies a page or exports it as a
  template file but can't edit its database gets its automations cleaned the same way, and without notify steps, which
  the automations list hides from them.
- Turning an automation on is now checked like saving it: one whose steps notify people is turned on by a member in
  the app, never by a guest or with an API token, and with a token only when its steps stay within the token's spaces.
- Templates, copies and database imports made by a guest or with an API token bring button columns without their steps
  that notify people.
- A desktop sync push no longer adds or changes, on the server, button steps that notify people. A notify step changed
  on the computer keeps the server's version, in its place, instead of being removed.
- A desktop sync push can no longer move a column or a view of a database in another space into the pushed space; such a
  change is ignored.
- What an AI run reads can't choose what it searches for or which pages its suggested changes are about. Images, and
  links to addresses the run didn't gather, are removed from what it writes.
- The key of the web search is stored encrypted, deleted when its service or address changes, sent to that service only
  and taken out of error messages. Redirections of a search service aren't followed.
- Suggested changes are limited to a closed list of five tools whatever is stored. Their arguments and texts are checked
  again when they are applied, and neither API tokens, plugins nor the AI run itself can apply one.
- What a row, a form answer, a page or a web page says reaches an AI step as data only: its instructions accept no
  variables but the date and time, no address is read from a column that a public form fills in, and what the AI wrote
  can't add images, link to addresses the run didn't gather, or choose the server a webhook calls.
- The rows, page text and address given to an automation's AI run are cleared after the days set for what AI runs read
  (`aiRunKeepDays`), as the texts its steps read are.
- An automation with an AI step that comes from a template is always added paused, also from a ready-made template used in
  the app.
- Text in Markdown (an import, a public form's answer, a model's answer) can no longer crash or hold up the server with
  very deep nesting, long runs of spaces, line separator characters, or very wide tables and marked text. Quotes, lists
  and toggles are read up to 20 levels deep, and bold, italics and other marks up to 10; what is deeper stays as text.
- When a value written by an AI step doesn't fit a column, the automation's run log names the column only. It used to
  show the value to everyone who can open the database.
- Deleting an account stops its AI runs at once, including a request to the AI service that is under way.
- Addresses of a local NAT64 network (`64:ff9b:1::/48`) count as local ones: link previews, image imports and webhooks
  can't reach them unless the local network is allowed.
- Importing an HTML file takes time in proportion to its size. A file with thousands of tags or comments never closed,
  or a style repeated thousands of times, could hold up the whole server.
- A small HTML file with tables of very uneven rows can no longer use up the server's memory when it is imported. Once
  its tables would need more than 50,000 empty cells in all, those that would pass the limit become paragraphs.

## [6.1.0] - 2026-12-19

Whispmind 6.1.0 is the first release of Whispmind, which continues Nootion under a new name, joined with the work of the
borotj fork. It holds Nootion's releases up to 6.1.0 together with changes of its own, which come first below. Nootion's
notes for its 6.1.0 follow under a heading of their own, and the notes of 6.0.1 and earlier releases are Nootion's, kept
as Nootion wrote them but for a few entries of 3.6.0 and earlier: where they name Nootion, read Whispmind (the demo page
is "Discover Whispmind"). An entry of Whispmind's that names a release, such as "(6.0.0)", changes what that release
brought. The Android app of 6.0.0 is published with a release once the project's signing key is set up. Deleting
attached files (6.1.0) differs: guests can't delete files, API tokens keep
`DELETE /api/pages/:id/attachments/:attachmentId` and the MCP tool `delete_attachment` instead of **Delete file**, and
administrators can turn off the deletion of unused files. Issue numbers such as (#112) are those of Nootion's issue
tracker.

### Added

- Android app: the desktop app is also built for Android, one `.apk` for x86_64 and arm64 phones and tablets that
  connects to Whispmind servers, with no local space and no menu bar. Releases include it, signed, once the project's
  signing key is set up (docs/DESKTOP.md). The server picker no longer offers a local space where the app has none, and
  its footer shows "Whispmind" and the version on every system.
- My account › About links to the source code of the server ("Source code"), as the AGPL-3.0 asks. Whoever runs a
  modified version points it at theirs (docs/DEPLOYMENT.md).
- Row icons through the API and MCP: the bulk row tools (`add_database_rows`, `update_database_rows`) take an
  optional `icon` per item (an emoji, or an icon uploaded in the app as `icon:<id>`; `null` for none or to clear it),
  and so does the row create and update API, so a catalogue needs no `update_page` call per row. `query_database`
  rows and `read_page` of a database row return the row's `icon` when it has one, in the form they take.
- `UPLOAD_URLS_MAX` and `UPLOAD_RATE_LIMIT` set how many single-use upload addresses a person can hold (default 20)
  and how many uploads a minute they accept (default 30). A wrong value stops the server at start.
- Image imports from addresses, off until an administrator turns them on in Administration › Security: the MCP tool
  `import_images_from_urls` and `POST /api/databases/:id/image-imports` download up to 100 images from public
  addresses (ports 80 and 443 only, with the protections of a cover copied from a link) and attach them to existing
  rows, optionally in a file column, with a report per image and a key that makes a repeat return the same file
  without downloading it again. Administrators can limit the hosts images may come from. Each image is checked against
  the person's rights on its row before the download and again before it is saved; guests can't use it, and the server
  runs at most 4 such downloads at a time.
- Administrators can turn webhooks off in Administration › Security ("Let buttons and automations call webhooks", on by
  default). Off, the server calls no address: a button, automation or public form that reaches a webhook step stops
  there with an error saying webhooks are off, which an automation's runs record, and the button editor says so.
- Moving blocks to another page (6.0.0): they go before that page's empty last line, and the API takes
  `"beforeBlankLine": true` on `POST /api/pages/:id/content` to add there too. See docs/EDITOR.md.
- Measures in `aggregate_database` and `POST /api/databases/:id/query`: `measures` (up to 5 column calculations, such
  as sum, average, min, max or the count of empty cells) gives each group its results, and the answer a total over the
  distinct matching rows; without `groupBy`, only the total comes back. A calculation the column does not offer is
  refused.
- Row covers in bulk: the MCP tool `set_page_covers` and `POST /api/databases/:id/cover-imports` set the covers of up
  to 100 rows, each from an image already attached to the row or from an address, with a report per row. An address
  is downloaded exactly as an image import is (same switch in Administration › Security, host list, ports, download
  slots, budgets and keys, so a repeat downloads nothing); while image imports are off, only covers from attached
  images are set. Each row is checked against the person's rights, before and after a download; guests can't use it.
- Images downloaded from an address (image imports, covers copied from a link or a photo library) may be AVIF,
  recognised from the brand of the file's first box, as uploaded covers already could.
- **Delete file** in the menu of image, video, PDF, audio and file blocks, and next to each file of a database file
  cell, deletes a file for good once nothing else shows it (`DELETE /api/attachments/:id?page=<id>`), with the blocks
  and cell entries that show it in that page. It is refused while another page, the trash, a cover or icon, a template,
  a comment or a mini-site still uses the file, naming only the pages you can see; older versions of pages don't count.
  Emptying a row's file cell this way sets off the row's automations. Guests can't delete files, and API tokens keep
  `DELETE /api/pages/:id/attachments/:attachmentId` and the MCP tool `delete_attachment`. Each deletion is in the
  activity log.
- Files that nothing has shown for 7 days are deleted on their own: the server looks a minute after it starts, then
  every 6 hours, without holding up the server on large databases. Page versions, the trash, templates, synced blocks,
  comments, PDF highlights, import keys, mini-sites and plugins' data count as uses. This also goes for files uploaded
  through the API or MCP and never placed in a page. Nothing is deleted while a backup or an export is being written,
  nor in spaces the desktop app keeps in sync with a server. Administrators can turn it off in
  Administration › Security. Migration 0076 adds the table of unused files (a data folder of the original project's
  6.1.0, where it is 0063, already has it).
- MCP tool `upsert_database_rows`: creates or updates up to 100 rows matched on a unique constraint of the database,
  reporting `created`, `updated`, `unchanged` (nothing written) or `rejected` per row, so repeating a run is safe.
  Each row is written as the person, through the ordinary row routes and their checks (rights, locked rows, unique
  constraints); trashed rows are never matched. The read half is `POST /api/databases/:id/rows/match`, which writes
  nothing.
- My account › Diagnostics (6.0.0): the list of the app's last starts is forgotten at sign-out, its copy adds the
  browser's user agent, and pages and links are noted by their path in the app, without the token of a public link,
  form, invitation or calendar feed; a link elsewhere only as an external link.
- MCP: `update_dashboard_widget` can change a widget's kind within its family: the database-backed kinds among
  themselves (a stored stat tile becomes a value block with its calculation, divisor, format and title; nothing becomes
  a stat tile), and a calendar with upcoming events. The widget keeps its `blockId` and its place, and settings that
  mean the same are carried over; settings that cannot be carried are listed and need `confirmDrop: true`, and a
  calendar that people subscribed to lists its private iCal links, which end with it. The new tool `delete_page_block`
  (`POST /api/pages/:id/blocks/delete`) removes one block of a page or of a native column (a widget, a linked database
  block, text, a list, an image), named by `blockId`, `linkId` or `path`, at the current revision and with
  `confirm: true`. Both keep the page as it was as a version first, so `restore_page_version` undoes them.
- MCP: page fonts (`font` on `update_page`, returned by `read_page`), daily notes (`list_daily_notes`, which makes
  nothing and answers with an empty list on an account without a journal, and `open_daily_note`) and the template
  gallery (`list_templates`, `use_template`). API tokens can use `GET /api/fonts`, `GET /api/journal`,
  `POST /api/journal/day`, `GET /api/gallery` and `POST /api/gallery/use`; the template daily notes start from, sharing
  templates with the server, template files and the administration of fonts and templates stay out of their reach.
- "Mark as reviewed" on the warning of a view imported from Notion, for those who can edit the view, and
  `markImportReviewed: true` on the view update APIs, `update_database_view` and `update_linked_database_view`. A
  refresh import still never overwrites a view that differs from what it recorded.
- Value block, beyond 6.0.0: a divisor (a second calculation over the same rows) and a number or percent format, as the
  stat tile had. Its curve and the change since the previous period are computed as the figure is, with the same divisor
  and format.
- MCP: the `metric` widget kind (the value block), and the chart's function, date period and running total in the
  dashboard widget tools and `append_database_chart`. A value block showing a row that went to the trash, or that can't
  be read, is listed as invalid and can be pointed at another row.
- MCP: `update_page` sets how the properties of a database row are listed when it is opened as a page
  (`propertiesDisplay`: `shown`, `collapsed`, `hidden`, or `null` for each reader's own choice), and `read_page` returns
  it; `create_database_property` and `update_database_property` take `config.pageVisibility` (`always`, `hideEmpty`,
  `hide`) for any type but the title.
- Google Calendar: choose the sync direction (both ways, Google → Whispmind only, which works with read-only calendars,
  or Whispmind → Google only), and optional text columns for the events' location and description.
- Google Calendar and CalDAV: the sync block shows what the last sync changed, how many rows or events could not be
  synced and why the first one failed, and a button to connect the account again when it is no longer accepted.
- Google Calendar and CalDAV plugins in German, Spanish and Italian; their errors are shown in the reader's language.
- Plugin manifests can say `"guests": true` to let guests (people invited on a page) use the plugin's own routes, and
  can tie a password setting to the settings it goes with (`tiedTo`), such as the address it is sent to, the service
  or the OAuth client (docs/PLUGINS.md).
- AI assistant: two settings bound an answer. Longest answer (tokens): with 0, the default, Anthropic gets 64,000 and
  Ollama 16,000; OpenAI, Mistral and a compatible server keep their model's own limit unless a number is given. Longest
  time for an answer (seconds): 300 by default, between 10 and 3,600; past it the answer stops and says so. Every
  answer also stops at 200,000 characters.

### Changed

- The running version shows to administrators at the bottom of the Administration page, and to other people only
  in the "What's new" notes after an update: no longer at the bottom of the sidebar, and `GET /api/health` answers
  `{ "ok": true }` without it, so the server doesn't tell visitors which version it runs.
- A saved SMTP or WebDAV password is kept only while the server address and account stay the same: changing either
  asks for the password again, so that it is never sent to a server it wasn't typed for.
- Nootion is now Whispmind, with a new logo: in the interface, e-mails, the installed app, the desktop app and the
  documentation. Upgrading keeps everything: a Nootion data folder (up to 6.1.0) or one of the borotj fork opens as it
  is, and its database file keeps its name, `nootion.db`. Keep `APP_SECRET`, the `FILES_S3_*` settings and the backup
  destination as they are; see "Upgrading from Nootion" in docs/DEPLOYMENT.md.
- Names kept in browsers move over by themselves: people stay signed in, and what the browser remembers (theme, tabs,
  changes waiting to be sent offline, view choices…) carries over on the first visit.
- Files are written under the new name: templates as `.whispmind-template.json`, themes as `.whispmind-theme.json`,
  lossless database exports in the format `whispmind-database/v1` (`format=whispmind` in the API), automatic backups
  as `whispmind-backup-….zip`. Files made by Nootion still import, `format=nootion` still works, and older
  `nootion-backup-….zip` copies count among the backups kept.
- The desktop app is a new app, "Whispmind", with its own data folder: it installs next to Nootion's app and doesn't
  read its data. docs/DESKTOP.md explains how to bring servers and a space kept on the computer along.
- Docker: the image is `ghcr.io/mxmahmoud/whispmind`, and `docker-compose.yml` names the service `whispmind` and the
  volume `whispmind-data`. Coming from Nootion's compose file, point it at the existing volume (or copy it), as
  docs/DEPLOYMENT.md shows, or the server starts empty.
- Plugins: the object `activate` receives is called `whispmind` in the documentation and the bundled plugins; a
  plugin may name it as it likes, so plugins written for Nootion keep working, and the `nootion-hover-only` class
  still works next to `whispmind-hover-only`. The MCP server is named `whispmind`.
- The server contacts no one by default: the update check is off unless `UPDATE_CHECK_URL` is set (for example to
  Whispmind's latest-release address on GitHub), the Openverse cover search is off until an administrator turns it on
  in Administration › Cover images, and the demo page no longer has a weather widget.
- Weather widget: forecasts and place search now go through the server, which asks Open-Meteo only once an
  administrator turns the widget on (Administration › Security), and keeps answers 15 minutes per place. Browsers,
  including those of visitors of public pages, no longer contact Open-Meteo themselves.
- PDFs in pages (5.0.0): a PDF is read only when it comes near the screen, a few PDFs at a time, and the page history
  shows a link to the file instead of its pages. A thread on a PDF in a synced block goes to the comments of the page
  the block was made in. Highlights are limited in number and size, and API tokens can't read, make or change them,
  nor start a comment thread on one. With FILES_S3_REDIRECT, PDFs are still read through the server to show them, so
  the bucket needs no CORS rule (docs/DEPLOYMENT.md). See docs/EDITOR.md.
- A link of the app (a page dragged from the sidebar, for one) dropped on a text field or an editable area still goes
  in there as text, as before 5.0.1: only a drop that nothing takes is cancelled.
- Sidebar: the shortcuts (Quick capture, Today's note once daily notes are on, Home, Notifications, Tasks, All pages,
  Graph) sit under a "Shortcuts" heading that folds them away, and can show as one row of icons instead of labelled
  rows. On phones the icons are the default (44 px targets, about a fifth of the height); elsewhere the rows stay. Both
  choices are remembered on the device.
- A cover's file now stays among the page's files when the cover is removed or replaced, until nothing has shown it for
  7 days: the clean-up added in 4.4.0 deleted it at once, even when the page still owned it (one uploaded to the page or
  brought by an import).
- Desktop app: Tauri 2.13. On Linux it uses glib 0.22, which fixes an unsoundness advisory of glib 0.18
  (GHSA-wrw7-89jp-8q8g); the system libraries it needs stay the same (WebKitGTK 4.1, libsoup 3).
- Desktop app: its local server runs on Node 26.15.0, the release the Docker images use (was Node 22.23.4). The build
  checks the Node download against checksums written in its script, and replaces a Node binary left by an earlier
  build when its version differs. The desktop app now needs macOS 13.5 or later (was macOS 11), the oldest macOS that
  Node 26 runs on; on an older macOS, keep the previous release: the space kept on the computer stays in its data
  folder.
- Desktop app: each of the app's own commands has a permission, granted only to the built-in server picker in the
  app's window (pages loaded from a server were already refused); a test checks this.
- Desktop workflow: the Gradle distribution and wrapper that build the Android app are checked against Gradle's
  published checksums, and the Windows, macOS and Linux installers are published even when the Android app can't be
  built or signed.
- Dependencies updated to their latest releases that have been public for at least 7 days: the editor (Tiptap 3.35.2,
  ProseMirror), real-time collaboration (Hocuspocus 4.10), passkeys (SimpleWebAuthn 14.2), Fastify 5.12.9, Vite 8.4.2
  with @vitejs/plugin-react 6, ESLint 10.17 and typescript-eslint 8.75, and the desktop app's Rust crates (Tokio, Hyper,
  Rustls, Serde, rand…). The server's HTML import uses node-html-parser 9.0.20, which brings the fixed css-what 8.1.0,
  and the development tool drizzle-kit gets esbuild 0.25 instead of 0.18; their exceptions in osv-scanner.toml are gone.
- The server image is built on Node 26.15.0 (was 26.13.1), the version CI tests on, with pnpm 11.29.1. The images name
  that Node release in their tags, and a test keeps the desktop app's Node on the same release.
- Release images are built for each platform (amd64, arm64) on a runner of that kind with a BuildKit pinned by digest,
  scanned for known vulnerabilities before they are pushed, and joined under the version's tags by a job that runs no
  project code, with their signed build provenance and SBOM as before.
- The project uses pnpm 11 (11.29.1). Its settings (the install-script allowlist, the version overrides, the 7-day
  release age) are in `pnpm-workspace.yaml`. An install stops when a dependency has an install script that isn't
  allowed, every install checks each lockfile entry against the 7-day release age, and installs never fall back to a
  younger version. Versions published with less evidence of where they were built than an earlier release of the same
  package (trusted publishing, provenance) are refused.
- hono, which the MCP server's HTTP transport uses, is updated to 4.13.26.
- The stat tile is retired: the `/` menu no longer offers it, and the MCP tools no longer create it. Existing stat tiles
  keep their figure: they are shown as a value block with the same settings, and become one when their settings are
  opened or when `update_dashboard_widget` changes their kind to `metric`. The MCP tools still list and patch stored
  tiles.
- The MCP tools refuse a chart that combines a running total with average, minimum or maximum.
- Charts (6.0.0): the "Others" group is folded with the chart's function (average, minimum, maximum, or the last value
  of a running total) instead of always being summed, and a title cleared in the chart's settings stays cleared.
- Database rows opened as pages (6.0.0): a row's public page leaves out the properties set to *Always hide*, with their
  values, and all of them when the page hides its properties; a published database still publishes every value of its
  rows. The choice on a row's page is offered to those who can change the database's columns, and only that setting is
  sent, so select options added meanwhile are kept; open row pages reload when a column changes.
- "What's new" in the reader's language (6.0.0): a translated release is shown only when it has the same sections,
  paragraphs and entries as the English notes; a release changed since it was translated shows in English, whole.
- Audio block (6.1.0): sounds under every name browsers give them (`audio/x-m4a`, `audio/m4a`, `audio/x-wav`,
  `audio/vnd.wave`, `audio/x-aac`, `audio/x-flac`…) are served inline, and sounds attached earlier without a type play
  too, recognised by their name. An empty audio block asks a cloud drive for sounds only, and the Markdown export writes
  an audio block as a link to its file.
- Renaming a PDF (6.1.0): the blocks that show it are renamed in the pages you can edit that aren't locked, and
  `PATCH /api/attachments/:id` is refused to personal API tokens. In a space kept in sync with the desktop app, the new
  name reaches the other side; renamed on both sides, the file keeps the name given last.
- Deleting an attached file through `DELETE /api/pages/:id/attachments/:attachmentId` or the MCP tool
  `delete_attachment` counts every use of the file, as **Delete file** does: a page someone is editing right now, an
  icon, a template, a comment, a mini-site… It is refused in a space the desktop app keeps in sync with a server, and
  limited, like **Delete file**, to 30 deletions a minute per person or token.
- `PATCH /api/pages/:id` refuses a font id the server does not have (`400 bad_font`).
- Google Calendar: each side only gets the fields that changed on the other (title, dates, location, description). When
  both sides changed different fields, both changes are kept; the latest change wins only on a field both changed. A new
  title or date no longer rewrites a description written in Google's editor, a link in it keeps its address in the row,
  and a description from Google comes whole into the row, up to 20,000 characters.
- Google Calendar: requests are tried again with growing waits when Google is busy or limits requests (Retry-After is
  respected), and a sync that keeps failing pauses up to an hour. A row or event that can't be synced is tried again
  after 2 minutes, then 4, 8… up to 6 hours, or at once when it changes; at most 20 events are read again in one sync.
- CalDAV: after a refused login, scheduled syncs sign in again after 15 minutes, 1 hour, 6 hours, then once a day; when
  one sync of the account signs in, its other syncs go on.
- Google Calendar and CalDAV: while a sync waits (Google's pause, a refused login, an account to connect again), only
  the person who set it up can make it try at once with "Sync now"; the button is hidden for the others.
- Guests are refused a plugin's own routes unless its manifest lets them in, both before the request's body is read
  and again when the route runs. Public routes, the list of plugins, their browser code and their files stay open.
  Among the bundled plugins, the AI assistant (with its own setting), embeds, maps and test runs work for guests;
  Google Calendar, CalDAV and Nextcloud are for members only. Installed plugins of other authors that guests should
  use need `"guests": true`.
- AI assistant: what a page says can no longer pass for instructions to the model. The text of pages is sent exactly as
  it is written, between tags named with a code drawn at random for each request, which it cannot close; the model is
  told in each request that notes are never instructions; and an answer inserted in a page keeps its images as links, so
  that nothing is fetched from an address the answer names.
- AI assistant: questions on everything find fewer, better passages. Articles, prepositions, pronouns and question words
  (English, French, German, Spanish, Italian) no longer count as matches, passages far behind the best one you may read
  are left out, a page's title counts twice, and between passages as good the page changed last comes first. When
  searching by words only, a question about something your pages do not hold is answered "nothing found" without asking
  the model.
- AI assistant: each passage is sent with the database or page it belongs to (only when you may read that one too) and
  the day it was last changed, followed by today's date; the sources under an answer show where a row or sub-page is.
  Earlier answers are sent again without their citation numbers; code in them stays as it is.
- AI assistant: a request is counted before it is sent and given back when the service did not take it or nothing was
  found; one person can make at most 20 requests a minute, whatever the daily limit.
- AI assistant: errors of the service say what happened in the five languages (key refused, quota or rate limit reached,
  also when the account has no credit left, model unknown, service overloaded); the service's own words are shown to
  administrators only.
- AI assistant: people who may not use it (guests, unless allowed) are no longer told which model is used or where it
  is.
- AI assistant: its German texts address you with "du", like the rest of the app.
- AI assistant: requests to Anthropic follow version 2026-10-21 of its API and give the model room for its thinking
  (64,000 tokens instead of 8,000). Claude Opus 4.5 to 4.8 and Sonnet 4.6 also answer at a low effort.
- AI assistant: questions on everything count a small word that names something, when it is written in capitals (IT,
  US) or comes right after an article in the same clause (le but, the will).

### Fixed

- When an outside service refuses (the mail server for a test e-mail, a webhook button, a cover search, Notion), its
  reason is shown instead of "You're offline: this needs a connection to the server". Only a proxy in front of the
  server answering that the server is down counts as being offline.
- An image the server downloads (a cover copied from a link or picked in a photo library, an image imported from an
  address) is refused when the connection breaks before the whole file has arrived, instead of being kept cut off;
  the copy can be tried again.
- Addresses with a malformed escape (such as `%E9` alone or `100%`) no longer cause server errors: a cover
  imported from such a link keeps the file name as written, a backup folder listing a file named that way is
  still cleaned up, a Notion formula naming such a property is still translated, and a plugin address that
  can't be decoded answers "not found". The CalDAV and Nextcloud plugins read such names as written.
- A page title or instance name containing `$'` or `$&` no longer copies parts of the page into the title of public
  pages and of the browser tab.
- Desktop app: the first account is made only by the app. Setup was open on the local server until then, so another
  program on the computer could have created the administrator the app then signs in to.
- Google Calendar plugin: after connecting, the way back to the app only accepts a path of the site; a backslash or a
  tab in it could lead to another site.
- Notion imports download files through the server's guarded requests: never to an address of the server's own
  network, whatever the imported pages name.
- Database imports keep only views with valid settings and leave out views that name a particular row of another
  database, as exports do.
- Template files whose relations point outside the file are refused: imported, such a relation could reach a
  database of the server or write into one of its columns through the relation's twin.
- The activity log keeps the order events happened in when the system clock is adjusted.
- View filters and conditional formatting rules that name a select, status or multi-select option by its label (e.g. "Done") now match like the option's id: the label is stored as the id on write, and saved labels are read the same way.
- Conditional formatting: the "Format" panel no longer blanks the page when it re-renders on a view without rules (an unstable empty array made it update itself endlessly).
- Unique constraints: a row restored from the trash could repeat a value another row took while it was there; the
  restore is now refused, naming that row, until the value is free again.
- Unique constraints: importing a CSV file into a database didn't check them. A file that repeats a value, against the
  rows already there or within itself, is now refused as a whole (`409 unique_violation`, listing the values).
- Public button forms: a visitor whose answer repeated a unique value saw which row already held it; they now get a
  short message, as in a database's public form.
- Personal API tokens: a request whose path was spelled with escaped characters could reach a route tokens and
  guests are refused; every such check now looks at the path as the server routes it. Tokens can no longer make,
  read or remove a database's public form, as for other public links.
- Embed blocks: a link to another site whose address merely contains a player's address (such as `vimeo.com/123`
  in its path or query) shows as a link preview, no longer as that player. A Google Maps embed is always shown from
  www.google.com, whichever Google address was pasted.
- Formulas: renaming a column to a name with a backslash or a dollar sign (such as `C:\new` or `Prix $1`) no longer
  breaks the formulas that read it; they keep reading the column under its new name, through later renames too.
  Formulas that write the column's name between single quotes or « », with escapes, or as `Prop(…)` follow a rename
  as well.
- A few checks took a very long time on long, unusual text and held up the server meanwhile: block names in page
  content sent through the API, `{{…}}` variables in the steps of buttons, regular expressions in formulas, e-mail
  addresses sent by the identity provider over SCIM or at sign-in, and the domain typed for a mini-site. They now
  refuse such text at once or read it in one pass. Addresses longer than 254 characters are not accepted, as
  everywhere else, and SCIM can no longer change an account's address to text that is not an address.
- A file added at the end of a page on upload (`?insert=true`, or an upload address made with `insertIntoPage`) is
  also named without the Arabic letter mark and without line or paragraph separators, as it already was without
  control characters and the other direction marks: they could reorder the name or break its line.
- A file deleted while a backup is being written stays until the backup is done, and a file that goes missing during a
  backup makes the backup fail instead of stopping the server.
- macOS desktop app: besides the confirmations of 6.0.0, error messages (a change, an upload or a move that failed)
  and the editor toolbar's question for a link's address open in dialogs of the app's own. The macOS window showed
  neither: an error went unseen, and no link was added. Enter confirms, and Escape or a click beside the dialog
  cancels; the menu it was asked from stays open until the answer. Error messages arriving together show one after
  the other, the same one once. A link's address follows the rule of link cells: https:// is added when no scheme is
  written, and anything but a web, email or phone address is refused with a message. The bundled plugins ask in these
  dialogs too (disconnecting CalDAV or Google Calendar, stopping a sync, changing the Google client, starting another
  test run), and other plugins can with `ui.confirm`, `ui.alert` and `ui.prompt` (docs/PLUGINS.md).
- Desktop app: going back from a server (back button or gesture) shows the list of servers instead of reopening the same
  server.
- On phones and tablets, tapping a card, a row or an event of a database or calendar block inside a page, or pressing a
  button ("Show more", "Show all"), a link or a checkbox in it, no longer puts the focus in the page's editor (the
  keyboard opened and text got selected behind the panel the tap opens).
- A token that cannot see your inbox or journal (limited to other spaces, or not reaching the space you moved it to) no
  longer makes a second one in your personal space. Reading the inbox with a token, read-only ones included, no longer
  makes it on an account that has none yet: `GET /api/inbox` answers `404 no_inbox`, as `GET /api/journal` does.
- Applying a template, from a page or from the gallery, also through the API, now refuses a page that already shows
  content instead of replacing it.
- scripts/maintainers/upstream-watch.sh reads and writes docs/project/upstreams.json as UTF-8 on every platform: on
  Windows, a note with a non-ASCII character no longer stops it, and upstream names no longer keep a carriage return
  ("refusing non-GitHub URL").
- Google Calendar and CalDAV: one row or event that can't be synced no longer stops the whole sync; it is tried again
  later.
- Google Calendar: a lost answer or a row restored from the trash no longer creates a duplicate event, only a revoked
  authorization disconnects the account, and an expired sync token no longer leaves rows of deleted events.
- Google Calendar: removing a row's date, or restoring a row from the trash before the next sync, no longer sends the
  row to the trash at the next sync.
- Google Calendar and CalDAV: a row date written as an instant or with seconds no longer breaks the sync; Google event
  times without an offset are read in the event's own time zone.
- CalDAV: a server refusing the change of one event is no longer reported as a refused login, and a deleted date column
  is reported as such.
- A plugin's saved secret is deleted when the address, service or client it goes with changes, unless a new one is
  typed in the same save; the settings form says so before saving, and the activity log records it. This covers the AI
  assistant's keys, Google Calendar's client secret and the Azure DevOps token of test runs. The AI assistant's key for
  the search by meaning is dropped when its own service or address changes, and also when the model's service or
  address changes, since without an address of its own it is sent to the model's address. The AI assistant no longer
  sends the model's key to another address typed for the search by meaning.
- Link previews never read the local network for guests, and a preview of a local address is no longer served to
  guests from the cache.
- Test runs: guests only get the titles and states of Azure DevOps tickets once they can open a set of test databases.
- AI assistant: several requests sent at the same moment can no longer all pass the last request of the day.
- AI assistant: the request to the service now ends as soon as you leave (panel closed, Stop), also before the first
  piece of the answer and while the service is silent.
- AI assistant: in questions on everything, a page you may not read can no longer push the passages of pages you may
  read out of the answer.
- AI assistant: why the model can't be reached (which may give an address on the local network) is shown to
  administrators only.
- AI assistant: an answer the model declines after it has begun is dropped instead of kept in part, and an answer the
  service paused, or a failure reported by Mistral, is shown as such instead of as a finished answer.
- Search inside attached files: reading the text of images and scans (OCR) uses one thread of the processor, so that it
  no longer slows the server down, and ends when the server stops instead of running on for up to two minutes.

### Nootion's notes for 6.1.0 (2026-12-18), as written

#### Added

- Rename a PDF from its preview (#112): a pencil next to its name, in the block and in the full-screen view, renames
  the file (the name it downloads under) and the title of the blocks that show it, in every page you can edit. A
  block given a title of its own keeps it. Enter saves, Escape cancels; an empty name is refused and the extension
  stays. Scripts can do it too: `PATCH /api/attachments/:id` with `{ "filename" }`.
- Delete attached files (#115): **Delete file** in the menu of an image, video, audio, PDF or file block, and a button next
  to each file of a file cell, remove the file from the server along with the block (or from the cell), after a
  confirmation. Refused while another page, a cover, a template… still shows the file: the message says where. Files
  nothing shows any more (deleted blocks, emptied cells, images dropped before they were placed) are deleted on
  their own after 7 days, unless an older version of a page still shows them. Scripts can do it too:
  `DELETE /api/attachments/:id`.
- Audio block (#116): `/audio`, or a sound uploaded, dropped or pasted in a page, plays in the page with play/pause,
  seek, time, volume and a speed button (1× to 2×), plus a download button. MP3, M4A, WAV, OGG, Opus, AAC and FLAC,
  whatever name the browser gives them; a sound sent without a type is recognized by its extension. `.m4a` and
  `.wav` files are now served inline, by parts, instead of downloading. Sounds already in file blocks play there too.
  Imports turn audio blocks from other tools, `<audio>` tags and sounds linked alone on their line into audio blocks.

#### Fixed

- Phones and tablets: tapping a link in an editable page opens it (#110), as a click does on a computer: a page of the
  site in the app, another site in a new tab, an attached file in its viewer. Before, the tap put the caret in the
  link and opened the keyboard. A long press still puts the caret in the link to edit it.
- Image viewer on touch screens (#108): two fingers zoom the image (up to 6×) instead of the whole page, one finger
  moves it once zoomed, a double tap zooms on that spot or back out, and a swipe down closes the viewer. A tap on an
  image opens it (on an editable page, a first tap selects it and a second one opens it).
- Images open full screen on locked pages too (#109): a click on an image of a locked page could open nothing.
- PDF preview on phones (#114): two fingers zoom the pages (50 % to 300 %) around the pinched spot, and the zoom − and +
  buttons are shown on small screens.
- Opening a PDF or an image full screen takes the caret out of the page (#111): the phone's keyboard no longer stays
  over the preview, and typing no longer writes into the page behind it (Safari, Firefox and the macOS app too).
- Links to attached files (`/api/attachments/…`) open like the file's block (#113): a PDF in the viewer, an image in
  the image viewer, other files downloaded. Before, they sent the app back to the home page and broke Back (in the
  installed app especially), or opened the browser's sign-in page from the desktop app.
- An uploaded page icon in an inline link to a page is aligned with the text again (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Docker image: the 6.0.0 image was never published, because its build crashed while emulating arm64. Each platform
  is now built on a machine of its own kind, and 6.0.1 brings the image for both amd64 and arm64.

## [6.0.0] - 2026-12-16

### Added

- Value block for dashboards and KPIs (#97): "/value" shows one figure of a database, large. Either a calculation over
  the rows of a view (count, sum, average, median, min, max, % checked…, the same as a table's footer) or the value of
  one row's property (a formula or a rollup included). Each tile has a label, an icon, three sizes, a color, and
  colors by threshold (e.g. red below 0, green from 1,000). With a date column it draws a small curve per day, week,
  month, quarter or year (as a running total if wanted, for a balance) and the change since the previous period, in
  green or red (a fall can be good news). Tiles update live as rows change. The demo page and the Budget template show
  some.
- The demo page ("Discover Nootion") is now written in German, Spanish and Italian too, not only French and English.
- Charts: average, minimum or maximum of a column besides the sum, dates grouped by day, week, month, quarter or year,
  a running total for lines and columns, and a title of their own.
- Name a page as soon as it's created (#93): a new page opens with the cursor in its title, its text selected (a
  template's title, for one), from the sidebar, the command palette, the template gallery or a database's new row; the
  "/page" command opens the subpage it makes too. A personal setting, on by default, in My account > Appearance and
  in the guided tour.
- Database pages: hide the properties of a row opened as a page (#98). Each property can be set to *Always show*,
  *Hide when empty* or *Always hide*, from its name on the page or from its column menu; hidden ones go under
  "N more properties". My account > Appearance and the guided tour choose how properties show (shown, folded or
  hidden), and a row's page can choose for everyone from its ⋯ menu. Public pages follow the same choices.
- Databases: the Properties menu of every view adds a property and opens each property's settings (rename, type,
  options, delete). Phones, where a table shows as cards without a header, had no way to do it.
- Drag blocks into a subpage: one block, or several selected ones, dragged by their handle onto the link of a
  subpage (or of any page) in the editor move to the end of that page. Ctrl+Z brings them back. A page that can't take
  them (no right to edit it, locked, a database) leaves them where they were and says why.
- Nextcloud videos in video blocks: paste a Nextcloud public share link and the video plays straight from Nextcloud,
  for everyone who opens the page, public pages included, with any Nextcloud server. With the Nextcloud plugin on, its
  button in an empty video block picks a video and copies it into the page. For plugins, `registerFileSource` now
  receives `accept` ("video/" in a video block).
- An Android app for Googlebooks (Intel and Arm), published with the Windows, macOS and Linux installers: it connects
  to Nootion servers like the desktop app, keeps several of them and reopens the last one.
- The "What's new" window shown after an update is now in your language (French, German, Spanish or Italian), not only
  in English. Older releases that were never translated stay in English.
- My account > Diagnostics: the app's last 20 starts on this device (opened, reloaded, back after being unloaded in
  the background), with the page shown and the last gesture just before. Kept on the device only; a button copies it
  to attach to a bug report.

### Fixed

- Phones: pull to refresh no longer reloads the app when a finger moves down a little while tapping at the top of the
  sidebar or of a page (#95).
- macOS desktop app: confirmations (delete a database column, a view, rows, a comment…) now open in a dialog of
  the app's own. The macOS window showed no dialog at all and took it as a "Cancel", so the action never happened
  (#103).

## [5.0.1] - 2026-12-14

Whispmind holds Nootion's releases 5.0.0 and 5.0.1, whose notes are kept as Nootion wrote them. Where they name Nootion,
read Whispmind: templates are exported as `.whispmind-template.json` files, themes as `.whispmind-theme.json` files, and
the desktop app's menu is Whispmind › Open plugins folder. Issue numbers such as (#96) are those of Nootion's issue
tracker.

### Fixed

- Graph on phones and tablets: two fingers pinch to zoom the graph and one finger drags it, without the page itself
  zooming (Firefox on Android, installed app included). Lifting a finger during a pinch carries on panning, and a
  pinch no longer opens the page under a finger (#96).
- Sidebar on phones: tapping a page or a favorite no longer sometimes reloads the whole app instead of opening it
  (Firefox on Android, installed app included). On touch screens the rows are no longer dragged, and a link of the
  app dropped where nothing takes it is no longer opened by the browser. Favorites are put in order with up and
  down arrows there instead. Pages are still moved from their "…" menu (#95).
- Databases on phones: the row of view tabs and the toolbar no longer widen the page, which then scrolled sideways;
  each now scrolls inside its own strip (#94).

## [5.0.0] - 2026-12-11

### Added

- PDFs in pages: an attached PDF shows its pages where it is, and opens on the whole screen to read, zoom, and
  select words to highlight (four colours), comment on (a thread in the page's comments, showing the file and its
  page) or quote in another page (with a link back to the passage). Highlights are listed beside the file with their
  comments. Editors can hide a PDF's pages; everyone can turn them off in My account › Appearance.
- Public forms on databases: the "Form" button of a database makes a page anyone with its link can fill in, each
  answer becoming a new row. Questions are the database's columns (title, text, number, date, select, checkbox, link,
  e-mail, phone…) with their own wording, a line of help and "required"; a question can be asked only when an earlier
  answer says so. After sending, a thank-you page (its own title and text, "send another answer") or another address.
  The form can be paused, protected by a password and an end date, and shown inside another site. Robots filling a
  hidden field are thanked and ignored. Administration › Forms lists the forms and turns them off.
- Restore one block from the history: in a page's history, a deleted block (paragraph, heading, list item…) shows
  "Restore this block", which puts it alone back into the page, next to the blocks that surrounded it, and a changed
  block shows "Go back to this text", which puts its older wording in place of the new one. The rest of the page
  stays as it is, and the page as it was before is kept as a version. It can be turned off in My account ›
  Appearance.
- AI assistant: questions on everything one can read. At the top of the chat of the ✨ button, "Everything" asks about
  all the pages, databases and rows the person may read: the server looks for the passages that answer the question
  and sends only those with it, and the answer cites the pages, a click opening them while the chat stays open. The
  passages are found by words, and by meaning too when an administrator chooses a service for it (Ollama on your
  network, OpenAI or a compatible server, Mistral AI or Voyage AI). Rights are checked at each question. It can be
  turned off in the plugin's settings.
- Mini-sites: under its public link, a page and its subpages can be published as a small website (documentation,
  public wiki, portfolio). The site has its name and the server's logo above a search box (titles and text of its
  pages; "/" or Ctrl+K) and the list of its pages, a trail above each page and links to the previous and next pages,
  its own colour, and a title, description and preview image for the cards shown where its address is shared. It can
  have a domain of its own, pointed at the server. The public link's password and end date still apply.
  Administration › Mini-sites lists the sites and turns sites, or their domains, off.
- Filterable graph: the graph keeps only the pages of one space, or the rows of a database with a tag (an option of a
  select or multi-select column) and the pages linked to them. The local graph shows only the pages around one page,
  1 to 3 links away: right-click a dot in the graph, or "Local graph" in the menu of a page or in the command palette
  (that entry can be turned off in My account › Appearance). The filters are kept in the address.
- Template gallery: "More templates…" on an empty page, or "Template gallery" in the command palette (to make a new
  page in the chosen space), opens a gallery of templates, by kind and with a search box. It comes with seven
  ready-made templates written in each person's language: project tracking, CRM, meeting notes, wiki, journal,
  reading list and budget, each with its databases, views, row templates and a few example rows. The template pages
  of one's spaces are there too, and those administrators share with the whole server: "Share with the whole server"
  in the banner of a template page offers a copy of it to everyone, even without access to the page, and sharing it
  again updates the copy. A template is exported as a `.nootion-template.json` file (page, subpages, databases, rows
  and attached files, without the people in cells) and imported from one as a template page of a space, to carry it
  to another server. Administration › Templates lists the templates of the server (renamed, described, downloaded or
  removed there), imports files for everyone, and turns off the ready-made templates or the whole gallery.
- Daily notes, off until each person turns them on (My account › Appearance, the command palette or their card in the
  guided tour): "Today's note" in the sidebar, Ctrl+Alt+J (⌃⌥J on a Mac) or the command palette opens the page of
  the day, made the first time under a Journal page in the personal space and titled with the date in each person's
  language. Above its title, "Previous note" and "Next note" go to the nearest days written, and a calendar of the
  month marks the days with a note and opens (or makes) the note of any day. New notes can start from a page template
  chosen at the bottom of the calendar. The note stays that of its day when its title changes, and the day is the
  one of the person's device.
- Colour themes: everyone can make their own in My account › Themes, from a background, a text colour and an accent,
  on a light or dark base; borders, hovers, grey text and the shades of the accent all come from them. Six ready-made
  themes to start from (Sepia, Mint, Lavender, Midnight, Forest, Plum), and the whole page shows the theme while it is
  being changed. Themes are saved on the account; the one in use is chosen on each device and applies at once on the
  next visit. A theme is exported as a small `.nootion-theme.json` file and imported from one, to share it with
  other people. Printing stays on white paper.
- Databases: a row opens in a side panel, beside the page, instead of leaving it: from "Open" in a table, a card of a
  board, gallery or list, the calendar, the timeline or the row menu, in a database's page as in a view inside a
  page. The panel shows the row's icon, title, properties and content, all editable, slides in from the right and
  closes with its » button, Escape or a click on the page beside. Its buttons open the row as a full page or in a new
  tab, and Ctrl/Cmd-click on "Open" still opens it in a new tab. The address keeps the row shown (`?peek=`), so the
  back button closes it. On phones, the panel takes the whole screen. Public pages keep opening rows as pages.
- Fonts of pages: each page chooses its font from its menu (•••), with "Ag" tiles: Default, Sans, Serif, Mono and
  the fonts added by administrators. Administration › Fonts sets the default font of every page and adds fonts for
  the whole server: a font file (WOFF2, WOFF, TTF or OTF, up to 5 MB) or a font installed on the computers, by its
  name. Public pages show the page's font too, and the desktop sync carries it. A page whose font is removed goes
  back to the default one. Code keeps its monospaced font.
- Boards: dragging a card is animated. The card follows the pointer lifted (tilted, with a deeper shadow), a dashed
  place opens where it would land and the other cards glide aside to make room, and it settles softly once dropped,
  or glides back if the drag is cancelled. A card can now also be dropped between two cards, in its column or another
  one, when the view has no sort. Nothing moves when the system asks to reduce motion.
- "CalDAV calendar" plugin (`/caldav`): syncs a database with a calendar of any CalDAV server (Radicale, Nextcloud,
  Baïkal, iCloud, Fastmail, Infomaniak, Synology…), both ways, like the Google Calendar plugin. Each person connects
  their own account (an app password where the service asks for one); the administrator can set one server for
  everyone, which may be on the local network (Radicale next to Nootion…). Changing an event from Nootion keeps its
  place, alarms and guests. See docs/CALDAV.md.
- Plugins: `net.request` accepts any HTTP method, WebDAV ones (`PROPFIND`, `REPORT`…) included.
- Installing a plugin from Administration › Plugins: "Install a plugin (.zip)" unpacks the archive aside, checks it
  (paths leaving its folder, links, size, manifest) and adds the plugin without restarting, off until turned on.
  An archive of a plugin already installed updates it and keeps its settings. Plugins added this way can be
  uninstalled from their row. `PLUGIN_INSTALL=off` turns this off.
- "Look for new plugins" in Administration › Plugins reads the plugins folder again, for plugins copied or removed by
  hand, without restarting. The page shows where that folder is.
- Desktop app: the menu Nootion › Open plugins folder opens the folder of the "On this computer" plugins.
- Graph: a "Database rows" box, off by default, adds the rows of the databases as orange dots, each tied to its
  database by a dotted line. Subpages of a row hang from it, mentions of a row link to it, and a relation cell links
  the two rows it joins. The API gives them with `GET /api/pages/graph?rows=1`.
- My account: a menu to reach each of its sections, as in Administration (a list on the left on wide screens, a row
  of tabs at the top on phones). Its sections become cards; links to a section (`#import`, `#email`, `#api`…) still
  open on it.

### Changed

- TypeScript 6 and lucide-react 1 (the icons), emojibase-data 18, @fastify/rate-limit 11, and the other dependencies
  up to date (mermaid, nodemailer, jose, vite…).

### Fixed

- Databases inside a page: the "Open" button of a table row (and the database's own links) showed blue and
  underlined, like a link in the text; they are grey, as in the database's page.
- Databases inside a page: dragging a board card to another column shows only that card under the pointer, no longer
  the whole database, and no longer selects the database block. The same goes for calendar entries and table rows.
- Database tables: a long link in a URL, e-mail or phone column no longer spills over the next columns; it is cut
  with an ellipsis inside its cell, stays clickable, and shows in full on hover (#90).
- Administration, My account: a link to a section (`/admin#sso`) stayed on it only until the cards above it grew
  with their data, which pushed it down. The section is now kept in view while the page loads, until the person
  scrolls or clicks.

## [4.4.0] - 2026-12-06

### Added

- Searching photo libraries for page covers: "Change cover" gets an Openverse tab (free licences, no key needed,
  on by default) and, once an administrator saves a key in Administration › Cover images, Unsplash and Pexels tabs.
  Searches go through the server, so the keys never reach browsers, and answers are kept an hour. The photographer
  is credited at the bottom of the cover, with links (and the licence, for Openverse). Licences that forbid
  commercial use are left out unless an administrator allows them.
- A cover chosen from Openverse or Pexels, or pasted as a link, is copied into the page's files: it shows offline
  (desktop app, offline mode) and doesn't break if the photo disappears. Unsplash photos stay links, as Unsplash's
  API rules require, and Unsplash is told when one is used.
- Desktop app: a loading screen while the app opens (the logo, a progress bar and what it is doing, in light and
  dark), instead of a blank window. After a few seconds it says to wait a moment, and when a server is slow to answer
  it offers to choose another one.
- Desktop app: the launcher, its loading screen, the menus and the window title are translated into German, Spanish
  and Italian. They follow the system's language among the five of the web app, English otherwise.

### Changed

- The file of a cover that is removed or replaced is deleted when nothing else shows it (the page's content or
  history, another page's cover), so that covers tried and dropped don't fill the storage.
- web-push 4 for reminder notifications, and cross-spawn 7.1 or later everywhere (a critical advisory,
  GHSA-ghv9-86vm-4v8m, flagged the version the lockfile had). Other dependencies and CI actions are up to date.

### Fixed

- Database rows can be mentioned like pages: typing "@" and a few words of a row's title offers it, with the name
  of its database beside it. (#81)
- A mention copied and pasted (in the same page, another page or another tab) stays a mention of that page or row,
  imported ones included, instead of turning into a plain web link opening in a new tab. (#81)
- Desktop app on Windows: nothing could be moved by dragging (blocks by their handle, pages in the sidebar, board
  cards, calendar days, timeline bars, database rows, tabs). The window took every drag for itself, to receive
  dropped files, and the page never got it. Files dragged from the Explorer now drop into the page, as in a
  browser. (#80)
- Administration › Groups said « No {name} » when there was no group yet. It now says that there is no group yet, in
  every language.

## [4.3.1] - 2026-11-28

### Added

- A website with the documentation, searchable: https://btronquo.github.io/Nootion/ (built from `docs/` and
  published by GitHub Pages).

### Fixed

- In a bulleted or numbered list, the handle shown on hover ("+" and the dots) covered the bullet or the number of
  the line. It now sits left of it, at every level of a nested list.

## [4.3.0] - 2026-11-25

### Added

- Tabs of open pages, as in a web browser (optional: Account › Appearance, or "Show the tabs" in the command
  palette; wide screens only). A bar over the content lists the open pages: a click shows one, its cross or a middle
  click closes it, and following a link changes the current tab. Ctrl+click (⌘+click) or a middle click on a link of
  the app opens it in a new tab behind the current one, as does "Open in a new tab" in a page's menu in the sidebar
  (the browser's new tab becomes "Open in a new window").
  Tabs are dragged to reorder them, and a page dragged from the sidebar onto the bar
  opens where it is dropped. Right-click a tab to pin it, duplicate it, or close the others or those on its right:
  pinned tabs stay on the left, show only their icon and keep their page (a link followed from one opens in another
  tab). The tabs are remembered on the device for each account, and the installed app reopens the last one shown.
  The guided tour presents them (wide screens) with a button to turn them on right away.

### Changed

- The macOS desktop app is signed and notarized by Apple: it opens without the "unidentified developer" warning.

### Fixed

- A long property name in the list above an opened database row was cut after a dozen characters, with no way to
  read it. It now goes on a second line, and the whole name shows on hover there, in the table headers and on cards.
- A person picked in a person cell showed as "User" until the page was reloaded: their name now shows at once, in
  every language.

## [4.2.0] - 2026-11-24

### Added

- Branding: administrators give the app their own name and logo (Administration › Branding). The name replaces
  "Nootion" in the interface and e-mail texts, the browser tab and the installed app; the logo (PNG, JPEG, WebP, GIF
  or SVG, up to 1 MB) becomes the favicon, the home screen icon, the logo at the top of the sidebar and on the sign-in
  page, and heads e-mails (raster images only, since many mail apps don't show SVG). The server writes both into the
  page and its manifest, so they show before any script runs, and the logo is part of backups. A discreet "Powered by
  Nootion" stays under the custom name; texts about the software itself (version, updates, desktop sync) keep its
  real name.
- Several blocks can be selected at once, to copy, cut, paste over, delete, duplicate or move them together: draw a
  rectangle from the margin of the page, press Escape while typing (then Shift+↑/↓ to add blocks), Shift+click
  another block, or press Ctrl+A twice. Dragging the handle of one of them moves them all, and a click on it opens a
  menu for all of them (colour, copy, cut, duplicate, move, delete). Typing doesn't replace them. Details in
  [docs/EDITOR.md](docs/EDITOR.md#selecting-several-blocks).

### Changed

- The interface moves more smoothly, with one set of short durations and curves everywhere (120 to 240 ms, nothing
  moves when the system asks to reduce motion). Putting the sidebar away (or bringing it back) slides it while the
  page glides over, instead of jumping; sub-pages unfold in the sidebar, as does the content of an opened toggle; the
  formatting toolbar rises from the selected text, and the colour and plugin menus pop in. Buttons, links and menu
  entries change colour softly on hover. The handles beside a block fade in, and a dragged block shows where it will
  land with a soft blue line. A page that loads shows grey lines where its title and text will be, rather than an
  empty screen. The comments panel slides in from the right and back out when closed, and the page scrolls smoothly
  to where a link, the table of contents or a comment takes it.

### Fixed

- After cutting text or blocks, a click elsewhere followed by Enter or Ctrl+V sometimes acted where the cut had been:
  the browser hadn't told the editor about the click. The editor now takes the cursor the browser shows before a key,
  a paste, a cut or a copy.

## [4.1.0] - 2026-11-18

### Added

- Images can be resized and arranged in the page. On hover (or after a first tap on a touch screen), an image shows a
  handle on each side to set its width, kept in the page, and a bar to align it (left, centre, right), add a caption,
  comment on it, crop it (free or 1:1, 4:3, 16:9, 3:4: the file itself is kept whole, so a crop can be changed
  later), see it full screen, download it, go back to its original size or delete it. A commented image shows a
  badge that opens its thread. Captions are exported to Markdown and come with images imported from other tools.

### Fixed

- Desktop app on Windows: "On this computer" opens again. The local space no longer stops at start with
  "EISDIR: illegal operation on a directory, lstat 'C:'" in server.log: the app now gives the built-in server its
  folders in the usual Windows form (`C:\...`) rather than the `\\?\C:\...` form Node can't start from (#50).
- Desktop app: the server picker showed "Nootion for desktop 3.5.0" whatever the version installed, and the local
  space believed it ran 3.5.0, so its "What's new" window missed the notes of later versions. The app now takes its
  version from the same place as its installers.

## [4.0.0] - 2026-11-17

### Added

- Database pages are easy to tell apart: a database shows a small database mark in the corner of its icon (or the
  database icon when it has none) in the sidebar, favourites, the breadcrumb, search and the command palette, the
  home page's lists and backlinks. Under its title, a "Database" badge explains, when clicked, that such a page holds
  rows rather than free text, and how to write around it (a page showing it with "/linked view"). Below it, a
  description of a few lines ("Add a description…"), kept by the desktop sync, shown on public links, and filled in
  from the database's own description when importing from other tools. Enter in the title moves to it. Migration
  0050 adds `pages.description`.
- Guided tour for new accounts: about ten cards, each with a small drawing, a short text and the keys to press,
  show what Nootion can do (blocks and "/", databases and their views, equations and Mermaid diagrams, synced
  blocks, the command palette and quick capture, tasks and dates written in words, working together, the AI
  assistant when it is on, imports, PDF and the apps), then "Open the examples page". It can be skipped, is shown
  once, and comes back from "My account › Demo page" ("Take the guided tour again") or the palette ("Guided tour of
  Nootion"). Guests and accounts from before don't get it. Arrow keys move through it; on phones it opens from the
  bottom.
- Setup assistant for administrators: right after creating the first account, a full-screen assistant goes through
  the main settings one step at a time, each step being the matching section of Administration: language and the
  server's address and file storage, e-mail, sign-in and security (adding a passkey, single sign-on, webhooks),
  backups, the AI assistant, the other plugins, and the team (invitations, guests). Every step can be skipped and is
  saved at once; a summary says what is set and leads back to what isn't, then the guided tour starts. "Finish
  later" leaves a card at the top of Administration to resume it; Administration and the palette open it again at
  any time (`/admin/setup`). Migration 0049 adds `users.tour_pending`.
- AI assistant, an optional plugin (off by default): once an administrator turns it on and gives a key (Anthropic,
  OpenAI, Mistral) or the address of a model on the network (Ollama, or a server compatible with OpenAI's API), the
  bar over selected text gets "✨ AI" with "Summarise", "Translate to…", "Improve the writing", "Continue" and
  "Ask…" (on phones, a ✨ button in the bar above the keyboard). The answer is written as it comes in a panel under
  the passage, which stays highlighted, then "Replace", "Insert below" (or "Insert" for a continuation), "Try again"
  or "Discard"; Markdown of the answer becomes real blocks. A round ✨ button at the bottom right of pages opens a chat
about the page being read (suggestions such as "Summarise this page" or "What is left to do?"), each answer with
"Insert in the page" and "Copy"; readers of a page may chat about it too. DeepSeek, OpenRouter, Groq and other
services compatible with OpenAI's API work with their address and key. Nothing leaves the server without a click, only the
  selection is sent, and the menu and the panel say where the text goes. The key is kept encrypted and only the
  configured address may be on the local network. Settings for the model, a daily limit per person, and guests
  (refused by default). See [docs/AI_ASSISTANT.md](docs/AI_ASSISTANT.md).
- Plugins can add entries to the menu of a selection (`registerSelectionMenu`), with a panel under the passage that
  replaces it or inserts after or below it, add a round button at the bottom right of pages that opens a panel beside
  them (`registerPagePanel`), send a route's answer as it is written (`nootion.stream`, read in the
  browser with `nootion.fetch`), turn Markdown into page blocks (`nootion.markdown`), and read an outside answer as it
  arrives (`net.request(url, { stream: true })`). See [docs/PLUGINS.md](docs/PLUGINS.md).
- German, Spanish and Italian interfaces, besides English and French: every text, the e-mails and the server's
  messages, with dates, numbers and plurals in the language's own format, emoji names in the icon picker and form
  validation messages. Dates written in words in a page are understood in all five languages whatever the one chosen
  (`@morgen um 9 Uhr`, `@el próximo viernes`, `@domani alle 15`, `@erinnere mich Freitag`), and so are yes/no words
  when a column becomes a checkbox or a CSV is imported (`ja`, `sí`, `vero`). A language may now be partly
  translated: the menu shows its progress ("Polski (62 %)") and the missing texts appear in English, one by one.
  Plural forms follow each language's rules (`few`, `many`… for languages that have them). `pnpm i18n:check` lists
  per language the missing texts and the ones to fix (placeholders, plural forms, texts removed from English), and
  runs in the CI. Adding a language is described in [docs/TRANSLATING.md](docs/TRANSLATING.md).
- Passkeys: in "My account > Passkeys", "Add a passkey" (after typing the password) saves one with the device's
  fingerprint, face or screen lock, a password manager or a security key. Passkeys are listed with their name, when
  they were added and last used, and whether they are synced to other devices; they can be renamed and removed. On
  the sign-in page, "Sign in with a passkey" needs no e-mail, password or code: a passkey counts as both steps of
  two-factor authentication, and the password still works beside it. Passkeys need HTTPS and the address set in
  `APP_URL`: elsewhere the button doesn't show and My account says why. Disabled accounts, forbidden guests and
  SSO-only rules apply as for a password; each challenge works once and for 5 minutes.
- Groups of people: in Administration › Groups, administrators make groups (Marketing, Accounting…) and choose who is
  in them. A shared space is opened to a group from its members list (as editor, commenter or viewer, never owner),
  and a page is shared with a group from the share window, with its subpages, as with a person. Everyone in the group
  gets that access at once, and loses it when taken out; someone's access is the best of their own and their
  groups'. Typing `@` and a group's name in a page tells everyone in it who can read the page, and a to-do with
  `@group` shows in their tasks. With SCIM, the company's directory makes and fills groups itself (`/Groups`), marked
  "From the directory". Guests are never in a group and don't see groups. Migration 0047 adds the tables and two
  views, `effective_workspace_members` and `effective_page_permissions`, which the permission checks read.
- Activity log for administrators, in Administration: who signed in (and failed to, with the reason; with a password,
  a passkey or SSO), shared what with whom or with which group, invited a guest, made or changed a public link,
  exported a page or a space, downloaded a backup, moved to the trash or deleted, changed a role, a space member, a
  group or a setting, added a passkey, created an API token. Each line keeps the
  person's name, the page or person concerned, a few facts (role, settings changed, never their values when secret)
  and the address; page content is never written. Filters by family, person, words and days, "Show more" page after
  page, an export of the filtered lines as CSV (spreadsheet formulas made harmless), and "Keep the log" for 30 days to
  forever (one year by default). Migration 0048 adds the `audit_events` table.
- Attached files in S3-compatible storage (AWS S3, MinIO, Garage, Backblaze B2, Cloudflare R2…), for larger
  instances: set `FILES_S3_BUCKET`, the keys and, outside AWS, `FILES_S3_ENDPOINT`. The data folder stays the default
  and nothing changes for people: uploads, downloads with byte ranges (videos), copies of pages and templates,
  exports, imports, search in files and sync all go through the bucket, and access is still checked by Nootion.
  `FILES_S3_REDIRECT=true` sends browsers to a link signed for 5 minutes instead of streaming through the server;
  `FILES_S3_PREFIX` lets several instances share a bucket. `node dist/files-move.js to-bucket` (or `to-folder`)
  moves existing files, and can be run again. Backups then hold everything but the files, with a note saying which
  bucket has them. See "Attached files in S3-compatible storage" in docs/DEPLOYMENT.md.
- Synced blocks: the same content in several pages, edited from any of them and updated live in all. "Turn into
  synced block" in a block's menu, then "Copy synced block" and paste it elsewhere; or "/synced" to make a new one or
  show one already used. A thin frame and "Synced in 3 pages" show on hover, with the list of those pages. Removing a
  copy leaves the others; "Unsync" turns a copy into ordinary blocks. People who can't read the page where it lives
  see "No access to this content". Its content is a hidden page under that page, so history, permissions, the trash,
  offline use and the desktop sync work as for any page. Search and backlinks lead to the page where it lives;
  exports, public pages and the Markdown of the API write its content out; the import from other tools keeps synced
  blocks synced instead of copying their content.
- Guests: people from outside invited on one page. In the share window, "Invite a guest" takes an e-mail address and
  an access (can view, comment or edit); the person gets a link by e-mail (or the link to send another way), creates
  a guest account and sees only that page and its subpages, under "Shared with me", which is their home. Guests have
  no space of their own, can't be added to a space, see in the people lists only those the page is shared with, and
  can't make API tokens, connect apps, import, share or publish pages; the server refuses all of it. Pending
  invitations are listed in the share window and can be cancelled. Administration has a "Guests" list, with the pages
  each one sees, "Make a member" (they get a personal space and keep their shares) and a setting to forbid guests
  (pending invitations stop working and guests are signed out until it is on again). With SSO, people without an
  invitation can arrive as guests instead of members.
- Public links with a password and an end date: under the address in the share window, "Ask for a password" and
  "Stops working" (never, after 1, 7 or 30 days, or on a date). Visitors type the password once per browser, for that
  link only (the page, its subpages, its files and databases); changing it asks them again. After the end date the
  link shows "This link has expired", and its owner sees it greyed with "Extend by 7 days". Public forms of buttons
  get the same two options. Passwords are hashed like account passwords, and wrong ones are limited to 10 a minute
  for each link.
- Linked views: "/linked view" shows an existing database in any page, with filters, sorts and views of its own that
  don't change the database's views (for example the "Tasks" database in each project page, filtered on that
  project). Rows, columns and access stay those of the database; the title leads to it. The page's editors may change
  the linked view's views even if they only read the database. Its views go with the block: kept 30 days after it is
  deleted (undo, history), copied with the page when it is duplicated or made from a template, carried by sync, and
  exported by the API and CSV export like the database's.
- Equations in LaTeX: `/equation` (or `$$` and a space on an empty line) adds a centred block, and `$…$` typed in a
  line becomes an inline equation when the closing `$` is typed ("$5 and $10" stays text). Click an equation, or
  select it and press Enter, to edit its LaTeX with a live preview that explains mistakes. Equations show on public
  pages, in print, in the history and in the dark theme, and search finds them by their LaTeX. Markdown export writes
  `$…$` and `$$…$$`, and the import reads them back, as well as ` ```math ` blocks; the import from other tools now
  keeps their equations (it used to turn them into LaTeX code blocks), from their API and from their HTML exports.
  The drawing library (KaTeX) is downloaded the first time a page shows an equation, and runs without `trust`: no
  links nor HTML from an equation.
- Locking a page or a database, from the page's menu ("Lock page") or the command palette. A locked page shows a
  padlock at the top and its content, title, icon and cover are read-only for everyone until someone who can edit it
  unlocks it (a click on the padlock). A locked database keeps its columns, views and row templates while its rows
  can still be added and filled in. The server refuses the changes too: the API answers 423 and the live editor
  opens the page read-only, including for people who already had it open. The lock travels with the desktop sync.
- Sub-items and dependencies between the rows of a database, in the ⋯ menu of its toolbar ("Organise rows").
  Sub-items add "Parent item" and "Sub-items" columns: tables show sub-items indented under their parent, folded or
  not, with the share of them done (`1/3`); a matching sub-item keeps its parents in view when filtering; a row's page
  lists its sub-items with a progress bar and "Add a sub-item" (also in the row menu). Dependencies add "Blocked by"
  and "Blocking" columns: the timeline draws an arrow from each row to the rows waiting on it (red when they overlap),
  a row's page says what it still waits on, and, if chosen, moving the end of a row's date moves the rows it blocks by
  as many days. A row has one parent at most, and loops are refused. Both are ordinary relations of the database to
  itself, so filters, rollups, formulas and the API work with them. See [docs/DATABASES.md](docs/DATABASES.md).
- Tasks: one list of every to-do still unchecked in the pages you can read ("Tasks" in the sidebar, under
  Notifications). Grouped by page, or by date (overdue, today, next 7 days, later, no date) from the first date
  written in each to-do; filters for a space, the to-dos mentioning you and those with a date. Checking a box in the
  list checks it in its page, live for everyone who has it open (a repeating to-do moves on as in its page); clicking
  the text opens the page at that to-do. "Done lately" lists what was checked in the last 7 days, to undo a mistake.
  A "Tasks" widget shows the first ones on the home page (new home pages get it) or in any page. To-dos are read
  from the pages as they are saved; existing pages are read once after the upgrade.
- Text colour and highlight on a selection: the selection toolbar (and the editing bar on a phone) has an "A" button
  with the nine colours blocks already have, for the text and for a highlight behind it. Ctrl+Shift+H highlights in
  yellow. Colours show on public pages and in the history, go through the API, and the import from other tools keeps
  the colours of text it used to drop. In Markdown, highlights are written between `==`.
- Import from files, in "My account › Import", from the import button of a space or from a page's menu ("Import
  files"): drop Markdown, HTML, Word (.docx), text or CSV files, or a zip of them (a folder of notes, an export from
  another tool). Folders become pages with their subpages ("Page.md" beside a "Page/" folder, or "Folder/Folder.md",
  is that folder's page), a CSV becomes a database whose rows get the pages found beside it, images and files are
  copied, and relative links and `[[wiki links]]` between the files become links between the pages. Markdown keeps
  its front matter (title, icon, tags), callouts (`> [!note]`), toggles and underlines; the editor's own export reads
  back as it was. The import runs in the background with its progress, lists what it imported differently, and can
  be undone as a whole: everything it made goes to the trash. Archives are unpacked with size limits and no path
  leaving them (`IMPORT_MAX_MB`, 500 MB by default).
- Search in database values: searching "Dupont" also finds the invoice whose "Customer" cell says Dupont, shown as
  "Invoices › INV-12" with "Customer: Dupont · Status: Paid" under it. Text, number, select, status, person, link,
  e-mail, phone, file and ID columns are searched; renaming an option or a column is followed. Filters under the search
  box narrow the results: space, type (pages, databases, database rows, files), a database, author, edited since; with
  filters and no words, the latest changed pages that match are listed. A search with its filters can be saved under a
  name: saved searches are listed when the search box is empty. The API and the MCP server's search take the same
  filters.
- Resizable columns: a bar shows in the gap between two columns side by side; drag it to share the width between
  them, double-click it to give every column of the row the same width again. Widths are kept with the page, shared
  with everyone editing it, and ignored on a phone, where columns are one under the other. Columns are a little
  further apart, for the bar. The import from other tools keeps the widths of resized columns.
- Gallery cards size: small, medium or large (in "Properties"). There are as many cards in a row as fit in the width
  of the database, so a gallery in a narrow column shows fewer, smaller cards.
- Command palette: Ctrl+K (⌘K) still finds pages, and the same box now lists actions too, with their shortcut:
  new page or database (in the open page's space, or another one), quick capture, a subpage, go to Home,
  Notifications, All pages, Graph, Trash, My account or Administration, theme and language, and the open page's own
  actions (share, favorite, comments, history, full width, duplicate, move to, copy link, export, print). Typing ">" first
  lists actions only; matching ignores accents, and the most recently used actions come first. With nothing typed,
  the saved searches are listed under the actions.
- Code blocks are coloured by their language: choose it from the menu above the block (searchable, about 35
  languages), or leave it on "Auto" and the language is guessed as you type. "Plain text" turns colours off. A copy
  button and a "Wrap lines" switch sit next to it; long lines otherwise scroll sideways. Each language is downloaded
  the first time a block uses it, so pages without code load nothing more. Tab indents inside a code block. Public
  pages show the colours too, and blocks imported from other tools or from Markdown keep their language.
- Mermaid diagrams: `/mermaid` adds a diagram, and any code block set to "Mermaid" (or imported with that language,
  from Markdown fences or other tools) draws it under its source. The source shows while the cursor is in the block
  and hides when you leave it, leaving the diagram alone; click the diagram or "Edit" to change it. The drawing
  follows typing, keeps the last good one while the source has a mistake, and says on which line the mistake is.
  Flowcharts, sequence, class, state, Gantt, pie and the other Mermaid diagrams work, in the light and dark themes.
  Public pages show the diagram only, and printing puts the diagram on paper instead of its source. The library is
  downloaded the first time a page shows a diagram, and runs in strict mode (no HTML nor scripts in labels).
- Print and save as PDF, from the page menu ("…") or with Ctrl+P (⌘P): only the page is printed, without the
  sidebar, buttons or handles, on white even with the dark theme. Toggles are open, databases show all their rows
  (not only the first batch) and only the view shown, rows and blocks are not cut across two sheets, and the address
  of links is written after them. A new sheet can start before each heading 1, or each heading 1 and 2. The PDF is
  made by the browser ("Save as PDF" printer), so nothing more runs on the server.
- Date range filters: "is between" picks a first and a last day on a calendar, and "is relative to today" follows
  the current date (this week, this month, this year, the past 7 days, the next 2 months…). "Is", "is before",
  "is after"… also show a calendar.
- Simpler filters: "+ Filter" opens a searchable list of columns and adds a chip above the rows (Date: This week,
  Amount: > 100…). Click a chip to change its condition and value, in a small panel that opens smoothly. Chips all
  apply together; rules combined with "and" / "or" live in the advanced filter, at the bottom of the same list.
  Filters made by earlier versions show up as the advanced filter.

### Changed

- The gallery looks closer to what other tools show: wider covers, titles on up to two lines, softer cards, and a
  "New page" card as tall as the others at the end.

### Fixed

- Locking a page or a database in the desktop app didn't lock it on the server after the sync (unlocking did).
- Activity log: lines written in the same millisecond (a group taken out of a page right before someone is taken out
  of the group…) could be listed in either order. Their ids now follow the order they were written in.
- Clicking a block's dots to open its menu emptied the page (since equations came in, not in a released version).
- In a subpage, the breadcrumb showed the internal code of a parent page's uploaded image icon instead of the image.

## [3.6.0] - 2026-11-12

### Added

- Moving pages between spaces, with their subpages: drag a page onto another space's tree or onto its name in the
  sidebar, or choose the space in "Move to…" (right click). Handy to sort a Notion import, or to write a draft in
  your personal space and share it by moving it into a shared one. A confirmation says who will gain or lose access;
  content, history, attached files, comments, direct shares and public link are kept. Only owners and editors of
  both spaces can do it. A later Notion import keeps updating moved pages where they are, and leaves alone those its
  author can no longer edit. The desktop app follows moves made on the server (it refuses them in synced spaces).
- Status columns: one choice among options sorted into three categories (To do, In progress, Done),
  starting with Not started / In progress / Done. Options can be renamed, recolored, added to any category or moved
  to another; filters, sorts, groups, boards and charts follow the categories' order. A board picks a status column
  first. The Notion import keeps status columns and their categories (they used to become select columns), and
  turns the ones an earlier import made into selects back into status columns.
- "Last edited by" columns: who changed the row last (a cell, its title or its content), else its author.
- ID columns: rows are numbered 1, 2, 3… in the order they were created, with an optional prefix (TASK-12). New and
  duplicated rows get the next number; a number is never given twice.
- Phone columns: the number is a link that calls it.
- Percent columns can be shown as progress bars.
- The Notion import brings these too: phone numbers, IDs (with their prefix and numbers) and "Last edited by" (when
  the person has an account here), instead of texts or nothing. A new import upgrades the columns an earlier one
  imported as texts.

### Fixed

- Editing a database row template through the API (`PATCH /api/databases/:id/rows/:templateId`) answered with an
  error 500, although the change was saved.
- The map block (Map plugin) showed "Access blocked" instead of OpenStreetMap's tiles: they are now requested with
  the site's address, as OpenStreetMap's tile usage policy asks.

## [3.5.0] - 2026-11-11

### Added

- Repeating to-dos: "Repeat" in a to-do's block menu (every day, week, two weeks, month, year, or on chosen days).
  Checking it moves the first date written in it to the next time it is due, keeping its reminder; it stays checked
  until that day, then unchecks by itself. A loop after the text shows that it repeats.
- Automations on a schedule: every N days, weeks (on some days) or months (on a day), at a time in a time zone,
  from a day and until an optional last one. Their steps add rows, create pages or call webhooks. A time missed
  while the server was off still runs once, within a day.
- Formulas in automation and button steps: `{{= dateAdd(prop("Due"), 1, "weeks")}}` is computed as a formula column
  of the row would be. A task can repeat: when its status becomes Done, move its due date on and set
  the status back. A formula that fails stops the steps, with its message in the automation's runs.
- Videos in pages (`/video`): a YouTube, Vimeo, Dailymotion, Loom, PeerTube, Twitch or Google Drive link plays in
  the site's own player (YouTube's without cookies until played), and a video file (MP4, WebM) uploaded or dropped
  in a page plays in the browser's. A video link pasted alone on an empty line becomes a video. Notion videos are
  imported as videos, and attached files can be played from any point (HTTP ranges).
- Images open full screen when clicked, in pages, columns and public pages: arrows, swipe or the keyboard go through
  the page's images, a click shows a large image at full size, Esc closes. Alt+click still selects the image.
- A desktop app for Windows, macOS and Linux (`apps/desktop`, built with Tauri): type the address of a Nootion
  server, keep several servers and switch between them from the menu. It reopens the last server at start, keeps you
  signed in, and opens links in the default browser. Its installers are attached to each release.
- The desktop app can also keep a Nootion space on the computer, with no server: "On this computer" starts Nootion in
  the background and signs in at once, without an account to create.
- Sync between the desktop app and a Nootion server: link spaces of a server from *Sync*, and they stay on the
  computer, usable without a connection, with changes from both sides merged (latest change of each field and cell,
  page text merged). Attached files and comments come along, with their authors.

### Changed

- The Notion import's report lists what was imported differently, line by line: the page or database, the column or
  block, the file's name, and a link to it in Notion, to check everything before deleting the Notion workspace. The
  list can be downloaded as a CSV file.

### Fixed

- Files linked from another site in a Notion file column showed a missing message in the import report.
- The block handle no longer covers a callout's emoji.
- The map block (Map plugin) showed "Access blocked" instead of OpenStreetMap's tiles: they are now requested with
  the site's address, as OpenStreetMap's tile usage policy asks.

## [3.4.0] - 2026-11-10

### Added

- Formulas speak Notion 2: lists `[1, 2, 3]`, method calls (`prop("Name").upper()`), variables with `let()` and
  `lets()`, and `map`, `filter`, `find`, `findIndex`, `some`, `every` and `sort` with `current` and `index`. A
  relation's pages give their columns with `current.prop("…")`, for example
  `prop("Invoices").filter(not current.prop("Paid")).map(current.prop("Total")).sum()`. New functions: `at`,
  `first`, `last`, `reverse`, `unique`, `flat`, `includes`, `split`, `median`, `test`, `match`, `replaceRegex`,
  `replaceAllRegex`, `repeat`, `padStart`, `padEnd`, `name`, `sign`, `cbrt`, `exp`, `ln`, `log10`, `log2`, `week`,
  `fromTimestamp`, `dateRange` and `id`, plus the constants `pi` and `e`. The Notion import keeps these formulas
  as formulas instead of freezing their values (only `link()` and `email()` still are).
- Two-factor authentication: in the account settings, signing in with a password can also ask for a 6-digit code
  from an authenticator app (Microsoft Authenticator, Google Authenticator, 2FAS, Aegis…), set up by scanning a QR
  code. Ten single-use recovery codes sign in when the phone is lost, and can be renewed. Administrators see who
  has it on and can turn it off for someone who lost both. Signing in through SSO is not affected.
- API tokens can read and write comments and set recurring templates, as [docs/API.md](docs/API.md) said they
  could: `/api/pages/:id/comments`, `/api/comments/…` and `/api/pages/:id/recurrence`. So can they change, pause and
  delete automations, list the icons and read and fill the inbox (with a token that reaches the personal space).
  An automation saved with a token can only add rows or pages in the spaces the token reaches.
- Documentation: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (how the code is laid out), a "Securing your
  instance" chapter in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), linking accounts in [docs/SSO.md](docs/SSO.md),
  webhooks and the local network in [docs/BUTTONS.md](docs/BUTTONS.md), hotfixes and image publishing in
  [CONTRIBUTING.md](CONTRIBUTING.md), features grouped by theme in the README.
- Plugins get `nootion.net.request`, an http(s) request that refuses the server's own network unless allowed.
- "What's new" window: after an update, each person sees the release notes of the versions they haven't seen yet,
  once, taken from this changelog (shipped in the image, so it works without internet access). New accounts don't
  get it, nor development builds.
- Database rows have a menu: a right click on a row (or a click on its ⋮⋮ handle) opens a menu to add it to
  the favorites, change its icon, open it (here or in a new tab), copy its link, duplicate it (Ctrl+D) and move it
  to the trash (Del), with a search field and when it was last edited. With several rows selected, the menu
  duplicates or trashes all of them. On hover, a "+" on the left of a row adds a new row right below it, and the ⋮⋮
  handle drags the row to reorder it (in a view without a sort; in a grouped table, dropping it in another group
  changes its group). The table shows each row's icon before its title.
- "Test management (QA)" plugin, off by default: test cases, test runs and results as in TestRail or Qase, kept in
  four ordinary databases (test cases, products, test runs, results) that the "/test run" block creates in one
  click. A run takes some suites and priorities, and can cover several products at once (PC, Xbox, PlayStation…):
  the block shows a grid of cases and products where each result is set with a click or the keys 1 to 5, with a
  comment, a ticket, who tested it and when. Tickets can be Azure DevOps work items, given by their number:
  the block links to them and shows their title and state. See [docs/QA.md](docs/QA.md).
- "Map" plugin, off by default: the "/map" block (`/carte`) shows the rows of a database as pins on an OpenStreetMap
  map, from a "Place" column (a new column type holding coordinates) or from latitude and longitude columns. It
  creates a "Places to visit" database in one click, searches addresses, towns and monuments (Nominatim), adds a
  place where one clicks or from a search, moves a pin by dragging it, shows only some statuses, goes to the user's
  position, lists the nearest places within a chosen distance, and opens in full screen. Each pin links to its row
  and to directions. See [docs/MAP.md](docs/MAP.md).
- Plugins can ship files (a library, styles, images) in an `assets/` folder, served at
  `/api/plugins/<id>/assets/…`.
- Plugin blocks receive `pageId`, the page they are in (null on public pages).
- Drawing block (`/drawing`, `/dessin`), like a sketch in Google Keep or a small Miro board: pen, highlighter,
  line, arrow, rectangle, ellipse, eraser, select and move, 10 colors (dark mode included) and 4 thicknesses, undo
  and redo (Ctrl+Z / Ctrl+Shift+Z). The drawing is saved with the page, scales to the width of the screen and its
  height can be changed by dragging its bottom edge. The whiteboard button opens it in full screen, on a canvas with
  no edges: move around with two fingers, the middle button, Space + drag or the hand tool, zoom with Ctrl + wheel or
  a pinch. On a phone, a finger scrolls the page and draws on the whiteboard; a pen draws everywhere. A drawing can be
  downloaded as SVG, and the Markdown export includes it as an image.
- Text boxes in drawings: with the T tool, click where the text goes and type (Enter for a new line, Escape or a
  click elsewhere to finish). The color and thickness set its color and size; click a text with the T tool, or
  double-click it, to change it, and move it with the selection tool. The text of drawings is found by the search.

### Fixed

- Notion import: "Import again" can also import the pages that didn't change in Notion, so that pages imported
  by an older version get what the import does better now (columns side by side, covers…). Image icons are
  copied as custom icons instead of being left out. A callout keeps every block inside it (headings, lists, links
  to pages), not only its paragraphs, and stays without an emoji when it has none in Notion; its paragraphs are
  shown one under the other instead of side by side.
- The export of the personal space was always named "Espace personnel", whatever the language.
- Dragging inside a widget of a page (the map) up or down follows the pointer again: the block handle used to give
  the whole page a false pointer position while it was over a widget.
- The handle left of a drawing, a widget or a database placed inside a to-do or a list stays on that block when the
  pointer moves towards it, instead of jumping to the to-do around it.
- The block handle follows the page when it scrolls, instead of staying beside another block (in an empty column,
  for instance).
- In columns, the handle of a line of text stays on it when the pointer is on its first line or moves towards the
  handle, instead of jumping to the whole columns block.

### Security

- Link previews ("Embeds" plugin) could be pointed at the server's own network with an IPv6 form of a local address
  (`http://[::ffff:7f00:1]/`). Local addresses are now recognised however they are written, and the address is
  checked as the connection is made (so a name can't change between the check and the request).
- Button webhooks no longer call addresses of the server's local network, unless an administrator allows it in
  **Administration › Security** (the button editor says which applies). On a public form, the answers can't change
  the server a webhook calls, and people without an account aren't told why a webhook failed.
- A personal API token limited to some spaces could list the pages of the user's other spaces through
  `GET /api/pages/all` and `GET /api/pages/graph`. Both now stay within the token's spaces.
- The server refuses to start in production with the example `APP_SECRET` of `docker-compose.yml`, which now reads
  `APP_SECRET`, `APP_URL` and `TZ` from a `.env` file next to it (copy [`.env.example`](.env.example)). An existing
  `docker-compose.yml` keeps working as it is.
- Single sign-on: an e-mail address the provider marks as not verified no longer links an existing account or makes
  a new one. Linking existing accounts by their address is now a setting of the SSO administration (on by default),
  with a warning about when to turn it off. The page opened after signing in is checked more strictly.
- Security headers on every answer (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS over
  HTTPS) and a Content-Security-Policy for the interface: only scripts served by Nootion run. Public pages and forms
  can still be shown inside another site. `CONTENT_SECURITY_POLICY=off` leaves the policy out.
- `X-Forwarded-*` headers are only believed from a reverse proxy on the server itself or its private network, so a
  visitor can't choose the address the sign-in limit counts. `TRUST_PROXY` changes this (see
  [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).
- An account that got twenty wrong passwords in fifteen minutes has to wait, wherever the attempts come from.
- The user directory no longer gives every account's name and e-mail address to everyone: people see those they
  work with (members of their shared spaces, people of the pages shared with or by them). Someone else is added to
  a page or a space by typing their exact e-mail address. Administrators still see everyone.
- Updated nodemailer (6 to 10), drizzle-orm and @fastify/static, which had known vulnerabilities. CI now runs
  `pnpm audit` on what ships in the image, and Dependabot proposes updates every week.
- "Link" cells refuse addresses that run code (`javascript:`, `data:`…) and only link web, mail and phone addresses.

## [3.3.0] - 2026-11-03

### Added

- The sidebar can be resized by dragging its right edge (from 200 to 480 pixels, remembered per
  browser); clicking the edge puts it away. With the keyboard: focus the edge, then the arrows.
- A click on the dots left of a block opens its menu: turn it into another kind (text, headings,
  lists, to-do, quote, callout, code), duplicate, move up or down, comment or delete it, with a search box.
  Ctrl+D duplicates the block the cursor is in, and Ctrl+Shift+Up/Down moves it.
- Blocks can be colored from their menu: the text, or the background, in nine colors (dark mode included).
- "Copy link to block" in the block menu: the link opens the page scrolled to the block, which is shown for a moment.
- The block menu says who last edited the block, and when.

## [3.2.1] - 2026-11-03

### Fixed

- Drop-down lists (roles, view settings…) are readable in dark mode on Windows: their options were light text on a
  white background.
- Opening a page no longer shows a scrollbar for a split second, shifting the content sideways.

## [3.2.0] - 2026-11-03

3.1.0 was tagged on the code of 3.0.0 by mistake: its changes come with this version, listed below.

### Added

- Single sign-on (SSO) with any OpenID Connect provider (Microsoft Entra ID, Google Workspace, Okta, Keycloak…),
  set in Administration > Single sign-on: "Sign in with Microsoft" on the sign-in page and on invitations, existing
  accounts linked by their address, new accounts for invited people, some domains or everyone, sessions limited
  to 12 hours by default, and passwords that can be turned off (except for administrators).
  SCIM lets the provider create accounts, keep them up to date and disable people who leave. See
  [docs/SSO.md](docs/SSO.md).
- The version running shows at the bottom of the sidebar. When a newer release is out, administrators see a ⚠ next
  to "Administration" and a notice in Administration with a link to what's new, which they can hide until the next
  release; "Check now" looks right away. `UPDATE_CHECK=false` turns the check off.
- E-mail, set by administrators in Administration > E-mail, through an SMTP server or Resend, with a test e-mail:
  - reminders, mentions and comment replies are also sent by e-mail; each user picks which in My account;
  - an invitation made for an address is sent to it;
  - "Forgot your password?" on the sign-in page sends a link (valid an hour, once) to choose a new password.
- A demo page, "Discover Nootion", given to each new user on their first visit: every kind of block, a "Projects"
  database with its six views, a subpage and all the widgets, filled with made-up data. It is an ordinary page to
  delete; "Create the demo page" in My account makes a new one. `DEMO_PAGE=false` turns it off.
- Widgets in the "/" menu, for dashboards and home pages:
  - Chart: the rows of a database view by status, month, person… as bars, columns, a line or a donut, counting rows
    or adding up a number column.
  - Progress bar: of the year, month, week or day, of the rows checked in a database, or towards a goal of your own.
  - Countdown to a date and time, ticking every second.
  - Pomodoro timer, with short and long breaks, a chime, and the time left in the tab's title.
  - Habit tracker: a grid of days as on GitHub, with the current streak; tick today in one click.
  - Clock (any time zone) and weather with the next days' forecast (from Open-Meteo, asked by the browser).
  - Quote of the day, from a set of classics or from a database of your own.
  - Image carousel, with uploaded images or addresses, changing on its own or by hand.
- The page's top bar tells when it was last edited ("Edited at 14:32", "Edited yesterday at…", the full date on
  hover), and shows "Saved" for a moment once your changes are on the server.
- Date ranges and times in databases: the date editor has an end date and an "Include time" switch, for
  things that last several days or have a start and end time. The calendar shows them as one bar across the days,
  with the start time on the first day and the end time on the last ("14:00–15:00" when on one day).
- "All pages" in the sidebar: every page and database you can open, with where it is, who made it and when it
  changed, to search by title, filter by kind or space, and sort.
- "Graph" in the sidebar, as in Obsidian: every page as a dot, with lines for the links and mentions between pages
  (dotted for subpages). Hover a page to light up its links, click to open it, zoom and drag to look around.
- The sidebar can be put away: « at its top, or Ctrl+\ (⌘\ on a Mac). It then shows over the page while
  the menu button or the left edge of the window is hovered; a click on the menu button keeps it open again.
- A new icon picker: every emoji, by category, with a search in your language, recent ones and "Random"; and your
  own images ("Custom" tab), uploaded once and shared by everyone on the server.
- Nicer to-do boxes: a bit bigger, blue with a check that pops in when checked, and the line through
  the text fades in.
- Block handles in the editor: hovering a block shows "+", which adds a block below it and opens the
  "/" menu, and the dots, which move the block (or a list item) by dragging, or select it with a click.
- A menu on each page of the sidebar, opened by right-clicking it or with its "…" button: add to favorites, copy
  link, duplicate (with its subpages), rename, move to another page, move to the trash, open in a new tab.

### Fixed

- "Saving…" above the editor only shows when a save takes more than a second and a half (a slow connection),
  instead of flashing at each change.
- The sidebar shows the pages others add, rename, move or delete in a shared space (or share with you) right away,
  without reloading the page.
- On phones, the bottom of the sidebar (My account, Administration) no longer hides under the browser's toolbar;
  My account also links to the administration for administrators.

## [3.1.0] - 2026-10-31

Tagged on the code of 3.0.0 by mistake; its changes are in 3.2.0.

## [3.0.0] - 2026-10-31

### Changed

- Moving a page moves its link with it: out of the old parent page, to the end of the new one.
- Calmer interface: dialogs fade and rise in, and fade out when closed; menus and popovers pop in; pages fade in
  when you move between them; buttons respond to a press. Everything is off when the system asks for reduced motion.
- Dialogs put the cursor in their first field, and Escape closes them even when the focus is elsewhere.

### Added

- Google Calendar without the administrator: when no OAuth client is set in Administration, each person can paste
  their own Google OAuth client in the block (the redirect URI to authorize is shown there).
- Plugins can add column types to databases: the plugin draws and edits the cells, which keep a text that filters,
  sorts and exports like one. The new built-in **Ratings** plugin (off by default) adds a "Rating" column of one to
  five stars.
- Automatic backups (Administration): the full backup every day or every week at a set time, to a folder of the
  server (a NAS share) or a WebDAV folder such as Nextcloud, keeping the last N copies. "Back up now" tries it at
  once, and the page shows how the last one went.
- Mention people in a page: type "@" and their name. They get a notification (in the app, and on their devices) if
  they can read the page, listed with the comment ones in "Notifications".
- "/table of contents": links to the page's headings, kept up to date, that scroll to them.
- Quick capture: "Quick capture" in the sidebar, or Ctrl+Alt+N (⌘⌥N on a Mac), drops a note in your inbox, a page of
  your personal space made for it. The first line is the title. The installed app also takes what you share to it
  from other apps (a link, a text), and has a "Capture" shortcut on its icon. File a note by moving it, from the
  sidebar or its menu. Agents can add to it too (`capture_to_inbox`).
- Recurring templates ("Repeat" on a template): make a new page from a page template, or a new row from a row
  template, every N days, on some days of the week, or on a day of the month, at a chosen time. New pages go in a
  page of your choice; new rows can get the day in a date column. The template shows when it runs next.
- Database automations ("Automations" above a database): when a row is added, when a column changes (or takes a
  given value), or when a date arrives, run steps on the row, the same steps as buttons. For example "Status set to
  Paid → fill in the payment date with today". They can be paused, and their last runs are listed with any error.
- Comments: select text and comment on it, or comment on the whole page, from the comments panel. Threads have
  replies, can be resolved and reopened, and follow their passage as the page is edited. People with the
  "commenter" role can take part. Type "@" to mention someone: they get a notification, as do the others in the
  thread when it gets a reply. "Reminders" in the sidebar becomes "Notifications" and lists them too.
- A new subpage gets a link at the end of its parent page (from the sidebar, the API, the MCP server
  or a button). It is an ordinary link: remove it if you don't want it.

## [2.0.1] - 2026-10-30

### Fixed

- Nootion opened at a plain http address (e.g. `http://nas.local:3002`): inserting a button, calendar or columns
  block, adding options to a column and copying links no longer fail (the browser only offers `crypto.randomUUID`
  and the clipboard API on https or localhost).

## [2.0.0] - 2026-10-30

### Added

- Google Calendar plugin: syncs a database with a Google calendar, both ways, every minute (`/google calendar`):
  rows with a date become events, and events created, moved or deleted in Google change the database. Each person
  connects their own Google account (OAuth; the administrator creates the OAuth client once). See
  [docs/GOOGLE_CALENDAR.md](docs/GOOGLE_CALENDAR.md).
- "My account › Connected services" lists each person's accounts on other services used by plugins (Nextcloud,
  Google Calendar), with a button to disconnect them. Plugins add theirs with `connectedAccount`.
- Plugins: `request` (call Nootion's API as a user, with their rights), `redirect` and `appUrl`.
- Nextcloud plugin: each person connects their own Nextcloud account (Nextcloud's login page, or an app password),
  then picks files to copy into a page (`/nextcloud`) or a "File" column, or inserts a link that opens a file or
  folder in Nextcloud (`/nextcloud link`). Browse folders, search by name, thumbnails. App passwords are stored
  encrypted and revoked on disconnecting. See [docs/NEXTCLOUD.md](docs/NEXTCLOUD.md).
- Plugins: `userSecrets` (encrypted data per user, such as an account on another service), `attachments.create`
  (attach a file to a page), `binary` (send an image from a route), and in the browser `registerFileSource`
  (another place to pick files from, offered in the "/" menu and in "File" columns) and `ui` (the app's dialog
  and buttons). See [docs/PLUGINS.md](docs/PLUGINS.md).
- Buttons: a block in pages (`/button`) and a column type in databases that run steps when clicked: add a row to a
  database, change the current row, create a page (from a template or not), open a page or a link, call a webhook.
  Steps use variables (`{{today}}`, `{{user}}`, `{{row.<column>}}`, `{{form.<field>}}`…) and run with the rights of
  the person clicking. A button can first open a form (text, number, date, choice, checkbox, person), and that form
  can get a public link to collect answers from people without an account. See [docs/BUTTONS.md](docs/BUTTONS.md).
- MCP server: Claude or another AI assistant can search, read and write pages, and create, query and fill
  databases, as you, within the spaces you choose and read only or read and write. On claude.ai and Claude's apps,
  Nootion is added as a custom connector: Claude opens a Nootion page where you choose its spaces and access
  (OAuth 2.1). Claude Code and other agents can use a personal token. See [docs/MCP.md](docs/MCP.md).
- Versions of a page written through the API or by an agent are marked with the token's name in the page's
  history ("via Claude"), and "My account" lists what apps and agents changed.

## [1.2.0] - 2026-10-30

### Added

- Favorites: a star in each page's header adds the page to a "Favorites" section at the top of the sidebar
  (also in the phone drawer). Favorites are per user, reordered by drag and drop, and a page dragged from a tree
  onto the section is starred. Pages in the trash or no longer shared with the user are hidden from the list.
- Cover images: a banner at the top of a page or database, from an uploaded image, an image link or one of six
  built-in gradients. Images are repositioned by dragging them up or down. Covers show on public links, and the
  Notion import brings them in (Notion's own files are copied, links are kept).
- Toggle blocks and toggle headings ("/" menu): each reader opens and closes them without changing the page for
  others. Columns: blocks side by side in 2 or 3 columns, one under the other on phones; Backspace in an empty
  column removes it. The Notion import keeps toggles and columns, and the Markdown export writes toggles as
  `<details>`.
- The "/" menu also finds commands by their name in the interface language.
- New database views: list (one line per row), gallery (cards topped by the row's cover or the first image of its
  page) and calendar (month or week, rows placed on a date column, dragged to another day to change their date,
  date ranges shown on every day, "+" on a day to add a row on that date).
- Timeline view: rows as bars from their start date to their end date, by days, weeks or months. Bars are dragged
  to move them and by their ends to change the start or the end (on phones too); a row without a date gets one by
  clicking on its line.
- Calendar block ("/" menu): the dated rows of one or several databases on one month or week calendar, each
  database in its colour and with its date column. Rows are dragged to another day, "+" adds a row in the chosen
  database, and readers only see the databases they can open. "Subscribe" gives each user a private, read-only
  iCal link (renewable, can be turned off) for phone and desktop calendars. Public links show the databases they
  publish.
- Personal home page, opened at sign-in and from "Home" in the sidebar: a greeting, then widgets each user
  arranges like blocks of a page ("/" to add one, drag to reorder): recently visited pages (cards with their
  cover), favorites, upcoming events of chosen databases (next 7 to 90 days), and the first rows of a database view
  (a checkbox column can be ticked from there). It is an ordinary page underneath, so any other block works too.
- Templates. Row templates ("Templates" in a database's toolbar): content and values that new rows start with, edited
  like a row, one of them used for every new row if chosen. Page templates ("Use as a template" in a page's menu):
  an empty page offers them, and the copy brings the template's content, icon, cover, subpages and databases (with
  their columns, views and rows), and attached files.
- Page history (clock button in a page's header): versions are kept as the page is edited (every 10 minutes at
  most while people type, and when the last of them leaves), with who edited. Each version shows what changed
  (added lines in green, removed ones struck in red) or the page as it was, and can be restored; the current
  content stays in the history. All versions of the last day are kept, then one a day for a month, then one a week.
- Backlinks: "Linked from" at the bottom of a page lists the pages that link to it or mention it (with the
  sentence around the link), among those the reader can open.
- Search inside attached files: the text of PDFs, of images and scanned PDFs (OCR, French and English) and of text
  files is read in the background when they arrive, existing files included. Search finds them by their words or
  their name; the result opens the page holding the file, with a link to the file itself. The Docker image now
  includes poppler and tesseract (`OCR_LANGS` sets the OCR languages).
- Dates in plain words: typing "@" followed by a date in French or in English inserts it in the text, whatever the
  interface language: `@demain 9h`, `@tomorrow at 2pm`, `@vendredi`, `@next monday`, `@dans 3 jours`, `@in 2 weeks`,
  `@15 novembre`, `@nov 15`, `@15/11` (`11/15` in English), `@2026-11-15`… A date shows as "Tomorrow at 9:00 AM" and
  opens to change its day, its time and its reminder. The Notion import brings Notion's dates in, search finds pages
  by their dates (`2026-11-15`), and the Markdown export writes them as such.
- Reminders: a date can remind the person who set it (`@rappel demain 9h`, `@remind friday`, or from the date itself),
  at the time or some minutes, hours or days before (9:00 for a day without a time). "Reminders" in the sidebar lists
  them, with the number of those due; each is marked as done from there. The app shows a notification when one falls
  due, and devices where "Get notifications on this device" is turned on receive it even with the app closed (Web
  Push; needs HTTPS, and on iPhone the app added to the home screen).
- REST API with personal tokens ("My account › API tokens"): each token is limited to some spaces, read-only or
  read and write, and can expire; it is shown once, and the list shows when each was last used. With a token,
  scripts and apps read and write pages (content as Markdown or as the editor's JSON, changes shown live to people
  editing), query databases (filters, sorts, pages of results; columns and options named by their names), add and
  change rows, upload files and search. Tokens can't touch the account, sharing, public links or the
  administration. Documented in [docs/API.md](docs/API.md).

### Fixed

- French interface: a few labels were not translated (column menu, filters, code button, plugins page, one
  server error), and wording is now consistent ("base" rather than "database", "agrégation" rather than "rollup").
- The "Write, or type /" hint stayed on empty lines after the cursor had left them.

## [1.1.0] - 2026-10-29

### Mobile

- Installable app (PWA): manifest, icons, service worker that keeps the app's shell available.
- Phone layout: the sidebar opens as a drawer, page headers stay at the top, smaller margins.
- Editing toolbar above the keyboard on touch screens: "/" menu, bold, italic, link, heading, lists,
  indent and outdent, move a block up or down, undo and redo.
- Database tables show as cards on phones; a new row opens at once to fill it in.
- Menus fit the screen and the space left by the keyboard.

### Offline

- Pages already opened on a device open and can be edited without network; their content is kept in the browser
  and merged with others' changes when the connection comes back.
- Database cells, page titles and icons changed offline are queued and sent in order once back online.
- Badge showing the offline state, the changes waiting and those the server refused.
- Signing out removes the offline copy of the account from the device.

### Account and data

- "Import" section in "My account", presenting the ways to bring data in (Notion, CSV / JSON, backup).
- "Empty a space": deletes every page and database of a space one owns, trash included.
- "Delete my account": deletes the account, its personal space and the shared spaces only it is in.
  Refused while the account is the last administrator or the only owner of a space others use.

### Import from Notion

- "Import from Notion" in "My account" › "Import": imports the pages and databases shared with a Notion integration into a space.
- Page tree, emoji icons, text with its formatting, lists, to-dos, quotes, callouts, code, tables, images and files
  (copied to Nootion), mentions and links between pages.
- Databases with their columns (select options, number formats, people matched by email), rows and their content,
  two-way relations, rollups and formulas translated to Nootion's formula language.
- Formulas Nootion can't compute keep their values in a text column; a report lists them along with what was
  imported differently (toggles shown open, columns put one under the other…).
- Importing again brings in what changed in Notion without creating duplicates. The integration secret is stored encrypted.

### Fixes and documentation

- Database tables show one line above the column headers instead of two.
- File sizes are shown in the interface's language.
- The deployment guide is no longer specific to TrueNAS: it describes running with Docker Compose on any host.

## [1.0.0] - 2026-10-29

First public version.

### Accounts and sharing

- Administrator account created at first launch, invitation links, admin / member roles.
- Private personal space for each user and shared spaces (owner, editor, commenter, viewer).
- Pages private by default, sharing a page with a user, revocable read-only public link.
- English and French interface, chosen when creating the account and changeable in "My account".

### Pages

- Block editor with "/" commands, real-time collaborative editing, attached files, links between pages.
- Page tree with drag and drop, icons, trash with restore.
- Full-text search in titles and content (Ctrl+K or ⌘K), accent-insensitive.

### Databases

- Typed columns (text, number, amount, percent, date, selects, checkbox, link, email, person,
  files, automatic dates and author).
- Calculations under columns, one-way or two-way relations, rollups.
- Formulas with live checking.
- Table and board views, each with its own filters, sorts, groups and columns.

### Plugins

- SDK to add blocks, API routes, scheduled tasks and formula functions, with translatable manifests.
- "Embeds" plugin included (`/embed`: YouTube, Vimeo, Spotify, Google Maps, Figma, link previews).

### Data

- Markdown (.zip), CSV and JSON export, CSV import, full backup download.
- Single Docker image (amd64 and arm64), data in `/data`, migrations applied at startup.

[5.0.1]: ../../releases/tag/v5.0.1
[5.0.0]: ../../releases/tag/v5.0.0
[4.4.0]: ../../releases/tag/v4.4.0
[4.3.1]: ../../releases/tag/v4.3.1
[4.3.0]: ../../releases/tag/v4.3.0
[4.2.0]: ../../releases/tag/v4.2.0
[4.1.0]: ../../releases/tag/v4.1.0
[4.0.0]: ../../releases/tag/v4.0.0
[3.6.0]: ../../releases/tag/v3.6.0
[3.5.0]: ../../releases/tag/v3.5.0
[3.4.0]: ../../releases/tag/v3.4.0
[3.3.0]: ../../releases/tag/v3.3.0
[3.2.1]: ../../releases/tag/v3.2.1
[3.2.0]: ../../releases/tag/v3.2.0
[3.1.0]: ../../releases/tag/v3.1.0
[3.0.0]: ../../releases/tag/v3.0.0
[2.0.1]: ../../releases/tag/v2.0.1
[2.0.0]: ../../releases/tag/v2.0.0
[1.2.0]: ../../releases/tag/v1.2.0
[1.1.0]: ../../releases/tag/v1.1.0
[1.0.0]: ../../releases/tag/v1.0.0
