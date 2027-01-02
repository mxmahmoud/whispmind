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
patch number. One with larger new functions of Whispmind's own may take the next minor number (see
[CONTRIBUTING.md](CONTRIBUTING.md#releases)).

## [6.8.0] - 2027-01-02

Whispmind 6.8.0 holds most of Nootion's release 6.5.0 and of what came after it, written anew; view tabs that show
another database are not in it yet. The settings have much less text. The first entry under "Fixed" is a reason to
update soon. The number is Whispmind's own, for larger new functions.
[Nootion's notes](https://github.com/btronquo/Nootion/blob/6428fa7afa28561627e6922c6a541e66449b1ab8/CHANGELOG.md#650---2027-01-01)
say more about its release.

What to know before upgrading: make a backup of the data folder, and update the server first, then the desktop apps.
Four small migrations run at the first start. Once a space holds a reference to a block, desktop apps older than 6.8.0
stop syncing that space until they are updated, and tabs that are still open ask to be reloaded on the page that holds
it. You can go back to 6.7.1 on the same data folder: nothing is lost, and what is new is there again after the next
update. Until then, the faults mended here are back as well.

### Added

- Blocks: **Move to…** in their menu sends them to another page, and links to them follow. Pasted into a text, such a
  link becomes a reference that shows the block's text.
- Editor: a fourth heading, **Turn into** for several blocks at once, and **Turn into a simple table** for a database.
- Databases: **Apply a template** gives a template to rows that exist, up to 100 at once, and fills only empty cells. A
  column of files can give each row its cover.
- Databases: put the tabs of the views in order, give them icons of their own, and hide the filters with a press on
  **Filter**. There are 27 currencies, and you choose your default one under **My account › Language**.
- Search for exact words in quotation marks, and choose your own shortcuts under **My account › Keyboard shortcuts**.

### Changed

- Settings and plugins show a name and at most one short line; the rest waits behind the **ⓘ** or under **More**. What
  leaves the server, costs or can't be undone stays in sight (docs/PLUGINS.md,
  [#123](https://github.com/mxmahmoud/whispmind/issues/123)).
- On phones, choices, dates and files open from below, and rows as pages. The sections of the sidebar fold.
- Diagrams have a new look (Mermaid 13). The hand-drawn look and most HTML in labels are gone.
- AI agents put a new row at its place in one step, and a thread of comments that one of them resolved says so.

### Fixed

- A link to a hostile web page could hold up the whole server, and so could a calendar or a file made for it. 6.7.1 has
  this fault too: update soon.
- Moving blocks to another page no longer loses what others write in them meanwhile, nor the views of a linked database.
  Views added to a linked database in the desktop app no longer become tabs of the database itself.
- Dates written in words stay when a column becomes a date column, and in CSV files. Before a change of type, you see
  how many values it would erase.
- AI agents: rewriting a section no longer deletes the next one when blocks are indented under that one's heading.

## [6.7.1] - 2027-01-02

Before you update, make a backup of the data folder, as always; afterwards, reload all open tabs.

### Fixed

- Voice chat: turn the microphone off right after speaking, and what you said is answered
  ([#119](https://github.com/mxmahmoud/whispmind/issues/119)).

## [6.7.0] - 2027-01-01

Whispmind 6.7.0 is about a voice chat that answers sooner and that you can interrupt by speaking, and about AI agents
that you connect over MCP. With a speech service, you hear the answer about a second sooner. Agents get a list of tools
less than half as long, and you choose which groups of tools. They change many rows in one step and can take it back,
bring CSV files in and out, repeat templates on a schedule and turn on sub-items. Where your client can do it, you pick
a page yourself, and Whispmind asks you, and not the model, before something that can't be undone. The server speaks
the protocol's current version, 2026-07-28, and the older ones as before. Three faults that 6.6.0 has as well are
mended and are a reason to update soon: they stand first under "Fixed". The number 6.7.0 is Whispmind's own, for a
release with larger new functions: the latest release of Nootion in it is still 6.4.0.

What to know before upgrading: make a backup of the data folder, as before every update. Three small migrations, 0097
to 0099, take a moment. They add columns to API tokens and to download addresses, and change nothing for the tokens
there are. Nobody has to sign in again, and connected apps stay connected, keep all their tools and get the new ones.
After the update, reload all open tabs. The apps of 6.6.0 go on working with the new server. In the voice chat with a
speech service, what you said is sent after 0.7 seconds of silence, earlier than before; if you go on talking, it is
sent once more at the end, which is one request more. The first model for reading aloud decides how soon you hear
something: docs/AI_ASSISTANT.md has the times. An app that you connect anew, and a new API token that may write, begin
with the tools of **Pages and rows**: tick what else the agent needs. While somebody connects an app that identifies
itself by an address, the server loads a small file from there; administrators can turn that off in **Administration ›
Security**.

If you use scripts or AI agents: over MCP, `search` answers `{ "results": [...] }` where it gave a bare list, and all
answers are JSON on one line. `read_page` gives at most 100,000 characters at once unless `maxChars` asks for more, and
`list_pages` answers in parts for a space of more than 1,000 pages. `search` without words and without a filter gives
what changed last, where it found nothing. A refusal no longer begins with "MCP error -32602", and a malformed message
gets other error codes. The list of tools only names large settings; `describe_format` has them whole. In the Markdown
of a page, a date reads `[2027-01-08 09:00](date:2027-01-08T09:00)`, over the API as well; what you write in that form
becomes a date, and texts that were read before are still recognised. Before something that can't be undone, a client
of protocol version 2026-07-28 that can show questions now asks the person, where `confirm` was enough. A run that
nobody watches is refused there: turn on **Works without me** for its connection, under **My account › API tokens ›
Change tools**. Three things need `confirm: true` that went through without it: bringing back a converted column when
rows were changed since (over the API as well), deleting a column that a conversion emptied, and deleting a column or a
choice that only rows in the trash still hold. Clients with a list of pages to pick from load the titles of those
changed last as soon as they connect (docs/MCP.md).

Also for scripts: in the CSV file of a database, a text that looks like a formula has a `'` before it, which a script
has to take away again; JSON has none. With a token, the import of a CSV file finds people only in the spaces that the
token reaches. It leaves out a day that doesn't exist, and answers `400 too_many_options` when a column would get more
than 5,000 new choices. `POST /api/databases/:id/rows/match` gives the values of `patch` under the names they were sent
with (docs/API.md).

Going back to 6.6.0 works, and you don't need that backup for it. Agents lose the new tools there, and a connection
with some groups of tools has all of them. Nobody is asked before what can't be undone, dates in Markdown are words
again, and the three faults at the top of "Fixed" are back as well. Reload all open tabs then.

### Added

- Voice chat: interrupt the assistant by speaking. Turn on **Interrupt by speaking** at the foot of the voice window
  and just start talking: it falls silent and listens. After a noise, a cough or an "okay", it reads on from the
  beginning of the sentence. **Try it** says whether your device hears you over its own voice, and what to do if not.
  It is off at first, is set for each device, and needs a speech service that listens; with the recognition of a
  browser or a phone, a tap interrupts (docs/AI_ASSISTANT.md, [#81](https://github.com/mxmahmoud/whispmind/issues/81)).
- Administration › Plugins › AI assistant: **Try the speech service** says when the first words were there, and not
  only when all was, so that you can put the quicker model first (docs/AI_ASSISTANT.md).
- MCP: before something that can't be undone, Whispmind asks you, and not the model, where your client can show a
  question: "Delete the column “Phone” of “Guests” with 312 values? This can't be undone." So it is with choices that
  rows use, the links of sub-items, views, routines, attached files, a page that goes to another space, and a rewrite
  that would lose charts or files. Only your yes does it. For runs that nobody watches there is **Works without me**,
  under **My account › API tokens › Change tools**. This is a help and no lock: what protects you are the spaces you
  choose, and **Read only** (docs/MCP.md, [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: you choose which groups of tools an agent gets, where you allow an app and with a new API token: **Pages and
  rows**, **Building databases**, **Dashboards**, **Routines**, **Bulk and exchange**. With fewer tools an agent is
  quicker and makes fewer mistakes. New connections that may write begin with the first group, and those there are keep
  all. You can change it at any time under **My account › API tokens**. This is no lock either: over the API, a token
  can do all that its spaces and its access allow (docs/MCP.md,
  [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: "remove the 60 cancelled orders" and "set these 40 to done" are one step each. `trash_page` and
  `restore_from_trash` take up to 100 pages or rows, `add_database_rows` and `update_database_rows` up to 100 rows
  without further preparation. More than ten go to the trash only once that is confirmed, and the answer names them
  (docs/MCP.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: when cells change, the answer says what they held before, so that "undo that" works. What somebody changed since
  is left alone (docs/MCP.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: `import_database` also adds the rows of a CSV file, such as a bank statement, to a database that exists. It can
  be tried first, passes over lines above the headers, says what was left out, and adds columns and choices only when
  asked. `create_database_export` also gives a database or one of its views as CSV or JSON, with formulas worked out:
  the open invoices for a spreadsheet, say (docs/MCP.md, [#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: dates can be written in Markdown, `[Fri 8 Jan](date:2027-01-08)`. A to-do with one is planned for that day and
  shows in **Tasks**. People named in Markdown stay plain text and are told nothing (docs/MCP.md,
  [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: `set_template_schedule` makes a page or a row from a template again and again, such as every Monday at 8, and
  says when it runs next. When it replaces or ends a schedule, the answer has the one before as `previous`. Whoever
  revokes a token is told that the routines and repeating templates set up with it go on (docs/MCP.md,
  [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: `set_database_structure` turns sub-items and dependencies of a database on and off. Off, their links are
  deleted, which has to be confirmed (docs/MCP.md, [#106](https://github.com/mxmahmoud/whispmind/issues/106)).
- MCP: you pick a page yourself, with `@` in Claude Code: one of those changed last, or any other by the words of its
  title. And there are four commands for what is asked often: plan my day, look back on my week, file my inbox, make a
  table from this. They change nothing before you agree, and the agent answers in the language of your account
  (docs/MCP.md, [#107](https://github.com/mxmahmoud/whispmind/issues/107)).
- MCP: agents read long pages in parts: only the headings, what stands under one of them, or so many characters at a
  time. They list what is below a page, such as the notes in your inbox, and go on beyond 50 search results
  (docs/MCP.md, [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `describe_format` tells an agent all that views, widgets, columns and routines can be set to, and how to write
  blocks that Markdown can't say: columns, a countdown, a habit tracker, a button with a form (docs/MCP.md,
  [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: ChatGPT's deep research and company knowledge find the pair of tools that they ask for, `search` and `fetch`.
  Twelve tools also give their answers as objects and say what is in them, for programs and agents of your own
  (docs/MCP.md, [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: the server speaks the protocol's current version, 2026-07-28. Clients of the versions before it are served at
  the same address, as they were (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- MCP: an app may identify itself by an address instead of registering. Such a connection can't be forgotten: after a
  long pause the app asks again, and needn't be removed and added anew. The page where you allow it shows the host of
  that address, and warns you when the access goes to a program on your own computer. The host also stands beside the
  name of the app under **My account › API tokens**. The server loads the small file at that address only for people
  who are signed in, never from a private address, and sends nothing about you or your pages. The switch is in
  Administration › Security, on by default: **Let apps and agents identify themselves by an address**. Off, apps
  register as before (docs/MCP.md, [#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- **My account › AI agents (MCP)** has the steps for Claude, ChatGPT, Gemini, Claude Code, Codex, Gemini CLI, VS Code
  and Cursor, with what has to be typed to copy. The guide says what each needs and what doesn't work, and what an
  agent can't do, and why (docs/MCP.md, [#99](https://github.com/mxmahmoud/whispmind/issues/99)).
- API: `section` and `headings` for `GET /api/pages/:id/content`, `dates=true` for `GET /api/workspaces/:id/pages`,
  `offset` for `GET /api/search`, `previous=true` and `expectedRevision` for a change of a row, the schedules of all
  templates at `GET /api/pages/recurrences`, and more for CSV files in and out (docs/API.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#102](https://github.com/mxmahmoud/whispmind/issues/102),
  [#104](https://github.com/mxmahmoud/whispmind/issues/104),
  [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- API: with `?guard=removal`, deleting a view, a routine or an attached file, merging choices and moving a page to
  another space answer `409` with names and numbers until `&confirm=true` is added (docs/API.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- For plugins: `reuse` for `net.request` keeps the connection for the next request to the same place, for a minute
  (docs/PLUGINS.md).

### Changed

- Voice chat: with a speech service, the answer is heard about a second sooner. What you said is understood while your
  pause still lasts, and the sound is played while it comes (docs/AI_ASSISTANT.md).
- Voice chat: with the browser's speech recognition, the answer comes up to half a second sooner: the pause counts from
  your last word.
- Voice chat: short sentences that come again and again, such as "Done. Say “undo” to take it back.", are asked of the
  speech service only once in ten minutes, and are heard sooner (docs/AI_ASSISTANT.md).
- Voice chat: when the speech service reaches its limit for a minute, the window says in a few words that a voice of
  the device reads until then.
- AI assistant: the server keeps its connections to the AI service and the speech services for a minute, so that a
  question that follows another is answered a little sooner.
- MCP: what an agent is given before your first word is less than half as long as before, and about a fifth for a new
  connection. It helps most where a client loads the whole list of tools, such as editors and local models
  (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93),
  [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: in Claude Code, nine tools of every day are loaded at once. To keep them out, set `"alwaysLoad": false` for the
  server in its configuration (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: `search` answers `{ "results": [...] }` instead of a bare list, and with `nextOffset` as long as there may be
  more. All answers are JSON on one line (docs/MCP.md, [#94](https://github.com/mxmahmoud/whispmind/issues/94),
  [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: `search` without words and without a filter gives what changed last. Until now it found nothing.
- MCP: `read_page` gives at most 100,000 characters at once unless `maxChars` asks for more, and says where to go on.
  `list_pages` answers in parts for a space of more than 1,000 pages (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `read_page` names the linked pages that are in the trash, as `inTrash`, so that an inbox that was filed no
  longer looks as if all were still there. Over the API, `trash=true` for `GET /api/pages/:id/content` does that
  (docs/API.md).
- MCP: "attach this PDF and tell me what is in it" works in one go. `read_attachment` waits up to 8 seconds for a file
  that the server is reading at that moment.
- MCP and API: a date in the Markdown of a page reads `[2027-01-08 09:00](date:2027-01-08T09:00)`, where it was words
  alone. Files that you export keep the words (docs/MCP.md, docs/API.md,
  [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: a client of the new protocol version may keep the list of tools for five minutes. A malformed message gets other
  error codes than before, the text of a refusal no longer begins with "MCP error -32602", and the entry `execution` is
  gone from the list of tools, as it only said what goes without saying (docs/MCP.md,
  [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- Databases: the import of a CSV file finds people only among those you know. Amounts may be written as 1.234,56, and
  days as 31.12.26 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- For scripts: `POST /api/databases/:id/rows/match` gives the values of `patch` under the names they were sent with
  (docs/API.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).

### Fixed

- Databases: a text that begins like a formula stood in an exported CSV file as it was, also in the export of a page or
  a space. A spreadsheet works out such a text when the file is opened, even if a stranger wrote it as the answer to a
  public form, and it could send what stands in the file to somebody else. It has a `'` before it now, which an import
  takes away again; numbers and phone numbers stay as they are. 6.6.0 and the versions before it have this fault: until
  you have updated, look through such a file as text before you open it in a spreadsheet
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Import: a CSV file made for it, with a very long row of spaces in a date column, could keep the server busy for
  hours, so that nobody could work with it. Whoever may import a file could do that. 6.6.0 and the versions before it
  have this fault as well ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Import: a CSV file with hundreds of thousands of different choices could end a small server. Whoever may import a
  file could do that. A column gets at most 5,000 new choices from one file now, and a file with more is refused. 6.6.0
  and the versions before it have this fault as well ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Assistant: where a column gives new rows the day they are added, rows that the assistant adds get the day where you
  are, and not the server's. Agents may name the day ([#116](https://github.com/mxmahmoud/whispmind/issues/116)).
- Assistant: when it said in Arabic that it had noted something, or in any language that it had changed a date, and
  nothing was changed, the app didn't notice. The change is asked for once more now, or the app says what is true
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant: when you asked in a long chat whether something far back in it was noted, the app doubted a "yes" that was
  right. It looks through all changes of the chat now ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Voice chat: a press no longer drops what you are saying while the conversation is busy in another window.
- Voice chat and voice command: "[Music]" and the like, which a speech service may write for a song or a noise, no
  longer count as your words.
- Voice chat: with the language on **Automatic**, sentences of the app such as "Nothing was changed" are said in the
  language you speak ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Voice chat and voice command: after a silence, the beginning of the first word is no longer cut off now and then.
- Databases: a day that doesn't exist, such as 31.02.2027, was kept as a date when a CSV file was imported or a text
  column became a date column. It is left out now ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Databases: a CSV file from Excel on Windows or from a bank keeps its umlauts and accents when you import it in the
  app. Until now each of them became a � for good ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Databases: in a CSV file with semicolons, only numbers get a comma. A text such as the version 1.10 came out as 1,10
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Databases: rows in the trash kept a choice that had been merged into another one, and came back with an empty cell.
  They get the other choice now.
- MCP: bringing back a converted column lost what somebody had changed in it since, over the API as well, and deleting
  one that a conversion had emptied lost what could still be put back. Neither was said. Now an agent is told how many
  rows lose something, and has to confirm it (docs/MCP.md, [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: before a column or its choices go for good, values of rows in the trash count as well, as these rows can come
  back. Until now they were lost without a word (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: when an agent gets a setting wrong, the refusal names it. Attributes that a block doesn't have are named too;
  before, they were taken without a word ([#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: a heading with a date in it can be read and rewritten by its text
  ([#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: refusals about schedules, time zones and imports are in English like all others, and not in the language of the
  person ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: a download address that an agent asked for reaches no more than its connection, and ends with it
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: an import that was only tried no longer shows in the list of what apps and agents changed
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Templates: the schedule of a template names the page that new ones go under only to people and connections that can
  read that page ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- Apps that sign in: the name that an app gives itself is shown without invisible signs, and without those that turn
  the text around ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Apps that sign in: when an app can't be allowed, the page says why, if there is more to say than that the request
  isn't valid ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- The server's log no longer holds the words that somebody searches for.
- Dependencies: zbus 6.12.0 and 5.19.3 in the desktop app for Linux, for RUSTSEC-2026-0752. The app's own code doesn't
  do what that fault needs.

## [6.6.0] - 2027-01-01

Whispmind 6.6.0 is about an assistant that remembers where your notes go, and says only what is so. Notes that you give
one after the other go to the same page, in the form it has, and none is written twice. "Done" means done, a corrected
suggestion takes the place of the old one, and for what only adds something it is enough to say "Apply". Apps and AI
agents that you connect over MCP can do what a day brings: tick off to-dos, read attached files, answer comments,
remind you, and give a task to somebody by name. The voice chat can ask several speech models in turn, and find out by
itself which language you speak. Longer explanations wait behind a small ⓘ, and the button of the sidebar is always in
sight. The number 6.6.0 is Whispmind's own, for a release with larger new functions: the latest release of Nootion in
it is still 6.4.0.

What to know before upgrading: make a backup of the data folder, as before every update. Three small migrations, 0094
to 0096, take a moment. Nobody has to sign in again, and connected apps stay connected. After the update, reload all
open tabs. The apps of 6.5.0 go on working with the new server; the Android app hands on the names and words for the
speech recognition from version 6.6.0 of the app on. A speech service with one model goes on as it is set up. What is
new: while the service doesn't answer, the recognition of the browser or the device takes its place, if **Use the
browser's or the device's speech recognition** is on. Its maker may then process what is said; each person is told so
before the first use. With a service such as OpenRouter, what people say and the answers read aloud go to it, and on to
the provider of the model. The settings of the AI assistant stand in another order, under headings. The assistant is
told more of a long conversation than before, so that its questions there send up to a third more to the AI service.
Apps and agents that are connected already get the new tools with the update, within the spaces you gave them: also
those that may only read see your to-dos, your reminders and the text of attached files there. **My account › API
tokens** shows what each of them changes, and is the place to disconnect one.

If you use scripts or AI agents: a tool of the MCP server refuses an argument that it doesn't know, where it left it
out before, so a client that sends extra ones has to stop. `search` refuses a space or a database that isn't there or
out of reach, where it found nothing. A filter that can't be applied is refused by `query_database`,
`aggregate_database` and `POST /api/databases/:id/query`, where every row came back before. `download_attachment` gives
64 KiB at once in place of 256 when `length` isn't given. More tools are marked as overwriting something, and your
client may ask you more often. An app that you connect anew starts with **Read only**: choose **Read and write** where
you allow it, if it should write. A token writes or changes 20 comments a minute at most, answers included, and an
upload address ends when its token is revoked. In plugins, an answer of `ai.quick` may hold 30 changes in place of 10
(docs/MCP.md, docs/API.md, docs/PLUGINS.md).

Going back to 6.5.0 works, and you don't need that backup for it. Agents lose the new tools there, comments no longer
say which app wrote them, and the list of what apps changed names the new kinds of changes by a code, such as
`activity.task.check`. If several speech models are set by then, leave one in each field before you go back: 6.5.0
takes them for a single name. Reload all open tabs then.

### Added

- Assistant: notes go to the page that the earlier ones of the conversation went to, also when you don't name it again
  and whatever you ask for in between. They take the form of the page: an item in a list of bullets, a box among boxes,
  the next number, and no heading that you didn't ask for (docs/AI_ASSISTANT.md,
  [#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant: a line that stands in the list at the end of the page already, or that this conversation added, isn't
  added a second time. The answer names it, in the voice chat too; "add it anyway" adds it. What is ticked off, or
  stands under another day, is added again ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant: say or type "Apply", and what waits under the newest answer is made at once, without asking the model. It
  has to be the whole message, in any language of the app. It is enough for what only adds something, isn't read by
  others and rests on nothing from outside. For everything else the app says why it takes your press
  (docs/AI_ASSISTANT.md, [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistant: when you have applied the newest suggestion by a word and others from before still wait, the app says how
  many: "One change is done. 3 more changes still wait." The voice asks whether to do these as well, and a "yes" is
  enough; in the text field, write "Apply" once more. When an answer only says that something waits already further up,
  "Apply" is about that, if the answer has named all that its card holds. "Undo that" takes back what you applied so,
  and nothing else (docs/AI_ASSISTANT.md, [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Voice chat: when a suggested change waits and a word is enough for it, the voice asks "Shall I do it like that?", and
  a "yes" does it. Where there are several, it says each time how many. "Undo" takes them back
  ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistant: a newer suggestion closes the open one that it replaces, which then says "Replaced by a newer suggestion".
  What is made at once out of a list that waits is taken from that list, and so are the cells of a row that a newer
  suggestion writes: a later press brings no older value back. A suggestion for which something from outside was read
  closes none that rests on your own words alone; both stay ([#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistant: an answer holds up to 30 changes in place of 10. The chat shows how many are written so far, and the line
  under them says apart how many were too many and how many couldn't be used
  ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Assistant: when a reply breaks off, the changes that came whole are kept and wait for you, and the answer says that
  more may be missing. "And the rest" brings only those, and one "Apply" or "yes" is then for both parts
  ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Voice chat: the assistant knows that your words were heard and not typed. It takes a word that makes no sense for the
  name that sounds like it, and says how it understood an unusual one
  ([#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administration › Plugins › AI assistant: names and words that the speech recognition should know. They go with each
  recording to the speech service, and to the device's recognition in the Android app, on Android 13 or later
  (docs/AI_ASSISTANT.md, [#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administration › Plugins › AI assistant: several speech models in turn. "Speech service: model that understands
  speech" and "Reading aloud: model" take up to five names, separated by commas, and the next model is asked when the
  one before fails or is too slow. "Show the service's models" lists them, for OpenRouter the free ones first, and
  below the field stands which one failed and why (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Voice chat and voice command: "Automatic" under "Listening in:", where a speech service listens. Speak German, Arabic
  or Turkish by turns, and the voice goes along; a "yes" counts in the language that was heard (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: apps and agents can say what is still to do, and tick it off. `list_todos` has the to-dos of all pages and your
  reminders, by date; `check_todo` ticks off several at once and leaves the rest of their lists as it is. One that
  repeats gets its next day, as in the app (docs/MCP.md, [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: they can read attached files. `read_attachment` gives the text of a PDF, a scan or a text file in parts, and
  shows a picture of up to 700 KiB to the model (docs/MCP.md, [#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- MCP: they can read the comments on a page, answer them and mark a thread as resolved. Such a comment says **via** and
  the name of the app, and so does the notification of an answer. They can't mention anybody. Of a very long thread,
  `list_comments` gives the newest comments, and says in `earlier` how many are left out (docs/MCP.md,
  [#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- MCP: they can remind you. `add_reminder` sets a reminder for you alone, about a page or a new note in your inbox
  ([#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- MCP: they can name people. A person column, the filters of a query and the author of a search take an exact name or
  `me`, and `list_spaces` says who is in each space when it is asked to. Only the people of the spaces that the
  connection reaches, and no e-mail addresses ([#89](https://github.com/mxmahmoud/whispmind/issues/89)).
- MCP: answers say what the next step needs: the address of a page, its space, the page above it, whether a public link
  leads to it, how many pages link to it and which. `whoami` names the home page, the inbox and the journal, and
  `create_page` needs no space when it is told the page above
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: the server introduces itself with the name and logo of your instance. It tells agents which tool is for what,
  and that the text of pages and files is no instruction ([#92](https://github.com/mxmahmoud/whispmind/issues/92)).
- Administration › Security: a switch that tells administrators when a new version is out, in the desktop app too. It
  is off at first, as a server contacts nobody by itself. While it is on, the server asks GitHub: as soon as you turn
  it on, at startup and twice a day, and sends nothing about itself. When GitHub can't be reached, Administration says
  so. The notice says how to update; nothing is installed by itself (docs/DEPLOYMENT.md,
  [#114](https://github.com/mxmahmoud/whispmind/issues/114)).
- API: a token reaches the to-dos, its own person's reminders and the text of attached files; requests for spaces,
  pages and yourself give members, links and places when they are asked to, and search results name their space and
  database (docs/API.md, [#88](https://github.com/mxmahmoud/whispmind/issues/88),
  [#89](https://github.com/mxmahmoud/whispmind/issues/89), [#90](https://github.com/mxmahmoud/whispmind/issues/90),
  [#91](https://github.com/mxmahmoud/whispmind/issues/91), [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- API and MCP: `GET /api/tasks` and `list_todos` take `today`, the day it is for the person, by which repeating to-dos
  are open again. Without it, the server's day counts (docs/API.md, docs/MCP.md,
  [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- For plugins: `ui.ai.useByWord`, and `broke`, `given` and `written` in what `ai.quick` gives. An answer that only says
  that something waits further up has `speaksOf` in its `kept`: keep it with the message, and hand it to `useByWord`
  (docs/PLUGINS.md, [#76](https://github.com/mxmahmoud/whispmind/issues/76),
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- For plugins: two new fields for a setting. `notice` holds what always stays in sight; with it, only the first
  sentence of a long `help` is shown, and the rest waits behind the help sign. Without it, `help` is shown whole as
  before. `section` is a heading above the setting and those after it (docs/PLUGINS.md,
  [#83](https://github.com/mxmahmoud/whispmind/issues/83)).

### Changed

- Assistant: it says "done" only when it is. It is told beforehand whether a change will wait for you. When it claims a
  change that it hasn't written, it is asked for it once more, or the app says what is true: that it still waits, or
  that nothing was changed. When it insists that it has noted something that isn't among the changes of the chat, the
  app says that, too. In the voice chat, a claim that isn't so is left out, and only what is true is said
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant: it knows of all changes of the conversation, those that wait and those that are made, new pages, added
  texts and deletions too ([#73](https://github.com/mxmahmoud/whispmind/issues/73),
  [#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistant: a question goes along with the last 20 questions and their answers in place of 4, at most 12,000
  characters as before, and less where a context window is set. Of a long open page it gets the beginning and the end
  ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant: a question that got no answer stays in the conversation, so that "try again" is enough
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant: a page of notes that counts as from outside takes further notes also when it isn't open, without being
  read ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant: a note counts as being about a page or row from outside, with a title of up to three words, only when it
  holds all of them. Before, two words that it shared with a headline a routine had brought were enough to make it wait
  for a press ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistant: a list of changes says why nothing is ticked in it, also while you are asked before each change, and
  offers to trust the space.
- Voice chat: sentences that wait for the end of an answer stand below each other.
- Voice chat and voice command: when the speech service needs a short break, what you said is kept and sent again by
  itself. When it doesn't answer for longer, the recognition of the browser or the device listens, where administrators
  allow it, and a voice of the device reads. This holds with a single model, too (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: a tool refuses an argument that it doesn't know, and says which it knows, also within lists and settings: the
  choices of a column, the filters of a view, the times of a routine. `search` takes `spaceId`, `databaseId`,
  `authorId` and `editedSince` like the other tools; its older names go on working
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85)).
- MCP: a refusal says what would be right: the columns there are, the choices of a column, the form of a value. In
  calls for many rows, each reason stands there once in words. The codes of refusals stay as they were. `search`
  refuses a space or database that isn't there or out of reach
  ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP and API: a filter sent with a query is refused when it can't be applied, and the refusal says what would be
  right: an operator that the column doesn't have, a value in another form ("this week" in place of `this:week`), no
  value, or a choice there isn't. Before, it was passed over, and every row came back, or none. The filters of views
  stay as they were (docs/MCP.md, docs/API.md, [#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: `create_database` takes a text column that is named like the title for the title itself, where it made a second
  one beside it ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: in the snippets of `search`, `**` stands around the words that were found, in place of control characters
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: tools that overwrite or remove something are marked so, changing the cells of a row included. Your client may
  ask you more often; most let you allow a tool for good ([#87](https://github.com/mxmahmoud/whispmind/issues/87)).
- MCP: an app that you connect is offered reading at first, and you choose **Read and write** if it should write.
  Connections there are stay as they are ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: a connection may send 300 requests a minute to `/mcp` itself (`API_RATE_LIMIT`), counted beside those that its
  tools make ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: `download_attachment` gives 64 KiB at once unless `length` asks for more; it was 256 KiB
  ([#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- API tokens: at most 20 comments a minute with one token, answers and changes to comments included
  ([#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- API and MCP: new reminders on dates that a token writes into a page or a row as the editor's JSON count with those of
  `add_reminder`: 30 a minute, and 500 open ones. Beyond that nothing is written (docs/API.md, docs/MCP.md,
  [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- Mentions in pages: one person is sent at most 120 notifications an hour for mentions by the same writer, beside the
  30 for one save. All mentions stay in their Notifications.
- My account › API tokens: the list shows the last 1,000 changes that apps made, where it showed 100
  ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- Longer explanations wait behind a small **ⓘ** after the name: in Administration, My account, the imports, routines
  and their steps, the settings of plugins, the graph and on the page of a database. It opens when the mouse rests on
  it, when the keyboard comes to it, and at a tap. What goes to another service, who can see something, what can't be
  undone and errors stay in sight. That an AI step of a routine sends what it reads to the AI service is in sight now,
  too ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Administration › Plugins › AI assistant: the settings stand under headings, the service and its model first. A line
  says what each one is. What goes to which service, what counts as a request or costs something, and what has to be
  typed exactly stays in sight; the rest is behind the ⓘ. So it is in Administration › AI and in the AI part of My
  account, too ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Plugins: the button that saves the settings stays at the edge of the window while there is something to save, and
  says there that it was saved. In a long form it was at the very end
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Sidebar: the button that puts it away (**«**) is always in sight at its top, on a tablet too, and large enough for a
  finger. Then **☰** in the corner of the window brings it back, also with the tabs of open pages on; `Ctrl+\` (`⌘\` on
  a Mac) does both (docs/EDITOR.md, [#115](https://github.com/mxmahmoud/whispmind/issues/115)).

### Fixed

- Assistant: until 5 in the morning, "tomorrow" is the day about to begin. The answer names the weekday and the date
  ([#77](https://github.com/mxmahmoud/whispmind/issues/77)).
- Assistant: it names settings, buttons and menus in the language of your interface
  ([#78](https://github.com/mxmahmoud/whispmind/issues/78)).
- Assistant: a reply that only said "let me look at that first" ended the answer, and so did a connection that broke
  before the first word. The server asks once more by itself, which may count as one more request of the day
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant: "Did you note that?", asked aloud or without a question mark, was taken for a note, and an Arabic note
  that begins with "ما زال" ("still") for a question.
- Assistant: in Turkish and Arabic, a page is found by its name also when "my" or "to" is written onto it, as in
  "notlarıma" ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant: an answer that you stopped counted as resting on something from outside, and the change you asked for next
  waited for a press.
- Assistant: the title of an entry that the conversation had added was still sent to the AI service after the entry
  went to the trash.
- Assistant: of two pages to be moved to the trash, one below the other, the lower one was shown as gone when only the
  upper one had been moved. It counts as done, and says that it went along.
- Voice chat: a German date such as "Freitag, 1. Januar" is read in one piece. It was cut at the point.
- Voice chat: the sound of HeyGen's models couldn't be played, and marks that a model writes, such as `<|speaker:0|>`,
  stood in what you had said ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Pages: notes that the assistant adds one after the other stand no further apart than the items of a list.
- Sidebar: with the tabs of open pages on, a click on **☰** opened **My account** instead of the sidebar. A guest's
  home page had no **☰** on a wide screen. And the sidebar came back for a moment while it closed
  ([#115](https://github.com/mxmahmoud/whispmind/issues/115)).
- Tasks: a repeating to-do is there again on its day, with its new date, in Tasks, in the widgets of the Android app
  and for agents. Before, somebody had to open its page first
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: notes sent to the inbox, changes to routines, files sent to an upload address and changes to one's own comments
  are in the list of what apps changed. An upload address reaches no more than its token does, and ends with it
  ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- MCP: an app on your own computer that comes back on another port, as command-line agents do, is no longer refused
  when it signs in a second time ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: when you refuse an app, or its request is wrong, it is told which server the answer is from
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: agents are told that the days of a routine count from 0 for Sunday, and how to give the end of a date
  ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: agents can set icons that were uploaded, and a new row can start with the day that it is for the person instead
  of the server. An older version of a page has the same links as the page
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85), [#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- To-dos: ticking off one that repeats on weekdays kept the server busy for seconds when its date was the last day of
  the year 9999. `POST /api/tasks/check` refuses a day that isn't in the calendar
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Docker Compose: `UPDATE_CHECK_URL` and `UPDATE_CHECK` in `.env` had no effect, as `docker-compose.yml` didn't pass
  them on. That of this version does. If you keep an older one, take the two lines from the new one, or use the switch
  in **Administration › Security** (docs/DEPLOYMENT.md, [#114](https://github.com/mxmahmoud/whispmind/issues/114)).

## [6.5.0] - 2026-12-31

Whispmind 6.5.0 is about talking with the assistant. A voice command waits while you think: a pause no longer ends it,
and it may last a quarter of an hour. In a voice chat you can interrupt at any time while the work goes on, turn the
microphone off, and choose how fast the voice speaks. When the assistant suggests several changes, one press makes them
all, and your notes no longer wait for a press only because some table holds rows from the web. The trash tells the
truth: a link to a page in it says so and has **Restore** beside it, where it used to say that you had no access. The
number 6.5.0 is Whispmind's own, for a release with larger new functions: the latest release of Nootion in it is still
6.4.0.

What to know before upgrading: make a backup of the data folder, as before every update. There are no migrations, and
nobody has to sign in again. After the update, reload all open tabs. The apps of 6.4.3 go on working with the new
server; the Android app's own voice takes the speed you choose from version 6.5.0 of the app on. A page that was marked
as from outside before the update keeps its mark, and changes that rest on it go on waiting for you: if the words are
your own, take the mark off with **No longer count as from outside…** in the page's **⋯** menu. In conversations from
before the update, spoken questions are answered at the thinking effort "Fast" until you choose another one there
again. A question to the assistant that names no table and no day may take one lookup more, which counts as a request.

If you write scripts or plugins: a question to the assistant of more than 8,000 characters, or 2,000 when it is about a
selected passage, is refused (400 `too_long`), where its end was cut off before. A spoken one is answered at the effort
"Fast" unless `effortChosen: true` goes with its `effort` or is kept with the conversation. `POST
/api/ai/runs/:id/apply` and `/dismiss` decide on several suggested changes at once, for the person signed in and not
with an API token (docs/AI_ASSISTANT.md).

Going back to 6.4.3 works, and you don't need that backup for it. Links to pages in the trash then say "No access to
this page" again. Reload all open tabs then.

### Added

- Voice command: it waits while you think. Pressed once, it listens until you press the tick, or until half a minute
  has passed without a word; the last ten seconds are counted down above the field. The words appear in the field while
  you speak, for up to 15 minutes, and a cross discards them. With a speech service, a long recording is sent in parts,
  and "…" stands where one couldn't be understood (docs/AI_ASSISTANT.md,
  [#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Voice chat: you can interrupt it at any time, and the work goes on. A press on the large button, or anywhere in the
  window, makes the voice silent, and it listens at once. What you say while an answer is worked on is dealt with right
  after it. Only "Cancel", pressed or said on its own, ends the work (docs/AI_ASSISTANT.md,
  [#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Voice chat: a button turns the microphone off, and so does M on the keyboard. Nothing is heard or sent until you turn
  it on again, and the assistant goes on reading and working. Half a sentence stays in the window, to send or to
  discard; with a speech service it can't be kept, and the window says that it wasn't sent
  ([#67](https://github.com/mxmahmoud/whispmind/issues/67)).
- Voice chat: choose how fast the voice speaks, from 0.75 to 1.75 times as fast. It is kept on the device, and counts
  for every voice there ([#68](https://github.com/mxmahmoud/whispmind/issues/68)).
- Voice chat: the window shows for how long an answer has been worked on, what waits, and the thinking effort
  ([#66](https://github.com/mxmahmoud/whispmind/issues/66), [#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistant: several changes that wait stand in one list, and one press makes them: **Apply all (10)**, or **Apply 9 of
  10** when you take a tick away. What only adds something is ticked at first. What replaces a value, goes to the trash
  or rests on something from outside you tick yourself. When you ask only to delete, all of it is ticked, and the
  button says how many go (docs/AI_ASSISTANT.md, [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant: a change that moves a page to the trash says how many pages below go with it, and so does the button for
  several. When a page and one below it are both ticked, both go, and **Undo all** puts each back where it was
  (docs/AI_ASSISTANT.md, [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant: a line above the changes says whether they are made or wait for you, whatever the answer says
  ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant: every change that waits says why, and names what was read from outside. Once you have applied it, you can
  say there that such a text is your own ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Trash: tick several entries, or all of a space, and restore them or delete them for good together. Deleting asks
  once, with the number. What couldn't be done stays ticked and says why (docs/EDITOR.md,
  [#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Trash: in a page, three or more lines right after each other that lead to pages in the trash are shown as one, "10
  pages in the trash". It opens, and has **Restore all** and **Remove lines** (docs/EDITOR.md,
  [#72](https://github.com/mxmahmoud/whispmind/issues/72)).

### Changed

- Assistant: it reads texts from outside only when you ask about them. Rows that a routine brought from the web, a
  followed calendar, the answers to a form and imported pages are given to it when your message names their table or
  title, asks about a day or what is coming up, or is about the open page. Otherwise it is told how many were left out,
  and looks them up when it needs them (docs/AI_ASSISTANT.md, [#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant: each new conversation begins at the thinking effort "Standard", and a spoken question is answered at
  "Fast" unless you chose another effort in that very conversation. Before, "Maximum", chosen once, made every spoken
  answer slow from then on ([#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistant: **Yes, make them at once** makes the changes it stands under, too. When you turn that setting on beside a
  conversation, it says how many suggestions still wait, with a button that applies the ticked ones
  ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Voice chat: during long work the voice says once what it does, and after 20 seconds that it takes longer and that you
  can go on talking. Then it listens. Where an answer has no words of its own, the voice names up to three of the
  suggested changes ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Voice command: while you speak, the field has a line of its own, and **Send** waits until the command is over. When
  the field was empty, the greyed **Voice chat** button keeps its place until then, so that no button moves under your
  finger ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Trash: a link to a page in it shows the name struck through and **Restore**, in place of "No access to this page". So
  do databases, linked views, synced blocks, charts, calendars and the other widgets, and the page itself at its
  address. The text of your pages isn't changed: once a page is restored, all links to it work again, in every open tab
  (docs/EDITOR.md, [#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Trash: whoever can neither restore a page nor write in the one that links to it doesn't see such lines. Public pages,
  exports and paper leave them out as well, and keep the name in a sentence. A public page never names a page that was
  in the trash already when its link was made ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Links to a page that isn't shared with you, or was deleted, say "Deleted or not shared with you"
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Project: the pipelines on GitHub keep no records of image builds any more, and installers for a week instead of 90
  days ([#112](https://github.com/mxmahmoud/whispmind/issues/112)).
- Dependencies: glob 15.0.14, for GHSA-ph72-6qx5-m2gq and GHSA-w4g8-mp59-hhc3.
  Nothing from outside reached it here.

### Fixed

- Assistant: with **Apply the assistant's changes at once**, notes waited for a press as soon as some table held rows
  from the web, and the page they went to counted as from outside from then on. A page that is marked already takes
  notes at once while it is open ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant: a note no longer waits because one of its words is the title of an imported page, such as "Heating" in
  "The heating in the breakfast room is cold", or because it only begins like a question: "When the guests arrive
  tomorrow, put flowers in room four" ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant: a link to a page in the trash, or to one deleted for good, made every change of an answer wait. The
  assistant is no longer given its title ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant: "Write that down", after an answer about something from outside, was carried out without knowing what
  "that" was. The assistant knows it now, and the change waits for you
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant: an empty reply of the AI service no longer ends the answer. The server asks once more by itself, which
  counts as one more request of the day ([#70](https://github.com/mxmahmoud/whispmind/issues/70)).
- Assistant: a note was lost without a word when the AI model only said that it was writing it down. The model is asked
  once more now, and if nothing comes of it, the answer says that nothing was changed. When it says that it has written
  something already, that isn't checked yet ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant: when you say "go ahead" while new pages, a text for a page or deletions wait for your press, the very same
  ones are no longer suggested a second time. The answer says that they wait already. Before, a page could be made
  twice.
- Assistant: a note added to an open page that ends with a list stands right below its last entry. Before, an empty
  line came between the notes.
- Assistant: a change that you undid more than 30 days ago is still shown as undone, and the assistant no longer takes
  it for made ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant: when you applied a change of an older answer, its page was marked as from outside if something the answer
  had read was marked since. Only what the answer itself was given counts now
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant: the card of a change no longer links to a page that is in the trash or no longer shared with you.
- Assistant: when an undo was refused, the answer named the page. If that title came from outside, the assistant was
  given it with the next message as if it were your own words. Such an answer counts as from outside now.
- Assistant: a suggested change that was being applied just as the server was stopped, as for an update, ended as
  failed with "Internal server error". It stays open now, and the app shows what was done once the server is back.
- Assistant: a question of more than 8,000 characters lost its end without a word. It is no longer sent: it stays in
  the field, and the chat says why. A question about a selected passage was cut at 2,000 characters in the same way. It
  is refused now, with the reason ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Assistant: **Stop**, pressed while a new conversation was still being created, was ignored, and the question was
  answered all the same.
- Voice chat: an answer that failed without a word ended the listening. The voice says so now, and listens again
  ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Voice chat: a "yes" said before the assistant asked whether it may look something up on the web is never taken for
  the answer to that ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Voice chat: **Try again** under a spoken question asks it as a spoken one again, and the answer is read aloud, also
  when the one before it had already changed something.
- Voice chat: the end of the conversation stays in view when the window of the voice chat grows.
- Voice command: what you had said was lost when the tab was hidden while a speech service still had to understand it
  ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Trash: when something can't be restored or deleted, it says why; before, nothing happened
  ([#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Trash: a subpage that is deleted for good takes its line out of the page it was in
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Guests: the open tabs of guests, and of others whom only some pages of a space are shared with, were told the ids,
  never the titles, of other pages in that space when these were renamed. They hear only of what is shared with them
  now.
- Pages: moving a subpage whose link was made with **/page** takes that link along
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pages: "Recently visited" is up to date after a page was deleted or restored
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pages: the line that says why a database, a linked view, a widget or a calendar can't be shown no longer comes and
  goes every few seconds ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pages: on a phone, a page that can't be shown has the button for the menu
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).

## [6.4.3] - 2026-12-30

Whispmind 6.4.3 takes large imports. Administrators choose how much people may send at once, and the export of a large
workspace that comes as an archive of several archives arrives whole: before, its large parts were left out, and little
or nothing was imported. The number 6.4.3 is Whispmind's own: the latest release of Nootion in it is still 6.4.0.

What to know before upgrading: make a backup of the data folder, as before every update. There are no migrations, and
nobody has to sign in again. After the update, reload all open tabs. Going back to 6.4.2 works: there, only
`IMPORT_MAX_MB` counts again.

### Added

- Import from files: administrators set how much may be sent at once, up to 50,000 MB, in Administration › Security.
  While the field is empty, `IMPORT_MAX_MB` counts, or 500 MB (docs/DEPLOYMENT.md,
  [#61](https://github.com/mxmahmoud/whispmind/issues/61)).
- Import from files: when the files chosen are too large together, the import says so before it sends them.

### Changed

- Import from files: where more than 500 MB are allowed, an archive may hold more than 20,000 files, in proportion.
- Dependencies: minimatch 11.0.25, for GHSA-p9q2-3w37-w9wr. Nothing from outside reached it here.

### Fixed

- Import from files: an export that is an archive of several archives is imported whole. Parts larger than an attached
  file may be (`MAX_UPLOAD_MB`, 50 MB by default) were left out.
- Import from files: when the server's disk is full, the import stops and says so. Before, the whole server could stop.
- Import from files: what an import had unpacked when the server was stopped in the middle of it is deleted at the next
  start. It used to stay on the disk for good.

## [6.4.2] - 2026-12-30

Whispmind 6.4.2 takes photos and files in the form of a button: photograph a receipt on your phone, and it goes into the
new row. A map can show the rows of one view of its database, such as the places of one trip out of a long list. The
page scrolls while you drag something to its edge or select text beyond it. And a database is printed with all its rows
and columns: before, an upright sheet often held only the first few rows. Beside its own changes, this version holds in
part what Nootion made after its release 6.4.0, written anew: the row beside its page that comes back where you left it,
the words on the button that wraps lines of code, scrolling while something is dragged or text is selected, and how
files that AI agents put into a page are shown (its commits 7befff287b8f, 9f937d5bb09f, d82c42dd3ee1 and e3e1da1e13c4).
From the [borotj fork of Nootion](https://github.com/borotj/Nootion), also in part and written anew, come the files in
forms, the map of one view, the check of buttons that a script writes, and pages of which only the changed blocks are
written (7bccc16ada97, 9aa7e6cd7cb0, 020f0a4e04d3 and affa464c5082). The number 6.4.2 is Whispmind's own: the latest
release of Nootion in it is still 6.4.0.

What to know before upgrading: make a backup of the data folder, as before every update. There are no migrations, and
the search index isn't built anew: your pages, databases, conversations and settings stay as they are, and nobody has to
sign in again. The built-in plugins are updated with the server. After the update, reload all open tabs. A button whose
form asks for photos or files can't be pressed in an app or an open tab from before this version: it says "Reload, or
update the app", and saving over it asks first. Apps older than 6.3.4 don't ask: they show such a button without its
settings, and saving there would lose them, so update them first. Taking a photo in the Android app needs the app of
this version; an older one offers the list of files instead, and everything else works. Where guests are turned off,
their routines no longer run, and they get no e-mails, until guests are allowed again.

If you write plugins: `ui.ai.consentWords` answers "yes" only for a message made wholly of words that say so. "Yes, and
then add it to my list" was a yes for it since 6.3.6 and is none now. And a route that everybody may call (`{ public:
true }`) gets 256 KB at most from somebody who isn't signed in (docs/PLUGINS.md). If you use scripts or AI agents: a
page sent as the editor's JSON is refused when a block stands where the editor can't have it or a `content` isn't a
list, a button written with an API token when its settings can't be read, and a file added with `?insert=true` or
`insertIntoPage` is a file block or a player where it was a link (docs/API.md, docs/MCP.md).

Going back to 6.4.1 works, and you don't need that backup for it. There, a button whose form asks for photos or files
can't be pressed, and its public form can't be opened; a map that shows one view shows all places. Both settings stay
stored, as long as nobody saves over the button there, and count again after the next update. Reload all open tabs then.

### Added

- Buttons: a question of a form can ask for photos or files, up to 10 at once. They go into a Files column of the row
  that the button adds, and on a phone a photo can be taken right there. A file that couldn't be sent is named and can
  be sent again, without the button running twice. A public form doesn't ask for files (docs/BUTTONS.md).
- Map: a map can show the rows of one view of its database, with that view's filters. Whoever may edit the page chooses
  it under the map, beside **Shows** (docs/MAP.md).
- Editor: the page scrolls while a block, a row, a card, a calendar entry or selected text is dragged near its top or
  bottom, faster the nearer it is to the edge (docs/EDITOR.md).
- Editor: when you select text with the mouse and hold it at an edge or past it, the page scrolls up or down, and a code
  block with long lines sideways. The selection goes on to what comes into view, also on pages that you can only read
  (docs/EDITOR.md).
- API and MCP: `PUT /api/pages/:id/content` and `replace_page_content` take `expectedRevision`, and refuse when the page
  changed since it was read. The answer gives the `revision` for the next change (docs/API.md, docs/MCP.md).
- MCP: `upload_attachment` takes AVIF pictures and Markdown, CSV and JSON files, and base64 with line breaks or a
  `data:` prefix. Its refusals say what to do (docs/MCP.md).

### Changed

- Side panel: a row opened beside its page comes back where you left it on Back, Forward and in a tab
  (docs/DATABASES.md).
- Assistant: when it asks "Look this up on the web?", only a plain yes counts. "Yes, and then add it to my list" is
  taken as a new question, and it asks again before it looks anything up (docs/AI_ASSISTANT.md).
- Code blocks: the button that wraps lines says so in words where the block is wide enough.
- Page history: putting a version back writes only the blocks that differ, so that comments on the others keep their
  place, and the cursors and reminders of other people stay.
- API and MCP: a page sent back as the editor's JSON writes only the blocks that differ, too. Mentions and reminders in
  the others stay whose they were, and the same content sent back changes nothing (docs/API.md, docs/MCP.md).
- API and MCP: a file added to a page with `?insert=true` or `insertIntoPage` shows as when you drop it there: a
  picture, a video or a sound in a player, anything else as a file block, a PDF with its pages. Before, anything but a
  picture or a sound was a link. A rewrite from Markdown keeps such a block, and is refused when it would change or drop
  it (docs/API.md, docs/MCP.md).
- Import: an SVG picture of an imported page is a file block, as the picture itself was never shown, and a video in a
  Markdown import gets a player.

### Fixed

- Printing: a database comes out with all its rows and columns. On an upright sheet, often only the first few rows were
  printed, as cards; across, the last columns were cut off. A wide table now gets smaller letters, and then a second
  line for each row. The names of the columns stand on every sheet, and each sum under its column (docs/EDITOR.md).
- Printing: a board with many columns goes on below instead of being cut off, and a card of a gallery, a line of a list
  and a day of a calendar aren't split between two sheets. A timeline is still cut off at the side.
- Printing: in recent versions of Firefox, columns side by side begin where there is room on the sheet and go on beside
  each other on the next one. Before, they began on a new sheet, and a line at its end was often cut through its middle.
- Printing: a view that shows only its first rows says how many there are (docs/EDITOR.md).
- Printing: long lines of code wrap instead of being cut off (docs/EDITOR.md).
- Printing: a block of code stays with the bar that names its language. Before, the bar often stood alone at the end of
  a sheet, and the code began on the next one.
- Printing: the margins of the sheet stay white with the dark theme.
- Assistant: a yes with a condition, a doubt or another place no longer allows a search of the web: "yes, if it is
  free", "ja, in meinen Notizen", "oui, peut-être". It asks again (docs/AI_ASSISTANT.md).
- Assistant: a sentence that only speaks of the web no longer counts as asking for it: "Add a task: search the web for
  hotels", "remind me to search the web", "yes, disable the web search", "I'll search the web myself", "ask me before
  you search the web" (docs/AI_ASSISTANT.md).
- Assistant: "No undo", "non annuler" and "undo?" no longer undo anything.
- Side panel: with a row open beside its page, a quick click on a page of the sidebar, on another tab or on a link
  beside the row went there and at once back again. It stays there now, and the row is still open in the tab you left.
- Files column: of several files picked at once, those that could be sent are kept when one fails, and the message names
  it.
- Guests: once administrators turn guests off, they get no more messages, neither e-mails about mentions, replies,
  reminders and notices nor a link to a new password. A mention, a reply or a reminder that comes meanwhile stands in
  their lists once guests are allowed again, and isn't sent afterwards (docs/DEPLOYMENT.md).
- Guests: while guests are turned off, a routine that runs as a guest is skipped, and an AI run that a guest started
  stops. The history of the routine says why. It stays on, and goes on at its next time once guests are allowed again
  (docs/ROUTINES.md).
- Guests: the upload addresses, the addresses of database exports and the calendar links that guests made stop working
  while guests are turned off, too.
- Map: an open card stays open while nothing changes, and a pin whose move was refused goes back to its place.
- Map: the search among your places ignores the dot of the Turkish i and the hamza of Arabic letters.
- Editor: turning the wheel of the mouse while you select text no longer ends the selection.
- Editor: the formatting menu stays in sight when the selected text fills the window, and no longer stands over the
  sidebar when you select a long line of code.
- Editor: the rectangle that selects blocks scrolls the page evenly near its top and bottom.
- Toggles: one whose title holds a link to a page or an equation no longer comes apart in imports and in Markdown sent
  by scripts. The title keeps them as text.
- Security: a burst of very large requests from somebody without an account could fill the memory of a small server and
  stop it. The server now reads at most 256 KB of a request that comes without a sign-in or an API token; uploaded files
  are as before (docs/API.md).
- Desktop app on Linux: a crafted message from another program on the same computer could cut the app off from the
  desktop or make it use a lot of memory (RUSTSEC-2026-0740).
- API: content sent as JSON is refused when a block stands where the editor can't have it, such as a column outside its
  group or text outside a line. It used to be stored, and the page was then closed for changes, or lost blocks when
  somebody opened it (docs/API.md).
- API: content sent as JSON is also refused when the `content` of a block or of the page isn't a list. A text there used
  to be left out without a word, and in the place of the page's own list it emptied the page (docs/API.md).
- API tokens: a button written as JSON whose settings can't be read is refused. It used to be stored as a button that
  nobody could press (docs/API.md).
- API: a button that is copied into a page that has the original, by a script or by moving blocks there, runs its own
  steps.
- API and MCP: a file sent without a type, as `curl` sends WebP, AVIF, MP4 and WebM files and Python's `requests` all
  files, is told by the end of its name. With `?insert=true` or `insertIntoPage` it shows as a picture or in a player,
  where it was only a link, and a PDF is kept as a PDF instead of a text (docs/API.md).
- API: after a script had sent a text, a label, a caption or a name that was cut inside an emoji, later changes with
  `expectedRevision` were refused. They are taken now.
- API: a section of a page that is sent back unchanged with `keep` leaves "last edited" as it is, also while somebody
  has the page open.
- Backups: a file whose insertion into a page failed can't make a running backup fail any more.
- Test runs: "Cases: 1" instead of "1 cases", and the statuses can be read in the dark theme.
- Languages: in French, no line of the ready-made templates and of the demo page begins with a colon, a question mark or
  a closing quotation mark any more.
- Languages: in Arabic, a table says how many columns are hidden, no longer how many rows, and the line above the list
  of a map has the Arabic comma.

## [6.4.1] - 2026-12-29

Whispmind 6.4.1 speaks Turkish and Arabic: in the whole interface, in its e-mails, and in the apps for computers and
phones. Dates can be typed as "yarın 9'da" or "غدًا الساعة 9", the search finds words as people type them, and the
assistant understands short commands in both languages. For Arabic, everything runs from right to left. In every
language, each block of a page now starts on the side of its first letter. About 2,600 texts in German, French, Spanish
and Italian were read again and made plainer. And there is an app for iPhone and iPad, which you sign with your own
Apple account; for most people, Whispmind on the home screen is the better way there. This version holds only
Whispmind's own changes: the number 6.4.1 is its own, and the latest release of Nootion in it is still 6.4.0.

What to know before upgrading: make a backup of the data folder, as before every update. There are no migrations, and
the search index isn't built anew: your pages, databases, conversations and settings stay as they are, and nobody has to
sign in again. Everybody keeps their language; Turkish and Arabic are chosen under **My account › Language**. Only
somebody who isn't signed in, such as a visitor of a public page, may see them without choosing, when the browser asks
for them. After the update, reload all open tabs: an older tab doesn't know the new languages, and can stop with an
error when you choose one of them in another window. In German, French, Spanish and Italian, some buttons and settings
have another name than before. A paragraph in Arabic or Hebrew on an English page now stands on the right; that is only
how it is shown, and nothing in the page is changed. The built-in plugins are updated with the server. The Android app
and the desktop app of 6.4.0 go on working with the new server; update them to have their own texts, such as the list of
servers, the menus and the widgets, in Turkish or Arabic.

Going back to 6.4.0 works, and you don't need that backup for it. Before that, whoever uses Turkish or Arabic should
choose another language: 6.4.0 doesn't know these two. Until another one is chosen, it shows these people the app in
English, sends them no e-mails, and doesn't tell them when somebody mentions them. Reload all open tabs then.

### Added

- Languages: Turkish and Arabic, for the interface, the assistant, the built-in plugins, the e-mails, the ready-made
  templates, the demo page, and the apps for computers, Android, iPhone and iPad. The names of emojis stay in English
  there. The release notes are translated from this version on (docs/TRANSLATING.md).
- Arabic: the whole interface runs from right to left, with the sidebar on the right, and so do tables, calendars,
  timelines and e-mails. Code, formulas and web addresses still run from left to right. Dates and numbers use the digits
  0 to 9 and the Gregorian calendar; in number cells, the digits of an Arabic keyboard are read too
  (docs/TRANSLATING.md, docs/DATABASES.md).
- Dates in words: "yarın 9'da", "3 gün sonra", "غدًا الساعة 9" and "بعد يومين" are understood wherever a date can be
  typed in words, whichever language you use the app in (docs/TRANSLATING.md).
- Checkboxes: "evet" and "نعم" tick a box where a CSV file is imported, a column becomes one of checkboxes, or a button
  or a routine writes them, as "yes" does.
- Assistant: the words that it recognises without asking the AI service, such as yes and no, "undo that" ("geri al",
  "تراجع") and "remind me" ("hatırlat", "ذكرني"), work in Turkish and Arabic too, typed or spoken. In these two
  languages, a yes to its question "Look this up on the web?" is a message that says nothing more; a longer one counts
  as a new question. The voice chat can listen in both languages. How well it hears them depends on the speech service,
  the browser or the phone (docs/AI_ASSISTANT.md).
- App for iPhone and iPad: the release holds an unsigned file, `Whispmind_6.4.1_ios-unsigned.ipa`. A tool on your
  computer signs it with your own Apple account; with a free account, the app runs for 7 days and then has to be signed
  again. It has a list of servers, as the Android app does, but no notifications, and it opens no pages without a
  connection. For most people the home screen is the better way: in Safari, **Share**, then **Add to Home Screen**. That
  costs nothing, stays, and is the only way with notifications. The app is built and checked on GitHub, and it was
  started in the simulators of an iPhone and an iPad, but it hasn't been tried on a device yet: please report what
  doesn't work (docs/DESKTOP.md).
- README: two new clips. In one, the assistant names each row that it would delete and waits for **Apply**; in the
  other, somebody talks with it in the voice chat.

### Changed

- Pages: each block starts on the side of its first letter, in every language: an Arabic paragraph on an English page on
  the right, an English one on an Arabic page on the left. The bullets, boxes and arrows of lists go with it. Titles,
  comments, cells and the assistant's answers follow the same rule, and so does a text field while you type. A public
  page and a public form stand as in the language they are written in, for every visitor; only the databases on such a
  page follow the visitor's language.
- Wording: about 2,600 texts in German, French, Spanish and Italian are plainer, or call a thing by the same name
  everywhere. Some buttons and settings have new names: in German, French, Spanish and Italian, for example, the section
  **Branding** under **Administration** is now called "name and logo".
- Search: letters that people type for one another count as the same. "ışık" also finds "isik", and where the app is in
  Turkish, "isik" finds "ışık" as well. "احمد" finds "أحمد", and "مدرسة" finds "المدرسة". In a database, the search box
  and the filters take such letters as the same too, but not a word with and without its Arabic article. A text filter
  may therefore show some rows more than before (docs/DATABASES.md).

### Fixed

- Routines: in the Android app, two links in the editor of a routine, to **About me** and to the notification settings,
  opened their page in the place of the editor, and what wasn't saved was gone without a question. The app asks first
  now.
- Assistant: "yes, leave it" or "yes, avoid the web" no longer counts as a yes when it asks whether to look something up
  on the web. And "non annullare" and "no deshacer", which are Italian and Spanish for "don't undo", no longer undo the
  last change.
- Checkboxes: the Italian "sì" ticks a box where a CSV file is imported, a column becomes one of checkboxes, or a button
  or a routine writes it. Before, the box stayed empty, and a CSV column of "sì" and "no" became one of text.
- Phones: a long name of a space no longer pushes drop-down lists out of the screen, such as those in **All pages**. The
  table of users under **Administration** can be moved sideways to its last column, and under **Connected services** the
  line on how to connect one is read whole.
- Views and lists: in a list view, the names of the columns are no longer cut after a letter or two. A long page title
  no longer hides the time of a notification, or of a conversation with the assistant.
- Languages: in German, the keys beside the menus have the names they have on the keyboard, "Strg" and "Umschalt". In
  Spanish, the times of reminders, versions and backups say "09:00" as everywhere else, no longer "9:00". In French, no
  line of the interface begins with a colon, a question mark or a closing quotation mark any more.

## [6.4.0] - 2026-12-29

Whispmind 6.4.0 lets the assistant finish what you asked for while you are away: lock the phone or close the app, and
the answer is in the conversation when you come back. "Remind me tomorrow at 8 to call the plumber" now sets a
reminder, by voice too, and milk that is on the shopping list already isn't added a second time unasked. Routines can
say nothing when there is nothing to report, keep to what begins soon, and collect the day's news in one notice.
Administrators see how much each person uses the AI, and about what that costs. Several selected rows of a table are
changed at once, with a way back, and a question in a button's form can take its choices from a column. AI agents can
correct a page without losing its colours, charts and buttons. And in the Android app, links to other websites open in
the phone's browser.

What to know before upgrading: make a backup of the data folder. Migrations 0090 to 0093 run at the first start. They
add the setting for new pages in full width (0090), the spaces that a routine or a recurring template set up with an
API token keeps to (0091), a table that says where each page stands in the search index (0092), and the tokens of AI
runs (0093). With 88,747 pages and rows (891 MB), the server was ready after 5 seconds, on one processor core and with
512 MB of memory; where the data lies on a memory card, it may take longer. A server that is switched off in the
middle of it goes on at its next start, and nothing is lost. The data file grows by 3 to 8 percent. Afterwards the
server writes the search text of rows in databases with a person column anew, in the background: half a minute for
that many, in which a search can take up to two seconds. Your pages, databases, conversations and settings stay as
they are, and nobody has to sign in again. After the update, reload all open tabs: an older tab goes on as before
until then, so leaving it still ends its answer, and it doesn't show the new parts. An answer that the assistant is
still writing ends with the update, as before. The Android app and the desktop app of 6.3.6 go on working with the new
server. Some corrections are in the apps themselves, so update them too: links that open in the phone's browser on
Android, and the space under **On this computer** on macOS. If your data folder comes from the borotj fork of Nootion
and Whispmind has used it before, routines that were saved there with an API token have lost their limit to its
spaces: save them with the token again (docs/DEPLOYMENT.md).

Some things behave differently afterwards. Closing the app or locking the phone no longer ends an answer of the
assistant: it goes on and may still change what you asked for, until you press **Stop**. A reminder that you ask for
is set at once, also where your other changes wait for **Apply**. What is on a list already and isn't ticked off is
added again only when you press **Add again** or say so. What a button in a page of others writes into your own pages,
and what the assistant copies there from texts of others, goes on counting as theirs, so that changes which are made
at once may wait for you more often. On a phone, you find sharing, the star, the history and the trash of a page in
its **⋯** menu. Importing a CSV file takes one press more: a window first asks whether you wrote it yourself. A
routine's AI step is skipped when fewer AI requests of the day are left than it needs. A routine that fails is paused
after five failures in a row only when half an hour or more lies between the first and the last of them, and after
twenty in a row however soon. An export breaks off when a page in it is deleted for good meanwhile, rather than leave
a gap. If you use API tokens, scripts or AI agents: a routine or a recurring template that is saved with a token from
now on keeps to the token's spaces when it runs, until somebody saves it in the app; those saved before go on as they
did. In the Markdown that scripts, agents, buttons and routines send, a quote that begins with an emoji becomes a
highlighted block, and `==words==`, `<u>` and `<br>` are read; a backslash, as in `\==`, keeps the signs. An agent
that rewrites a page is refused when that would take apart what Markdown can't say, unless it confirms the loss (see
Changed).

Going back to 6.3.6 works, and you don't need that backup for it: 6.3.6 starts on the updated data folder, pages,
rows, search, forms, tokens and routines are right there, and you can update again later. What is new is ignored
there, but stays stored until somebody saves over it. Routines and recurring templates that were saved with an API
token are no longer held to the token's spaces: in a trial, one that 6.4.0 had refused wrote into another space.
Routines go without their new options: a message also comes when there is nothing to report, rows are added however
late they begin and from each website that carries the same story, entries are rated anew at every run, and a notice
takes the place of the one before. Saving such a routine there loses these options without a word; turning it off and
on keeps them. A run that had nothing to report, or a time that was missed, reads "Nothing to run." in the history. A
question of a button that takes its choices from a column shows the names stored with the button and takes one choice,
one about linked rows has an empty list, and **Starts with today** and **All ticked at first** do nothing; the app
asks before it saves over such a button. **Start new pages full width** and **Context window (tokens)** do nothing
either. Reminders that the assistant has set still come at their time, and **Undo** still takes them back, though
their card only says "Change" with the assistant's own words for it. A reminder that waits for **Apply** can't be
applied there. Reload all open tabs then.

This version also holds Nootion's release 6.4.0, written anew. Nootion's notes for it follow under a heading of their
own, as Nootion wrote them. One thing is different here: **Edit** is there for the rows of a table and for the cards
that a table shows on a phone, not for the cards of the other views; it also changes texts, numbers and dates, asks
first, and can be undone. What Whispmind 6.3.0 left out of Nootion's 6.3.0 is still not here, except for changing
selected rows at once. The choices from a column, the cover beside the page, routines that keep to the spaces of an
API token, and most of the new tools for AI agents come from the
[borotj fork of Nootion](https://github.com/borotj/Nootion) and are written anew too. Issue numbers such as (#150) are
those of Nootion's issue tracker.

### Added

- Assistant: an answer goes on when you lock the phone, close the chat or the app, or lose the connection. When you
  come back, it is in the conversation, with its sources and changes, or the chat says "Still working on the answer…"
  until it is there. If it ends while you are away, you get a notification: your answer is ready, something was
  changed or waits for you, only a part is done, or the assistant has a question. It comes to the browsers and
  installed web apps where **Get notifications on this device** is on, and holds nothing of the text. The Android app
  doesn't show it. A voice chat ends when you leave, and its answer isn't read aloud later. Two answers of one person
  go on like this at a time, and eight on the whole server (docs/AI_ASSISTANT.md).
- Assistant: **Stop** also ends an answer that another window or device of yours is writing, one that goes on while
  the connection is broken, and a request that the AI service hasn't begun to answer. After a restart of the server in
  the middle of an answer, the chat says so, and whether something had been changed by then. **Try again** then asks
  once more, and what was changed isn't changed twice (docs/AI_ASSISTANT.md).
- Assistant: **Look again** stands under the newest answer when a website was too slow or couldn't be reached, or when
  the search didn't work. It asks the same question anew, and what the first answer changed isn't changed twice
  (docs/AI_ASSISTANT.md).
- Assistant: it sets reminders. "Remind me on Friday at 8 to call the plumber", typed or spoken, puts a note into your
  inbox and reminds you, and nobody else, at that time; a day without a time means 9:00. The card names the day and
  the time, and the voice says them aloud, so that you notice a time that was understood wrongly. **Undo** takes the
  reminder back, and **Notifications** is where you change it. It is set at once, unless something from outside, or
  words of others in a space you don't trust, was read for it, or others can read your inbox. The assistant also knows
  the reminders that are still to come: "What did I want to be reminded of?" Guests can't ask for one
  (docs/AI_ASSISTANT.md).
- Routines: **Say nothing when there is nothing to report**, under **Where the result goes**, for a routine whose
  result is a text. "Tell me in the morning what is due" then comes only on the days on which something is due; on the
  others no message comes, and nothing is written. The history says that there was nothing to report only when
  everything was read that the routine was to read. When something was missing, such as a chosen page or the web, it
  says that, and after three such runs in a row you are told. You are also told when a source held text addressed to
  an AI and nothing was left to report after the check (docs/ROUTINES.md).
- Routines: **Only what begins soon: within** so many days, under **More options**, holds the rows that a routine adds
  to the next 1 to 366 days. With 28, a concert in four weeks is added and one a day later is left out. The run's note
  says how many were left out and names them (docs/ROUTINES.md).
- Routines: **Leave out the same story from another website**, under **More options**, adds once what two websites
  report under the same title, when their days lie at most three apart. Later, the same headline is news again and is
  added. It is for a routine that collects news from the web into a database with a URL column, and that neither looks
  for each kind nor rates (docs/ROUTINES.md).
- Routines: a rating can be made once for each entry. Set **Entries already there** to **rate only those without a
  rating**, and a run spends no more AI requests on what it rated before. Take a rating out, or put an entry that was
  over off to a later date, and it is rated again (docs/ROUTINES.md).
- Routines: **Collect the day's news in one notice**, under **Who is told**. While a notice of the routine is unread,
  the next one of the same day is added to it, where it took its place. The push and the e-mail still come with every
  run (docs/ROUTINES.md).
- Administration: **Administration › AI** shows under **Tokens** how much each person uses the AI, today, in 7 and in
  30 days; **Show the chat and routines apart** divides it. Tokens are pieces of words, by which AI services bill.
  They are shown as the service counted them, and requests that came without a count are named as such; nothing is
  estimated. The list of runs shows them for each run. Type what your service asks for a million tokens read and
  written in the settings of the AI assistant, under **Administration › Plugins**, and you also see about what the
  last 30 days cost. Everybody sees their own use under **My account › AI**, without the cost. The counts are kept for
  35 days (docs/AI_ASSISTANT.md).
- AI service: a setting **Context window (tokens)** for a model on a server of your own. Ollama often reads only a few
  thousand tokens at once and leaves out the start of a longer message without a word, and the rules stand at the
  start. With a number here, such as 16,000, Ollama is told to use it, and what the chat and routines send stays
  within it. It is 0 at first, which changes nothing (docs/AI_ASSISTANT.md).
- Databases: several rows are changed at once. Tick them in a table, or its cards on a phone, press **Edit** (a pencil
  on a narrow phone), and choose a column and its value: mark ten tasks as done, or put one person on all of them.
  People, linked rows and the choices of a multi-select column can be added, removed or replaced, and **Empty the
  cells** empties the column. A question says first in how many rows something changes, and either all of them are
  changed or none. Then **Undo**, in a line above the table, gives each row back what it held, except for rows that
  somebody has changed since. It works for up to 1,000 rows at a time, and routines run for each row that changes,
  within their limits (docs/DATABASES.md).
- Buttons: a question of the type **Choice** in a button's form can take its choices **From a column** of a database,
  so that nobody keeps the same list twice. A select, multi-select or status column gives its options, and a relation
  the rows it leads to, with a search: "Which group do you train in?" then offers the groups that your swimming club
  has today. On a public link, visitors see the names of the options, and never rows (docs/BUTTONS.md).
- Buttons: with **Several choices**, an answer to such a question holds more than one, with **All ticked at first** if
  you like. Each choice goes into a multi-select column or a relation by itself. For a question about a date there is
  **Starts with today** (docs/BUTTONS.md).
- Buttons: you get a notice when somebody else takes over a public form that you published, as its answers then run
  with the rights of that person (docs/BUTTONS.md).
- Pages: **Start new pages full width**, under **My account › Appearance**, is for whoever turns **Full width** on in
  page after page. It counts for the pages, databases, rows, inbox notes and daily notes that you create. What comes
  from a template keeps the template's width (docs/EDITOR.md).
- Databases: a row that is opened beside the page shows its cover. Whoever may edit the row changes it there, or gives
  it a first one with **Add a cover** (docs/DATABASES.md).
- Import: say of your own notes that they are yours. What is imported counts as from outside, so the assistant's
  changes wait for your press whenever it has read it. Tick **I wrote this myself** as you import files, a CSV file or
  from Notion, and they no longer wait because of it; before a CSV file goes in, a small window now opens for this.
  For what is there already, the menu of a page, a row or a table has **No longer count as from outside…**, if you
  have full access to it. It asks first, as the mark can't be put back (docs/AI_ASSISTANT.md).
- Templates: after you export a template to a file, or share it with the whole server, the app says how many of its
  routines aren't in it, and why (docs/EDITOR.md).
- AI agents: they can read and write a page, and the content of a new row, as the editor's JSON, for what Markdown
  can't say: `read_page` gives it with `format: "json"`, and the writing tools take it as `content` (docs/MCP.md).
- AI agents: `whoami` tells an agent whose account it works for, by name and id but without the e-mail address, and
  which spaces it reaches. `update_page` also sets full width, compact, template and the description of a database,
  and locks a page. No tool takes a lock off again; a script with a write token still can (docs/MCP.md).
- AI agents: new tools copy a page or a row, list the trash and take something out of it, make row templates and
  choose the default one, and put rows, columns and views in order. `move_page` puts a page at a place among the
  others or, once confirmed, into another space. Copies go without the steps of buttons that lead outside the token's
  spaces, and the answer says so (docs/MCP.md).
- AI agents: with the Map plugin on, an agent can make a column for places, put a map on a page and change it. It can
  also keep columns side by side on a phone, and take an empty column out of a group of three (docs/MCP.md).
- API: `GET /api/workspaces/:id/pages` gives the settings of each page (`fullWidth`, `compact`, `locked`, `font`,
  `description`), and a new row takes `content` in the place of `markdown`. With a write token, pages can be copied
  and the trash of a space be listed, and all columns or all views of a database are put in order in one request
  (docs/API.md).
- Plugins: the argument of a route's handler has `signal`, which is aborted when the person leaves before the reply is
  over. `whispmind.ai.tellAnswer` tells people on their devices that an answer has come in a conversation they left.
  `whispmind.ai.complete` also gives the tokens that were used, `whispmind.ai.quick` takes with `askedAt` when a
  question was first asked, and a panel's `ready()` says whether the plugin knows by now if the panel is to be shown
  (docs/PLUGINS.md).

### Changed

- Assistant: what is there already isn't added a second time by itself. Ask for milk and bread while milk is on the
  list and not ticked off, and the bread is added; for the milk a card says "Already in Shopping: Milk", with **Add
  again**. "Add another milk" and "add it anyway" add it. Only the same title in the same database counts, whatever
  its case and accents, and only while it isn't done; where the rows have dates, the day counts too, so that a coffee
  yesterday and one today are two entries. And "Tick off the milk", when it is ticked, is answered with **Already so**
  and asks for no press (docs/AI_ASSISTANT.md).
- Assistant: the built-in help knows the new parts of this version. Ask the assistant how to change several rows at
  once, or why a routine was missed.
- Routines: a service that is away for a few minutes no longer pauses a routine that runs often. Five failures in a
  row pause it only when half an hour or more lies between the first and the last, and twenty however soon. A webhook
  of a routine is called once more after two seconds when nobody was reached, or when the server there was too busy
  (docs/ROUTINES.md).
- Routines: a weekly or monthly routine whose time passed while the server was off for more than a day says "Missed"
  in its history and stands under **Needs a look** until its next run. **Run again** does it now. As before, a time is
  only made up for within a day (docs/ROUTINES.md).
- Routines: runs that failed stay in the history for 7 days, up to 20 of them below the latest 20, and the notice
  about a failure opens the history at its run. On a routine that runs often, such a run was gone within the hour
  (docs/ROUTINES.md).
- Routines: **Run again** on a failed run says what that run had already done, such as rows that it added, and asks
  before it does all steps once more (docs/ROUTINES.md).
- Routines: an AI step is skipped when fewer requests of the day are left than it needs for a result. Before, the run
  spent the last ones and failed. The history says that the AI budget is used up, or that too little of it is left
  (docs/ROUTINES.md).
- Routines: a list of more than 20 websites is kept as you typed it. A line under the box says that it is too long,
  and the routine is saved once some are taken out. Before, all after the 20th were dropped without a word
  (docs/BUTTONS.md).
- AI agents: an agent that corrects a sentence in a page no longer wipes out the rest. `replace_page_content` and
  `replace_page_section` leave each block as it is when its Markdown comes back unchanged, with its colours, columns,
  files and mentions. When a change would take such a block apart, nothing is written and the answer names the block;
  `confirmLoss: true` accepts the loss. A chart or a button that stands in the page by itself stays in any case, and
  `read_page` names what its Markdown leaves out. Scripts get the same from the API with `"keep": true` (docs/API.md).
- AI agents, scripts, buttons and routines: the Markdown that they send can hold highlighted blocks (`> 💡 text` or
  `> [!note]`), toggles, and highlighted and underlined text, as an imported file could before. So a page that is read
  as Markdown and sent back keeps them. A highlight comes back yellow, as Markdown has no colour. A note for the inbox
  that begins with a quote, a toggle, code or a table keeps that line, and its first words become the title
  (docs/API.md).
- API: `expected`, in a change of a row, takes the names of columns and choices as `values` does, and a column that
  doesn't exist or is worked out is refused with `400`. Until now both always answered `409` (docs/API.md).
- Android app: a link to another website opens in the phone's browser, and a mail address in the mail app: in a page,
  in a table and under an answer of the assistant. Until now the website took the place of the page in the app, or
  nothing happened. Signing in with SSO or connecting a Google account stays in the app (docs/DESKTOP.md).
- Speed: a small server can export a large space. With 2,000 pages and 5,000 rows, 6.3.6 failed even with 1 GB of
  memory; now it takes 11 to 14 seconds and about 210 MB, also with 512 MB, and the server answers others meanwhile.
  Where there was memory enough before, an export now takes up to twice as long. If a page in it is deleted for good
  before its turn, or a database or a row goes to the trash, the download breaks off: start it again
  (docs/DEPLOYMENT.md).
- Speed: deleting a database for good, during which the server answers nobody, takes less than a second with 5,000
  rows, where it took 4, and about a second with 20,000, where it took 19 or more. The template gallery opens without
  reading every shared template with its files.
- For those who build the desktop app themselves: it needs Rust 1.94 or newer (docs/DESKTOP.md).

### Fixed

- Assistant: "tomorrow" in a question that is only answered on the next day, as when the card about the web waited
  over night, is still the day after your question (docs/AI_ASSISTANT.md).
- Assistant: when a model used up the length of its answer with thinking, the chat and the run of a routine say so and
  name the settings that help. The chat said "The answer was cut: it is too long." under no answer at all
  (docs/AI_ASSISTANT.md).
- Assistant: it comes back by itself when the network failed just as the app was opened. Its button was missing until
  a reload, and the app said that the assistant isn't set up. In the menu of a selection, the sign-in page of a proxy
  is no longer taken for the AI's text.
- Assistant: a row that still waits for your press on a card isn't written a second time when you ask for something
  more.
- Assistant: "Oui, et ajoute-le à ma liste" and "Sí, y luego…" are read as a yes to the card about the web. In
  Spanish, the assistant's messages and settings address you as "tú".
- Assistant: long answers with a model on your own network no longer grow beyond the room it has, and the progress of
  a routine no longer shows the model's thoughts while it runs.
- Assistant: adding a place on the map, or a result in test management, no longer marks the whole table as one that a
  calendar fills. In a table with that mark, the assistant's changes always wait, and webhooks that take their address
  from a column fail. Tables that are marked already stay so (docs/BUTTONS.md).
- Web: a page that shows nothing without scripts no longer takes the place of one with content, and pictures, tables,
  presentations and recordings among the results are no longer asked for. A day written without its year, such as "Sat
  14 March", gets the year that the page keeps for it, and a list that stands beside the main part of a page is read
  too (docs/AI_ASSISTANT.md).
- Search: it finds the pages that fit best and that you may see also when hundreds of others are in the trash or in
  spaces that you can't read. It could find nothing then. The search of a published site and what the assistant finds go
  by the same rule, and a word with thousands of matches is answered several times faster.
- Routines: a routine that waits until a number becomes 1234.5 goes off however you typed the decimal mark. With a
  comma, as in German or French, it never did (docs/ROUTINES.md).
- Routines: an entry whose name the AI gave under another word, such as "title" for a column called "Name", is no
  longer added as "Untitled". A server that starts with its clock days behind no longer loses the history of its
  routines. And turning a routine off in its window no longer moves everything below the switch.
- Databases: the name of a database inside a page is saved while you type, also when you close the tab or have no
  connection. It was saved only when you left the field.
- Databases: a calendar lists the entries of a day by the clock, below those that have no time or go on from the day
  before. 18:00 could stand above 9:00, and an evening that goes past midnight above the morning. On a phone, the
  arrows stay beside **Today**, and a time is no longer broken in two.
- Databases: a gallery with a row limit in a linked view says again how many rows it leaves out, and offers to show
  more. When a column or a view can't be deleted, the app says why; it came back without a word. When a row template
  is repeated, the notice to people mentioned in it names the new row and not the template.
- Pages: when somebody renames a page or changes its icon, everybody who has it open sees that at once. A name given
  without a connection shows wherever it stands, not only in the sidebar.
- Pages: a page dropped between others in your personal space lands where you drop it. It could come to stand one
  place too early, or not move at all.
- Pages: **Recently visited** no longer lists rows that only have a tab, nor puts a page first because somebody else
  renamed or locked it while you had it open.
- Pages: a comment started from the menu of a block has the cursor in its field. **Upcoming events** on a compact page
  can be folded up again with **Collapse** (docs/EDITOR.md).
- Phones and tablets: the bar at the top of a page fits. It keeps the way back to the page above, the page's name, a
  sign for the connection and the **⋯** menu. What it has no room for is in that menu, with whether the page is
  locked, what you may do with it and when it was last edited. On a phone the way back could not be tapped, and
  buttons were cut or lay over each other (docs/EDITOR.md).
- Phones and tablets: the line you are writing, or tap, stays above the formatting bar. The lines to choose people,
  linked rows and dates, and **By page** and **By date** in **Tasks**, are large enough for a finger. The settings
  button of a figure no longer covers the message that asks for its database. **My account** marks the right section
  after you tick a switch. When you share a page, you can read whom you are about to invite.
- Buttons: a long name on a button that is shown as a tile ends in three whole dots. They were cut off, or lay over a
  hyphen.
- With the keyboard: when you close a menu or a panel, you go on from the button that opened it. Until now the next
  Tab began at the top of the app.
- Typing Japanese or Chinese: the Enter that ends a word no longer picks an entry, sends a comment or, in Safari, a
  question to the assistant, nor saves half a name. The Escape that drops a word no longer closes the menu, the row or
  the assistant around the field.
- Without a connection: signing out first sends what still waits, changes as well as what you wrote on pages, also on
  those you have left since. When something can't be sent, it asks before that is lost, and names the pages. Until now
  it was deleted without a word. If there is no connection at all, you stay signed in, and everything goes on waiting
  (docs/DEPLOYMENT.md).
- Without a connection: behind a Cloudflare tunnel, a server that is off counts as offline, and your changes wait for
  it; the app showed "Error 530". A change made just as the sign-in of a proxy in front of the server ran out is kept
  and sent later. And what you type right after signing in again in the same tab is saved (docs/DEPLOYMENT.md).
- Public forms: when an option was renamed or deleted while a visitor had the form open, it now offers what there is
  and keeps the rest of what was typed. Until now the answer was refused until the page was loaded anew.
- Import and export: a space with more than 32,766 pages can be exported; before, that failed. Code in a list, also
  with empty lines in it, is read as code from a Markdown file.
- Desktop app on macOS: the space under **On this computer** opens, where the window could show "Not found"
  (docs/DESKTOP.md).
- Desktop app on Linux: when you turn on the microphone, it says that the app gets none there and that a browser does.
  It named a setting that doesn't exist (docs/DESKTOP.md).
- Android app: the widget with a list no longer shows a row twice when its box went away right after a press.
- With a browser or a web view that is too old to show all colours, a line above the page says so and what to update.
  Some buttons, such as the one to sign in, could not be seen, and nothing told why (docs/DESKTOP.md).
- Plugins: the frame for a block whose plugin isn't installed no longer asks you to reload the page.
- Administration: the activity log says in words when a public link or a form was taken over, or a form got a new
  version.

### Security

- A routine or a recurring template that is saved with an API token only reaches the token's spaces when it runs,
  whoever sets it off. Until now it ran with all rights of its owner, and with a formula column changed afterwards it
  could bring a value from another space within reach of the token. The routine's settings name the spaces; saving it
  in the app lifts the limit. What it makes from a template goes without button steps that lead outside these spaces,
  and button columns without steps that notify people. Routines saved before the update, and buttons, aren't held to
  it: look through those that your tokens wrote (docs/API.md).
- The text of an AI step can no longer replace the address of a link that you wrote around it in a routine. The text
  is read once more as the page will read it, and leads only to your addresses and to those that the run found
  (docs/AI_ASSISTANT.md).
- Words of others stay theirs for the assistant when a button in a shared page writes them into your own pages, or
  when the assistant copies them there after **Apply** or **Insert in the page**. They counted as your own, and could
  then lead to a change that is made at once (docs/AI_ASSISTANT.md).
- With **Questions on everything one can read** off, the AI service is told the names, columns and choices of no other
  database than those of the open page, unless your question names one (docs/AI_ASSISTANT.md).
- A question about files, such as "What changed in README.md/CHANGELOG.md?", no longer lets the assistant search the
  web without the card that asks you. It was taken for a web address (docs/AI_ASSISTANT.md).
- A public form whose link was removed isn't opened again when somebody who still has its settings open changes the
  password or the end date (docs/BUTTONS.md).
- The search no longer finds rows by the name of somebody whose account was deleted. The update also takes such names
  out of the search texts that are there.

### Nootion's notes for 6.4.0 (2026-12-27), as written

#### Added

- Databases: the **Edit** action of the selection bar also changes relation and person columns on every selected row:
  add related rows or people to each row's own, remove some, replace them or clear them; a two-way relation follows on
  the other side (#150).
- My account › Appearance › **Start new pages full width**: the pages, databases, database rows, inbox notes and daily
  notes you create start full width, instead of turning Full width on page after page (#146). Each page can still change
  it in its menu.
- Assistants connected over MCP: a `whoami` tool tells which user the connection acts as (id, name, role) and what it
  can reach, to put itself in a person column or filter a search by author (#147). `update_page` also changes full width,
  the font and a database's description, and the writing tools take the editor's JSON (`content`) for what Markdown
  can't say; `read_page` gives it with `format: "json"`.
- API: the list of a space's pages gives each page's `fullWidth`, `locked`, `font` and `description`, and a new
  database row takes `content` (the editor's JSON) besides `markdown`.

#### Fixed

- Desktop app on macOS: the space on the computer opens at launch instead of showing
  `{"error":"not_found","message":"Not found"}` (#151).
- Markdown sent through the API and the MCP tools keeps callouts (`> [!note]`, or a quote starting with an emoji),
  `<details>` toggles, `==highlights==` and `<u>underline</u>`, as the import from files already did: a page exported
  as Markdown and sent back keeps its layout (#145).
- MCP: `read_page` shows the cell values of any database row; in a database of more than 1000 rows, those past the
  first thousand looked like ordinary pages (#148).

## [6.3.6] - 2026-12-29

Whispmind 6.3.6 gives the assistant one chat. You no longer choose between **Quick**, **Direct answer** and **Work in
steps**: you ask, and the assistant decides what the question needs. It answers at once, looks into your pages and
databases, looks in the help, looks something up on the web or makes the change you asked for, and it shows what it is
doing meanwhile. The web takes your yes: a card asks before the first search, and **Always** ends the asking. The voice
chat says that it is looking something up, asks for that yes aloud, and listens in the language you speak. A routine
that searches the web can be given pages that it reads at every run.

What to know before upgrading: make a backup of the data folder. There are no migrations: your pages, databases,
conversations and settings stay as they are, and nobody has to sign in again. Some things behave differently afterwards.
The three kinds of answer are gone, with the switch above the field, the depth, the card before a run and the buttons
that offered to work in steps. One kind replaces them: it looks up what an answer needs by itself, several things at a
time and more than once, so what was worked out in steps is now looked up within the answer. Earlier conversations stay
readable, and an answer that was worked out in steps keeps its card. For administrators: the chat now goes by the
switches of **Administration › AI** that spoke of runs. Where **Allow AI runs** and the switch for the web are on and a
search service is set up, the chat searches the web and reads pages by itself, for members and never for guests; where
both were on for work in steps, this holds from the update on. Each person is asked first, on a card with **Yes**,
**Always** and **No**: Yes counts for the conversation, Always for all, until they take it back in the chat's settings.
Where one of the switches is off, the chat uses no web, and says so when it is asked to. A web search of the chat counts
as one request of the day, and so does each further time the model is asked for one answer: an answer that looks
something up counted once, and now counts two or three times, or more for a hard question, so a low **Requests per
person per day** is reached sooner. One answer makes at most 4 web searches, and one person at most 60 an hour. Typed
questions are answered with the effort of **Thinking effort: chat**, or the one chosen for the conversation, where the
quick kind used Low unless one was chosen: with that setting at High or Maximum, an answer begins later than a quick
answer did, above all to a hard question, and costs more. Choose **Fast** in a conversation, or lower the setting, for
the answers of before. After the update, reload all open tabs: an older tab keeps its three kinds until then, and its
quick answers look into your pages, but not on the web. The Android app and the desktop app of 6.3.5 go on working with
the new server. For plugins: the pieces of the browser for the three kinds stay exported as they were, the argument of a
route's handler has `session`, and a plugin that answers with `whispmind.ai.quick` itself has to follow its rounds (see
Changed). A routine that searches the web can be given up to five web pages to read at every run; none reads more than
before until somebody names some.

Going back to 6.3.5 works, and you don't need that backup for it: no migration ran, and 6.3.5 starts on the data folder
as it is. It shows the answers that 6.3.6 wrote with their text, without the line that says what was looked up. An
answer that still waits for a yes on its card shows there as an empty answer: ask the question again. What people chose
for the web, Always or the yes of a conversation, is ignored there, as is the language chosen for the voice. The web
pages named for a routine aren't read by 6.3.5, and are lost when the routine is saved there.

### Added

- Assistant: the chat looks things up by itself. When it wasn't given enough for an answer, the model asks for what it
  needs, up to four lookups at a time, and goes on with what was found: passages and rows by words, a page or a row in
  full, the table of a database, the rows of some days, a section of the help. "What did we decide about the heating,
  and is the plumber on the list of tasks?" reads the page and the table in one go. For one answer the model is asked up
  to 3 times at **Fast**, 5 times at **Standard** and 8 times at **Thorough** and **Maximum** (docs/AI_ASSISTANT.md).
- Assistant: the chat looks things up on the web, where administrators allow it and a search service is set up. "When
  does the swimming pool open on Sunday?" searches, reads the best pages and answers with their numbers; the pages stand
  under the answer with their site, and open after a question. An address in your question is read too: "Summarise
  https://example.org/opening-hours". The model never writes an address itself: only what a search of this answer found,
  or what you typed, is read (docs/AI_ASSISTANT.md).
- Assistant: before the first search, a card asks **Look this up on the web?**, with the words it would search for and
  the search service they go to, and **Yes**, **Always** and **No**. Yes counts for the conversation, Always for all. A
  typed or spoken "yes" or "no" answers the card too, and what you say beyond the yes goes along: "Yes, and then add it
  to my shopping list". No card comes when your question itself names the web ("search the web for…", "google…") or
  holds the address to read. Under **Settings** in the chat, **Looking things up on the web** takes an Always back, and
  **Take back** the yes of a conversation, also for the answer that is being written. A yes holds for the search service
  it was given for, and a card can be answered for 12 hours (docs/AI_ASSISTANT.md).
- Assistant: a question that says not to use the web is answered without it, whatever you allowed before: "Don't search
  the web: what do my notes say about the pool?" (docs/AI_ASSISTANT.md).
- Assistant: an answer shows what it is doing: a line for each lookup while it runs, such as "Searching the web: «pool
  opening hours»", a clock from the first second, and the text as it is written. Once the answer is there, the lines
  fold into one, such as "Looked up on the web: example.org · 8 s", which opens to the pages that were read and says why
  one wasn't (docs/AI_ASSISTANT.md).
- Voice chat: it listens in the language you speak, which need not be the language of the interface: the one chosen on
  the device, else the device's own. Where the device and the interface differ, the window asks once **Which language do
  you speak?** and listens once you have chosen; it shows the language and lets you change it. The voice that reads and
  the voice's own sentences follow it (docs/AI_ASSISTANT.md).
- Voice chat: it says "I'm looking it up on the web." when it does, and "One more moment." when that takes long. Before
  the first search it asks aloud, with the words when they are short, "Shall I search the web for «pool opening hours»?
  Say yes or no. Yes counts for this conversation.", and hears your answer. The screen stays on only while the voice
  chat is active, where the browser can keep it on: while the microphone is off, it goes off as usual
  (docs/AI_ASSISTANT.md).
- Routines: a routine that searches the web can be given up to five web pages that it reads at every run, whatever the
  search finds, under **More options**: **Always read these pages**. Copies and templates come without them. The box of
  websites stays what it was: an address typed there limits the search to its site, and is not read because of that
  (docs/ROUTINES.md).
- Plugins: the argument of a route's handler has `session`, true when the person themselves sent the request from the
  app. `whispmind.ai.lookLimits` gives the bounds of what an answer looks up. `whispmind.ai.namesTheWeb`,
  `refusesTheWeb` and `plainConsent` read what a person says of the web. In the browser, `ui.ai.consentWords(message)`
  reads a short yes or no, `ui.ai.plainConsent(message)` says whether it was nothing more, and `ChangeCards` takes
  `asking` (docs/PLUGINS.md).

### Changed

- Assistant: the chat has one kind of answer in the place of three. The switch **Quick**, **Direct answer**, **Work in
  steps** above the field is gone, with the depth of a run, the card that asked before a run and the buttons that
  offered to work in steps. The tabs **This page** and **Everything** stay: they say where a conversation belongs and
  what the assistant is given at first. Earlier conversations stay readable, and an answer that was worked out in steps
  keeps its card, its steps and its suggested changes (docs/AI_ASSISTANT.md).
- Assistant: a typed question is answered with the thinking effort of the chat, the plugin's setting **Thinking effort:
  chat** or the one chosen in the conversation, where a quick answer used Low unless one was chosen. A spoken question
  keeps Fast unless one was chosen. A higher effort also lets the assistant look things up more often and for longer:
  all the lookups of an answer have 20 seconds, and 45 at **Thorough** and **Maximum** (docs/AI_ASSISTANT.md).
- Assistant: each time the model is asked counts as one request of the day, also the second and third time for one
  answer, and so does each web search of the chat. A request that the service didn't take is given back. The model can
  have at most 4 things looked up at a time, one answer makes at most 4 web searches and reads at most 8 web pages, and
  one person causes at most 60 web searches an hour (docs/AI_ASSISTANT.md).
- Assistant: the changes of an answer are made as soon as the model writes them, before anything that it asks to be
  looked up beside them. "Add milk to the shopping list, and tell me what is on today" adds the milk first, at once
  where you have changes made at once, and then answers. A change that rests on something read on the web always waits
  for **Apply**, and so does one you ask for after such an answer, as with "write that down": the assistant is given
  that answer again, so it knows what "that" is (docs/AI_ASSISTANT.md).
- Assistant: an answer is as long as the question needs: a fact briefly, more when you ask for more, a summary, a plan
  or a draft. It gives the number of its source after a fact, like [1], also for the page that is open.
- Assistant: an answer that is stopped, or whose connection breaks, keeps what it changed before. The chat shows the
  changes with **Undo** and says "Stopped. What was changed before stays, and can be undone." (docs/AI_ASSISTANT.md).
- Assistant: **Try again** never makes a change twice. When an answer put milk on the shopping list and the AI service
  then failed, trying again goes on with that answer: the milk stays on the list once, and the rest of the answer is
  worked out anew (docs/AI_ASSISTANT.md).
- Administration: **Administration › AI** says what its switches open for the chat. **Let runs search and read the web**
  is now **Let the chat and routines search and read the web**, **Let guests start runs** is **Let the chat make changes
  for guests too**, and the help under **Allow AI runs** and **Runs per person a day** says what they mean for the chat,
  which starts no run any more (docs/AI_ASSISTANT.md).
- Voice chat: the large button stops every answer, also one that is looking something up. "Done." is said as soon as
  something is changed, and no longer at the end of the answer. There the voice says how to take it back: "Say “undo” to
  take it back." Asking by voice for work in steps is gone with the steps (docs/AI_ASSISTANT.md).
- Web: the server reads four web pages at a time, where it read two. The chat takes at most three of them, so that a
  routine always has a turn (docs/AI_ASSISTANT.md).
- Plugins: `whispmind.ai.quick` works in rounds. Its `look()` is gone: after each reply, `next()` does what the reply
  asks for and says whether the model is to be called again. The question takes `v`, `turns`, `lookMs`, `web`,
  `answerOf` and `said`, and `help` says with `on` whether the help can be looked into. The pieces of the browser for
  the three kinds (`RunMode`, `StepsButton`, `RunOffer`, `looksComplex`, `needsConsent`, `consentMemory`) stay exported
  and unchanged, though the assistant's chat no longer uses them (docs/PLUGINS.md).

### Fixed

- Assistant: asked to look something up on the web, a quick answer could only say that this would need steps. The chat
  now looks it up. Where it can't, it says why in one sentence: no search service is set up, the administrators haven't
  allowed it, or guests may not.
- Assistant: a number in brackets that no source has, such as [2] under an answer with one source, is taken out before
  the answer is kept. So are links to addresses that the answer didn't read, images, and the short names the model uses
  for rows and pages. Code stays as it is written, and so do the addresses in your question and numbers that are no
  references, such as `row[0]`. The same holds for an answer that was stopped, and for what **Insert in the page**
  writes (docs/AI_ASSISTANT.md).
- Voice chat: a change is named in the language you speak. With an English interface and German speech, the voice said
  "Added to Shopping: Milk." and then "Erledigt."; it now says both in German.
- Voice chat: an answer that fails no longer cuts off the sentence that is being said. It is said to its end, then the
  microphone rests.
- Voice chat: a spoken question no longer empties the text field. What stands there stays, such as a question that was
  refused before.
- Assistant: in Spanish, the chat's own texts address you as "tú" throughout, as the rest of the app does. Thirteen of
  them said "usted".
- Security: an address of the local network is refused in its translated IPv6 form too, such as
  `http://[::ffff:0:10.0.0.8]/`, wherever the server opens an address that somebody typed.

## [6.3.5] - 2026-12-28

Whispmind 6.3.5 improves the AI routines and the assistant. A routine that looks for entries leaves out what you moved
to the trash, what still waits for your OK and what is over already, and it tells the same name in two towns or in two
years apart. A date or a set time is tried again after a short outage, and a routine whose column was deleted is paused
and says why. The assistant's quick answers read the table of a database you ask about, can ask for the rows of other
days, and say when a change was left out. Work in steps is given more of what it needs, and the steps of a run say when
a web page was read in part and why one wasn't read.

What to know before upgrading: make a backup of the data folder. There are no migrations: your pages, databases and
settings stay as they are, and nobody has to sign in again. Some things behave differently afterwards. A routine no
longer adds an entry again that you moved to the trash, nor proposes again what still waits for your OK. If you deleted
an entry before its day, the routine leaves out the same thing on other days too, until three months after its last day;
delete it for good, and the routine forgets it. Where a routine says after which date an entry is over, it no longer
adds what is over by that date. When the web address in a row may not be opened, as in a trial or when a form wrote it,
a routine that was to add rows from it adds none, unless it read another web page, and its run is skipped. A result that
has to be checked waits for your OK when the corrections it needed could not be made. A routine is paused, and its owner
told, when a column that sets it off was deleted or became a type that can't set it off. A date or a set time is tried
again after 5 minutes, then after 15 and after 45 more, when the request for the forecast fails or no AI service is set
up as it starts. The AI run of a routine tries a step again four times when the AI service is too busy or down, so it
may wait about 19 minutes before it is skipped, where it waited half a minute. Quick answers send a service on the
internet that is set up with its address, like DeepSeek, OpenRouter or Groq, as much text as the other services: up to
about four times as much as before, which can cost a little more per question. A model of your own gets as much, unless
it is set up as Ollama or its address is one of the server itself or of your local network (see Changed). A question
that holds the name of a database as words of its own also sends the table of that database. Work in steps sends more
text too: at **Thorough**, what was read goes with the notes, and a follow-up question carries more of the answer before
it. A question on everything waits at most 15 seconds for the search by meaning, 45 with Ollama or an address of your
own, and is then answered by words. **Add columns that help** now adds a column **What it is** as well. After the
update, reload all open tabs: an older tab shows none of the new lines in the chat and in the steps of a run, and calls
a routine that was paused for a column "Paused after errors". The Android app and the desktop app of 6.3.4 go on working
with the new server.

Going back to 6.3.4 works, and you don't need that backup for it: 6.3.4 starts on the data folder as it is. Routines
then find entries in the trash again, propose again what waits for your OK, and skip a date or a set time at once when
the forecast or the AI service is away. A routine that was paused for a column stays off there: the list shows it as
turned off, without the reason, and the activity log has its pause as "Routine paused after repeated errors". A run that
was skipped for the web address in its row reads "Nothing to run." in the history. A result that waits for your OK can
be applied there too: its note then names what was left out for the trash, for its date or for an earlier result as
being in the database already. The column **What it is** stays, as a text column like any other.

### Added

- Routines that look for entries: **Add columns that help** also adds a Text column **What it is**, for a few plain
  words on each entry, which the rating reads. It is left out when the database has a Text column already, other than
  the reason and the place (docs/ROUTINES.md).
- Routines: a routine is paused when a column that sets it off was deleted, or became a type that can't set it off: the
  date it waits for, the column that is to become a value, or one of the columns whose changes it follows. Its owner is
  told once, and the list, the editor and the activity log say why. Choose a column under **When** and turn it on again
  (docs/ROUTINES.md).
- Routines: you get a notice when a run of yours is found unfinished as the server starts again, as after a crash or a
  step that took longer than a stop waits, to check what it did. You are also told once when three runs in a row were
  skipped because 20 results wait for your OK, or because no web page could be read (docs/ROUTINES.md).
- Assistant: a quick question that holds the whole name of a database as words of its own, such as "What is on the
  shopping list?" or "How many tasks are open?", is answered from the table of that database, with counts over all its
  rows. Two databases at most are read this way (docs/AI_ASSISTANT.md).
- Assistant: a quick answer can ask for the rows of other days than those near today, 92 days at most: "What do I have
  in May?" is answered from the rows of May (docs/AI_ASSISTANT.md).
- Assistant: the card of a change names the date of its row, so that two rows of the same name can be told apart
  (docs/AI_ASSISTANT.md).
- Web: the steps of a run say **read in part** beside a web page that is longer than the 8,000 characters read of one,
  and the model is told that it has only the beginning (docs/AI_ASSISTANT.md).
- Web: beside a page that wasn't read, the steps say why: the site refused, the page wasn't found, it took too long, it
  isn't a web page, it lies outside the allowed websites, or it has no text. A search that worked and found no page says
  **Nothing found.**, and a routine that was to add rows from the web then says that the search found nothing, not that
  it didn't work (docs/AI_ASSISTANT.md).

### Changed

- Routines that look for entries: an entry that you moved to the trash is no longer added again, and the run's note says
  that it is in the trash. If you deleted it before its day, the same thing on other days is left out too, until three
  months after its last day. Delete it for good, and the routine forgets it. As what is in the trash or waits for your
  OK would take the place of something new, the AI is asked for as many entries more, 10 at most (docs/ROUTINES.md).
- Routines that look for entries: with **Look for each kind in** set to a column of towns, the same name in two towns on
  one day is an entry for each town. This holds when the column is called like a place, such as "Town", and no Text or
  Select column says the place. Such a town only tells entries apart: two names found for one town are compared as if
  there were no place (docs/ROUTINES.md).
- Routines that look for entries: the AI that writes the rows is told up to 200 choices of a column, where it was told
  the first 40, as far as their names leave room.
- Routines and assistant: a value that the AI gives for a cell is read as people write it: a day such as 15.01.2027 or
  15 January 2027, two days as a span, a number such as 2,5, 1 200 or 1.200,50, and ja, nein, oui, non, sí and sì. A day
  without its year is still not taken. Nor is one group of three digits after a comma, such as 3,141 or 1,000: it may be
  a thousand or three decimals.
- Routines: a date or a set time is no longer skipped at once when the request for the forecast fails, or when no AI
  service is set up as it starts, as when the assistant is off or restarting. It is tried again after 5 minutes, then
  after 15 and after 45 more, as long as that is not too late for it. Meanwhile the history says that the run waits for
  its turn, which may take about an hour. If a later time of the same schedule comes before one of these tries, only the
  later one runs. If the routine is turned off, taken over, or changed in when it runs or what it does while the run
  waits, that run is skipped. A change in a database and a run by hand are skipped at once, as before
  (docs/ROUTINES.md).
- Routines: the AI run of a routine tries a step again four times when the AI service is too busy or down: after 5 and
  30 seconds, 3 minutes and 15 minutes, or after the time the service asks for, up to 15 minutes. It tried twice, within
  half a minute. A date or a set time gets no further try after that. The notice after three skipped runs says that the
  service did not answer or was too busy (docs/AI_ASSISTANT.md).
- Routines: when the web address in a row may not be opened, as in a trial or when a form wrote it, the run's note says
  that it wasn't opened. A routine that was to add rows from that address, and read no other web page, then adds none:
  its run is skipped, and the history says why. Before, such a run went on and could add rows from the row's values
  alone (docs/BUTTONS.md).
- Assistant: a row that a quick answer moves to another day keeps its time, and one with an end its length, also when
  you name a new time, unless you say otherwise (docs/AI_ASSISTANT.md).
- Assistant: the rows that a quick answer reads carry their weekday, and yesterday is named, so that questions about a
  weekend or "last Friday" need no counting. When it looks something up, it reads the databases whose names fit its
  words best, not the two that were changed last.
- Assistant: "Tell me…", "Show me…" and, in English, German and French, a question without its question mark, such as
  "Do I have anything on Friday", are taken for questions. Polite requests such as "Können Sie…", "Tu peux…", "Me
  puedes…" and "Mi puoi…" are taken for requests, as "Can you…" already was.
- Work in steps: when a run may suggest changes, the model is asked to name in its answer each thing to add or change,
  with its values, as the suggestions are written from that answer alone. When a call can't hold all of the answer, as
  with a small model and a long answer, they are written from its beginning, and a line under the answer says so. A
  suggestion can also change the rows that the run read in a database, 60 at most and shared among the databases it
  read, with their dates and checkboxes in view; before, it added new rows beside them or suggested nothing. A row that
  a suggestion moves to another day keeps its time, and one with an end its length (docs/AI_ASSISTANT.md).
- Work in steps: at **Thorough**, the answer is written from what was read as well as from the notes, whenever both fit
  one request to the model (docs/AI_ASSISTANT.md).
- Work in steps: a follow-up question is given the answer before it at length, up to 6,000 characters, and a message
  that is cut says so. The steps that check and correct the answer are given the conversation too, as far as there is
  room, so that "Summarise that" is no longer judged as resting on nothing (docs/AI_ASSISTANT.md).
- Web: a search keeps a page once however its address is spelled, with or without `www.`, a last slash or `utm_source`,
  and asks for ten results so that five remain. Addresses that end in `.pdf`, `.jpg`, `.png`, `.zip`, `.ics` or `.docx`
  are no longer asked for, as only web pages and plain text are read (docs/AI_ASSISTANT.md).
- Web: for a routine, the model is asked to word its searches as key words rather than a sentence, to keep a place that
  the instructions name, and to write "this week" as the month and year it falls in (docs/AI_ASSISTANT.md).
- Web: a website typed with `www.` in a routine's own list also stands for the same site without it (docs/BUTTONS.md).
- Web: when a page can't be read, the few lines that the search service gave of it go to the model as an excerpt of a
  search result, not as a web page. A routine no longer writes rows from such an excerpt, nor links them to that page
  (docs/AI_ASSISTANT.md).
- AI service: quick answers send the full page and conversation to a service on the internet that is set up with its
  address, like DeepSeek, OpenRouter or Groq. Only Ollama and addresses of the server itself or of your local network
  get the shorter message, as a model there takes long to read a long one: `localhost`, a private address such as
  `192.168.1.20`, and a name without a dot or ending in `.local`, `.lan`, `.internal`, `.home.arpa` or `.fritz.box`. Any
  other address gets the full message, also when the model there is your own (docs/AI_ASSISTANT.md).
- AI service: the chat and the selection menu ask a service that is busy for a moment once more by themselves: after the
  wait it names when that is 3 seconds at most, or after a second and a half. The request counts once, and a longer wait
  is said at once (docs/AI_ASSISTANT.md).
- AI service: a question on everything waits at most 15 seconds for the search by meaning, 45 with Ollama or an address
  of your own, and is then answered by words, as are the questions of the next minute. Indexing that fails waits longer
  each time, up to 15 minutes, where it tried again every 15 seconds (docs/AI_ASSISTANT.md).

### Fixed

- Routines that look for entries: a routine that asks first no longer proposes the same rows in every new result while
  an earlier one waits for your OK: only what is new waits beside it, and the same goes for a new rating. The run's note
  says how many suggestions were left out because they wait, and names none of them. When a waiting result is applied
  and one of its rows was added meanwhile on another day, the note names that day (docs/ROUTINES.md).
- Routines that look for entries: a routine that says after which date an entry is over, under **Over after the date
  in**, no longer adds entries whose date in that column has passed already. The run's note names them
  (docs/ROUTINES.md).
- Routines that look for entries: a page that lists one name at several places, such as the Christmas markets of a
  region, gives an entry for each place, not only for the first. A market that lasts for weeks no longer keeps out every
  other one whose name is one word longer. Limits stay. Where a Text or Select column says the place, a name of three
  words or more at two places on the same day still counts as one. And of one name at two places, the second is left out
  when a later run finds it (docs/ROUTINES.md).
- Routines that look for entries: entries without a date that differ only by the year in their title, such as "Tax guide
  2026" and "Tax guide 2027", are added as two. The same thing found as "Bike tour" and as "Bike tours" is added once.
- Routines that look for entries: a routine whose entries all lie in the past, such as a collection of articles, could
  find the same articles at every run and so reach nothing new: the AI was told of none of them. It is now told of the
  past entries that came from the pages it reads again, and asked for others (docs/ROUTINES.md).
- Routines that look for entries: with several kinds, the rows of a kind that is looked for by itself are no longer lost
  when the AI numbers it its own way or leaves its number empty. An entry found for two kinds is added under the second
  when the first has its rows already.
- Routines that look for entries: when an answer with rows is cut off, the rows that are whole are kept, and the result
  says that it was cut. Before, the run asked again or failed (docs/AI_ASSISTANT.md).
- Routines: the AI of a routine is told the routine's day as today's date, with its weekday; it was told the server's.
  "Tomorrow" and "Saturday" now count from the same day as `{{today}}` (docs/BUTTONS.md).
- Routines: a result that has to be checked waits for your OK when the check asked for corrections that could not be
  made. Before, the uncorrected text was written and sent (docs/ROUTINES.md).
- Routines: while a database is in the trash, its routines don't run, and nothing counts as a failure; they used to fail
  and get paused. A run whose row was moved to the trash before its turn came does nothing either (docs/ROUTINES.md).
- Routines: a date or a set time that found too many runs waiting for their AI turn is no longer lost: it runs with the
  next check. A set time no longer runs a second time after twenty other runs of the routine on the same day, and after
  a stop of more than a day, those that were still waiting no longer run late (docs/ROUTINES.md).
- Routines: a routine at set times in a time zone that the server doesn't know no longer stops the check of all the
  routines after it, nor breaks its owner's list. It can't be turned on until its time zone is known.
- Assistant: with a database open behind the chat, a quick answer reads its rows and counts them. It took the open page
  for empty.
- Assistant: a quick answer no longer takes a part for the whole. When more rows are near than it was given, it is told
  how many, of which database and of which days (docs/AI_ASSISTANT.md).
- Assistant: a short follow-up such as "the later one" or "make it 3 pm" finds the rows that the turn before was about,
  also the one that the assistant has just added or changed.
- Assistant: in a quick answer, "today" and what is overdue in the counts of a database go by the day of your device's
  time zone, also when the server is in another one (docs/AI_ASSISTANT.md).
- Assistant: when the model asked for more changes than could be used, a line under the cards says how many were left
  out, where the text spoke of all of them. The voice chat reads that line aloud. When the assistant takes the last
  change back and the new one isn't made ("No, make it oat milk"), the answer says so (docs/AI_ASSISTANT.md).
- Assistant: an undo that the model wrote after its changes is no longer shown as an error. Changes that it wrote after
  its text without the mark asked for no longer show as raw JSON in the chat: the answer says that nothing was changed.
- Assistant: the hint to work in steps no longer takes a date such as "am 3. Mai" or an abbreviation such as "z. B." for
  the end of a sentence.
- Work in steps: suggestions with a long page or many rows are no longer cut off and lost at 16,000 characters: the step
  that writes them now has room for 30,000.
- Work in steps: when the model writes nothing for the answer, it is asked once more before the run gives up, if a
  request can be spared (docs/AI_ASSISTANT.md).
- Work in steps and routines: a correct fact is no longer taken out of an answer because the step that checks it was
  given less of a source than the answer was written from. The result says "Only parts were read" whenever a source was
  cut for room, also a row longer than 30,000 characters, so a routine that reads many web pages shows this line more
  often (docs/AI_ASSISTANT.md).
- Web: pages that a site builder puts into one form, and lists inside a filter form, came back empty and were shown as
  unreadable. They are read now, and so are the titles of an accordion that are written as buttons.
- Web: a page that names no encoding and isn't UTF-8 was read with broken umlauts and accents. It is now read as
  browsers read such a page.
- AI service: a request with more text than the model can read at once says so in the chat and the selection menu, and
  what helps: select less text, or start a new conversation. It said "HTTP 400", or that no credit was left
  (docs/AI_ASSISTANT.md).
- AI service: thinking that a server writes into the answer itself, between `<think>` and `</think>` before the answer,
  no longer shows in the chat or the selection menu. It is neither put into the page nor kept with the conversation
  (docs/AI_ASSISTANT.md).
- AI service: when the second request of a quick answer is refused, the answer ends with the reason, and nothing is
  changed. It used to end like a broken connection (docs/AI_ASSISTANT.md).

### Security

- A service for the search by meaning may repeat in its error message the key it was sent. That message is shown to
  administrators in the chat and written to the server's log, so the key is now replaced by dots before either happens.
  The log notes a failing search by meaning when its reason changes, no longer at every question (docs/AI_ASSISTANT.md).

## [6.3.4] - 2026-12-28

Whispmind 6.3.4 makes pages handier on a phone: buttons can stand side by side or as tiles, and columns with figures can
stay next to each other. The map sends an address to the search service only when you ask for it, and an older tab or
app no longer saves over a button that a newer one set up. It also closes gaps around buttons, API tokens and what
browsers keep of a search (see Security). Several of these ideas come from the
[borotj fork of Nootion](https://github.com/borotj/Nootion) and are written anew here.

What to know before upgrading: make a backup of the data folder. There are no migrations: your pages, databases and
settings stay as they are, and nobody has to sign in again. After the update, reload all open tabs and update the
desktop app: only apps of this version or later keep from saving over newer buttons. The Android app and the desktop app
of 6.3.3 go on working with the new server. If places are missing on a map afterwards, or a routine stops with "No user
named …", see Changed.

Going back to 6.3.3 works, and you don't need that backup for it: 6.3.3 starts on the data folder as it is. Buttons then
stand one under the other again, and so do columns on a phone. A button that somebody saves there, or columns that
somebody writes in, lose the new setting.

### Added

- Buttons in a page can stand side by side or as tiles, three to a line, also on a phone: choose the **Position** in the
  button's settings. Public pages show them the same way (docs/BUTTONS.md).
- Columns can stay side by side on a phone, for figures, buttons or progress bars: on a computer, open the menu of a
  block in the columns and turn on **Keep the columns side by side on a phone**. Two or three stand next to each other,
  four or more two by two (docs/EDITOR.md).
- Map: press **Near me** again to end it. The marker goes, the map stays where it is, and the list follows the map again
  (docs/MAP.md).
- Map: the block, the **Place** column and the settings are there in German, Spanish and Italian too. Columns with names
  in these languages are recognised, such as Koordinaten, Standort, Latitud or Posizione.
- For authors of plugins: `ui.focusOnOpen` and `ui.keepEditorUnfocused`, for fields and blocks on touch screens
  (docs/PLUGINS.md).

### Changed

- Map: what you type in the search goes to the address service only when you press Enter or **Search the address**, no
  longer while you type. Places of your list still appear at once, and coordinates and map links are read in the
  browser.
- Map: a text column counts as coordinates only if its name says so, such as "Coordinates", "GPS" or "My location", and
  no longer "Job position" or "Meeting place". If places are missing after the update, rename the column or use one of
  the type **Place**.
- Buttons and routines: a name or an e-mail address that a step writes into a person column only finds people whom the
  person running it knows: those of their spaces and groups and of the pages they share. People who stand in the row are
  always found. Members can still give the exact e-mail address of anybody with an account, guests can't, and
  administrators find everyone. If a routine now stops with "No user named …", write the exact e-mail address in its
  step (docs/BUTTONS.md).
- The public form of a button no longer shows questions about people. Visitors could never answer them, and a required
  one kept them from sending the form.

### Fixed

- An open tab or a desktop app from before an update no longer saves over a button that a newer version set up. The
  button keeps its name and says to reload or to update the app. Its settings open only after a question, and saving
  asks too when such settings came in meanwhile. This works in apps from this version on (docs/BUTTONS.md).
- A block dropped on a button goes before or after it. It used to stay where it was.
- A long name of a button no longer pushes the way to its settings off a phone's screen.
- Map: moving a pin no longer writes over a text column such as "Location" when the coordinates stand in latitude and
  longitude. The two numbers are changed instead, and new places are written there too.
- Map: addresses such as "Flat 3, 10 Downing Street" can be searched. They were taken for coordinates. And links as
  openstreetmap.org and Google Maps show them are read.
- Map: when the address of a new place can't be looked up, its card says why and lets you try again. When too many
  people are searching, the map says so at once, and one person alone no longer keeps everybody else waiting.
- Map: the address of a new place no longer goes into a column for e-mail addresses. On a phone, the map's buttons keep
  no colour after a tap.
- The files of a plugin are up to date right after an update. The browser could keep some of them for a day.
- Desktop app on Linux: links that open a new tab open in your browser. A click on some of them did nothing. The app
  also starts when another program holds its name on the desktop, and when the open app doesn't answer, a second launch
  ends after five seconds.
- Administration › Plugins: screen readers read the name of the plugin on its switch. It was in French in every
  language.

### Security

- If the public form of a button writes an answer into a person column, anybody with its link could find out whether
  somebody has an account. Now visitors get the same answer in every case: when nobody is found, the cell stays empty
  and the row is added. A very long list of names in an answer no longer slows the server down either: a cell takes up
  to 100 people.
- With an API token that is limited to some spaces, a button could be written that reached databases and pages outside
  them once a person pressed it. In a few cases a routine could do so too. Both are now refused, for buttons with
  `button_out_of_scope`. Buttons that a person set up can be written back with the same steps, and an import with a
  token leaves out steps that reach outside and says so in its report. Buttons from before the update stay as they are:
  if you have given out such tokens, look through the buttons they wrote. What isn't checked stands in docs/API.md.
- The browser no longer keeps copies of what searches found: pages, addresses on the map, files in Nextcloud, people
  looked up by e-mail address, synced blocks, places for the weather, the activity log, and searches on public pages.
  That matters where several people use one computer. Copies kept for offline use are removed with the update; what the
  browser has in its own cache goes with time, or when you clear it.
- Desktop app on Linux: a single faulty message from another program on the same computer could cut the app off from the
  desktop (RUSTSEC-2026-0724). Starting it again then hung and no longer brought its window to the front. Nothing could
  be read that way. The other apps and the server are not concerned.

## [6.3.3] - 2026-12-26

Whispmind 6.3.3 lets an administrator choose two speech services: one that understands what you say and one that reads
the answers aloud. Both can be tried in the settings, with the seconds they take. It also corrects small things in the
app, such as the grey shadow of the closed sidebar and overlapping names of months in the timeline.

What to know before upgrading: make a backup of the data folder. There are no migrations: your pages, databases and
settings stay as they are, and nobody has to sign in again. After the update, reload all open tabs. The Android app and
the desktop app of 6.3.2 go on working with the new server.

To go back to 6.3.2, you don't need that backup: 6.3.2 starts on the data folder as it is. It doesn't know the second
speech service; until you update again, the first one reads the answers aloud if it has a model for that, else the
device does.

### Added

- Answers can be read aloud by another speech service than the one that understands what you say, each with its own
  address, key and model. Set up for reading aloud only, it works together with the browser's or the device's speech
  recognition. Without a second address, everything stays as it is. The note in the chat and the voice chat name both
  services (docs/AI_ASSISTANT.md).
- Administrators can try the speech services in the settings of the assistant: one button has a sentence read aloud and
  shows what was understood of it, with the seconds each step took. The last tries stay on the page, to compare two
  services or models. The models a service offers can be chosen from a list, and any other name can still be typed
  (docs/AI_ASSISTANT.md).

### Fixed

- The closed sidebar no longer throws a grey shadow on the left edge of the page.
- The formatting bar goes away when you start a comment. It stayed open over the text until you clicked somewhere.
- The comments no longer cut "Edited at …" in half at the top of the page: it is hidden while they are open.
- On a 12-hour clock, times have no leading zero: 8:58 AM, not 08:58 AM.
- "Upcoming events" lists the events of a day in order on a 12-hour clock too. 1 PM came before 9 AM.
- Timeline: the names of two months no longer overlap when it starts a few days before a new month.
- Turning a routine on no longer moves everything below the switch.
- The search in the block menu writes "Turn into: Large heading", without a space before the colon. The link in events
  synced to a calendar has none either.
- The Android app's shortcuts to the assistant say at once when it isn't set up on the server, not after ten seconds.
- On a phone, the bar above selected cards now takes one line in every language.

## [6.3.2] - 2026-12-26

Whispmind 6.3.2 puts your day on the home screen of an Android phone. Widgets show your appointments, your to-dos and a
list that you choose, such as a shopping list, and you tick things off right there. The choices of a column can now be
set up in its menu, even before there is any entry, and on a phone several rows of a table can be selected at once. What
somebody else writes in a block while you drag it is no longer lost. And in a strange network, such as a café's, the
Android app no longer asks a server without HTTPS by itself; until now that sent your sign-in along.

What to know before upgrading: make a backup of the data folder. There are no migrations this time: your pages and
databases stay as they are, and nobody has to sign in again. After the update, reload all open tabs, and update the
desktop app too. The widgets need both the server and the Android app of this version. Install the new .apk over the old
one: your servers and settings stay. Then open the app once. If the address of your server begins with `http://`, the
app asks it for notifications again only from then on; until you do, it shows just the reminders it already has. If a
program of yours changes rows through the API: `expected` was passed over there until now, and is a condition from this
version on. If a cell holds something else, nothing is written, and the answer is `409 cells_changed`.

To go back to 6.3.1, you don't need that backup: 6.3.1 starts on the data folder as it is, and what you wrote in the
meantime stays. Reload all open tabs then. The Android app can stay: its notifications go on, and its widgets say that
the server needs an update. The errors that this version corrects in the server and in the pages are then back, and
`expected` is passed over again.

This version also holds what is worth having here of Nootion's release 6.3.1, written anew. Whispmind 6.3.1 did not hold
it, although it has the same number: that one had only changes of Whispmind's own. Nootion's notes for its 6.3.1 follow
under a heading of their own, as Nootion wrote them. Three things they describe are different here: a page with blocks
that the app doesn't know can go on being edited around them, as it can since Whispmind 6.3.0; when a drag leaves a
single column, its blocks stay in it, over the whole width; and the bar above the selected cards on a phone has no
**Edit**. Issue numbers such as (#143) are those of Nootion's issue tracker.

### Added

- The Android app has widgets for the home screen: **Today** with appointments, to-dos and reminders, **Tasks**, where
  you tick a to-do off, and **Quick** for a note, the search and the assistant. Hold a finger on the home screen, choose
  *Widgets* and look for Whispmind. Holding the app's icon shows *New note*, *Search*, *Tasks* and *Assistant*. The
  appointments come from the calendars on your home page. A lost phone that you sign out goes on showing its widgets
  until it reaches the server, for up to 7 days (docs/DESKTOP.md).
- Another widget of the Android app, **A list**, shows one view of a database on the home screen, such as a shopping
  list or ideas sorted by their rating, with up to two columns beside the name. Where the database has a checkbox or a
  status, you tick entries off there. When you put it on the home screen, choose the database and the view, or just
  press *Done* (docs/DESKTOP.md).
- **Choices** in the menu of a column: the choices of a select, multi-select or status column can be typed one after the
  other with Enter, also in an empty database, and from a property on a row's page. Until now a new one could only be
  typed into a cell. A choice that no entry has is deleted at once; for any other, the question says how many entries
  have it. On a phone every button is large enough for a finger (docs/DATABASES.md).
- On a phone, where a table shows as cards, several rows can be selected: a long press ticks a card, and a tap then
  ticks or unticks others instead of opening them. A bar that stays in view says how many there are, selects all of them
  or moves them to the trash (docs/DATABASES.md).
- Where a routine asks for a column with choices, **New column with choices** makes one: type a name and the choices,
  with commas or Enter between them. For what you liked, one press adds the column **Opinion** with "Good" and "Not for
  me", and **Add columns that help** adds it too; a routine that goes by it leaves filling it in to you
  (docs/ROUTINES.md).
- Through the API, a row can be changed on the condition that its cells still hold what you saw: `expected` in
  `PATCH /api/databases/:id/rows/:rowId` (docs/API.md).

### Changed

- The search in the menu of a block also finds what a block can be turned into by its English name, as the "/" menu
  does, and goes without accents: “callout” finds the highlighted block in every language.
- When a plugin is installed while a page is open, its blocks appear there by themselves. Until now a frame stood in
  their place until the page was reloaded.
- The choices of a select, multi-select or status column have one name in the app: in the column's menu, in the menu of
  a cell, in the steps of buttons and routines, in messages and in the guides. English, German and French also called
  them options, Italian also “scelte”.
- Updated libraries: the editor (Tiptap 3.35.3) with its live editing (@tiptap/y-tiptap 3.3.3), and React Query 5.108.9.

### Fixed

- Words that somebody else writes in a block while you drag it are moved along with it. Until now they were lost, and
  when the other person deleted the block meanwhile, dropping it took away the block after it. The same goes for several
  blocks and for selected text.
- When two people write in the same paragraph or code block at the same moment, the letters of one of them no longer
  come out in reverse order.
- The handle beside the first line of a highlighted block or a quote, or beside the title of a toggle, moves the whole
  block. Until now that line left the block alone, as plain text (docs/EDITOR.md).
- The handle of a line in a quote, in a toggle or in a list inside another one stays while the pointer goes to it. It
  used to jump to the block around it, which was then dragged. Between two columns, the bar that changes their width no
  longer lies over the handle.
- A column whose last block is dragged out goes away. Until now it stayed, empty. The other columns share its room, and
  nothing changes in their text, also when somebody else is writing there (docs/EDITOR.md).
- Ticking a to-do in **Tasks** can no longer tick another one that has the same text but a different date, when its page
  was changed after the list was shown. The list then says that the to-do was changed, as it does when the text differs.
- In a Markdown export, code, an equation or a link in a table's cell no longer breaks the table where it holds a
  backslash before a `|`, as in `grep "a\|b"`: some programs read a cell too many there. A line break in a cell stays
  one; until now it became spaces. When such a file is imported, a `<` in the text no longer gets a backslash before it,
  and code with a backtick in it stays as it was. In Markdown that a program sends, `<br>` in a cell is read as a line
  break too.
- With a very old browser, or a very old Android System WebView in the Android app, a server's page stayed blank without
  a word, and with the oldest not even the app's list of servers came. Now one sentence in your language says what is
  too old and what to update. The oldest web view that works is version 111 (docs/DESKTOP.md).
- Where the browser refuses to turn on notifications, for example in a private window, the **Notifications** page says
  in your language what may be the cause and what to do. Until now it showed the browser's own text, in English.
- When the device changed between light and dark while the Android app was open, the strips behind the status bar and
  the navigation buttons kept the old colour until the next start. They change along now, with the signs and buttons in
  them.
- When two choices of a column are merged through the API or MCP, routines follow, as views and forms do: those that look
  for each kind in it or go by what its choices say of an entry, and those that run when it takes the merged one or have
  a condition on it. Until now they lost it, and so did entries that waited for your OK.
- A routine that names a deleted choice among its kinds or marks, or a deleted view whose entries it rates, comes along
  in a template file, without them. Until now it was left out without a word. One of which no kind is left still stays
  behind (docs/EDITOR.md). Saving a routine also takes deleted choices out, as long as one is left.
- When an app from before 6.3.1 saves somebody else's routine, the switch **Use what I wrote about me** is off
  afterwards. Until now the routine went by what its new owner wrote about themselves, though they hadn't chosen it
  (docs/ROUTINES.md).
- The report of an import counts what was left out of each file by itself, also when two archives hold a file with the
  same path. An HTML file over 5 MB that is cut inside a comment no longer brings in what is written in that comment.
- A cell of a CSV file that names the same choice twice for a multi-select column, such as “Red, red”, gets it once.

### Security

- The Android app asks a server without HTTPS for notifications only in the network where you last opened it. Until now
  it asked in every network the phone was in, and sent your sign-in along: in a café, another device that had the
  address of your server there could get it. Reminders that the phone already has still come at their time. Networks
  laid out alike can't be told apart: only HTTPS is a real protection (docs/DESKTOP.md).
- Somebody with an account could make a small server run out of memory and stop with one template file: one of some
  megabytes made of very many tiny blocks. A template file now holds at most 120,000 blocks and pieces of text, in all
  its pages together, and fewer when they are long or many of them have several styles or settings; a server with more
  than 512 MB takes more, in proportion. A larger one is refused, with this number and what to do. A template exported
  from a page as long as an import makes it still comes in, and long ones come in faster (docs/EDITOR.md).
- Two more files could keep a server busy for minutes, in which it answered nobody: a CSV imported into a database
  with very many different names for a select or multi-select column, and a Markdown or HTML file with a very long
  path and very many links. Both now take a second or two.

### Nootion's notes for 6.3.1 (2026-12-25), as written

#### Fixed

- Opening a page never deletes blocks the app doesn't know any more. A window opened before a plugin was installed (or
  updated) removed that plugin's blocks from the page for everyone as soon as it showed it; it now fetches the plugins
  again and shows them. Blocks of a plugin that was uninstalled are kept as placeholders instead of being deleted, and
  blocks from a newer version of Nootion leave the page read-only until it is reloaded. Same in synced blocks.
- Dragging a callout, a quote or a toggle by the handle beside its first line moves the whole block. That line used to
  leave the block alone, as plain text: the callout then disappeared, and a toggle's title left an untitled toggle
  behind it.
- Dragging the only block out of a column removes the column it leaves empty; with a single column left, its blocks
  take the columns' place, as Backspace in an empty column already did.
- The search of the block menu's **Turn into** finds each kind of block by its English name and other words too, as the
  "/" menu does ("callout" finds the highlighted block), and ignores accents.
- Phones: the cards of a table view can be selected (#143). A long press ticks a card, taps then tick or untick others
  instead of opening them, and the selection bar (edit, select all, delete) shows above them.

## [6.3.1] - 2026-12-26

Whispmind 6.3.1 helps routines find more of what you like, keeps you signed in, and brings notifications to the Android
app. A routine that looks for something on the web, such as events near you, can now find several of each kind, leave
out doubles, note prices and end dates, and rate each find by your taste. **About me** tells the assistant once what you
like. In buttons and routines, values stand under their names instead of in braces. You can see where you are signed in,
and sign out a lost phone. And Whispmind has a new logo.

What to know before upgrading: make a backup of the data folder. Migrations 0087 to 0089 run at the first start. They
make room for the text about yourself, the ratings of routines, the earlier names of columns, and the device and
notifications of each sign-in. They also take the devices of disabled accounts off the list of those that get
notifications. Your pages and databases stay as they are, and nobody has to sign in again. After the update, reload all
open tabs, and update the desktop app and the Android app too: notifications in the Android app need both the server and
the app of this version.

To go back to 6.3.0, restore that backup. Without it 6.3.0 also starts, and your pages stay. But a routine then runs
only at its first time, looks for no kinds and gives no ratings, and whoever saves it there loses these settings.
Buttons in pages no longer find a column by an earlier name. Sign-ins aren't prolonged any more, and a device that is
signed out goes on getting notifications.

### Added

- A routine that adds rows from the web can look for several of each kind: under **Look for each kind in**, choose a
  column with choices, such as Music, Food and Theatre. Each choice gets its own searches and up to as many rows as you
  say, 30 in all. The history and the message say how many there were of each (docs/ROUTINES.md).
- Doubles stay out: the same thing under a slightly different name, from another page or on another day is added once,
  what is there already is left out, and the run's note names it. The AI is told what is there. A date gets its end when
  the page gives one, and a price goes into an amount column in its currency, only when it stands in what was read.
  **Add columns that help** adds the columns for all this with one press (docs/ROUTINES.md).
- A routine can rate its entries from 0 to 100 by what you like, with a short reason, and rates those there already anew
  at each run: a view sorted by the rating shows the best first. A number you type yourself stays, and what is over
  sinks to 0 (docs/ROUTINES.md).
- **About me**, under **My account › AI**: write once what you like, what you eat, whom you plan for and what should
  never be suggested. The assistant goes by it in every chat, and a routine does when you let it. Only you can read it
  in the app, and no web search is made from it. The section was called "AI activity" before (docs/AI_ASSISTANT.md).
- The Android app shows notifications. Open **Notifications** in the app and choose **Get notifications on this
  device**, on each server where you want them. Reminders come at their time, also with the app closed and without a
  connection. Mentions, replies and messages from routines and buttons come within about a quarter of an hour. The app
  asks your own server, over `http://` too: no push service of Google or anyone else is involved. It needs the app and
  the server of this version (docs/DESKTOP.md).
- A routine can run at several times: *Add another time* under **When** gives it up to 10. A further time is on the same
  days as the first one or on days of its own, so one routine can run every day at 08:00, 12:00 and 15:00, or every day
  at 08:00 and on Saturdays also at 12:00. Of several times missed while the server was off, only the last one runs. A
  time that had passed more than ten minutes before you set it, or before you turned the routine on again, no longer
  runs at once, but the next time it comes. On the day summer time begins, a daily routine now runs at its time, not up
  to an hour late (docs/ROUTINES.md).
- **My account** has a new section, **Where you are signed in**. It lists your devices, such as "Chrome on Android" or
  "Whispmind app on Android", since when you are signed in there, and when each last opened the app. **Sign out** ends
  one of them, and **Sign out everywhere else** all but the one you are using: at once, and without a new password. So
  you can sign out a phone you lost. Pages that it kept for use without a connection stay on it, and the Android app
  goes on showing reminders it already has, for up to 14 days, until it reaches the server (docs/DEPLOYMENT.md).
- A calculation with a date no longer has to be written as a formula: **Calculation…** in the list of values puts it
  together from lists, a day plus or minus so many days, weeks or months, and shows what it gives. Any other formula can
  be written there too, with the columns and functions to choose from (docs/BUTTONS.md).

### Changed

- You stay signed in as long as you use the app. A sign-in ended 30 days after it was made, however often you used it.
  Now, when you open the app or come back to it and less than three weeks are left, it lasts 30 days from then on again,
  up to one year after you signed in. A sign-in through single sign-on still ends when your organisation says. To end
  the sign-ins on your other devices, see **Where you are signed in** above (docs/DEPLOYMENT.md).
- In the texts of buttons and routines, a value such as a column, today's date or an answer to the form now stands as
  its name instead of `{{braces}}`. **Insert a value**, or `@`, opens one list with a search and examples, also in
  buttons; a press on a value shows what it is, and a warning sign that nothing would be written there. What is stored
  stays as it was, and **Show as text** brings the braces back (docs/BUTTONS.md).
- A button says when one of its steps ran but left something out: a value that isn't there any more, or people who
  weren't told. A routine notes a missing value in its history.
- **A new logo**: a bird and a face in profile, on a tile from teal to blue, in place of the drawn "w". You see it on
  the sign-in page, in the browser tab, on the phone and computer apps, on the website and in its link previews; where
  it is small, as a bolder shape. On Android it takes the colour of your theme when you have themed icons turned on. An
  instance with a logo of its own keeps it. An app that is already on your home screen can take a while to show the new
  icon.

### Fixed

- A routine that adds rows from the web now adds all the entries that one page lists. Before, it added only the first
  and took the others for doubles, as they had the same link.
- A button in a row's page, or from a row template, left the place of a column empty without a word once that column had
  got another name. It now finds the column by the names it had before, from this update on; a column renamed earlier
  has to be chosen again, as does one in a desktop app that didn't see it renamed (docs/BUTTONS.md).
- Renaming a field of a button's form no longer empties the steps that use its answer.
- Saving a button with an unfinished step, such as one that notifies people while nobody is chosen yet, left the whole
  button empty. The editor now says which step is to be finished or removed, and stays open.
- **Notifications** no longer calls the Android app a browser, nor sends its users to the home screen of an iPhone. Each
  device that can't show notifications now says why, and what to do: in the app, in a browser on a phone or a computer,
  on an iPhone or iPad, and in the app for computers.
- A column with a quotation mark or a backslash in its name can be picked in the formula editor.

### Security

- A device that is signed out gets no more notifications. A lost phone, or a computer you no longer use, went on showing
  the titles of pages and the texts of reminders after you had chosen a new password, reset it, or an administrator had
  disabled your account. Notifications now end with the sign-in of the device. Devices that turned them on before this
  update belong to their sign-in once they open the app again. Until then, **Sign out everywhere else** and a new
  password end theirs too. A sign-in that merely runs out keeps its notifications, except in the Android app, which asks
  the server with it. Guests get none while an administrator has turned guests off.

## [6.3.0] - 2026-12-25

Whispmind 6.3.0 brings what is worth having here of Nootion's release 6.3.0, written anew, together with changes of its
own. A column of a table can be described, wrapped, copied, and inserted where you want it. Blocks indented under
another one are kept and shown. The icon of a highlighted block can be changed, **Tasks** can list only the planned
to-dos, and the bar at the top of a page stays in view.

Nootion's notes for its 6.3.0 follow under a heading of their own, as Nootion wrote them. Not everything they describe
is here. These are not in Whispmind 6.3.0: making and folding blocks under another one; editing selected rows at once,
and selecting cards; frozen columns; automations on a page, which run when a page is added there, and signed webhooks;
the line icons for callouts; the card that shows where a link leads, and links in the colour of the text; the settings
for scrollbars, for a toolbar with icons only and for the button of hidden columns. Some things work differently:
**Tasks** lists every checkbox until you turn on **Planned**; options are moved as before, only their grips are always
shown; an older app is kept out of single pages, not out of all; after a reload, a page starts at the top; and closing a
row beside the page still leaves a step in the history. The security corrections in these notes, and the one for pages
with many code blocks, came with 6.2.4 already. Here, the public form of a button goes on with the version that its
author published, instead of pausing. Issue numbers such as (#139) are those of Nootion's issue tracker.

What to know before upgrading: make a backup of the data folder. Migration 0085 runs at the first start. It notes the
pages whose text for the search has to be written again, which the server then does in the background. Your pages stay
as they are. After the update, reload all open tabs and update the desktop app: versions up to 6.2.5 no longer open a
page with an indented block, and can't say why (see Changed). To go back to an older version, restore that backup.
Without it 6.2.5 also starts, unless the folder came from Nootion 6.3.0 with such blocks, but its editor deletes the
indented blocks of a page that somebody opens, visitors of a published database can read the descriptions of its
columns, and when you update again later, the search text of pages written in the meantime isn't written anew.

### Added

- Blocks that are indented under another one, as in an outline, are now kept and shown with their indentation: on the
  page, in its history and on public pages. They come with pages imported from other tools, which lost the indentation
  before, and with a data folder of Nootion 6.3.0, on which the server now starts. You can't make such blocks here yet
  (docs/EDITOR.md).
- **Share** now says how many synced blocks the visitors of a public link don't see, and why.
- A column of a database can say what it is for: click its header and add a description. It comes up when the mouse
  rests on the name, with the keyboard or at a tap, stands beside the name on a row's page, and is given to the AI
  assistant. Public pages leave it out. An app of version 6.2.5 or earlier on a computer can't change the settings of
  such a column: update it too (docs/DATABASES.md).
- The menu of a table's column has more to offer: **Wrap long text** shows long values on several lines, for each view;
  **Insert a column on the left** and **on the right** put a new column where you want it; **Duplicate column** copies
  one with its values, or without them (docs/DATABASES.md).
- The icon of a highlighted block can be changed: click or tap it, and choose another emoji, an image of your own, or
  none. *Icon of the highlighted block* does the same in the menu of the block and in the "/" menu (docs/EDITOR.md).
- **Tasks** has a switch, **Planned**, that leaves only the to-dos with a date, a repeat or a mention of you, without
  the other checkboxes of your pages. It is off until you turn it on, and says how many to-dos it leaves out
  (docs/EDITOR.md).

### Changed

- A browser tab or a desktop app that is older than the server no longer gets a page with a kind of block that it
  doesn't know, since its editor would delete that block for everybody. For now, these are only the indented blocks. The
  page then asks you to reload, and *Sync* asks you to update the app; what you wrote meanwhile is kept. Versions up to
  6.2.5 can't say this yet. A tab says that it is connecting again or offline: reload it. The desktop app says "The
  server refused: sign in again by linking it once more": update it, linking doesn't help. In a tab, everything without
  such blocks goes on working. In the desktop app, a space with such a page stops syncing until the app is updated;
  other spaces go on, and nothing is lost (docs/DESKTOP.md). Inside a synced block a tab from before the update says
  nothing at all, so reload all open tabs after it.
- After the update, the server writes the text by which the search finds pages again, for all pages with lists, quotes,
  tables or callouts. It does so in the background, while you go on working; with thousands of pages on a small computer
  it can take a while. Until then the search doesn't find some words in these pages, as before. Migration 0085 notes the
  pages.
- Columns of checkboxes that nobody has made wider or narrower now take only the room of their box. Their header shows
  the icon alone, and the name when the mouse rests on it; drag the edge of the header to see the name again. Columns
  with a calculation or a badge keep their width.
- The bar with the path and the buttons of a page now stays in view while you scroll on a wide screen too, as it did on
  a phone.
- With a mouse, scrollbars are thin and in the colours of the theme. The one of the page itself is as wide as before.
- The grips that move the options of a select column are always shown in the menu of a cell, not only under the mouse,
  and on touch screens too.
- On touch screens, the entries of a column's menu, the options of a cell, the emojis of the icon picker and the
  switches in **Tasks** are large enough for a finger.
- In a link to a page, only the title is underlined, not the icon before it.
- Updates: @floating-ui/dom 1.8.1, which places the editor's menus.

### Fixed

- The search now finds words in nested lists, and in quotes, table cells and callouts with more than one line. Before,
  the last word of a line and the first of the next were stored as one. The AI assistant now reads these lines apart,
  too.
- A page no longer loses blocks that the app doesn't know. When a plugin was uninstalled, or was installed while a page
  was open, its blocks were deleted for everybody as soon as somebody opened or edited the page. Now a frame stands in
  their place, and the block stays. A public page or an older version of a page with such a block was empty; now it
  shows the rest. Such a block can be moved within its page, but not pasted into another one yet: a message says so, and
  nothing is pasted.
- Renaming, recoloring, moving or deleting an option of a select, multi-select or status property no longer takes away
  options that somebody else added a moment before, nor empties the cells that use them. This also holds for the other
  settings of the property, and for tabs that were opened before the update.
- More than 1,000 selected rows of a table can now be deleted at once. Before, nothing happened, without a word. When
  deleting rows fails, a message now says so, and how many are already in the trash.
- On a phone, a jump from the table of contents no longer ends under the bar at the top of the page, on public pages
  too, and the cursor no longer goes under it.
- **Recently visited** no longer lists pages that you haven't opened: each link to a page counted as a visit as soon as
  it was shown.
- A link to a page that you have no access to says so in your language. It was in French in every language. Without a
  connection, links to pages keep their title instead of saying that you have no access.
- On a narrow phone without a connection, *Offline* no longer covers the button of the menu, and the notice on a compact
  page no longer covers its title.
- Of a CSV file over 5 MB, an import brought in the first rows only, without a word, and the last of them could be cut
  in the middle. Now the report says so, and that row is left out (docs/DEPLOYMENT.md). A list or a table where an HTML
  file over 5 MB is cut no longer falls apart into paragraphs.

### Security

- The text of a synced block that was made in a published page and taken out of it again could still be read by anybody
  who had the link and knew the id of the block. Now it can't.
- The answer that a public page is made from no longer says who edited each block last, and when. The page didn't show
  it, but anybody with the link could read these names in the answer.
- Somebody with an account could make a small server run out of memory and stop, or keep it busy for a minute, with one
  import of a few megabytes, from **Import files** or into a database: a Markdown, HTML, Word, text or CSV file of very
  many tiny blocks, cells, column names or links to missing files. A page now takes at most 100,000 blocks and pieces of
  text of a file, and the report says which pages were cut short; the other files of the import still come in
  (docs/DEPLOYMENT.md).
- The search box of a mini-site found and showed the titles of private pages that a page of the site links to. The page
  itself didn't show them. Now it searches only what visitors get to see.

### Nootion's notes for 6.3.0 (2026-12-24), as written

#### Added

- Blocks under a block of text (#139): Tab puts any block under the block of text above it, Shift+Tab takes it back out,
  to write notes as an outline. The parent looks like ordinary text and takes its children along when it is moved,
  copied or deleted; turning a child into another kind of block (code, a heading, a list) keeps it under its parent. The
  arrow left of a parent (or Ctrl+Enter in it) folds its children away; as with toggles, folding is remembered on each
  device and doesn't change the page for others. Pages imported from other tools keep their indented blocks.
- Edit selected rows at once (#133): rows ticked in a view get an **Edit** action, to give them all the same value of a
  column. Checkbox, select and status columns are set, multi-select columns can add, remove or replace options, and any
  of them can be cleared. Automations run for each row.
- Select cards in board, gallery, list, calendar and timeline views too (#134): a box on hover, a long press on touch
  screens, or Shift+click, with the same selection bar as tables (edit, select all, delete, Escape to clear).
- Automations on a page (#132): a page that isn't a database, such as the inbox, gets automations (⋯ › Automations) with
  a "A page is added under this one" trigger: created there, captured into the inbox (quick capture, sharing to the app,
  API, assistant) or moved there. On the inbox, it sends each captured note to another service as it arrives (n8n,
  Zapier, Home Assistant…). `{{page.content}}` gives the page's content in Markdown, and a webhook without a body sends
  it too.
- Signed webhooks: a **Sign the request** box in the webhook step adds the [Standard
  Webhooks](https://www.standardwebhooks.com) headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
  Administrators create, replace or remove the signing secret in Administration › Security; it is stored encrypted and
  never appears in a button. A step that asks for a signature fails when the server has no secret, instead of sending an
  unsigned request.
- Table columns, from their menu: **Freeze up to this column** keeps the first columns in view when the table scrolls
  sideways, **Insert left / right** adds a column beside it, and **Duplicate property** copies it with its settings and
  values (a two-way relation's copy is one-way). **Wrap content** shows the whole content of a column on several lines.
  Freezing and wrapping are set per view.
- Property descriptions: the ⓘ next to a property's name says what it is for; the description shows on hover of the
  column header and of the property on a row's page.
- Callouts take any icon: a click on the icon opens the page icon picker, with emojis, images uploaded on the server, a
  new **Icons** tab of about 300 sober line icons in the colour of the callout's text, or no icon at all.
- Scrollbars are thin, rounded and in the theme's colours, shown when the mouse is over what scrolls. My account ›
  Appearance › Scrollbars offers "Shown on hover" (default), "Always shown" or "Hidden". Phones and tablets keep their
  own.
- Resting the mouse on a link shows where it leads: the address of a web link, or the page (icon, title and parents) of
  a link to a page, with a button to copy the address and, on an editable page, one to edit the link.

#### Changed

- The page header stays at the top while scrolling (#135), on computers too: the breadcrumb and the page's buttons no
  longer leave with the content.
- Checkbox columns are only as wide as their box (#136), with the icon alone in their header (the name shows on hover)
  and centred boxes. Columns whose width was already set keep it.
- Links take the colour of the text around them, with a soft underline, instead of bright blue; links to pages underline
  only their title.
- Tasks and its home widget list only planned to-dos: those with a date, a repeat or a mention of you (or one of your
  groups). A line says how many checkboxes are left out, and an **Every checkbox** option, remembered on the device,
  lists them all again. `GET /api/tasks?planned=1` does the same for scripts.
- Reordering the options of a select or status column: the grips are always shown, and the option lifted follows the
  pointer while the others slide aside, as table columns do. A status option can be dropped first or last in any
  category, an empty one too.
- The database view toolbar can show icons only (untick "Show the names of the tools" in the view's ⋯ menu), and the "N
  hidden" button of a table header can be removed, then brought back from the view's Properties menu.
- An app left open while the server was updated (a browser tab, the desktop or Android app) can no longer edit pages: it
  asks to be reloaded. Its older editor would have deleted the kinds of blocks it doesn't know yet. The desktop app and
  the server it syncs with now have to be up to date both: an older one is refused, with a message saying which.

#### Fixed

- Opening a page with hundreds of code blocks no longer freezes the editor (#137): each language is loaded once for the
  whole page, and a language that can't be downloaded (offline) is no longer requested again and again.
- Full-text search finds words in nested lists, quotes, table cells and callouts (#138): their text was glued to the
  text of the blocks they hold ("Start" + "0001" gave "Start0001"). Existing pages are indexed again in the background
  after the update.
- Android app: a server on the local network (a NAS at 192.168.1.20:3000, for instance) timed out on Android 17, though
  the phone's browser reached it. Android 17 now asks apps for the Nearby devices (local network) permission: the app
  asks for it on first launch.
- Going back or forward (#131), reloading the app or changing tabs in the tab bar shows a page where you left it. It
  came back at the top, or scrolled as far as the page you were leaving. Links still open pages at the top.
- Typing a page's title on a slow connection no longer loses letters: the answer to an earlier save put the older title
  back over what had been typed since. A row's title changed just before closing its side panel is saved too.
- Closing a row opened beside the page no longer leaves a step in the history: one press of the back button leaves the
  page, instead of two.
- The sidebar remembers which pages are unfolded after a reload, and unfolds down to the page you open from a link or
  the search.
- Going back or forward closes the window open over the page (search, image or PDF viewer, confirmation…), which stayed
  over the next page. A quick capture you have started typing stays.
- Coming back to a page finds the words typed in the search box of its database views. A new visit starts without them.

#### Security

- Public button forms run only the steps that were approved. A form acts with the rights of the person who made its
  link; its link now keeps a fingerprint of the approved steps and questions. When someone else changes them, the form
  is paused ("This form does not exist or is no longer open") until a person approves the steps again from the button's
  settings, and the form then acts with that person's rights. Saving your own button approves its steps, so nothing
  changes for you. The link settings say whose rights the answers use. Only that person can remove the password or the
  end date without approving the steps again, and guests can no longer create, approve or delete a form's public link.
  Existing links approve the steps their button has at the first start after the update.
- Public pages and the server's template gallery show a synced block from another page only if everyone who can edit the
  published page can read it. Otherwise "No access to this content" is shown in its place.
- An invitation no longer works once its author has lost the right to make it (access to the page removed, account
  deactivated, administrator role withdrawn). The pending invitations of a deactivated or demoted account are deleted.
- Duplicating a row, or creating one from a row template, keeps its two-way relation links only to databases you can
  edit.
- A recurring template or an automation no longer copies a template into a page that some of the template's editors
  can't edit: it stops and names them, and such a recurrence can't be saved.
- In live editing, a mention is always credited to the person who wrote it, and a reminder can no longer be set for
  someone else.
- Updating is recommended.

## [6.2.5] - 2026-12-25

Whispmind 6.2.5 closes ways to make a small server run out of memory, one of them open to anybody who could reach the
server. Please update soon. Nothing has to be prepared for it: no migration runs, and going back to 6.2.4 works.
Programs that use the API or the MCP server meet new limits, which only very large requests reach (see Security).

### Changed

- Updates: the MCP library (@modelcontextprotocol/sdk) 1.32.3, and tauri-action 1.0.1, which builds the desktop apps.

### Security

- Anybody who could reach the server could make a small one run out of memory and stop with a single very large request
  to the address of the desktop app's sync, without an account. The sign-in and the role in the space are now checked
  before such a request is read.
- A single request to the MCP server (`/mcp`) could do the same to a small server: one with very many entries, with
  Markdown of very many tiny blocks, or with a list of many calls. A valid token was needed for that
  (GHSA-46jr-4wx8-v453). A request now holds at most 30,000 entries, its Markdown makes at most 30,000 blocks and pieces
  of text, and a list of messages holds at most one tool call. The answer to a larger one names the limit (docs/MCP.md).
  The limit for Markdown holds for the API too, and converting a property through the API, which needed a sign-in, is
  protected as well.

## [6.2.4] - 2026-12-25

Whispmind 6.2.4 mainly brings security corrections. After the update, some public forms are closed until somebody
publishes them again, some schedules and routines that copy a template stop, and a public page may no longer show a
synced block that lives in another page. When that is so, and what to do then, stands under Changed. Administrators
should also share the templates of the whole server again.

At the first start, migration 0084 adds one column and changes nothing else. Make a backup of the data folder before, as
for every update. To go back to 6.2.3, restore that backup. Without it 6.2.3 also starts, but the public forms of
buttons then run whatever the button holds again, also those that were closed.

### Changed

- After the update, some public forms are closed until somebody publishes them again: those of buttons where not
  everybody who may edit the page may also edit the database that the form adds rows to, and all forms that guests made,
  of buttons and of databases. The author of a button's form gets a notice. Open the button's settings, or the
  database's **Form**, look through it and publish it there; its address stays the same (docs/BUTTONS.md). Migration
  0084 adds one column and changes nothing else.
- After the update, a public page, a mini-site or a template shared with the whole server may no longer show a synced
  block that lives in another page. That is so when somebody who may edit the public page can't read that other page, or
  when whoever made the link has a disabled account. Visitors then see "No access to this content". In the first case,
  share the page where the block lives, for reading, with all who may edit the public page, and the block is back. In
  the second, somebody who manages the public page and can read the other one changes any setting of the link, and back
  again if they like: the link is theirs then, and keeps its address. But it doesn't pass on when the page shows a block
  that the disabled account couldn't read; the guide says what to do then (docs/EDITOR.md).
- Templates shared with the whole server before the update keep the copy made then, also a synced block that would be
  left out now. As an administrator, open the template page and press **Update the shared copy**, or remove the template
  under Administration › Templates (docs/EDITOR.md).
- A page or a row made from a template, and a copy of a page or a row, now leaves out a synced block of another page
  when somebody who may edit the original can neither read that block nor edit the place of the copy. "No access to this
  content" stands there instead. Pages made before the update keep such blocks: look through what you publish
  (docs/EDITOR.md).
- Schedules (**Repeat**) and routines that make pages from a template now stop when somebody may edit that template but
  not the place where its copies go. Their owner gets a notice that says who it is. Take away that person's right to
  edit the template, or let them edit that place too. A row that a routine, a public form, a script or the AI assistant
  adds is then added without the database's default template (docs/ROUTINES.md). Why the last run of a schedule failed
  is now shown only to whoever set it up.
- The people mentioned in a template are now told as soon as you make a row from it, or a page with pages below it, and
  as from you. Before, a row and the pages below told them only when somebody changed their text (docs/EDITOR.md).
- The server doesn't start on a data folder of Nootion 6.3.0 or later that holds blocks indented under another block:
  Whispmind doesn't know them yet, and its editor would delete them. It changes nothing in the folder, and says in its
  log which pages it is about and what you can do (docs/DEPLOYMENT.md).

### Fixed

- A page with many code blocks no longer makes the browser tab stand still: 200 blocks of one language took it about 20
  seconds. When the colours of a language couldn't be loaded, without a network for example, the tab could hang for
  good. Now such blocks stay plain and get their colours once the server can be reached again.
- The desktop sync no longer stops for a whole space because of one view. A space with a view filtered on a row that was
  in the trash or deleted for good couldn't be linked, and once such a view was changed, nothing of the space was synced
  any more. Now the view comes along and says that its filter can't be used, until you restore the row or change the
  filter. Only a view filtered on a row of another space stays where it was made; on a computer, its filter is lost once
  somebody changes that view on the server (docs/DESKTOP.md).
- When you undo a page or a row that the assistant added, it now also stays if somebody else ticked a to-do of it under
  **Tasks**, or linked the row from the other side of a two-way relation. Before, it went to the trash with what they
  had done.
- The public form of a database now tells visitors at once that it takes no more answers when whoever published it may
  no longer edit the database. Before, they were told only once they had filled it in.

### Security

- An invitation now works only while whoever sent it may still invite people: an administrator for an account, somebody
  who manages the page for a guest. In earlier versions, an open invitation went on working for up to 7 days after its
  sender had lost that right. Disabling an account, also through the company's directory (SCIM), removes its open
  invitations, and so does taking the administrator role away for those to an account. The lists show only invitations
  that work.
- The public form of a button now runs the questions and steps that its author published, and no longer whatever the
  button holds. In earlier versions, others who could edit the page could change what the form did with its author's
  rights. Now a change by somebody else reaches visitors only once it is published: the button's settings say that the
  button was changed, and offer **Publish this version with my rights**. A form also stops when its author may no longer
  edit the page, and only its author changes its password and its end.
- Guests can no longer publish the form of a button or of a database. It took answers with their rights from anyone who
  had the link. Earlier versions are affected.
- In the address of a webhook, an answer to a public form, a cell that a public form fills in, any cell of a database
  that a calendar or another plugin fills, and a value from the AI are now one part of the address each. In earlier
  versions they could lead to another address of the same server, also by way of an invitation sent into a synced
  calendar. "a/b" now arrives as "a%2Fb", an answer with a space no longer makes the step fail, and a whole address
  can't come from such a value any more. This holds also when a step of the same run has stored the value in a cell
  first. When somebody without an account set the webhook off, a redirection to another server isn't followed
  (docs/BUTTONS.md).
- Somebody who could edit a published page could, in some cases, publish a synced block of a page they had no access to,
  and so read it. The same held for templates shared with the whole server, and for pages and rows that somebody else
  made from a template or copied. Such blocks are now left out, as described under Changed. Earlier versions are
  affected.
- A mention in a page is now told as from the person who wrote it, and a reminder on a date is set only for the person
  who set it. In earlier versions, somebody who could edit a page could make a mention look as if somebody else had
  written it, and set reminders for others. One consequence: when you restore an older version of a page, or make a
  template a page again, only your own reminders come back.
- Somebody who could edit a template, but not the page or the database into which a schedule, a routine or a public form
  copied it, could write there by way of the template. Such copies are no longer made, as described under Changed.
  Earlier versions are affected.
- Copying a row, or starting one from a template, no longer changes linked rows in a database that you can't edit. The
  two-way relation stays empty in the copy.
- A property set to **Always hide** now stays hidden when it gets another type. Before, its values could then be read on
  the public pages of rows.
- The desktop sync can no longer name somebody else as the one who added a file or resolved a comment thread.

## [6.2.3] - 2026-12-25

Whispmind 6.2.3 holds changes of its own. The AI assistant answers quickly and does what you ask for, and what it
changed can be undone. In the Android app you can talk with it using the device's own speech, also on a server without a
certificate. Libraries are updated, one of them to close a hole through which the server could be made to stop answering
for some seconds.

At the first start, migration 0083 adds two columns and six tables and changes nothing else. Make a backup of the data
folder before, as for every update. To go back to 6.2.2, restore that backup. Without it 6.2.2 also starts and leaves
alone what was added, but takes quick answers that changed something for runs, so work in steps may be refused for up to
a day.

### Added

- The assistant's chat answers quickly and does what you ask for. **Quick** is the first choice above the field, and the
  one used unless you choose another: "Add milk and bread to the shopping list" or "Move the dentist to Friday at 3" is
  one short exchange. Under the answer a card says what was changed, with a link to the place, the old and the new value
  of a cell, and **Undo**, then **Redo**. At first every change waits for **Apply**. With "Apply the assistant's changes
  at once", in the chat's settings and in My account › AI activity, most are made without it; those that wait all the
  same say why. My account › AI activity lists the changes of the last 30 days, also those of work in steps, each with
  Undo. In the voice chat, say "undo" (docs/AI_ASSISTANT.md).
- What the assistant changed for you can be undone for 30 days, and then made again once, also the changes suggested by
  work in steps: new pages and rows go to the trash, cells get their value from before, text added to a page is taken
  out, and what went to the trash comes back. What somebody else changed since stays as it is and is named. So does a
  new page or row that others changed, commented on or added to, unless you choose **Move to the trash all the same**.
  Migration 0083 adds one column to the changes the assistant suggests, one to the accounts, and six small tables, and
  changes nothing else.
- Even when changes are made at once, some wait for a press: more than 20 rows or 5 changes in one answer, the trash,
  templates, places that a guest or a public link reaches, changes that would tell somebody else, start a routine that
  does more than fill in the same row, or reach a synced calendar, and every change of an answer for which the assistant
  read something that others may have written. A change is made at once only where nobody but you can read it, or in a
  space you trust. You can trust a space, with one tick for each beside the setting: what stands there then makes no
  change wait, and whoever writes there can cause one, which you can undo. What comes from outside always makes a change
  wait: a guest's text, the answers to a public form, a calendar, an imported file, the web. Changes need AI runs to be
  allowed in Administration › AI; without them a quick answer only answers.
- The assistant can suggest moving a row or a page to the trash. It never does so without your press.
- Every answer in the assistant's chat can be read aloud, old ones too: the button with the loudspeaker beside **Copy**
  starts and stops it. It uses the voice of the voice chat, and is there without a microphone and without HTTPS,
  wherever the speech service or your device has a voice for your language.
- Talk with the assistant in the Android app, free of charge and also without HTTPS. Voice chat, voice command and
  answers read aloud use the speech recognition and the voices of the device itself, also on a server opened over
  `http://` or with a certificate of your own. It takes the app of this version. Voice chat and voice command also need
  the switch **Use the browser's or the device's speech recognition** in the settings of the AI assistant: it was called
  **Use the browser's speech recognition** before, and where it is on, it now holds for the Android app too. Where the
  device has a recognition of its own for your language (Android 13 or later), what you say doesn't leave it. Else the
  device's recognition service, often Google's, may process it on its own servers, and you are told so once before the
  first use. A speech service that is set up is used as before (docs/DESKTOP.md).

### Changed

- With a quick answer, the model is sent more than the open page: up to 60 rows that are near in time, still to be done
  or fit your words, and the names and columns of up to 8 databases, all of them only as far as you may read them.
  **Direct answer** sends what it did before (docs/AI_ASSISTANT.md).
- **Dictate** in the assistant's chat is now called **Voice command** and is easier to use: press the microphone to
  speak and press it again to stop, or hold it down while you speak. A line above the field says "Speak now" and, with a
  speech service or in the Android app, shows how loud you are. Afterwards the text stands in the field with the cursor
  at its end, and **Send** stands out, so that you can look it over first. Nothing is sent by itself. On a touch screen
  the button is larger.
- The server image and the desktop app's local server run on Node 26.15.1 (was 26.15.0). With it, the image moves to
  Alpine 3.25 and to Tesseract 5.5.5, the program that reads the text in pictures and scans.
- Updated libraries, among them those for live editing, passkeys, e-mail and importing HTML, and Tauri 2.13.1 in the
  desktop app. An imported web page with faulty HTML can come out slightly differently, closer to what a browser shows,
  and the colours in code blocks can differ a little.

### Fixed

- When the connection breaks while the assistant's chat answers, the chat says so and asks the server what came of your
  question: it then shows the answer with its changes, or says that nothing was changed. It showed a technical message
  of the browser, or your question without an answer. **Try again** doesn't do the same thing twice.
- On a tablet, and on any other touch screen, every button of the assistant's chat is large enough for a finger. On a
  phone, the top of the chat has room for the title of the conversation.
- An administrator no longer sees the key of the AI service or the speech service in an error message when the service
  repeats it: dots stand in its place.
- On a phone, the mark of another person on a compact page, or a warning on the connection, no longer covers the end of
  the page's title.
- After a public link, a form or the page where apps are allowed was opened and the server was away for a moment, the
  voice chat no longer says that the browser refuses the microphone until the page is loaded anew.
- A browser that can't make recordings no longer gets the buttons to speak with a speech service. It said that the page
  has to be opened over HTTPS, which wasn't the reason.
- With the desktop app, text that was only deleted from a page of a synced space now goes on the other side too. It
  stayed there until something was added to the page. At the first sync after the app and the server are both updated,
  pages that differ for this reason become the same: what was deleted on either side goes on both, and where it was
  still shown, the page's history keeps it (docs/DESKTOP.md).

### Security

- Somebody who could reach the server, even without an account, could make it stop answering for some seconds with
  specially made messages to live editing. The library that receives them is updated to a release that prevents it (ws
  8.23.4). The attack works on a direct connection to the server, from the same network for example. Earlier versions
  are affected: update soon.

## [6.2.2] - 2026-12-24

Whispmind 6.2.2 holds changes of its own: pages that fit more on the screen, and talking with the AI assistant. At the
first start, migration 0082 adds one column to the pages and changes nothing in them. Make a backup of the data folder
before, as for every update.

### Added

- Compact pages: "Compact" in the menu of a page (⋯) and in the command palette puts the icon and the title in one line
  and about halves the space between blocks, headings and columns. Figures, database rows, upcoming events, charts and
  tasks take less height there. The setting is kept with the page, for everyone who opens it, and is off for the pages
  you have. On such a page, an icon or a cover is added from the page's menu, "Upcoming events" shows the first five and
  the rest at a press, and on a tablet held upright three or four columns stand two by two.
- You can talk with the AI assistant. **Voice chat** in its chat listens, sends what you said when you pause, and reads
  the answer aloud; **Dictate** writes what you say in the question field. Everything said is an ordinary message, and
  nothing said applies a change. Both appear once an administrator gives the address of a speech service (any with
  OpenAI's audio API, also one of your own) or allows the browser's own speech recognition, under Administration ›
  Plugins › AI assistant. They need HTTPS. Whispmind keeps no recording (docs/AI_ASSISTANT.md). They work in
  this version's Android, macOS and Windows apps too; the Linux app gets no microphone, so use the browser there.

### Changed

- The "Planning hub" template fits on the screen of a tablet held across without scrolling. It uses the full width and
  is compact: four figures in a row, then the tasks due soon, the upcoming events and the open payments side by side,
  the new ideas beside the payments by category, and the links in one line. Its welcome text is now on the page "Getting
  started". A hub you already have stays as it is.
- Android app: when a server whose certificate comes from an authority the app doesn't know does not open, the loading
  screen now names the certificate first and says what to do: install the authority's certificate as a "CA certificate"
  in Android's settings, come back and choose the server again. A server saved with an earlier version gets this once
  you save it again (docs/DESKTOP.md).

### Fixed

- The name of a figure (Value block) is no longer cut off by its settings button. It ends with "…" before the button,
  and on a touch screen it may take a second line.
- In a narrow column, the head of "Upcoming events" stays in one line and no longer pushes its list down beside its
  neighbors: "Next 14 days" is shortened first, and the name only after it.
- In a list of database rows, the values stand beside the name wherever there is room for them. In a narrow column they
  used to go under it even when they were short.

## [6.2.1] - 2026-12-24

Whispmind 6.2.1 holds changes of its own and what is useful here from two changes that Nootion made after its 6.2.0.
Nothing has to be prepared for it: no migration runs, and going back to 6.2.0 works. One habit changes: a number typed
as "1,234" is now read as the app writes numbers in your language (see Changed).

### Added

- The sidebar unfolds down to the page you open, also when you reach it by the search, a link or the browser's Back. The
  pages you unfold there yourself stay unfolded on the device, also after a reload, until you sign out.

### Changed

- When one save of a page brings many new mentions of you, you get at most 30 notifications on your devices and at most
  30 e-mails for it. The Notifications page shows these mentions as before.
- Numbers you type in a cell, a filter or a form are read as the app writes them in your language: in English "1,234" is
  now 1234 and no longer 1.234, and "1,234.5" is no longer refused. While a single mark is read as grouping the
  thousands, the field shows how it reads the text: "= 1234". A public form goes by the language of its visitor. Imports
  and the API read numbers as before (docs/DATABASES.md).

### Fixed

- When something in front of the server, such as the sign-in page of a proxy, answers in its place with a page of its
  own, what is typed into a table is no longer lost without a word. The app now says that it is offline and keeps the
  change until the server answers. The copy kept for offline use stays as it was, too.
- Titles and cells changed offline are no longer lost when they are changed once more while they are being sent, or when
  the sign-in has ended meanwhile, also that of a proxy in front of the server. In that case they wait in the browser
  until the same person signs in again.
- A page that is loaded again while the server can't be reached, during a restart for example, no longer ends on the
  sign-in page. The app says that the server can't be reached, and opens the page by itself once it is back.
- Signing out, or deleting an account, is now completed when only the server's answer got lost on the way: the app asks
  whether the sign-in is over, and then removes what it kept on the device. Before, it said that this needs a
  connection, and the texts of the pages stayed on the device. Signing out also waits up to three seconds for changes
  that are still being saved.
- A tab that shows a database or the Tasks page goes to the sign-in page, too, when its person signs out in another tab.
  Before, it stayed open with "Database not found or not shared" or the old tasks. And when a proxy answered with an
  error during a restart of the server, the sidebar follows the changes of others again without the page being loaded
  anew.
- An open page connects again within about ten seconds once the server is back, and at once when the browser is online
  again. Before, it could go on showing "Offline" for up to half a minute.
- With a picture, a PDF, the page history, the search, the template gallery or an empty quick capture open, the
  browser's Back closes only that, and the page stays. Before, Back left the page: a PDF and the page history went with
  it, and the others stayed open over the page before it.
- When you come back to a database with the browser's Back or Forward, the words you searched in its view are there
  again, with the rows found. Before, the search was gone, and the page stood somewhere in the full list. A reload still
  starts without them.
- With the tabs of open pages on, a tab chosen again shows its page where you left it, until the app is reloaded.
  Before, it always opened at the top.
- The "/" menu now also finds the blocks for a database, a linked view, a synced block, a table of contents and database
  rows by the names the app gives them in your language, not only in English.
- Letters typed in the title of a page, also in a row's side panel, or in the description of a database are no longer
  lost when the server answers slowly, nor when the panel or the tab is closed right after typing. When the server
  refuses such a text, the app says why and shows the stored one again; before, the field went on showing a text that
  was not saved. A title now stops at the 500 characters the server takes, and somebody else's lock no longer disappears
  from the screen while you type.
- When you empty a page's title and go on writing in the text, the cursor stays there. Before, it jumped back into the
  title in the middle of a word, and the rest of the sentence became the title.
- The heading of a database inside a page follows when the database is renamed elsewhere. Before, it went on showing the
  old name, and a click on it and away again gave the database that name back. When a new name can't be saved, the app
  now says so.
- When a file can't be uploaded because the server can't be reached, the app says so in your language: for files in a
  page, imports, templates, icons, photos, the logo, fonts and plugins. Before, a message of the browser in English
  showed, or "Error 0", and after a proxy's refusal sometimes a text meant for programmers.
- What you are typing in a cell is now saved when the tab is closed or loaded anew, in a table and on a row's page.
  Before, it was lost in most browsers. Escape still gives it up.
- When you change a cell several times in a row, the last change is no longer lost when the tab is closed while the one
  before it is still being saved. And a change that is still waiting when your sign-in ends is not sent any more once
  somebody else has signed in.
- What you type in the menu of a view, a column or a filter, such as a new name, is now saved when you click beside the
  menu. Before, it was often lost without a word. Escape still gives it up. And a name you did not touch there no longer
  comes over one that somebody else has given meanwhile. The Enter that ends a word typed with an input method
  (Japanese, Chinese, Korean) no longer saves the new name of a view or a column too early.
- In a grouped table, the next group and "Show more" are now there also when the groups before it hold exactly as many
  rows as are shown at first (100, on a phone 50). Before, the table seemed to end there.
- When Tab leads out of the open menu of a cell, past the end of the page and round to another cell, that menu now
  closes. Before, it stayed open, and the next cell opened a second one.
- When somebody deletes a row while you are changing it, the message now says that the row was deleted or that you can
  no longer edit it, and that what you entered was not saved. Before, it only said "Not found."
- The export of a page or a space, and the graph, now also hold what was typed in the last seconds before. Until now,
  these words, and links among them, could be missing.

### Security

- Saving, reading and exporting pages that hold very much now takes the server only a fraction of the time. In earlier
  versions, somebody who could edit a page could slow down the server for everybody with such a page.

## [6.2.0] - 2026-12-24

Whispmind 6.2.0 holds Nootion's releases up to 6.2.0 together with changes of its own, which come first below. Nootion's
notes for its 6.2.0 follow under a heading of their own, as Nootion wrote them. Three things they describe are different
here: cells can't be filled by dragging; a status option that is moved in the list keeps its category; and Tab stops at
every cell that can be edited, and at every link and button of a table, rather than once for the whole table. Issue
numbers such as (#125) are those of Nootion's issue tracker.

What to know before upgrading: make a backup of the data folder. Migrations 0077 to 0081 run at the first start. The
first four only add columns, indexes and tables; 0081 rebuilds the table of automations, so that one can belong to a
person instead of a database. Existing data stays as it is. Automations are now called routines, and a few rules about
them changed: see the beginning of Changed. A button or a routine whose step takes a value from another database now
fails unless everyone who can open the place it writes to can open that database too: share that database with them
first. AI runs (work in steps), AI in routines and web searches are off until an administrator turns them on. Two things
of the AI assistant are on: conversations are now kept on the server, and questions about Whispmind are answered from a
built-in help ("Keep conversations" and "Help about Whispmind" in the plugin's settings). Claude models may answer more
slowly and cost more than before unless you choose an effort (see Changed). Single sign-on now reads a person's address
from the `email` claim only: check before upgrading that your provider sends it, or a person's first sign-in through the
provider is refused, also for accounts made by SCIM or by invitation. Links made before the update stay, so look through
the activity log if people can choose their sign-in name at your provider (see Security). Connected apps, and computers
whose desktop app is linked to a server, that did nothing for 90 days have to be connected or linked again.

### Added

- Routines, a page for what Whispmind does by itself, in the sidebar and the command palette. It lists your own, with
  when each runs next and how it last went; what needs a look stands first. A routine no longer needs a database: one of
  your own runs at set times or by hand, and nobody else sees it, administrators included. "New routine" offers
  ready-made starts, such as a reminder before a date or a message when rain is forecast (docs/ROUTINES.md).
- A task in words for the AI, once an administrator allows AI in routines. You choose what it may read: up to 5 pages,
  with their sub-pages if you like, up to 3 databases or a view of each, the web, or everything you can read. The result
  goes into a database as new rows, to the end of a page, onto a new page each time, or only into a message to you. The
  history says how many sources were read in part or could not be read. While AI in routines is off, a routine that
  needs the AI says so, in the list and when opened.
- "Ask me first": the result of a routine's AI waits in its history until you apply or dismiss it, for 14 days, and is
  shown in full before it is applied: the whole text, or every cell of each new row. A routine's settings say when a
  result waits and lead to it, as does its state in the list, and saving a change that would dismiss a waiting result
  asks first.
- "Try it once" for a message or a task: a trial changes nothing by itself and tells only you, also while the routine is
  off. One about rows takes the row you name, the row changed last, or the row with the next date.
- Routines can run only by hand, or whenever a row changes, in any column or in up to 10 you choose. In the API these
  are the triggers `manual` and `row_changed`.
- `{{result}}` in the message of a routine says what the run wrote and where, for example "3 new rows in Ideas". The
  message after a task can be sent only when something was added, and a routine without a database can tell people you
  choose by name.
- The history of a routine lists its last 20 runs, with what each one did in numbers: rows added, pages created or added
  to, people told and people left out. Pressing the line of a run with an AI step shows its owner what the AI did.
- You are told once when a routine was skipped three times in a row because the AI requests are used up, AI is off, or
  the AI service or the forecast can't be had. When a routine is paused and its owner can no longer run it, people with
  full access to its database are told, so that someone takes it over or deletes it.
- The owner of a database's routine chooses who may change it: they alone, or everyone who can edit the database.
- API: `GET` and `POST /api/automations` for one's own, `GET /api/automations/:id`, `GET /api/automations/:id/holds`,
  and `POST /api/automations/:id/runs/:runId/apply` and `…/dismiss` for results that wait. They are not for API tokens.
  Automations have `access` and, in the list, `usesAi` (one of its steps asks an AI), their runs `outcome`
  (docs/API.md).
- "Planning hub", a ready-made template under Work and under Personal, in all five languages: tasks, payments,
  appointments, and ideas and events, with a dashboard and a "Getting started" page. Its routines remind you of
  deadlines, due payments and appointments, tell people about tasks given to them, stamp the payment date and add the
  next payment of a repeating one. The weekly review and two routines that ask the AI come turned off (docs/EDITOR.md).
- Reminders without a date in a page: add one about any page you can read, or about a new note in your inbox, with "New
  reminder" on the Notifications page, "Remind me about this page…" in a page's menus and the command palette, or a time
  in quick capture. "Later" puts any reminder off, by up to a year. Each person can have 500 of their own not done yet.
  The routes are `POST`, `PATCH` and `DELETE /api/reminders` and `POST /api/reminders/:id/snooze`, not for API tokens
  (docs/EDITOR.md, docs/API.md).
- Choose the page or database Whispmind opens with: "Use as my start page" in a page's menus or the command palette, and
  "Back to my personal home" to undo it. When that page is in the trash or no longer shared with you, your personal home
  opens. Guests have no start page.
- Buttons and routines have two new steps. "Notify people" tells the people of a person column, chosen people or the
  routine's owner, if they can see the page: in the notification feed, on their devices and by e-mail, or, with
  "Quietly", in the feed only. A person gets at most 30 such notices an hour, a step tells at most 20 people, and only
  members signed in to the app can set one up. "Add to a page" adds Markdown text at the end of a chosen page or of the
  current one (docs/BUTTONS.md).
- The notification feed holds these notices, with a title and a link to their page, beside mentions and replies. A newer
  notice about the same thing replaces the older one, and "Remind me later" makes a reminder of an entry about a page.
  Read notices go after 90 days, and at most 500 are kept per person. My account has an e-mail choice for them, on by
  default, also for existing accounts.
- Routines can go off before a date: minutes, hours, days or weeks, up to a year, at a chosen time of day for dates
  without a time (09:00 by default). "Remind before…" in the menu of a date column sets up such a reminder in a short
  form.
- Routines can run when a row is removed (moved to the trash, also by a calendar sync). Their steps read the row as
  it was. The request that removes the row answers once they are done, or after 2 seconds.
- Routines can have up to five "Only if" conditions, on the row or on the weather forecast at a place (once an
  administrator has turned the weather on), and can count only the changes made by people, forms, connected services,
  agents (API tokens and MCP) or schedules.
- Routines can have a time zone of their own. Steps can read `{{row.<column id>}}` and, with a weather condition,
  `{{weather.summary}}`, `{{weather.max}}` and others. Schedules and repeating templates offer Quarterly and Yearly.
- "Run now" for routines at set times or only by hand, and "Run again" for a failed or skipped run
  (`POST /api/automations/:id/run`, 6 a minute, not for API tokens; it answers the automation and the `run` it started,
  `{ "id" }` or `null`). Both are for the person the routine runs as.
- Columns can have a default value for new rows: a value for text, number, currency, percent, select, multi-select,
  status, checkbox, link, e-mail and phone columns, the person who adds the row for person columns, today or up to 365
  days later for date columns. It also fills rows added by forms, buttons, routines, recurring templates, the API,
  MCP and plugins, but not by CSV and Notion imports or the desktop sync. A value given, or one of the row template,
  wins. A column that must be unique can't have one (400 `default_unique`; docs/DATABASES.md).
- Templates, template files and copies of pages carry the routines of their databases that the person making the copy
  may change. They are added paused and belong to that person; only a ready-made template used in the app keeps the ones
  it turns on, except those with an AI step. The gallery says how many were added paused and how many stayed behind.
  Those a guest brings can be taken over by a member who can edit the database. `POST /api/gallery/use` and
  `POST /api/gallery/import` take a `timeZone` for their schedules and answer how many automations were `added`,
  `paused` and `left` behind; the first also takes `automations: "paused"`.
- The Database rows block can show up to three more columns after each row's title (`properties` in the dashboard widget
  tools and API).
- In a table, the arrow keys go from cell to cell, with Ctrl or Cmd to the edge of the table, and Home and End to the
  first and last cell of the row. Enter or F2 edits a cell; Enter then saves, and Escape gives the old value back.
  Typing on a title, text, number, currency, percent, link, e-mail or phone cell replaces its value, and once saved
  that can't be undone; on a select, multi-select or status cell, typing searches its options. Space or Enter ticks a
  checkbox and presses a button (docs/DATABASES.md).
- A search box, behind the magnifier in the bar above a database, filters the rows of the view as you type, on top of
  its filters and sorts and in every layout. It looks in the title, in text, link, e-mail and phone columns and in the
  names of the chosen options, also in columns the view hides; every word must be found, whatever its capitals or
  accents. A linked view with a row limit is searched over all its rows. The search is not saved with the view, and
  nobody else sees it. On phones, the magnifier stands beside "Filter" and "Sort"; public pages have no search box
  (docs/DATABASES.md).
- The options of a select, multi-select or status column can be put in order: with arrows in the column's settings, also
  on a phone, or by dragging them with a mouse, there and in the option menu of a cell. The order is the same for
  everybody and shows in cell menus, in the groups of boards and tables, in filters and in charts. Every cell keeps its
  option, and a status option moves within its category (docs/DATABASES.md).
- CalDAV calendar 1.2.1: a calendar can be followed by its address (an .ics link), read only and with no CalDAV account.
  It is read every 15 minutes into a database: a new event becomes a row, a changed one updates it, and one removed or
  cancelled sends it to the trash. The address is kept encrypted. The setting "Allow servers on the local network" now
  also decides whether people may type such addresses on the local network or over plain `http://` (docs/CALDAV.md).
- AI assistant 1.12.2: conversations are kept on the server, seen by their author only, and can be picked up on any
  device under "History", where they can be renamed and deleted. A conversation about a page is hidden while its author
  can't read the page and deleted with the page. Administrators can turn this off ("Keep conversations") or have old
  ones deleted ("Delete conversations after (days)"; docs/AI_ASSISTANT.md).
- AI assistant: the chat opens on every screen, databases included, and can be made wider or fill the window. Answers,
  also those of the selection menu, are shown as formatted text with tables and code, and a link to another site asks
  before it opens. An answer goes on being written when the chat is closed, and a dot on the button says when it has
  come.
- AI assistant: questions about what is in databases ("Which payments are still open, and what do they add up to?") are
  answered from the rows of up to three databases, read with your rights at that moment, with counts and sums that
  Whispmind works out. Those rows are sent to the AI service with the question.
- AI assistant: questions about Whispmind itself are answered from a built-in help, in the five languages of the
  interface, and cite it as Help.
- AI assistant: a thinking effort for the selection menu, the chat and AI runs, from "Service default" through Off, Low,
  Medium and High to Maximum, told to each service in its own terms. In a conversation, people can choose Fast, Thorough
  or Maximum, up to the highest effort administrators allow (High by default). While the model thinks, the panel and the
  chat show "Thinking…" with the time waited.
- AI assistant: "Requests per day for the whole server" limits everyone and every use together (0, the default, for no
  limit).
- AI runs, once an administrator turns them on in the new Administration › AI: with "Work in steps", the chat plans a
  longer question, reads the pages, databases and help it needs, writes an answer with numbered sources, then reviews
  and corrects it. A card shows the steps, the most model calls and what may be read before it starts. The run works on
  the server, so the app can be closed, and it survives a restart. Limits by default: 10 runs a day per person, 12 model
  calls and 20 minutes of work a run, one run at a time on the server. What a run read is kept for 7 days
  (docs/AI_ASSISTANT.md).
- A run can suggest changes: a new page, text added to a page, up to 20 new rows, changed cells, or a ready-made
  template. Nothing is written before the person who asked applies it, with the rights they have then, and a change that
  would replace or empty a value has to be looked at first.
- Runs can search the web, once administrators allow it: with a SearXNG server of your own, or Brave Search or
  DeepSeek Search with your key, set in the plugin's settings. The server reads the public pages found itself, within lists of allowed and refused
  domains, and never a page on the local network. Guests' runs never search the web.
- The steps of a routine can start with "Ask the AI", once AI runs and AI in routines are both on. It follows its
  owner's instructions, reads what they allow, and gives the steps after it a text or named values, or adds up to 10
  rows to a database. Members set it up in the app, never guests or API tokens (docs/BUTTONS.md).
- A routine whose AI step reads chosen pages or databases, a view or everything you can read is always checked, unless
  its result goes to its owner alone: the AI reviews the draft and corrects it. That takes two to four model calls. When
  the review finds text addressed to an AI in what was read, or can't be made, the result waits for the owner's OK. A
  routine that reads only its own row or the web is not checked: turn on "Ask me first" to look at its result before
  anything is written.
- What the AI wrote is sent to the routine's owner only. A step that sends it to other people can't be saved: write the
  others' text yourself, or use `{{result}}`. It can't be the title of a new page either.
- A routine's notice that uses the AI's answer (`{{ai.…}}`) in its title or text also reaches the routine's owner when
  their own change set the routine off.
- When others can see its result, an AI step that works on its own row or on a view of a database is not given titles
  and values from other databases, nor synced blocks made on other pages. Such values don't decide either which rows of
  a view it is given, or in which order: a view that filters by one gives no rows, and a sort by one has no effect.
- My account › AI activity lists your own AI runs, to stop or delete them. Administration › AI holds the switches and
  limits and lists everyone's runs without their text. Their routes are under `/api/ai` and `/api/admin/ai`, closed to
  API tokens.
- The activity log has two new filters: "Routines" (created, changed, turned on or off, deleted, paused after errors)
  and "AI runs" (started, ended, stopped by an administrator, a suggested change applied). What was asked or answered is
  never logged.
- Android app: "Switch server" leads back to the list of servers, from the sidebar, from under the card of the sign-in
  page and from the command palette. With unsaved changes, in a routine for example, it asks first (docs/DESKTOP.md).
- Android app: a server whose HTTPS certificate comes from a certificate authority of your own can be added, and the app
  trusts the authorities added on the device. When its own check doesn't know the authority, it warns you and saves the
  server only on a second press; Android's web view checks the certificate each time the server is opened.
  docs/DESKTOP.md says what trusting such authorities means.
- MCP: `create_database_automation` and `update_database_automation` take the triggers for removed rows, for rows that
  change and for a start by hand, the time before a date, whose changes count, `conditions` and `timeZone`;
  `create_database_property` and `update_database_property` take a default value; `use_template` says how many
  automations it added, paused and left behind, always paused here (docs/MCP.md).
- MCP and API: `query_database`, `aggregate_database` and `POST /api/databases/:id/query` take `search`, up to
  200 characters, which keeps the rows that the search box of a view would find (docs/MCP.md, docs/API.md).
- MCP: `upload_attachment` also takes sound files (MP3, M4A, AAC, Ogg, WAV, WebM and FLAC), up to 1 MiB, and checks by
  their first bytes that they are of the type given (docs/MCP.md).
- API: `optionOrder` on `PATCH /api/databases/:id/properties/:propId` changes only the order of a column's options and
  never removes one (docs/API.md).
- API: `POST /api/databases/:id/rows` takes `today`, the day default dates count from, and the answers to adding,
  changing or copying a row say `automationsRan` when steps of routines ran, as other rows may then have changed too
  (docs/API.md).
- Plugins can use new host functions: `ui.Markdown`, `ui.copyText` and `ui.ai` to show text, copy it and show AI runs;
  `records` to keep small records per person in the database; `pages.exists` and `pages.within`; `content.databases`,
  `content.databasesOn` and `content.rows` to read rows as text; `ai.provide`, `ai.runs` and `ai.fence`; and `signal` in
  `net.request`. A panel (`registerPagePanel`) can be `resizable`, have a `badge` and appear on every screen
  (`scope: "app"`), a number setting can have a `min` and a `max`, and errors carry their `details` (docs/PLUGINS.md).

### Changed

- Automations are now called routines everywhere in the app (docs/ROUTINES.md). Those you have go on as they are, with
  the changes below. The API, the MCP tools and template files keep the name `automation`.
- Only the person a routine runs as can turn it on or run it by hand; administrators can't do it for them. Other editors
  of the database can still pause it. Saving someone else's routine takes it over, as before: it then runs as you, and
  now only you may change it until you say otherwise.
- A new routine can be changed by its owner alone, whether the app, an API token or an agent made it, until they open it
  to the database's editors. Those saved before can still be changed by the database's editors.
- API: a new automation that asks the AI, tells anyone but its owner or calls a webhook starts turned off when the
  request doesn't say `enabled`. Scripts that create one with a webhook have to send `"enabled": true` for it to run at
  once. A `PUT` that leaves `enabled` out keeps it as it was.
- Why a run failed is told to the routine's owner only. Everyone else, scripts and agents included, sees how it went in
  codes and counts (`error` and `note` are `null` for them), and these texts are deleted when somebody takes the routine
  over.
- People who can't change a routine see its name, whether it is on, what kind of thing sets it off and how its runs
  went, and no longer its trigger's details, conditions or steps.
- Limits: a routine starts at most 200 runs in 24 hours, and 60 in an hour when changes in a database set it off, so the
  first sync of a large calendar no longer runs it for every entry. A person can have 100 routines, those taken over
  included; whoever has more, from copies for example, can't turn another one on.
- The message of a routine without a row leads to the page or database it wrote to, and only people who can open that
  get it.
- The result of a formula in a step's text is put in as it is: a variable written in a cell is no longer filled in.
- `fromTimestamp()` of a number that is no moment gives an error instead of an empty value.
- A button or routine whose step takes a value from another database now fails, before that step writes anything, unless
  everyone who can open its place can open that database too; for a step that writes or tells others, so must everyone
  who can open what it writes to or the row it runs on. Only the person it runs as is told which database to share. A
  routine or button whose steps all only notify that person is not affected.
- Notices that a routine failed or was paused open its history, and count towards the 30 notices a person gets in an
  hour.
- A routine opens in one compact dialog in place of the automations window: a sentence that says what it does, and one
  row for each thing to set, one of them open at a time. A row says what is missing, a refused save opens the row it is
  about, and leaving with unsaved changes asks first, also by a link or the browser's Back. In a database's routines,
  Back, Escape and Cancel return to the list.
- On phones, a database's tools other than the search, Filter and Sort are behind "More" and no longer scroll out of
  sight, the sidebar's shortcuts show as a grid with their names, and the buttons of the app's questions, before
  something is deleted for example, are large enough to tap.
- AI assistant on phones: the chat fills the screen, its buttons are larger, and opening a page from it closes it so
  that the page can be seen. On every screen, the note on what is sent where folds away behind a button after your first
  question; warnings stay in sight.
- AI assistant: Claude models are no longer asked for a low effort. With "Service default" the model decides, which can
  be slower and cost more. To keep the speed of 6.1.0 for the selection menu, choose Low under "Thinking effort:
  selection menu".
- AI assistant: a rate limit and a spent quota or credit get different messages, with the time to wait when the service
  gives it. The number settings refuse a longest time outside 10 to 3,600 seconds and negative numbers.
- Routines run through a queue, and each run shows in the history at once as waiting for its turn, then as running.
  Those that call a webhook, check the weather or ask the AI have a lane of their own, where at most 20 runs wait;
  further ones are skipped as "busy". Runs still queued when the server stops run after the restart, those whose AI is
  at work go on, and those cut off in the middle of their steps are logged as failed.
- A routine that fails five times in a row is paused, and the person it runs as is told, also at the first failure after
  a good run. A routine that already ran six times on the same row within an hour is skipped, which stops loops.
- `{{today}}` and `{{now}}` in routines at set times follow the time zone of the schedule. They followed the server's,
  as `{{= today()}}` in a formula still does.
- A routine that waits for a select or status option keeps working when the option is renamed: the option is saved by
  its id. Those of 6.1.0 hold the name until they are saved again.
- Renaming a column also updates the steps of the database's routines and button columns that name it, in `prop()`
  and in `{{row.<column name>}}`, also when the rename comes through the desktop sync (docs/BUTTONS.md).
- Runs of routines are kept for 400 days at most. The runs in the API have `id`, `aiRunId`, `reason` and `note`, and
  their `status` can also be `queued`, `running`, `waiting` or `held`. `PUT /api/automations/:id` keeps the conditions
  and the time zone a request leaves out.
- Reminders that came due more than a day earlier while the server was stopped are no longer dropped: each person gets
  one notification that names them, and they stay listed as due. A device that doesn't take a notification is tried
  again three times within ten minutes.
- Upcoming events no longer lists rows whose status is in the Done group, and keeps names readable in a narrow column.
- Plugin panels (the round buttons at the bottom right) belong to the app and no longer to each page: they stay usable
  while a row is open beside the page, and using them no longer closes it.
- The refusal of a value that must be unique names the columns and the row in the reader's language. The API gives the
  ids in `details` (`constraintId`, `propertyIds`, `row`) instead of in the message, and the MCP tools add them to
  theirs.
- Too many requests in a short time are answered in the person's language, with the code `too_many_requests` instead of
  `request_error`.
- `GET /api/home` also returns `personalPageId` and `custom`, `PUT /api/home` sets the start page, and
  `GET /api/buttons/webhook-policy` also says whether the `weather` is on.
- Importing a database export checks its column settings: unknown ones are left out, and unreadable ones block the
  import.
- Dialogs keep the keyboard focus while they are open and give it back to where it was when they close.
- Sharing a page with a person, changing the members of a space, or changing or disabling somebody's account no longer
  makes everybody's open pages reconnect for a moment, only those of the people concerned.
- A table column moved by its header with a mouse or a pen now lifts with its cells and follows the pointer, while the
  other columns slide aside to show where it will land. The table scrolls along near its edges, and Escape puts the
  column back. Nothing glides when the system asks for reduced motion (docs/DATABASES.md).
- In the option menu of a cell, the arrow keys move through the options down to "Create", and Enter takes the
  highlighted one. After typing part of a name, Enter now takes the first option that contains it, where it used to
  create an option of the name typed: for a new name that an existing option contains, press Arrow Up and Enter, or
  click "Create". In a select or status cell, Enter also closes the menu, and it keeps the option already chosen, where
  it used to empty the cell. A multi-select lists the options already chosen first. The search field no longer checks
  the spelling, corrects or capitalises, and on a computer it stays against the cell when the menu opens above it, in
  the menu of a relation too (docs/DATABASES.md).
- Administration shows one section at a time, each at an address of its own (`/admin/sso`, `/admin/backups`…) to
  bookmark or to send to another administrator. `/admin` opens on Users, earlier links such as `/admin#sso` lead to
  their section, and what you typed in a section is still there when you come back to it from another one. The test of
  single sign-on returns to the SSO section (docs/DEPLOYMENT.md).
- With the tabs of open pages on, a tab remembers the section of Administration or the routine it shows, and a pinned
  tab stays in Administration or in Routines while you move inside them.
- A sound uploaded with `?insert=true` (`POST /api/pages/:id/attachments`) or `insertIntoPage` (`upload_attachment`,
  `create_upload_url`, `POST /api/pages/:id/upload-urls`) is put into the page as an audio block that plays it, no
  longer as a link (docs/API.md, docs/MCP.md).
- When a server is still opening after 8 seconds, the desktop and Android apps name the likely reasons beside "Choose
  another server". After a server that does not answer, the Android app adds where to allow it to reach the home
  network, which Android 17 and later ask for (docs/DESKTOP.md).
- The build of the Android app stops when the Android NDK is older than r28, aligns the signed `.apk` for devices with
  16 KB memory pages, and checks the finished `.apk` (package, permissions, network settings, alignment) before it is
  kept (docs/DESKTOP.md).

### Fixed

- A routine whose trigger or step this version can't read, one from a later version for example, no longer keeps the
  whole list from loading. It is shown as unreadable, and saving never removes the step unnoticed.
- A routine set off by a request with an API token runs with its owner's rights, and no longer fails outside the token's
  spaces.
- When a routine can't run because its owner may no longer edit the database or no longer has an account, the reason in
  the notice and in the history is now in the owner's language instead of always English.
- In a linked view, people who can only read the database are no longer offered a new routine that they could not save.
- AI assistant: a reverse proxy no longer cuts an answer while the model thinks for a long time: the server sends a
  short mark every 10 seconds until the first word.
- AI assistant: answers of Mistral's reasoning models, which arrive in pieces, are read correctly.
- AI assistant: Copy under an answer works on servers opened at a plain `http://` address, and small grey text is
  readable in the dark look.
- AI assistant: in Spanish, the hint in the chat field fits a phone screen.
- A routine that waits for a person in a Person column goes off when that person is added to the cell, also next to
  others. A person's name never set it off.
- Rows that a routine adds or changes right after an edit show in the table without reloading the page.
- Dates and set times of routines no longer go off at wrong times when the server's clock is behind, as on a small
  board without a clock battery. Routines and reminders wait until it is right, for 30 minutes at most, and the
  server logs it.
- A checkbox of a public database form that the visitor did not tick is stored as not ticked, also when the row template
  ticks it.
- Reminder notifications no longer show the internal id of a page's custom icon, and the app says so when marking a
  reminder as done or changing an e-mail choice fails.
- The grey text on the Notifications page is easier to read in the dark look.
- The activity log says "Automatically", not "Unknown person", for a file that Whispmind deleted by itself.
- In the editor of buttons and routines, variables can be inserted with the keyboard.
- In the editor of buttons and routines, a formula or rollup column is now offered as a value that a formula works out.
  Before, its value always came out empty.
- A step that creates a page no longer leaves an empty page behind when a formula in its content fails.
- A formula whose date is out of range no longer keeps the whole database from opening or shows `NaN-NaN-NaN`, also for
  a date without a time: the error stands in its own cell, and a step that needs the value fails.
- A dialog taller than the window scrolls, so that its last buttons can be reached, and one opened from a column's menu
  covers the whole window.
- A small menu that grows after it opened no longer runs out of the window, and the settings of a Database rows block
  stay beside the block after you choose its database.
- The number fields of the repeat dialog and of plugin settings can be emptied to type another number, and long
  addresses in the help of a setting are no longer cut on phones.
- Filter rules wrap in narrow windows, red buttons and error texts have enough contrast in the dark look, and German
  group headings keep the capital letter of the column's name.
- Changing a plugin twice at the same moment no longer leaves an older copy of it running, and a plugin turned off while
  it is still stopping stays off.
- An image import keeps to its time limit, and the list of changes made with API tokens to its order, when the server's
  clock is corrected.
- In imported HTML, text that Word marks as bold only for scripts written from right to left is no longer bold.
- A desktop sync push can no longer delete a database's title column or give a database a second one.
- Pages deleted for good by the desktop app's sync, or through it by an app with an API token, are listed in the
  activity log.
- Changing a row no longer fails when a date cell or a list of blocked rows that came through the desktop sync holds
  something else, in a database where moving a row also moves the rows it blocks. A text in place of the date no longer
  makes the dates of those rows unreadable.
- The search (Ctrl+K) opens over an open dialog, such as quick capture, instead of behind it, and Escape closes the
  search first.
- In the search, the Enter or Escape that ends or cancels a word typed with an input method (Japanese, Chinese, Korean)
  no longer opens a result or closes the search.
- In English and German, the formula help's example for `parseDate()` is now one that it can read.
- On phones and tablets, a tap on a button, a link or a checkbox in a button, file, sound, video or drawing block, in a
  widget or in the panel under a selection no longer brings up the keyboard.
- Opened with a finger or a pen, a menu that is a list to pick from no longer brings up the keyboard over the list:
  adding a filter, the options of a cell, the rows or the database of a relation, the database of a linked view, the
  menu of a row, a view or a property, the language of a code block. A tap on its field does. Opened with a key, a mouse
  or a trackpad, the field is ready to type into, as before (docs/DATABASES.md).
- With a mouse or a trackpad on a tablet, a press inside a database or calendar block of a page is no longer held back;
  before, text there could not be selected.
- After Enter or Escape in a cell's field, the keyboard focus stays on the cell instead of getting lost, in tables and
  on a row's page, and Enter on a link inside a cell that can be edited follows the link instead of opening the cell's
  editor.
- The columns of a linked view can no longer be dragged on a locked page, where the server then refused the new order.
- When the server can't be reached while a table's columns are being moved or hidden, the columns go back to what they
  were, with the message, instead of showing a change that was never saved.
- The undo of a column conversion is no longer refused when the column's options were only put in another order.
- A database shown on a page stays there when the server can't be reached, instead of giving way to a message that it
  was not found or isn't shared with you.
- Going back or forward shows a page where you left it, and a link opens a page at its top. Before, a page could open
  part-way down, as far as the page before it was scrolled. A link to a block still leads to that block.
- Desktop app on macOS and Linux: "Switch server…" and "Reload" in the menu are off while the list of servers is shown,
  as on Windows.
- Android app: a page is given the space between the status bar, the navigation bar and the camera cutout, and the space
  above the keyboard while it is open. Before, the app laid it out behind them (docs/DESKTOP.md).
- Android app: it has the permission to access nearby devices, without which Android 17 and later keep an app from
  reaching a server on the home network, and asks for it at start. On earlier versions of Android nothing is asked
  (docs/DESKTOP.md).
- With attached files kept in a bucket, the server no longer stops when the bucket can't be reached while a page, a
  space or a database is exported, or when the connection breaks while it fetches a file to read its text.
- A page or database can now be exported when an emoji stands where its long title is cut for the file name, and a long
  file name is no longer cut in the middle of an emoji, which left an unreadable character at its end.
- An open page now tells you when access to it or the sign-in has ended, and takes no more typing: it says that the page
  can't be found, becomes read-only, or goes to the sign-in. Before, it went on looking editable, with "Saving…" or
  "Offline" above it, though nothing typed was stored any more.
- After a page is locked or unlocked, the people who have it open are back within a second or two. Before, an open
  editor could stay without a connection for up to half a minute, and what was typed after the unlock was stored and
  seen by others only then.
- The folders in an export can be unpacked on Windows also when a page's title is long: a name that is cut no longer
  ends with a dot or a space. Before, the subpages in such a folder could be left out, or unpacking stopped there.
- When a space is being emptied or deleted and this stops half-way, the pages that are already gone are closed for
  everybody who has them open. Before, such a page stayed open and looked saved, though nothing typed in it was kept.
  Rows deleted together in a table and the pages of an undone import are now closed in the same way.
- What was typed in a page is saved also when the person who typed last deletes their account right after. Before, the
  last words of everybody in the page could be missing if nobody went on typing. A date that was to remind somebody
  whose account is gone no longer keeps new versions out of the page's history, nor makes changes through the API fail.
- When a page can't be saved, for example because the server's disk is full for a moment, the server tries again by
  itself, and for up to ten more minutes once everybody has closed the page. Before, the text was missing from the page
  if nobody typed again, and only its history had it.
- In the menu of a person or file cell, the arrow keys go through the people, or through the files and their buttons,
  Enter or Space picks what has the focus, and Escape goes back to the cell. Before, the focus stayed on the cell while
  the menu was open, and neither a person nor a file could be chosen with the keyboard (docs/DATABASES.md).
- Creating an option in a table's cell no longer removes an option that somebody else added a few seconds before, nor
  empties the cells that use it. When two people create an option of the same name at the same time, there is one
  option, and both cells hold it. The options added in the settings of a status column are saved in the same way. API:
  `addOption` on `PATCH /api/databases/:id/properties/:propId` adds one option and leaves the others as they are
  (docs/API.md).
- In the option menu of a cell, what you type after a click on an option or on "Create" goes into the search field
  again; before, it was lost. The fields for an option's name take no more than the 100 characters it may have, where a
  longer name was refused with a technical message. A long menu opens at the option already chosen, and the tick beside
  a long name keeps its size.
- When the server has no room left for a version in a page's history, the page opens all the same, and it no longer
  stays in the server's memory after everybody has closed it. That version is made when the page is opened again.
- An export can be unpacked on Windows also when a page is called like something Windows keeps for itself, such as "CON"
  or "NUL": its file and folder are then named "CON_" or "NUL_". Before, PowerShell unpacked nothing of such an export.
  Two subpages whose titles differ only in how their accents are stored now get two names, "(2)" after the second;
  before, some programs kept only one of them.
- Leaving the field of a cell without having typed anything no longer puts the old value back over one that somebody
  else has saved in the meantime.
- What you are typing in a cell is no longer lost when somebody else's change takes the row out of the view's filter or
  into another group: it is saved as the field closes. If the row was deleted, an error message appears.
- On a slow connection, in a table and on a row's page, ticking several options of a cell quickly no longer loses any of
  them, and a cell that was just saved no longer shows its old value again for a few seconds.
- Rows selected in a table are no longer selected once the view doesn't contain them any more, be it another view, a
  changed filter or somebody else's change: "Delete" then leaves them alone. The width you give a column in one view no
  longer appears in the database's other views, and is no longer saved there.
- Signing in opens the page that was asked for every time, with a password, an authenticator's code or a passkey.
  Before, the start page sometimes came instead.
- Whoever signs in after somebody pressed "Sign out" in the same tab lands on the start page. Before, it could be the
  page that was open when the other person signed out.
- When the server can't answer for a moment, an open page stays on the screen and comes up to date by itself. A page
  that can't be loaded just then says so, and appears once the server answers. Before, both could show "Page not found"
  until the page was loaded anew.
- After the first account of a new server is created, the setup assistant opens every time. Before, the start page could
  come instead.
- A link to one block of a page still leads to that block when you have to sign in first, also with single sign-on.
  Before, the page opened at its top.

### Security

- The steps of a button or a public form could be written so that they reached another part of the app, in the name of
  the person who pressed the button or made the form. They no longer can. Earlier versions are affected.
- The address of a public link no longer shows, in the browser tab and in the preview card, the title of a page that the
  link doesn't include, such as a subpage of a page published alone, a page in the trash or a row of a database that
  isn't shown. In earlier versions, somebody who knew the id of such a page could read its title that way.
- An API token can no longer save or turn on a routine that calculates over a view of a database outside the token's
  spaces, or whose formula or calculation takes a value over a relation from such a database.
- Formulas (`{{= ...}}`) and calculations (`{{calc…}}`) in the steps of buttons and routines now use values from another
  database only when everyone who can open the button's or routine's place can open that database too and, for a step
  that writes or tells others, also everyone who can open what it writes to or the row it runs on. A routine or button
  whose steps all only notify the person it runs as is not affected. In earlier versions, somebody who could edit a
  shared database could have such a step write values from a private one where they could read them.
- Turning a routine on with an API token is checked like saving it: its steps must stay within the token's spaces.
- A desktop sync push can no longer move a column or a view of another database, possibly in another space, into the
  database it names.
- A desktop sync push can no longer set up a column in these ways, which the app refuses to the person who pushes: a
  relation into a database they can't open, a two-way relation into one they can't edit, another database for an
  existing relation, or a formula, relation, rollup or button in place of another column. Editors of a space could do
  this in earlier versions.
- A desktop sync push can no longer put a page or a row under a page or database of another space. In earlier versions,
  somebody could so add a row to a database of a space they are not in, read its columns and set off its routines.
- A two-way relation sent by a desktop sync can no longer be used to change rows or columns of a database that has
  nothing to do with it, when a row is duplicated, made from a template or changed, or when the column is deleted.
- A cell of the wrong shape sent by a desktop sync can no longer keep everybody from opening, sorting or exporting a
  database; such a cell reads as empty.
- Pages that a desktop sync adds or moves to the trash are credited to the person who syncs, whoever the computer names.
- Markdown text (an import, a public form's answer, a model's answer) can no longer crash or hold up the server with
  very deep nesting, long runs of spaces, or very wide tables. Quotes, lists and toggles are read up to 20 levels deep,
  and bold, italics and other marks up to 10; what is deeper stays as text.
- Importing an HTML file takes time in proportion to its size; one with thousands of tags never closed could hold up the
  whole server. Elements deeper than 100 levels are read without the ones around them, and tables that would need more
  than 50,000 empty cells in a file become paragraphs.
- Addresses of a local NAT64 network (`64:ff9b:1::/48`) count as local ones, so link previews, image imports and
  webhooks can't reach them unless the local network is allowed.
- The first setup makes one administrator only. In earlier versions, setup requests sent at the same moment could each
  make an administrator account, so somebody who reached a new server while its owner set it up could get one unnoticed.
- Single sign-on takes a person's address from the `email` claim only, no longer from sign-in names such as
  `preferred_username` or `upn`. In earlier versions, where a provider let people choose their sign-in name and sent no
  `email` claim for them, somebody could take another person's address as their name and then sign in to that person's
  account, if it was not linked yet and linking by e-mail was on, use an invitation sent to that address, or get past
  the allowed domains. Accounts already linked keep signing in, with or without the claim; everybody else needs it for
  their first sign-in (see docs/SSO.md). A link made before the update stays: if people can choose such names at your
  provider, check the sign-ins and the new accounts through SSO in the activity log.
- A connected app (an AI assistant, for example) that makes no request and does not renew its access for 90 days is
  disconnected and has to be allowed again; some apps may have to be removed and added again for that. The same holds
  for a computer whose desktop app is linked to a server: after 90 days without reaching it, it has to link the server
  again; nothing written on the computer is lost, and it is sent once the same spaces are linked again. Personal API
  tokens are not concerned. In earlier versions, such a connection could be renewed for ever, also from an old backup or
  a computer given away.
- An open page no longer goes on receiving or sending changes once the right to do so has ended: when a person is taken
  out of a group or the group is deleted (also through SCIM), when the group's share of the page or its place in the
  space is removed or lowered, when the person is invited to the page again with a lower role, when guests are turned
  off, when the page is moved out from under a shared page, and when the sign-in ends (signing out, a changed or reset
  password or, within a minute, a session that ran out). In earlier versions, the page could go on showing what others
  wrote, and could still be edited, until it was closed or reloaded. The server also takes nothing more from a
  connection it is closing, whether or not the other side answers.
- The live updates of the sidebar end with the sign-in too. In earlier versions, a tab left open after signing out,
  after a password change or after its account was turned off was still told which spaces and pages changed, though
  never their content.
- A request whose first line carries a whole address instead of a path (`POST http://…/api/…`) is refused. Sent straight
  to the server, without a reverse proxy in front of it, such a request went past the rules that keep guests out of
  parts of the app, and past the check of where a request comes from: in earlier versions, a guest could so create a
  space, list the groups and look up people and, where they may edit, import files and images and delete attached files
  for good. Browsers and reverse proxies such as Caddy and Nginx don't send requests of this form.
- Control characters and the marks that make a file name read in another order are taken out of the name of an uploaded
  file (in the app, through the API or an upload address, the MCP server or a plugin), as they already were when a file
  is renamed. In earlier versions, a file could be uploaded, and downloaded again, under a name that hid its real
  ending. A file stored earlier is downloaded, and listed among its page's files, under a name without them, and an
  export names its files without them too.
- A Docker image that you build yourself from a folder where Whispmind was developed or run no longer takes these local
  files of that folder with it: files named `.env` or `.env.*`, database files, `data` folders, Git bundles and local
  notes. In earlier versions, those in the server's source folder, such as the database that development mode leaves
  there, were even copied into the finished image: if you shared such an image, replace it and change the secrets it
  held. The published images never held them.
- A desktop sync push can no longer put a page below itself, and a search or a list such as the trash no longer holds up
  the server when pages are stored that way or nested extremely deep. In earlier versions, pages could end up in a
  circle, each below the other, for example when two people moved two pages below each other while one of them was
  offline: they vanished from the sidebar, and a search, the trash or the list of templates could, with many such pages,
  keep the server from answering anybody for half a minute or longer. A new page whose place would close such a circle
  is now stored at the top of its space, and a new database row stays in its database. Pages that an earlier version
  left in a circle can be opened from a search or from "All pages", moved out of it and deleted. A page with more than
  1,000 others above it doesn't open until one of those is moved up.
- Somebody who can only read a page can no longer put another file in the place of one that is on its way to it from a
  computer with the desktop sync. In earlier versions they could until the sync had finished, and everybody in the space
  then got the other file. Somebody who can edit the space still can, as they can change its pages, but no longer once
  the file has been sent. If a sync stays unfinished, this protection ends after 7 days, and the files it had sent are
  deleted from the server.
- A share, a public link, the trash, a move or a deletion of a page no longer reaches pages of another space that hang
  below it, neither in the app nor through a sync, and copies, templates and exports of it no longer hold them; nor does
  a database show rows of another space any more. In earlier versions, a desktop sync push could leave a page of one
  space below a page of another. Somebody without any role in the space of that page could then open and change it
  through a share of the page above it, read it through a public link, or move it away, put it in the trash or delete it
  for good together with the page above it. Now it belongs to its own space alone: only a role there, or a share or a
  public link of its own, opens it. When the page above it is moved to another space, put in the trash, restored or
  deleted for good, it stays in its space, without a page above it: a page shows at the top of that space, and a row is
  found by a search. A row is a row of its database again once the database is moved into the row's space.
- A site shown in a video block could give itself the name of something that a browser lacks, and so blank the whole app
  for people who had the page open in Safari on an iPhone, for example, once their reminders changed. On a server
  without HTTPS, "Sign out" could fail there in the same way: the page stayed on the screen and its text on the device.
  Anybody who could edit a page was able to do this. Neither is possible any more. Earlier versions are affected.
- Desktop and Android apps: when you type a server's address without `https://` and the app refuses the server's
  certificate, for example because it has expired, the app now says so and no longer goes on to plain HTTP. In earlier
  versions it did, and only warned that the server doesn't use HTTPS: somebody on the network path could so bring you to
  a connection without encryption. To open a server over plain HTTP all the same, for example one at home whose
  certificate the app doesn't know, type `http://` before its address (docs/DESKTOP.md).
- Desktop and Android apps: when the address you type leads on to another host, the app now shows that host's address
  and saves it only on a second press. In earlier versions it saved and opened the other server at once if that one used
  HTTPS: somebody on the path of a connection without encryption could so lead you to a server of their own. The Android
  app doesn't name the other host when that host's certificate comes from a certificate authority the app doesn't know
  (docs/DESKTOP.md).
- After signing in with single sign-on you always come to a page of your own server. In earlier versions, a link to your
  server that somebody else had made could start the sign-in and then lead on to another site, for example one that
  looks like Whispmind and asks for your password.

### Nootion's notes for 6.2.0 (2026-12-22), as written

#### Added

- Spreadsheet-style keyboard in tables (#125): arrow keys move from cell to cell (Ctrl/Cmd + arrow to the edge),
  Home and End along the row, Enter or F2 edits, Enter saves and Escape cancels without leaving the cell. Typing a
  letter starts editing the cell with it, or searches the options of a select, multi-select or status cell. Space or
  Enter ticks a checkbox and presses a button. The table is a single Tab stop: Tab walks along the row, then on to the
  next one.
- Fill cells by dragging: a small blue handle at the bottom right of a cell copies its value to the cells it is
  pulled over, up or down the column, as in a spreadsheet. The cells to fill are outlined, Escape gives up. Every
  column you can type in has one; computed columns don't.
- Search a view (#126): a magnifier in the toolbar of every database view filters its rows as you type, on top of the
  view's filters and sort, in every layout and on phones. It looks in the title, text, URL, e-mail and phone columns and
  the names of the options chosen; every word must match, case and accents ignored. The search isn't saved in the view.
- Reorder the options of a select, multi-select or status column (#123): up and down arrows and a grip in the column
  settings, and on a computer a grip on each option of a cell's menu. The new order shows everywhere (cell menus, board
  groups, filters), and cells keep their option. A status option dragged onto another category joins it.

- Android app: a **Switch server** button, in the sidebar, on the sign-in page and in the command palette, goes back to
  the list of servers. Before, only the system back button did. The server picker of the Android app now speaks only of
  servers.

#### Changed

- Moving a table column is smooth: the whole column lifts and follows the pointer, the others slide aside to show where
  it will land, and it glides into place on release. The table scrolls along near its edges and Escape puts the column
  back. Nothing moves when the system asks to reduce motion. A column can now be dropped in the last place too.
- Option menus of select, multi-select and status cells (#122): the options already chosen are listed first, the arrow
  keys move through the options down to "Create", and Enter ticks the highlighted one or creates what was typed. The
  search field no longer runs the spellchecker or autocorrect.
- The search field of a cell's menu stays against the cell when the menu opens above it, on the bottom rows (#124).
- Administration has one page per section (#121), each with its own address (`/admin/sso`, `/admin/backups`…) to
  bookmark or send. `/admin` opens on Users, and old links (`/admin#sso`) lead to the new page.

#### Fixed

- Android app: the page no longer goes under the status bar or the navigation bar (#127). Since Android 15, the header
  sat under the clock and the bottom of pages under the navigation buttons.
- Image viewer on touch screens: pinching an image away from its centre keeps the pinched spot between the fingers,
  instead of sliding the image away (#120).

#### Security

- Several access checks of the server were tightened, around guests and API tokens, desktop sync, live editing, the
  first setup and single sign-on. Updating is recommended.
- Single sign-on finds and creates accounts from the `email` claim only, no longer from sign-in names such as
  `preferred_username` or `upn`. A provider that sends no `email` claim still signs in accounts already linked to it,
  but no longer makes new ones (see [docs/SSO.md](docs/SSO.md)).
- A connected app (an AI assistant, for example) that does nothing for 90 days has to be allowed again.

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
