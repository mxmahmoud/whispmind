# Writing, finding and printing

This page explains, for everyday users, the editor and search features that are not obvious at first sight:
naming a new page, selecting several blocks, text colours, code blocks, equations, the list of all your to-dos, colour themes, reading and annotating PDFs, locking a page or a database, the command palette,
search filters and saved searches, and printing a page or saving it as PDF. Importing Markdown, HTML, Word or CSV
files is described in
[DEPLOYMENT.md](DEPLOYMENT.md#importing-from-files).

## Naming a page as soon as it's created

A new page opens right away with the cursor in its title, ready to be named: just type. When the title already has a
text (a page made from the template gallery, a row from a row template), that text is selected, so typing replaces
it. This works for every way of making a page: the **+** of a space or of a page in the sidebar, *New page* in the
command palette, *Add a subpage*, the template gallery, and a new row of a database opened in the side panel or as a
page. The **/page** command opens the subpage it makes too, after adding its link where you typed.

It is a personal setting, on by default: **My account › Appearance › Name a page as soon as it's created**, also
offered on the "Pages made of blocks" step of the guided tour. Turned off, "/page" only adds the link and stays on the
page.

## Starting new pages full width

A page starts as a centered column, and **Full width** in its **⋯** menu lets it use the whole width of the window. With
**My account › Appearance › Start new pages full width**, off by default, the pages you create start that way: pages,
databases, rows and row templates, notes in the inbox and daily notes. Each of them can still change it in its menu.

- What is made from a template or as a copy keeps the width of the template or the original, a daily note with a
  template too. Pages that an import makes, and those Whispmind makes itself (your home, the inbox, the journal), stay a
  centered column.
- The setting counts for whoever creates the page, and the page then looks the same for everyone. Rows and pages added by
  a routine, a button, a public form or an API token follow the setting of the person they are added for.
- It belongs to your account on one server: the space on your computer, in the desktop app, has its own.

## Selecting text past the edge

Select text with the mouse and hold it at the top or the bottom of the page, or past it: the page scrolls, faster the
further past the edge you are, and the selection goes on to what comes into view. In a row opened beside its page, the row
scrolls. A code block with long lines scrolls to the side in the same way, unless it wraps them. Between two cells of a
table, whole cells are selected. It is so on pages that you can only read, too.

You can also turn the wheel while you hold the button: the selection goes on where you move the mouse next.

## Selecting several blocks

Several blocks can be selected at once, to copy, cut, delete, duplicate or move them together, or to turn them into
another kind. Selected blocks are shown on a light blue background.

- **Draw a rectangle**: press in the margin of the page (left or right of the text, or below it) and drag over the
  blocks. Inside a list, the rectangle selects the items it touches.
- **Escape**: while typing, selects the block the cursor is in. **Shift+↑** and **Shift+↓** then add the block above
  or below (or take it back off). **Escape** again unselects them.
- **Shift+click**: with blocks selected, a click with Shift held on another block (or on its handle ⋮⋮) selects
  everything in between.
- **Ctrl+A** (⌘A): a first press selects the text of the block, a second one every block of the page.
- **Marked text**: with text marked across several blocks, a click on the handle of one of them selects them all.

With blocks selected:

| Action | Keys |
| --- | --- |
| Copy, cut, paste over them | Ctrl+C, Ctrl+X, Ctrl+V |
| Delete | Delete or Backspace |
| Duplicate | Ctrl+D |
| Move up or down | Ctrl+Shift+↑ / ↓ |
| Select the block above or below instead | ↑ / ↓ |
| Go back to typing, at the end of the last one | Enter |

Typing a letter does not replace the selected blocks. To move them elsewhere on the page, drag the handle (⋮⋮) of any
of them: they all follow. A click on that handle opens a menu for all of them: turn into another kind, colour, copy, cut,
duplicate, move up or down, delete. Turned into a list, they become one list; what isn't text stays as it is. On Mac, use ⌘
instead of Ctrl.

Headings come in four sizes: take them from the "/" menu, type `#` to `####` and a space, or press Ctrl+Alt+1 to 4 (⌘⌥ on
a Mac).

### Moving blocks to another page

**Move to…** in the menu of a block, or of the selected blocks, offers the pages of the same space: pick one, or type a part
of its name and press Enter. The blocks go to the end of that page.

Or drag one block, or the selected blocks, by their handle onto a link to another page (a subpage's entry, for one): the
link lights up, and on drop the blocks go to the end of that page (before its empty last line) and leave this one,
without leaving it. They stay faded until that page has them; if it can't take them (no right to edit it, locked, a
database), they stay where they were and a message says why. If they can't leave this page by then (you opened another
page, or somebody wrote in them meanwhile), a message says they are on both. Items of a list arrive in a list like theirs.
Undo (Ctrl+Z) brings them back here, and leaves the copy in the other page.

**Links follow.** A link to a block (*Copy link to block* in its menu) leads to the page the block is in now, also after several
moves, for whoever may open both pages. Else, and when the block was deleted, the page says that it is gone or that you can't
open it. A linked database takes its views along, without those with a condition that names a row you can't see.

**A link to a block as a reference.** Pasted on its own, with nothing marked, such a link becomes the beginning of that block's text,
as it is now, and a press leads there. Who may not read the block sees *Block not found*, on public pages it is *Linked block*, and
exports never hold its text. Ctrl+Shift+V pastes the link as it is. Tabs and apps from before 6.8.0 don't open a page with such
a reference, and a desktop app from before doesn't sync its space, until they are updated.

- Comments stay on the page they were written on, and files belong to the page they were added to.
- Blocks moved before version 6.8.0, or by an older app, aren't followed. Where a block went within its space is synced between
  the desktop app and a server, once both have 6.8.0.

## The trash, and links to what is in it

A page that is moved to the trash leaves the text of other pages as it is. Where a line leads to it, as the line of a
subpage does, the page now says so in one small line: the name struck through and **In the trash**, with **Restore** for
whoever may restore it and **Remove line** for whoever may write there. Three or more such lines right after each other
are drawn as one, "10 pages in the trash": a click opens them, and **Restore all** and **Remove lines** act on all of
them. Removing lines is an edit like any other, which Ctrl+Z takes back; the pages stay in the trash. In a sentence the
name is struck through, with a small button to restore the page. Databases, linked views, synced blocks, charts,
calendars and the other widgets of a database in the trash say so in the same way, and so does the page itself when you
open its address.

Once the page is restored, here, in the trash, with **Undo** in the assistant or by the desktop app's sync, all links to it
work again, in every page and in every open tab, exactly where they stood.

- Whoever can neither restore the page nor write in the one that links to it doesn't see such lines, and reads only the
  name in a sentence. So do the visitors of a [public page](#public-links-password-and-end-date), and exports and paper leave
  the lines out as well. A page that was in the trash already when its public link was made is never named there.
- **Trash**, at the bottom of the sidebar, lists what you may restore, by space. Tick several entries, or **Select all** of
  a space, and restore or delete them together from the bar below. Deleting for good asks once, with the number. What couldn't
  be done stays ticked, with the reason below its name: for example a row whose unique value another row has by now.
- When a subpage is deleted for good, its line goes from the page it was in, unless that page is locked. Other pages then say
  **Deleted page** to the members of the space it was in, with a button to remove it for whoever may write there. Nobody
  else is told that there was one, not even somebody it was shared with, as that isn't known any more: they see "Deleted
  or not shared with you", as for every page that isn't shared with them.

## Moving a block by its handle

The handle (⋮⋮) that shows left of a block moves it where you drag it. Beside the first line of a highlighted block or a
quote, or beside the title of a toggle, it is the handle of the whole block, with all that is in it; so it is beside a
line that others are indented under. The blocks after that line have handles of their own, to move them within the block
or out of it.

Held near the top or the bottom of the page, a dragged block scrolls it, faster the nearer it is to the edge. So do a dragged
row, a card and an entry of a calendar. A file dragged in from outside does not.

A column goes away when its last block is dragged out, and the other columns share its room. With a single one left, its
blocks stay where they are, over the whole width; Backspace at the start of its first line takes them out of the column.
A column whose text you delete stays, to write in it again.

While you drag a block, others can go on writing in it: it is moved with what they wrote until you drop it. If somebody
deletes it meanwhile, nothing is moved.

### Columns on a phone

On a phone, columns stand one under the other. To have figures, buttons or progress bars side by side there too, open the
menu of a block in the columns (a click on its handle) and turn on **Keep the columns side by side on a phone**. It counts
for the whole group: two or three columns stand next to each other, four or more two by two, all equally wide. Value
blocks are smaller there, and show all their digits. On a wider screen nothing changes.

The handle, and so this setting, is there on a computer. An app from before version 6.3.4 shows the columns one under the
other, and turns the setting off when somebody changes something in them there.

## Text colour and highlight

Select some text: the selection toolbar has an **A** button. It opens the nine colours that blocks already have,
twice: once for the **text** itself, once for a **highlight** behind it. *Default* and *No highlight* take them off.

- **Ctrl+Shift+H** (⌘⇧H on a Mac) highlights the selection in yellow, or removes the highlight.
- On a phone, the editing bar above the keyboard has the same **A** button.
- Colours show on public pages, in the page history and through the API.
- In Markdown (export, import, API), a highlight is written between `==`: `==important==`. Two `=` that mark nothing are exported as `\=\=`.

## Code blocks

Type ` ``` ` or choose *Code* in the "/" menu. The menu above the block picks the language of the code:

- **Auto** (the default) guesses the language as you type, and shows what it found ("Auto · Python").
- Type in the menu to find one of about 35 languages; **Plain text** turns colours off.
- **Copy** copies the whole block; **Wrap lines** shows long lines on several lines instead of scrolling sideways.
- **Tab** indents inside a code block.

Each language is downloaded the first time a block uses it, so pages without code load nothing more. Public pages
show the colours too. Code blocks imported from Markdown (` ```python `) or from other tools keep their language.

## Equations

Equations are written in LaTeX and drawn as they would be on paper.

- **A block equation**, centred on its own line: type `$$` then a space at the start of an empty line, or choose
  *Equation* in the "/" menu. Its editor opens at once.
- **An equation in a line of text**: type it between dollars, `$\pi r^2$`; the closing `$` turns it into an
  equation. *Inline equation* in the "/" menu does the same. Prices are left alone: in "between $5 and $10" nothing
  changes, because an equation may not start or end with a space and a `$` followed by a digit does not close one.
  Type `\$` for a dollar that should never start an equation.
- **Click an equation** (or select it and press Enter) to change it: a small editor shows the LaTeX and the drawing
  as you type. A mistake is explained under it ("Expected '}'…") and the equation shows its LaTeX in red until it is
  fixed. Enter closes the editor of an inline equation; a block takes several lines and closes with Ctrl+Enter (⌘↩)
  or *Done*. An equation left empty is removed.

The drawing library is downloaded the first time a page shows an equation, so pages without one load nothing more.
Equations show on public pages, in the history, in print and in the dark theme. Search finds a page by the LaTeX of
its equations. For safety, commands that would make links or add HTML (`\href`, `\url`, `\includegraphics`…)
are not drawn.

In Markdown (export, import, API), an inline equation is written `$…$` and a block between two `$$` lines;
` ```math ` blocks are read as equations too. Equations from other tools' exports (HTML pages drawn with KaTeX, the
API import) are kept as equations.

## The icon of a highlighted block

A highlighted block (type `/callout`) begins with an emoji, 💡 at first. **Click or tap** it to choose another emoji or an
image of your own, or to remove it. *Icon of the highlighted block* does the same in the menu of the block (its handle ⋮⋮)
and in the "/" menu while you write in the block: that is the way with the keyboard, and on a phone for a block without an
icon. An image is one of the icons uploaded on this server, as for the icon of a page.

Text files can't hold an image: exported as Markdown, such a block begins with 💡, and reads back as a highlighted block.
Without an icon it is a quote there. A page that comes from Nootion with one of its built-in icons shows 💡 in its place
and keeps the icon it had.

## Tasks: all your to-dos in one list

**Tasks**, in the sidebar under *Notifications*, lists every to-do still unchecked in the pages you can read, in all
your spaces and in the pages shared with you. To-dos are the checkboxes of the editor (type `[]` or choose *To-do
list* in the "/" menu); database rows keep their own filtered views.

- **By page** (the default) shows the to-dos page by page, the pages changed last first, in the order of each page.
- **By date** sorts them by the first date written in their line (`@friday`, `@2026-12-01`): *Overdue* (in red),
  *Today*, *Next 7 days*, *Later* and *No date*. Each to-do then says which page it is in.
- Filters: a **space**, **Mentioning me** (to-dos with your `@name`) and **With a date**.
- **Planned** leaves only the to-dos that have a date, repeat, or mention you or one of your groups, without the other
  boxes of your pages (the ingredients of a recipe, a packing list). It is off at first. Turned on, it is remembered on
  this device, holds for the **Tasks** widget too, and a line says how many others are still to do, with *Show all*. A
  to-do written under a planned one is only listed if it is planned itself. *Done lately* lists everything as before.
- **Check a box** in the list and it is checked in its page, for everyone who has it open, and kept in the page's
  history. A repeating to-do is there again on its next day, with its date moved, also when nobody has opened its page
  since; the page itself follows once somebody does.
- **Click the text** to open the page at that to-do: the page scrolls to it and shows it for a moment.
- **Done lately**, at the bottom, lists what was checked in the last 7 days, here or in the pages: uncheck one to put
  it back on the list.

You can only check the to-dos of pages you may edit; the others show a box you can't click. To-dos of templates and
of pages in the trash are not listed. The home page has a **Tasks** widget with the first to-dos (the dated ones
first) and a link to the whole list; add it to any page with *Tasks* in the "/" menu.

## Daily notes

Daily notes are **off until you turn them on**, so that nobody gets a sidebar entry they don't use: tick *Show daily
notes* in *My account › Appearance*, choose *Show daily notes* in the command palette, or turn them on from their card
in the guided tour. Turned off again, the entry and the shortcut go away; the notes already written stay where they
are.

Once on, **Today's note**, in the sidebar under *Quick capture*, opens the page of the day: *Friday, December 11, 2026*.
It is made the first time it is opened, under a **Journal** page at the top of your personal space, and opened again the
rest of the day. Ctrl+Alt+J (⌃⌥J on a Mac, or [keys of your own](#your-own-keyboard-shortcuts)) and *Open today's note*
in the command palette do the same.

- **Write anything**: it is an ordinary page, with its blocks, to-dos, dates and databases. Its title can be changed:
  the note stays the note of its day.
- **Previous note / Next note**, above the title, go to the nearest days that have a note, skipping the empty ones.
- **Choose a day** opens a calendar of the month, the days with a note marked with a dot. A click opens the note of
  that day, made if needed: a note for yesterday, or one prepared for a meeting next week. *Today* comes back to
  today's note.
- **A template**: at the bottom of the calendar, *New notes start from* picks one of your page templates (mark a page
  as a template in its menu). Each new note is then a copy of it, its icon and cover included. Notes already written
  don't change.
- Newer notes sit higher in the sidebar, under *Journal*, and the journal page links to each of them.

"Today" is the day on your device, wherever you are. Each person has their own journal; a note can be shared or moved
like any page, and a note in the trash is no longer the note of its day (opening that day makes a new one). Guests
have no journal.

## Reminders

Besides dates in pages ("@remind tomorrow 9am"), you can add reminders yourself. Open **Notifications** and choose **New
reminder**, or use **Remind me about this page…** in a page's menu in the sidebar, in the **⋯** menu at the top of the
page, or in the command palette. Choose when with the quick choices (in 1 hour, tomorrow at 9:00, next week at 9:00) or
**Pick a date and time…**. A reminder without a page puts a note with its text in your inbox. The reminders you added
can be changed and deleted, and the text of one that is already due can be changed without picking a new time; a
reminder that comes from a date in a page follows that date, so you change it there. Guests have no inbox, so they don't
get **New reminder**: they add a reminder from a page they can open, or from the feed.

Nobody sets a reminder for somebody else by editing a page. A reminder on a date belongs to whoever set it, and stays
theirs when others move its line or change its day. It goes with its date, and comes back when that is undone while the
page is still open. When somebody else restores an older version, or makes a template a page again, the dates come back
without the reminders of the others: each sets theirs anew. In the same way, a mention in a page is told as from the
person who wrote it, or who restored it, and as from someone when that isn't known any more, as in a copied page.

A template tells nobody. The people it mentions are told as soon as somebody makes a page or a row from it, as from that
person, also for the pages below it. A row that a routine, a form, a script or the AI assistant adds from the database's
default template is an exception: like a copied page, it tells them only when somebody changes its text, as from someone.

Quick capture (Ctrl+Alt+N) has an optional **Remind me** time too: the note goes to your inbox and a reminder about it
is added.

To get reminders as notifications on a phone or computer, open **Notifications** on each device and choose **Get
notifications on this device**. In a browser this needs HTTPS; on iPhone and iPad, Whispmind has to be on the home screen;
in the Android app it needs neither. Where a device can't show notifications, the page says why and what to do. In the
Android app, reminders come at their time, even without a connection, and mentions, replies and messages from routines
within about a quarter of an hour (see
[DESKTOP.md](DESKTOP.md#notifications-of-the-android-app)). [DEPLOYMENT.md](DEPLOYMENT.md#notifications) has the rest.

A reminder that is due has a **Later** button: in 1 hour, tomorrow at 9:00, next week at 9:00, or another date and time
up to a year ahead. It goes off again then, in the app and as a notification on your devices. The menu also works by
keyboard: the arrow keys go through the times, Enter takes one, Escape closes it. Editing a postponed reminder starts
from the time it was postponed to; changing only its text keeps that time.

Notices sent by [routines](ROUTINES.md) and buttons, and by Whispmind itself, appear in the feed of the
**Notifications** page next to mentions and replies, with a bell, a title, a text and their page. An entry about a page
has **Remind me later**, which makes a reminder about that page. A notice about one of your routines (it failed, it was
paused, a result waits for your OK) opens the routine's history instead.

## Start page

Your home page is the page of widgets that opens when you start Whispmind. You can open another page or a database
instead: open the menu of the page in the sidebar (right click, or the "..." button), or the **⋯** menu at the top of
the open page, and choose **Use as my start page** (also in the command palette). To go back, choose **Back to my
personal home** in the same places. Templates can't be a start page. If the page is moved to the trash, becomes a
template or you lose access to it, your personal home opens instead; the choice is kept and applies again once the page
is back. Guests have no start page.

## Template gallery

A page can start from a template: on an empty page, *Start from a template* offers the template pages of your spaces
and **More templates…**, which opens the gallery. *Template gallery* in the command palette (Ctrl+K) opens it too, to
make a new page at the top of a space (*Create in* chooses which one).

The gallery shows three kinds of templates, filtered on the left and found by the search box:

- **Ready-made**, written in your language: *Project tracking* (tasks on a board, a timeline, a checklist in each new
  task), *CRM* (contacts and deals through the stages of a sale, with amounts and follow-up dates), *Meeting notes*
  (one page per meeting, with an agenda, decisions and action items), *Wiki* (a home page, a guide for newcomers, a
  glossary and articles by category), *Journal* (an entry per day, with a mood and a few prompts), *Reading list*
  (books, articles and podcasts on a shelf, with ratings and notes), *Budget* (income and expenses by category, with
  totals and charts) and *Planning hub* (tasks, payments, appointments, and ideas and events, with reminders; see
  below). Each one comes with a few example rows, to see how it works and delete afterwards. A template made for teams
  and households alike is listed under Work and under Personal.
- **This server**: the templates administrators shared with everyone, whatever spaces they are in.
- **Your spaces**: the template pages you can read (mark a page as a template in its menu).

A click on a template shows what it holds (its subpages and databases, with their number of rows); *Use this template*
fills the empty page (its title is kept) or makes the new page, with every subpage, database, view, row template and
file. Using a template again makes a new copy: pages already made from it don't change.

A template can come with [**routines**](ROUTINES.md) for its databases (for ready-made templates and those of the
server, the details say how many). They belong to the person who uses the template, who alone may change them, and are
added **paused**: the gallery says how many were added that way. Check what each one does, then turn it on under
**Routines** in the database. Of a template page of a space, only the routines you may change come along; the gallery
says how many stayed behind. Duplicating a page, and applying a template to one, follow the same rule without saying so
(see [Copies and templates](ROUTINES.md#copies-and-templates)). Only a ready-made template used in the app keeps the
on/off state it was made with, and a routine with an [AI step](BUTTONS.md#ai-step) is added paused even then. A template
used through an API token, or asked for with `automations: "paused"`, is added paused too. When a guest uses a template,
the routines it brings can be changed by the database's editors as well: a member who saves or turns on one takes it
over, and it then runs with that member's rights. Their times and schedules follow your browser's time zone. A schedule
starts on the day you use the template, and one with a last day keeps its length.

### Planning hub

*Planning hub* is a ready-made template for a team or a household. It makes a dashboard and four linked databases:
Tasks, Payments, Appointments, and Ideas and events.

- The dashboard shows key figures (open and overdue tasks, open payments, payments due in 30 days), then side by side
  what is due soon, what is coming up in the next 14 days and the open payments, then the new ideas beside a chart of
  the open payments by category, and links to the databases. Paid payments and finished tasks are not listed as coming
  up. It uses the full width and is a [compact page](#compact-pages), so that it fits on the screen of a tablet held
  across. A hub made with an earlier version stays as it was.
- Columns that name a person (Assignee, Responsible, With) start with the person who adds the row. The sample rows
  name nobody, so using the template notifies no one.
- Reminders come on when you use the template in the app. They tell the people named in a row: the day before a task's
  deadline, three days before a payment is due and on the due day, and one hour before an appointment. A person who
  changes a row is not told about their own change.
- Other routines: tell a person when a task is given to them (not when a task is created with the person already
  set); stamp "Paid on" when a payment is marked Paid; create the next payment of a monthly, quarterly or yearly
  payment when it is marked Paid; add a planned idea to Appointments.
- A payment creates its next one once. The routine then writes the day into **Next one added on**, so setting it
  back to Open to correct something and marking it Paid again adds nothing. Clear that date if you deleted the next
  payment and want it created anew. A duplicated payment keeps the date too: clear it on the copy, or the copy does not
  repeat. "Paid on" keeps its date while a payment is set back to Open (a routine can't empty a cell): clear it by
  hand if you like; marking the payment Paid again writes that day's date.
- The next payment is counted from the previous due day, so a due day late in the month can move earlier after a
  shorter month (31 January, 28 February, 28 March). It goes to the person who used the template, since the
  Responsible column starts with the person who adds a row. A repeating payment with no due day creates no next
  payment.
- The routines that copy cells into a new row read them by column name, and follow a column you rename (see
  [Renaming a column](BUTTONS.md#renaming-a-column)). Renaming a choice keeps them working too.
- "Every Monday, add the weekly review" is added paused. Check it, then turn it on under **Routines** in Tasks.
- Two routines ask the AI and are added paused: "Weekly summary of open tasks" (Tasks), every Monday, and "Weekly: look
  for public events nearby" (Ideas and events). They notify the person they run as. Turning them on needs AI runs and AI
  in routines to be allowed, and the second also needs web search (see
  [AI_ASSISTANT.md](AI_ASSISTANT.md#settings-and-limits-of-ai-runs)). Before turning the second one on, replace the text
  in square brackets in its instructions with your town or area. What it finds is added as new ideas marked as
  suggested, 5 at most each time.
- Used with an API token, from an imported file or a server template, all routines are added paused (the gallery says
  how many).
- Rename the databases, columns and choices to suit you and delete the sample rows. The "Getting started" page begins
  with the first three steps and explains reminders on devices, calendar sync (`/google calendar`, or `/caldav` to
  follow a calendar by its address, typed on a page with text, such as the hub's first page, where you then choose the
  Appointments database) and the AI assistant.

### Template files

A template travels as a small `.whispmind-template.json` file, like colour themes:

- **Export**: *Export to a file* in the banner of a template page, or *Download the file* in the gallery for any
  template. The file holds the page, its subpages, its databases (columns, views, rows, row templates, routines) and its
  attached files (20 MB at most). People in cells, relations to databases outside the template and the fonts added on
  the server are left out, since they mean nothing elsewhere. The routines come along without what only works on this
  server or for its people: webhooks, links to open, people chosen by name, the pages and databases chosen for the AI to
  read, and the web pages named for it to read at every run are left out. A routine with a weather condition (a place is
  personal data) is left out, and so is one that names a page, column or database outside the template. Choices that
  were deleted, and a deleted view whose rows it rated, are taken out of a routine; one that looks for kinds of which
  none is left stays behind. The file holds only the routines you may change (see
  [Copies and templates](ROUTINES.md#copies-and-templates)), and none that belongs to no database. After the download of
  a template page, the app says how many routines aren't in the file. Your own routines without a database count too,
  where they add something to the template.
- **Import**: *Import a file* in the gallery makes a template page at the top of the chosen space, offered from then on
  like any template page of that space. Files exported by Nootion, the project Whispmind started from
  (`.nootion-template.json`), import the same way. A file may hold at most 120,000 blocks and pieces of text, in all its
  pages together, and fewer when many of them have several styles or settings. Its pages may hold some 7 million
  characters of text and addresses. A server that has more memory than 512 MB takes more, in proportion. A larger file is
  refused: divide it into several templates, or shorten its longest pages. Routines in the file are added paused. A file
  whose routines name anything outside the file, or carry webhooks, links to open, people chosen by name or weather
  conditions, is refused.

### Sharing a template with the whole server

Administrators see **Share with the whole server** in the banner of a template page: everyone then finds a copy of it
in the gallery, under *This server*, even without access to the page. Sharing it again (*Update the shared copy*)
replaces the copy with the page as it is now. The copy holds the same routines as an [exported file](#template-files), and
the app says after sharing how many aren't in it. A synced block from another page is in the copy only if everyone who may
edit the template can read it, as on a [public page](#synced-blocks-the-same-content-in-several-pages). A template that
was shared before Whispmind 6.2.4 keeps the copy made then, with such a block in it: press *Update the shared copy*, or
remove the template.

*Administration › Templates* lists these templates (renamed, given a description, downloaded or removed there), imports
template files for the whole server, and turns off the ready-made templates or the gallery itself. With the gallery
off, empty pages offer only the template pages of the spaces, as before.

## Page covers from photo libraries

*Add a cover* (or *Change cover*) opens the gallery (gradients, an upload, a link) and one tab per photo library the
server offers. Type a few words, press Enter, and click a photo: it becomes the cover, with its photographer credited
at the bottom ("Photo: Jane Doe · CC BY 2.0 · Openverse"), as each library requires.

- **Openverse** (photos under free licences) needs no key, but is off until an administrator turns it on in
  *Administration › Cover images*: by default the server contacts no photo library. Photos whose licence forbids
  commercial use are left out, unless an administrator allows them.
- **Unsplash** and **Pexels** appear once an administrator saves a key of their own in *Administration › Cover
  images* (free keys, created on unsplash.com/developers and pexels.com/api). Searches go through the server: the
  keys never reach browsers.
- Photos from Openverse and Pexels, and pasted links, are **copied into the page's files**: the cover shows without a
  connection (desktop app, offline mode). Unsplash photos stay links, because Unsplash's API rules ask to show them
  from its servers: they need a connection.
- A cover's file stays among the page's files when the cover is removed or replaced, so that it can be chosen again.
  Once nothing shows it any more, it is deleted 7 days later, like the file of a deleted block (see
  [Deleting a file](#deleting-a-file)), unless an administrator turned that off. Versions of a page don't keep its
  cover: the trash does, so a cover stays with its page there.

![The cover picker searching Openverse](screenshots/cover-search.png)

## Fonts of pages

The **⋯** menu of a page has its font at the top: tiles showing "Ag" in each one. **Default** follows the server's font;
**Sans**, **Serif** and **Mono** are built in, and the fonts added by administrators come after them. The choice is the
page's own: everyone sees it, on public links too, and the desktop app keeps it. Code blocks keep their monospaced
font. A database page keeps the interface's font.

Administrators set the default font of every page, and add fonts, in *Administration › Fonts*:

- **Import a font file**: WOFF2, WOFF, TTF or OTF, up to 5 MB. It is named after its file (rename it in the list).
  One file per font: a variable font holds every weight, otherwise bold is drawn by the browser. Check that the
  font's licence allows its use on a website. The files are kept in the data folder (`fonts/`) and in backups.
- **A font installed on the computers** (Calibri, Aptos…): only its name. Readers who don't have it see Sans.

When a font is removed, the pages that used it, and the server's default if it was this one, go back to the
default font.

![Choosing the font of a page](screenshots/page-fonts.png)

## Compact pages

**Compact**, beside **Full width** in a page's **⋯** menu and in the command palette, makes a page show more at one
look, for a dashboard on a tablet for example. It is off for a new page. Like the full width, it is stored with the
page, for everyone who opens it, and whoever may edit the page can change it, also while the page is locked. It goes
with the page into a copy, a template, a public link and the desktop app.

On a compact page:

- The icon and the title share one line, in the size of a second-level heading. *Add icon* and *Add a cover* are in
  the **⋯** menu while the page has none.
- The space between blocks, headings and columns is about half as large, and the page ends without an empty band.
- Values, database rows, upcoming events, charts and tasks are lower, with text of 13 pixels or more. On a touch
  screen, what you press there stays 40 pixels high.
- **Upcoming events** writes its days short, shows the first five events and lists the rest when you press *N more*;
  *Collapse* folds them up again. In a narrow column a color, and the text shown when you point at an event, say which
  database it comes from.
- On a window between 640 and 900 pixels wide (a tablet held upright), three or more columns stand two by two. Three that
  [stay side by side on a phone](#columns-on-a-phone) do so here too.

The [planning hub](#planning-hub) is such a page. A page of yours becomes one like it with **Full width** and
**Compact** turned on and its blocks side by side in columns.

## Colour themes

Besides Light, Dark and System, everyone can make **colour themes** of their own in **My account › Themes**:

- **New theme** starts from one of six ready-made themes (Sepia, Mint, Lavender, Midnight, Forest, Plum) or from the
  default colours. A theme is three colours, a **background**, a **text** colour and an **accent**, on a **light or
  dark base** (shadows and the browser's own controls, such as scrollbars and date pickers, follow the base). Borders,
  hovers, grey text and the shades of the accent all come from these three colours.
- The whole page shows the theme while it is being changed; *Cancel* puts the previous one back.
- Themes are saved on the account, so they are there on every device; the theme **in use** is chosen on each device,
  and applies at once on the next visit. Choosing Light, Dark or System again (in My account or in the command
  palette) goes back to the default colours.
- **Export to a file** saves a theme as a small `.whispmind-theme.json` file; **Import a theme** reads one (or
  several), to share themes with other people or other servers.

Printing stays on white paper, whatever the theme. *My account* has a menu on the left (a row of tabs on phones) to go
straight to each of its sections. It is one page that the menu scrolls; in Administration the same menu opens each
section on a page of its own.

**My account › Where you are signed in** lists the devices you are signed in on, this one first: the kind of device, since
when, and when it last opened Whispmind. **Sign out** ends one of them, and **Sign out everywhere else** all but this one, at
once and without a new password. They also get no more notifications. See
[DEPLOYMENT.md](DEPLOYMENT.md#how-long-a-sign-in-lasts) for what stays on a lost device.

## Restoring one block from the history

The history (the clock at the top of a page, on a phone in its **⋯** menu) shows what changed in each version: added blocks in green, removed or
changed ones struck through in red. Pointing at a red block shows a button that puts that block alone back into the
page, without going back on the rest of it:

- **Restore this block**, for a deleted paragraph, heading, list item, image…: it goes back next to the nearest block
  around it that is still in the page (a list item goes back into its list).
- **Go back to this text**, for a block that was changed: the older wording takes the place of the new one, when the
  new one is still in the page (it keeps its anchor, so links to it still work).

Nothing is lost: the page as it was before is kept as a version, and a block already back in the page isn't added
twice. It needs edit rights, and an unlocked page. The button can be turned off in **My account › Appearance**
("Restore this block" in the history); restoring a whole version stays available either way.

## Reading and annotating PDFs

A PDF attached to a page shows its pages right there, one at a time, with arrows to turn them. Clicking it opens it on
the whole screen, to scroll through all its pages and zoom in or out, between 50 % and 300 %: with the − and +
buttons, or with two fingers on a touch screen (the spot between the fingers stays in place). On a phone, the
percentage and the arrows to the previous and next page are left out to make room: the pages scroll with a finger. A
PDF is read when it comes near the screen: a page with many PDFs reads those around what is shown, a few at a time,
not all of them at once.

In the full-screen view, select words to:

- **highlight** them in yellow, green, blue or pink;
- **comment** on them: the comment starts a thread in the page's comments, like a comment on a passage of text, with
  the name of the file and its page; mentions and replies work the same way. For a PDF in a synced block, the thread
  goes to the comments of the page the block was made in, wherever the block is shown;
- **quote** them in another page: the words are added at its end in a quote, with a link ("file.pdf, p. 3") that
  opens the file on that passage. Quoting takes the right to edit that page, and it can't be locked.

The highlights are listed beside the file, by page, with their comments. Clicking one goes to it; its menu changes its
colour, copies it as a quote to paste anywhere, or deletes it.

- **Who does what**: everyone who can read the page sees its highlights. Highlighting takes the right to comment. A
  highlight is recoloured or deleted by its author while they may still comment, and by any editor of the page,
  whoever made it.
- **The words of a highlight** are the ones its author selected, sent by their browser: Whispmind doesn't check them
  against the file. A quote or a comment repeats them as they were highlighted.
- **Limits**: a file keeps at most 2,000 highlights, and a person at most 500 in one file. A highlight keeps up to
  1,000 characters of words and covers at most 50 areas, about one per line (a longer selection is covered by fewer,
  larger areas). A file holds at most 20,000 highlighted areas, and one of its pages 2,000. Adding, recolouring,
  deleting and quoting highlights are each limited to 120 requests a minute from one address.
- **What stays with the file**: highlights belong to the file attached to that page. Duplicating the page, or making a
  page from it as a template, copies the file without its highlights; exports (Markdown, template files) and the
  desktop app's offline copy of a space don't carry them. Full server backups keep them, with the rest of the
  database. Deleting the file deletes its highlights; comments on them stay, with their words.
- The editors of a page can hide the pages of a PDF (the eye at its top right), leaving its name and size. Showing the
  pages can be turned off for yourself in **My account › Appearance**. Public pages, mini-sites, rows shown inside a
  database and the page history keep a link to download the file, also inside the synced blocks they show.
- **Renaming**: a PDF keeps the name its file had on the computer it came from. The editors of the page it is attached
  to rename it with the pencil next to its name, in the block or in the full-screen view, while that page isn't
  locked: **Enter** saves, **Escape** cancels, and a name that is empty or only spaces is refused. The extension
  (.pdf) stays, added back when left out. The new name is the one the file downloads under, and the title of the
  blocks that show it, in every page you can edit that isn't locked (a block whose title was changed by hand keeps
  it). Links to the file keep working: it is the same file. A space kept in sync with the desktop app gets the new
  name on the other side too; renamed on both sides, the file keeps the name given last.
- The highlights and the viewer are part of the web interface: API tokens can't read, make or change highlights, nor
  start a comment thread on one. The page's comments still tell them which file and page a thread is about (see
  [API.md](API.md#files)).

## Audio block

`/audio` adds an audio block: **Upload an audio file** (or a cloud drive's button, when a plugin offers one) puts a
sound in it, and it plays in the page: play/pause, seek, time and volume from the browser's player, the **1×** button
for the speed (1.25×, 1.5×, 1.75×, 2×, 0.75×, then back to 1×), and a button to download the file. A sound dropped,
pasted or uploaded in a page lands in an audio block, as an image or a video does; sounds already in a file block play
there too. A cloud drive is asked for sounds only (the Nextcloud picker dims the other files); a file picked from a
drive that offers every file and is not a sound goes under the block as an ordinary file.

Formats: MP3, M4A (AAC), WAV, OGG, Opus, AAC and FLAC, whatever name the browser gives them (`audio/x-m4a`,
`audio/x-wav`…). A sound sent without a type, or kept without one from before, is recognized by the end of its name.
They are served inline, by parts (Range), so that a long recording starts at once and can be played from any point.
Imports turn audio blocks of other tools, `<audio>` tags and sounds linked alone on their line (Markdown) into audio
blocks; the Markdown export writes them back as a link to the file (`[🎧 name](file)`). Public pages and mini-sites
play the sound through their link.

## Deleting a file

Deleting a block leaves its file on the server, so that undoing, an older version of the page or **Restore this
block** finds it again. To remove the file itself, choose **Delete file** in the menu of an image, video, PDF, audio or
file block (the dots on its left), or the crossed-out file next to a file in a database cell, and confirm: the file is
deleted for good along with the block, or taken out of the cell. It takes the right to edit the page, and the page the
file was uploaded to when that is another one; neither may be locked. Guests can't delete files.

It is refused while anything else still shows the file: another page, a page or a row in the trash, a cover or an
icon, a template, a comment, a mini-site's image… The message names the pages you can see; the others are only
counted. Older versions of pages don't count: they show the file missing afterwards. Nor do people's
conversations with the AI assistant, or the work it did in steps. In the desktop app, the files of a space kept in sync
with a server are deleted on the server, and the app follows. Each deletion is in the activity log. While a backup or an
export is being written, the deleted file is kept until it is done.

**Files nothing shows any more** (blocks deleted, cells emptied, covers removed or replaced, images dropped before they
were placed, files uploaded through the API or MCP and never placed in a page) are deleted on their own: the server
looks for them a minute after it starts, then every 6 hours, and deletes those still unused 7 days later. A file stays as long as something may bring it back or show it: an older
version of a page (and so **Restore this block**), a page or a row in the trash, a template (row templates too), a
synced block, a comment, a highlight of a PDF, an import that may be repeated (images from addresses, Notion), a
mini-site, the data of a plugin, or what the AI assistant worked out in steps. Pages being edited count as they are on
screen. Nothing is deleted while a backup or an export reads the files, nor while a plugin that didn't come with
Whispmind is installed or has left data behind: the files are then only noted. The server can't see the copies devices
keep offline: a block put back after more than 7 days offline shows its file missing, unless an older version of the
page still kept the file. An administrator can turn this off in **Administration › Security**: files then stay until
someone deletes them.

## The bar at the top of a page on a narrow screen

On a phone, and on a tablet beside the sidebar, the bar at the top of a page keeps the way back to the page above, the name of
the page, a sign while you are offline or changes wait to be sent, the comments and the **⋯** menu. What it has no room for is
in that menu, with its words: sharing, the star of the favorites and the history at its top, *Move to trash* at its end, and
below that whether the page is locked, what you may do with it and when it was last edited.

The sidebar can make room, on a tablet as on a computer: **«** at its top (or `Ctrl+\`, `⌘\` on a Mac, or [keys of your
own](#your-own-keyboard-shortcuts)) puts it away, and **☰** in the same corner of the window brings it back. With a
mouse on **☰** it only shows until you leave it.

## Locking a page or a database

A reference page (a procedure, a contract, a checklist used by everyone) can be changed by accident. Lock it: in the
page's **⋯** menu, turn on **Lock page** (or *Lock database*), or type "lock" in the command palette.

- A locked page shows a **Locked** padlock at the top. Its content, title, icon and cover are read-only for
  everyone, you included, until someone unlocks it.
- Anyone who can edit the page can unlock it: click the padlock, or turn the switch off in the menu. The lock
  prevents mistakes; it is not a permission (sharing decides who can edit).
- A **locked database** keeps its columns, views (filters, sorts, groups, widths) and row templates as they are,
  and shows the padlock beside its view tabs, also where it is shown inside another page. Its rows can still be
  added, filled in and deleted; only existing choices can be picked in a select column.
- A row opened as a page can be locked on its own: its cells and content are then read-only.
- Comments, favourites, sharing, moving and exporting still work on a locked page. Its to-dos show in **Tasks** but
  can't be checked from there. A version from the history is restored once the page is unlocked.
- People who have the page open see it switch to read-only (or back) at once.

The server refuses the changes too, not only the interface: the API answers `423 Locked`, and the live editor opens
the page read-only. The lock travels with the desktop app's sync like the page's other settings.

## Linked views: a database shown in another page

A **linked view** shows a database that lives elsewhere, inside any page, with filters, sorts and views of its own.
Typical use: one "Tasks" database, and in each project page a view of it showing only that project's tasks.

- Type **/linked view** (or *Linked view* in the "/" menu), then pick the database in the list that appears.
- The view starts as a copy of the database's first view. Filter, sort, group, hide columns or add views (board,
  calendar, timeline…) as usual: it changes only this block, never the database's own views or other linked views.
- Rows are the database's: adding, editing or deleting a row here does it in the database, for everyone.
- The title (with a link icon) is the database's and opens it. Renaming happens in the database itself.
- Who sees what doesn't change: someone who can't read the database sees a notice instead. The editors of the page
  may change the linked view's views even if they can only read the database; its rows stay read-only for them.
- Deleting the block removes its views after 30 days, so that undo or the page's history bring it back intact.
  Duplicating the page, or making pages from a template, copies the linked view with its filters.
- A linked view's views belong to its page: locking the database doesn't freeze them, locking the page does.

## Synced blocks: the same content in several pages

A **synced block** shows the same blocks in several pages: a notice, a checklist, a list of contacts written once and
kept up to date everywhere. Editing it in any page changes it in all of them, live.

- In a block's menu (the dots left of it), **Turn into synced block** (*Synchroniser ce bloc* in French) turns that block into a
  synced block in place. A list item takes its whole list with it.
- **Copy synced block**, in the block's menu or in the bar that appears when the mouse is over it, copies it: paste
  it in another page and both copies show the same content. Copying it with the keyboard (select it with its dots,
  then Ctrl+C) works too.
- **/synced** (or *Synced block* in the "/" menu) makes a new, empty synced block, or shows one already used
  elsewhere: the list shows the start of each one and the page it comes from, and can be searched.
- A synced block has a thin orange frame when the mouse is over it, and its bar says **Synced in 3 pages**: a click
  lists those pages, the one it lives in marked "original".
- Removing a copy leaves the others as they are. **Unsync** turns one copy into ordinary blocks, with the content it
  had; the other copies stay synced.
- Its content lives in the page where it was made: someone who can read the page showing it but not that page sees
  "Deleted or not shared with you" instead. While that page is in the trash, the copies elsewhere
  [say so](#the-trash-and-links-to-what-is-in-it).
- Inside a synced block, the "/" menu has everything except new subpages, databases and synced blocks.
- Search finds the words of a synced block and leads to the page where it lives; a link inside it counts as a link
  from that page. Exports, public pages and the Markdown of the API write its content in each page that shows it.
  Duplicating a page, or making one from a template, copies the synced blocks made in it as new ones; what copies leave
  out is said below. Synced blocks work offline and with the desktop app like any page.
- A public page, a mini-site and a template shared with the whole server show a block that lives in another page only if
  everyone who may edit the public page can read that other page, and so can whoever made the link (their account must
  not be disabled, see [Public links](#public-links-password-and-end-date)). When a synced block shows another one,
  those who may edit the first must be able to read the second as well. Else visitors see "No access to this content".
  To publish the block, share the page where it lives, for reading, with all who may edit the public page. A block made
  in the published page, or in one of its published subpages, is always shown. **Share** says how many blocks the
  visitors of a public link don't see, and why.
- A page or a row made from a template, and a copy of a page or a row, leaves out a block of another page when somebody
  who may edit the original can neither read that block nor edit the place the copy goes to: "No access to this content"
  stands there instead. Otherwise that person could put a block they can't read into a template, and read it once you
  publish what you made from it. Copies made before Whispmind 6.2.4 still hold such blocks, so look through a page that
  others wrote a part of before you publish it.
- A block made in the copied page, or below it, is copied with its own text, and only the blocks of other pages that it
  shows are left out in this way. It is missing itself only in the copy of a subpage that is shared, for editing, with
  somebody who can't read the page where the block was made, or another block that it still shows in the copy.
- The import from other tools keeps synced blocks synced: the original and its copies become one synced block. A copy
  whose original was left out of the import becomes the original.

## Blocks indented under another block

A page can hold blocks that are indented under another one: a paragraph or a heading with what belongs to it below, a
little further in. You can't make them here yet, with a key or from a menu. They come with pages imported from other
tools (the import with a token and HTML files), and with a data folder of Nootion 6.3.0. Whispmind shows them with their
indentation, also on public pages and in the page history, finds their words in the search and keeps them on saving, in
copies, in templates and in the sync. To take one out, drag it by its dots to another place; the dots of the block above
them move it with all of them. In Markdown they follow the block above without an indentation, as Markdown has none for
paragraphs.

## Blocks that the app doesn't know

A page may hold a block that your app can't show: one of a plugin that isn't installed on this server, or one of a newer
version of Whispmind. It stays in the page as it is, for everybody. In its place a frame says so, with what is written
in the block when there is something. You can go on writing around it, and move, copy or delete it like any block of the
page. When the plugin was installed after you opened the app, its block takes the place of the frame after a moment, or
once you reload the page. A block in such a frame can't be pasted into another page that has none of its kind: a message
says so, and nothing is pasted. If you cut the block out, undo that in the page it comes from, or bring it back from that
page's history. A block of a plugin can be dragged by its handle onto a link to the other page instead.

- When a part of a page can't be shown even so, the line above the page says it, and the page can't be edited there.
- A browser tab that was opened before the server was updated may be too old for a page with a new kind of block. The page
  then says "This page has blocks that need a newer version of the app", with **Reload** beside it. What you had
  typed there is kept on the device and comes along. All other pages go on working in that tab. The Android app shows the
  same.
- A tab from before version 6.3.0 can't say this. On such a page (at first only those with [indented
  blocks](#blocks-indented-under-another-block)) it says that it is connecting again or offline: reload it. What you typed
  there is kept on the device too, also when you opened the page in another tab meanwhile. When only a synced block in the
  page holds one, such a tab says nothing at all, and what you type in that block reaches the others once the tab is
  reloaded. So reload all open tabs after the update.

## Page graph

The **Graph** page (in the sidebar, or from the command palette) shows the pages of your spaces as dots, with a line
for each link or mention between them and a dotted line from a page to its subpages. Hover a dot to see its links,
click it to open the page, scroll to zoom and drag to move. Three boxes above it choose what it shows:

- **Subpages**: the dotted lines between a page and its subpages.
- **Pages without links**: the pages that nothing links to and that link to nothing.
- **Database rows** (off by default): the rows of your databases, as orange dots. Each row is tied to its database by
  a dotted line, which stays when subpages are hidden; the subpages of a row hang from it, mentions of a row link to
  it, and a relation cell links the two rows it joins.

Under them, filters narrow it down (they are kept in the page's address, so a filtered graph can be bookmarked):

- **Space**: only the pages of one space.
- **Tag**: a choice of a select or multi-select column of one of your databases (*Reading › Theme: Science*). Only
  the rows with that tag remain, with the pages they link to or that mention them; the database itself is left out,
  so that its other rows don't come along. Choosing a tag shows the rows.
- **Local graph**: right-click a dot (long press on a phone), or choose *Local graph* in the "…" menu of a page, in
  its menu in the sidebar or in the command palette, to see only the pages around it, 1, 2 or 3 links away. The page
  is circled in blue; the cross goes back to the whole graph.

*Local graph* in the menus can be turned off in My account › Appearance, or from the command palette.

The graph only shows the pages and rows you can open. The [API](API.md) gives the same graph with
`GET /api/pages/graph` (`?rows=1` for the rows, each with its `tags`).

## Command palette (Ctrl+K)

**Ctrl+K** (⌘K on a Mac, or [keys of your own](#your-own-keyboard-shortcuts)), or *Search* in the sidebar, opens one box
for both finding pages and doing things.

- With nothing typed, it lists the actions you used last, then your **saved searches**.
- Typing finds pages (see below) and, above them, the **actions** whose name matches: new page or database (in the open
  page's space or another one), quick capture, add a subpage, go to Home, Notifications, Tasks, All pages, Graph, Trash,
  My account or Administration, change the theme or the language, and the open page's own actions (share, favorite,
  comments, history, full width, compact, duplicate, move to, copy link, export, print, remind me about this page, use
  as my start page).
- Start with **>** to list actions only.
- **↑ ↓** choose, **Enter** opens the page or runs the action, **Esc** closes.

Matching ignores accents and case (also the dot of the Turkish i and the hamza of Arabic letters), and the actions used
most recently come first. Actions you can't do (editing a read-only page, for example) are not listed.

The browser's **Back** and **Forward** show a page again at the place where you left it, and so does a tab of the open
pages, and a row opened beside its page, until the app is reloaded or closed. With a picture, a PDF, the page history, the
search, the template gallery or an empty quick capture open, Back closes only that, and the page stays. The sidebar unfolds
down to the page that opens, and the pages you unfold there yourself stay so on this device, also after a reload, until you
sign out. So do the sections you fold by a click on their name: *Favorites*, each space and *Shared with me*.

### Your own keyboard shortcuts

**My account › Keyboard shortcuts** has the keys for the search, the sidebar, today's note (once daily notes are on) and quick
capture. Press the keys of one, then the new ones: Ctrl, Alt or ⌘ with another key, or an F key. Delete leaves it without any, and
the arrow beside it brings the usual ones back. Keys that the editor or the browser uses can't be given, nor what AltGr, or Option
on a Mac, types by itself. They belong to your account, and are not offered on a phone.

## Search

Search looks in page titles and content, in attached files (PDF, images and scans, text files), and in the
**values of databases**: searching "Dupont" also finds the invoice whose "Customer" cell says Dupont. Such a result
shows the database and the row ("Invoices › INV-12"), with the matching cells under it ("Customer: Dupont · Status:
Paid"). Text, number, select, status, person, link, e-mail, phone, file and ID columns are searched.

Every word has to appear, in any order; of the last one the beginning is enough. Words in quotation marks (`"opening hours"`,
also „…“, “…” and «…») have to stand together in that order, each whole. The search of a mini-site works the same way.

### Filters

The filters under the search box narrow the results. They can be combined:

| Filter | What it keeps |
| --- | --- |
| Space | Pages of one space (shown when you belong to several). |
| Type | Pages, databases, database rows or files. |
| Database | Rows of one database. |
| Author | Pages created by you, or by someone else. |
| Edited | Pages changed in the last 24 hours, 7 days, 30 days or 12 months. |

With filters and no words, the latest changed pages that match are listed, for example "the rows of Invoices
changed in the last 7 days". The **×** at the end clears every filter.

### Saved searches

Once words or filters are set, **Save** (the bookmark next to the search box) keeps the search under a name. Saved
searches are listed when the box is empty: choose one to run it again, or remove it with its **×**. Each person has
their own.

The REST API (`GET /api/search`) and the MCP server's search take the same filters: see [API.md](API.md).

## Value block: one figure of a database

The Value block (`/value`) shows one figure of a database, large, for a dashboard or a KPI. In its settings (the gear
that shows on the tile), choose the database, then one of two modes:

- **Calculation**: a calculation over the rows of a view, the same ones as a table's footer (number of rows, sum,
  average, median, minimum, maximum, % checked…). The view's filters apply, so "open invoices" is a view of the
  database with that filter. **Divide by another calculation** shows a ratio of two calculations over the same rows
  (hours per task, share of rows checked), and **Format** shows the figure as the property does, as a plain number
  or as a percentage.
- **One row**: the value of one property of one row, a formula or a rollup included.

Each tile has a label, an icon, three sizes and a color. **Color by value** sets the color by thresholds, for example
red below 0 and green from 1,000: the first rule met applies, and text values work with = and ≠.

With a date column, a calculation also draws a small curve under the figure, one point per day, week, month, quarter
or year, and the change since the previous period, in green or red. Each point is computed as the figure is: divided
by the same calculation over the rows of its period, in the same format. Tick **Running total** for a balance rather
than a total per period, and **A fall is good news** for expenses or open tickets. Tiles follow the database as rows
change.

A calculation uses all the rows the view's filters keep (a row limit only changes what a table draws). The tile shows
a dash, not 0, when the view has no row or a ratio's divisor is 0, and says that the value is unavailable, instead of
showing a number, when the view or the property is gone, when a relation filter cannot be evaluated offline or when a
computed value is not ready. Thresholds read the number as shown (25 for 25 %).

A page shared by a public link shows no value tile, like the other database widgets.

The Value block replaces the stat tile of earlier versions, which the `/` menu no longer offers. Pages that hold a
stat tile keep it: it shows as a Value block with the same figure (the same view, calculation, divisor, format and
label), and becomes one when its settings are opened.

Charts take the same settings for their groups: the sum, average, minimum or maximum of the measured column, dates
grouped by day, week, month, quarter or year, and a running total for bars, columns and lines.

## Upcoming events block

The **Upcoming events** block lists the dated rows of one or several databases for the next 7, 14, 30 or 90 days,
soonest first, each with its time and database. Choose the databases, and each one's date column, in the block's
settings. A row whose status is in the *Done* group (a finished task, a paid payment) is left out; in a database with
several status columns, the first one counts. A database without a status column lists all its dated rows.

## Database rows block

The **Database rows** block lists the first rows of a database view, for example your open to-dos on a home page.
Besides each row's title (and a checkbox column, which you can tick from the block), it can show up to three more
properties after each title, in the order you choose: open the block's settings, then use **Add a column** under
**Extra columns**. Values are shown read-only; click a row to open it and edit. The title and button columns can't be
chosen. If a chosen property is deleted from the database, the block leaves that column out. Pointing the block at
another database clears the extra columns.

## Printing and saving as PDF

Choose **Print / Save as PDF** in the page menu (**…** at the top right), or press **Ctrl+P** (⌘P). Only the page is
printed: no sidebar, buttons or handles, on white even with the dark theme.

- Toggles are printed open, and databases print all their rows (not only the first ones loaded), in the view shown. A view
  with a limit of rows prints those, and says how many there are.
- A table of a database is as wide as the sheet, upright or across, whatever its columns have on the screen, and also when
  you print from a phone. Its letters get smaller, down to 7.5 pt. With more columns than that has room for, each row goes
  on in a second line, and so do the names of the columns above. The names stand at the top of every sheet.
- Rows, cards, days of a calendar, pictures, quotes, highlighted blocks and code are not cut across two sheets, unless one
  is higher than a sheet. Columns side by side go on beside each other on the next sheet.
- Long lines of code are wrapped.
- **New sheet before**: nothing, each heading 1, or each heading 1 and 2.
- **Write the address of links**: the address is printed after each link, for a paper copy.

Thousands of rows take the browser a while: about 15 seconds for 5,000 rows of six columns, which fill some 170 sheets.

To get a PDF, choose **Save as PDF** as the printer in the browser's print window. The PDF is made by the browser,
so nothing more runs on the server.

## Guests

To share a page with someone outside the team, without giving them access to the rest, open **Share** › **Invite a
guest**, type their e-mail address and choose what they may do: **Can view**, **Can comment** or **Can edit**
(never full access: a guest doesn't manage a page). They get an e-mail with a link valid 7 days; without e-mail set
up on the server, or to send it another way, copy the link shown. If the address already has an account, the page is
simply shared with it.

Until the person has made their account, the invitation shows in the share window as *Invitation pending*, with ✕ to
cancel it; inviting the same address again sends a new link. The link works only while the person who sent it still
manages the page (full access) and has an account that isn't disabled, and while the page isn't in the trash.

A guest signs in like anyone, but only sees the pages shared with them and their subpages, listed under **Shared
with me**, which is their home. They have no personal space and no shared spaces, no inbox, tasks, library or
graph; in the people lists (sharing, mentions, person columns) they only see the people the page is shared with, and
they can't make API tokens, connect apps, import, nor share or publish a page or a form. With **Can edit** they write in
the page and add subpages to it. Several pages can be shared with the same guest, from each page's share window.
Plugin blocks work for them as for anyone with the same access (maps, embeds, test runs, and the AI assistant when an
administrator lets guests use it); the plugins that connect a person's own account elsewhere (Google Calendar,
CalDAV, Nextcloud) are for members only.

Administrators see guests apart, in **Administration › Guests**, with the pages each one sees. **Make a member**
gives the person a personal space and lets them be added to spaces; the pages shared with them stay shared. The same
section has **Allow guests**: turned off, nobody can invite a guest, pending invitations stop working and guests can't
sign in, until it is turned on again.

## Groups of people

A group is a set of people (*Marketing*, *Accounting*, *Team A*…) to share with all at once. Groups are made by
administrators in **Administration › Groups**: type a name, **Create the group**, then open it to add people with
**Add someone…** or take them out with ✕. The same place renames or deletes a group and shows what it opens (its
spaces and pages, with the access). Guests are never in a group.

- **A shared space**: in the space's settings, the list under **Members** offers the groups after the people. A
  group is given the role *Editor*, *Commenter* or *Viewer*, never *Owner* (owners are named one by one). Everyone in
  the group then sees the space in their sidebar, with that role.
- **A page**: in **Share**, pick the group in the same list as people and choose the access. Its subpages are shared
  too, as for a person; the group shows with its number of members.
- **Mentions**: type `@` and the group's name in a page; everyone in the group who can read the page gets a
  notification (*Boris mentioned Marketing in…*), and a to-do with `@Marketing` shows in their **Tasks** when they
  filter on those mentioning them.

Someone's access is the best of their own and their groups': in a space as *Viewer* and in a group that edits it,
they edit. Someone added to a group later gets its access at once; someone taken out loses it (unless the space or
page is shared with them otherwise). Deleting a group closes what it opened, nothing else. Someone in a space only
through a group leaves it by leaving the group, so **Leave the space** asks an administrator to do it.

With SCIM (see [SSO.md](SSO.md)), the company's directory can make and fill groups itself; they are marked *From the
directory* in Administration.

## Public links: password and end date

**Share** › **Public link** gives an address anyone can open without an account, read-only. Under the address, two
options protect it:

- **Ask for a password**: type a password (at least 4 characters) and save. Visitors first see a small page asking
  for it; once typed, their browser remembers it for 12 hours, for this link only (the page, its subpages, its files
  and its databases). Changing the password asks every visitor again; unticking the box opens the link to anyone
  who has the address. The password is never shown again, only that there is one.
- **Stops working**: never, after 1, 7 or 30 days, or on a date (the end of that day). After the end, the address
  shows "This link has expired" and nothing of the page. In the share window the address is greyed and struck
  through, with **Extend by 7 days**; any other choice in the list works too. The address stays the same, so it
  works again as soon as it is extended.

A link belongs to whoever made it: [synced blocks](#synced-blocks-the-same-content-in-several-pages) of other pages are
published with that person's access. Once their account is disabled or deleted, the link goes on without such blocks. It
then passes to the next person who changes one of its settings, or one of its mini-site, and keeps its address, its
password, its end date and its mini-site. To take it over without changing anything, untick **Include subpages** and
tick it again; for a mini-site, change its title and change it back.

It doesn't pass on when the page, or one of its subpages, shows a block of another page that the disabled account
couldn't read: that person may have put it there, and it would be public at an address they know. Nor does it when the
account is deleted and there is any block of another page, as nobody knows then what it could read. Look through the
pages and remove the blocks that shouldn't be public. With a disabled account, change a setting again once none is left
that it couldn't read. Otherwise turn the public link off and on again: the new link is yours, at a new address and
without the old password, end date and mini-site, and it shows the blocks that you and all who may edit the page can
read.

Wrong passwords are limited to 10 a minute for each link, whoever types them. The answers of a protected link are not
kept in the browser's offline copy.

Public forms of buttons have the same two options, under their address (see [BUTTONS.md](BUTTONS.md#public-link)).

## Mini-sites

Under the public link, **Publish as a mini-site** turns the page and its subpages into a small website, for
documentation, a public wiki or a portfolio:

- the site's name (and the server's logo, when administrators gave it one) above a search box and the list of its
  pages, which stays on the side, and goes into a menu on phones;
- a trail of the pages above the one shown, and the previous and next pages at the bottom, in reading order;
- a search box (**/** or Ctrl+K goes to it) over the titles and text of the site's pages as visitors see them, never
  over other pages, the titles of private pages that these link to, the values of database rows, nor the text of
  [synced blocks](#synced-blocks-the-same-content-in-several-pages);
- the site's own **colour**, over the buttons, links and selections, and a **title** and **description** for the
  browser tab and for the cards that chats and social networks show when the address is shared;
- a **preview image** for those cards: an image chosen for the site, or else the page's cover;
- a **domain of its own** (`docs.example.org`), when administrators allow them: point that name at the server
  (a CNAME record) and have the reverse proxy forward it to Whispmind, with its HTTPS certificate. That domain then only
  shows the site, its pages at `/<page id>`; the public link keeps working too.

The site keeps the public link's password and end date: behind a password, shared-address cards only say the site's
name. **Administration › Mini-sites** lists the sites of the server and turns sites, or domains of their own, off;
sites turned off show as plain public pages.
