# Whispmind help

Whispmind is a self-hosted workspace for notes and databases, used in a web browser, as an app installed on a phone or
computer, or in its desktop app. It has: pages and subpages with a block editor ("/" commands, to-dos, tables, toggles,
callouts, columns, code, equations, diagrams, drawings, images, files, audio, video), edited together in real time;
comments and @mentions; a personal space and shared spaces, sharing with people, groups and guests, public links and
mini-sites; databases with typed columns, formulas, relations, rollups, sub-items and dependencies, shown as tables,
boards, lists, galleries, calendars and timelines; public forms; buttons; routines, formerly automations (at set times,
before a date, when a row changes, on a weather forecast, or by hand; only if conditions hold), that send messages,
change rows, create pages, give the AI a task or call webhooks; reminders in pages or of one's own; notifications by
phone and e-mail; one list of all to-dos; daily notes, quick capture; a home page with widgets, dashboards, a start page
of one's choice; templates (a planning hub); search, also inside attached files; page history; import, export, backups;
a REST API and an MCP server; plugins (Google Calendar, CalDAV and .ics calendars, Nextcloud, maps, this AI assistant);
offline use. The help gives labels in English: the app shows them in each person's language.

## Pages and the sidebar

Titles: Pages et barre latérale | Seiten und Seitenleiste | Páginas y barra lateral | Pagine e barra laterale
Keywords: subpage, sidebar, trash, restore, delete, favorite, favourite, icon, emoji, cover, move, lock, tab, width, subpages, bin, deleted, favorites, locked, tabs, rename | barre latérale, corbeille, restaurer, supprimer, favori, icône, couverture, déplacer, verrouiller, onglet, largeur, sous-page, sous-pages, supprimée, supprimé, favoris, verrouillage, onglets, renommer | Unterseite, Unterseiten, Seitenleiste, Papierkorb, wiederherstellen, löschen, Favorit, Favoriten, Symbol, Titelbild, verschieben, sperren, Tab, Breite, gelöscht, gelöschte, Sperre, gesperrt, Tabs, umbenennen, benenne | subpágina, barra lateral, papelera, restaurar, eliminar, borrar, favorito, icono, portada, mover, bloquear, pestaña, ancho, subpáginas, eliminada, borrada, favoritos, pestañas, renombrar | sottopagina, sottopagine, barra laterale, cestino, ripristinare, eliminare, preferito, preferiti, icona, copertina, spostare, bloccare, scheda, larghezza, eliminata, schede, bloccata, rinominare

- A page is created with the "+" ("New page") beside a space's name in the sidebar, or with "New page" in the command
  palette (Ctrl+K). The "+" beside a page ("Add a subpage"), or "/page" in its text, makes one inside it. A page is
  renamed by typing in its title, at its top.
- Pages form a tree in the sidebar: any page can hold subpages, and pages are dragged in the sidebar to reorder or
  nest them. "Move to…" in a page's menu moves it, with its subpages, to another space.
- A deleted page goes to the trash, where it can be restored, or deleted for good.
- A page has an optional icon and cover image (uploaded, linked, or found in free photo libraries), and a "Full width"
  option. Favorites are listed at the top of the sidebar.
- "Lock" (in the page's menu or the command palette) protects a page or a database against accidental edits.
- Tabs of open pages, as in a web browser, can be turned on in My account › Appearance.

## Writing in the editor

Titles: Écrire dans l'éditeur | Schreiben im Editor | Escribir en el editor | Scrivere nell'editor
Keywords: editor, block, blocks, slash, heading, toggle, callout, table, code, equation, latex, mermaid, diagram, drawing, image, video, audio, file, attachment, colour, color, highlight, synced, print, equations, columns, bold, italic, PDF | éditeur, bloc, blocs, dépliante, encadré, tableau, équation, diagramme, dessin, vidéo, fichier, pièce jointe, couleur, surligner, synchronisé, imprimer, équations, colonnes, gras, italique | Editor, Block, Blöcke, Überschrift, Aufklappliste, Hinweisbox, Tabelle, Gleichung, Diagramm, Zeichnung, Bild, Datei, Anhang, Farbe, hervorheben, synchronisiert, drucken, fett, kursiv | editor, bloque, bloques, encabezado, desplegable, tabla, código, ecuación, diagrama, dibujo, imagen, vídeo, archivo, adjunto, color, resaltar, sincronizado, imprimir, negrita, cursiva | editor, blocco, blocchi, intestazione, scomparsa, tabella, codice, equazione, diagramma, disegno, immagine, allegato, colore, evidenziare, sincronizzato, stampare, grassetto, corsivo

- Type "/" in a page for the list of blocks: headings, lists, to-do lists, tables, toggles, callouts, columns, quotes,
  code (coloured by its language), equations ("/equation", or $…$ in a line), Mermaid diagrams ("/mermaid"), drawings
  ("/drawing"), images, files, audio ("/audio"), video ("/video"), databases, linked views, widgets and more.
- "@" links to a page or a database row, mentions a person, or writes a date.
- Selected text can be made bold or italic, linked, coloured and highlighted (Ctrl+Shift+H for yellow).
- The icon of a callout (highlighted block): a click or a tap on it chooses another emoji, an image or none; so does
  "Icon of the highlighted block" in the block's menu, and in the "/" menu inside the block.
- Several blocks can be selected at once (a rectangle drawn from the margin, Shift+click, or Ctrl+A twice) to copy,
  cut, delete, duplicate, colour or move them together.
- Synced blocks show the same blocks in several pages ("Turn into synced block", or "/synced").
- Images can be resized, aligned, captioned, cropped and opened full screen. PDFs show in the page, with highlights and
  comments on passages.
- Several people can edit a page at the same time and see each other's changes live.
- Ctrl+P prints a page or saves it as PDF.

## Sharing, spaces, guests and groups

Titles: Partage, espaces, invités et groupes | Teilen, Bereiche, Gäste und Gruppen | Compartir, espacios, invitados y grupos | Condivisione, spazi, ospiti e gruppi
Keywords: share, sharing, space, spaces, permission, access, role, owner, viewer, commenter, guest, guests, group, invite, public, password, mini-site, website, publish, shared, permissions, link | partager, partage, espace, espaces, permission, accès, rôle, propriétaire, lecteur, invité, invités, groupe, inviter, public, mini-site, publier, partagé, partagée, permissions, lien public | teilen, freigeben, Freigabe, Bereich, Bereiche, Berechtigung, Zugriff, Rolle, Besitzer, Gast, Gäste, Gruppe, einladen, öffentlich, Passwort, Mini-Site, Website, veröffentlichen, geteilt, geteilte, freigegeben, Berechtigungen, eingeladen | compartir, espacio, espacios, permiso, acceso, rol, propietario, invitado, invitados, grupo, invitar, público, contraseña, minisitio, publicar, compartido, compartida, compartes, permisos | condividere, spazio, spazi, permesso, accesso, ruolo, proprietario, ospite, ospiti, gruppo, invitare, pubblico, password, mini-sito, pubblicare, condiviso, condivisa, condivido, condivisione, permessi

- Each person has a private personal space. Shared spaces have members with a role: owner, editor, commenter or viewer.
  A page moved into a shared space is seen by its members.
- Pages are private by default. "Share" on a page gives it to a person or a group, with the access chosen; its
  subpages are shared too.
- "Share › Invite a guest" invites someone from outside by e-mail on one page: guests only see the pages shared with
  them, with no spaces, inbox or tasks of their own.
- Groups are made by administrators (Administration › Groups) and can be given a space or a page. "@" and a group's
  name in a page tells everyone in it who can read the page.
- "Share › Public link" gives a read-only address anyone can open, optionally with a password and an end date. Under
  it, "Publish as a mini-site" turns the page and its subpages into a small website with a search.

## Comments and mentions

Titles: Commentaires et mentions | Kommentare und Erwähnungen | Comentarios y menciones | Commenti e menzioni
Keywords: comment, comments, reply, thread, resolve, mention, mentioned | commentaire, commentaires, répondre, réponse, fil, résoudre, mention, mentionner | Kommentar, Kommentare, kommentieren, antworten, Antwort, erwähnen, Erwähnung | comentario, comentarios, comentar, responder, respuesta, hilo, resolver, mencionar, mención | commento, commenti, commentare, rispondere, risposta, risolvere, menzionare, menzione

- Comment on a selected passage, or on the whole page. Comments form threads with replies, can be resolved and
  reopened, and follow their passage as the page changes.
- "@" and a person's name, in a comment or in the page, mentions them: they are notified in Notifications, on their
  devices, and by e-mail if they chose it.

## Reminders

Titles: Rappels | Erinnerungen | Recordatorios | Promemoria
Keywords: reminder, reminders, remind, snooze, alarm, deadline, reminded, due | rappel, rappels, rappeler, tard, échéance, alarme, rappelle, rappelez, me rappeler | Erinnerung, Erinnerungen, erinnern, erinnere, erinnert, später, fällig, Frist, Wecker, erinnerst, Fälligkeit | recordatorio, recordatorios, recordar, recuérdame, recordarme, posponer, vencimiento, alarma, recuérdeme, recuerda, aviso | promemoria, ricordare, ricordami, ricordarmi, tardi, posticipare, scadenza, sveglia, ricordi, ricorda, avviso

- Dates written in a page with "@", in plain words ("@tomorrow 9am", "@friday", "@in 3 days"), can carry a reminder.
- Reminders of your own need no date in a page: Notifications › "New reminder", or "Remind me about this page…" in a
  page's menu or the command palette. Choose in 1 hour, tomorrow at 9:00, next week at 9:00, or "Pick a date and
  time…". One without a page puts a note with its text in your inbox. Quick capture (Ctrl+Alt+N) has "Remind me" too.
- A reminder that is due has "Later": in 1 hour, tomorrow at 9:00, next week at 9:00, or any time up to a year ahead.
- Reminders arrive in Notifications, as notifications on phones and computers where they are turned on, and by e-mail
  as each person chose in My account.
- For a date column of a database (a payment, a deadline, an appointment): "Remind before…" in the column's menu. Choose
  who is told (you, or the people of a person column), how long before (on the day, 1 day, 1 week, any number of
  minutes, hours, days or weeks), the time of day, and "Only if" conditions. It makes an ordinary routine, listed under
  "Routines". Opening it again shows your reminder and names that routine; leaving with changes asks first.
- A repeating to-do moves its date on when checked, reminder included.
- Each person can have 500 reminders of their own not done yet. Guests add theirs from a page shared with them.

## Notifications and e-mail

Titles: Notifications et e-mails | Benachrichtigungen und E-Mails | Notificaciones y correo | Notifiche ed e-mail
Keywords: notification, notifications, notify, notified, inbox, feed, unread, e-mail, email, mail, push, bell | notification, notifications, notifier, boîte de réception, courriel, mail, cloche | Benachrichtigung, Benachrichtigungen, benachrichtigen, Posteingang, ungelesen, E-Mail, Mail, Glocke | notificación, notificaciones, notificar, bandeja de entrada, correo, campana | notifica, notifiche, notificare, posta in arrivo, mail, campanella

- The Notifications page lists mentions, replies to your comments, reminders, and notices sent by routines and buttons
  (with a bell); each opens its page or row, or the history of the routine, and an entry about a page can become a
  reminder with "Remind me later".
- Notifications reach phones and computers where they are turned on ("Get notifications on this device" on the
  Notifications page; the Android app has it too, iPhone and iPad need Whispmind on the home screen), and e-mail when the
  server has e-mail set up. In My account, each person chooses the e-mails they get: reminders, mentions, replies,
  notices from routines and buttons.
- Notes from quick capture, and reminders without a page, land in the inbox, to be filed later.
- Read notices are removed after 90 days.

## Tasks and to-dos

Titles: Tâches et listes à faire | Aufgaben und To-dos | Tareas y listas de tareas | Attività e liste di cose da fare
Keywords: task, tasks, todo, todos, checkbox, checked, overdue, repeat, repeating, to-do, to-dos | tâche, tâches, case à cocher, cocher, retard, répéter, récurrent, à faire | Aufgabe, Aufgaben, Kontrollkästchen, abhaken, überfällig, wiederholen, wiederkehrend, To-do, To-dos, erledigt, abgehakt | tarea, tareas, casilla, marcar, atrasada, repetir, recurrente, pendientes, pendiente | attività, compito, compiti, casella, spuntare, ritardo, ripetere, ricorrente, cose da fare

- To-dos are the checkboxes of the editor: type "[]" or choose "To-do list" in the "/" menu.
- "Tasks", in the sidebar under Notifications, lists every unchecked to-do of the pages you can read, by page or by
  date (overdue, today, next 7 days, later, no date), filtered by space, by those mentioning you, or by those with a
  date. Checking one there checks it in its page. "Done lately" lists what was checked in the last 7 days. "Planned"
  (off at first) leaves only those with a date, a repeat or a mention of you.
- A to-do can repeat: once checked, its date moves on to the next day, week, month or chosen days.
- Tasks kept in a database are rows, with a status or checkbox column, a date and a person; a view filtered on "me"
  and on dates shows one's own. The home page has a Tasks widget.

## Daily notes and quick capture

Titles: Notes du jour et capture rapide | Tagesnotizen und Schnellnotiz | Notas diarias y captura rápida | Note giornaliere e cattura rapida
Keywords: journal, daily, diary, capture, quick | journal, quotidien, quotidienne, capture, rapide, note du jour | Tagebuch, Journal, täglich, Schnellnotiz, erfassen, Tagesnotiz, Tagesnotizen, tägliche | diario, diaria, captura, rápida | diario, giornaliero, cattura, rapida

- Daily notes are off until turned on in My account › Appearance ("Show daily notes"). Then "Today's note" (Ctrl+Alt+J,
  or ⌃⌥J on a Mac) opens the page of the day under a Journal page in your personal space, with the previous and next
  notes, a calendar to open any day, and an optional template for new notes.
- Quick capture (Ctrl+Alt+N, or ⌘⌥N on a Mac, or shared from another app to the installed app) drops a note in your
  inbox, to be filed later, with an optional reminder.

## Databases

Titles: Bases de données | Datenbanken | Bases de datos | Database
Keywords: database, databases, column, columns, property, properties, row, rows, field, currency, csv, status, default | base de données, bases de données, colonne, colonnes, propriété, ligne, lignes, champ, devise, statut, défaut | Datenbank, Datenbanken, Spalte, Spalten, Eigenschaft, Zeile, Zeilen, Feld, Währung, Standardwert | base de datos, bases de datos, columna, columnas, propiedad, fila, filas, campo, moneda, predeterminado | database, colonna, colonne, proprietà, riga, righe, campo, valuta, predefinito

- A database is a page of its own, or sits inside a page ("/database"). Each row is also a page, with its properties at
  the top and any content below; it opens in a side panel or as a full page.
- Column types: text, number, currency, percent (optionally a progress bar), date, select, multi-select, status (To do
  / In progress / Done), checkbox, link, e-mail, phone, person, files, ID (numbered rows), created and last edited time
  and person, formula, relation, rollup and button. Plugins add others (stars, map places).
- "Default value" in a column's menu gives new rows a value to start with: a text, a number, a choice, the person who
  adds the row, today or some days later.
- A table column's menu (a click on its header) also adds a description of what the column is for, wraps long text,
  inserts a column on the left or right, and duplicates the column, with or without its values.
- "Choices" in the menu of a select, multi-select or status column lists its choices (also called options): type a name
  and press Enter to add one, then the next; rename, color, move or delete them there. It works in an empty database,
  and from a click on the property's name on a row's page.
- Calculations under a column: sum, average, median, min, max, count, percent checked and more.
- Row templates give new rows content and default values; one can be used for every new row.
- Sub-items (rows under a parent row) and dependencies ("Blocked by" / "Blocking", drawn on the timeline) are turned on
  in the database's ⋯ menu, under "Organise rows".
- A CSV file can be imported into a database; a database exports as CSV or JSON.

## Views, filters and sorting

Titles: Vues, filtres et tris | Ansichten, Filter und Sortierung | Vistas, filtros y orden | Viste, filtri e ordinamento
Keywords: view, views, board, kanban, gallery, calendar, timeline, gantt, filter, sort, group, linked, filters, filtered, sorted, sorting | vue, vues, galerie, calendrier, chronologie, filtre, filtrer, trier, grouper, liée, filtres, tri, tris | Ansicht, Ansichten, Board, Kanban, Galerie, Kalender, Zeitleiste, Filter, filtern, sortieren, gruppieren, verknüpft, Sortierung, gefiltert, gruppiert | vista, vistas, tablero, galería, calendario, cronología, filtro, filtrar, ordenar, agrupar, vinculada, filtros, orden | vista, viste, bacheca, galleria, calendario, sequenza temporale, filtro, filtrare, ordinare, raggruppare, collegata, filtri, ordinamento

- A database can have several views: table, board, list, gallery, calendar and timeline. Each has its own filters (and /
  or, relative dates such as "the next week", "me" for person columns), sorts, groups and visible columns.
- Cards are dragged between board columns, rows between calendar days to change their date, and bars along the
  timeline to move or stretch dates.
- "/linked view" shows an existing database in any page, with its own filters, sorts and views.
- The "/calendar" block shows the dated rows of several databases on one calendar, with a private iCal link to follow
  them in a phone or desktop calendar.

## Formulas, relations and rollups

Titles: Formules, relations et agrégations | Formeln, Relationen und Rollups | Fórmulas, relaciones y rollups | Formule, relazioni e rollup
Keywords: formula, formulas, calculate, calculation, relation, rollup, prop, relations, rollups | formule, formules, calculer, calcul, relation, agrégation, relations, agrégations, rollup | Formel, Formeln, berechnen, Berechnung, Relation, Verknüpfung, Rollup, Relationen, Verknüpfungen, Rollups | fórmula, fórmulas, calcular, cálculo, relación, relaciones, rollup | formula, formule, calcolare, calcolo, relazione, rollup, relazioni

- A formula column computes a value from its row: prop("Price") * 1.2, if(prop("Paid"), "OK", "To pay"),
  dateBetween(now(), prop("Due"), "days"). The editor checks a formula as it is typed and explains each function.
  Lists, methods (prop("Name").upper()), let, map, filter, find, some, every and sort work too; coalesce, ifEmpty and
  divide help with missing values.
- A relation links rows of two databases, one way or both ways. A rollup computes over the related rows: a total, the
  latest or earliest value by date, distinct values, only the rows matching a filter, or a rollup of a rollup.

## Forms

Titles: Formulaires | Formulare | Formularios | Moduli
Keywords: form, forms, survey, embed, signup, iframe | formulaire, formulaires, sondage, intégrer, inscription | Formular, Formulare, Umfrage, einbetten, Anmeldung | formulario, formularios, encuesta, incrustar, inscripción | modulo, moduli, sondaggio, incorporare, iscrizione

- "Form" in a database's toolbar makes a page that anyone with its link fills in without an account; each answer
  becomes a new row. Questions are columns (text, number, date, select, checkbox, e-mail, phone…), can be required, and
  can depend on an earlier answer. The form has a thank-you page, an optional password and end date, and code to show
  it in another website. Answers are limited to 10 a minute from one address.
- A button can open a form too: its answers then feed the button's steps, and such a form can get a public link.

## Buttons

Titles: Boutons | Schaltflächen | Botones | Pulsanti
Keywords: button, buttons, webhook, webhooks, variable, variables | bouton, boutons, webhook, webhooks | Schaltfläche, Schaltflächen, Knopf, Knöpfe, Button, Buttons, Webhook, Webhooks | botón, botones, webhook | pulsante, pulsanti, bottone, bottoni, webhook

- "/button" in a page, or a column of type Button in a database, runs steps when clicked: add a row to a database,
  change the current row, create a page (from a template or not), add text to a page, notify people, open a page or a
  link, call a webhook. It can first open a form.
- Steps run on the server with the rights of the person clicking. Texts may hold variables ({{today}}, {{user}},
  {{row.<column>}}, {{form.<field>}}, {{created.url}}…) and formulas ({{= dateAdd(prop("Due"), 1, "weeks")}}). {{row.…}}
  of a formula or rollup column is empty: write {{= prop("Total")}} for it. A formula or {{calc…}} takes from another
  database only when everyone who can open the place of the steps can open that database too and, for a step that writes
  or tells others, also everyone who can open what it writes to and the row it runs on; a public link on any of these
  stops it. A routine or button whose steps all only notify you uses all you can read.
- Webhooks reach addresses on the internet only, unless an administrator allows the local network; administrators can
  also turn webhooks off.

## Routines

Titles: Routines | Routinen | Rutinas | Routine
Keywords: routine, routines, automation, automations, automate, automated, automatic, automatically, trigger, triggers, workflow, rule, rules, condition, conditions, pause, paused | routine, routines, automatisation, automatisations, automatiser, automatique, automatiques, automatiquement, déclencheur, déclencher, règle, règles, condition, conditions, pause | Routine, Routinen, Automation, Automationen, Automatisierung, Automatisierungen, automatisieren, automatisiert, automatisch, automatische, Auslöser, auslösen, Regel, Regeln, Bedingung, Bedingungen, pausiert, angehalten | rutina, rutinas, automatización, automatizaciones, automatizar, automático, automática, automáticas, automáticamente, disparador, regla, reglas, condición, condiciones, pausada | routine, automazione, automazioni, automatizzare, automatico, automatica, automatiche, automaticamente, attivatore, regola, regole, condizione, condizioni, pausa

- A routine is something Whispmind does by itself (formerly "automation"). "Routines" in the sidebar lists your own;
  "Routines" above a database (on a phone under "More") lists that database's, for people who can edit it. "New routine"
  offers ready-made starts.
- "When": at set times, before or on a date, when something changes in a database (a row is added, changes or is
  removed, a column becomes a value), when certain weather is forecast, or only by hand. Under "More options": "Only if"
  (up to five conditions) and "Changes made by" (people, forms, connected services, agents).
- "What it does": send a message with your text; a task in words for the AI, where it is allowed; or fixed steps: add or
  change rows, create pages, add text to a page, notify people, call webhooks. For example: "Status becomes Paid → fill
  in the payment date".
- "Who is told": you, chosen people, or those of a person column. "Quietly" means in the notification list only.
- A new routine is off until you turn its switch on, except a message to yourself. "Try it once" shows what a message or
  a task would do; for a routine at set times or only by hand, "Run now" does it. "History" lists the last 20 runs and
  why one was skipped or failed. After five failures in a row a routine is paused and its owner told.
- It runs with its owner's rights, and only the owner turns it on and runs it. Whoever may change it and saves it takes
  it over. Nobody else sees a routine without a database, administrators included.
- Limits: 100 routines a person; 200 runs a day each, 60 an hour when changes set it off; 30 notices a person and hour.
  A routine can't change existing rows at set times, but for their rating, nor replace a page's text.
- Copies and most templates add routines paused. Guests can set up fixed steps in a database they can edit, without
  telling people.

## Schedules, weekdays and times

Titles: Planifications, jours de la semaine et heures | Zeitpläne, Wochentage und Uhrzeiten | Programación, días de la semana y horas | Pianificazioni, giorni della settimana e orari
Keywords: schedule, schedules, scheduled, weekday, weekdays, weekly, monthly, quarterly, yearly, recurring, monday, tuesday, wednesday, thursday, friday, saturday, sunday, timezone | planifier, planifié, planification, jour de la semaine, semaine, hebdomadaire, mensuel, mensuelle, trimestriel, annuel, récurrent, lundi, mardi, mercredi, jeudi, vendredi, samedi, dimanche, fuseau | Zeitplan, Zeitpläne, planen, Wochentag, Wochentage, Wochentagen, wöchentlich, monatlich, vierteljährlich, jährlich, regelmäßig, Montag, Dienstag, Mittwoch, Donnerstag, Freitag, Samstag, Sonntag, Uhrzeit, Uhrzeiten, Zeitzone | programar, programación, programada, día de la semana, semana, semanal, mensual, trimestral, anual, recurrente, lunes, martes, miércoles, jueves, viernes, sábado, domingo, zona horaria | pianificare, pianificazione, programmare, giorno della settimana, settimana, settimanale, mensile, trimestrale, annuale, ricorrente, lunedì, martedì, mercoledì, giovedì, venerdì, sabato, domenica, fuso orario

- A routine (automation) "At set times" runs every day, every week on the weekdays you choose (Monday and Thursday, for
  example), monthly on a day, quarterly or yearly. Every 2 or more days, weeks or months, a first day and a last one are
  under "More options". It acts on no row: it adds rows, creates pages, adds text to a page, notifies you or chosen
  people, gives the AI a task or calls a webhook.
- One routine can have up to 10 times: "Add another time" under "When". A further time is on the same days as the first,
  or on days of its own: every day at 08:00, 12:00 and 15:00, or every day at 08:00 and on Saturdays also at 12:00.
- Times missed while the server was off run once, within a day: of several, only the last one.
- In a month too short for the day chosen, the last day of the month is used.
- "Before or on a date" goes off for the date of each row, on the day or minutes to weeks before it, at the time of day
  you choose (09:00 by default) for dates without a time.
- Each routine has its own time zone, under "More options", which also decides what "today" is in its steps and
  conditions.
- A template can repeat in the same way: a new page or row every few days, on some weekdays or on a day of the month.
- Steps can write dates: {{today}}, {{now}}, or a formula such as {{= dateAdd(today(), 1, "weeks")}}.

## Weather conditions

Titles: Conditions météo | Wetterbedingungen | Condiciones del tiempo | Condizioni meteo
Keywords: weather, forecast, rain, raining, rains, snow, storm, temperature, sunny, dry | météo, prévision, prévisions, pluie, pleut, neige, tempête, orage, température, soleil | Wetter, Wetterbedingung, Wetterbericht, Vorhersage, Regen, regnet, Schnee, schneit, Sturm, Gewitter, Temperatur, sonnig, trocken | tiempo meteorológico, meteorología, clima, pronóstico, lluvia, llueve, nieve, tormenta, temperatura, seco | meteo, previsioni, pioggia, piove, neve, tempesta, temporale, temperatura, asciutto

- A routine (automation) can look at the weather: under "When", "When certain weather is forecast", or as a condition
  under "More options", "Add a weather condition"; then search for the place. It holds when the forecast for today, or
  for one of the next four days, says rain, snow, storm, wet, dry, a high above or below a temperature, or a low below
  one (°C). For example: every Friday at 17:00, only if tomorrow is dry, notify me.
- Steps after it can use {{weather.date}}, {{weather.summary}}, {{weather.max}}, {{weather.min}} and {{weather.place}}.
- When no forecast is to be had, the run is skipped, not failed. While the weather is off, a routine that waits for a
  forecast is skipped, and says so.
- The weather has to be turned on by an administrator (Administration › Security). Without it, "Add a weather condition"
  isn't shown.
- The Weather widget shows the weather of a place on a page or on the home page.

## AI in routines

Titles: L'IA dans les routines | KI in Routinen | La IA en las rutinas | L'IA nelle routine
Keywords: AI step, ask the AI, instructions | étape IA, demander à l'IA, instructions | KI-Schritt, KI fragen, Anweisung, Anweisungen | paso de IA, preguntar a la IA, instrucciones | passaggio IA, chiedere all'IA, istruzioni

- A routine (automation) can give the AI a task: under "What it does", "Describe a task in words". Fixed steps can begin
  with "Ask the AI" too, whose result the steps after it use.
- "What it may read": up to 5 pages, with their sub-pages if you like, up to 3 databases or a view of each, the row that
  set it off, the web, or everything you can read. Web searches are made from your task's text only.
- "Where the result goes": new rows in a database (10 at most; what is there already is left out, also under another
  name), the end of a page, a new page each time, or only a message to you. What the AI wrote is sent to nobody else: others
  are told where the result is.
- For new rows, "Look for each kind in" takes a column with choices: the routine then looks for each choice by itself,
  up to 10 rows of each and 30 in all. "Rate the entries" gives each entry a number from 0 to 100 by what you like, also
  those there already; a number you type yourself stays. "Add columns that help" adds a date, a price, "Added on", a
  rating, a reason, a column "Opinion" to mark what you liked, and a view "Best first". "New column with choices" makes a
  column for the kinds right there.
- "Ask me first" keeps the result in the routine's "History" until you press "Apply", for 14 days. It is needed when the
  routine reads everything and the result goes to anyone or anywhere but you.
- When a routine reads chosen pages, databases or everything, and its result goes anywhere but to you, the AI also
  checks the result, which then waits if the check finds text meant for an AI, or can't be made. A routine that reads
  only its row or the web isn't checked: turn on "Ask me first" to see its result before it is written.
- It runs with the rights and the daily requests of its owner, at most 20 times a day. Guests and API tokens can't set
  it up.
- An administrator has to allow AI runs and AI in routines (Administration › AI).

## Templates

Titles: Modèles | Vorlagen | Plantillas | Modelli
Keywords: template, templates, gallery, duplicate | modèle, modèles, galerie, dupliquer | Vorlage, Vorlagen, Vorlagengalerie, Galerie, duplizieren | plantilla, plantillas, galería, duplicar | modello, modelli, galleria, duplicare

- Mark a page as a template in its menu: empty pages then offer "Start from a template". "More templates…", or
  "Template gallery" in the command palette, opens the gallery: ready-made templates in your language (planning hub,
  project tracking, CRM, meeting notes, wiki, journal, reading list, budget), templates administrators shared with the
  whole server, and the template pages of your spaces.
- Using a template copies its page, subpages, databases, views, rows, row templates, routines and files. Copies don't
  change when the template does. The gallery says how many routines come with it, how many were added paused, and how
  many stayed behind: only those you may change are copied.
- A template can repeat: a new page or row every N days, on some days of the week, or on a day of the month.
- Templates travel as .whispmind-template.json files ("Export to a file", "Import a file").

## The planning hub: tasks, payments, appointments

Titles: Le centre de planification : tâches, paiements, rendez-vous | Die Planungszentrale: Aufgaben, Zahlungen, Termine | El centro de planificación: tareas, pagos, citas | Il centro di pianificazione: attività, pagamenti, appuntamenti
Keywords: planning, hub, payment, payments, bill, bills, invoice, invoices, appointment, appointments, household, subscription, subscriptions | planification, paiement, paiements, facture, factures, rendez-vous, abonnement, abonnements, échéances, foyer | Planungszentrale, Planung, Zahlung, Zahlungen, bezahlen, Rechnung, Rechnungen, Termin, Termine, Abonnement, Abonnements, Abos, Haushalt | planificación, pago, pagos, pagar, factura, facturas, cita, citas, suscripción, suscripciones, hogar | pianificazione, pagamento, pagamenti, pagare, fattura, fatture, bolletta, bollette, appuntamento, appuntamenti, abbonamento, abbonamenti

- "Planning hub" is a ready-made template of the gallery ("More templates…" on an empty page, or "Template gallery" in
  the command palette, under Work or Personal). It makes four linked databases (Tasks, Payments, Appointments, Ideas and
  events), a dashboard of what is due and a "Getting started" page.
- Bills and other payments go in Payments: amount, due day, status (Open, Scheduled, Paid), category, person
  responsible, and whether it repeats monthly, quarterly or yearly. Marked Paid, a payment gets its payment date, and a
  repeating one makes the next.
- Used in the app, its reminders are on: the day before a task's deadline, three days before a payment and on its due
  day, an hour before an appointment, to the people named in the row. Someone given a task is told.
- "Every Monday, add the weekly review" and two routines that ask the AI (a weekly summary, events nearby) are added
  paused: check them, then turn them on.
- Any database can do the same with a currency column, a date column and "Remind before…".

## Home page, widgets and dashboards

Titles: Accueil, widgets et tableaux de bord | Startseite, Widgets und Dashboards | Inicio, widgets y paneles | Home, widget e cruscotti
Keywords: home, homepage, start page, start, dashboard, dashboards, widget, widgets, chart, charts, progress, countdown, pomodoro, habit, clock, weather widget, quote, carousel, tile | accueil, page de démarrage, démarrage, tableau de bord, tableaux de bord, widget, widgets, graphique, graphiques, progression, rebours, habitude, horloge, météo, citation, carrousel, tuile | Startseite, Dashboard, Dashboards, Widget, Widgets, Diagramm, Diagramme, Fortschritt, Countdown, Gewohnheit, Uhr, Wetter, Zitat, Karussell, Kachel | inicio, página de inicio, panel, paneles, widget, widgets, gráfico, gráficos, progreso, temporizador, hábito, reloj, clima, cita del día, carrusel | home, pagina iniziale, cruscotto, cruscotti, widget, grafico, grafici, avanzamento, rovescia, abitudine, orologio, meteo, citazione, carosello

- Each person's home page shows widgets they arrange: recently visited pages, their to-dos, favorites, upcoming events,
  and the first rows of a database view, with up to three extra columns such as a due date or an owner.
- A page or a database can be your start page instead: "Use as my start page" in its menu (sidebar or page header) or in
  the command palette. "Back to my personal home" undoes it. Each person chooses their own.
- Widgets for any page, from the "/" menu: charts of a database (bars, columns, line, donut), progress bars, countdown,
  Pomodoro timer, habit tracker, clock, weather, quote of the day, image carousel, tasks.
- "/value" shows one figure of a database large (a sum, an average, a count, % checked, or one cell), coloured by
  thresholds, with a small curve over time.

## Search and the command palette

Titles: Recherche et palette de commandes | Suche und Befehlspalette | Búsqueda y paleta de comandos | Ricerca e tavolozza dei comandi
Keywords: search, searching, palette, shortcut, shortcuts, keyboard, ctrl, graph, find | rechercher, recherche, chercher, palette, raccourci, raccourcis, clavier, graphe, trouver, retrouver | suchen, Suche, Befehlspalette, Tastenkürzel, Tastatur, Graph, finden, finde, durchsuchen | buscar, búsqueda, paleta, atajo, atajos, teclado, grafo, encontrar, encuentro | cercare, ricerca, tavolozza, scorciatoia, scorciatoie, tastiera, grafo, trovare, trovo

- Ctrl+K (⌘K on a Mac) searches the titles and text of the pages you can read, without minding accents, and also
  inside attached files (PDFs, images and scans, text files) and database values. Filters: space, type, database,
  author, edited since; a search can be saved under a name.
- The same box is the command palette: new page, go to…, theme, share, history, move, print and more; ">" lists
  actions only.
- The page graph shows the pages and the links between them, and the local graph of a page those around it.

## Page history

Titles: Historique des pages | Seitenverlauf | Historial de páginas | Cronologia delle pagine
Keywords: history, version, versions, undo, revert, restored | historique, version, versions, annuler | Verlauf, Version, Versionen, rückgängig, Seitenverlauf, wiederherstellen | historial, versión, versiones, deshacer | cronologia, versione, versioni, annullare

- A page's history keeps versions automatically, with their authors. Changes are highlighted, and any version can be
  restored, or only one block of it (a deleted paragraph, or the older wording of a changed one).
- Ctrl+Z takes back the last changes while editing. Pages in the trash are restored from the trash.

## Import, export and backups

Titles: Import, export et sauvegardes | Import, Export und Sicherungen | Importación, exportación y copias | Importazione, esportazione e backup
Keywords: import, export, backup, backups, markdown, csv, word, docx, html, zip, migrate, notion, exported, pdf | importer, exporter, sauvegarde, sauvegardes, migrer, exportation, importation, exporte | importieren, exportieren, Sicherung, Sicherungen, Backup, migrieren, Import, Export, exportiert, Datensicherung | importar, exportar, copia de seguridad, migrar, importación, exportación, copias de seguridad | importare, esportare, backup, migrare, esportazione, importazione, copia di sicurezza

- Import Markdown, HTML, Word (.docx), text or CSV files, or a zip of them, from My account: folders become pages with
  subpages, CSV files databases, and an import can be undone as a whole. Other tools can be imported through their API.
- Export a page or a space as Markdown (a .zip with its files, databases as CSV and JSON), a database as CSV or JSON,
  and a page as PDF with Ctrl+P.
- Administrators download full backups and set automatic backups, every day or week, to a folder of the server or a
  WebDAV folder.

## Calendars

Titles: Calendriers | Kalender | Calendarios | Calendari
Keywords: calendar, calendars, google, caldav, ics, ical, webcal, sync, synced, synchronise, synchronize, icloud, outlook, subscribe | calendrier, calendriers, agenda, synchroniser, synchronisation, abonner | Kalender, synchronisieren, Synchronisierung, abonnieren, Kalenderabo, Kalenderadresse, ICS-Link | calendario, calendarios, sincronizar, sincronizo, sincronización, suscribirse | calendario, calendari, sincronizzare, sincronizzazione, abbonarsi

- Google Calendar plugin: "/google calendar" in a page syncs a database's date column with a Google calendar, both
  ways or one way; each person connects their own Google account.
- CalDAV calendar plugin: "/caldav" in a page syncs a database both ways with a calendar of a CalDAV server (Nextcloud,
  Radicale, iCloud, Fastmail…).
- A calendar can also be followed by its address: "/caldav", then the .ics link that many calendars offer (Google's
  "secret address in iCal format", a school's or a club's calendar). It is read only and needs no account: its events
  become rows of a database, read again every 15 minutes; one removed there goes to the trash.
- A calendar is a database for routines too: choose it under "When something changes in a database" to be told of new
  events.
- A database's calendar view shows its dated rows; the "/calendar" block shows those of several databases, with a
  private iCal link for phone and desktop calendars. Upcoming events show in a home page widget.
- An administrator turns these plugins on; guests can't use them.

## The AI assistant

Titles: L'assistant IA | Der KI-Assistent | El asistente de IA | L'assistente IA
Keywords: ai, assistant, model, claude, gpt, ollama, deepseek, chatbot, summarise, summarize, translate, voice, talk, speak, voice command, dictate, dictation, read aloud, microphone | ia, assistant, modèle d'IA, résumer, traduire, vocal, voix, parler, commande vocale, dicter, dictée, lire à voix haute, microphone | KI, KI-Assistent, Assistent, Assistenten, Modell, zusammenfassen, übersetzen, Sprachchat, Sprachbefehl, sprechen, vorlesen, diktieren, Mikrofon | ia, asistente, modelo de IA, resumir, traducir, voz, hablar, comando de voz, dictar, dictado, leer en voz alta, micrófono | ia, assistente, modello di IA, riassumere, tradurre, vocale, voce, parlare, comando vocale, dettare, dettatura, leggere ad alta voce, microfono

- When an administrator turns it on, select text and open "✨ AI" to summarise, translate, improve or continue it, or
  ask about it; the answer goes into the page only with a click.
- The round ✨ button opens the chat, about the open page or, with "Everything", about all you can read. The assistant
  looks into your pages and the rows of your databases by itself ("Which payments are still open?", with counts and
  sums), and on the web once you say yes. The answer names its sources. Questions about Whispmind are answered from
  this help.
- It also does what you ask for: add rows, change cells, write a page or add text to one, move something to the trash.
  It shows each change, to be applied with a click, or makes the small ones right away if you turn that on. Anything
  it changed can be undone for 30 days: press "Undo", or say or type "undo that".
- Nothing goes to the model without a click, or a routine someone set up. Pages and databases you can't read are never used
  for you.
- "Voice chat" beside the question field listens, sends what you said when you pause, and reads the answer aloud, in the
  language set under "Listening in". "Voice command" (the microphone) writes what you say in the field: press to
  speak and again to stop, or hold it down; look the text over, then press "Send". Escape stops both. They are there
  once an administrator sets up a service that understands speech, or allows the browser's or the device's speech
  recognition. They need HTTPS, but not in the Android app.
- The loudspeaker beside "Copy" reads any answer aloud, and stops it.
- Administrators choose the service (Anthropic, OpenAI or a compatible server, Mistral, Ollama), the requests per day
  for each person and for the whole server, the thinking effort of each use, and whether guests may use it
  (Administration › Plugins › AI assistant). For the voice, one speech service can understand and another read aloud;
  "Try the speech service" there tests them.

## What the AI assistant changes at once

Titles: Ce que l'assistant IA modifie aussitôt | Was der KI-Assistent sofort ändert | Lo que el asistente de IA cambia al momento | Ciò che l'assistente IA modifica subito
Keywords: at once, apply, waits, waiting, trust, trusted, spaces, undo, undone, redo | aussitôt, tout de suite, appliquer, attend, confiance, espaces, annuler, rétablir | sofort, übernehmen, wartet, warten, vertrauen, Bereiche, rückgängig, wiederherstellen | al momento, enseguida, aplicar, espera, confiar, confianza, espacios, deshacer, rehacer | subito, applicare, attende, aspetta, fidarsi, fiducia, spazi, annullare, ripristinare

- With "Apply the assistant's changes at once" (the settings button at the top of the chat, or My account › "AI"),
  small changes you ask for in the chat are made without another click. It is off at first.
- A change is made at once only where nobody but you can read it, or in a space you trust. It also waits when the assistant
  read something for it that others may have written elsewhere. Below the setting, tick the spaces you trust, such as the
  one of your household: everybody who writes there can then cause a change with what they write, and you can undo it.
- What guests, public forms, calendars, imported files and the web say always makes changes wait. So do large changes, the
  trash, templates, and what others would be told of or see through a public link.
- A change is made where the assistant writes it, before what it then looks up. An answer you stop may have changed
  something before: the chat shows it, with "Undo".
- An undo leaves what others changed since. A page or row they added to stays too, unless you choose "Move to the trash all
  the same".

## About me: what the assistant knows about you

Titles: À propos de moi : ce que l'assistant sait de vous | Über mich: was der Assistent über dich weiß | Sobre mí: lo que el asistente sabe de ti | Su di me: cosa sa di te l'assistente
Keywords: about me, myself, preferences, prefer, likes, dislikes, tastes, remember, personal | à propos de moi, préférences, préfère, goûts, aime, retenir, se souvenir, personnel | über mich, Vorlieben, Geschmack, mag, merken, erinnern, persönlich | sobre mí, preferencias, gustos, gusta, recordar, personal | su di me, preferenze, gusti, piace, ricordare, personale

- In My account › "AI", "About me" takes up to 2,000 characters on what you like, what you eat, whom you plan for and what
  should never be suggested. The settings of the chat lead there. The assistant goes by it in every chat, and a routine
  does when "Use what I wrote about me" is on under "What it may read".
- It is sent to the AI service with these questions and runs. A routine words its web searches without it; in the chat,
  the assistant knows it when it words one, and is told to put nothing private in a search. In the app, only you can read
  it: not administrators, other people, tokens or connected apps. Empty it to delete it.

## Conversations and thinking effort

Titles: Conversations et effort de réflexion | Unterhaltungen und Denkaufwand | Conversaciones y esfuerzo de razonamiento | Conversazioni e impegno di ragionamento
Keywords: conversation, conversations, chat, chats, effort, thinking, thorough, faster, maximum | conversation, conversations, discussion, chat, effort, réflexion, réfléchir, approfondi | Unterhaltung, Unterhaltungen, Gespräch, Gespräche, Chat, Chats, Chatverlauf, Denkaufwand, Aufwand, nachdenken, gründlich | conversación, conversaciones, chat, esfuerzo, razonamiento, pensar | conversazione, conversazioni, chat, impegno, ragionamento, riflettere

- When the administrator keeps conversations, those with the AI assistant are saved for their author alone: "History" at
  the top of the chat lists them, on any device. Choose one to go on with it; "Rename", "Delete" and "Delete all" manage
  them, "New conversation" starts afresh. One holds 200 messages at most, and an administrator may have old ones deleted.
- The thinking effort is chosen in the header of the chat: Standard (the administrator's), Fast, Thorough or Maximum, as
  far as the service offers them. It counts for every answer of the chat; a spoken question uses Fast unless you chose
  one. More effort gives better answers to hard questions, more slowly, and more rounds of looking up: the model is
  asked up to 3 times with Fast, 5 with Standard, 8 with Thorough or Maximum. Each time, and each web search, counts as
  one request. Guests always get the administrator's.
- The chat can be made wider or fill the window. An answer goes on being written when it is closed, and a dot on the ✨
  button tells when one has come.

## Looking things up, web search and suggested changes

Titles: Ce que l'assistant consulte, recherche web et changements proposés | Nachschlagen, Websuche und Änderungsvorschläge | Lo que consulta el asistente, búsqueda web y cambios sugeridos | Ciò che l'assistente consulta, ricerca web e modifiche suggerite
Keywords: assistant, AI, steps, step by step, web, web search, internet, online, research, suggest, suggests, suggested, suggestion, suggestions, proposal, searxng, brave, deepseek | assistant, IA, étapes, étape par étape, web, recherche web, chercher sur le web, internet, en ligne, proposer, propose, proposition, propositions, suggestion, suggestions | Assistent, KI, Schritt, Schritte, Schritten, schrittweise, Web, Websuche, im Web suchen, Internet, Internetsuche, online, Recherche, recherchieren, vorschlagen, Vorschlag, Vorschläge, Änderungsvorschläge | asistente, IA, pasos, paso a paso, web, búsqueda web, buscar en la web, internet, en línea, investigar, sugerir, sugiere, sugerencia, sugerencias, propuesta | assistente, IA, passaggi, passo per passo, web, ricerca web, cercare sul web, internet, online, suggerire, suggerisce, suggerimento, suggerimenti, proposta

- The assistant decides itself what a question needs. It can search your pages and rows, read a page or row in full,
  read a database, the rows of certain days, and this help, several at once and again after that. The answer shows each
  lookup in a line while it works. "Work in steps" of earlier versions is gone; its answers stay readable.
- It can search the web and read public pages when an administrator set up a search service and allowed the web. The
  first time, a card asks "Look this up on the web?": "Yes" counts for the conversation, "Always" for all, "No" for that
  answer. Typing or saying yes or no works too. No card when your question names the web or holds the address; with
  "don't search the web" in it, it is answered without. The chat's settings take back "Always" and a conversation's yes.
  Never for guests.
- The search service gets search words only, 120 characters at most, which the assistant words after reading what you
  asked about: 4 searches an answer, 60 an hour. The server reads the pages found itself.
- It changes or suggests: a new page, text for a page, new or changed rows, a ready-made template, something for the
  trash. Each one shows what it changes, can be undone for 30 days, and waits for "Apply" unless small changes are made
  at once. After something was read on the web, every change waits.
- My account › "AI" lists the changes of the last 30 days and the AI runs of your routines.
- An administrator allows AI runs, the web and AI in routines in Administration › AI; all are off at first. The search
  service (SearXNG, Brave Search or DeepSeek Search) is set in Administration › Plugins › AI assistant.

## API, MCP and plugins

Titles: API, MCP et plugins | API, MCP und Plugins | API, MCP y plugins | API, MCP e plugin
Keywords: api, token, tokens, mcp, agent, agents, integration, plugin, plugins, extension, script, zapier, n8n, integrations, extensions | jeton, jetons, intégration, extension, extensions | Token, Integration, Erweiterung, Integrationen, Erweiterungen, Schnittstelle | token, integración, extensión, extensiones, integraciones | token, integrazione, estensione, estensioni, integrazioni

- My account › API tokens: personal tokens, per space, read-only or read and write, for the REST API: pages as
  Markdown, database queries, rows, files, search.
- The built-in MCP server connects Claude or another AI agent to search, read and write your pages and databases
  within the spaces you choose; every change it makes is logged.
- Plugins add blocks, column types, routes, scheduled tasks and formula functions. Administrators turn them on in
  Administration › Plugins and install new ones from a .zip. Built in: Embeds, Nextcloud, Google Calendar, CalDAV
  calendar, Ratings, Test management, Map, AI assistant.

## Phone, offline and desktop

Titles: Téléphone, hors ligne et ordinateur | Handy, offline und Desktop | Teléfono, sin conexión y escritorio | Telefono, offline e desktop
Keywords: phone, mobile, android, iphone, ipad, install, installed, offline, desktop, windows, macos, linux, pwa, smartphone, app store | téléphone, portable, installer, déconnecté, bureau, hors ligne, smartphone, mobile | Handy, Smartphone, mobil, installieren, offline, Desktop, Mobilgerät, ohne Internet | teléfono, móvil, instalar, conexión, escritorio, sin conexión, descargar | telefono, cellulare, installare, offline, desktop, senza connessione, smartphone

- Whispmind works on phones and installs as an app from the browser (over HTTPS): the sidebar becomes a drawer, an
  editing bar sits above the keyboard, and database rows show as cards.
- Offline, pages already opened stay readable and editable; changes sync when the connection comes back.
- The desktop app (Windows, macOS, Linux) connects to one or more servers, or keeps a space on the computer with no
  server; spaces of a server can be synced to work without a connection.
- Notifications on a phone or computer are turned on for each device.

## Your account, security and appearance

Titles: Compte, sécurité et apparence | Konto, Sicherheit und Darstellung | Cuenta, seguridad y apariencia | Account, sicurezza e aspetto
Keywords: account, security, profile, password, 2fa, factor, authentication, authenticator, passkey, passkeys, language, theme, dark, font, appearance, login, signin, themes, dark mode, languages | compte, sécurité, profil, mot de passe, authentification, facteurs, clé d'accès, langue, thème, sombre, police, apparence, connexion, mode sombre, langues, thèmes | Konto, Sicherheit, Profil, Passwort, Authentifizierung, Faktor, Anmeldung, Passkey, Sprache, Design, dunkel, Schriftart, Darstellung, anmelden, Dunkelmodus, dunkles, Schrift, Sprachen | cuenta, seguridad, perfil, contraseña, autenticación, factores, llave de acceso, idioma, tema, oscuro, fuente, apariencia, sesión, modo oscuro, idiomas | account, sicurezza, profilo, password, autenticazione, fattori, passkey, lingua, tema, scuro, carattere, aspetto, accedere, modalità scura, lingue

- My account: name, e-mail, password, picture, language (English, French, German, Spanish, Italian), light, dark or
  system theme, colour themes of your own, e-mail choices, connected services, imports, and deleting the account with
  its data.
- Two-factor authentication with an authenticator app (with recovery codes), and passkeys to sign in without typing.
- A lost phone, or a device you don't know: My account › "Where you are signed in" lists your devices. "Sign out" ends
  one, "Sign out everywhere else" all others, at once, with their notifications; no new password is needed. The Android app goes on showing what it already has
  until it reaches the server: reminders for up to 14 days, its widgets for up to 7.
- The Android app has widgets for the home screen of the phone: "Today" (appointments of the calendars on the home page,
  to-dos, reminders), "Tasks" (planned to-dos, ticked off there), "A list" (one view of one database, such as a shopping
  list, with up to two columns; a box ticks entries off) and "Quick" (note, search, assistant). Hold a finger on
  the phone's home screen, choose "Widgets" and look for Whispmind. To change a list later, hold it and press the pencil
  (Android 12 and later).
- Fonts of pages: Default, Sans, Serif, Mono, or fonts added by administrators.
- The guided tour of the features opens again from My account or the command palette.

## Administration

Titles: Administration | Administration | Administración | Amministrazione
Keywords: admin, administrator, administration, user, users, member, members, invitation, disable, activity, log, audit, branding, logo, sso, scim, smtp, settings, invite, admins | administrateur, utilisateur, utilisateurs, membre, membres, désactiver, activité, logo, paramètres, réglages, inviter, administrateurs | Administrator, Administratorin, Benutzer, Mitglied, Mitglieder, Einladung, deaktivieren, Protokoll, Einstellungen, Administratoren, Einladungen, Admin | administrador, usuario, usuarios, miembro, miembros, invitación, desactivar, registro, ajustes, configuración, administradores, invitar | amministratore, utente, utenti, membro, membri, invito, disattivare, registro, impostazioni, amministratori, invitare

- Administrators invite people by link (valid 7 days), make them administrators or members, disable accounts, and
  manage guests and groups.
- The activity log lists sign-ins, shares, public links, exports, deletions, roles and settings.
- Administration also holds e-mail (SMTP or Resend), sign-in (single sign-on with OpenID Connect providers, SCIM),
  branding (a name and logo), backups, security options, templates, forms, mini-sites, fonts and plugins.
