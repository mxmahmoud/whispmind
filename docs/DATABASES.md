# Databases

This guide covers what goes beyond the basics of databases: opening rows in a side panel, moving cards on a board,
moving, describing, wrapping and copying columns in a table, templates for rows that are there, the tabs and filters of a
view, routines, searching a view, public forms that add rows, sub-items and dependencies, hiding the properties of a
row's page, default values, and CSV files.

## Opening a row in a side panel

A row opens in a **side panel**, beside the page, instead of leaving it: from *Open* in a table, a card of a board,
gallery or list, the calendar, the timeline or the row menu, in a database's page as in a view inside a page. The
panel shows the row's cover, icon, title, properties and content, all editable; a row without a cover gets one there with
**Add a cover**, as on its page. It slides in from the right and closes with its **»** button, Escape, or a click on the
page beside it.

- Its buttons open the row as a full page, or in a new tab. Ctrl+click (⌘-click on a Mac) on *Open* still opens it in
  a new tab directly.
- The address keeps the row shown (`?peek=<row id>`): the link can be shared, and the browser's back button closes the
  panel.
- Back, Forward and a tab show the row in the panel where you left it.
- On phones, a row opens as its page, and an address with `?peek=` leads there too; Back returns to the database. Public
  pages also open rows as pages.

## Moving cards on a board

Dragging a card is animated: the card follows the pointer, lifted and slightly tilted, a dashed place opens where it
would land and the other cards glide aside to make room. Dropped, it settles in place; cancelled (Escape, or dropped
outside), it glides back. When the view has no sort, a card can be dropped **between two cards**, in its column or
another one, and keeps that place. Inside a page, only the card follows the pointer, not the whole database. Nothing
moves when the system asks to reduce motion.

## Moving columns in a table

A column is moved by its header. With a mouse or a pen the whole column (header, cells and calculation) lifts after a
few pixels and follows the pointer; the other columns slide aside to show where it will land, and once released it
glides into its place. Near the edge of a table wider than the page, the table scrolls along. Escape puts the column
back, and so does anything that interrupts the move, such as the window losing the focus. A plain click on the header
still opens its menu. The title column stays first. Inside a page only the column moves, not the whole database.
Nothing glides when the system asks to reduce motion.

On a touch screen a finger over the headers scrolls the table. A column is moved there by the browser's own drag of its
header, where the browser offers one. On a phone held upright a table shows as cards.

To select several of these cards, hold a finger on one until it is ticked. A tap then ticks or unticks others instead of
opening them. The bar above says how many are selected; it selects all of them, changes them (**Edit**, a pencil on a
narrow screen, see [below](#changing-several-rows-at-once)), moves them to the trash after a question, or lets them go
(✕). With a keyboard, each card has a box to tick.

Columns can be moved by those who can change the view: the database's editors while it is not locked and, in a linked
view, only while the page showing it is not locked. If the server refuses the new order, the old one comes back with a
message.

## Changing several rows at once

Tick the rows of a table with the box at their left, or its cards on a phone, and press **Edit** in the bar above them. It
is in the menu of the ticked rows too: a right click on one of them, or a click on its ⋮⋮. The box in the header ticks all
rows of the view, or those that a search found. In a linked view with a row limit it ticks those shown so far: press
**Show all** under the table first to change every row. Choose a column, then what goes into it in all of these rows:

- Text, number, currency, percent, date, link, e-mail, phone, select, status and checkbox columns, and those of plugins,
  take one value.
- Multi-select, person and relation columns have three ways. **Add** puts choices, people or rows beside what each row
  has already, **Remove** takes them out, and **Replace** puts them in the place of everything else. The other side of a
  two-way relation follows. In the column of the parent item, one row is chosen as the parent of all.
- **Empty the cells** empties the column in these rows.

The title and the files are each row's own, and computed columns can't be changed: they are not offered. Neither is the
column of the sub-items: give the rows their parent instead.

A question comes first and says in how many rows something changes. Those that have the value already are left alone. All
rows are changed or none: when one of them is locked or can't be edited by you, or a value that must be unique would be
there twice, a message says so and nothing is changed. Otherwise each row counts as changed by you, as if you had filled in
the cell yourself: automations run for each of them, and rows that wait on a date move. A row that gets the date itself
keeps it, also when it waits on another one of them.

Many rows at once can be more than an automation takes, which the line above the table doesn't say. One automation runs for
60 rows in an hour at most, and for about 20 at once when it calls a webhook, asks the AI or checks the weather. For the
others it is skipped, and that isn't made up for later; its history says so. See the [limits of a
routine](ROUTINES.md#limits), and change such rows in parts, with a pause between them.

Then a line above the table says how many rows were changed, and **Undo** gives each of them back what it held. A row that
somebody has changed since, that is locked by now or gone, stays as it is, and the line says how many did. An automation
that ran is not undone, and may run again, as this changes the rows once more. With the keyboard you are on **Undo** as
soon as the line is there. The line stays until you close it, change several rows again or leave the table.

This takes a connection to the server, and up to 1,000 rows at a time.

## A template for rows that are there

**Templates** in the bar above a database makes what new rows start with. Rows that exist, those of an import say, can get a
template too:

- An empty row offers the templates under its properties, the one for new rows first.
- **Apply a template** is in the menu of a row, and beside **Edit** when rows are ticked, on a phone too: up to 100 rows
  at once, and fewer with many subpages or large files: together, the copies have at most 1,000 pages and 1 GB. Before it
  goes to several rows, you are asked.

The row keeps what it has. Only empty cells are filled, the title, the icon and the cover stay where there is one, and the
content of the template goes after that of the row, whose history has it as it was. Each row gets
its own copy of the files and subpages. Left alone are values that must stay unique, and the columns of sub-items and
dependencies. Rows that are locked, or that you can't edit, stay as they are, and a message says how many did. Automations
run as for cells filled by hand.

## What the menu of a column offers

A click on a column's header opens its menu. Beside its name and settings:

- **Type**: the values are converted where they can be. When some can't, the question before it says how many would be
  erased for good. A column of texts that becomes one of dates keeps dates written in words too, such as "18 October
  2018", "October 18, 2018 3:00 PM" or "18 octobre 2018 → 20 octobre 2018", in the seven languages of the app, with the
  time if they have one. The year must be there. `03/04/2026` is the 3rd of April, unless another date of the column, such
  as `03/15/2026`, shows that the month comes first.
- **Description**: a few words on what the column is for, 1,000 characters at most. The header then shows an ⓘ. The
  text comes up when the mouse rests on the name or the keyboard's focus is on it, and at a tap for those who can't open
  the menu; it is at the top of the menu, and beside the name on a row's page too. The AI assistant is given it with the
  column's name. It is a note among those who work with the database: public pages leave it out. It stays when the column
  gets another type.
- **Use as cover**, in a column of files: the first image in the cell of each row is the cover of that row, on its page,
  on gallery cards, in "Recently visited" and on public pages. It changes with the cell. A row without an image there
  shows the cover set by hand, which is never overwritten and comes back when you untick the box. One column of a
  database can do that. A gallery that shows another column of files on its cards goes on showing that one.
- **Currency**, in a column of amounts: its sign stands before the name of the column. New columns start with the one chosen
  in **My account › Language › Default currency**, the euro at first; columns that are there keep theirs.
- **Wrap long text**: long values go on over several lines instead of being cut at the column's edge. Each view has its
  own choice, and a phone, where a table shows as cards, follows it. It is offered for columns that can hold a long
  value, and the names of the options in a multi-select column wrap too; the title always wraps.
- **Insert a column on the left** or **on the right**: choose the type, and the new column stands beside this one in this
  view. In other views it comes last, as any new column does.
- **Duplicate column** and **Duplicate without its values**: a copy with the same settings, right after this one in this
  view and as wide as it. The rows in the trash and the row templates get the values too. No routine sets off.
  - The copy of a relation is one-way: the other database gets no new column. You need to be able to read that database.
    The copy of a column of sub-items or dependencies is an ordinary relation.
  - The copy of an ID column numbers the rows anew. Formulas, rollups and the columns of creation and last edit work out
    their values as the original does.
  - Values that must stay unique in the original may repeat in the copy.
  - A guest's copy of a button, and one made with an API token, comes without steps that notify people.
  - The title can't be copied.
- **Delete column** on one side of a two-way relation: the column of the other database stays, as a one-way relation.
  (The two columns of sub-items or dependencies are deleted together.)

The edge of a header can be dragged to make a column wider or narrower. A **column of checkboxes** is only as wide as
its box: its header shows the icon alone, and the name when the mouse rests on it. Drag its edge to make it wider and see
the name. It keeps the usual width while it has a calculation under it or a badge from a formatting rule.

On a phone, and in the views without a header, the same settings are under *Properties* in the bar above the view.

An app of version 6.2.5 or earlier on a computer shows all of this, but can't change the settings of a column with a
description, nor the columns of a view in which somebody made one narrower than 60 pixels, and it forgets which columns
wrap. One of version 6.7.1 or earlier shows the covers set by hand, and can't change the settings of the column that gives
the covers. Update it too.

## Routines, and the tools on a phone

**Routines** in the bar above a database lists what Whispmind does by itself for it: a reminder before a date, a message
when a row is added, rows added every week or collected from the web by the AI. See [ROUTINES.md](ROUTINES.md).

On a phone, the bar shows the magnifier, **Filter**, **Sort** and **More**. Every other tool (grouping, formatting,
properties, templates, routines, the form) is in the list that **More** opens, above the exports and imports.

On a touch screen, a menu that is a list to pick from (**Filter**, the choices of a select cell, the rows of a relation,
the menu of a row, of a view or of a property) opens without the keyboard, so that the list stays in sight: tap its
field to search or to rename. Opened with a key, a mouse or a trackpad, the field is ready to type into.

## The tabs and filters of a view

With a mouse or a pen, drag the tab of a view to another place; a blue line shows where it will stand, and Escape leaves
it where it was. A click on the open tab brings its menu: **Move left** and **Move right** do the same, on a phone and with
the keyboard too. The button before the name gives the tab an icon, an emoji or an image of your own; **Remove icon** there
brings back that of the layout. This is for everybody who sees the view. The views of a linked database block have an order
and icons of their own.

**Filter** opens the list of columns while a view has no filters. Once it has some, a press hides the line with them, or
shows it again. They apply all the same, and the button stays blue with their number. What is hidden is remembered on the
device, for each view. Another filter is added with **+ Filter** in that line.

## A database that becomes a simple table

When a page needs no more than the text of a few rows, the menu of a database block (its ⋮⋮) has **Turn into a simple
table**. The names of the columns become the first line, and each row a line with the text its cells show. The columns
stand as in the view you see, without the hidden ones, and in its order; every row is there, also those that a filter
hides. At most 5,000 cells, and a million characters.

You are asked first. The page's own database goes to the trash, where it can be restored, when you may delete it. A
database that the page only links to stays as it is, and everyone who can open the page can then read the rows in it, as
well as what they show of other databases, such as the titles of linked rows.

## Searching a view

The **magnifier** in the bar above a database opens a search box: the rows of the current view are filtered as you type,
on top of the view's filters and sorts, in every layout, on a database's page and in a database inside a page. On a
phone, the box opens in a row of its own under the bar.

- **What is read**: the row's title, the text, URL, email and phone columns, and the names of the choices chosen in
  select, multi-select and status columns. Columns the view hides are read too, so a row can match through a value the
  view does not show. Every word must be found somewhere in the row; capitals and accents are ignored, as are the dot of
  the Turkish i and the hamza and vowel signs of Arabic. Numbers, dates, people, relations, rollups, formulas, files and
  IDs are not read: the app's own search (Ctrl+K or ⌘K) also finds rows by their numbers, people, file names and IDs,
  and a filter looks at one column.
- **What is shown**: a line under the bar says how many rows match. In a table, every group and every sub-item is opened
  while you search (their arrows work again once the box is empty), the parents of a matching sub-item are shown in
  grey, and the counts and calculations are those of the rows found. A board keeps the matching cards in their columns.
  A list, a gallery and a timeline show one entry per match. A calendar shows the matches on their days: one in another
  month is counted in the line, and seen when you go to that month.
- **Linked views with a row limit** are searched over all their rows. These are loaded when you start typing, and nothing
  is shown before they are there; without a connection, such a view can't be searched. "Show more" goes through the
  matches. The rows stay loaded after the search, and the view shows them up to its limit again.
- **While you search**: a row you add stays shown even if it doesn't match. Rows that come another way (an import, a
  button column, another tab or another person) are shown only when they match. Rows ticked in a table that the search
  hides are no longer selected.
- **Afterwards**: Escape or the cross empties the box and closes it. The search is not saved in the view and nobody else
  sees it. It stays while you move between the views of the database. When you come back to the page with the browser's
  Back or Forward, or by its tab in the app, the words are there again; opened by a link or reloaded, the page starts
  without them.
- An export still holds the whole view. A printed view holds the rows found, with the line that says so.
- Public pages have no search box.

## Public forms

The **Form** button in a database's toolbar makes a page that anyone with its link can fill in, without an account.
Each answer becomes a **new row** of the database, added in the name of the person who made the form: sign-ups,
requests, surveys, applications…

- **Questions are columns**: title, text, number, currency, percent, date, select, multi-select, status, checkbox,
  link, e-mail and phone. Each question has its own wording, a line of help, and can be **required**. People, files
  and relations can't be asked, so that the team's data is never shown to the public.
- **Questions that depend on an answer**: *Ask only if* an earlier question *is*, *is not*, *is answered* or *is
  empty*. Answers to questions that were hidden are not saved. A condition on a number compares numbers, however they
  are written: *is* 1234.5 also holds for the answer "1.234,5".
- **Numbers** are read in the language the visitor sees the form in, as in a cell (see
  [Keyboard navigation in tables](#keyboard-navigation-in-tables)), and the form says "= 1234" where a single mark was
  read as grouping the thousands.
- **Texts**: the form's title, description and send button. After sending, a **thank-you page** (its own title and
  message, and *Send another answer* if wanted), or another address to send people to.
- **The link**: *Accepting answers* off keeps the link but says the form is closed. A **password** and an **end date**
  protect it as they protect a public link, and *Embed in a website* gives the `<iframe>` code to show it in another
  site. The number of answers shows in the settings, and *Preview* shows the form as people will see it, questions
  that depend on an answer included.
- **Robots** filling a field hidden from people are thanked and ignored, and answers are limited to 10 a minute
  from one address.
- *Remove the form* stops the link; the rows it created stay.

Making a form takes the right to edit the database, and guests can't make one. A form made by a guest before 6.2.4, or
by somebody who can no longer sign in or edit the database, takes no answers. The form's settings say so, and whoever
may edit the database opens it again there with **Publish in my name**; its link stays the same. Making, pausing,
protecting and removing a form are written in the activity log. **Administration › Forms** lists the forms of the server
(answers, author, closed, password) and turns public forms off for the whole server: their links then say the form is
unavailable. The [API](API.md#public-forms-of-databases) has the same routes as the interface
(`/api/databases/:id/form`, `/api/database-forms/:token`).

Forms of buttons, which can also have a public link, are another thing: they run the button's steps. See
[BUTTONS.md](BUTTONS.md#forms).

## A calendar of several databases

A `/calendar` block in a page shows the dated rows of several databases, and each reader can create a private iCal
link to follow them in a calendar app. Whoever may edit the page can add a database to the calendar, and your private
link then shows the dated rows of that database too, if you can read it.

## Sub-items and dependencies

Two options of a database organise its rows among themselves. Both are in the **⋯** menu of the database's toolbar,
under "Organise rows", for people who can edit the database. Each adds two columns that link the rows of the
database to each other; turning the option off deletes those two columns (the rows stay).

### Sub-items

![A table with sub-items folded under their parent, with the share of sub-items done](screenshots/sub-items-table.png)

"Sub-items" adds a **Parent item** column and its twin, **Sub-items**. A row with a parent shows under it in tables,
indented, and a parent has an arrow to fold or unfold its sub-items (remembered in your browser) and the share of
them that is done, such as `1/3`. A row counts as done when its first status column is in the "Done" category, or,
without a status column, when its first checkbox is checked.

- To make a row a sub-item, pick its parent in the "Parent item" cell, or add rows to a parent's "Sub-items" cell.
  "Add a sub-item" in the row menu (right click or ⋮⋮) and on the row's page creates one directly.
- A row has one parent at most: given as the sub-item of another row, it leaves its previous parent. A row can't be
  placed inside its own sub-items.
- With filters, a matching sub-item keeps its parents visible, greyed out, so you see where it belongs. Sorts apply
  among the sub-items of each parent.
- A row opened as a page lists its sub-items with a progress bar, and a button to add one.
- Grouped tables, boards, lists, galleries and calendars show the rows flat. The two columns are ordinary
  relations: filters, rollups (for instance the share of sub-items done), formulas, exports and the API use them as
  any other relation.

### Dependencies

![A timeline with arrows from each task to the tasks waiting on it](screenshots/dependencies-timeline.png)

"Dependencies" adds a **Blocked by** column and its twin, **Blocking**. On a timeline, an arrow goes from the end of
each row's bar to the start of every row waiting on it; it turns red when a row starts before the row it waits on
ends. A row opened as a page says which rows it is still waiting on (those not done yet).

- Dependencies can't go round in a loop: a row can't end up waiting for itself, directly or through other rows.
- **When a row's dates move, move the rows it blocks too**: with this box ticked (under the option), moving the end
  of a row's date by some days moves the rows it blocks by as many days, then the rows they block, and so on, so the
  gaps between them stay. Changing only the start of a row moves nothing else. Times of day are kept.

## Hiding the properties of a row's page

A row opened as a page lists its properties above its content. To keep pages clean:

- **One property at a time**: click its name on the page (or open its column menu in a table) and choose *Always show*,
  *Hide when empty* or *Always hide*. The choice applies to every page of the database, so it is offered to those who
  can change the database's columns (not on a locked database, nor to someone a single row is shared with). Hidden
  properties go under **N more properties**, which opens them for a moment (remembered on the device, for each
  database). The choice stays when the property gets another type.
- **For yourself**: My account › Appearance › *Properties of database pages* shows them, folds them into a single
  "N properties" line, or hides them. The guided tour offers the same choice.
- **For one page, for everyone**: its ⋯ menu › *Properties* overrides each reader's choice (or goes back to it).
- A row's public page follows the page's choice. A property set to *Always hide* is not published there, nor is its
  value, nor the cover it gives, and a page that hides its properties publishes none of them. This only covers the row's own page: when the
  database itself is published (by its own link, or by the link of a page above it that includes its subpages), its
  rows are published with all their values, hidden properties included, whatever its views show. To keep a value
  private, keep it out of published databases.

## Keyboard navigation in tables

A table can be worked through with the keyboard, like a spreadsheet. Reach a cell with **Tab**, or click it (a click on
a cell that can be edited opens its editor: Escape closes it and stays on the cell). Then:

- The **arrow keys** move from cell to cell, with Ctrl (Cmd on a Mac) to the edge of the table. **Home** and **End** go
  to the first and last cell of the row, with Ctrl or Cmd to the first and last cell of the table. A long table draws its
  rows a hundred at a time: the keys bring the next ones by themselves, down to the last row of the view. Rows in a
  collapsed group or under a folded parent are passed over. In a view with a row limit the keys stop at the last row
  shown: from the last cell there, **Tab** goes on to the button that shows more.
- **Enter** or **F2** edits the cell. Enter saves, **Escape** gives the old value back, and either way the cell keeps
  the focus, so that the arrow keys go on from there. Leaving the field with Tab or a click saves too, and so does
  closing or reloading the browser tab. A text that is no number is not saved in a number cell.
- In the menu of a person or file cell, **Arrow Down** and **Arrow Up** go through the people, or through the files,
  their buttons and *Add a file*. Enter or Space picks what has the focus; right after the menu has opened that is
  nothing yet. Escape goes back to the cell. While the menu of a cell is open, the keys are the menu's, not the table's.
- **Typing a character** on a cell replaces its value with what is typed (title, text, number, currency, percent, link,
  e-mail, phone), or opens the choices of a select, multi-select or status cell with that search. In a select or status
  cell, Enter then takes the highlighted choice and goes back to the cell. To type with an input method, or to start
  with an accent that takes two keys or a character that takes Option on a Mac, press Enter first. Once saved, a
  replaced value can't be undone.
- **Numbers** are read as the app writes them in your language: "1,234" is 1234 in English and 1.234 in German, "1.234"
  the other way round, with Spanish, Italian and Turkish like German and Arabic like English. In French, which groups
  the thousands with a space, both are 1.234. While a single mark is read as grouping the thousands, the field says so:
  "= 1234". Every other text is read alike in all languages: "1234.5", "1234,5", "1,234.5", "1.234,5" and "1 234,5" are
  1234.5. The decimal key of the number pad types the decimal mark of your language. The digits and marks of an Arabic
  keyboard ("١٢٣٤٫٥") are read too. Filters read numbers in the same way; imports and the API don't: there, a single
  point or comma is always the decimal mark.
- **Space** or **Enter** ticks a checkbox cell, also when Tab or a click has led to the box in it, and presses a button
  cell, once per press.
- Cells that can't be edited (formulas, rollups, the columns of creation and last edit, IDs, any cell of a table one may
  only read or of a public page) are reached the same way. Typing and Enter leave them alone.
- **Tab** works as everywhere else: it goes on to the next button, link or cell that can be edited. When it leads
  from the menu of a cell to something else on the page, the menu closes. After the menu's last button, Tab leads out of
  the page, to the bars of the browser: the menu stays open until the focus is on something else in the page, and
  Shift+Tab goes back into it.
- When the row of the cell goes, because somebody else deleted it or an edit took it out of the view, the focus moves to
  the row now in its place. When its column is deleted or hidden, the focus moves to the column now in its place. Typing
  does nothing there until you press an arrow key, Enter or F2, or click the cell: what was meant for the cell that is
  gone replaces nothing in another one.

On a phone-sized screen tables show as cards, without these keys.

## Editing a cell on a phone

Choices, people, relations, dates and files open in a sheet that comes up from below, without the keyboard, which a tap on
the search field brings. A single choice is made with one tap; of several, **Done** closes the sheet. A tap on the page
behind it and the phone's Back close it too.

## The choices of a column

The choices of a select, multi-select or status column are listed under **Choices** in the column's menu: click its
header in a table, or open *Properties* in the bar above any view, which is the way on a phone. A new select or
multi-select column opens this menu by itself. On a row's page, a click on the name of the property shows the same list.
The API and MCP call them options.

- **Add**: type a name under the list and press **Enter**, then the next one. Leaving the field, or its **+**, adds what
  is typed too. No row is needed. A name that is there already is not added twice: capitals and accents don't count. In
  a status column each category has a field of its own. Typing a new name into a cell still works as well.
- **Rename**: type over the name; Enter or leaving the field saves it. **Color**: press the colored square.
- **Delete**: the cross. One that no entry has goes at once, unless an entry gets it at that very moment: it stays then,
  and a message says so. For any other a question says how many entries have it; it is taken out of them, and the entries
  stay. Entries in the trash are not counted.
- **Move**: with the arrows, or by dragging, as below.

All this takes the right to change the database's columns.

The choices of a select, multi-select or status column have one order, and it shows everywhere: in the choice menu of a
cell, as the groups of a board or a table, in the lists of filters, in charts, and when a view sorts by the column.

To change it, open that list. Each choice has an **up** and a **down** arrow. A choice can also be **dragged** by its
grip onto another one: with a mouse in the settings and in the choice menu of a cell, in a table or on a row's page, as
long as nothing is typed in the menu's field. On a touch screen that menu has the grips too: hold one for a moment, then
drag it, where the browser offers that.

- A status choice moves within its category. The button beside its name in the settings changes the category; dragging
  never does.
- The menu of a multi-select cell lists the chosen ones first. There, a choice is dragged among the chosen ones or
  among the others.
- The order is the same for everybody. Changing it takes the right to change the database's columns, so it is not
  offered on a locked database, nor to someone a single row is shared with.
- Only the order is saved: it never removes a choice or empties a cell, also when somebody else added a choice
  meanwhile. That one comes after the others.

A new name, another color or category and the deletion of a choice are saved for that choice alone, too. A choice that
somebody else added a moment ago stays, with its cells, also when your page doesn't show it yet. A browser tab from before
version 6.3.0 still sends all choices it knows: one that it doesn't know stays all the same, and when more than one is
missing in what it sends, none is deleted. If a choice you deleted in such a tab comes back, reload the tab and delete
it once more.

The choice menu of a cell can be used with the keyboard:

- **Arrow Down** and **Arrow Up** move a highlight through the choices and onto *Create "…"*. **Enter** picks what is
  highlighted, and does nothing until something is typed or an arrow key is pressed.
- Typing highlights the choice of exactly that name, else the first one that contains the text. To create a name that
  an existing choice contains, choose *Create "…"*.
- In a select or status cell, Enter also closes the menu, and keeps the choice when it is the one already chosen. A
  click on that one empties the cell.
- On a computer, a menu that opens above its cell has its field at the bottom, against the cell.

## Default values

A column can give new rows a value of its own. Open the column's menu and set **Default value**:

- Text, number, currency, percent, select, multi-select, status, checkbox, link, e-mail and phone columns take a value,
  chosen with the same editor as their cells.
- A person column can take **Person who adds the row**.
- A date column can take **Today** or **Some days later** (up to 365 days after the day the row is added).

A new row gets the default in every column it doesn't name. A value given when the row is added wins, and so does a cell
of the row template it starts from; a value given empty stays empty. A cell the template leaves empty takes the default.
Changing a row later never fills a cell with a default. Some rows start without the database's default template: see
[Templates that others may edit](ROUTINES.md#templates-that-others-may-edit).

When you copy a row or start one from a template, a two-way relation stays empty in it if you can't edit the database it
leads to, as the linked rows there would change too.

Defaults apply to rows added in the app, by a public form (a question left unanswered takes the default, but a checkbox
of the form is ticked only when the visitor ticked it; the row is added as the form's author), by a button or a
[routine](ROUTINES.md) (as the person it runs as), by a recurring template, through the API or MCP, and by plugins.
Importing a CSV file or a Notion workspace, and the desktop sync, write their rows as they are, without defaults. Before a
CSV file is imported, a dialog asks whether you wrote it yourself, for the
[AI assistant](AI_ASSISTANT.md#texts-of-your-own-that-count-as-from-outside).

"Today" is the day of whoever adds the row: the browser's in the app, also for rows that the assistant adds at once or when
you apply a suggestion, the visitor's for a form, the routine's time zone for a routine, the rule's time zone for a recurring
template, and the day an agent names as `today` with the tools that add rows. When no day is given, or one more than a day away from
the date in UTC, the server's day counts.

A column that must stay unique can't have a default value, and a column with one can't be made unique. Removing the
choice a default names removes it from the default.

### Conversions, merges and imports

A column's default value follows changes to the column:

- **Merging choices** (through the API or MCP): a default naming a merged choice now names the target choice. So do the
  conditions of views and forms, and the [routines](ROUTINES.md) that look for each kind in the column, go by what its
  choices say of an entry, run when it takes that choice or have a condition on it.
- **Converting the column type**: the default is converted the way the cells are (select to text gives the choice's
  name, select to multi-select gives a one-item list, multi-select to select keeps the first choice, number to text
  gives the text, text to number reads the number, text to select picks the matching choice, created as for a cell). A
  default that no longer fits is removed. Restoring the conversion brings the old default back.
- **Importing an export**: column settings are read as the app saves them. Unknown settings are left out, settings
  that can't be read block the import ("The settings of the property … are not valid."), and a default the column
  can't take, or one on a column in a unique constraint, is dropped.

## CSV files

**Export or import** in the bar above a database, on a phone in the list that **More** opens, writes the view you see as
a CSV file (**CSV for Excel** has semicolons between the columns) and the whole database as JSON, and adds the rows of a
CSV file.

- **Out:** choices, people and linked rows stand there by name, and formulas and rollups are worked out. A text that a
  spreadsheet would take for a formula, as it begins with `=`, `+`, `-` or `@`, has a `'` before it: anybody may have
  written it, in a [public form](#public-forms) say, and it would run when the file is opened. An import takes that sign
  away again. Numbers and phone numbers stay as they are. So it is in the CSV files of an exported page or space, too.
- **In:** the first line names the columns. Columns and choices that aren't there are made. An amount may be written as
  `1.234,56`, and a day as `2026-12-31`, `31/12/2026`, `31.12.2026`, `31.12.26` or in words,
  [as above](#what-the-menu-of-a-column-offers). A new column of dates with times keeps them; one that is there, only if
  it includes the time. What a column can't take is left out: a day that doesn't exist, say, or a person that isn't among
  those you know. At most 5,000 rows at once.

[AI agents](MCP.md#csv-files) can do both, try an import first, and pass over the lines that a bank writes above the
headers.
