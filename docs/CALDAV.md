# CalDAV calendar

The **CalDAV calendar** plugin ships with Whispmind. It syncs a database with a calendar of any server that speaks
CalDAV, the open standard for calendars (RFC 4791): Radicale, Nextcloud, Baïkal, SOGo, iCloud, Fastmail, Infomaniak,
mailbox.org, Synology Calendar… It works **both ways**:

- each row with a date in the chosen column becomes an event (its title is the row's title, its description a link
  back to the row);
- events created, moved, renamed or deleted in the calendar (on a phone, in Thunderbird, in the server's web
  interface…) change the database: a new event adds a row, a deleted one sends its row to the trash (from where it can
  be restored).

Syncs run every minute, and on demand with **Sync now**. When a row and its event both changed since the last sync,
the latest change wins.

A calendar that only gives an address to read (an **.ics link**) can be followed too, read only and with no CalDAV
account: see [Following a calendar by its address](#following-a-calendar-by-its-address-read-only).

## Setting it up (administrator)

Turn the plugin on in **Administration › Plugins › CalDAV calendar**. Then choose one of two ways:

- **One server for everyone**: type its address in **Server address**, for example `http://radicale:5232` or
  `https://cloud.example.org/remote.php/dav`. People then only type their user name and password. This address may be
  on the local network (it's yours).
- **Each person their own server** (leave **Server address** empty): people type the address of their server
  when they connect. To protect your network, Whispmind then refuses local addresses (`192.168.…`, `10.…`, a Docker
  name, `localhost`…), unless you turn on **Allow servers on the local network**. Only turn it on if you trust
  everyone who uses Whispmind: they could make the server read other machines of the network.

The setting **Allow servers on the local network** also decides whether people may type calendar addresses (.ics links)
on the local network (and plain `http://` ones). It applies to them even when **Server address** is filled in.

### Radicale on the same server

With Docker Compose, add Radicale next to Whispmind and give Whispmind its service name:

```yaml
services:
  whispmind:
    # … as in docker-compose.yml
  radicale:
    image: tomsquest/docker-radicale
    restart: unless-stopped
    volumes:
      - ./radicale/data:/data
      - ./radicale/config:/config:ro
    # ports: ["5232:5232"]  # only to reach it from phones and other apps too
```

Then **Server address**: `http://radicale:5232`. If Radicale runs outside Docker on the same machine, use the
machine's address on the network (`http://192.168.1.20:5232`), not `localhost`, which is the Whispmind container itself.

Radicale must check passwords (`[auth] type = htpasswd`); each person signs in with their Radicale user name.

## Syncing a database (everyone)

Everyone but guests: people invited from outside on a page can't use the plugin.

1. In any page, type `/caldav`.
2. Connect your account: the server's address (unless the administrator set one), your user name and your password.
   For services with two-factor sign-in, use an **app password** (see below). The password is stored encrypted (with
   `APP_SECRET`), and is only used by Whispmind's server.
3. Choose the **database**, its **date column**, the **calendar** and the **time zone** of the times (your browser's
   by default, or the calendar's when the server gives it), then **Sync**.

The block then shows the sync: what it links, how many events, when it last ran, how many rows and events that
changed, and any error. The person who set it up can stop it; events already in the calendar stay there.
Disconnecting the account (link at the bottom of the setup, or **My account › Connected services**) forgets the
password and stops that person's syncs.

The sync works with the rights of the person who set it up: they must be able to edit the database.

### When something goes wrong

- **One row or event can't be synced** (the database refuses a value, the server refuses to change an event the
  account may not change…): the others are synced all the same. The block says how many failed and why for the first
  one; they are tried again at each sync.
- **The server refuses the login** (the password changed, an app password was revoked): the sync stays and says so,
  and it no longer signs in every minute (some servers lock an account after too many failed sign-ins): it tries
  again after 15 minutes, then 1 hour, 6 hours, then once a day, and the block says when. The person who set it up
  gets a **Connect again** button in the block: once they typed the new password, the sync goes on where it stopped.
  When the server accepts the login again on its own (it was down for a moment), the next try goes through, and the
  account's other syncs go on at the next minute. **Sync now** tries at once when the person who set up the sync
  presses it; for the others who can see the database, it waits too (the button is hidden meanwhile).
- **The server can't be reached**, **the calendar or the database no longer exists**, or the person who set up the
  sync can no longer edit the database: the block says so, and the sync tries again at the next minute.
- The sync's errors are shown in the language of whoever reads them.

### Server addresses

The address of the server is enough: Whispmind finds your calendars from there (it asks the server, then tries
`/.well-known/caldav`). If it doesn't, give the address of your calendars as your server documents it.

| Server | Address | Password |
|---|---|---|
| Radicale | `http://radicale:5232` (or its address) | your Radicale password |
| Nextcloud | `https://cloud.example.org/remote.php/dav` | an app password (Settings › Security) |
| Baïkal | `https://dav.example.org/dav.php` | your password ("Basic" authentication, set in Baïkal's admin) |
| iCloud | `https://caldav.icloud.com` | an app-specific password (account.apple.com › Sign-In and Security) |
| Fastmail | `https://caldav.fastmail.com` | an app password with CalDAV access (Settings › Privacy & Security) |
| Infomaniak | `https://sync.infomaniak.com` | an app password |
| mailbox.org | `https://dav.mailbox.org` | your password |
| Synology | `https://nas.example.org:5001/caldav/` | your DSM password |

Google Calendar has its own plugin, see [GOOGLE_CALENDAR.md](GOOGLE_CALENDAR.md): Google's CalDAV access needs OAuth.

### Good to know

- **Use a calendar made for it** ("Whispmind tasks"…): the first sync imports every event of the calendar into the
  database.
- Dates: a date without time is an all-day event; a date with a time is an event 1 hour long when the row has no end
  date. Times are written in UTC, so every app shows them at the right time whatever its time zone; they are read in
  the sync's time zone. A date written through the API as an instant (`2026-11-05T08:30:00Z`) is told in the sync's
  time zone too.
- Changing an event in Whispmind only changes its title and dates: its place, alarms, guests and notes made in another
  app stay.
- A repeating event is one row, at its first date. Occurrences changed on their own in the calendar are not synced.
- Only the title and the dates are synced; other columns stay in Whispmind.
- Calendars that only hold tasks (VTODO) aren't offered.
- A [routine](ROUTINES.md) can react to the calendar, whether it is synced or followed by its address: the calendar is a
  database, so choose that one under "When something changes in a database", or remind yourself with "Before or on a
  date". A new event sets off a routine for added rows, a changed one a routine for changed rows, a removed or cancelled
  one a routine for removed rows. A repeating event counts once, at its first date. The first sync adds all events as
  new rows and can reach the limit of 60 runs an hour; those beyond it are skipped and not made up for later. Turn such
  a routine on after the first sync. One that shouldn't react to the calendar can count only changes made by people
  (**More options › Changes made by**).
- The server must accept a user name and password ("Basic" authentication), which all the servers above do.

## Following a calendar by its address (read only)

Some calendars (a Google calendar, a shared Nextcloud calendar, a school or club calendar…) give a secret **.ics link**
for sharing but no CalDAV login. In the CalDAV block, choose **Calendar address (read only)**, paste the link (a
`webcal://` link works too), choose a database and its date column, and pick the time zone of the times.

- **Read only.** Nothing is written back to the calendar. The address is read again every 15 minutes, and on demand
  with **Sync now** (by whoever set it up).
- Each event becomes a row (title and date). A changed event changes its row. An event removed from the calendar, or
  cancelled, sends its row to the trash (from where it can be restored).
- The address is checked when you press **Follow**, and a bad one is refused at once. The rows of a big calendar are
  then made in the background: the block shows **Reading the calendar…** until it is done.
- A row you edit in Whispmind keeps your edit until its event changes in the calendar. A row you delete is not brought
  back while its event stays in the calendar.
- Repeating events appear once, at their first date, as with a CalDAV account.
- Files up to 2 MB are read. A bigger file, or an address that does not give a calendar, is refused with a message.
- **The address is a secret**: anyone who has it can read the calendar. Whispmind keeps it encrypted, never shows it
  again (only the host is shown) and never writes it into error messages. To stop sharing it, stop the sync here and
  make a new address in your calendar service.
- Each person can follow up to 20 addresses. **My account › Connected services** lists your CalDAV account (if any)
  and the hosts of the addresses you follow. Disconnecting there forgets both and stops all their syncs; to keep the
  addresses and only drop the account, use **Disconnect** in the CalDAV block.
- Addresses on the server's local network (`192.168.…`, a Docker name…) and plain `http://` addresses are refused,
  unless the administrator turned on **Allow servers on the local network**. This applies to typed calendar addresses
  even when a CalDAV server address is fixed above.

This also works on a host reachable only inside a local network: the server only needs to reach the calendar's own
address on the internet.
