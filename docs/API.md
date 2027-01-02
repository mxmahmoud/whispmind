# Whispmind API

Whispmind's REST API lets scripts and other apps (Home Assistant, n8n, a backup script…) read and write pages, query
and fill databases, and search, as you, with a **personal token**. AI assistants connect more simply through the
[MCP server](MCP.md).

- [Tokens](#tokens)
- [Requests and errors](#requests-and-errors)
- [Spaces and pages](#spaces-and-pages)
- [Page content](#page-content)
- [Databases](#databases)
- [Files](#files)
- [Automations](#automations)
- [Recurring templates](#recurring-templates)
- [Comments](#comments)
- [To-dos and reminders](#to-dos-and-reminders)
- [Search](#search)
- [Examples](#examples)

## Tokens

Create a token in **My account › API tokens**:

- **Name**: to recognise it later (e.g. "Home Assistant").
- **Spaces**: the spaces it can reach, among those you belong to. Pages shared with you from other spaces are out of
  its reach.
- **Access**: *read only* (it can read and search, nothing else) or *read and write*. With write access it can do
  what you can do in those spaces.
- **Expiry**: 30, 90 or 365 days, or never.

The token (`nt_…`; the prefix comes from Nootion, the project Whispmind started from, and stays so that existing
tokens keep working) is shown **once**: copy it then. The list shows when each token was last used, apps connected
with OAuth (such as Claude), and what was changed with your tokens; revoke one there and apps using it stop at once.
Routines and [schedules of templates](#recurring-templates) that were set up with it go on, within its spaces.
Page versions written with a token are marked with its name in the page's history. A token stops working too when it expires or when your account is disabled.
An app connected with OAuth is also disconnected once it has made no request and renewed nothing for 90 days, and then
has to be allowed again (see [MCP.md](MCP.md#connecting-claude)); personal tokens are not.

A token can't change your account, see or end your sign-ins (`/api/auth/sessions`), change other tokens, sharing or
public links (a database's public form is one; whether a page is public can be read), delete pages for good on their own
routes (the trash keeps what they delete), change, delete or put off a reminder, press a button (`POST /api/buttons/run` answers 403 `token_not_allowed`), use
the plugins' routes (`/api/plugins/…`, the AI assistant included), start or read AI runs, apply the changes they
suggest, or use the administration. It can delete an attachment no page uses any more; that one is gone for good. The
desktop app's sync push is the exception for pages: every token that may write in a space can delete its pages for good
with `POST /api/sync/:space/push`, also pages that were never in the trash, and the activity log names each one.

Your own sign-ins need a native session, as the app has: a token answers `403 token_not_allowed`, and a plugin acting for
somebody `403 forbidden`. `GET /api/auth/sessions` answers `{ "signIns": [{ "id", "device", "createdAt", "lastOpenedAt",
"current" }], "onlyNotified" }`: `device` is `{ "app", "browser", "system" }` or `null`, `lastOpenedAt` is known to the hour,
and `onlyNotified` counts the devices that get notifications without any of these sign-ins. An `id` is good for this list
only. `DELETE /api/auth/sessions/:id` ends one, and `DELETE /api/auth/sessions` all but the one that asks, each with its
notifications.

### API tokens and steps that notify people

Requests made with an API token can't set up anything that notifies people:

- Saving or changing an automation or button column with a `notify` step is refused (`notify_token`), and so is
  turning such an automation on (`POST /api/automations/:id/enabled` with `enabled: true`). Pausing is allowed, and so is
  changing a button column that keeps all its steps as they are.
- `POST /api/gallery/use`, `POST /api/pages/:id/apply-template`, row duplication, rows from a template and
  `POST /api/databases/import` create button columns without their `notify` steps, and so does what a recurring template
  or an automation makes later when it was set up with a token. The automations they bring are paused. Guests get the
  same treatment.
- A sync push (`POST /api/sync/:space/push`) never adds or changes a button column's `notify` steps on the server: a
  pushed notify step that differs from the server's is replaced by the server's own, in its place, or left out. Notify
  steps the push no longer has are removed. A push never moves a column or a view to another database, nor a page out of
  its space: a new page whose parent is in another space is left out, and of a page the server has, only such a move is
  left out. A page may be pushed before its parent and is stored with the `parentId` it names. While its space waits for
  that id, another space can't come to wait for it too: a page or a move there that names it is left out, whoever pushes.
  Only a person and a token that may push into the space that waits can add a page with that id to another space; the
  pages that waited then lose that parent. No push changes a page of a space that its person may not push into, with one
  exception: when it puts a page in the trash, restores it or deletes it for good, pages of other spaces that an earlier
  version left below that page lose their parent, whoever pushes, so that they don't go along with it. A page is never
  stored below itself: where the parents that a push names would lead from a page back to it, by way of the pages that
  are there and those the push brings, the pages the server has stay where they are, and the new ones between them are
  stored. When the push moves no page that the server has on that way, a new page goes to the top of its space, without
  a parent. A database row, or the content of a synced block, stays where it belongs instead, if no other new page on
  that way can go to the top: the page that waited for it does. The next `GET /api/sync/:space/changes` says so to every
  computer, also to the one that pushed. Only where the page that waited is in a space that its person may not push into
  is the new row or block left out. A page with more than 1,000 others above it is stored, but can't be read until one
  of those is moved up. Some column changes that the app refuses to that person, such as a relation into a database they
  can't open, are left out too. The answer stays 200 and `applied` counts only what changed. A push goes by the person's
  own role on the database a relation leads to, not by the token's spaces. See [Sync](DESKTOP.md#sync).

## Requests and errors

Send the token in the `Authorization` header, and JSON bodies with `Content-Type: application/json`:

```sh
curl https://whispmind.example.com/api/auth/me -H "Authorization: Bearer nt_…"
```

Answers are JSON. Errors have an HTTP status and a body like `{ "error": "token_read_only", "message": "This API
token is read-only." }` (the message is in your interface language). Some come with `details` for a program to go on
with: the refusal of a cell has the `columns` there are (`unknown_property`), the column's `options` (`unknown_option`; at
most 30 names, and `total`) or its `type` (`invalid_value`):

| Status | `error` | Meaning |
| --- | --- | --- |
| 400 | `invalid_input`, `bad_content`, `unknown_property`… | The request is wrong; the message says what. |
| 400 | `bad_request_target` | The request line gives a full address (`GET http://…`) instead of a path. |
| 401 | `bad_token` | Unknown, revoked or expired token. |
| 401 | `unauthorized` | No sign-in and no token. Without one, a body of more than 256 KB isn't read at all (a public form answers it with 413). |
| 403 | `token_not_allowed` | Tokens can't make this request (see above). |
| 403 | `token_read_only` | Writing with a read-only token. |
| 404 | `not_found` | It doesn't exist, or the token can't reach it (they are not told apart). |
| 409 | Conflict | Stale guard, conflicting identity or closed bulk admission (see route contract), or something that has to be [confirmed](#confirming-what-cant-be-undone). |
| 423 | Locked | Native structure/host lock prevents the write. |
| 429 | `too_many_requests` | More than 300 requests in a minute with this token (`API_RATE_LIMIT` on the server changes it). `Retry-After` gives the seconds until the next request counts. |

### Confirming what can't be undone

These requests take `?guard=removal`, as the tools of the [MCP server](MCP.md#asked-before-what-cant-be-undone) send it. What
would be lost, or shown to others, is then refused with `409` until `&confirm=true` is added, with names and numbers in
`details`. That is looked at last, when nothing else speaks against it. `rows` counts those in the trash too, as they can come
back. Without `guard` they do it at once, as the app does.

| Request | `error` | `details` |
| --- | --- | --- |
| `DELETE /api/pages/:id/attachments/:attachmentId` | `not_confirmed` | `name`, `page` (its title) |
| `DELETE /api/databases/:id/views/:viewId` | `not_confirmed` | `name` |
| `DELETE /api/automations/:id` | `not_confirmed` | `name` |
| `POST /api/databases/:id/properties/:propId/merge-options`, when rows use one of them | `not_confirmed` | `rows`, `from`, `into` (names) |
| `POST /api/pages/:id/move`, to another space | `not_confirmed` | `name`, `pages` (with those below it), `from`, `to` (ids), `public: true` when it gets public |
| `DELETE` and `PATCH /api/databases/:id/properties/:propId`, when values or used choices go | `values_present` | `rows` |
| `PUT /api/databases/:id/structure`, when linked columns go | `values_present` | `rows`, `names` |

Two others ask for it in their body: `POST …/properties/:propId/restore` (`409 rows_added` with `rows`, until `confirm: true`)
and the rewriting of a page with `keep` (`409 content_loss` with `blocks` and, in all, `total`, until `confirmLoss: true`).

Ids are UUIDs except opaque server-issued bulk operation identities. Dates are ISO 8601. The native [token allowlist](../apps/server/src/api-tokens.ts) and route schemas are authoritative for access and parameters; not every internal browser route is exposed to API tokens.

## Spaces and pages

| Request | What it does |
| --- | --- |
| `GET /api/auth/me` | The token's user. With `?places=true`, also `places`: the ids of their `home` page, the page the app opens with (`start`, if they chose one), their `inbox` and their `journal`, each only if there is one that the token reaches. Asking makes none of them. `defaultCurrency` is the currency (ISO 4217) of the currency columns they add without one in `config.currency`, also with a token; `PATCH /api/auth/me` (native session) changes it. |
| `GET /api/users` | The people you work with (`id`, `name`, `email`), for person columns and mentions: those who share a space or a page with you. Administrators get everyone. |
| `GET /api/workspaces` | The token's spaces, with your role in each (`viewer` with a read-only token). With `?members=true`, each also has `members`: who is in it, by `id` and `name`, those of its groups included. |
| `GET /api/workspaces/:id/pages` | Every page and database of a space (`id`, `parentId`, `kind`, `title`, `icon`, `position`…), with its settings: `fullWidth`, `compact`, `locked`, `font` (null for the server's default) and `description` (a database's, otherwise empty). `parentId` is null at the top of the space, also for a page that an earlier version left below a page of another space. Database rows are not listed: query their database. `dates=true` adds `updatedAt`. |
| `GET /api/pages/:id` | A page's details: title, icon, cover, `kind` (`page`, `database` or `row`), its space and parent, your role, breadcrumb. `"public": true` when a public link leads to it, its own or one of a page above (which, and its address, isn't told). With `?backlinks=true`, also `backlinks`, as the request for them below gives them. With `?comments=true`, also `openComments`, how many comment threads on it aren't resolved. |
| `POST /api/pages` | Creates a page: `{ "workspaceId", "parentId": null, "title", "icon"?, "fullWidth"?, "markdown"? }` (or `content`, see below). Without `fullWidth`, the token's user decides with their setting **Start new pages full width**, as for databases, rows and notes made with a token. A subpage gets a link at the end of its parent, unless `"linkInParent": false`. |
| `PATCH /api/pages/:id` | Changes `title`, `icon`, `cover` (`https://…` image, `/api/attachments/:id` image of this page (PNG, JPEG, GIF, WebP or AVIF), or `gradient:<name>`) and its `coverCredit`, `coverPosition`, `fullWidth`, `compact` (icon and title in one line, less space, denser widgets), `description` (of a database: the few lines under its title, up to 2000 characters; another page answers `400`), `locked` (a token that may write sets the lock and takes it off, too). While a page is locked, changes to its content, title, icon or cover (and, for a database, to its description, columns, views and templates) answer `423 Locked`. `font` (`sans`, `serif`, `mono`, `null` for the server's default, or the id of a font listed by `GET /api/fonts`) is taken too, locked or not; a font id the server does not have answers `400 bad_font`. So is `propertiesDisplay`, for a database row: how its properties are listed for everyone who opens it (`shown`, `collapsed`, `hidden`, or `null` for each reader's own choice); another page answers `400 not_a_row`. |
| `POST /api/pages/:id/move` | Moves it: `{ "parentId": "…" or null, "index"?, "workspaceId"? }`. `index` is its place among the other pages there that `GET /api/workspaces/:id/pages` lists, 0 for the first; without it, it goes last. A line holding only a link to it moves with it, from the old parent to the end of the new one. With `workspaceId`, it goes to another space with all its subpages (owners and editors of both spaces only; `parentId` must then be a page of that space, or null). Pages of other spaces that an earlier version left below it go to the top of their own space; only rows and synced blocks of the space it goes to stay, as its own again. The answer holds `moved`, how many pages changed their space, and `"public": true` when a public link leads to the page at its new place. |
| `POST /api/pages/:id/duplicate` | Copies a page or a database with all that is under it, right after it: `{ "page", "automations": { "added", "paused", "left" }, "leftOut"? }`. The automations you may change come along paused; unique constraints, forms, shares, public links, comments, history and recurrences don't. `leftOut`: see [Buttons written with a token](#buttons-written-with-a-token). With a token, one copy at a time (`429 copy_running`). A row answers `400 not_a_page`: see [Databases](#databases). |
| `DELETE /api/pages/:id` | Moves it to the trash, with its subpages. For a database row, automations that run when a row is removed run on it, as it was; the answer comes once they are done, or after 2 seconds. |
| `POST /api/pages/:id/restore` | Takes it out of the trash. It comes back at the root of its space when what it was in is in the trash itself. |
| `GET /api/workspaces/:id/trash` | The pages, databases and rows in the trash of a space that you may restore, the latest first: `{ "pages": [{ "id", "kind", "title", "icon", "deletedAt" }] }`. Not for read-only tokens. |
| `GET /api/pages/:id/backlinks` | Pages that link to it. |
| `GET /api/pages/all` | Every page and database you can read, with its space, `path`, author and dates. |
| `GET /api/pages/graph` | The same pages as `nodes`, and `links` between them: `child` (a subpage) or `link` (a link or mention in the content). With `?rows=1`, database rows are there too (`kind: "row"`), each a `child` of its database, with a `link` for each row a relation cell holds, and its `tags` (`"columnId:optionId"` of its select and multi-select cells). `tags` lists those columns and their options, to filter by. |
| `GET /api/pages/:id/history` | Its versions; `GET /api/pages/:id/history/:versionId` reads one. |
| `POST /api/pages/:id/history/:versionId/restore` | Restores an authorized version: its title, and of its content the blocks that differ. The others stay as they are, with their mentions and reminders. |
| `POST /api/pages/:id/history/:versionId/restore-block` (native session) | Puts one block of that version back, leaving the rest of the page as it is: `{ "path": [index] }` for a block at the top of the page, `[list, item]` for an item of a list. With `"replaces": { "versionId", "path" }` (the block it became in a later version), it takes that block's place when it is still in the page; otherwise it goes back next to the nearest block around it that is still there. Answers `{ "result": "inserted" \| "replaced" \| "already" }`. The page as it was before is kept in its history. |
| `GET /api/home` (native session) | `{ pageId, personalPageId, custom }`: `pageId` is the page that opens at start, the page or database you chose while you can still open it, otherwise your personal home page (`personalPageId`, made on the first visit). `custom` is true when the chosen page is in effect. `PUT /api/home` with `{ "pageId": "<id>" }` chooses the page or database that opens at start, `{ "pageId": null }` goes back to the personal home. The page must be one you can read, out of the trash, a page or a database and not a template (404 if you can't read it, 400 `not_a_start_page` otherwise). Guests can't use these routes. |
| `GET /api/inbox` | Your inbox (`pageId`, made on first use in your personal space) and the notes still in it (`items`, newest first). With a token, an account that has no inbox yet answers `404 no_inbox` instead of making it (`POST /api/inbox` makes it). |
| `POST /api/inbox` | Needs a token that reaches your personal space, and the space your inbox is in if you moved it, like the request above. Drops a note in it: `{ "text", "title"?, "url"? }`. Without a title, the first line of the text is the title; of a text that begins with a quote, a toggle, code or a table, its first words, and the text stays whole. Notes are subpages of the inbox: file one by moving it. |
| `GET /api/journal?from=YYYY-MM-DD&to=YYYY-MM-DD` | Needs a token that reaches your personal space, and the space your journal is in if you moved it. Your daily notes between two days (`days`: `date`, `pageId`, `title`), the nearest ones before and after (`before`, `after`), the journal page (`pageId`, made on first use in your personal space) and the template new notes start from (`templateId`). With a token, an account that has no journal yet answers `404 no_journal` instead of making it (`POST /api/journal/day` makes it). |
| `POST /api/journal/day` | Needs a token that reaches your personal space, and the space your journal is in if you moved it. `{ "date": "YYYY-MM-DD" }`: the note of that day (`page`), made if it doesn't exist yet (`created: true`), from your daily-note template when the token can read it. The date is the caller's: the server doesn't guess a time zone. `PUT /api/journal/settings` (native session) with `{ "templateId" }` (a page template, or `null`) chooses what new notes start from. |
| `GET /api/pages/templates` | Page templates; `POST /api/pages/:id/apply-template` with `{ "templateId" }` fills an empty page from one. A page that shows anything (text, an image, a divider, a database…) answers `409 page_not_empty`: a template never replaces content. |
| `GET /api/gallery` | The template gallery (`templates`: `id`, `source` — `builtin`, `server` or `space` —, `name`, `description`, `icon`, `contents`) and whether it is on (`enabled`). A token sees the template pages of its spaces only. |
| `POST /api/gallery/use` | `{ "id", "pageId" }` fills an empty page from a template of the gallery (`409 page_not_empty` otherwise, as above); `{ "id", "workspaceId" }` makes a new page at the top of a space. Optional `timeZone` (IANA; `400 bad_time_zone` if unknown) is the zone of the automations the template brings. Their schedules start that day and keep their length. `automations: "paused"` adds them all paused. They are always paused with a token, and for anything but a ready-made template. Of a template page of a space, only the automations you may change come along. Answers `{ "pageId", "automations": { "added", "paused", "left" } }`; `left` is how many stayed behind. Sharing a template with the server, template files and the gallery's administration stay out of a token's reach. |
| `GET /api/gallery/:id/file` (native session) | A template as a `.whispmind-template.json` file: a gallery template, or a page by its id. Its optional `automations` (at most 50, `{ id, databaseId, name, enabled, trigger, steps, conditions, timeZone }`) never hold webhook or open steps, `users` notify targets or weather conditions, and name only ids and option ids of the file. It holds only the automations the caller may change. For a page, the header `X-Whispmind-Routines-Left` says how many of its automations the file doesn't hold. `POST /api/gallery/import` (native session; a form with `file`, `workspaceId` and optional `timeZone`) makes a template page from such a file, older `.nootion-template.json` files included. Its automations are added paused, and it answers `{ "page", "automations": { "added", "paused", "left" } }`. A file whose relations (or their twin columns) or automations point outside the file, or whose schedule ends before it starts, is refused (an export never writes one). So is a file with more than 120,000 blocks and pieces of text (fewer when they are long or many of them have several styles or settings, more on a server with more memory than 512 MB): `413 template_too_many_blocks`, with `details.maxBlocks`. |

An `icon` is an emoji, or `icon:<id>` for an image uploaded in the icon picker: `GET /api/icons` lists them, and the image is at `/api/icons/<id>/image`.

## Page content

Pages and database rows have content. It is read and written as **Markdown**, or as the editor's JSON
(ProseMirror) for everything Markdown can't say.

| Request | What it does |
| --- | --- |
| `GET /api/pages/:id/content` | `{ "id", "title", "markdown", "content" }`. Includes what people are typing right now. `section=<heading>` gives only what stands under one top-level heading, named as for `PUT …/section`, with `from` (the place of its first block in the page) and `revision` (of this section alone). `headings=true` adds `headings`: the `level`, `text` and `offset` in the Markdown of each top-level heading. `trash=true` adds `inTrash`: the ids of the pages that it links to and that are in the trash. |
| `PUT /api/pages/:id/content` | Replaces the content: `{ "markdown": "…" }` or `{ "content": { "type": "doc", … } }`. The previous content stays in the page's history. As JSON, only the blocks that differ are written; the same content sent back changes nothing, `updatedAt` included. With `"expectedRevision"`, it answers `409 conflict` and writes nothing when the page isn't what it was then. Answers `{ "ok": true, "revision", "hiddenBlocks"? }`: `revision` is that of the content as it is now. For the buttons in it, see [Buttons written with a token](#buttons-written-with-a-token). With `"keep": true`, see [Rewriting without losing blocks](#rewriting-without-losing-blocks). |
| `PUT /api/pages/:id/section` | Replaces the blocks under one top-level heading, up to the next of the same or a higher level: `{ "heading", "markdown", "expectedRevision"?, "keep"?, "confirmLoss"? }`. Every other block stays. `expectedRevision` is that of the page, or that of this section (`GET …/content?section=`). |
| `GET /api/blocks/:blockId/place?page=:pageId` | Native sessions only: where the block of a link (`/page/:pageId#block-:blockId`) is now: `{ "pageId", "blockId", "syncedId"? }`, `syncedId` for the synced block of that page that holds it. 404 for whatever can't be read, and for what never was. 300 a minute per person. |
| `GET /api/blocks/:blockId/preview?page=:pageId` | Native sessions only: what a reference to that block shows: `{ "block": { "pageId", "blockId", "pageTitle", "pageIcon", "text", "type" } }`, the first 120 characters of its text. 404 as for `place`. 300 a minute per person. |
| `POST /api/pages/:id/content` | Adds at the end of the page, same body. With `"beforeBlankLine": true`, before the empty line kept at the end of the page (and in place of the only line of an empty page). With `"movedFrom": "<page id>"`, they count as moved from that page, which you may edit too and take them off yourself: links to its blocks (`blockId`) follow them, and linked databases keep their views. |
| `GET /api/pages/:id/linked-database-views` | Read authorized linked blocks, local views and content revision without initializing views. |
| `POST /api/pages/:id/linked-database-views` | Insert a linked database block and initial tab: databaseId, linkId, optional name/type/config/placement. |
| `POST /api/pages/:id/linked-database-views/tabs` | Add a tab: databaseId, linkId, requestId, name, type, optional config. |
| `PATCH /api/pages/:id/linked-database-views/tabs` | Patch one tab: databaseId, linkId, viewId, optional name/type/config, or `markImportReviewed: true` to clear an imported view's warning. |
| `GET /api/pages/:id/dashboard-widgets` | Discover authorized physical native database-backed widgets, including legacy paths and page revision. |
| `POST /api/pages/:id/dashboard-widgets` | Insert a typed widget: blockId, expectedRevision, config, optional placement. |
| `PATCH /api/pages/:id/dashboard-widgets` | Patch one typed widget: blockId, expectedRevision, partial config, optional legacyPath for explicit adoption. A `config.kind` of another kind in the same family changes the widget's kind (the answer adds `kindChange`; settings that cannot be carried need `confirmDrop: true`). |
| `GET /api/pages/:id/map-blocks` | The maps on a page (Map plugin): `{ "revision", "blocks": [{ "blockId", "path", "databaseId", "radius", "viewId" }] }`. `databaseId` is null for one you can't open, `viewId` for all rows. A synced block's page answers too, but takes no maps this way. |
| `POST /api/pages/:id/map-blocks` | Adds one: blockId, expectedRevision, databaseId, optional radius (0, 5, 20, 50, 100, 300), viewId (a view of that database: the map then shows only the rows the view keeps) and placement. `409 plugin_disabled` while the plugin is off. |
| `PATCH /api/pages/:id/map-blocks` | Changes one: blockId, expectedRevision, databaseId, radius and/or viewId, and path for a map without an ID. `"viewId": null` shows all rows again, and a new databaseId without one clears it. |
| `POST /api/pages/:id/blocks/delete` | Remove one block of the root or of a native column (or an empty column of a group of three): exactly one of blockId, linkId or path, with expectedRevision and `confirm: true`. The previous content is kept as a page version. |
| `GET /api/pages/:id/dashboard-layout` | Read authorized physical structural descriptors and canonical page revision without mutation. |
| `POST /api/pages/:id/dashboard-layout` | Create a native column group: blockId, columnIds (2–3 UUIDs), expectedRevision, optional widths, keepRow (side by side on a phone too) and root placement. |
| `PATCH /api/pages/:id/dashboard-layout` | Resize an existing native group: blockId, complete ordered columnIds (2–3), expectedRevision, and widths (fractions or null reset), keepRow or both; what is left out stays. |

Changes show at once to people who have the page open.

Markdown understood: headings (`#` to `####`, deeper ones as `####`), paragraphs, **bold**, *italic*, ~~strike~~, `code`, links, bulleted,
numbered and to-do lists (`- [ ]`, `- [x]`, nested by indentation), quotes, code blocks with their language (also in a
list, indented under the item), tables,
images (`![alt](https://…)`), dividers (`---`), highlighted blocks (`> 💡 text`, or `> [!note]` as GitHub and Obsidian
write them), toggles (`<details><summary>Title</summary>`, the content, `</details>`), `<u>underlined</u>` and
`==highlighted==` text, dates (`[Fri 8 Jan](date:2027-01-08)`, or with a time `(date:2027-01-08T09:00)`), and `<br>` for a line
break. `==` marks whole words only, so that `a==b` stays as it is; `\=` writes
the sign itself, and Markdown has no colour, so a highlight written this way is yellow. `[[Page]]` and `%%…%%` stay as they
are written. A date written this way is the one that `@` inserts in the app: a to-do with one shows in **Tasks** on that day. It
has no reminder, whatever words stand in the brackets are not kept, and a day there isn't (`2027-02-30`) stays text. Read, a
date says `[2027-01-08 09:00](date:2027-01-08T09:00)`; up to 6.6.0 it was `2027-01-08 09:00` alone, and a text that was read
then is still recognised. A person named in Markdown stays plain text and is told nothing. Links and images must point to `http(s)://`, `mailto:` or the
server's files (`/api/attachments/…`). Quotes, lists and toggles are read up to 20 levels within each other, and bold,
italic and other marks up to 10; what is nested deeper is kept as plain text. Pages, rows, sections and notes for the
inbox are all read this way, and so is the text that buttons and routines write. Imported Markdown files are read the same
way, and there `[[Page]]` is a link to an imported page and `%%…%%` a comment that is left out.

The Markdown of one request may make at most 30,000 blocks and pieces of text: a paragraph of plain text counts as two, a
list item or a table cell with its text as three, and each change of bold, italic or link adds one. Above that the request
answers `413` with `too_many_blocks`, and nothing is written: send the text in parts, or spread it over several pages.

### Rewriting without losing blocks

Markdown can't say everything a page holds: colours, columns, charts, buttons, files, mentions of people, reminders. A script that reads the
Markdown, changes a sentence and sends it all back would lose them. With `"keep": true` beside `markdown`, both requests that
replace content (`PUT …/content` and `PUT …/section`) look for each block of the page in the new text, by the Markdown it was
read as:

- A block whose Markdown comes back unchanged stays as it is stored, or moves as it is.
- A block that Markdown can say in full can be changed or left out freely. A link to a page stays one, within a sentence that
  changes too, as long as it keeps its address and title.
- A date goes along with a line that changes. One with a reminder holds more than Markdown says, and so does a date that comes
  back as words alone in such a line.
- A block that holds more answers `409 content_loss` when it is changed or left out, and nothing is written. The message names
  the blocks, and so does `details.blocks` (`type` and `preview`, at most 20). Send `"confirmLoss": true` to accept it.
- A block without any Markdown (a chart, a button, a table of contents) at the root of the page stays between its neighbours,
  with `confirmLoss` too. The answer lists those as `hiddenBlocks` (`type` and `path`); `POST …/blocks/delete` removes one.
- One within another block (in columns, a callout, a list) stays as long as that block does. When that block is changed or
  left out, the refusal says what it holds, in the message and as `hidden` in `details.blocks` (how many of each type), and
  `confirmLoss` deletes it too.

Only what differs is written, so people who have the page open keep their cursor. Some words of the Markdown ("Database",
"Drawing") are in the language of the request: read the page and send it back in the same language. Without `keep`, the content
becomes what the Markdown says and nothing else.

The content as JSON says all that a block holds, so nothing is lost by it and `keep` changes nothing: the page becomes what
was sent. Of that, too, only what differs is written. A block that comes back as it was read stays as it is stored, with its
mentions, its reminders and the comments on it; one that is moved is written anew as it was, and comments on it lose their
place. A block that is left out is deleted. What somebody wrote in the page since it was read is replaced as well, and stays
in the history. To be refused instead, send as `expectedRevision` the `revision` of the last answer, or that of
`GET …/dashboard-layout` asked for before the content (`contentRevision` in the MCP server's `read_page`).

### The editor's JSON

The JSON form takes the editor's blocks only (toggles, callouts, columns, dates, links to pages…); read a page's
`content` to see how they are written. Blocks indented under another one are a `nestedBlock` whose first block is that one;
a browser tab or a desktop app from before version 6.3.0 can't open a page that has some. Each block has to stand where the
editor can have it, or the content is refused with 400 `bad_content` and the reason: text, mentions and links to pages in a
line of text and never at the root, a `column` in `columns`, an item of a list in its list and with a paragraph first, a
`detailsSummary` of plain text and then a `detailsContent` in `details`, and at least one block, which may be an empty
paragraph, in a column, a cell, a quote or a callout. A `content` that isn't a list, such as a text, is refused, too: words
are `{ "type": "text", "text": "…" }` in a paragraph.

A date with a reminder keeps it only if the reminder is yours, except in a block that is
[sent back as it was read](#rewriting-without-losing-blocks). A person is
`{ "type": "userMention", "attrs": { "id", "userId", "name" } }`: they are told once per `id`, the mention being yours. All
stand in their Notifications; of those of one save at most 30, and of yours in an hour at most 120, are sent to them besides.
Restoring a version works the same way in the blocks that it brings back: their mentions that nobody was told of are yours,
and no reminder of somebody else comes back with them.

A synced block is `{ "type": "syncedBlock", "attrs": { "sourceId" } }`: the same blocks shown in several pages. Its
content lives in a hidden page of its own (kind `block`, under the page where it was made), read and written like any
page's (`/api/pages/:sourceId/content`), with the access of that page. In the Markdown of a page, synced blocks are
written out as their content, or as "No access to this content" when you can't read it. A copy of a page or a row, and
what is made from a template, holds that line instead of a block that somebody may have put there without being able to
read it (see [EDITOR.md](EDITOR.md#synced-blocks-the-same-content-in-several-pages)).

| Request | What it does |
| --- | --- |
| `POST /api/pages/:id/synced-blocks` (native session) | Makes a synced block in the page: `{ "content"?: [ …blocks ] }` (an empty line when missing). Answers `{ "id" }`; add `{ "type": "syncedBlock", "attrs": { "sourceId": id } }` to the content of the pages that show it. |
| `GET /api/synced-blocks/:id` (native session) | `{ "block": { "id", "host", "role", "locked", "content", "pages" } }`: where it lives, its content and the pages (you can read) that show it. 404 without access. |
| `GET /api/synced-blocks?q=` (native session) | Synced blocks you can read whose text or page title matches, latest first: `{ "blocks": [{ "id", "host", "preview", "updatedAt" }] }`. |

### Linked views, widgets and layout

These native routes operate on the physical host page and authorized sources, not arbitrary block JSON or rows. See [linked views](MCP.md#linked-database-views), [widgets](MCP.md#dashboard-widgets) and [layout](MCP.md#dashboard-layout) for exact identities, placement, matching retries, partial settings, role/lock rules and calculated rendering semantics. Insertion uses an unlocked host editor and source viewer; linked-tab editing follows native host/source ownership, widget patches require read access to all old/new sources. Read-only token writes are refused. Invalid input/reference 400, read-only 403, inaccessible 404, stale/conflicting/ambiguous identity or placement 409, locked host 423. Responses describe configuration and addresses, not evaluated chart/progress values or source rows. No relocation, generic block write or source mutation. Deleting a block needs the page's editor only; changing a widget's kind follows the same source rules as a patch.

## Databases

A database is a page of kind `database`; its rows are pages of kind `row`, with cell values and content.

| Request | What it does |
| --- | --- |
| `GET /api/databases` | Databases you can read, and `placeColumns`: whether columns for a place can be made (`{ "type": "plugin", "config": { "plugin": { "id": "map", "type": "place" } } }`, with the Map plugin on). |
| `GET /api/databases/:id` | Its columns (`properties`: `id`, `name`, `type`, `config` with select options, and, for those who may edit the database, `formerNames` where a column was renamed: its last names, the latest first), views, and all rows. |
| `GET /api/databases/:id?page=…&block=…` | The same database as shown in a linked view: `views` are those of the block `block` (its `linkId`) in the page `page`, made from the database's first view the first time. With `view` (a view ID, or empty for the first one), optional `shown` (1–500, default the view's `rowLimit`) and `tz` (the reader's IANA time zone), a table, list or gallery view with a `rowLimit` and no sub-items is answered as a slice: `rows` are its first `shown` rows after its filters and sorts (in a grouped table, the first `shown` of each group), `related` only what they link to, and `slice` gives `viewId`, `shown`, `total` (rows the view shows), `rowCount` (readable rows), `calcs` (its column calculations over all `total` rows) and, grouped, `groups` (by group key: `count` and `calcs`). A view whose filters, sorts or grouping read dates is sliced only when `tz` is the server's time zone. Other views get every row. |
| `POST /api/databases/:id/query` | Rows filtered and sorted, a page at a time (below). |
| `POST /api/databases` | Creates one: `{ "workspaceId", "parentId": null, "title" }`. |
| `POST /api/databases/:id/rows` | Adds a row: `{ "values": { … }, "icon"?, "markdown"?, "after"?, "today"? }`. Instead of `markdown`, `content` takes the editor's JSON, checked as for a [page](#page-content) before the row is made (both together answer `400`; a bulk item takes `markdown` only). `icon` (an emoji, the `icon:<id>` of an icon uploaded in the app, or `null` for none; at most 64 characters) replaces the template's icon. With `after` (a row id, or `null` for first), the row is placed right after that row instead of last. Columns the row doesn't name take their default value (see below); `today` (YYYY-MM-DD, the caller's own day) is what default dates count from, taken only within a day of the date in UTC (otherwise the server's day counts). A bulk item may carry `today`; it is not part of the item's fingerprint, so the same item sent again another day is replayed. A row added with a token starts without the database's default template when somebody may edit that template who can't edit the database; the answer then holds `"templateLeftOut": true` (a bulk item in its `bulkReceipt`, once: a replayed one doesn't say it again). A template named in `templateId` is always used. |
| `POST /api/databases/:id/rows/match` | The read half of an upsert: `{ "constraintId", "values": { … }, "icon"? }` answers which row holds the key that unique constraint reads from `values`: `{ "match": "none" }`, `"unchanged"` or `"changed"` (with `rowId`, and for `changed` the `patch` to send: the `values` as they were given, key cells left out), `"empty_key"`, `"ambiguous"` (several rows hold the key) or `"not_editable"`. Trashed rows and templates never match. Writes nothing; needs the editor role (400 `unknown_constraint` for a constraint the database doesn't have). The MCP tool `upsert_database_rows` then creates the row with `POST …/rows` or patches it with `PATCH …/rows/:rowId`. |
| `PATCH /api/databases/:id/rows/:rowId` | Changes cells: `{ "values": { … }, "icon"? }` (cells not named stay as they are; `null` empties one; an omitted `icon` keeps the row's icon, `null` clears it; a value is taken as on creation). With `expected` (`{ "<column id or name>": { "type": "status", "value": "<what you saw>" } }`) nothing is written unless these cells still hold that: `409 cells_changed` names the others in `details.changed`. Columns and options may be named here as in `values`; a column that isn't there is refused with `400 unknown_property`, one that is worked out (a formula, a rollup…) with `400 computed_property`, and one named twice with `400 ambiguous_property`. `type` may be left out. With `expectedRevision` (the `revision` of a row, below) nothing is written when the row was changed in any way since: `409 stale_revision`. `?previous=true` adds `previous`, what the cells that changed held before, in the form that `values` takes, and `revision`, that of the row now. |
| `POST /api/databases/:id/rows/:rowId/duplicate` | Copies a row (cells, content, subpages, files) right after it, without the links of a two-way relation to a database you can't edit. What stayed out is in `leftOut`: `links` names the columns of those links, `steps` and `columns` are as for a page. The answer to adding, changing or copying a row also holds `"automationsRan": true` when steps of the database's automations ran for the change before it was sent: other rows may have changed too, so read the database again if you show them. |
| `POST /api/databases/:id/rows/:rowId/move` | Changes the manual order of the rows: `{ "after": rowId \| null }` (`null`: first). Views without a sort show this order. |
| `POST /api/databases/:id/rows/delete` | Moves up to 1,000 rows to the trash: `{ "ids": [ … ] }`. Automations that run when a row is removed run on each row, as it was; the answer comes once they are done, or after 2 seconds. |
| `POST /api/databases/:id/rows/update` (native session) | Changes one column of up to 1,000 rows, as **Edit** does for the rows ticked in a table: `{ "ids": [ … ], "propertyId", "value", "mode"? }`. `mode` is `set` (the default; `null` empties the cells) or, for multi-select, person and relation columns, `add` or `remove`. Not for the title, files and sub-items. All rows are changed or none. The answer is `{ "changed", "stayed", "cells": [{ "rowId", "before", "after" }] }`, with `"automationsRan": true` as for a single row. To go back, send `{ "propertyId", "type", "back": <those cells> }` with the type of the column: rows whose cell no longer holds `after` are left as they are and counted in `stayed`. Not available to API tokens, which change rows one by one or with the MCP tool `update_database_rows`. |
| `POST /api/databases/:id/rows/apply-template` (native session) | Applies a row template to 1 to 100 rows that exist: `{ "templateId", "rowIds": [ … ] }`. Empty cells are filled, a missing title, icon or cover is set, and the content goes after the row's own. Columns that must stay unique, and those of sub-items and dependencies, are left alone. Answers `{ "applied", "skipped", "automationsRan"? }`; rows that are locked, in the trash, unknown or not yours to edit are skipped alike. `403 cannot_apply_template` when none could be, `400 template_too_large` when several rows would get more than 1,000 pages or 1 GB of files together, `429 template_running` while another call of yours for several rows runs, or one for the same row. Not for tokens: what a template brings (buttons, words of whoever wrote it) has rules of its own where nobody looks. |
| `POST /api/databases/:id/image-imports` | Copies images from addresses into existing rows: `{ "items": [{ "rowId", "url", "propertyId"?, "name"?, "operationKey" }] }` (1–100). Off until an administrator turns on the `imageImports` setting (Administration › Security; otherwise 403 `image_imports_off`). Each item runs with the caller's rights on its row and is reported on its own; see [MCP.md](MCP.md) (`import_images_from_urls`) for the rules, codes and replay. One call at a time and 20 calls a minute per token, or per person in the app (not per client address); refused to guests. |
| `POST /api/databases/:id/cover-imports` | Sets the covers of existing rows: `{ "items": [{ "rowId", "attachmentId" \| "url", "name"?, "coverPosition"?, "operationKey" }] }` (1–100, each row once, otherwise 400 `duplicate_row`). An `attachmentId` is an image attached to that row; a `url` is downloaded as `image-imports` does it, and refused per item with `image_imports_off` while image imports are off. Each item runs with the caller's rights on its row and is reported on its own; see [MCP.md](MCP.md) (`set_page_covers`) for the rules and codes. One call at a time per token or person, shared with `image-imports`, and 20 calls a minute; refused to guests. |
| `POST /api/databases/:id/properties` | Adds a column: `{ "name", "type", "config" }`. `PATCH`/`DELETE …/properties/:propId` change or remove one. With `"dryRun": true` in the body, `PATCH` changes nothing and answers `{ "dryRun": true, "rows", "cleared", "converted" }`: how many cells the change would empty for good and how many it would convert. `DELETE …?dryRun=true` (anything but `false` and `0`) deletes nothing and answers `{ "dryRun": true, "rows", "cleared", "alsoDeletes"? }`: how many rows, those in the trash included, hold a value, and the column that goes with it (sub-items, dependencies). Both are refused where the change would be. |
| `GET /api/databases?includeBulkContract=true` | Fresh authorized database list and bulk capability (no-store). |
| `POST /api/databases/:id/bulk-operation-ids` | Issues nonrenewable operation IDs for new bulk writes; no reservation. |
| `GET /api/databases/:id/bulk-receipt-capacity` | Advisory caller/database receipt counts; database viewer required. |
| `POST /api/databases/:id/bulk-receipts/status` | Read-only status of the caller's own receipts by `operationIds` (1–`maxItems`); database viewer required, allowed to read-only tokens; never reserves. |
| `GET /api/databases/:id/rows/:rowId` | Exact row read, including individually shared rows; opt-in file membership and revision. `role` is the reader's role on the row; `propertiesEditable` says whether they may also change the database's columns (editor of the database, which is not locked). `templates` lists the row templates of the database, its default one first, for who can open it. |
| `PATCH /api/databases/:id/properties/:propId` | Changes native property settings. `config` replaces them (an option it leaves out is removed, and cleared from the cells that used it; without `options`, the options stay as they are); `{ "pageVisibility": "always"\|"hideEmpty"\|"hide" }` changes only where the property shows on the pages of the rows and keeps the others as stored. `{ "description": text }` changes only what the property is for (1000 characters at most; `""` removes it), and `config` without a `description` keeps the one stored. `{ "optionOrder": [option id, …] }` changes only the order of the options of a select, multi-select or status property: the options stored are put in that order, an id it doesn't know is ignored, options it leaves out stay after the others, none is removed, and a status keeps its options by category. `{ "addOption": { "id", "name", "color"?, "group"? } }` adds one option to those stored, after the others (in a status, after those of its category `group`: `todo` when absent, `in_progress` or `done`); none is removed, and no cell changes. The answer's `option` is the one to use in cells: when the property already has an option with that id or that name (case and accents ignored), nothing is added and `option` is the stored one. `{ "updateOption": { "id", "name"?, "color"?, "group"? } }` changes one option and `{ "deleteOption": id }` deletes one, with the cells that hold it: no other option changes. An `updateOption` for one that isn't there answers `404 unknown_option`. `optionOrder`, `addOption`, `updateOption` and `deleteOption`: `400` with `type`, `config` or one another in the same request, and on other property types; `addOption` also when the property has 500 options. In a signed-in browser, where the pages of an older version of the app still send whole lists, an option that `config` leaves out goes only when nothing else is different; with a token, the list is taken as it is. |
| `PUT /api/databases/:id/properties/order`, `PUT /api/databases/:id/views/order` | Puts all columns, or all views, in a new order: `{ "ids": [ … ] }` (for views also `{ "viewIds": [ … ] }`), each of them exactly once (`400 incomplete_order` otherwise, and nothing changes). The views are all those of the database itself, or all those of one linked block. `config.icon` of a view (`PATCH …/views/:viewId`) is the icon of its tab: an emoji or `icon:<id>`, `null` for that of its layout. |
| `POST /api/databases/:id/properties/:propId/duplicate` | Copies a property as the last one of the database: `{ "name", "values"?: true }`; `values: false` leaves the cells out. The cells of row templates and of rows in the trash come along, and no automation runs. The copy of a relation is one-way and needs at least the `viewer` role on the related database; that of a `unique_id` numbers the rows anew; unique constraints are not copied. Made with a token or by a guest, the copy of a button has no `notify` steps. `400 title_duplicate` for the title. |
| `POST /api/databases/:id/properties/:propId/convert` | Converts a column's type with a mapping: `{ "type": "text"\|"number"\|"select"\|"multi_select", "mapping"?, "unmatched"?: "keep_as_option"\|"clear"\|"refuse", "confirm"? }`. Allowed: text → select or number, select → text or multi-select, multi-select → select, number → text. `?dryRun=true` (or `…/convert/preview`, allowed to read-only tokens) changes nothing and reports `targets`, `unmatched` (with row counts), `lossyRows`, `resultingOptions`, `dependents` (formulas and rollups, which block apply) and `views` (whose conditions are adapted, which needs `confirm`), plus `blocked`, the reason an apply would be refused. An apply keeps a snapshot (last five per column) in the same transaction. |
| `PUT /api/databases/:id/unique-constraints` | `{ "constraints": [{ "propertyIds": [1–3 ids], "caseInsensitive"?, "trim"? }] }` replaces the database's unique constraints (at most 5; text, number, select, URL, email or phone columns). `409 unique_duplicates` with `details: { groups, total }` while rows already share a value. The database read returns `uniqueConstraints`. A row write (`POST`/`PATCH …/rows`, bulk included) that repeats a value answers `409 unique_violation`. The message, in the caller's language, names the columns and the row that already has the value. `details` holds `{ constraintId, propertyIds, row }`, where `row` is `{ id, title }`, or null when the caller can't read that row. |
| `POST /api/databases/:id/properties/:propId/restore` | Puts back the latest snapshot (type, options, cells, and the view conditions the conversion adapted that nobody changed since). `409` when the type or options changed since (a new order of the same options does not count), or rows were filled in after the conversion (`{ "confirm": true }` clears them). |
| `POST /api/databases/:id/properties/:propId/merge-options` | `{ "from": [option], "into": option }` on a select or multi-select, each option an id or a name (case and accents ignored; a name shared by several options is refused, an unknown one is refused with the available options): moves the cells, removes the merged options and rewrites the views' filters, conditions and collapsed groups that named them, the conditions of its form, and what automations say of them: the `to` of the trigger, the conditions, `each` and `marks`; rows that wait for an OK get the target too. `409` while a formula or rollup reads the property and rows use a merged option. |
| `DELETE /api/databases/:id/properties/:propId` | Removes a property and its values in every row. The tool `delete_database_property` does it with checks before. |
| `PUT /api/databases/:id/structure` | Turns sub-items or dependencies on or off: `{ "subItems"?, "dependencies"? }`, each true or false. Off deletes their two columns with all links in them; with `?guard=removal`, as the tool `set_database_structure` asks for it, that is refused with `409 values_present` and the number of rows until `&confirm=true` is added, and with `409 property_in_use` while a calculation reads one of them. |
| `POST /api/databases/:id/templates` | Creates an empty row template. |
| `GET /api/databases/:id/simple-table?page=&block=&view=&tz=` (native session) | What a database block becomes with **Turn into a simple table**: `{ "title", "cells": [[text]], "own", "others" }`, the names of the columns first. Needs the `viewer` role on the database and `editor` on `page`, which must show it: as its own block, or as the linked one with the `linkId` `block`. `own`: the database is below that page, and you may delete it. `others`: it shows something of other databases, such as the titles of linked rows. `400 table_too_large` beyond 5,000 cells or a million characters. `POST …/simple-table` takes the same as JSON and answers the same, with the rows as they are then; it also notes in the page whose words they are, for the assistant, and is sent before the page gets the text. Not for tokens. |
| `PUT /api/databases/:id/default-template` | Sets/clears the default row template. |
| `POST /api/databases/:id/views` | Creates a native view. |
| `PATCH /api/databases/:id/views/:viewId` | Updates native view settings. Use `configPatch` for an atomic shallow merge or legacy `config` for replacement (mutually exclusive). `markImportReviewed: true` (alone or with other settings, applied last) confirms an imported view's current settings and clears its import warning (`importState` reads `converted`); nothing happens for a view that was not imported. Linked views take the same flag on `PATCH /api/pages/:id/linked-database-views/tabs`. |
| `GET /api/databases/:id/views/:viewId/rows/:rowId/preview?revision=…` | Streams the current selected original raster using fresh private session-scoped database evidence. Not available to API tokens or public pages. |
| `GET /api/databases/:id/views/:viewId/bodies?rows=a,b` | Bodies of 1 to 10 rows for a list or gallery view whose `bodyPreview` is set: `{ "rows": { "<id>": { "content", "truncated" } \| null } }`, editor JSON read live, cut to `bodyPreviewBlocks` for excerpts, synced blocks inlined only when readable. Missing, trashed, unreadable and other databases' rows answer `null`. |
| `DELETE /api/databases/:id/views/:viewId` | Removes a native view (the tool `delete_database_view`, which keeps the last one). |
| `GET /api/databases/:id/export` | Exports authorized database/view rows (CSV, or JSON with `format=json`). In CSV, a text that a spreadsheet would take for a formula has a `'` before it, which an import takes away again. With `format=whispmind`, a lossless zip that can be imported again (below). |
| `POST /api/databases/:id/export-urls` | A short-lived, single-use download address for the lossless zip, or with `format` for the rows of the database or a view (below). |
| `POST /api/databases/import` | Imports a lossless zip as a new database (below); `?dryRun=true` only reports. |
| `POST /api/databases/:id/import` | Adds the rows of a CSV file: `{ "csv", "createColumns"?, "createOptions"?, "columns"? }`, or `attachmentId` instead of `csv` for a file attached to a page you can read (at most 5 MB, `413 too_large`). At most 5,000 rows. `createColumns` and `createOptions` (both true if left out) make the columns and choices that aren't there, at most 5,000 new choices for a column (`400 too_many_options`, and nothing is added); `columns` (`{ "<header>": "<column id or name>" }`) says which column a header of another name stands for, and lines above the one with these headers are passed over. The answer is `{ "imported", "createdColumns", "ignoredColumns" }`, with a token also `linesAbove` (if there were any), `matchedColumns` (by header), `createdOptions` and `droppedValues` (by column, the latter `{ "count", "examples" }`) and `rowIds`. `?dryRun=true` answers what would come of it, without `rowIds`, and writes nothing. People are found by name or e-mail address among those `GET /api/users` gives you, with a token only those of the spaces it reaches. Needs the right to change the database's columns. What it brings counts as from outside for the AI assistant; `"own": true`, by which a person says in the app that they wrote it themselves, is refused with a token (403). A file that repeats a value a unique constraint forbids (against existing rows or within itself) is refused as a whole: `409 unique_violation` with `details: { groups, total }`. |

### Lossless export and import

`GET /api/databases/:id/export?format=whispmind` (viewer role) returns a zip in the format `whispmind-database/v1`, for keeping a database before a risky change. Zips made before the rename (format `nootion-database/v1`) still import, and `format=nootion` is still accepted for scripts written then. It holds two entries:

- `database.json`: `format`, `exportedAt`, the database (`id`, `title`, `icon`, `description`), `properties` (id, name, type and settings, in order; formulas and rollups as definitions only), `views` (the database's own, with their settings; a view that names a particular row through a relation identity filter is left out), `uniqueConstraints`, `files` (references to files in file cells: row, property, attachment id, name, size and SHA-256, never the bytes) and `counts.rows`.
- `rows.jsonl`: one row per line, `{ "id", "title", "icon", "position", "values" }`, with the stored cell values by property id. Relations name rows by id. Computed cells (formulas, rollups, creation and edit times and authors) are not stored: they are computed again. The text of a row's page and its cover are not part of this version.

Rows and relation targets the caller cannot read are left out, and so is what doesn't belong in a file or relation cell, as a desktop sync push can leave it: a cell that is no list is not in the file. Each export is audited as `export.database`.

`POST /api/databases/:id/export-urls` (viewer role; `{ "expiresInSeconds"?: 30 to 900, default 300, "format"?: "whispmind" \| "csv" \| "csv_semicolon" \| "json", "viewId"? }`) answers `{ "url", "method": "GET", "filename", "expiresAt" }`. Without `format` the file is the zip; the others are what `GET …/export` gives, for all rows or those of the view `viewId`. Asked for with a token, the address reaches no more than that token and ends with it. The address is single-use, expires, needs no session (the secret in it is the only credential, stored hashed and hidden from logs), and serves the export with the issuer's rights at that moment. Read-only tokens may ask for one.

`POST /api/databases/import` (`?dryRun=true` to only report) takes `{ "attachmentId", "workspaceId", "parentId"?, "title"? }`: the zip must first be attached to a page the caller can read (an upload address from `POST /api/pages/:id/upload-urls`, or the page's attachments), and the caller needs the right to create a database where it goes. It always creates a **new** database, never merges into an existing one, and gives new ids to its properties, views and rows; relations inside the file follow the new row ids. The answer is `{ "report" }` with `databaseId` (null on a dry run), `counts`, `relations` (`inside`, `outside`, `missing`, `oneWay`, `missingSamples`), `dropped` (`files`, `people`, `invalid`, `badLines`, `steps`, `choices`, `stepColumns`, `samples`) and `blocking`:

- A relation to another database that still exists keeps its rows by id and becomes one-way in the new database (the twin column of the other database is untouched). A relation to a database that is gone, or that the caller cannot read, blocks the import (400 `import_blocked` with the report in `details`).
- Relation cells that name rows which no longer exist, or that the caller cannot read, are left out and counted in `relations.missing`; they are never invented.
- Files are not restored (only references were exported); people who no longer exist, and values that do not fit their column, are dropped and counted.
- With an API token, the steps of button columns that reach outside the token's spaces are left out (see [Buttons written with a token](#buttons-written-with-a-token)): `dropped.steps` counts them, and `dropped.stepColumns` names their columns. The other steps of the button stay. `dropped.choices` counts the questions of their forms that took their choices from a column outside: they go on with the names stored with the button, and may be left without an answer when there are none.
- Views whose type or settings are not valid, and views that name a particular row through a relation identity filter (an export never contains one), are left out; `counts.views` is the number kept.
- A file that is not an export is refused with 400 `bad_export_file`. Limits: 200,000 rows, 500 properties, 200 views.

### Cell values

`values` is keyed by column id **or name** (any case). A select option may be given by its id or its name.

| Column type | Value |
| --- | --- |
| `title`, `text`, `url`, `email`, `phone` | `"text"` |
| `number`, `currency`, `percent` | `12.5` |
| `checkbox` | `true` / `false` |
| `date` | `{ "start": "2026-11-15", "end": null }`; with a time: `{ "start": "2026-11-15T09:00" }` |
| `select`, `status` | `"Done"` (option name or id) |
| `multi_select` | `["Urgent", "Home"]` |
| `person` | `["<user id>"]`, or the exact name of somebody in a space you both are in (within the token's spaces), in capitals or not, or `"me"`; one person may be given without the list. A name that several have answers `400 ambiguous_person` with those `people` in `details`. |
| `relation` | `["<row id>"]` |
| `file` | `[{ "id": "<attachment id>", "name": "bill.pdf" }]` |
| `created_time`, `last_edited_time`, `created_by`, `last_edited_by`, `unique_id`, `rollup`, `formula` | Read only. |

Rows read back have `values` keyed by column **id**, with option ids: `GET /api/databases/:id` (or the query's
`properties`) gives the names.

### Nested calculation semantics

Formula and rollup values are computed on read, not stored. Formula dependencies, including a formula that reads a rollup, may be evaluated through up to eight relation hops. Cycles are detected by native row/property identity; traversal also has a 32-active-computed-cell recursion limit and a 100,000-unit dependency-work budget per computed cell (property reads, relation members and page resolution). These bounds apply to native dependency resolution, not to the total number of rows or a guarantee of formula wall-clock latency. Existing formula language and serialization remain unchanged.

A rollup may target another rollup: the values of that rollup on the related rows are combined again with a count, sum, average, median, min, max or range (show original, latest, earliest and distinct values are refused there). The chain may be up to eight rollups deep; a loop is refused when the property is saved, and the error names the rollups involved. A rollup cannot target a relation.

Covers from a column: `config.cover: true` on a file column makes the first image (PNG, JPEG, GIF, WebP or AVIF, attached to the row) of each row's cell the `cover` of the row, in the rows of `GET /api/databases/:id`, `…/rows/:rowId` and `…/query`, and of its page: `GET /api/pages/:id` then names the column in `coverProperty` (`{ "id", "name" }`, otherwise `null`). Without an image, it is the cover set with `PATCH /api/pages/:id`, which stays as it was. Turning it on for one column turns it off for the others; other types and a copy of the column don't keep it.

Column default values: `config.default` of `POST`/`PATCH /api/databases/:id/properties`. A value as the cells hold it for text, number, currency, percent, select, multi-select and status (option ids), checkbox, url, email and phone columns; `{ "kind": "creator" }` for a person column (the person the row is added as); `{ "kind": "today", "plusDays": 0–365 }` for a date column. `null` or an empty value removes it. A new row gets it in every column that neither its `values` (a `null` given stays empty) nor its row template fill. Refused with `400 bad_default` when it doesn't fit the column (another type, an unknown option, a rule of another type) and with `400 default_unique` on a column a unique constraint reads; `PUT …/unique-constraints` refuses, the same way, a column with a default that is not already unique. Options removed by the same change drop out of the default. A `PATCH` that changes `type` keeps the `config.default` sent with it when it fits the new type and refuses a new one that doesn't (`400 bad_default`); without a `config`, or with the one stored until now that no longer fits, the default goes. A stored default that is not well-formed, no longer fits, or sits on a column a unique constraint reads (as an imported database file can leave) is ignored when rows are added and dropped at the next change of the column's settings; it never blocks that change, nor keeping the constraint. CSV import, Notion import and the desktop sync don't apply defaults.

Rollup options: `rollupFilter` (a filter rule or a filter group, the same shape as view filters, without relation identity operators) keeps only the related rows that match (options of a select, multi-select or status condition may be given by name, as in `query`: they are saved as ids, and a name no option has is refused with `400`); formula and rollup columns of the related database can be filtered on. `latest_value` and `earliest_value` return the target value of the related row with the latest or earliest `rollupDateProperty` (a date, created/edited time, or a formula or rollup returning a date); rows without that date are skipped and the first row in relation order wins a tie. `unique_values` lists each distinct value once. Properties a rollup filters on or orders by cannot be deleted while it uses them. `POST /api/databases/:id/query` also returns `rollupTargets` (the property each rollup reads, to name the options a list rollup shows) when the database has a rollup.

Formula helpers: `coalesce(a, b, …)` returns the first non-empty argument (or empty); `ifEmpty(value, fallback)` returns the fallback when the value is empty; `divide(a, b)` returns empty when either side is empty or the divisor is zero, while the `/` operator keeps its division-by-zero error. A type error raised while reading a column through `prop()` names that column. Formulas may set `formulaFormat: "percent_ratio"` to show a ratio as a percentage (0.25 shows as 25 %); `percent` keeps the 0–100 scale.

A configured rollup whose dependency fails returns null rather than a partial or zero result; a formula reading that failed dependency returns its existing error result. Unconfigured rollups remain empty, and a valid sum over an empty relation remains zero. Native authorization applies at every hop. Evaluating a configured relation to an unavailable database fails uniformly, even if its stored membership is empty; it is not a valid empty relation. Direct relation readback still redacts unavailable memberships to null, without exposing target details; authorized relation membership retains historical live-row filtering. Direct relation metadata is not expanded into a transitive catalogue. Conditional database refresh includes readable nested dependency databases; if the bounded dependency fingerprint is incomplete (more than 128 databases), a stale 304 is not served.

### Query

```json
POST /api/databases/:id/query
{
  "filters": [{ "propertyId": "Status", "operator": "is", "value": "To do" }],
  "filterMode": "and",
  "sorts": [{ "propertyId": "Due", "direction": "asc" }],
  "limit": 100,
  "cursor": null
}
```

All fields are optional. `viewId` uses a view's filters and sorts instead. `search` (up to 200 characters, more answer 400) then keeps the rows where every word is found in the title, in a text, URL, email or phone cell, or in the name of a chosen option, case and accents ignored, as the search box of a view does; numbers, dates, people, files, linked rows, rollups and formulas are not searched; columns left out with `columns` are searched all the same. It also narrows `calc`, `measures` and `groupBy`; a text of only spaces keeps every row; send it again with a `cursor`. Columns are named by id or name. One of the `filters` sent that can't be applied is refused with `400`: `invalid_filter` when the operator isn't one of the column's (`details.operators` lists those) or the value has another form (`details.takes`: `value`, `number`, `day`, `range` or `period`), `unknown_option` when it names a choice there isn't. A view's saved filters and format rules may also name select, status and multi-select options by name; the server stores their ids.
The answer is `{ "rows", "total", "nextCursor", "properties", "people", "related" }`: pass `nextCursor` (opaque; it
resumes after the last row returned) as `cursor` for the next rows, until it is `null`. Numeric offsets are still accepted.
`calc` (`{ "propertyId": id or name, "fn": "sum" }`; `propertyId` null with `count_all` counts rows) answers `{ "total", "calc" }` instead of rows: one calculation, as a table's column calculation, over all the filtered rows (`calc` is null when there is no row, 400 `bad_calculation` when the column cannot compute it; a formula or a rollup is typed by its results, and when no row gives one a formula takes every calculation and a rollup those of what its function returns); `limit`, `cursor`, `sorts` and `columns` are then ignored. `columns` (ids or names) limits the properties and values returned. With `groupBy` (a property id or name) the answer is
`{ "total", "groupBy", "groups": [{ "value", "label", "count" }], "truncated" }` instead of rows; `limit`, `cursor`,
`sorts` and `columns` are then ignored. `measures` (1–5 items `{ "propertyId": id or name, "fn" }`, the calculations of
`calc`, not together with it) adds each calculation to every group (`"measures": [{ "propertyId", "fn", "result" }]`,
`result` null when the group has no row or when its formula or rollup results cannot compute it; 400 `bad_calculation`
when a column cannot compute it) and a
`"totals": { "count", "measures" }` over the distinct matching rows (a row in several groups through a multi-valued
cell counts once there); without `groupBy` the answer is `{ "total", "totals" }`. `limit` goes up to 1000. A
read-only token can query.

Operators, by column type:

| Type | Operators | `value` |
| --- | --- | --- |
| text, url, email, phone, title | `contains`, `not_contains`, `is`, `is_not`, `starts_with`, `ends_with` | text |
| number, currency, percent, unique_id | `eq`, `neq`, `gt`, `lt`, `gte`, `lte` | number |
| date, created/edited time | `is`, `before`, `after`, `on_or_before`, `on_or_after` | `"2026-11-15"`, or `today`, `tomorrow`, `yesterday`, `one_week_ago`, `one_week_from_now`, `one_month_ago`, `one_month_from_now` |
| date | `within` | `past_week`, `past_month`, `past_year`, `next_week`, `next_month`, `next_year` |
| checkbox | `checked`, `unchecked` | none |
| select, status | `is`, `is_not` | option name or id |
| multi_select | `contains`, `not_contains` | option name or id |
| person, created_by, last_edited_by | `contains`, `not_contains` | user id, exact name as in a cell, or `me` for you; a name nobody has answers `400 unknown_user` |
| relation, file | `contains`, `not_contains` | text found in a linked row's title or a file's name |
| relation only | `contains_id`, `not_contains_id` | exact native target row UUID |
| all | `is_empty`, `is_not_empty` | none |

#### Exact relation membership

Use `contains_id` and `not_contains_id` only on a relation property, with one live target row UUID from its configured database. The target need not already occur in the relation. Negative membership includes empty relations. The legacy title/filename operators remain unchanged. A missing, malformed, deleted, wrong-database or inaccessible reference fails the entire query, including OR branches and pagination, rather than becoming an empty or unrestricted result. Saved view writes use property IDs; an inaccessible saved identity is projected as `value: null`, not silently removed. Repair or remove the rule explicitly; do not write back a redacted configuration.

Native single-space sync of relation-identity views (GET /api/sync/:workspaceId/changes and POST /api/sync/:workspaceId/push; attachment bytes use PUT /api/sync/:workspaceId/attachments/:id) requires explicit peer support (`relationIdentityFilters=1` on pull, echoed as `true`, and `relationIdentityFilters: true` on push). Without it, a batch that holds such a view is refused as a whole (`400 relation_identity_sync_unavailable`) and the cursor doesn't advance; upgrade the peer. Legacy-only batches keep their existing contract. With it, no single view stops a space. The view goes as it is, never redacted, also when the row it names is in the trash or deleted for good, or comes with a later batch: each side then says that its condition can't be used until the row is restored or the condition changed. When the row, its database or the linked host belongs to another space, or can't be read by whoever syncs, a pull leaves out that view alone, and so does the desktop app when it pushes. A push that writes over or deletes such a view on the server, or one in a locked page, leaves it as it is and takes the rest: the answer stays 200 and `applied` doesn't count it. Previously downloaded offline data isn't revoked.

Both routes also take the kinds of block that the peer knows, as a number (`contentVersion` on pull and push; the answer to a pull has the server's). A pull that would bring, or a push that would change, a page with a kind that the peer doesn't know is refused as a whole with `426 app_outdated`, and the cursor doesn't advance. Without the number it counts as 1, what apps up to 6.2.5 know. See [DESKTOP.md](DESKTOP.md#sync).

A file sent with `PUT /api/sync/:workspaceId/attachments/:id` waits for the push that adds its attachment: the next one by the same person to the same space, with any token of theirs that covers it. A push takes no file that somebody else sent, or that its own person sent to another space; without a file, the attachment is left out (the answer stays 200 and `applied` doesn't count it) and can be pushed again once the file is there. It is left out in the same way when somebody else brought its id to the server first, with a pushed page that names the file or by sending a file, up to 7 days before: always from a push to another space, and from one to the same space while a different file of theirs waits. A file that no push takes is removed after 7 days. The answer to the upload is the same whether or not an attachment with that id exists, and one that exists keeps its file. An id in a push that isn't well-formed text is refused with the whole push (`400 invalid_input`).

### File property readback

`POST /api/databases/:id/query` accepts optional `includeFileProperties: true`.
For each authorized returned row it adds `fileProperties`, keyed by native
file property ID, with `{ name, files }`. Each complete ordered array contains
only `{ id, name }` pairs from the stored cell whose attachments belong to that
row; empty cells are `[]`. Native file value validation (at most 50 entries,
UUIDs and 255-character names) also applies. Invalid or unavailable membership
is `null` for the entire affected cell. A stored cell that isn't a list at all reads as empty, so it gives `[]`, and
entries without a text `id` and `name` are left out. This opt-in projection does not replace existing native
row values, expose upload inventory or change default REST responses.

`GET /api/databases/:id/rows/:rowId` is the existing exact row read, requiring
viewer permission on the row, not necessarily its database. It accepts optional
query parameters `includeFileProperties=true` and `includeRowRevision=true`
to add the same file projection and the existing opaque guarded-update revision
(the latter for actual rows, not templates). Both use the original scoped
bearer and native permissions. See [MCP file handling](MCP.md#file-properties-and-attachments).

### Bulk row receipts

Existing POST rows and PATCH row routes accept token-only `bulkOperation: {operationId, expectedRevision?, conflictPolicy?}`; create accepts values, an optional `icon` (an emoji or an uploaded icon's `icon:<id>`, replacing the template's; `null` for none) and optional Markdown; update accepts values, an optional `icon` (omitted keeps it, `null` clears it) and the guard. The icon is part of the receipt's digest, so the same identity with another icon is a conflict. Each attempted item is one native authenticated request, including replay. Native scope, roles, locks and limiter apply. Opt-in responses carry compact bulkReceipt (and row.id when authorized); defaults remain unchanged. Query and exact row read may return opaque revision. See [MCP bulk behavior](MCP.md#bulk-rows-and-receipts) for discovery, guards, statuses, bounds and retry.

Fresh `GET /api/databases?includeBulkContract=true` returns the authorized list plus bulkContract, Cache-Control no-store. POST bulk-operation-ids takes bounded `{targets:[{kind:"create"},{kind:"update",rowId}]}`, returns ordered nonrenewable IDs/version/advisory expiresInMs and requires write token plus current native database/row editor. No row/reservation is created. Writes accept canonical V2 IDs or normalized retained legacy UUIDs only. Absent legacy, retired, wrong-scope/invalid ID or closed admission => typed 409; malformed encoding => 400. Never use a fresh UUID in V2.

The capacity endpoint exposes only caller/database counts and advisory available, not instance occupation. Native **administrative session only**, not API/OAuth tokens or MCP:
- `GET /api/admin/bulk-receipts`: aggregate counts.
- `POST /api/admin/bulk-receipts/compact`: confirm:true, at most one audited 250-row batch when explicitly enabled.
- `POST /api/admin/bulk-receipts/close-unknown`: exact user/database/operation reference, reason (outcome_unverifiable or partial_effects_reconciled), acknowledgeUnknownEffects:true, priorExecutorStopped:true; requires current native editor access and a prior stopped boot. No automatic closure, row mutation or external effect.

Additive migrations 0051/0052 preserve legacy receipts. New absent UUIDs are irreversibly refused after transition. See [receipt lifecycle](BULK_RECEIPTS.md) for capacity, retention, unknown closure, native deployment and recovery limits. No operation authority follows from documentation.

## Files

| Request | What it does |
| --- | --- |
| `GET /api/pages/:id/attachments` | Lists the page's attachments, oldest first: `{ "attachments": [{ "id", "filename", "mimeType", "size", "url", "createdAt" }] }`. Needs read access. |
| `POST /api/pages/:id/attachments` | Uploads a file (`multipart/form-data`, field `file`): `{ "attachment": { "id", "filename", "url" }, "sha256" }`. The name is kept without a folder path, control characters or the marks that change the reading order of text, and the answer gives it as kept; a name with nothing left becomes `file`. It is not shown in the page until its `url` is put in the content (`![photo](/api/attachments/…)`), a cover or a file column; `?insert=true` appends it to the end of the page instead: an image (PNG, JPEG, GIF, WebP, AVIF) as an image block, a video (MP4, WebM) or a sound in a player, any other file as a file block (not for databases, 400). A file is told by its type or, sent without one, as `curl -F` sends most and Python's `requests` all, by the end of its name. A file that nothing shows is deleted on its own about 7 days after it was uploaded, unless an administrator turned that off (see [EDITOR.md](EDITOR.md#deleting-a-file)); until then it is listed among the page's attachments. A locked page refuses it (423). |
| `POST /api/pages/:id/upload-urls` | Issues a single-use upload address for an editor of the page (optional `expiresInSeconds`, 30–900, default 300; optional `insertIntoPage`, fixed at issuance, appends the uploaded file to the end of the page in the same block as `?insert=true` does): `{ "url", "method", "field", "maxBytes", "expiresAt" }`. `POST` one file to `url` (`multipart/form-data`, field `file`) with no other credential: the answer is the same, and so is the rule above for a file that nothing shows. The address works once, and the server accepts 30 uploads a minute per client address (`UPLOAD_RATE_LIMIT`); each person may hold 20 unused addresses (`UPLOAD_URLS_MAX`); unknown, expired and used addresses, and ones whose issuer lost edit access, all answer 404. One asked for with a token reaches no more than the token does and ends when that is revoked; the file, and the version of the page it makes, carry the token's name. It is meant for command-line clients: a cross-origin browser request is refused. Read-only tokens cannot issue one. |
| `GET /api/attachments/:id/text` | The text that was read from the file for the search: `{ "attachment": { "id", "filename", "mimeType", "size", "pageId" }, "status", "text", "cut" }`. `status` is `done`, `pending` (not read yet, or the server lacks the tools for it), `unsupported` or `failed`; `text` is null unless it is `done`. At most 200,000 characters are kept (`cut` is true at that length), and of a scan the first 20 pages. Needs read access to the page. |
| `GET /api/attachments/:id` | Downloads it (`?download` to save it under its name). With `FILES_S3_REDIRECT`, the answer is a redirect to the bucket, unless `?noredirect` asks Whispmind to send the file itself, as the PDF viewer does. |
| `DELETE /api/pages/:id/attachments/:attachmentId` | Deletes an attachment of the page for good, with its file: `{ "ok": true, "deleted": { "id", "filename" } }`. Needs edit access; a locked page refuses it (423). While anything still uses it, it answers `409 attachment_in_use`: a page, trashed ones included (its cover or icon, its content, what is being typed right now included, a file cell), a mini-site, a template, a comment…, naming the pages you can see. Saved versions are not checked. In the desktop app, a space kept in sync with a server refuses it (`409 file_space_synced`). Guests are refused (403). 30 a minute per token, or per person in the app (`429`). |
| `DELETE /api/attachments/:id` | What **Delete file** does in the app: deletes the file for good, its row (with its PDF highlights) and stored file (an editor of its page; `423` while the page is locked). `?page=<id>`: the page you delete it from (an editor of it too, unlocked), whose blocks and file cells showing it go with it. Answers `{ "deleted": true, "blocks", "cells" }`, or `409 file_in_use` while anything else still shows it, with `"pages": [{ "id", "title", "trashed" }]` (those you can see) and `"elsewhere"` (other uses, counted). Older versions of pages don't count. Refused to guests (403) and to API tokens (403 `token_not_allowed`: use the request above); `409 file_space_synced` as above; 30 a minute per person. When a row's file cell loses the file, its automations run as for any change of the cell. Files nothing has shown for 7 days are deleted on their own, unless an administrator turned that off (see [EDITOR.md](EDITOR.md#deleting-a-file)). |

Highlights in attached PDFs (`/api/attachments/:id/pdf`, `/api/attachments/:id/highlights` and
`/api/pdf-highlights/…`, see [reading and annotating PDFs](EDITOR.md#reading-and-annotating-pdfs)) belong to the web
interface: a token doesn't reach them (`403 token_not_allowed`), nor starts a comment thread on one (see
[Comments](#comments)). The same goes for what the app asks about a linked file (`GET /api/attachments/:id/info`) and
for renaming a file (`PATCH /api/attachments/:id` with `{ "filename" }`, for the editors of its page).

## Automations

"When something happens to a row, on a schedule, or by hand: run steps." The app calls them **routines**, and
[ROUTINES.md](ROUTINES.md) is their guide. Steps are the same as buttons' (see the `ButtonStep` type in
`packages/shared/src/buttons.ts`), without "open". An automation belongs to a database, or to one person alone (a
*personal* one, whose `databaseId` is `null`). It runs as its owner, the person who last saved it, and what it changes
doesn't set off other automations.

An automation saved with a token runs as you, but only within the token's spaces, whoever sets it off: what it reads,
calculates and writes in another space fails, and the step with it, as if you couldn't open that yourself. Its steps may
therefore only name databases, pages and templates in the token's spaces, and only calculate (`{{calc.<view>…}}`) over views of databases in
them. Nor may a `{{= formula}}` or a calculation take a value over a relation from a database outside them: through a
relation or rollup column, a formula that reads one, or the conditions of the view. And a step that adds or changes a
row may only fill in a relation whose database is in them, which takes the right to edit there when the relation is
two-way, as its linked rows change too. A column that a step calls by a former name counts too, since the steps still
read it. Anything else is answered with 404.
The same is checked when a token saves an automation somebody else set up, which takes it over (renaming it counts),
and when it turns one on.

For this check, relations are followed only into databases that you can open, and a formula that itself follows one into
a database you can't open is refused. The columns that a formula reads of related rows are matched by their names, so a
column of the same name in another database that you can open and the token doesn't cover can be enough for the 404,
although it has no part in the value. One in a database you can't open has no effect. A token for both spaces, or the
app, saves the automation.

The automation keeps to these spaces until it is saved again: in the app, which gives it all of your rights and says so
before, or with another token, whose spaces take their place. Pausing it and turning it on change nothing about it. When
its database, or a page it writes to, is moved to another space, its runs fail and say why. One that a token's template or
copy brings keeps to the token's spaces as well, and so does a copy of one that was set up with a token; made in the app,
the copy also reaches the space it is put in. `GET /api/automations/:id` names the spaces in `limitedTo` (those you are
in; `null` for all that its owner reaches).

What this doesn't hold: an automation that a person saved in the app, one that was saved with a token before Whispmind
6.4.0, and a button, which runs with all of its presser's rights. The check of their steps looks at the columns and views
as they are at that moment. A token that may edit a database can afterwards change a formula column or a view's conditions
that such an automation already reads, or rename columns so that a formula in a step reads another one, and thereby have it
follow a relation into another space. The next run then writes a value from there, and where it writes it into the token's
spaces, the token reads it, although it can't open the other database. A routine that runs when a row changes, the token
sets off itself by changing one. The same goes for a button that reads such a column, once a person presses it in the app
(a token can't press one). This takes a relation that leads there, which a sync push can add by your own role, and an
owner or presser who can open the other database. The rule for
[values from other databases](BUTTONS.md#values-from-other-databases) still holds, but it looks at people, not at tokens.
So a token that may write is not wholly held inside its spaces: give write access only to a script or an agent that you would
trust with what you can open yourself, or make the token read-only.

### Buttons written with a token

A button runs with the rights of whoever presses it. One written with a token is therefore held to the rules above, those
of an automation: its steps only name, calculate over and link to what is in the token's spaces. This is checked for a new
page with `content`, for `PUT` and `POST /api/pages/:id/content`, and when a button column is added or its settings are
changed. Anything else is answered with 403 `button_out_of_scope`, and nothing is written. The answer is the same whether
what a step names is outside the token's spaces or doesn't exist, and also for a step in a page's content that the server
can't read. Any other setting of a button that can't be read (an unknown kind of question, a question without a name) is
refused with 400 `bad_content`, and the message names its place (`button "Book": form.fields.0.type`), unless the page has
that very button already. A button sent without an `id`, or with the one of another button, is given its own. A
`{{= formula}}` reads the columns of a row only in a button column and in the page of a row. The same goes
for a question of the button's form that takes its
[choices from a column](BUTTONS.md#choices-from-a-column) (`source`: `{ "databaseId", "propertyId" }`): the column is in
the token's spaces, and so are the rows that a relation leads to.

Steps that the same page or column already has, all of them and unchanged, may be written back, so that a script can
change the rest of a page in which a person set up a button. The button's label, color and form may change with them; a
question that takes its choices from elsewhere stays only with these steps and under its name. In a button column this
also goes for steps that notify people, which a token can't write otherwise (403 `notify_token`). In another page or
column the same steps are checked like new ones.

`POST /api/databases/import` leaves such steps out instead, and says so in its report. A question with choices from
elsewhere goes on with the names stored with the button. The copies that a token makes leave both out in the same way:
`POST /api/pages/:id/duplicate`, `POST /api/databases/:id/rows/:rowId/duplicate`, and `POST /api/gallery/use` with a template
page of a space. Their answer then holds `"leftOut": { "steps", "choices"?, "columns" }`: how many steps and how many
questions with such choices, and the names of the button columns that had some of them. `POST /api/pages/:id/apply-template`
leaves them out, too, and so does a copy that a recurring template or an automation makes later, when it was set up with a
token. What a person set up for every new row, or for every daily note, keeps such steps and choices: the template of the
database that the row is added to, and the one chosen for the journal. A token may write steps that call a webhook or
open an address, as in an automation.

Not checked are buttons that were written before Whispmind 6.3.4, those that come from a ready-made template or one shared
with the whole server, with the copy of a column or with an older version of a page put back, and those of a sync push
(`POST /api/sync/:space/push`), which brings the buttons that a person set up in the desktop app. Any token that may
write in a space can push to it.

### Who may do what

| | See it whole and change it | Pause it | Turn it on, run it by hand | Delete it |
| --- | --- | --- | --- | --- |
| A personal one | its owner | its owner | its owner | its owner |
| One of a database, `access.edit` is `"owner"` | its owner | its owner and the database's editors | its owner | its owner, and who has full access to the database |
| One of a database, `access.edit` is `"editors"` | the database's editors | the database's editors | its owner | the database's editors |

- A personal automation doesn't exist for anyone else (404), administrators and your own tokens included. One of a
  database is listed for everyone who can read the database, and doesn't exist for the others: 404 never tells which.
- **Saving someone else's automation takes it over**: from then on it runs as you, `access.edit` is `"owner"`, and the
  rules below are checked against you. Runs that wait for its AI step end, and results that wait for an OK are dismissed.
  Pausing never changes whose it is.
- To change it, turn it on or run it, its owner must still be able to edit its database. If not, they may only pause and
  delete it.
- Someone who may not change an automation gets the **reduced view** of it: its `name`, `enabled`, `pausedReason` and
  `access`, the `type` of its trigger, of each condition and of each step, and for each run `id`, `at`, `status`, `reason`,
  `durationMs` and `outcome`. All else is left out or blank: instructions, sources, places, recipients, texts, values,
  addresses, the time zone, the row and the error of a run. The owner's name is blank when they don't know that person.
- **Tokens** list the automations of a database, create, change, pause, turn on and delete them, as far as their user may
  and their spaces go. The routes marked (native session) are closed to them (403 `token_not_allowed`). A token with
  read-only access gets the reduced view, whoever made the automation.
- **Guests** reach the automations of a database shared with them, as their role on it says, without steps that notify
  people or ask an AI. They have no personal automations (403 `guest_forbidden`).

### Requests

| Request | What it does |
| --- | --- |
| `GET /api/databases/:id/automations` | The database's automations, `{ "automations" }`, each with its latest `runs` (5 by default, `?runs=20` for all kept: up to 20 older ones that failed in the last 7 days come after them): whole, or the reduced view. Needs read access. |
| `POST /api/databases/:id/automations` | Creates one: `{ "name"?, "enabled"?, "trigger", "steps", "conditions"?, "timeZone"?, "access"? }`. Needs the "editor" role. Answers `{ "automation" }`. Without `enabled`, it starts off when it asks an AI, tells anyone but its owner or calls a webhook, and on otherwise. With an optional `id` of your choice (a random UUID, version 4, in lower case; 400 otherwise), here and for a personal one, the request is safe to send again: a repeat answers your automation as it is stored and changes nothing, and an id that any other automation has is refused (409 `id_taken`). |
| `GET /api/automations` (native session) | Your own automations, personal ones and those of databases you can still read, 50 at a time: `{ "routines", "refs", "nextCursor" }`. `?cursor=` with `nextCursor` gives the next ones; it is `null` after the last. Those that need a look come first (paused by Whispmind, a last run that failed or was missed, a result that waits for you), then by name. With `?database=<id>`, all those of a database you can read; guests may ask for this one only (403 `guest_forbidden` without `database`). 404 for a database you can't read, 400 `invalid_input` for a cursor that isn't one. |
| `POST /api/automations` (native session) | Creates a personal one, with the same body. Its trigger is `schedule` or `manual`; nothing of it may need a row, a current page or a column (400 `needs_database`). Not for guests, nor for plugins (403). |
| `GET /api/automations/:id` (native session) | One automation: `{ "automation", "can", "reduced", "nextRunAt", "refs" }`, with `?runs=` as above. For its owner, and for whoever can read its database. |
| `PUT /api/automations/:id` | Replaces it (same body). `enabled`, `access`, `conditions`, `timeZone` and the `alsoAt` of a schedule stay as they are when left out. Saving it with `"enabled": true` clears `pausedReason`. 404 for people who may not change it. |
| `POST /api/automations/:id/enabled` | `{ "enabled": false }` pauses it. `{ "enabled": true }` turns it on, for its owner only (409 `not_owner`): that clears `pausedReason` and checks it as saving does (see the saving rules below). A schedule turned on doesn't make up for the times that came while it was off, except in the last ten minutes. |
| `POST /api/automations/:id/run` (native session) | Runs it once, now, for its owner only (403 `not_author`, administrators included), even while it is off. Its trigger must be `schedule` or `manual` (400 `not_scheduled`), and a schedule is not changed. Answers `{ "automation", "run": { "id" } }` when the run is done, or after 2 seconds; the run is then in the run log as `queued`, `running` or `waiting`. `run` is `null` when nothing was started. A run whose result has to wait for your OK ends as `held`. With `{ "runId" }`, does one of its failed or skipped runs again, whatever the trigger, on that run's row and under an id of its own: 400 `not_failed` for any other run, 400 `row_gone` when the row can't be used any more, 404 for an unknown run. With `{ "trial": true }`, and `"rowId"` if you like, [tries it](#results-that-wait-and-trials) without changing anything: 400 `no_trial` for one that can't be tried, 400 `no_row` when there is no such row, or none at all. 6 a minute. |
| `GET /api/automations/:id/holds` (native session) | The results that wait for your OK, the latest first: `{ "holds" }`. For its owner only: 404 for anyone else, whatever their role. |
| `POST /api/automations/:id/runs/:runId/apply` (native session) | `{ "seen" }`, from the hold you looked at. Applies the result: runs the steps after the AI step, in turn with the other runs that use AI or call out. For its owner only (404 for anyone else, and for an owner who can't edit its database any more). Answers `{ "run" }` once they are done; its `status` is `error` when a step failed, or when the row the run was about is gone. 409 `changed` when the automation was saved since, or became another one before its turn came, 409 `decided` when the result was applied or dismissed already, 410 `expired` after 14 days, 404 for a run without such a result. |
| `POST /api/automations/:id/runs/:runId/dismiss` (native session) | Dismisses the result: nothing of it is done. For its owner only (404). Answers `{ "ok": true }`; 409 `decided` when it no longer waits, 404 for a run without such a result. |
| `DELETE /api/automations/:id` | Deletes it, with its run log. Answers `{ "ok": true }`. |

`can` says what you may do with it: `{ "edit", "pause", "turnOn", "run", "delete" }`. `refs` gives names to the ids an
automation holds, `{ "pages", "views", "people", "options"? }` by id: `{ "title", "icon", "kind" }`, `{ "name", "databaseId" }`,
`{ "name" }` and, for the choices of the column that rows are looked for by, `{ "name" }`. An id you may not read is left out. `nextRunAt` is `null` unless it is on a schedule and turned on.

A line of `routines` has `id`, `name`, `databaseId`, `enabled`, `pausedReason`, `mine`, `ownerName` (`null` for someone you
don't know), `trigger`, `nextRunAt`, `lastRun` (`id`, `at`, `status`, `reason` and `outcome`, or `null`), `holds` (results
that wait for your OK), `can`, `reduced`, `usesAi` (one of its steps asks an AI) and `usesWeather` (it runs only with a
certain weather forecast). The reduced view of a line has both too.

### Runs

Each run has `id`, `aiRunId` (the AI run its AI step started, for the person it works for only, else null), `at`, `rowId`,
`rowTitle` and:

- `status`: `queued` while it waits its turn, `running` while its steps run, `waiting` while its AI step works, then `ok`,
  `error` or `skipped`. `held`: the result of its AI step waits for the owner's OK. The run becomes `ok` or `error` when it is
  applied, and `skipped` when it is not.
- `reason`, for a skipped run:

  | `reason` | Why |
  | --- | --- |
  | `nothing` | Nothing was left to run. |
  | `conditions` | Its conditions didn't hold. |
  | `weather_unavailable` | There was no forecast. |
  | `busy` | Too many runs were waiting. |
  | `ai_off` | Administrators turned AI runs or AI in routines off. |
  | `provider_unavailable` | The AI service can't be used. |
  | `budget` | The AI requests or runs of the day are used up, or fewer requests are left than the run needs. |
  | `no_web` | Its AI step was to add rows from the web but could read no web page, or had nothing to report while the web couldn't be read. |
  | `nothing_to_say` | Its AI step had nothing to report, and says nothing then (`mayBeEmpty`). All that it was to read was there. |
  | `sources_missing` | The same, but something that it was to read couldn't be read: `outcome.unread` counts the chosen pages, databases and views. |
  | `instructions` | The same, after the check of its result found text addressed to an AI in a source. |
  | `link_not_read` | Its AI step was to add rows from the web address in its row, which is not opened: a form or a connected service may have written it, or the run was a trial (see **Addresses in a row** under [AI step](BUTTONS.md#ai-step)). |
  | `changed` | The automation was changed or turned off while its AI step worked or while its run waited for another try after an outage, or changed while a trial waited its turn. |
  | `loop_guard` | It already ran six times on the row in the past hour, not counting trials. |
  | `daily_limit`, `hourly_limit` | It reached its own limit of runs: 200 in 24 hours and, for a trigger about rows, 60 in an hour. |
  | `holds_full` | 20 of its results were waiting for an OK already. No AI run was started. |
  | `dismissed`, `expired` | Its result waited for an OK, and was dismissed or not applied within 14 days. |
  | `missed` | Its set time had passed by more than a day when the server was on again. `at` is that time. |
  | `guests_off` | It runs as a guest, and administrators had turned guests off. Its date or time doesn't come again. |

- `error` (null when it went well) and `note` (null except for a run that went well but differently, for example people not
  notified because of the hourly limit). Both may name what only the owner can read, so they are for the owner alone: `null`
  for everyone else, whatever their role. When someone takes the automation over, those of its earlier runs are deleted.
- `durationMs` (null for runs from before it was recorded, and for runs a restart cut off).
- `outcome`: what it did, in counts and codes only, or null: `rows` added, `kinds` (of a step that looks for rows by
  kind, how many of each, by the option's id, 0 included), `rated` (rows there already that were rated anew), `pages`
  created, `appended` (pages added to), `updated` (rows changed), `told` and `untold` (people), `unread` (chosen sources
  that couldn't be read), `trial` (`true` for a trial), and `hold` for a result that waits or did: `{ "proposed",
  "rated"?, "until", "why", "state" }`, with the number of rows it would add (1 for anything else) and of those it would
  rate anew, the last moment to apply it, why it waits (`ask`, `trial`, `instructions` or `unchecked`) and `open`,
  `applied`, `dismissed` or `expired`. The reduced view leaves `kinds` out. A count that is left out was not recorded.

`pausedReason` is `errors` after five failed runs in a row over half an hour or more, or twenty however soon, `column`
when a column its trigger names was deleted or became another type, else `null`. A result that waits counts neither as a
failure nor as a run that went well, and neither does a trial, however it ends. Nor does a run whose row went to the trash
before its turn came or while its AI step worked: it writes nothing and ends as `error`, and its owner gets no notice.

### Results that wait, and trials

A run stops after its AI step, and keeps the result until its owner decides, when

- the automation asks first (`access.ask`) and there is something to decide (see below);
- the run is a trial; or
- the AI step reads more than its own row, its result goes further than to the owner, and the review of the result found text
  addressed to an AI in what was read, or could not be made, or not against all that the result was written from (long sources
  and a long result together). `why` is then `instructions` or `unchecked`, also for one that asks first and for a trial.

An automation that asks first doesn't ask about nothing. When the result holds no row, or no text and no value, and no step
would write or send something of its own all the same (words around the result, a new page or row, a webhook), the run ends as
`ok` without waiting, as if the result had been applied: a `notify` step with `"when": "changed"` stays silent, any other tells.
A trial waits also with such a result, and so does one that is `instructions` or `unchecked`.

Until then no step after the AI step runs: nothing is written and nobody is told, except the owner, who gets a notice that
leads to the history and says nothing of the result. The result is never sent with an automation, its runs or a list, not
even to the owner. Everyone who sees the run sees that it is `held`, with its `outcome`. Only
`GET /api/automations/:id/holds` shows it, to the owner signed in to the app: tokens, guests and plugins reach neither this
route nor the two that decide. A hold is

`{ "runId", "at", "until", "trial", "why", "preview", "seen" }`, where `preview` is plain text and holds all of the result that
applying it writes, never cut. What goes into a cell or a web request is there as it is written, Markdown signs included. A
text for a page is without them, unless something it says would be missing then. When a step uses `{{ai.sources}}`, `preview`
has that list as `sources`. It is one of

- `{ "kind": "rows", "databaseId", "titles", "cells", "rated"? }`: the rows it would add (at most 30), by their titles. `cells` has
  a list for each of them, in the same order: the other cells that would be filled in, as `{ "name", "value" }` with the column's
  name. `rated` are the rows there already that would be rated anew, `{ "title", "from", "to", "reason"? }` (`null`: no number);
- `{ "kind": "text", "to": "append" | "page" | "message", "pageId", "text" }`: a text (a result has at most 24,000 characters),
  and the page it would be added to, or the page or database a new one would be made in. A cell of the row counts as the row's
  page. `message`, with a `pageId` of `null`, is a text that no step writes into a page or a row;
- `{ "kind": "fields", "names", "values" }`: named values, in the same order as their names.

An applied result does what the run would have done: `{{today}}`, `{{now}}` and the forecast are those of the run, not those of
the day it is applied, and other people are told then. It sets off no other automation, and the activity log keeps who applied
it (`ai.proposal_applied`, with the run's id), once its steps begin: not when the server stops or the automation is deleted
before its turn. A result can be applied once, for 14 days. It is dismissed when the trigger, the steps, `access` or the owner
change, but not when the automation is only renamed or turned off; after any save, and after a schedule is turned on, `seen`
has to be fetched again. At most 20 results of an automation wait at once.

A **trial** (`POST /api/automations/:id/run` with `{ "trial": true }`) runs once, whether the automation is on, off or paused:

- One whose only step is `notify` sends that message to you alone, whomever the step names.
- One whose steps are a task in words ends as `held`: an `ai` step that gives a text or rows, then at most one `append_page` or
  `create_page` step that writes exactly that text (`{{ai.text}}`), then at most one `notify` step. If you apply the result, it
  is written, and still only you are told.
- Any other steps, and the trigger `row_removed`, are refused (400 `no_trial`).

A trial of an automation about rows takes the row given as `rowId`, a row of its database, or picks one: for `date_reached` the
row whose date comes next, otherwise (and when no date is to come) the row changed last. It checks the conditions and counts
towards the limits of 24 hours and an hour like any other run, but not towards the six runs an hour on one row. It doesn't open
the link in the row (`rowUrl`), as where that came from isn't known; for `date_reached` it does, as every run of that trigger.
"Run again" (`runId`) of a trial is a trial.

### Triggers and other fields

- `{ "type": "row_added" }`: a row is added.
- `{ "type": "property_changed", "propertyId", "to": "Paid" or null }`: a column changes. `to` is an option's name or id, a
  person's id or name for a person column (it goes off when they come into the cell), `"true"`/`"false"` for a checkbox, or
  a text; null for any change.
- `{ "type": "row_changed", "propertyIds": [...] }`: a row changes, in any column people fill in, or in one of those listed
  (at most 10). Columns that are worked out (created and edited time and person, ID, formula, rollup, button) can't be listed.
- `{ "type": "date_reached", "propertyId" }`: the date of a date column arrives, at its time, or at 9:00 for a day.
- `{ "type": "row_removed" }`: a row is moved to the trash with `POST /api/databases/:id/rows/delete` or
  `DELETE /api/pages/:id`. Its steps read the row as it was; `update_row` or `append_page` without `pageId` are refused with
  400 `bad_step`.
- `{ "type": "schedule", "frequency": "daily" | "weekly" | "monthly", "interval", "weekdays", "monthDay", "time", "timeZone",
  "startDate", "endDate": null or a day, "alsoAt"? }`: at set times, with the fields of
  [recurring templates](#recurring-templates). `alsoAt` holds further times, at most 9, and is left out when there are
  none: `{ "time" }` on the same days as the first one, or on days of its own with `"frequency": "daily"`,
  `"frequency": "weekly", "weekdays": [6]` or `"frequency": "monthly", "monthDay": 1`. The other fields hold for all of
  them, but `interval` only for the first one and those on its days. Every day at 8, and on Saturdays also at 12:
  `{ "type": "schedule", "frequency": "daily", "time": "08:00", "timeZone": "Europe/Paris", "startDate": "2027-01-04",
  "alsoAt": [{ "time": "12:00", "frequency": "weekly", "weekdays": [6] }] }`. Times that meet at the same minute run once,
  and of those missed while the server was off only the last one of the past 24 hours runs. Without one in these 24 hours,
  the last one of the past 7 days is logged as skipped (`missed`).
- `{ "type": "manual" }`: never by itself, only when its owner runs it.

Other fields of an automation (see [ROUTINES.md](ROUTINES.md) and [BUTTONS.md](BUTTONS.md#routines) for what they do):

- `trigger.from` (`row_added`, `property_changed`, `row_changed`, `row_removed`): any of `person`, `form`, `integration`,
  `agent`, `schedule`. Left out means all. Changes made with a token count as `agent`, and those made by a plugin (such as a
  calendar sync) as `integration`. Rows are only removed by `person`, `integration` and `agent`, so the app offers
  just those for `row_removed`.
- `trigger.offset` (`date_reached`): `{ "n", "unit" }` with unit `minutes`, `hours`, `days` or `weeks`, up to 366 days
  in total. `trigger.time` (`HH:MM`) is the time of day for dates without a time (default `09:00`).
- `conditions`: up to 5. `{ "type": "row", "filter" }` takes a view filter group; relation identity operators are
  refused, and so is any such condition where there is no row, on a schedule or by hand (400 `bad_condition`).
  `{ "type": "weather", "place": { "name", "latitude", "longitude" }, "day": 0-4, "is", "value"? }`, where `is` is `rain`,
  `snow`, `storm`, `wet`, `dry`, `max_above`, `max_below` or `min_below`; the last three need `value`. Weather conditions are
  refused with 400 `weather_off` while the weather is off.
- `timeZone`: an IANA time zone or `null` (400 `bad_time_zone` if unknown).
- `access`: `{ "edit": "owner" | "editors", "ask": true | false }`. `edit` says who may change it: its owner alone, or
  whoever can edit its database. `ask` makes the result of its AI step
  [wait for the owner's OK](#results-that-wait-and-trials). A new automation without one gets
  `{ "edit": "owner", "ask": false }`, whoever makes it: a token and a guest, who can't send any, make automations that only
  their owner may change, until that person opens them to the editors in the app. One saved by a version before `access`
  existed counts as `{ "edit": "editors", "ask": false }`.

`PUT /api/automations/:id` keeps what is left out: `conditions: []` removes the conditions; `alsoAt: []` in the trigger
removes the further times of a schedule, which a schedule sent without `alsoAt` keeps; `timeZone: null` removes the
automation's own time zone. `conditions: null` is refused (400). `access.ask` is kept too, except that it goes off when no
result of an AI step is left to wait, and on when you take over an automation that has to ask (`ask_required` below).

Three steps of buttons and automations deserve a word:

- `{ "type": "notify", "to": [...], "title", "body"? }` takes 1 to 3 targets, each one of `{ "kind": "runner" }`,
  `{ "kind": "people", "propertyId", "fallback": "runner" | "none" }` or `{ "kind": "users", "userIds": [...] }` (1 to
  20 people). `title` has at most 200 characters and `body` at most 1000. Three more are optional: `"when": "changed"`
  tells them only when the run wrote something, `"quiet": true` only in their notification feed, and `"daily": true` has
  an automation's notice keep what the one before it said, while that is unread and of the same day. `{{result}}` in
  either text says what the run did ("3 new rows in Ideas").
- `{ "type": "append_page", "pageId": null or a page id, "content" }` appends Markdown (at most 5000 characters);
  `null` means the current page or row.
- `{ "type": "ai", "instructions", "sources", "depth": "quick" | "checked", "output" }`, only as the first step of an
  automation, once: `sources` is `{ "row", "rowUrl", "viewId", "workspace", "web", "domains", "pages"?, "databases"?,
  "about"?, "addresses"? }`, and `output` is `{ "kind": "text", "mayBeEmpty"? }`, `{ "kind": "fields", "fields": [{
  "name", "type", "hint" }] }` or `{ "kind": "rows", "databaseId", "max", "values", "each"?, "rate"?, "within"?,
  "oneStory"? }` (see [AI step](BUTTONS.md#ai-step)). With `"mayBeEmpty": true`, a run that has nothing to report is
  skipped as `nothing_to_say` (or as `sources_missing`, `no_web`, `link_not_read` or `instructions`, see
  [Runs](#runs)), and the steps after it don't run. `pages` are up to 5 chosen pages, `{ "id", "subpages"
  }`, and `databases` up to 3 chosen databases, `{ "id", "viewId": null or one of its views }`. `"about": true` has it
  go by what its owner wrote [about themselves](AI_ASSISTANT.md#about-me). `addresses` are up to 5 addresses of web
  pages (`http` or `https`, 2,048 characters each at most) that are read at every run, whatever the search finds, while
  `web` is true. One with a user name, with another port than the usual one, or that is `localhost` or a private address
  written as numbers is refused with 400 `bad_step`, and so are one with a space in it and, while `web` is true, one
  outside a `domains` that isn't empty; `details.address` then gives the entry. Leave the key out for none. `each` looks
  for rows by kind, `max` for each: `{ "propertyId", "optionIds"? }`, a `select` or `multi_select` column of that
  database and up to 10 of its options, or without `optionIds` all it has when the automation runs; at most 30 rows in
  all. `rate` rates them and those there already: `{ "propertyId", "reasonId"?, "viewId"?, "overId"?, "marks"?,
  "onlyNew"? }`, a `number` column, a `text` column for the reason, the view whose rows are rated anew, the `date`
  column after which a row is over, and `{ "propertyId", "liked", "disliked" }` with options of a `select` or `status`
  column; with `"onlyNew": true`, only rows without a number are rated of those there already, and those that were over
  and got a later date. `within` (1 to 366) leaves out rows whose date begins more than so many days after the day of the
  run. `"oneStory": true` takes pages of two websites with one title, and with days at most three apart, for one row, where
  neither `each` nor `rate` is set. Leave `about`, `each`, `rate`, `within` and the three that are only ever `true`
  (`mayBeEmpty`, `onlyNew`, `oneStory`) out when they aren't used.
  Options that were deleted are taken out as the automation is saved, as long as `each` has one left. When somebody
  saves another person's automation, `about` is dropped, unless `"ownAbout": true` stands beside `steps`: it then goes
  by what they wrote about themselves.

### Saving rules

They are checked when an automation is created or changed, and again when it is turned on, against the person who does it.
One saved before a rule existed goes on as it is until then. The first rule that is broken answers:

| Status | `error` | When |
| --- | --- | --- |
| 400 | `invalid_input` | The body is wrong; the message says where. |
| 403 | `guest_forbidden` | A guest saves or turns on a `notify` or an `ai` step. |
| 403 | `notify_token`, `ai_token` | The same with a token. For an `ai` step also a plugin. |
| 403 | `access_token` | A token or a guest sends an `access` that differs from the one stored, or any for a new automation. |
| 403 | `not_owner_access` | Someone other than the owner sends `access`. |
| 400 | `needs_database` | A personal automation with a trigger or a condition about rows, `update_row`, `create_page` without `parentId`, `append_page` without `pageId`, a `people` target, or an AI source `row`, `rowUrl` or `viewId`. |
| 400 | `bad_time_zone`, `bad_trigger`, `no_weekday` | An unknown time zone; a trigger whose column doesn't exist or doesn't fit, or that ends before it starts; a weekly schedule, or a further time of one on weekdays, without a day. |
| 400 | `bad_step`, `bad_condition`, `weather_off` | A step or a condition that can't work with this trigger or this database: on a schedule or by hand, `update_row`, `append_page` without a `pageId`, a `people` target and the AI sources `row` and `rowUrl`; a `people` target that is no person column; an `ai` step that isn't the first step, or names a view or a column it can't read. |
| 400 | `bad_finds` | Of an `ai` step that adds rows: the column of `each` or its options, or a column, the view or the marks of `rate`, don't belong to that database or have another type; or more than 30 rows in all. |
| 400 | `ai_off` | An `ai` step while AI runs or AI in routines are off. |
| 400 | `unknown_source` | A chosen page or database of an `ai` step that you can't read, is in the trash or is a template, or a view of another database. They are not told apart. |
| 404 | `not_found` | An `ai` step adds rows to a database you can't edit; with a token, a step names something outside its spaces, calculates over a view it can't reach, or takes a value over a relation from outside them. |
| 400 | `unknown_person` | A `users` target names someone who isn't in your directory. |
| 400 | `ask_needs_ai` | `access.ask` without an `ai` step, or with the trigger `row_removed`. |
| 400 | `ask_required` | The `ai` step reads everything you can read (`workspace`), its result goes further than to you, and `access.ask` is off. |
| 400 | `ai_text_to_others` | A `notify` step that tells anyone but the owner holds a variable of the `ai` step (`{{ai.text}}`…). In a personal automation, also `{{result}}` when no step before it writes to a page or a database. |
| 400 | `ai_in_title` | The title of a `create_page` step holds a variable of the `ai` step. |
| 409 | `too_many` | You already have 100 automations, and this would be one more: a new one, or somebody else's that you take over. Also when you turn one on while you have more than 100. Copies and templates may bring you over 100: nothing is left out, and all they bring is off. |
| 409 | `incomplete` | It is to be on, and something it needs is missing: a column its trigger waits for, the address of a webhook, or the page to create a page in where there is no row. |
| 400 | `template_editors` | It is to be on, and somebody may edit the template of a `create_page` step, a page above it or one below, who can't edit the page the copy goes in. The message names them. |

A `notify` step can't be saved with a token in a button column's settings either (`POST /api/databases/:id/properties`,
`PATCH /api/databases/:id/properties/:propId`), unless the column has it already and all its steps stay as they are.
Pausing with a token or as a guest stays allowed, whatever the steps are.

## Public forms of databases

A database can have one public form: people without an account answer its questions, and each answer becomes a row,
added as the person who made the form (with their rights, which are checked at each answer). Each question fills a
column; people, files and relations can't be asked. A question may be asked only when an earlier answer says so.
Managing the form needs the "editor" role on the database. Administrators turn forms off with the `databaseForms`
setting (`PUT /api/admin/settings`).

| Request | What it does |
| --- | --- |
| `GET /api/databases/:id/form` (native session) | `{ "form": { "token", "url", "config", "accepting", "responses", "hasPassword", "expiresAt", "expired", "stopped" } or null, "available" }`. `stopped`: it takes no answers because whoever made it is a guest, or can no longer sign in or edit the database. |
| `PUT /api/databases/:id/form` (native session) | Makes the form (its first questions: the columns that can be asked) or changes it: `{ "config"?, "accepting"?, "password"?, "expiresAt"?, "publish"? }`; fields left out keep their value. `"publish": true` has the rows added in your name from now on, for a form that is `stopped`. Refused to guests (403 `guest_forbidden`), as is removing it. |
| `DELETE /api/databases/:id/form` (native session) | Removes it; the rows it made stay. |
| `GET /api/database-forms/:token` | The form as visitors get it (no account needed). |
| `POST /api/database-forms/:token` | Sends an answer: `{ "answers": { "<column id>": value }, "now": "2026-12-11T14:30" }`. Options by id, dates as `2026-12-19` or `2026-12-19T19:00`, checkboxes as `true`/`false`. |
| `POST /api/database-forms/:token/unlock` | Takes the form's password: `{ "password" }`. |
| `GET /api/admin/database-forms` (native session) | The server's forms (administrators). |

`config`: `{ "title", "description", "submitLabel", "questions": [{ "propertyId", "label", "help", "required",
"condition": { "propertyId", "op": "is" | "is_not" | "filled" | "empty", "value" } or null }], "thanks": { "title",
"message", "again", "redirectUrl" } }`. The visitor's form opens at `/form/<token>`, and can be shown in another site
with an `<iframe>`.

## Recurring templates

A page template or a row template can make a new page (or row) by itself on a schedule. Setting it needs the
"editor" role on the template; the pages are made as the person who last saved the schedule, titled with the
template's title and the day ("Weekly review — 2 Nov 2026").

| Request | What it does |
| --- | --- |
| `GET /api/pages/recurrences` | `{ "recurrences": [ … ] }`: the schedules of all templates you can read, each with its `templateId`. |
| `GET /api/pages/:id/recurrence` | The template's schedule, with `nextRunAt`, `lastRunAt` and `lastError`; null if it doesn't repeat. |
| `PUT /api/pages/:id/recurrence` | Sets it (see below). |
| `DELETE /api/pages/:id/recurrence` | Stops it. |

The body: `{ "frequency": "daily" | "weekly" | "monthly", "interval": 1, "weekdays": [1, 4], "monthDay": 1,
"time": "08:00", "timeZone": "Europe/Paris", "startDate": "2026-11-02", "parentId", "dateProperty", "enabled" }`.
`weekdays` (0 = Sunday) is for weekly schedules, `monthDay` for monthly ones (the last day of shorter months).
The app's Quarterly and Yearly choices are monthly schedules with an `interval` of 3 or 12, counted from the month of
`startDate`; Yearly takes the day of `startDate` as `monthDay`.
A page template needs `parentId`, the page the new pages go in; a row template can give `dateProperty`, a date
column (id or name) that gets the day of each run. While `enabled`, it answers 400 `template_editors` when somebody may edit the
template, a page above it or one below, who can't edit the place its copies go to. A schedule for which this becomes so
later makes nothing, and says why in `lastError`. One saved with a token makes its pages only within the token's spaces, and
the automations they bring keep to them too, until it is saved again in the app. Only the person who last saved the schedule reads there why a run
failed. To anybody else it says that this person can see why, or that their account, the template or the page to put
them in is gone.

## Comments

Threads of comments on a page (not on databases), about a passage or the whole page. A comment's `body` is plain
text where `<@userId>` mentions someone (ids from `GET /api/users`). `agent` is the name of the token its text was written
with, null for one written in the app, which shows it as *via* that name. Reading needs access to the page; writing needs at
least the "commenter" role. With a token, at most 20 threads, answers and changes to comments a minute (429).

| Request | What it does |
| --- | --- |
| `GET /api/pages/:id/comments` | The page's `threads`, open ones first, each with its `comments`, and `people`, the names of those they mention, by id, as far as you know them. A thread started on a highlight of a PDF attached to the page, or to a synced block made in it, also has `pdf: { "highlightId", "attachmentId", "filename", "page" }` (null once the highlight is deleted; its `quote` keeps the words). |
| `POST /api/pages/:id/comments` | Starts a thread: `{ "body" }` on the whole page. (The editor also sends an `anchor`, positions in the live document, and the PDF viewer a `pdfHighlight`, the id of a highlight without a thread in a file of the page or of a synced block made in it, whose words become the thread's `quote`; not both. A token can't send `pdfHighlight`: `403 token_not_allowed`.) |
| `POST /api/comments/threads/:id/replies` | Answers a thread: `{ "body" }`. Answering a resolved thread opens it again. |
| `POST /api/comments/threads/:id/resolve` | `{ "resolved": true }` or `false`. A thread resolved with a token has its name as `resolvedByAgent`. |
| `PATCH /api/comments/:id` | Changes your comment: `{ "body" }`. |
| `DELETE /api/comments/:id` | Deletes your comment; the last one of a thread deletes the thread. |

People mentioned, and the others taking part in a thread when it gets a reply, receive a notification (in the app's
Notifications, and on their devices when they turned notifications on). It names the author, with *via* and the name of the
token for a comment that was written with one. Notifications themselves
(`/api/comments/notifications`) are read in the app only: a token doesn't reach them, as they cover every space. Each
entry has a `kind`: `mention` and `reply` for comments, `page_mention` for a mention in a page, and `automation` or
`system` for a notice, which also carries a `title`: what a notify step of a button or a routine says, or what the
server reports about a routine. A notice is usually about a page. One of a routine can be about none: then `pageId` is
`null`, and `link` is where it opens in the app (`/routines/<id>?tab=history`, for the routine's owner, with `&run=<id>`
when it says that a run failed), or `null` when it is not a link.

## To-dos and reminders

The to-dos (checkboxes) of all pages you can read, as **Tasks** in the app lists them:

| Request | What it does |
| --- | --- |
| `GET /api/tasks` | `{ "tasks": [{ "pageId", "pageTitle", "pageIcon", "workspaceId", "key", "text", "checked", "date", "mentionsMe", "repeat", "checkedAt", "canEdit" }], "done", "truncated", "hidden" }`: the open ones, at most 2,000 (`truncated`), and in `done` those checked in the last 7 days, at most 100. Filters: `workspaceId`, `pageId` (with the synced blocks made in that page), `mine=true` (those that mention you or a group of yours), `dated=true` and `planned=true` (with a date, a repeat or a mention of you; `hidden` counts the others). `soonest=true` sorts them by date instead of by page. `today=YYYY-MM-DD` is the day it is for the person (without it, the server's day): a repeating to-do that was checked is open again from its next day on, with that day as its `date`. Its page says so only once somebody opens it, or checks it from here. |
| `POST /api/tasks/check` | Checks a to-do in its page: `{ "pageId", "key", "text", "date"?, "checked", "today"? }`, as the list gave it. `409 task_changed` when another to-do stands there by now: one with another `text`, or, if you send `date` (`null` for none), with another date. `today` is the day it is for the person (a day of the calendar), for one that repeats: the answer's `repeatAt` is the day it unchecks. Needs the right to edit the page; `423 locked` while that is locked. |

Reminders belong to each person: nobody else sees or gets them. A token can list them, set one and mark one as done, for
the person whose token it is and only about pages it reaches; without `pageId`, only when it reaches the personal space. The
other requests here need a native session. `GET /api/reminders` lists those not done yet, soonest first, with
`?workspaceId=` only those about pages of that space. Each one has `source` (`mention` for a date in a page, `custom` for one
the person added), `snoozedUntil` and `due`, and `quiet: true` when it went off while the person was a guest and guests were turned
off: no device shows it afterwards. `POST /api/reminders` `{ "text", "date", "remindAt", "pageId"? }` adds one about a
page you can read; without `pageId` it adds a note with the text to your inbox and the reminder is about that note
(guests must give a page). You can have 500 not done yet and add 30 a minute. With a token, new reminders on dates that it
writes into a page as `content` count too, and so do those on dates that are still to come: more are refused with
`429 too_many_requests` or `409 too_many_reminders`, and nothing is written. `PATCH` and `DELETE /api/reminders/:id`
change or delete a reminder you added; a reminder set on a date in a page answers `409 reminder_follows_page`, so
change the date in the page instead. `POST /api/reminders/:id/snooze` `{ "until" }` puts any reminder off until a time
in the future, at most a year ahead, even one that was sent or done. `POST /api/reminders/:id/dismiss` marks it done.

`GET /api/reminders/device` is what the Android app asks every quarter of an hour, in place of a push service. It needs a
native session too, changes nothing and marks nothing as read. The answer has `user` (whose it is), `now` (the server's
time), `reminders`, the reminders of the past 24 hours and the next 14 days that are not done, without the `quiet` ones
(at most 100, soonest first), and `news`, the unread mentions, replies and notices of the past 7 days that were not sent
quietly (at most 20, newest first). Each is `{ "id", "at", "title", "body", "url" }`, with the words of the push and the
place in the app it opens; `at` is when it goes off or was made. All times are in milliseconds. An entry with an `id`
known already and another `at` is to be told anew. `remindersFrom` and `newsFrom` say how far back each list goes: what is older isn't
listed, whatever became of it.

`POST /api/device/widgets` `{ "tz": "Europe/Berlin", "widgets": [{ "id": "1", "kind": "today" }] }` is what the widgets of
the Android app show. It needs a native session, changes nothing, and answers 30 times a minute. `tz` is the device's time
zone, which decides what day it is; 1 to 8 widgets can be asked for, each with an `id` of your own. The answer has `user`,
`now` and `widgets`, each with its `id`, `items` and `more` (how many there are besides). A kind that the server doesn't
know is answered with `"unknown": true`, and says nothing of the others.

- `today`: the rows of the calendars on the person's home page and start page, their to-dos with a date and their
  reminders, from 30 days ago to 8 days ahead, so that a device can go on with its answer without a connection; 60 at most,
  those after tomorrow only where there is room. `more` counts what is missing up to tomorrow, `until` is the last day of
  which nothing else is missing, and `calendars` says how many calendars were found.
- `tasks`: the planned to-dos, soonest first, 50 at most; `unplanned` counts the others.
- `list`: the first 50 rows that a view of a database keeps, in its order, for the person who asks. The wish has
  `databaseId`, `viewId`, up to two `columns` and `tick`, the column whose box ticks a row (a checkbox, or a status that has
  a choice for done); those that no longer exist are left out. The answer has the `title` of the list and `add`, whether the
  person may add a row. A database or view that is gone, or that they can't open, is answered with `"gone": true` and
  nothing else. Send the `tag` of the last answer along: as long as nothing is new, the answer is `"same": true`.

An item is `{ "what", "title", "from", "url", "day"?, "last"?, "time"?, "open"?, "color"?, "bell"?, "task"? }`: `what` is
`event`, `task` or `reminder`, `from` the page or database it is from, `day` and `time` are those of the device, `last` is the
last day of an event that lasts several, `open` marks an event that can be overdue, `bell` a to-do with a reminder on the
same day. `task` is there when the person may tick the to-do off: send it to `POST /api/tasks/check` with `"checked": true`
and `"today"`. That answers `409 task_changed` when another to-do stands at that place by now: one with another `text`, or,
if you send `date` (`null` for none), with another date. While the page is locked it answers `423 locked`.

An item of a list is `{ "what": "row", "title", "url", "cells", "tick"? }`. A cell that isn't empty is a `text`, or a date with
`day`, `time`, `last` and `until`; `label` is the name of its column, where the value alone doesn't say what it is. `tick` is
there when the person may change the row: `{ "databaseId", "rowId", "column", "type", "on" }`, for a status also `is`, the
choice it has, and `to`, the one a press gives it. Write it with `PATCH /api/databases/:id/rows/:rowId`, for a status with
`expected`, so that nobody's change is written over.

`GET /api/device/widget-choices` is what the setup of such a list offers: `databases`, each with `id`, `title` and `from`
(where it is), the person's favorites first, then those they opened last, 50 at most, and `more`. `?q=` looks for words in
their names. With `?database=<id>` it answers the `views` of that database, its `columns` and `ticks`, and for each view the
`columns` and the `tick` to begin with. It needs a native session as well.

## Search

`GET /api/search?q=words&limit=20` (at most 50; `offset`, up to 1,000, goes on behind those) searches titles, content, the values of database rows and attached files (PDFs,
scans) of the token's spaces: `{ "results": [{ "id", "title", "kind", "path", "workspaceId", "databaseId"?, "snippet", "match"?,
"updatedAt", "updatedBy"?, "file"? }] }`. `databaseId` is the database of a row, `updatedBy` (`id`, `name`) who changed the
page last. In a `snippet`, the characters U+0001 and U+0002 stand before and after a word that was found.
Words in double quotes are found only where they stand together in that order.
A row is found by its cells as well as its title: searching `dupont` finds the invoice whose "Customer" is Dupont, with
the snippet `Customer: Dupont · Status: Paid` and `"match": "cells"`. Text, number, select, status, person, link,
e-mail, phone, file and ID columns are searched; computed ones (formulas, rollups) are not.

Filters, as more parameters (each optional; with filters and no `q`, the most recently changed pages that match):

| Parameter     | Keeps                                                                 |
| ------------- | --------------------------------------------------------------------- |
| `workspaceId` | pages of this space                                                   |
| `kind`        | `page`, `database`, `row` (database rows) or `file` (attached files)   |
| `databaseId`  | rows of this database (use the authorized database list)        |
| `authorId`    | pages created (files: added) by this person: an id, an exact name (as in a person cell) or `me` |
| `editedSince` | pages changed since a number of days (`7d`) or a date (`2026-01-31`)  |

Saved searches (native session), the user's own: `GET /api/search/saved`, `POST /api/search/saved` with
`{ "name", "query", "filters": { …the parameters above } }` (the same name replaces it), `PATCH` and `DELETE
/api/search/saved/:id`.

## Examples

Add a row to a to-do database, with a note in its page:

```sh
curl -X POST https://whispmind.example.com/api/databases/$DB/rows \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "values": { "Name": "Change the boiler filter", "Status": "To do", "Due": { "start": "2026-11-15" } },
        "markdown": "Model **X200**, filter ref. F-12." }'
```

Append a line to a journal page:

```sh
curl -X POST https://whispmind.example.com/api/pages/$PAGE/content \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{ "markdown": "- 21:30 Front door opened" }'
```

The open tasks due this week, in Python:

```python
import requests

API = "https://whispmind.example.com/api"
headers = {"Authorization": "Bearer nt_…"}
res = requests.post(f"{API}/databases/{db}/query", headers=headers, json={
    "filters": [
        {"propertyId": "Status", "operator": "is_not", "value": "Done"},
        {"propertyId": "Due", "operator": "within", "value": "next_week"},
    ],
    "sorts": [{"propertyId": "Due", "direction": "asc"}],
})
for row in res.json()["rows"]:
    print(row["title"])
```

Gallery views support optional `previewPropertyId` (a file property ID, or `null` for the legacy preview: the row cover, else the first image of its body). In explicit file mode, the first eligible owned PNG, JPEG, GIF or WebP in file order is selected; missing, invalid, inaccessible or unsupported content shows a placeholder. File previews are private, online-only and uncached. Gallery views also take `imageFit` (`auto`, the default, shows the whole image only when its orientation differs from the frame's and otherwise fills it; `cover` always fills; `contain` always shows the whole image) and `previewAspect` (`auto`, the default, takes the orientation most of the view's first loaded previews have, the same for every card; `landscape`, 16:9; or `portrait`, 5:7). Ordinary and linked local views retain independent configuration. `configPatch` preserves omitted fields and replaces arrays; `config` retains its historical replacement semantics. List and gallery views also support `bodyPreview` (`none`, `excerpt` on both, `full` on lists) and `bodyPreviewBlocks` (1–20, default 3, for excerpts); an explicit mode another view type cannot show is refused, and a saved one stays dormant after a type change. Tables also support `groupHeaderCalcs` (default false): a grouped table repeats each group's column calculations in its header. Every view type takes `formatRules`, an ordered list of at most 20 conditional formatting rules `{ id, condition, target, style }` (a filter condition or group; `"row"` or `{ "cell": propertyId }`; a palette `background` and/or `text` color and/or a `badge` with an icon and an optional label of up to 20 characters). The first matching rule wins for a target, and a cell rule wins over a row rule for its cell; rules that name a deleted property are kept but not applied. Table, list, board, gallery and calendar views show them. Table, list, gallery, board and timeline views support `rowLimit` (1–500, or `null` for every row, the default): the rows the app shows before "Show more", after filters and sorts, per column on a board. Column calculations still cover every filtered row (each whole group in a grouped table), not only the rows shown. Calendar views refuse an explicit limit and keep a saved one dormant. It does not change `POST /api/databases/:id/query`, which pages with its own `limit` and `cursor`.

View settings may carry `filterGroup`, a tree of `{ "mode": "and" | "or", "children": [...] }` groups whose leaves are ordinary filters (each node is one or the other), nested up to 8 levels with at most 50 conditions. When set it replaces `filters` and `filterMode`; `simpleFilters` still apply on top. `null` removes it. With `configPatch`, setting a tree drops the flat `filters` and `filterMode`, and setting only `filters` drops the tree. Relation identity rules apply at every depth. `POST /api/databases/:id/query` keeps flat ad-hoc filters; `viewId` applies the view's tree.
