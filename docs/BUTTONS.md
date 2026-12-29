# Buttons, steps and forms

A **button** runs a list of steps when it is clicked: add a row to a database, change the current row, create a page,
add text to a page, notify people, open a page or a link, call a webhook. It can first open a **form**, whose answers
the steps use. A form can also get a **public link**, to collect answers from people without an account.

A [**routine**](ROUTINES.md) runs the same steps by itself: at set times, before a date, or when something changes in a
database. [ROUTINES.md](ROUTINES.md) is the guide to routines; this page holds what they share with buttons, the steps
and their variables, and the [conditions and the AI step](#routines) that only routines have.

- In a page: type `/button` (`/bouton`). Its settings open from the gear next to it.
- In a database: add a column of type **Button**, then **Set up the button** in the column's menu. Each row has its
  button, and its steps can change that row.

Steps run on the server, in order, with the rights of the person clicking: a step that writes where they can't write
fails, and the button stops there, saying which step failed.

## Where a button stands

A button in a page has a **Position** in its settings:

| Position | |
| --- | --- |
| Own line | Nothing stands beside it, unless the next button is set to. This is how a new button stands. |
| Beside the button before it | On the same line, as long as there is room. The first button of a line keeps **Own line**. |
| Tile, three to a line | A third of the width each, also on a phone, for a page of quick buttons. A long name takes two lines. |

Only buttons that follow each other directly share a line: a text or another block between them ends it, and so does the
next button on a line of its own. Buttons that stand side by side are moved as other blocks are, by their handle (⋮⋮),
which is above a button that has another one on its left. A block dropped on the left half of such a button goes before
it, on the right half after it.

A public page shows them in the same places. The buttons of a column have no position: each stands in its cell.

## Steps

| Step | What it does |
| --- | --- |
| Add a row to a database | A value per column (empty leaves the column empty), page content in Markdown, and optionally opens the row. |
| Change this row | For a button column, or a button in a row's page: the columns to change. |
| Create a page | Inside this page or another one, from a page template or not, with a title and content; optionally opens it. In a routine, see also [Templates that others may edit](ROUTINES.md#templates-that-others-may-edit). |
| Add to a page | Adds text ([Markdown](API.md#page-content), with highlighted blocks and toggles) at the end of a page: this page (or row), or one you choose. It needs the right to edit that page. |
| Notify people | Tells people in their notifications, on their devices and by e-mail: the people of a person column of the row, people you choose, or (in a routine) you. A title and an optional text, both with variables. See [Notifying people](#notifying-people). |
| Open a page or a link | A page of Whispmind, or an address (`https://…`, or a variable such as `{{created.url}}`). For buttons only: nobody is at the screen when a routine runs. |
| Call a webhook | Sends a POST request with JSON: the body you write, or by default the button, user, page, row, form answers and what the steps created. Home Assistant, n8n, Zapier… |
| Ask the AI | In routines only, as the first step: an AI run follows your instructions, and the steps after it use what it worked out. See [AI step](#ai-step). |

A button is saved once all its steps are finished: while one lacks something, such as the database for a new row or
somebody to notify, the editor stays open and names the step.

### Webhooks and the local network

A webhook only calls addresses on the internet. An address of the server's own network (`http://192.168.1.20:8123`,
`http://homeassistant.local`, `localhost`…) is refused, with a message saying so, unless an administrator ticks
**Administration › Security › Let button webhooks call the local network**. The button editor tells, under the
address, which applies on your server.

The reason: steps run on the server, so a webhook can reach what the server can reach. With the option on, anyone
who can edit a page can make the server send requests to devices of the local network. Turn it on for a family or
a team you trust; leave it off if people you don't fully trust have an account.

Redirections are followed (three at most) and checked the same way. The call must be answered within 10 seconds
with a 2xx status, or the step fails. A routine calls once more after two seconds where the first call can't have done
anything: no connection was made, or the server answered that it is too busy (429 or 503). A button and a form say at
once that it failed.

<a id="values-in-an-address"></a>

**Values in an address.** Some values are chosen by others than you and your team. These are always one part of the address
you wrote: an answer to a public form, a cell that a public form fills in, any cell of a database that a calendar or
another plugin fills, and a value from the AI. This holds also when it comes by way of a formula or of the title of a row
just added, or of a cell that a step before in the same run has filled with it, and for the title of such a row that
somebody chooses in the button's form.

- It is escaped: "door bell" arrives as `door%20bell`, and "a/b" as `a%2Fb`, not as two parts of the path.
- It can't be just `.` or `..`, and it never chooses the server: the step fails then, and says so.
- When somebody without an account set the step off, or wrote a value in the address, a redirection is followed on the
  same server only.

A cell counts while a public form asks for its column, whoever wrote in it: a copy of an answer can't be told from a
value somebody typed. All other values go into the address as they are, those of an imported file too, so a row of your own
can hold a whole address.

Whoever sends you an invitation chooses the words of its event. So once a plugin has added or changed a row of a database,
such as a [Google calendar](GOOGLE_CALENDAR.md) or a [CalDAV or .ics calendar](CALDAV.md), all columns of that database
count, for every row, also after the calendar is no longer synced. A webhook that takes its whole address from a column
there fails and says why: write the server in the webhook's step, or keep the addresses in a database of your own. The
[map](MAP.md) and [test management](QA.md) don't count: they write in a row only when somebody presses a button there.

The server doesn't keep where a stored value came from. A value from the AI, or a copy of an answer in another column,
that an **earlier** run stored in a cell or that a duplicated column brought along goes into the address like your own,
and so do the cells of a duplicate of a database that a plugin fills. Call the webhook in the routine that stores the
value, and write the address in the webhook's step rather than in a column that others or the AI fill.

An administrator can also turn webhooks off altogether: **Administration › Security › Let buttons and routines
call webhooks** (on by default). Off, the server calls no address: a button, routine or public form that reaches
a webhook step stops there with an error saying webhooks are off (the steps before it have run), a routine's
run records that error, and the editor of the steps says so under the address.

### Notifying people

A **Notify people** step tells up to three groups of people: the people of a person column of the current row, people
you choose, or, in a routine, you (the person it runs as). In a routine you can also choose to be told yourself when the
column is empty. The notice has a title (empty: the page's name) and an optional text, both with variables. A row or
page without a title is called "Untitled" in them, in the language of the person told. Both are plain text: what an [AI
step](#ai-step) wrote loses its Markdown signs, and a link shows its address behind its text. The notice appears under
**Notifications** and opens the page or row. It also goes to the devices where notifications are turned on, and by
e-mail unless the person turned off **Notifications from routines and buttons, and notices about your routines** in My
account. With **Quietly**, it appears under **Notifications** only: nothing on devices, no e-mail.

- Only people who can see the page or row are told. The others are skipped without a message; a routine's history says
  how many.
- Nobody is told about their own change or click. The one exception: a routine's notice with what the AI wrote reaches
  its owner after their own change too (see [Who is told](ROUTINES.md#who-is-told)). A row added by a public form, by a
  script or an agent with an API token, or by a connected service is no one's own change, so the routine's owner is
  told.
- Each button or routine keeps one entry per page and person. The next notice replaces it and comes back unread. In a
  routine, **Collect the day's news in one notice** has it keep what an unread one of the same day said (see [Who is
  told](ROUTINES.md#who-is-told)). Notices about removed rows lead to the database and keep one entry per row.
- A person gets at most 30 such notices an hour, and one step tells at most 20 people. Those held back are noted in the
  routine's run, which still counts as a success.
- Public forms never run this step. Guests can't set it up, and a guest's click on such a button tells nobody.
- It can't be saved with an API token, in a routine or in a button column: a script or an agent never decides on its own
  whom the server notifies. Of a button column that has the step, a token can still change the label, color and form
  while it leaves all steps as they are. A button written into a page's content with a token can hold the step. It runs
  only when someone signed in clicks it, as that person.
- For what else a button written with an API token may hold, see [API.md](API.md#buttons-written-with-a-token).
- A routine with a notify step is turned on only by its owner, a member signed in to the app. A guest is refused
  (`guest_forbidden`), and so is an API token or MCP client (`notify_token`); both can still pause it.
- A sync push from the desktop app never adds or changes a button column's notify steps on the server (see
  [Sync](DESKTOP.md#sync)).
- People who may not change a routine see that it has a notify step, but not whom it tells or what.

In a routine at set times or only by hand there is no row, so it can tell you and people you choose, not the people of a
column. The notice then leads to the page, row or database that the steps wrote to last, else to the routine's database,
and only those who can open that are told. A routine without a database that wrote nothing tells the people you chose
without a link, as a message "From" you.

What an AI step wrote goes to the routine's owner only. A step that names it (`{{ai.text}}` and the like) and tells
others can't be saved; use `{{result}}`, which says what was written and where. One saved before this rule tells the
owner in place of the others. Where the AI wrote the title of a new row or page, `{{created.title}}` says to everyone
but the owner what was written and where, not that title.

### Values

Each column takes a text, converted to its type: a number (`12,5`), `true`/`false` for a checkbox, a date
(`2026-11-15`, `{{today}}`, or in plain words: `tomorrow`, `next friday`, `in 3 days`), the name of a choice for a
select (names separated by commas for a multi-select), `me`, a name or an email for a person, row ids for a relation.

A name or an email only finds people whom the person clicking knows in Whispmind, as when they choose somebody in a cell:
the people of their spaces and groups and of the pages they share. Members can also give the exact email of anyone else
with an account; guests can't. Administrators find everyone. For a routine, it is the person it runs as. Anybody else
stops the step with "No user named …", whether they have an account or not. So a name that you write in a step yourself
stops a guest who presses the button and doesn't know that person. People who come from the row (`{{row.Assignee}}`, or a
formula that reads the column, such as `{{= prop("Assignee")}}`) or from a person question of the form are always found.
A formula that takes people from another row gives only their names, which are looked up like typed ones. A cell takes up
to 100 people.

### Variables

The texts of steps can take values from elsewhere: a column of the row, today's date, an answer to the form, what an AI
step wrote. In the editor each value stands in the text by its name, such as **Due** or **Name of the entry**.

- **Insert a value**, the button at the field you are in, or `@` at the start of a text or after a space, opens the list
  of the values that this field can take, in groups, some with an example of what is written. Type to search it, choose
  with the arrow keys and Enter, or press an entry. The last entry, **Calculation…**, puts together a day so many days,
  weeks or months before or after another one (see [Formulas](#formulas)).
- Press a value to see what it is, to replace it or to remove it. With the keyboard, select it (Shift and an arrow key)
  and press Enter. The arrow keys go past a value, and Backspace deletes it, as they do with a letter.
- A value with a warning sign stays empty: its column or its form field was deleted, there is no row, no step makes or
  gives it, or this field doesn't take it. Press it to read why. The cell of a formula or rollup column is empty here
  too; **Use its result** puts the result there instead.
- **Show as text** shows the text as it is stored, with the values between double braces, in all these fields on this
  device; **Show names** goes back. Whoever knows the braces can also type or paste them among the names: a value
  appears as soon as they are closed. Copied text has them too.

The table lists the braces. White space around the name inside them doesn't count, be it spaces, tabs or line breaks:
`{{ calc.… }}` is read as `{{calc.…}}`, also for the rule about
[values from other databases](#values-from-other-databases).

| Variable | Value |
| --- | --- |
| `{{today}}`, `{{now}}` | The date (and time) of the person clicking; for a routine, in its [time zone](#time-zone). |
| `{{user}}`, `{{user.email}}`, `{{me}}` | Their name, email, and id (for person columns); in a routine, those of its owner. |
| `{{page.title}}`, `{{page.url}}` | The page the button is in (for a button column: the row). |
| `{{row.title}}`, `{{row.<column>}}`, `{{row.id}}` | The current row's values as they are stored, by column name: a relation gives the ids of its rows, and a formula or rollup column is empty. For those, the list of values offers `{{= prop("<column>")}}`, which works them out. `{{row.<column id>}}` reads a value by the column's id, which keeps working after the column is renamed. |
| `{{weather.date}}`, `{{weather.summary}}`, `{{weather.max}}`, `{{weather.min}}`, `{{weather.place}}` | In a routine with a [weather condition](#only-if): the day of the first weather condition, its forecast (in the language of the person the routine runs as), the highest and lowest temperatures (rounded °C) and the place. The list has them once such a condition is added. |
| `{{form.<field>}}` | An answer to the form, by field name. |
| `{{created.title}}`, `{{created.url}}`, `{{created.id}}` | The last page or row a step created. |
| `{{calc.<viewId>.<propertyId>.<function>}}` | A calculation (sum, average, count_values…) over the rows of a database view, filtered as the view is, as the person running it can read them, within the limit for [values from other databases](#values-from-other-databases); `{{calc.<viewId>.count_all}}` counts rows. Empty when the view has no rows. A view that no longer exists fails the step. Not for public forms, nor for a routine without a database, where it is empty. |
| `{{ai.text}}`, `{{ai.field.<name>}}`, `{{ai.count}}`, `{{ai.sources}}` | After an [AI step](#ai-step): its text (for values, a list with one entry each, yes and no in the owner's language; for rows, the titles added), a value by its name (a yes/no value is `true` or `false`), the number of rows it added (0 for a text or values), and the pages it used as a list of links. |
| `{{result}}` | In a routine's notify step: what the steps before it wrote and where, for example "3 new rows in Ideas" or "Text added to Weekly summary", in the owner's language. Empty when nothing was written. Whoever can't open the place is told the number only. |

### Formulas

`{{= formula}}` is computed as a formula column of the row would be, with the same functions, columns, relations and
rollups (see the formula editor's help), within the limit [below](#values-from-other-databases). For example, to repeat
a task, a routine that runs when Status becomes Done, with the steps:

- set **Due** to `{{= dateAdd(prop("Due"), 1, "weeks")}}`;
- set **Status** back to `To do`.

**Calculation…** in the list of values writes such a formula for you: choose today or a date column, **plus** or
**minus**, a number, and days, weeks or months. It shows a day that this gives, for example. In the text the calculation
stands as **Due + 1 week**; press it to change it. **Write a formula** takes any other formula, with the columns and the
functions to choose from, and says what is wrong with it. After a removed row there are no calculations.

A formula that fails stops the steps with its message, shown to the owner in the routine's history. The result of a
formula is put into the text as it is: a variable written in a cell that the formula reads is not filled in.

### Values from other databases

A formula and a `{{calc…}}` are worked out with the rights of the person the steps run as: whoever presses the button,
or a routine's owner. What they give is often written where others read it. So they take values from another database
(by a relation, a rollup, a formula, or a view named in a calculation) only when that person can open it and the others
who learn the value can open it too:

- everyone who can open the place the steps belong to: the database of a routine or of a button column, or the page a
  button is in (for a button in a synced block, the page the block was made on, however many other pages show it);
- everyone who can open what the step writes to: the row it changes, the database it adds rows to (also with an [AI
  step](#ai-step)), the page it adds text to, or the page it creates a page in, and, for a notice to anyone but the
  person the steps run as, the page or row the notice is about;
- everyone who can open the row the steps run on, which may be shared or published by itself, for each of those steps
  that write or notify others. A webhook and an opened address go by the place alone, and so does a notice to the person
  the steps run as alone.

How this is counted:

- Everyone means every account with a role there: the members of its space, and the people and groups it or a page above
  it is shared with, guests and disabled accounts included. This holds link by link: if Tickets leads to Customers and
  Customers to Regions, everyone who can open Customers must be able to open Regions.
- If a database can be reached from the place in several ways, all of them have to hold, also one that the value doesn't
  use. So sharing a third database with somebody can stop a step.
- With a public link on any of these pages, the step takes from no other database. A link on the page itself counts. A
  link on a page above counts only where it leads to the page: when it includes subpages, or when the published page shows
  it, as a database in its text and that database's rows. A link with a password counts, and so does one with an end date
  until then; once it has ended, it no longer counts.
- The place's own values may be written anywhere: its row's cells, relations between its rows and calculations over its
  views, as long as they don't lead on into another database. A value may also be written into the database it was taken
  from.
- Relations between rows of one database work, except for a button in a row's page that somebody can open who can't open
  the database: there the row's own values work, those of other rows don't.
- It goes by how the columns are set up, not by what their cells hold.

Each step is judged by itself. When a value needs more, the step fails before it writes anything; the steps before it
have been done, and those after it don't run. A title that a step worked out is judged again where a later step uses it
with `{{created.title}}` or `{{ai.text}}`. Only the person the steps run as is told why: the button says so, or the
routine's history and its notice of the failure. Share the other database with those the message names (or turn the
public link off), or, in a routine, let the steps only notify you. A trial fails where the run would.

Steps that only notify the person they run as, also after a first AI step that gives a text, are worked out with all
that this person can read. In such a routine, a value that not everyone who can open the database may open never makes
the run fail: if it can't be worked out, the notice says why in its place.

The rule decides what a step takes, not who set it up. Steps and formulas that somebody set up keep running after that
person has lost access, also in a copy, with the rights of whoever presses the button or owns the routine, and a webhook
or an opened address sends values to wherever they were set up to go. Look through the steps after removing somebody or
duplicating. What else stays open is listed under the [limits of routines](ROUTINES.md#limits).

### Renaming a column

When a column is renamed, the steps of the database's routines and button columns follow the new name, as formula
columns do: `prop("Due")` in a `{{= ...}}` formula becomes `prop("New name")`, and `{{row.Due}}` becomes
`{{row.New name}}` (matched as it is read: case and spaces around it don't count). Who a routine runs as and when
it was last changed stay the same. A rename that arrives by sync, from the desktop app or from the server, is followed
the same way.

- When the new name can't be read in `{{row.…}}` (it holds a brace, starts or ends with a space, or is the name of
  another column or of `row.id`, `row.title` or `row.url`), the variable becomes `{{row.<column id>}}`, which keeps
  working after later renames.
- `{{row.<old name>}}` stays as it is when another column of the database has that name too. `{{row.id}}`,
  `{{row.title}}` and `{{row.url}}` always read the row itself and never change.
- A new name with a brace can't appear in `prop("…")`: those formula parts are left as they are and have to be edited.
- `{{row.<column id>}}` needs no change. Other mentions of a column's name in a step's text are not rewritten.

A button in the text of a row's page, or of a row template, is not rewritten: that would change the page of every row.
It goes on working by the old name, in `{{row.…}}` and in formulas, because the database keeps the last 10 names of each
column. The editor shows the column's name of now. A name that another column has by then is that column's. A duplicate
of the database keeps the old names too; a template saved as a file doesn't. Names from before this was kept (a column
renamed in Whispmind 6.3.0 or earlier) are not known: those values show a warning sign in the editor.

The old names are told only to those who may edit the database. For anybody else who edits such a button, a value with an
old name shows a warning sign that says that the column may have been renamed; the button finds it all the same. Whoever
copies a template or a page with a database that they may only read gets the old names that its pages use, and no others.

The [desktop app](DESKTOP.md) knows only the names that it saw change: old names are not synced. On a computer that was
set up after a column was renamed, or that was offline over two renames, a button that still uses a name it never saw
leaves the place empty and says that the value isn't there any more, though it works on the server. Choose the column
again in the button's settings: that works everywhere.

When a column was deleted, or a field taken out of the form, its place in the text stays empty and the steps run all the
same. The button then says which value is missing, and a routine notes it in its history. Somebody without an account
isn't told. When a field of a button's form gets another name in the editor, the button's steps follow it, once no other
field has that name.

## A button that a newer version set up

A tab that has been open for long, or a desktop app that wasn't updated, can be older than the app that somebody else sets
buttons up with. It then says so, rather than saving over what it doesn't know:

- When it can't read a button's settings, such as a kind of step or of question that is new, the button keeps its name,
  can't be pressed and says **Reload, or update the app**. An app up to 6.4.1 does so with a question for [photos and
  files](#photos-and-files).
- When it can read them, but would drop a part of them on saving, the button works as usual.

In both cases its settings open only after a question. **Edit anyway** goes on with what can be read; the rest is lost for
everyone once you save. That is also the way to repair an old button whose settings were never finished. When somebody
sets the button up that way while its settings are already open in the older app, the question comes when you save. The
menu of a button column does the same.

<a id="automations"></a>

## Routines

A routine runs these steps by itself. [ROUTINES.md](ROUTINES.md) says where routines are, [when they
run](ROUTINES.md#when), what they may read, [who is told](ROUTINES.md#who-is-told), [who may do
what](ROUTINES.md#who-may-do-what), how [trials, results that wait](ROUTINES.md#saving-trying-and-turning-on), the
[history](ROUTINES.md#history) and [pauses](ROUTINES.md#failures-and-pauses) work, and what the
[limits](ROUTINES.md#limits) are. In the app, open a routine and choose **Set fixed steps** under "What it does" to set
the steps one by one.

The steps act on the row that set the routine off: `{{row.<column>}}` gives its values, and "Change this row" changes
it. At set times and only by hand there is no row. Steps then add rows, create pages, add text to a chosen page, tell
you or people you choose, call webhooks or start with an [AI step](#ai-step), and may use formulas such as
`{{= dateAdd(today(), 1, "weeks")}}`. A routine without a database has no current page either: say in each step which
page or database it is about. A row that was removed can be read but not changed (see [When a row is
removed](ROUTINES.md#when-a-row-is-removed)).

### Who made the change

A routine that runs when something changes in a database can be limited, under **More options**, to changes made by:

- **people** in the app;
- **forms**: a database form or a button's public form;
- **connected services** (integrations): a plugin calling the API for someone, such as a calendar sync;
- **apps and agents**: API tokens and MCP clients;
- **recurring templates** (schedules).

Without a limit, any change counts. Rows are only removed by the first, the third and the fourth, so only these are
offered for a removed row. Changes made by a routine's own steps never set routines off. A notify step leaves out the
person who made the change only when they made it themselves in the app.

### AI step

A routine can start with one AI step. It needs the AI assistant plugin and an administrator who allowed AI runs and AI
in routines (see [AI_ASSISTANT.md](AI_ASSISTANT.md#settings-and-limits-of-ai-runs)). Members set it up in the app:
guests can't, nor can API tokens and connected apps, which can't turn such a routine on either. A task in words is a
routine with this step, set up in a shorter form.

- **Instructions**: up to 5,000 characters. Only `{{today}}` and `{{now}}` can be used in them. To work on the row's
  values, let the step read the row: they are given to the AI as data, never as instructions.
- **What it reads** is set in the row "What it may read": chosen pages and databases, the web, the row that set the
  routine off, or everything you can read. [What it may read](ROUTINES.md#what-it-may-read) says how much of each is
  read, and what is left out. The websites a search may read, up to 20, are listed under **More options**: one per line,
  each a full domain or an address. An entry that isn't one is refused when you save. A list of more than 20 stays as
  you typed it: a line under the box says so, and nothing is saved until some are taken out. An entry without `www.`
  stands for its subdomains too; one typed with `www.` stands for that address and for the same site without `www.`, not
  for its other subdomains. An address in this list only limits the search: its page is not read because of it. The pages to
  read at every run are named in the box below, **Always read these pages**, shown while the step searches the web and
  as long as it holds an address: up to 5 addresses, one per line, each a full `http://` or `https://` address of a
  public page. They are read together with what the search finds, also when the search service doesn't answer, and
  nothing but this list ever adds one: no row, no form and no text of the AI (see [What it may
  read](ROUTINES.md#what-it-may-read)).
- **Depth**: quick, or reviewed and corrected. The server takes the second whatever the step says when the step reads
  more than its own row and the result goes to others (see [How a result is
  checked](ROUTINES.md#how-a-result-is-checked)).
- **Result**: a text, up to 10 named values (text, number, date, URL, yes/no), or rows added to a database you can edit:
  up to 10, or up to 10 for each choice of a column, 30 in all. The rows, and those there already, can be
  [rated](ROUTINES.md#ratings). With a text, **Say nothing when there is nothing to report** ends the run without a word
  then, and the steps after it don't run (see [Where the result goes](ROUTINES.md#where-the-result-goes)).

It goes first and stays there, and is offered only where AI in routines is allowed. The steps after it offer its
values, first in the list. A step with a value the AI step doesn't give (it was renamed, or the result is of another
kind now) can't be saved: the message names the step and the value. A text or named values are only kept if a
later step uses them; rows are added by the AI step itself. With **Ask me first**, the steps after it, and the rows,
wait until you apply the result (see [Results that wait for your OK](ROUTINES.md#results-that-wait-for-your-ok)).

**The row.** The AI is given the row's values and the text of its page. When the result goes anywhere but to you, what
comes from other databases (relations, rollups and formulas that read them) and synced blocks made on other pages are
left out, as you may be the only one who can open those. The same is left out of the rows of a view that an older
routine reads. Nor do such values decide which rows of a view are given, or their order: a view that filters by one
gives no rows, and a sort by one has no effect (see [What it may read](ROUTINES.md#what-it-may-read)). When only you are
told, the row and the view are given as you read them.

**Addresses in a row.** A routine set up in an earlier version, or one that came with a template, may also open the web
address in one of the row's URL columns. This can be taken out, but no longer added. The address is not opened

- when a public form or a connected service such as a calendar sync made the change;
- while a public form fills in that column, whoever added the row: a copy of an answer can't be told from a row someone
  typed;
- when it isn't known who made the change: after a restart, in a trial, and with **Run again**, unless it is the very
  address the first run was given.

The run then goes on without it, and its note says that the address wasn't opened. A step that adds rows adds none
then: the run is skipped.

When a date set the routine off, the address in its row is opened whoever wrote it, unless a public form fills in the
column. Rows keep no trace of where their values came from, so an address that a form collected can be read once the
form is gone or no longer asks for the column, or once someone copied it to another column or database.

**Rows** are fitted to the columns of the database. A choice that the column doesn't have stays empty, and you
can set columns yourself, which the AI then doesn't fill in. The columns for the kind, the rating and its reason are
filled in by Whispmind: a value of your own for them is ignored. An item is left out when it is in the database already,
also under a slightly different name or from another page, when it is in the trash, over already or waiting for your OK
in an earlier result, when it begins later than the days you gave, or when a unique column refuses it. The run's note names what was left out, and of what waits only
how many there are. How that is told, and what becomes of dates and prices, is said under [Entries of each kind, and no
doubles](ROUTINES.md#entries-of-each-kind-and-no-doubles). `{{ai.count}}` and `{{ai.text}}` are those of the new rows,
not of the entries rated anew.

**Cleaning.** The result is cleaned before the next steps use it: no images, and links only to addresses the run
gathered or to your pages. In an address you write, a value from the AI is only a part of the path or the query (see
[Values in an address](#values-in-an-address)): it never chooses the server. It can't be the title of a new page either,
which other people see in their lists.

**Requests.** The step uses the requests of the day of the person the routine runs as. A routine starts one AI run at a
time, about a minute apart: rows added together take turns. When the requests or the runs of the day are used up
(or fewer requests are left than the step needs), the service doesn't answer, or an administrator turned AI in routines off, the run is skipped, which never pauses the
routine; the routine says beforehand when AI in routines is off. A run is also skipped when the step is to add rows from
the web and no web page could be read: the AI isn't asked for any, nothing is added, the steps after it don't run, and
the history says why. What the search service says of a page that couldn't be read isn't enough for rows; a text or
values may still use it.

A change made by an API token can still set off a routine with an AI step that a member turned on: it runs as that
member, with their budget. People who may not change the routine see that there is an AI step, but not its instructions.

**What others can see.** The step reads with its owner's rights, so its result may rest on pages that other people can't
open. Everyone who can open the place it is written to sees it there. If a value from the AI doesn't fit a column, the
history names the column, not the value.

A text the AI wrote into a row is an ordinary value from then on: another routine that uses it as `{{row.…}}` treats it
like text that a person typed. Don't build the server part of a webhook's address from such a column.

### Only if

A routine can hold up to five conditions, under **More options**. All of them must hold for its steps to run.

- **Row conditions** filter the row as a view filter does. "Me" is the person the routine runs as, and "today" is today
  in the routine's time zone. They cannot use formula, rollup, relation or button columns, and they cannot be used at
  set times or only by hand, where there is no row.
- **Weather conditions** check the forecast at a place for today or one of the next four days: rain, snow, storm, wet,
  dry, or a high above or below a temperature, or a low below one (in °C). They need the weather turned on by an
  administrator (**Administration › Security**): **Add a weather condition** shows only while it is on. Weather
  conditions already saved stay visible and can be changed after the weather is turned off; the routine is then skipped
  with "no forecast was available". A routine that is on says so: its dialog names no next run, and the list of routines
  shows **Weather is off**, unless something that needs a look, such as a failed run, stands there instead. People who
  may not change the routine see that it checks the weather, but not where. For a routine that runs every day, the
  forecast is chosen under "When", as **When certain weather is forecast**.

When a row change does not meet the conditions, nothing is logged. A date, a set time or "Run now" that does not meet
them logs a skipped run. If the forecast cannot be read, or the weather was turned off, the run is skipped too. A
skipped run is not a failure.

### Time zone

A routine can have its own time zone, under **More options**. It sets the day of `{{today}}`, the time of `{{now}}`,
the date that the AI of the routine is told as today's, relative dates in row conditions ("today", "this week"), and the
days of routines that run before or on a date. Without one, a routine at set times uses the time zone of its schedule,
and other routines use the server's. A new routine starts in the time zone of the device that creates it. Formulas
(`{{= today()}}`) still use the server's time zone.

## Forms

Fields are text, long text, number, date, choice, checkbox, person or [photo or file](#photos-and-files), each possibly
required. The form opens when the button is clicked; its answers then fill the steps' `{{form.<field>}}`. A date can
start with today, the day it is for whoever opens the form.

### Choices from a column

The choices of a field of the type **Choice** are typed there, separated by commas, or come **From a column** of a
database, so that nobody keeps the same list in two places:

- **A select, multi-select or status column** gives its options, as they are when the form opens. A new option is offered
  the next time.
- **A relation** gives the rows it leads to. The form shows 50 of them, finds the others by the letters typed, and brings
  more on request.

They are read with the rights of the person who fills in the form: someone who can't open the database, or the one that a
relation leads to, is told so in place of the choices, and so is everybody once the column is gone. The answer is
checked again when it is sent. If the option was deleted or the row put in the trash meanwhile, nothing is written, and
the form offers what there is now, with that choice taken out of the answer. So does a form on a public link, also for an
option that was renamed, as visitors answer by the names.

The names of the options are also stored with the button, at most 100 of them, for an app from before Whispmind 6.4.0,
which offers these. Since 6.3.4 such an app asks before it saves over settings that it doesn't know. So whoever can read
the page can read these names. Of rows nothing is stored, and such an app has none to offer.

### Several choices

With **Several choices**, an answer can hold up to 100 of them, and **All ticked at first** has the form start with every
choice ticked (not for rows, and not with more than 100). A step uses the answer like any other:

- When the value of a column is just `{{form.<field>}}`, a multi-select column gets each choice, and a relation each
  row. A comma in a name does no harm. A select or status column holds one choice: the step fails when there are more.
- In a text, the names stand one after the other, with commas between them.
- A webhook without a body of its own gets the names as a list.

A single choice fills a relation in the same way, when the choices are rows of the database it leads to.

### Photos and files

A field of the type **Photo or file** takes photos and files, for a receipt or the photo of a repair. On a phone or a
tablet, **Take a photo** opens the camera; **Choose files** offers what the device has. The [Android
app](DESKTOP.md#android) opens the camera from the version after 6.4.1 on; an older one offers the list of files instead.

- **Where they go.** Into a **Files** column of the row that a step **Add a row to a database** adds. The step shows
  these columns as soon as the form has such a field: choose the field there. A button whose files no step takes can't be
  saved. If the column is deleted or gets another type later, the button says so when it is pressed, and nothing is done.
- **How many.** At most 10 files at once, all fields of the form together, each up to the server's upload limit
  (`MAX_UPLOAD_MB`, see [DEPLOYMENT.md](DEPLOYMENT.md)).
- **In which order.** The steps run first, then the form sends the files to the new row and says how far it is. So a
  routine that runs when a row is added runs before they are there. They count as a change by the person who pressed the
  button, as when a file is added in the row by hand. A step with **Open it afterwards** opens the row once the files are
  sent. An address outside the app opens then too, after a question when sending took longer than a few seconds: browsers
  open a window only shortly after a press.
- **When a file can't be sent**, because it is too large or the connection dropped, the row and the other files stay.
  The form names the file and offers **Send again**, which sends only what is missing: the button doesn't run a second
  time. After **Close**, files can still be added in the row itself. When the button leaves the screen first, as when a
  step takes its row out of the view, a message names the files instead, without **Send again**. The browser asks before
  you close the tab while files are sent. When a later step of the button fails, the rows that were added before it stay
  too, but without the files.
- **In a text**, `{{form.<field>}}` gives the names of the files. A webhook without a body of its own gets the names as a
  list, and never the files.
- "Change this row" takes no files, and a [public form](#public-link) doesn't ask for any.

### Public link

In a page's button with a form, **Create a public link** gives an address (`/f/…`) anyone can open, without an account,
for instance to collect expenses or ideas from family members. Their answers run the button's **Add a row** and
**Call a webhook** steps with the rights of the person who published the form (the other steps don't run, and `{{user}}`
and `{{me}}` are empty). Answers are limited to 10 a minute from one address. Remove the link to close the form. So does
taking the button out of the page, or all its questions. A removed link stays removed: whoever still has the button's
settings open and changes its password or its end, or publishes the form, makes no new one by it. Only **Create a public
link** does, with another address.

**What visitors get is what was published.** Making the link publishes the button's questions and steps as you see them,
and so does saving the button later, as long as the form is yours and nobody else changed the button before. When
somebody else changes it, visitors notice nothing: the form goes on as you published it. The button's settings then say
that it was changed. Look through the questions and steps, and press **Publish this version with my rights** to have the
form use them. The same button takes over a form that somebody else published, at the same address: its answers then run
with your rights, and whoever had published it before gets a notice. Saving never does that. Only the person who published
a form changes its password and its end.

A form runs only while the person who published it may edit the page. Guests can't publish a form, neither of a button
nor [of a database](DATABASES.md#public-forms).

**Forms from before Whispmind 6.2.4** ran whatever the button held. The first start of 6.2.4 decides about each of them
once. It stays open when everyone who may edit the page may also edit each database the form adds rows to. Else it is
closed, as somebody could have changed its steps to use its author's rights, and the author gets a notice. Forms made by
guests are closed too, and so are those of accounts that are disabled at that start; their authors get no notice,
neither then nor when the account is enabled again. A closed form is opened again with **Publish this version with my
rights**, and keeps its address.

**Choices from a column.** Visitors see the names of the options, and nothing else of the database: neither what it is
called nor its rows. They are read with the rights of the person who published the form, as they are at that moment, so an
option added later is offered as well. The rows of a relation are never shown: a form that asks for them can't be
published. A public form closes once its column is gone, leads to rows, or can't be opened any more by the person who
published it. Its settings then say that it is closed.

**Photos and files.** Visitors aren't asked for files: such a question stays out of the public form and counts as not
answered, also when it is required.

**People.** Visitors aren't asked questions about people, as they may not see who has an account: such a question stays
out of the public form and counts as not answered, also when it is required. A name or an email that a visitor types can
still fill a person column. It is looked up among the people whom the person who published the form knows. When nobody is
found, the cell stays empty and the row is added all the same. The visitor gets the same answer either way.

Under the address, **Ask for a password** and **Stops working** protect the form as they protect a page's public
link (see [EDITOR.md](EDITOR.md#public-links-password-and-end-date)): visitors type the password before they see the
fields, and after the end date the form says "This link has expired" and takes no more answers.

On a public form, the answers can go in a webhook's body or in its path (`https://example.com/hook/{{form.Name}}`),
where each is one part of the address (see [Values in an address](#values-in-an-address)). They never choose the server
called. And when a webhook fails, people without an account aren't told why.

Buttons show on public pages, without what they do, and do nothing there.
