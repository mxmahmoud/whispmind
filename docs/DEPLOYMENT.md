# Deploying Whispmind

Whispmind runs in **a single container** (API + web interface), with no database server or Redis next to it.
All data lives in the folder mounted on `/data`:

| Path in `/data` | Content |
|---|---|
| `nootion.db` (+ `-wal`, `-shm` while the app runs) | The SQLite database: accounts, pages, databases, shares. Its name comes from Nootion, the project Whispmind started from, and stays for compatibility. |
| `uploads/` | Files attached to pages and database rows (images, PDFs…). One file per attachment, named by its id. Files that a desktop app sent ahead of its sync wait beside them as `ahead-…`: those that no sync takes are removed after 7 days, and Whispmind's own backups leave them out. Empty when they are kept in a bucket (see [Attached files in S3-compatible storage](#attached-files-in-s3-compatible-storage)). |
| `avatars/` | Profile pictures |
| `icons/` | Page icons uploaded by people |
| `vapid.json` | The keys that sign notifications sent to phones and computers (made at the first start) |
| `plugins/` | Plugins installed by hand (see [PLUGINS.md](PLUGINS.md)) |
| `plugin-data/` | Files kept by plugins |

**Backing up Whispmind = backing up this folder**, with any backup tool, or with periodic snapshots if it sits on
ZFS or Btrfs. Markdown exports (pages) and CSV/JSON exports (databases) can be
downloaded from the interface; they give you your data in a readable format, they don't replace backups.
The export of a page or a space is written while it is downloaded, one page after the other. When a page in it is deleted for
good meanwhile, or you may no longer read one, the download breaks off rather than leave a gap: start it again. So it does
when a database in it, or a row of one, is moved to the trash before its turn comes. Other pages in the trash by then are
still written.
The admin can also download a full backup from **Administration › Backup** (a .zip to unzip into `/data`, with the container stopped, to restore).

**Automatic backups** (Administration › Automatic backups) make that same .zip every day or every week, at a set
time, and keep the last copies (`whispmind-backup-YYYY-MM-DD-HHMM.zip`; copies named `nootion-backup-…` by Nootion,
the project Whispmind started from, count among them; other files in the folder are left alone).
They go to:

- a folder of the server: mount one in the container, for example a NAS share, with
  `-v /volume1/backups/whispmind:/backups`, and type `/backups`;
- a WebDAV folder, such as a Nextcloud one: its WebDAV address (Files › Settings › WebDAV in Nextcloud, followed by
  the folder, e.g. `https://cloud.example.com/remote.php/dav/files/alice/Backups/Whispmind`), a user name and an app
  password (stored encrypted with `APP_SECRET`).

"Back up now" tries the destination at once; the page shows the next run and how the last one went.


Bulk row receipts use the normal database migrations and server startup: no receipt-specific file, mount or environment variable is required. See [bulk receipts](BULK_RECEIPTS.md) for client compatibility and recovery limits.

Coming from Nootion? Whispmind starts on its data folder as it is: see [Upgrading from Nootion](#upgrading-from-nootion).

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `APP_URL` | yes | Address typed in the browser, without a trailing `/` (e.g. `http://<yourLocalIp>:3000` or `https://whispmind.example.com`). Used for invitation links, iCal links and CSRF protection: always open Whispmind at this address. |
| `APP_SECRET` | yes | Random string of at least 16 characters (`openssl rand -hex 32`). Generate it once and never change it: it encrypts the secrets kept in the database (plugin settings and accounts, the SSO client secret, the e-mail and backup passwords) and signs cookies. Changing it means typing those secrets again. With [`docker-compose.yml`](../docker-compose.yml), it is read from a `.env` file next to it (see [`.env.example`](../.env.example), which also gives the PowerShell command for Windows); Docker refuses to start without it, and the server refuses the examples of older versions of the file. |
| `TZ` | no | Time zone (e.g. `Europe/Paris`). |
| `PORT` | no | Port the server listens on inside the container (default `3000`). To change the port on the host, change `ports:` instead. |
| `MAX_UPLOAD_MB` | no | Maximum size of an attached file, in MB (default `50`). |
| `IMPORT_MAX_MB` | no | Maximum size of an import from files (all the files sent at once, archives included), in MB (default `500`), as long as administrators set none in Administration › Security. Once uncompressed, archives may hold up to four times as much. |
| `DEMO_PAGE` | no | `false` to stop giving new users a demo page on their first visit (default: given). |
| `UPDATE_CHECK_URL` | no | Another address to look for new releases, one that answers like GitHub's latest-release API. Once set, the server always looks there, whatever Administration › Security says. Unset or empty, the switch there decides ([Being told of new versions](#being-told-of-new-versions)). |
| `UPDATE_CHECK` | no | `false`: the server never looks for new releases, not even with `UPDATE_CHECK_URL` set, and the switch can't be turned on. Anything else counts as unset. |
| `OCR_LANGS` | no | Languages read in images and scanned PDFs, joined by `+` (default `fra+eng`). The image ships French and English; other languages need their `tesseract-ocr-<lang>` package. |
| `TRUST_PROXY` | no | Which reverse proxies are believed about the visitor's address (`X-Forwarded-For`, `X-Forwarded-Proto`). Default: proxies on the server itself or its private network (10.x, 172.16–31.x, 192.168.x, fc00::/7). `true` trusts any, `false` none, or give a list of addresses and ranges (`203.0.113.4, 198.51.100.0/24`). See [Securing your instance](#securing-your-instance). |
| `CONTENT_SECURITY_POLICY` | no | `off` to stop sending the Content-Security-Policy with the interface (only needed for a hand-installed plugin that loads scripts from another site). |
| `PLUGIN_INSTALL` | no | `off` to stop administrators from installing, updating and uninstalling plugins (.zip) from Administration › Plugins. Plugins then go in `/data/plugins` by hand. |
| `API_RATE_LIMIT` | no | Requests a personal API token can make per minute (default `300`). The requests of an AI agent to `/mcp` are counted apart, up to the same number. See [API.md](API.md) and [MCP.md](MCP.md). |
| `UPLOAD_URLS_MAX` | no | Unused single-use upload addresses one person may hold at once (default `20`, 1–1000). Raise it for clients that send many files in parallel. A wrong value stops the server at start. |
| `UPLOAD_RATE_LIMIT` | no | Uploads per minute accepted on single-use addresses, per client address (default `30`, 1–10000). A wrong value stops the server at start. |
| `FILES_S3_BUCKET` … | no | Keeps attached files in an S3-compatible bucket instead of `/data/uploads`. See [Attached files in S3-compatible storage](#attached-files-in-s3-compatible-storage). |

If Whispmind sits behind an HTTPS reverse proxy, put the `https://…` URL in `APP_URL`: the session cookie then becomes `Secure`
(examples for Caddy and Nginx in [Securing your instance](#securing-your-instance)).
To connect Claude, ChatGPT or the Gemini app to Whispmind, that address must be reachable from the internet over HTTPS (see
[MCP.md](MCP.md#which-agents-work)); agents on your own computer, such as Claude Code or Codex, only have to reach it themselves.
Single-use upload addresses (`/api/uploads/<secret>`, issued by the MCP tool `create_upload_url`) hold their secret in the path, so a proxy or tunnel access log records it. It works once and expires within minutes; turn off path logging for `/api/uploads/` if that is not enough for you. Whispmind's own log hides it, and also what was searched for and the headings that stand in an address; a proxy's log has the words of searches made in the app.

The proxy must let **WebSockets** through on `/collab` (real-time collaborative editing): in Nginx Proxy Manager, tick *Websockets Support*.
`/api/events` is a long-lived stream (server-sent events) that keeps the sidebar, and the title and icon of an open page, up to date when others change them: Whispmind asks Nginx not to buffer it; other proxies may need buffering turned off for it.
Also check its upload size limit (`client_max_body_size` in Nginx) for attached files.

Whispmind expects the path of each request in its first line, which is what reverse proxies such as Caddy and Nginx send. A request line that gives a full address (`GET http://…`, the form meant for forward proxies) is answered `400 bad_request_target`.

## Installing with Docker

The image is published on GitHub's registry for amd64 and arm64: `ghcr.io/mxmahmoud/whispmind`.
Tags: `latest` (last release), each version (`x.y.z`) and its line (`x.y`, the last x.y.z). Images built by hand from
unreleased code are tagged `edge-<commit>`: not for data you care about.

With 512 MB of memory, Whispmind handles databases of up to some 20,000 rows; one of 65,000 rows that is read or exported
whole needs more (in a trial with 512 MB, the server ran out of memory and stopped).

### With Docker Compose (recommended)

```bash
mkdir whispmind && cd whispmind
curl -O https://raw.githubusercontent.com/mxmahmoud/whispmind/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/mxmahmoud/whispmind/main/.env.example
# Set APP_SECRET (openssl rand -hex 32) and APP_URL in .env, then:
docker compose up -d
```

Open `APP_URL` in the browser: the page that creates the administrator account shows up, with a choice of language.
Once the account exists, the setup assistant goes through the main settings one step at a time: e-mail, sign-in and
security (passkeys, single sign-on), backups, the AI assistant, plugins and the team. Every step can be skipped and
everything stays in Administration; "Finish later" leaves a card there to resume it, and `/admin/setup` opens it
again at any time. Settings that come from variables (`APP_URL`, `FILES_S3_*`) are shown, not changed, by the
assistant. Each new account then gets a short guided tour of the features, which My account opens again.

Each section of Administration has a page and an address of its own (`/admin/users`, `/admin/sso`,
`/admin/plugins`...; `/admin` opens on Users), so a section can be bookmarked or sent to another administrator. Links
from before, such as `/admin#sso`, lead to the same section. What you type in a section is still there when you come
back from another one, until you leave Administration. **Try signing in**, under single sign-on, leaves it for the
provider and, once the sign-in has worked, comes back to that section.

[`docker-compose.yml`](../docker-compose.yml) keeps the data in a named Docker volume, `whispmind-data`.
To keep it in a folder of the host instead (easier to back up), replace the volume with
`- /path/to/whispmind-data:/data`. The container runs as UID 1000: give it the folder (`chown -R 1000:1000 /path/to/whispmind-data`),
or run it as the folder's owner with `user: "UID:GID"`. Otherwise it stops at startup with a message explaining why.

### With docker run

```bash
docker run -d --name whispmind --restart unless-stopped \
  -p 3000:3000 \
  -e APP_URL=http://localhost:3000 \
  -e APP_SECRET=$(openssl rand -hex 32) \
  -e TZ=Europe/Paris \
  -v whispmind-data:/data \
  ghcr.io/mxmahmoud/whispmind:latest
```

Keep the generated `APP_SECRET` (`docker inspect whispmind` shows it): the same one must be given again when the
container is recreated.

### Updating

```bash
docker compose pull && docker compose up -d
```

Database migrations are applied automatically at startup. Back up the data folder before a major update, and before the
one that brings [routines](ROUTINES.md): one of its migrations (`0081_personal_routines.sql`) rebuilds the table of
automations, so that a routine can belong to a person instead of a database. The automations and their run log stay as
they are. To go back to an earlier version afterwards, restore that backup: earlier versions don't know routines without
a database. Read the [CHANGELOG](../CHANGELOG.md) before you update. To stay on a version, use its tag
(`ghcr.io/mxmahmoud/whispmind:x.y.z`) instead of `latest`.

The version running shows to administrators at the bottom of the Administration page; the health check
(`/api/health`) and the sidebar don't tell it, and other people see it only in the "What's new" notes after an
update.

#### Being told of new versions

Administration › Security has a switch, **Tell administrators when a new version is out**. It is off at first: a server
contacts nobody by itself. While it is on, the server asks
`https://api.github.com/repos/mxmahmoud/whispmind/releases/latest` as soon as it is turned on, at startup and twice a
day. It sends nothing about itself, not even its version; GitHub sees the address the request comes from, as with any
request. When a newer release is out, administrators see a ⚠ next to "Administration" and a notice at the top of that
page, which says how to update and which they can hide until the next release. Nothing is installed by itself.

`UPDATE_CHECK_URL` and `UPDATE_CHECK=false` decide in place of the switch (see
[Environment variables](#environment-variables)); it then says so and can't be changed. With the published
`docker-compose.yml`, write them into `.env`; one from before version 6.6.0 doesn't pass them on: take the two lines
from the new one, or use the switch.

### Building the image from the source code

```bash
git clone https://github.com/mxmahmoud/whispmind.git whispmind && cd whispmind
```

Then build and start it with the `docker-compose.build.yml` overlay (a plain `docker compose up --build` keeps
using the published image):

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

To update: `git pull`, then the same command.

### Running a modified version

Whispmind is licensed under the GNU AGPL v3: people who use your server may ask for the source code of the version
it runs. The app links to it in My account › About ("Source code"), for everyone signed in. If you change
the code, publish your version and set `SOURCE_CODE_URL` in `packages/shared/src/branding.ts` to it before building.

## Upgrading from Nootion

Whispmind continues Nootion (see [PROVENANCE.md](project/PROVENANCE.md)) and starts on a data folder used by
Nootion, up to its release 6.4.0, or by the borotj fork of it, up to the version recorded there: the database and the
files are used as they are, and migrations that both projects ship under different numbers are recorded, not run twice.
The database keeps its file name, `nootion.db`, for compatibility. Moving from a newer Nootion release, or back to
Nootion afterwards, is not supported: restore a backup instead. Back up the data folder before switching.
In a data folder of the borotj fork that Whispmind 6.3.6 or an earlier version has used since, a routine that was saved with
an API token no longer keeps to the spaces of that token: it runs with all the rights of its owner, like one saved in the
app. Save it with the token again, or delete it.

Nootion 6.3.0 can indent blocks under another block. Whispmind keeps them and shows them indented, but can't make or
fold them yet ([EDITOR.md](EDITOR.md#blocks-indented-under-another-block)). Whispmind 6.2.4 and 6.2.5 don't start on a
data folder of Nootion with such blocks. Older versions do, and so do these two with a folder that Whispmind 6.3.0 has
used, if it didn't come from Nootion 6.3.0 before; but their editor deletes these blocks from a page that somebody
opens: to go back, restore the backup from before the update.

Keep these exactly as they are:

- **`APP_SECRET`**: it encrypts the secrets stored in the database (two-factor codes, SSO, e-mail, backups, plugin
  accounts). Another one makes them unreadable.
- **`FILES_S3_BUCKET`, `FILES_S3_PREFIX`** and the other `FILES_S3_*` settings, even if they say `nootion`: attached
  files are looked for there, and a different bucket or prefix shows them as missing.
- **The destination of automatic backups** (a folder or a WebDAV address): new copies are named
  `whispmind-backup-…zip`, and the `nootion-backup-…zip` ones already there count among the copies kept.
- **`APP_URL`**: passkeys belong to its host name.
- **The data volume or folder**, as described below.

People stay signed in, and settings and files carry over. What changes: the update check is off until an administrator
turns it on ([Being told of new versions](#being-told-of-new-versions)), the Openverse cover search is off
until an administrator turns it on in Administration › Cover images, and so is the weather widget (Administration ›
Security; see [Outside services](#outside-services)). Template, theme and database files exported by Nootion still
import. "What's new" then shows each person, once, the notes they haven't read: Whispmind's own changes, and
Nootion's releases after the last one they saw.

**With Docker Compose.** Whispmind's [`docker-compose.yml`](../docker-compose.yml) names the service `whispmind` and
the volume `whispmind-data`, where Nootion's said `nootion` and `nootion-data`. Docker puts the project's name, the
folder's name by default, before the volume's, so the existing volume is usually `<folder>_nootion-data`
(`docker volume ls` lists them). Work in the same folder as before:

1. Stop Nootion with its own file: `docker compose down` (the volume stays).
2. Replace `docker-compose.yml` with Whispmind's, and keep your `.env`.
3. Point the volume at the existing data, at the end of the new `docker-compose.yml`:
   ```yaml
   volumes:
     whispmind-data:
       external: true
       name: <folder>_nootion-data
   ```
   With a folder of the host instead (`- /path/to/nootion-data:/data`), put that same line in the new file.
4. Start Whispmind: `docker compose up -d --remove-orphans` (this also removes the `nootion` container if it is
   still there, so that two servers never use the same data).

Or copy the data into a volume of the new name once, with Nootion stopped, and leave out step 3:

```bash
docker volume create <folder>_whispmind-data
docker run --rm -v <folder>_nootion-data:/from -v <folder>_whispmind-data:/to alpine cp -a /from/. /to/
```

Compose then warns that it didn't create that volume: that is expected. The old volume stays as a copy until you
remove it.

**With docker run.** Remove the old container (`docker rm -f nootion`) and start the new image with the same volume
or folder and the same variables: `-v nootion-data:/data` (or your folder) and `ghcr.io/mxmahmoud/whispmind:latest`.

**The desktop app** is a separate app with its own data folder: see
[Coming from Nootion's desktop app](DESKTOP.md#coming-from-nootions-desktop-app).

## Securing your instance

Whispmind is made to be reached from the internet, but a few choices are yours.

### Outside services

A new server contacts no outside service by itself, and browsers only talk to your server. These are off until you
turn them on:

| Feature | What is contacted, and when | Turned on in |
| --- | --- | --- |
| Update check | GitHub (`api.github.com`), or the address in `UPDATE_CHECK_URL`: when it is turned on, at startup and twice a day | Administration › Security, or `UPDATE_CHECK_URL` |
| Cover search | Openverse, Unsplash or Pexels, when someone searches for a photo | Administration › Cover images |
| Weather | Open-Meteo, asked by the server for the places pages show and routines ask about (answers kept 15 minutes per place), and for place names when someone looks for one | Administration › Security |
| Image imports | The addresses that editors, their API tokens or agents give for images to attach to database rows or set as their covers (public addresses on ports 80 and 443 only; only the hosts you list, if you list any) | Administration › Security |

Plugins that work with outside services (maps, calendars, the AI assistant, link previews) contact them only when
someone uses them; administrators turn plugins on and off in Administration › Plugins. Webhooks and covers copied from a
link reach the addresses people give them (never the local network, unless allowed for webhooks). Webhooks of buttons
and routines are on by default; turn them off in Administration › Security to have the server call none. When somebody
connects an app or agent that identifies itself by an address (see [MCP.md](MCP.md#connecting-claude)), the server loads
the small file at that address, never in the local network; this can be turned off there, too.
[Routines](ROUTINES.md) contact outside services on their own, at the times people set: the AI service and the web once
you allow AI in routines, the forecast once you turn the weather on, and the addresses of their webhooks (see [What
routines may do](#what-routines-may-do)).

**Use HTTPS.** Put Whispmind behind a reverse proxy that holds the certificate, and set `APP_URL` to the `https://…`
address: the session cookie then becomes `Secure` and browsers are told to stay on HTTPS (HSTS). With Caddy, the
whole configuration is:

```
notes.example.com {
    reverse_proxy whispmind:3000
}
```

With Nginx (Nginx Proxy Manager does the same with *Websockets Support* ticked):

```nginx
server {
    listen 443 ssl;
    server_name notes.example.com;
    # ssl_certificate and ssl_certificate_key here
    client_max_body_size 500m;                 # the largest import (attached files: MAX_UPLOAD_MB)

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;   # /collab (live editing)
        proxy_set_header Connection "upgrade";
        proxy_buffering off;                      # /api/events
    }
}
```

Nginx's default `proxy_read_timeout` (60 s) is enough for the AI assistant: while its model thinks before writing,
the server sends a short mark every 10 seconds, so the answer is never silent for long.

**The visitor's address.** Sign-in attempts are limited per address (10 a minute) and per account (20 wrong
passwords in 15 minutes). Behind a proxy, the address comes from the `X-Forwarded-For` header, which Whispmind only
believes from a proxy on the same machine or private network. If your proxy has a public address (another
server, a CDN), give it in `TRUST_PROXY`; if Whispmind is reached directly, with no proxy, set `TRUST_PROXY=false`.
Have the proxy *replace* `X-Forwarded-For` (as above) rather than add to what the visitor sent.

**What is off by default**, and administrators can turn on:

| Setting | Where | Turn it on when |
|---|---|---|
| Webhooks to the local network | Administration › Security | Buttons must call a service at home or in the company (Home Assistant, n8n…). Anyone who can edit a page can then make the server call local addresses. |
| Previews of local network links | Administration › Plugins › Embeds | People paste links to local services and want their preview. |
| Image imports from addresses | Administration › Security | Agents or scripts attach many images that already have a public address to database rows, or set them as the rows' covers. Anyone who can edit a database can then make the server download public addresses; list the hosts images may come from to limit them. |

And what is on by default and may be turned off: **Let buttons and routines call webhooks** in Administration › Security
(off, a webhook step fails with an error and the server calls no address), **Let apps and agents identify themselves by
an address** in Administration › Security (off, apps register with the server instead), **Delete attached files nothing
uses any more** in Administration › Security (off, files that no page, version, template or trash shows stay on the disk
or in the bucket until someone deletes them; see [EDITOR.md](EDITOR.md#deleting-a-file)), and **Link existing accounts
by their e-mail address** in the SSO settings (see [SSO.md](SSO.md#linking-existing-accounts)).

**Who can do what.** Keep these in mind when you invite people:

- An **administrator** can read every backup, install plugins and change every setting: it is full control of the data.
- A **plugin** installed in `/data/plugins` runs with the server's rights (see [PLUGINS.md](PLUGINS.md#trust)).
- A **member** sees the pages of their spaces and those shared with them, and, in the people lists, only those they
  work with. They can create shared spaces, API tokens for their own spaces, and public links to pages they can edit.
- A **guest** only sees the pages shared with them (and their subpages), with no space of their own, no people directory
  beyond those pages and no API tokens; they can't share nor publish, forms included. A plugin's features are only open
  to them when its manifest says so (see [PLUGINS.md](PLUGINS.md)). Administrators can turn guests off in Administration
  › Guests: guests then can't sign in, get no messages, and nothing runs in their name until guests are allowed again.
- An **invitation** is worth what its sender may still do. One for an account works only while its sender is an
  administrator, one for a guest only while its sender manages the page. Disabling an account, here or through SCIM,
  also removes its open invitations, and so does making an administrator a member, for those to an account.
- A **public link** shows a page (and its subpages if chosen) read-only to anyone who has the address; a **public form**
  lets them add rows, with the rights of the member who published it. Both are revoked from where they were made, and
  can ask for a password or stop on a date.
- The step of a **button** runs with the rights of the person who clicks it, not of who wrote it: look at what a button
  does before clicking one in a page someone else edits.
- A **routine** runs with the rights of its owner, and only its owner turns it on. Someone else who may change it takes
  it over by saving it: it then runs with their rights.

Browsers get a Content-Security-Policy with the interface: only scripts served by Whispmind run, and Whispmind can't be
shown inside another site (public pages and forms can). Attached files that a browser could run (HTML, SVG) are
always downloaded, never displayed. A Permissions-Policy lets only the app itself ask for the microphone (for the
[voice chat](AI_ASSISTANT.md#talking-with-the-assistant)), and no public page or form.

To report a vulnerability, see [SECURITY.md](../SECURITY.md).

### What routines may do

[Routines](ROUTINES.md) run by themselves in their owner's name. Two switches decide what they can do beyond messages
and fixed steps. Both are off at first:

- **AI in routines** (**Administration › AI**), together with AI runs: a routine may then give a task to the AI, on its
  owner's requests of the day. What it reads for the task is sent to the AI service each time it runs. Web searches need
  the web allowed there too, and a search service (see
  [AI_ASSISTANT.md](AI_ASSISTANT.md#settings-and-limits-of-ai-runs)). A routine that reads chosen pages or databases, a
  view or everything, and whose result goes anywhere but to its owner, is checked by the AI before it writes. That takes
  two to four model calls instead of one: keep it in mind when you set the requests per day. A routine that reads only
  its own row or the web is not checked; its owner can have it ask first.
- **The weather** (**Administration › Security**): a routine may then depend on the forecast at a place. The server asks
  Open-Meteo for it; the place is known to the routine's owner and to those who may change it.

Turning a switch off skips the routines that need it, and their owners are told after three skipped runs in a row. The
routines stay as they are and go on once the switch is on again.

Administrators have no list of everyone's routines. Those of a database are listed above it for the people who can edit
it. People who can only read it get, through the API or MCP, their names, whether they are on and how their runs went,
not what they do. A routine without a database is its owner's alone: administrators can't see it, change it, turn it off
or run it in the app. The activity log says that one was made, changed or paused, without its name, and the list of AI
runs shows whose runs there were, without their text. Disabling an account stops that person's routines: their runs
fail, and each is [paused](ROUTINES.md#failures-and-pauses) after a few.

What one person's routines can use up is limited: 100 routines a person; 200 runs of a routine in 24 hours, and 60 in an
hour when changes in a database set it off; 30 notices a person gets in an hour. Runs are counted in windows that begin
with a first run, so that twice as many can run around the end of a window. AI runs have limits of their own: 20 a day
for a routine, about a minute apart, 10 a day for all routines of a person unless you change it, and each person's
requests of the day. The first sync of a large calendar can reach the limit of an hour; the changes beyond it are
skipped and not made up for later. Routines that use the AI, the weather or a webhook share one queue on the server, so
slow services that one person's routines call can delay other people's. The other limits are listed in
[ROUTINES.md](ROUTINES.md#limits).

## Activity log

**Administration › Activity log** lists who did what on the server, latest first:

- **Sign-ins**: successful ones (password, password and code, passkey, SSO), failed ones with the reason (wrong
  password, unknown address, disabled account, wrong code…) and sign-outs.
- **Accounts**: accounts created (first administrator, invitation, SSO, company directory), passwords changed or reset,
  e-mail addresses changed, two-step sign-in turned on or off, passkeys added or removed, API tokens created or
  revoked, accounts deleted.
- **People and roles**: invitations created or cancelled, roles changed, accounts disabled or enabled (also by SCIM),
  two-step sign-in reset by an administrator, groups made, renamed or deleted, people added to a group or taken out.
- **Sharing and public links**: pages shared or unshared (with whom or with which group, with which access),
  guests invited, public links and public form links created, changed (password, end date) or removed, members and
  groups added to a space, their role changed, or removed.
- **Deletions and spaces**: pages moved to the trash, restored or deleted for good, attachments deleted for good, spaces
  created, emptied or deleted.
- **Exports and backups**: pages and spaces exported, the full backup downloaded, a backup started by hand.
- **Settings**: changes in Security, E-mail, SSO, automatic backups and plugins (the names of the settings changed,
  never the passwords or keys), SCIM tokens made or removed.
- **Routines**: routines created, changed (the names of the settings changed, never their content), taken over, turned
  on, turned off or deleted, and those Whispmind paused, with the reason: after failures in a row, or because a
  column that sets the routine off was deleted or became another type. A change of what the AI may read
  is named as such, and so is a routine that comes to read everything its owner can. The line's target is the routine
  (its name), and the database it belongs to is in the line's details. A routine without a database is its owner's
  alone: the line calls it "Somebody's own routine" instead of its name. Single runs are not logged here, but in the
  history of each routine.
- **AI runs**: runs of the assistant started and ended, with the person they work for, whether they came from the chat
  or from a routine (then its name is the line's target, unless it has no database), how they ended, and their number of
  model calls; the time they worked is in the line's details, in the CSV. A run stopped by an administrator has a line
  of its own that names the administrator. A suggested change that its owner applied has a line that says what it did (a
  new page, rows added…), and so has a routine's result that waited and was applied, without what it says. What was
  asked, read, answered or written is never logged. *Texts no longer count as from outside* names who said of an import, or
  of a page with all below it, that the assistant may treat it as their own words, and of how many pages.

A line for something Whispmind did by itself, such as pausing a routine or deleting a file that nothing shows any more,
says **Automatically** in place of a person. Each line has the person (their name is kept after their account is
deleted), what the action was about (a page's title, a person, a space), a few facts (the role given, the settings
changed) and the visitor's address (see [The visitor's address](#securing-your-instance) behind a proxy). Page content
is never written in the log.

Filters narrow it by family of actions, person, words (a name, an address, a page title) and days; **Export as CSV**
downloads the lines the filters show (separated by semicolons when the browser is in French, so spreadsheets set to
French open it as columns). **Keep the log** chooses how long lines stay: 30 days, 3 or 6 months, 1 year (the
default), 2 years or forever; older lines are deleted every hour. The log is only added to: nobody, administrators
included, can change or delete a line from the interface.

The API offers the same for scripts run by an administrator: `GET /api/admin/audit` (parameters `category`,
`action`, `actorId`, `q`, `from`, `to`, `limit`, and `before` with the `next` value of the previous answer) and
`GET /api/admin/audit/export` for the CSV.

## Attached files in S3-compatible storage

By default attached files (images, PDFs, videos…) are kept in `/data/uploads`. A larger instance can keep them in a
bucket instead: AWS S3, MinIO, Garage, Backblaze B2, Cloudflare R2, Scaleway, OVHcloud, Wasabi… anything that speaks
the S3 protocol. Nothing changes for people: files are still uploaded to and read through Whispmind, which checks who
may see them. The settings are given in the environment only, never stored in the database.

| Variable | Description |
|---|---|
| `FILES_S3_BUCKET` | The bucket's name. Setting it turns the bucket on. Make the bucket first, private (no public access). |
| `FILES_S3_ACCESS_KEY_ID`, `FILES_S3_SECRET_ACCESS_KEY` | A key allowed to read, write, delete and list objects in this bucket only (`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` are read too). |
| `FILES_S3_ENDPOINT` | The service's address, for anything but AWS: `http://minio:9000`, `https://<account>.r2.cloudflarestorage.com`, `https://s3.eu-central-003.backblazeb2.com`… Default: `https://s3.<region>.amazonaws.com`. |
| `FILES_S3_REGION` | The region (default `us-east-1`; `auto` for Cloudflare R2). |
| `FILES_S3_PREFIX` | Put before every file's name, for instance `whispmind/`, so that several instances (or other things) can share a bucket. Files outside the prefix are never touched. |
| `FILES_S3_PATH_STYLE` | `true` for addresses like `http://host/bucket/file`, `false` for `http://bucket.host/file`. Default: `true` with `FILES_S3_ENDPOINT` (MinIO, Garage and most self-hosted servers want it), `false` for AWS. |
| `FILES_S3_REDIRECT` | `true` to send browsers straight to the bucket for downloads, with a link signed for 5 minutes, once Whispmind has checked access. It saves the server's bandwidth; the bucket must then be reachable by the browsers. PDFs shown in pages and in the PDF viewer still go through Whispmind: the browser reads them from a script, which can't read a file from another site that doesn't allow it (no CORS rule is needed on the bucket). Default: files go through Whispmind. |

For example, next to a MinIO container in `docker-compose.yml`:

```yaml
    environment:
      FILES_S3_BUCKET: whispmind-files
      FILES_S3_ENDPOINT: http://minio:9000
      FILES_S3_ACCESS_KEY_ID: whispmind
      FILES_S3_SECRET_ACCESS_KEY: ${MINIO_WHISPMIND_SECRET}
```

At start-up Whispmind checks that the bucket can be reached with these keys, and stops with the reason in its log if
not (`Attached files: Bucket "whispmind-files": AccessDenied…`). Once it runs, the log says
`Attached files are kept in s3://whispmind-files/…`.

What changes with a bucket:

- **Backups** (the download and the automatic ones) hold the database, profile pictures, icons and plugins, but not
  the attached files: an `ATTACHED-FILES.txt` note in the .zip says which bucket holds them, and Administration ›
  Backup says so too. Back up the bucket on its side (versioning, replication, or a copy with `rclone`). To restore,
  unzip the backup into `/data` and start Whispmind with the same `FILES_S3_*` settings.
- Text extraction and OCR for search read each new file from the bucket once (into a temporary file).
- Single files are sent in one request: up to 5 GB, far above `MAX_UPLOAD_MB`.

### Moving existing files

A command copies the files of `/data/uploads` to the bucket, or back. Files already in the destination with the same
size are skipped, so it can be stopped and run again. The `FILES_S3_*` settings must be set for it in both
directions (to know the bucket).

To move an instance to a bucket without a moment where files are missing:

1. Copy the existing files while Whispmind keeps running on the folder (the settings are given to the command only):
   ```sh
   docker compose exec -e FILES_S3_BUCKET=whispmind-files -e FILES_S3_ENDPOINT=http://minio:9000 \
     -e FILES_S3_ACCESS_KEY_ID=whispmind -e FILES_S3_SECRET_ACCESS_KEY=… whispmind node dist/files-move.js to-bucket
   ```
2. Add the `FILES_S3_*` settings to the container and restart it: files are now read from and written to the bucket.
3. Run the command once more, for the files added since step 1, removing each file from `/data/uploads` once its copy
   is checked:
   ```sh
   docker compose exec whispmind node dist/files-move.js to-bucket --remove-source
   ```

To bring files back to the data folder: run
`docker compose exec whispmind node dist/files-move.js to-folder` (with `--remove-source` to empty the bucket's
prefix), then remove the `FILES_S3_*` settings and restart. Files added between the two are in the bucket: run the
command once more before removing the settings, or do it with the container stopped
(`docker compose run --rm whispmind node dist/files-move.js to-folder`).

## Single sign-on (SSO)

People can sign in with their company account (Microsoft Entra ID, Google Workspace, Okta, Keycloak… any OpenID
Connect provider), set in **Administration > Single sign-on (SSO)**, and SCIM lets the provider disable those who
leave. The server must reach the provider over HTTPS. See [SSO.md](SSO.md) for the steps in Entra ID.

## How long a sign-in lasts

A sign-in with a password, a code or a passkey lasts 30 days. When the person opens the app and less than three weeks of
it are left, it lasts 30 days from then on again, up to one year after they signed in. So whoever opens Whispmind on a
phone at least every three weeks stays signed in there, and signs in once a year.

- Opening the app means that its page is loaded while somebody can see it. An app or a tab that stays in memory is seldom
  loaded anew, so coming back to it counts too, once a day at most: from another tab or app, or to a window that was
  minimised. What runs by itself doesn't count: live updates, a connection that comes back, notifications, API tokens. A
  window that never goes out of sight, such as one on a screen on the wall, therefore still ends its sign-in after 30
  days: reload it now and then.
- A sign-in through single sign-on lasts as long as **SSO session length** says, and is never prolonged. Where **Allow
  passwords too** is off, sign-ins that people other than administrators still have with a password or a passkey aren't
  prolonged either.

**Ending other sign-ins.** Signing out ends the sign-in of that browser or app only. **My account > Where you are signed
in** lists all your sign-ins: the kind of device, since when, and when it last opened the app. After a lost phone, choose
**Sign out** beside it, or **Sign out everywhere else**. Its open pages close at once, and it gets no more
[notifications](#notifications).

- The kind of device is what its browser said of itself when you signed in ("Chrome on Android", "Whispmind app on
  Android"). The app for computers names the browser it is built on instead: on Windows it shows as "Edge on Windows", on
  Linux as "Linux". An iPad gives itself out as a Mac, so where nothing tells the two apart, the list says "Mac / iPad". No
  address and no model is kept, and nobody but you sees the list, administrators included. A sign-in from before this list
  was there is an "Unknown device" until it opens the app again.
- In the app for computers, the space kept **On this computer** has one sign-in only, that of the app's window: each start
  ends the one before.
- When it last opened the app is noted once an hour at most, and counts as above: an app that stays in memory notes a
  return once a day at most, so the time shown can be a day old.
- Signing a device out doesn't erase it. Pages that it kept for use without a connection ([Offline](#offline)) stay there,
  and so does what the app for computers has synced. The Android app keeps the reminders of the next 14 days, to show them
  on time without a connection, and for 7 days what its widgets show. It drops both the first time it reaches the server
  and is told that it is signed out; a phone that has no connection, or is in another network than the one where a server
  without HTTPS was last opened, goes on showing them until then. For a lost phone, use the maker's way to lock or erase it
  too.
- Passkeys and API tokens aren't sign-ins, and stay: remove those you no longer trust in **My account**. A synced app for
  computers uses such a token.
- When somebody may know your password, change it: that also signs out every other device. For somebody else, an
  administrator disables the account in **Administration**, which ends all its sign-ins, and can enable it again
  afterwards.

**Notifications go with the sign-in.** A device that gets them with the app closed gets none any more once it signs out or
is signed out, once you choose a new password on another device or reset it by e-mail, and once the account is disabled.
When the same person signs in there again, they come back by themselves, unless they were turned off or the person had
signed out on the device itself. While an administrator has turned guests off, guests get none, and no e-mail either;
their sign-ins and notifications are there again once guests are allowed. What went off meanwhile isn't sent then:
mentions, replies and reminders stand in their lists. A sign-in that merely runs out keeps its
notifications: people signed in through single sign-on would lose them every day. The Android app is the exception: it
asks the server with its sign-in, so its notifications end with that one too, until the person signs in again. That it
asks in the background neither prolongs the sign-in nor counts as opening the app.

The server doesn't know the sign-in of devices that turned notifications on in version 6.3.0 or earlier, until they open the
app again, nor of those whose sign-in ran out. **My account** says how many there are. **Sign out everywhere else** and a new
password end these too, and so does signing out a device that hasn't opened the app since that update.

## Passkeys

Everyone can add passkeys in **My account > Passkeys** (fingerprint, face, the phone's screen lock, a password
manager or a security key) and then use **Sign in with a passkey** on the sign-in page, with no e-mail, password or
code to type. A passkey counts as both steps of two-factor authentication; the password keeps working beside it.

Browsers only hand out passkeys over **HTTPS** (or on `localhost`), and only to the address they were made on: the
host name of `APP_URL` (`whispmind.example.com` for `https://whispmind.example.com`). So set `APP_URL` to the exact
`https://…` address people type. Over plain HTTP the sign-in page shows no passkey button and My account says why;
opened at another address than `APP_URL`, My account says which one to use. Changing the host name later makes the
passkeys already added stop working (people add them again; their password still works). Where SSO is required for
everyone, a passkey signs in only those who may still use a password (administrators).

## Sending e-mail

Whispmind sends nothing by e-mail until an administrator sets it up in **Administration > E-mail**:

- **SMTP**: any mail server or service (your host's, Gmail with an app password, Brevo, Mailgun, Amazon SES…).
  Usually port 587 with STARTTLS, or 465 with SSL/TLS.
- **Resend**: an API key with the right to send, and the sender's domain verified in Resend.

"Send a test e-mail" checks the settings. The password or key is stored encrypted with `APP_SECRET`. Once set up,
reminders, mentions, replies and the notifications of routines and buttons are also e-mailed (each user can turn each
kind off in My account), invitations with an address are sent to it, and the sign-in page offers "Forgot your
password?".

## Installing the app on a phone or computer

Whispmind is a web app that can be installed (PWA): it then opens in its own window, with its icon on the home screen.
Browsers only offer this over **HTTPS** (or on `localhost`), so put Whispmind behind an HTTPS reverse proxy first
(Nginx Proxy Manager, Caddy, Traefik, or a Tailscale / Cloudflare tunnel) and set `APP_URL` to the `https://…` address.

- **Android (Chrome, Edge, Samsung Internet)**: open Whispmind, then menu › *Install app* (or *Add to home screen*).
- **iPhone / iPad (Safari)**: Share button › *Add to Home Screen*, with *Open as Web App* on
  ([step by step](DESKTOP.md#on-the-home-screen), and what an app of its own would bring there).
- **Computer (Chrome, Edge)**: the install icon at the right of the address bar.

On a phone the sidebar opens from the ☰ button, its shortcuts show as a grid of icons with their names (the button in
the *Shortcuts* heading switches them to rows; the heading itself folds them away, and both choices are kept on the
device), a toolbar above the keyboard gives the "/" menu, formatting, lists, indentation and moving blocks, and database
tables show as cards (tap one to edit the row). Above a database, *Filter* and *Sort* stay in sight, and its other
tools, routines among them, are behind *More*. A new version of Whispmind reaches installed apps the next time they
open.

### Offline

Pages and databases already opened on a device stay available without network, in the installed app or in the browser
(the service worker needs HTTPS here too, except on `localhost`):

- **Page content** is kept on the device and can be edited offline. When the connection comes back it is merged with
  the changes others made meanwhile, with no conflict (the editor is built on Yjs). What you wrote on a page that you
  left before that is sent when you open the page again, or sign out.
- **Database cells, page titles and icons** changed offline wait in a queue and are sent in order when the connection
  comes back. If someone changed the same cell meanwhile, the last change sent wins. They also wait when the sign-in has
  ended meanwhile, until the same person signs in again, and while a proxy in front of the server asks for a sign-in of
  its own.
- Creating or deleting pages and rows, and changing columns, views or sharing need the connection.
- A badge shows when the app is offline, how many changes are waiting, and the changes the server refused
  (for example a row deleted meanwhile).
- Signing out removes everything kept on the device for that account. Changes that still wait are sent first, and so is
  what you wrote on pages, also on those you have left since or have open in another tab. Without a connection you stay
  signed in, and all of it goes on waiting. When something can't be sent for another reason, such as text on a page that
  is read-only by now, Whispmind asks before it goes on, and names the pages. It asks as well when the browser doesn't
  say in time what it keeps of a page.
- When a sign-in has ended by itself and somebody else signs in in the same browser, what was kept there for the person
  before is removed too, whether it was sent or not.

### Notifications

Reminders set on dates in pages ("@remind tomorrow 9am"), and those a person adds (see
[EDITOR.md](EDITOR.md#reminders)), show as notifications. While Whispmind is open, the app shows them itself. To receive
them with the app closed, open **Notifications** in the sidebar on each device and choose *Get notifications on this
device*. This uses Web Push, which also needs **HTTPS**; on iPhone and iPad, Whispmind must first be added to the home
screen (iOS 16.4 or later). The server makes its push keys on first use and keeps them in `/data/vapid.json` (part of
the backup): if that file is lost, each device has to turn notifications on again. The server must be able to reach the
browsers' push services (Google, Mozilla, Apple) over HTTPS. A browser can refuse to register the device, for example in
a private window, where its settings block push messages, or where the network does: the page then says so.

The [Android app](DESKTOP.md#notifications-of-the-android-app) uses no push service and needs no HTTPS: it asks the server
itself, at most every 15 minutes in the background, and keeps the coming reminders on the device, so those are on time
without a connection. The server needs no setting for it. The device has to reach it: a server that answers only at home
tells the phone nothing new while it is elsewhere. If a proxy in front of the server asks for a sign-in of its own, that
sign-in must be valid in the app too; without it nothing new comes until the app is opened.

Reminders that come due while the server is stopped are sent when it starts again. Those more than a day late are not
sent one by one: each person gets one notification naming them (and one e-mail, if they receive reminders by e-mail),
and they stay in the list as due. A device that does not take a notification is tried again three times within ten
minutes; the e-mail is sent only once.

Notifications belong to the sign-in of the device and end with it: see [How long a sign-in
lasts](#how-long-a-sign-in-lasts).

Keep the host's clock right (NTP). If the clock is more than ten minutes behind the last reminder sent, reminders wait
until it is right, for half an hour at most, and the server logs a warning. This can happen on a small board without a
clock battery, which starts with an old time until it reaches a time server. If the clock is still behind after half an
hour, the server takes the stored time to be the wrong one (a reminder sent while the clock was ahead): it sets that
time back to the current time, logs a second warning and sends reminders again, so the next start does not wait.

Routines check dates and set times every minute against the same clock. When it is more than ten minutes behind the
newest run logged, they wait until it is right, and say so in the server log. After 30 minutes they go on, and the later
times logged are set to now.

Notifications from routines and buttons, and notices about your own routines, reach the same devices, except those a
routine or a button sends quietly. They are listed with mentions under **Notifications**. A newer notice about the same
row replaces the older one. Read notices go after 90 days, and at most 500 about pages and 500 about routines are kept
per person.

## Importing from files

Markdown, HTML, Word (.docx), text and CSV files, or a .zip holding them (a folder of notes, or an export from
another tool), can be imported as pages. Open the import from:

- *My account › Import*, choosing the space;
- the import button next to a space's name in the sidebar;
- a page's menu in the sidebar (**…** › *Import files*): what is imported goes under that page.

Drop the files or the .zip, or choose them, then *Import*. Tick *I wrote this myself* when all of it is yours: else the
AI assistant treats it as a text from outside, and its changes wait for you once it has read it (see
[AI_ASSISTANT.md](AI_ASSISTANT.md#texts-of-your-own-that-count-as-from-outside)). The import runs on the server with its
progress: you can leave the page, it carries on.

How files become pages:

- Each file is a page, each folder a page with its subpages. A `Page.md` beside a `Page/` folder, or
  `Folder/Folder.md`, is the page of that folder.
- A CSV becomes a database (comma, semicolon or tab separated); pages found beside it become the content of its
  rows.
- Images and attached files are copied into the pages that use them. Relative links and `[[wiki links]]` between the
  files become links between the pages.
- Markdown keeps its front matter (title, icon, tags), callouts (`> [!note]`), toggles, underlines, highlights
  (`==text==`) and the language of code blocks; `%%comments%%` are left out. A space or page exported from Whispmind as
  Markdown reads back as it was.
- HTML and Word keep headings, lists, tables, images, links, bold and italic; formatting the editor doesn't
  have is left out.
- HTML elements nested more than 100 levels deep are read without the elements around them. Rows shorter than others in
  their table are filled up with empty cells, at most 50,000 in a file: tables that would need more become paragraphs.

The report at the end counts the pages, databases, rows, files and links made, and lists what was **imported
differently** (embedded content kept as a link, forms or navigation menus left out, files too large…): open a line
to see the files concerned. **Undo the import** moves everything it made to the trash, from where it can still be
restored.

Limits: 500 MB for the files sent at once. Administrators change this in Administration › Security (*Largest import from
files, in MB*, up to 50,000), from the next import on and without a restart; while the field is empty, `IMPORT_MAX_MB`
counts. Once uncompressed, archives may hold up to four times as much, and 20,000 files, or more in proportion when more
than 500 MB are allowed. Paths leaving the archive are refused. Views, comments and history of other tools are not
imported.

For a large import, such as the export of a whole workspace:

- An export that comes as an archive of several archives can be sent as it is: its parts are unpacked together.
- The server needs free space of several times the size of the export while it runs. When its disk is full, the import
  stops and says so. What it had unpacked is deleted; pages that it had made stay until you undo the import.
- A file larger than an attached file may be (`MAX_UPLOAD_MB`, 50 MB by default), such as a video or an archive attached
  to a page, is left out, and the report names it. Raise that variable first if you want such files.
- Raise the limit of a reverse proxy, too (`client_max_body_size` in the Nginx example above). A tunnel or another service
  in front of the server may have a limit that can't be raised: then import from your own network, at the server's own
  address.

One page takes the first 5 MB of a Markdown, HTML or text file, and at most 100,000 blocks and pieces of text. HTML is
read up to about 128,000 elements, and Word documents up to about 160,000 elements and 10 MB of text with its markup; a
server that has more memory than 512 MB reads more of these two, in proportion. What is longer is cut there, and the
report lists it under *Pages too long, cut short*. Of a CSV, too, the first 5 MB are read, up to the last whole row in
them: a longer one is listed under *Tables too large, only their beginning imported*. It gives at most 5,000 rows and
5,000 columns.

## Importing from other tools through their API

*My account › Import* can also copy a whole workspace of another tool into a Whispmind space (the personal space or a
shared space you can edit), through that tool's API. The import runs on the server, so the server needs internet
access to the tool's API and to its file storage.

1. In the other tool, open its settings for connections or integrations and create an **internal** integration.
   In its capabilities, allow reading content and reading user information **with email addresses**.
2. On each top-level page to import, add the integration from the page's connections menu: its subpages and
   databases follow.
3. Copy the integration's secret, paste it on the import screen and start the import. It runs on the server:
   the screen can be closed meanwhile. *I wrote this myself* means the same as for an import from files, and is asked
   anew each time.

What is imported:

- the page tree, emoji icons and page content: text formatting, headings, lists, to-dos, quotes, callouts, code,
  tables, dividers, images and files (copied to Whispmind), bookmarks, mentions and links between pages;
- databases (inline or full page) with their columns, select and status options, number formats, rows and the content
  of rows, people (matched to Whispmind accounts by email), two-way relations, rollups and formulas, translated to
  Whispmind's formula language (lists, `let`, `map`, `filter`… and `current.prop()` included);
- image icons (uploaded, from the tool's gallery, custom emojis), copied as custom icons.

What is not, or differently:

- The API doesn't give the views: each database gets a table view.
- Formulas using `link()` or `email()`, which Whispmind's formulas don't have, keep their values in a text column.
- Comments and page history are left out. Toggles, columns, callouts and covers are kept.
- The API doesn't say whether a page was private or shared with a team: everything goes into the space chosen for
  the import. Pages that were private can then be moved to your personal space (drag them onto it in the sidebar, or
  *Move to…*); importing again keeps updating them there.

The report at the end lists these cases. **Importing again** uses the saved secret: pages and rows changed in the
other tool since the last import are updated (their content is replaced, edits made in Whispmind included), the others
are left as they are, and nothing is duplicated. An option imports the unchanged pages again too, so that pages
imported by an older version get what the import does better now. *Forget the secret* removes it from the server;
what was imported stays.

The API allows about three requests per second, so a large workspace takes a few minutes.
