# Merge decisions

Whispmind combines two AGPL-3.0 codebases: the original project, Nootion
([btronquo/Nootion](https://github.com/btronquo/Nootion)), imported at commit `3e3b6bb`, and a fork of it
([borotj/Nootion](https://github.com/borotj/Nootion)), merged at commit `6453a19`. Both share release 4.4.0
(`0aeb42c`) as their last common version. This document calls them "the original" and "the fork".
[PROVENANCE.md](PROVENANCE.md) covers authorship and licences.

Since 4.4.0, both sides changed some of the same files, and in a few places built the same feature in
different ways. Each of those places was resolved deliberately:

- Where the changes were compatible, both were kept.
- Where the approaches contradicted each other, one was chosen, and the reason is recorded below.
- Nothing was dropped silently. Where code from one side was removed, the entry says what and why.

Files that both sides touched but that merged without a conflict were checked against both sides as well.
Several entries below come from such files.

The combined code passes typecheck, lint, the translation checks, the production build and all tests (196 web,
844 server). drizzle-kit reports the migration snapshots consistent with the schema. A timing benchmark that
failed only under full parallel load was made robust right after the merge (commit `122ccfe`). Everything was
built and tested in containers.

Each entry says what the original did, what the fork did, what was decided and why. Closely related changes
share one entry. Names are given as they were at the merge, before the code was renamed to Whispmind (for
example `@nootion/shared`). Paths are relative to the repository root.

## Database and migrations

**Migration numbers**

- Original: added eight migrations as `0052` to `0059` (`page_font` to `database_forms`), after 4.4.0's
  `0051_cover_search`.
- Fork: used `0051` to `0057` for its own migrations, renumbered `cover_search` to `0058`, then added `0059`
  to `0062`.
- Decision: The fork's `0000` to `0062` stay as they are. The original's eight are renamed `0063_page_font` to
  `0070_database_forms`, with byte-identical SQL. The journal keeps the fork's 61 entries unchanged and
  appends the eight, for 69 entries (`0044` and `0045` never existed on either side).
- Why: Deployed fork databases already recorded the fork's numbers. Identical bytes keep the original's
  hashes, so databases that ran these migrations under the original recognise them without an extra mapping.

**Journal timestamps**

- Original: the first two of its eight migrations carry timestamps older than the fork's newest migration.
- Fork: requires strictly increasing timestamps (`apps/server/test/migration-journal.test.ts`). Tests and CI
  build databases with Drizzle's native `migrate()`.
- Decision: Only `0063_page_font` and `0064_custom_themes` get new timestamps, just after the fork's newest.
  `0065` to `0070` keep the original's timestamps, which are already later.
- Why: This is the smallest change that keeps the order strictly increasing. Native `migrate()` skips entries
  older than the newest one applied, so fork databases would otherwise never get these two migrations.

**Applying migrations by hash**

- Original: plain Drizzle `migrate()`, which decides by timestamp.
- Fork: `applyMigrations()` wraps Drizzle and maps one renumbered migration through `UPSTREAM_EQUIVALENTS`,
  but still decides by timestamp.
- Decision: `applyMigrations()` in `apps/server/src/db/index.ts` walks the journal in order. It skips a
  migration whose hash is recorded, only records one whose listed equivalent is recorded, and runs the rest.
  As a fallback, it also skips a migration whose journal timestamp is already recorded. The whole run is one
  `IMMEDIATE` transaction.
- Why: Data folders created by the original after 4.4.0 have a newest migration later than all of the fork's,
  so timestamps cannot tell what ran. The timestamp fallback covers a migration that ran from a file with
  different bytes, such as `0006_search.sql`, whose comments changed after it shipped. The `IMMEDIATE`
  transaction makes a second server process wait, then read the current state.

**Line endings in migration files**

- Original: the Windows desktop build copies `apps/server/migrations`, and line endings are not pinned, so its
  data folders can record hashes of CRLF files. This did not matter while only timestamps were compared.
- Fork: ships 4.4.0's `cover_search` as `0058` with different bytes and a different date, and listed only the
  LF hash as its equivalent.
- Decision: A migration counts as applied if the hash of its file as stored, with LF line endings or with CRLF
  line endings is recorded. The `0058_cover_search` equivalence lists both the LF and the CRLF hash of the
  original file.
- Why: Without this, a data folder created on Windows would re-run `0058`, `0063` and `0064` and fail at
  startup. One general check covers every migration, both directions and future renumberings.

**The original's migrations on top of the fork's**

- Original: adds columns to `pages`, `users` and `public_links`, adds the `server_templates` and
  `database_forms` tables, and recreates the sync triggers to include `font`.
- Fork: adds tables, rebuilds the Notion link tables, adds run-log columns and adds cascade indexes. It does
  not touch the tables or triggers the original changes.
- Decision: No extra migration.
- Why: All table, column and index names are distinct, and the fork renamed or dropped nothing the original
  alters. The two sets apply cleanly in either order: the fork's first (new and fork databases) or the
  original's first (data folders created by the original after 4.4.0).

**Schema definition**

- Original: adds `serverTemplates`, `databaseForms` and new columns to `apps/server/src/db/schema.ts`.
- Fork: adds bulk row receipts, upload and download tickets, unique constraints, property snapshots, Notion
  provenance and cascade indexes.
- Decision: Both kept.
- Why: The additions are independent. The merged schema was checked against the SQL: 65 tables, 2 views, and
  the same sets of columns, defaults, indexes and foreign keys.

**Migration snapshots**

- Original: snapshots `0052` to `0059`, chained on 4.4.0's `0051`.
- Fork: snapshots `0051` to `0062`.
- Decision: The fork's snapshots stay unchanged. Snapshots `0063` to `0070` are the fork's `0062` plus each of
  the original's additions in turn, chained after the fork's `0062`.
- Why: Copying the original's snapshots as they were would break the chain and leave out the fork's tables.
  The next `db:generate` would then try to create every fork table again.

**Upgrade tests**

- Original: no test for this case.
- Fork: `apps/server/test/upstream-upgrade.test.ts` covers databases from 4.4.0 and earlier, and the fork's
  own.
- Decision: A new `apps/server/test/migrations-merge.test.ts` covers a new database, a fork database, a data
  folder created by the original after 4.4.0, data folders with CRLF hashes, and a second run that must change
  nothing. It also checks that no two migrations have the same text once line endings are normalised.
  `upstream-upgrade.test.ts` is unchanged.
- Why: Each path the migrator supports needs a test. Two identical migration texts would make the second one
  be skipped silently. The test catches that before a release, so the server has no runtime check for it.

**Baseline release**

- Original: its code after 4.4.0 is unreleased.
- Fork: `docs/downstream/baseline.json` records the last stable release of the original (4.4.0), which the
  sync tooling reads.
- Decision: Unchanged at 4.4.0.
- Why: The imported code of the original is not a published stable release. The hash-based migrator upgrades
  data folders created by it anyway.

## Account page and navigation

**My account navigation**

- Original: a side menu shared with Administration (`SectionNav`), with 15 section cards, scroll tracking,
  `#section` links, and a scrolling row of tabs on phones.
- Fork: four tabs (Profile, Security, Access, Data), showing one panel at a time.
- Decision: Kept the original's side menu. `apps/web/src/pages/AccountPage.tsx` is the original's file. The
  fork's tabs and their code were removed.
- Why: The two cannot be combined. Scroll tracking and `#section` links do not work over hidden panels, and
  the four tabs have no place for the address, password, language, appearance and themes sections. The side
  menu is the component Administration uses too (`SectionNav`), keeps the links that e-mails and other pages use
  (`/account#email`, `/account#import`), and hides member-only sections from guests. Its row of tabs on phones
  meets the fork's aim of avoiding a long scroll.
- Later: since the port of the original's `c6cc350`, Administration opens each section on a page of its own
  (`/admin/<section>`) with that component. My account stays one page that scrolls, because its `#section` links
  are in e-mails and other pages.

**Sidebar shortcuts and "Today's note"**

- Original: a "Today's note" entry after Quick capture, shown when daily notes are on, with a keyboard hint.
- Fork: moved the sidebar shortcuts into `apps/web/src/components/SidebarShortcuts.tsx`, which can fold them
  away or show them as a row of icons (the default on phones).
- Decision: Kept the fork's component and gave it an optional `dailyNote` prop. When it is set and the user is
  not a guest, "Today's note" appears right after Quick capture, in both list and icon modes.
- Why: Taking either side alone would drop a feature. One rendering path serves both modes, and the existing
  `data-*` hooks stay on the clickable element.

**Icon row width**

- Original: adds one more shortcut to the sidebar.
- Fork: describes the icon row as "44 px targets".
- Decision: The layout is unchanged. Icons are 44 px high. With "Today's note" shown, each is about 35 px wide
  on a phone. The code comment now says "44 px high".
- Why: Restyling the fork's layout would still not reach a 44 px width. About 35 px is above the 24 px minimum
  of WCAG 2.5.8 (AA). Leaving "Today's note" out of the icon row would hide it on phones, where icons are the
  default.

**Link style in page content**

- Original: links inside embedded database blocks keep their grey look, as on the database's own page
  (`.database-block a` is excluded from the text-link style).
- Fork: row bodies in list and gallery views are nested editors whose text links should look like links. The
  row title link (`.row-body-title`) is excluded.
- Decision: The rule in `apps/web/src/index.css` excludes links of a database block unless they sit in a row
  body inside it, and excludes links of a database block nested in a row body. All other new rules from both
  sides are kept.
- Why: Joining both exclusion lists would make row-body links blue on the database page but plain when the
  same view is embedded in a page. That contradicts the original's own aim of matching the database page.

## Database views

**Opening a row**

- Original: every view opens rows through `useOpenRow()`: a side panel in the app, navigation on public pages.
- Fork: did not change how rows open. Its lines kept the older `navigate()` call and added formatting, row
  titles and paging around it.
- Decision: All views (board, list, gallery, phone cards, calendar and timeline) use `openRow`. Every addition
  the fork made next to those lines is kept.
- Why: The side panel is a deliberate feature of the original, and the fork's side was unchanged 4.4.0 code,
  so nothing the fork intended is lost. `useOpenRow()` already falls back to navigation on public pages.

**Reading view**

- Original: links that open a row keep their `href` for modifier and middle clicks, and carry `data-row-open`
  so the side panel does not close first.
- Fork: the new reading view (a list with full row bodies) opens a row through a plain link to the row's page.
- Decision: The title link keeps its `href` and gets the same click handler as the table's Open link, so a
  plain click opens the side panel. It also carries `data-row-open`.
- Why: Otherwise the reading view would be the only view that leaves the page. Ctrl/Cmd clicks and middle
  clicks still open a new tab, and public pages still navigate.

**Board cards**

- Original: reworked dragging: a slot between cards, animated settling, and a drop between two cards keeps the
  manual order.
- Fork: reworked card contents: title badges, checkboxes always shown, property labels, conditional
  formatting, and a row limit per column with "Show more".
- Decision: The original's draggable card structure is the base, and the fork's card contents sit inside it.
  The fork's paging per column is kept.
- Why: The two sides changed different layers, so both features stay. Boards are never sent as partial slices,
  and a row limit shows the first cards of each column, so the drop position stays correct.

**Drags inside an embedded database**

- Original: wraps embedded database blocks in an element that stops drag events from reaching the page
  (`InnerDrags`).
- Fork: stops propagation in each drag handler: board card, calendar entry, table row and column header.
- Decision: Both kept. The fork's stop is also added to the original's rewritten board-card handler.
- Why: Both sides fixed the same bug, and the fixes do no harm together. The calendar block is not wrapped by
  `InnerDrags`, and boards inside row bodies render outside it, so removing either fix would weaken one path.

## Server routes, sharing and public forms

**Duplicate answers on a public database form**

- Original: a public form creates its row as the form's author. Any inner error other than 403 or 404 reached
  the visitor with its message.
- Fork: unique constraints. A refused value gets a message that names the existing row's title and id, and the
  constraint.
- Decision: In `apps/server/src/routes/database-forms.ts`, a unique-constraint refusal becomes
  `409 answer_duplicate` with a translated text (`dbForm.duplicate`) that names no row. Inner messages reach
  the visitor only for 400 refusals of the answer's values; anything else gets the generic `dbForm.failed`. A
  test checks that the answer holds neither the other row's title, its id nor the constraint id.
- Why: The fork's message was written for editors. Passed to anyone with the form link, it let visitors probe
  values and learn other rows' titles and ids. Visitors are still told why an answer was refused. The code
  `answer_duplicate` matches the form's other codes and does not expose the mechanism.

**API tokens and public database forms**

- Original: added `GET`, `PUT` and `DELETE /api/databases/:id/form` for editors. The general token rule for
  `/api/databases/...` also let read-write API tokens create, read or remove a form.
- Fork: tokens may not touch sharing or public links, and sensitive database routes are refused to tokens one
  by one.
- Decision: The merge itself kept the original's behaviour, because the gap predates the fork. Right after
  the merge (commit `275d677`), API tokens were refused on `/api/databases/:id/form` for every method. The
  server-wide list `/api/admin/database-forms` stays out of token reach. Signed-in editors keep the whole
  feature.
- Why: A form is a public link that lets anyone holding it add rows. It is audited with page public links,
  which tokens already cannot touch. No MCP tool uses these routes.

**Page history restores**

- Original: adds `POST /api/pages/:id/history/:versionId/restore-block`, which restores one block. The
  versions it records carry no token name.
- Fork: a whole-version restore made with an API token records the token's name. Appending content goes
  through `appendDocToPage`.
- Decision: Both kept. `restore-block` records no token name. The unused `appendContent` import was dropped.
- Why: Tokens cannot call `restore-block` (it is not on the token allowlist), so the name would always be
  empty. The fork's `appendDocToPage` replaced the only use of `appendContent`.

**Public pages and mini-site search**

- Original: mini-sites: a site view, a search route limited to the site's pages, and page fonts on public
  pages.
- Fork: public database pages build read-only views first. Views with relation identity filters are sent with
  `Cache-Control: private, no-store`.
- Decision: Both kept in `apps/server/src/routes/public.ts`, with every access check from both sides.
- Why: The changes do not overlap. The fork did not touch search or mini-sites, so the original's search query
  is still valid.

**Desktop sync**

- Original: syncs the page font.
- Fork: syncs views with relation identity filters, validated when pulled and when changes are applied, behind
  a capability flag.
- Decision: Both kept in `apps/server/src/sync.ts` and `apps/server/src/routes/sync.ts`.
- Why: The changes are independent, and both are needed.

**Merging select options and form conditions**

- Original: a form question can be asked only when an earlier answer is, or is not, a given option. The
  condition stores the option id.
- Fork: merging options moves cells to the target option and rewrites view filters, formatting rules and
  collapsed groups.
- Decision: The merge, in the same transaction, also points form conditions at the target option. The merge
  report counts the form (`forms`).
- Why: Otherwise a question asked when the answer "is" a merged option would never be asked again, and one
  asked when it "is not" would always be asked.

**Converting a property and form conditions**

- Original: form conditions compare the visitor's answer with an option id (select columns) or with typed text
  (text and number columns).
- Fork: converting a column's type rewrites view conditions, behind a confirmation.
- Decision: The conversion adapts form conditions on the column in `apps/server/src/property-conversion.ts`.
  An option id becomes its name and back; a text becomes the option or the number it maps to. Under
  `keep_as_option`, values a condition compares with become options, like unmatched cells. The dry run lists
  the affected questions (`formQuestions`, each with `adapted`), and applying needs `confirm`, as for views. A
  condition that cannot be adapted stays as it is and is named in the refusal. Conditions are never dropped.
- Why: A dropped condition would make its question always asked, which changes the form. A stale one would
  silently never hold. The report and the confirmation let people fix the mapping first, the same way the fork
  handles views.

**Restoring a converted property**

- Original: a form's questions and conditions live only in the form's settings, which people edit often.
- Fork: a snapshot taken at conversion lets a restore put back each view that nobody changed since.
- Decision: The snapshot also stores the form conditions the conversion changed, per question, under a
  reserved `"@form"` entry of its existing views data. A restore puts back each condition that still has its
  converted value. Hand edits and other changes to the form stay.
- Why: Comparing the whole form settings would let an unrelated edit, such as a corrected title, block the
  restore. The reserved entry needs no new column or migration, and view ids never start with `@`.

## Templates, attachments and mini-sites

**Template export**

- Original: template files (`.nootion-template.json`) drop relations to databases outside the template, and
  rollups through them, in one pass. View settings are exported as stored.
- Fork: rollups may target other rollups and filter or date on related columns. Identity filters
  (`contains_id` and `not_contains_id` with a row id) are checked on every write.
- Decision: Column removal in `apps/server/src/gallery.ts` repeats until nothing changes: a rollup goes when
  its relation, its target, its date column or any column of its filter went. View conditions on removed
  columns are removed, and so are identity conditions that name a row outside the template. When every
  condition of a filter tree goes, the older flat filters go too.
- Why: Before, a rollup over a removed rollup kept a dangling target, and row ids from outside the template
  travelled in downloadable files and server-wide templates. Conditions on removed columns were already
  inactive. Clearing the flat filters stops dormant filters from becoming active again.

**Template import**

- Original: inserts views from built-in, server or uploaded template files as they are.
- Fork: identity filters must pass validation on every write path.
- Decision: Each identity condition of an imported view is validated on its own. One that fails is removed,
  and the rest of the view is kept. Identity conditions in an imported rollup filter are removed.
- Why: Invalid identity views would break copying the page and desktop sync, but a stale condition in a file
  should not make the whole template unusable. Removing one can widen or narrow what a view shows, but never
  changes which rows a user may read: views are not access control.

**Unique constraints in templates and copies**

- Original: the template file format has no unique constraints.
- Fork: adds unique constraints. Page copies and space templates (`copyTree`) do not carry them; the lossless
  database export (`nootion-database/v1`) does.
- Decision: Neither template files nor page copies carry unique constraints. The comment on `templateToFile`
  points to the database export for a faithful copy.
- Why: A page used as a space template or as a server template now gives the same result. Losing a constraint
  loses no data. Carrying constraints would need a new file format and a check of the template's rows against
  them.

**Cover files**

- Original: keeps the 4.4.0 clean-up: the file of a removed or replaced cover is deleted when nothing else
  uses it. It does not check mini-site images.
- Fork: keeps that file among the page's files. Deleting an unused attachment is an explicit action.
- Decision: Kept the fork's behaviour. The comment in `PATCH /pages/:id` and the changelog say so.
- Why: The clean-up could delete a file the page still owned: one uploaded to the page, one brought by an
  import, or one used as the mini-site image.
- Later: the port of the original's sweep of unused files (`apps/server/src/attachment-uses.ts`) deletes such a
  file once nothing has shown it for 7 days. It counts every use the clean-up missed: other pages, the trash
  (which keeps a page's cover), page versions, mini-site images, import keys and templates. Page versions don't
  record covers, so a removed cover can be chosen again from the page's files during those 7 days. An
  administrator who wants the files kept turns the sweep off in Administration › Security.

**Mini-site preview image types**

- Original: accepted any `image/*` attachment of the published page.
- Fork: covers must be one of `COVER_IMAGE_TYPES` (PNG, JPEG, GIF, WebP, AVIF).
- Decision: The mini-site image uses the same list and is otherwise refused with `400 bad_image`. A test
  refuses an SVG.
- Why: SVG and HEIC files are only ever served as downloads, so they could never show as the site header or
  preview image. The web picker already offers only PNG, JPEG, WebP and GIF.

**Deleting an attachment used by a mini-site**

- Original: stores the mini-site preview image as an attachment id in `public_links.site_image`.
- Fork: refuses to delete an attachment (REST and the MCP tool `delete_attachment`) with
  `409 attachment_in_use` while a page's cover, content or file cells use it.
- Decision: `attachmentReferences` in `apps/server/src/attachments.ts` also finds published pages whose
  mini-site uses the file, and the 409 names them. Tests cover REST and MCP, and `docs/MCP.md` states the
  rule.
- Why: Otherwise deleting the file would leave a broken preview image.
- Later: `attachmentReferences` now relies on `attachmentUses` in `apps/server/src/attachment-uses.ts`, which
  reads every text column of the database, so mini-site images stay counted along with every other use.

## Translations

**Catalogue union**

- Original: added 315 keys and changed the plugin installation help text.
- Fork: added 193 keys and changed 18 texts (Notion import, rollup errors, gallery preview).
- Decision: Every catalogue holds the union of both sides plus one new key, `dbForm.duplicate`: 2989 keys
  each. Where both sides added keys at the same place, both sets are kept in alphabetical order. Each changed
  text follows the side that changed it. `dbForm.duplicate` uses the formal register in German and Spanish and
  the informal one in Italian, like each catalogue's other form texts.
- Why: No key had its text changed by both sides, and neither side touched the code behind the other's changed
  texts. The translation checks require French to match English exactly, German, Spanish and Italian to be
  complete, and placeholders to match.

**French Notion import help**

- Original: only re-wrapped `notion.details.help` and `notion.refreshHelp` in
  `packages/shared/src/i18n/fr.ts`.
- Fork: rewrote their text for the reworked Notion import, where a re-import keeps local edits and reports
  conflicts.
- Decision: The fork's French text, in the original's line layout.
- Why: Only the fork changed the meaning, and it describes the merged importer. The other languages already
  had the fork's text.

## Shared types

**Audit actions**

- Original: adds `database.form_created`, `database.form_changed` and `database.form_removed` to the sharing
  family.
- Fork: adds `file.deleted`, `import.bindings_released`, `import.database` and `export.database`.
- Decision: All kept in `packages/shared/src/audit.ts`.
- Why: They are different actions of different features. Every action the server emits is declared, and every
  declared action is emitted.

**Shared package exports**

- Original: exports its new modules (database forms, journal, fonts, themes, sites, gallery, history).
- Fork: exports its new modules (visualizations, view slices, stat tiles, format rules).
- Decision: All eleven `export *` lines kept in `packages/shared/src/index.ts`.
- Why: No two modules export the same name, so nothing is ambiguous.

**Page model**

- Original: adds the page font, the daily-note date, mini-site details on public links, and graph tags.
- Fork: adds `COVER_IMAGE_TYPES`.
- Decision: Both kept in `packages/shared/src/pages.ts`. `COVER_IMAGE_TYPES` sits above the cover gradients
  comment, so that comment stays attached to `COVER_GRADIENTS`.
- Why: The changes touch different names. The fork had inserted its constant between `COVER_GRADIENTS` and its
  comment.

## Documentation

**Changelog structure**

- Original: Added entries for its new features and three Fixed entries under `[Unreleased]`.
- Fork: two Changed entries and two Fixed entries.
- Decision: One `[Unreleased]` block in Keep a Changelog order: the original's Added entries, the fork's
  Changed entries, then both sides' Fixed entries.
- Why: The entries are independent, so all of them stay, in the standard sections.

**Changelog matches what ships**

- Original: no entry for the new account menu.
- Fork: an entry for four account tabs, and a sidebar entry whose shortcut list has no "Today's note".
- Decision: The account entry now describes the side menu that ships. The sidebar entry lists "Today's note
  once daily notes are on". A new Changed entry says that a cover's file now stays among the page's files.
- Why: Release notes must describe what users get. The fork's entry promised `/account#security` and arrow-key
  tabs, which do not exist in the merged code. Without the cover entry, upgrading users would lose a
  documented 4.4.0 behaviour with no note.

**API reference: both history routes, both file formats**

- Original: documents `restore-block`, the journal and template gallery routes, and public database forms.
- Fork: documents the whole-version `restore` route and many new routes, including the lossless database
  export.
- Decision: Both kept in `docs/API.md`. Template files and the lossless export are both documented.
- Why: They are different endpoints and features. Template files carry templates between servers; the export
  backs up and restores one database.

**API reference: session-only routes**

- Original: listed the journal, gallery, `restore-block` and admin form routes among token routes, though the
  token allowlist never allowed them.
- Fork: the token allowlist in `apps/server/src/api-tokens.ts` is the authority, and routes tokens cannot use
  are marked "(native session)".
- Decision: Those routes are marked "(native session)", and a sentence saying a token can reach the journal
  was removed. The allowlist is unchanged.
- Why: The reference must match what the code does. Whether tokens should reach these routes is a separate
  decision (see Follow-ups).

**README and guides**

- Original: describes daily notes, the template gallery, the graph, installing plugins from a `.zip` and
  CalDAV, and documents `PLUGIN_INSTALL` and its new editor features.
- Fork: adds its own project banner and governance links, and documents bulk receipts, upgrades from older
  data folders, logging and cover files.
- Decision: Both kept in `README.md`, `docs/DEPLOYMENT.md` and `docs/EDITOR.md`. The links they add were
  checked.
- Why: No paragraph was changed by both sides. The cover-file statement in `docs/EDITOR.md` matches the merged
  code.

**Root `package.json`**

- Original: newer `globals` and `prettier`.
- Fork: a pnpm override that pins `dompurify` to 3.5.1, to clear two security advisories.
- Decision: Both kept. The version stays 4.4.0.
- Why: The two sides changed different keys. The override is now redundant, since the original's Mermaid
  version already brings dompurify 3.5.1, but it does no harm.

## Follow-ups

These were left for later on purpose. Right after the merge, the five unused `account.tab.*` keys of the fork's
account tabs were removed and the comment at the top of `apps/server/test/migration-journal.test.ts` now
describes the hash-based migrator.

- Tests that pin migration hashes assume an LF checkout (the default on Linux and macOS, and in the CI
  containers). The migrator itself accepts either line ending, so no `.gitattributes` rule was added: line
  endings are handled as in the original project.
- Describe the form side effects of property conversion, restore and option merge (`formQuestions`, `adapted`,
  the `forms` counts and the `"@form"` snapshot entry) in the tool descriptions in `apps/server/src/mcp.ts`,
  in `docs/API.md` and `docs/MCP.md`, and in the `propertySnapshots.views` comment in
  `apps/server/src/db/schema.ts`.
- Decide whether API tokens should reach daily notes, the template gallery and block restore. They are
  session-only today. The comment in `apps/server/src/routes/journal.ts` suggests token access was meant:
  either add allowlist entries and remove the "(native session)" marks, or correct the comment.
- Add the "Public forms of databases" section to the table of contents of `docs/API.md`.
- The changelog's sidebar entry still says "44 px targets". The icons are 44 px high, and about 35 px wide
  when "Today's note" shows. Revisit the icon row's layout if more shortcuts are added.
- Remove the `dompurify` override from the root `package.json` once no dependency needs it.
- A text-to-number conversion reports a form condition as adapted when its value parses as a number but no
  valid answer can equal it, for example a value with a currency sign. This edge case is left as it is.
- Daily-note dates (`journalDate`) are not part of desktop sync, as in the original.
