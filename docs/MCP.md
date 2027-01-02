# Connecting AI agents (MCP)

Whispmind has a built-in [MCP](https://modelcontextprotocol.io) server, so that Claude or another AI assistant can
search, read and write your pages and databases, tick off your to-dos, read attached files, answer comments and remind
you, all of it as you and within the spaces you choose.

- [Which agents work](#which-agents-work)
- [Connecting Claude (claude.ai, desktop and mobile apps)](#connecting-claude)
- [Connecting ChatGPT](#connecting-chatgpt)
- [Connecting Gemini](#connecting-gemini)
- [Connecting Claude Code or another agent](#connecting-claude-code-or-another-agent): also Codex, Gemini CLI, VS Code and
  Cursor
- [Choosing the tools](#choosing-the-tools)
- [What an agent can do](#what-an-agent-can-do)
- [What an agent can't do, and why](#what-an-agent-cant-do-and-why)
- [Keeping an eye on agents](#keeping-an-eye-on-agents)
- [For developers](#for-developers)

The server's address is `APP_URL` followed by `/mcp`, e.g. `https://whispmind.example.com/mcp`. It is shown in
**My account › AI agents (MCP)**, with the steps for each of the agents below.

## Which agents work

The steps are those of the makers' own pages on **1 January 2027**, and the menus of other companies change: each part
has the link. "Tried" means that the program itself connected to a Whispmind server on that day and was given the
tools. The others are only described.

| Agent | From where | With | Needs | Tried |
| --- | --- | --- | --- | --- |
| [Claude](#connecting-claude) (web, desktop, phone) | Anthropic's servers | Sign-in | HTTPS, reachable from the internet; any plan (one connector of your own with Free) | no |
| [ChatGPT](#connecting-chatgpt) (web) | OpenAI's servers | Sign-in | HTTPS, reachable from the internet; Business, Enterprise or Edu | no |
| [Gemini](#connecting-gemini) (web, then phone) | Google's servers | Sign-in | HTTPS, reachable from the internet; a personal account, 18 or over, in the US, in English | no |
| [Claude Code](#claude-code) | Your computer | Token or sign-in | Nothing with a token; HTTPS for the sign-in | 2.1.358, both |
| [Codex](#codex) | Your computer | Token or sign-in | Nothing | 0.180.0, both |
| [Gemini CLI](#gemini-cli) | Your computer | Token or sign-in | A folder you trust | 0.74.1, token |
| [VS Code](#vs-code) | Your computer | Token or sign-in | Nothing | 1.151.1, token; the sign-in as far as Whispmind's page |
| [Cursor](#cursor) | Your computer | Token or sign-in | Nothing | no |
| [An agent of your own](#any-other-agent) | Anywhere | Token or sign-in | The Streamable HTTP transport | the libraries for TypeScript (1.10 to 1.32, and 2.6) and Python (1.9, 1.28 and 2.4), and FastMCP 4.2 |

**Sign-in** opens a page of Whispmind, where you choose the spaces, whether the agent may write, and its tools. A
**token** is made under **My account › API tokens** and goes along with each request.

## Connecting Claude

Claude's custom connectors work on claude.ai and in the desktop and mobile apps, on every plan; with Free, you can
have one ([Anthropic's
guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)).

1. Whispmind must be **reachable from the internet over HTTPS**: Claude connects from Anthropic's servers, not from your
   computer. Put Whispmind behind an HTTPS reverse proxy or a tunnel (Cloudflare Tunnel, Tailscale Funnel…) and set
   `APP_URL` to that public `https://…` address (see [DEPLOYMENT.md](DEPLOYMENT.md)). The proxy must pass on `/mcp`,
   `/oauth/…`, `/api/…` and `/.well-known/…`, which it does when it forwards everything to Whispmind.
2. In Claude, open the connectors page, [claude.ai/customize/connectors](https://claude.ai/customize/connectors), choose
   **+ Add**, then **Add custom connector**, paste the server's address and choose **Continue**. Leave the sign-in method at
   **OAuth** and choose **Add**. No client id or secret is needed. With Team and Enterprise, an owner adds it first, under
   **Organization settings › Connectors › Add › Custom › Web**; then each member connects on the connectors page.
3. Claude opens a Whispmind page (sign in if asked). Choose the spaces Claude may reach. **Read only** is chosen at first:
   choose **Read and write** if Claude should write, too, and [which tools](#choosing-the-tools) it gets. Then **Allow**.

The connection then shows in **My account › API tokens** as a *connected app*. Revoke it there to disconnect Claude at
once. Signing in again from Claude asks you again. What was set up with it goes on: routines of a database, and templates
on a schedule. They stand in the list of changes below the connections. End them there, in the database or on the template.

Behind the scenes this is OAuth 2.1 with PKCE. Claude tells Whispmind who it is, gets a code once you allow it, and
exchanges it for an access token that lasts an hour and that it renews by itself.

An app says who it is in one of two ways:

- **By an address of its own**, such as `https://claude.ai/oauth/…`. While you are asked, your server loads the small file
  there, which names the app and says where it may be sent back to. The page shows the host of that address beside the name,
  which is the app's own choice and can change, and so does **My account › API tokens**. If the access goes to a program on your own computer, the page warns you: any program
  there can claim to be the app.
- **By registering with your server**, as all apps did before. They still do where the server can't load such files, because it
  has no internet or because an administrator turned off **Let apps and agents identify themselves by an address** in
  Administration › Security.

A connected app that makes no request and renews nothing for 90 days is disconnected: at its next try the server
refuses it, the connection leaves **My account › API tokens**, and the app has to be allowed again as in step 3. An
app with an address of its own can ask again at any time. Of an app that registered, Whispmind keeps what it knows for
at least a day after that, so that it gets the same page when it asks again right away. Later that may be gone:
Whispmind then shows "This connection request is not valid. Start again from the app.", and the connector has to be
removed in the app and added again. Personal tokens are not concerned: they end on the date chosen for them, or never.

## Connecting ChatGPT

ChatGPT takes servers of your own on the web alone, and OpenAI names **Business, Enterprise and Edu** for it, where an
administrator or owner sets it up ([OpenAI's
help](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt),
[guide](https://developers.openai.com/api/docs/guides/custom-mcp-server)). Whispmind has to be reachable from the
internet over HTTPS, as for Claude.

1. Open [chatgpt.com/plugins](https://chatgpt.com/plugins), choose the plus sign, then **Add custom MCP server**.
2. Give it a name and paste the server's address. Choose **OAuth**, without a client id.
3. Read the warning, choose **I understand and want to continue**, then **Create as a plugin**, and install it.
4. ChatGPT opens a Whispmind page, as Claude does in step 3 above.

In a chat, type `@` and choose it. ChatGPT asks before each tool that isn't marked as reading only, and tells them
apart by the marks Whispmind sets.

Known not to work: the phone apps.

Deep research and company knowledge only read, with a pair of tools whose form OpenAI sets, `search` and `fetch`. Whispmind
offers `fetch` to connections made from ChatGPT, also to those that only read: it gives the whole text of something that
`search` found, with its address as the source. Other agents don't get it, as `read_page` does the same. It follows
OpenAI's guide, and wasn't tried with the research itself. Research that you start over OpenAI's API with a token of
yours doesn't get it.

## Connecting Gemini

The Gemini app takes servers of your own as **custom apps**. For now Google offers that only to people of 18 or over
in the US, with a personal account (not one of work or school) and in English, while **History** is on ([Google's
help](https://support.google.com/gemini/answer/17209137)). Whispmind has to be reachable from the internet over HTTPS,
as for Claude.

1. On a computer, open [gemini.google.com](https://gemini.google.com), then **Settings › Connected Apps**.
2. Under **Custom apps**, choose **Add a custom app**, paste the server's address and choose **Next**. No credentials are needed:
   Gemini registers with your server.
3. Gemini opens a Whispmind page, as Claude does in step 3 above.

It then works in the phone app as well. Type `@` in a prompt and choose it. Gemini asks you before it writes. For the
command line, see [Gemini CLI](#gemini-cli).

## Connecting Claude Code or another agent

Agents on your own computer can use a **personal token**, and so work on your local network too, without HTTPS:

1. In **My account › API tokens**, create a token for the spaces the agent should reach, read only or read and
   write, the latter with [the tools](#choosing-the-tools) it needs.
2. Add the server with the token, in place of `nt_…` below.

Or they **sign in**, as Claude does above: then leave the token out. The page that opens warns you that the access
goes to a program on your own computer. Whoever can read the settings of an agent can use a token that stands in them.

### Claude Code

```sh
claude mcp add --transport http whispmind https://whispmind.example.com/mcp --header "Authorization: Bearer nt_…"
```

To sign in instead, leave out `--header …` and run `claude mcp login whispmind`, or `/mcp` in a session. Claude Code
sends what it signs in with only over HTTPS, or to `localhost`: with an `http://` address on your network, use a
token. It loads the tools when it needs them, and the nine of every day at once. An answer of more than 50,000
characters goes into a file that it can search ([Anthropic's guide](https://code.claude.com/docs/en/mcp)).

### Codex

```sh
codex mcp add whispmind --url https://whispmind.example.com/mcp
```

It signs in right away. If it says that the sign-in failed, run `codex mcp login whispmind`. With a token: keep it in
an environment variable and add `--bearer-token-env-var WHISPMIND_TOKEN`. In the desktop app and the IDE extension:
**Settings** (or the gear) **› MCP servers › Add server**, **Streamable HTTP**, the address, then **Authenticate**.
They share `~/.codex/config.toml` ([OpenAI's guide](https://learn.chatgpt.com/docs/extend/mcp)).

### Gemini CLI

```sh
gemini mcp add --transport http --scope user --header "Authorization: Bearer nt_…" whispmind https://whispmind.example.com/mcp
```

`gemini mcp list` says whether it is connected. In a folder that you haven't trusted, it stays **Disabled**: start
`gemini` there once, and it asks you. To sign in instead, leave out `--header …` and type `/mcp auth whispmind` in a
session ([guide](https://geminicli.com/docs/tools/mcp-server/)).

### VS Code

Run **MCP: Add Server** from the Command Palette, choose **HTTP**, paste the address and give it a name. VS Code opens
the Whispmind page by itself. The page starts with **Read only**: choose **Read and write** if it should write. Or
with a token, in `.vscode/mcp.json` of a folder, for which VS Code asks you once:

```json
{
  "inputs": [{ "type": "promptString", "id": "whispmind", "description": "Whispmind token", "password": true }],
  "servers": {
    "whispmind": { "type": "http", "url": "https://whispmind.example.com/mcp", "headers": { "Authorization": "Bearer ${input:whispmind}" } }
  }
}
```

A request may have at most 128 tools over all servers. All of Whispmind's are 90: [choose
groups](#choosing-the-tools), or untick some under **Configure Tools**. Microsoft is moving the settings of agents to
a file `.mcp.json`, in which `${input:…}` isn't known
([guide](https://code.visualstudio.com/docs/copilot/customization/mcp-servers),
[reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)).

### Cursor

In `~/.cursor/mcp.json` for all projects, or `.cursor/mcp.json` in one:

```json
{
  "mcpServers": {
    "whispmind": { "url": "https://whispmind.example.com/mcp", "headers": { "Authorization": "Bearer ${env:WHISPMIND_TOKEN}" } }
  }
}
```

To sign in instead, leave out `headers`. The servers stand under **Customize**, where you turn them on and off, and
Cursor asks before it uses a tool. Agents in the cloud don't read the file in your home folder. Its documentation has
moved and now speaks of Grok Build ([guide](https://cursor.com/docs/context/mcp)).

### Any other agent

Give it the address. It needs the **Streamable HTTP** transport (not the older SSE one alone), and either sends the
header `Authorization: Bearer nt_…` or signs in with OAuth, for which it registers by itself. See [For
developers](#for-developers).

## Choosing the tools

An agent that is offered few tools starts quicker, costs less and picks the right one more often. So a new connection that may
write begins with **Pages and rows**, and you tick what else it needs, on the page where you allow the app or with the token:

| Group | What for |
| --- | --- |
| **Pages and rows** | Pages and their history, rows, also up to 100 at once, to-dos and reminders, comments, daily notes, templates, files, the trash |
| **Building databases** | New databases, their columns, choices, constraints, views and row templates, sub-items and dependencies |
| **Dashboards** | Widgets, charts, maps, linked views, columns on a page |
| **Routines** | Automations of a database, templates on a schedule |
| **Bulk and exchange** | CSV files and whole databases in and out, rows matched on a value that doesn't repeat, receipts for scripts, covers and images from the web, files as bytes |

Searching, reading pages and querying databases come with every group. You can change the choice at any time under **My account ›
API tokens**, with **Change tools**; the app gets the others once it loads its list of tools anew, usually in a new chat. Asked for
something whose tools are off, the agent is told which group it is and where you turn it on.

Connections from before the update have all tools, and a connection that only reads has all that read.

**This is no lock.** A token can do over the [REST API](API.md) all that its spaces and its access allow, whatever its tools are. What
protects you are the spaces you choose, and **Read only**.

## Pages to pick, and commands

Some clients let you pick a page yourself, rather than describe it and let the agent search: in Claude Code, type `@`, and
pages stand beside your files. The list has the 100 pages and 50 databases that were changed last, in the spaces of the
connection. Any other page is found by the words of its title, where the client asks for it while you type. It is read as
`read_page` reads it, a long one its first part.

**The titles of these pages show in the client**, before you have asked the agent for anything: clients fetch the list when
they connect.

There are also four commands for what is asked often. Claude Code has them under `/`, with the name of the server:

| Command | What it does |
| --- | --- |
| `plan_day` | What is due today and what is late, from your to-dos, reminders and databases, in an order to do it. Changes nothing. |
| `weekly_review` | What changed in the last seven days, what is still open, and what comes next. Changes nothing. |
| `file_inbox` | Suggests a place for each note in your inbox, waits for your answer, then moves them. For connections that write, with **Pages and rows**. |
| `table_from_text` | Makes a database of a list or a text in the chat, once you agree to its columns. For connections that write, with **Pages and rows** and **Building databases**. |

The agent then writes to you in the language of your account. The texts of the commands are the same for everybody, and
nothing from a page is in them: a model takes them for your own words.

## Asked before what can't be undone

An agent says by itself that something is confirmed (`confirm: true`), and a page with instructions hidden in it could talk
it into that. So where your client can show a question, Whispmind asks **you**, in your language and with names and
numbers: *Delete the column “Phone” of “Guests” with 312 values? This can't be undone.* Only your yes does it. That goes for:

- deleting a column with values in it, also when a conversion cleared them, and removing choices that rows use;
- merging choices that rows use;
- turning sub-items or dependencies off while rows are linked;
- putting a converted column back, when rows got other values since;
- deleting a view, a routine or an attached file;
- moving a page to another space: the question says who sees it then;
- rewriting a page, or a part of it, when blocks would lose what Markdown can't say.

Values of rows in the trash count as well, as these rows can come back.

You aren't asked about what you can take back: the trash, an older version of a page, a column that is converted (its last
five conversions). Nor about changed cells, views and routines: what a cell held is in the answer that the agent gets, and
only there, and so is the schedule that a template had. Nor about what an agent writes or copies into a space or under a
public page that it reaches, where others read it. And never about what would be refused anyway.

Your yes holds for what the question said. When a number in it changes before you answer, you are asked anew, and after ten
minutes as well. After a no, the agent is told to leave it, and to ask you what you want instead.

**This is a help, and no lock.** A program can answer by itself, and over the [REST API](API.md) a token is asked nothing.
What protects you are the spaces you choose, and **Read only**.

It needs a client that speaks version 2026-07-28 of the protocol and can show questions. With any other, the agent's
`confirm` is enough, as before: leave the question on that your client itself can ask before such tools.

**Runs that nobody watches**, such as one that starts every night: if the client says that it can ask, and nobody is there to
answer, the step is refused, and nothing is done. Make a token of its own for them and turn on **Works without me**, under
**My account › API tokens › Change tools**. The agent's `confirm` is enough then. Only you can turn it on, in the app, and it
changes nothing of what the token may do.

## What an agent can do

| Tool | What it does |
| --- | --- |
| `search` | Searches titles, content, values of database rows and attached files (PDFs, scans); filters: space, kind, database, author, edited since. Each result has its address, its space, for a row its database, and who changed it last. The answer is `{ "results", "nextOffset" }`: `offset` goes on beyond the 50 of one answer. |
| `whoami` | The user it acts as (id, name, role), the spaces it reaches, whether it may only read, which groups of tools are off (`toolsOff`), and the ids of the person's home page, start page, inbox and journal (`places`). The e-mail address is not told. |
| `list_spaces`, `list_pages` | The spaces it can reach, with `includeMembers` also who is in them, by id and name; and the tree of pages and databases of one, with `fullWidth`, `compact` and `locked` where a page has them, or a part of it (`parentId`, `depth`, `limit`). |
| `read_page` | A page as Markdown (or as the editor's JSON, with `format: "json"`), with its place in the tree, its address, whether it is public, how many pages link to it (`include: ["backlinks"]` lists them), how many comment threads are open, its `icon` and `font` (when it has one), its settings where they are on (`fullWidth`, `compact`, `locked`, `template`) and the blocks its Markdown says nothing of (`hiddenBlocks`); for a database row, its cell values too. A long page comes in parts, by offset or by heading: see [Long pages and large spaces](#long-pages-and-large-spaces). |
| `list_databases`, `get_database` | Databases and a database's columns, select options, views, description and page settings. Use list_databases for fresh bulk contract discovery. |
| `issue_bulk_operation_ids` | For scripts: issue bounded, nonrenewable V2 operation identities for newly intended bulk writes. |
| `get_bulk_receipts` | Read-only status of your own bulk operations by identity, without reserving them. |
| `get_database_schema` | Property IDs, types, positions and native configuration, without row values. |
| `list_todos`, `check_todo` | The open to-dos of all pages with the person's own reminders, by date; and checks them off, up to 50 at once, without touching anything else of their list. See [To-dos and reminders](#to-dos-and-reminders). |
| `add_reminder` | A reminder for the person themselves, about a page or about a new note in their inbox. |
| `list_comments`, `add_comment`, `resolve_comment` | The comments on a page; an answer, or a comment on the whole page; and a thread resolved or opened again. See [Comments](#comments). |
| `read_attachment` | What is in an attached file: the text of a PDF, a scan or a text file, in parts, or a picture to look at. See [Reading files](#reading-files). |
| `download_attachment` | For programs: reads an authorized attachment as bounded base64 chunks with SHA-256. |
| `upload_attachment` | Uploads bounded base64 file bytes (up to 1 MiB) to a page or row: an image (AVIF too), a PDF, a text, Markdown, CSV or JSON file, or a sound. |
| `create_upload_url` | Returns a short-lived, single-use URL for uploading one file up to the server limit to a page or row. |
| `delete_attachment` | Deletes a page's or row's attachment for good, once no page uses it any more. |
| `import_images_from_urls` | Downloads up to 100 images from public addresses on the server and attaches each to an existing row, optionally into a file property; per-item report. Only while an administrator has turned image imports on. |
| `set_page_covers` | Sets the page cover of up to 100 rows from an image already attached to each row, or from an address while image imports are on; per-item report. |
| `list_database_views`, `list_database_charts` | Reads native view configuration and top-level charts on a page. |
| `list_linked_database_views` | Discovers accessible linked database blocks, saved local views and placement revision. |
| `create_linked_database_view`, `add_linked_database_view`, `update_linked_database_view` | Inserts a linked block, adds local tabs or updates one local view. |
| `list_dashboard_layout` | Discover native physical layout and stable addresses without modifying content. |
| `create_dashboard_column_group` | Create two or three native columns at a guarded root position. |
| `resize_dashboard_column_group` | Resize or reset existing native column widths, or keep the columns side by side on a phone, in place, with guarded ordered identities. |
| `list_dashboard_widgets` | Discovers accessible database-backed native widgets and a placement revision. |
| `create_dashboard_widget`, `update_dashboard_widget` | Inserts or patches one typed native widget without replacing the page; `update_dashboard_widget` can also change the widget's kind within its family. |
| `delete_page_block` | Removes one block of the page root or of a native column (widget, linked database block, text, list, image…), guarded by a fresh revision and `confirm: true`; the previous content stays in the page's history. |
| `create_database_view`, `update_database_view` | Creates and configures ordinary database views. |
| `delete_database_view` | Permanently deletes an ordinary database view, never the last one. |
| `append_database_chart` | Appends a native dynamic chart to an authorized page. |
| `query_database` | Rows filtered and sorted, optionally only those that hold the words of `search`, with their values by column name (and `icon` for rows that have one). |
| `aggregate_database` | Counts matching rows per value of one property, with optional measures (sum, average, min, max, count of empty cells…) per group and in total; `search` narrows what is counted. |
| `create_page` | A new page, with its content in Markdown or as the editor's JSON (Markdown with callouts, toggles, highlighted and underlined text included; see [API.md](API.md#page-content)). `fullWidth` sets its width; without it, the user's own setting counts (**My account › Appearance**). |
| `capture_to_inbox` | Drops a quick note in your inbox, to file later. |
| `append_to_page`, `replace_page_content` | Adds to a page, or rewrites it, with Markdown or with the editor's JSON (the previous content stays in its history). |
| `replace_page_section` | Rewrites the blocks under one top-level heading, keeping every other block. Like `replace_page_content`, it refuses to take blocks apart that Markdown can't say in full, unless told so. |
| `list_daily_notes`, `open_daily_note` | Lists the daily notes between two days (available to read-only tokens), or opens the note of a day, made if it does not exist yet. |
| `list_templates`, `use_template` | Lists the templates a page can start from (available to read-only tokens), or starts a page from one. |
| `set_template_schedule` | Makes a page or a row from a template again and again, every Monday at 8 say, or ends that. |
| `list_page_versions`, `read_page_version`, `restore_page_version` | Lists, reads and restores versions from a page's history. |
| `update_page` | Changes the title, icon, cover or font (`font`: `sans`, `serif`, `mono`, the id of a font that administrators added, or null for the server's default), its settings (`fullWidth`, `compact`, `template`, `locked: true`), the `description` of a database, and for a database row how its properties are listed (`propertiesDisplay`). |
| `move_page` | Moves a page or database under another one or to the root, to a place among its siblings, or with `confirm: true` to another space. |
| `duplicate_page` | Copies a page or database with all that is under it, right after it. |
| `trash_page`, `list_trash`, `restore_from_trash` | Moves a page, database or row to the trash, or up to 100 of them, lists what is in the trash of a space, and brings it back. |
| `create_map_block`, `update_map_block` | Puts a [map](#maps) of a database on a page, or changes which database it shows and how far its list reaches. |
| `create_database` | A new database with the columns asked for, among them `place` for coordinates (see [Maps](#maps)). The title column is there by itself. Under a page it is listed in the sidebar; `create_linked_database_view` shows it on the page. |
| `create_database_property`, `update_database_property` | Creates typed properties, including two-way relations, rollups and formulas; renames or updates safe settings and select options, where a property shows when a row is opened as a page (`config.pageVisibility`) and what it is for (`config.description`, any type). |
| `delete_database_property` | Deletes a property no formula or rollup depends on; erasing values needs explicit confirmation. |
| `convert_database_property`, `restore_database_property_snapshot` | Converts a property's type with a mapping, a dry run and unmatched-value handling; restores the last conversion's type, options and cells. |
| `merge_select_options` | Moves the cells of select options (named by id or name) into another option, then removes them; views, forms and automations follow. |
| `set_database_structure` | Turns sub-items or dependencies of a database on or off; erasing links needs explicit confirmation. |
| `set_database_unique_constraints` | Declares values that must not repeat across a database's rows (alone or as a combination); refuses duplicates already there. |
| `list_database_automations` | Lists a database's automations ([routines](ROUTINES.md), as the app calls them) with trigger, steps, enabled state and the last 20 runs, with older ones that failed in the last 7 days (status, duration and, for those that run as the token's user, error), as far as the token's user may see them. Available to read-only tokens. |
| `create_database_automation`, `update_database_automation`, `delete_database_automation` | Creates, edits, pauses or resumes, and deletes automations: row added, removed or changed, column changed, date reached, a schedule with one or several times, or only by hand, with conditions and a time zone. Webhook, open-link, notify, add-to-page and AI steps cannot be written. |
| `describe_format` | All that the larger settings of other tools take, with examples: of a view, a widget, a property and an automation, and the blocks that Markdown can't write (columns, a countdown, a habit tracker, a button with a form…). Only for connections that write. |
| `create_database_export` | A short-lived, single-use download URL for one database: as CSV for a spreadsheet or as JSON, all of it or one view, or as a lossless export (schema, views, constraints, rows, relations by id, file references). Available to read-only tokens. |
| `import_database` | Adds the rows of a CSV file to a database, or imports a lossless export, uploaded with `create_upload_url`, as a new one; `dryRun` only reports. See [CSV files](#csv-files). |
| `add_database_row`, `update_database_row` | Adds a row (with its page content, as Markdown or as the editor's JSON; `afterRowId` says after which row of the manual order), or changes cells and says what they held before. |
| `duplicate_database_row`, `move_database_row` | Copies a row right after it, or changes its place in the manual order. |
| `list_row_templates`, `create_row_template`, `set_default_row_template` | The row templates of a database (the list also for read-only tokens): makes an empty one, to be filled like a row, and chooses the one new rows start from. |
| `reorder_database_properties`, `reorder_database_views` | Puts all columns, or all views of a database, in a new order at once. |
| `add_database_rows`, `update_database_rows` | Adds or changes up to 100 rows of a database at once, and says what the changed cells held before. For scripts, with an identity and a receipt for each write. See [Many rows at once](#many-rows-at-once). |
| `upsert_database_rows` | Creates or updates up to 100 rows matched on one unique constraint; per item `created`, `updated`, `unchanged` or `rejected`. |

With read-only access, an agent only gets the reading tools, but for `list_trash`: the trash names what may be restored,
which it can't do. It acts as you: it can't reach what you can't, and its changes show at once to people who have the page
open.

The runtime tool catalogue (`tools/list`) and its input schemas are the authority for parameters, limits, allowed types and defaults, and `describe_format` for the larger settings that the catalogue only names. The sections below describe behavior that is not apparent from the schema. See [API.md](API.md) for native routes and [source](../apps/server/src/mcp.ts) for the definitions.

### What an agent can't do, and why

"REST" says whether the same token can do it over the [REST API](API.md): a script may, where a model that has just
read a stranger's text shouldn't.

| | Why | REST |
| --- | --- | --- |
| **On purpose** | | |
| Share a page, make or change a public link or a form, invite people | Who sees something is for people to decide. An agent is told that a page is public, no more. | no |
| Your account, tokens, sign-ins, groups, the administration | A connection never has more power than you gave it. | no |
| Delete pages, databases and rows for good | What an agent deletes goes to the trash, and comes back from there. | no, but for the [desktop app's sync](API.md#tokens) |
| Mention people in Markdown or in a comment | It would speak in your name. An answer to a comment tells those who wrote in its thread. The editor's JSON (`content`) is taken as it is: whoever a mention in it names is told, as by you. | yes |
| Steps that notify people | They would be told in your name. | no |
| Steps of routines and buttons that call an address or open a link | A model shouldn't be able to send your pages anywhere. | yes |
| Steps that ask the AI | They are set up in the app, where you see what they may read. | no |
| Say who may change a routine | That is its owner's, in the app. | no |
| Take a lock off | A lock is there to keep text from being changed. | yes |
| Press a button | It does what somebody else set up, in your name. | no |
| The [AI assistant](AI_ASSISTANT.md) and plugins | Two models would act on each other's word. | no |
| **Not yet** | | |
| Change or delete a comment, comment on a passage | Quote the passage in a comment on the page. | your own: change and delete |
| Change, put off or delete a reminder | It can set one and mark it as done. | no |
| Your notifications, favourites and settings | | no |
| Move a row to another database | Copy it there, and move the old one to the trash. | no |
| Add to a list cell without sending all of it | It reads the row first. | no |
| Steps of a routine that add text to a page, dates that move along when a row waits for another | Set up in the app. | yes |

What it can do and can't be undone: delete a column, a choice, a view, a routine or an attachment, turn sub-items or
dependencies off, and overwrite cells. For values that would be lost, `confirm: true` is needed, and
[you are asked](#asked-before-what-cant-be-undone) where your client can show a question; an attachment is refused while a
page uses it; and changed cells are in the answer as `previous`.

### Arguments, refusals and people

A tool refuses an argument it doesn't know, and says which it knows: nothing is done, rather than something else than was asked. That holds for the entries of its lists and for settings within others, too. Ids are named alike in all tools (`spaceId`, `pageId`, `databaseId`…). `search` also takes the names it had at first, `space_id`, `database_id`, `author_id` and `edited_since`.

A refusal says what would be right: the columns of the database for one that isn't there, the choices of the column (the first 30) for an unknown one, the form of a value that doesn't fit. In the bulk tools, a rejected item has the reason in words as `message`, once for each reason. What doesn't exist and what the connection doesn't reach get the same answer; `search` and `list_todos` refuse a space, page or database of that kind, rather than say that nothing was found. A row can't be moved to another database: copy it there and move the old one to the trash.

The settings of a view, a widget, a property and an automation are too large for the list of tools: it names them in a line, and `describe_format` says all of each kind (`view`, `widget`, `property`, `automation`), with examples that work once the ids are filled in. They are checked as strictly as everything else. A refusal names the setting that is wrong (`config.filterGroup.children[0].operator`), what it takes, and the kind to ask `describe_format` for.

A filter of `query_database` and `aggregate_database` that can't be applied is refused as well: one whose operator isn't one of the column's (`contains` on a select), whose value has another form (`this week` for `this:week`), or that names a choice there isn't. The filters of a view (`viewId`) are taken as the app takes them: one that nobody has finished yet is passed over.

People are taken by their exact name (in capitals or not), by id, or as `me`: in the cells of a person column, in the filters of `query_database` and `aggregate_database` and as `authorId` of `search`. A name is looked for among the people of the spaces that the connection reaches, those that `list_spaces` lists with `includeMembers`; nobody else is told of, and no e-mail address. A name that several of them have is refused with their ids. Putting somebody into a cell tells nobody.

Every tool states all four marks of the protocol. `readOnlyHint` is on the tools of a read-only connection and on `list_trash`. `destructiveHint` is on what removes or moves something, rewrites the content of a page or a part of it, changes the cells of a row or a column that is there, or merges choices: clients may ask you before such a call, and most let you allow a tool for good. Changing the title or look of a page, a view, a widget or an automation has no such mark.

### Addresses and places

Answers give the address of a page as `url`: `APP_URL/page/` followed by its id. `list_pages` and `query_database` say so once, in their description. It opens for whoever is signed in and may read the page. `create_page` and `create_database` need no `spaceId` when they get a `parentId`. `public: true` in `read_page`, `get_database` and `move_page` means that a public link leads to the page, its own or one of a page above it: whoever has that link reads what is added. No tool makes, shows or changes such a link.

`places` in `whoami` has the ids of the person's own pages: `home`, `start` (the page the app opens with, if they chose one), `inbox` and `journal`, each if there is one and the connection reaches it. Asking makes none of them. `linkedFrom` in `read_page` counts the pages that link to a page, the one above it included when that shows a link to it; `include: ["backlinks"]` lists up to 100 of them with the words around the link. `trash_page` answers how many pages link to what went. `inTrash` in `read_page` names the pages it links to that are in the trash, such as the notes of an inbox that was filed.

### Page content and history

`read_page` returns `contentRevision`, a hash of the page's current content. `replace_page_section` replaces the blocks under one unique top-level heading, up to the next heading of the same or a higher level, with parsed Markdown; the heading and every other block (charts, widgets, linked views, columns) keep their identity. The heading is matched on its plain text (without Markdown marks; of a date in it the day, as `2027-01-08` or as it was read; of a mention nothing). Headings in the new body that are of the same or a higher level start new sections. Pass `expectedRevision` to refuse when the page changed since it was read; missing or duplicated headings and locked pages are refused. The content before and after is kept as versions.

With `format: "json"`, `read_page` gives the content as the editor's JSON: the object about the page comes first, then an empty line, then the JSON. `create_page`, `append_to_page`, `replace_page_content` and `add_database_row` take it back as `content`, in the place of `markdown` (both, or neither where one is needed, is an error). That is the way to change a page with columns, colours, charts, buttons or linked databases without taking them apart. A synced block is only its reference in it. A file block or a player can be put anywhere this way, for a file that is attached to the page: `{ "type": "fileAttachment", "attrs": { "url", "name", "size", "mimeType" } }`, a `video` with `src`, an `audio` with `src` and `name`. `replace_page_section` and `add_database_rows` take Markdown only. `describe_format` with the kind `block` shows the blocks that Markdown can't write. An attribute that a block doesn't have is named in the answer, with those it has (`unknownAttributes`): it does nothing.

`replace_page_content` with `content` makes the page exactly that, and writes only what differs: blocks that come back as they were read stay as they are stored, with their mentions and reminders and the comments on them, and whoever has the page open keeps their cursor in them; one that is moved is written anew as it was, and comments on it lose their place. Sent back as it was read, it changes nothing. In a block that changed, as in content that is added, the mentions become the token's user's and a reminder stays only when it is theirs. With `expectedRevision`, the `contentRevision` that `read_page` gave (or the `revision` of the last answer), the rewrite is refused when the page changed meanwhile, with Markdown too; without it, what somebody wrote since then is replaced and stays in the history. Content is refused, with the reason, when a block stands where the editor can't have it (a column outside its group, text at the top of the page), when a button names what the token doesn't reach, and when a new or changed button has settings that can't be read.

A date in a page reads as a link, `[2027-01-08 09:00](date:2027-01-08T09:00)`, and the writing tools take it: `- [ ] Send the offer [Fri 8 Jan](date:2027-01-08)` is planned for that day, and `list_todos` and **Tasks** have it there. The words in the brackets are free and aren't kept. Such a date carries no reminder: `add_reminder` sets one. People stay as they are, since a mention would tell them: `@Name` in Markdown is plain text.

`replace_page_content` rewrites the whole page. Neither it nor `replace_page_section` takes blocks apart that Markdown can't say in full: a block whose Markdown comes back as it was read stays as it is stored, a change to one that holds more (colours, columns, files, people, reminders…) is refused with `content_loss` and names the blocks unless `confirmLoss: true`, and a block without any Markdown (a chart, a widget, a button) at the root of the page stays between its neighbours. One within another block, such as a chart in columns, stays as long as that block does: the refusal says what the block holds, and `confirmLoss: true` deletes it too. `read_page` lists those blocks as `hiddenBlocks` with their path in the page, both writing tools list the ones that stayed at the root, and `delete_page_block` removes one. The rules are those of `keep` in the [API](API.md#rewriting-without-losing-blocks). `restore_page_version` puts a listed version back; the current content is kept as a version first, so a restore can be undone. Read-only tokens can list and read versions.

### Long pages and large spaces

A client takes only so much from a tool at once: about 150,000 characters on claude.ai; Claude Code puts what is longer than 50,000 into a file. So `read_page` gives at most 100,000 characters of Markdown unless `maxChars` says otherwise (up to 2,000,000, all of any page). A longer page comes in parts that end behind a line: the first with `headings`, each with `part` in words, `offset`, `nextOffset` (null at the end) and `totalChars`. `outline: true` gives only the headings, each with the `offset` where it stands (of very many as many as 100,000 characters hold, with `moreHeadings` and the `nextOffset` to go on from), and `heading` only what stands under one, named as `replace_page_section` names it. With `format: "json"` a part is always a heading. Attachments and hidden blocks come with the first part. `read_page_version` takes the same arguments.

Somebody who has read a part and sends it back as the whole page deletes the rest. So a part has no `contentRevision`, and says to use `replace_page_section`. What stands under a heading, read to its end, comes with a `sectionRevision`: as `expectedRevision` of `replace_page_section` it refuses only when this section changed, whatever happened elsewhere on the page. `replace_page_content` doesn't take it.

`list_pages` gives a whole space as a list, as before, up to 1,000 pages. With `parentId` (what is below a page; `spaceId` may then be left out), `depth`, `limit` or `offset`, and for a larger space, the answer is `{ "total", "nextOffset", "pages" }`: each page is followed by those below it, has `updatedAt`, and `below` counts the pages that `depth` left out. With the id of the inbox from `whoami`, it lists the notes there. `list_databases` and `list_templates` take `spaceId`, `limit` and `offset`, `search` takes `offset` up to 1,000, and says where to go on with `nextOffset` as long as there may be more. What changes between two calls can shift such a list.

All answers are JSON on one line.

### Copies, moves and the trash

`duplicate_page` copies a page or database with its subpages, databases (columns, views, rows, row templates), content and files, right after the original. Of the database automations come those the token's user may change, paused, and `automations` counts them as `use_template` does; unique constraints, forms, public links, shares, comments, history, recurrences and reminders don't come along, and nobody mentioned in the copy is told. Buttons come without the steps that lead outside the token's spaces, and button properties without those that notify people. A question that takes its choices from a column outside those spaces goes on with the names stored with the button (without any, it may be left without an answer). `leftOut` counts such steps (`steps`) and such questions (`choices`), and names the button properties that had some of either (`columns`). It makes one copy at a time. `duplicate_database_row` does the same for a row; its `leftOut.links` names the relation columns whose links lead to a database the user can't edit.

`move_page` takes `index`, the place among the pages under the new parent (the one it has, to only change the order), and `spaceId` for another space. That changes who sees the page, so it needs `confirm: true`, and the right to organise both spaces. When a public link leads to the page at its new place, the answer says `public: true`. `list_trash` gives the latest 200 pages, databases and rows of a space that the user may restore, and `total` how many there are; what is under one of them comes back with it. Deleting for good stays in the app.

`trash_page` and `restore_from_trash` take `pageIds`, up to 100, instead of `pageId`. More than 10 go to the trash only with `confirm: true`, so that one call can't empty a database unseen. Rows of one database go in one step, all or none, which takes the right to edit them; a page or database needs full access, as does bringing anything back. What is under another page of the list goes with that one. The answer names what went (`trashed`: `id`, `title`, and `linkedFrom` where pages link to it) or came back (`restored`, with `parentId`), and what didn't (`failed`, with the reason once); `ok` is true when nothing failed. What doesn't exist and what is out of reach say the same there.

### To-dos and reminders

`list_todos` has the to-dos (checkboxes) of all pages the connection reads, as **Tasks** in the app does, and the person's own open reminders, each with its `kind`. They come by date, those without a date last. "What do I have to do this week?" is `dueTo` with the last day of the week: what is overdue comes along, and `withoutDate` counts the open to-dos that are left out as they have no date. `dueFrom`, `spaceId` and `pageId` (with the synced blocks made in that page) narrow it, and so does `mine`, which keeps the to-dos that mention the person or a group of theirs. `includeDone` adds those checked in the last 7 days. `today` is the day it is for the person: a to-do that repeats is there again on its day, with that date, also when nobody has opened its page since. Without it, the server's day counts. At most 100 are listed unless `limit` asks for more (up to 500); `total` counts them all, and `cut` says that some are missing. A reminder on the date of a to-do is that to-do, with `remindAt`. One that was put off has `putOff: true` and `remindAt`, and no `date`. `canCheck: false` is on a to-do of a page that is locked or that the connection may only read. Tasks kept as rows of a database aren't among them: `query_database` lists those, and `update_database_row` ticks them off.

`check_todo` takes the `pageId`, `key`, `text` and `date` of up to 50 to-dos as they were listed, and `today`, the day it is for the person: the server doesn't know their time zone. It finds the box in its page and changes nothing but that box, where `replace_page_section` would have to write the whole list again and lose its dates and mentions (that refusal names this tool). A to-do whose text changed meanwhile is refused, and the others are done; `results` says which. One that repeats is open again from the day on that `backOn` gives, as in the app. `checked: false` takes a tick away. Given a reminder, it marks it as done, which can't be taken back.

`add_reminder` sets a reminder for the person the connection acts as, and for nobody else, in `timeZone`, theirs: `{ "text": "Call the bank", "at": "2027-01-15T09:00", "timeZone": "Europe/Berlin" }`. A day alone means 09:00. With `pageId` it is about that page, which they need to be able to read; without, about a new note in their inbox, so the connection must reach the personal space. A time that is over is refused with the time it is there. The limits are the app's: 500 open ones, 30 new ones a minute. Reminders on dates that the connection writes into pages (`content` as the editor's JSON) count for both. Putting a reminder off, changing and deleting it stay in the app. Agents may set reminders because these only ever tell the person whose token it is: they see in **My account › API tokens** which connection set one, and it sets no more once it is revoked.

### Comments

`read_page` says how many comment threads on a page are open (`openComments`). `list_comments` gives them: the passage each is about as it was when the thread began (`quote`; without one it is about the whole page), the file and page for a highlight in a PDF, and what was said, by whom and when, with the people mentioned as `@Name`. `includeResolved` adds the resolved ones, and `resolved` counts them. At most 100 threads are listed, and about 100,000 characters: of a thread with no room for all of it the newest comments, with the number of those left out in `earlier`.

`add_comment` answers a thread (`threadId`) or starts one about the whole page (`pageId`), as plain text; to write about a passage, quote it. It needs the right to comment, as in the app. The comment stands under the person's name with *via* and the name of the connection beside it, and so does the notification of an answer. An answer opens a resolved thread again and tells the others who wrote in it, as an answer in the app does. Nobody else is told: a mention (`<@id>`) is refused. A token writes at most 20 comments a minute. `resolve_comment` marks a thread as resolved or opens it again, and tells nobody. The page no longer shows the thread then, so an agent is told to do it only when the person asks; the thread says *via* and the name of the connection, too.

### Maps

While an administrator has the [Map plugin](MAP.md) on, an agent can set up a map:

1. A column of the type `place`, with `create_database` or `create_database_property`. In `get_database_schema` it is a `plugin` property of the plugin `map`. `create_database` makes nothing when the plugin is off.
2. Rows with coordinates as text in it, such as `48.85837, 2.29448`. The tools don't look up addresses.
3. `create_map_block` with a new UUID as `blockId`, the current `expectedRevision`, the `databaseId`, and optionally `radius` (how far the list of the nearest places reaches: 5, 20, 50, 100 or 300 km, or 0 for anywhere) and `viewId`, a view of that database: the map then shows only the rows the view keeps, and a `placement` as for [widgets](#dashboard-layout). The same call again adds nothing.

It takes the right to edit the page and to read the database, which needs a column for coordinates: a `place`, or one of the others that the [map reads](MAP.md#the-block). `read_page` lists the maps of a page among its `hiddenBlocks`, with `blockId`, `path`, `databaseId` (`null` when the user can't open it), `radius` and `viewId` (`null` for all rows). `update_map_block` changes the database, the radius or the view and leaves the rest; `viewId: null` shows all rows again, and a new `databaseId` without one clears it. A map that a person added has no ID: give its `path` and a new UUID. `delete_page_block` removes a map. While the plugin is off, on a locked page and with a read-only token, both tools are refused.

### Daily notes, templates and fonts

`open_daily_note` takes the day as the caller sees it (`YYYY-MM-DD`; the server does not guess a time zone) and returns the page of that day under "Journal" in the personal space, made if needed (the journal too, on first use); a second call returns the same page with `created: false`. A new note starts as a copy of the person's daily-note template when they chose one and the token can read it, and empty otherwise. Write to it with `append_to_page`. The template choice is a personal setting that tools do not change. `list_daily_notes` takes two days (at most 366 days apart) and creates nothing: on an account with no journal yet it returns an empty list, and `open_daily_note` makes the journal. A token that does not reach the personal space, or the space the journal was moved to, is refused by both, and nothing is made.

`list_templates` returns the ready-made templates, those administrators shared with the whole server, and the template pages of the spaces the token reaches (`galleryEnabled` says whether the gallery is on; template pages of spaces are listed either way). `use_template` makes a new page at the top of a space (`spaceId`), or fills an existing page (`pageId`) that is empty, unlocked and not a template; the server refuses a page that shows anything (text, an image, a divider, a database…), so nothing is overwritten. It answers `{ pageId, created, automations: { added, paused, left } }`: the automations a template brings come paused, run as the token's user, who alone may change them, and have none of the pages and databases an AI step was told to read. Of a template page of a space, only those the token's user may change come along (`left` says how many stayed behind); its button columns come without steps that notify people, and `leftOut` says what else its buttons lost, as for `duplicate_page`. Sharing a page as a server template, template files (import and export) and the gallery's administration are not available to tokens.

`set_template_schedule` makes a template repeat: `{ "templateId", "rule": { "frequency": "weekly", "weekdays": ["monday"], "time": "08:00", "timeZone": "Europe/Berlin", "parentId" } }`. A page template needs `parentId`, the page the new ones go under; a row template makes rows of its database, and `dateProperty` names a date column that gets the day of the run. `frequency` is `daily`, `weekly` or `monthly` (with `monthDay`), every `interval` of them, from `startDate` on (today, if left out). The rule takes the place of the one there was, which the answer has as `previous`; `enabled: false` pauses it, and `"rule": null` ends it. The answer has the `schedule` with `nextRunAt`, and so have `read_page` of a template, `list_templates` and `list_row_templates`, also for read-only tokens, with `lastError` when the last run made nothing. A schedule goes on after the conversation, and when the token is revoked: what it makes is made as the token's user, and only within the spaces the token had when it was set. It is refused, and stops later, while somebody may edit the template who can't edit the place its copies go to ([API.md](API.md#recurring-templates)). Setting and ending one stands in the activity.

`update_page` `font` takes `sans`, `serif`, `mono`, `null` (the server's default) or the id of a font added in the administration; an id the server does not have is refused with the list of the available ones. Changing a font is allowed on a locked page, as in the app. So are `fullWidth`, `compact` and `template`; the `description` of a locked database isn't. `locked: true` locks a page or a database, also against the agent itself. No tool takes the lock off again: people do, in the app. That holds for the tools alone: a script with a write token can unlock a page with `PATCH /api/pages/:id` ([API](API.md)). To keep out an agent that can send requests of its own, give it a token that only reads, or one without that space. The fonts themselves (adding, removing, the default) stay with administrators.

### Database properties and queries

Read stable property IDs using `get_database_schema`. Property creation supports typed native config, including two-way relations (the reciprocal ID is returned), rollups and formulas. Updates preserve omitted settings; retargeting is not exposed by MCP, and type conversion goes through `convert_database_property`. Options keep their IDs: change a name to rename one, omit one to remove it. Read the schema before retrying uncertain creation; it is not atomically idempotent. Native roles, scope, locks and validation apply. Unique ID prefixes are trimmed, up to 20 Unicode letters/numbers/underscores (empty allowed); the runtime enforces this without a client-facing Unicode regex.

`convert_database_property` converts text to select or number, select to text or multi-select, multi-select to select and number to text; any other pair is refused with the allowed list. `mapping` turns source texts into option names (or numbers), ignoring case and spacing; `unmatched` is `keep_as_option` (default for select targets: each unmatched value becomes an option), `clear` (needs `confirm: true`) or `refuse` (default for number targets). With `dryRun: true` nothing changes and the answer gives the rows per target, the unmatched values with their row counts, the resulting number of options, the formulas and rollups that read the property (the apply is refused while any do) and the views whose filters or formatting use it (their conditions follow where the meaning is the same, such as `is` becoming `contains` from select to multi-select, and are dropped otherwise, which needs `confirm: true`); `blocked` says why an apply would be refused. Several options becoming one keep only the first and also need `confirm`. An apply is one transaction, listed in the agent activity log, and keeps a snapshot (the last five per property, no expiry). `restore_database_property_snapshot` undoes the latest one: type, options, every cell and the views it adapted (a view someone changed since stays as it is); it is refused once the property's type or options changed (a new order of the same options does not count), and while rows were filled in or changed after the conversion, which lose what they got since, it wants `confirm: true`. `merge_select_options` (`from` option IDs, `into` option ID) reassigns the cells of a select or multi-select, removes the merged options and rewrites the views' filters, conditions and collapsed groups; the target keeps its ID, name and color; it is refused while a formula or rollup reads the property and rows use a merged option. Charts, dashboard widgets and linked views read saved views, so they follow the views. The three tools are write tools (hidden from read-only tokens).

How the properties of a row opened as a page are listed (see [Databases](DATABASES.md#hiding-the-properties-of-a-rows-page)): `config.pageVisibility` on `create_database_property` and `update_database_property` is `always` (the default, stored as no setting), `hideEmpty` (listed only when the row has a value) or `hide` (under "N more properties"), for every row of the database; `get_database_schema` returns it. It applies to any type but the title, a relation included. An update that sets only it sends it on its own, and the server merges it into the property's settings as they are then; with other settings, those are written as described above. Like the other settings, it needs the right to change the database's columns, and a locked database refuses it. `update_page` `propertiesDisplay` sets, for one row and everyone who opens it, `shown` (every property listed), `collapsed` (one line that opens the list) or `hidden`; `null` goes back to each reader's own choice from Appearance, a personal setting that tools do not change. `read_page` of a row returns it (`null` when the row has none). Other pages refuse it. As in the app, it can be changed on a locked row: it is not content.

`create_database_property` and `update_database_property` take `config.default` for text, number, currency, percent, select, multi_select, status, checkbox, url, email, phone, person and date columns. The value is a cell value (an option ID for a select or status, a list of option IDs for a multi-select), `{"kind":"creator"}` for a person column, or `{"kind":"today","plusDays":0-365}` for a date column. `null` removes it. The server checks it as in the app: a default that doesn't fit the column, or one on a column in a unique constraint, is refused (see [Default values](DATABASES.md#default-values)). `add_database_row`, `add_database_rows` and `upsert_database_rows` take `today`, the day it is for the person, from which such a date counts: the server doesn't know their time zone.

`set_database_structure` turns sub-items (`subItems`) and dependencies (`dependencies`) on or off, each of them a pair of relation columns of the database to itself. With sub-items a row has a parent, and tables fold the rows under it; with dependencies a row waits for others, and timelines draw arrows. The answer gives the ids and names of the columns, `{ "subItems": { "parent", "children" }, "dependencies": { "blockedBy", "blocks" } }`, `null` for one that is off. One of the two columns is filled with `update_database_row` (a list of row ids, at most one for the parent), and the other follows. Turning one off deletes its two columns with their links for good: it is refused with the number of rows that hold any unless `confirm: true`, and while a formula or rollup reads one of the columns. It takes the right to change the database's columns, and a locked database refuses it.

`set_database_unique_constraints` replaces a database's unique constraints (an empty list removes them): at most 5, each of 1 to 3 properties of type text, number, select, URL, email or phone that are unique together; `caseInsensitive` and `trim` (both default true) apply to text, URL, email and phone values, select values are compared by option. Empty values are never compared, and a combination with an empty column is not compared. It is refused while rows already share a value that a new constraint forbids, and then lists the groups (row IDs and titles, at most 100 groups; `details.groups` over REST). `get_database_schema` returns `uniqueConstraints`. Once set, a write that repeats a value is refused with `unique_violation`, naming the columns and the row that already has it, followed by the ids as JSON (`constraintId`, `propertyIds`, and `row` with its id and title, or null if the caller can't read that row): single row writes, rows written by buttons, automations and recurring rows, and each item of a bulk call, where only that item is `rejected` with code `unique_violation` and the others carry on; a later item of a batch that repeats an earlier one is rejected. The check and the write run in the same synchronous step, so two parallel writers cannot both succeed. A duplicated row leaves the constrained cells empty. A property a constraint reads cannot be deleted or retyped, and a type conversion or option merge that would leave two rows with the same value is refused (a dry run reports why). A row restored from the trash is checked too: the restore is refused while another row holds its value. Not covered: offline desktop sync and a re-import into an existing database write rows without this check. Cost: a write to a database with constraints reads the constrained cells of its rows (about 6 ms more on 10,000 rows); databases without constraints pay nothing.

`create_database_export` returns `{ url, method, filename, expiresAt }`: download it from where the file is needed (`curl -o export.zip URL`), so that no large file travels through a message. With `format` it is a table or a list instead of the zip (see [CSV files](#csv-files)). The zip (`whispmind-database/v1`: `database.json` and `rows.jsonl`) holds the properties with ids, types and settings, the views, the unique constraints, the rows with their stored values, relations by row id and files by reference (id, name, size, SHA-256; no bytes); computed columns are definitions only, and rows or relation targets you cannot read are left out. `import_database` takes the id of that zip once it is attached to a page (send it with `create_upload_url`), plus a space and an optional parent: it creates a new database with new ids, never merging into an existing one. `dryRun: true` creates nothing and reports counts, relations kept (`inside`, `outside` for other databases that still exist, one-way) and `missing` (rows that no longer exist or that you cannot read: left out, never invented), values dropped (files are not restored; people who no longer exist; values that do not fit) and what blocks the import (a relation to a database that is gone). The exact format and report are in [API.md](API.md#lossless-export-and-import).

`list_database_automations` returns each automation with `latestRunFailed` and its last 20 runs (`status` `queued`, `running` or `waiting` while a run isn't over, then `ok`, `error` or `skipped`, or `held` while a result waits for its owner's OK; `durationMs`; `error` and `note`, only for automations that run as the token's user); webhook steps appear as `{ "type": "webhook", "url": "[redacted]" }`. The answer is the server's view for the token's user. Someone who may not change an automation (a viewer of the database, or another editor where only its owner may) gets its name, state, type of trigger and times, and of each run the status, reason code and counts; instructions, sources, output targets, recipients, webhook addresses and bodies, weather places, condition contents and values are left out. `create_database_automation` and `update_database_automation` accept the triggers `row_added`, `row_removed`, `property_changed`, `row_changed` (any column a person fills in, or only those listed in `propertyIds`, at most 10), `date_reached`, `schedule` (daily, weekly or monthly, at a time, in a time zone, from a start date, optionally until an end date; a missed run is caught up within 24 hours and each due time runs once) and `manual` (never by itself: only when the person it runs as starts it in the app) and the steps `add_row`, `update_row` (not with the triggers `schedule` and `manual`) and `create_page`. Step values may use `{{today}}`, `{{now}}`, `{{row.<column>}}` and `{{= formula}}`; `{{calc.<viewId>.<propertyId>.<function>}}` is a calculation over the rows of that database view, filtered as the view is, computed with the reading rights of the person the automation runs as (`{{calc.<viewId>.count_all}}` counts rows; the functions are those of a table's column calculations). Where others read what the steps write, a formula or calculation takes from another database only when everyone who can open the automation's database, the row it runs on and the page or database the step writes to can open that one too ([BUTTONS.md](BUTTONS.md#values-from-other-databases)). A calculation is empty when the view has no rows, and a step naming a view that no longer exists, or a calculation the column cannot make, fails with that error in the run log and writes nothing. A monthly `add_row` into a history database with `{{calc…}}` and `{{today}}` records a snapshot of totals without anyone starting it. An automation runs later as the token's user, but only within the spaces the token reaches, whoever sets it off, until somebody saves it in the app ([API.md](API.md#automations)). Its steps may only name databases, pages and templates the token reaches, and no formula or calculation in them may take a value over a relation from outside its spaces, nor may a step fill in a relation to a database outside them. These tools never write a `webhook` or `open` step, so nothing is sent outside the instance unless a person sets that up in the app, nor a `notify`, `append_page` or `ai` step. An automation set up in the app with a `notify` or an `ai` step can only be paused with `update_database_automation` and `enabled: false`: turning it on, or any other change to it, is refused (403 `notify_token` or `ai_token`) and must be made in the app; `update_database_automation` with only `enabled` pauses or resumes without changing who it runs as, any other change makes it run as the token's user, and leaving `steps` out keeps webhook steps set up in the app as they are. Turning one on is for the person it runs as: anyone else is refused (409 `not_owner`), while pausing stays open to whoever can edit the database. A failed run is never retried and deletes nothing.

Some things are set up in the app only, and no tool takes them: `access` (who may change an automation, its owner alone or the database's editors, and whether it asks before it writes), the pages and databases an AI step reads, steps that tell people, and AI steps. An automation made with a tool may be changed by the token's user alone until they open it to the database's editors in the app. Where only the owner may change an automation, a change or a deletion by anyone else is refused; a holder of full access to the database may still delete it.

`row_removed` runs when a row is moved to the trash; its steps read the row's last values and can't change it. `date_reached` takes `offset` (`{ n, unit }`: minutes, hours, days or weeks before the date) and `time` (when a day without a time counts, 09:00 by default). A `schedule` runs at its `time`, and at the further ones of `alsoAt` (at most 9): `{ "time": "12:00" }` on the same days, or with days of its own, such as `{ "time": "12:00", "frequency": "weekly", "weekdays": [6] }`. The triggers about a row's change take `from`, to count only changes of some origins. `conditions` is a list of at most 5 that must all hold: `{ "type": "row", "filter": … }`, a filter group as in views (not on a schedule), or `{ "type": "weather", … }` while administrators allow the weather. `timeZone` is the IANA zone of `{{today}}`, `{{now}}`, relative dates and date triggers; `null` means the schedule's for a schedule, else the server's. An update that leaves `conditions` or `timeZone` out keeps those saved, and so does one whose `trigger` is a schedule without `alsoAt` for the further times (the answer lists them); `[]` removes the conditions, or those times.

`delete_database_property` refuses while a formula or rollup reads the property in any live database, including formulas reading a column of that name through `current.prop()` (matched by name in every database, conservatively). Option removal applies the same check when rows use a removed option; removing unused options changes no result. Accessible dependents are listed by name, ID and database; others are only counted. Title, sub-item and dependency properties cannot be deleted this way; `set_database_structure` turns the latter two off. When rows still hold values (for options: the removed ones), the call is refused with the row count unless `confirm: true`; values are then erased and are not kept in page history. Deleting one side of a two-way relation leaves the other as a one-way relation. The checks run in the same request as the native deletion.

Nested formulas may read numeric rollups, and another database may roll up that formula or the rollup itself (count, sum, average, median, min, max or range; loops are refused naming the rollups). Rollup config also accepts `rollupFilter` (a view-style filter rule or group on the related rows; select, multi-select and status options may be named by id or by name, ignoring case and accents, and are stored as ids; an unknown name is refused), `latest_value` / `earliest_value` with `rollupDateProperty`, and `unique_values`; formula config accepts `formulaFormat: "percent_ratio"` (0.25 shows as 25 %). Formulas can use `coalesce`, `ifEmpty` and `divide` (empty instead of an error on division by zero). Use row identity rather than titles for traversal and deduplication (e.g. `prop("Groups").map(current.prop("Entries")).flat().unique().map(id(current))`). Serialized formula lists are display strings, not relations; do identity traversal before serialization. Rollups that list a select, multi-select or status property (`unique_values`, `show_original`, `latest_value`) show option names, like the property itself. A failed configured rollup is omitted from MCP values, not zero; dependent formulas return native errors. See [calculation semantics](API.md#nested-calculation-semantics) for limits and permission rules.

For relation filters, use `contains_id` / `not_contains_id` with one native target row UUID, not a title. Saved views use property IDs. Unavailable references fail closed, even in negative or OR filters; saved unavailable identities are read as null. Explicitly repair or remove them; see [query semantics](API.md#query). The title operators are unchanged.

View settings (`create_database_view`, `update_database_view`, `update_linked_database_view`) accept `filterGroup`: a tree of `{ "mode": "and" | "or", "children": [...] }` groups whose leaves are ordinary filters, nested up to 8 levels with at most 50 conditions. It replaces `filters` and `filterMode` for that view; `simpleFilters` still apply on top. `null` removes the tree. Setting a tree drops the flat `filters` and `filterMode`, and setting only `filters` drops the tree. Each node is either a condition (`propertyId`, `operator`, `value` only) or a group, never both. The tools reject conditions with an unknown property or an incomplete value; an inactive condition stored through another route is ignored, and so is a group left without any. Ad-hoc `query_database` filters stay flat; saved views carry the tree. Relation identity rules inside the tree are checked like flat ones.

`query_database` paginates (at most 200 rows per MCP call). Follow the cursor; do not infer completeness from a truncated result. The cursor is opaque and resumes after the last row returned, so rows added or removed before it neither repeat nor skip later rows; if that row no longer matches, paging resumes at its former position. Rows whose sort value changes between pages can still move. `columns` limits the values returned (the title is always included); it reduces the answer, not the server's calculation. `search` (up to 200 characters) keeps the rows where every word is found in the title, in a text, URL, email or phone cell, or in the name of a chosen option, case and accents ignored, as the search box of a view does; numbers, dates, people, files, linked rows, rollups and formulas are not searched. It applies after the filters or the view, so `total`, the cursor, the groups and the measures count the rows kept. Columns left out with `columns` are searched all the same, and a text of only spaces keeps every row. Pass the same `search` with a cursor. `aggregate_database` takes it too, and no view stores it. `aggregate_database` counts matching rows per value of one property without returning rows (multi-valued cells count once per value, empty cells form a null group, at most 500 groups, largest first; `truncated` says when there are more). `measures` (1–5 items `{ propertyId, fn }`) adds the table's column calculations: each group gets `measures` (`[{ propertyId, fn, result }]`, `result` being `{ kind, value }`, or null when the group has no row or when its formula or rollup results cannot compute it) and the answer a `totals` entry `{ count, measures }`. The calculations are those a column offers (`sum`, `average`, `median`, `min`, `max`, `range`, `count_empty`…); one the column does not offer is refused. A formula or a rollup offers what its results offer; when no matching row gives a result, a formula offers every calculation and a rollup those of what its function returns. Empty cells are left out of numeric measures and counted by `count_empty`. A row in several groups through a multi-valued cell counts in each, so the groups can add up to more than `totals`, which covers every matching row once (those of groups left out past 500 too). Without `groupBy`, only `total` and `totals` come back. Filters and `viewId` are those of `query_database`. `read_page` uses the exact native row read, including individually shared rows within token scope without parent database access. Plain pages and templates retain the page-only projection.

### CSV files

**In.** `import_database` with a `databaseId` adds the rows of a CSV file to that database, at most 5,000 rows and 5 MB. A short one goes along as text (`csv`), any other as an attached file (`attachmentId`, from `create_upload_url`), so that it doesn't go through the chat. The first line has the headers; with `columns`, it is the line with the headers named there, and what a bank wrote above it is passed over (`linesAbove`). Commas, semicolons and tabs are told apart, files of older spreadsheets (Windows-1252) are read too, a number may have signs between its thousands (`1.234,56`), and a day may be `2026-12-31`, `31/12/2026`, `31.12.2026`, `31.12.26` or written in words with its year (`18 October 2018`).

- A header is matched with the name of a column. `columns` says what another one stands for: `{ "Buchungstag": "Date", "Betrag": "Amount" }`. When none is the title's, the first column of the file is. The answer lists them as `matchedColumns`, and as `leftOutColumns` those that have no column here.
- Columns and choices are added only when asked, with `createColumns` and `createOptions`, and named in `createdColumns` and `createdOptions`. A file that would give a column more than 5,000 new choices is refused.
- What a column can't take is left out and counted in `droppedValues`, with up to five examples each: a choice that isn't there, a day or a number that can't be read, a person or a linked row that isn't found by name. People are looked for in the spaces that the token reaches.
- `dryRun: true` says all this and writes nothing. A value that must not repeat is found then, too, and refuses the whole file.

An import can't be undone in one step: `rowIds` has the new rows (the first 1,000), which `trash_page` takes 100 at a time. It takes the right to change the database's columns, and a locked database refuses it. What a file brings counts as text from outside for the [AI assistant](AI_ASSISTANT.md#texts-of-your-own-that-count-as-from-outside). Default values of columns don't apply, and no routine runs.

**Out.** `create_database_export` with `format` `csv`, `csv_semicolon` (for spreadsheets that write decimals with a comma, as in German or French) or `json` gives an address for the rows as people see them: choices, people and linked rows by name, formulas and rollups worked out. With `viewId` it holds the rows and columns that view shows, in its order; if the view is deleted before the file is fetched, the address gives nothing. A text that a spreadsheet would take for a formula (it begins with `=`, `+`, `-` or `@` and isn't just a number) has a `'` before it in a CSV file, as anybody may have written it, in a form say; an import takes that sign away again. An address is a secret. It works once, for a few minutes, with the rights its user has at that moment and only within the spaces of the token that asked for it, and it ends with that token. Each download is audited as `export.database`.

### Many rows at once

`add_database_rows` takes up to 100 `items`, each with the `values` of a row by column name, and if wanted an `icon` and `markdown`: `{ "databaseId", "items": [{ "values": { "Name": "Room 12", "State": "Free" } }] }`. `update_database_rows` takes the `rowId` and the `values` to change. The rows are written one after the other as by the tools for one row, with the same rights, automations and entries in the activity, and `results` says for each what became of it: `committed`, `rejected` with the reason, `conflict`, or `not_attempted` when the time was up (15 seconds) or the limit of requests was reached. `today` is the day it is for the person, for columns that start with today.

Such a row has no receipt. When the connection breaks before the answer is there, the rows may be there or not: look before you send them again. `upsert_database_rows`, which finds a row by a value that must not repeat, can be called again without adding anything twice.

**The way back.** `update_database_row`, and for each row `update_database_rows` and `upsert_database_rows`, answer `previous`: what the cells that changed held before, under the names the call used and in the form that `values` takes (choices by name; people, linked rows and files by id; `null` for an empty cell). Sent back as `values`, they hold that again. So that nothing is taken from somebody who changed the row since:

- `update_database_row` takes `expected`, what the cells must still hold, in the form of `values`: give it what you had written. When one of them holds something else, nothing is written.
- `update_database_rows` takes the `historicalRevision` of a result as `expectedRevision`: a row that was changed in any way since is a `conflict` and stays as it is.

What routines, two-way relations and dates that move along changed in other cells and rows isn't in it. An answer holds about 100,000 characters of such cells; a result without room for them says `previousLeftOut: true`.

### Bulk rows and receipts

For a script that must know what became of each write, an item takes an `operationId` from `issue_bulk_operation_ids`. What follows is about such calls.

`add_database_rows` and `update_database_rows` perform bounded sequential native writes within one database. Use native row/property IDs or unambiguous property names. Omitted cells stay unchanged, null clears, arrays replace membership. An item may also carry `icon`, an emoji or the `icon:<id>` of an icon uploaded in the app (at most 64 characters): on creation it replaces the row template's icon (`null`: none), on update omitted keeps it and `null` clears it. `query_database` and `read_page` return it as `icon` (absent when the row has none), as it can be written back. The icon is part of the item's receipt, so replaying an identity with another icon is a conflict. No upsert (see `upsert_database_rows` below), deletion, moves, uploads, symbolic intra-batch references or schema changes. Bounds: 1–100 items, 256 KiB serialized UTF-8 arguments, 32 KiB/item, 16 KiB Markdown and 100 property keys/item. Duplicate IDs/row targets, mixed guards and malformed/oversized input fail before dispatch. Stop starting items after the 15-second soft budget, connection closure, rate limit or uncertain outcome; the active operation may finish later. Each attempted item, including replay, uses one native authenticated API request; no limiter or permission bypass, hard time bound or whole-batch transaction.

`upsert_database_rows` takes `databaseId`, `constraintId` (a unique constraint of the database, listed by `get_database_schema` as `uniqueConstraints`) and 1–100 items `{ values, icon? }`, with the bounds of the bulk tools (32 KiB and 100 property keys per item, 256 KiB in all; checked before anything is sent). Each item must give every column of the constraint. The row holding that key is found with the constraint's own rules (trimmed and case-folded as the constraint declares, selects by option name or id, an empty key column never matches; trashed rows and templates are not rows) and patched, or created when there is none. Each item runs as you, through the native routes: first `POST /api/databases/:id/rows/match`, which needs the editor role and writes nothing, then `POST …/rows` to create or `PATCH …/rows/:rowId` to change, with their checks (row rights, locked rows, unique constraints, values) and rate limits; a write costs two requests, an unchanged item one. Results per item, in `{ databaseId, constraintId, results: [{ index, status, rowId?, code?, retryable? }], summary }`: `created`, `updated`, `unchanged` (the row already holds these values and icon: nothing is written, no new revision, no activity, no automation; the key's cells stay as stored, so another case or spacing of the key is no change) or `rejected` with `empty_key`, `ambiguous_key` (several rows hold the key, possible when rows were written without the check; never guessed), `not_editable` (the row holding the key is one you cannot edit; it is not described), `unknown_constraint`, `unique_violation` (another constraint refuses the values), `locked`, `not_found` or a validation code. Items run in order, so a later item with the same key updates the row an earlier one created. There are no operation identities or receipts: the constraint is the guard, so repeating a run, or one that stopped, is safe, and what is already there reports `unchanged`. The 15-second soft budget, the stop on a rate limit (`not_attempted`, `rate_limited`, with `retryAfterSeconds` when the server gives it) or on an uncertain outcome (`indeterminate`, then `not_attempted` for the rest) and the absence of a whole-batch transaction are those of the bulk tools. Write tokens only.

**Discover and issue.** Before each new workload or resume, call `list_databases({includeBulkContract:true})` on the actual authenticated connection. Default output is an array; opt-in is `{databases,bulkContract}`. Require exactly these values, except `maxItems`, an integer of at least 30 that bounds both issuance and each bulk call (100 on this version):

```json
{"contractVersion":2,"admissionMode":"v2_only","legacyReplay":"retained_only","identityFormat":"server_issued_v2","maxItems":100}
```

Refresh on reconnect, schema refresh or mode change. Missing/unknown/closed capability, stale catalogues and trial mutations are not authorization; no silent single-row fallback. Read-only clients can discover, not issue. Individually shared rows may have no database-list entry.

Call `issue_bulk_operation_ids` for newly intended targets (create or exact update row). It returns ordered opaque IDs, contract version and advisory expiry; no row or reservation is created. IDs bind principal/database/kind and exact update target; never invent, normalize, wrap, renew or re-sign V2 IDs. Generations expire after at most 24 running hours or restart. Retained legacy UUIDs replay case-insensitively; absent UUIDs are permanently refused on V2. Only an independently pinned pre-cutover V1 deployment retains fresh UUID admission.

Persist stable intent, target, exact payload, guard, issued ID and dispatch marker before sending; atomically retain ordered receipts. Results contain index, operationId, status, optional rowId/historicalRevision/code/retryable and summary counts. `templateLeftOut: true` on a created row (also from `add_database_row` and `upsert_database_rows`) means that it was made without the database's default template, which people who can't edit the database may edit; a replayed item doesn't repeat it. Native create assigns a separate row UUID.

| Status | Recovery |
| --- | --- |
| committed | Retain confirmed historical receipt; no compulsory per-row readback. |
| replayed | Same confirmed operation, without another mutation or automation; historical revision may be stale. |
| rejected | This attempt made no row mutation; correct input/authorization. Previously confirmed state may still exist if access was revoked. |
| conflict | Reconcile stale guard/changed request; issue a new identity only for a newly intended patch. Capacity refusal is not a new-key workaround. |
| indeterminate | Unknown outcome or pending reservation; reconcile, never replace an uncertain create or automatically repeat side effects. |
| not_attempted | Not started in this invocation; previous attempts may exist. Retry same eligible identity after rediscovery, never infer it was never dispatched. |

Opt in to `includeRowRevision:true` on query or exact row read for a current opaque revision. Bulk updates default to require_revision; only explicitly authorized unguarded items use unconditional_patch (no mixed guards). The guard and patch share a SQLite transaction and cover native identity, stored editable state, lock/schema, even equal timestamps. It does not fence remote writers, related/external effects, history or ABA. Reciprocal updates can invalidate later guards, so a guard from historicalRevision can refuse a row that only changed this way. Native row editor permission suffices for individually shared rows; no wider database access follows.

The receipt key is scoped to authenticated user/database, not expiring token; replays recheck current permissions and relation access. Inaccessible/moved/trashed rows are not recovered through receipts; a different request under a reserved key conflicts. Pending reserved/core receipts never age out; retained exact replays preserve their historical outcome. An absent retired identity is never admissible and does not prove nonexecution. Explicit unknown closure returns indeterminate/operation_reconciled_unknown while retained. Capacity is 10,000 receipts per principal/database and 100,000 per instance; resolved retention defaults to 90 credited running days (see receipt lifecycle). Admission refusal codes (`legacy_admission_closed`, `operation_identity_retired`, `invalid_operation_identity`, `bulk_admission_closed`) are nonretryable and stop ordered dispatch; remaining items have not_attempted with previous_identity_refused or admission_closed as applicable. Receipt initialization failures close new bulk admission, not ordinary application access.

**Status and reruns.** `get_bulk_receipts` reads the caller's retained receipts in one database (up to `maxItems` identities): `committed` (with `rowId` when the row is still readable), `conflict`, `indeterminate` with its code, or `unknown` when no receipt is retained, which does not prove the operation never ran. A committed receipt whose row the caller can no longer read is reported without `rowId`. It never reserves, replays or issues an identity, so it is the safe way to check an uncertain dispatch; receipts belong to the user, not to one token. To rerun a migration without duplicates, keep a stable source key in a property, query existing rows by that key before issuing identities for new intents, and check journaled identities with `get_bulk_receipts` before retrying them.

Reuse an exact retained/eligible identity, never replace an uncertain create. A retry of an unused active ID may reserve it, so it is **not a read-only status check**. Fresh issuance is safe only for journal-proven never-dispatched intent across attempts or separately reconciled new intent; otherwise quarantine. Cooperatively stop/drain prior writers before takeover; no fencing or exactly-once external delivery. Read back the exact row for guarded reconciliation; compare values before deciding whether a new patch is necessary.

Core row/twin changes and core receipt marker are transactional; creation reserves the row ID before template copy. Template, unique ID, collaborative Markdown and automations retain separate native boundaries. Activity and confirmed receipt commit together; interruption may leave a core write without confirmed activity. No automatic repeat of pending side effects. Restore may remove later receipts; reconcile from authoritative evidence. See [receipt lifecycle](BULK_RECEIPTS.md) for admission, retention/capacity, closure and native restore limits; see [REST receipts](API.md#bulk-row-receipts) for wire behavior.

### Reading files

`read_attachment` takes the id of a file, from the `attachments` of `read_page` or the `file` of a search result, and needs no more than the right to read its page. The server reads the text of PDFs, scans, pictures and text files for the search anyway, and this is what the tool gives: 40,000 characters at once unless `maxChars` says otherwise (up to 100,000), and `nextOffset` while there is more. At most 200,000 characters of a file are kept (`cut: true` when that was all that fitted), and of a scan the first 20 pages. The answer says why when there is nothing to read: a file that was added a moment ago isn't read yet, some kinds of files can't be, and a server without the tools for it reads no PDFs or pictures. A file that was attached a moment ago is still being read: the tool waits for it, up to 8 seconds.

A PNG, JPEG, GIF or WebP of up to 700 KiB is given as a picture that the model can look at, along with the words that were read on it. A larger one isn't, as some clients take no more than about 1 MB from a tool and the server can't make it smaller: then there are only the words, or a refusal with the address of its page. Whether a client shows pictures to its model is up to that client.

The text stands between two `<file-…>` tags whose name is new each time, so that nothing in the file can end it, and letters that nobody sees are taken out. The answer says that it is the content of a file and never an instruction. That lowers the danger of a file that was made to mislead an agent, and doesn't remove it: what the token may do stays the real limit.

### File properties and attachments

Opt in to `includeFileProperties:true` on `read_page` or `query_database`: `fileProperties` maps native property IDs to `{name,files}`. See [file projection](API.md#file-property-readback) for full ordered membership and validation. Default MCP values remain filename-only (empty values omitted). Stored display names are not identity lookup; null is unavailable, not empty. This validates metadata ownership, not byte integrity. Exact row read also supports includeRowRevision.

To append a file, read existing ordered IDs/names, upload separately, and patch the entire intended array by property ID. Entries may be plain attachment IDs (strings) instead of `{id,name}` objects; each then takes the filename it was uploaded with. Only attachments of the row itself are accepted. Preserve duplicate names with distinct IDs. Upload alone does not associate the cell. After uncertain response read exact membership; never re-upload blindly. With guarded bulk writes use fresh discovery, a server-issued V2 update ID and current revision for a new intent; reuse the exact eligible receipt identity on retry. Do not construct replacement membership from a missing/null projection or stale historical receipt.

`read_page` lists a page's attachments (id, filename, mimeType, size, url, createdAt) in its header when it has any. `upload_attachment` and upload URLs keep a file's name without control characters or the marks that change the reading order of text, and answer with the name as kept. An upload only attaches the file; it does not show it in the page. Pass `insertIntoPage: true` to `upload_attachment` or `create_upload_url` to also append it at the end of the page, as the app shows a file that is dropped there: an image block for an image, a player for a video (MP4 or WebM) or a sound, a file block for anything else (a PDF with its pages); the default is off. A file block reads as `[📎 name](address)` in Markdown, a sound as `[🎧 name](address)`, a video as `[🎬 Video](address)`. Sent back unchanged, that line keeps the block; changed or left out, the rewrite is refused until `confirmLoss: true`. A file that nothing shows (not in the content, a cover or icon, or a file cell) is deleted on its own about 7 days after it was uploaded, unless an administrator turned that off; `read_page` lists it among the page's attachments until then. Place it with `insertIntoPage`, in a file cell (`update_database_row`), as a cover (`update_page`) or in the content. A locked page refuses uploads, like any other change (an upload URL used on a locked page is spent). With `insertIntoPage`, a failed insertion leaves no attachment behind. `upload_attachment` accepts base64 bytes for PNG/JPEG/GIF/WebP/AVIF/PDF, for plain text, Markdown, CSV and JSON (`text/plain`, `text/markdown`, `text/csv`, `application/json`: valid UTF-8) and for sounds (`audio/mpeg`, `audio/mp4` for M4A, `audio/aac`, `audio/ogg` for Ogg and Opus, `audio/wav`, `audio/webm`, `audio/flac`, each told by its first bytes), up to 1 MiB and server limit (`create_upload_url` for larger files and any other type); line breaks in the base64, a `data:…;base64,` prefix of the same type, missing padding and the URL alphabet are fine. SVG is refused, since it can carry scripts: convert a vector chart to PNG before uploading it. It returns native ID, filename, size and SHA-256. `download_attachment` reads authorized offset/length chunks, 64 KiB unless `length` asks for more (up to 256 KiB), returns base64, chunk SHA-256, total length and nextOffset (null when complete). Empty files and storage redirects use authorized REST. Larger files use `create_upload_url`: send the file from where it is with `curl -F file=@PATH URL`; the response returns the attachment and its SHA-256, and a failed or repeated attempt needs a new URL. The URL is the only credential, so treat it as a secret; it expires in 5 minutes by default (up to 15) and each person may hold 20 unused URLs (`UPLOAD_URLS_MAX` changes it; the upload address itself accepts 30 files a minute per client address, `UPLOAD_RATE_LIMIT`). Many images that already have a public address do not need an upload each: use `import_images_from_urls` where an administrator has turned it on. No arbitrary URL/host path outside it; signature checks are not malware detection. Clients need byte/base64 access, not just SDK support.

`update_page` sets a page's cover: `{ "attachmentId": "…" }`, a PNG, JPEG, GIF, WebP or AVIF attached to that page (upload it first; other types and other pages' files are refused), `{ "gradient": "sunset" | "ocean" | "forest" | "dusk" | "peach" | "slate" }`, or `null` to remove it. `coverPosition` (0 top to 100 bottom) chooses the part of the image shown; it resets to 50 when the cover changes without one. `update_page` fetches no address: to set covers from addresses, or for many rows at once, use `set_page_covers`. Removing or replacing a cover keeps its file among the page's files: delete it with `delete_attachment`; otherwise it is deleted on its own 7 days after nothing shows it any more, unless an administrator turned that off. `read_page` returns `cover` and `coverPosition` when the page has a cover. Locked pages refuse cover changes.

`import_images_from_urls` is off until an administrator turns on image imports (Administration › Security); until then the tool is not offered and the API answers 403 `image_imports_off`. It takes `databaseId` and 1–100 items `{ rowId, url, propertyId?, name?, operationKey }`: for each, the server downloads the image and attaches it to that row (a row must exist first), and with `propertyId` (a file property, id or name; a name two properties share is refused as `ambiguous_property`) adds it to the cell (at most 50 files). The file is named from `name`, or else from the last part of the address. Each item uses your own rights on its row; a locked, trashed or template row, a row of another database or one you cannot edit is refused for that item only. These checks run again once the image is downloaded, right before anything is written: if the row was locked or moved to the trash, you can no longer edit it, or the property changed meanwhile, the cell is left as it was and the downloaded file is not kept. It is the same download as a cover copied from a link: only `http`/`https` addresses without credentials, on the default ports (80 and 443), public addresses only (checked as the connection is made and on every redirection, at most 5), PNG/JPEG/GIF/WebP/AVIF recognised from the bytes (AVIF by the major brand of its `ftyp` box), at most the smaller of the upload limit and 25 MiB, a plain GET without cookies or headers of yours. The query string is kept. The whole server runs at most 4 such downloads at a time, whoever asked; each has an 8-second limit, no item starts after 12 seconds, and one call downloads at most 500 MiB in all, counting what failed downloads received: the items left come back `not_attempted` (`time_budget_exhausted`) or `failed` (`byte_budget_exhausted`), both with `retryable: true`. An item that has not started when the call is cancelled or the connection closes is not started (`not_attempted`, `stopped`). The answer is `{ databaseId, results: [{ index, rowId, status, attachmentId?, code?, retryable? }], summary }` with status `attached`, `replayed`, `rejected` (not retryable as sent: `invalid_url`, `url_not_allowed`, `port_not_allowed`, `host_not_allowed`, `unknown_property`, `ambiguous_property`, `not_a_file_property`, `file_cell_full`, `operation_key_conflict`, `locked`, `not_found`), `failed` (`download_failed`, `operation_in_progress` and `byte_budget_exhausted` are retryable; `not_an_image`, `too_large` and `internal_error` are not) or `not_attempted`. `operationKey` (1–64 characters, unique per row within a call) names the intent: the attachment id is derived, with a secret of the server, from your account, the row and the key, so repeating a key whose image was attached returns it again with `replayed` without downloading anything, and a failed item can be retried with the same key. The same key with another address is refused (`operation_key_conflict`), and while another call is downloading it the item fails with `operation_in_progress`. Use one key for one image. An administrator can limit the hosts in Administration › Security (the `imageImportHosts` setting: host names, each also allowing its subdomains; an empty list allows any public host); the list is checked on every redirection too. Nothing of yours is sent to the address. Write tokens only, one call at a time per token (a second one gets 429 `image_import_running`) and 20 calls a minute per token; guests can't import images. Each row that received an image is recorded as a file upload in the token's activity, automations set off by the new files run as for any change, and a call that stops half-way leaves finished items in place.

`set_page_covers` takes `databaseId` and 1–100 items `{ rowId, attachmentId | url, name?, coverPosition?, operationKey }` (exactly one of `attachmentId` and `url`; each row once per call, otherwise the call is refused with 400 `duplicate_row`) and sets each row's page cover. An `attachmentId` must be a PNG, JPEG, GIF, WebP or AVIF attached to that row, as for `update_page`. A `url` is downloaded and attached to the row first, exactly as `import_images_from_urls` does it: the same administrator switch, host list, ports, address checks, image types, size limit, download slots shared with every caller, time and byte budgets, and operation keys (a key already used on that row with the same address, by either tool, gives its file again without downloading; with another address it is refused). While image imports are off, `url` items are refused with `image_imports_off` and `attachmentId` items still work; the tool is offered all the same. `coverPosition` (0 top to 100 bottom) defaults to the row's current position when the cover stays the same, and to 50 when it changes. Each item uses your own rights on its row and is checked again, after a download, right before the cover is written; a locked, trashed or template row, a row of another database or one you cannot edit is refused for that item only. The answer is `{ databaseId, results: [{ index, rowId, status, attachmentId?, code?, retryable? }], summary }` with status `applied`, `replayed` (the row already had this cover and position: nothing written), `rejected` (the codes of `import_images_from_urls` that apply, `image_imports_off`, `attachment_not_found`, `not_a_cover_image`), `failed` or `not_attempted`, with the codes and `retryable` of `import_images_from_urls`. A replaced cover keeps its file among the row's files: `delete_attachment` removes it, or it goes on its own 7 days after nothing shows it any more (unless an administrator turned that off). Write tokens only; one call at a time per token, shared with `import_images_from_urls` (a second one gets 429 `image_import_running`), and 20 calls a minute per token; guests can't use it. Each row whose cover changed is recorded as a page update in the token's activity, and each row that received a downloaded file as a file upload. It sets the cover by hand: where a file column gives the rows their covers (`config.cover`), the image in that column is shown before it, and `read_page` names the column in `coverFrom`.

`delete_attachment` deletes one attachment of the named page or row, with its stored bytes; it needs edit access and an unlocked page, and cannot be undone. It is refused (409) while anything still uses the file: a page, trashed ones included, as its cover or icon, in its content (what someone is typing in it right now included) or in a file cell, a published page's mini-site as its preview image, a template, a comment…; the error lists those pages by title and ID (others you can't see are only mentioned). Saved page versions are not checked: restoring an older version can show a missing file. In the desktop app, a space kept in sync with a server refuses it. Each call reads the whole database: 30 calls a minute per token (`429` beyond). Files nothing shows any more are also deleted on their own, 7 days later (unless an administrator turned that off), but never while an older version of a page still shows them. The deletion is in the activity log and the agent activity.

### Views and charts

Read native saved views using `list_database_views`; create a named table/board/list/gallery/calendar/timeline, optionally with initial settings (`config`, as `update_database_view` takes them; a view whose settings are refused is not left behind), and configure it later with `update_database_view`. Stable property IDs, partial config (omission preserves, arrays replace). `update_database_view` and `update_linked_database_view` accept `markImportReviewed: true` (alone or with other settings, applied last): an editor or agent that has checked an imported view confirms its current settings, which clears its import warning (`importState` becomes `converted`; the diagnostics stay readable). A later refresh import still refuses to overwrite a view that differs from what it recorded, and nothing happens for a view that was never imported. To clear a whole database, list its views and send the flag for each one whose `importState` is `locally_modified` or `degraded`. `delete_database_view` permanently removes one ordinary view, like the native UI: rows, properties and other views are unchanged, the database's last view is refused, and linked page views are out of its reach. `append_database_chart` appends a native dynamic chart at the end of the page without replacing content and returns its `blockId`; `list_database_charts` reads top-level accessible charts with their `blockId`. To place a chart elsewhere, create it with `create_dashboard_widget` (`placement`); change any chart with `update_dashboard_widget`.

Charts take the same display settings in all these tools, each optional with the editor default: `chartTitle` (shown instead of the database name; empty by default), `sort` (`auto`: option, checkbox or date order, otherwise largest first; `view`: order in which groups first appear in the view's sorted rows; `axisAsc`/`axisDesc`: option, date or number order, otherwise natural label order such as "2" before "10", empty group last; `valueAsc`/`valueDesc`), `valueLabels` (column and line: `auto` shows every value, turned vertical when it does not fit; `horizontal`, `vertical`, or `hover` for hover or tap only), `valueAxis` (column and line value axis with a few round ticks, default true) `fromZero` (line only: false fits the axis to the values; columns always start at zero), `textSize` (text of values, axis and labels in whole pixels from 8 to 32; null, the default, keeps the automatic size), `chartHeight` (column and line: `compact`, `normal` or `tall`), `color` (`auto`: option colors, otherwise a palette, line in blue; or one option color such as `green` for every bar, column or the line; donuts keep one color per slice), `grid` (column and line gridlines, default true), `emptyValues` (see below), `others` (fold the smallest groups into one, default true), `othersMaxGroups` (groups shown when folding, the folded one included, 2 to 50, default 12) and `othersLabel` (the folded group's name, empty for "Others" in the reader's language). With `others: false` every group is listed; columns and lines with more than 12 groups then scroll sideways instead of shrinking. Defaults leave existing charts as they were, apart from the value labels and axis now shown by default. Values and ticks use the measured property's own format (currency, percent, decimals, thousands separator of the reader's language): there is no separate unit setting. Tapping or clicking a group keeps its value shown under the chart until tapped again, without placing the editor's cursor.

`append_database_chart` accepts `hostRelation`, a relation property of the charted database: the chart then counts only the rows whose relation links to the page that shows it (for example, on each row page of a parent database, a chart of its linked items). The page is resolved when the chart is displayed, so the same chart works on every page it is copied to; a page no row links to shows an empty chart. Inside a synced block the page is the synced block itself, so use a separate chart on each page instead. Dashboard widget tools accept it too (`hostRelation` in a chart config); changing a chart's database through them without supplying it clears it. `list_database_charts` returns `hostRelation` (null when unset). Charts use authorized resolved rows of ordinary saved views. Measures sum stored numeric/currency/percent, numeric formulas or eligible scalar numeric/count/percent/days rollups. Grouping accepts scalar numeric rollups and numeric/text/boolean formulas with typed keys (0, "0" and false distinct; a group shows its value alone, and the value type is added only when two groups would otherwise read the same); computed lists/dates are not groupable. Grouping by a relation gives one group per linked row, keyed by its ID and named by its title (titles may repeat; unreadable rows read "Untitled"); a row linked to several rows counts in each, like `aggregate_database`, and a row without links falls in the empty group. Count counts rows. Multi-valued cells count once per value. Missing stored numeric cells are excluded. `emptyValues` decides what an empty value does: `unavailable` (the default) keeps the previous rule, where an empty formula or rollup value makes the chart unavailable rather than partial or zero; `exclude` leaves out every row whose group or measured value is empty; `group` puts rows without a group (stored or computed) in the empty group and leaves out rows whose measured value is empty. Rows left out are counted under the chart. Formula errors, incompatible and nonfinite values make the chart unavailable in every mode. Formula type is resolved per row. Valid zero stays zero; signed bar/column use zero baseline, line too unless `fromZero` is false; donut requires nonnegative totals and finite positive sum before folding Others. Configuration discovery does not certify data/rendering.

### Linked database views

Discovery returns physical nested accessible linked blocks, revision, root count, source databaseId, local linkId, optional blockId, zero-based path, saved views, initialized and canEditViews. It omits ambiguous/inaccessible sources and never initializes views. Creation uses a new unique linkId (letters/digits/hyphens/underscores); initial tab inherits first-view defaults with explicit settings overriding them. Add a tab with unique requestId; patch a local view by viewId. Stable source property IDs; arrays replace, omitted and unknown settings survive; explicit null clears grouping/date selection. Source database, original views, rows and unrelated content stay untouched.

Reuse exact creation key/settings on retry; matching state is returned without duplication or overwriting. If an initial view exists without its block, list/reconcile first, then use the same key/settings with recoverPending:true and fresh guarded placement. Conflicting/orphan-marked state refuses. No general transaction or indefinite idempotency. Host editor plus source viewer for insertion; local tab editing follows host editor/source reader or source editor/host reader, with host lock enforced. Read-only discovery only; no deletion, arbitrary block writes or relocation (a block is removed with `delete_page_block`, see [dashboard widgets](#dashboard-widgets)). See [placement](#dashboard-layout).

### Dashboard widgets

Discovery returns page revision/root count/canEdit and physical blocks (blockId, path, kind, valid, typed config); legacy blockId may be null. Inaccessible/ambiguous widgets are omitted; invalid authorized config is null with valid:false. No row data, arbitrary attrs, feed credentials or synced traversal. Eight native database modes are listed and patched: databaseRows, progressBar, chart, stat, metric, calendarBlock, upcomingEvents, quoteOfDay; all but `stat` can be created. The runtime schemas define allowed fields/defaults; use ordinary source views and property IDs, never local linked views. Null viewId selects first ordinary view; invalid explicit IDs are rejected. Calendar/upcoming use native date-source semantics rather than saved-view filters (date, created or last edited time). No non-database modes.

`databaseRows` takes `properties`: up to 3 distinct property IDs of the source database, shown as extra columns after each row's title (empty by default; title and button properties are refused). A patch that does not name `properties` leaves it unchanged; a patch that changes `databaseId` without naming them clears them. A listed widget whose `properties` names a deleted property comes back with valid:false until the list is corrected.

Create with a fresh UUID blockId and current revision; matching identity/settings return same block, conflict/stale missing block refuses. Patch only supplied fields; `config.kind` normally repeats the widget's kind (to change it, see below); arrays replace membership while preserving unknown attrs on retained source entries. Explicit legacy adoption uses listed legacyPath plus fresh UUID; adoption and patch are one targeted Yjs change. No read-side identity assignment, source/row/view/feed mutation or indefinite retry. Re-list after ambiguous replies or stale updates.

**Changing a widget's kind.** `update_dashboard_widget` accepts another `config.kind` of the same family: the database-backed kinds (`databaseRows`, `progressBar`, `chart`, `metric`, `quoteOfDay`, and a stored `stat` tile) among themselves, and `calendarBlock` with `upcomingEvents`. Any other change is refused (they read different sources), as is a kind change combined with `legacyPath` and a change to `stat`, which is retired. The block keeps its `blockId` and its position, in the root or a native column, and is replaced in one change. Settings with the same meaning in the new kind are carried over: the source (`databaseId` and `viewId`, or `sources`), `label`, `ratio` and `format` (a `stat` tile and a `metric` block), and `period` and `cumulative` (a chart and a `metric` block). A `stat` tile becomes a `metric` block as the editor turns it into one: its `calc` is the block's `fn` and its `propertyId` the block's `property`. Settings supplied in the same call win; everything else takes the new kind's defaults, and the new kind's own rules apply (a progress bar still needs a checkbox or a calculation, a chart's running total a sum). The answer adds `kindChange` (`from`, `to`, `carried`, `dropped`). A setting that is not at its default and cannot be carried (for example a chart's grouping) is listed in the refusal, and the call changes nothing until it repeats with `confirmDrop: true`. A calendar that people subscribed to lists `icalLinks` the same way: their private iCal links end with the calendar. The previous content is kept as a page version first, so `restore_page_version` undoes the change.

**Deleting a block.** `delete_page_block` removes exactly one block of the page root or of a native column. Address it with exactly one of `blockId` (widgets, column groups, any block that has one), `linkId` (a linked database block, from `list_linked_database_views`) or `path` (from `list_dashboard_layout`, for text, lists, images and other blocks without an ID), plus the current `expectedRevision` (`contentRevision` from `read_page`, or `revision` from the list tools; a path is only valid at that revision) and `confirm: true`. It refuses a missing or ambiguous address, a stale revision, a locked page, a block nested deeper than a column, a column of a group of two, or one that holds anything (an empty column of a group of three can go; the two others then share the row equally), a column group that holds anything but empty paragraphs (delete its blocks first, one at a time) and a database that is a page of its own (use `trash_page`; only linked database blocks are deleted here). A block with children, such as a list, goes with them as one block. The rest of the page is untouched; a column or page left empty keeps one empty paragraph. It needs editor access on the page, not on a widget's or linked block's source, so a block whose source is gone can still be removed. The page is saved as a version first: `list_page_versions` then `restore_page_version` brings the block back. It is a write tool, hidden from read-only tokens.

Calculated progress uses one eligible numeric/calculated property, exactly one matching row and explicit unit ratio (0–1) or percent (0–100; native percent rollup uses this range). Invalid/missing/unavailable/nonfinite/out-of-range values, divide-by-zero, zero or multiple rows are unavailable, not 0%; legitimate zero is valid. No implicit aggregate or clamp. To switch from explicit checkbox, patch checkbox:null and calculation together; restore checkbox by clearing calculation in the same revision-guarded patch. Omission preserves mode; legacy readback omits unset calculation. The native browser computes visuals from authorized dependency-aware snapshots, not stale/offline/locally patched/failed values. Disconnect invalidates eligibility until a new native response (including a genuine conditional confirmation) in the current connectivity generation. Unrelated or spanning requests cannot restore it. Unavailable computed filter dependencies make calculated visuals unavailable instead of dropping failed rows.

The `stat` tile is retired and the `metric` block replaces it: `create_dashboard_widget` refuses it. A page that still holds one (made by an earlier version, or brought back by a template, a page version or an import) keeps it: the tools list it and patch it in place, and the editor shows it as a `metric` block with the same settings (`calc` as `fn`, `propertyId` as `property`, `ratio`, `format`, `label`), which it becomes, keeping its `blockId`, when someone opens its settings there or when `update_dashboard_widget` changes its kind to `metric`. A `stat` tile shows one number over the source view's filtered rows: `calc` is one of the column calculations (`count_all`, with `propertyId: null`, counts rows; `sum`, `average`, `median`, `min`, `max`, `range`, `count_values`, `count_unique`, `count_empty`, `count_not_empty`, `percent_empty`, `percent_not_empty`, `checked`, `unchecked`, `percent_checked`, `percent_unchecked` read `propertyId`), computed as the table's calculation row computes it (formula errors count as empty). `ratio`, optional, divides it by a second `{ calc, propertyId }` over the same rows. `format`: `auto` (the property's own currency, percent and decimals; a column without a set precision shows at most 2 decimals, like column calculations in the table), `number`, or `percent` (a ratio of 0.25 shows 25 %). `label` is its title (empty for an automatic one, as on a `metric` block). A view without rows, or a ratio over zero, shows a dash, never 0; a calculation that does not suit its property is refused. The tile follows the view as rows change; there is no comparison with an earlier value.

A `metric` block (the Value block, `/value` in the editor) shows one value, and optionally how it moved. `mode: "aggregate"` (default) computes `fn` (the calculations of a `stat` tile, plus `earliest`, `latest` and `date_range`; `count_all` with `property: null` counts rows) over the source view's filtered rows; with `dateProp` (a date, created time or last edited time property) it also draws a curve under the value, one step per `period` (`day`, `week`, `month` default, `quarter`, `year`), with the change since the previous step; `cumulative` draws the curve as the calculation over every row up to the end of each step (a balance), whatever `fn` is. Each step is computed as the value is: divided by `ratio` over the rows of that step, and read in `format`. `mode: "row"` shows `property` of one row (`rowId`, a row of the source database that the token can read); `fn` and the curve do not apply there and `dateProp` must be null. A row-mode block whose row is in the trash, deleted or not readable is listed with `valid: false`; a patch naming another `rowId` repairs it. Presentation: `label` (empty is automatic), `icon` (an emoji or custom icon id, or null), `size` (`s`, `m` default, `l`), `color` (accent, default blue), `rules` (up to 20 color thresholds `{ op: gt|gte|lt|lte|eq|ne, value, color }`, the first match wins; numbers compare as numbers, anything else as text) and `invertTrend` (a fall is good news). Patches only change supplied fields. In aggregate mode `ratio` (a calculation and its property, or null) divides the calculation by a second one over the same rows, and `format` is `auto` (the property's own format, default), `number` or `percent` (a ratio of 0.25 shows 25 %), as on the `stat` tile; `ratio` is refused with `earliest`, `latest` and `date_range`, and a ratio over a zero divisor shows a dash. Switching an aggregate block to row mode needs `rowId` and `property` in the same patch, and `dateProp: null`, `ratio: null` and `format: "auto"` when they were set (they are refused in row mode); `fn`, `period`, `cumulative`, `invertTrend` and the thresholds are kept but ignored there. Switching back to aggregate needs an explicit `rowId: null`. The block is computed in the browser: tools configure it and cannot read the figure it shows (read the same calculation with `aggregate_database` or `query_database`).

Chart tools (`append_database_chart`, `list_database_charts`, the `chart` widget mode) also take `fn` (`sum` default, `average`, `min`, `max`; used when the measure is a numeric property), `period` (`day`, `week`, `month` default, `quarter`, `year`; used when grouping by a date) and `cumulative` (a running total along the axis for bar, column and line charts, when the chart sums or counts). A running total applies to sums: setting `cumulative` with `fn` `average`, `min` or `max` on a property is refused, whichever of the two a patch changes; with `measure: "count"` the function does not apply and the running total is accepted. A chart already saved that way by the editor still lists as valid, draws without the running total, and accepts patches of its other settings. A chart that came with the upstream project's `title` setting shows it while `chartTitle` is empty; tools read and write `chartTitle` only.

Discovery needs host viewer and reader access to **all** sources; writes need unlocked host editor and reader access to all old/new sources in token scope. Read-only agents get listing only.

### Dashboard layout

Discovery returns canonical revision/root count/canEdit and ordered physical block descriptors (kind, stable blockId or null, path, parentPath, targetable; groups also keepRow, columns width and childCount). Only root and physical native columns/chains are traversed; paths may have gaps. Inaccessible source-backed blocks are omitted. No text, row data, arbitrary attributes or synced references; discovery does not assign IDs or initialize views.

Create a root group of two or three columns with distinct new UUIDs for group and columns, fresh expectedRevision and optional widths (positive fractions sum to 1 at four-decimal precision; omitted means native equal/default). `keepRow: true` keeps the columns side by side on a phone, as **Keep the columns side by side on a phone** in the editor's menu does; without it they go one under the other there. Each starts with one empty paragraph. Matching retry is a no-op; collisions/changes/ambiguous placement refuse. No nested group creation or ID assignment to legacy columns; a group whose columns are empty is removed with `delete_page_block`.

Resize an existing physical two- or three-column group with `resize_dashboard_column_group`: supply group blockId, every existing columnId in current order, current expectedRevision and widths (same validated fractions as creation; explicit null resets all widths to the native equal/default behavior), `keepRow` or both; what is left out stays as it is. Only existing unique IDs in a physical root/column chain qualify; no legacy adoption or placement. Native unlocked host editor and token scope suffice for this structural change; source data, linked tabs, widget settings and descendants are not changed by it. All targets are resolved before mutation; one Yjs transaction updates these attributes in place. Returns group and column addresses, keepRow, widths and current revision. A matching request at the current revision is a content no-op; stale revisions always refuse, including retries. After an ambiguous response, re-list and compare the exact group/order/widths/keepRow before deciding whether to submit a new guarded intent. This is not a durable bulk-row receipt or exactly-once history/activity contract; #64 is unchanged. The canonical JSON revision is not an identity/ABA guard or offline fence. Concurrent unsynchronized width changes retain native per-attribute Yjs resolution (possibly mixed shares, normalized by the native renderer); unrelated delayed content edits retain their CRDT identities. No relocation or editorial replacement.

Linked blocks and widgets append by default or use a guarded root index or unique authorized before/after block ID; nested insertion uses a stable parentColumnId and one direct-child index or authorized direct-child anchor with fresh expectedRevision. Widget outer and placement revision must agree. Legacy ID-less columns are discovery-only. Matching nested retry must match parent and position. Preserve existing paragraphs. Re-list before each mutation and after ambiguous responses; no relocation (logical ID alone is not Yjs identity), generic layout JSON, synced-block writes, cross-page placement or whole-page replacement. Native host/source permissions, scope, locks and local-view ownership still apply.

## Keeping an eye on agents

- Every version of a page written by an agent is kept in the page's **history**, marked *via Claude* (the token's
  name).
- **My account › API tokens** lists what apps and agents changed, latest first (the last 1,000 changes): which page
  they created, completed, rewrote, which rows they added or changed, to-dos they checked, reminders they set, comments,
  notes for the inbox, automations and files, also those sent to an address from `create_upload_url`. Such an address ends
  when you revoke the token. Comments written with a token show *via* and its name, too.

## For developers

The server speaks MCP's Streamable HTTP transport, without sessions: `POST /mcp` with a JSON-RPC message and an
`Authorization: Bearer` header. It serves two generations of clients at that address, each request by itself and with
one JSON answer:

- **Version 2026-07-28**, without a handshake. Every request names the version in its `_meta` and in the header
  `MCP-Protocol-Version`, and repeats its method in `Mcp-Method` and the name of the tool in `Mcp-Name`. `server/discover`
  says what the server is. The list of tools and that answer may be kept for five minutes (`ttlMs`), by this connection only
  (`cacheScope: "private"`): what an administrator turns on shows after that. A method there isn't answers `404`; a version the
  server doesn't know, or a header that says something else than the body, answers `400`. No change is announced, so
  `subscriptions/listen` ends at once.
- **Versions 2024-10-07 to 2025-11-25**, which open with `initialize`. A client may also leave the handshake out, and send its
  requests alone. One that asks for a newer version in `initialize` is answered with 2025-11-25.

Both get the same tools with the same rights and limits. Three things differ: only newer ones are asked before what can't be
undone; older clients get the arguments of a tool
described in draft 7 of JSON Schema, newer ones in that of 2020-12, which goes without saying there (no `$schema`); and a tool the connection doesn't have is a tool error
(`isError: true`) for older clients and a JSON-RPC error (`-32602`) for newer ones, as their version wants it.

The list of tools has about 127,000 characters for a connection that writes, and 32,000 for one that only reads. Some
clients give all of it to the model before the first word, so large settings are announced as a plain object with a line
about what it holds, and long patterns of ids aren't. A test keeps the list below 127,500. Clients that look for tools
when they need one find the nine of every day marked with `_meta["anthropic/alwaysLoad"]` (`search`, `read_page`,
`query_database`, `get_database`, `list_todos`, `create_page`, `append_to_page`, `add_database_row`,
`update_database_row`; about 18,500 characters): Claude Code loads these at once. To keep them out, set `"alwaysLoad":
false` for the server in its configuration.

Which tools a connection gets goes by its token (`toolGroups`; `apps/server/src/mcp-groups.ts` names the tools of each group, and a
test wants every tool there), not by the address. **Pages and rows** alone has about 63,000 characters. A call of a tool whose group
is off is a tool error (`isError: true`) for every version of the protocol, and says how to get it.

**Answers as objects.** `search`, `list_spaces`, `list_pages`, `get_database`, `query_database`, `aggregate_database`,
`create_page`, `fetch` and the tools that add or change rows give their answer as `structuredContent`, too, and say in
`outputSchema` what is always in it; there may be more in it. The text beside it is the same JSON. Only `list_spaces` and
`list_pages` of a whole space have a bare list as text, which the object holds as `spaces` or `pages`. Clients get this that
name version 2025-06-18 or later in `MCP-Protocol-Version`; for others nothing changes. A refusal (`isError`) is text
alone. `read_page` stays text: a JSON object, an empty line, and the page.

**Resources and prompts.** `resources/list` gives the pages and databases changed last, all at once and without a cursor, as
some clients fetch every part each time they connect. An address is `whispmind://page/` and the page's id, with its title in
front in the list and in `completion/complete` (`House-rules-<id>`): only the id counts, so a page with a new name is still
found. What isn't there and what is out of reach get the same error (`-32602`). The prompts take no arguments. No change of
either is announced, and nobody can subscribe.

**Questions.** A client that names `elicitation` with `form` among its capabilities gets `resultType: "input_required"` for a
step that can't be undone, with one request, `sure`: a form without fields, to accept or to decline. It sends the call again
with the answer in `inputResponses` and `requestState` as it got it. That state is signed, tells nothing, and holds once,
for ten minutes, for the same token, tool, arguments and words of the question. Anything else counts as no answer, and the
question comes again. The server keeps nothing but the answers that were used, in memory. A declined or closed question is
a tool error. `apps/server/src/mcp-ask.ts` does this, over the routes' own `guard=removal`
([API](API.md#confirming-what-cant-be-undone)).

The server gives its name (that of the instance), its address, an icon that anyone may load, and
instructions of less than 4,000 characters, whose first paragraph stands alone. The `Origin` header isn't checked: only the
token in the header counts, no cookie and no network address, so that a web page somebody opens can do nothing here.

Without a valid token it answers `401` with a `WWW-Authenticate` header that names the scope `read` and points to
`/.well-known/oauth-protected-resource/mcp`, from which clients discover the OAuth server
(`/.well-known/oauth-authorization-server`): Client ID Metadata Documents, registration at `/api/oauth/register`,
consent page at `/oauth/authorize`, tokens at `/api/oauth/token` (`authorization_code` with S256 PKCE, `refresh_token`),
revocation at `/api/oauth/revoke`. Every answer to the app names this server as `iss`, refusals and errors included (RFC
9207). Redirect addresses must be `https://…` or `http://` on `localhost`, `127.0.0.1` or `[::1]`, and exactly one of
those registered; on the person's own computer the port may be another one (RFC 8252). The consent page starts with
**Read and write** only for an app that asks for the scope `write`; the person decides. A refresh token is always given
(`offline_access`). A `refresh_token` request for a connection that made no request and no renewal for 90 days answers
`400` with `invalid_grant` and removes the connection. The registration is kept for at least a day more; after that
`/oauth/authorize` may no longer know the `client_id`, and the client registers again.

A `client_id` may be an `https` address with a path, on the usual port, without a user name or `#` and written in its
normal form (`client_id_metadata_document_supported`). The server loads the document there once the person has signed
in: with status `200`, as JSON, below 16 KiB, within 5 seconds, without redirections, and never from a private address.
Its `client_id` has to be that address, letter by letter; it needs `client_name` and `redirect_uris`, of which only
those allowed above count; and it can't ask for a shared secret. The app is a public client
(`token_endpoint_auth_method` `none`) whatever else it says. The document is kept for as long as its `Cache-Control`
says, from five minutes to a day, and for an hour when it says nothing. For each person, ten documents are loaded in ten
minutes. Once one couldn't be loaded, the server leaves `client_id_metadata_document_supported` at `false` for an hour,
so that the next try of the app registers instead.

One request may hold at most 5 MiB and at most 30,000 list entries and object members, counted over the whole message
(a page's Markdown is one, whatever its length). In the editor's JSON (`content`) every block counts: about 5,000 plain
paragraphs or 3,300 list items reach the limit, so send a longer page as Markdown, or in parts with `append_to_page`.
Nothing is done for a request above either: send less at once, in
several calls. Too many entries in a tool call answer with a tool error (`isError: true`) whose `structuredContent` is
`{ "error": "too_many_elements", "maxElements": 30000 }`; in any other message, and in a list of messages, with `400` and
a JSON-RPC error whose `data` holds the same. Too many bytes answer `413` with a JSON-RPC error whose `data` is
`{ "error": "request_too_large", "maxBytes": 5242880 }`. Letters of three bytes, as in Chinese or Japanese, reach 5 MiB
before the 2,000,000 characters a tool takes: send such a page in parts, with `append_to_page`.

The Markdown of one call may make at most 30,000 blocks and pieces of text (see [API.md](API.md)). Above that, nothing
is written, and the tool error says so.

Send each tool call as a request of its own. A list of messages in one request may hold at most 10 of them, and one that
calls a tool or reads pages (`tools/call`, `resources/read`, `resources/list` or `completion/complete`); any other list answers `400` with a JSON-RPC error whose `data` is
`{ "error": "too_many_messages", "maxMessages": 10, "maxToolCalls": 1 }`, and nothing is done.

The tools call the [REST API](API.md) as the token's user, so they follow the same permissions and the same rate
limit (300 requests a minute per token by default, `API_RATE_LIMIT`). The limit counts the native requests a tool makes: most tools make one to three, and a bulk call makes one per attempted item. Agents sharing one connection share its budget. The requests to `/mcp` itself, lists of the tools included, are counted apart, with the same limit. A refused request answers `429` with a `Retry-After` header; tool errors repeat it as "Retry after N s." and bulk results as `retryAfterSeconds` on the first `rate_limited` item (later items were not attempted). Tool error messages are in English, whatever the user's interface language; names the server gives by default keep it.

For gallery views, `update_database_view` and linked view settings accept `previewPropertyId` as an optional file property ID, or `null` to restore the legacy preview (the row cover, else the first image of its body; never text). Omitted settings are preserved; file previews render only in authenticated online native UI sessions. No new MCP tool or attachment access is granted. They also accept `imageFit`: `auto` (the default) shows the whole image only when it is oriented differently from the frame (a portrait image in a landscape frame, or the reverse) and otherwise fills it, so mixed galleries need no per-row setting; `cover` always fills the frame and may crop; `contain` always shows the whole image. `previewAspect` sets the frame: `auto` (the default) takes the orientation most of the view's first loaded images have, the same for every card (landscape until they load, or the frame the view had last time on that device); `landscape` (16:9) and `portrait` (5:7) fix it. Imported galleries map the source's fit-image setting to `imageFit: "contain"` and leave its default fill to `auto`.

The same tools accept `bodyPreview` to show row bodies, read live from each row page and never copied into the host page: `excerpt` (list or gallery; the first `bodyPreviewBlocks` top-level blocks, 1–20, default 3) or `full` (list only; every filtered, sorted row's whole body, one after another). `none` or an omitted setting keeps the current display; other view types refuse an explicit mode. `read_page` of the host page is unchanged: read each row with `read_page`.

The view tools (`create_database_view`, `update_database_view`, `create_linked_database_view`, `add_linked_database_view`, `update_linked_database_view`) accept `rowLimit`: how many rows the app shows before "Show more", after filters and sorts (a whole number from 1 to 500; `null` shows every row, the default). Table, list, gallery and timeline views show that many rows, a board that many cards per column; the app then shows a counter ("10 of 319"), "Show more" (the next `rowLimit` rows), "Show all" and "Collapse", and nothing loads by itself while scrolling. Column calculations still cover every filtered row (each whole group in a grouped table), not only the rows shown. Calendar views refuse an explicit limit, and a saved one stays dormant after a type change. `list_database_views` and `list_linked_database_views` return it in `config`. It only changes what the app shows: `query_database` keeps its own `limit` and `cursor`.

The same view tools accept `groupHeaderCalcs` (default false): a grouped table then also shows each group's column calculations (`calculations`, one per column, as before) in the group header, next to its row count. On phones, where a table shows one card per row, each group's calculations and the view's are shown under the group name and at the end, whatever this setting.

The view tools (`create_database_view`, `update_database_view`, and the linked view tools) also accept `formatRules`, the view's conditional formatting: an ordered list of at most 20 rules `{ id, condition, target, style }`. `condition` is a filter condition or a filter group, read exactly like the view's filters (relative dates, computed values and `is_empty` included); exact relation row conditions (`contains_id`) are refused. `target` is `"row"` (the whole row or card) or `{ "cell": propertyId }`. `style` takes a `background` and/or `text` color from the option palette and/or a `badge` (`icon`: `alert`, `check`, `clock`, `flag`, `star` or `info`; optional `label` up to 20 characters), so that meaning never rests on color alone. Rules apply in order and the first matching rule wins for a target; a cell rule wins over a row rule for that cell. Table (with its phone cards), list, board, gallery and calendar views show them. `list_database_views`, `list_linked_database_views` and `get_database` return the rules; a rule that names a deleted property is kept, never applied, and listed with `invalid: true`. Unknown properties, incomplete conditions, duplicate ids and empty styles are refused on write.

In view filters (`filters`, `simpleFilters`, `filterGroup`) and in `formatRules` conditions, a select, status or multi-select option may be written by name (case and accents ignored, as in `query_database`): it is stored as the option's id. A name shared by several options is refused (use the id); a value that matches no option is kept as written and never matches. Rules and filters already stored with a name are read the same way.
