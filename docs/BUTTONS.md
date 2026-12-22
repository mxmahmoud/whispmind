# Buttons, automations and forms

A **button** runs a list of steps when it is clicked: add a row to a database, change the current row, create a page,
add text to a page, notify people, open a page or a link, call a webhook. It can first open a **form**, whose answers
the steps use. A form can also get a **public link**, to collect answers from people without an account.

- In a page: type `/button` (`/bouton`). Its settings open from the gear next to it.
- In a database: add a column of type **Button**, then **Set up the button** in the column's menu. Each row has its
  button, and its steps can change that row.

Steps run on the server, in order, with the rights of the person clicking: a step that writes where they can't write
fails, and the button stops there, saying which step failed.

## Steps

| Step | What it does |
| --- | --- |
| Add a row to a database | A value per column (empty leaves the column empty), page content in Markdown, and optionally opens the row. |
| Change this row | For a button column, or a button in a row's page: the columns to change. |
| Create a page | Inside this page or another one, from a page template or not, with a title and content; optionally opens it. |
| Add to a page | Adds text (Markdown) at the end of a page: this page (or row), or one you choose. It needs the right to edit that page. |
| Notify people | Tells people in their notifications, on their devices and by e-mail: the people of a person column of the row, people you choose, or (in an automation) you. A title and an optional text, both with variables. See [Notifying people](#notifying-people). |
| Open a page or a link | A page of Whispmind, or an address (`https://…`, or a variable such as `{{created.url}}`). |
| Call a webhook | Sends a POST request with JSON: the body you write, or by default the button, user, page, row, form answers and what the steps created. Home Assistant, n8n, Zapier… |
| Ask the AI | In automations only, as the first step: an AI run follows your instructions, and the steps after it use what it worked out. See [AI step](#ai-step). |

### Webhooks and the local network

A webhook only calls addresses on the internet. An address of the server's own network (`http://192.168.1.20:8123`,
`http://homeassistant.local`, `localhost`…) is refused, with a message saying so, unless an administrator ticks
**Administration › Security › Let button webhooks call the local network**. The button editor tells, under the
address, which applies on your server.

The reason: steps run on the server, so a webhook can reach what the server can reach. With the option on, anyone
who can edit a page can make the server send requests to devices of the local network. Turn it on for a family or
a team you trust; leave it off if people you don't fully trust have an account.

Redirections are followed (three at most) and checked the same way. The call must be answered within 10 seconds
with a 2xx status, or the step fails.

An administrator can also turn webhooks off altogether: **Administration › Security › Let buttons and automations
call webhooks** (on by default). Off, the server calls no address: a button, automation or public form that reaches
a webhook step stops there with an error saying webhooks are off (the steps before it have run), an automation's
run records that error, and the button editor says so under the address.

### Notifying people

A **Notify people** step tells up to three groups of people: the people of a person column of the current row, people
you choose, or, in an automation, you (the person it runs as). In an automation you can also choose to be told yourself
when the column is empty. The notice has a title (empty: the page's name) and an optional text, both with variables. A
row or page without a title is called "Untitled" in them, in the language of the person told. Both are plain text: what
an [AI step](#ai-step) wrote loses its Markdown signs, and a link shows its address behind its text. The notice appears
under **Notifications** and opens the page or row. It also goes to the devices where notifications are turned on, and by
e-mail unless the person turned off **Notifications from automations and buttons, and notices about your automations**
in My account.

- Only people who can see the page or row are told. The others are skipped without a message.
- Nobody is told about their own change or click. A row added by a public form, by a script or an agent with an API
  token, or by a connected service is no one's own change, so the automation's author is told.
- Each button or automation keeps one entry per page and person. The next notice replaces it and comes back unread.
  Notices about removed rows lead to the database and keep one entry per row.
- A person gets at most 30 such notices an hour, and one step tells at most 20 people. Those held back are noted in
  the automation's run, which still counts as a success.
- Public forms never run this step. Guests can't set it up, and a guest's click on such a button tells nobody.
- It can't be saved with an API token, in an automation or in a button column: a script or an agent never decides on
  its own whom the server notifies. A button written into a page's content with a token can hold the step. It runs
  only when someone signed in clicks it, as that person.
- An automation with a notify step is turned on only by a member signed in to the app. A guest is refused
  (`guest_forbidden`), and so is an API token or MCP client (`notify_token`); both can still pause it. Turning an
  automation on with a token also requires its steps to stay within the token's spaces, as when it is saved.
- A sync push from the desktop app never adds or changes a button column's notify steps on the server (see
  [Sync](DESKTOP.md#sync)).
- People who can't edit the database see that an automation has a notify step, but not whom it tells or what.

On a schedule there is no row, so a schedule can tell chosen people or its author, not the people of a column.

### Values

Each column takes a text, converted to its type: a number (`12,5`), `true`/`false` for a checkbox, a date
(`2026-11-15`, `{{today}}`, or in plain words: `tomorrow`, `next friday`, `in 3 days`), the name of an option for a
select (names separated by commas for a multi-select), `me`, a name or an email for a person, row ids for a relation.

### Variables

Texts may hold variables between double braces, inserted by clicking them under the settings:

| Variable | Value |
| --- | --- |
| `{{today}}`, `{{now}}` | The date (and time) of the person clicking; for an automation, in its [time zone](#time-zone). |
| `{{user}}`, `{{user.email}}`, `{{me}}` | Their name, email, and id (for person columns). |
| `{{page.title}}`, `{{page.url}}` | The page the button is in (for a button column: the row). |
| `{{row.title}}`, `{{row.<column>}}`, `{{row.id}}` | The current row's values, by column name. `{{row.<column id>}}` reads a value by the column's id, which keeps working after the column is renamed. |
| `{{weather.date}}`, `{{weather.summary}}`, `{{weather.max}}`, `{{weather.min}}`, `{{weather.place}}` | In an automation with a [weather condition](#only-if): the day of the first weather condition, its forecast (in the language of the person the automation runs as), the highest and lowest temperatures (rounded °C) and the place. The editor lists them once such a condition is added. |
| `{{form.<field>}}` | An answer to the form, by field name. |
| `{{created.title}}`, `{{created.url}}`, `{{created.id}}` | The last page or row a step created. |
| `{{calc.<viewId>.<propertyId>.<function>}}` | A calculation (sum, average, count_values…) over the rows of a database view, filtered as the view is, as the person running it can read them; `{{calc.<viewId>.count_all}}` counts rows. Empty when the view has no rows. A view that no longer exists fails the step. Not for public forms. |
| `{{ai.text}}`, `{{ai.field.<name>}}`, `{{ai.count}}`, `{{ai.sources}}` | After an [AI step](#ai-step): its text (for values, a list with one entry each, yes and no in the author's language; for rows, the titles added), a value by its name (a yes/no value is `true` or `false`), the number of rows it added (0 for a text or values), and the pages it used as a list of links. |

### Formulas

`{{= formula}}` is computed as a formula column of the row would be, with the same functions, columns, relations and
rollups (see the formula editor's help). For example, to repeat a task, an automation "when Status
becomes Done" with the steps:

- set **Due** to `{{= dateAdd(prop("Due"), 1, "weeks")}}`;
- set **Status** back to `To do`.

A formula that fails stops the steps with its message, listed in the automation's runs.

### Renaming a column

When a column is renamed, the steps of the database's automations and button columns follow the new name, as formula
columns do: `prop("Due")` in a `{{= ...}}` formula becomes `prop("New name")`, and `{{row.Due}}` becomes
`{{row.New name}}` (matched as it is read: case and spaces around it don't count). Who an automation runs as and when
it was last changed stay the same. A rename that arrives by sync, from the desktop app or from the server, is followed
the same way.

- When the new name can't be read in `{{row.…}}` (it holds a brace, starts or ends with a space, or is the name of
  another column or of `row.id`, `row.title` or `row.url`), the variable becomes `{{row.<column id>}}`, which keeps
  working after later renames.
- `{{row.<old name>}}` stays as it is when another column of the database has that name too. `{{row.id}}`,
  `{{row.title}}` and `{{row.url}}` always read the row itself and never change.
- A new name with a brace can't appear in `prop("…")`: those formula parts are left as they are and have to be edited.
- `{{row.<column id>}}` needs no change. Other mentions of a column's name in a step's text are not rewritten.

## Automations

A database's **automations** run the same steps by themselves: when a row is added, when a column changes, when a row is
removed, when a date arrives, or **on a schedule** (every N days, weeks on some days, months on a day, quarterly or
yearly, at a time in a time zone, from a day and until an optional last one). Steps on a schedule act on no row: they
add rows, create pages, add text to a chosen page, notify chosen people or the automation's author, call webhooks or
start with an [AI step](#ai-step), and may use formulas such as `{{= dateAdd(today(), 1, "weeks")}}`. A time missed
while the server was off still runs once, within a day.

### When a column changes

"When a column changes" runs at any change, or only when the column takes a value you choose. An option and a person are
kept by their id, so renaming them changes nothing. An automation saved by version 6.1.0 or earlier holds the option's
name until it is saved again. For a person column, choose the person: the automation runs when they come into the cell,
also next to people who are already there, and when they become the only one in it. Through the API, the person can also
be named by name, without regard to capitals.

### Before a date

A "date reached" trigger can go off ahead of the date: a number of minutes, hours, days or weeks before it, up to a
year. For a date without a time, choose the time of day (09:00 by default).

Days and weeks are counted on the calendar, in the automation's time zone, at the same time of day. One day before 31
October at 09:00 is 30 October at 09:00, even when summer time ends in between. Minutes and hours are counted on the
clock.

Each row and date sets an automation off once. Changing the offset makes it go off again for the new time. If the
server was off when a time came, the automation still goes off before the date itself; a date without an offset still
goes off within a day.

A new automation never goes off for times that had already passed when it was saved. After a change, an automation with
an offset doesn't go off for times more than ten minutes before the change either, so a new offset sends nothing for
windows that are already open. Without an offset, changing an automation makes no difference to which dates go off.

### Remind before a date

Open the menu of a date column and choose **Remind before…**. Choose who is told (you, or the people in a Person
column of the row, with the choice of telling you when that column is empty), how long before the date (on the day, 1
or 2 days, 1 week, or another time), the time of day, and optionally conditions under **Only if**. Saving creates a
normal automation named "Reminder: <column>" that runs as you. It appears under **Automations** like any other, where
you can change it further.

Opening **Remind before…** again shows your own reminder for that column, so you can change or remove it. Reminders
made by other people, and automations with other steps, stay in the Automations window; **Remind before…** then
starts a separate reminder of your own next to them, so several people can each have a reminder on the same column.
Guests can't set up reminders.

### When a row is removed

"When a row is removed" runs once for each row moved to the trash: rows removed from a view (one or many at once),
a row moved to the trash from its page, and a row a calendar sync removes because its event was deleted or cancelled.
Trashing a whole database, a page or a row template sets nothing off, and neither does a row that is already in the
trash.

The steps and conditions read the row as it was just before: `{{row.*}}` variables, row conditions and the people of its
person columns. A formula step (`{{= }}`) can't read it. The row is in the trash, so the automation can't change it:
"Change this row" and "Add to a page" without a chosen page are refused. Its notices lead to the database, one entry per
row. Restoring a row from the trash sets nothing off, and removing it again runs the automation again.

Rows are removed by people, by connected services (integrations) and by apps and agents using an API token. Forms and
schedules only add or change rows, so **Changes made by** offers just those three for this trigger. Removals made by an
automation never set off another automation.

### Who made the change

Triggers that watch rows (a row added, a column changed, a row removed) can be limited to changes made by:

- **people** in the app;
- **forms**: a database form or a button's public form;
- **integrations**: a plugin calling the API for someone;
- **agents**: API tokens and MCP clients;
- **schedules**: recurring row templates.

Without a limit, any change counts. Changes made by an automation's own steps never set automations off. A notify step
leaves out the person who made the change only when they made it themselves in the app.

### AI step

An automation can start with one AI step. It needs the AI assistant plugin and an administrator who allowed AI runs and
AI in automations (see [AI_ASSISTANT.md](AI_ASSISTANT.md#settings-and-limits-of-ai-runs)). Members set it up in the app:
guests can't, nor can API tokens and connected apps, which can't turn such an automation on either.

- **Instructions**: up to 5,000 characters. Only `{{today}}` and `{{now}}` can be used in them. To work on the row's
  values, let the step read the row: they are given to the AI as data, never as instructions.
- **What it reads**: the row that set the automation off (with its page's text), the address in one of the row's URL
  columns, the rows of a view (the first 200), the pages you can read, and the web, limited to up to 20 domains if you
  like: one per line, each a full domain or an address. An entry that isn't one is refused when you save.
- **Depth**: quick, or checked (a review and a correction).
- **Result**: a text, up to 10 named values (text, number, date, URL, yes/no), or up to 10 rows added to a database you
  can edit.

To set one up, open the database's automations, add a step and choose **Ask the AI**. It goes first and stays there, and
is offered only where AI in automations is allowed. The steps after it offer its variables, first in the list. A step
with a variable the AI step doesn't give (a value was renamed, or the result is of another kind now) can't be saved: the
message names the step and the variable. On a schedule there is no row to read. A text or named values are only kept if
a later step uses them; rows are added by the AI step itself.

**Addresses and public forms.** While a public form fills in the URL column, the step reads no address in it, whoever
added the row: a copy of an answer can't be told from a row someone typed. To have the addresses that members enter
read, keep them in a column the form doesn't ask for. Rows keep no trace of where their values came from, so an address
that a form collected can be read once the form is gone or no longer asks for the column, or once someone copied it to
another column or database.

Rows are fitted to the columns of the database. A choice that isn't one of the column's options stays empty, and you can
set columns yourself, which the AI then doesn't fill in. An item is left out when its link, or without one its title, is
in the database already, or when a unique column refuses it. The run's note says how many were left out.

The result is cleaned before the next steps use it: no images, and links only to addresses the run gathered or to your
pages. In an address you write, a value from the AI is only a part of the path or the query: it never chooses the
server.

The automation runs with the rights of the person who set it up and uses their requests of the day. An automation starts
one AI run at a time, about a minute apart: rows added together take turns. When the requests or the runs of the day are
used up, the service doesn't answer, or an administrator turned AI steps off, the run is skipped, which never pauses the
automation; the list of automations says beforehand when AI steps are off or have no service. A run is also skipped when
the step is to add rows from the web and no web page could be read: the AI isn't asked for any, nothing is added, the
steps after it don't run, and the log says why. What the search service says of a page that couldn't be read isn't
enough for rows; a text or values may still use it.

A change made by an API token can still set off an automation with an AI step that a member turned on: it runs as that
member, with their budget. People who can only read the database see that there is an AI step, but not its instructions.

**What others can see.** The step reads with its author's rights, so its result may rest on pages that other people can't
open. Everyone who can open the database sees what the next steps write there. If a value from the AI doesn't fit a
column, the run log names the column, not the value.

A text the AI wrote into a row is an ordinary value from then on: another automation that uses it as `{{row.…}}` treats
it like text that a person typed. Don't build the server part of a webhook's address from such a column.

### Only if

An automation can hold up to five conditions. All of them must hold for its steps to run.

- **Row conditions** filter the row as a view filter does. "Me" is the person the automation runs as, and "today" is
  today in the automation's time zone. They cannot use formula, rollup, relation or button columns, and they cannot be
  used on a schedule, which has no row.
- **Weather conditions** check the forecast at a place for today or one of the next four days: rain, snow, storm, wet,
  dry, or a high above or below a temperature, or a low below one (in °C). They need the weather turned on by an
  administrator (**Administration › Security**): **Add a weather condition** shows only while it is on. Weather
  conditions already saved stay visible and can be changed after the weather is turned off; the automation is then
  skipped with "weather unavailable". People who can only read the database see that an automation checks the weather,
  but not where.

When a row change does not meet the conditions, nothing is logged. A date, a schedule or "Run now" that does not meet
them logs a skipped run. If the forecast cannot be read, or the weather was turned off, the run is skipped with
"weather unavailable". A skipped run is not a failure.

### Time zone

An automation can have its own time zone. It sets the day of `{{today}}`, the time of `{{now}}`, relative dates in row
conditions ("today", "this week"), and the days of date triggers. Without one, a schedule uses the time zone of its
schedule, and other automations use the server's. Formulas (`{{= today()}}`) still use the server's time zone.

### The automation window

The window of an automation has three parts. **When** sets the trigger: for a date, how long before it and the time of
day for dates without a time; for triggers that watch rows, **Changes made by** people, forms, connected services, apps
and agents, or recurring templates (all of them by default; only the first three for a removed row). **Only if** holds
the conditions: a row condition is written like a view filter, and a weather condition finds its place by name through
the server. **Do** lists the steps. Choosing another trigger keeps the steps. One the new trigger can't have, such as a
change of the row on a schedule, stays in the list, and saving says what to change; an AI step on a schedule is saved
without the row it read. **Time zone** offers the server's time zone, the device's, or the one already saved; a new
automation starts in the time zone of the device that creates it.

An automation runs as the person who saved it last, and the list says who that is. Saving someone else's automation asks
first, as it then runs as you. **Run now** shows on a scheduled automation for the person it runs as and for
administrators. The list shows the last run of each automation, also while it is queued, running or waiting, how long it
took, and why a run was skipped. An automation that was paused after repeated errors is marked, with **Turn on again**.
With no automation yet, three examples help to start: a reminder a day before a date, a notice about new rows, and a
weekly reminder.

Closing the window with Escape, **Cancel** or a click beside it asks first when something was changed. The editor of a
button does the same.

### Runs

Each run shows in the automation's run log at once, as **queued**, then **running** while its steps run, and ends
**ok**, **failed** or **skipped** (with why). Runs take turns: changes people make and "Run now" go before dates and
schedules. Automations that call a webhook or check the weather run in a lane of their own, so that a slow address
doesn't hold up the others. It holds at most 20 waiting runs: a change or "Run now" beyond that is skipped as "busy",
and a date or schedule waits for a later check.

If the server stops, runs still queued run after it starts again. A run that was under way is logged as failed, with a
message in the language of the person the automation runs as, and is not run again, as part of its steps may have
happened: check what it did.

Automations with an AI step run in that lane too. While the AI works, the run is **waiting** and holds up no other
automation. If the automation is turned off, or its trigger, steps or author change meanwhile, the AI is stopped and the
run is logged as skipped. When that happens while the AI step still gathers what to read, nothing is sent to the AI
service.

After a restart, a waiting run goes on once its AI run is done. If the server stopped while the result was being handed
over, the run is logged as failed and isn't repeated by itself.

Whoever the automation runs as, or an administrator, can run a failed or skipped run again, on the same row, with **Run
again** under the last run in the list of automations (`POST /api/automations/:id/run` with `{ "runId": "…" }`; not with
an API token). When the last run asked the AI, **Show the AI run** opens its steps and its result there, for the person
it works for only.

### Failures and pauses

The first time an automation fails after a good run, the person it runs as is told in their notifications. After five
failed runs in a row, it is turned off, and they are told again, with the last error. Skipped runs don't count, nor runs
a restart cut off. Fix the problem, then turn it on again: counting starts from zero, as it does after each change to
the automation.

An automation that ran six times on the same row in the past hour skips its next runs on that row ("loop guard"), for
example when a sync keeps changing the rows the automation changes. It runs on the other rows as usual. This also holds
when many rows loop at the same time.

The run log keeps the latest 20 runs, the runs of the past hour that the loop guard counts, and the runs of dates for
400 days, so that a date doesn't go off twice. Runs older than 400 days are dropped.

If the server's clock is behind the runs already logged (after a wrong clock was corrected, or a backup restored from
another server), dates and schedules wait until it is right, for 30 minutes at most.

### In templates and copies

Copying a page (*Duplicate*, a template page of a space, a row template, a daily note's template) copies the automations
of the databases inside it that **you may change**: your own, and those their owner leaves to the editors of the database
if you are one. They come as they are, but for the pages and databases chosen for an AI step to read. The copies are always
**paused**, and they run as the person who made the copy once turned on.

All others stay behind whole, as the app shows you little more than their name: a copy would tell what they ask an AI, whom
they tell and which addresses they call. An automation that writes to a page outside the copy that you can't read stays
behind too. When you use a template page from the gallery, the app says how many did. So that others get the automations of
a page you made for them to copy, let the database's editors change these, and give those people the role "Editor" there.

Template files hold the automations that the person making the file may change, without webhooks, links to open, people
chosen by name and weather conditions (see [Template gallery](EDITOR.md#template-gallery)). This also goes for a page an
administrator shares with the whole server. A template file with an AI step is refused when the step names a view, a column or
a database outside the file.

Only a ready-made template used in the app keeps its automations on. An automation with an AI step is added paused even
then: it runs with the requests and the access of whoever turns it on, who should read its instructions first.

Copies, templates and database imports made by a guest or with an API token bring button columns without their notify
steps. Each automation a template or a copy brings is written in the activity log as "Automation created", marked
"from a template" or "in a copy", with the API token's name when one was used.

## Forms

Fields are text, long text, number, date, choice, checkbox or person, each possibly required. The form opens when the
button is clicked; its answers then fill the steps' `{{form.<field>}}`.

### Public link

In a page's button with a form, **Create a public link** gives an address (`/f/…`) anyone can open, without an account,
for instance to collect expenses or ideas from family members. Their answers run the button's **Add a row** and
**Call a webhook** steps with the rights of the person who made the link (the other steps don't run, and `{{user}}` and
`{{me}}` are empty). Answers are limited to 10 a minute from one address. Remove the link to close the form.

Under the address, **Ask for a password** and **Stops working** protect the form as they protect a page's public
link (see [EDITOR.md](EDITOR.md#public-links-password-and-end-date)): visitors type the password before they see the
fields, and after the end date the form says "This link has expired" and takes no more answers.

On a public form, the answers can go in a webhook's body or in its path (`https://example.com/hook/{{form.Name}}`),
but never choose the server called: a webhook whose host comes from an answer doesn't run. And when a webhook fails,
people without an account aren't told why.

Buttons show on public pages, without what they do, and do nothing there.
