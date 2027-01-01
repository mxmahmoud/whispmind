# How Whispmind is built

A map of the code for whoever wants to read it, fork it or write a plugin. To run it, see
[DEPLOYMENT.md](DEPLOYMENT.md).

- [The three packages](#the-three-packages)
- [A request, from the browser to the database](#a-request-from-the-browser-to-the-database)
- [Who can see what](#who-can-see-what)
- [Page content and collaborative editing](#page-content-and-collaborative-editing)
- [Databases](#databases)
- [Work that runs by itself](#work-that-runs-by-itself)
- [Requests the server makes](#requests-the-server-makes)
- [Plugins](#plugins)
- [The web app](#the-web-app)
- [Tests](#tests)
- [Where to look](#where-to-look)

## The three packages

```
packages/shared   What the server and the web app must agree on: request shapes (zod), types, the formula
                  engine, filters and sorts of views, dates in plain words, translations (en, fr).
apps/server       The API (Fastify), the database (SQLite through Drizzle), collaborative editing (Hocuspocus),
                  background work, the plugins that ship with the app.
apps/web          The interface (React, Vite, Tailwind, TipTap), built to static files that the server serves.
```

One process and one data folder: no separate database server, queue or cache. In production the server serves the
built web app, the API under `/api`, the collaborative editing websocket and the MCP endpoint.

## A request, from the browser to the database

1. `apps/server/src/app.ts` builds the Fastify app: security headers, rate limits, then who is asking. That is
   either a session cookie (`auth/sessions.ts`), a personal API token or an agent's OAuth token (`api-tokens.ts`).
2. With a token, the request first passes a whitelist of routes (`ALLOWED` in `api-tokens.ts`): a route that isn't
   listed is refused, so a new route is closed to tokens until someone opens it. The token's spaces are then kept
   for the whole request, and the permission checks below take them into account by themselves. What a token sets up to
   run later (a routine, a recurring template) is stored with these spaces and runs within them (`withinSpaces`), as its
   owner and without the rest of the token's scope; `token-spaces.test.ts` covers it.
3. The route (`routes/*.ts`) reads its input with a zod schema from `packages/shared` (`parseBody`), asks for the
   role it needs (`requirePageRole`, `requireWorkspaceRole`) and calls the module that does the work
   (`pages.ts`, `databases.ts`, `buttons.ts`…).
4. Errors are `HttpError`s with a code and a translated message (`http.ts`); "not allowed to see" is answered as
   404, like "doesn't exist", so that ids can't be probed.

Routes are thin on purpose: the same modules are called by the REST API, the MCP server (`mcp.ts`), buttons, routines
and plugins. Beside `mcp.ts`, `mcp-formats.ts` says what its larger settings look like, `mcp-parts.ts` gives long answers
in parts, `mcp-groups.ts` names the tools of each group, `mcp-outputs.ts` says what answers look like for programs,
`mcp-resources.ts` and `mcp-prompts.ts` offer pages to pick and commands, and `mcp-ask.ts` asks the person before what
can't be undone.

## Who can see what

`apps/server/src/permissions.ts` is the single place that decides. The role someone has on a page is the best of
their role in the page's space and of any share on the page or one of its ancestors (shares are inherited),
given to them or to one of their groups. The way up from a page ends at the border of its space, and so does the way
down (`childOf` and `rowOf` in `pages.ts`): a page of another space that names it as its parent is not below it, and not
a row of it, for copies, exports, lists and counts alike. When a page is moved to another space, such pages go to the
top of their own (`letGoOfOtherSpaces`); only rows and synced blocks of the space it goes to stay, as its own again.
Pages in the trash are invisible. Every route that touches a page goes through it, and so do the websocket, public
links, search results and exports. The tests in `apps/server/test/permissions.test.ts` and `security.test.ts` cover it.

A page that can't be opened answers 404, whatever the reason. The three routes with which the app shows what a page leads to
(`GET /api/pages/:id`, `/api/databases/:id` and `/api/synced-blocks/:id`) say more in that answer to those who may know
(`noSuchPage`): `in_trash`, with the title and what to restore, to whoever could read the page but for the trash, and
`page_deleted` to members of the space that a page deleted for good was in. API tokens, the assistant and everybody else get
`not_found`. No text is changed when a page goes to the trash or comes back: links are only drawn otherwise in the
meantime (`editor/trashedLines.ts`, `components/InTrash.tsx`), and `dead-lines.ts` leaves lines out of public pages and
exports. The event `trash` tells open tabs which pages went or came, all of them at once, and each tab reads again what shows
one of these or a page below it. Somebody whom only some pages of a space are shared with hears of these alone, as with the
event `page`, and is never given the id of a page above theirs that isn't shared with them. Only a page deleted for good takes its line out of the page it was in. The app restores and
deletes for good with `POST /api/trash/restore` and `/api/trash/delete` (`{ "ids": [ … ] }`, up to 500), which check each entry
by itself and answer `{ "done", "failed": [{ "id", "reason" }] }`; tokens can't use them. `trash.test.ts` covers it.

Three things sit beside it:

- **Public links and public forms** (`routes/public.ts`, `routes/buttons.ts`) serve people without an account, and
  only what the link names. Their password and end date are checked in `public-access.ts`, on every request: the
  password is exchanged for a cookie limited to the link's addresses and signed with the link's token and password
  hash, so a new password invalidates it. A button's form runs with the rights of whoever published it, so it runs a copy
  of the button that this person approved (`public_forms.approved`, migration 0084), never what the page holds now.
  `decideOlderForms` decides about the links from before, once, when the server starts.
- **Tokens** narrow a user's rights to some spaces, read-only or not. They never widen them.
- **The people directory** (`users.ts`) only lists those who share a space or a page with you; administrators see
  everyone.
- **Groups** (`groups.ts`) are sets of people, made by administrators or through SCIM. A space or a page shared with
  a group (`workspace_group_members`, `page_group_permissions`) counts for everyone in it: the views
  `effective_workspace_members` and `effective_page_permissions` join them with the direct memberships and shares, and
  `permissions.ts` and the lists of spaces, shared pages and people read those views, taking the best role. A group
  is never owner of a space and never holds a guest. `groups.test.ts` covers it.
- **Guests** (`guests.ts`) are accounts with the role `guest`, invited on a page: no personal space, never in a
  space, so `permissions.ts` gives them only the pages shared with them. What they may not do besides (tokens,
  looking people up, sharing, home page and inbox…) is one list of routes, refused in a hook of `app.ts` for every
  request; `guests.test.ts` covers it. The same hook refuses them plugins' own routes, unless the plugin's manifest
  says `"guests": true` or the route is public (`PluginManager.guestRefusal`), and `PluginManager.handle` checks again
  when it runs the route, as the plugin may have been turned on or restarted meanwhile; `plugin-guests.test.ts`
  covers it. The routes where only that list would stand between a guest and something they must not get (making a
  space, listing groups, looking people up, importing files, image and cover imports, deleting a file for good) refuse
  a guest themselves as well; `request-target.test.ts` covers it.
  Their directory is limited to the people of those pages.
- **The activity log** (`audit.ts`, table `audit_events`) is written by the routes concerned, after the change, with
  one call to `audit()`: who (name and address copied, so that a line outlives the account), the action (the list is
  `AUDIT_CATEGORIES` in `packages/shared/src/audit.ts`), the target and small facts, never page content nor secret
  values. It is only added to, emptied by age (`purgeOldAuditEvents`, every hour), and read by administrators in
  `routes/audit.ts`; `audit.test.ts` covers it.

A sign-in (`auth/sessions.ts`) lasts 30 days. `GET /api/auth/me` prolongs it to 30 days from now, with its cookie, when
less than three weeks are left, up to a year from when it was made (`prolongSession`). It does so only for a request that
the session cookie signed in (`req.sessionToken`) and that says a person has just opened the app: the web app sends
`x-whispmind-opened` with that question of a page that is loaded in sight, until the server itself has answered it once
(`lib/session.tsx`), and once more when somebody comes back to its window and the last time is more than a day ago
(`useComingBack`), but not when it asks again by itself. A sign-in made with a length of its own (`createSession` with
`ttlMs`, as single sign-on does) is never prolonged, and the one that a new password puts in its place ends when it would
have: the tokens of the others begin with `l.`, and only the hash of the whole token is stored.
`session-length.test.ts` covers it.

People see and end their own sign-ins in **My account** (`routes/sign-ins.ts`, `/api/auth/sessions`), with the session
cookie only (`req.sessionToken`). What such a list calls a sign-in is derived from the stored hash and leads back to
neither the hash nor the token. `device` holds names from the lists in `auth/devices.ts`, never what the browser sent. A
registration for Web Push belongs to the sign-in it was made with (`push_subscriptions.session_hash`). Whatever ends a
sign-in goes through `auth/sessions.ts`, which removes its registrations too. One that runs out only loses the link
(`ON DELETE SET NULL`). Each time the app is opened, `lib/pushHere.ts` tells the server that this browser's registration
belongs to the sign-in it has now. `sign-ins.test.ts` covers it.

Two connections stay open, and are let in once, when they open: the websocket of a page (`/collab`) and the stream of
changes (`GET /api/events`). Both are opened with the session cookie only, never with a token, and each remembers the
person and the session that opened it. A page's role is read when the page is opened on the socket, so the server closes
sockets when access may have ended, and they are checked again when they come back: one person's when a share, a group,
a membership or their account changes (`collab.closeUsers`), everybody's when the routes of pages and spaces make pages
go (trash, deletion, a space deleted or emptied, a page moved to another space), those that have a page open when it is
locked or unlocked (`collab.closePage`), and those that have a page open that went to the trash with rows deleted
together or an undone import (`collab.closeTree`). A deletion that breaks off half-way does so too for the pages that
are gone: its route sets `req.pagesGone` as soon as there are any. A sign-in that ends (sign-out, a new password, an account disabled, guests
turned off, a session that ran out) ends its editors and its event streams (`live-sessions.ts`, which also looks every
minute for sessions that no longer sign anyone in). From the moment a socket is being closed, nothing it sends is passed
on. A new route that takes access or a sign-in away has to do the same; `live-endings.test.ts` covers it.

An editor belongs to the person it was opened for, the cookie to whoever uses the browser now. The editor therefore
names that person when it opens a page (their id, in the place Hocuspocus has for a token; it is no secret and gives no
right), and the server opens nothing on it under somebody else's sign-in. The word `session`, which tabs opened before
the update send, is still accepted.

An editor can only hold blocks that it knows. By itself the library deletes any other from the shared page, for everybody.
Two things keep it from that. In the browser, `editor/contentGuard.ts` has the library keep what doesn't fit and stop
writing, and makes the editor anew with a stand-in for each unknown kind (`editor/foreignBlocks.ts`), which holds the
block with all its settings. That also covers the blocks of a plugin that isn't there. What fits no page although it is known,
as a list that two people emptied at once, is taken out as before, but only by somebody who may edit. On the server, an
app says which kinds it knows as it opens the socket (`contentVersion`, `packages/shared/src/content.ts`), and gets no
page that needs more: `collab.ts` refuses the page with the reason `app_outdated`, and closes the sockets of older apps as
such a block comes into an open page, before it is sent. A page without one opens in any tab. **Whoever adds a kind of
block raises that number and names the kind there.** This device's copies of pages have the number in their name, as all tabs
of a browser share them, also those from before an update. What an older copy holds is taken over each time the page is
opened. It is deleted only once nothing new has come into it for a month: a tab from before the update may still be writing
into it.

In the browser, `lib/liveDocument.ts` follows the connection of every page and synced block. When the server ended it
(code 4000 or 4401, or the document refused or closed alone), nothing more is sent until the app has asked who is signed
in and what the page is to them now. It then goes on, with what was typed meanwhile, makes the editor read-only, shows
that there is no such page, goes to the sign-in, or loads the app anew when somebody else has signed in. It asks at
once, or a second later when the connection was ended a moment before: many pages going to the trash one after another
cost one round a second, not one each. Without an answer it asks again after 1, 2 and 5 seconds, then every 10, and a
page opened for reading only says meanwhile that it is connecting. A page that the server opens for writing while the app
shows it locked or only readable is read again too. The asking (`GET /api/pages/:id?visit=false`) doesn't count as a
visit, nor does reading a page again because somebody else has renamed or locked it. A connection lost in any other way is opened again by itself, and the page says that changes are kept on this
device only while they are really written there.

The same asking serves when the app reads an open page again by itself and the server can't tell anything about it, with
a 503 for example: the page stays as it is until there is an answer. Only a 403 or a 404 shows that there is no such
page. Where no editor is open, for a database or for a page, a row at the side or a synced block that couldn't be loaded
at all, `useAskAgain` in the same file asks with the same waits, by the ordinary request for it. A page may hold many
synced blocks: what several of these ask at the same moment is asked once. When the sign-in is over, the app reads all
it holds anew, and does that once too, however many documents find out at the same moment. In the place of what couldn't
be loaded stands what the server said, or that it can't be reached; a proxy's page in the place of an answer counts as
that, too. The message of any other error, as when an answer can't be read, isn't written for people and is left out
(`failureText`).

A read-only page can still show words the server refused, typed in the moment the right to edit ended. The page then
says that they are not saved, also after a reload (a mark beside this device's copy of the page remembers them). It says
so only of what the person changed. A read-only editor doesn't change the document by itself
(`editor/readOnlyDocument.ts`), such as with the empty line it would add after a last heading.
`live-person-lock.test.ts`, `pageConnection.test.tsx` and `readOnlyDocument.test.ts` cover all this.

## Page content and collaborative editing

A page's content is a Yjs document, stored as a blob in the `pages` table (`content_state`). `collab.ts` runs
Hocuspocus on a websocket: each editor sends its changes, they are merged without conflict and saved. On every
save the server also keeps the content as ProseMirror JSON (for exports, public pages, the API's Markdown) and as
plain text (for search, SQLite FTS5). Those two are derived: only the Yjs document is the truth.

SQLite triggers on `pages` keep the search index (`pages_fts`). It finds pages by words only, so `pages_fts_rows` holds where
each page stands in it: with it a page is taken out without the whole index being read.

The index knows nothing of rights or of the trash. Whoever looks something up in it for somebody goes through
`search-matches.ts` (the search, the rows and pages the assistant finds, the search box of a mini-site): the matches come
best first, and are gone through until enough of them may be shown. There is no number of matches after which this ends. It
would keep people from finding their own pages behind those they may not see, and so tell of these. To keep it quick where
a word is in most pages, matches in other spaces, and the rows of a database that can't be opened, are passed over without
the pages being read. `search-hidden.test.ts` covers it.

A save has four parts: the text, then the reminders of its dates, what the app does after a save (mentions), and a
version for the history. Once the text is stored, one that fails keeps none of the others from being done. What failed,
on a full disk for example, is tried again after 5, 15 and 60 seconds, then every minute, when the last editor closes,
and once more when the server stops. For that, `storeHooks.onStored` must throw by itself, not in something it only
starts: the mentions of a page are written before it returns, all or none, and people are notified after that. A text
that is stored is not written again until somebody types, so that "last edited" stays true. A page nobody has open any
more stays in the server's memory until this has worked, for ten minutes at most. A missing version alone doesn't keep
it there: it is made when the page is opened again. A change through the API to a page nobody has open isn't kept in
memory: mentions that couldn't be written then are written at its next save.

Each try that failed is one line in the log, with the page's id, the parts and what the errors say, never with what the
page holds. Only the first of them has the stack, not the tries that follow, whichever part fails there. It comes again
when a page fails anew after it was saved whole or let go of, and with each change through the API to a page nobody has
open. A version that can't be made as a page is opened or closed brings it only once until one is made; another part
that fails in that page for the first time still brings its own. A page let go of after the ten minutes, or still not
saved when the server stops, is named once more. The hook for Hocuspocus never throws, as Hocuspocus would log each
failure twice, without the page. `saved-text.test.ts` covers this.

Anything on the server that writes into a page (the API's Markdown, the MCP server, buttons, the import through an API)
goes through `writeContent` in `collab.ts`, so that people with the page open see the change arrive like anyone
else's. `markdown.ts` and `markdown-in.ts` turn content into Markdown and back, `markdown-keep.ts` keeps what Markdown
can't say in a page that is rewritten from it, and `history.ts` keeps versions.

A mention names its author in the content, and a date whom it reminds, but the browser or the desktop app wrote that.
`writers.ts` therefore notes who changed the document, by the connection the change came on, when a mention or a date
comes into it; mentions and reminders go by that. The notes are kept while the page is open. `editContent` and
`writeContent` ask for the person a change is made for, and `null` stands only for content whose names can be believed.
`writers.test.ts` covers this.

## Databases

A database is a page of kind `database`; its rows are pages too (which is why a row opens as a page, can be shared,
commented and searched). Columns, cell values, views and relations are in their own tables (`db/schema.ts`), handled by
`databases.ts`. Formulas, rollups, filters, sorts, groups and calculations are computed by `packages/shared`
(`formula.ts`, `views.ts`, `calculations.ts`), the same code on the server (API queries, exports, routines) and in the
browser (instant display, offline).

The schema changes through Drizzle migrations (`apps/server/migrations/`), generated with
`pnpm --filter @whispmind/server db:generate` and applied at startup.

## Work that runs by itself

No separate queue service: timers in the server process, each reading what is due from the database, so that a restart
loses nothing.

| What | Where |
| --- | --- |
| Routines (at set times, before a date, on a change to a row, by hand) | `automations.ts`, steps shared with buttons in `buttons.ts`, see [Routines](#routines) |
| AI runs (started by the AI step of routines, and by a plugin for a conversation) | `ai-runs.ts`, see [AI runs](#ai-runs) |
| Recurring templates | `recurrences.ts` |
| Reminders, notifications, e-mails | `reminders.ts`, `notifications.ts`, `routine-notices.ts`, `mentions.ts`, `mail.ts` |
| Text of attached files (PDF, OCR) for search | `extract.ts` |
| Automatic backups | `backups.ts` |
| Old lines of the activity log, expired sessions | `audit.ts`, `auth/sessions.ts` (hourly, from `index.ts`) |
| Editors and event streams of sessions that ended | `live-sessions.ts` (every minute) |
| Plugins' scheduled tasks | `plugins.ts` |

A button's steps run as the person who clicks it (for a public form, as the author of its link); a routine's or a
recurring template's as the person who last saved it. Always with their rights at the time of the run. What such a run
copies may have been written by others: `templateOutsiders` (`templates.ts`) says who may edit a template and not the
place its copies go to, and `inlineSyncedBlocks` (`synced-blocks.ts`) asks the same of a synced block that is published.
There `publishing` alone decides, also for the number of blocks left out that **Share** shows (`leftOutOfLink`).
`syncedBlocksForCopy` asks it when a page is copied: in the copy nobody can tell any more who may have put the block
there. A block copied along with the page keeps its own text and loses only what it shows of others. All build on
`editorsOf` in `permissions.ts`.

### Routines

The interface says *routine*; the code, the tables, the routes and the API say *automation*, the older name. The guide
to what they do is [ROUTINES.md](ROUTINES.md).

- **Tables.** `automations` holds the trigger, the steps, the conditions, who may change it and whether it asks first
  (`access`), and how many runs it started in the current day and hour (`run_counts`). `database_id` is null for a
  routine that belongs to a person alone; `created_by` is its owner. `automation_runs` is the run log. Its `outcome`
  keeps what a run did in counts and codes, never a name or a value, and `held` the result of an AI step while it waits
  for the owner's OK. `automation_notices` holds the notices that are about no page: those of the engine to the owner,
  and those of a routine without a database. Migrations 0080 and 0081 brought these; 0081 rebuilds `automations`, and
  puts the two tables that refer to it aside meanwhile.
- **The engine.** `automations.ts` hears of changes to rows from the routes that make them (`rowChanged`,
  `rowsRemoved`), and looks at dates and schedules every minute. Whoever writes rows straight into the database, such as
  an import or the desktop sync, sets nothing off. Each run is logged as `queued` at once and runs in one of two lanes:
  one for the routines that call out (a webhook, the forecast, an AI step), one for all others. What a step changes
  carries a header that says it is a routine's (`AUTOMATION_HEADER`), which sets no other routine off. Steps run in
  `buttons.ts`, as the owner and outside the scope of a token whose request set the run off.
- **Rights and lists.** `routine-list.ts` decides what somebody may do with a routine (`rightsOf`), writes the reduced
  view for those who may not change it from a list of allowed fields (`reducedView`), and builds the lists. Every route
  asks it. `mayTakeAlong` in `templates.ts` says which routines a copy or a template file may hold.
- **Results that wait.** `routine-holds.ts` says why a result has to wait (`whyHeld`), keeps it on the line of its run,
  shows it to the owner (`listHolds`) and gives it out once to be applied (`takeHold`). The engine then runs the steps
  that are left (`applyHold`).
- **Notices.** `notifications.ts` holds the notices about a page, `routine-notices.ts` those about none. Both count
  towards the 30 notices a person gets in an hour. `buttons.ts` decides whom a notify step may tell, and keeps a model's
  text from everyone but the owner.
- **What both sides must read alike** is in `packages/shared/src/routines.ts`: the limits, whether steps are a message,
  a task in words or fixed steps (`routineFormOf`), and what the steps say about how far a run reads and whom its result
  reaches (`mustCheck`, `askRequired`, `resultStaysWithOwner`, `startsOff`).

### AI runs

An AI run is a model's work on a request in several steps, on the server. `ai-runs.ts` is the engine: `app.aiRuns`
reaches it, and so does `aiRunsOf(db)` for code without `app`, such as the plugin manager. The assistant plugin
registers its AI service with the engine through `whispmind.ai.provide`, and a plugin can start runs for a person's
conversations with `whispmind.ai.runs` (`plugins.ts`). The AI step of a routine starts runs too. The routes of
`routes/ai.ts` start none: they preview, read, stop and delete them.

The assistant's chat started runs up to version 6.3.5, for an answer worked out in steps. It starts none since: an
answer is worked out within the request of the chat, where the model itself says what it needs looked up (see **Answers
of the chat** below). The recipe `answer` and the plugin's route that starts it stay, for the answers of earlier
conversations, which are still shown with their steps, and for a tab that was opened before an update.

- **Runs and steps.** A run is a recipe's list of steps (`ai-recipes.ts`; the types are in `ai-types.ts`), stored in
  `ai_runs`, `ai_run_steps` and `ai_run_proposals`. It keeps a copy of what it started with: the request, the effort,
  the language and the limits. Steps run one after the other, and each is written in one transaction with the run's
  place in the list, so that a restart goes on with the next step. A step must not change the workspace, because it may
  run again. `duration_ms` adds up all the tries of a step; the sum over the steps is the time that counts against the
  run's time limit, waits excluded.
- **Model calls.** They go through the `AiProvider` registered with `provide()`. Before each step and each call, the
  engine checks that the run may go on: not cancelled or deleted, runs (or AI in routines) still on, its owner still
  allowed to have runs. Each call counts against the run's limit; a refusal of the service gives it back. Once the
  service refuses a call, the step's other calls are not sent any more. Calls still open when a step ends are stopped
  and waited for, 3 seconds at most.
- **The service.** The plugin manager hands a plugin's service to the engine once the plugin has started, and takes it
  back before anything else when the plugin stops. A change of its settings restarts the plugin: the calls under way are
  stopped, and their runs wait up to ten minutes and go on with the new service. On a normal stop of the server the
  plugins stop first, so runs under way wait for the service and go on at the next start.
- **Web.** Whether a step may use the web is worked out again when it starts (`ctx.run.input.web`), and the step itself
  has to check it.
- **Recipes.** `ai-recipes.ts` holds the two recipes. `answer`, for a question of a conversation: plan, passages of the pages,
  rows of databases, passages of the help and of the web, notes on each sub-question (thorough only), draft, review,
  corrections, suggested changes, check. `task`, for a routine's instructions: web searches to make, pages, rows of
  databases and web pages, the chosen pages and databases (`read_sources`), draft (a text, values or rows), review and
  corrections (checked only), check. The server decides every step and models get no tools. The plan and the web
  searches are made from the person's or the author's own words, before anything is read.
- **Rows of databases.** `ai-databases.ts` lists the databases a person may read and gives the rows of one as text, for
  runs and, through `whispmind.content`, for the assistant's chat. Rights are read at that moment. Counts and sums come
  from one pass over the few cells they need, kept in memory until a row changes; at most 200 rows are read in full and
  60 shown. In `answer`, the model chooses among at most 40 databases by number, with conditions from a closed list
  (`ROW_STATUS`, `ROW_DATE`, `person: "me"`). The server drops anything else in its answer, so that a title written by
  someone else can at most have another readable database read. No call is made for it when calls run short, when the
  pages aren't searched, or when a page has three databases or fewer; `task` never makes one. A run about one page reads
  only the databases under it or shown on it: for a row, its own cells (`readRowCells`) and not its database, which holds
  the other rows. Databases in a template are left out, unless the page is in it. Moments stored with an offset are given
  in the server's time zone, in which "today" is worked out.
- **What a step keeps.** `output` holds titles, addresses and counts, shown in the timeline through the recipe's
  `shown()`. The texts read or written are the step's `detail`, which later steps can use and which is cleared after
  `aiRunKeepDays`. What a routine gave its run to read (`request.data` and `request.rowUrl` in the run's `input`) is
  cleared at the same time.
- **Long pages.** A question about the page being read gets the whole page when a call has room for it. When it doesn't,
  the call gets the beginning of the page and the best passages found in it, up to half of its room, and the result
  holds the notice `page_in_part`. A page that may be too long is searched for every question of the plan.
- **JSON answers.** Models are asked for JSON in words, without a feature of their service (`ai-json.ts`). An object
  among a model's thoughts is never taken for its answer, also when the service left out the tag before or after them.
  An answer that can't be read is asked for once more if a call can be spared. Without a plan, the request is worked on
  as one question; without a review, the draft is kept. The result then holds a notice (`AI_RUN_NOTICES`). A run whose
  model gives nothing to use fails with `bad_answer`, or with `no_room` when its answer was cut before the first word:
  a model's thinking counts in the length that administrators allow.
- **Suggested changes.** `ai-changes.ts` lists what the person may change under short names (P1, D2). Databases come in
  this order: the one being read, those the request names, those found, then the last changed. A list too long for the
  service says less of each entry before any is left out. The model answers with these names, never with an id, and the
  server turns its answer into the arguments of one of five tools. The person's rights are read when the list is made
  and again in the last step.
- **Statuses.** `queued`, `running`, `waiting` (to try a step again, or for the AI service; `not_before` holds the
  time), `delivering` (the result is handed over, once), then `done`, `failed`, `cancelled` or `expired`, with a code
  of `AI_RUN_ERRORS` for the last three.
- **Restarts.** A normal stop puts the runs under way back in the queue. After a crash, a run found `running` counts an
  attempt and goes back to the queue, or fails at the third; one found `delivering` fails, as its result may already
  have been handed over.
- **The worker.** It doesn't poll. It looks for work when a run starts or ends, when the AI service is registered, when
  the server settings are saved (`watchInstanceSettings`), and on one timer, set only while a run waits or a finished
  run still holds what it read. Runs from the chat go before those of routines, the oldest first.
- **Progress.** The phase and the last 4,000 characters being written are kept in memory only. The owner's tabs get an
  `ai_run` live event with the run's id, at most once a second for each run, and read the run again.
- **Routes, log and notices.** `routes/ai.ts` holds the routes of a person's own runs (`/api/ai`) and those of
  administrators (`/api/admin/ai`), which give no text of a run. While AI runs are off they answer 404 `ai_runs_off`
  (`aiRunsOff()` in `ai-runs.ts`), except for listing, reading and deleting one's own runs. `ai-run-log.ts` listens to
  the engine (`app.aiRuns.on`) and writes the lines of the activity log and the push that tells an owner without an open
  tab that a run from the chat is over. A run deleted before it was over is reported to the listeners as cancelled.
- **Applying a suggested change.** `ai-proposals.ts` works out what a suggestion would do now (for the preview and for
  applying it) and makes it; `routes/ai-proposals.ts` holds the routes. The tools are those of `mcp.ts`: `collectTools`
  gives some of them without the MCP protocol, with a caller that says for whom requests are made. The engine gets
  `proposalCheck` only, whose tools can't make a request. A request made for a suggestion carries the internal agent
  header (`internal.ts`), read only along with the per-process secret; `currentAgent()` gives the name the logs use.
- **Answers of the chat.** `ai-quick.ts` answers a question of the chat in one request of the plugin, which streams it
  (`whispmind.ai.quick`; the name is from the time when this was the quick one of three kinds of answer). It gathers
  what a question is likely to need (the time, the open page, the rows near today, the places that can be changed),
  writes the first message with it, and reads each reply of the model as it comes. A reply is text, and may end with a
  mark that is drawn for the answer and one JSON object after it: lookups, changes, a question back, or an undo. This
  is plain text for every AI service, not a service's own tool calling, so small local models can do it too.
  - *The loop.* `next()` does what a reply asks for, adds the reply and one message with the results to the exchange,
    and the plugin calls the model again; `finish()` ends the answer. The exchange only grows: the system text, the tag
    of the fence, the mark and the first message stay as they are for the whole answer, so that a service which keeps
    the start of an exchange ready does so for all of it. A reply is given back in a form that the server writes (its
    shown text, the mark, the object as read), never with the model's thoughts.
  - *Lookups.* `ai-look.ts` holds them: `find` (passages and rows by words), `read` (a page or row in full), `table`
    (counts and rows of a database), `days` (the rows of some days), `help` (the app's help), `web` (a search, with the
    best pages read and what it said of the others) and `page` (one more web page). Up to four of one reply run at the
    same time. Which page, row or database is meant is never taken from the model as an id: it names a ref or a number
    that the server gave, or a title. Rights, the trash and templates are checked at the moment of each lookup. What
    comes back stands between the tags of the fence, and the lines that the app writes around it hold no title and no
    text of anybody.
  - *One answer, one list.* Sources are numbered once for the whole answer, and so are the refs of what can be changed
    (`answerState` in `ai-look.ts`): a number or a ref never changes its meaning between two calls.
  - *Changes.* The changes of an answer are taken once, in the reply that writes them, and before the lookups of that
    reply run: what was read up to then decides whether they are made at once or wait (`ai-waits.ts`, `ai-words.ts`),
    and the model is told what became of each. They are made or kept with the functions of `ai-proposals.ts`. An answer
    with changes is a row of `ai_runs` that is done from the start (recipe `quick`): lists, limits and the worker leave
    it out. `ai-outside.ts` says which pages and databases hold texts from outside (table `outside_pages`); the first
    message holds such a text only where the question is about it, and an earlier answer that rests on one only where the
    question goes on from it (`ai-back-words.ts`).
  - *What a text adds, and what a reply claims.* `ai-additions.ts` fits a text for a page to the list that the page ends
    in, and leaves out the lines that stand there. `ai-reply-words.ts` knows how each language of the app says that
    something is done, for the server to compare that with the changes there are. `ai-help-names.ts` writes the name in
    the person's language behind each name of a button or a setting in the help. "Apply", said or typed, goes to no
    model: `applyWords` (`packages/shared/src/voice-words.ts`) knows it, and `pressReasons` in `ai-proposals.ts` says
    for which changes it is enough.
  - *The web.* A search and its pages go through `ai-web.ts`, like those of a run. A model never hands over an address:
    it names a page by a handle that the server made for this answer, `w…` for a result of one of its searches and
    `u…` for an address that the person typed into the question. The server's switches (`aiRuns`, `aiWeb`), the search
    service and the lists of websites are read again before every search, and guests get none. Once anything from the
    web was read, the stored answer is marked, no change that is written after it is made without a press, and later
    answers of the conversation that are given it treat their changes so.
  - *Asking first.* Only the person allows the web: `ai-quick.ts` is told so by the plugin (`web.allowed`), which takes
    it from a press, from their own short yes (`consentWords`), from a question that names the web or holds the address
    (`namesTheWeb`), or from their kept choice, which holds for the search service it was given for. A question that
    says not to use the web (`refusesTheWeb`; all three in `packages/shared/src/web-consent.ts`) is a no, whatever was
    allowed, and a yes that is taken back ends the lookups on the web of an answer under way. Without a yes or a no, an
    answer that wants the web stops and asks; the question can be answered for 12 hours, and what the person says beyond
    a yes goes along (`said`). Nothing of the model's work is kept for the wait: going on is answering the same question
    again with the web allowed, under the id of the question that waited (`answerOf`), so that a change made before the
    wait is found again and made once, and rights, time and rows are read afresh. A route of a plugin learns by
    `session` (`plugins.ts`) whether the person themselves sent a request, which keeping their "always" asks for.
  - *The end.* The text is checked as a whole before it is kept, also for an answer that was stopped: links only to the
    pages and addresses that the answer gathered or that are the person's own, no image, no reference to a source there
    isn't, no ref or handle. Code, and numbers in brackets that are no references, stay. One question is bounded in
    calls, lookups, searches, pages, characters and time (`AI_LOOK_LIMITS` in `packages/shared/src/ai.ts`), and a person
    in searches an hour and in requests of the day.
- **About me.** `about-me.ts` keeps what a person wrote about themselves (table `about_me`, one row a person, gone with
  the account) and words how a model is told of it. It is read when a request is made up, never copied into `ai_runs`,
  and given to the plugin whose service answers alone (`ai.about`). Migration 0087 brought both tables; neither goes to
  the desktop app, and both are in backups.
- **Undoing.** `ai-undo.ts` keeps in the column `undo` of `ai_run_proposals` what an applied change did, and takes it back
  through the routes of the app. Three routes serve it alone and answer only the server's own requests: `POST
  /api/pages/:id/blocks/take-back`, and `…/take-back/trash` and `…/take-back/restore`, by which an editor of the page or database
  above takes back what the change did, without the full access that the trash asks for elsewhere. The hourly tidying
  (`clean-ups.ts`) clears what is older than 30 days.
- **The AI step of routines.** `ai-step.ts` checks a routine's AI step when it is saved or turned on, builds the request
  of its run (recipe `task`) and turns the result into variables; `ai-rows.ts` adds the rows, `ai-doubles.ts` tells which
  of them are there already, `ai-amounts.ts` reads prices, and `ai-rate.ts` says which entries are rated and whose number a
  cell holds (table `rated_cells`: what a routine wrote last, by row and column). The engine of routines
  (`automations.ts`) starts the run with the id of its own run log line as `origin_key`, sets that line to `waiting`,
  and gets the result through `follow(aiRuns)`, called in `app.ts` before the plugins start. The line leaves `waiting`
  before the remaining steps run, so they run at most once. Results that come before the server is ready wait for it.
- **What a routine may read.** The request holds the chosen pages and databases as ids only (`scope`). `ai-scope.ts`
  works out what they come to when the run reads, with the owner's rights then: `scopeSet` lists the pages under a
  chosen one, up to 20, and `inScope` says whether something they lead to is part of the choice. `read_sources` reads
  them after everything else, so that nothing of them can reach a web search, and shares the room of the draft among all
  there is. The rows of a chosen view are the exception: the engine reads them as the owner and sends them along as
  text.

The settings and limits are listed in [AI_ASSISTANT.md](AI_ASSISTANT.md#settings-and-limits-of-ai-runs).

## Requests the server makes

Webhooks, link previews, covers copied from a link and image imports fetch addresses that people type. They all go
through `net.ts` (`outboundRequest`), which refuses the server itself, its local network and cloud metadata addresses,
checks the address at the moment the connection is made (so a name can't change its answer in between) and every
redirection; a caller can add its own rule for each address (`acceptUrl`). The administrator can turn webhooks off, or
allow them to the local network (Administration › Security); the switch is read in the webhook step itself
(`buttons.ts`), the one path buttons, routines and public forms share. `webhook-address.ts` writes a webhook's address:
a value that somebody without an account (in a public form, or in a calendar that a plugin brings in) or an AI chose is
one escaped part of it.
Image imports (`image-import.ts`, also behind row
covers set from an address in bulk) are off until an administrator turns them on there, optionally for a list of hosts;
they also keep to ports 80 and 443, and share 4 download slots across the server. The document of an app that identifies
itself by an address (`app-documents.ts`) is loaded for the person who is asked to allow the app, and for nobody else:
the endpoint for tokens, which anyone can reach, only looks at what was kept when the person allowed it. Pages read for
the AI (`ai-web.ts`, used by the `read_web` step of a run and by the web lookups of the chat) go through the same
function with stricter rules.
Four kinds of address are read, and never one a model wrote: those a search service returned, the one in the url
column a routine's owner chose, the pages that a routine's author named for it to read at every run, and an address that
a person typed into their question in the chat. A routine's own list of domains holds for all that the routine reads.
They must be on ports 80 or 443, with no user name or password. At most 3 redirections are followed, and
each is checked again against the local network and the allowed and refused domains (a refused domain always wins; an IP
address in these lists matches however it is typed). A page is read for at most 300 KB and 10 seconds, HTML and plain
text only, and comes back as at most 8,000 characters of the text a visitor sees, without scripts, styles, hidden
elements, images, link addresses or invisible characters. Of the attributes, two are read, and only as a strict date: the
`datetime` of a `<time>` whose words leave out the year, and the `startDate` and `endDate` of an event in a `<meta>`. Of a
page that marks its main part, that part is read, unless it has fewer than 200 characters and the whole page at least five
times as many. Turning a page into text runs on the server's main thread, so
it is kept to time in proportion to the page's size whatever its markup: elements left open keep their content as in a
browser, and comments never closed are read as text without being searched again. That text is still untrusted and is
fenced before a model reads it. The whole server reads 4 pages at a time, of which the chat takes at most 3, so that a
routine always has a turn. Only tests may let a stand-in server on the
local network through, for covers, image imports, the weather and pages read for the AI (`testPrivateOrigins` in
`buildApp`, which `index.ts` never sets). Plugins get the same function as `whispmind.net.request`. Requests to services
the administrator set up (SMTP, WebDAV backups, the single sign-on provider) aren't restricted.

## Plugins

A plugin is a folder with a manifest, an optional `server.js` (routes, scheduled tasks, formula functions, storage)
and an optional `web.js` (editor blocks, column types). `plugins.ts` loads them and hands them the `whispmind`
object: the same permission checks and modules as the app, nothing more privileged in intent, but a plugin is code
that runs in the server, so it is installed on trust. See [PLUGINS.md](PLUGINS.md).

## The web app

- `pages/` are the screens, `components/` what they share, `editor/` the TipTap editor and its blocks, `database/` the
  views and cells, `buttons/`, `comments/`, `plugins/`, `routines/` their features. In `routines/`, `form.ts`, `when.ts`
  and `summary.ts` hold what the dialog of a routine shows and saves, without React; the rows of the dialog are in
  `routines/sections/`.
- Data comes through TanStack Query (`lib/queries.ts`, `lib/api.ts`); the server pushes "this changed" events
  (`lib/live.ts`) that refresh what is on screen.
- Offline (`lib/offline.ts` and the service worker): pages already opened are kept in the browser, page content
  merges when the connection returns (Yjs), database changes wait in a queue and are replayed in order. A sign-out
  deletes all of that, so it sends first what still waits (`lib/unsentText.ts` the text of pages) and asks about the rest.
- Every text shown is a key of `packages/shared/src/i18n/en.ts`, translated in `fr.ts`.

## Tests

`apps/server/test` holds the tests (Vitest): each file starts a real app on an empty database (`helpers.ts`:
`makeApp`, `setupAdmin`, `inviteUser`) and talks to it over HTTP, as a client would. Formulas, views and dates
have unit tests in the same folder (`formula.test.ts`, `views.test.ts`…). `pnpm test` runs everything; CI runs it on every pull request.

## Where to look

| To change… | Start in |
| --- | --- |
| who may do what | `apps/server/src/permissions.ts` |
| what tokens and agents reach | `apps/server/src/api-tokens.ts` |
| a table or a column of the schema | `apps/server/src/db/schema.ts`, then generate the migration |
| a request's shape | `packages/shared/src/*.ts` (the zod schema), then the route |
| a step of buttons and routines | `packages/shared/src/buttons.ts`, `apps/server/src/buttons.ts`, `apps/web/src/buttons/StepsEditor.tsx` |
| what sets a routine off, and its limits | `packages/shared/src/automations.ts`, `packages/shared/src/routines.ts`, `apps/server/src/automations.ts` |
| who may do what with a routine | `apps/server/src/routine-list.ts` (`rightsOf`), `apps/server/src/routes/automations.ts` |
| how a routine is set up | `apps/web/src/routines/` |
| what an AI run does, step by step | `apps/server/src/ai-recipes.ts`, `apps/server/src/ai-changes.ts` (suggested changes), `apps/server/src/ai-types.ts` |
| an editor block | `apps/web/src/editor/` |
| a database view or cell | `apps/web/src/database/`, `packages/shared/src/views.ts` |
| the instance's options | `packages/shared/src/settings.ts`, `apps/server/src/settings.ts` |
| security headers, proxies, rate limits | `apps/server/src/app.ts`, `apps/server/src/config.ts` |
