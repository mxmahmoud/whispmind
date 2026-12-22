# Whispmind help

Whispmind is a self-hosted workspace for notes and databases, used in a web browser, as an app installed on a phone or
computer, or in its desktop app. It has: pages and subpages with a block editor ("/" commands, to-dos, tables, toggles,
callouts, columns, code, equations, diagrams, drawings, images, files, audio and video), edited together in real time;
comments and @mentions; a personal space and shared spaces, sharing with people, groups and guests, public links and
mini-sites; databases with typed columns, formulas, relations, rollups, sub-items and dependencies, shown as tables,
boards, lists, galleries, calendars and timelines; public forms; buttons and database automations (when a row is
added, a column changes, a date arrives, or on a schedule) that add or change rows, create pages, add text to a page,
notify people or call webhooks; reminders from dates in pages or added by hand, with "Later"; a notifications page,
phone notifications and e-mail; one list of all to-dos; daily notes and quick capture; a home page with widgets and
dashboards; templates and a template gallery; search, also inside attached files; page history; import, export and
backups; a REST API and an MCP server for AI agents; plugins (Google Calendar, CalDAV calendars, Nextcloud, maps,
ratings, and this AI assistant); offline use. The help gives labels in English: the app shows them in each person's
language.

## Pages and the sidebar

Keywords: subpage, sidebar, trash, restore, delete, favorite, favourite, icon, emoji, cover, move, lock, tab, width | barre latérale, corbeille, restaurer, supprimer, favori, icône, couverture, déplacer, verrouiller, onglet, largeur | Unterseite, Unterseiten, Seitenleiste, Papierkorb, wiederherstellen, löschen, Favorit, Favoriten, Symbol, Titelbild, verschieben, sperren, Tab, Breite | subpágina, barra lateral, papelera, restaurar, eliminar, borrar, favorito, icono, portada, mover, bloquear, pestaña, ancho | sottopagina, sottopagine, barra laterale, cestino, ripristinare, eliminare, preferito, preferiti, icona, copertina, spostare, bloccare, scheda, larghezza

- Pages form a tree in the sidebar: any page can hold subpages, and pages are dragged in the sidebar to reorder or
  nest them. "Move to…" in a page's menu moves it, with its subpages, to another space.
- A deleted page goes to the trash, where it can be restored, or deleted for good.
- A page has an optional icon and cover image (uploaded, linked, or found in free photo libraries), and a "Full width"
  option. Favorites are listed at the top of the sidebar.
- "Lock" (in the page's menu or the command palette) protects a page or a database against accidental edits.
- Tabs of open pages, as in a web browser, can be turned on in My account › Appearance.

## Writing in the editor

Keywords: editor, block, blocks, slash, heading, toggle, callout, table, code, equation, latex, mermaid, diagram, drawing, image, video, audio, file, attachment, colour, color, highlight, synced, print | éditeur, bloc, blocs, dépliante, encadré, tableau, équation, diagramme, dessin, vidéo, fichier, pièce jointe, couleur, surligner, synchronisé, imprimer | Editor, Block, Blöcke, Überschrift, Aufklappliste, Hinweisbox, Tabelle, Gleichung, Diagramm, Zeichnung, Bild, Datei, Anhang, Farbe, hervorheben, synchronisiert, drucken | editor, bloque, bloques, encabezado, desplegable, tabla, código, ecuación, diagrama, dibujo, imagen, vídeo, archivo, adjunto, color, resaltar, sincronizado, imprimir | editor, blocco, blocchi, intestazione, scomparsa, tabella, codice, equazione, diagramma, disegno, immagine, allegato, colore, evidenziare, sincronizzato, stampare

- Type "/" in a page for the list of blocks: headings, lists, to-do lists, tables, toggles, callouts, columns, quotes,
  code (coloured by its language), equations ("/equation", or $…$ in a line), Mermaid diagrams ("/mermaid"), drawings
  ("/drawing"), images, files, audio ("/audio"), video ("/video"), databases, linked views, widgets and more.
- "@" links to a page or a database row, mentions a person, or writes a date.
- Selected text can be made bold or italic, linked, coloured and highlighted (Ctrl+Shift+H for yellow).
- Several blocks can be selected at once (a rectangle drawn from the margin, Shift+click, or Ctrl+A twice) to copy,
  cut, delete, duplicate, colour or move them together.
- Synced blocks show the same blocks in several pages ("Turn into synced block", or "/synced").
- Images can be resized, aligned, captioned, cropped and opened full screen. PDFs show in the page, with highlights and
  comments on passages.
- Several people can edit a page at the same time and see each other's changes live.
- Ctrl+P prints a page or saves it as PDF.

## Sharing, spaces, guests and groups

Keywords: share, sharing, space, spaces, permission, access, role, owner, viewer, commenter, guest, guests, group, invite, public, password, mini-site, website, publish | partager, partage, espace, espaces, permission, accès, rôle, propriétaire, lecteur, invité, invités, groupe, inviter, public, mini-site, publier | teilen, freigeben, Freigabe, Bereich, Bereiche, Berechtigung, Zugriff, Rolle, Besitzer, Gast, Gäste, Gruppe, einladen, öffentlich, Passwort, Mini-Site, Website, veröffentlichen | compartir, espacio, espacios, permiso, acceso, rol, propietario, invitado, invitados, grupo, invitar, público, contraseña, minisitio, publicar | condividere, spazio, spazi, permesso, accesso, ruolo, proprietario, ospite, ospiti, gruppo, invitare, pubblico, password, mini-sito, pubblicare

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

Keywords: comment, comments, reply, thread, resolve, mention, mentioned | commentaire, commentaires, répondre, réponse, fil, résoudre, mention, mentionner | Kommentar, Kommentare, kommentieren, antworten, Antwort, erwähnen, Erwähnung | comentario, comentarios, comentar, responder, respuesta, hilo, resolver, mencionar, mención | commento, commenti, commentare, rispondere, risposta, risolvere, menzionare, menzione

- Comment on a selected passage, or on the whole page. Comments form threads with replies, can be resolved and
  reopened, and follow their passage as the page changes.
- "@" and a person's name, in a comment or in the page, mentions them: they are notified in Notifications, on their
  devices, and by e-mail if they chose it.

## Reminders

Keywords: reminder, reminders, remind, snooze, alarm, deadline | rappel, rappels, rappeler, tard, échéance, alarme | Erinnerung, Erinnerungen, erinnern, erinnere, erinnert, später, fällig, Frist, Wecker | recordatorio, recordatorios, recordar, recuérdame, recordarme, posponer, vencimiento, alarma | promemoria, ricordare, ricordami, ricordarmi, tardi, posticipare, scadenza, sveglia

- Dates written in a page with "@", in plain words ("@tomorrow 9am", "@friday", "@in 3 days"), can carry a reminder.
- Reminders of your own: Notifications › "New reminder", or "Remind me about this page…" in a page's menu in the
  sidebar. Choose in 1 hour, tomorrow at 9:00, next week at 9:00, or "Pick a date and time…". A reminder without a
  page puts a note with its text in your inbox. Quick capture (Ctrl+Alt+N) has an optional "Remind me" time too.
- A reminder that is due has "Later": in 1 hour, tomorrow at 9:00, next week at 9:00, or any time up to a year ahead.
- Reminders arrive in Notifications, as notifications on phones and computers where they are turned on, and by e-mail
  as each person chose in My account.
- For dates in a database (a payment, a deadline, an appointment), an automation "when a date arrives" with the step
  "Notify people" tells the people of a person column, chosen people, or its author.
- A repeating to-do moves its date on when checked, reminder included.
- Each person can have 500 reminders of their own not done yet. Guests add theirs from a page shared with them.

## Notifications and e-mail

Keywords: notification, notifications, notify, notified, inbox, feed, unread, e-mail, email, mail, push, bell | notification, notifications, notifier, boîte de réception, courriel, mail, cloche | Benachrichtigung, Benachrichtigungen, benachrichtigen, Posteingang, ungelesen, E-Mail, Mail, Glocke | notificación, notificaciones, notificar, bandeja de entrada, correo, campana | notifica, notifiche, notificare, posta in arrivo, mail, campanella

- The Notifications page lists mentions, replies to your comments, reminders, and notices sent by automations and
  buttons (with a bell); each opens its page or row, and any entry can become a reminder with "Remind me later".
- Notifications reach phones and computers where they are turned on, and e-mail when the server has e-mail set up. In
  My account, each person chooses the e-mails they get: reminders, mentions, replies, notices from automations and
  buttons.
- Notes from quick capture, and reminders without a page, land in the inbox, to be filed later.
- Read notices are removed after 90 days.

## Tasks and to-dos

Keywords: task, tasks, todo, todos, checkbox, checked, overdue, repeat, repeating | tâche, tâches, case à cocher, cocher, retard, répéter, récurrent | Aufgabe, Aufgaben, Kontrollkästchen, abhaken, überfällig, wiederholen, wiederkehrend | tarea, tareas, casilla, marcar, atrasada, repetir, recurrente | attività, compito, compiti, casella, spuntare, ritardo, ripetere, ricorrente

- To-dos are the checkboxes of the editor: type "[]" or choose "To-do list" in the "/" menu.
- "Tasks", in the sidebar under Notifications, lists every unchecked to-do of the pages you can read, by page or by
  date (overdue, today, next 7 days, later, no date), filtered by space, by those mentioning you, or by those with a
  date. Checking one there checks it in its page. "Done lately" lists what was checked in the last 7 days.
- A to-do can repeat: once checked, its date moves on to the next day, week, month or chosen days.
- Tasks kept in a database are rows, with a status or checkbox column, a date and a person; a view filtered on "me"
  and on dates shows one's own. The home page has a Tasks widget.

## Daily notes and quick capture

Keywords: journal, daily, diary, capture, quick | journal, quotidien, quotidienne, capture, rapide | Tagebuch, Journal, täglich, Schnellnotiz, erfassen | diario, diaria, captura, rápida | diario, giornaliero, cattura, rapida

- Daily notes are off until turned on in My account › Appearance ("Show daily notes"). Then "Today's note" (Ctrl+Alt+J,
  or ⌃⌥J on a Mac) opens the page of the day under a Journal page in your personal space, with the previous and next
  notes, a calendar to open any day, and an optional template for new notes.
- Quick capture (Ctrl+Alt+N, or ⌘⌥N on a Mac, or shared from another app to the installed app) drops a note in your
  inbox, to be filed later, with an optional reminder.

## Databases

Keywords: database, databases, column, columns, property, properties, row, rows, field, currency, csv | base de données, colonne, colonnes, propriété, ligne, lignes, champ, devise | Datenbank, Datenbanken, Spalte, Spalten, Eigenschaft, Zeile, Zeilen, Feld, Währung | base de datos, columna, columnas, propiedad, fila, filas, campo, moneda | database, colonna, colonne, proprietà, riga, righe, campo, valuta

- A database is a page of its own, or sits inside a page ("/database"). Each row is also a page, with its properties at
  the top and any content below; it opens in a side panel or as a full page.
- Column types: text, number, currency, percent (optionally a progress bar), date, select, multi-select, status (To do
  / In progress / Done), checkbox, link, e-mail, phone, person, files, ID (numbered rows), created and last edited time
  and person, formula, relation, rollup and button. Plugins add others (stars, map places).
- Calculations under a column: sum, average, median, min, max, count, percent checked and more.
- Row templates give new rows content and default values; one can be used for every new row.
- Sub-items (rows under a parent row) and dependencies ("Blocked by" / "Blocking", drawn on the timeline) are turned on
  in the database's ⋯ menu, under "Organise rows".
- A CSV file can be imported into a database; a database exports as CSV or JSON.

## Views, filters and sorting

Keywords: view, views, board, kanban, gallery, calendar, timeline, gantt, filter, sort, group, linked | vue, vues, galerie, calendrier, chronologie, filtre, filtrer, trier, grouper, liée | Ansicht, Ansichten, Board, Kanban, Galerie, Kalender, Zeitleiste, Filter, filtern, sortieren, gruppieren, verknüpft | vista, vistas, tablero, galería, calendario, cronología, filtro, filtrar, ordenar, agrupar, vinculada | vista, viste, bacheca, galleria, calendario, sequenza temporale, filtro, filtrare, ordinare, raggruppare, collegata

- A database can have several views: table, board, list, gallery, calendar and timeline. Each has its own filters (and /
  or, relative dates such as "the next week", "me" for person columns), sorts, groups and visible columns.
- Cards are dragged between board columns, rows between calendar days to change their date, and bars along the
  timeline to move or stretch dates.
- "/linked view" shows an existing database in any page, with its own filters, sorts and views.
- The "/calendar" block shows the dated rows of several databases on one calendar, with a private iCal link to follow
  them in a phone or desktop calendar.

## Formulas, relations and rollups

Keywords: formula, formulas, calculate, calculation, relation, rollup, prop | formule, formules, calculer, calcul, relation, agrégation | Formel, Formeln, berechnen, Berechnung, Relation, Verknüpfung, Rollup | fórmula, fórmulas, calcular, cálculo, relación | formula, formule, calcolare, calcolo, relazione, rollup

- A formula column computes a value from its row: prop("Price") * 1.2, if(prop("Paid"), "OK", "To pay"),
  dateBetween(now(), prop("Due"), "days"). The editor checks a formula as it is typed and explains each function.
  Lists, methods (prop("Name").upper()), let, map, filter, find, some, every and sort work too; coalesce, ifEmpty and
  divide help with missing values.
- A relation links rows of two databases, one way or both ways. A rollup computes over the related rows: a total, the
  latest or earliest value by date, distinct values, only the rows matching a filter, or a rollup of a rollup.

## Forms

Keywords: form, forms, survey, embed, signup, iframe | formulaire, formulaires, sondage, intégrer, inscription | Formular, Formulare, Umfrage, einbetten, Anmeldung | formulario, formularios, encuesta, incrustar, inscripción | modulo, moduli, sondaggio, incorporare, iscrizione

- "Form" in a database's toolbar makes a page that anyone with its link fills in without an account; each answer
  becomes a new row. Questions are columns (text, number, date, select, checkbox, e-mail, phone…), can be required, and
  can depend on an earlier answer. The form has a thank-you page, an optional password and end date, and code to show
  it in another website. Answers are limited to 10 a minute from one address.
- A button can open a form too: its answers then feed the button's steps, and such a form can get a public link.

## Buttons

Keywords: button, buttons, step, steps, webhook | bouton, boutons, étape, étapes, webhook | Schaltfläche, Schaltflächen, Knopf, Button, Schritt, Schritte, Webhook | botón, botones, paso, pasos, webhook | pulsante, pulsanti, bottone, passo, passi, webhook

- "/button" in a page, or a column of type Button in a database, runs steps when clicked: add a row to a database,
  change the current row, create a page (from a template or not), add text to a page, notify people, open a page or a
  link, call a webhook. It can first open a form.
- Steps run on the server with the rights of the person clicking. Texts may hold variables ({{today}}, {{user}},
  {{row.<column>}}, {{form.<field>}}, {{created.url}}…) and formulas ({{= dateAdd(prop("Due"), 1, "weeks")}}).
- Webhooks reach addresses on the internet only, unless an administrator allows the local network; administrators can
  also turn webhooks off.

## Automations

Keywords: automation, automations, automate, automatic, automatically, notified, trigger, schedule, scheduled, workflow, rule | automatisation, automatisations, automatiser, automatique, automatiquement, déclencheur, planifier, planification, règle | Automatisierung, Automatisierungen, automatisieren, automatisch, Auslöser, Zeitplan, Regel | automatización, automatizaciones, automatizar, automático, automáticamente, disparador, programar, programación, regla | automazione, automazioni, automatizzare, automatico, automaticamente, attivatore, pianificazione, programmare, regola

- A database's automations run steps by themselves: when a row is added, when a column changes, when a date arrives,
  or on a schedule (every N days, weeks on chosen days, or months on a day, at a time in a time zone). For example:
  "Status set to Paid → fill in the payment date".
- Their steps are those of buttons: add or change rows, create pages, add text to a page, notify people (the people of
  a person column, chosen people, or the automation's author), call webhooks. Steps on a schedule act on no row.
- To be told about a date in a row (a payment, a deadline), use "when a date arrives" with "Notify people".
- Each automation lists its last runs, their duration and errors. A time missed while the server was off still runs
  once, within a day.
- Nobody is notified of their own change. A person gets at most 30 notices an hour from buttons and automations.
- With AI runs and AI in automations allowed, an automation can start with one "Ask the AI" step: it follows your
  instructions on the row, a view, pages or the web, and gives a text, values or new rows to the steps after it.
- "Run again" in the list repeats a failed or skipped run. The Planning hub template brings two automations that ask
  the AI, switched off.
- AI agents connected through MCP can manage automations too, without webhook or notify steps.

## Templates

Keywords: template, templates, gallery, duplicate, repeat | modèle, modèles, galerie, dupliquer, répéter | Vorlage, Vorlagen, Galerie, duplizieren, wiederholen | plantilla, plantillas, galería, duplicar, repetir | modello, modelli, galleria, duplicare, ripetere

- Mark a page as a template in its menu: empty pages then offer "Start from a template". "More templates…", or
  "Template gallery" in the command palette, opens the gallery: ready-made templates in your language (project
  tracking, CRM, meeting notes, wiki, journal, reading list, budget), templates administrators shared with the whole
  server, and the template pages of your spaces.
- Using a template copies its page, subpages, databases, views, rows, row templates and files. Copies don't change
  when the template does.
- A template can repeat: a new page or row every N days, on some days of the week, or on a day of the month.
- Templates travel as .whispmind-template.json files ("Export to a file", "Import a file").

## Home page, widgets and dashboards

Keywords: home, homepage, dashboard, widget, widgets, chart, progress, countdown, pomodoro, habit, clock, weather, quote, carousel, tile | accueil, tableau de bord, widget, graphique, progression, rebours, habitude, horloge, météo, citation, carrousel, tuile | Startseite, Dashboard, Widget, Widgets, Diagramm, Fortschritt, Countdown, Gewohnheit, Uhr, Wetter, Zitat, Karussell, Kachel | inicio, panel, widget, gráfico, progreso, temporizador, hábito, reloj, clima, cita, carrusel | cruscotto, widget, grafico, avanzamento, rovescia, abitudine, orologio, meteo, citazione, carosello

- Each person's home page shows widgets they arrange: recently visited pages, their to-dos, favorites, upcoming events,
  and the first rows of a database view, with up to three extra columns such as a due date or an owner.
- Widgets for any page, from the "/" menu: charts of a database (bars, columns, line, donut), progress bars, countdown,
  Pomodoro timer, habit tracker, clock, weather, quote of the day, image carousel, tasks.
- "/value" shows one figure of a database large (a sum, an average, a count, % checked, or one cell), coloured by
  thresholds, with a small curve over time.

## Search and the command palette

Keywords: search, searching, palette, shortcut, shortcuts, keyboard, ctrl, graph | rechercher, recherche, palette, raccourci, raccourcis, clavier, graphe | suchen, Suche, Befehlspalette, Tastenkürzel, Tastatur, Graph | buscar, búsqueda, paleta, atajo, atajos, teclado, grafo | cercare, ricerca, tavolozza, scorciatoia, scorciatoie, tastiera, grafo

- Ctrl+K (⌘K on a Mac) searches the titles and text of the pages you can read, without minding accents, and also
  inside attached files (PDFs, images and scans, text files) and database values. Filters: space, type, database,
  author, edited since; a search can be saved under a name.
- The same box is the command palette: new page, go to…, theme, share, history, move, print and more; ">" lists
  actions only.
- The page graph shows the pages and the links between them, and the local graph of a page those around it.

## Page history

Keywords: history, version, versions, undo, revert | historique, version, versions, annuler | Verlauf, Version, Versionen, rückgängig | historial, versión, versiones, deshacer | cronologia, versione, versioni, annullare

- A page's history keeps versions automatically, with their authors. Changes are highlighted, and any version can be
  restored, or only one block of it (a deleted paragraph, or the older wording of a changed one).
- Ctrl+Z takes back the last changes while editing. Pages in the trash are restored from the trash.

## Import, export and backups

Keywords: import, export, backup, backups, markdown, csv, word, docx, html, zip, migrate, notion | importer, exporter, sauvegarde, sauvegardes, migrer | importieren, exportieren, Sicherung, Sicherungen, Backup, migrieren | importar, exportar, copia de seguridad, migrar | importare, esportare, backup, migrare

- Import Markdown, HTML, Word (.docx), text or CSV files, or a zip of them, from My account: folders become pages with
  subpages, CSV files databases, and an import can be undone as a whole. Other tools can be imported through their API.
- Export a page or a space as Markdown (a .zip with its files, databases as CSV and JSON), a database as CSV or JSON,
  and a page as PDF with Ctrl+P.
- Administrators download full backups and set automatic backups, every day or week, to a folder of the server or a
  WebDAV folder.

## Calendars

Keywords: calendar, calendars, google, caldav, ics, ical, webcal, sync, synchronise, synchronize, icloud, outlook | calendrier, calendriers, agenda, synchroniser | Kalender, synchronisieren | calendario, calendarios, sincronizar | calendario, calendari, sincronizzare

- Google Calendar plugin: "/google calendar" in a page syncs a database's date column with a Google calendar, both
  ways or one way; each person connects their own Google account.
- CalDAV calendar plugin: syncs a database both ways with a calendar of a CalDAV server (Nextcloud, Radicale, iCloud,
  Fastmail…). It can also follow a calendar by its .ics address, read only, into a database: the address is read every
  15 minutes.
- A database's calendar view shows its dated rows; the "/calendar" block shows those of several databases, with a
  private iCal link for phone and desktop calendars. Upcoming events show in a home page widget.
- An administrator turns these plugins on; guests can't use them.

## The AI assistant

Keywords: ai, assistant, conversation, conversations, model, claude, gpt, ollama, chatbot, research, web | ia, assistant, conversation, conversations, modèle, recherche, étapes | KI, Assistent, Unterhaltung, Unterhaltungen, Modell, Recherche, Schritten | ia, asistente, conversación, conversaciones, modelo, investigar, pasos | ia, assistente, conversazione, conversazioni, ricerca, passaggi

- When an administrator turns it on, select text and open "✨ AI" to summarise, translate, improve or continue it, or
  ask about it; the answer goes into the page only with a click.
- The round ✨ button opens a chat about the open page, or, with "Everything", about all the pages you can read, citing
  the pages it answers from. Conversations are kept for their author until deleted, when the administrator keeps them.
- A conversation can be made faster or more thorough (Fast, Thorough, Maximum) when the service allows it.
- "Work in steps" (above the question, or "Work this out in steps" under an answer) is for longer tasks, once an
  administrator allows AI runs and conversations are kept. A card first shows the steps and what may be read; you choose
  Standard or Thorough. It runs on the server, also with the app closed, and a dot on the ✨ button tells of the answer.
- Such a run can search the web when allowed (never for guests), and suggest changes to pages and rows: each is made
  only when you apply it.
- In a chat the assistant changes nothing by itself, and nothing goes to the model without a click, or an automation
  someone set up. Pages you can't read are never used for you.
- Administrators choose the service (Anthropic, OpenAI or a compatible server, Mistral, Ollama), the limits per day,
  and whether guests may use it. AI runs and their web search are off until turned on.

## API, MCP and plugins

Keywords: api, token, tokens, mcp, agent, agents, integration, plugin, plugins, extension, script, zapier, n8n | jeton, jetons, intégration, extension | Token, Integration, Erweiterung | token, integración, extensión | token, integrazione, estensione

- My account › API tokens: personal tokens, per space, read-only or read and write, for the REST API: pages as
  Markdown, database queries, rows, files, search.
- The built-in MCP server connects Claude or another AI agent to search, read and write your pages and databases
  within the spaces you choose; every change it makes is logged.
- Plugins add blocks, column types, routes, scheduled tasks and formula functions. Administrators turn them on in
  Administration › Plugins and install new ones from a .zip. Built in: Embeds, Nextcloud, Google Calendar, CalDAV
  calendar, Ratings, Test management, Map, AI assistant.

## Phone, offline and desktop

Keywords: phone, mobile, android, iphone, ipad, install, installed, offline, desktop, windows, macos, linux, pwa | téléphone, portable, installer, déconnecté, bureau | Handy, Smartphone, mobil, installieren, offline, Desktop | teléfono, móvil, instalar, conexión, escritorio | telefono, cellulare, installare, offline, desktop

- Whispmind works on phones and installs as an app from the browser (over HTTPS): the sidebar becomes a drawer, an
  editing bar sits above the keyboard, and database rows show as cards.
- Offline, pages already opened stay readable and editable; changes sync when the connection comes back.
- The desktop app (Windows, macOS, Linux) connects to one or more servers, or keeps a space on the computer with no
  server; spaces of a server can be synced to work without a connection.
- Notifications on a phone or computer are turned on for each device.

## Your account, security and appearance

Keywords: account, security, profile, password, 2fa, authentication, authenticator, passkey, passkeys, language, theme, dark, font, appearance, login, signin | compte, sécurité, profil, mot de passe, authentification, clé d'accès, langue, thème, sombre, police, apparence, connexion | Konto, Sicherheit, Profil, Passwort, Authentifizierung, Passkey, Sprache, Design, dunkel, Schriftart, Darstellung, anmelden | cuenta, seguridad, perfil, contraseña, autenticación, llave de acceso, idioma, tema, oscuro, fuente, apariencia, sesión | account, sicurezza, profilo, password, autenticazione, passkey, lingua, tema, scuro, carattere, aspetto, accedere

- My account: name, e-mail, password, picture, language (English, French, German, Spanish, Italian), light, dark or
  system theme, colour themes of your own, e-mail choices, connected services, imports, and deleting the account with
  its data.
- Two-factor authentication with an authenticator app (with recovery codes), and passkeys to sign in without typing.
- Fonts of pages: Default, Sans, Serif, Mono, or fonts added by administrators.
- The guided tour of the features opens again from My account or the command palette.

## Administration

Keywords: admin, administrator, administration, user, users, member, members, invitation, disable, activity, log, audit, branding, logo, sso, scim, smtp, settings | administrateur, utilisateur, utilisateurs, membre, membres, désactiver, activité, logo, paramètres, réglages | Administrator, Administratorin, Benutzer, Mitglied, Mitglieder, Einladung, deaktivieren, Protokoll, Einstellungen | administrador, usuario, usuarios, miembro, miembros, invitación, desactivar, registro, ajustes, configuración | amministratore, utente, utenti, membro, membri, invito, disattivare, registro, impostazioni

- Administrators invite people by link (valid 7 days), make them administrators or members, disable accounts, and
  manage guests and groups.
- The activity log lists sign-ins, shares, public links, exports, deletions, roles and settings.
- Administration also holds e-mail (SMTP or Resend), sign-in (single sign-on with OpenID Connect providers, SCIM),
  branding (a name and logo), backups, security options, templates, forms, mini-sites, fonts and plugins.
