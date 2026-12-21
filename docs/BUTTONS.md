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
you choose, or, in an automation, you (the person it runs as). In an automation you can also choose to be told
yourself when the column is empty. The notice has a title (empty: the page's name) and an optional text, both with
variables. It appears under **Notifications** and opens the page or row. It also goes to the devices where
notifications are turned on, and by e-mail unless the person turned off **Notifications from automations and buttons**
in their account.

- Only people who can see the page or row are told. The others are skipped without a message.
- Nobody is told about their own change or click. A row added by a public form, by a script or an agent with an API
  token, or by a connected service is no one's own change, so the automation's author is told.
- Each button or automation keeps one entry per page and person. The next notice replaces it and comes back unread.
- A person gets at most 30 such notices an hour, and one step tells at most 20 people. Those held back are noted in
  the automation's run, which still counts as a success.
- Public forms never run this step. Guests can't set it up, and a guest's click on such a button tells nobody.
- It can't be saved with an API token, in an automation or in a button column: a script or an agent never decides on
  its own whom the server notifies. A button written into a page's content with a token can hold the step. It runs
  only when someone signed in clicks it, as that person.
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
| `{{today}}`, `{{now}}` | The date (and time) of the person clicking. |
| `{{user}}`, `{{user.email}}`, `{{me}}` | Their name, email, and id (for person columns). |
| `{{page.title}}`, `{{page.url}}` | The page the button is in (for a button column: the row). |
| `{{row.title}}`, `{{row.<column>}}`, `{{row.id}}` | The current row's values, by column name. |
| `{{form.<field>}}` | An answer to the form, by field name. |
| `{{created.title}}`, `{{created.url}}`, `{{created.id}}` | The last page or row a step created. |
| `{{calc.<viewId>.<propertyId>.<function>}}` | A calculation (sum, average, count_values…) over the rows of a database view, filtered as the view is, as the person running it can read them; `{{calc.<viewId>.count_all}}` counts rows. Empty when the view has no rows. A view that no longer exists fails the step. Not for public forms. |

### Formulas

`{{= formula}}` is computed as a formula column of the row would be, with the same functions, columns, relations and
rollups (see the formula editor's help). For example, to repeat a task, an automation "when Status
becomes Done" with the steps:

- set **Due** to `{{= dateAdd(prop("Due"), 1, "weeks")}}`;
- set **Status** back to `To do`.

A formula that fails stops the steps with its message, listed in the automation's runs.

## Automations

A database's **automations** run the same steps by themselves: when a row is added, when a column changes, when a
date arrives, or **on a schedule** (every N days, weeks on some days, or months on a day, at a time in a time zone,
from a day and until an optional last one). Steps on a schedule act on no row: they add rows, create pages, add text
to a chosen page, notify chosen people or the automation's author, or call webhooks, and may use formulas such as
`{{= dateAdd(today(), 1, "weeks")}}`. A time missed while the server was off
still runs once, within a day.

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
