# Writing a Whispmind plugin

A plugin adds editor **blocks** (`/` command), **database column types**, **API routes**, **scheduled tasks** and
**formula functions** to Whispmind. The administrator turns it on and off and fills in its settings in **Administration › Plugins**.

> Plugins are installed on trust, as on any personal server: their server code runs with the same rights
> as Whispmind. Only install plugins whose source you know. See [Trust](#trust).

The **Embeds** plugin that ships with Whispmind is a complete example: [`apps/server/plugins/embed`](../apps/server/plugins/embed).

## Installing a plugin

**From the interface** (the simplest, on a server as in the desktop app):

1. Zip the plugin's folder: `manifest.json` at the root of the archive, or in its only folder (as when you zip
   `my_plugin/` itself).
2. In **Administration › Plugins**, click **Install a plugin (.zip)** and pick the archive.
3. Turn it on in the list. Nothing needs a restart: installing, turning on or off, or changing a setting.

Installing an archive whose `id` is already installed **updates** that plugin: its folder is replaced (files the new
version no longer has go), it keeps its settings, and it restarts if it was on. Pages already open load the new
browser code once reloaded. A plugin added this way can be removed with **Uninstall** (in its row): its folder is
deleted, its settings are kept in case it comes back. Its blocks stay in the pages: a frame in their place says that the
plugin isn't installed. Plugins that ship with Whispmind can only be turned off.

What is checked before anything is written to the plugins folder: the archive is unpacked aside, and refused if it
holds a path leaving its folder, a link or a special file, more than 2,000 files or more than 100 MB once unpacked
(the archive itself is limited by `MAX_UPLOAD_MB`); then the manifest must be valid, and its `server` and `client`
files present. Only administrators can install, update or uninstall, and each of these goes in the activity log.
Installing from the interface can be turned off with `PLUGIN_INSTALL=off` (installing then means copying folders).

**By hand:**

1. Copy the plugin's folder to `/data/plugins/<id>/` (Whispmind's data volume; the folder's path is written in
   **Administration › Plugins**).
2. Click **Look for new plugins** in **Administration › Plugins** (or restart Whispmind). It also notices plugins
   whose folder was removed, and restarts those whose `version` changed.
3. Turn it on in the list.

**In the desktop app, "On this computer"**, plugins live in the local server's data folder:
`%APPDATA%\app.whispmind.desktop\local\data\plugins` on Windows, `~/Library/Application Support/app.whispmind.desktop/local/data/plugins`
on macOS, `~/.local/share/app.whispmind.desktop/local/data/plugins` on Linux. The menu **Whispmind › Open plugins folder**
opens it. Connected to a server, the desktop app shows that server's plugins: install them on the server.

## Structure

```
my_plugin/
├── manifest.json   required
├── server.js       server code (ES module), optional
├── client.js       browser code (ES module), optional
└── assets/         files served as they are (libraries, styles, images), optional
```

### manifest.json

```json
{
  "id": "my_plugin",
  "name": "My plugin",
  "version": "1.0.0",
  "summary": "What it does, in a few words.",
  "description": "What the plugin does, and how.",
  "author": "Me",
  "homepage": "https://example.org",
  "server": "server.js",
  "client": "client.js",
  "guests": true,
  "blocks": [
    { "id": "map", "title": "My map", "description": "Text of the / menu", "icon": "🗺️", "keywords": "map plan", "defaultData": {} }
  ],
  "propertyTypes": [
    { "id": "stars", "name": "Rating", "description": "One to five stars", "icon": "⭐" }
  ],
  "settings": [
    { "key": "url", "label": "Server address", "type": "text", "line": "Search words go to the server named here.", "placeholder": "https://search.example.org", "help": "…" },
    { "key": "apiKey", "label": "API key", "type": "password", "tiedTo": ["url"], "help": "Encrypted on the server." },
    { "key": "mode", "label": "Mode", "type": "select", "default": "simple", "options": [{ "value": "simple", "label": "Simple" }] },
    { "key": "rows", "label": "Rows a day", "type": "number", "default": 100, "min": 0, "max": 5000 }
  ]
}
```

- `id`: lowercase letters, digits and `_` (2 to 40 characters). It appears in URLs and in page content.
- `summary` (up to 100 characters, optional): the description in a few words. The list of plugins shows it, and the whole
  `description` waits behind the help sign (ⓘ). Without it, the description is shown as before.
- Setting types: `text`, `password`, `number`, `boolean`, `select`. Passwords are encrypted (with
  `APP_SECRET`) and never sent back to the browser.
- `min` and `max` (numbers only, both optional): the smallest and the largest value allowed. The settings form and the
  server refuse a number outside them, with a message that names them; the `default` must be within them. A value saved
  before the plugin had bounds stays as it is until someone changes it, so read it with care.
- `tiedTo` (passwords only): the other settings the secret goes with, such as the address it is sent to, the service
  or the OAuth client it belongs to. A save that changes one of them deletes the saved secret, unless the same save
  brings a new one: a key is never sent to an address it wasn't typed for. The settings form says so before saving.
  Each key named must be another setting of the plugin, not a password. Name every setting that can decide where the
  secret goes, also those that only do in some cases (an address used when another one is empty, for instance).
- `line` (up to 100 characters, optional; aim for 60): all that the settings form shows under the setting. Its `help` and
  `notice` then wait whole behind the help sign (ⓘ) after the label. Most people look for one setting, often on a phone: say
  in the line only what leaves the server, what it costs, who can see it, what can't be undone, or what has to be typed
  exactly ("Goes to the speech service"). Where the label says it all, leave it empty: `"line": ""`.
- `placeholder` (up to 100 characters, optional): an example, or the default, shown in the empty field.
- `rare` (optional): `true` for a setting that few people need. It waits folded under "More", at the end of its section. It
  opens by itself when it holds a secret that the next save would delete, or a number that can't be saved.
- `help` (up to 500 characters): what the setting does, in sentences that are understood alone. Without a `line` it is shown
  whole, unless the setting has a `notice`.
- `notice` (up to 300 characters, optional): what an administrator must not overlook: what goes to another service, what it
  costs, who can see it, what can't be undone. Without a `line` it always stays in sight. Of a `help` longer than 140 characters, the settings
  form then shows only the first sentence, and the rest behind the help sign (ⓘ) after the label, with its web addresses as
  links. So let the first sentence say what the setting is. Nothing to point out: `"notice": ""`. It came with version 6.6.0:
  an older server ignores it and shows `help` alone.
- `section` (up to 60 characters, optional): a heading the settings form shows above this setting, for it and those after it,
  up to the next one with a `section`. For a plugin with many settings: what is needed first stands first, and what most
  people never change last. It came with version 6.6.0: an older server ignores it.
- `sectionLine` (up to 100 characters, optional): one line under that heading, for what holds for all of the section ("More
  effort is slower and costs more"), so that no setting has to repeat it. `summary`, `line`, `placeholder`, `rare` and `sectionLine` came with
  version 6.8.0. An older server ignores them: with a complete `help` and `notice`, a plugin works on both.
- `guests`: `true` lets guests (people invited from outside on a page) call the plugin's routes. Without it, Whispmind
  refuses them (`403`, `guest_forbidden`) every route that isn't `{ public: true }`. With it, the plugin's own checks
  still decide (`pages.role`, `user.role === "guest"`, a setting…). Either way, guests load the list of plugins, their
  browser code and their `assets/` files, so blocks show on the pages shared with them.
- Blocks declared here stay known to the editor even when the plugin is off: pages keep them and show a
  "plugin turned off" placeholder. So don't rename a block's `id` from one version to the next: the ones with the old
  name would only show a frame that says that the block isn't known.

### Translations

Every text of the manifest (`name`, `summary`, `description`, block `title`, `description` and `keywords`, setting `section`,
`sectionLine`, `label`, `line`, `placeholder`, `help`, `notice` and option `label`) can be a plain string or one string per language:

```json
{ "name": { "en": "My plugin", "fr": "Mon plugin" } }
```

Each user sees the texts in their language, or in English when theirs is missing. Block keywords of every language
are searched in the `/` menu. In code, `whispmind.locale` (browser) and `whispmind.locale()` (server, during a request)
give the user's language (`"en"`, `"fr"`…) to pick the plugin's own texts.

## Server side (`server.js`)

The examples call the object that `activate` receives `whispmind`, in the browser as on the server. The name is the
plugin's own choice: plugins written for Nootion, the project Whispmind started from, call it `nootion` and keep
working unchanged.

```js
export function activate(whispmind) {
  // GET /api/plugins/my_plugin/hello/Ada: for signed-in users only
  whispmind.route("GET", "/hello/:name", ({ params, user, query, body }) => ({ message: `Hello ${params.name}, from ${user.name}` }));

  // Reachable without signing in (public pages): { public: true }
  whispmind.route("GET", "/status", () => ({ ok: true }), { public: true });

  // Error with an HTTP status, in the user's language
  whispmind.route("POST", "/refused", () => {
    throw new whispmind.HttpError(403, "refused", whispmind.locale() === "fr" ? "Pas autorisé." : "Not allowed.");
  });

  // Scheduled task (at least 1 second), stopped when the plugin is turned off
  whispmind.every(15 * 60 * 1000, async () => whispmind.log.info("syncing…"));

  // Formula function, usable in Formula columns: withTax(prop("Price"))
  whispmind.formulaFunction("withTax", { min: 1, max: 1, help: "withTax(amount): amount × 1.2", run: ([x]) => x * 1.2 });

  // Before showing a page to a user, check their access:
  // whispmind.pages.role(user.id, pageId) returns null, "viewer", "commenter", "editor" or "full".

  // Return a function: it is called when the plugin stops.
  return () => {};
}
```

What `activate` receives:

| Field | Purpose |
|---|---|
| `id` | the plugin's id |
| `settings` | setting values (passwords decrypted). The plugin restarts when they change. |
| `dataDir` | the plugin's own folder: `/data/plugin-data/<id>` |
| `log.info / warn / error` | server log |
| `route(method, path, handler, { public })` | route served under `/api/plugins/<id>/…`. The handler receives `{ user, params, query, body, headers, session, signal }`: `user` is `{ id, name, email, role }`, or null on a public route that nobody signed in for. `session` is true only when the person themselves sent the request from the app, with their session: it is false for a request that the server makes in their name (a plugin's `request(userId, …)`), which has `user` as well. Ask for it before a route keeps something that only the person may decide, as the AI assistant does before it keeps that someone lets it look things up on the web without asking. It came with version 6.3.6: on an older server it is `undefined`, which such a route takes for a no. `signal` is an `AbortSignal`, aborted when the connection closes before the reply is over: hand it to `net.request`, so that nothing goes on for somebody who has left. It came with version 6.4.0. |
| `every(ms, task)` | repeated task |
| `formulaFunction(name, { min, max, help, run })` | formula function computed on the server. `run` receives the already evaluated arguments (numbers, texts, booleans, lists, dates). |
| `pages.role(userId, pageId)` | a user's role on a page |
| `pages.readable(userId, pageIds)` | those of the pages given that a user may read (out of the trash), in the same order |
| `pages.within(pageId)` | the page given and everything under it at any depth, databases and their rows included, as it is now: without what is in the trash, and nothing when the page itself is there or gone. It says nothing of who may read them: check with `pages.readable`. Use it rather than the `parentId` of `content.changed`, which doesn't report a page that was only moved. |
| `pages.exists(pageId)` | whether a page, database or row is still there, in the trash or not: false once it is deleted for good. It says nothing of who may read it. What a plugin keeps about a page can then wait while the page is in the trash, and be deleted once the page is gone. |
| `content.changed(after, limit)` | pages, databases and rows changed after `after` (`{ updatedAt, id }` of the last one read, or null to start), oldest first, at most `limit` (200 by default, 1,000 at most), templates and trash left out: `{ id, kind, title, icon, workspaceId, parentId, updatedAt, text }`, `text` being the page's text and a row's values. To build an index of one's own; show a user only what `pages.readable` lets through. |
| `content.ids()` | ids of all the pages, databases and rows out of the trash, to forget the others |
| `content.databases(userId, { within })` | the databases a user may read now, those changed last first (500 at most): `{ id, title, icon, views, columns, options }`, by their names, to tell which ones a question is about. Columns that every view hides are left out. `within`: only those under this page, or shown on it; for a row, not the database it belongs to. Databases in a template are left out, unless the page `within` is in it too. |
| `content.databasesOn(userId, pageIds)` | ids of the databases these pages are, belong to (rows) or show, in the order of the pages: only what the user may read now, pages and databases, and none in a template |
| `content.rows(userId, databaseId, { within, room })` | the rows of a database as the user may read them now, as text for a model: `{ id, title, icon, text }`, or null when the user can't read it, or when it is in a template that the page `within` isn't in. Counts and sums over all rows come first, then a table of up to 60 rows (not done and nearest in time first) within `room` characters (10,000 by default), then the names of the columns that hold no value in the rows looked at, and of those that aren't given (they lead to a database the user can't read, or there is no room for them). Dates are in the server's time zone. Hidden columns, row templates and the trash are left out. It is other people's text: put it between the tags of `ai.fence`. |
| `content.fromOutside(databaseIds)` | says that rows of these databases come from outside, such as those of a calendar kept in step: call it when the plugin starts and when it begins to fill one. The AI assistant then never changes something without a look because of what such a row says, whatever the person trusts. It is remembered, also once the plugin is gone; rows added or changed with `request` note their database by themselves (of the map and the test management that come with Whispmind, only the row, as they write nothing unasked). |
| `HttpError` | error with an HTTP status |
| `locale()` | language of the user being served (`"en"`, `"fr"`…) |
| `userSecrets.get / set / delete(userId, value)` | data kept for one user (an account on another service, a token…), any JSON, stored encrypted with `APP_SECRET` and deleted with the user |
| `records.put / get / list / delete / deleteWhere / clear / count / usage / users` | small JSON records kept for each user in the database (a chat and its messages…), see [Records kept for each user](#records-kept-for-each-user) |
| `ai.provide(provider)` | makes the plugin's AI service the one AI runs use, once the plugin has started. `provider` has `info()`, `budget(userId)` and `complete(request)`, and may have `retrieve(request)` and `search(request)` (types in `apps/server/src/ai-types.ts`). `budget` gives `{ limit, used, scope }`, with `scope` `server` when the figures are everyone's. There is one at a time: the last one given takes the place of the one before, and none is left once its plugin stops. Its model calls under way are then aborted (`request.signal`) and their runs wait for the next service. Nothing it returns or throws may hold the service's key. `retrieve` may also return `databases`, the ids of the databases whose rows may answer the question, best first: the run reads them itself with the person's rights. Without it, a run about everything reads no database. `info()` may give `lowestEffort`, the effort below which a lighter step of a run doesn't go. |
| `ai.runs.start / get / cancel / delete` | the AI runs of a person's conversations, with their rights and limits. `start(userId, { originId, originKey, recipe, request })` resolves with `{ id, created }` at once and the run works on its own; the same `originId` and `originKey` give the same run. It throws an `HttpError` when a run can't start: runs off (404 `ai_runs_off`), a request made with an API token, a limit reached, no service. When the requests of the day are used up (`ai_daily_limit`), `details.scope` says whose: `person` or `server`. `get(userId, id)` returns the run or null, `cancel(userId, id)` whether it was stopped, and `delete(userId, { id })`, `{ originId }` or `{ all: true }` how many were deleted. Runs of routines are out of reach. |
| `ai.quick(userId, question)` | prepares an answer of a chat, which may look things up and change something as the model asks (`apps/server/src/ai-quick.ts`; the name is from the time when this was the quick one of three kinds of answer). Resolves with what to ask the model (`system`, `messages`), a `reader()` for each reply that tells the text to show from what is for the server, `next(emit, signal, note)`, which does what a reply asks for and says whether the model is to be called again, and `finish()`, which ends the answer. `said` is the whole answer when no model is needed. The plugin checks who may ask, counts the requests, and says whether the person has allowed the web: see [Answers that look things up](#answers-that-look-things-up). |
| `ai.lookLimits` | the bounds of what one answer of `ai.quick` looks up, which the core holds it to: `perTurn` (4 lookups of one reply), `searches` and `webPages` (4 searches of the web and 8 web pages in one answer), `searchesPerHour` (60 for one person), and the characters that a lookup of each kind and all of them together may give (`chars`, `room`). `turns` (how often the model may be called: 3, 5 or 8) and `lookMs` (the time of all lookups together: 20 or 45 seconds) go by effort, `fast`, `default`, `thorough` or `max`: the plugin gives `ai.quick` those of the effort the person chose. |
| `ai.webGuard(userId)` | whether the web can be used for a person now, as `ai.quick` asks before each thing it looks up there: `web` (the administrators allow AI runs and the web, and the person is no guest), `search` (a search service is set up) and `searchHost` (where the words of a search go). It says nothing of whether the person agreed: that is the plugin's to ask and to keep, and to hand to `ai.quick` as `web`. |
| `ai.about(userId)` | the end of a system text that says what the person wrote [about themselves](AI_ASSISTANT.md#about-me), for a request that answers a question of theirs; `ai.quick` has it in already. `""` when they wrote nothing, for a request with an API token, and for any plugin but the one whose service AI runs use at the moment. Ask for it at each request and don't keep it: it is the person's to change and to delete |
| `ai.isUndo(message)` | whether a message says no more than that the last change is to be undone or redone, in plain words of the app's languages |
| `ai.namesTheWeb(message)` | whether a question itself asks for the web, by naming it in plain words of the app's languages ("search the web for…", "google…") or by an address (`https://…`, `www.…`; an address of this app itself is passed over): the person then needs no further question before `ai.quick` looks something up there, and the plugin may hand it `web: { allowed: true }` for that one answer. A sentence that also holds a "not", an "instead of" or a "maybe" counts for nothing. Neither does an order that is to be written down, stands in quotes or is for later ("remind me to search the web"), nor a website, a web app or online banking |
| `ai.holdsAddress(message)` | whether a question holds an address of the web that `ai.quick` can read: one with `http://` or `https://`, or one typed without it that starts with `www.` (`www.example.org`) or has a path after its host (`example.org/path`). An address of this app itself does not count: its pages are read without the web |
| `ai.refusesTheWeb(message)` | whether a question says that the web is not to be used for it ("don't search the web", "ohne Internet"), in the same languages: hand `ai.quick` `web: { allowed: false, refused: true }` then, whatever the person allowed before. "Search the web for why it doesn't print" refuses nothing |
| `ai.plainConsent(message)` | whether a message is a yes or a no to the assistant's question about the web and nothing more. Any other words that came with a yes are to be handed to `ai.quick` as `said` |
| `ai.asked(userId, askId)` / `ai.changes(userId, answer)` | the id under which the changes are kept that a question caused, by the id given to `ai.quick` as `askId` (null when it caused none), and the changes of an answer as they are now. The same question asked twice under one `askId` changes something once. |
| `ai.noteOf(userId, answer)` | the note that stood under the changes of an answer of `ai.quick`, by the id that `ai.asked` gives: the server's sentence that some of the changes the model wrote were left out, with their number, in the language of the request. Null when all were used, or for somebody else's answer. For a message that has to be made again from what it changed, as the server was stopped before it was kept. |
| `ai.read(userId, turns)` | says what the last answer of a conversation was given that isn't the person's own words, for an answer that didn't come from `ai.quick`: `{ outside, others }`, to be kept with the answer and given to `ai.quick` in its `history` later. `turns` are those of the conversation up to this answer, which has the pages it was given in `sources`. |
| `ai.placed(userId, pageId, read)` | says that an answer was put into a page by hand. `read` is what it had read: `{ web, outside, sources, others }`. When something of it came from outside, the page is noted like the databases of `content.fromOutside`; when it held texts of others in a space (`others`, the ids of these spaces, as `ai.read` gives them), the page is noted as holding their words. |
| `ai.tellAnswer(userId, { chatId, kind, count })` | tells a person on their devices (a push notification, never an e-mail) that an answer has come in this conversation of theirs which they left while it was written. Call it for an answer that ended by itself, and only when they haven't looked for it since. `kind` is `done`, `changed` (what it changed is made, and can be undone), `part` (some of it is made, and `count` changes wait or some couldn't be made), `suggestions` (nothing is made, `count` changes wait), `asks` (it waits for their answer) or `failed`. Go by the `undo` of each change of `ai.changes` for what was made: one that was so already has the status `applied` too, and wrote nothing. The sentences are the app's, in the person's language, and tell nothing of the text. A newer notice about the same conversation takes the place of the older one. It came with version 6.4.0. |
| `ai.fence` | keeps text that isn't the person's request (a page, a web page) apart from it: `tag(name)` draws a tag for one request, `block(tag, text, { title })` puts the text between its tags, `wrap(text, tag)` only makes sure the text can't close the tag, `attr(value)` prepares a value for an attribute. |
| `attachments.create({ userId, pageId, filename, mimeType, data })` | attaches a file to a page as if the user had uploaded it: they must be able to edit the page, and `MAX_UPLOAD_MB` applies. `data` is a Buffer or a stream (e.g. a `fetch` response's `body`). Returns `{ id, filename, mimeType, size, url }`, with `filename` as it was kept: `/`, `\` and line breaks become `_`, and control characters and the marks that change the reading order of text are left out. |
| `request(userId, method, path, body)` | calls Whispmind's API (`/databases/…`, `/pages/…`, see [API.md](API.md)) as a user, with their rights, as if they had made the request. Resolves with the JSON answer, throws an `HttpError` on an error. Row changes made this way count as an integration's, with the plugin's id: routines limited to integrations react to them, those limited to people don't (see [BUTTONS.md](BUTTONS.md#who-made-the-change)). |
| `connectedAccount({ describe, disconnect })` | lists the user's account on another service in **My account › Connected services**: `describe(userId)` returns what to show ("ada@gmail.com") or null when not connected, `disconnect(userId)` forgets and revokes it. |
| `redirect(url)` | return it from a route to send the browser elsewhere (a sign-in page of another service…) |
| `appUrl` | Whispmind's address (`APP_URL`), e.g. to build an OAuth redirect address |
| `net.request(url, options)` | an http(s) request to an address **a user typed** (a link to preview, a webhook): it refuses the server's own network and throws, unless `allowPrivate: true`. Options: `method` (`GET` by default, `POST`, `PUT`, `DELETE`, or a WebDAV method such as `PROPFIND`), `headers`, `body`, `timeoutMs`, `maxRedirects` (0 by default, each hop is checked), `maxBytes` (how much of the answer is read, 0 by default), `stream` (hands the answer over as it arrives, in `stream`, instead of reading it; `timeoutMs` then counts until the headers, and `idleMs` of silence ends it, 60 s by default), `reuse` (keeps the connection for the next request to the same place, for a minute: for a service that is asked again and again while somebody waits; since version 6.7.0), `signal` (an `AbortSignal`: aborted, it ends the request at any time, with an error). Resolves with `{ status, ok, url, headers, body, stream }` (`body` is a Buffer). Use it instead of `fetch` for such addresses. |
| `net.isPrivateAddress(ip)` | whether an IP address is local (loopback, private ranges, link-local, IPv4 inside IPv6…) |
| `binary(data, contentType)` | return it from a route to send a file instead of JSON. PNG, JPEG, GIF, WebP and AVIF images are shown in the browser; anything else is downloaded. |
| `stream(data, contentType, headers)` | return it from a route to send text as it is written (a model's answer): `data` is a stream or an async generator of strings, `contentType` is `text/plain; charset=utf-8` by default. Each chunk reaches the browser at once; when the browser goes away, the stream is destroyed (a generator's `finally` runs), also when it had left before the route returned it. `headers` are sent with it, those whose names begin with `x-`. Read it in the browser with `whispmind.fetch`. |
| `markdown(text)` | page blocks, as the editor keeps them, from Markdown (headings, lists, to-dos, quotes, code, tables, links): to put text written elsewhere in a page. |

A plugin must never send a user data they couldn't see themselves.

### Answers that look things up

`ai.quick` answers a question of a chat in rounds. The model writes text, and may end a reply by asking for lookups (in
the person's pages and databases, in the app's help, on the web) or for changes. The core does what it asks for with the
person's rights, adds the reply and what was found to `messages`, and the model is called again, until it answers
without asking for more or a bound of `ai.lookLimits` is reached. The plugin calls the model and streams the text; the
core decides everything else. The **AI assistant** plugin is the example:
[`apps/server/plugins/assistant/server.js`](../apps/server/plugins/assistant/server.js).

```js
const turn = await whispmind.ai.quick(user.id, { question, history, askId, v: 2, turns, lookMs, web: { allowed } });
let end = turn.said; // "undo that" needs no model
while (!end) {
  const reader = turn.reader(); // one for each reply
  const whole = await callTheModel(turn.system, turn.messages, (piece) => send(reader.push(piece)));
  send(reader.end().text);
  if (!whole) { // it broke off: were changes written to their end?
    if (await turn.broke(sendEvent)) end = await turn.finish();
    break;
  }
  const { step, kept } = await turn.next(sendEvent, signal);
  keep(kept); // before anything else: a change may be made already
  if (step === "again") continue;
  end = await turn.finish(); // after "end" and after "pause"
}
```

- **The question.** Beside `question`, `history` and `askId`: `turns` and `lookMs` (from `ai.lookLimits`, 5 and 20,000
  when left out), `help` (`{ on, system, text }`: whether the app's help can be looked into), `spoken` (the answer is
  read aloud: short, no numbers of sources) and `v: 2`, which says that the browser shows lookups: the answer then names
  all that it looked up, and of what came with the question (the open page, a table) only what its text refers to, with
  `cited` on every source the text refers to, and how long the lookups took. `answerOf` names an earlier
  `askId` whose changes are this answer's too: after a pause, or when a question whose answer changed something and then
  failed is asked again. `askedAt` (a time in milliseconds) says when the question was asked, for one that is asked again
  later: "today" and "tomorrow" in it are then those of that day, in the person's time zone. It came with version 6.4.0.
  Without `v`, it names the person's own pages only, as a browser from before 6.3.6 expects.
  `newestAnswer` is the `answer` of `kept` (below) of the newest answer of the conversation, where that has one: "add it
  anyway" is then understood right after an answer that asked about a row that is there already.
- **The web.** `web: { allowed: true }` lets the answer search the web and read pages; nothing else does. Only the
  person can allow it: by a press in their own session (`session` of the route), by a short yes of their own, or by a
  question that names the web or holds the address to read. Never set it from something a model or a page said. With
  `allowed: true`, `web` may carry `still`, a function that returns whether the person's yes still holds: the core asks
  it before every search and every web page of the answer, so a yes that is taken back while the answer is written stops
  its further lookups on the web. `{ allowed: false, refused: true }` says that they said no for this answer. A question
  that says not to use the web (`ai.refusesTheWeb`) is such a no as well, whatever the person allowed before. Without
  either, an answer that wants the web stops, where the question has `v: 2` and an `askId` (else it uses none): `next`
  hands `emit` a `consent` event with the searches it would make and resolves with `"pause"`, and `kept.consent` is what
  to keep. To go on after a yes or a no, ask the same question again with `answerOf` set to the `askId` that paused, and
  with `askedAt`, as the yes may come on another day: a change that was made before the pause is then found again, and not
  made twice. What the person said beyond the yes or
  the no goes along as `said` (300 characters at most), which the model is given in their own words: `ai.plainConsent`
  tells whether there was more. Let a pause go stale after a while, as the assistant does after 12 hours, and take a yes
  only while `ai.webGuard` names the host that the `consent` event did. The server's switches for AI runs and for the
  web, the search service and the lists of allowed and refused websites are checked by the core before every search,
  whatever the plugin says, and guests never use the web.
- **`next(emit, signal, note)`** makes the changes of the reply at once, where the person's rules allow it, and then
  runs its lookups, several at the same time. `emit` gets an event as each thing happens: `changes`, `tools` (the
  lookups that start, each with an `id`, a `kind` and a `label` to show; none beside a `note` when the model is only
  told that its reply couldn't be read), `tool` (one that ended, `ok` or with a `code` that says why not, and `shown`:
  the pages it read, never their text), `consent` and `unsaid` (nothing came of the changes of this reply, so its text
  is taken back: `text` is what stands of the answer without it, and what you hold back of the reply is sent to nobody).
  `unsure` of what `ai.quick` resolves with says that this may happen: read nothing aloud of a reply that writes changes
  until `next` has come back. `signal` stops the lookups when the person leaves; the answer is
  then over. `note` is the text of this reply when none of it was sent to the person yet: if the reply looks something
  up, that text is a passing note (`tools.note`) and not a part of the answer.
- **`broke(emit)`** is for a reply that ended before its end, as it was too long, say: it keeps the changes that were
  written to their end, all of them to wait for a press, hands `emit` the `changes` event and resolves with `true`.
  `finish` then ends the answer, with a sentence of the server's on that. With `false` there was nothing to keep, and
  the answer failed. While a reply is read, `reader.written()` says how many of its changes are written. Both came with
  version 6.6.0.
- **`kept`** is what the conversation must keep of the answer, whatever happens next: the id of its changes
  (`answer`), or those of earlier answers that it only says wait (`speaksOf`, for `ui.ai.useByWord`), its `sources`,
  what it looked up (`activity`), `web: true` once anything of the web was read, and what it read that isn't the
  person's own (`outside`, `others`). Copy it after every `next`: an answer that fails or is left later may have
  changed something by then. `given` of what `ai.quick` resolves with holds the last two before the first reply, for
  an answer that is stopped in it. Give `web`, `outside` and `others` back with the answer in the `history` of later
  questions: what is changed after an answer that read the web waits to be confirmed.
- **`finish()`** resolves with `text` (a sentence of the server's that ends the answer, mostly empty), the `events` that
  were not handed to `emit` (`sources`, `undone`, `asks`, `timing`, and `final` with the whole text when the core took
  something out of it: a link to an address that is neither a source nor the person's own, an image, a number that
  stands for a source there isn't; code stays as it is) and `kept`. `clean(text)` does the same cleaning for an answer
  that broke off, `sources(text)` gives the sources to keep with that text, and `shrink()` halves what was
  looked up last, for a service that refuses the next call as too long.

### Records kept for each user

`records` keeps small JSON records for each user in Whispmind's database, so a plugin needs no files or tables of its
own for them: a chat and its messages, for example. Each plugin sees only its own records. They are deleted with the
user's account, and kept when the plugin is turned off or uninstalled, as its settings are.

```js
const chat = whispmind.records.put(user.id, "chat", chatId, { scope: "page", pageId }, { title: "Trip plans" });
whispmind.records.put(user.id, "msg", crypto.randomUUID(), { role: "user", content: question }, { parent: chatId });
const last = whispmind.records.list(user.id, "msg", { parent: chatId, limit: 40 }).reverse();
```

- `put(userId, kind, id, data, { title, parent })` keeps `data`, any JSON value, under a kind and an id, in place of
  the record that was there. A `title` (cut at 200 characters) or a `parent` (the id of the record it belongs to) left
  out stays as it was. It returns the record: `{ kind, id, parent, title, data, size, createdAt, updatedAt }`, with
  times in milliseconds since 1970.
- `get(userId, kind, id)` returns a record, or null.
- `list(userId, kind, { parent, limit, before })` returns records newest first: all of that kind, or those under
  `parent` (`null`: those under none). It returns at most `limit` (100 by default, 1,000 at most). Pass the id of the
  last record read as `before` to read on.
- `count(userId, kind, { parent })` counts records. `delete(userId, kind, id)`, `deleteWhere(userId, kind, { parent })`
  and `clear(userId, kind)` delete them; `kind` is optional for `clear`. Deleting a record leaves the ones under it:
  delete those with `deleteWhere`.
- `usage(userId)` returns `{ records, bytes, maxRecords, maxBytes, maxRecordBytes }`. `users()` returns the users who
  have records, for a clean-up that goes through all of them (an age limit, for example).

Limits, per user and plugin: 1 MB a record, and 20,000 records and 20 MB in all. Past them, `put` keeps nothing and
throws an `HttpError` with a message in the user's language: 413 `record_too_large`, or 409 `plugin_storage_full`
(`details.limit` is `"records"` or `"bytes"`). A record replaced by one no larger is always kept. Check `usage` before
work whose result must not be lost. A kind is 1 to 64 letters, digits, `_`, `.`, `:` or `-`; an id is 1 to 200
characters without control characters. Records are stored as plain JSON, like page content: keep passwords and tokens
in `userSecrets`, and check `pages.readable` before showing a user what a record says about a page. A record that names
an attached file keeps it from the clean-up of unused files, but doesn't stop people from deleting it on purpose.

### Example: syncing with another service

The **CalDAV calendar** plugin ([`apps/server/plugins/caldav`](../apps/server/plugins/caldav)) shows how a plugin
links each person's account on another service to Whispmind, and keeps both in step:

- the account (server address, login, password) is kept with `userSecrets.set(user.id, …)`, and listed in
  **My account › Connected services** with `connectedAccount`;
- requests to an address the person typed go through `net.request` (here with WebDAV methods), with
  `allowPrivate` only when the administrator chose so in a `boolean` setting;
- the rows are read and written with `request(userId, …)`, so the person's rights apply;
- what links rows to events is kept in a JSON file of `dataDir`, and `every(60_000, …)` runs the sync;
- tests run it against a small fake server: [`apps/server/test/caldav.test.ts`](../apps/server/test/caldav.test.ts).

### Trust

What Whispmind does and doesn't do for you:

- **Server code is not sandboxed.** `server.js` is ordinary Node.js code in Whispmind's process: it can read the
  whole database and every file of `/data`, and reach the network. Installing a plugin is giving it the keys.
- **Browser code runs as the person looking at the page**, in Whispmind's own origin: it can do whatever they can do.
  The Content-Security-Policy only lets scripts served by Whispmind run, so ship the libraries you need in `assets/`
  rather than loading them from another site (or the administrator has to set `CONTENT_SECURITY_POLICY=off`).
- **Routes are for signed-in users** unless you pass `{ public: true }`. They are not open to API tokens, nor to
  guests unless the manifest says `"guests": true`. Whispmind doesn't check what a route returns: call
  `pages.role(user.id, pageId)` before showing anything of a page, and use `request(userId, …)` to read or write as
  the user, which applies their rights for you.
- **What people type in a search** stands in the address of the request, and browsers keep addresses and answers: the app for
  offline use, and the browser itself on the disk. Not so for the routes `/search` and `/reverse` of a plugin: name yours
  so (`GET`), or let it take what was typed in the body of a `POST`.
- **Addresses typed by users** go through `net.request`, not `fetch`: otherwise anyone who can use the plugin can
  make the server read the local network (the router's admin page, a cloud's metadata address…).
- **Settings of type password** and `userSecrets` are encrypted with `APP_SECRET` in the database, and never sent
  to the browser. Tie a password to the address it is sent to with `tiedTo`. A user's secret sent to an address the
  administrator sets should be kept with that address, and not sent once it changed: the Nextcloud plugin keeps the
  server's address with each app password.

## Browser side (`client.js`)

The browser code is loaded by every page, public pages included. It receives the application's React:
don't bundle another one. No build tool needed, `React.createElement` is enough.

```js
export function activate(whispmind) {
  const { React } = whispmind;
  const h = React.createElement;
  const label = whispmind.locale === "fr" ? "Choisir un lieu" : "Choose a place";

  function Map({ data, setData, editable }) {
    if (!data.place) {
      return editable ? h("button", { onClick: () => setData({ place: "Lyon" }) }, label) : null;
    }
    return h("div", null, `📍 ${data.place}`);
  }

  whispmind.registerBlock("map", Map);
}
```

- `data`: the block's data, stored in the page (and shared live with other editors).
  Keep there what readers need to see, so public pages render without calling the server.
- `setData(object)`: replaces the block's data.
- `editable`: false for viewers and on public pages.
- `pageId`: the page the block is in (to create or find things next to it); null on public pages.
- `whispmind.api(path, { method, body })`: calls one of the plugin's routes (`/api/plugins/<id><path>`).
- `whispmind.locale`: the interface language. The page reloads when the user changes it.

The application's Tailwind classes aren't available to plugins: use inline styles.
An element with the `whispmind-hover-only` class only shows when the block is hovered (handy for edit buttons). The
older `nootion-hover-only` class, from plugins written for Nootion, still works.
If the component crashes, only the block shows an error; the rest of the page keeps working.

### Libraries, styles and images

Files in an `assets/` folder of the plugin are served at `/api/plugins/<id>/assets/<path>` while the plugin is on, to
everyone (public pages included): JavaScript, CSS, JSON, images (PNG, JPEG, GIF, WebP) and WOFF2 fonts. Ship a
library there instead of loading it from a CDN:

```js
const script = document.createElement("script");
script.src = `/api/plugins/${whispmind.id}/assets/leaflet/leaflet.js`;
document.head.appendChild(script);
```

The browser asks each time whether these files and `client.js` have changed (`Cache-Control: no-cache` with an `ETag`), and
only loads those that have. So the first reload after an update brings the new code together with its new libraries; no
version is needed in their addresses. A tab that stays open keeps the code it has loaded.

The **Map** plugin loads Leaflet this way: [`apps/server/plugins/map`](../apps/server/plugins/map).

### Database column types

A column type declared in `propertyTypes` is offered with the others when adding a column to a database. Its cells
keep a **text** (up to 20,000 characters): the plugin decides what it holds (a number, a code, JSON…) and how it
looks and is edited. Whispmind filters, sorts, groups, searches and exports it as a text, so pick a text that reads
well in a CSV.

```js
whispmind.registerPropertyType("stars", {
  // value: the text, or null when empty. setValue(text or null) saves it. editable: false for readers.
  // variant: "table" (a compact, one-line cell) or "panel" (an opened row's properties, a card).
  Cell: ({ value, setValue, editable, variant }) => h(Stars, { value, setValue, editable }),
});
```

The component handles clicks and typing itself (stop the click's propagation if it opens something). In a table, the
arrow keys reach the cell around it: Enter or F2 there moves the focus to the component's first control in the tab
order that is neither disabled nor hidden (`hidden`, `aria-hidden`, `type="hidden"`) or, where none is in the tab
order, to the first other one that can be used. Escape pressed inside brings it back to the cell, unless the component
handled that key itself (`preventDefault`). When the plugin is off, its columns stay and their cells show and edit the
plain text. The **Ratings** plugin that ships with Whispmind is a small example:
[`apps/server/plugins/rating`](../apps/server/plugins/rating).

### Other places to pick files from

A plugin can offer files from somewhere else (a cloud drive…). They are offered as a `/` command, as
"From …" under "Add a file" in "File" columns, and next to "Upload a file" in an empty video block:

```js
whispmind.registerFileSource({
  label: "My drive",
  icon: "🗂️",
  keywords: "drive cloud",
  // Let the user choose, attach copies to the page (with attachments.create on the server), and resolve with
  // what that returned: [{ id, filename, mimeType, size, url }]. Resolve with nothing when they cancel.
  // `accept`, when given, is the start of the types that fit ("video/" in a video block, "audio/" in an audio
  // block): offer only those.
  pick: ({ pageId, multiple, accept }) => whispmind.ui.showDialog((close) => h(MyPicker, { pageId, multiple, accept, close })),
});
```

### Entries in the menu of a selection

A plugin can add a menu to the bar shown over selected text (and, on phones, a button in the bar above the
keyboard), for people who may edit the page. An entry receives the passage, and can show a panel in the page right
under it, while the passage stays highlighted. The panel puts its result in the page, or goes away (Escape closes it
too):

```js
whispmind.registerSelectionMenu({
  label: "Shout",
  icon: "📣",
  // A line under the entries, read each time the menu opens (to say where the text goes…).
  note: () => "Nothing leaves your server.",
  // Hidden while it returns false.
  visible: () => true,
  actions: [
    {
      id: "upper",
      label: "In capitals",
      icon: "🔠",
      run: ({ text, pageId, showPanel }) =>
        showPanel((panel) =>
          h("div", null, text.toUpperCase(), " ",
            h("button", { onClick: () => panel.replace(text.toUpperCase()) }, "Replace"),
            h("button", { onClick: () => panel.close() }, "Discard"))),
    },
  ],
});
```

The panel's `replace(content)` takes the passage's place, `insertAfter(content)` goes right after it (on the same
line when it is one paragraph), `insertBelow(content)` goes below its block; each closes the panel. `content` is plain
text (a paragraph per blank line) or editor blocks as JSON (for instance from `whispmind.markdown` on the server).
`panel.open` turns false once it is closed, by the plugin, Escape, another panel or leaving the page.

### A button at the bottom right of pages

`whispmind.registerPagePanel({ label, icon, visible, keepOpen, resizable, badge, scope, render })` adds a round button
at the bottom right of the screen (one per plugin), which opens a panel beside the page (over it on a phone); Escape or
its ✕ closes it. The app draws the buttons once for the whole app; the plugin only describes the panel. The buttons and
the panel stay above a row opened in a side peek, and using them does not close the peek. While the page's comments
are open, in the same corner, the buttons are hidden, and the comments are in front of a panel that was open before.

- `render(ctx)` draws its content, with `ctx.pageId`, `ctx.title()` and `ctx.text()` (the page as plain text, as it
  is now), `ctx.canEdit`, `ctx.insert(content)` (below the cursor, or at the end of the page; plain text or editor
  blocks) and `ctx.close()`.
- By default the panel is shown beside pages that have text. It closes when another page is opened, unless
  `keepOpen()` returns true (a chat about every page, which follows the person from page to page: `render` is then
  called with the new page). A row opened in a peek over the page does not close a panel that was opened beside that
  page; the panel closes when that page is left.
- `scope: "app"` shows the panel on every screen, databases and screens with no page included. `ctx.pageId`,
  `ctx.text` and `ctx.insert` are then `null` where there is nothing to read or write (on a database `ctx.pageId` is
  set, while `ctx.text` and `ctx.insert` are `null`), and `ctx.title()` is empty with no page. Check before calling
  them.
- `resizable: true` adds two buttons to the panel's header: wider (about 720 px, full height) and full size (over the
  whole window, as a dialog that keeps the focus). Escape leaves full size first, then closes the panel. The size is
  remembered per panel, on the device. On a phone only full size is offered. A panel in full size that stays open when
  another page is opened goes back to its size before, so that the page can be seen.
- `badge()` is read to show a dot on the round button. Return `true` for something that waits for the person, or
  `"working"` while something is at work and there is nothing to see yet: the name of the button says which. `visible()`
  and `badge()` are not watched: `registerPagePanel` returns `{ refresh }`, to call when what they read has changed.
- `ready()` says whether the plugin knows by now if its panel is to be shown. While it returns false, as its server
  hasn't answered yet, somebody who asked for the panel by an address is told that it can't be reached just now, and not
  that it isn't set up.

The bundled assistant is the model for a chat panel: it registers with `scope: "app"`, `resizable: true`, a `badge` and
a `keepOpen`, keeps its conversations in a small store apart from React (`createEngine` in
`apps/server/plugins/assistant/client.js`, exported for tests), and draws answers with `whispmind.ui.Markdown` and its
`cite` hook. A request that is still running when the panel closes is not aborted: the store goes on, and `badge()` is
true until the conversation with the new answer is on screen. Opened on another one, the chat says where the answer is.

When a control goes once it is used (Stop, a suggestion, the entry just deleted), give the focus to something else in the
panel: on the page itself, Escape no longer closes the panel, and the keyboard has to start again from the top.

To read a route that returns `whispmind.stream(…)` as it arrives, `whispmind.fetch(path, { method, body, signal })` gives
the `Response` (it throws, like `whispmind.api`, when the route answers with an error: the error has the `message`,
`status`, `code` and `details` of the server's `HttpError`); pass an `AbortController`'s signal to stop it. A `Blob` as
`body` is sent as it is; one with an audio type (a recording) reaches the route as a Buffer in `body`, 5 MiB at most. Of
somebody who isn't signed in, a `{ public: true }` route gets 256 KB at most (`413` above that). The
**AI assistant** plugin uses both: [`apps/server/plugins/assistant`](../apps/server/plugins/assistant).

### The app's interface

`whispmind.ui` gives a few pieces of Whispmind's interface, so that a plugin looks like the rest of the app (light and
dark themes included):

- `ui.showDialog((close) => element)`: draws `element` above the page, outside its content, until `close(value)` is
  called; returns a promise of that value.
- `ui.Modal`: a dialog box, `{ title, help, onClose, wide, children }`. `help` (a text or an element, optional) waits behind a
  help sign after the title. One taller than the window scrolls. The keyboard stays
  in it: the first field gets the focus (on a touch screen, the box itself; a field with `autoFocus` keeps it), Tab goes
  round in it, Escape calls `onClose`, and closing it gives the focus back to where it was.
- `ui.Help`: the app's help sign, a small ⓘ that holds an explanation: `h(ui.Help, { about: "Server address" }, "It may be…")`.
  `about` is the name of what it explains, which a screen reader says; the rest is a text or elements, links too. It opens when
  the mouse rests on it, when the keyboard comes to it, and at a tap. Put it after that name, never in its `<label>`, heading or
  button. Explanations belong there; what leaves the server, costs or can't be undone stays in sight, in a few words.
- `ui.Button`: a button, `{ variant: "primary" | "ghost" | "danger", ...button props }`.
- `ui.confirm(message, { confirmLabel, danger })`: asks a question in the app's own dialog; returns a promise of `true`
  when it is confirmed, `false` otherwise. Use it instead of the browser's `confirm()`, which the macOS desktop app
  never shows: there it answers "Cancel" at once. `danger` makes the confirm button red, for what can't be undone.
- `ui.alert(message)`: shows a message (plain text, line breaks kept) in the app's own dialog, with an OK button;
  returns a promise that resolves once it is closed. Use it instead of the browser's `alert()`, which the macOS desktop
  app never shows. Messages asked for at once show one after the other, and one already on screen or waiting is not
  shown twice.
- `ui.prompt(message, { placeholder, initial, type, confirmLabel })`: asks for a line of text in the app's own dialog;
  returns a promise of the text typed, or `null` when it is cancelled. Use it instead of the browser's `prompt()`,
  which the macOS desktop app never shows: there it answers `null` at once. `type: "url"` gives phones the keyboard
  for addresses.
- `ui.copyText(text)`: copies a text to the clipboard; returns a promise of `false` when the browser refused, so that
  you can say so. Use it instead of `navigator.clipboard`, which browsers don't have at a plain `http` address (a server
  on a home network), and call it straight from the click.
- `ui.focusOnOpen()`: whether a field that appears may take the focus, for `autoFocus` in a block: `false` after a tap,
  where the phone's keyboard would come up over what the tap opened. In a dialog, `ui.Modal` sees to it.
- `ui.keepEditorUnfocused(event)`: only for a block that stops its presses (`stopPropagation` on `mousedown`), as a map
  or a canvas does. The app keeps a tap on a block from giving the focus to the page's text around it, which would bring
  up the keyboard, but it doesn't hear of a press that is stopped. Call this from a `mousedown` listener on the block's
  own element, in the capture phase; it leaves text fields and presses of a mouse alone. The **Map** plugin does so.
- `ui.Markdown`: a component that draws text written in Markdown, `{ text, cite, onExternalLink, className }`, with
  the app's own look (light and dark): `h(whispmind.ui.Markdown, { text })`. It understands headings, paragraphs (line
  breaks are kept), nested bullet, numbered and to-do lists, quotes, fenced code (with a copy button), pipe tables (in
  a scroller), rules, bold, italics, strikethrough, inline code and links. It is made for text a program wrote: it
  draws React elements, never HTML, so nothing in the text can run. HTML is shown as text; an image is drawn as a link
  with its label, never loaded; only `http`, `https`, `mailto` and page links (`/page/<id>`) are followed, any other
  address stays text; a link to another site shows its host and, once clicked, asks in the app's own dialog (naming
  the whole address) before it opens in a new tab. `cite(n, key)` draws a citation such as `[2]` or `[1, 3]` (return
  nothing for a number that is not a source, and it stays text); `onExternalLink(url)` replaces the question and the
  new tab, if the plugin wants to handle it itself.
- `ui.ai`: the pieces of the assistant's chat and of AI runs, for a plugin that draws a chat of its own:
  - `ChangeCards`, `{ answer, changes, asking }`: what an answer of `whispmind.ai.quick` changed or would change, with
    Undo, Apply and Dismiss, and above it whether it is done or waits. From version 6.5.0 on, two or more that wait stand
    in one list with a box each. `asking: true` hides the offers under the cards (to have such changes made at once, to
    trust a space, to say that a text is one's own) while the answer itself asks the person something, such as whether it
    may look on the web: one question at a time. `ApplyAtOnce` is the person's setting to have changes made at once, and `AboutMeLink` the way to
    what they wrote about themselves.
  - `consentWords(message)`: `"yes"` or `"no"` when a message is made only of words that say so ("sure, go ahead",
    "ja, schau bitte im Internet nach", "lieber nicht"), in any of the app's languages. Null for anything else: "yes, but
    not today", "yes, if it is free", "yes, in my notes", "yes?", "no, look in my notes", and also "yes, and then add it
    to my list", which was a yes in versions 6.3.6 to 6.4.1. For the answer to a question that the assistant asked, typed
    or said. It never stands for "always", which takes a press.
  - `plainConsent(message)`: whether a message is a yes or a no and nothing more. Where `consentWords` says `"yes"` and
    this is false, as in those versions, hand the person's words on with their yes (`said` of `whispmind.ai.quick`).
  - `useByWord(messages)`, a hook for the text field of such a chat (`messages`: `{ role, pending, answer, changes, speaksOf }`, the newest
    last): `takes(words)` says whether what is typed applies what the newest answer suggests ("apply all"), `apply()` does it
    where a word is enough, and `note` says what stayed open and why, until that is decided. No model is asked. The voice chat
    does the same with what is said, by itself.
  - `EffortPicker`, and `voice`: the voice chat, the voice command and reading aloud.
  - `RunCard`, `{ runId, onRetry, actions, onWorking }`: the steps of an AI run (work done in steps on the server,
    started with `whispmind.ai.runs.start` on the plugin's server side), then its answer, sources, notices and suggested
    changes. `actions(result)` draws buttons under the answer. `onWorking(working)` is told whether the run is at work,
    once that is known and each time it changes. Showing a finished run marks it seen. `ProposalList` shows the changes
    a run suggests (`RunCard` has it already).
  - `useAiInfo()` with `runAvailability(info)` (whether runs are offered, and why one can't start), `useRun(runId)` and
    `watchRuns(listener)` (for a dot on a round button; returns how to stop).
  - For a plugin that starts runs from a chat: `RunOffer`, the consent before a run, `{ question, page, scope, canEdit,
    initial, onStart, onCancel }`, which starts nothing itself (`onStart` gets the person's choice: `depth`, `web`,
    `proposals`, `effort`, `dontAskAgain`), with `needsConsent` and `consentMemory`, which say when to show it;
    `RunMode` (quick answer, direct answer or work in steps), `StepsButton` and `looksComplex(request)`. The assistant's
    own chat used them up to version 6.3.5. It has one kind of answer since, which starts no run, and shows `RunCard`
    only for the answers of earlier conversations.

  These use the app's own data cache: draw them in a panel or a block, not in `ui.showDialog`.

Only one question (`ui.confirm`, `ui.prompt`) is asked at a time: asked while another one is waiting for its answer,
it answers `false` or `null` at once. An alert shown meanwhile waits until the question is answered, and a question
asked while an alert is on screen opens once the alert is closed.

Pieces are added over time: a plugin that is also meant for older versions of Whispmind asks first whether one is there
(`whispmind.ui.focusOnOpen?.()`). `ui.focusOnOpen` and `ui.keepEditorUnfocused` came with version 6.3.4,
`ui.ai.consentWords`, `ui.ai.plainConsent` and the `asking` of `ChangeCards` with 6.3.6, `ui.ai.useByWord` with 6.6.0,
`ui.Help` and the `help` of `ui.Modal` with 6.8.0 (`const Help = whispmind.ui.Help ?? (() => null)` where it may be missing).

The **Nextcloud** plugin uses the first three: [`apps/server/plugins/nextcloud`](../apps/server/plugins/nextcloud). The
**CalDAV calendar** plugin asks with `ui.confirm` before disconnecting: [`apps/server/plugins/caldav`](../apps/server/plugins/caldav).
