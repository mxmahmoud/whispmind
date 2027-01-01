# Routines

A **routine** is something Whispmind does by itself: at set times, before a date, when something changes in a database,
when certain weather is forecast, or when you start it. It sends a message, gives a task to the AI, or runs steps you
have set. Routines were called automations before; the API still calls them that, under `/api/automations`.

Each routine belongs to one person, its **owner**. It runs with the owner's rights at that moment, and never reads or
changes more than the owner can.

- [What a routine can do](#what-a-routine-can-do)
- [Where routines are](#where-routines-are)
- [Setting one up](#setting-one-up): [when](#when), [what it does](#what-it-does), [what it may
  read](#what-it-may-read), [where the result goes](#where-the-result-goes), [entries of each
  kind](#entries-of-each-kind-and-no-doubles), [ratings](#ratings), [who is told](#who-is-told),
  [permissions](#permissions), [more options](#more-options)
- [Saving, trying and turning on](#saving-trying-and-turning-on)
- [Results that wait for your OK](#results-that-wait-for-your-ok)
- [History](#history)
- [Who may do what](#who-may-do-what)
- [Copies and templates](#copies-and-templates)
- [Limits](#limits)
- [What a routine can't do](#what-a-routine-cant-do)

The steps, their values and formulas, the conditions and the AI step are described in
[BUTTONS.md](BUTTONS.md#routines), the requests in [API.md](API.md#automations).

## What a routine can do

| You want | How | Kind |
| --- | --- | --- |
| A reminder or a message: at set times, before a date, on a change, on a forecast | A text you write, with values such as a column of the row | Message |
| Add a row, change the row that set it off, create a page, add text to a page | Steps | Fixed steps |
| Call another service | A webhook step | Fixed steps |
| Search the web and collect or sum up what is new | The AI, with "Search the web" | Task in words |
| Read chosen pages and databases and write a summary, new rows or a new page | The AI, with what it may read | Task in words |
| Fill columns of the row that set it off with the AI | An AI step that gives named values, then "Change this row" | Fixed steps |
| Send what the AI worked out to another service | An AI step, then a webhook | Fixed steps |
| Start it yourself | "Only by hand" and **Run now** | Any |

## Where routines are

- **Routines** in the sidebar, or in the command palette (Ctrl+K), lists your own: those that belong to no database, and
  yours in the databases you can read. **New routine** offers ready-made starts, such as a reminder before a date or a
  message when a row is added, and "Start from scratch". A start that needs the AI, the web or the weather shows only
  where administrators allow it.
- **Routines** in the bar above a database's view lists those of that database, whoever owns them. The button is there
  for people who can edit the database, guests included; in a linked view, also for those who can edit the page the view
  is on: if they can only read the database, they see the list and can't add a routine. On a phone it is behind
  **More**, with the database's other tools. Someone else's routine says "runs as" and that person's name.
- **Remind before…** in the menu of a date column sets up a reminder in a short form (see [Remind before a
  date](#remind-before-a-date)).

What needs a look stands first in the list: a routine that Whispmind paused, one whose last run failed or was
[missed](#order-restarts-and-missed-times), and one whose result waits for your OK.

A routine without a database is yours alone: nobody else sees it, administrators included. Guests have no Routines page
and no routines without a database; they reach those of a database they can edit from the bar above it.

## Setting one up

A routine opens in one dialog: its name, a sentence that says what it does, and a row for each thing to set. One row is
open at a time. A row that still needs something says so.

### When

| Choice | Runs |
| --- | --- |
| **At set times** | Every day, on weekdays you choose, on a day of the month, every quarter or every year, at one or [several times](#several-times). In a month too short for the day chosen, on its last day. |
| **Before or on a date** | For each row of a database with a date in the column you choose: on the day, or up to a year ahead (minutes, hours, days or weeks). |
| **When something changes in a database** | When a row is added; when a row changes, in any column or only in those you choose (at most 10); when a column becomes a value; or when a row is removed. |
| **When certain weather is forecast** | Every day at one or [several times](#several-times), if the forecast for a place says so: rain, snow, a thunderstorm, dry weather, or a temperature above or below yours, today or on one of the next four days. Offered only while administrators allow the weather; while it is off, a routine saved with it is skipped and says so. |
| **Only by hand** | Only when you press **Run now**. |

The second and the third choice need a database. It is chosen once: a routine keeps its database, and one saved without
a database never gets one. Make a new routine instead.

**Calendars.** A calendar you follow or sync ([Google Calendar](GOOGLE_CALENDAR.md), [CalDAV or an .ics
address](CALDAV.md)) fills a database: choose that database here. Entries the sync adds, changes or removes set a
routine off like any other change. A repeating entry is one row and counts once, at its first date.

**What counts as a change.** A row changes when someone changes what a person fills in: not the created or edited time
and person, an ID, a formula, a rollup or a button. These don't count either:

- what a routine itself changes, so that routines don't set each other off;
- rows that come from a CSV file, from another tool or through the desktop sync;
- the text of a row's page, and a row brought back from the trash;
- a row that changes along with another one: the other side of a two-way relation, or a dependent row whose dates move.

A routine that runs before or on a date looks at every row of the database, however the row got there.

#### Several times

*Add another time* gives a routine at set times, or one for the weather, up to 10 times in all. A further time is on the
same days as the first one, or on days of its own: every day, on weekdays you choose, or on a day of the month. So one
routine can run every day at 08:00, 12:00 and 15:00, or every day at 08:00 and on Saturdays also at 12:00.

The time zone, the first day and the last one hold for all of them. "Every 2 weeks" and the like hold for the first time
and for those on the same days. Times that meet at the same minute run once. An older app shows only the first time, and
keeps the others when it saves the routine.

#### Before a date

For a date without a time, choose the time of day (09:00 at first). Days and weeks are counted on the calendar, in the
routine's time zone, at the same time of day. One day before 31 October at 09:00 is 30 October at 09:00, even when
summer time ends in between. Minutes and hours are counted on the clock.

Each row and date sets a routine off once. Changing how long before makes it go off again for the new time. If the
server was off when a time came, the routine still goes off before the date itself; one "on the day" still goes off
within a day.

A new routine never goes off for times that had already passed when it was saved. After a change, a routine that goes
off ahead of the date doesn't do so for times more than ten minutes before the change either, so that a new setting
sends nothing for what is already due. For one "on the day", a change makes no difference to which dates go off.

#### Remind before a date

Open the menu of a date column and choose **Remind before…**. Choose who is told (you, or the people in a Person column
of the row, with the choice of telling you when that column is empty), how long before the date (on the day, 1 or 2
days, 1 week, or another time), the time of day, and conditions under **Only if** if you like. Saving makes an ordinary
routine, named "Reminder:" and the name of the column. It is on, runs as you, and is listed under **Routines** like any
other.

Opening **Remind before…** again shows your own reminder for that column, to change it, turn it off or remove it. Its
first line names the routine, with **Open** to go to it, and removing it asks first. When you have changed something,
leaving the dialog, by **Cancel**, Escape, a press beside it, the browser's Back, **Open** or a search result for
example, asks whether to discard your changes. Reminders of other people, and routines with other steps, are only listed
under **Routines**, so several people can each have a reminder on the same column. Guests can't set up reminders this
way.

#### When a column becomes a value

The routine runs at any change of the column, or only when it takes a value you choose. A choice and a person are kept
by their id, so renaming them changes nothing. A routine saved by version 6.1.0 or earlier holds the choice's name until
it is saved again. For a person column, choose the person: the routine runs when they come into the cell, also next to
people who are already there, and when they become the only one in it. A number is written as your language writes it, and
kept as the number.

#### When a row is removed

The routine runs once for each row moved to the trash: rows removed from a view, one or many at once, a row moved to the
trash from its page, and a row that a calendar sync removes because its event was deleted or cancelled. Trashing a whole
database, a page or a row template sets nothing off.

Its steps and conditions read the row as it was just before: `{{row.*}}` variables, row conditions and the people of its
person columns, but not `{{= formula}}`. The row is in the trash, so it can't be changed or added to. Its messages lead
to the database.

### What it does

| Choice | What happens |
| --- | --- |
| **Send a message** | You write a title and a text, with [values](BUTTONS.md#variables) such as a column of the row. No AI. |
| **Describe a task in words** | The AI reads what you allow, does what you ask, and its result goes to one place. Offered only where administrators allow AI in routines. |
| **Set fixed steps** | The same steps every time, up to 20: add a row, change the row, create a page, add to a page, notify people, call a webhook. The first one can ask the AI (see [Steps](BUTTONS.md#steps)). |

A message or a task can be turned into fixed steps at any time. The way back is open as long as the steps still are what
a message or a task consists of.

In a task, write what to do in your own words, up to 5,000 characters. Only `{{today}}` and `{{now}}` are filled in. To
have the AI work on a row, a page or a database, allow it to read that: what it reads is given to it as data, never as
instructions.

### What it may read

A task reads only what you allow, and so does an AI step in fixed steps:

- **Chosen pages and databases**, at most 5 pages and 3 databases. A page can be taken with its sub-pages, also those
  added later. Of a database, choose all rows or one of its views.
- **Search the web**, where administrators allow it. The searches are made from the text of your task alone, before
  anything else is read. Under **More options**, limit them to up to 20 websites, and name up to 5 web pages that are
  read at every run (see **Pages that are always read** below).
- **What you wrote about yourself** in **My account › AI › About me**: what you like, what you eat, whom you plan for,
  what never to suggest (see [About me](AI_ASSISTANT.md#about-me)). The switch is on for a new task once you have
  written something, and off for every routine from before. It helps to choose and to [rate](#ratings). The words of a
  web search are never made from it, so write your town or region into the task. When others can read the result, the AI
  is told to quote nothing of it, and what repeats five words of it in a row is left out; a hint can't be ruled out.
- **The row that set it off**, with its page, for a routine about rows.
- **Everything I can read instead**: the AI is given what a search with your task's text finds among all your pages, and
  the rows of up to three databases that fit. "Ask me first" is turned on with it, and can only be turned off when the
  result goes to you alone.

Everything is read with your rights at the time of the run. A page or database you can no longer open, or that is in the
trash, is skipped; the history says how many, not which.

What a chosen page or database only leads to is not read: a database shown on the page or standing under it, a synced
block made elsewhere, links, and what relations, rollups and formulas bring in from a database you didn't choose.
Templates can't be chosen.

How much is read has limits:

- of a page taken with its sub-pages, 20 pages, the page itself included, the nearest first;
- of a whole database, counts and sums over all its rows and a list of at most 60 rows, those not done and with the
  nearest date first; of a view, its first 200 rows, as far as they fit;
- what fits into one request to the AI: roughly 50,000 characters for everything together, and 40,000 where the result
  is [checked](#how-a-result-is-checked). With a model on Ollama it is much less (see
  [AI_ASSISTANT.md](AI_ASSISTANT.md#settings-and-limits-of-ai-runs)), unless an administrator gave it a larger [context
  window](AI_ASSISTANT.md#how-much-context-a-model-of-your-own-has).

Longer sources are read in part, and the history says how many.

**The row, when others see the result.** When the result goes anywhere but to you, the AI is given the row without
titles and values from other databases and without synced blocks of other pages. The rows of a view that an older
routine reads are given without those values too. You may be the only one who can open them, and the result would tell.
Nor do such values decide which rows of a view are given, or in which order, also of a view chosen here: a view that
filters by a relation, a rollup or a formula that leads into another database gives the AI no rows (the AI run in the
history counts the column as left out, or says that the source was read in part), and a sort by such a column has no
effect. For a chosen view, choosing that database too, with all its rows, brings them back. A filter or sort by a
relation between rows of the same database works as usual. When only you are told, the row and the view are given as you
read them; of a chosen view, what comes from a database you didn't choose is still left out.

**Pages that are always read.** Where a routine searches the web, **More options** also takes the addresses of up to 5
web pages, one per line: the opening hours of a swimming pool, say, or the page on which a club lists its dates. They
are read at every run, together with the pages that the search finds and whatever those are, and are listed among the
sources like them. The searches are made first, and know nothing of these pages. A routine about rows reads them once
for each row that sets it off. They are read where administrators allow the web, also when the search service doesn't
answer or is no longer set up.

An address starts with `http://` or `https://`, has no user name or password in it, names no port of its own, and is
neither this server nor a device of its local network. An entry that isn't such an address is refused when you save the
routine or turn it on, and so are a sixth address, two on one line with a comma or a semicolon between them, and one
outside the websites the routine is limited to. The page is then read as the pages of a search are (see [Web search for
AI runs](AI_ASSISTANT.md#web-search-for-ai-runs)): within the websites administrators allow, its beginning when it is
long, and only as a web page or plain text, not as a PDF or a picture. One that can't be read is named in the AI run in
the history, with the reason, and the run goes on with the others. A routine that adds rows from the web adds none when
no page at all could be read.

Only people name these pages, when they save the routine. Whoever saves somebody else's routine takes its list over with
the rest of it, as its task and its websites: it runs as them from then on and goes on reading those pages, so look at
the list under **More options** first. No address is taken from a row, from the answer of a form or from what the AI
writes, and values such as `{{today}}` are not filled in in an address. With **Search the web** turned off the list is
kept and stays in view, and none of its pages is read. The websites above it stay what they were: an address typed there
limits the search to its site, and its page is not read because of that.

**Values in messages and steps.** A `{{= formula}}` or `{{calc…}}` in a message or a step takes from another database
only when everyone who can open the routine's database can open that one too, and, for a step that writes or tells
others, also everyone who can open what it writes to or the row that set it off. With a public link on one of these, it
takes from no other database. Otherwise the run fails and tells you which database to share. In a routine whose steps all
only notify you, formulas and calculations are worked out with all that you can read. See
[Values from other databases](BUTTONS.md#values-from-other-databases).

### Where the result goes

For a task, choose one of four:

| Choice | What is written |
| --- | --- |
| **Into a database, as new rows** | At most as many rows as you say, 1 to 10, or 1 to 10 [of each kind](#entries-of-each-kind-and-no-doubles). What is there already is left out, also under another name. The rows can be [rated](#ratings). Under **More options**, give columns a value of your own: the AI doesn't fill those in. |
| **At the end of a page** | The text, added to that page. |
| **On a new page each time** | A page under the one you choose, named after the routine and the day. |
| **Only into the message** | Nothing. The text comes to you in the message, up to 1,000 characters; all of it is in the [history](#history): press the run's line. |

Everyone who can open the page or database sees the result there.

**Say nothing when there is nothing to report** is offered for the last three, whose result is a text. "Tell me in the
morning what is due" then comes only on the days on which something is due. Without it, the AI says in a sentence that
there is nothing, every time. With it, such a run ends as skipped with "there was nothing to report": no message comes,
nothing is written, and none of the steps after it runs. That counts as a run that went well, and nobody is told to have
a look. Whether there is something is what the AI makes of your task: say in it when you want to hear of it.

"There was nothing to report" is said only when everything that the run was to read was there. If the AI has nothing to
report and something couldn't be read, the history says so instead, with the number of chosen pages and databases that
were skipped: one of them is in the trash or closed to you by now, a view gives no rows, one of its searches failed or
found only pages that can't be read, or a page that is always read couldn't be. When no web page at all could be read,
it says that. Neither counts as a run that went well, and after three such runs in a row you are told, so that a page or
a search that stays away isn't taken for quiet days. A single page of a search that can't be read doesn't matter as long
as another one was, and a search that finds nothing is an answer. What was read [in part](#what-it-may-read) counts as
read.

**Ask me first** keeps the result until you have looked at it: nothing is written, and nobody else is told, before you
apply it (see [Results that wait for your OK](#results-that-wait-for-your-ok)). It is always on when the routine may
read everything you can read and the result doesn't go to you alone. In fixed steps that begin with an AI step, the
switch is in the row "What it may read".

### Entries of each kind, and no doubles

**Look for each kind in** takes a column with choices (Select or Multi-select), such as "Kind" with Music, Food and
Theatre. The routine then looks for each of them by itself: with its own searches and pages, and up to as many rows as
you say for each. Whispmind fills that column in. Untick the choices you don't want. While all are ticked, choices you
add to the column later are looked for too.

**New column with choices** adds such a column when none fits: type its name and the choices, with commas or Enter
between them, and press **Add the column**. It is chosen at once. It is offered to those who may change the database's
columns, who can also change the choices later, in the [menu of the column](DATABASES.md#the-choices-of-a-column).

- A choice that is deleted is no longer looked for. When none of those you ticked is left, each run fails and says so.
  When two choices are merged, the routine looks for the one that stays, and what waits for your OK gets that one.
- A run looks for at most 10 kinds and adds at most 30 rows in all: with 5 kinds up to 6 of each, with 10 up to 3.
- The history and the message say how many there were of each: "12 rows added (Music 5, Food 4, Theatre 3)". A kind for
  which no web page could be read is named in the run's note, for you alone.
- When the service refuses a later part of the work, for example because the day's requests are used up, the kinds done
  by then are added, and the note says that some are missing.

**Doubles.** The AI is told what is in the database already, and asked for other entries: those that aren't over
first, then those that are over and came from a page it reads this time, up to 80 in all. Then Whispmind compares by a
fixed rule: the words of the titles without fillers, days and years, then the days, the place and the link. Where no
day is known, two titles that name different years are two things: "Tax guide 2026" and "Tax guide 2027".

- The same thing under a slightly different name, or from another page, is added once. What one of the pages leaves out,
  such as the price, is taken from the other.
- On days that follow one another it is one entry, from the first day to the last. On separate days, only the next one
  that isn't over is added, and the note names the others.
- What is there already is left out, and the note names it. Once an entry is over, the next one of its kind can be
  added: next year's festival.
- An entry that was moved to the trash isn't added again, and the note says so. When it was deleted before its day,
  the same thing on other days is left out as well, until three months after its last day. So it is when it was deleted
  on that day, where the routine says after which date an entry is [over](#ratings). Delete it for good, and the
  routine forgets it. The AI is not told what is in the trash.
- What a routine that asks first proposed is not proposed again by its next runs while it waits for your OK: only what
  is new waits beside it, and a run that finds nothing new ends without a result. The same goes for a new rating of an
  entry. So it is for a routine that doesn't ask, while a result of it waits because it could not be checked: its next
  run adds only what is new. The note says how many suggestions were left out because they wait, and names none of
  them; for a result that you apply later, no more than the waiting results made before it still hold by then. Nothing
  is kept of a result that you dismiss: its rows can be found again. What a trial left doesn't count, nor a result that waits
  because of text addressed to an AI.
- What is in the trash or waits for your OK would be found again and take the place of something new. So the AI is
  asked for as many entries more, 10 at most: for each one that isn't over, or whose day passed in the last three
  months where the routine doesn't say after which date an entry is over. With kinds, they are counted for each kind,
  and kinds that share a request are asked for as many as the one with the most. It is told how many, never which.
- Several entries from one page that lists them ("What's on this week") are told apart by their titles, and those with
  one name by their places: the Christmas markets of a region.
- The place is what a Text or Select column says whose name means it, such as "Place", "Venue" or "Town". When there is
  none and the column of the kinds you look for is called so, the kind is the place: with "Look for each kind in: Town",
  the Christmas market of each town is an entry of its own. Such a town only tells things apart: two names found for
  the same town are compared as they are without a place.
- "Museum tour" and "Museum tour for children" are two things, and so are "Christmas market" and "Christmas market craft
  workshop": a word for whom it is, or two more words after a short name, set them apart.
- The issues of a series, such as a weekly roundup, have one title and a page each. A routine that neither looks for each
  kind nor rates adds every issue, unless one of the same day is there. Any other adds an issue with a later date once
  the one before is over; without dates, issues whose title has three words or more count as one.
- For the same reason, such a routine adds one report as often as websites carry it, unless they give it the same day.
  **Leave out the same story from another website**, under **More options**, adds it once: two pages of two websites are
  compared by their titles, days and places as in any other routine, while two pages of one website stay two entries. It
  is offered when the routine searches the web, the database has a URL column, and it neither looks for each kind nor
  rates. Days that lie more than three apart make two stories, so that the same headline is added again when it is news
  again. Without days, only titles of three words or more that say the same count as one story, however long ago the first
  one was added.

The rule has limits. The same thing under two quite different names, or in two languages, can still be added twice. Two
different things count as one when they have the same name, on the same day and without a place, or when the longer name
only adds a word: "Summer concert" and "Summer concert brass", on the same day, when neither lasts longer than a week.
A German compound such as "Flohmarkt" counts as two words here. Of one name at two places from one page, the second is
left out when it is found in a later run than the first.

**Only what begins soon.** Under **More options**, say within how many days an entry has to begin, 1 to 366: with 28, a
concert in four weeks is added, and one a day later is left out. It takes the place of no other entry, and the run's
note says how many were left out, from which day on, and names them. What goes on already counts as begun, and what has
no date is added. The date that counts is the one after which an entry is [over](#ratings), or else the first date
column that the AI fills in; the line under the field names it. A result that waits for your OK is added as it was
shown, also when you apply it later.

**Dates and prices.** A date gets its end when the page gives one. A price goes into a column of the type **Amount
(currency)**, in that column's currency, the lowest one when there are several, and 0 when the page says that it is
free. An amount in another currency stays out, as nothing is converted, and so does one that stands nowhere in what was
read from the web. Web pages can be wrong, and so can what the AI takes from them: look at the page before you rely on
it. When an entry was added is what a column of the type **Created time** says.

**Add columns that help** adds what the database lacks for this with one press: What it is (a few plain words on each
entry, which the [rating](#ratings) reads), Date, Price, Link (the page an entry was
found on), Added on, Rating, Why, [Opinion](#ratings), and a view **Best first**. It is offered to those who may change
the database's columns. When a column called "Rating" holds numbers of your own up to 10, such as 1 to 5, it is left
alone, and "Rating (0–100)" is added beside it. What it is isn't added when the database has a Text column already,
other than the reason and the place.

### Ratings

With **Rate the entries**, each new row gets a number from 0 to 100 in a Number column: how well it fits what you like
and ask for. A view sorted by that column shows the best first. If you choose a Text column under **Reason in**, a short
reason goes with it.

- **What it goes by**: the text of your task, what you [wrote about yourself](#what-it-may-read) if the routine may use
  it, and what you marked. Under **More about the rating**, choose a column in which you mark what you liked, and which
  of its choices mean "I liked it" and "Not for me". If there is none, one press there adds the column **Opinion** with
  "Good" and "Not for me", in your language, and chooses it. The routine leaves the column you mark in empty in the rows
  it adds, unless you give it a value of your own under **More options**. The AI is given the title, the days, the
  place, the price, the kind and the start of the first text of each entry, never the text of a web page.
- **Rated anew.** Each run also rates entries that are there already: up to 60, those without a number first, then the
  next ones; of a chosen view only, if you like. A number changes only when the new one is at least 5 away. When that
  view was deleted, or its filters go by values from another database, only the new rows are rated, and the run's note
  says that not all entries were. Choose another view then: the routine asks for it when the view is gone.
- **Rated once.** Rating the same entries at every run costs requests to the AI for numbers that mostly stay. Set
  **Entries already there** to "rate only those without a rating", and a run rates only what is new, and what you took
  the rating out of. The other numbers stay, also when you change your task or what you wrote about yourself, and what
  is over still goes to 0. A new entry is then rated without the older ones beside it, so its number compares less well
  with theirs.
- **Your own number stays.** Whispmind remembers what it wrote. As soon as a cell holds something else, it was typed by
  a person, and no routine changes it any more. Empty the cell to have the entry rated again. In a copy of a database
  nothing is remembered: its numbers count as typed.
- **Over.** An entry whose date, in the column you choose, has passed gets 0, and "Over" as its reason. What the AI
  finds with a date that has passed already is not added, and the note names it. That goes by this column alone: when
  you give it a value of your own, such as today's date, no other date of an entry makes it count as over. An entry that
  gets a later date, because it was put off, is rated again, also by a routine that rates each entry once; the routine
  knows it by the reason "Over", so without a column for the reason, take the 0 out yourself.

A rating is a model's judgement, not a fact, and the next run may see it otherwise. The numbers and reasons are in the
database, for everyone who can open it. A rating that couldn't be made, or not for all entries, is said in the run's
note; the rows are added all the same. Ratings alone don't count as something added: **Only when something was added**
stays quiet for them.

### Who is told

For a message and a task, choose who is told: you, people you choose by name, and, for a routine about rows, the people
in a Person column of the row. In fixed steps, the step **Notify people** says it.

- **What they get.** A message is your own text. After a task, the others get a line written by Whispmind that says what
  was added and where, for example "3 new rows in Ideas". What the AI wrote is sent to you only.
- **Your own changes.** Nobody is told about their own change or click, with one exception: a notice that uses the AI's
  answer (`{{ai.…}}` in its title or text) goes to the routine's owner alone, and reaches them also when their own
  change set the routine off.
- **Who gets it.** Only people who can open the page the message is about: the row, else the place the routine wrote to,
  else its database. The others are left out, and the history says how many. A routine without a database that wrote
  nowhere sends your text to the people you chose, without a link.
- **Only when something was added** tells nobody when the run wrote nothing. It is offered when the result has a place.
  A result that is only a message is sent every time, unless you turn on **Say nothing when there is nothing to report**
  under [Where the result goes](#where-the-result-goes).
- **Quietly** puts the message in the notification list and nowhere else: no push, no e-mail.
- **Collect the day's news in one notice.** A new notice about the same page, row or database takes the place of the one
  before, so that somebody who looks in the evening reads only what the last run said. With this switch, a notice that is
  still unread keeps what it said: the text of the next one of the same day is put above it, and lines that say the same
  are not repeated, but for what was done ("3 new rows in Ideas"), which counts each time. The day is that of the
  routine's time zone. Once the notice was read, or the next morning, it starts anew. It holds 1,000 characters; what no
  longer fits is left out at the end, with "…". Each person has their own: whether you read it changes nothing for the
  others. The push and the e-mail come with every run as before, with the text as it is by then. Where every
  notice stays by itself anyway, the switch isn't there: in a routine without a database whose result goes nowhere, and
  in one that tells about a page or a row it makes anew each time, or about a row that was removed.
- You are told when a routine begins to fail, when it is paused, and when one of its runs is found unfinished after a
  restart (see [Order, restarts and missed times](#order-restarts-and-missed-times)). After 30
  notices in an hour none of these comes either; the list of routines still puts it first, under **Needs a look**.

How people are told is their own choice, not the routine's. Every message is listed under **Notifications**. It also
goes to the devices on which they chose **Get notifications on this device**, and, on a server that sends e-mail, by
e-mail unless they turned that off in **My account**. A routine can only be quieter than these settings, never louder.

More about whom a message reaches is in [Notifying people](BUTTONS.md#notifying-people).

### Permissions

Only a database's routine has this row. It says in one line what the routine reads, changes and tells, and lets you
choose who may change it: **Only me**, or **Everyone who can edit this database**. Only you can turn it on or run it by
hand, whichever you choose. A new routine starts with "Only me"; those saved before this choice existed can be changed
by the database's editors, as before. See [Who may do what](#who-may-do-what).

### More options

Only what applies to the routine is shown:

- **Only if**: up to five conditions, on the row or on the weather (see [Only if](BUTTONS.md#only-if));
- for set times: every 2, 3 or more days, weeks or months, the first day and the last one;
- **Changes made by**: count only the changes of people, forms, connected services, apps and agents, or recurring
  templates (see [Who made the change](BUTTONS.md#who-made-the-change));
- the [time zone](BUTTONS.md#time-zone);
- for a task: your own values for the rows it adds, the websites it may search, and the web pages it always reads;
- for new rows, also in fixed steps: [only what begins soon, and the same story from several websites
  once](#entries-of-each-kind-and-no-doubles), where the database has what these go by.

## Saving, trying and turning on

**Saving.** A routine that lacks something it can't do without, such as the database or the instructions, can't be
saved: the dialog opens the row that needs it. A message to you alone is on once it is saved. Any other new routine is
saved turned off, so that you can look at it or try it first; the switch beside its name turns it on. One that runs only
by hand has **Run now** in place of the switch.

**Try it once** is offered for a message and for a task, also while the routine is off. A trial changes nothing by
itself and tells only you: a message comes to you alone, whomever it names, and the result of a task waits in the
history, where you can still apply it. For a routine about rows, you can choose the row to try with. Left to Whispmind,
it is the row changed last; for a date, the row whose date comes next. A trial checks the conditions like any other run,
counts towards the limits below, and uses your AI requests of the day. When a trial fails, it doesn't count towards
pausing the routine. Fixed steps can't be tried, nor can a routine about removed rows.

**Run now** runs a routine at set times or only by hand once, for real, also while it is off. Its times stay as they
are.

## Results that wait for your OK

The result of a task or an AI step waits when

- the routine asks first and there is something to decide. When the AI found nothing, and nothing else would be written
  or sent, the run simply ends;
- the run is a trial;
- the [check of the result](#how-a-result-is-checked) found text addressed to an AI in what was read, or could not be
  made, or not against everything the result was written from, or asked for corrections that could not be made. Only a
  routine that reads chosen pages or databases, a
  view or everything, and whose result goes anywhere but to you, is checked, also when it doesn't ask first. One that
  reads only its own row or the web is not. When such a text leaves nothing to report, and the routine [says nothing
  then](#where-the-result-goes), there is no result to wait: the run is skipped, and the notice says why.

You get a notice that leads to the history. It doesn't say what the result is. (After 30 notices in an hour you get
none, but the list still says "Waiting for your OK".) The history shows all that would be written: the whole text, every
cell of each new row, the entries that would be rated anew with the old number and the new one, and the list of sources
when that is written too. **Apply** writes it, as the run would have done,
and then tells the people the routine names; after a trial, only you. **Dismiss** throws it away.

- A result can be applied for 14 days. At most 20 results of a routine wait at once; further runs are skipped, and
  after three of them in a row you are told once.
- A change of when the routine runs, what it does, its permissions or its owner dismisses the results that wait. A new
  name, or turning the routine off, doesn't.
- If the row a result is about is in the trash, nothing is written.
- A number that somebody typed into a rating since the result came stays; the others are written.

### How a result is checked

When a routine reads chosen pages or databases, a view or everything, and its result goes anywhere but to you, the
server always has the AI review the draft against what was read, and correct it if need be. Such a run takes longer and
makes two to four model calls instead of one; with a web search, three to five instead of two or three. Several
[kinds](#entries-of-each-kind-and-no-doubles) and a [rating](#ratings) take more (see [the
table](AI_ASSISTANT.md#settings-and-limits-of-ai-runs)). Only a draft that has nothing to report, of a routine that [says
nothing then](#where-the-result-goes), isn't reviewed: nothing is written, and nobody else is told.

A routine that reads only its own row or the web, or that tells only you, isn't checked this way. Web pages, and rows
that others fill in, can hold text meant to steer the AI: turn on **Ask me first** to look at the result before anything
is written. In fixed steps, an AI step can also be set to "Reviewed and corrected". Its draft is then corrected, but
that alone doesn't make the result wait.

## History

The tab **History** of a routine lists its last 20 runs: when, how it went, what it did in numbers ("3 rows added", "2
people told"), and how long it took. Results that wait stand above them. Runs that failed stay for 7 days, up to 20 of
them below the others: on a routine that runs often they would be gone within the hour, and the notice about a failure
leads to its run. For a routine that looks for several kinds, the number of each is given to those who may change the
routine and can open the database.

A run is shown at once as waiting for its turn, then as running, and ends as done, failed or skipped. The usual reasons
for a skipped run:

- its conditions didn't hold, or there was no forecast;
- a [limit](#limits) was reached, or too many runs were waiting;
- AI in routines is off, the AI service didn't answer, or your AI requests of the day are used up, or fewer are left than
  the run needs;
- there was nothing to report, and the routine [says nothing then](#where-the-result-goes), or there was nothing in what
  could be read, as something was missing;
- it was to add rows from the web, and no web page could be read;
- it was to add rows from the web address in its row, which is [not opened](BUTTONS.md#ai-step) when a form or a
  connected service may have written it, nor in a trial;
- it was changed or turned off while the AI worked, or while it waited for another try (see below);
- it runs as a guest, and an administrator had turned guests off: what came meanwhile isn't made up for;
- it was missed: its time had passed by more than a day when the server was on again (see [Order, restarts and missed
  times](#order-restarts-and-missed-times)).

A skipped run is not a failure. When three runs in a row are skipped for the same one of these reasons, you are told
once: the AI requests are used up or too few, AI is off, the AI service or the forecast can't be had, too many results
wait for your OK, or it couldn't read what it was to read: no web page, or not everything while it had nothing to
report.

A date or a set time doesn't come again, so its run is not skipped at once when the request for the forecast fails or no
AI service is set up as it starts (the assistant is off or restarting). It waits and is tried again after 5 minutes,
then after 15 and after 45 more, as long as that is not too late for it, and is skipped only if there is still no
answer. If a later time of the same schedule comes before one of these tries, the earlier time is skipped at that try
and only the later one runs. If the routine is turned off, taken over, or changed in when it runs or what it does while
it waits, the run is skipped at once, and its date or time doesn't come again. A change in a database and a run by hand
are skipped at once.

An AI service that is set up but too busy or down is another case, whatever set the routine off: the run starts, and
its AI step is tried again four times within about 19 minutes. If the service still doesn't answer, the run is skipped,
and a date or a set time gets no further try after that. See
[Settings and limits of AI runs](AI_ASSISTANT.md#settings-and-limits-of-ai-runs).

**For the owner only.** You also see why a run failed, and, after an AI step, what the AI did: press the run's line to
see its steps, searches and sources. **Run again** repeats a failed or skipped run on the same row, with all its steps:
when the failed run had already added rows or told people, it says so and asks first. Everyone else who may see the
routine sees how it went, without the reason of a failure.

### Order, restarts and missed times

Runs take turns: what people set off goes before dates and schedules. Runs that ask the AI, check the weather or call a
webhook share one queue on the server, apart from the others, so that a slow address holds up only that queue. At most
20 runs wait in it: a change or **Run now** beyond that is skipped as "too many runs were waiting", and a date or a
schedule is tried again a minute later. While the AI works on a task, the queue goes on.

A routine starts one AI run at a time, about a minute apart: rows added together take turns. A second change to a row
that still waits for its turn adds no run of its own.

A run whose row is moved to the trash before its turn comes does nothing. The history says that the row no longer
exists, and the run doesn't count as a failure.

If the server stops, runs that had not started run after the restart, and results that wait for your OK go on waiting. A
run whose AI is still at work goes on too, and writes its result once: there is no need to start it again. It is given
up when more than a day has passed since the AI was asked, or when the server stopped three times during its work. A run
whose steps were being carried out, or whose AI result was just being handed over, is logged as failed and not repeated,
as part of its steps may have happened. Its owner gets a notice to check what it did when the run is found unfinished at
the next start: after a crash, or when a step took longer than the few seconds a stop waits. A run that the stop itself
ended between two of its steps says the same in the history, without a notice. A date or a set time that had
waited for its turn for more than a day is not run after the restart: the next paragraph says whether it is made up for.

A time that comes while the server is off still runs once, within a day. Of [several times](#several-times) missed, only
the last one runs: a server that was off from 07:00 to 16:00 makes up for 08:00, 12:00 and 15:00 with one run. A time
that had already passed when you set it, or changed the routine, isn't made up for: a time of 12:00 added in the evening
runs the next day (only the ten minutes before the change still count). The same goes for a time that came while the
routine was turned off: turned on again, it waits for its next one.

A set time that is more than a day late isn't made up for: nothing runs that nobody expects any more. A routine that
runs every week or every month would lose its turn that way without a trace, so its history says "Missed" at that time,
and the routine stands under "Needs a look" until its next run. **Run again** on that line does it now. Only the last time
is named, up to 7 days back, and none when a later one is made up for.

While a database is in the trash, its routines don't run, and nothing counts as a failure. Once it is restored, a date
or a set time that came meanwhile is made up for like one that came while the server was off.

A time of day stays the same when the clocks change. When they go forward, a time in the hour that is skipped runs up to
an hour earlier or later that day, and once if it then meets another one. When they go back, a time in the hour that
comes twice runs once.

When the server's clock is behind the runs already logged, dates and schedules wait until it is right, for 30 minutes at
most. Then they go by the clock as it is, and later times in the history are set back to it. Where these are more than a
day ahead, they stay as they are, below the runs since, and don't count as the last run in the list of routines. The
server's log says that the date needs a look.

### Failures and pauses

The first time a routine fails after a good run, its owner is told, with the reason. After five failed runs in a row it
is paused, and the owner is told again, once half an hour lies between the first and the last of them: a service that is
away for a few minutes doesn't stop a routine that runs often. After twenty in a row it is paused however soon. Skipped
runs and trials don't count, nor do runs that a restart cut off. A run skipped because there was nothing to report counts
as a good one. Fix the problem and turn the routine on again; counting starts from zero, as it does after each change. A webhook that can't be reached is called once more before its run fails
(see [Webhooks](BUTTONS.md#webhooks-and-the-local-network)).

A routine is also paused when a column that sets it off was deleted or became another type: the date it waits for, the
column that is to become a value, or one of the columns whose changes it follows. This is noticed at the next check of
its dates, or at the next change in its database, and its owner is told once. Choose a column under **When** and turn
the routine on again.

A routine that ran six times on the same row in an hour skips its next runs on that row, for example when a sync keeps
changing the rows it changes. It runs on the other rows as usual.

## Who may do what

| | See it whole and change it | Pause it | Turn it on, run it, try it | Delete it |
| --- | --- | --- | --- | --- |
| A routine without a database | Its owner | Its owner | Its owner | Its owner |
| A database's, "Only me" | Its owner | Its owner and the database's editors | Its owner | Its owner, and people with full access to the database |
| A database's, "Everyone who can edit this database" | The database's editors | The database's editors | Its owner | The database's editors |

- **Administrators have no special rights here.** They can't run or turn on another person's routine, and they can't see
  one that has no database. (Whoever runs the server can still read its data folder and its backups.)
- **Everyone who can read a database** may know which routines it has: the name, the owner if they know that person,
  whether it is on, what kind of thing sets it off, and how its runs went. Not what it asks, reads, tells or calls. The
  button **Routines** is not shown to people who can only read the database, except in a linked view on a page they can
  edit (see [Where routines are](#where-routines-are)). They also get this list through the API or MCP.
- **Taking a routine over.** When someone else who may change a routine saves it, or turns it on, Whispmind asks first:
  from then on it runs as them, with their rights, and only they may change it. Results that waited are dismissed, and
  the reasons of earlier failures are removed. The switch **Use what I wrote about me** is off then, also
  when an older app saves it: turn it on if the routine is to go by your own text. Pausing never changes whose it is.
- **When the owner can't run it any more**, because their account was disabled or they can no longer edit the database,
  each run fails, and the routine is [paused](#failures-and-pauses). The people with full access to the database are then
  told once, so that someone takes it over, or deletes it and sets it up again. An owner who became a guest keeps only
  what guests may have. When an account is deleted, its routines go with it.
- **Guests** can set up routines in a database they can edit, with fixed steps only: without AI and without steps that
  tell people.
- **Scripts and AI agents** with a token list a database's routines, and create, change, turn on, pause and delete those
  their user may, within the token's spaces. A routine saved that way keeps to these spaces when it runs, whoever sets it
  off; its settings name them, and saving it in the app lifts that. They can't set up steps that tell people or ask the AI, run a routine, or
  apply a result (see [API.md](API.md#automations) and [MCP.md](MCP.md)). What they make can be changed by the token's
  user alone, until that person opens it to the database's editors.

## Copies and templates

A copy of a page or a database, and a template, bring the routines of their databases, but only those that the person
making the copy may change. To pass a routine on with a template, its owner opens it to the database's editors under
**Permissions**, and the people who use the template need to be editors there. All others stay behind whole: a copy
would show what they ask, whom they tell and which addresses they call. When you use a template from the gallery, it
says how many stayed behind; *Duplicate* and other copies don't.

What comes along

- is yours, and you alone may change it. What a guest brings can be changed by the database's editors, so that a member
  can take it over;
- is turned off. Only a ready-made template used in the app by a member keeps its routines on, other than those that ask
  the AI. When it takes you over 100 routines, all it brings is turned off;
- keeps to the spaces of an API token when the routine it was made from was set up with one, and to the space the copy is
  in, until you save it;
- has lost the pages and databases chosen for the AI to read and the web pages named for it to read at every run,
  doesn't use what its owner wrote about themselves, and doesn't ask first. Set these again before you turn it on. The
  websites its search keeps to come along.

Otherwise a copy takes the steps of a routine as they are; one that writes to a page outside the copy that you can't
read stays behind too. **Template files**, and pages an administrator shares with the whole server, leave out webhooks,
links to open and people chosen by name, and every routine with a weather condition (see [Template
files](EDITOR.md#template-files)).

Each routine a template or a copy brings is written in the activity log, marked "from a template" or "in a copy".

### Templates that others may edit

A **Create a page** step that starts from a template copies it as you, and nobody looks. So it does only as long as
everyone who may edit the template, a page above it or one below, may also edit the place where the copy goes. Else
they could write there through the template. A routine that breaks this rule can't be turned on, and one that is on
stops before its first step. It counts as failed, and the notice names those people, as far as you know them. Take away
their right to edit the template, let them edit that place too, or use a template of your own. Accounts that are
disabled don't count.

The same holds for **Repeat** on a template: the schedule stops, tells whoever set it up once, and goes on by itself
when the cause is gone. Others who can read the template see only that its last run failed.

A row that a routine, a public form, a script or the AI assistant adds starts without the database's default template
when somebody may edit that template who can't edit the database. The row is added all the same, and the routine's
history says so. A row that a person adds in the app gets the template as before.

## Limits

| What | Limit |
| --- | --- |
| Routines of one person | 100, also counting those taken over. Copies may bring more, turned off; nobody with more than 100 can turn another one on. |
| Runs of one routine | 200 in 24 hours, and 60 in an hour when changes in a database set it off |
| AI runs of one routine | 20 in 24 hours, about a minute apart |
| AI runs of all your routines | 10 in 24 hours, unless administrators set another number; they also count in your AI requests of the day |
| Rows one run adds | 10; when it looks for several kinds, 10 of each, 10 kinds and 30 rows in all |
| Entries one run rates anew | 60, and 200 that are over |
| Notices a person gets from routines and buttons | 30 an hour, those about failures included |
| People one step tells | 20 |
| Results that wait | 20 per routine, for 14 days |
| Runs kept in the history | 20, and for 7 days up to 20 older ones that failed |

- The runs of a routine are counted from its first one: the 24 hours, or the hour, begin with it, and the next run after
  they are over begins new ones. So up to twice as many can run within a short time, at the end of one window and the
  start of the next. Only runs that start are counted: not changes that don't meet the conditions, nor skipped runs.
  Runs by hand and trials count.
- Past a limit, runs are skipped, and the history says so once. Skipped changes are not made up for later. A date or a
  schedule still runs when the limit no longer holds, if that is within a day.
- **The first sync of a large calendar** adds its entries as new rows and can reach the limit of an hour. Turn a routine
  that should react to the calendar on after the first sync. One that shouldn't react to it can count only changes made
  by people.
- **Several times and the AI.** Each time that a routine asks the AI counts as an AI run, also when it looks for several
  kinds or rates. When its times need more runs in a day than all your routines together may start, the editor says so
  under **When**; the runs past the limit are skipped. The editor doesn't add up the AI requests of the day: several
  kinds and a rating take more of them [in each run](AI_ASSISTANT.md#settings-and-limits-of-ai-runs), at every time.
- Times are looked at once a minute; nothing is more exact than that.
- Runs that use the AI, the weather or a webhook share one queue, and the server works on one AI run at a time unless
  administrators allow more: slow services that one person's routines call can delay other people's.
- In a webhook's address, a value from a public form, from a column that one fills in, from a database that a calendar or
  another plugin fills or from the AI is one escaped part, and never the server (see [Values in an
  address](BUTTONS.md#values-in-an-address)). A routine that takes a whole address from such a column fails and says so; a
  slash in such a value no longer begins another part of the path.

The rule for [values from other databases](BUTTONS.md#values-from-other-databases) decides what a step may take, not
what happens to it afterwards:

- A webhook goes by the routine's database alone: whoever receives the call gets the value, whether or not they can open
  the database it came from.
- What a step wrote into a cell is a stored value from then on: `{{row.<column>}}`, or a formula that reads the cell, can
  pass it on, also in the same run.
- Steps and formulas set up by somebody who has since lost access keep running with your rights. Look through them after
  removing somebody or duplicating a database.
- People who are given access later read what was written before.
- `{{row.<column>}}` of a relation gives the ids of rows, also of a database that a reader can't open.
- How long a run took is shown to everyone who can open the database. Whoever may edit a formula that a routine uses can
  make it slow for certain values only, and so learn something about values that the routine's owner can open and they
  can't.

## What a routine can't do

- Change or remove existing rows at set times, but for the two columns of a [rating](#ratings). A step changes only the
  row that set the routine off.
- Do something for each row of a view.
- Replace the text of a page. Text is added at its end, or goes on a new page.
- Run more than 10 times a day at set times, or every few minutes.
- Convert prices from one currency into another.
- Send a digest of several runs at a set time. The time of a digest is the routine's own: let it run once a day, or have
  its notices [collected over the day](#who-is-told) while they are unread.
- Look for another number of each kind, or only for certain days of the week. "At most" counts for each kind alike; that
  you want things on weekends can only stand in the task, and is up to the AI then.
- Search the web for something it has read. "Search for what is on this page" doesn't work: searches are made from the
  text of the task alone.
- Send what the AI wrote to other people. They are told where the result is.
- Operate other programs, beyond a webhook.

A page that should be made again and again from a template doesn't need a routine: use **Repeat** on the template. An AI
agent can set that up as well (see [MCP.md](MCP.md#daily-notes-templates-and-fonts)).
