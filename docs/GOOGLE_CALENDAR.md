# Google Calendar

The **Google Calendar** plugin ships with Whispmind. It syncs a database with a Google calendar, **both ways** or
only one:

- each row with a date in the chosen column becomes an event (its title is the row's title, its description a link
  back to the row);
- events created, moved, renamed or deleted in Google change the database: a new event adds a row, a deleted one
  sends its row to the trash (from where it can be restored).

Syncs run every minute, and on demand with **Sync now**. Only what changed is written on the other side. When a row
and its event both changed since the last sync, each keeps the other's changes; when both changed the same field
(the title, the dates, the location or the description), the latest change wins (Google's when both carry the same
time).

## Setting it up (administrator, once)

Google asks each app that reads calendars to have an OAuth client. It's free and takes a few minutes:

1. Open [Google Cloud Console](https://console.cloud.google.com/), create a project (e.g. "Whispmind"). A project
   and OAuth client made earlier under another name keep working; renaming them is optional.
2. **APIs & Services › Library**: enable the **Google Calendar API**.
3. **APIs & Services › OAuth consent screen** (or **Google Auth Platform**): type "External", an app name
   ("Whispmind"), your email. Under **Audience**, either add the Google accounts that will use it as **test users**,
   or **publish** the app (see below).
4. **APIs & Services › Credentials › Create credentials › OAuth client ID**, type **Web application**, with this
   **authorized redirect URI**:

   ```
   <APP_URL>/api/plugins/google_calendar/oauth/callback
   ```

   for example `https://notes.example.org/api/plugins/google_calendar/oauth/callback`. Google only accepts `https`
   addresses, or `http://localhost`. `APP_URL` must be the address people use to open Whispmind.
5. Copy the **client ID** and **client secret** into **Administration › Plugins › Google Calendar**, and turn the
   plugin on. (Or leave them empty: each person then uses their own client, see below.) Changing the client ID later
   deletes the saved secret, unless the new client's secret is pasted in the same save.

> **Test users or published app?** While the app is in "Testing", Google stops the connection of each account after
> 7 days, and it has to be connected again. Publishing it ("In production") removes that limit; Google then shows an
> "unverified app" warning when connecting (click **Advanced › Go to Whispmind**), which is fine for a family or a
> small team (up to 100 accounts).

### Without the administrator: your own OAuth client

When the administrator leaves the client ID and secret empty (but turns the plugin on), each person can use their
own OAuth client instead: follow the steps above in your own Google Cloud project, then paste the client ID and
secret in the block, which also shows the redirect URI to authorize. That client is yours only, stored encrypted
(with `APP_SECRET`); **Change** in the block forgets it. Once the administrator sets a client, everyone uses theirs.

## Syncing a database (everyone)

Everyone but guests: people invited from outside on a page can't use the plugin.

1. In any page, type `/google calendar` (`/google agenda` in French).
2. **Connect to Google**: Google asks which account to use and to allow Whispmind to see your calendars and manage
   their events. Each person connects their own account; the access is stored encrypted (with `APP_SECRET`).
3. Choose the **database**, its **date column**, and the **calendar**.
4. Choose the **direction**:
   - **Both ways** (the default);
   - **Google → Whispmind only**: events become rows, and nothing is ever written in the calendar. Calendars you can
     only read (public holidays, a colleague's calendar…) can be synced this way. A change made to such a row in
     Whispmind stays in Whispmind, and is replaced when the same field of its event changes in Google;
   - **Whispmind → Google only**: rows become events, and nothing is imported: the calendar is read once, at the
     first sync, only to find events that an earlier sync made for these rows. A change made to such an event in
     Google is not read: its title and dates are replaced the next time its row changes, its location and
     description the next time they change in the row.
5. Optionally choose a text column for the events' **location** and one for their **description**: they are synced
   like the title and the dates. In Google, the description ends with the link back to the row, which is not copied
   into the column. Formatting made in Google's editor (bold, lists) is read as plain text, and a link keeps its
   address in brackets after its text. The location and the description are only written in Google when they
   changed in Whispmind: a new title or date leaves them as Google holds them, formatting included. Google gets the
   first 8,000 characters of a description; a longer one stays whole in the row, and a description written in Google
   comes whole into the row (up to the 20,000 characters a text column holds).
6. **Sync**.

The block then shows the sync: what it links and which way, how many events, when it last ran, how many rows and
events that changed, and any error. The person who set it up can stop it; events already in Google stay there.
Disconnecting the Google account (link at the bottom of the setup, or **My account › Connected services**) revokes
Whispmind's access and stops that person's syncs.

The sync works with the rights of the person who set it up: they must be able to edit the database. A column and a
calendar can be synced together only once.

### When something goes wrong

- **One row or event can't be synced** (the database refuses a value, Google refuses a change to an event you don't
  own…): the others are synced all the same. The block says how many failed and why for the first one. Each is tried
  again after 2 minutes, then 4, 8… up to 6 hours, and at once when it changes (at most 20 events are read again in
  one sync, so that many failures don't use up Google's quota). **Sync now**, pressed by the person who set up the
  sync, tries them at once.
- **Access was removed in the Google account** (in Google's security settings, after a password change, or after 7
  days for an app "in testing"): the sync stays, says so, and asks nothing of Google meanwhile. The person who set it
  up gets a **Connect to Google again** button in the block; once connected, the sync goes on where it stopped.
- **Google is busy or limits the number of requests**: each request is tried again a few times, after a longer wait
  each time. If that isn't enough the sync stops, says so, and starts again on its own later: after 2 minutes, then
  4, 8… up to an hour, or as long as Google asks. **Sync now** tries at once when the person who set up the sync
  presses it; for the others who can see the database, it waits too (the button is hidden meanwhile).
- **The calendar or the database no longer exists**, or the person who set up the sync can no longer open it: the
  block says so. Stop the sync, or give the access back.
- The sync's and Google's errors are shown in the language of whoever reads them.

### Good to know

- **Use a calendar made for it** ("Whispmind tasks"…): the first sync imports every event of the calendar into the
  database. **Whispmind → Google only** imports nothing.
- Dates: a date without time is an all-day event, on the same days whatever the time zone; a date with a time is an
  event in the calendar's time zone, 1 hour long when the row has no end date. A date written through the API as an
  instant (`2026-11-05T08:30:00Z`) is told in the calendar's time zone too.
- A repeating event is one row, at its first date. Occurrences changed on their own in Google are not synced.
- The title, the dates and, when you chose columns for them, the location and the description are synced; other
  columns stay in Whispmind.
- An event deleted in Google sends its row to the trash, even if the row changed meanwhile. Restoring the row from
  the trash puts the event back. An event moved to another calendar in Google counts as deleted from the first one.
- A [routine](ROUTINES.md) can react to the calendar: it is a database, so choose that one under "When something changes
  in a database". A row added for a new event sets off a routine for added rows, a changed one a routine for changed
  rows, and a row the sync moves to the trash a routine for removed rows, which can tell the row's people about a
  cancelled appointment. A repeating event counts once, at its first date. The first sync adds all events as new rows
  and can reach the limit of 60 runs an hour; those beyond it are skipped and not made up for later, so turn such a
  routine on after the first sync. Routines see the sync's changes as a connected service's: limit a routine to changes
  by people (**More options › Changes made by**) when it should not react to the sync. A row you remove in Whispmind
  sets it off once: its event, deleted by the sync, comes back from Google cancelled and sets nothing off again.
- Removing a row's date deletes its event in Google, and the row stays. A row sent to the trash loses its event too;
  restored, it gets it back.
- An event is never made twice for the same row: when an answer from Google is lost, or after a sync was stopped and
  set up again, the event already there is found again.
- When Google no longer knows where the last sync stopped (after a long time without syncing), the whole calendar is
  read again: rows whose event was deleted meanwhile go to the trash, and nothing is duplicated.
