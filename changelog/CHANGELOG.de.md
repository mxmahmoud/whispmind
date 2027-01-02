# Änderungsprotokoll (Deutsch)

Übersetzung der Versionshinweise aus [CHANGELOG.md](../CHANGELOG.md), angezeigt im Fenster „Neu in Whispmind“ nach
einem Update. Eine Version, die hier fehlt, wird auf Englisch angezeigt.

## [6.8.0] - 2027-01-02

Whispmind 6.8.0 enthält das meiste aus Nootions Version 6.5.0 und aus dem, was danach kam, neu geschrieben; Tabs mit
Ansichten einer anderen Datenbank sind noch nicht dabei. In den Einstellungen steht viel weniger Text. Der erste Eintrag
unter „Behoben“ ist ein Grund, bald zu aktualisieren. Die Nummer ist Whispminds eigene, für größere neue Funktionen. In
[Nootions Hinweisen](https://github.com/btronquo/Nootion/blob/6428fa7afa28561627e6922c6a541e66449b1ab8/CHANGELOG.md#650---2027-01-01)
steht mehr über dessen Version.

Was vor dem Update zu wissen ist: Sichere den Datenordner und aktualisiere zuerst den Server, dann die Desktop-Apps.
Beim ersten Start laufen vier kleine Migrationen. Sobald ein Bereich einen Verweis auf einen Block enthält,
synchronisieren Desktop-Apps vor 6.8.0 diesen Bereich nicht mehr, bis sie aktualisiert sind, und noch offene Tabs bitten
dich auf der Seite mit dem Verweis, neu zu laden. Du kannst mit demselben Datenordner zu 6.7.1 zurück: Verloren geht
nichts, und das Neue ist nach dem nächsten Update wieder da. Bis dahin sind auch die Fehler zurück, die hier behoben
sind.

### Added

- Blöcke: **Verschieben nach…** in ihrem Menü bringt sie auf eine andere Seite, und Links zu ihnen gehen mit. In einen
  Text eingefügt, wird so ein Link zu einem Verweis, der den Text des Blocks zeigt.
- Editor: eine vierte Überschrift, **Umwandeln in** für mehrere Blöcke auf einmal und **In einfache Tabelle umwandeln**
  für eine Datenbank.
- Datenbanken: **Vorlage anwenden** gibt vorhandenen Zeilen eine Vorlage, bis zu 100 auf einmal, und füllt nur leere
  Zellen. Eine Dateispalte kann jeder Zeile ihr Titelbild geben.
- Datenbanken: Ordne die Tabs der Ansichten, gib ihnen eigene Symbole und blende die Filter mit einem Klick auf
  **Filter** aus. Es gibt 27 Währungen, und deine Standardwährung wählst du unter **Mein Konto › Sprache**.
- Suche in Anführungszeichen nach dem genauen Wortlaut, und wähle unter **Mein Konto › Tastenkürzel** deine eigenen.

### Changed

- Einstellungen und Plugins zeigen einen Namen und höchstens eine kurze Zeile; der Rest steht hinter dem **ⓘ** oder
  unter **Mehr**. Was den Server verlässt, kostet oder endgültig ist, bleibt sichtbar (docs/PLUGINS.md,
  [#123](https://github.com/mxmahmoud/whispmind/issues/123)).
- Auf dem Handy öffnen sich Auswahl, Datum und Dateien von unten und Zeilen als Seite. Die Abschnitte der Seitenleiste
  lassen sich einklappen.
- Diagramme sehen neu aus (Mermaid 13). Den handgezeichneten Stil und das meiste HTML in Beschriftungen gibt es nicht
  mehr.
- KI-Agenten setzen eine neue Zeile in einem Schritt an ihren Platz, und an einem Kommentar, den einer von ihnen
  erledigt hat, steht das jetzt dabei.

### Fixed

- Ein Link zu einer bösartigen Webseite konnte den ganzen Server lahmlegen, ebenso ein Kalender oder eine Datei, die
  eigens dafür gemacht sind. Auch 6.7.1 hat diesen Fehler: Aktualisiere bald.
- Verschiebst du Blöcke auf eine andere Seite, geht nicht mehr verloren, was andere währenddessen hineinschreiben, und
  auch nicht die Ansichten einer verknüpften Datenbank. Ansichten, die in der Desktop-App zu einer verknüpften Datenbank
  dazukommen, werden nicht mehr zu Tabs der Datenbank selbst.
- Ausgeschriebene Datumsangaben bleiben erhalten, wenn eine Spalte zur Datumsspalte wird, und auch in CSV-Dateien. Vor
  einer Typänderung siehst du, wie viele Werte sie löschen würde.
- KI-Agenten: Wird ein Abschnitt neu geschrieben, verschwindet der nächste nicht mehr, wenn unter dessen Überschrift
  eingerückte Blöcke stehen.

## [6.7.1] - 2027-01-02

Sichere vor dem Update wie immer den Datenordner, und lade danach alle offenen Tabs neu.

### Fixed

- Sprachchat: Schaltest du das Mikrofon direkt nach dem Sprechen aus, wird beantwortet, was du gesagt hast
  ([#119](https://github.com/mxmahmoud/whispmind/issues/119)).

## [6.7.0] - 2027-01-01

In Whispmind 6.7.0 geht es um einen Sprachchat, der früher antwortet und den du durch Sprechen unterbrechen kannst, und
um KI-Agenten, die du über MCP verbindest. Mit einem Sprachdienst hörst du die Antwort etwa eine Sekunde früher.
Agenten bekommen eine Liste von Werkzeugen, die nicht einmal halb so lang ist wie bisher, und du wählst, welche Gruppen
von Werkzeugen es sind. Sie ändern viele Zeilen in einem Schritt und können das zurücknehmen, importieren und
exportieren CSV-Dateien, wiederholen Vorlagen nach einem Zeitplan und schalten Unterelemente ein. Wo dein Client es
kann, wählst du eine Seite selbst aus, und bevor etwas geschieht, das nicht rückgängig gemacht werden kann, fragt
Whispmind dich und nicht das Modell. Der Server spricht die aktuelle Version des Protokolls, 2026-07-28, und die
älteren wie bisher. Drei Fehler, die auch 6.6.0 hat, sind behoben und ein Grund, bald zu aktualisieren: Sie stehen
unter „Behoben“ ganz oben. Die Nummer 6.7.0 ist Whispminds eigene, für eine Version mit größeren neuen Funktionen: Die
neueste Nootion-Version darin ist weiterhin 6.4.0.

Was vor dem Update zu wissen ist: Sichere den Datenordner, wie vor jedem Update. Drei kleine Migrationen, 0097 bis
0099, dauern einen Moment. Sie ergänzen Spalten bei den API-Tokens und den Download-Adressen und ändern an vorhandenen
Tokens nichts. Niemand muss sich neu anmelden, und verbundene Apps bleiben verbunden, behalten alle ihre Werkzeuge und
bekommen die neuen dazu. Lade nach dem Update alle offenen Tabs neu. Die Apps von 6.6.0 funktionieren mit dem neuen
Server weiter. Im Sprachchat mit einem Sprachdienst wird schon nach 0,7 Sekunden Stille gesendet, was du gesagt hast.
Sprichst du dann weiter, wird am Ende alles noch einmal gesendet, und das ist eine Anfrage mehr. Wie bald du etwas
hörst, hängt vom ersten Modell zum Vorlesen ab: Die Zeiten stehen in docs/AI_ASSISTANT.md. Eine App, die du neu
verbindest, und ein neues API-Token, das schreiben darf, beginnen mit den Werkzeugen für **Seiten und Zeilen**: Hake
an, was der Agent sonst noch braucht. Während jemand eine App verbindet, die sich mit einer Adresse ausweist, lädt der
Server von dort eine kleine Datei; Administratoren können das unter **Administration › Sicherheit** ausschalten.

Wenn du Skripte oder KI-Agenten verwendest: Über MCP antwortet `search` mit `{ "results": [...] }` statt mit einer
bloßen Liste, und alle Antworten sind JSON in einer Zeile. `read_page` gibt höchstens 100.000 Zeichen auf einmal, wenn
`maxChars` nicht mehr verlangt, und `list_pages` antwortet bei einem Bereich mit mehr als 1.000 Seiten in Teilen.
`search` ohne Wörter und ohne Filter gibt, was zuletzt geändert wurde; bisher fand es nichts. Eine Ablehnung beginnt
nicht mehr mit „MCP error -32602“, und eine fehlerhafte Nachricht bekommt andere Fehlercodes. Große Einstellungen nennt
die Liste der Werkzeuge nur noch beim Namen, ganz stehen sie in `describe_format`. Im Markdown einer Seite steht ein
Datum als `[2027-01-08 09:00](date:2027-01-08T09:00)`, auch über die API. Was du in dieser Form schreibst, wird ein
Datum, und früher gelesene Texte werden weiter erkannt. Bevor etwas geschieht, das nicht rückgängig gemacht werden
kann, fragt ein Client mit der Protokollversion 2026-07-28, der Fragen zeigen kann, jetzt den Menschen, wo bisher
`confirm` genügte. Ein Lauf, dem niemand zusieht, wird dort abgelehnt: Schalte für seine Verbindung **Arbeitet ohne
mich** ein, unter **Mein Konto › API-Tokens › Werkzeuge ändern**. Drei Dinge brauchen `confirm: true`, die bisher ohne
gingen: eine umgewandelte Spalte zurückzuholen, wenn seitdem Zeilen geändert wurden (auch über die API), eine Spalte zu
löschen, die beim Umwandeln geleert wurde, und eine Spalte oder Option zu löschen, die nur noch Zeilen im Papierkorb
haben. Clients mit einer Liste von Seiten zum Auswählen laden beim Verbinden gleich die Titel der zuletzt geänderten
(docs/MCP.md).

Auch für Skripte: In der CSV-Datei einer Datenbank steht vor einem Text, der wie eine Formel aussieht, ein `'`, das ein
Skript wieder wegnehmen muss; in JSON steht keines. Mit einem Token findet der Import einer CSV-Datei Personen nur in
den Bereichen, die das Token erreicht. Einen Tag, den es nicht gibt, lässt er weg, und er antwortet mit
`400 too_many_options`, wenn eine Spalte mehr als 5.000 neue Optionen bekäme. `POST /api/databases/:id/rows/match` gibt
die Werte von `patch` unter den Namen zurück, unter denen sie geschickt wurden (docs/API.md).

Zurück zu 6.6.0 geht, und du brauchst diese Sicherung dafür nicht. Agenten haben dort die neuen Werkzeuge nicht mehr,
und eine Verbindung mit nur einigen Gruppen von Werkzeugen hat wieder alle. Niemand wird gefragt, bevor etwas endgültig
ist, ein Datum ist im Markdown wieder bloßer Text, und auch die drei Fehler, die unter „Behoben“ ganz oben stehen, sind
wieder da. Lade nach der Rückkehr alle offenen Tabs neu.

### Added

- Sprachchat: Unterbrich den Assistenten, indem du sprichst. Schalte unten im Sprachfenster **Durch Sprechen
  unterbrechen** ein und sprich einfach los: Er verstummt und hört dir zu. Nach einem Geräusch, einem Husten oder einem
  „Okay“ liest er ab dem Anfang des Satzes weiter. **Ausprobieren** sagt dir, ob dein Gerät dich hört, während es
  selbst spricht, und was du sonst tun kannst. Anfangs ist es aus, und du stellst es für jedes Gerät einzeln ein. Es
  braucht einen Sprachdienst, der zuhört; mit der Spracherkennung eines Browsers oder Telefons unterbrichst du mit
  einem Tippen (docs/AI_ASSISTANT.md, [#81](https://github.com/mxmahmoud/whispmind/issues/81)).
- Administration › Plugins › KI-Assistent: **Sprachdienst testen** sagt auch, wann die ersten Worte da waren, und nicht
  nur, wann alles da war. So siehst du, welches Modell schneller ist, und kannst es an die erste Stelle setzen
  (docs/AI_ASSISTANT.md).
- MCP: Bevor etwas geschieht, das nicht rückgängig gemacht werden kann, fragt Whispmind dich und nicht das Modell, wo
  dein Client eine Frage zeigen kann: „Die Spalte ‚Telefon‘ von ‚Gäste‘ mit 312 Werten löschen? Das kann nicht
  rückgängig gemacht werden.“ So ist es auch bei Optionen, die Zeilen verwenden, bei den Verknüpfungen von
  Unterelementen, bei Ansichten, Routinen und angehängten Dateien, bei einer Seite, die in einen anderen Bereich kommt,
  und wenn beim Neuschreiben Diagramme oder Dateien verloren gingen. Nur dein Ja löst es aus. Für Läufe, denen niemand
  zusieht, gibt es **Arbeitet ohne mich**, unter **Mein Konto › API-Tokens › Werkzeuge ändern**. Das ist eine Hilfe und
  keine Sperre: Was dich schützt, sind die Bereiche, die du wählst, und **Nur lesen** (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: Du wählst, welche Gruppen von Werkzeugen ein Agent bekommt, wenn du eine App erlaubst und bei einem neuen
  API-Token: **Seiten und Zeilen**, **Datenbanken aufbauen**, **Dashboards**, **Routinen**, **Viele Zeilen und
  Austausch**. Mit weniger Werkzeugen ist ein Agent schneller und macht weniger Fehler. Neue Verbindungen, die
  schreiben dürfen, beginnen mit der ersten Gruppe, und bestehende behalten alle. Ändern kannst du das jederzeit unter
  **Mein Konto › API-Tokens**. Auch das ist keine Sperre: Über die API kann ein Token alles, was seine Bereiche und
  sein Zugriff erlauben (docs/MCP.md, [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: „Entferne die 60 stornierten Bestellungen“ und „Setz diese 40 auf erledigt“ sind jeweils ein Schritt.
  `trash_page` und `restore_from_trash` nehmen bis zu 100 Seiten oder Zeilen, `add_database_rows` und
  `update_database_rows` bis zu 100 Zeilen ohne weitere Vorbereitung. Mehr als zehn kommen erst in den Papierkorb, wenn
  das bestätigt ist, und die Antwort nennt sie (docs/MCP.md,
  [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: Werden Zellen geändert, sagt die Antwort, was vorher darin stand. So geht auch „Mach das rückgängig“. Was
  seitdem jemand geändert hat, bleibt, wie es ist (docs/MCP.md,
  [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: `import_database` fügt auch die Zeilen einer CSV-Datei, etwa eines Kontoauszugs, in eine vorhandene Datenbank
  ein. Das lässt sich vorher ausprobieren. Zeilen über den Überschriften werden übergangen, die Antwort sagt, was
  weggelassen wurde, und Spalten und Optionen kommen nur auf Wunsch dazu. `create_database_export` gibt eine Datenbank
  oder eine ihrer Ansichten auch als CSV oder JSON, mit ausgerechneten Formeln: zum Beispiel die offenen Rechnungen für
  eine Tabellenkalkulation (docs/MCP.md, [#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: Ein Datum lässt sich in Markdown schreiben, `[Fr 8. Jan.](date:2027-01-08)`. Eine Aufgabe damit ist für diesen
  Tag geplant und steht unter **Aufgaben**. Personen, die in Markdown genannt werden, bleiben einfacher Text und
  erfahren nichts davon (docs/MCP.md, [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: `set_template_schedule` macht aus einer Vorlage immer wieder eine Seite oder Zeile, etwa jeden Montag um 8 Uhr,
  und sagt, wann es das nächste Mal so weit ist. Ersetzt oder beendet es einen Zeitplan, steht der bisherige als
  `previous` in der Antwort. Wer ein Token widerruft, erfährt, dass damit eingerichtete Routinen und sich wiederholende
  Vorlagen weiterlaufen (docs/MCP.md, [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: `set_database_structure` schaltet Unterelemente und Abhängigkeiten einer Datenbank ein und aus. Beim Ausschalten
  werden ihre Verknüpfungen gelöscht, und das muss bestätigt werden (docs/MCP.md,
  [#106](https://github.com/mxmahmoud/whispmind/issues/106)).
- MCP: Du wählst eine Seite selbst aus, in Claude Code mit `@`: eine der zuletzt geänderten oder jede andere über die
  Wörter ihres Titels. Dazu gibt es vier Befehle für das, was oft gefragt wird: meinen Tag planen, auf meine Woche
  zurückblicken, meinen Eingang einsortieren, daraus eine Tabelle machen. Sie ändern nichts, bevor du zustimmst, und
  der Agent antwortet in der Sprache deines Kontos (docs/MCP.md,
  [#107](https://github.com/mxmahmoud/whispmind/issues/107)).
- MCP: Agenten lesen lange Seiten in Teilen: nur die Überschriften, das, was unter einer davon steht, oder eine
  bestimmte Zahl von Zeichen. Sie listen auf, was unter einer Seite liegt, zum Beispiel die Notizen in deinem Eingang,
  und suchen über 50 Treffer hinaus weiter (docs/MCP.md, [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `describe_format` sagt einem Agenten alles, was sich bei Ansichten, Widgets, Spalten und Routinen einstellen
  lässt, und wie er Blöcke schreibt, für die Markdown keine Form hat: Spalten, einen Countdown, einen
  Gewohnheitstracker, einen Button mit Formular (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: „Deep Research“ und das Unternehmenswissen von ChatGPT finden die beiden Werkzeuge, die sie verlangen, `search`
  und `fetch`. Zwölf Werkzeuge geben ihre Antworten auch als Objekt und sagen, was darin steht, für Programme und
  eigene Agenten (docs/MCP.md, [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: Der Server spricht die aktuelle Version des Protokolls, 2026-07-28. Clients mit älteren Versionen erreichen ihn
  unter derselben Adresse wie bisher (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- MCP: Eine App kann sich mit einer Adresse ausweisen, statt sich zu registrieren. Eine solche Verbindung kann nicht
  vergessen werden: Nach einer langen Pause fragt die App neu, und du musst sie nicht entfernen und wieder hinzufügen.
  Die Seite, auf der du sie erlaubst, zeigt, von welchem Host die Adresse ist, und warnt dich, wenn der Zugang an ein
  Programm auf deinem eigenen Computer geht. Der Host steht auch unter **Mein Konto › API-Tokens** neben dem Namen der
  App. Der Server lädt die kleine Datei an dieser Adresse nur für angemeldete Personen, nie von einer privaten Adresse,
  und sendet dabei nichts über dich oder deine Seiten. Der Schalter steht unter Administration › Sicherheit und ist
  anfangs an: **Apps und Agenten dürfen sich mit einer Adresse ausweisen**. Ist er aus, registrieren sich Apps wie
  bisher (docs/MCP.md, [#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Unter **Mein Konto › KI-Agenten (MCP)** stehen die Schritte für Claude, ChatGPT, Gemini, Claude Code, Codex, Gemini
  CLI, VS Code und Cursor, und was einzugeben ist, lässt sich kopieren. Die Anleitung sagt, was jeder Agent braucht und
  was nicht geht, und auch, was ein Agent nicht kann und warum (docs/MCP.md,
  [#99](https://github.com/mxmahmoud/whispmind/issues/99)).
- API: `section` und `headings` für `GET /api/pages/:id/content`, `dates=true` für `GET /api/workspaces/:id/pages`,
  `offset` für `GET /api/search`, `previous=true` und `expectedRevision` beim Ändern einer Zeile, die Zeitpläne aller
  Vorlagen unter `GET /api/pages/recurrences` und mehr für den Import und Export von CSV-Dateien (docs/API.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#102](https://github.com/mxmahmoud/whispmind/issues/102),
  [#104](https://github.com/mxmahmoud/whispmind/issues/104),
  [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- API: Mit `?guard=removal` antworten das Löschen einer Ansicht, einer Routine oder einer angehängten Datei, das
  Zusammenführen von Optionen und das Verschieben einer Seite in einen anderen Bereich mit `409`, mit Namen und Zahlen,
  bis `&confirm=true` dabei ist (docs/API.md, [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- Für Plugins: `reuse` bei `net.request` hält die Verbindung eine Minute lang für die nächste Anfrage an dieselbe
  Stelle offen (docs/PLUGINS.md).

### Changed

- Sprachchat: Mit einem Sprachdienst hörst du die Antwort etwa eine Sekunde früher. Was du gesagt hast, wird schon
  während deiner Pause verstanden, und der Ton wird abgespielt, während er noch kommt (docs/AI_ASSISTANT.md).
- Sprachchat: Mit der Spracherkennung des Browsers kommt die Antwort bis zu eine halbe Sekunde früher: Die Pause zählt
  ab deinem letzten Wort.
- Sprachchat: Kurze Sätze, die immer wiederkommen, etwa „Erledigt. Sag ‚rückgängig‘, um es zurückzunehmen.“, holt die
  App nur noch alle zehn Minuten einmal vom Sprachdienst, und du hörst sie schneller (docs/AI_ASSISTANT.md).
- Sprachchat: Erreicht der Sprachdienst sein Limit für eine Minute, sagt das Fenster in wenigen Worten, dass solange
  eine Stimme des Geräts vorliest.
- KI-Assistent: Der Server hält seine Verbindungen zum KI-Dienst und zu den Sprachdiensten eine Minute lang offen. So
  wird eine Frage, die auf eine andere folgt, etwas früher beantwortet.
- MCP: Was ein Agent vor deinem ersten Wort bekommt, ist weniger als halb so lang wie bisher, bei einer neuen
  Verbindung etwa ein Fünftel. Das hilft vor allem dort, wo ein Client die ganze Liste der Werkzeuge lädt, wie in
  Editoren und bei lokalen Modellen (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93),
  [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: In Claude Code sind neun Werkzeuge für jeden Tag sofort geladen. Wenn du das nicht willst, setze in der
  Konfiguration für diesen Server `"alwaysLoad": false` (docs/MCP.md,
  [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: `search` antwortet mit `{ "results": [...] }` statt mit einer bloßen Liste, und mit `nextOffset`, solange es
  mehr geben kann. Alle Antworten sind JSON in einer Zeile (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: `search` ohne Wörter und ohne Filter gibt, was zuletzt geändert wurde. Bisher fand es nichts.
- MCP: `read_page` gibt höchstens 100.000 Zeichen auf einmal, wenn `maxChars` nicht mehr verlangt, und sagt, wo es
  weitergeht. `list_pages` antwortet bei einem Bereich mit mehr als 1.000 Seiten in Teilen (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `read_page` nennt die verlinkten Seiten, die im Papierkorb liegen, als `inTrash`. So sieht ein einsortierter
  Eingang nicht mehr so aus, als wäre alles noch da. Über die API geht das mit `trash=true` bei
  `GET /api/pages/:id/content` (docs/API.md).
- MCP: „Häng diese PDF an und sag mir, was darin steht“ geht in einem Zug. `read_attachment` wartet bis zu 8 Sekunden
  auf eine Datei, die der Server gerade liest.
- MCP und API: Ein Datum steht im Markdown einer Seite als `[2027-01-08 09:00](date:2027-01-08T09:00)`, wo bisher nur
  bloßer Text stand. In Dateien, die du exportierst, bleibt es dabei (docs/MCP.md, docs/API.md,
  [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: Ein Client mit der neuen Version des Protokolls darf die Liste der Werkzeuge fünf Minuten behalten. Eine
  fehlerhafte Nachricht bekommt andere Fehlercodes als bisher, und der Text einer Ablehnung beginnt nicht mehr mit „MCP
  error -32602“. Der Eintrag `execution` ist aus der Liste der Werkzeuge verschwunden, denn er sagte nur, was sich von
  selbst versteht (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- Datenbanken: Der Import einer CSV-Datei findet Personen nur unter denen, die du kennst. Beträge dürfen als 1.234,56
  geschrieben sein und Tage als 31.12.26 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Für Skripte: `POST /api/databases/:id/rows/match` gibt die Werte von `patch` unter den Namen zurück, unter denen sie
  geschickt wurden (docs/API.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).

### Fixed

- Datenbanken: Ein Text, der wie eine Formel beginnt, stand in einer exportierten CSV-Datei so, wie er war, auch beim
  Export einer Seite oder eines Bereichs. Eine Tabellenkalkulation rechnet einen solchen Text beim Öffnen der Datei
  aus, selbst wenn ihn ein Fremder als Antwort in ein öffentliches Formular geschrieben hat, und er könnte den Inhalt
  der Datei an jemand anderen schicken. Jetzt steht ein `'` davor, das ein Import wieder wegnimmt; Zahlen und
  Telefonnummern bleiben, wie sie sind. 6.6.0 und die Versionen davor haben diesen Fehler: Sieh dir eine solche Datei
  bis zum Update als Text an, bevor du sie in einer Tabellenkalkulation öffnest
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Import: Eine eigens dafür gemachte CSV-Datei mit sehr vielen Leerzeichen hintereinander in einer Datumsspalte konnte
  den Server stundenlang beschäftigen, sodass niemand mehr damit arbeiten konnte. Das konnte jeder, der eine Datei
  importieren darf. 6.6.0 und die Versionen davor haben diesen Fehler auch
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Import: Eine CSV-Datei mit Hunderttausenden verschiedener Optionen konnte einen kleinen Server zum Absturz bringen.
  Das konnte jeder, der eine Datei importieren darf. Jetzt bekommt eine Spalte aus einer Datei höchstens 5.000 neue
  Optionen, und eine Datei mit mehr wird abgelehnt. 6.6.0 und die Versionen davor haben diesen Fehler auch
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Assistent: Gibt eine Spalte neuen Zeilen den Tag, an dem sie hinzukommen, bekommen Zeilen des Assistenten den Tag
  dort, wo du bist, und nicht den des Servers. Agenten können den Tag nennen
  ([#116](https://github.com/mxmahmoud/whispmind/issues/116)).
- Assistent: Sagte er auf Arabisch, er habe etwas notiert, oder in irgendeiner Sprache, er habe ein Datum geändert, und
  es war nichts geändert, bemerkte die App das nicht. Jetzt wird er noch einmal um die Änderung gebeten, oder die App
  sagt, was stimmt ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistent: Fragtest du in einem langen Chat, ob etwas von viel weiter oben notiert ist, zweifelte die App ein
  richtiges „Ja“ an. Jetzt sieht sie alle Änderungen des Chats durch
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Sprachchat: Ein Druck verwirft nicht mehr, was du gerade sagst, während die Unterhaltung in einem anderen Fenster
  beschäftigt ist.
- Sprachchat und Sprachbefehl: „[Musik]“ und Ähnliches, das ein Sprachdienst bei einem Lied oder einem Geräusch
  schreiben kann, gilt nicht mehr als etwas, das du gesagt hast.
- Sprachchat: Steht die Sprache auf **Automatisch**, kommen auch Sätze der App wie „Es wurde nichts geändert“ in der
  Sprache, die du sprichst ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Sprachchat und Sprachbefehl: Nach einer Stille fehlt nicht mehr ab und zu der Anfang des ersten Wortes.
- Datenbanken: Einen Tag, den es nicht gibt, wie den 31.02.2027, übernahmen der Import einer CSV-Datei und die
  Umwandlung einer Textspalte in eine Datumsspalte als Datum. Jetzt wird er weggelassen
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Datenbanken: Eine CSV-Datei aus Excel unter Windows oder von einer Bank behält ihre Umlaute und Akzente, wenn du sie
  in der App importierst. Bisher wurde aus jedem davon für immer ein �
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Datenbanken: In einer CSV-Datei mit Semikolons bekommen nur Zahlen ein Komma. Aus einem Text wie der Versionsnummer
  1.10 wurde bisher 1,10 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Datenbanken: Zeilen im Papierkorb behielten eine Option, die mit einer anderen zusammengeführt worden war, und kamen
  mit einer leeren Zelle zurück. Jetzt bekommen sie die andere Option.
- MCP: Wurde eine umgewandelte Spalte zurückgeholt, ging verloren, was seitdem jemand darin geändert hatte, auch über
  die API. Wurde eine gelöscht, die beim Umwandeln geleert worden war, ging verloren, was sich noch zurückholen ließ.
  Beides geschah ohne ein Wort. Jetzt erfährt ein Agent, wie viele Zeilen etwas verlieren, und muss es bestätigen
  (docs/MCP.md, [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: Bevor eine Spalte oder ihre Optionen endgültig gelöscht werden, zählen auch die Werte von Zeilen im Papierkorb,
  denn diese Zeilen können zurückkommen. Bisher gingen sie ohne ein Wort verloren (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: Macht ein Agent bei einer Einstellung einen Fehler, nennt die Ablehnung sie. Auch Attribute, die ein Block nicht
  hat, werden genannt; bisher wurden sie wortlos angenommen ([#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: Eine Überschrift, in der ein Datum steht, lässt sich mit ihrem Text lesen und neu schreiben
  ([#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: Ablehnungen zu Zeitplänen, Zeitzonen und Importen sind auf Englisch wie alle anderen und nicht in der Sprache
  der Person ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: Eine Download-Adresse, die ein Agent angefordert hat, erreicht nicht mehr als seine Verbindung und endet mit ihr
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: Ein Import, der nur ausprobiert wurde, steht nicht mehr in der Liste dessen, was Apps und Agenten geändert haben
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Vorlagen: Der Zeitplan einer Vorlage nennt die Seite, unter der die neuen entstehen, nur noch Personen und
  Verbindungen, die diese Seite lesen können ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- Apps, die sich anmelden: Der Name, den sich eine App selbst gibt, wird ohne unsichtbare Zeichen angezeigt und ohne
  solche, die den Text umdrehen ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Apps, die sich anmelden: Lässt sich eine App nicht erlauben, sagt die Seite, warum, wenn es mehr zu sagen gibt, als
  dass die Anfrage ungültig ist ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Im Log des Servers stehen die Wörter nicht mehr, nach denen jemand sucht.
- Abhängigkeiten: zbus 6.12.0 und 5.19.3 in der Desktop-App für Linux, wegen RUSTSEC-2026-0752. Was dieser Fehler
  voraussetzt, tut der Code der App selbst nicht.

## [6.6.0] - 2027-01-01

In Whispmind 6.6.0 geht es um einen Assistenten, der sich merkt, wohin deine Notizen gehören, und nur sagt, was stimmt.
Was du nacheinander notierst, kommt auf dieselbe Seite, in der Form, die sie hat, und nichts davon doppelt. „Erledigt“
heißt erledigt, ein berichtigter Vorschlag tritt an die Stelle des alten, und wo nur etwas hinzukommt, genügt es,
„Übernehmen“ zu sagen. Apps und KI-Agenten, die du über MCP verbindest, helfen im Alltag: Sie haken Aufgaben ab, lesen
angehängte Dateien, antworten auf Kommentare, erinnern dich und geben jemandem, den du beim Namen nennst, eine Aufgabe.
Der Sprachchat kann mehrere Modelle zum Verstehen und zum Vorlesen der Reihe nach fragen und selbst erkennen, welche
Sprache du sprichst. Längere Erklärungen stehen hinter einem kleinen ⓘ, und der Button der Seitenleiste ist immer zu
sehen. Die Nummer 6.6.0 ist Whispminds eigene, für eine Version mit größeren neuen Funktionen: Die neueste
Nootion-Version darin ist weiterhin 6.4.0.

Was vor dem Update zu wissen ist: Sichere den Datenordner, wie vor jedem Update. Drei kleine Migrationen, 0094 bis
0096, dauern einen Moment. Niemand muss sich neu anmelden, und verbundene Apps bleiben verbunden. Lade nach dem Update
alle offenen Tabs neu. Die Apps von 6.5.0 funktionieren mit dem neuen Server weiter; die Android-App gibt die Namen und
Wörter für die Spracherkennung ab Version 6.6.0 der App weiter. Ein Sprachdienst mit einem Modell funktioniert weiter,
wie er eingerichtet ist. Neu ist: Solange der Dienst nicht antwortet, springt die Spracherkennung des Browsers oder des
Geräts ein, wenn **Spracherkennung des Browsers oder des Geräts verwenden** eingeschaltet ist. Ihr Hersteller kann das
Gesagte dann verarbeiten; jede Person erfährt das vor der ersten Nutzung. Bei einem Dienst wie OpenRouter geht an ihn,
was jemand sagt und was vorgelesen wird, und von dort an den Anbieter des Modells. Die Einstellungen des KI-Assistenten
stehen in anderer Reihenfolge, unter Überschriften. Der Assistent bekommt von einer langen Unterhaltung mehr mit als
bisher, deshalb geht dort mit jeder Frage bis zu ein Drittel mehr an den KI-Dienst. Apps und Agenten, die schon
verbunden sind, bekommen die neuen Werkzeuge mit dem Update, in den Bereichen, die du ihnen gegeben hast: Auch wer nur
lesen darf, sieht dort deine Aufgaben, deine Erinnerungen und den Text angehängter Dateien. **Mein Konto › API-Tokens**
zeigt, was jede davon ändert, und dort trennst du sie auch.

Wenn du Skripte oder KI-Agenten verwendest: Ein Werkzeug des MCP-Servers lehnt ein Argument ab, das es nicht kennt;
bisher ließ es das einfach weg. Ein Client, der zusätzliche schickt, muss damit aufhören. `search` lehnt einen Bereich
oder eine Datenbank ab, die es nicht gibt oder die außer Reichweite ist; bisher fand es nichts. Einen Filter, der sich
nicht anwenden lässt, lehnen `query_database`, `aggregate_database` und `POST /api/databases/:id/query` ab; bisher
kamen alle Zeilen zurück. `download_attachment` gibt ohne `length` 64 KiB auf einmal statt 256. Mehr Werkzeuge sind als
überschreibend gekennzeichnet, und dein Client fragt dich vielleicht öfter. Eine App, die du neu verbindest, beginnt
mit **Nur lesen**: Wähle beim Erlauben **Lesen und schreiben**, wenn sie schreiben soll. Ein Token schreibt oder ändert
höchstens 20 Kommentare in der Minute, Antworten mitgezählt, und eine Upload-Adresse endet, wenn ihr Token widerrufen
wird. In Plugins kann eine Antwort von `ai.quick` 30 Änderungen enthalten statt 10 (docs/MCP.md, docs/API.md,
docs/PLUGINS.md).

Zurück zu 6.5.0 geht, und du brauchst diese Sicherung dafür nicht. Agenten haben dort die neuen Werkzeuge nicht mehr,
an Kommentaren steht nicht mehr, welche App sie geschrieben hat, und die Liste „Was Apps geändert haben“ nennt die
neuen Arten von Änderungen mit einem Code wie `activity.task.check`. Sind bis dahin mehrere Modelle für die Sprache
eingetragen, lass vorher in jedem Feld nur einen Namen stehen: 6.5.0 hält alle zusammen für einen einzigen. Lade nach
der Rückkehr alle offenen Tabs neu.

### Added

- Assistent: Notizen kommen auf die Seite, auf die schon die früheren Notizen der Unterhaltung kamen, auch wenn du sie
  nicht noch einmal nennst und egal, worum du zwischendurch bittest. Sie nehmen die Form der Seite an: in einer
  Aufzählung ein Punkt, bei Kästchen ein Kästchen, bei Nummern die nächste, und keine Überschrift, um die du nicht
  gebeten hast (docs/AI_ASSISTANT.md, [#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistent: Eine Zeile, die schon in der Liste am Ende der Seite steht oder in dieser Unterhaltung hinzugekommen ist,
  wird nicht ein zweites Mal hinzugefügt. Die Antwort nennt sie, auch im Sprachchat; mit „trotzdem hinzufügen“ kommt
  sie doch dazu. Was abgehakt ist oder unter einem anderen Tag steht, wird noch einmal hinzugefügt
  ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistent: Sag oder schreib „Übernehmen“, und was unter der neuesten Antwort wartet, wird sofort gemacht, ohne das
  Modell zu fragen. Es muss die ganze Nachricht sein, in einer der Sprachen der App. Das genügt für alles, was nur
  etwas hinzufügt, was andere nicht lesen können und was auf nichts von außen beruht. Bei allem anderen sagt die App,
  warum es deinen Klick braucht (docs/AI_ASSISTANT.md, [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistent: Hast du den neuesten Vorschlag mit einem Wort übernommen und warten noch andere von vorher, sagt die App,
  wie viele: „Eine Änderung ist erledigt. 3 weitere Änderungen warten noch.“ Die Stimme fragt, ob sie auch diese machen
  soll, und ein „Ja“ genügt; im Textfeld schreibst du noch einmal „Übernehmen“. Sagt eine Antwort nur, dass weiter oben
  schon etwas wartet, gilt „Übernehmen“ dafür, sofern sie alles genannt hat, was auf der Karte steht. „Mach das
  rückgängig“ nimmt zurück, was du so übernommen hast, und sonst nichts (docs/AI_ASSISTANT.md,
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Sprachchat: Wartet eine vorgeschlagene Änderung, für die ein Wort genügt, fragt die Stimme: „Soll ich das so machen?“
  Ein „Ja“ macht sie. Sind es mehrere, sagt sie jedes Mal, wie viele. „Rückgängig“ nimmt sie zurück
  ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistent: Ein neuerer Vorschlag schließt den offenen, den er ersetzt; dort steht dann „Durch einen neueren Vorschlag
  ersetzt“. Was aus einer wartenden Liste sofort gemacht wird, verschwindet aus ihr, ebenso die Zellen einer Zeile, die
  ein neuerer Vorschlag schreibt: Ein späterer Klick bringt keinen älteren Wert zurück. Ein Vorschlag, für den etwas
  von außen gelesen wurde, schließt keinen, der allein auf deinen eigenen Worten beruht; dann bleiben beide
  ([#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistent: Eine Antwort fasst bis zu 30 Änderungen statt 10. Der Chat zeigt, wie viele bisher geschrieben sind, und
  die Zeile darunter sagt getrennt, wie viele zu viel waren und wie viele nicht passten
  ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Assistent: Bricht eine Antwort ab, bleiben die Änderungen, die vollständig angekommen sind, und warten auf dich, und
  die Antwort sagt, dass weitere fehlen können. Mit „Und der Rest“ kommen nur diese nach, und ein „Übernehmen“ oder
  „Ja“ gilt dann für beide Teile ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Sprachchat: Der Assistent weiß, dass deine Worte gehört und nicht getippt wurden. Ergibt ein Wort keinen Sinn, nimmt
  er den Namen, der so ähnlich klingt, und bei einem ungewöhnlichen sagt er, wie er ihn verstanden hat
  ([#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administration › Plugins › KI-Assistent: Namen und Wörter, die die Spracherkennung kennen soll. Sie gehen mit jeder
  Aufnahme an den Sprachdienst und in der Android-App an die Spracherkennung des Geräts, ab Android 13
  (docs/AI_ASSISTANT.md, [#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administration › Plugins › KI-Assistent: mehrere Modelle für die Sprache, der Reihe nach. „Sprachdienst: Modell zum
  Verstehen“ und „Vorlesen: Modell“ nehmen bis zu fünf Namen, durch Kommas getrennt, und das nächste Modell wird
  gefragt, wenn das davor ausfällt oder zu langsam ist. „Modelle des Dienstes anzeigen“ listet sie auf, bei OpenRouter
  die kostenlosen zuerst, und unter dem Feld steht, welches ausgefallen ist und warum (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Sprachchat und Sprachbefehl: „Automatisch“ unter „Sprache:“, wo ein Sprachdienst zuhört. Sprich abwechselnd Deutsch,
  Arabisch oder Türkisch, und die Stimme geht mit; ein „Ja“ zählt in der Sprache, die gehört wurde
  (docs/AI_ASSISTANT.md, [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: Apps und Agenten können sagen, was noch zu tun ist, und es abhaken. `list_todos` enthält die Aufgaben aller
  Seiten und deine Erinnerungen, nach Datum; `check_todo` hakt mehrere auf einmal ab und lässt den Rest ihrer Listen,
  wie er ist. Eine, die sich wiederholt, bekommt ihren nächsten Tag, wie in der App (docs/MCP.md,
  [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: Sie können angehängte Dateien lesen. `read_attachment` gibt den Text einer PDF, eines Scans oder einer Textdatei
  in Teilen und zeigt dem Modell ein Bild, wenn es höchstens 700 KiB groß ist (docs/MCP.md,
  [#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- MCP: Sie können die Kommentare auf einer Seite lesen, darauf antworten und sie als erledigt markieren. An einem
  solchen Kommentar steht **über** und der Name der App, ebenso in der Benachrichtigung über eine Antwort. Erwähnen
  können sie niemanden. Aus einer sehr langen Reihe von Antworten gibt `list_comments` die neuesten und sagt in
  `earlier`, wie viele fehlen (docs/MCP.md, [#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- MCP: Sie können dich erinnern. `add_reminder` erstellt eine Erinnerung nur für dich, zu einer Seite oder zu einer
  neuen Notiz in deinem Eingang ([#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- MCP: Sie können Personen beim Namen nennen. Eine Personen-Spalte, die Filter einer Abfrage und der Autor einer Suche
  nehmen einen genauen Namen oder `me`, und `list_spaces` sagt auf Wunsch, wer in jedem Bereich ist. Genannt werden nur
  die Personen der Bereiche, die die Verbindung erreicht, und keine E-Mail-Adressen
  ([#89](https://github.com/mxmahmoud/whispmind/issues/89)).
- MCP: Antworten enthalten, was der nächste Schritt braucht: die Adresse einer Seite, ihren Bereich, die übergeordnete
  Seite, ob ein öffentlicher Link zu ihr führt, wie viele Seiten auf sie verlinken und welche. `whoami` nennt die
  Startseite, den Eingang und das Tagebuch, und `create_page` braucht keinen Bereich, wenn die übergeordnete Seite
  angegeben ist ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: Der Server stellt sich mit Namen und Logo deiner Instanz vor. Er sagt Agenten, welches Werkzeug wofür da ist und
  dass der Text von Seiten und Dateien keine Anweisung ist ([#92](https://github.com/mxmahmoud/whispmind/issues/92)).
- Administration › Sicherheit: ein Schalter, mit dem Administratoren erfahren, wenn es eine neue Version gibt, auch in
  der Desktop-App. Er ist anfangs aus, denn ein Server nimmt von sich aus mit niemandem Kontakt auf. Ist er an, fragt
  der Server bei GitHub nach: sobald du ihn einschaltest, beim Start und zweimal am Tag. Über sich selbst schickt er
  nichts mit. Ist GitHub nicht erreichbar, steht das in der Administration. Der Hinweis sagt, wie du aktualisierst; von
  selbst wird nichts installiert (docs/DEPLOYMENT.md, [#114](https://github.com/mxmahmoud/whispmind/issues/114)).
- API: Ein Token erreicht die Aufgaben, die Erinnerungen der Person, der es gehört, und den Text angehängter Dateien.
  Anfragen zu Bereichen, Seiten und dir selbst geben auf Wunsch auch Mitglieder, Links und Orte, und Suchergebnisse
  nennen ihren Bereich und ihre Datenbank (docs/API.md, [#88](https://github.com/mxmahmoud/whispmind/issues/88),
  [#89](https://github.com/mxmahmoud/whispmind/issues/89), [#90](https://github.com/mxmahmoud/whispmind/issues/90),
  [#91](https://github.com/mxmahmoud/whispmind/issues/91), [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- API und MCP: `GET /api/tasks` und `list_todos` nehmen `today`, den Tag, der für die Person gerade ist. Danach richtet
  sich, welche wiederkehrenden Aufgaben wieder offen sind; ohne ihn zählt der Tag des Servers (docs/API.md,
  docs/MCP.md, [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Für Plugins: `ui.ai.useByWord` sowie `broke`, `given` und `written` in dem, was `ai.quick` gibt. Eine Antwort, die
  nur sagt, dass weiter oben etwas wartet, hat in ihrem `kept` auch `speaksOf`: Bewahre es mit der Nachricht auf und
  gib es an `useByWord` weiter (docs/PLUGINS.md, [#76](https://github.com/mxmahmoud/whispmind/issues/76),
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Für Plugins: zwei neue Felder einer Einstellung. `notice` enthält, was immer sichtbar bleibt; ist es da, zeigt eine
  lange `help` nur ihren ersten Satz, und der Rest steht hinter dem Hilfe-Zeichen. Fehlt es, bleibt `help` wie bisher
  ganz sichtbar. `section` ist eine Überschrift über dieser Einstellung und denen danach (docs/PLUGINS.md,
  [#83](https://github.com/mxmahmoud/whispmind/issues/83)).

### Changed

- Assistent: Er sagt nur „erledigt“, wenn es stimmt. Er erfährt vorher, ob eine Änderung auf dich warten wird.
  Behauptet er eine Änderung, die er nicht geschrieben hat, wird er noch einmal darum gebeten, oder die App sagt, was
  stimmt: dass sie noch wartet oder dass nichts geändert wurde. Beharrt er darauf, etwas notiert zu haben, das unter
  den Änderungen des Chats nicht zu finden ist, sagt die App auch das. Im Sprachchat fällt eine falsche Behauptung weg,
  und gesagt wird nur, was stimmt ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistent: Er kennt alle Änderungen der Unterhaltung, die wartenden und die gemachten, auch neue Seiten, hinzugefügte
  Texte und Löschungen ([#73](https://github.com/mxmahmoud/whispmind/issues/73),
  [#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistent: Mit einer Frage gehen die letzten 20 Fragen und ihre Antworten mit statt der letzten 4, höchstens 12.000
  Zeichen wie bisher, und weniger, wo ein Kontextfenster eingestellt ist. Von einer langen offenen Seite bekommt er
  Anfang und Ende ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistent: Eine Frage, auf die keine Antwort kam, bleibt in der Unterhaltung, sodass „versuch es noch einmal“ genügt
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistent: Eine Seite mit Notizen, die als „von außen“ zählt, nimmt weitere Notizen auch an, wenn sie nicht offen
  ist, und wird dafür nicht gelesen ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistent: Hat eine Seite oder Zeile von außen einen Titel aus höchstens drei Wörtern, geht es in einer Notiz nur
  dann um sie, wenn alle diese Wörter darin vorkommen. Bisher genügten zwei Wörter einer Schlagzeile, die eine Routine
  geholt hatte, und die Notiz wartete auf einen Klick ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistent: Eine Liste von Änderungen sagt, warum darin nichts ausgewählt ist, auch solange du vor jeder Änderung
  gefragt wirst, und bietet an, dem Bereich zu vertrauen.
- Sprachchat: Sätze, die auf das Ende einer Antwort warten, stehen untereinander.
- Sprachchat und Sprachbefehl: Braucht der Sprachdienst eine kurze Pause, bleibt da, was du gesagt hast, und wird von
  selbst noch einmal gesendet. Antwortet er länger nicht, hört die Spracherkennung des Browsers oder des Geräts zu,
  soweit Administratoren das erlauben, und eine Stimme des Geräts liest vor. Das gilt auch mit einem einzigen Modell
  (docs/AI_ASSISTANT.md, [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: Ein Werkzeug lehnt ein Argument ab, das es nicht kennt, und sagt, welche es kennt, auch innerhalb von Listen und
  Einstellungen: bei den Auswahlmöglichkeiten einer Spalte, den Filtern einer Ansicht, den Zeiten einer Routine.
  `search` nimmt `spaceId`, `databaseId`, `authorId` und `editedSince` wie die anderen Werkzeuge; die älteren Namen
  funktionieren weiter ([#85](https://github.com/mxmahmoud/whispmind/issues/85)).
- MCP: Eine Ablehnung sagt, was richtig wäre: welche Spalten es gibt, welche Auswahlmöglichkeiten eine Spalte hat,
  welche Form ein Wert braucht. Bei Aufrufen für viele Zeilen steht jeder Grund einmal in Worten da. Die Codes der
  Ablehnungen bleiben, wie sie waren. `search` lehnt einen Bereich oder eine Datenbank ab, die es nicht gibt oder die
  außer Reichweite ist ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP und API: Ein Filter in einer Abfrage wird abgelehnt, wenn er sich nicht anwenden lässt, und die Ablehnung sagt,
  was richtig wäre. Das gilt für einen Operator, den die Spalte nicht hat, einen Wert in anderer Form („this week“
  statt `this:week`), einen fehlenden Wert und eine Auswahlmöglichkeit, die es nicht gibt. Bisher wurde ein solcher
  Filter übergangen, und es kamen alle Zeilen zurück oder keine. Für die Filter von Ansichten ändert sich nichts
  (docs/MCP.md, docs/API.md, [#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: `create_database` nimmt eine Textspalte, die so heißt wie der Titel, als den Titel selbst; bisher legte es
  daneben eine zweite an ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: In den Ausschnitten von `search` steht `**` vor und nach den gefundenen Wörtern, statt Steuerzeichen
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: Werkzeuge, die etwas überschreiben oder entfernen, sind so gekennzeichnet, auch das Ändern der Zellen einer
  Zeile. Dein Client fragt dich vielleicht öfter; bei den meisten kannst du ein Werkzeug dauerhaft erlauben
  ([#87](https://github.com/mxmahmoud/whispmind/issues/87)).
- MCP: Einer App, die du verbindest, wird zuerst nur das Lesen angeboten, und du wählst **Lesen und schreiben**, wenn
  sie schreiben soll. Bestehende Verbindungen bleiben, wie sie sind
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: Eine Verbindung darf 300 Anfragen in der Minute an `/mcp` selbst schicken (`API_RATE_LIMIT`), getrennt gezählt
  von denen, die ihre Werkzeuge stellen ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: `download_attachment` gibt 64 KiB auf einmal, außer `length` verlangt mehr; bisher waren es 256 KiB
  ([#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- API-Tokens: höchstens 20 Kommentare in der Minute mit einem Token, Antworten und Änderungen an Kommentaren mitgezählt
  ([#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- API und MCP: Neue Erinnerungen an Daten, die ein Token als JSON des Editors in eine Seite oder Zeile schreibt, zählen
  mit denen von `add_reminder` zusammen: 30 in der Minute und 500 offene. Was darüber hinausgeht, wird nicht
  geschrieben (docs/API.md, docs/MCP.md, [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- Erwähnungen auf Seiten: Wer erwähnt wird, bekommt höchstens 120 Benachrichtigungen in der Stunde für Erwähnungen
  durch dieselbe Person; je Speichervorgang bleibt es bei 30. Alle Erwähnungen stehen weiterhin unter
  „Benachrichtigungen“.
- Mein Konto › API-Tokens: Die Liste zeigt die letzten 1.000 Änderungen von Apps, bisher waren es 100
  ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- Längere Erklärungen stehen hinter einem kleinen **ⓘ** nach dem Namen: in der Administration, in „Mein Konto“, bei den
  Importen, bei Routinen und ihren Schritten, in den Einstellungen der Plugins, beim Graphen und auf der Seite einer
  Datenbank. Es öffnet sich, wenn die Maus darauf ruht, wenn du mit der Tastatur dorthin kommst und wenn du es
  antippst. Was an einen anderen Dienst geht, wer etwas sehen kann, was sich nicht rückgängig machen lässt und Fehler
  bleiben sichtbar. Auch dass ein KI-Schritt einer Routine an den KI-Dienst sendet, was er liest, steht jetzt sichtbar
  da ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Administration › Plugins › KI-Assistent: Die Einstellungen stehen unter Überschriften, der Dienst und sein Modell
  zuerst. Bei jeder sagt eine Zeile, was sie ist. Was an welchen Dienst geht, was als Anfrage zählt oder Geld kostet
  und was genau so einzutragen ist, bleibt sichtbar; der Rest steht hinter dem ⓘ. So ist es auch in Administration › KI
  und im KI-Teil von „Mein Konto“ ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Plugins: Der Button, der die Einstellungen speichert, bleibt am Rand des Fensters sichtbar, solange es etwas zu
  speichern gibt, und dort steht dann auch, dass gespeichert wurde. In einem langen Formular war er ganz am Ende
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Seitenleiste: Der Button zum Schließen (**«**) ist oben in der Leiste immer zu sehen, auch auf dem Tablet, und groß
  genug für einen Finger. Danach holt **☰** in der Ecke des Fensters sie zurück, auch wenn die Tabs der geöffneten
  Seiten eingeschaltet sind. `Strg+\` (`⌘\` auf dem Mac) kann beides (docs/EDITOR.md,
  [#115](https://github.com/mxmahmoud/whispmind/issues/115)).

### Fixed

- Assistent: Bis 5 Uhr morgens ist „morgen“ der Tag, der gerade beginnt. Die Antwort nennt den Wochentag und das Datum
  ([#77](https://github.com/mxmahmoud/whispmind/issues/77)).
- Assistent: Er nennt Einstellungen, Buttons und Menüs in der Sprache deiner Oberfläche
  ([#78](https://github.com/mxmahmoud/whispmind/issues/78)).
- Assistent: Sagte er nur „Ich sehe erst nach“, war die Antwort damit zu Ende, ebenso, wenn die Verbindung vor dem
  ersten Wort abbrach. Der Server fragt jetzt von selbst noch einmal, was als eine weitere Anfrage des Tages zählen
  kann ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistent: „Hast du das notiert?“, laut gefragt oder ohne Fragezeichen, wurde für eine Notiz gehalten, und eine
  arabische Notiz, die mit „ما زال“ („noch immer“) beginnt, für eine Frage.
- Assistent: Auf Türkisch und Arabisch findet er eine Seite auch dann am Namen, wenn „mein“ oder „zu“ daran hängt, wie
  in „notlarıma“ ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistent: Eine Antwort, die du gestoppt hattest, zählte so, als beruhte sie auf etwas von außen, und die nächste
  Änderung, um die du batest, wartete auf einen Klick.
- Assistent: Der Titel eines Eintrags, der in der Unterhaltung hinzugekommen war, ging auch dann noch an den KI-Dienst,
  wenn der Eintrag schon im Papierkorb lag.
- Assistent: Sollten eine Seite und eine darunter in den Papierkorb, hieß es von der unteren, es gebe sie nicht mehr,
  wenn nur die obere verschoben worden war. Sie zählt jetzt als erledigt, und es steht dabei, dass sie mitgegangen ist.
- Sprachchat: Ein deutsches Datum wie „Freitag, 1. Januar“ wird in einem Stück gelesen. Bisher wurde es am Punkt
  zerteilt.
- Sprachchat: Der Ton der Modelle von HeyGen ließ sich nicht abspielen, und Zeichen, die ein Modell schreibt, wie
  `<|speaker:0|>`, standen in dem, was du gesagt hattest ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Seiten: Notizen, die der Assistent nacheinander hinzufügt, stehen nicht weiter auseinander als die Einträge einer
  Liste.
- Seitenleiste: Waren die Tabs der geöffneten Seiten eingeschaltet, öffnete ein Klick auf **☰** nicht die Seitenleiste,
  sondern **Mein Konto**. Auf der Startseite eines Gastes fehlte **☰** auf breiten Bildschirmen. Und beim Schließen kam
  die Leiste kurz zurück ([#115](https://github.com/mxmahmoud/whispmind/issues/115)).
- Aufgaben: Eine Aufgabe, die sich wiederholt, ist an ihrem Tag mit neuem Datum wieder da, unter „Aufgaben“, in den
  Widgets der Android-App und für Agenten. Bisher musste erst jemand ihre Seite öffnen
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: Notizen für den Eingang, Änderungen an Routinen, Dateien an eine Upload-Adresse und Änderungen an eigenen
  Kommentaren stehen in der Liste „Was Apps geändert haben“. Eine Upload-Adresse erreicht nicht mehr als ihr Token und
  endet mit ihm ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- MCP: Eine App auf deinem eigenen Computer, die sich über einen anderen Port zurückmeldet, wie es Agenten in der
  Kommandozeile tun, wird beim zweiten Anmelden nicht mehr abgelehnt
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: Lehnst du eine App ab oder ist ihre Anfrage fehlerhaft, erfährt sie, von welchem Server die Antwort kommt
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: Agenten erfahren, dass die Tage einer Routine mit 0 für Sonntag beginnen und wie man das Ende eines Datums
  angibt ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: Agenten können hochgeladene Icons setzen, und eine neue Zeile kann mit dem Tag beginnen, der für die Person
  gerade ist, statt mit dem des Servers. Eine ältere Version einer Seite hat dieselben Links wie die Seite
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85), [#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- Aufgaben: Eine Aufgabe abzuhaken, die sich an Werktagen wiederholt, beschäftigte den Server sekundenlang, wenn ihr
  Datum der letzte Tag des Jahres 9999 war. `POST /api/tasks/check` lehnt einen Tag ab, den es im Kalender nicht gibt
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Docker Compose: `UPDATE_CHECK_URL` und `UPDATE_CHECK` in `.env` hatten keine Wirkung, weil `docker-compose.yml` sie
  nicht weitergab. Die dieser Version tut es. Behältst du eine ältere, übernimm die beiden Zeilen aus der neuen oder
  verwende den Schalter unter **Administration › Sicherheit** (docs/DEPLOYMENT.md,
  [#114](https://github.com/mxmahmoud/whispmind/issues/114)).

## [6.5.0] - 2026-12-31

In Whispmind 6.5.0 geht es ums Sprechen mit dem Assistenten. Ein Sprachbefehl wartet, während du nachdenkst: Eine Pause
beendet ihn nicht mehr, und er darf eine Viertelstunde dauern. Im Sprachchat kannst du jederzeit dazwischengehen,
während die Arbeit weiterläuft, das Mikrofon ausschalten und wählen, wie schnell die Stimme spricht. Schlägt der
Assistent mehrere Änderungen vor, macht ein einziger Klick sie alle, und deine Notizen warten nicht mehr auf einen
Klick, nur weil irgendeine Tabelle Zeilen aus dem Web enthält. Der Papierkorb sagt, was Sache ist: Ein Link zu einer
Seite im Papierkorb zeigt das an und hat **Wiederherstellen** daneben, wo es bisher hieß, du hättest keinen Zugriff.
Die Nummer 6.5.0 ist Whispminds eigene, für eine Version mit größeren neuen Funktionen: Die neueste Nootion-Version
darin ist weiterhin 6.4.0.

Was vor dem Update zu wissen ist: Sichere den Datenordner, wie vor jedem Update. Es gibt keine Migrationen, und niemand
muss sich neu anmelden. Lade nach dem Update alle offenen Tabs neu. Die Apps von 6.4.3 funktionieren mit dem neuen
Server weiter; die eigene Stimme der Android-App spricht ab Version 6.5.0 der App so schnell, wie du es wählst. Eine
Seite, die schon vor dem Update als „von außen“ gekennzeichnet war, behält diese Kennzeichnung, und Änderungen, die
darauf beruhen, warten weiter auf dich. Stammt der Text von dir, entferne sie mit **Als eigenen Text behandeln…** im
Menü **⋯** der Seite. In Unterhaltungen von vor dem Update werden gesprochene Fragen mit dem Denkaufwand „Schnell“
beantwortet, bis du dort wieder einen anderen wählst. Für eine Frage, die weder eine Tabelle noch einen Tag nennt, muss
der Assistent vielleicht einmal mehr nachschlagen, und das zählt als Anfrage.

Wenn du Skripte oder Plugins schreibst: Eine Frage an den Assistenten mit mehr als 8.000 Zeichen, oder mehr als 2.000
bei einer markierten Stelle, wird abgelehnt (400 `too_long`); bisher wurde ihr Ende abgeschnitten. Eine gesprochene
Frage wird mit dem Aufwand „Schnell“ beantwortet, außer wenn `effortChosen: true` neben ihrem `effort` steht oder bei
der Unterhaltung gespeichert ist. `POST /api/ai/runs/:id/apply` und `/dismiss` entscheiden über mehrere vorgeschlagene
Änderungen auf einmal, für die angemeldete Person und nicht mit einem API-Token (docs/AI_ASSISTANT.md).

Zurück zu 6.4.3 geht, und du brauchst diese Sicherung dafür nicht. Links zu Seiten im Papierkorb zeigen dort wieder
„Kein Zugriff auf diese Seite“. Lade nach der Rückkehr alle offenen Tabs neu.

### Added

- Sprachbefehl: Er wartet, während du nachdenkst. Einmal gedrückt, hört er zu, bis du auf das Häkchen drückst oder eine
  halbe Minute lang kein Wort gefallen ist; die letzten zehn Sekunden werden über dem Feld heruntergezählt. Die Wörter
  erscheinen im Feld, während du sprichst, bis zu 15 Minuten lang, und ein Kreuz verwirft sie. Mit einem Sprachdienst
  wird eine lange Aufnahme in Teilen gesendet, und wo ein Teil nicht verstanden wurde, steht „…“ (docs/AI_ASSISTANT.md,
  [#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Sprachchat: Du kannst ihn jederzeit unterbrechen, und die Arbeit läuft weiter. Drückst du auf den großen Button oder
  irgendwo ins Fenster, verstummt die Stimme, und er hört sofort zu. Was du sagst, während an einer Antwort gearbeitet
  wird, kommt gleich danach dran. Nur „Abbrechen“, gedrückt oder für sich allein gesagt, beendet die Arbeit
  (docs/AI_ASSISTANT.md, [#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sprachchat: Ein Button schaltet das Mikrofon aus, die Taste M ebenso. Bis du es wieder einschaltest, wird nichts
  gehört oder gesendet, und der Assistent liest und arbeitet weiter. Ein halber Satz bleibt im Fenster stehen, und du
  kannst ihn senden oder verwerfen. Mit einem Sprachdienst geht das nicht, und das Fenster sagt, dass er nicht gesendet
  wurde ([#67](https://github.com/mxmahmoud/whispmind/issues/67)).
- Sprachchat: Wähle, wie schnell die Stimme spricht, von 0,75-mal bis 1,75-mal so schnell. Das wird auf dem Gerät
  gespeichert und gilt dort für jede Stimme ([#68](https://github.com/mxmahmoud/whispmind/issues/68)).
- Sprachchat: Das Fenster zeigt, wie lange schon an einer Antwort gearbeitet wird, was noch wartet, und den Denkaufwand
  ([#66](https://github.com/mxmahmoud/whispmind/issues/66), [#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistent: Mehrere Änderungen, die warten, stehen in einer Liste, und ein Klick macht sie: **Alle übernehmen (10)**,
  oder **9 von 10 übernehmen**, wenn du ein Häkchen wegnimmst. Angehakt ist anfangs, was nur etwas hinzufügt. Was einen
  Wert ersetzt, in den Papierkorb geht oder auf etwas von außen beruht, hakst du selbst an. Bittest du nur ums Löschen,
  ist alles angehakt, und auf dem Button steht, wie viele Einträge in den Papierkorb gehen (docs/AI_ASSISTANT.md,
  [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistent: Bei einer Änderung, die eine Seite in den Papierkorb verschiebt, steht, wie viele Unterseiten mitgehen,
  ebenso auf dem Button für mehrere. Sind eine Seite und eine darunter beide angehakt, gehen beide, und **Alles
  rückgängig machen** bringt jede wieder an ihren Platz (docs/AI_ASSISTANT.md,
  [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistent: Eine Zeile über den Änderungen sagt, ob sie gemacht sind oder auf dich warten, was auch immer die Antwort
  sagt ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistent: Bei jeder Änderung, die wartet, steht, warum, und was dafür von außen gelesen wurde. Hast du sie
  übernommen, kannst du dort sagen, dass ein solcher Text von dir ist
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Papierkorb: Hake mehrere Einträge an, oder alle eines Bereichs, und stelle sie zusammen wieder her oder lösche sie
  zusammen endgültig. Vor dem Löschen wird einmal gefragt, mit der Anzahl. Was nicht ging, bleibt angehakt, und der
  Grund steht dabei (docs/EDITOR.md, [#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Papierkorb: Drei oder mehr Zeilen, die in einer Seite direkt untereinander stehen und zu Seiten im Papierkorb führen,
  werden als eine gezeigt: „10 Seiten im Papierkorb“. Sie lässt sich aufklappen und hat **Alle wiederherstellen** und
  **Zeilen entfernen** (docs/EDITOR.md, [#72](https://github.com/mxmahmoud/whispmind/issues/72)).

### Changed

- Assistent: Texte von außen liest er nur, wenn du danach fragst. Zeilen, die eine Routine aus dem Web geholt hat, ein
  abonnierter Kalender, die Antworten auf ein Formular und importierte Seiten liegen ihm vor, wenn deine Nachricht ihre
  Tabelle oder ihren Titel nennt, wenn sie nach einem Tag oder nach dem fragt, was ansteht, oder wenn es um die offene
  Seite geht. Sonst erfährt er, wie viele weggelassen wurden, und schlägt sie nach, wenn er sie braucht
  (docs/AI_ASSISTANT.md, [#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistent: Jede neue Unterhaltung beginnt mit dem Denkaufwand „Standard“, und eine gesprochene Frage wird mit
  „Schnell“ beantwortet, außer du hast in genau dieser Unterhaltung einen anderen Aufwand gewählt. Bisher machte
  „Maximal“, einmal gewählt, von da an jede gesprochene Antwort langsam
  ([#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistent: **Ja, ab jetzt sofort** macht auch die Änderungen, unter denen es steht. Schaltest du diese Einstellung
  neben einer Unterhaltung ein, steht dort, wie viele Vorschläge noch warten, mit einem Button, der die angehakten
  übernimmt ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Sprachchat: Bei langer Arbeit sagt die Stimme einmal, was sie tut, und nach 20 Sekunden, dass es länger dauert und du
  weitersprechen kannst. Dann hört sie zu. Hat eine Antwort keine eigenen Worte, nennt die Stimme bis zu drei der
  vorgeschlagenen Änderungen ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sprachbefehl: Während du sprichst, hat das Feld eine eigene Zeile, und **Senden** wartet, bis der Befehl zu Ende ist.
  War das Feld leer, behält der ausgegraute Button **Sprachchat** so lange seinen Platz, damit dir kein Button unter
  dem Finger wegrutscht ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Papierkorb: Ein Link zu einer Seite im Papierkorb zeigt ihren Namen durchgestrichen und **Wiederherstellen**, wo
  bisher „Kein Zugriff auf diese Seite“ stand. So ist es auch bei Datenbanken, verknüpften Ansichten, synchronisierten
  Blöcken, Diagrammen, Kalendern und den anderen Widgets, und bei der Seite selbst unter ihrer Adresse. Am Text deiner
  Seiten ändert sich nichts: Ist eine Seite wiederhergestellt, funktionieren alle Links zu ihr wieder, in jedem offenen
  Tab (docs/EDITOR.md, [#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Papierkorb: Wer eine Seite nicht wiederherstellen und in der Seite mit dem Link nicht schreiben kann, sieht solche
  Zeilen nicht. Auch öffentliche Seiten, Exporte und Ausdrucke lassen sie weg und behalten in einem Satz den Namen.
  Eine öffentliche Seite nennt nie eine Seite, die schon im Papierkorb lag, als ihr Link erstellt wurde
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Links zu einer Seite, die nicht mit dir geteilt ist oder gelöscht wurde, zeigen „Gelöscht oder nicht mit dir geteilt“
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Projekt: Die Pipelines auf GitHub behalten keine Aufzeichnungen über gebaute Images mehr, und Installationsdateien
  eine Woche statt 90 Tage ([#112](https://github.com/mxmahmoud/whispmind/issues/112)).
- Abhängigkeiten: glob 15.0.14, wegen GHSA-ph72-6qx5-m2gq und GHSA-w4g8-mp59-hhc3.
  Hier kam nichts von außen dorthin.

### Fixed

- Assistent: Mit **Änderungen des Assistenten sofort übernehmen** warteten Notizen auf einen Klick, sobald irgendeine
  Tabelle Zeilen aus dem Web enthielt, und die Seite, in die sie kamen, zählte von da an als „von außen“. Eine Seite,
  die schon so gekennzeichnet ist, nimmt Notizen sofort an, solange sie offen ist
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistent: Eine Notiz wartet nicht mehr, weil eines ihrer Wörter der Titel einer importierten Seite ist, etwa
  „Heizung“ in „Die Heizung im Frühstücksraum ist kalt“, oder weil sie nur wie eine Frage beginnt: „Wie gesagt, morgen
  kommt der Maler“ ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistent: Ein Link zu einer Seite im Papierkorb oder zu einer endgültig gelöschten ließ jede Änderung einer Antwort
  warten. Der Assistent bekommt ihren Titel nicht mehr ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistent: „Schreib das auf“ nach einer Antwort über etwas von außen wurde ausgeführt, ohne dass er wusste, was „das“
  war. Jetzt weiß er es, und die Änderung wartet auf dich ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistent: Schickt der KI-Dienst eine leere Antwort, ist die Sache damit nicht mehr zu Ende. Der Server fragt von
  selbst noch einmal, und das zählt als eine weitere Anfrage des Tages
  ([#70](https://github.com/mxmahmoud/whispmind/issues/70)).
- Assistent: Eine Notiz ging ohne ein Wort verloren, wenn das KI-Modell nur sagte, dass es sie aufschreibt. Jetzt wird
  es noch einmal gefragt, und kommt dann nichts, sagt die Antwort, dass nichts geändert wurde. Sagt es, dass es etwas
  schon geschrieben hat, wird das noch nicht geprüft ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistent: Sagst du „mach ruhig“, während neue Seiten, ein Text für eine Seite oder Löschungen auf deinen Klick
  warten, werden genau dieselben nicht mehr ein zweites Mal vorgeschlagen. Die Antwort sagt, dass sie schon warten.
  Bisher konnte eine Seite dadurch doppelt entstehen.
- Assistent: Eine Notiz, die in eine offene Seite mit einer Liste am Ende kommt, steht direkt unter dem letzten
  Eintrag. Bisher kam zwischen die Notizen eine leere Zeile.
- Assistent: Eine Änderung, die du vor mehr als 30 Tagen rückgängig gemacht hast, wird weiter so angezeigt, und der
  Assistent hält sie nicht mehr für gemacht ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistent: Hast du eine Änderung aus einer älteren Antwort übernommen, wurde ihre Seite als „von außen“
  gekennzeichnet, wenn etwas, das für die Antwort gelesen worden war, seitdem so gekennzeichnet wurde. Jetzt zählt nur,
  was der Antwort selbst vorlag ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistent: Die Karte einer Änderung verlinkt nicht mehr auf eine Seite, die im Papierkorb ist oder nicht mehr mit dir
  geteilt wird.
- Assistent: Ließ sich etwas nicht rückgängig machen, nannte die Antwort die Seite. Kam deren Titel von außen, bekam
  der Assistent ihn mit der nächsten Nachricht so, als wären es deine eigenen Worte. Eine solche Antwort zählt jetzt
  als „von außen“.
- Assistent: Wurde eine vorgeschlagene Änderung gerade übernommen, als der Server angehalten wurde, etwa für ein
  Update, endete sie als fehlgeschlagen mit „Interner Serverfehler“. Sie bleibt jetzt offen, und die App zeigt, was
  gemacht wurde, sobald der Server wieder da ist.
- Assistent: Eine Frage mit mehr als 8.000 Zeichen verlor ohne ein Wort ihr Ende. Sie wird nicht mehr gesendet: Sie
  bleibt im Feld, und im Chat steht, warum. Eine Frage zu einer markierten Stelle wurde ebenso bei 2.000 Zeichen
  abgeschnitten. Sie wird jetzt abgelehnt, und der Grund steht dabei
  ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Assistent: **Stoppen** wurde ignoriert, wenn man es drückte, während eine neue Unterhaltung noch angelegt wurde, und
  die Frage wurde trotzdem beantwortet.
- Sprachchat: Eine Antwort, die ohne ein Wort fehlschlug, beendete das Zuhören. Die Stimme sagt es jetzt und hört
  wieder zu ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sprachchat: Ein „Ja“, das fiel, bevor der Assistent gefragt hat, ob er etwas im Web nachsehen soll, gilt nie als
  Antwort darauf ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sprachchat: **Erneut versuchen** unter einer gesprochenen Frage stellt sie wieder als gesprochene, und die Antwort
  wird vorgelesen, auch wenn die vorige schon etwas geändert hatte.
- Sprachchat: Das Ende der Unterhaltung bleibt zu sehen, wenn das Fenster des Sprachchats größer wird.
- Sprachbefehl: Was du gesagt hattest, ging verloren, wenn der Tab in den Hintergrund kam, während ein Sprachdienst es
  noch verstehen musste ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Papierkorb: Lässt sich etwas nicht wiederherstellen oder löschen, steht dabei, warum; bisher passierte einfach nichts
  ([#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Papierkorb: Wird eine Unterseite endgültig gelöscht, verschwindet auch ihre Zeile aus der Seite, in der sie war
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Gäste: Die offenen Tabs von Gästen und von anderen, mit denen nur einzelne Seiten eines Bereichs geteilt sind,
  bekamen die IDs anderer Seiten dieses Bereichs, nie die Titel, wenn diese umbenannt wurden. Jetzt erfahren sie nur
  noch von dem, was mit ihnen geteilt ist.
- Seiten: Verschiebst du eine Unterseite, deren Link mit **/page** entstanden ist, kommt dieser Link mit
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Seiten: „Zuletzt besucht“ stimmt auch, nachdem eine Seite gelöscht oder wiederhergestellt wurde
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Seiten: Die Zeile, die sagt, warum eine Datenbank, eine verknüpfte Ansicht, ein Widget oder ein Kalender nicht
  angezeigt werden kann, kommt und geht nicht mehr alle paar Sekunden
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Seiten: Auf dem Handy hat eine Seite, die nicht angezeigt werden kann, den Button für das Menü
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).

## [6.4.3] - 2026-12-30

Whispmind 6.4.3 nimmt große Importe an. Administratoren legen fest, wie viel man auf einmal senden darf, und der Export
eines großen Workspace, der als Archiv aus mehreren Archiven kommt, wird vollständig importiert: Bisher wurden seine
großen Teile ausgelassen, und es kam wenig oder nichts an. Die Nummer 6.4.3 ist Whispminds eigene: Die neueste
Nootion-Version darin ist weiterhin 6.4.0.

Vor dem Update zu wissen: Sichere den Datenordner, wie vor jedem Update. Es gibt keine Migrationen, und niemand muss
sich neu anmelden. Lade nach dem Update alle offenen Tabs neu. Zurück zu 6.4.2 geht: Dort zählt wieder nur
`IMPORT_MAX_MB`.

### Added

- Import aus Dateien: Administratoren legen unter Administration › Sicherheit fest, wie viel man auf einmal senden darf,
  bis zu 50.000 MB. Solange das Feld leer ist, gilt `IMPORT_MAX_MB` oder 500 MB (docs/DEPLOYMENT.md,
  [#61](https://github.com/mxmahmoud/whispmind/issues/61)).
- Import aus Dateien: Sind die gewählten Dateien zusammen zu groß, sagt der Import das, bevor er sie sendet.

### Changed

- Import aus Dateien: Wo mehr als 500 MB erlaubt sind, darf ein Archiv im gleichen Verhältnis mehr als 20.000 Dateien
  enthalten.
- Abhängigkeiten: minimatch 11.0.25, wegen GHSA-p9q2-3w37-w9wr. Hier kam nichts von außen dorthin.

### Fixed

- Import aus Dateien: Ein Export, der ein Archiv aus mehreren Archiven ist, wird vollständig importiert. Teile, die
  größer waren, als eine angehängte Datei sein darf (`MAX_UPLOAD_MB`, standardmäßig 50 MB), wurden ausgelassen.
- Import aus Dateien: Ist der Speicherplatz des Servers voll, bricht der Import ab und sagt es. Bisher konnte der ganze
  Server ausfallen.
- Import aus Dateien: Was ein Import schon entpackt hatte, als der Server mittendrin angehalten wurde, wird beim
  nächsten Start gelöscht. Bisher blieb es für immer auf der Festplatte.

## [6.4.2] - 2026-12-30

Whispmind 6.4.2 nimmt Fotos und Dateien im Formular eines Buttons an: Fotografiere eine Quittung mit dem Handy, und sie
landet in der neuen Zeile. Eine Karte kann nur die Zeilen einer Ansicht ihrer Datenbank zeigen, etwa die Orte einer
einzigen Reise aus einer langen Liste. Die Seite scrollt mit, wenn du etwas an ihren Rand ziehst oder Text über den Rand
hinaus markierst. Und eine Datenbank wird mit allen Zeilen und Spalten gedruckt: Bisher standen auf einem Blatt im
Hochformat oft nur die ersten paar Zeilen. Neben eigenen Änderungen enthält diese Version zum Teil, was Nootion nach
seiner Version 6.4.0 gemacht hat, neu geschrieben: die Zeile neben der Seite, die wieder die Stelle zeigt, an der du
warst, die Beschriftung des Buttons, der Codezeilen umbricht, das Mitscrollen beim Ziehen und Markieren, und wie Dateien
aussehen, die KI-Agenten in eine Seite einfügen (Nootions Commits 7befff287b8f, 9f937d5bb09f, d82c42dd3ee1 und
e3e1da1e13c4). Aus dem [Nootion-Fork von borotj](https://github.com/borotj/Nootion) kommen, ebenfalls zum Teil und neu
geschrieben, die Dateien in Formularen, die Karte mit nur einer Ansicht, die Prüfung von Buttons, die ein Skript
schreibt, und Seiten, von denen nur die geänderten Blöcke geschrieben werden (7bccc16ada97, 9aa7e6cd7cb0, 020f0a4e04d3
und affa464c5082). Die Nummer 6.4.2 ist Whispminds eigene: Die neueste Nootion-Version darin ist weiterhin 6.4.0.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an, wie vor jedem Update. Es gibt keine
Migrationen, und der Suchindex wird nicht neu aufgebaut: Deine Seiten, Datenbanken, Unterhaltungen und Einstellungen
bleiben, wie sie sind, und niemand muss sich neu anmelden. Die mitgelieferten Plugins werden mit dem Server
aktualisiert. Lade nach dem Update alle offenen Tabs neu. Ein Button, dessen Formular nach Fotos oder Dateien fragt,
lässt sich in einer älteren App oder einem noch offenen Tab von vorher nicht drücken: Dort steht „Seite neu laden oder
App aktualisieren“, und bevor jemand darüber speichert, kommt eine Rückfrage. Apps vor 6.3.4 fragen nicht: Sie zeigen
einen solchen Button ohne seine Einstellungen, und wer dort speichert, verliert sie. Aktualisiere diese Apps also
zuerst. Um in der Android-App ein Foto aufzunehmen, brauchst du die App dieser Version; eine ältere bietet stattdessen
die Liste der Dateien an, alles andere geht auch mit ihr. Wo Gäste ausgeschaltet sind, laufen ihre Routinen nicht mehr
und sie bekommen keine E-Mails, bis Gäste wieder erlaubt sind.

Wenn du Plugins schreibst: `ui.ai.consentWords` antwortet nur noch dann mit „yes“, wenn eine Nachricht ganz aus
zustimmenden Worten besteht. „Ja, und setz es dann auf meine Liste“ galt dort seit 6.3.6 als Ja, jetzt nicht mehr. Und
eine Route, die alle aufrufen dürfen (`{ public: true }`), bekommt von Personen, die nicht angemeldet sind, höchstens
256 KB (docs/PLUGINS.md). Wenn du Skripte oder KI-Agenten verwendest: Eine Seite, die als JSON des Editors kommt, wird
abgelehnt, wenn ein Block an einer Stelle steht, an der ihn der Editor nicht haben kann, oder wenn ein `content` keine
Liste ist. Ein Button, der mit einem API-Token geschrieben wird, wird abgelehnt, wenn sich seine Einstellungen nicht
lesen lassen. Und eine Datei, die mit `?insert=true` oder `insertIntoPage` dazukommt, ist jetzt ein Dateiblock oder ein
Player, wo sie bisher ein Link war (docs/API.md, docs/MCP.md).

Zu 6.4.1 zurückzukehren geht, und du brauchst diese Sicherung dafür nicht. Ein Button, dessen Formular nach Fotos oder
Dateien fragt, lässt sich dort nicht drücken, und sein öffentliches Formular lässt sich nicht öffnen; eine Karte, die
eine Ansicht zeigt, zeigt dort alle Orte. Beide Einstellungen bleiben gespeichert, solange dort niemand über den Button
speichert, und gelten nach dem nächsten Update wieder. Lade nach der Rückkehr alle offenen Tabs neu.

### Added

- Buttons: Eine Frage im Formular kann nach Fotos oder Dateien fragen, bis zu 10 auf einmal. Sie kommen in eine Spalte
  für Dateien in der Zeile, die der Button hinzufügt, und auf dem Handy lässt sich gleich dort ein Foto aufnehmen. Eine
  Datei, die sich nicht senden ließ, wird genannt und kann noch einmal gesendet werden, ohne dass der Button ein zweites
  Mal läuft. Ein öffentliches Formular fragt nicht nach Dateien (docs/BUTTONS.md).
- Karte: Eine Karte kann die Zeilen einer Ansicht ihrer Datenbank zeigen, mit den Filtern dieser Ansicht. Wer die Seite
  bearbeiten darf, wählt sie unter der Karte bei **Zeigt** (docs/MAP.md).
- Editor: Die Seite scrollt mit, wenn du einen Block, eine Zeile, eine Karte, einen Kalendereintrag oder markierten Text
  in die Nähe des oberen oder unteren Rands ziehst, und zwar umso schneller, je näher du dem Rand kommst
  (docs/EDITOR.md).
- Editor: Wenn du Text mit der Maus markierst und sie am Rand oder dahinter hältst, scrollt die Seite nach oben oder
  unten, und ein Codeblock mit langen Zeilen scrollt seitlich. Die Markierung geht dabei weiter, auch auf Seiten, die du
  nur lesen kannst (docs/EDITOR.md).
- API und MCP: `PUT /api/pages/:id/content` und `replace_page_content` nehmen `expectedRevision` an und lehnen ab, wenn
  sich die Seite seit dem Lesen geändert hat. Die Antwort nennt die `revision` für die nächste Änderung (docs/API.md,
  docs/MCP.md).
- MCP: `upload_attachment` nimmt AVIF-Bilder sowie Markdown-, CSV- und JSON-Dateien an, und Base64 mit Zeilenumbrüchen
  oder dem Anfang `data:`. Wird etwas abgelehnt, steht dabei, was zu tun ist (docs/MCP.md).

### Changed

- Zeile neben der Seite: Kommst du mit Zurück, Vorwärts oder über einen Tab wieder zu ihr, zeigt sie die Stelle, an der
  du warst (docs/DATABASES.md).
- Assistent: Wenn er „Im Web nachsehen?“ fragt, zählt nur ein klares Ja. „Ja, und setz es dann auf meine Liste“ nimmt er
  als neue Frage und fragt noch einmal, bevor er etwas nachschlägt (docs/AI_ASSISTANT.md).
- Codeblöcke: Der Button, der lange Zeilen umbricht, ist mit **Zeilen umbrechen** beschriftet, wo der Block breit genug
  ist.
- Seitenverlauf: Wenn du eine frühere Version wiederherstellst, werden nur die Blöcke geschrieben, die sich
  unterscheiden. Kommentare zu den anderen behalten so ihren Platz, und die Cursor und Erinnerungen anderer Personen
  bleiben.
- API und MCP: Auch eine Seite, die als JSON des Editors zurückkommt, schreibt nur die Blöcke, die sich unterscheiden.
  Erwähnungen und Erinnerungen in den anderen gehören weiter denselben Personen, und derselbe Inhalt noch einmal
  geschickt ändert nichts (docs/API.md, docs/MCP.md).
- API und MCP: Eine Datei, die mit `?insert=true` oder `insertIntoPage` in eine Seite kommt, sieht aus, als hättest du
  sie dort abgelegt: ein Bild als Bild, Video und Ton in einem Player, alles andere als Dateiblock, ein PDF mit seinen
  Seiten. Bisher wurde alles außer Bildern und Tönen zu einem Link. Wird die Seite aus Markdown neu geschrieben, bleibt
  ein solcher Block erhalten; würde er dabei verändert oder ginge er verloren, wird das abgelehnt (docs/API.md,
  docs/MCP.md).
- Import: Ein SVG-Bild einer importierten Seite ist jetzt ein Dateiblock, denn das Bild selbst wurde nie angezeigt, und
  ein Video aus einem Markdown-Import bekommt einen Player.

### Fixed

- Drucken: Eine Datenbank kommt mit allen Zeilen und Spalten aufs Papier. Im Hochformat wurden oft nur die ersten paar
  Zeilen gedruckt, als Karten, und im Querformat waren die letzten Spalten abgeschnitten. Eine breite Tabelle bekommt
  jetzt kleinere Schrift, und wenn das nicht reicht, geht jede Zeile in einer zweiten weiter. Die Namen der Spalten
  stehen auf jedem Blatt und jede Summe unter ihrer Spalte (docs/EDITOR.md).
- Drucken: Ein Board mit vielen Spalten geht darunter weiter, statt abgeschnitten zu werden, und Karten einer Galerie,
  Zeilen einer Liste und Tage eines Kalenders werden nicht mehr auf zwei Blätter verteilt. Eine Zeitleiste ist an der
  Seite weiterhin abgeschnitten.
- Drucken: In neueren Versionen von Firefox beginnen nebeneinanderstehende Spalten dort, wo auf dem Blatt Platz ist, und
  gehen auf dem nächsten nebeneinander weiter. Bisher begannen sie auf einem neuen Blatt, und an dessen Ende war oft
  eine Zeile mitten durchgeschnitten.
- Drucken: Bei einer Ansicht, die nur ihre ersten Zeilen zeigt, steht dabei, wie viele es insgesamt sind
  (docs/EDITOR.md).
- Drucken: Lange Codezeilen werden umbrochen statt abgeschnitten (docs/EDITOR.md).
- Drucken: Ein Codeblock bleibt mit der Leiste zusammen, die seine Sprache nennt. Bisher stand sie oft allein am Ende
  eines Blatts, und der Code begann auf dem nächsten.
- Drucken: Mit dem dunklen Design bleiben die Ränder des Blatts weiß.
- Assistent: Ein Ja mit einer Bedingung, einem Zweifel oder einem anderen Ort erlaubt keine Suche im Web mehr: „ja, wenn
  es gratis ist“, „ja, möglicherweise“, „ja, in meinen Notizen“. Er fragt dann noch einmal (docs/AI_ASSISTANT.md).
- Assistent: Ein Satz, in dem das Web nur vorkommt, zählt nicht mehr als Bitte, dort zu suchen: „Neue Aufgabe: such im
  Internet nach Hotels“, „erinnere mich daran, im Internet zu suchen“, „ja, schalt die Websuche aus“, „ich suche selbst
  im Internet“, „frag mich, bevor du im Internet suchst“ (docs/AI_ASSISTANT.md).
- Assistent: „Rückgängig?“ als Frage, „no undo“ und „non annuler“ machen nichts mehr rückgängig.
- Zeile neben der Seite: War eine offen und du hast schnell auf eine Seite in der Seitenleiste, einen anderen Tab oder
  einen Link neben der Zeile geklickt, ging es dorthin und sofort wieder zurück. Jetzt bleibst du dort, und in dem Tab,
  den du verlassen hast, ist die Zeile noch offen.
- Spalte für Dateien: Wenn du mehrere Dateien auf einmal auswählst und eine davon nicht gesendet werden kann, bleiben
  die übrigen erhalten, und die Meldung nennt die, die fehlt.
- Gäste: Sobald Administratoren Gäste ausschalten, bekommen diese keine Nachrichten mehr, weder E-Mails zu Erwähnungen,
  Antworten, Erinnerungen und Hinweisen noch einen Link für ein neues Passwort. Was inzwischen an Erwähnungen, Antworten
  und Erinnerungen kommt, steht in ihren Listen, sobald Gäste wieder erlaubt sind, und wird nicht nachträglich
  verschickt (docs/DEPLOYMENT.md).
- Gäste: Solange Gäste ausgeschaltet sind, wird eine Routine, die im Namen eines Gastes läuft, übersprungen, und eine
  KI-Ausführung, die ein Gast gestartet hat, wird gestoppt. Im Verlauf der Routine steht der Grund. Sie bleibt
  eingeschaltet und läuft zu ihrer nächsten Zeit weiter, sobald Gäste wieder erlaubt sind (docs/ROUTINES.md).
- Gäste: Auch die Upload-Adressen, die Adressen von Datenbank-Exporten und die Kalenderlinks, die Gäste erstellt haben,
  gelten nicht, solange Gäste ausgeschaltet sind.
- Karte: Das kleine Fenster zu einem Ort bleibt offen, solange sich nichts ändert, und eine Stecknadel, die sich nicht
  verschieben ließ, kehrt an ihren Platz zurück.
- Karte: Die Suche unter deinen Orten macht im Türkischen keinen Unterschied mehr zwischen dem i mit und dem ohne Punkt,
  im Arabischen keinen zwischen Buchstaben mit und ohne Hamza.
- Editor: Das Mausrad zu drehen, während du Text markierst, beendet die Markierung nicht mehr.
- Editor: Das Menü zum Formatieren bleibt zu sehen, wenn der markierte Text das ganze Fenster füllt, und liegt nicht
  mehr über der Seitenleiste, wenn du eine lange Codezeile markierst.
- Editor: Ziehst du einen Rahmen auf, um Blöcke auszuwählen, scrollt die Seite nahe am oberen und unteren Rand
  gleichmäßig.
- Aufklappbare Blöcke: Einer, in dessen Titel ein Link zu einer Seite oder eine Gleichung steht, fällt bei Importen und
  in Markdown von Skripten nicht mehr auseinander. Im Titel stehen Link und Gleichung dann als Text.
- Sicherheit: Viele sehr große Anfragen auf einmal, von jemandem ohne Konto, konnten den Arbeitsspeicher eines kleinen
  Servers füllen und ihn zum Absturz bringen. Von einer Anfrage ohne Anmeldung oder API-Token liest der Server jetzt
  höchstens 256 KB; für hochgeladene Dateien ändert sich nichts (docs/API.md).
- Desktop-App unter Linux: Eine präparierte Nachricht eines anderen Programms auf demselben Computer konnte die App vom
  Desktop abschneiden oder sie sehr viel Arbeitsspeicher belegen lassen (RUSTSEC-2026-0740).
- API: Inhalt, der als JSON kommt, wird abgelehnt, wenn ein Block an einer Stelle steht, an der ihn der Editor nicht
  haben kann, etwa eine Spalte außerhalb ihrer Gruppe oder Text außerhalb einer Zeile. Bisher wurde er gespeichert, und
  die Seite ließ sich dann nicht mehr ändern oder verlor Blöcke, sobald sie jemand öffnete (docs/API.md).
- API: Inhalt, der als JSON kommt, wird auch abgelehnt, wenn der `content` eines Blocks oder der Seite keine Liste ist.
  Ein Text an dieser Stelle fiel bisher ohne ein Wort weg, und stand er anstelle der Liste der ganzen Seite, war die
  Seite danach leer (docs/API.md).
- API-Tokens: Ein als JSON geschriebener Button, dessen Einstellungen sich nicht lesen lassen, wird abgelehnt. Bisher
  wurde er gespeichert, und niemand konnte ihn drücken (docs/API.md).
- API: Ein Button, den ein Skript oder das Verschieben von Blöcken in eine Seite kopiert, in der schon das Original
  steht, führt seine eigenen Schritte aus.
- API und MCP: Kommt eine Datei ohne Typ an, wie `curl` WebP-, AVIF-, MP4- und WebM-Dateien und Pythons `requests` alle
  Dateien schickt, zählt die Endung ihres Namens. Mit `?insert=true` oder `insertIntoPage` erscheint sie als Bild oder
  in einem Player, wo sie bisher nur ein Link war, und ein PDF wird als PDF gespeichert statt als Text (docs/API.md).
- API: Hatte ein Skript einen Text, eine Beschriftung oder einen Namen geschickt, der mitten in einem Emoji
  abgeschnitten war, wurden spätere Änderungen mit `expectedRevision` abgelehnt. Jetzt werden sie angenommen.
- API: Ein Abschnitt einer Seite, der mit `keep` unverändert zurückkommt, lässt „Zuletzt bearbeitet“, wie es ist, auch
  wenn jemand die Seite gerade offen hat.
- Sicherungen: Eine Datei, die sich nicht in eine Seite einfügen ließ, kann eine laufende Sicherung nicht mehr scheitern
  lassen.
- Testläufe: „Testfälle: 1“ statt „1 Testfälle“, und die Ergebnisse sind auch im dunklen Design gut zu lesen.
- Sprachen: Auf Französisch beginnt in den mitgelieferten Vorlagen und auf der Demoseite keine Zeile mehr mit einem
  Doppelpunkt, einem Fragezeichen oder einem schließenden Anführungszeichen.
- Sprachen: Auf Arabisch sagt eine Tabelle, wie viele Spalten ausgeblendet sind, nicht mehr wie viele Zeilen, und die
  Zeile über der Liste einer Karte hat das arabische Komma.

## [6.4.1] - 2026-12-29

Whispmind 6.4.1 spricht Türkisch und Arabisch: in der ganzen Oberfläche, in seinen E-Mails und in den Apps für Computer
und Handys. Ein Datum kannst du als „yarın 9'da“ oder „غدًا الساعة 9“ eintippen, die Suche findet Wörter so, wie man sie
tippt, und der Assistent versteht kurze Befehle in beiden Sprachen. Auf Arabisch läuft alles von rechts nach links. In
jeder Sprache beginnt jeder Block einer Seite jetzt auf der Seite seines ersten Buchstabens. Rund 2.600 Texte auf
Deutsch, Französisch, Spanisch und Italienisch wurden noch einmal gelesen und verständlicher gemacht. Und es gibt eine
App für iPhone und iPad, die du mit deinem eigenen Apple-Account signierst; für die meisten ist Whispmind auf dem
Home-Bildschirm dort der bessere Weg. Diese Version enthält nur eigene Änderungen von Whispmind: Die Nummer 6.4.1 ist
seine eigene, und die neueste Nootion-Version darin ist weiterhin 6.4.0.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an, wie vor jedem Update. Es gibt keine
Migrationen, und der Suchindex wird nicht neu aufgebaut: Deine Seiten, Datenbanken, Unterhaltungen und Einstellungen
bleiben, wie sie sind, und niemand muss sich neu anmelden. Alle behalten ihre Sprache; Türkisch und Arabisch wählt man
unter **Mein Konto › Sprache**. Nur wer nicht angemeldet ist, etwa beim Besuch einer öffentlichen Seite, bekommt sie
vielleicht ohne eigene Wahl zu sehen, wenn der Browser danach fragt. Lade nach dem Update alle offenen Tabs neu: Ein
älterer Tab kennt die neuen Sprachen nicht und kann mit einem Fehler stehen bleiben, wenn du in einem anderen Fenster
eine davon wählst. Auf Deutsch, Französisch, Spanisch und Italienisch heißen manche Buttons und Einstellungen anders als
vorher. Ein arabischer oder hebräischer Absatz auf einer deutschen Seite steht jetzt rechts; das betrifft nur die
Anzeige, an der Seite selbst ändert sich nichts. Die mitgelieferten Plugins werden mit dem Server aktualisiert. Die
Android-App und die Desktop-App von 6.4.0 arbeiten mit dem neuen Server weiter; aktualisiere sie, wenn auch ihre eigenen
Texte, etwa die Liste der Server, die Menüs und die Widgets, auf Türkisch oder Arabisch sein sollen.

Zu 6.4.0 zurückzukehren geht, und du brauchst diese Sicherung dafür nicht. Wer Türkisch oder Arabisch benutzt, sollte
vorher eine andere Sprache wählen: 6.4.0 kennt diese beiden nicht. Bis eine andere gewählt ist, zeigt es diesen Personen
die App auf Englisch, schickt ihnen keine E-Mails und sagt ihnen nicht Bescheid, wenn jemand sie erwähnt. Lade nach der
Rückkehr alle offenen Tabs neu.

### Added

- Sprachen: Türkisch und Arabisch, für die Oberfläche, den Assistenten, die mitgelieferten Plugins, die E-Mails, die
  mitgelieferten Vorlagen, die Demoseite und die Apps für Computer, Android, iPhone und iPad. Die Namen der Emojis
  bleiben dort auf Englisch. Die Versionshinweise sind ab dieser Version übersetzt (docs/TRANSLATING.md).
- Arabisch: Die ganze Oberfläche läuft von rechts nach links, mit der Seitenleiste rechts, ebenso Tabellen, Kalender,
  Zeitleisten und E-Mails. Code, Formeln und Webadressen laufen weiter von links nach rechts. Datum und Zahlen verwenden
  die Ziffern 0 bis 9 und den gregorianischen Kalender; in Zahlenzellen werden auch die Ziffern einer arabischen
  Tastatur gelesen (docs/TRANSLATING.md, docs/DATABASES.md).
- Datum in Worten: „yarın 9'da“, „3 gün sonra“, „غدًا الساعة 9“ und „بعد يومين“ werden überall verstanden, wo sich ein
  Datum in Worten eintippen lässt, egal in welcher Sprache du die App benutzt (docs/TRANSLATING.md).
- Kontrollkästchen: „evet“ und „نعم“ setzen ein Häkchen, wo eine CSV-Datei importiert wird, eine Spalte zu
  Kontrollkästchen wird oder ein Button oder eine Routine sie schreibt, genau wie „ja“.
- Assistent: Die Worte, die er erkennt, ohne den KI-Dienst zu fragen, etwa Ja und Nein, „mach das rückgängig“ („geri
  al“, „تراجع“) und „erinnere mich“ („hatırlat“, „ذكرني“), wirken auch auf Türkisch und Arabisch, getippt oder
  gesprochen. In diesen beiden Sprachen ist ein Ja auf seine Frage „Im Web nachsehen?“ eine Nachricht, die nichts weiter
  sagt; eine längere zählt als neue Frage. Der Sprachchat kann in beiden Sprachen zuhören. Wie gut er sie versteht,
  hängt vom Sprachdienst, vom Browser oder vom Handy ab (docs/AI_ASSISTANT.md).
- App für iPhone und iPad: Zur Version gehört eine unsignierte Datei, `Whispmind_6.4.1_ios-unsigned.ipa`. Ein Programm
  auf deinem Computer signiert sie mit deinem eigenen Apple-Account; mit einem kostenlosen Account läuft die App 7 Tage
  und muss dann neu signiert werden. Sie hat eine Liste der Server wie die Android-App, aber keine Benachrichtigungen,
  und ohne Verbindung öffnet sie keine Seiten. Für die meisten ist der Home-Bildschirm der bessere Weg: in Safari
  **Teilen**, dann **Zum Home-Bildschirm**. Das kostet nichts, bleibt und ist der einzige Weg mit Benachrichtigungen.
  Die App wird auf GitHub gebaut und geprüft und wurde in den Simulatoren eines iPhones und eines iPads gestartet, aber
  noch auf keinem Gerät ausprobiert: Bitte melde, was nicht geht (docs/DESKTOP.md).
- README: zwei neue Clips. Im einen nennt der Assistent jede Zeile, die er löschen würde, und wartet auf **Übernehmen**;
  im anderen spricht jemand im Sprachchat mit ihm.

### Changed

- Seiten: Jeder Block beginnt auf der Seite seines ersten Buchstabens, in jeder Sprache: ein arabischer Absatz auf einer
  deutschen Seite rechts, ein deutscher auf einer arabischen Seite links. Die Punkte, Kästchen und Pfeile von Listen
  gehen mit. Titel, Kommentare, Zellen und die Antworten des Assistenten folgen derselben Regel, und ein Textfeld auch,
  während du tippst. Eine öffentliche Seite und ein öffentliches Formular haben für alle, die sie ansehen, die Richtung
  der Sprache, in der sie geschrieben sind; nur die Datenbanken auf einer solchen Seite richten sich nach der Sprache
  der Person, die sie ansieht.
- Formulierungen: Rund 2.600 Texte auf Deutsch, Französisch, Spanisch und Italienisch sind verständlicher oder nennen
  eine Sache überall gleich. Manche Buttons und Einstellungen haben neue Namen: Auf Deutsch heißt zum Beispiel der
  Abschnitt „Branding“ unter **Administration** jetzt **Name und Logo**, auf Französisch, Spanisch und Italienisch
  entsprechend.
- Suche: Buchstaben, die beim Tippen oft füreinander stehen, zählen als gleich. „ışık“ findet auch „isik“, und wo die
  App auf Türkisch ist, findet „isik“ auch „ışık“. „احمد“ findet „أحمد“, und „مدرسة“ findet „المدرسة“. In einer
  Datenbank nehmen auch das Suchfeld und die Filter solche Buchstaben als gleich, aber nicht ein Wort mit und ohne den
  arabischen Artikel. Ein Textfilter kann deshalb ein paar Zeilen mehr zeigen als vorher (docs/DATABASES.md).

### Fixed

- Routinen: In der Android-App öffneten zwei Links im Editor einer Routine, zu **Über mich** und zu den
  Benachrichtigungseinstellungen, ihre Seite anstelle des Editors, und was nicht gespeichert war, war ohne Nachfrage
  weg. Jetzt fragt die App vorher.
- Assistent: „ja, hör auf“ oder „ja, das reicht“ zählt nicht mehr als Ja, wenn er fragt, ob er etwas im Web nachsehen
  soll. Und „non annullare“ und „no deshacer“, italienisch und spanisch für „nicht rückgängig machen“, machen die letzte
  Änderung nicht mehr rückgängig.
- Kontrollkästchen: Das italienische „sì“ setzt ein Häkchen, wo eine CSV-Datei importiert wird, eine Spalte zu
  Kontrollkästchen wird oder ein Button oder eine Routine es schreibt. Bisher blieb das Kästchen leer, und eine
  CSV-Spalte mit „sì“ und „no“ wurde zu einer Textspalte.
- Handys: Ein langer Name eines Bereichs schiebt Auswahllisten nicht mehr aus dem Bildschirm, etwa die unter **Alle
  Seiten**. Die Tabelle der Benutzer unter **Administration** lässt sich bis zu ihrer letzten Spalte seitlich
  verschieben, und unter **Verbundene Dienste** ist der Hinweis, wie man einen Dienst verbindet, ganz zu lesen.
- Ansichten und Listen: In einer Listenansicht werden die Namen der Spalten nicht mehr nach ein, zwei Buchstaben
  abgeschnitten. Ein langer Seitentitel verdrängt nicht mehr die Uhrzeit einer Benachrichtigung oder einer Unterhaltung
  mit dem Assistenten.
- Sprachen: Auf Deutsch heißen die Tasten neben den Menüs so wie auf der Tastatur, „Strg“ und „Umschalt“. Auf Spanisch
  steht bei Erinnerungen, Versionen und Sicherungen „09:00“ wie überall sonst, nicht mehr „9:00“. Auf Französisch
  beginnt keine Zeile der Oberfläche mehr mit einem Doppelpunkt, einem Fragezeichen oder einem schließenden
  Anführungszeichen.

## [6.4.0] - 2026-12-29

Whispmind 6.4.0 lässt den Assistenten zu Ende bringen, worum du gebeten hast, auch wenn du weg bist: Sperre das Handy
oder schließe die App, und die Antwort steht in der Unterhaltung, wenn du zurückkommst. „Erinnere mich morgen um 8
daran, den Klempner anzurufen“ setzt jetzt eine Erinnerung, auch per Stimme, und Milch, die schon auf der Einkaufsliste
steht, kommt nicht ungefragt ein zweites Mal dazu. Routinen können schweigen, wenn es nichts zu berichten gibt, sich auf
das beschränken, was bald beginnt, und die Meldungen eines Tages in einer Benachrichtigung sammeln. Administratoren
sehen, wie viel jede Person die KI nutzt und was das ungefähr kostet. Mehrere ausgewählte Zeilen einer Tabelle lassen
sich auf einmal ändern, und das lässt sich rückgängig machen. Eine Frage im Formular eines Buttons kann ihre Auswahl aus
einer Spalte nehmen. KI-Agenten können eine Seite korrigieren, ohne dass deren Farben, Diagramme und Buttons verloren
gehen. Und in der Android-App öffnen sich Links zu anderen Websites im Browser des Handys.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Beim ersten Start laufen die Migrationen 0090
bis 0093. Sie ergänzen die Einstellung für neue Seiten in voller Breite (0090), die Bereiche, auf die eine Routine oder
wiederkehrende Vorlage beschränkt bleibt, wenn sie mit einem API-Token eingerichtet wurde (0091), eine Tabelle, die
festhält, wo jede Seite im Suchindex steht (0092), und die Tokens der KI-Ausführungen (0093). Mit 88.747 Seiten und
Zeilen (891 MB) war der Server nach 5 Sekunden bereit, mit einem Prozessorkern und 512 MB Arbeitsspeicher; liegen die
Daten auf einer Speicherkarte, kann es länger dauern. Ein Server, der mittendrin ausgeschaltet wird, macht beim nächsten
Start weiter, und nichts geht verloren. Die Datenbankdatei wächst um 3 bis 8 Prozent. Nach dem Start schreibt der Server
im Hintergrund den Suchtext der Zeilen neu, deren Datenbank eine Personenspalte hat: Bei so vielen Zeilen dauert das
eine halbe Minute, und eine Suche kann in dieser Zeit bis zu zwei Sekunden brauchen. Deine Seiten, Datenbanken,
Unterhaltungen und Einstellungen bleiben, wie sie sind, und niemand muss sich neu anmelden. Lade nach dem Update alle
offenen Tabs neu: Ein älterer Tab arbeitet bis dahin wie bisher. Er zeigt das Neue nicht, und wenn du ihn verlässt,
endet seine Antwort weiterhin. Eine Antwort, die der Assistent beim Update gerade schreibt, bricht ab, wie bisher. Die
Android-App und die Desktop-App von 6.3.6 arbeiten mit dem neuen Server weiter. Einige Korrekturen stecken in den Apps
selbst, also aktualisiere auch sie: Links, die sich unter Android im Browser des Handys öffnen, und der Bereich unter
**Auf diesem Computer** unter macOS. Stammt dein Datenordner aus dem Nootion-Fork von borotj und hat Whispmind ihn schon
benutzt, dann sind Routinen, die dort mit einem API-Token gespeichert wurden, nicht mehr auf dessen Bereiche beschränkt:
Speichere sie noch einmal mit dem Token (docs/DEPLOYMENT.md).

Einiges verhält sich danach anders. Die App zu schließen oder das Handy zu sperren beendet eine Antwort des Assistenten
nicht mehr: Sie läuft weiter und kann noch ändern, worum du gebeten hast, bis du **Stoppen** drückst. Eine Erinnerung,
um die du bittest, wird sofort gesetzt, auch wo deine anderen Änderungen auf **Übernehmen** warten. Was schon auf einer
Liste steht und nicht abgehakt ist, kommt nur dann noch einmal dazu, wenn du **Noch einmal hinzufügen** drückst oder es
sagst. Was ein Button in einer Seite von anderen in deine eigenen Seiten schreibt und was der Assistent aus Texten
anderer dorthin kopiert, zählt weiter als deren Text. Änderungen, die sonst sofort gemacht werden, warten deshalb
vielleicht öfter auf dich. Auf dem Handy findest du das Teilen, den Stern für die Favoriten, den Verlauf und den
Papierkorb einer Seite in ihrem **⋯**-Menü. Der Import einer CSV-Datei braucht einen Klick mehr: Ein Fenster fragt
zuerst, ob du sie selbst geschrieben hast. Der KI-Schritt einer Routine wird übersprungen, wenn weniger KI-Anfragen des
Tages übrig sind, als er braucht. Eine Routine, die fehlschlägt, wird nach fünf Fehlern in Folge nur noch pausiert, wenn
zwischen dem ersten und dem letzten mindestens eine halbe Stunde liegt, und nach zwanzig in Folge auch dann, wenn sie
schneller kommen. Ein Export bricht ab, wenn währenddessen eine Seite darin endgültig gelöscht wird, statt eine Lücke zu
lassen. Wenn du API-Tokens, Skripte oder KI-Agenten verwendest: Eine Routine oder wiederkehrende Vorlage, die ab jetzt
mit einem Token gespeichert wird, bleibt bei ihren Läufen auf die Bereiche des Tokens beschränkt, bis jemand sie in der
App speichert; früher gespeicherte laufen weiter wie bisher. In dem Markdown, das Skripte, Agenten, Buttons und Routinen
schicken, wird ein Zitat, das mit einem Emoji beginnt, zu einem hervorgehobenen Block, und `==words==`, `<u>` und `<br>`
wirken als Formatierung; ein umgekehrter Schrägstrich davor, wie in `\==`, lässt die Zeichen stehen. Schreibt ein Agent
eine Seite neu und ginge dabei verloren, was Markdown nicht ausdrücken kann, wird das abgelehnt, es sei denn, er
bestätigt den Verlust (siehe „Geändert“).

Zu 6.3.6 zurückzukehren geht, und du brauchst diese Sicherung dafür nicht: 6.3.6 startet mit dem aktualisierten
Datenordner. Seiten, Zeilen, Suche, Formulare, Tokens und Routinen stimmen dort, und du kannst später wieder
aktualisieren. Das Neue wird dort nicht beachtet, bleibt aber gespeichert, bis jemand darüber speichert. Routinen und
wiederkehrende Vorlagen, die mit einem API-Token gespeichert wurden, sind nicht mehr auf die Bereiche des Tokens
beschränkt: In einem Versuch schrieb eine, die 6.4.0 abgewiesen hatte, in einen anderen Bereich. Routinen laufen ohne
ihre neuen Optionen: Eine Nachricht kommt auch, wenn es nichts zu berichten gibt. Zeilen kommen dazu, egal wie spät sie
beginnen, und von jeder Website, die dieselbe Meldung bringt. Einträge werden bei jedem Lauf neu bewertet, und eine
Benachrichtigung tritt an die Stelle der vorigen. Wird eine solche Routine dort gespeichert, verliert sie diese Optionen
ohne ein Wort; beim Aus- und Einschalten bleiben sie erhalten. Ein Lauf, der nichts zu berichten hatte, und eine
verpasste Uhrzeit stehen dort als „Nichts auszuführen.“ im Verlauf. Eine Frage eines Buttons, die ihre Auswahl aus einer
Spalte nimmt, zeigt die Namen, die mit dem Button gespeichert sind, und lässt nur eine Auswahl zu. Eine Frage nach
verknüpften Zeilen hat eine leere Liste, und **Beginnt mit heute** und **Anfangs alle angekreuzt** bewirken nichts. Die
App fragt nach, bevor sie über einen solchen Button speichert. **Neue Seiten in voller Breite anlegen** und
**Kontextfenster (Tokens)** bewirken ebenfalls nichts. Erinnerungen, die der Assistent gesetzt hat, kommen weiter zu
ihrer Zeit, und **Rückgängig machen** nimmt sie weiter zurück, auch wenn auf ihrer Karte nur „Änderung“ steht, mit den
eigenen Worten des Assistenten dazu. Eine Erinnerung, die auf **Übernehmen** wartet, lässt sich dort nicht übernehmen.
Lade nach der Rückkehr alle offenen Tabs neu.

Diese Version enthält außerdem die Nootion-Version 6.4.0, neu geschrieben. Die Hinweise von Nootion dazu folgen unter
einer eigenen Überschrift, so wie Nootion sie geschrieben hat. Eines ist hier anders: **Bearbeiten** gibt es für die
Zeilen einer Tabelle und für die Karten, die eine Tabelle auf dem Handy zeigt, nicht für die Karten der anderen
Ansichten; es ändert auch Texte, Zahlen und Datumswerte, fragt vorher nach und lässt sich rückgängig machen. Was
Whispmind 6.3.0 von der Nootion-Version 6.3.0 ausgelassen hat, fehlt weiterhin, außer dem Ändern ausgewählter Zeilen auf
einmal. Die Auswahl aus einer Spalte, das Titelbild neben der Seite, Routinen, die auf die Bereiche eines API-Tokens
beschränkt bleiben, und die meisten neuen Werkzeuge für KI-Agenten stammen aus dem [Nootion-Fork von
borotj](https://github.com/borotj/Nootion) und sind ebenfalls neu geschrieben. Nummern wie (#150) sind die der
Issue-Verwaltung von Nootion.

### Added

- Assistent: Eine Antwort läuft weiter, wenn du das Handy sperrst, den Chat oder die App schließt oder die Verbindung
  verlierst. Kommst du zurück, steht sie mit ihren Quellen und Änderungen in der Unterhaltung, oder der Chat sagt „Die
  Antwort ist noch in Arbeit…“, bis sie da ist. Endet sie, während du weg bist, bekommst du eine Benachrichtigung: Deine
  Antwort ist fertig, etwas wurde geändert oder wartet auf dich, nur ein Teil ist erledigt, oder der Assistent hat eine
  Frage. Sie kommt in den Browsern und installierten Web-Apps an, in denen **Benachrichtigungen auf diesem Gerät
  erhalten** eingeschaltet ist, und enthält nichts vom Text. Die Android-App zeigt sie nicht an. Ein Sprachchat endet,
  wenn du gehst, und seine Antwort wird später nicht vorgelesen. So laufen höchstens zwei Antworten einer Person
  gleichzeitig weiter und acht auf dem ganzen Server (docs/AI_ASSISTANT.md).
- Assistent: **Stoppen** beendet auch eine Antwort, die ein anderes Fenster oder Gerät von dir schreibt, eine, die bei
  unterbrochener Verbindung weiterläuft, und eine Anfrage, auf die der KI-Dienst noch gar nicht geantwortet hat. Startet
  der Server mitten in einer Antwort neu, sagt der Chat das, und auch, ob bis dahin etwas geändert war. **Erneut
  versuchen** fragt dann noch einmal, und was schon geändert ist, wird nicht zweimal geändert (docs/AI_ASSISTANT.md).
- Assistent: **Noch einmal nachsehen** steht unter der neuesten Antwort, wenn eine Website zu langsam oder nicht
  erreichbar war oder die Suche nicht funktioniert hat. Damit stellst du dieselbe Frage noch einmal, und was die erste
  Antwort geändert hat, wird nicht zweimal geändert (docs/AI_ASSISTANT.md).
- Assistent: Er setzt Erinnerungen. „Erinnere mich am Freitag um 8 daran, den Klempner anzurufen“, getippt oder
  gesprochen, legt eine Notiz in deinen Eingang und erinnert dich zu dieser Zeit, und nur dich; ein Tag ohne Uhrzeit
  bedeutet 9:00 Uhr. Die Karte nennt Tag und Uhrzeit, und die Stimme sagt sie laut, damit dir eine falsch verstandene
  Zeit auffällt. **Rückgängig machen** nimmt die Erinnerung zurück, und unter **Benachrichtigungen** änderst du sie. Sie
  wird sofort gesetzt. Nur wenn dafür etwas von außen gelesen wurde oder Worte anderer in einem Bereich, dem du nicht
  vertraust, oder wenn andere deinen Eingang lesen können, wartet sie auf dich. Der Assistent kennt auch die
  Erinnerungen, die noch kommen: „Woran wollte ich erinnert werden?“ Gäste können nicht um eine Erinnerung bitten
  (docs/AI_ASSISTANT.md).
- Routinen: **Nichts sagen, wenn es nichts zu berichten gibt**, unter **Wohin das Ergebnis geht**, für eine Routine,
  deren Ergebnis ein Text ist. „Sag mir morgens, was fällig ist“ kommt dann nur an den Tagen, an denen etwas fällig ist;
  an den anderen kommt keine Nachricht, und nichts wird geschrieben. Der Verlauf sagt nur dann, dass es nichts zu
  berichten gab, wenn alles gelesen wurde, was die Routine lesen sollte. Fehlte etwas, etwa eine gewählte Seite oder das
  Web, sagt er das, und nach drei solchen Läufen in Folge wirst du benachrichtigt. Eine Benachrichtigung bekommst du
  auch, wenn eine Quelle Text enthielt, der sich an eine KI richtet, und nach der Prüfung nichts mehr zu berichten blieb
  (docs/ROUTINES.md).
- Routinen: **Nur was bald beginnt: in höchstens** so vielen Tagen, unter **Weitere Optionen**, beschränkt die Zeilen,
  die eine Routine hinzufügt, auf die nächsten 1 bis 366 Tage. Bei 28 kommt ein Konzert in vier Wochen dazu, und eines,
  das einen Tag später ist, bleibt weg. Die Notiz des Laufs sagt, wie viele ausgelassen wurden, und nennt sie
  (docs/ROUTINES.md).
- Routinen: **Dieselbe Meldung von einer anderen Website auslassen**, unter **Weitere Optionen**, fügt nur einmal hinzu,
  was zwei Websites unter demselben Titel melden, wenn höchstens drei Tage dazwischenliegen. Später gilt dieselbe
  Schlagzeile wieder als neu und kommt dazu. Das ist für eine Routine gedacht, die Neuigkeiten aus dem Web in einer
  Datenbank mit einer Spalte für Links sammelt und weder nach jeder Art sucht noch bewertet (docs/ROUTINES.md).
- Routinen: Auf Wunsch wird jeder Eintrag nur einmal bewertet. Stelle **Einträge, die schon da sind** auf **nur die ohne
  Bewertung bewerten**, und ein Lauf verbraucht keine KI-Anfragen mehr für das, was er schon bewertet hat. Lösche eine
  Bewertung oder verschiebe einen Eintrag, der vorbei war, auf ein späteres Datum, und er wird neu bewertet
  (docs/ROUTINES.md).
- Routinen: **Meldungen eines Tages in einer Benachrichtigung sammeln**, unter **Wer benachrichtigt wird**. Solange eine
  Benachrichtigung der Routine ungelesen ist, kommt die nächste desselben Tages dazu, statt sie zu ersetzen.
  Push-Nachricht und E-Mail kommen weiterhin bei jedem Lauf (docs/ROUTINES.md).
- Administration: **Administration › KI** zeigt unter **Tokens**, wie viel jede Person die KI nutzt, heute, in 7 und in
  30 Tagen; **Chat und Routinen getrennt zeigen** teilt es auf. Tokens sind Wortteile, nach denen KI-Dienste abrechnen.
  Sie werden so gezeigt, wie der Dienst sie gezählt hat, und Anfragen, zu denen keine Zahl kam, werden als solche
  genannt; geschätzt wird nichts. Die Liste der Ausführungen zeigt sie für jede Ausführung. Trage in den Einstellungen
  des KI-Assistenten unter **Administration › Plugins** ein, was dein Dienst für eine Million gelesene und geschriebene
  Tokens verlangt, und du siehst auch, was die letzten 30 Tage ungefähr gekostet haben. Alle sehen ihren eigenen
  Verbrauch unter **Mein Konto › KI**, ohne die Kosten. Die Zahlen werden 35 Tage lang aufbewahrt
  (docs/AI_ASSISTANT.md).
- KI-Dienst: eine Einstellung **Kontextfenster (Tokens)** für ein Modell auf einem eigenen Server. Ollama liest oft nur
  wenige tausend Tokens auf einmal und lässt den Anfang einer längeren Nachricht ohne ein Wort weg, und gerade am Anfang
  stehen die Regeln. Mit einer Zahl an dieser Stelle, etwa 16.000, verwendet Ollama diese, und was Chat und Routinen
  schicken, bleibt darunter. Zu Beginn steht dort 0, und damit ändert sich nichts (docs/AI_ASSISTANT.md).
- Datenbanken: Mehrere Zeilen lassen sich auf einmal ändern. Hake sie in einer Tabelle an, oder ihre Karten auf dem
  Handy, drücke **Bearbeiten** (auf einem schmalen Handy ein Stift) und wähle eine Spalte und ihren Wert: Setze zehn
  Aufgaben auf erledigt oder trage bei allen dieselbe Person ein. Personen, verknüpfte Zeilen und die Werte einer
  Mehrfachauswahl lassen sich hinzufügen, entfernen oder ersetzen, und **Zellen leeren** leert die Spalte. Eine
  Rückfrage sagt vorher, in wie vielen Zeilen sich etwas ändert, und es werden entweder alle geändert oder keine. Danach
  gibt **Rückgängig**, in einer Leiste über der Tabelle, jeder Zeile zurück, was sie enthielt, außer den Zeilen, die
  seither jemand geändert hat. Das geht für bis zu 1.000 Zeilen auf einmal, und Routinen laufen für jede geänderte
  Zeile, innerhalb ihrer Grenzen (docs/DATABASES.md).
- Buttons: Eine Frage vom Typ **Auswahl** im Formular eines Buttons kann ihre Auswahlmöglichkeiten **Aus einer Spalte**
  einer Datenbank nehmen, damit niemand dieselbe Liste zweimal pflegen muss. Eine Spalte mit Auswahl, Mehrfachauswahl
  oder Status liefert ihre Möglichkeiten, eine Verknüpfungsspalte die Zeilen, zu denen sie führt, mit einer Suche: „In
  welcher Gruppe trainierst du?“ bietet dann die Gruppen an, die dein Schwimmverein heute hat. Über einen öffentlichen
  Link sehen Besucher die Namen der Auswahlmöglichkeiten, aber nie Zeilen (docs/BUTTONS.md).
- Buttons: Mit **Mehrere möglich** kann eine Antwort auf eine solche Frage mehr als eine Auswahl enthalten, auf Wunsch
  mit **Anfangs alle angekreuzt**. Jede davon kommt einzeln in eine Spalte mit Mehrfachauswahl oder in eine
  Verknüpfungsspalte. Für eine Frage nach einem Datum gibt es **Beginnt mit heute** (docs/BUTTONS.md).
- Buttons: Du bekommst eine Benachrichtigung, wenn jemand anderes ein öffentliches Formular übernimmt, das du
  veröffentlicht hast, denn seine Antworten laufen dann mit den Rechten dieser Person (docs/BUTTONS.md).
- Seiten: **Neue Seiten in voller Breite anlegen**, unter **Mein Konto › Darstellung**, ist für alle, die **Volle
  Breite** Seite für Seite einschalten. Die Einstellung gilt für die Seiten, Datenbanken, Zeilen, Notizen im Eingang und
  Tagesnotizen, die du anlegst. Was aus einer Vorlage kommt, behält deren Breite (docs/EDITOR.md).
- Datenbanken: Eine Zeile, die neben der Seite geöffnet ist, zeigt ihr Titelbild. Wer die Zeile bearbeiten darf, ändert
  es dort oder gibt ihr mit **Titelbild hinzufügen** ein erstes (docs/DATABASES.md).
- Import: Sag bei deinen eigenen Notizen, dass sie von dir sind. Importiertes zählt als „von außen“. Hat der Assistent
  es gelesen, warten seine Änderungen deshalb auf deinen Klick. Setze beim Import von Dateien, einer CSV-Datei oder aus
  Notion das Häkchen bei **Das habe ich selbst geschrieben**, und sie warten deswegen nicht mehr; vor dem Import einer
  CSV-Datei öffnet sich dafür jetzt ein kleines Fenster. Für das, was schon da ist, gibt es im Menü einer Seite, einer
  Zeile oder einer Tabelle **Nicht mehr als „von außen“ zählen…**, wenn du dort Vollzugriff hast. Vorher wird
  nachgefragt, denn die Kennzeichnung lässt sich nicht wieder setzen (docs/AI_ASSISTANT.md).
- Vorlagen: Wenn du eine Vorlage als Datei exportiert oder mit dem ganzen Server geteilt hast, sagt die App, wie viele
  ihrer Routinen nicht darin sind und warum (docs/EDITOR.md).
- KI-Agenten: Sie können eine Seite als JSON des Editors lesen und schreiben, ebenso den Inhalt einer neuen Zeile, für
  alles, was Markdown nicht ausdrücken kann: `read_page` liefert es mit `format: "json"`, und die Schreibwerkzeuge
  nehmen es als `content` (docs/MCP.md).
- KI-Agenten: `whoami` sagt einem Agenten, für wessen Konto er arbeitet, mit Name und ID, aber ohne die E-Mail-Adresse,
  und welche Bereiche er erreicht. `update_page` stellt auch die volle Breite, die kompakte Darstellung, die Verwendung
  als Vorlage und die Beschreibung einer Datenbank ein und sperrt eine Seite. Kein Werkzeug hebt eine Sperre wieder auf;
  ein Skript, dessen Token schreiben darf, kann das weiterhin (docs/MCP.md).
- KI-Agenten: Neue Werkzeuge kopieren eine Seite oder eine Zeile, listen den Papierkorb auf und holen etwas daraus
  zurück, legen Zeilenvorlagen an, bestimmen die Standardvorlage und ordnen Zeilen, Spalten und Ansichten. `move_page`
  setzt eine Seite an eine Stelle zwischen den anderen oder, nach einer Bestätigung, in einen anderen Bereich. Kopien
  kommen ohne die Schritte von Buttons, die aus den Bereichen des Tokens hinausführen, und die Antwort sagt das
  (docs/MCP.md).
- KI-Agenten: Ist das Plugin „Karte“ eingeschaltet, kann ein Agent eine Spalte für Orte anlegen, eine Karte auf eine
  Seite setzen und sie ändern. Er kann auch Spalten auf dem Handy nebeneinander lassen und eine leere Spalte aus einer
  Gruppe von dreien entfernen (docs/MCP.md).
- API: `GET /api/workspaces/:id/pages` nennt die Einstellungen jeder Seite (`fullWidth`, `compact`, `locked`, `font`,
  `description`), und eine neue Zeile nimmt `content` anstelle von `markdown`. Mit einem Token, das schreiben darf,
  lassen sich Seiten kopieren und der Papierkorb eines Bereichs auflisten, und eine einzige Anfrage ordnet alle Spalten
  oder alle Ansichten einer Datenbank (docs/API.md).
- Plugins: Das Argument des Handlers einer Route hat `signal`: Es wird abgebrochen, wenn die Person geht, bevor die
  Antwort zu Ende ist. `whispmind.ai.tellAnswer` meldet Personen auf ihren Geräten, dass in einer Unterhaltung, die sie
  verlassen haben, eine Antwort da ist. `whispmind.ai.complete` gibt auch die verbrauchten Tokens zurück,
  `whispmind.ai.quick` nimmt mit `askedAt` entgegen, wann eine Frage zum ersten Mal gestellt wurde, und das `ready()`
  eines Panels sagt, ob das Plugin inzwischen weiß, ob das Panel gezeigt werden soll (docs/PLUGINS.md).

### Changed

- Assistent: Was schon da ist, wird nicht von selbst ein zweites Mal hinzugefügt. Bittest du um Milch und Brot, während
  Milch auf der Liste steht und nicht abgehakt ist, kommt das Brot dazu; zur Milch sagt eine Karte „Steht schon in
  Einkaufsliste: Milch“, mit **Noch einmal hinzufügen**. „Noch eine Milch“ und „Setz sie trotzdem drauf“ fügen sie
  hinzu. Es zählt nur derselbe Titel in derselben Datenbank, und nur, solange der Eintrag nicht erledigt ist;
  Großschreibung und Akzente spielen keine Rolle. Haben die Zeilen ein Datum, zählt auch der Tag, sodass ein Kaffee
  gestern und einer heute zwei Einträge sind. Und auf „Hak die Milch ab“ kommt, wenn sie schon abgehakt ist, **Steht
  schon so da**, ohne dass du etwas drücken musst (docs/AI_ASSISTANT.md).
- Assistent: Die eingebaute Hilfe kennt das Neue dieser Version. Frag den Assistenten, wie man mehrere Zeilen auf einmal
  ändert oder warum eine Routine verpasst wurde.
- Routinen: Ein Dienst, der ein paar Minuten nicht erreichbar ist, führt nicht mehr dazu, dass eine häufig laufende
  Routine pausiert wird. Fünf Fehler in Folge pausieren sie nur, wenn zwischen dem ersten und dem letzten mindestens
  eine halbe Stunde liegt, zwanzig in jedem Fall. Der Webhook einer Routine wird nach zwei Sekunden noch einmal
  aufgerufen, wenn niemand erreicht wurde oder der Server dort überlastet war (docs/ROUTINES.md).
- Routinen: Verstreicht die Zeit einer wöchentlichen oder monatlichen Routine, während der Server länger als einen Tag
  aus ist, steht „Verpasst“ in ihrem Verlauf, und sie erscheint bis zu ihrem nächsten Lauf unter **Bitte prüfen**.
  **Erneut ausführen** holt den Lauf sofort nach. Von selbst wird eine Uhrzeit wie bisher nur innerhalb eines Tages
  nachgeholt (docs/ROUTINES.md).
- Routinen: Fehlgeschlagene Läufe bleiben 7 Tage lang im Verlauf, bis zu 20 davon zusätzlich zu den neuesten 20, und die
  Benachrichtigung über einen Fehler öffnet den Verlauf bei diesem Lauf. Bei einer Routine, die häufig läuft, war ein
  solcher Lauf bisher binnen einer Stunde verschwunden (docs/ROUTINES.md).
- Routinen: **Erneut ausführen** bei einem fehlgeschlagenen Lauf sagt, was dieser Lauf schon erledigt hatte, etwa
  hinzugefügte Zeilen, und fragt nach, bevor alle Schritte noch einmal laufen (docs/ROUTINES.md).
- Routinen: Ein KI-Schritt wird übersprungen, wenn weniger Anfragen des Tages übrig sind, als er für ein Ergebnis
  braucht. Bisher verbrauchte der Lauf die letzten und schlug dann fehl. Der Verlauf sagt, dass das KI-Budget
  aufgebraucht ist oder nicht mehr reicht (docs/ROUTINES.md).
- Routinen: Eine Liste mit mehr als 20 Websites bleibt, wie du sie getippt hast. Eine Zeile unter dem Feld sagt, dass
  sie zu lang ist, und die Routine lässt sich speichern, sobald du einige entfernt hast. Bisher fielen alle weiteren
  nach den ersten 20 ohne ein Wort weg (docs/BUTTONS.md).
- KI-Agenten: Ein Agent, der einen Satz in einer Seite korrigiert, zerstört dabei nicht mehr den Rest.
  `replace_page_content` und `replace_page_section` lassen jeden Block, wie er ist, wenn sein Markdown unverändert
  zurückkommt, mit seinen Farben, Spalten, Dateien und Erwähnungen. Würde eine Änderung einen solchen Block zerlegen,
  wird nichts geschrieben, und die Antwort nennt den Block; `confirmLoss: true` nimmt den Verlust in Kauf. Ein Diagramm
  oder ein Button, der für sich allein in der Seite steht, bleibt in jedem Fall, und `read_page` nennt, was sein
  Markdown weglässt. Skripte bekommen dasselbe von der API mit `"keep": true` (docs/API.md).
- KI-Agenten, Skripte, Buttons und Routinen: Das Markdown, das sie schicken, kann hervorgehobene Blöcke (`> 💡 text` oder
  `> [!note]`), aufklappbare Blöcke sowie farbig hervorgehobenen und unterstrichenen Text enthalten, wie bisher schon
  eine importierte Datei. So behält eine Seite das alles, wenn sie als Markdown gelesen und zurückgeschickt wird. Eine
  Hervorhebung kommt gelb zurück, weil Markdown keine Farbe kennt. Eine Notiz für den Eingang, die mit einem Zitat,
  einem aufklappbaren Block, Code oder einer Tabelle beginnt, behält diese Zeile, und ihre ersten Wörter werden zum
  Titel (docs/API.md).
- API: `expected` nimmt bei der Änderung einer Zeile die Namen von Spalten und Auswahlmöglichkeiten an, wie `values` es
  tut, und eine Spalte, die es nicht gibt oder die berechnet wird, wird mit `400` abgelehnt. Bisher war die Antwort in
  beiden Fällen immer `409` (docs/API.md).
- Android-App: Ein Link zu einer anderen Website öffnet sich im Browser des Handys und eine E-Mail-Adresse in der
  Mail-App: in einer Seite, in einer Tabelle und unter einer Antwort des Assistenten. Bisher trat die Website in der App
  an die Stelle der Seite, oder es geschah nichts. Die Anmeldung über SSO und das Verbinden eines Google-Kontos bleiben
  in der App (docs/DESKTOP.md).
- Geschwindigkeit: Ein kleiner Server kann einen großen Bereich exportieren. Mit 2.000 Seiten und 5.000 Zeilen
  scheiterte 6.3.6 selbst mit 1 GB Arbeitsspeicher; jetzt dauert der Export 11 bis 14 Sekunden und braucht etwa 210 MB,
  auch auf einem Server mit 512 MB, und der Server antwortet anderen währenddessen. Wo der Arbeitsspeicher schon vorher
  reichte, dauert ein Export jetzt bis zu doppelt so lange. Wird eine Seite darin endgültig gelöscht, bevor sie an der
  Reihe ist, oder kommt eine Datenbank oder eine Zeile in den Papierkorb, bricht der Download ab: Starte ihn dann neu
  (docs/DEPLOYMENT.md).
- Geschwindigkeit: Eine Datenbank endgültig zu löschen, wobei der Server niemandem antwortet, dauert mit 5.000 Zeilen
  weniger als eine Sekunde, bisher waren es 4, und mit 20.000 etwa eine Sekunde, bisher 19 oder mehr. Die
  Vorlagengalerie öffnet sich, ohne jede geteilte Vorlage mit ihren Dateien zu lesen.
- Für alle, die die Desktop-App selbst bauen: Sie braucht Rust 1.94 oder neuer (docs/DESKTOP.md).

### Fixed

- Assistent: „Morgen“ in einer Frage, die erst am nächsten Tag beantwortet wird, etwa weil die Karte zum Web über Nacht
  gewartet hat, ist weiterhin der Tag nach deiner Frage (docs/AI_ASSISTANT.md).
- Assistent: Hat ein Modell die ganze Länge seiner Antwort mit Nachdenken verbraucht, sagen der Chat und der Lauf einer
  Routine das und nennen die Einstellungen, die helfen. Bisher sagte der Chat „Die Antwort wurde abgeschnitten: Sie ist
  zu lang.“, obwohl gar keine Antwort da war (docs/AI_ASSISTANT.md).
- Assistent: Er kommt von selbst zurück, wenn gerade beim Öffnen der App das Netzwerk ausgefallen war. Bisher fehlte
  seine Schaltfläche bis zum Neuladen, und die App sagte, der Assistent sei nicht eingerichtet. Im Menü einer Auswahl
  wird die Anmeldeseite eines Proxys nicht mehr für den Text der KI gehalten.
- Assistent: Eine Zeile, die auf einer Karte noch auf deinen Klick wartet, wird nicht ein zweites Mal geschrieben, wenn
  du um noch etwas bittest.
- Assistent: „Oui, et ajoute-le à ma liste“ und „Sí, y luego…“ werden als Ja zur Karte über das Web verstanden. Auf
  Spanisch sprechen dich die Meldungen und Einstellungen des Assistenten mit „tú“ an.
- Assistent: Lange Antworten mit einem Modell in deinem eigenen Netzwerk wachsen nicht mehr über den Platz hinaus, den
  es hat, und der Fortschritt einer Routine zeigt nicht mehr die Gedanken des Modells, während sie läuft.
- Assistent: Kommt ein Ort auf der Karte oder ein Ergebnis im Plugin „Test management (QA)“ dazu, wird nicht mehr die
  ganze Tabelle als eine gekennzeichnet, die ein Kalender füllt. In einer so gekennzeichneten Tabelle warten die
  Änderungen des Assistenten immer, und Webhooks, die ihre Adresse aus einer Spalte nehmen, schlagen fehl. Tabellen, die
  schon gekennzeichnet sind, bleiben es (docs/BUTTONS.md).
- Web: Eine Seite, die ohne Skripte nichts zeigt, nimmt keiner Seite mit Inhalt mehr den Platz weg, und Bilder,
  Tabellendateien, Präsentationen und Aufnahmen unter den Treffern werden nicht mehr abgerufen. Ein Tag, der ohne sein
  Jahr dasteht, etwa „Sa. 14. März“, bekommt das Jahr, das die Seite dafür hinterlegt hat, und eine Liste, die neben dem
  Hauptteil einer Seite steht, wird auch gelesen (docs/AI_ASSISTANT.md).
- Suche: Sie findet die Seiten, die am besten passen und die du sehen darfst, auch wenn Hunderte andere im Papierkorb
  liegen oder in Bereichen, die du nicht lesen kannst. Bisher konnte es sein, dass sie dann nichts fand. Für die Suche
  einer veröffentlichten Website und für das, was der Assistent findet, gilt dasselbe, und ein Wort mit Tausenden
  Treffern ist um ein Mehrfaches schneller gefunden.
- Routinen: Eine Routine, die darauf wartet, dass eine Zahl 1234,5 wird, läuft jetzt, egal mit welchem Dezimalzeichen du
  die Zahl getippt hast. Mit einem Komma, wie auf Deutsch oder Französisch, lief sie nie (docs/ROUTINES.md).
- Routinen: Ein Eintrag, dessen Namen die KI unter einem anderen Wort angegeben hat, etwa „title“ für eine Spalte
  „Name“, kommt nicht mehr als „Ohne Titel“ dazu. Ein Server, dessen Uhr beim Start um Tage nachgeht, verliert den
  Verlauf seiner Routinen nicht mehr. Und wenn du eine Routine in ihrem Fenster ausschaltest, verschiebt sich nicht mehr
  alles unter dem Schalter.
- Datenbanken: Der Name einer Datenbank in einer Seite wird schon beim Tippen gespeichert, auch wenn du den Tab schließt
  oder keine Verbindung hast. Bisher wurde er erst gespeichert, wenn du das Feld verlassen hast.
- Datenbanken: Ein Kalender führt die Einträge eines Tages nach der Uhrzeit auf, unter denen, die keine Uhrzeit haben
  oder vom Vortag weitergehen. Bisher konnte 18:00 über 9:00 stehen und ein Abend, der über Mitternacht hinausgeht, über
  dem Morgen. Auf dem Handy bleiben die Pfeile neben **Heute**, und eine Uhrzeit wird nicht mehr auf zwei Zeilen
  verteilt.
- Datenbanken: Eine Galerie mit begrenzter Zeilenzahl in einer verknüpften Ansicht sagt wieder, wie viele Zeilen sie
  auslässt, und bietet an, mehr zu zeigen. Lässt sich eine Spalte oder eine Ansicht nicht löschen, sagt die App, warum;
  bisher war sie ohne ein Wort wieder da. Wird eine Zeilenvorlage wiederholt, nennt die Benachrichtigung an die
  Personen, die darin erwähnt sind, die neue Zeile und nicht die Vorlage.
- Seiten: Benennt jemand eine Seite um oder ändert ihr Symbol, sehen das alle sofort, die sie offen haben. Ein Name, den
  du ohne Verbindung vergibst, erscheint überall, wo die Seite genannt wird, nicht nur in der Seitenleiste.
- Seiten: Eine Seite, die du in deinem persönlichen Bereich zwischen andere ziehst, landet dort, wo du sie ablegst.
  Bisher konnte sie eine Stelle zu weit vorn landen oder sich gar nicht bewegen.
- Seiten: **Zuletzt besucht** führt keine Zeilen mehr auf, die nur als Tab offen sind, und setzt eine Seite nicht mehr
  an den Anfang, weil jemand anderes sie umbenannt oder gesperrt hat, während du sie offen hattest.
- Seiten: Beginnst du einen Kommentar über das Menü eines Blocks, steht der Cursor schon in seinem Feld. **Anstehende
  Termine** lässt sich auf einer kompakten Seite mit **Einklappen** wieder zuklappen (docs/EDITOR.md).
- Handys und Tablets: Die Leiste oben auf einer Seite passt jetzt auf den Bildschirm. Sie behält den Weg zurück zur
  Seite darüber, den Namen der Seite, ein Zeichen für die Verbindung und das **⋯**-Menü. Wofür sie keinen Platz hat, das
  steht in diesem Menü, ebenso, ob die Seite gesperrt ist, was du mit ihr tun darfst und wann sie zuletzt bearbeitet
  wurde. Bisher ließ sich auf dem Handy der Weg zurück nicht antippen, und Schaltflächen waren abgeschnitten oder lagen
  übereinander (docs/EDITOR.md).
- Handys und Tablets: Die Zeile, in der du schreibst oder die du antippst, bleibt über der Formatierungsleiste. Die
  Einträge, mit denen du Personen, verknüpfte Zeilen und ein Datum auswählst, sowie **Nach Seite** und **Nach Datum** in
  **Aufgaben** sind groß genug für einen Finger. Die Schaltfläche für die Einstellungen eines Blocks „Wert (KPI)“
  verdeckt nicht mehr die Meldung, die nach seiner Datenbank fragt. **Mein Konto** markiert den richtigen Abschnitt,
  nachdem du einen Schalter umgelegt hast. Beim Teilen einer Seite lässt sich lesen, wen du gerade einlädst.
- Buttons: Ein langer Name auf einem Button, der als Kachel gezeigt wird, endet mit drei ganzen Punkten. Bisher waren
  sie abgeschnitten oder lagen über einem Bindestrich.
- Mit der Tastatur: Wenn du ein Menü oder ein Panel schließt, machst du bei der Schaltfläche weiter, mit der du es
  geöffnet hast. Bisher sprang die nächste Tab-Taste an den Anfang der App.
- Japanisch oder Chinesisch tippen: Die Eingabetaste, die ein Wort abschließt, wählt keinen Eintrag mehr aus, schickt
  keinen Kommentar ab, in Safari auch keine Frage an den Assistenten, und speichert keinen halben Namen. Die
  Escape-Taste, die ein Wort verwirft, schließt nicht mehr das Menü, die Zeile oder den Assistenten um das Feld herum.
- Ohne Verbindung: Beim Abmelden wird zuerst gesendet, was noch wartet: deine Änderungen und das, was du auf Seiten
  geschrieben hast, auch auf solchen, die du inzwischen verlassen hast. Lässt sich etwas nicht senden, fragt die App
  nach, bevor es verloren geht, und nennt die Seiten. Bisher wurde es ohne ein Wort gelöscht. Gibt es gar keine
  Verbindung, bleibst du angemeldet, und alles wartet weiter (docs/DEPLOYMENT.md).
- Ohne Verbindung: Hinter einem Cloudflare-Tunnel gilt ein ausgeschalteter Server als offline, und deine Änderungen
  warten auf ihn; bisher zeigte die App „Fehler 530“. Eine Änderung, die du genau dann machst, wenn die Anmeldung bei
  einem Proxy vor dem Server abläuft, wird aufbewahrt und später gesendet. Und was du direkt nach dem erneuten Anmelden
  im selben Tab tippst, wird gespeichert (docs/DEPLOYMENT.md).
- Öffentliche Formulare: Wurde eine Auswahlmöglichkeit umbenannt oder gelöscht, während ein Besucher das Formular offen
  hatte, bietet es jetzt an, was es noch gibt, und behält alles andere, was er getippt hat. Bisher wurde die Antwort
  abgelehnt, bis er die Seite neu geladen hatte.
- Import und Export: Ein Bereich mit mehr als 32.766 Seiten lässt sich exportieren; bisher schlug das fehl. Code in
  einer Liste, auch mit leeren Zeilen darin, wird aus einer Markdown-Datei als Code gelesen.
- Desktop-App unter macOS: Der Bereich unter **Auf diesem Computer** öffnet sich. Bisher konnte in dem Fenster „Not
  found“ stehen (docs/DESKTOP.md).
- Desktop-App unter Linux: Wenn du das Mikrofon einschaltest, sagt sie, dass die App dort keines bekommt, ein Browser
  aber schon. Bisher nannte sie eine Einstellung, die es nicht gibt (docs/DESKTOP.md).
- Android-App: Das Widget mit einer Liste zeigt eine Zeile nicht mehr doppelt, wenn ihr Kästchen gleich nach dem
  Antippen verschwand.
- Ist ein Browser oder ein WebView zu alt, um alle Farben zu zeigen, sagt das eine Zeile über der Seite, und auch, was
  zu aktualisieren ist. Bisher waren manche Schaltflächen, etwa die zum Anmelden, nicht zu sehen, und nichts sagte,
  warum (docs/DESKTOP.md).
- Plugins: Der Rahmen für einen Block, dessen Plugin nicht installiert ist, fordert dich nicht mehr auf, die Seite neu
  zu laden.
- Administration: Das Aktivitätsprotokoll sagt in Worten, wenn ein öffentlicher Link oder ein Formular übernommen wurde
  oder ein Formular eine neue Version bekam.

### Security

- Eine Routine oder wiederkehrende Vorlage, die mit einem API-Token gespeichert wird, erreicht bei ihren Läufen nur die
  Bereiche des Tokens, egal wer sie auslöst. Bisher lief sie mit allen Rechten ihres Besitzers, und mit einer
  Formelspalte, die nachträglich geändert wurde, konnte sie einen Wert aus einem anderen Bereich in die Reichweite des
  Tokens bringen. Die Einstellungen der Routine nennen die Bereiche; wer sie in der App speichert, hebt die Beschränkung
  auf. Was sie aus einer Vorlage anlegt, kommt ohne Schritte von Buttons, die aus diesen Bereichen hinausführen, und
  Spalten mit Buttons kommen ohne Schritte, die Personen benachrichtigen. Für Routinen, die vor dem Update gespeichert
  wurden, und für Buttons gilt die Beschränkung nicht: Sieh die durch, die deine Tokens geschrieben haben (docs/API.md).
- Der Text eines KI-Schritts kann die Adresse eines Links, den du in einer Routine um ihn herum geschrieben hast, nicht
  mehr ersetzen. Der Text wird noch einmal so gelesen, wie die Seite ihn lesen wird, und führt nur zu deinen Adressen
  und zu denen, die der Lauf gefunden hat (docs/AI_ASSISTANT.md).
- Worte anderer bleiben für den Assistenten die Worte anderer, wenn ein Button in einer geteilten Seite sie in deine
  eigenen Seiten schreibt oder wenn der Assistent sie nach **Übernehmen** oder **In die Seite einfügen** dorthin
  kopiert. Bisher zählten sie als deine eigenen und konnten dann zu einer Änderung führen, die sofort gemacht wird
  (docs/AI_ASSISTANT.md).
- Ist **Fragen zu allem, was man lesen darf** ausgeschaltet, erfährt der KI-Dienst Namen, Spalten und
  Auswahlmöglichkeiten nur von den Datenbanken der offenen Seite, es sei denn, deine Frage nennt eine andere
  (docs/AI_ASSISTANT.md).
- Eine Frage nach Dateien, etwa „Was hat sich in README.md/CHANGELOG.md geändert?“, lässt den Assistenten nicht mehr im
  Web suchen, ohne dass die Karte dich vorher fragt. Bisher wurde das für eine Webadresse gehalten
  (docs/AI_ASSISTANT.md).
- Ein öffentliches Formular, dessen Link entfernt wurde, wird nicht wieder geöffnet, wenn jemand, der dessen
  Einstellungen noch offen hat, das Passwort oder das Enddatum ändert (docs/BUTTONS.md).
- Die Suche findet Zeilen nicht mehr über den Namen von jemandem, dessen Konto gelöscht wurde. Das Update nimmt solche
  Namen auch aus den Suchtexten heraus, die schon da sind.

### Hinweise von Nootion zu 6.4.0 (2026-12-27), im Wortlaut

#### Added

- Datenbanken: Die Aktion **Bearbeiten** der Auswahlleiste ändert auch Relations- und Personenspalten in allen
  ausgewählten Zeilen: verknüpfte Zeilen oder Personen zu denen jeder Zeile hinzufügen, welche entfernen, sie ersetzen
  oder leeren; eine beidseitige Relation folgt auf der anderen Seite (#150).
- Mein Konto › Darstellung › **Neue Seiten in voller Breite anlegen**: Seiten, Datenbanken, Datenbankzeilen,
  Posteingangsnotizen und Tagesnotizen, die Sie anlegen, starten in voller Breite, statt Volle Breite Seite für Seite
  einzuschalten (#146). Jede Seite lässt sich weiterhin über ihr Menü umstellen.
- Per MCP verbundene Assistenten: Das Werkzeug `whoami` sagt, in wessen Namen die Verbindung handelt (ID, Name, Rolle)
  und was sie erreicht, um sich in eine Personenspalte einzutragen oder eine Suche nach Autor zu filtern (#147).
  `update_page` ändert auch die volle Breite, die Schrift und die Beschreibung einer Datenbank, und die
  Schreibwerkzeuge nehmen das JSON des Editors (`content`) für das, was Markdown nicht ausdrücken kann; `read_page`
  liefert es mit `format: "json"`.
- API: Die Seitenliste eines Bereichs nennt zu jeder Seite `fullWidth`, `locked`, `font` und `description`, und eine
  neue Datenbankzeile nimmt neben `markdown` auch `content` (das JSON des Editors).

#### Fixed

- Desktop-App unter macOS: Der Bereich auf diesem Computer öffnet sich beim Start, statt
  `{"error":"not_found","message":"Not found"}` anzuzeigen (#151).
- Markdown, das über die API und die MCP-Werkzeuge geschickt wird, behält Hervorhebungsblöcke (`> [!note]` oder ein
  Zitat, das mit einem Emoji beginnt), `<details>`-Aufklappblöcke, `==Markierungen==` und `<u>Unterstreichungen</u>`,
  wie es der Import von Dateien schon tat: Eine als Markdown exportierte und zurückgeschickte Seite behält ihr
  Layout (#145).
- MCP: `read_page` zeigt die Werte jeder Datenbankzeile; in einer Datenbank mit mehr als 1000 Zeilen sahen die Zeilen
  nach den ersten tausend wie gewöhnliche Seiten aus (#148).

## [6.3.6] - 2026-12-29

Whispmind 6.3.6 gibt dem Assistenten einen einzigen Chat. Du wählst nicht mehr zwischen **Schnell**, **Direkte Antwort**
und **In Schritten arbeiten**: Du fragst, und der Assistent entscheidet, was die Frage braucht. Er antwortet sofort,
sieht in deinen Seiten und Datenbanken nach, sieht in der Hilfe nach, sieht etwas im Web nach oder nimmt die Änderung
vor, um die du gebeten hast, und er zeigt dabei, was er gerade tut. Das Web braucht dein Ja: Vor der ersten Suche fragt
eine Karte, und **Immer** beendet das Fragen. Der Sprachchat sagt, dass er etwas nachsieht, fragt laut nach diesem Ja
und hört in der Sprache zu, die du sprichst. Einer Routine, die im Web sucht, kannst du Seiten nennen, die sie bei jedem
Lauf liest.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Migrationen gibt es keine: Deine Seiten,
Datenbanken, Unterhaltungen und Einstellungen bleiben, wie sie sind, und niemand muss sich neu anmelden. Einiges verhält
sich danach anders. Die drei Arten zu antworten gibt es nicht mehr, ebenso wenig den Schalter über dem Feld, die Tiefe,
die Karte vor einem Lauf und die Schaltflächen, die das Arbeiten in Schritten anboten. Eine Art ersetzt sie: Sie sieht
selbst nach, was eine Antwort braucht, mehreres zugleich und auch mehrmals. Was bisher in Schritten erarbeitet wurde,
wird jetzt innerhalb der Antwort nachgesehen. Frühere Unterhaltungen bleiben lesbar, und eine Antwort, die in Schritten
erarbeitet wurde, behält ihre Karte. Für Administratoren: Der Chat richtet sich jetzt nach den Schaltern unter
**Administration › KI**, die bisher nur von Ausführungen sprachen. Wo **KI-Ausführungen erlauben** und der Schalter für
das Web eingeschaltet sind und ein Suchdienst eingerichtet ist, durchsucht der Chat selbst das Web und liest Seiten, für
Mitglieder und nie für Gäste; wo beide für das Arbeiten in Schritten eingeschaltet waren, gilt das ab dem Update. Jede
Person wird zuerst gefragt, auf einer Karte mit **Ja**, **Immer** und **Nein**: Ja gilt für die Unterhaltung, Immer für
alle, bis sie es in den Einstellungen des Chats zurücknimmt. Wo einer der Schalter aus ist, nutzt der Chat kein Web und
sagt das, wenn er darum gebeten wird. Eine Websuche des Chats zählt als eine Anfrage des Tages, ebenso jedes weitere
Mal, das das Modell für eine Antwort gefragt wird: Eine Antwort, die etwas nachsieht, zählte einmal und zählt jetzt
zwei- oder dreimal, bei einer schwierigen Frage auch öfter, sodass ein niedriger Wert bei **Anfragen pro Person und
Tag** früher erreicht ist. Eine Antwort macht höchstens 4 Websuchen, eine Person höchstens 60 in einer Stunde. Getippte
Fragen werden mit dem Aufwand von **Denkaufwand: Chat** beantwortet oder mit dem, der für die Unterhaltung gewählt
wurde; die schnelle Art nutzte Niedrig, solange keiner gewählt war. Steht diese Einstellung auf Hoch oder Maximal,
beginnt eine Antwort später als bisher eine schnelle, vor allem auf eine schwierige Frage, und kostet mehr. Wähle in
einer Unterhaltung **Schnell** oder senke die Einstellung, um die Antworten von vorher zu bekommen. Lade nach dem Update
alle offenen Tabs neu: Ein älterer Tab behält bis dahin seine drei Arten, und seine schnellen Antworten sehen in deinen
Seiten nach, aber nicht im Web. Die Android-App und die Desktop-App von 6.3.5 arbeiten mit dem neuen Server weiter. Für
Plugins: Die Bausteine des Browsers für die drei Arten bleiben unverändert exportiert, das Argument des Handlers einer
Route hat `session`, und ein Plugin, das selbst mit `whispmind.ai.quick` antwortet, muss dessen Runden folgen (siehe
„Geändert“). Einer Routine, die im Web sucht, lassen sich bis zu fünf Webseiten nennen, die sie bei jedem Lauf liest;
keine liest mehr als bisher, bis jemand welche nennt.

Zu 6.3.5 zurückzukehren geht, und du brauchst diese Sicherung dafür nicht: Es lief keine Migration, und 6.3.5 startet
mit dem Datenordner, wie er ist. Es zeigt die Antworten, die 6.3.6 geschrieben hat, mit ihrem Text, ohne die Zeile, die
sagt, was nachgesehen wurde. Eine Antwort, die auf ihrer Karte noch auf ein Ja wartet, erscheint dort als leere Antwort:
Stelle die Frage noch einmal. Was jemand für das Web gewählt hat, Immer oder das Ja einer Unterhaltung, wird dort nicht
beachtet, ebenso wenig die Sprache, die für die Stimme gewählt wurde. Die Webseiten, die einer Routine genannt wurden,
liest 6.3.5 nicht, und sie gehen verloren, wenn die Routine dort gespeichert wird.

### Added

- Assistent: Der Chat sieht selbst nach. Hat er für eine Antwort nicht genug bekommen, fordert das Modell an, was es
  braucht, bis zu vier Dinge zugleich, und macht mit dem Gefundenen weiter: Abschnitte und Zeilen anhand von Wörtern,
  eine Seite oder Zeile ganz, die Tabelle einer Datenbank, die Zeilen bestimmter Tage, einen Abschnitt der Hilfe. „Was
  haben wir zur Heizung beschlossen, und steht der Installateur auf der Aufgabenliste?“ liest die Seite und die Tabelle
  in einem Zug. Für eine Antwort wird das Modell bei **Schnell** bis zu 3-mal gefragt, bei **Standard** 5-mal und bei
  **Gründlich** und **Maximal** 8-mal (docs/AI_ASSISTANT.md).
- Assistent: Der Chat sieht im Web nach, wo Administratoren es erlauben und ein Suchdienst eingerichtet ist. „Wann
  öffnet das Schwimmbad am Sonntag?“ sucht, liest die besten Seiten und antwortet mit ihren Nummern; die Seiten stehen
  mit ihrer Website unter der Antwort und öffnen sich nach einer Rückfrage. Auch eine Adresse in deiner Frage wird
  gelesen: „Fasse https://example.org/oeffnungszeiten zusammen“. Das Modell schreibt nie selbst eine Adresse: Gelesen
  wird nur, was eine Suche dieser Antwort gefunden hat oder was du getippt hast (docs/AI_ASSISTANT.md).
- Assistent: Vor der ersten Suche fragt eine Karte **Im Web nachsehen?**, mit den Wörtern, nach denen gesucht würde, und
  dem Suchdienst, an den sie gehen, und mit **Ja**, **Immer** und **Nein**. Ja gilt für die Unterhaltung, Immer für
  alle. Auch ein getipptes oder gesprochenes „Ja“ oder „Nein“ beantwortet die Karte, und was du über das Ja hinaus
  sagst, geht mit: „Ja, und setz es dann auf meine Einkaufsliste“. Es kommt keine Karte, wenn deine Frage selbst das Web
  nennt („such im Web nach …“, „google …“) oder die Adresse enthält, die gelesen werden soll. Unter **Einstellungen** im
  Chat nimmt **Im Web nachsehen** ein Immer zurück und **Zurücknehmen** das Ja einer Unterhaltung, auch für die Antwort,
  die gerade geschrieben wird. Ein Ja gilt für den Suchdienst, für den es gegeben wurde, und eine Karte lässt sich 12
  Stunden lang beantworten (docs/AI_ASSISTANT.md).
- Assistent: Eine Frage, die sagt, dass das Web nicht genutzt werden soll, wird ohne es beantwortet, was auch immer du
  vorher erlaubt hast: „Such nicht im Web: Was steht in meinen Notizen über das Schwimmbad?“ (docs/AI_ASSISTANT.md).
- Assistent: Eine Antwort zeigt, was sie gerade tut: eine Zeile für jedes Nachsehen, solange es läuft, etwa „Sucht im
  Web: «Öffnungszeiten Schwimmbad»“, eine Uhr ab der ersten Sekunde und den Text, während er geschrieben wird. Ist die
  Antwort da, falten sich die Zeilen zu einer zusammen, etwa „Im Web nachgesehen: example.org · 8 s“; aufgeklappt zeigt
  sie die gelesenen Seiten und sagt, warum eine nicht gelesen wurde (docs/AI_ASSISTANT.md).
- Sprachchat: Er hört in der Sprache zu, die du sprichst, und das muss nicht die Sprache der Oberfläche sein: die auf
  dem Gerät gewählte, sonst die des Geräts. Wo Gerät und Oberfläche verschiedene Sprachen haben, fragt das Fenster
  einmal **Welche Sprache sprichst du?** und hört zu, sobald du gewählt hast; es zeigt die Sprache und lässt sie dich
  ändern. Die Stimme, die vorliest, und die eigenen Sätze der Stimme richten sich danach (docs/AI_ASSISTANT.md).
- Sprachchat: Er sagt „Ich sehe im Web nach.“, wenn er das tut, und „Einen Moment noch.“, wenn es dauert. Vor der ersten
  Suche fragt er laut, mit den Wörtern, wenn sie kurz sind: „Soll ich im Web nach «Öffnungszeiten Schwimmbad» suchen?
  Sag Ja oder Nein. Ja gilt für diese Unterhaltung.“, und hört deine Antwort. Der Bildschirm bleibt nur an, solange der
  Sprachchat aktiv ist, wo der Browser das kann: Ist das Mikrofon aus, geht er aus wie sonst (docs/AI_ASSISTANT.md).
- Routinen: Einer Routine, die im Web sucht, lassen sich bis zu fünf Webseiten nennen, die sie bei jedem Lauf liest, was
  auch immer die Suche findet, unter **Weitere Optionen**: **Diese Seiten immer lesen**. Kopien und Vorlagen kommen ohne
  sie. Das Feld der Websites bleibt, was es war: Eine dort getippte Adresse begrenzt die Suche auf ihre Website und wird
  deshalb nicht gelesen (docs/ROUTINES.md).
- Plugins: Das Argument des Handlers einer Route hat `session`, wahr, wenn die Person selbst die Anfrage aus der App
  geschickt hat. `whispmind.ai.lookLimits` gibt die Grenzen dessen, was eine Antwort nachsieht.
  `whispmind.ai.namesTheWeb`, `refusesTheWeb` und `plainConsent` lesen, was jemand über das Web sagt. Im Browser liest
  `ui.ai.consentWords(message)` ein kurzes Ja oder Nein, `ui.ai.plainConsent(message)` sagt, ob es nicht mehr war als
  das, und `ChangeCards` nimmt `asking` (docs/PLUGINS.md).

### Changed

- Assistent: Der Chat hat eine Art zu antworten statt drei. Der Schalter **Schnell**, **Direkte Antwort**, **In
  Schritten arbeiten** über dem Feld ist weg, ebenso die Tiefe eines Laufs, die Karte, die vor einem Lauf fragte, und
  die Schaltflächen, die das Arbeiten in Schritten anboten. Die Tabs **Diese Seite** und **Alles** bleiben: Sie sagen,
  wohin eine Unterhaltung gehört und was der Assistent zu Beginn bekommt. Frühere Unterhaltungen bleiben lesbar, und
  eine Antwort, die in Schritten erarbeitet wurde, behält ihre Karte, ihre Schritte und ihre vorgeschlagenen Änderungen
  (docs/AI_ASSISTANT.md).
- Assistent: Eine getippte Frage wird mit dem Denkaufwand des Chats beantwortet, der Einstellung **Denkaufwand: Chat**
  des Plugins oder dem in der Unterhaltung gewählten; eine schnelle Antwort nutzte Niedrig, solange keiner gewählt war.
  Eine gesprochene Frage bleibt bei Schnell, solange keiner gewählt ist. Ein höherer Aufwand lässt den Assistenten auch
  öfter und länger nachsehen: Alles Nachsehen einer Antwort hat 20 Sekunden, bei **Gründlich** und **Maximal** 45
  (docs/AI_ASSISTANT.md).
- Assistent: Jedes Mal, das das Modell gefragt wird, zählt als eine Anfrage des Tages, auch das zweite und dritte Mal
  für eine Antwort, und ebenso jede Websuche des Chats. Eine Anfrage, die der Dienst nicht angenommen hat, wird
  zurückgegeben. Das Modell kann höchstens 4 Dinge zugleich nachsehen lassen, eine Antwort macht höchstens 4 Websuchen
  und liest höchstens 8 Webseiten, und eine Person löst höchstens 60 Websuchen in einer Stunde aus
  (docs/AI_ASSISTANT.md).
- Assistent: Die Änderungen einer Antwort werden vorgenommen, sobald das Modell sie schreibt, noch bevor nachgesehen
  wird, was es daneben anfordert. „Setz Milch auf die Einkaufsliste und sag mir, was heute ansteht“ trägt zuerst die
  Milch ein, sofort, wo du Änderungen sofort übernehmen lässt, und antwortet dann. Eine Änderung, die auf etwas im Web
  Gelesenem beruht, wartet immer auf **Übernehmen**, ebenso eine, um die du nach einer solchen Antwort bittest, etwa mit
  „schreib das auf“: Der Assistent bekommt diese Antwort wieder mit und weiß so, was „das“ ist (docs/AI_ASSISTANT.md).
- Assistent: Eine Antwort ist so lang, wie die Frage es braucht: eine Tatsache kurz, mehr, wenn du mehr verlangst, eine
  Zusammenfassung, einen Plan oder einen Entwurf. Nach einer Tatsache nennt sie die Nummer ihrer Quelle, etwa [1], auch
  für die Seite, die offen ist.
- Assistent: Eine Antwort, die gestoppt wird oder deren Verbindung abbricht, behält, was sie davor geändert hat. Der
  Chat zeigt die Änderungen mit **Rückgängig machen** und sagt „Gestoppt. Was davor geändert wurde, bleibt und lässt
  sich rückgängig machen.“ (docs/AI_ASSISTANT.md).
- Assistent: **Erneut versuchen** nimmt keine Änderung zweimal vor. Hat eine Antwort Milch auf die Einkaufsliste gesetzt
  und fiel dann der KI-Dienst aus, macht der neue Versuch mit dieser Antwort weiter: Die Milch steht nur einmal auf der
  Liste, und der Rest der Antwort wird neu erarbeitet (docs/AI_ASSISTANT.md).
- Administration: **Administration › KI** sagt, was ihre Schalter für den Chat öffnen. **Ausführungen dürfen das Web
  durchsuchen und lesen** heißt jetzt **Chat und Routinen dürfen das Web durchsuchen und lesen**, **Gäste dürfen
  Ausführungen starten** heißt **Der Chat darf auch für Gäste etwas ändern**, und die Hilfe unter **KI-Ausführungen
  erlauben** und **Ausführungen pro Person und Tag** sagt, was sie für den Chat bedeuten, der keine Ausführung mehr
  startet (docs/AI_ASSISTANT.md).
- Sprachchat: Die große Schaltfläche stoppt jede Antwort, auch eine, die gerade etwas nachsieht. „Erledigt.“ wird
  gesagt, sobald etwas geändert ist, und nicht erst am Ende der Antwort. Dort sagt die Stimme, wie du es zurücknimmst:
  „Sag ‚rückgängig‘, um es zurückzunehmen.“ Per Stimme um das Arbeiten in Schritten zu bitten, entfällt mit den
  Schritten (docs/AI_ASSISTANT.md).
- Web: Der Server liest vier Webseiten gleichzeitig, bisher waren es zwei. Der Chat nimmt höchstens drei davon, damit
  eine Routine immer an die Reihe kommt (docs/AI_ASSISTANT.md).
- Plugins: `whispmind.ai.quick` arbeitet in Runden. Sein `look()` gibt es nicht mehr: Nach jeder Antwort des Modells
  erledigt `next()`, was sie verlangt, und sagt, ob das Modell noch einmal aufgerufen wird. Die Frage nimmt `v`,
  `turns`, `lookMs`, `web`, `answerOf` und `said`, und `help` sagt mit `on`, ob in der Hilfe nachgesehen werden kann.
  Die Bausteine des Browsers für die drei Arten (`RunMode`, `StepsButton`, `RunOffer`, `looksComplex`, `needsConsent`,
  `consentMemory`) bleiben unverändert exportiert, auch wenn der Chat des Assistenten sie nicht mehr nutzt
  (docs/PLUGINS.md).

### Fixed

- Assistent: Sollte eine schnelle Antwort etwas im Web nachsehen, konnte sie nur sagen, dass das Schritte bräuchte. Der
  Chat sieht es jetzt nach. Wo er das nicht kann, sagt er in einem Satz, warum: Es ist kein Suchdienst eingerichtet, die
  Administratoren haben es nicht erlaubt, oder Gäste dürfen es nicht.
- Assistent: Eine Nummer in Klammern, die keine Quelle hat, etwa [2] unter einer Antwort mit einer Quelle, wird
  entfernt, bevor die Antwort aufbewahrt wird. Ebenso Links zu Adressen, die die Antwort nicht gelesen hat, Bilder und
  die Kurznamen, die das Modell für Zeilen und Seiten verwendet. Code bleibt, wie er geschrieben ist, ebenso die
  Adressen in deiner Frage und Zahlen, die keine Verweise sind, etwa `row[0]`. Dasselbe gilt für eine Antwort, die
  gestoppt wurde, und für das, was **In die Seite einfügen** schreibt (docs/AI_ASSISTANT.md).
- Sprachchat: Eine Änderung wird in der Sprache genannt, die du sprichst. Bei englischer Oberfläche und deutscher
  Sprache sagte die Stimme „Added to Shopping: Milk.“ und dann „Erledigt.“; jetzt sagt sie beides auf Deutsch.
- Sprachchat: Eine Antwort, die fehlschlägt, schneidet den Satz nicht mehr ab, der gerade gesagt wird. Er wird zu Ende
  gesagt, dann ruht das Mikrofon.
- Sprachchat: Eine gesprochene Frage leert das Textfeld nicht mehr. Was dort steht, bleibt, etwa eine Frage, die zuvor
  abgelehnt wurde.
- Assistent: Auf Spanisch sprechen dich die eigenen Texte des Chats durchgehend mit „tú“ an, wie der Rest der App.
  Dreizehn davon sagten „usted“.
- Sicherheit: Eine Adresse des lokalen Netzwerks wird auch in ihrer übersetzten IPv6-Form abgelehnt, etwa
  `http://[::ffff:0:10.0.0.8]/`, überall, wo der Server eine Adresse öffnet, die jemand getippt hat.

## [6.3.5] - 2026-12-28

Whispmind 6.3.5 verbessert die KI-Routinen und den Assistenten. Eine Routine, die nach Einträgen sucht, lässt aus, was
du in den Papierkorb gelegt hast, was noch auf dein OK wartet und was schon vorbei ist, und sie unterscheidet denselben
Namen in zwei Städten oder in zwei Jahren. Ein Datum oder eine feste Uhrzeit wird nach einem kurzen Ausfall noch einmal
versucht, und eine Routine, deren Spalte gelöscht wurde, wird pausiert und sagt, warum. Die schnellen Antworten des
Assistenten lesen die Tabelle einer Datenbank, nach der du fragst, können die Zeilen anderer Tage anfordern und sagen,
wenn eine Änderung weggelassen wurde. Das Arbeiten in Schritten bekommt mehr von dem, was es braucht, und die Schritte
eines Laufs sagen, wenn eine Webseite nur teilweise gelesen wurde und warum eine nicht gelesen wurde.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Migrationen gibt es keine: Deine Seiten,
Datenbanken und Einstellungen bleiben, wie sie sind, und niemand muss sich neu anmelden. Einiges verhält sich danach
anders. Eine Routine fügt einen Eintrag nicht wieder hinzu, den du in den Papierkorb gelegt hast, und schlägt nicht
erneut vor, was noch auf dein OK wartet. Hast du einen Eintrag vor seinem Tag gelöscht, lässt die Routine dasselbe auch
an anderen Tagen aus, bis drei Monate nach seinem letzten Tag; lösche ihn endgültig, und die Routine vergisst ihn. Sagt
eine Routine, nach welchem Datum ein Eintrag vorbei ist, fügt sie nicht mehr hinzu, was nach diesem Datum schon vorbei
ist. Darf die Webadresse in einer Zeile nicht geöffnet werden, etwa in einem Probelauf oder wenn ein Formular sie
geschrieben hat, fügt eine Routine, die daraus Zeilen hinzufügen sollte, keine hinzu, sofern sie keine andere Webseite
gelesen hat, und ihr Lauf wird übersprungen. Ein Ergebnis, das geprüft werden muss, wartet auf dein OK, wenn die nötigen
Korrekturen nicht vorgenommen werden konnten. Eine Routine wird pausiert und ihr Besitzer benachrichtigt, wenn eine
Spalte, die sie auslöst, gelöscht wurde oder einen Typ bekommen hat, der sie nicht auslösen kann. Ein Datum oder eine
feste Uhrzeit wird nach 5 Minuten noch einmal versucht, dann nach weiteren 15 und nach weiteren 45, wenn die Abfrage der
Vorhersage fehlschlägt oder beim Start kein KI-Dienst eingerichtet ist. Der KI-Lauf einer Routine versucht einen Schritt
viermal neu, wenn der KI-Dienst überlastet oder nicht erreichbar ist: Er kann also rund 19 Minuten warten, bevor er
übersprungen wird, bisher war es eine halbe Minute. Schnelle Antworten schicken einem Dienst im Internet, der mit seiner
Adresse eingerichtet ist, etwa DeepSeek, OpenRouter oder Groq, so viel Text wie den anderen Diensten: bis zu etwa
viermal so viel wie bisher, was pro Frage etwas mehr kosten kann. Ein eigenes Modell bekommt ebenso viel, außer es ist
als Ollama eingerichtet oder seine Adresse ist eine des Servers selbst oder deines lokalen Netzes (siehe „Geändert“).
Eine Frage, die den Namen einer Datenbank als eigene Wörter enthält, schickt auch die Tabelle dieser Datenbank mit. Auch
das Arbeiten in Schritten schickt mehr Text: Bei **Gründlich** geht das Gelesene mit den Notizen mit, und eine
Anschlussfrage bekommt mehr von der Antwort davor. Eine Frage zu allem wartet höchstens 15 Sekunden auf die Suche nach
Bedeutung, 45 bei Ollama oder einer eigenen Adresse, und wird dann anhand der Wörter beantwortet. **Hilfreiche Spalten
hinzufügen** legt jetzt auch eine Spalte **Was es ist** an. Lade nach dem Update alle offenen Tabs neu: Ein älterer Tab
zeigt keinen der neuen Hinweise im Chat und in den Schritten eines Laufs und nennt eine Routine, die wegen einer Spalte
pausiert wurde, „Nach Fehlern pausiert“. Die Android-App und die Desktop-App von 6.3.4 arbeiten mit dem neuen Server
weiter.

Zu 6.3.4 zurückzukehren geht, und du brauchst diese Sicherung dafür nicht: 6.3.4 startet mit dem Datenordner, wie er
ist. Routinen finden dann Einträge im Papierkorb wieder, schlagen erneut vor, was auf dein OK wartet, und überspringen
ein Datum oder eine feste Uhrzeit sofort, wenn die Vorhersage oder der KI-Dienst gerade fehlt. Eine Routine, die wegen
einer Spalte pausiert wurde, bleibt dort aus: Die Liste zeigt sie als ausgeschaltet, ohne den Grund, und das
Aktivitätsprotokoll führt ihre Pause als „Routine nach wiederholten Fehlern pausiert“. Ein Lauf, der wegen der
Webadresse in seiner Zeile übersprungen wurde, steht als „Nichts auszuführen.“ im Verlauf. Ein Ergebnis, das auf dein OK
wartet, lässt sich auch dort übernehmen: Seine Notiz nennt dann, was wegen des Papierkorbs, wegen seines Datums oder
wegen eines früheren Ergebnisses ausgelassen wurde, als schon in der Datenbank vorhanden. Die Spalte **Was es ist**
bleibt, als Textspalte wie jede andere.

### Added

- Routinen, die nach Einträgen suchen: **Hilfreiche Spalten hinzufügen** legt auch eine Textspalte **Was es ist** an,
  für ein paar schlichte Worte zu jedem Eintrag, die die Bewertung liest. Sie entfällt, wenn die Datenbank schon eine
  Textspalte hat, die weder die Begründung noch der Ort ist (docs/ROUTINES.md).
- Routinen: Eine Routine wird pausiert, wenn eine Spalte, die sie auslöst, gelöscht wurde oder einen Typ bekommen hat,
  der sie nicht auslösen kann: das Datum, auf das sie wartet, die Spalte, die einen Wert bekommen soll, oder eine der
  Spalten, deren Änderungen sie folgt. Ihr Besitzer wird einmal benachrichtigt, und die Liste, der Editor und das
  Aktivitätsprotokoll sagen, warum. Wähle unter **Wann** eine Spalte und schalte sie wieder ein (docs/ROUTINES.md).
- Routinen: Du bekommst eine Benachrichtigung, wenn einer deiner Läufe beim nächsten Start des Servers unfertig
  vorgefunden wird, etwa nach einem Absturz oder wenn ein Schritt länger gedauert hat, als ein Stopp wartet, damit du
  prüfst, was er getan hat. Einmal benachrichtigt wirst du auch, wenn drei Läufe in Folge übersprungen wurden, weil 20
  Ergebnisse auf dein OK warten oder weil keine Webseite gelesen werden konnte (docs/ROUTINES.md).
- Assistent: Eine schnelle Frage, die den ganzen Namen einer Datenbank als eigene Wörter enthält, etwa „Was steht auf
  der Einkaufsliste?“ oder „Wie viele Aufgaben sind offen?“, wird aus der Tabelle dieser Datenbank beantwortet, mit
  Anzahlen über alle ihre Zeilen. So werden höchstens zwei Datenbanken gelesen (docs/AI_ASSISTANT.md).
- Assistent: Eine schnelle Antwort kann auch die Zeilen anderer Tage anfordern, nicht nur die der Tage um heute,
  höchstens 92 Tage: „Was habe ich im Mai vor?“ wird aus den Zeilen vom Mai beantwortet (docs/AI_ASSISTANT.md).
- Assistent: Die Karte einer Änderung nennt das Datum ihrer Zeile, damit sich zwei Zeilen mit demselben Namen
  unterscheiden lassen (docs/AI_ASSISTANT.md).
- Web: Die Schritte eines Laufs sagen **nur teilweise gelesen** neben einer Webseite, die länger ist als die 8.000
  Zeichen, die von einer gelesen werden, und dem Modell wird gesagt, dass es nur den Anfang hat (docs/AI_ASSISTANT.md).
- Web: Neben einer Seite, die nicht gelesen wurde, sagen die Schritte, warum: Die Website hat abgelehnt, die Seite wurde
  nicht gefunden, es hat zu lange gedauert, es ist keine Webseite, sie liegt außerhalb der erlaubten Websites, oder sie
  hat keinen Text. Eine Suche, die funktioniert und keine Seite gefunden hat, sagt **Nichts gefunden.**, und eine
  Routine, die Zeilen aus dem Web hinzufügen sollte, sagt dann, dass die Suche nichts gefunden hat, und nicht, dass sie
  nicht funktioniert hat (docs/AI_ASSISTANT.md).

### Changed

- Routinen, die nach Einträgen suchen: Ein Eintrag, den du in den Papierkorb gelegt hast, wird nicht mehr wieder
  hinzugefügt, und die Notiz des Laufs sagt, dass er im Papierkorb liegt. Hast du ihn vor seinem Tag gelöscht, wird
  dasselbe auch an anderen Tagen ausgelassen, bis drei Monate nach seinem letzten Tag. Lösche ihn endgültig, und die
  Routine vergisst ihn. Weil das, was im Papierkorb liegt oder auf dein OK wartet, sonst den Platz von etwas Neuem
  einnähme, wird die KI um ebenso viele Einträge mehr gebeten, höchstens 10 (docs/ROUTINES.md).
- Routinen, die nach Einträgen suchen: Steht unter **Nach jeder Art suchen in** eine Spalte mit Städten, ist derselbe
  Name in zwei Städten am selben Tag ein Eintrag für jede Stadt. Das gilt, wenn die Spalte wie ein Ort heißt, etwa
  „Stadt“, und keine Spalte vom Typ Text oder Auswahl den Ort nennt. Eine solche Stadt unterscheidet Einträge nur: Zwei
  Namen, die für dieselbe Stadt gefunden wurden, werden verglichen, als gäbe es keinen Ort (docs/ROUTINES.md).
- Routinen, die nach Einträgen suchen: Der KI, die die Zeilen schreibt, werden bis zu 200 Auswahlmöglichkeiten einer
  Spalte genannt statt der ersten 40, soweit ihre Namen Platz lassen.
- Routinen und Assistent: Ein Wert, den die KI für eine Zelle angibt, wird gelesen, wie Menschen ihn schreiben: ein Tag
  wie 15.01.2027 oder 15. Januar 2027, zwei Tage als Zeitraum, eine Zahl wie 2,5, 1 200 oder 1.200,50 sowie ja, nein,
  oui, non, sí und sì. Ein Tag ohne sein Jahr wird weiterhin nicht übernommen. Ebenso wenig eine einzelne Gruppe von
  drei Ziffern nach einem Komma, etwa 3,141 oder 1,000: Das kann ein Tausender sein oder drei Nachkommastellen.
- Routinen: Ein Datum oder eine feste Uhrzeit wird nicht mehr sofort übersprungen, wenn die Abfrage der Vorhersage
  fehlschlägt oder beim Start kein KI-Dienst eingerichtet ist, etwa während der Assistent aus ist oder neu startet. Der
  Lauf wird nach 5 Minuten noch einmal versucht, dann nach weiteren 15 und nach weiteren 45, solange das für ihn nicht
  zu spät ist. Währenddessen sagt der Verlauf, dass der Lauf wartet, bis er an der Reihe ist, was etwa eine Stunde
  dauern kann. Kommt vor einem dieser Versuche eine spätere Uhrzeit desselben Zeitplans, läuft nur die spätere. Wird die
  Routine ausgeschaltet, übernommen oder darin geändert, wann sie läuft oder was sie tut, während der Lauf wartet, wird
  dieser Lauf übersprungen. Eine Änderung in einer Datenbank und ein Lauf von Hand werden wie bisher sofort übersprungen
  (docs/ROUTINES.md).
- Routinen: Der KI-Lauf einer Routine versucht einen Schritt viermal neu, wenn der KI-Dienst überlastet oder nicht
  erreichbar ist: nach 5 und 30 Sekunden, 3 Minuten und 15 Minuten oder nach der Zeit, die der Dienst verlangt, bis zu
  15 Minuten. Bisher waren es zwei Versuche innerhalb einer halben Minute. Ein Datum oder eine feste Uhrzeit bekommt
  danach keinen weiteren Versuch. Der Hinweis nach drei übersprungenen Läufen sagt, dass der Dienst nicht geantwortet
  hat oder überlastet war (docs/AI_ASSISTANT.md).
- Routinen: Darf die Webadresse in einer Zeile nicht geöffnet werden, etwa in einem Probelauf oder wenn ein Formular sie
  geschrieben hat, sagt die Notiz des Laufs, dass sie nicht gelesen wurde. Eine Routine, die aus dieser Adresse Zeilen
  hinzufügen sollte und keine andere Webseite gelesen hat, fügt dann keine hinzu: Ihr Lauf wird übersprungen, und der
  Verlauf sagt, warum. Bisher lief ein solcher Lauf weiter und konnte Zeilen allein aus den Werten der Zeile hinzufügen
  (docs/BUTTONS.md).
- Assistent: Eine Zeile, die eine schnelle Antwort auf einen anderen Tag verschiebt, behält ihre Uhrzeit, und eine mit
  Ende ihre Dauer, auch wenn du eine neue Uhrzeit nennst, sofern du nichts anderes sagst (docs/AI_ASSISTANT.md).
- Assistent: Die Zeilen, die eine schnelle Antwort liest, tragen ihren Wochentag, und gestern wird genannt, sodass
  Fragen zu einem Wochenende oder zu „letztem Freitag“ kein Rechnen brauchen. Schlägt der Assistent etwas nach, liest er
  die Datenbanken, deren Namen am besten zu seinen Wörtern passen, nicht die zwei zuletzt geänderten.
- Assistent: „Sag mir …“, „Zeig mir …“ und, auf Englisch, Deutsch und Französisch, eine Frage ohne Fragezeichen, etwa
  „Habe ich am Freitag etwas vor“, gelten als Fragen. Höfliche Bitten wie „Können Sie …“, „Tu peux …“, „Me puedes …“ und
  „Mi puoi …“ gelten als Bitten, wie bisher schon „Kannst du …“.
- Arbeiten in Schritten: Darf ein Lauf Änderungen vorschlagen, wird das Modell gebeten, in seiner Antwort alles einzeln
  zu nennen, was hinzuzufügen oder zu ändern ist, mit den Werten, denn die Vorschläge werden allein aus dieser Antwort
  geschrieben. Passt die Antwort nicht ganz in eine Anfrage, etwa bei einem kleinen Modell und einer langen Antwort,
  werden sie aus ihrem Anfang geschrieben, und eine Zeile unter der Antwort sagt das. Ein Vorschlag kann auch die Zeilen
  ändern, die der Lauf in einer Datenbank gelesen hat, höchstens 60, verteilt auf die gelesenen Datenbanken, mit ihren
  Datumsangaben und Kontrollkästchen im Blick; bisher fügte er neue Zeilen daneben hinzu oder schlug nichts vor. Eine
  Zeile, die ein Vorschlag auf einen anderen Tag verschiebt, behält ihre Uhrzeit, und eine mit Ende ihre Dauer
  (docs/AI_ASSISTANT.md).
- Arbeiten in Schritten: Bei **Gründlich** wird die Antwort aus dem Gelesenen und aus den Notizen geschrieben, wann
  immer beides in eine Anfrage an das Modell passt (docs/AI_ASSISTANT.md).
- Arbeiten in Schritten: Eine Anschlussfrage bekommt die Antwort davor ausführlich mit, bis zu 6.000 Zeichen, und eine
  gekürzte Nachricht sagt das. Auch die Schritte, die die Antwort prüfen und korrigieren, bekommen die Unterhaltung,
  soweit Platz ist, sodass „Fass das zusammen“ nicht mehr so beurteilt wird, als stütze es sich auf nichts
  (docs/AI_ASSISTANT.md).
- Web: Eine Suche behält eine Seite einmal, wie auch immer ihre Adresse geschrieben ist, mit oder ohne `www.`,
  Schrägstrich am Ende oder `utm_source`, und fragt nach zehn Ergebnissen, damit fünf übrig bleiben. Adressen, die auf
  `.pdf`, `.jpg`, `.png`, `.zip`, `.ics` oder `.docx` enden, werden nicht mehr abgerufen, da nur Webseiten und reiner
  Text gelesen werden (docs/AI_ASSISTANT.md).
- Web: Für eine Routine wird das Modell gebeten, seine Suchen als Stichwörter zu formulieren statt als Satz, einen Ort
  beizubehalten, den die Anweisungen nennen, und „diese Woche“ als den Monat und das Jahr zu schreiben, in die sie fällt
  (docs/AI_ASSISTANT.md).
- Web: Eine Website, die in der eigenen Liste einer Routine mit `www.` eingetragen ist, steht auch für dieselbe Website
  ohne `www.` (docs/BUTTONS.md).
- Web: Kann eine Seite nicht gelesen werden, gehen die wenigen Zeilen, die der Suchdienst von ihr gegeben hat, als
  Auszug eines Suchergebnisses an das Modell, nicht als Webseite. Eine Routine schreibt aus einem solchen Auszug keine
  Zeilen mehr und verlinkt sie auch nicht mit dieser Seite (docs/AI_ASSISTANT.md).
- KI-Dienst: Schnelle Antworten schicken die volle Seite und Unterhaltung an einen Dienst im Internet, der mit seiner
  Adresse eingerichtet ist, etwa DeepSeek, OpenRouter oder Groq. Nur Ollama und Adressen des Servers selbst oder deines
  lokalen Netzes bekommen die kürzere Nachricht, weil ein Modell dort lange braucht, um eine lange zu lesen:
  `localhost`, eine private Adresse wie `192.168.1.20` und ein Name ohne Punkt oder mit der Endung `.local`, `.lan`,
  `.internal`, `.home.arpa` oder `.fritz.box`. Jede andere Adresse bekommt die volle Nachricht, auch wenn das Modell
  dort dein eigenes ist (docs/AI_ASSISTANT.md).
- KI-Dienst: Der Chat und das Auswahlmenü fragen einen Dienst, der gerade überlastet ist, von selbst noch einmal: nach
  der Wartezeit, die er nennt, wenn sie höchstens 3 Sekunden beträgt, oder nach anderthalb Sekunden. Die Anfrage zählt
  einmal, und eine längere Wartezeit wird sofort gemeldet (docs/AI_ASSISTANT.md).
- KI-Dienst: Eine Frage zu allem wartet höchstens 15 Sekunden auf die Suche nach Bedeutung, 45 bei Ollama oder einer
  eigenen Adresse, und wird dann anhand der Wörter beantwortet, ebenso die Fragen der nächsten Minute. Schlägt das
  Indexieren fehl, wartet es jedes Mal länger, bis zu 15 Minuten; bisher versuchte es das alle 15 Sekunden neu
  (docs/AI_ASSISTANT.md).

### Fixed

- Routinen, die nach Einträgen suchen: Eine Routine, die vorher fragt, schlägt nicht mehr in jedem neuen Ergebnis
  dieselben Zeilen vor, solange ein früheres auf dein OK wartet: Nur was neu ist, wartet daneben, und dasselbe gilt für
  eine neue Bewertung. Die Notiz des Laufs sagt, wie viele Vorschläge ausgelassen wurden, weil sie warten, und nennt
  keinen davon. Wird ein wartendes Ergebnis übernommen und eine seiner Zeilen ist inzwischen an einem anderen Tag
  hinzugekommen, nennt die Notiz diesen Tag (docs/ROUTINES.md).
- Routinen, die nach Einträgen suchen: Eine Routine, die unter **Vorbei nach dem Datum in** sagt, nach welchem Datum ein
  Eintrag vorbei ist, fügt keine Einträge mehr hinzu, deren Datum in dieser Spalte schon vergangen ist. Die Notiz des
  Laufs nennt sie (docs/ROUTINES.md).
- Routinen, die nach Einträgen suchen: Eine Seite, die einen Namen an mehreren Orten aufführt, etwa die Weihnachtsmärkte
  einer Region, ergibt einen Eintrag für jeden Ort, nicht nur für den ersten. Ein Markt, der wochenlang dauert, hält
  nicht mehr jeden anderen draußen, dessen Name ein Wort länger ist. Grenzen bleiben. Nennt eine Spalte vom Typ Text
  oder Auswahl den Ort, zählt ein Name aus drei oder mehr Wörtern an zwei Orten am selben Tag weiterhin als einer. Und
  von einem Namen an zwei Orten wird der zweite ausgelassen, wenn ihn erst ein späterer Lauf findet (docs/ROUTINES.md).
- Routinen, die nach Einträgen suchen: Einträge ohne Datum, die sich nur durch das Jahr im Titel unterscheiden, etwa
  „Steuerratgeber 2026“ und „Steuerratgeber 2027“, werden als zwei hinzugefügt. Dasselbe, einmal als „Tag der offenen
  Tür“ und einmal als „Tage der offenen Tür“ gefunden, wird einmal hinzugefügt.
- Routinen, die nach Einträgen suchen: Eine Routine, deren Einträge alle in der Vergangenheit liegen, etwa eine Sammlung
  von Artikeln, konnte bei jedem Lauf dieselben Artikel finden und kam so zu nichts Neuem: Der KI wurde keiner davon
  genannt. Jetzt werden ihr auch die vergangenen Einträge genannt, die von den Seiten stammen, die sie erneut liest, und
  sie wird um andere gebeten (docs/ROUTINES.md).
- Routinen, die nach Einträgen suchen: Bei mehreren Arten gehen die Zeilen einer Art, nach der für sich allein gesucht
  wird, nicht mehr verloren, wenn die KI sie auf ihre eigene Weise nummeriert oder ihre Nummer leer lässt. Ein Eintrag,
  der für zwei Arten gefunden wurde, kommt zur zweiten, wenn die erste ihre Zeilen schon hat.
- Routinen, die nach Einträgen suchen: Wird eine Antwort mit Zeilen abgeschnitten, bleiben die vollständigen Zeilen
  erhalten, und das Ergebnis sagt, dass es abgeschnitten wurde. Bisher fragte der Lauf noch einmal oder schlug fehl
  (docs/AI_ASSISTANT.md).
- Routinen: Der KI einer Routine wird der Tag der Routine als heutiges Datum genannt, mit seinem Wochentag; bisher war
  es der des Servers. „Morgen“ und „Samstag“ zählen jetzt vom selben Tag an wie `{{today}}` (docs/BUTTONS.md).
- Routinen: Ein Ergebnis, das geprüft werden muss, wartet auf dein OK, wenn die Prüfung Korrekturen verlangt hat, die
  nicht vorgenommen werden konnten. Bisher wurde der unkorrigierte Text geschrieben und verschickt (docs/ROUTINES.md).
- Routinen: Solange eine Datenbank im Papierkorb liegt, laufen ihre Routinen nicht, und nichts zählt als Fehler; bisher
  schlugen sie fehl und wurden pausiert. Auch ein Lauf, dessen Zeile in den Papierkorb gelegt wurde, bevor er an der
  Reihe war, tut nichts (docs/ROUTINES.md).
- Routinen: Ein Datum oder eine feste Uhrzeit, bei denen zu viele Läufe auf die KI warteten, geht nicht mehr verloren:
  Der Lauf kommt mit der nächsten Prüfung. Eine feste Uhrzeit läuft nicht mehr ein zweites Mal, nachdem die Routine am
  selben Tag zwanzig andere Läufe hatte, und nach einem Stillstand von mehr als einem Tag laufen die, die noch warteten,
  nicht mehr verspätet (docs/ROUTINES.md).
- Routinen: Eine Routine zu festen Zeiten in einer Zeitzone, die der Server nicht kennt, hält nicht mehr die Prüfung
  aller Routinen nach ihr auf und macht auch die Liste ihres Besitzers nicht mehr unbrauchbar. Sie lässt sich erst
  einschalten, wenn ihre Zeitzone bekannt ist.
- Assistent: Ist hinter dem Chat eine Datenbank offen, liest eine schnelle Antwort ihre Zeilen und zählt sie. Bisher
  hielt sie die offene Seite für leer.
- Assistent: Eine schnelle Antwort hält einen Teil nicht mehr für das Ganze. Sind mehr Zeilen in der Nähe, als sie
  bekommen hat, wird ihr gesagt, wie viele, aus welcher Datenbank und von welchen Tagen (docs/AI_ASSISTANT.md).
- Assistent: Eine kurze Anschlussfrage wie „die spätere“ oder „mach 15 Uhr daraus“ findet die Zeilen, um die es davor
  ging, auch die, die der Assistent gerade hinzugefügt oder geändert hat.
- Assistent: In einer schnellen Antwort richten sich „heute“ und was überfällig ist in den Anzahlen einer Datenbank nach
  dem Tag in der Zeitzone deines Geräts, auch wenn der Server in einer anderen steht (docs/AI_ASSISTANT.md).
- Assistent: Hat das Modell mehr Änderungen verlangt, als brauchbar waren, sagt eine Zeile unter den Karten, wie viele
  weggelassen wurden; bisher sprach der Text von allen. Der Sprachchat liest diese Zeile vor. Nimmt der Assistent die
  letzte Änderung zurück und die neue wird nicht gemacht („Nein, nimm Hafermilch“), sagt die Antwort das
  (docs/AI_ASSISTANT.md).
- Assistent: Ein Rückgängigmachen, das das Modell nach seinen Änderungen geschrieben hat, wird nicht mehr als Fehler
  angezeigt. Änderungen, die es nach seinem Text ohne die verlangte Markierung geschrieben hat, erscheinen nicht mehr
  als rohes JSON im Chat: Die Antwort sagt, dass nichts geändert wurde.
- Assistent: Der Hinweis, in Schritten zu arbeiten, hält ein Datum wie „am 3. Mai“ oder eine Abkürzung wie „z. B.“ nicht
  mehr für ein Satzende.
- Arbeiten in Schritten: Vorschläge mit einer langen Seite oder vielen Zeilen werden nicht mehr bei 16.000 Zeichen
  abgeschnitten und gehen nicht mehr verloren: Der Schritt, der sie schreibt, hat jetzt Platz für 30.000.
- Arbeiten in Schritten: Schreibt das Modell nichts als Antwort, wird es noch einmal gefragt, bevor der Lauf aufgibt,
  wenn eine Anfrage dafür übrig ist (docs/AI_ASSISTANT.md).
- Arbeiten in Schritten und Routinen: Eine richtige Tatsache wird nicht mehr aus einer Antwort gestrichen, weil der
  Schritt, der sie prüft, weniger von einer Quelle bekommen hat, als der Antwort zugrunde lag. Das Ergebnis sagt „Es
  wurden nur Teile gelesen“, wann immer eine Quelle aus Platzgründen gekürzt wurde, auch eine Zeile mit mehr als 30.000
  Zeichen; eine Routine, die viele Webseiten liest, zeigt diesen Hinweis also öfter (docs/AI_ASSISTANT.md).
- Web: Seiten, die ein Website-Baukasten in ein einziges Formular packt, und Listen in einem Filterformular kamen leer
  zurück und galten als nicht lesbar. Jetzt werden sie gelesen, ebenso die Titel eines Akkordeons, die als Buttons
  geschrieben sind.
- Web: Eine Seite, die keine Kodierung nennt und nicht UTF-8 ist, wurde mit kaputten Umlauten und Akzenten gelesen.
  Jetzt wird sie so gelesen, wie Browser eine solche Seite lesen.
- KI-Dienst: Eine Anfrage mit mehr Text, als das Modell auf einmal lesen kann, sagt das im Chat und im Auswahlmenü, und
  was hilft: weniger Text auswählen oder eine neue Unterhaltung beginnen. Bisher stand dort „HTTP 400“ oder dass kein
  Guthaben mehr da sei (docs/AI_ASSISTANT.md).
- KI-Dienst: Gedanken, die ein Server in die Antwort selbst schreibt, zwischen `<think>` und `</think>` vor der Antwort,
  erscheinen nicht mehr im Chat oder im Auswahlmenü. Sie kommen weder in die Seite, noch werden sie mit der Unterhaltung
  aufbewahrt (docs/AI_ASSISTANT.md).
- KI-Dienst: Wird die zweite Anfrage einer schnellen Antwort abgelehnt, endet die Antwort mit dem Grund, und nichts wird
  geändert. Bisher endete sie wie bei einer abgebrochenen Verbindung (docs/AI_ASSISTANT.md).

### Security

- Ein Dienst für die Suche nach Bedeutung kann in seiner Fehlermeldung den Schlüssel wiederholen, der ihm geschickt
  wurde. Diese Meldung wird Administratoren im Chat gezeigt und ins Protokoll des Servers geschrieben; deshalb wird der
  Schlüssel jetzt vorher durch Punkte ersetzt. Das Protokoll vermerkt eine fehlschlagende Suche nach Bedeutung, wenn
  sich ihr Grund ändert, nicht mehr bei jeder Frage (docs/AI_ASSISTANT.md).

## [6.3.4] - 2026-12-28

Whispmind 6.3.4 macht Seiten auf dem Handy handlicher: Buttons können nebeneinander oder als Kacheln stehen, und Spalten
mit Zahlen können nebeneinander bleiben. Die Karte schickt eine Adresse nur noch dann an den Suchdienst, wenn du es
willst, und ein älterer Tab oder eine ältere App überschreibt keinen Button mehr, den eine neuere Version eingerichtet
hat. Außerdem schließt die Version Lücken bei Buttons, bei API-Tokens und bei dem, was Browser von einer Suche aufheben
(siehe „Sicherheit“). Mehrere dieser Ideen stammen aus dem [Nootion-Fork von borotj](https://github.com/borotj/Nootion)
und sind hier neu geschrieben.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Migrationen gibt es keine: Deine Seiten,
Datenbanken und Einstellungen bleiben, wie sie sind, und niemand muss sich neu anmelden. Lade nach dem Update alle
offenen Tabs neu und aktualisiere die Desktop-App: Erst Apps ab dieser Version überschreiben keine neueren Buttons mehr.
Die Android-App und die Desktop-App von 6.3.3 arbeiten mit dem neuen Server weiter. Fehlen danach Orte auf einer Karte
oder bleibt eine Routine mit „Kein Benutzer namens …“ stehen, hilft der Abschnitt „Geändert“.

Zu 6.3.3 zurückzukehren geht, und du brauchst diese Sicherung dafür nicht: 6.3.3 startet mit dem Datenordner, wie er
ist. Buttons stehen dann wieder untereinander, auf dem Handy auch die Spalten. Ein Button, den jemand dort speichert,
oder Spalten, in die jemand dort schreibt, verlieren die neue Einstellung.

### Added

- Buttons auf einer Seite können nebeneinander stehen oder als Kacheln, drei pro Zeile, auch auf dem Handy: Wähle die
  **Position** in den Einstellungen des Buttons. Öffentliche Seiten zeigen sie genauso (docs/BUTTONS.md).
- Spalten können auf dem Handy nebeneinander bleiben, für Zahlen, Buttons oder Fortschrittsbalken: Öffne am Computer das
  Menü eines Blocks in den Spalten und schalte **Spalten auf dem Handy nebeneinander lassen** ein. Zwei oder drei stehen
  nebeneinander, vier oder mehr zu zweit (docs/EDITOR.md).
- Karte: Ein zweiter Druck auf **In meiner Nähe** beendet es. Die Markierung verschwindet, die Karte bleibt, wo sie ist,
  und die Liste richtet sich wieder nach der Karte (docs/MAP.md).
- Karte: Den Block, die Spalte **Ort** und die Einstellungen gibt es auch auf Deutsch, Spanisch und Italienisch. Spalten
  mit Namen in diesen Sprachen werden erkannt, etwa Koordinaten, Standort, Latitud oder Posizione.
- Für Autoren von Plugins: `ui.focusOnOpen` und `ui.keepEditorUnfocused`, für Felder und Blöcke auf Touchscreens
  (docs/PLUGINS.md).

### Changed

- Karte: Was du in die Suche tippst, geht erst dann an den Adressdienst, wenn du Enter oder **Nach der Adresse suchen**
  drückst, nicht mehr schon beim Tippen. Orte deiner Liste erscheinen weiterhin sofort, und Koordinaten und Kartenlinks
  liest der Browser selbst.
- Karte: Eine Textspalte gilt nur noch als Koordinaten, wenn ihr Name es sagt, etwa „Koordinaten“, „GPS“ oder „Mein
  Standort“, aber nicht mehr „Job position“ oder „Meeting place“. Fehlen nach dem Update Orte, benenne die Spalte um
  oder nimm eine vom Typ **Ort**.
- Buttons und Routinen: Ein Name oder eine E-Mail-Adresse, die ein Schritt in eine Personenspalte schreibt, findet nur
  Personen, die du kennst, wenn du den Button drückst oder die Routine dir gehört: die aus deinen Bereichen und Gruppen
  und von den Seiten, die ihr teilt. Wer in der Zeile steht, wird immer gefunden. Mitglieder können weiterhin die genaue
  E-Mail-Adresse von allen angeben, die ein Konto haben, Gäste nicht, und Administratoren finden alle. Bleibt eine
  Routine jetzt mit „Kein Benutzer namens …“ stehen, schreib die genaue E-Mail-Adresse in ihren Schritt
  (docs/BUTTONS.md).
- Das öffentliche Formular eines Buttons zeigt keine Fragen nach Personen mehr. Besucher konnten sie nie beantworten,
  und eine Pflichtfrage hielt sie vom Absenden ab.

### Fixed

- Ein offener Tab oder eine Desktop-App von vor einem Update überschreibt keinen Button mehr, den eine neuere Version
  eingerichtet hat. Der Button behält seinen Namen und sagt, dass du neu laden oder die App aktualisieren sollst. Seine
  Einstellungen öffnen sich erst nach einer Rückfrage, und auch das Speichern fragt nach, wenn solche Einstellungen
  inzwischen dazugekommen sind. Das gilt für Apps ab dieser Version (docs/BUTTONS.md).
- Ein Block, den du auf einen Button ziehst, kommt davor oder dahinter. Bisher blieb er, wo er war.
- Ein langer Name eines Buttons schiebt den Weg zu seinen Einstellungen nicht mehr aus dem Bildschirm des Handys.
- Karte: Wer eine Stecknadel verschiebt, überschreibt damit keine Textspalte wie „Standort“ oder „Location“ mehr, wenn
  die Koordinaten in Breiten- und Längengrad stehen. Geändert werden die beiden Zahlen, und auch neue Orte kommen
  dorthin.
- Karte: Adressen wie „Flat 3, 10 Downing Street“ lassen sich suchen. Sie wurden für Koordinaten gehalten. Und Links,
  wie openstreetmap.org und Google Maps sie zeigen, werden gelesen.
- Karte: Lässt sich die Adresse eines neuen Ortes nicht ermitteln, sagt seine Karte warum, und du kannst es noch einmal
  versuchen. Suchen gerade zu viele, steht das sofort da, und eine einzelne Person hält nicht mehr alle anderen auf.
- Karte: Die Adresse eines neuen Ortes landet nicht mehr in einer Spalte für E-Mail-Adressen. Auf dem Handy bleiben die
  Knöpfe der Karte nach dem Antippen nicht mehr eingefärbt.
- Die Dateien eines Plugins sind gleich nach einem Update aktuell. Der Browser konnte einige davon einen Tag lang
  behalten.
- Desktop-App unter Linux: Links, die einen neuen Tab öffnen, gehen in deinem Browser auf. Bei manchen tat ein Klick
  nichts. Die App startet auch, wenn ein anderes Programm ihren Namen auf dem Desktop belegt, und antwortet die offene
  App nicht, endet ein zweiter Start nach fünf Sekunden.
- Administration › Plugins: Screenreader lesen beim Schalter den Namen des Plugins vor. Er war in jeder Sprache auf
  Französisch.

### Security

- Schreibt das öffentliche Formular eines Buttons eine Antwort in eine Personenspalte, konnte jeder mit dem Link
  herausfinden, ob jemand ein Konto hat. Jetzt bekommen Besucher in jedem Fall dieselbe Antwort: Wird niemand gefunden,
  bleibt die Zelle leer und die Zeile wird hinzugefügt. Auch eine sehr lange Liste von Namen in einer Antwort bremst den
  Server nicht mehr: Eine Zelle fasst bis zu 100 Personen.
- Mit einem API-Token, das auf einige Bereiche beschränkt ist, ließ sich ein Button schreiben, der Datenbanken und
  Seiten außerhalb davon erreichte, sobald eine Person ihn drückte. In wenigen Fällen konnte das auch eine Routine.
  Beides wird jetzt abgelehnt, bei Buttons mit `button_out_of_scope`. Buttons, die eine Person eingerichtet hat, lassen
  sich mit denselben Schritten zurückschreiben, und ein Import mit einem Token lässt Schritte weg, die nach außen
  führen, und sagt es in seinem Bericht. Buttons von vor dem Update bleiben, wie sie sind: Hast du solche Tokens
  vergeben, sieh die Buttons durch, die damit geschrieben wurden. Was nicht geprüft wird, steht in docs/API.md.
- Der Browser behält keine Kopien mehr von dem, was Suchen gefunden haben: Seiten, Adressen auf der Karte, Dateien in
  Nextcloud, per E-Mail-Adresse gesuchte Personen, synchronisierte Blöcke, Orte für das Wetter, das Aktivitätsprotokoll
  und Suchen auf öffentlichen Seiten. Das ist wichtig, wo mehrere Personen einen Computer benutzen. Kopien für die
  Nutzung ohne Verbindung verschwinden mit dem Update; was der Browser in seinem eigenen Zwischenspeicher hat,
  verschwindet mit der Zeit oder wenn du ihn leerst.
- Desktop-App unter Linux: Eine einzige fehlerhafte Nachricht eines anderen Programms auf demselben Computer konnte die
  App vom Desktop abschneiden (RUSTSEC-2026-0724). Ein weiterer Start blieb dann hängen und holte ihr Fenster nicht mehr
  nach vorne. Lesen ließ sich damit nichts. Die anderen Apps und der Server sind nicht betroffen.

## [6.3.3] - 2026-12-26

Mit Whispmind 6.3.3 kann ein Administrator zwei Sprachdienste wählen: einen, der versteht, was du sagst, und einen, der
die Antworten vorliest. Beide lassen sich in den Einstellungen ausprobieren, und dort steht, wie viele Sekunden sie
brauchen. Außerdem behebt die Version kleine Fehler in der App, etwa den grauen Schatten der geschlossenen Seitenleiste
und überlappende Monatsnamen in der Zeitleiste.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Migrationen gibt es keine: Deine Seiten,
Datenbanken und Einstellungen bleiben, wie sie sind, und niemand muss sich neu anmelden. Lade nach dem Update alle
offenen Tabs neu. Die Android-App und die Desktop-App von 6.3.2 arbeiten mit dem neuen Server weiter.

Um zu 6.3.2 zurückzukehren, brauchst du diese Sicherung nicht: 6.3.2 startet mit dem Datenordner, wie er ist. Den
zweiten Sprachdienst kennt es nicht; bis zum nächsten Update liest der erste die Antworten vor, wenn für ihn ein Modell
dafür eingetragen ist, sonst das Gerät.

### Added

- Antworten kann jetzt ein anderer Sprachdienst vorlesen als der, der versteht, was du sagst, jeder mit eigener Adresse,
  eigenem Schlüssel und eigenem Modell. Nur zum Vorlesen eingerichtet, arbeitet er mit der Spracherkennung des Browsers
  oder des Geräts zusammen. Ohne zweite Adresse bleibt alles, wie es ist. Der Hinweis im Chat und der Sprachchat nennen
  beide Dienste (docs/AI_ASSISTANT.md).
- Administratoren können die Sprachdienste in den Einstellungen des Assistenten ausprobieren: Ein Knopf lässt einen Satz
  vorlesen und zeigt, was davon verstanden wurde, mit den Sekunden, die jeder Schritt gedauert hat. Die letzten Versuche
  bleiben auf der Seite stehen, um zwei Dienste oder Modelle zu vergleichen. Die Modelle, die ein Dienst anbietet,
  lassen sich aus einer Liste auswählen, und jeder andere Name lässt sich weiter eintippen (docs/AI_ASSISTANT.md).

### Fixed

- Die geschlossene Seitenleiste wirft keinen grauen Schatten mehr auf den linken Rand der Seite.
- Die Formatierungsleiste verschwindet, sobald du einen Kommentar beginnst. Bisher blieb sie über dem Text stehen, bis
  du irgendwohin geklickt hast.
- Die Kommentare schneiden „Bearbeitet um …“ oben auf der Seite nicht mehr ab: Solange sie offen sind, ist die Angabe
  ausgeblendet.
- In Sprachen mit 12-Stunden-Uhr steht vor der Stunde keine Null mehr: 8:58 AM, nicht 08:58 AM.
- „Anstehende Termine“ zeigt die Termine eines Tages auch bei einer 12-Stunden-Uhr in der richtigen Reihenfolge. 1 PM
  stand vor 9 AM.
- Zeitleiste: Die Namen zweier Monate überlappen sich nicht mehr, wenn sie wenige Tage vor einem neuen Monat beginnt.
- Beim Einschalten einer Routine verschiebt sich nicht mehr alles, was unter dem Schalter steht.
- Die Suche im Blockmenü schreibt „Umwandeln in: Große Überschrift“, ohne Leerzeichen vor dem Doppelpunkt. Auch der Link
  in synchronisierten Kalenderterminen hat keines mehr.
- Die Verknüpfungen der Android-App zum Assistenten sagen sofort, wenn er auf dem Server nicht eingerichtet ist, nicht
  erst nach zehn Sekunden.
- Auf dem Handy braucht die Leiste über ausgewählten Karten jetzt in jeder Sprache nur eine Zeile.

## [6.3.2] - 2026-12-26

Whispmind 6.3.2 bringt deinen Tag auf den Startbildschirm eines Android-Handys. Widgets zeigen deine Termine, deine
Aufgaben und eine Liste, die du aussuchst, etwa eine Einkaufsliste, und du hakst gleich dort ab. Die
Auswahlmöglichkeiten einer Spalte lassen sich jetzt in ihrem Menü anlegen, auch bevor es einen Eintrag gibt, und auf dem
Handy kannst du mehrere Zeilen einer Tabelle auf einmal auswählen. Was jemand anderes in einen Block schreibt, während
du ihn ziehst, geht nicht mehr verloren. Und in einem fremden Netzwerk, etwa in einem Café, fragt die Android-App einen
Server ohne HTTPS nicht mehr von sich aus ab; bisher schickte sie dabei deine Anmeldung mit.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Migrationen gibt es diesmal keine: Deine
Seiten und Datenbanken bleiben, wie sie sind, und niemand muss sich neu anmelden. Lade nach dem Update alle offenen Tabs
neu und aktualisiere auch die Desktop-App. Die Widgets brauchen beides, den Server und die Android-App in dieser
Version. Installiere die neue .apk über die alte: Deine Server und Einstellungen bleiben. Öffne die App danach einmal.
Beginnt die Adresse deines Servers mit `http://`, fragt die App ihn erst ab dann wieder nach Benachrichtigungen; bis
dahin zeigt sie nur die Erinnerungen, die sie schon hat. Falls ein eigenes Programm Zeilen über die API ändert:
`expected` wurde dort bisher übergangen und ist ab dieser Version eine Bedingung. Enthält eine Zelle etwas anderes, wird
nichts geschrieben, und die Antwort ist `409 cells_changed`.

Um zu 6.3.1 zurückzukehren, brauchst du diese Sicherung nicht: 6.3.1 startet mit dem Datenordner, wie er ist, und was du
inzwischen geschrieben hast, bleibt. Lade dann alle offenen Tabs neu. Die Android-App kann bleiben: Ihre
Benachrichtigungen kommen weiter, und ihre Widgets sagen, dass der Server ein Update braucht. Die Fehler, die diese
Version auf dem Server und in den Seiten behebt, sind dann wieder da, und `expected` wird wieder übergangen.

Diese Version enthält außerdem, was von der Nootion-Version 6.3.1 hier nützlich ist, neu geschrieben. Whispmind 6.3.1
enthielt sie trotz derselben Nummer nicht: Darin waren nur eigene Änderungen von Whispmind. Die Hinweise von Nootion zu
seiner 6.3.1 folgen unter einer eigenen Überschrift, so wie Nootion sie geschrieben hat. Drei Dinge, die sie
beschreiben, sind hier anders: Eine Seite mit Blöcken, die die App nicht kennt, lässt sich um diese herum weiter
bearbeiten, wie schon seit Whispmind 6.3.0; bleibt nach dem Ziehen eine einzige Spalte übrig, bleiben ihre Blöcke darin,
über die ganze Breite; und die Leiste über den ausgewählten Karten auf dem Handy hat kein **Bearbeiten**. Nummern wie
(#143) sind die der Issue-Verwaltung von Nootion.

### Added

- Die Android-App hat Widgets für den Startbildschirm: **Heute** mit Terminen, Aufgaben und Erinnerungen, **Aufgaben**,
  wo du sie abhakst, und **Schnellzugriff** für eine Notiz, die Suche und den Assistenten. Halte den Finger auf den
  Startbildschirm, wähle *Widgets* und suche Whispmind. Hältst du das Symbol der App gedrückt, erscheinen *Neue Notiz*,
  *Suchen*, *Aufgaben* und *Assistent*. Die Termine kommen aus den Kalendern auf deiner Startseite. Ein verlorenes
  Handy, das du abmeldest, zeigt seine Widgets weiter an, bis es den Server erreicht, höchstens 7 Tage lang
  (docs/DESKTOP.md).
- Ein weiteres Widget der Android-App, **Eine Liste**, zeigt eine Ansicht einer Datenbank auf dem Startbildschirm, etwa
  eine Einkaufsliste oder nach Bewertung sortierte Ideen, mit bis zu zwei Spalten neben dem Namen. Hat die Datenbank ein
  Kontrollkästchen oder einen Status, hakst du Einträge dort ab. Wenn du es auf den Startbildschirm legst, wähle die
  Datenbank und die Ansicht, oder drücke einfach *Fertig* (docs/DESKTOP.md).
- **Auswahlmöglichkeiten** im Menü einer Spalte: Die einer Auswahl-, Mehrfachauswahl- oder Status-Spalte lassen sich
  dort nacheinander mit der Eingabetaste eintippen, auch in einer leeren Datenbank und über eine Eigenschaft auf der
  Seite einer Zeile. Bisher ging eine neue nur durch Eintippen in eine Zelle. Hat kein Eintrag sie, wird sie sofort
  gelöscht; sonst sagt die Frage, wie viele Einträge sie haben. Auf dem Handy ist jeder Knopf groß genug für einen
  Finger (docs/DATABASES.md).
- Auf dem Handy, wo eine Tabelle als Karten erscheint, lassen sich mehrere Zeilen auswählen: Langes Drücken hakt eine
  Karte an, danach hakt ein Tippen weitere an oder ab, statt sie zu öffnen. Eine Leiste, die im Blick bleibt, sagt, wie
  viele es sind, wählt alle aus oder verschiebt sie in den Papierkorb (docs/DATABASES.md).
- Wo eine Routine eine Spalte mit Auswahlmöglichkeiten braucht, legt **Neue Spalte mit Auswahlmöglichkeiten** eine an:
  Tippe einen Namen und die Auswahlmöglichkeiten, getrennt durch Kommas oder die Eingabetaste. Für das, was dir gefallen
  hat, fügt ein Klick die Spalte **Meinung** mit „Gut“ und „Nichts für mich“ hinzu, und **Hilfreiche Spalten
  hinzufügen** tut es auch; eine Routine, die sich danach richtet, überlässt dir das Ausfüllen (docs/ROUTINES.md).
- Über die API lässt sich eine Zeile unter der Bedingung ändern, dass ihre Zellen noch enthalten, was du gesehen hast:
  `expected` in `PATCH /api/databases/:id/rows/:rowId` (docs/API.md).

### Changed

- Die Suche im Menü eines Blocks findet das, worin er sich umwandeln lässt, auch unter dem englischen Namen, wie das
  Menü „/“, und kommt ohne Akzente aus: „callout“ findet den hervorgehobenen Block in jeder Sprache.
- Wird ein Plugin installiert, während eine Seite offen ist, erscheinen seine Blöcke dort von selbst. Bisher stand ein
  Rahmen an ihrer Stelle, bis die Seite neu geladen wurde.
- Die Auswahlmöglichkeiten einer Auswahl-, Mehrfachauswahl- oder Status-Spalte haben in der App einen Namen: im Menü der
  Spalte, im Menü einer Zelle, in den Schritten von Knöpfen und Routinen, in Meldungen und in den Anleitungen. Auf
  Deutsch, Englisch und Französisch hießen sie teils auch Optionen, auf Italienisch teils auch „scelte“.
- Aktualisierte Bibliotheken: der Editor (Tiptap 3.35.3) mit seiner Live-Bearbeitung (@tiptap/y-tiptap 3.3.3) und
  React Query 5.108.9.

### Fixed

- Was jemand anderes in einen Block schreibt, während du ihn ziehst, wird mit ihm verschoben. Bisher ging es verloren,
  und hatte die andere Person den Block inzwischen gelöscht, nahm das Ablegen den Block danach weg. Dasselbe gilt für
  mehrere Blöcke und für ausgewählten Text.
- Schreiben zwei Personen gleichzeitig im selben Absatz oder Codeblock, stehen die Buchstaben der einen nicht mehr in
  umgekehrter Reihenfolge da.
- Der Griff neben der ersten Zeile eines hervorgehobenen Blocks oder eines Zitats oder neben dem Titel eines
  aufklappbaren Blocks verschiebt den ganzen Block. Bisher verließ diese Zeile den Block allein, als einfacher Text
  (docs/EDITOR.md).
- Der Griff einer Zeile in einem Zitat, in einem aufklappbaren Block oder in einer Liste innerhalb einer anderen bleibt
  stehen, während der Mauszeiger zu ihm geht. Bisher sprang er zum Block darum herum, und der wurde dann gezogen.
  Zwischen zwei Spalten liegt der Balken, der ihre Breite ändert, nicht mehr über dem Griff.
- Eine Spalte, deren letzter Block herausgezogen wird, verschwindet. Bisher blieb sie leer stehen. Die anderen Spalten
  teilen sich ihren Platz, und an deren Text ändert sich nichts, auch wenn dort gerade jemand anderes schreibt
  (docs/EDITOR.md).
- Wer in **Aufgaben** eine Aufgabe abhakt, hakt nicht mehr versehentlich eine andere mit demselben Text, aber einem
  anderen Datum ab, wenn die Seite geändert wurde, nachdem die Liste erschienen war. Die Liste sagt dann, dass die
  Aufgabe geändert wurde, wie schon bei einem anderen Text.
- In einem Markdown-Export zerbricht Code, eine Gleichung oder ein Link in der Zelle einer Tabelle die Tabelle nicht
  mehr, wenn darin ein Backslash vor einem `|` steht, wie in `grep "a\|b"`: Manche Programme lasen dort eine Zelle zu
  viel. Ein Zeilenumbruch in einer Zelle bleibt einer; bisher wurden daraus Leerzeichen. Beim Import einer solchen Datei
  bekommt ein `<` im Text keinen Backslash mehr davor, und Code mit einem Backtick darin bleibt, wie er war. Auch in
  Markdown, das ein Programm schickt, gilt `<br>` in einer Zelle als Zeilenumbruch.
- Mit einem sehr alten Browser, oder in der Android-App mit einem sehr alten Android System WebView, blieb die Seite
  eines Servers ohne ein Wort leer, und mit den ältesten erschien nicht einmal die Serverliste der App. Jetzt sagt ein
  Satz in deiner Sprache, was zu alt ist und was zu aktualisieren ist. Der älteste WebView, mit dem es geht, ist Version
  111 (docs/DESKTOP.md).
- Lehnt der Browser es ab, Benachrichtigungen einzuschalten, etwa in einem privaten Fenster, sagt die Seite
  **Benachrichtigungen** in deiner Sprache, woran es liegen kann und was zu tun ist. Bisher zeigte sie den eigenen Text
  des Browsers, auf Englisch.
- Wechselte das Gerät zwischen Hell und Dunkel, während die Android-App offen war, behielten die Streifen hinter der
  Statusleiste und den Navigationstasten bis zum nächsten Start die alte Farbe. Jetzt wechseln sie mit, samt den Zeichen
  und Tasten darin.
- Werden zwei Auswahlmöglichkeiten einer Spalte über die API oder MCP zusammengeführt, folgen auch die Routinen, so wie
  Ansichten und Formulare: die, die darin nach jeder Art suchen oder sich danach richten, was sie über einen Eintrag
  sagen, und die, die bei der zusammengeführten laufen oder eine Bedingung mit ihr haben. Bisher ging sie ihnen
  verloren, und ebenso Einträgen, die auf dein OK warteten.
- Eine Routine, die unter ihren Arten oder Markierungen eine gelöschte Auswahlmöglichkeit nennt, oder eine gelöschte
  Ansicht, deren Einträge sie bewertet, kommt in eine Vorlagendatei mit, ohne diese. Bisher fehlte sie dort ohne ein
  Wort. Eine, von der keine Art übrig ist, bleibt weiterhin zurück (docs/EDITOR.md). Auch beim Speichern einer Routine
  fallen gelöschte Auswahlmöglichkeiten weg, solange eine übrig ist.
- Speichert eine App von vor 6.3.1 die Routine von jemand anderem, ist der Schalter **Verwenden, was ich über mich
  geschrieben habe** danach aus. Bisher richtete sich die Routine nach dem, was die neue Besitzerin oder der neue
  Besitzer über sich geschrieben hat, ohne dass sie oder er das gewählt hatte (docs/ROUTINES.md).
- Der Bericht eines Imports zählt für jede Datei einzeln, was ausgelassen wurde, auch wenn zwei Archive eine Datei mit
  demselben Pfad enthalten. Eine HTML-Datei über 5 MB, die mitten in einem Kommentar gekürzt wird, bringt nicht mehr
  mit, was in diesem Kommentar steht.
- Nennt eine Zelle einer CSV-Datei dieselbe Auswahlmöglichkeit für eine Spalte mit Mehrfachauswahl zweimal, etwa „Rot,
  rot“, steht sie nur noch einmal in der Zelle.

### Security

- Die Android-App fragt einen Server ohne HTTPS nur noch in dem Netzwerk nach Benachrichtigungen, in dem du ihn zuletzt
  geöffnet hast. Bisher fragte sie in jedem Netzwerk, in dem das Handy war, und schickte deine Anmeldung mit: In einem
  Café konnte ein anderes Gerät, das dort die Adresse deines Servers hatte, sie bekommen. Erinnerungen, die das Handy
  schon hat, kommen weiterhin zu ihrer Zeit. Gleich aufgebaute Netzwerke lassen sich nicht unterscheiden: Wirklich
  schützt nur HTTPS (docs/DESKTOP.md).
- Wer ein Konto hatte, konnte einem kleinen Server mit einer einzigen Vorlagendatei den Speicher nehmen und ihn so
  anhalten: mit einer von einigen Megabyte aus sehr vielen winzigen Blöcken. Eine Vorlagendatei enthält jetzt höchstens
  120.000 Blöcke und Textstücke, auf allen ihren Seiten zusammen, und weniger, wenn sie lang sind oder viele davon
  mehrere Formatierungen oder Einstellungen haben; ein Server mit mehr als 512 MB nimmt entsprechend mehr an. Eine
  größere wird abgelehnt, mit dieser Zahl und dem, was zu tun ist. Eine Vorlage, die aus einer Seite exportiert wurde,
  wie ein Import sie höchstens anlegt, kommt weiterhin an, und lange kommen schneller an (docs/EDITOR.md).
- Zwei weitere Dateien konnten einen Server minutenlang so beschäftigen, dass er niemandem mehr antwortete: eine
  CSV-Datei, die mit sehr vielen verschiedenen Namen für eine Spalte mit Einfach- oder Mehrfachauswahl in eine
  Datenbank importiert wurde, und eine Markdown- oder HTML-Datei mit einem sehr langen Pfad und sehr vielen Links.
  Beide brauchen jetzt ein bis zwei Sekunden.

### Hinweise von Nootion zu 6.3.1 (2026-12-25), im Wortlaut

#### Fixed

- Das Öffnen einer Seite löscht nie mehr Blöcke, die die App nicht kennt. Ein Fenster, das vor der Installation (oder
  dem Update) eines Plugins geöffnet wurde, entfernte dessen Blöcke für alle von der Seite, sobald es sie anzeigte; es
  lädt die Plugins jetzt neu und zeigt sie an. Blöcke eines deinstallierten Plugins bleiben als Platzhalter erhalten,
  statt gelöscht zu werden, und Blöcke aus einer neueren Nootion-Version lassen die Seite schreibgeschützt, bis sie neu
  geladen wird. Ebenso in synchronisierten Blöcken.
- Ein hervorgehobener Block, ein Zitatblock oder ein aufklappbarer Block, der am Griff seiner ersten Zeile gezogen wird,
  wird als Ganzes verschoben. Diese Zeile verließ den Block bisher allein, als einfacher Text: Der hervorgehobene Block
  verschwand dann, und der Titel eines aufklappbaren Blocks ließ einen aufklappbaren Block ohne Titel zurück.
- Wird der einzige Block aus einer Spalte gezogen, verschwindet die leere Spalte; bleibt nur eine Spalte übrig, nehmen
  ihre Blöcke den Platz der Spalten ein, wie es die Rücktaste in einer leeren Spalte schon tat.
- Die Suche im Blockmenü **Umwandeln in** findet jede Blockart auch über ihren englischen Namen und andere Wörter, wie
  das Menü „/“ („callout“ findet den hervorgehobenen Block), und ignoriert Akzente.
- Smartphones: Die Karten der Tabellenansicht lassen sich auswählen (#143). Langes Drücken markiert eine Karte, danach
  markiert oder entmarkiert ein Tippen weitere, statt sie zu öffnen, und die Auswahlleiste (bearbeiten, alle auswählen,
  löschen) erscheint darüber.

## [6.3.1] - 2026-12-26

Whispmind 6.3.1 lässt Routinen mehr von dem finden, was du magst, hält dich angemeldet und bringt Benachrichtigungen in
die Android-App. Eine Routine, die im Web etwas sucht, etwa Veranstaltungen in deiner Nähe, kann jetzt mehrere von jeder
Art finden, Doppeltes auslassen, Preise und Enddaten eintragen und jeden Fund nach deinem Geschmack bewerten. **Über
mich** sagt dem Assistenten einmal, was du magst. In Buttons und Routinen stehen Werte mit ihrem Namen statt in
Klammern. Du siehst, wo du angemeldet bist, und kannst ein verlorenes Handy abmelden. Und Whispmind hat ein neues Logo.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Beim ersten Start laufen die Migrationen 0087
bis 0089. Sie schaffen Platz für den Text über dich, die Bewertungen der Routinen, die früheren Namen von Spalten sowie
Gerät und Benachrichtigungen jeder Anmeldung. Außerdem nehmen sie die Geräte deaktivierter Konten aus der Liste derer,
die Benachrichtigungen bekommen. Deine Seiten und Datenbanken bleiben, wie sie sind, und niemand muss sich neu anmelden.
Lade nach dem Update alle offenen Tabs neu und aktualisiere auch die Desktop-App und die Android-App: Benachrichtigungen
in der Android-App brauchen beides, den Server und die App in dieser Version.

Um zu 6.3.0 zurückzukehren, stelle diese Sicherung wieder her. Ohne sie startet 6.3.0 auch, und deine Seiten bleiben.
Eine Routine läuft dann aber nur zu ihrer ersten Uhrzeit, sucht nicht nach Arten und bewertet nichts, und wer sie dort
speichert, verliert diese Einstellungen. Buttons in Seiten finden eine Spalte nicht mehr unter einem früheren Namen.
Anmeldungen werden nicht mehr verlängert, und ein abgemeldetes Gerät bekommt weiter Benachrichtigungen.

### Added

- Eine Routine, die Zeilen aus dem Web hinzufügt, kann nach mehreren von jeder Art suchen: Wähle unter **Nach jeder Art
  suchen in** eine Spalte mit Auswahlmöglichkeiten, etwa Musik, Essen und Theater. Für jede davon wird eigens gesucht,
  und es kommen bis zu so viele Zeilen hinzu, wie du sagst, insgesamt höchstens 30. Verlauf und Nachricht sagen, wie
  viele es von jeder Art waren (docs/ROUTINES.md).
- Doppeltes bleibt draußen: Dasselbe unter etwas anderem Namen, von einer anderen Seite oder an einem anderen Tag wird
  einmal hinzugefügt, was schon da ist, wird ausgelassen, und die Notiz des Laufs nennt es. Der KI wird gesagt, was
  schon da ist. Ein Datum bekommt sein Ende, wenn die Seite eines nennt, und ein Preis kommt in der Währung der Spalte
  in eine Betragsspalte, aber nur, wenn er im Gelesenen steht. **Hilfreiche Spalten hinzufügen** legt die Spalten für
  all das mit einem Klick an (docs/ROUTINES.md).
- Eine Routine kann ihre Einträge von 0 bis 100 danach bewerten, was du magst, mit einer kurzen Begründung, und bewertet
  vorhandene Einträge bei jedem Lauf neu: Eine nach der Bewertung sortierte Ansicht zeigt das Beste zuerst. Eine Zahl,
  die du selbst eingibst, bleibt, und was vorbei ist, sinkt auf 0 (docs/ROUTINES.md).
- **Über mich**, unter **Mein Konto › KI**: Schreib einmal auf, was du magst, was du isst, für wen du planst und was nie
  vorgeschlagen werden soll. Der Assistent richtet sich in jeder Unterhaltung danach, und eine Routine, wenn du es ihr
  erlaubst. In der App kannst nur du den Text lesen, und keine Websuche wird aus ihm gemacht. Der Abschnitt hieß bisher
  „KI-Aktivität“ (docs/AI_ASSISTANT.md).
- Die Android-App zeigt Benachrichtigungen an. Öffne in der App **Benachrichtigungen** und wähle **Benachrichtigungen
  auf diesem Gerät erhalten**, auf jedem Server, von dem du sie haben willst. Erinnerungen kommen zu ihrer Zeit, auch
  bei geschlossener App und ohne Verbindung. Erwähnungen, Antworten und Nachrichten von Routinen und Schaltflächen
  kommen innerhalb von etwa einer Viertelstunde. Die App fragt deinen eigenen Server, auch über `http://`: Kein
  Push-Dienst von Google oder anderen ist beteiligt. Nötig sind die App und der Server in dieser Version
  (docs/DESKTOP.md).
- Eine Routine kann zu mehreren Uhrzeiten laufen: *Weitere Uhrzeit hinzufügen* unter **Wann** gibt ihr bis zu 10. Eine
  weitere Uhrzeit gilt an denselben Tagen wie die erste oder an eigenen Tagen. So kann eine Routine jeden Tag um 08:00,
  12:00 und 15:00 laufen, oder jeden Tag um 08:00 und samstags auch um 12:00. Von mehreren Uhrzeiten, die verpasst
  wurden, während der Server aus war, wird nur die letzte nachgeholt. Eine Uhrzeit, die beim Einstellen oder beim
  Wiedereinschalten der Routine schon mehr als zehn Minuten vorbei war, läuft nicht mehr sofort, sondern erst beim
  nächsten Mal. Am Tag, an dem die Sommerzeit beginnt, läuft eine tägliche Routine jetzt zu ihrer Uhrzeit und nicht bis
  zu einer Stunde später (docs/ROUTINES.md).
- **Mein Konto** hat einen neuen Abschnitt, **Wo du angemeldet bist**. Er zeigt deine Geräte, etwa „Chrome auf Android“
  oder „Whispmind-App auf Android“, seit wann du dort angemeldet bist und wann jedes die App zuletzt geöffnet hat.
  **Abmelden** beendet eines davon, **Überall sonst abmelden** alle außer dem, das du gerade benutzt: sofort und ohne
  neues Passwort. So kannst du ein verlorenes Handy abmelden. Seiten, die es für die Nutzung ohne Verbindung gespeichert
  hat, bleiben darauf, und die Android-App zeigt Erinnerungen, die sie schon hat, weiter an, bis sie den Server
  erreicht, höchstens 14 Tage lang (docs/DEPLOYMENT.md).
- Eine Berechnung mit einem Datum muss nicht mehr als Formel geschrieben werden: **Berechnung …** in der Liste der Werte
  setzt sie aus Listen zusammen, ein Tag plus oder minus so viele Tage, Wochen oder Monate, und zeigt, was sie ergibt.
  Jede andere Formel lässt sich dort auch schreiben, mit den Spalten und Funktionen zur Auswahl (docs/BUTTONS.md).

### Changed

- Du bleibst angemeldet, solange du die App benutzt. Bisher endete eine Anmeldung 30 Tage, nachdem sie begonnen hatte,
  egal wie oft du die App benutzt hast. Öffnest du jetzt die App oder kehrst zu ihr zurück und es bleiben weniger als
  drei Wochen, gilt sie von da an wieder 30 Tage, bis höchstens ein Jahr nach dem Anmelden. Eine Anmeldung über Single
  Sign-on endet weiterhin dann, wenn deine Organisation es festlegt. Wie du die Anmeldungen auf deinen anderen Geräten
  beendest, steht oben unter **Wo du angemeldet bist** (docs/DEPLOYMENT.md).
- In den Texten von Buttons und Routinen steht ein Wert wie eine Spalte, das heutige Datum oder eine Antwort des
  Formulars jetzt mit seinem Namen statt in `{{Klammern}}`. **Wert einfügen** oder `@` öffnet eine einzige Liste mit
  Suche und Beispielen, auch bei Buttons; ein Druck auf einen Wert zeigt, was er ist, und ein Warnzeichen, dass dort
  nichts geschrieben würde. Gespeichert wird dasselbe wie bisher, und **Als Text zeigen** bringt die Klammern zurück
  (docs/BUTTONS.md).
- Ein Button sagt, wenn einer seiner Schritte gelaufen ist, aber etwas ausgelassen hat: einen Wert, den es nicht mehr
  gibt, oder Personen, die nicht benachrichtigt wurden. Eine Routine vermerkt einen fehlenden Wert in ihrem Verlauf.
- **Ein neues Logo**: ein Vogel und ein Gesicht im Profil auf einer Kachel von Türkis bis Blau, anstelle des
  gezeichneten „w“. Du siehst es auf der Anmeldeseite, im Browser-Tab, bei den Apps für Handy und Computer, auf der
  Website und in ihrer Linkvorschau; wo es klein ist, als kräftigere Form. Unter Android nimmt es die Farbe deines
  Designs an, wenn du farblich angepasste Symbole eingeschaltet hast. Eine Instanz mit eigenem Logo behält es. Bei einer
  App, die schon auf deinem Startbildschirm liegt, kann es eine Weile dauern, bis das neue Symbol erscheint.

### Fixed

- Eine Routine, die Zeilen aus dem Web hinzufügt, fügt jetzt alle Einträge hinzu, die eine Seite aufführt. Bisher kam
  nur der erste hinzu, und die anderen galten als doppelt, weil sie denselben Link hatten.
- Ein Button auf der Seite einer Zeile oder aus einer Zeilenvorlage ließ die Stelle einer Spalte ohne ein Wort leer,
  sobald die Spalte anders hieß. Er findet sie jetzt unter ihren früheren Namen, ab diesem Update; eine früher
  umbenannte Spalte muss neu gewählt werden, ebenso eine in einer Desktop-App, die das Umbenennen nicht mitbekommen hat
  (docs/BUTTONS.md).
- Wird ein Feld im Formular eines Buttons umbenannt, bleiben die Schritte, die seine Antwort verwenden, nicht mehr leer.
- Ein Button mit einem unfertigen Schritt, etwa einem, der Personen benachrichtigt, obwohl noch niemand gewählt ist, war
  nach dem Speichern ganz leer. Der Editor sagt jetzt, welcher Schritt zu ergänzen oder zu entfernen ist, und bleibt
  offen.
- **Benachrichtigungen** nennt die Android-App nicht mehr einen Browser und schickt ihre Nutzer nicht mehr zum
  Home-Bildschirm eines iPhones. Jedes Gerät, das keine Benachrichtigungen anzeigen kann, sagt nun, warum, und was zu
  tun ist: in der App, in einem Browser auf Telefon oder Computer, auf iPhone oder iPad und in der App für Computer.
- Eine Spalte mit einem Anführungszeichen oder einem umgekehrten Schrägstrich im Namen lässt sich im Formeleditor
  auswählen.

### Security

- Ein abgemeldetes Gerät bekommt keine Benachrichtigungen mehr. Ein verlorenes Handy oder ein Computer, den du nicht
  mehr benutzt, zeigte weiter Titel von Seiten und Texte von Erinnerungen, auch nachdem du ein neues Passwort gewählt
  oder es zurückgesetzt hattest oder dein Konto deaktiviert worden war. Benachrichtigungen enden jetzt mit der Anmeldung
  des Geräts. Geräte, die sie vor diesem Update eingeschaltet haben, gehören zu ihrer Anmeldung, sobald sie die App
  wieder öffnen. Bis dahin beenden **Überall sonst abmelden** und ein neues Passwort auch ihre. Eine Anmeldung, die nur
  abläuft, behält ihre Benachrichtigungen, außer in der Android-App, die den Server mit ihr fragt. Gäste bekommen keine,
  solange ein Administrator Gäste ausgeschaltet hat.

## [6.3.0] - 2026-12-25

Whispmind 6.3.0 bringt, was von der Nootion-Version 6.3.0 hier nützlich ist, neu geschrieben, zusammen mit eigenen
Änderungen. Eine Tabellenspalte lässt sich beschreiben, umbrechen, kopieren und dort einfügen, wo du sie haben willst.
Blöcke, die unter einem anderen eingerückt sind, bleiben erhalten und werden angezeigt. Das Symbol eines hervorgehobenen
Blocks lässt sich ändern, **Aufgaben** kann nur die geplanten Aufgaben zeigen, und die Leiste oben auf einer Seite
bleibt zu sehen.

Die Hinweise von Nootion zu seiner 6.3.0 folgen unter einer eigenen Überschrift, so wie Nootion sie geschrieben hat.
Nicht alles, was sie beschreiben, gibt es hier. In Whispmind 6.3.0 fehlen: das Anlegen und Zuklappen von Blöcken unter
einem anderen; das Bearbeiten ausgewählter Zeilen auf einmal und das Auswählen von Karten; fixierte Spalten;
Automationen auf einer Seite, die laufen, wenn dort eine Seite hinzukommt, und signierte Webhooks; die Liniensymbole für
hervorgehobene Blöcke; die Karte, die zeigt, wohin ein Link führt, und Links in der Farbe des Textes; die Einstellungen
für Bildlaufleisten, für eine Werkzeugleiste nur mit Symbolen und für die Schaltfläche der ausgeblendeten Spalten.
Manches ist hier anders: **Aufgaben** zeigt jedes Kästchen, bis du **Geplant** einschaltest; Optionen werden wie bisher
verschoben, nur ihre Griffe sind immer zu sehen; eine ältere App bleibt von einzelnen Seiten ausgeschlossen, nicht von
allen; nach dem Neuladen beginnt eine Seite oben; und wer eine Zeile neben der Seite schließt, hinterlässt weiterhin
einen Schritt im Verlauf des Browsers. Die Korrekturen der Sicherheit aus diesen Hinweisen und die für Seiten mit vielen
Codeblöcken kamen schon mit 6.2.4. Das öffentliche Formular eines Buttons läuft hier mit der Version weiter, die sein
Autor veröffentlicht hat, statt anzuhalten. Nummern wie (#139) sind die der Issue-Verwaltung von Nootion.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Beim ersten Start läuft die Migration 0085.
Sie merkt sich die Seiten, deren Text für die Suche neu geschrieben werden muss, was der Server dann im Hintergrund tut.
Deine Seiten bleiben, wie sie sind. Lade nach dem Update alle offenen Tabs neu und aktualisiere die Desktop-App:
Versionen bis 6.2.5 öffnen eine Seite mit einem eingerückten Block nicht mehr und können nicht sagen, warum (siehe
„Geändert“). Um zu einer älteren Version zurückzukehren, stelle diese Sicherung wieder her. Ohne sie startet 6.2.5 auch,
außer wenn der Ordner mit solchen Blöcken von Nootion 6.3.0 kam, doch ihr Editor löscht die eingerückten Blöcke einer
Seite, die jemand öffnet, Besucher einer veröffentlichten Datenbank können die Beschreibungen ihrer Spalten lesen, und
wenn du später wieder aktualisierst, wird der Suchtext von Seiten, die in der Zwischenzeit geschrieben wurden, nicht neu
geschrieben.

### Added

- Blöcke, die unter einem anderen eingerückt sind, wie in einer Gliederung, bleiben jetzt erhalten und werden mit ihrer
  Einrückung angezeigt: auf der Seite, in ihrem Verlauf und auf öffentlichen Seiten. Sie kommen mit Seiten, die aus
  anderen Werkzeugen importiert werden und bisher ihre Einrückung verloren, und mit einem Datenordner von Nootion 6.3.0,
  mit dem der Server jetzt startet. Selbst anlegen kannst du solche Blöcke hier noch nicht (docs/EDITOR.md).
- **Teilen** sagt jetzt, wie viele synchronisierte Blöcke die Besucher eines öffentlichen Links nicht sehen, und warum.
- Eine Spalte einer Datenbank kann sagen, wofür sie da ist: Klicke auf ihren Kopf und füge eine Beschreibung hinzu. Sie
  erscheint, wenn die Maus auf dem Namen ruht, mit der Tastatur oder beim Antippen, steht auf der Seite einer Zeile beim
  Namen und geht mit an den KI-Assistenten. Öffentliche Seiten lassen sie weg. Eine App der Version 6.2.5 oder älter auf
  einem Computer kann die Einstellungen einer solchen Spalte nicht ändern: Aktualisiere sie auch (docs/DATABASES.md).
- Das Menü einer Tabellenspalte bietet mehr: **Langen Text umbrechen** zeigt lange Werte in mehreren Zeilen, für jede
  Ansicht einzeln; **Links eine Spalte einfügen** und **Rechts eine Spalte einfügen** setzen eine neue Spalte dorthin,
  wo du sie haben willst; **Spalte duplizieren** kopiert eine Spalte mit ihren Werten oder ohne sie (docs/DATABASES.md).
- Das Symbol eines hervorgehobenen Blocks lässt sich ändern: Klicke oder tippe es an und wähle ein anderes Emoji, ein
  eigenes Bild oder keines. *Symbol des hervorgehobenen Blocks* tut dasselbe im Menü des Blocks und im Menü „/“
  (docs/EDITOR.md).
- **Aufgaben** hat einen Schalter **Geplant**, der nur die Aufgaben mit einem Datum, einer Wiederholung oder einer
  Erwähnung von dir übrig lässt, ohne die anderen Kästchen deiner Seiten. Er ist aus, bis du ihn einschaltest, und sagt,
  wie viele Aufgaben er weglässt (docs/EDITOR.md).

### Changed

- Ein Browser-Tab oder eine Desktop-App, die älter ist als der Server, bekommt keine Seite mehr, auf der eine Art von
  Block steht, die sie nicht kennt, denn ihr Editor würde diesen Block für alle löschen. Vorerst sind das nur die
  eingerückten Blöcke. Die Seite bittet dich dann, neu zu laden, und *Synchronisierung* bittet dich, die App zu
  aktualisieren; was du inzwischen geschrieben hast, bleibt erhalten. Versionen bis 6.2.5 können das noch nicht sagen.
  Ein Tab meldet, dass die Verbindung wiederhergestellt wird oder dass er offline ist: Lade ihn neu. Die Desktop-App
  meldet „Der Server hat abgelehnt: Melde dich an, indem du ihn erneut verknüpfst“: Aktualisiere sie, neu verknüpfen
  hilft nicht. In einem Tab funktioniert alles ohne solche Blöcke weiter. In der Desktop-App wird ein Bereich mit einer
  solchen Seite nicht mehr synchronisiert, bis die App aktualisiert ist; andere Bereiche laufen weiter, und nichts geht
  verloren (docs/DESKTOP.md). In einem synchronisierten Block sagt ein Tab von vor dem Update gar nichts: Lade danach
  alle offenen Tabs neu.
- Nach dem Update schreibt der Server den Text, über den die Suche Seiten findet, für alle Seiten mit Listen, Zitaten,
  Tabellen oder hervorgehobenen Blöcken neu. Das geschieht im Hintergrund, während du weiterarbeitest; bei Tausenden
  Seiten auf einem kleinen Computer kann es eine Weile dauern. Bis dahin findet die Suche manche Wörter in diesen Seiten
  nicht, wie bisher. Die Migration 0085 merkt sich die Seiten.
- Spalten mit Kontrollkästchen, deren Breite niemand geändert hat, sind jetzt nur noch so breit wie ihr Kästchen. Ihr
  Kopf zeigt nur das Symbol, und den Namen, wenn die Maus darauf ruht; ziehe am Rand des Kopfes, um den Namen wieder zu
  sehen. Spalten mit einer Berechnung oder einem Abzeichen behalten ihre Breite.
- Die Leiste mit dem Pfad und den Schaltflächen einer Seite bleibt beim Scrollen jetzt auch auf einem breiten Bildschirm
  zu sehen, wie schon auf dem Handy.
- Mit einer Maus sind Bildlaufleisten schmal und haben die Farben des Designs. Die der Seite selbst ist so breit wie
  vorher.
- Die Griffe, mit denen du die Optionen einer Auswahlspalte verschiebst, sind im Menü einer Zelle immer zu sehen, nicht
  nur unter der Maus, und auch auf Touchscreens.
- Auf Touchscreens sind die Einträge im Menü einer Spalte, die Optionen einer Zelle, die Emojis der Symbolauswahl und
  die Schalter unter **Aufgaben** groß genug für einen Finger.
- In einem Link zu einer Seite ist nur der Titel unterstrichen, nicht das Symbol davor.
- Aktualisierungen: @floating-ui/dom 1.8.1, das die Menüs des Editors platziert.

### Fixed

- Die Suche findet jetzt Wörter in verschachtelten Listen und in Zitaten, Tabellenzellen und hervorgehobenen Blöcken mit
  mehr als einer Zeile. Bisher wurden das letzte Wort einer Zeile und das erste der nächsten als eines gespeichert. Auch
  der KI-Assistent liest diese Zeilen jetzt getrennt.
- Eine Seite verliert keine Blöcke mehr, die die App nicht kennt. Wurde ein Plugin deinstalliert oder erst installiert,
  während eine Seite offen war, wurden seine Blöcke für alle gelöscht, sobald jemand die Seite öffnete oder bearbeitete.
  Jetzt steht ein Rahmen an ihrer Stelle, und der Block bleibt. Eine öffentliche Seite oder eine ältere Version einer
  Seite mit einem solchen Block war leer; jetzt zeigt sie den Rest. Ein solcher Block lässt sich auf seiner Seite
  verschieben, aber noch nicht auf einer anderen einfügen: Eine Meldung sagt das, und nichts wird eingefügt.
- Eine Option einer Eigenschaft vom Typ Auswahl, Mehrfachauswahl oder Status umzubenennen, umzufärben, zu verschieben
  oder zu löschen nimmt keine Optionen mehr weg, die jemand anderes gerade erst hinzugefügt hat, und leert auch nicht
  die Zellen damit. Das gilt auch für die übrigen Einstellungen der Eigenschaft und für Tabs, die vor dem Update
  geöffnet wurden.
- Mehr als 1.000 ausgewählte Zeilen einer Tabelle lassen sich jetzt auf einmal löschen. Bisher geschah nichts, ohne ein
  Wort. Schlägt das Löschen von Zeilen fehl, sagt das jetzt eine Meldung, und auch, wie viele schon im Papierkorb sind.
- Auf einem Handy endet ein Sprung aus dem Inhaltsverzeichnis nicht mehr unter der Leiste oben auf der Seite, auch auf
  öffentlichen Seiten, und der Cursor gerät nicht mehr darunter.
- **Zuletzt besucht** enthält keine Seiten mehr, die du nicht geöffnet hast: Jeder Link zu einer Seite zählte als
  Besuch, sobald er angezeigt wurde.
- Ein Link zu einer Seite, auf die du keinen Zugriff hast, sagt das in deiner Sprache. Bisher stand es in jeder Sprache
  auf Französisch da. Ohne Verbindung behalten Links zu Seiten ihren Titel, statt zu sagen, dass du keinen Zugriff hast.
- Auf einem schmalen Handy ohne Verbindung verdeckt *Offline* nicht mehr die Schaltfläche des Menüs, und der Hinweis auf
  einer kompakten Seite nicht mehr deren Titel.
- Von einer CSV-Datei über 5 MB brachte ein Import nur die ersten Zeilen mit, ohne ein Wort, und die letzte davon konnte
  mittendrin abgeschnitten sein. Jetzt sagt es der Bericht, und diese Zeile bleibt weg (docs/DEPLOYMENT.md). Eine Liste
  oder Tabelle, in der eine HTML-Datei über 5 MB abgeschnitten wird, zerfällt nicht mehr in Absätze.

### Security

- Den Text eines synchronisierten Blocks, der auf einer veröffentlichten Seite erstellt und wieder herausgenommen wurde,
  konnte weiterhin jeder lesen, der den Link hatte und die ID des Blocks kannte. Jetzt geht das nicht mehr.
- Die Antwort, aus der eine öffentliche Seite entsteht, enthält nicht mehr, wer jeden Block zuletzt bearbeitet hat und
  wann. Die Seite zeigte es nicht, aber jeder mit dem Link konnte diese Namen in der Antwort lesen.
- Wer ein Konto hatte, konnte einem kleinen Server mit einem einzigen Import von wenigen Megabyte den Speicher nehmen
  und ihn so anhalten oder ihn eine Minute lang beschäftigen, über **Dateien importieren** oder in eine Datenbank: mit
  einer Markdown-, HTML-, Word-, Text- oder CSV-Datei aus sehr vielen winzigen Blöcken, Zellen, Spaltennamen oder Links
  auf fehlende Dateien. Eine Seite nimmt jetzt höchstens 100.000 Blöcke und Textstücke einer Datei auf, und der Bericht
  nennt die gekürzten Seiten; die anderen Dateien des Imports kommen weiterhin an (docs/DEPLOYMENT.md).
- Das Suchfeld einer Mini-Website fand und zeigte die Titel privater Seiten, auf die eine Seite der Website verlinkt.
  Die Seite selbst zeigte sie nicht. Jetzt durchsucht es nur, was Besucher zu sehen bekommen.

### Hinweise von Nootion zu 6.3.0 (2026-12-24), im Wortlaut

#### Added

- Blöcke unter einem Textblock (#139): Tab setzt einen beliebigen Block unter den Textblock darüber, Umschalt+Tab holt
  ihn wieder heraus, um Notizen als Gliederung zu schreiben. Der übergeordnete Block sieht aus wie normaler Text und
  nimmt seine untergeordneten Blöcke mit, wenn er verschoben, kopiert oder gelöscht wird; wird ein untergeordneter Block
  in eine andere Art umgewandelt (Code, Überschrift, Liste), bleibt er darunter. Der Pfeil links neben einem
  übergeordneten Block (oder Strg+Enter darin) klappt die untergeordneten zu; wie bei aufklappbaren Blöcken merkt sich
  das jedes Gerät, ohne die Seite für andere zu ändern. Aus anderen Tools importierte Seiten behalten ihre eingerückten
  Blöcke.
- Mehrere Zeilen auf einmal bearbeiten (#133): In einer Ansicht markierte Zeilen bekommen die Aktion **Bearbeiten**, um
  allen denselben Wert einer Spalte zu geben. Kontrollkästchen, Auswahl und Status werden gesetzt, Mehrfachauswahlen
  können Optionen hinzufügen, entfernen oder ersetzen, und alle können geleert werden. Automationen laufen für jede
  Zeile.
- Auch Karten in Board-, Galerie-, Listen-, Kalender- und Zeitleistenansichten auswählen (#134): ein Kästchen beim
  Überfahren, langes Drücken auf Touchscreens oder Umschalt+Klick, mit derselben Auswahlleiste wie in Tabellen
  (bearbeiten, alle auswählen, löschen, Escape zum Aufheben).
- Automationen auf einer Seite (#132): Eine Seite, die keine Datenbank ist, etwa der Posteingang, hat eigene
  Automationen (⋯ › Automationen) mit dem Auslöser „Unter dieser Seite wird eine Seite hinzugefügt“: dort erstellt, in
  den Posteingang erfasst (Schnellnotiz, Teilen an die App, API, Assistent) oder dorthin verschoben. Auf dem Posteingang
  schickt sie jede erfasste Notiz sofort an einen anderen Dienst (n8n, Zapier, Home Assistant…). `{{page.content}}`
  liefert den Inhalt der Seite in Markdown, und ein Webhook ohne Body sendet ihn ebenfalls.
- Signierte Webhooks: Ein Kästchen **Anfrage signieren** im Webhook-Schritt fügt die [Standard
  Webhooks](https://www.standardwebhooks.com)-Header hinzu (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
  Administratoren erstellen, ersetzen oder entfernen das Signaturgeheimnis unter Verwaltung › Sicherheit; es wird
  verschlüsselt gespeichert und erscheint nie in einem Button. Ein Schritt, der eine Signatur verlangt, schlägt fehl,
  wenn der Server kein Geheimnis hat, statt eine unsignierte Anfrage zu senden.
- Tabellenspalten, aus ihrem Menü: **Bis zu dieser Spalte fixieren** hält die ersten Spalten sichtbar, wenn die Tabelle
  seitlich scrollt, **Links / Rechts einfügen** fügt daneben eine Spalte hinzu, und **Eigenschaft duplizieren** kopiert
  sie mit Einstellungen und Werten (die Kopie einer beidseitigen Relation ist einseitig). **Inhalt umbrechen** zeigt den
  ganzen Inhalt einer Spalte auf mehreren Zeilen. Fixieren und Umbrechen gelten je Ansicht.
- Beschreibungen von Eigenschaften: Das ⓘ neben dem Namen einer Eigenschaft sagt, wofür sie da ist; die Beschreibung
  erscheint beim Überfahren der Spaltenüberschrift und der Eigenschaft auf der Seite einer Zeile.
- Hinweisboxen nehmen jedes Symbol: Ein Klick auf das Symbol öffnet die Symbolauswahl der Seiten, mit Emojis, auf den
  Server geladenen Bildern, einem neuen Tab **Symbole** mit rund 300 schlichten Strichsymbolen in der Textfarbe der Box,
  oder ganz ohne Symbol.
- Bildlaufleisten sind schmal, abgerundet und in den Farben des Themas, sichtbar, wenn die Maus über dem steht, was
  scrollt. Mein Konto › Darstellung › Bildlaufleisten bietet „Beim Überfahren“ (Standard), „Immer sichtbar“ oder
  „Ausgeblendet“. Telefone und Tablets behalten ihre eigenen.
- Bleibt die Maus auf einem Link, sieht man, wohin er führt: die Adresse eines Weblinks oder die Seite (Symbol, Titel
  und übergeordnete Seiten) eines Links auf eine Seite, mit einem Button zum Kopieren der Adresse und, auf einer
  bearbeitbaren Seite, einem zum Ändern des Links.

#### Changed

- Der Seitenkopf bleibt beim Scrollen oben (#135), auch am Computer: Brotkrumen und Buttons der Seite wandern nicht mehr
  mit dem Inhalt weg.
- Kontrollkästchen-Spalten sind nur so breit wie ihr Kästchen (#136), mit nur dem Symbol in der Überschrift (der Name
  erscheint beim Überfahren) und zentrierten Kästchen. Spalten mit bereits eingestellter Breite behalten sie.
- Links nehmen die Farbe des umgebenden Textes an, mit einer sanften Unterstreichung statt kräftigem Blau; Links auf
  Seiten unterstreichen nur ihren Titel.
- Aufgaben und das zugehörige Widget der Startseite listen nur geplante Aufgaben: solche mit Datum, Wiederholung oder
  einer Erwähnung von Ihnen (oder einer Ihrer Gruppen). Eine Zeile sagt, wie viele Kästchen ausgelassen werden, und die
  Option **Alle Kästchen**, auf dem Gerät gespeichert, zeigt wieder alle. `GET /api/tasks?planned=1` tut dasselbe für
  Skripte.
- Optionen einer Auswahl- oder Statusspalte umsortieren: Die Griffe sind immer sichtbar, und die angehobene Option folgt
  dem Zeiger, während die anderen ausweichen, wie bei Tabellenspalten. Eine Statusoption kann an den Anfang oder das
  Ende jeder Kategorie gelegt werden, auch einer leeren.
- Die Werkzeugleiste der Datenbankansichten kann nur Symbole zeigen („Namen der Werkzeuge anzeigen“ im ⋯-Menü der
  Ansicht abwählen), und der Button „N ausgeblendet“ im Tabellenkopf kann entfernt und über das Menü Eigenschaften der
  Ansicht zurückgeholt werden.
- Eine App, die während des Server-Updates offen blieb (ein Browser-Tab, die Desktop- oder Android-App), kann keine
  Seiten mehr bearbeiten: Sie bittet um ein Neuladen. Ihr älterer Editor hätte die Blockarten gelöscht, die er noch
  nicht kennt. Die Desktop-App und der Server, mit dem sie synchronisiert, müssen jetzt beide aktuell sein: Der ältere
  wird abgelehnt, mit einer Meldung, welcher es ist.

#### Fixed

- Eine Seite mit Hunderten von Codeblöcken lässt den Editor beim Öffnen nicht mehr einfrieren (#137): Jede Sprache wird
  einmal für die ganze Seite geladen, und eine Sprache, die nicht heruntergeladen werden kann (offline), wird nicht mehr
  endlos neu angefordert.
- Die Volltextsuche findet Wörter in verschachtelten Listen, Zitaten, Tabellenzellen und Hinweisboxen (#138): Ihr Text
  klebte am Text der Blöcke, die sie enthalten („Start“ + „0001“ ergab „Start0001“). Bestehende Seiten werden nach dem
  Update im Hintergrund neu indexiert.
- Android-App: Ein Server im lokalen Netz (ein NAS unter 192.168.1.20:3000, zum Beispiel) antwortete unter Android 17
  nicht mehr, obwohl der Browser des Telefons ihn erreichte. Android 17 verlangt von Apps jetzt die Berechtigung Geräte
  in der Nähe (lokales Netz): Die App fragt beim ersten Start danach.
- Zurück und Vor (#131), ein Neuladen der App oder ein Wechsel des Tabs in der Tableiste zeigen eine Seite dort, wo man
  sie verlassen hat. Sie kam oben zurück oder so weit gescrollt wie die Seite, die man verließ. Links öffnen Seiten
  weiterhin oben.
- Der Titel einer Seite verliert bei langsamer Verbindung keine Buchstaben mehr: Die Antwort auf ein früheres Speichern
  setzte den alten Titel über das, was inzwischen getippt wurde. Der Titel einer Zeile, der kurz vor dem Schließen ihres
  Seitenbereichs geändert wurde, wird ebenfalls gespeichert.
- Das Schließen einer neben der Seite geöffneten Zeile hinterlässt keinen Schritt mehr im Verlauf: Ein Druck auf Zurück
  verlässt die Seite, statt zwei.
- Die Seitenleiste merkt sich nach einem Neuladen, welche Seiten aufgeklappt sind, und klappt bis zu der Seite auf, die
  über einen Link oder die Suche geöffnet wird.
- Zurück und Vor schließen das über der Seite geöffnete Fenster (Suche, Bild- oder PDF-Ansicht, Bestätigung…), das auf
  der nächsten Seite stehen blieb. Eine begonnene Schnellnotiz bleibt offen.
- Beim Zurückkehren zu einer Seite sind die Suchwörter ihrer Datenbankansichten wieder da. Ein neuer Besuch beginnt ohne
  sie.

#### Security

- Öffentliche Formulare von Buttons führen nur noch die freigegebenen Schritte aus. Ein Formular handelt mit den Rechten
  der Person, die seinen Link erstellt hat; der Link speichert jetzt einen Fingerabdruck der freigegebenen Schritte und
  Fragen. Ändert jemand anderes sie, wird das Formular angehalten („Dieses Formular existiert nicht oder ist nicht mehr
  geöffnet“), bis eine Person die Schritte in den Einstellungen des Buttons erneut freigibt; es handelt dann mit ihren
  Rechten. Das Speichern des eigenen Buttons gibt seine Schritte frei, für Sie ändert sich also nichts. Die
  Einstellungen des Links zeigen, mit wessen Rechten die Antworten ausgeführt werden. Nur diese Person kann Passwort
  oder Enddatum entfernen, ohne die Schritte neu freizugeben, und Gäste können den öffentlichen Link eines Formulars
  nicht mehr erstellen, freigeben oder löschen. Bestehende Links geben beim ersten Start nach dem Update die aktuellen
  Schritte ihres Buttons frei.
- Öffentliche Seiten und die Vorlagengalerie des Servers zeigen einen synchronisierten Block aus einer anderen Seite nur
  noch, wenn alle, die die veröffentlichte Seite bearbeiten können, ihn lesen dürfen. Sonst steht „Kein Zugriff auf
  diesen Inhalt“ an seiner Stelle.
- Eine Einladung funktioniert nicht mehr, wenn ihr Urheber das Recht dazu inzwischen verloren hat (Zugriff auf die Seite
  entzogen, Konto deaktiviert, Administratorrolle entzogen). Offene Einladungen eines deaktivierten oder herabgestuften
  Kontos werden gelöscht.
- Das Duplizieren einer Zeile oder das Erstellen aus einer Zeilenvorlage behält ihre beidseitigen Relationen nur zu
  Datenbanken, die Sie bearbeiten dürfen.
- Eine wiederkehrende Vorlage oder eine Automatisierung kopiert keine Vorlage mehr in eine Seite, die einige Bearbeiter
  der Vorlage nicht bearbeiten können: Sie hält an und nennt sie, und eine solche Wiederholung kann nicht gespeichert
  werden.
- Bei der Live-Bearbeitung wird eine Erwähnung immer der Person zugeschrieben, die sie geschrieben hat, und eine
  Erinnerung kann nicht mehr für jemand anderen gesetzt werden.
- Das Update wird empfohlen.

## [6.2.5] - 2026-12-25

Whispmind 6.2.5 schließt Wege, einem kleinen Server den Speicher zu füllen. Einer davon stand jedem offen, der den
Server erreichen konnte. Bitte aktualisiere bald. Vorzubereiten ist nichts: Es läuft keine Migration, und der Weg zurück
zu 6.2.4 funktioniert. Für Programme, die die API oder den MCP-Server benutzen, gelten neue Grenzen, die nur sehr große
Anfragen erreichen (siehe Security).

### Changed

- Aktualisierungen: die MCP-Bibliothek (@modelcontextprotocol/sdk) 1.32.3 und tauri-action 1.0.1, womit die Desktop-Apps
  gebaut werden.

### Security

- Wer den Server erreichen konnte, konnte einem kleinen Server mit einer einzigen sehr großen Anfrage an die Adresse der
  Synchronisierung der Desktop-App den Speicher füllen, sodass er stehen blieb, auch ohne Konto. Anmeldung und Rolle im
  Bereich werden jetzt geprüft, bevor eine solche Anfrage gelesen wird.
- Eine einzige Anfrage an den MCP-Server (`/mcp`) konnte bei einem kleinen Server dasselbe bewirken: mit sehr vielen
  Einträgen, mit Markdown aus sehr vielen winzigen Blöcken oder mit einer Liste vieler Aufrufe. Dafür war ein gültiges
  Token nötig (GHSA-46jr-4wx8-v453). Eine Anfrage fasst jetzt höchstens 30.000 Einträge, ihr Markdown ergibt höchstens
  30.000 Blöcke und Textstücke, und eine Liste von Nachrichten enthält höchstens einen Werkzeugaufruf. Die Antwort auf
  eine größere nennt die Grenze (docs/MCP.md). Die Grenze für Markdown gilt auch für die API, und auch das Umwandeln
  einer Eigenschaft über die API, für das eine Anmeldung nötig war, ist geschützt.

## [6.2.4] - 2026-12-25

Whispmind 6.2.4 bringt vor allem Korrekturen der Sicherheit. Nach dem Update sind manche öffentlichen Formulare
geschlossen, bis jemand sie neu veröffentlicht, manche Zeitpläne und Routinen, die eine Vorlage kopieren, halten an, und
auf einer öffentlichen Seite kann ein synchronisierter Block fehlen, der auf einer anderen Seite liegt. Wann das so ist
und was dann zu tun ist, steht unter Changed. Außerdem sollten Administratoren die Vorlagen für den ganzen Server neu
teilen.

Beim ersten Start fügt die Migration 0084 eine Spalte hinzu und ändert sonst nichts. Lege vorher wie bei jedem Update
eine Sicherung des Datenordners an. Um zu 6.2.3 zurückzukehren, stelle diese Sicherung wieder her. Ohne sie startet
6.2.3 auch, doch die öffentlichen Formulare von Buttons laufen dann wieder mit dem, was gerade im Button steht, auch die
geschlossenen.

### Changed

- Nach dem Update sind manche öffentlichen Formulare geschlossen, bis jemand sie neu veröffentlicht: die von Buttons,
  bei denen nicht alle, die die Seite bearbeiten dürfen, auch die Datenbank bearbeiten dürfen, in der das Formular
  Zeilen hinzufügt, und alle Formulare, die Gäste erstellt haben, von Buttons und von Datenbanken. Wer das Formular
  eines Buttons veröffentlicht hat, bekommt eine Benachrichtigung. Öffne die Einstellungen des Buttons oder das
  **Formular** der Datenbank, sieh es dir an und veröffentliche es dort; seine Adresse bleibt gleich (docs/BUTTONS.md).
  Die Migration 0084 fügt eine Spalte hinzu und ändert sonst nichts.
- Nach dem Update kann auf einer öffentlichen Seite, einer Mini-Website oder in einer Vorlage, die mit dem ganzen Server
  geteilt ist, ein synchronisierter Block fehlen, der auf einer anderen Seite liegt. Das ist so, wenn jemand, der die
  öffentliche Seite bearbeiten darf, diese andere Seite nicht lesen kann, oder wenn das Konto der Person, die den Link
  erstellt hat, deaktiviert ist. Besucher sehen dann „Kein Zugriff auf diesen Inhalt“. Teile im ersten Fall die Seite,
  auf der der Block liegt, zum Lesen mit allen, die die öffentliche Seite bearbeiten dürfen, und der Block ist wieder
  da. Im zweiten Fall ändert jemand, der die öffentliche Seite verwaltet und die andere lesen kann, eine beliebige
  Einstellung des Links, gern auch gleich wieder zurück: Der Link gehört dann dieser Person und behält seine Adresse. Er
  geht aber nicht über, wenn die Seite einen Block zeigt, den das deaktivierte Konto nicht lesen konnte; was dann zu tun
  ist, steht in der Anleitung (docs/EDITOR.md).
- Vorlagen, die schon vor dem Update mit dem ganzen Server geteilt waren, behalten die Kopie von damals, auch einen
  synchronisierten Block, der jetzt wegbliebe. Öffne als Administrator die Vorlagenseite und klicke auf **Geteilte Kopie
  aktualisieren**, oder entferne die Vorlage unter Administration › Vorlagen (docs/EDITOR.md).
- Einer Seite oder Zeile aus einer Vorlage und der Kopie einer Seite oder Zeile fehlt jetzt ein synchronisierter Block
  einer anderen Seite, wenn jemand, der das Original bearbeiten darf, weder diesen Block lesen noch den Ort der Kopie
  bearbeiten kann. Dort steht dann „Kein Zugriff auf diesen Inhalt“. Seiten von vor dem Update behalten solche Blöcke:
  Sieh durch, was du veröffentlichst (docs/EDITOR.md).
- Zeitpläne (**Wiederholen**) und Routinen, die Seiten aus einer Vorlage erstellen, halten jetzt an, wenn jemand die
  Vorlage bearbeiten darf, aber nicht den Ort, an den ihre Kopien kommen. Wer sie eingerichtet hat, bekommt eine
  Benachrichtigung, die sagt, wer das ist. Nimm dieser Person das Recht, die Vorlage zu bearbeiten, oder lass sie auch
  diesen Ort bearbeiten. Eine Zeile, die eine Routine, ein öffentliches Formular, ein Skript oder der KI-Assistent
  hinzufügt, entsteht in einem solchen Fall ohne die Standardvorlage der Datenbank (docs/ROUTINES.md). Warum die letzte
  Ausführung eines Zeitplans fehlgeschlagen ist, sieht jetzt nur noch, wer ihn eingerichtet hat.
- Wer in einer Vorlage erwähnt ist, erfährt es jetzt, sobald du daraus eine Zeile oder eine Seite mit Unterseiten
  erstellst, und zwar in deinem Namen. Vorher geschah das bei einer Zeile und bei den Unterseiten erst, wenn jemand
  ihren Text änderte (docs/EDITOR.md).
- Der Server startet nicht mit einem Datenordner von Nootion 6.3.0 oder neuer, in dem Blöcke unter einem anderen Block
  eingerückt sind: Whispmind kennt sie noch nicht, und sein Editor würde sie löschen. Er ändert nichts im Ordner und
  sagt in seinem Protokoll, um welche Seiten es geht und was du tun kannst (docs/DEPLOYMENT.md).

### Fixed

- Eine Seite mit vielen Codeblöcken lässt den Browser-Tab nicht mehr stillstehen: 200 Blöcke in einer Sprache hielten
  ihn etwa 20 Sekunden auf. Ließen sich die Farben einer Sprache nicht laden, zum Beispiel ohne Netz, konnte der Tab für
  immer hängen bleiben. Jetzt bleiben solche Blöcke ohne Farben und bekommen sie, sobald der Server wieder erreichbar
  ist.
- Die Synchronisierung der Desktop-App bleibt nicht mehr wegen einer einzigen Ansicht für einen ganzen Bereich stehen.
  Ein Bereich mit einer Ansicht, die nach einer Zeile im Papierkorb oder einer endgültig gelöschten Zeile gefiltert war,
  ließ sich nicht verknüpfen, und sobald eine solche Ansicht geändert wurde, wurde aus dem Bereich nichts mehr
  synchronisiert. Jetzt kommt die Ansicht mit und sagt, dass ihr Filter nicht verfügbar ist, bis du die Zeile
  wiederherstellst oder den Filter änderst. Nur eine Ansicht, die nach einer Zeile eines anderen Bereichs gefiltert ist,
  bleibt dort, wo sie erstellt wurde; auf einem Computer geht ihr Filter verloren, sobald jemand diese Ansicht auf dem
  Server ändert (docs/DESKTOP.md).
- Machst du rückgängig, dass der Assistent eine Seite oder Zeile hinzugefügt hat, bleibt sie jetzt auch dann, wenn
  jemand anderes unter **Aufgaben** eine ihrer Aufgaben abgehakt oder die Zeile von der anderen Seite einer beidseitigen
  Relation aus verknüpft hat. Bisher kam sie mit dem, was die Person getan hatte, in den Papierkorb.
- Das öffentliche Formular einer Datenbank sagt Besuchern jetzt sofort, dass es keine Antworten mehr annimmt, wenn die
  Person, die es veröffentlicht hat, die Datenbank nicht mehr bearbeiten darf. Bisher erfuhren sie es erst, nachdem sie
  alles ausgefüllt hatten.

### Security

- Eine Einladung gilt jetzt nur noch, solange die Person, die sie verschickt hat, auch einladen darf: bei einem Konto
  ein Administrator, bei einem Gast jemand, der die Seite verwaltet. In früheren Versionen galt eine offene Einladung
  noch bis zu 7 Tage, nachdem diese Person das Recht verloren hatte. Wird ein Konto deaktiviert, auch über das
  Unternehmensverzeichnis (SCIM), verschwinden seine offenen Einladungen; verliert jemand die Administratorrolle,
  verschwinden die für Konten. Die Listen zeigen nur Einladungen, die gelten.
- Das öffentliche Formular eines Buttons läuft jetzt mit den Fragen und Schritten, die sein Autor veröffentlicht hat,
  und nicht mehr mit dem, was gerade im Button steht. In früheren Versionen konnten andere, die die Seite bearbeiten
  durften, ändern, was das Formular mit den Rechten seines Autors tat. Jetzt erreicht eine Änderung von jemand anderem
  Besucher erst, wenn sie veröffentlicht ist: Die Einstellungen des Buttons sagen, dass er geändert wurde, und bieten
  **Diese Version mit meinen Rechten veröffentlichen** an. Ein Formular endet auch, wenn sein Autor die Seite nicht mehr
  bearbeiten darf, und nur sein Autor ändert Passwort und Ende.
- Gäste können das Formular eines Buttons oder einer Datenbank nicht mehr veröffentlichen. Es nahm mit ihren Rechten
  Antworten von allen an, die den Link hatten. Frühere Versionen sind betroffen.
- In der Adresse eines Webhooks sind eine Antwort auf ein öffentliches Formular, eine Zelle, die ein öffentliches
  Formular ausfüllt, jede Zelle einer Datenbank, die ein Kalender oder ein anderes Plugin füllt, und ein Wert von der KI
  jetzt jeweils ein einziger Teil der Adresse. In früheren Versionen konnten sie zu einer anderen Adresse desselben
  Servers führen, auch über eine Einladung in einen synchronisierten Kalender. „a/b“ kommt jetzt als „a%2Fb“ an, eine
  Antwort mit Leerzeichen lässt den Schritt nicht mehr scheitern, und eine ganze Adresse kann nicht mehr aus einem
  solchen Wert kommen. Das gilt auch, wenn ein Schritt derselben Ausführung den Wert vorher in einer Zelle gespeichert
  hat. Hat jemand ohne Konto den Webhook ausgelöst, wird einer Weiterleitung auf einen anderen Server nicht gefolgt
  (docs/BUTTONS.md).
- Wer eine veröffentlichte Seite bearbeiten durfte, konnte dort in manchen Fällen einen synchronisierten Block einer
  Seite veröffentlichen, auf die er keinen Zugriff hatte, und ihn so lesen. Dasselbe galt für Vorlagen, die mit dem
  ganzen Server geteilt sind, und für Seiten und Zeilen, die jemand anderes aus einer Vorlage erstellte oder kopierte.
  Solche Blöcke bleiben jetzt weg, wie unter Changed beschrieben. Frühere Versionen sind betroffen.
- Eine Erwähnung auf einer Seite nennt jetzt immer die Person, die sie geschrieben hat, und eine Erinnerung an einem
  Datum gibt es nur für die Person, die sie gesetzt hat. In früheren Versionen konnte jemand, der eine Seite bearbeiten
  durfte, eine Erwähnung so aussehen lassen, als käme sie von jemand anderem, und Erinnerungen für andere setzen. Eine
  Folge davon: Stellst du eine ältere Version einer Seite wieder her oder machst du aus einer Vorlage wieder eine Seite,
  kommen nur deine eigenen Erinnerungen zurück.
- Wer eine Vorlage bearbeiten durfte, aber nicht die Seite oder die Datenbank, in die ein Zeitplan, eine Routine oder
  ein öffentliches Formular sie kopierte, konnte über die Vorlage dort schreiben. Solche Kopien entstehen nicht mehr,
  wie unter Changed beschrieben. Frühere Versionen sind betroffen.
- Eine Zeile zu kopieren oder aus einer Vorlage zu beginnen ändert keine verknüpften Zeilen mehr in einer Datenbank, die
  du nicht bearbeiten darfst. Die beidseitige Relation bleibt in der Kopie leer.
- Eine Eigenschaft mit **Immer ausblenden** bleibt jetzt ausgeblendet, wenn sie einen anderen Typ bekommt. Vorher waren
  ihre Werte danach auf den öffentlichen Seiten von Zeilen zu lesen.
- Die Desktop-Synchronisierung kann niemand anderen mehr als die Person nennen, die eine Datei hinzugefügt oder einen
  Kommentar-Thread erledigt hat.

## [6.2.3] - 2026-12-25

Whispmind 6.2.3 enthält eigene Änderungen. Der KI-Assistent antwortet schnell und erledigt, worum du ihn bittest, und
was er geändert hat, lässt sich rückgängig machen. In der Android-App kannst du mit der eigenen Spracherkennung und den
Stimmen des Geräts mit ihm sprechen, auch bei einem Server ohne Zertifikat. Bibliotheken sind aktualisiert, eine davon,
um eine Lücke zu schließen, durch die sich der Server für einige Sekunden zum Stillstand bringen ließ.

Beim ersten Start fügt die Migration 0083 zwei Spalten und sechs Tabellen hinzu und ändert sonst nichts. Lege vorher wie
bei jedem Update eine Sicherung des Datenordners an. Um zu 6.2.2 zurückzukehren, stelle diese Sicherung wieder her. Ohne
sie startet 6.2.2 auch und lässt unberührt, was hinzugefügt wurde, hält aber schnelle Antworten, die etwas geändert
haben, für Ausführungen, sodass das Arbeiten in Schritten bis zu einen Tag lang abgelehnt werden kann.

### Added

- Der Chat des Assistenten antwortet schnell und erledigt, was du verlangst. **Schnell** steht über dem Feld an erster
  Stelle und gilt, solange du nichts anderes wählst: „Setz Milch und Brot auf die Einkaufsliste“ oder „Verschieb den
  Zahnarzt auf Freitag um 15 Uhr“ ist ein kurzer Austausch. Unter der Antwort sagt eine Karte, was geändert wurde, mit
  einem Link zur Stelle, dem alten und dem neuen Wert einer Zelle und **Rückgängig machen**, danach **Wiederholen**.
  Zuerst wartet jede Änderung auf **Übernehmen**. Mit „Änderungen des Assistenten sofort übernehmen“, in den
  Einstellungen des Chats und unter Mein Konto › KI-Aktivität, werden die meisten ohne das gemacht; die, die trotzdem
  warten, sagen, warum. Mein Konto › KI-Aktivität zeigt die Änderungen der letzten 30 Tage, auch die aus der Arbeit in
  Schritten, und macht jede rückgängig. Im Sprachchat sagst du „rückgängig“ (docs/AI_ASSISTANT.md).
- Was der Assistent für dich geändert hat, kannst du 30 Tage lang rückgängig machen und danach einmal wiederholen, auch
  die Änderungen, die beim Arbeiten in Schritten vorgeschlagen wurden: Neue Seiten und Zeilen kommen in den Papierkorb,
  Zellen bekommen ihren Wert von vorher, angefügter Text wird aus der Seite genommen, und was in den Papierkorb kam,
  kommt zurück. Was seither jemand anderes geändert hat, bleibt, wie es ist, und wird genannt. Dasselbe gilt für eine
  neue Seite oder Zeile, die andere geändert, kommentiert oder ergänzt haben, außer du wählst **Trotzdem in den
  Papierkorb verschieben**. Die Migration 0083 fügt den vorgeschlagenen Änderungen und den Konten je eine Spalte und
  dazu sechs kleine Tabellen hinzu und ändert sonst nichts.
- Auch wenn Änderungen sofort gemacht werden, warten manche auf einen Klick: mehr als 20 Zeilen oder 5 Änderungen in
  einer Antwort, der Papierkorb, Vorlagen, Orte, die ein Gast oder ein öffentlicher Link erreicht, Änderungen, von denen
  jemand anderes benachrichtigt würde, die eine Routine starten, die mehr tut, als dieselbe Zeile auszufüllen, oder die
  in einem synchronisierten Kalender ankommen, und jede Änderung einer Antwort, für die der Assistent etwas gelesen hat,
  das andere geschrieben haben können. Sofort gemacht wird eine Änderung nur dort, wo niemand außer dir sie lesen kann,
  oder in einem Bereich, dem du vertraust. Du kannst einem Bereich vertrauen, mit je einem Häkchen bei der Einstellung:
  Was dort steht, lässt dann keine Änderung mehr warten, und wer dort schreibt, kann eine auslösen, die du rückgängig
  machen kannst. Was von außen kommt, lässt Änderungen immer warten: der Text eines Gastes, die Antworten auf ein
  öffentliches Formular, ein Kalender, eine importierte Datei, das Web. Für Änderungen müssen KI-Ausführungen unter
  Administration › KI erlaubt sein; sonst antwortet eine schnelle Antwort nur.
- Der Assistent kann vorschlagen, eine Zeile oder eine Seite in den Papierkorb zu verschieben. Ohne deinen Klick tut er
  das nie.
- Jede Antwort im Chat des Assistenten lässt sich vorlesen, auch eine alte: Die Schaltfläche mit dem Lautsprecher neben
  **Kopieren** startet und stoppt es. Es liest die Stimme des Sprachchats. Das geht ohne Mikrofon und ohne HTTPS, wo
  immer der Sprachdienst oder dein Gerät eine Stimme für deine Sprache hat.
- Sprich in der Android-App mit dem Assistenten, kostenlos und auch ohne HTTPS. Sprachchat, Sprachbefehl und vorgelesene
  Antworten nutzen die Spracherkennung und die Stimmen des Geräts selbst, auch bei einem Server, der über `http://` oder
  mit einem eigenen Zertifikat geöffnet ist. Dafür braucht es die App dieser Version. Sprachchat und Sprachbefehl
  brauchen außerdem den Schalter **Spracherkennung des Browsers oder des Geräts verwenden** in den Einstellungen des
  KI-Assistenten: Er hieß bisher **Spracherkennung des Browsers verwenden**, und wo er an ist, gilt er jetzt auch für
  die Android-App. Hat das Gerät eine eigene Erkennung für deine Sprache (ab Android 13), bleibt auf dem Gerät, was du
  sagst. Sonst kann es der Erkennungsdienst des Geräts, oft der von Google, auf seinen eigenen Servern verarbeiten, und
  das wird dir einmal vor der ersten Verwendung gesagt. Ein eingerichteter Sprachdienst wird verwendet wie bisher
  (docs/DESKTOP.md).

### Changed

- Bei einer schnellen Antwort bekommt das Modell mehr als die offene Seite: bis zu 60 Zeilen, die zeitlich nah liegen,
  noch offen sind oder zu deinen Worten passen, und die Namen und Spalten von bis zu 8 Datenbanken, alles nur, soweit du
  es lesen darfst. **Direkte Antwort** sendet, was sie bisher gesendet hat (docs/AI_ASSISTANT.md).
- **Diktieren** im Chat des Assistenten heißt jetzt **Sprachbefehl** und ist einfacher: Drücke zum Sprechen auf das
  Mikrofon und zum Beenden noch einmal, oder halte es beim Sprechen gedrückt. Eine Zeile über dem Feld sagt „Sprich
  jetzt“ und zeigt mit einem Sprachdienst oder in der Android-App, wie laut du bist. Danach steht der Text im Feld, mit
  der Schreibmarke am Ende, und **Senden** ist hervorgehoben, damit du ihn zuerst durchsehen kannst. Von selbst wird
  nichts gesendet. Auf einem Touchscreen ist die Schaltfläche größer.
- Das Server-Image und der lokale Server der Desktop-App laufen auf Node 26.15.1 (vorher 26.15.0). Das Image wechselt
  damit auf Alpine 3.25 und auf Tesseract 5.5.5, das Programm, das den Text in Bildern und Scans liest.
- Aktualisierte Bibliotheken, darunter die für die Live-Bearbeitung, Passkeys, E-Mails und den Import von HTML, und
  Tauri 2.13.1 in der Desktop-App. Eine importierte Webseite mit fehlerhaftem HTML kann etwas anders aussehen als
  bisher, näher an dem, was ein Browser zeigt, und die Farben in Codeblöcken können leicht abweichen.

### Fixed

- Wenn die Verbindung abbricht, während der Chat des Assistenten antwortet, sagt er das und fragt den Server, was aus
  deiner Frage geworden ist: Dann zeigt er die Antwort mit ihren Änderungen oder sagt, dass nichts geändert wurde.
  Bisher stand dort eine technische Meldung des Browsers oder deine Frage ohne Antwort. **Erneut versuchen** erledigt
  dasselbe nicht zweimal.
- Auf einem Tablet und jedem anderen Gerät mit Touchscreen ist jede Schaltfläche im Chat des Assistenten groß genug für
  einen Finger. Auf dem Handy ist oben im Chat Platz für den Titel der Unterhaltung.
- Administratoren sehen den Schlüssel des KI-Dienstes oder des Sprachdienstes nicht mehr in einer Fehlermeldung, wenn
  der Dienst ihn wiederholt: An seiner Stelle stehen Punkte.
- Auf einem Handy verdeckt das Zeichen einer anderen Person auf einer kompakten Seite, oder eine Warnung zur Verbindung,
  nicht mehr das Ende des Seitentitels.
- Nachdem ein öffentlicher Link, ein Formular oder die Seite zum Erlauben von Apps geöffnet wurde und der Server kurz
  weg war, sagt der Sprachchat nicht mehr, dass der Browser das Mikrofon verweigert, bis die Seite neu geladen wird.
- Ein Browser, der nicht aufnehmen kann, zeigt bei einem Sprachdienst keine Schaltflächen zum Sprechen mehr. Er sagte,
  die Seite müsse über HTTPS geöffnet werden, und das war nicht der Grund.
- Mit der Desktop-App verschwindet Text, der auf einer Seite eines synchronisierten Bereichs nur gelöscht wurde, jetzt
  auch auf der anderen Seite der Synchronisierung. Bisher blieb er dort, bis auf der Seite etwas dazukam. Bei der ersten
  Synchronisierung, nachdem App und Server aktualisiert sind, werden Seiten, die sich deshalb unterscheiden, wieder
  gleich: Was auf dem Computer oder auf dem Server gelöscht wurde, verschwindet auf beiden, und wo es noch zu sehen war,
  behält es der Seitenverlauf (docs/DESKTOP.md).

### Security

- Wer den Server erreichen konnte, auch ohne Konto, konnte ihn mit eigens dafür gebauten Nachrichten an die
  Live-Bearbeitung für einige Sekunden zum Stillstand bringen. Die Bibliothek, die sie entgegennimmt, ist auf eine
  Version aktualisiert, die das verhindert (ws 8.23.4). Der Angriff gelingt über eine direkte Verbindung zum Server, zum
  Beispiel aus demselben Netz. Frühere Versionen sind betroffen: Aktualisiere bald.

## [6.2.2] - 2026-12-24

Whispmind 6.2.2 enthält eigene Änderungen: Seiten, die mehr auf den Bildschirm bringen, und das Gespräch mit dem
KI-Assistenten. Beim ersten Start fügt die Migration 0082 den Seiten eine Spalte hinzu und ändert sonst nichts an ihnen.
Lege vorher wie bei jedem Update eine Sicherung des Datenordners an.

### Added

- Kompakte Seiten: „Kompakt“ im Menü einer Seite (⋯) und in der Befehlspalette setzt Symbol und Titel in eine Zeile und
  halbiert ungefähr die Abstände zwischen Blöcken, Überschriften und Spalten. Kennzahlen, Datenbankzeilen, anstehende
  Termine, Diagramme und Aufgaben brauchen dort weniger Höhe. Die Einstellung gehört zur Seite, gilt für alle, die sie
  öffnen, und ist bei deinen vorhandenen Seiten aus. Auf einer solchen Seite fügst du ein Symbol oder ein Titelbild über
  das Menü der Seite hinzu, „Anstehende Termine“ zeigt die ersten fünf und den Rest auf einen Klick, und auf einem
  hochkant gehaltenen Tablet stehen drei oder vier Spalten zu zweit nebeneinander.
- Du kannst mit dem KI-Assistenten sprechen. **Sprachchat** in seinem Chat hört zu, sendet das Gesagte, sobald du eine
  Pause machst, und liest die Antwort vor; **Diktieren** schreibt das Gesagte in das Fragefeld. Alles Gesagte ist eine
  gewöhnliche Nachricht, und nichts Gesagtes übernimmt eine Änderung. Beides erscheint, sobald eine Administratorin oder
  ein Administrator unter Administration › Plugins › KI-Assistent die Adresse eines Sprachdienstes angibt (jeder mit der
  Audio-API von OpenAI, auch ein eigener) oder die Spracherkennung des Browsers erlaubt. Nötig ist HTTPS. Whispmind
  speichert keine Aufnahme (docs/AI_ASSISTANT.md). Beides geht auch in den Apps dieser Version für Android, macOS und
  Windows; die Linux-App bekommt kein Mikrofon, nimm dort den Browser.

### Changed

- Die Vorlage „Planungszentrale“ passt ohne Scrollen auf den Bildschirm eines quer gehaltenen Tablets. Sie nutzt die
  volle Breite und ist kompakt: vier Kennzahlen in einer Reihe, darunter nebeneinander die bald fälligen Aufgaben, die
  anstehenden Termine und die offenen Zahlungen, dann die neuen Ideen neben den Zahlungen nach Kategorie und die Links
  in einer Zeile. Der Begrüßungstext steht jetzt auf der Seite „Erste Schritte“. Eine Planungszentrale, die du schon
  hast, bleibt, wie sie ist.
- Android-App: Öffnet sich ein Server nicht, dessen Zertifikat von einer Zertifizierungsstelle stammt, die die App nicht
  kennt, nennt der Ladebildschirm jetzt zuerst das Zertifikat und sagt, was zu tun ist: das Zertifikat dieser Stelle in
  den Android-Einstellungen als „CA-Zertifikat“ installieren, zurückkommen und den Server noch einmal wählen. Bei einem
  Server, den du mit einer früheren Version gespeichert hast, gilt das, sobald du ihn noch einmal speicherst
  (docs/DESKTOP.md).

### Fixed

- Der Name einer Kennzahl (Block „Wert“) wird nicht mehr von der Schaltfläche für die Einstellungen abgeschnitten. Er
  endet vor ihr mit „…“ und darf auf einem Touchscreen eine zweite Zeile nehmen.
- In einer schmalen Spalte bleibt der Kopf von „Anstehende Termine“ in einer Zeile und schiebt seine Liste nicht mehr
  unter die der Nachbarn: Zuerst wird „Nächste 14 Tage“ gekürzt, erst danach der Name.
- In einer Liste von Datenbankzeilen stehen die Werte neben dem Namen, wo immer Platz für sie ist. Bisher rutschten sie
  in einer schmalen Spalte auch dann darunter, wenn sie kurz waren.

## [6.2.1] - 2026-12-24

Whispmind 6.2.1 enthält eigene Änderungen und das, was hier aus zwei Änderungen von Nootion nach dessen 6.2.0 nützlich
ist. Vorzubereiten ist nichts: Es läuft keine Migration, und der Weg zurück zu 6.2.0 funktioniert. Eine Gewohnheit
ändert sich: Eine als „1.234“ getippte Zahl wird jetzt so gelesen, wie die App Zahlen in deiner Sprache schreibt (siehe
„Geändert“).

### Added

- Die Seitenleiste klappt bis zu der Seite auf, die du öffnest, auch wenn du über die Suche, einen Link oder „Zurück“ im
  Browser dorthin kommst. Die Seiten, die du dort selbst aufklappst, bleiben auf dem Gerät aufgeklappt, auch nach dem
  Neuladen, bis du dich abmeldest.

### Changed

- Bringt ein einziges Speichern einer Seite viele neue Erwähnungen von dir, bekommst du dafür höchstens 30
  Benachrichtigungen auf deinen Geräten und höchstens 30 E-Mails. Die Seite „Benachrichtigungen“ zeigt diese Erwähnungen
  wie bisher.
- Zahlen, die du in eine Zelle, einen Filter oder ein Formular tippst, werden so gelesen, wie die App sie in deiner
  Sprache schreibt: „1.234“ ist auf Deutsch jetzt 1234 und nicht mehr 1,234, und „1.234,5“ wird nicht mehr abgelehnt.
  Solange ein einzelnes Zeichen als Tausendertrennung gelesen wird, zeigt das Feld, wie es den Text versteht: „= 1234“.
  Ein öffentliches Formular richtet sich nach der Sprache der Person, die es ausfüllt. Importe und die API lesen Zahlen
  wie bisher (docs/DATABASES.md).

### Fixed

- Wenn etwas vor dem Server, zum Beispiel die Anmeldeseite eines Proxys, an seiner Stelle mit einer eigenen Seite
  antwortet, geht in eine Tabelle Getipptes nicht mehr ohne ein Wort verloren. Die App sagt jetzt, dass sie offline ist,
  und behält die Änderung, bis der Server antwortet. Auch die Kopie für die Offline-Nutzung bleibt, wie sie war.
- Offline geänderte Titel und Zellen gehen nicht mehr verloren, wenn sie noch einmal geändert werden, während sie gerade
  gesendet werden, oder wenn die Anmeldung inzwischen geendet hat, auch die eines Proxys vor dem Server. Dann warten sie
  im Browser, bis sich dieselbe Person wieder anmeldet.
- Eine Seite, die neu geladen wird, während der Server nicht erreichbar ist, etwa bei einem Neustart, endet nicht mehr
  auf der Anmeldeseite. Die App sagt, dass der Server nicht erreichbar ist, und öffnet die Seite von selbst, sobald er
  wieder da ist.
- Das Abmelden und das Löschen eines Kontos werden jetzt auch dann abgeschlossen, wenn nur die Antwort des Servers
  unterwegs verloren ging: Die App fragt nach, ob die Anmeldung beendet ist, und entfernt dann, was sie auf dem Gerät
  aufbewahrt hat. Bisher sagte sie, dass dafür eine Verbindung nötig ist, und die Texte der Seiten blieben auf dem
  Gerät. Außerdem wartet das Abmelden bis zu drei Sekunden auf Änderungen, die noch gespeichert werden.
- Ein Tab mit einer Datenbank oder der Seite „Aufgaben“ geht jetzt auch zur Anmeldeseite, wenn sich die Person in einem
  anderen Tab abmeldet. Bisher blieb er offen, mit „Datenbank nicht gefunden oder nicht geteilt“ oder den alten
  Aufgaben. Und wenn ein Proxy während eines Neustarts des Servers mit einem Fehler geantwortet hat, folgt die
  Seitenleiste den Änderungen anderer wieder, ohne dass die Seite neu geladen werden muss.
- Eine offene Seite verbindet sich innerhalb von etwa zehn Sekunden wieder, sobald der Server zurück ist, und sofort,
  wenn der Browser wieder online ist. Bisher konnte dort noch bis zu einer halben Minute lang „Offline“ stehen.
- Ist ein Bild, ein PDF, der Seitenverlauf, die Suche, die Vorlagengalerie oder eine leere Schnellnotiz offen, schließt
  „Zurück“ im Browser nur das, und die Seite bleibt. Bisher verließ „Zurück“ die Seite: Ein PDF und der Seitenverlauf
  verschwanden mit ihr, und die anderen blieben über der Seite davor offen.
- Kommst du mit „Zurück“ oder „Vorwärts“ im Browser zu einer Datenbank zurück, sind die Wörter wieder da, nach denen du
  in ihrer Ansicht gesucht hast, mit den gefundenen Zeilen. Bisher war die Suche weg, und die Seite stand irgendwo in
  der ganzen Liste. Nach dem Neuladen ist das Suchfeld weiterhin leer.
- Sind die Tabs der geöffneten Seiten eingeschaltet, zeigt ein Tab, den du wieder wählst, seine Seite dort, wo du sie
  verlassen hast, bis die App neu geladen wird. Bisher ging sie immer am Anfang auf.
- Das Menü „/“ findet die Blöcke für eine Datenbank, eine verknüpfte Ansicht, einen synchronisierten Block, ein
  Inhaltsverzeichnis und Datenbankzeilen jetzt auch unter den Namen, die die App ihnen in deiner Sprache gibt, zum
  Beispiel mit „/datenbank“, und nicht nur auf Englisch.
- Buchstaben, die du in den Titel einer Seite, auch neben der Seite bei einer Zeile, oder in die Beschreibung einer
  Datenbank tippst, gehen nicht mehr verloren, wenn der Server langsam antwortet oder wenn du die Zeile oder den Tab
  gleich nach dem Tippen schließt. Lehnt der Server einen solchen Text ab, sagt die App, warum, und zeigt wieder den
  gespeicherten; bisher stand im Feld weiter ein Text, der nicht gespeichert war. Ein Titel endet jetzt bei den 500
  Zeichen, die der Server annimmt, und die Sperre, die jemand anderes setzt, verschwindet nicht mehr vom Bildschirm,
  während du tippst.
- Wenn du den Titel einer Seite leerst und im Text weiterschreibst, bleibt der Cursor dort. Bisher sprang er mitten im
  Wort in den Titel zurück, und der Rest des Satzes wurde zum Titel.
- Die Überschrift einer Datenbank in einer Seite folgt, wenn die Datenbank anderswo umbenannt wird. Bisher zeigte sie
  weiter den alten Namen, und ein Klick hinein und wieder heraus gab der Datenbank diesen Namen zurück. Kann ein neuer
  Name nicht gespeichert werden, sagt die App es jetzt.
- Kann eine Datei nicht hochgeladen werden, weil der Server nicht erreichbar ist, sagt die App das in deiner Sprache:
  bei Dateien in einer Seite, Importen, Vorlagen, Symbolen, Fotos, dem Logo, Schriftarten und Plugins. Bisher erschien
  eine englische Meldung des Browsers oder „Fehler 0“, und wenn ein Proxy ablehnte, manchmal ein Text für Programmierer.
- Was du gerade in einer Zelle tippst, wird jetzt gespeichert, wenn der Tab geschlossen oder neu geladen wird, in einer
  Tabelle und auf der Seite einer Zeile. Bisher ging es in den meisten Browsern verloren. Mit Escape verwirfst du es wie
  bisher.
- Änderst du eine Zelle mehrmals hintereinander, geht die letzte Änderung nicht mehr verloren, wenn der Tab geschlossen
  wird, während die davor noch gespeichert wird. Und eine Änderung, die beim Ende deiner Anmeldung noch wartet, wird
  nicht mehr gesendet, sobald sich jemand anderes angemeldet hat.
- Was du im Menü einer Ansicht, einer Spalte oder eines Filters tippst, zum Beispiel einen neuen Namen, wird jetzt
  gespeichert, wenn du neben das Menü klickst. Bisher ging es oft ohne ein Wort verloren. Mit Escape verwirfst du es wie
  bisher. Und ein Name, den du dort nicht angerührt hast, überschreibt keinen mehr, den jemand anderes inzwischen
  vergeben hat. Die Eingabetaste, die ein mit einer Eingabemethode (Japanisch, Chinesisch, Koreanisch) getipptes Wort
  abschließt, speichert den neuen Namen einer Ansicht oder Spalte nicht mehr zu früh.
- In einer gruppierten Tabelle sind die nächste Gruppe und „Mehr anzeigen“ jetzt auch dann da, wenn die Gruppen davor
  genau so viele Zeilen haben, wie zuerst gezeigt werden (100, auf dem Handy 50). Bisher schien die Tabelle dort zu
  enden.
- Führt Tab aus dem offenen Menü einer Zelle hinaus, über das Ende der Seite und von vorn zu einer anderen Zelle,
  schließt sich das Menü jetzt. Bisher blieb es offen, und die nächste Zelle öffnete ein zweites.
- Löscht jemand eine Zeile, während du sie änderst, sagt die Meldung jetzt, dass die Zeile gelöscht wurde oder du sie
  nicht mehr bearbeiten kannst und dass deine Eingabe nicht gespeichert wurde. Bisher stand dort nur „Nicht gefunden.“
- Der Export einer Seite oder eines Bereichs und der Graph enthalten jetzt auch, was in den letzten Sekunden davor
  getippt wurde. Bisher konnten diese Wörter, und Links darunter, fehlen.

### Security

- Seiten zu speichern, zu lesen und zu exportieren, die sehr viel enthalten, kostet den Server jetzt nur noch einen
  Bruchteil der Zeit. In früheren Versionen konnte jemand, der eine Seite bearbeiten durfte, mit einer solchen Seite den
  Server für alle verlangsamen.

## [6.2.0] - 2026-12-24

Whispmind 6.2.0 enthält die Nootion-Versionen bis 6.2.0 zusammen mit eigenen Änderungen, die unten zuerst stehen. Die
Hinweise von Nootion zu seiner 6.2.0 folgen unter einer eigenen Überschrift, so wie Nootion sie geschrieben hat. Drei
Dinge darin sind hier anders: Zellen lassen sich nicht durch Ziehen ausfüllen; eine Statusoption, die in der Liste
verschoben wird, behält ihre Kategorie; und Tab hält an jeder Zelle, die sich bearbeiten lässt, und an jedem Link und
jeder Schaltfläche einer Tabelle statt einmal für die ganze Tabelle. Nummern wie (#125) sind die der Issue-Verwaltung
von Nootion.

Was vor dem Update zu wissen ist: Lege eine Sicherung des Datenordners an. Beim ersten Start laufen die Migrationen 0077
bis 0081. Die ersten vier fügen nur Spalten, Indizes und Tabellen hinzu; 0081 baut die Tabelle der Automationen neu auf,
damit eine auch einer Person statt einer Datenbank gehören kann. Vorhandene Daten bleiben, wie sie sind. Automationen
heißen jetzt Routinen, und einige Regeln für sie haben sich geändert: siehe den Anfang von „Geändert“. Ein Button oder
eine Routine, deren Schritt einen Wert aus einer anderen Datenbank übernimmt, schlägt jetzt fehl, wenn nicht alle, die
den Ort öffnen können, an den geschrieben wird, auch diese Datenbank öffnen können: Teile sie vorher mit ihnen.
KI-Ausführungen (Arbeiten in Schritten), KI in Routinen und Websuchen sind aus, bis ein Administrator sie einschaltet.
Zwei Dinge am KI-Assistenten sind an: Unterhaltungen werden jetzt auf dem Server gespeichert, und Fragen zu Whispmind
werden aus einer eingebauten Hilfe beantwortet („Unterhaltungen speichern“ und „Hilfe zu Whispmind“ in den Einstellungen
des Plugins). Claude-Modelle antworten unter Umständen langsamer und kosten mehr als bisher, wenn du keinen Aufwand
wählst (siehe „Geändert“). Single Sign-on liest die Adresse einer Person jetzt nur noch aus dem `email`-Claim: Prüfe vor
dem Update, ob dein Anbieter ihn sendet, sonst wird die erste Anmeldung einer Person über den Anbieter abgelehnt, auch
bei Konten, die per SCIM oder Einladung angelegt wurden. Vor dem Update entstandene Verknüpfungen bleiben: Sieh deshalb
das Aktivitätsprotokoll durch, wenn man bei deinem Anbieter seinen Anmeldenamen selbst wählen kann (siehe „Sicherheit“).
Verbundene Apps und Computer, deren Desktop-App mit einem Server verknüpft ist, müssen nach 90 Tagen ohne Aktivität neu
verbunden oder verknüpft werden.

### Added

- Routinen, eine Seite für das, was Whispmind von selbst erledigt, in der Seitenleiste und der Befehlspalette. Sie
  listet deine eigenen auf, mit dem nächsten Termin und dem Ergebnis des letzten Laufs; was einen Blick braucht, steht
  zuerst. Eine Routine braucht keine Datenbank mehr: Eine eigene läuft zu festen Zeiten oder von Hand, und niemand sonst
  sieht sie, auch Administratoren nicht. „Neue Routine“ bietet fertige Anfänge, etwa eine Erinnerung vor einem Datum
  oder eine Nachricht, wenn Regen vorhergesagt ist (docs/ROUTINES.md).
- Eine Aufgabe in Worten für die KI, sobald ein Administrator KI in Routinen erlaubt. Du wählst, was sie lesen darf: bis
  zu 5 Seiten, auf Wunsch mit ihren Unterseiten, bis zu 3 Datenbanken oder je eine ihrer Ansichten, das Web oder alles,
  was du lesen kannst. Das Ergebnis kommt als neue Zeilen in eine Datenbank, ans Ende einer Seite, jedes Mal auf eine
  neue Seite oder nur in eine Nachricht an dich. Der Verlauf sagt, wie viele Quellen nur zum Teil oder gar nicht gelesen
  werden konnten. Solange KI in Routinen aus ist, sagt eine Routine, die die KI braucht, das in der Liste und beim
  Öffnen.
- „Mich vorher fragen“: Das Ergebnis der KI einer Routine wartet in ihrem Verlauf, bis du es übernimmst oder verwirfst,
  14 Tage lang, und wird vorher vollständig gezeigt: der ganze Text oder jede Zelle jeder neuen Zeile. Die Einstellungen
  einer Routine sagen, wann ein Ergebnis wartet, und führen dorthin, ebenso ihr Status in der Liste, und vor dem
  Speichern einer Änderung, die ein wartendes Ergebnis verwerfen würde, wird nachgefragt.
- „Einmal ausprobieren“ für eine Nachricht oder eine Aufgabe: Ein Probelauf ändert von selbst nichts und benachrichtigt
  nur dich, auch solange die Routine aus ist. Bei einer Routine über Zeilen nimmt er die Zeile, die du nennst, die
  zuletzt geänderte oder die mit dem nächsten Datum.
- Routinen können nur von Hand laufen oder immer dann, wenn sich eine Zeile ändert, in irgendeiner Spalte oder in bis zu
  10 ausgewählten. In der API sind das die Auslöser `manual` und `row_changed`.
- `{{result}}` in der Nachricht einer Routine sagt, was der Lauf wohin geschrieben hat, zum Beispiel „3 neue Zeilen in
  Ideen“. Die Nachricht nach einer Aufgabe kann nur dann gesendet werden, wenn etwas hinzugefügt wurde, und eine Routine
  ohne Datenbank kann namentlich ausgewählte Personen benachrichtigen.
- Der Verlauf einer Routine listet ihre letzten 20 Läufe auf, mit dem, was jeder getan hat, in Zahlen: hinzugefügte
  Zeilen, angelegte oder ergänzte Seiten, benachrichtigte und ausgelassene Personen. Ein Klick auf die Zeile eines Laufs
  mit KI-Schritt zeigt dem Besitzer, was die KI getan hat.
- Du erfährst es einmal, wenn eine Routine dreimal in Folge übersprungen wurde, weil die KI-Anfragen aufgebraucht sind,
  KI aus ist oder der KI-Dienst oder die Vorhersage nicht zu erreichen war. Wird eine Routine angehalten und kann ihr
  Besitzer sie nicht mehr ausführen, erfahren es die Personen mit Vollzugriff auf ihre Datenbank, damit jemand sie
  übernimmt oder löscht.
- Wem die Routine einer Datenbank gehört, der bestimmt, wer sie ändern darf: nur er selbst oder alle, die die Datenbank
  bearbeiten können.
- API: `GET` und `POST /api/automations` für die eigenen, `GET /api/automations/:id`, `GET /api/automations/:id/holds`
  sowie `POST /api/automations/:id/runs/:runId/apply` und `…/dismiss` für wartende Ergebnisse. Für API-Tokens sind sie
  gesperrt. Automationen haben `access` und in der Liste `usesAi` (einer ihrer Schritte fragt eine KI), ihre Läufe
  `outcome` (docs/API.md).
- „Planungszentrale“, eine fertige Vorlage unter Arbeit und unter Privat, in allen fünf Sprachen: Aufgaben, Zahlungen,
  Termine sowie Ideen und Veranstaltungen, mit einem Dashboard und einer Seite für die ersten Schritte. Ihre Routinen
  erinnern an Fristen, fällige Zahlungen und Termine, sagen Personen, welche Aufgaben sie bekommen haben, tragen das
  Zahlungsdatum ein und legen bei wiederkehrenden Zahlungen die nächste an. Der Wochenrückblick und zwei Routinen, die
  die KI fragen, sind zunächst aus (docs/EDITOR.md).
- Erinnerungen ohne Datum in einer Seite: Lege eine zu jeder Seite an, die du lesen kannst, oder zu einer neuen Notiz in
  deinem Posteingang, mit „Neue Erinnerung“ auf der Seite Benachrichtigungen, „Erinnere mich an diese Seite…“ in den
  Menüs einer Seite und der Befehlspalette oder mit einer Zeit in der Schnellnotiz. „Später“ verschiebt jede Erinnerung,
  um bis zu ein Jahr. Jede Person kann 500 eigene offene haben. Die Routen sind `POST`, `PATCH` und
  `DELETE /api/reminders` und `POST /api/reminders/:id/snooze`, nicht für API-Tokens (docs/EDITOR.md, docs/API.md).
- Wähle die Seite oder Datenbank, mit der Whispmind startet: „Als meine Startseite verwenden“ in den Menüs einer Seite
  oder in der Befehlspalette, und „Zurück zu meinem persönlichen Start“, um es rückgängig zu machen. Liegt diese Seite
  im Papierkorb oder ist sie nicht mehr mit dir geteilt, öffnet sich dein persönlicher Start. Gäste haben keine
  Startseite.
- Buttons und Routinen haben zwei neue Schritte. „Personen benachrichtigen“ benachrichtigt die Personen einer
  Personen-Spalte, ausgewählte Personen oder den Besitzer der Routine, sofern sie die Seite sehen können: in der
  Benachrichtigungsliste, auf ihren Geräten und per E-Mail, oder mit „Leise“ nur in der Liste. Eine Person bekommt
  höchstens 30 solche Benachrichtigungen pro Stunde, ein Schritt benachrichtigt höchstens 20 Personen, und nur in der
  App angemeldete Mitglieder können einen einrichten. „An eine Seite anfügen“ hängt Markdown-Text an das Ende einer
  ausgewählten oder der aktuellen Seite an (docs/BUTTONS.md).
- Die Benachrichtigungsliste zeigt diese Mitteilungen mit Titel und Link zu ihrer Seite neben Erwähnungen und Antworten.
  Eine neuere Mitteilung zur selben Sache ersetzt die ältere, und „Später erinnern“ macht aus einem Eintrag zu einer
  Seite eine Erinnerung. Gelesene Mitteilungen verschwinden nach 90 Tagen, und pro Person werden höchstens 500
  aufbewahrt. In „Mein Konto“ gibt es dafür eine E-Mail-Einstellung, die von Anfang an eingeschaltet ist, auch bei
  bestehenden Konten.
- Routinen können vor einem Datum auslösen: Minuten, Stunden, Tage oder Wochen vorher, bis zu einem Jahr, bei Daten ohne
  Uhrzeit zu einer gewählten Tageszeit (anfangs 09:00). „Vorher erinnern…“ im Menü einer Datumsspalte richtet eine
  solche Erinnerung in einem kurzen Formular ein.
- Routinen können laufen, wenn eine Zeile entfernt wird (in den Papierkorb gelegt, auch von einer
  Kalender-Synchronisierung). Ihre Schritte lesen die Zeile, wie sie war. Die Anfrage, die die Zeile entfernt,
  antwortet, sobald sie fertig sind, oder nach 2 Sekunden.
- Routinen können bis zu fünf Bedingungen („Nur wenn“) haben, zur Zeile oder zur Wettervorhersage an einem Ort (sobald
  ein Administrator das Wetter eingeschaltet hat), und können nur die Änderungen von Personen, Formularen, verbundenen
  Diensten, Agenten (API-Tokens und MCP) oder Zeitplänen zählen.
- Routinen können eine eigene Zeitzone haben. Schritte können `{{row.<column id>}}` lesen und mit einer Wetterbedingung
  `{{weather.summary}}`, `{{weather.max}}` und andere. Zeitpläne und wiederkehrende Vorlagen bieten „Vierteljährlich“
  und „Jährlich“.
- „Jetzt ausführen“ für Routinen zu festen Zeiten oder nur von Hand und „Erneut ausführen“ für einen fehlgeschlagenen
  oder übersprungenen Lauf (`POST /api/automations/:id/run`, 6 pro Minute, nicht für API-Tokens; die Antwort enthält die
  Automation und in `run` den gestarteten Lauf, `{ "id" }` oder `null`). Beides kann nur die Person, als die die Routine
  läuft.
- Spalten können einen Standardwert für neue Zeilen haben: einen Wert bei Text, Zahl, Währung, Prozent, Auswahl,
  Mehrfachauswahl, Status, Kontrollkästchen, Link, E-Mail und Telefon, die Person, die die Zeile hinzufügt, bei
  Personen-Spalten, heute oder bis zu 365 Tage später bei Datumsspalten. Er füllt auch Zeilen aus Formularen, Buttons,
  Routinen, wiederkehrenden Vorlagen, der API, MCP und Plugins, aber nicht aus CSV- und Notion-Importen oder der
  Desktop-Synchronisierung. Ein angegebener Wert oder einer der Zeilenvorlage geht vor. Eine Spalte, die eindeutig sein
  muss, kann keinen haben (400 `default_unique`; docs/DATABASES.md).
- Vorlagen, Vorlagendateien und Kopien von Seiten bringen die Routinen ihrer Datenbanken mit, die die kopierende Person
  ändern darf. Sie werden pausiert hinzugefügt und gehören dieser Person; nur eine fertige Vorlage, die in der App
  verwendet wird, lässt die eingeschalteten an, außer denen mit einem KI-Schritt. Die Galerie sagt, wie viele pausiert
  hinzugefügt wurden und wie viele zurückblieben. Was ein Gast mitbringt, kann ein Mitglied übernehmen, das die
  Datenbank bearbeiten kann. `POST /api/gallery/use` und `POST /api/gallery/import` nehmen eine `timeZone` für ihre
  Zeitpläne an und antworten, wie viele Automationen hinzugefügt (`added`), pausiert (`paused`) und zurückgelassen
  (`left`) wurden; die erste nimmt auch `automations: "paused"` an.
- Der Block „Datenbankzeilen“ kann nach dem Titel jeder Zeile bis zu drei weitere Spalten zeigen (`properties` in den
  Werkzeugen und der API für Dashboard-Widgets).
- In einer Tabelle gehen die Pfeiltasten von Zelle zu Zelle, mit Strg oder Cmd bis an den Rand der Tabelle, und Pos1 und
  Ende zur ersten und letzten Zelle der Zeile. Enter oder F2 bearbeitet eine Zelle; Enter speichert dann, und Escape
  bringt den alten Wert zurück. Was du auf einer Zelle vom Typ Titel, Text, Zahl, Währung, Prozent, Link, E-Mail oder
  Telefon tippst, ersetzt ihren Wert, und nach dem Speichern lässt sich das nicht rückgängig machen; auf einer Zelle vom
  Typ Auswahl, Mehrfachauswahl oder Status sucht es in ihren Optionen. Leertaste oder Enter hakt ein Kontrollkästchen an
  und drückt einen Button (docs/DATABASES.md).
- Ein Suchfeld hinter der Lupe in der Leiste über einer Datenbank filtert die Zeilen der Ansicht, während du tippst,
  zusätzlich zu ihren Filtern und Sortierungen und in jeder Darstellung. Es sucht im Titel, in Text-, Link-, E-Mail- und
  Telefonspalten und in den Namen der gewählten Optionen, auch in Spalten, die die Ansicht ausblendet; jedes Wort muss
  vorkommen, Großschreibung und Akzente spielen keine Rolle. Eine verknüpfte Ansicht mit begrenzter Zeilenzahl wird über
  alle ihre Zeilen durchsucht. Die Suche wird nicht mit der Ansicht gespeichert, und niemand sonst sieht sie. Auf
  Telefonen steht die Lupe neben „Filter“ und „Sortieren“; öffentliche Seiten haben kein Suchfeld (docs/DATABASES.md).
- Die Optionen einer Spalte vom Typ Auswahl, Mehrfachauswahl oder Status lassen sich ordnen: mit Pfeilen in den
  Einstellungen der Spalte, auch auf dem Telefon, oder durch Ziehen mit der Maus, dort und im Optionsmenü einer Zelle.
  Die Reihenfolge ist für alle dieselbe und zeigt sich in den Menüs der Zellen, in den Gruppen von Boards und Tabellen,
  in Filtern und in Diagrammen. Jede Zelle behält ihre Option, und eine Statusoption bleibt in ihrer Kategorie
  (docs/DATABASES.md).
- CalDAV-Kalender 1.2.1: Einem Kalender kann über seine Adresse (einen .ics-Link) gefolgt werden, nur lesend und ohne
  CalDAV-Konto. Er wird alle 15 Minuten in eine Datenbank gelesen: Ein neuer Termin wird zu einer Zeile, ein geänderter
  aktualisiert sie, und ein entfernter oder abgesagter schickt sie in den Papierkorb. Die Adresse wird verschlüsselt
  gespeichert. Die Einstellung „Server im lokalen Netzwerk erlauben“ entscheidet jetzt auch, ob Personen solche Adressen
  im lokalen Netzwerk oder über einfaches `http://` eingeben dürfen (docs/CALDAV.md).
- KI-Assistent 1.12.2: Unterhaltungen werden auf dem Server gespeichert, nur für ihren Verfasser sichtbar, und lassen
  sich auf jedem Gerät unter „Verlauf“ fortsetzen, umbenennen und löschen. Eine Unterhaltung zu einer Seite ist
  ausgeblendet, solange ihr Verfasser die Seite nicht lesen kann, und wird mit der Seite gelöscht. Administratoren
  können das abschalten („Unterhaltungen speichern“) oder alte löschen lassen („Unterhaltungen löschen nach (Tagen)“;
  docs/AI_ASSISTANT.md).
- KI-Assistent: Der Chat öffnet sich auf jedem Bildschirm, auch bei Datenbanken, und kann verbreitert werden oder das
  Fenster füllen. Antworten, auch die des Auswahlmenüs, werden als formatierter Text mit Tabellen und Code gezeigt, und
  ein Link auf eine andere Website fragt vor dem Öffnen. Eine Antwort wird weitergeschrieben, wenn der Chat geschlossen
  ist, und ein Punkt auf der Schaltfläche zeigt, wenn eine da ist.
- KI-Assistent: Fragen dazu, was in Datenbanken steht („Welche Zahlungen sind noch offen, und wie hoch ist ihre
  Summe?“), werden aus den Zeilen von bis zu drei Datenbanken beantwortet, gelesen mit deinen Rechten in diesem Moment,
  mit Anzahlen und Summen, die Whispmind ausrechnet. Diese Zeilen werden mit der Frage an den KI-Dienst gesendet.
- KI-Assistent: Fragen zu Whispmind selbst werden aus einer eingebauten Hilfe beantwortet, in den fünf Sprachen der
  Oberfläche, und nennen sie als „Hilfe“.
- KI-Assistent: ein Denkaufwand für das Auswahlmenü, den Chat und KI-Ausführungen, von „Standard des Dienstes“ über Aus,
  Niedrig, Mittel und Hoch bis Maximal, jedem Dienst in seinen eigenen Begriffen mitgeteilt. In einer Unterhaltung
  können Personen Schnell, Gründlich oder Maximal wählen, bis zum höchsten Aufwand, den Administratoren erlauben
  (anfangs Hoch). Während das Modell denkt, zeigen Fenster und Chat „Denkt nach…“ mit der gewarteten Zeit.
- KI-Assistent: „Anfragen pro Tag für den ganzen Server“ begrenzt alle Personen und Verwendungen zusammen (0, der
  Standard, für keine Grenze).
- KI-Ausführungen, sobald ein Administrator sie unter dem neuen Administration › KI einschaltet: Mit „In Schritten
  arbeiten“ plant der Chat eine längere Frage, liest die nötigen Seiten, Datenbanken und Hilfetexte, schreibt eine
  Antwort mit nummerierten Quellen und prüft und korrigiert sie dann. Eine Karte zeigt vor dem Start die Schritte, die
  höchste Zahl der Modellaufrufe und was gelesen werden darf. Die Ausführung arbeitet auf dem Server, die App kann also
  geschlossen werden, und übersteht einen Neustart. Grenzen am Anfang: 10 Ausführungen pro Tag und Person, 12
  Modellaufrufe und 20 Minuten Arbeit pro Ausführung, eine Ausführung zugleich auf dem Server. Was eine Ausführung
  gelesen hat, wird 7 Tage aufbewahrt (docs/AI_ASSISTANT.md).
- Eine Ausführung kann Änderungen vorschlagen: eine neue Seite, Text für eine Seite, bis zu 20 neue Zeilen, geänderte
  Zellen oder eine fertige Vorlage. Nichts wird geschrieben, bevor die fragende Person es übernimmt, mit den Rechten,
  die sie dann hat, und eine Änderung, die einen Wert ersetzen oder leeren würde, muss vorher angesehen werden.
- Ausführungen können im Web suchen, sobald Administratoren es erlauben: mit einem eigenen SearXNG-Server oder mit Brave
  Search oder DeepSeek Search und deinem Schlüssel, eingestellt in den Einstellungen des Plugins. Der Server liest die
  gefundenen öffentlichen Seiten selbst, innerhalb von Listen erlaubter und abgelehnter Domains, und nie eine Seite im
  lokalen Netzwerk. Ausführungen von Gästen suchen nie im Web.
- Die Schritte einer Routine können mit „Die KI fragen“ beginnen, sobald KI-Ausführungen und KI in Routinen beide an
  sind. Er folgt den Anweisungen ihres Besitzers, liest, was dieser erlaubt, und gibt den folgenden Schritten einen Text
  oder benannte Werte, oder fügt einer Datenbank bis zu 10 Zeilen hinzu. Mitglieder richten ihn in der App ein, nie
  Gäste oder API-Tokens (docs/BUTTONS.md).
- Eine Routine, deren KI-Schritt ausgewählte Seiten oder Datenbanken, eine Ansicht oder alles liest, was du lesen
  kannst, wird immer geprüft, außer wenn ihr Ergebnis nur an ihren Besitzer geht: Die KI sieht den Entwurf durch und
  korrigiert ihn. Das braucht zwei bis vier Modellaufrufe. Findet die Prüfung im Gelesenen Text, der sich an eine KI
  richtet, oder ist sie nicht möglich, wartet das Ergebnis auf das OK des Besitzers. Eine Routine, die nur ihre eigene
  Zeile oder das Web liest, wird nicht geprüft: Schalte „Mich vorher fragen“ ein, um ihr Ergebnis anzusehen, bevor etwas
  geschrieben wird.
- Was die KI geschrieben hat, wird nur dem Besitzer der Routine gesendet. Ein Schritt, der es an andere sendet, lässt
  sich nicht speichern: Schreib den Text für die anderen selbst oder nimm `{{result}}`. Auch Titel einer neuen Seite
  kann es nicht sein.
- Nimmt eine Benachrichtigung einer Routine die Antwort der KI (`{{ai.…}}`) in ihren Titel oder Text auf, erreicht sie
  den Besitzer der Routine auch dann, wenn seine eigene Änderung die Routine ausgelöst hat.
- Können andere das Ergebnis sehen, bekommt ein KI-Schritt, der mit seiner eigenen Zeile oder mit einer Ansicht einer
  Datenbank arbeitet, keine Titel und Werte aus anderen Datenbanken und keine synchronisierten Blöcke anderer Seiten.
  Solche Werte bestimmen auch nicht, welche Zeilen einer Ansicht er bekommt und in welcher Reihenfolge: Eine Ansicht,
  die nach einem solchen Wert filtert, liefert keine Zeilen, und eine Sortierung danach wirkt nicht.
- Mein Konto › KI-Aktivität listet deine eigenen KI-Ausführungen auf, um sie anzuhalten oder zu löschen. Administration
  › KI enthält die Schalter und Grenzen und listet die Ausführungen aller ohne ihren Text auf. Ihre Routen liegen unter
  `/api/ai` und `/api/admin/ai` und sind für API-Tokens gesperrt.
- Das Aktivitätsprotokoll hat zwei neue Filter: „Routinen“ (angelegt, geändert, ein- oder ausgeschaltet, gelöscht, nach
  Fehlern pausiert) und „KI-Ausführungen“ (gestartet, beendet, von einem Administrator angehalten, ein Vorschlag
  übernommen). Was gefragt oder geantwortet wurde, steht nie im Protokoll.
- Android-App: „Server wechseln“ führt zurück zur Liste der Server, aus der Seitenleiste, unter der Karte der
  Anmeldeseite und aus der Befehlspalette. Bei ungespeicherten Änderungen, etwa in einer Routine, wird vorher
  nachgefragt (docs/DESKTOP.md).
- Android-App: Ein Server, dessen HTTPS-Zertifikat von deiner eigenen Zertifizierungsstelle stammt, lässt sich
  hinzufügen, und die App vertraut den Zertifizierungsstellen, die auf dem Gerät hinzugefügt wurden. Kennt ihre
  eigene Prüfung die Stelle nicht, warnt sie dich und speichert den Server erst beim zweiten Drücken; die Webansicht
  von Android prüft das Zertifikat bei jedem Öffnen des Servers. Was es bedeutet, solchen Stellen zu vertrauen, steht in
  docs/DESKTOP.md.
- MCP: `create_database_automation` und `update_database_automation` nehmen die Auslöser für entfernte Zeilen, für
  geänderte Zeilen und für einen Start von Hand an, die Zeit vor einem Datum, wessen Änderungen zählen, `conditions` und
  `timeZone`; `create_database_property` und `update_database_property` nehmen einen Standardwert an; `use_template`
  sagt, wie viele Automationen es hinzugefügt, pausiert und zurückgelassen hat, hier immer pausiert (docs/MCP.md).
- MCP und API: `query_database`, `aggregate_database` und `POST /api/databases/:id/query` nehmen `search` an, bis zu
  200 Zeichen, und behalten damit die Zeilen, die das Suchfeld einer Ansicht finden würde (docs/MCP.md, docs/API.md).
- MCP: `upload_attachment` nimmt auch Audiodateien an (MP3, M4A, AAC, Ogg, WAV, WebM und FLAC), bis zu 1 MiB, und prüft
  an ihren ersten Bytes, ob sie vom angegebenen Typ sind (docs/MCP.md).
- API: `optionOrder` bei `PATCH /api/databases/:id/properties/:propId` ändert nur die Reihenfolge der Optionen einer
  Spalte und entfernt nie eine (docs/API.md).
- API: `POST /api/databases/:id/rows` nimmt `today` an, den Tag, von dem an Standarddaten zählen, und die Antworten auf
  das Hinzufügen, Ändern oder Kopieren einer Zeile sagen `automationsRan`, wenn Schritte von Routinen gelaufen sind, da
  sich dann auch andere Zeilen geändert haben können (docs/API.md).
- Plugins können neue Funktionen des Hosts nutzen: `ui.Markdown`, `ui.copyText` und `ui.ai`, um Text zu zeigen, ihn zu
  kopieren und KI-Ausführungen zu zeigen; `records` für kleine Datensätze pro Person in der Datenbank; `pages.exists`
  und `pages.within`; `content.databases`, `content.databasesOn` und `content.rows`, um Zeilen als Text zu lesen;
  `ai.provide`, `ai.runs` und `ai.fence`; und `signal` in `net.request`. Ein Panel (`registerPagePanel`) kann
  `resizable` sein, ein `badge` haben und auf jedem Bildschirm erscheinen (`scope: "app"`), eine Zahleneinstellung kann
  `min` und `max` haben, und Fehler bringen ihre `details` mit (docs/PLUGINS.md).

### Changed

- Automationen heißen jetzt überall in der App Routinen (docs/ROUTINES.md). Deine laufen weiter wie bisher, mit den
  Änderungen unten. Die API, die MCP-Werkzeuge und die Vorlagendateien behalten den Namen `automation`.
- Nur die Person, als die eine Routine läuft, kann sie einschalten oder von Hand ausführen; Administratoren können es
  nicht für sie tun. Andere, die die Datenbank bearbeiten können, können sie weiterhin pausieren. Wer die Routine einer
  anderen Person speichert, übernimmt sie wie bisher: Sie läuft dann als du, und neu ist, dass nur du sie ändern darfst,
  bis du es anders bestimmst.
- Eine neue Routine kann nur ihr Besitzer ändern, ob sie in der App, mit einem API-Token oder von einem Agenten angelegt
  wurde, bis er sie für alle freigibt, die die Datenbank bearbeiten können. Vorher gespeicherte können diese Personen
  weiterhin ändern.
- API: Eine neue Automation, die die KI fragt, andere als ihren Besitzer benachrichtigt oder einen Webhook aufruft, ist
  zunächst aus, wenn die Anfrage nichts zu `enabled` sagt. Skripte, die eine mit einem Webhook anlegen, müssen
  `"enabled": true` senden, damit sie gleich läuft. Ein `PUT` ohne `enabled` lässt es, wie es war.
- Warum ein Lauf fehlgeschlagen ist, erfährt nur der Besitzer der Routine. Alle anderen, auch Skripte und Agenten, sehen
  in Codes und Zahlen, wie er ausging (`error` und `note` sind für sie `null`), und diese Texte werden gelöscht, wenn
  jemand die Routine übernimmt.
- Wer eine Routine nicht ändern darf, sieht ihren Namen, ob sie an ist, welche Art von Auslöser sie hat und wie ihre
  Läufe ausgingen, aber nicht mehr die Einzelheiten des Auslösers, die Bedingungen und die Schritte.
- Grenzen: Eine Routine startet höchstens 200 Läufe in 24 Stunden, und 60 in einer Stunde, wenn Änderungen in einer
  Datenbank sie auslösen; die erste Synchronisierung eines großen Kalenders lässt sie also nicht mehr für jeden Eintrag
  laufen. Eine Person kann 100 Routinen haben, übernommene eingerechnet; wer mehr hat, etwa durch Kopien, kann keine
  weitere einschalten.
- Die Nachricht einer Routine ohne Zeile führt zu der Seite oder Datenbank, in die sie geschrieben hat, und nur wer
  diese öffnen kann, bekommt sie.
- Das Ergebnis einer Formel im Text eines Schritts wird eingesetzt, wie es ist: Eine Variable, die in einer Zelle steht,
  wird nicht mehr ausgefüllt.
- `fromTimestamp()` mit einer Zahl, die kein Zeitpunkt ist, ergibt einen Fehler statt eines leeren Werts.
- Ein Button oder eine Routine, deren Schritt einen Wert aus einer anderen Datenbank nimmt, scheitert jetzt, bevor
  dieser Schritt etwas schreibt, wenn nicht alle, die den Ort des Buttons oder der Routine öffnen können, auch diese
  Datenbank öffnen können; bei einem Schritt, der schreibt oder andere benachrichtigt, müssen das auch alle können, die
  öffnen können, wohin er schreibt, oder die Zeile, für die er läuft. Nur die Person, in deren Namen er läuft, erfährt,
  welche Datenbank freizugeben ist. Eine Routine oder ein Button ist nicht betroffen, wenn alle Schritte nur diese
  Person benachrichtigen.
- Mitteilungen, dass eine Routine fehlgeschlagen ist oder pausiert wurde, öffnen ihren Verlauf und zählen zu den 30
  Benachrichtigungen, die eine Person pro Stunde bekommt.
- Eine Routine öffnet sich in einem kompakten Dialog statt im Fenster der Automationen: ein Satz, der sagt, was sie tut,
  und eine Zeile für jede Einstellung, von denen eine zugleich offen ist. Eine Zeile sagt, was noch fehlt, ein
  abgelehntes Speichern öffnet die Zeile, um die es geht, und das Verlassen mit ungespeicherten Änderungen fragt vorher
  nach, auch über einen Link oder „Zurück“ im Browser. In den Routinen einer Datenbank führen „Zurück“, Escape und
  „Abbrechen“ zur Liste.
- Auf Smartphones liegen die Werkzeuge einer Datenbank außer Suche, Filter und Sortieren hinter „Mehr“ und verschwinden
  nicht mehr seitlich aus dem Bild, die Kurzbefehle der Seitenleiste erscheinen als Raster mit ihren Namen, und die
  Schaltflächen der Rückfragen der App, etwa vor dem Löschen, sind groß genug zum Antippen.
- KI-Assistent auf Smartphones: Der Chat füllt den Bildschirm, seine Schaltflächen sind größer, und wenn du von dort
  eine Seite öffnest, schließt er sich, damit sie zu sehen ist. Auf jedem Bildschirm klappt der Hinweis, was wohin
  gesendet wird, nach deiner ersten Frage hinter eine Schaltfläche; Warnungen bleiben sichtbar.
- KI-Assistent: Von Claude-Modellen wird kein niedriger Aufwand mehr verlangt. Mit „Standard des Dienstes“ entscheidet
  das Modell, was langsamer sein und mehr kosten kann. Um beim Auswahlmenü die Geschwindigkeit von 6.1.0 zu behalten,
  wähle Niedrig unter „Denkaufwand: Menü der Auswahl“.
- KI-Assistent: Eine Ratenbegrenzung und ein aufgebrauchtes Kontingent oder Guthaben bekommen verschiedene Meldungen,
  mit der Wartezeit, wenn der Dienst sie nennt. Die Zahleneinstellungen lehnen eine längste Dauer außerhalb von 10 bis
  3.600 Sekunden und negative Zahlen ab.
- Routinen laufen durch eine Warteschlange, und jeder Lauf erscheint sofort im Verlauf, erst als wartend, dann als
  laufend. Die, die einen Webhook aufrufen, das Wetter prüfen oder die KI fragen, haben eine eigene Schlange, in der
  höchstens 20 Läufe warten; weitere werden übersprungen, weil zu viele warten. Läufe, die beim Anhalten des Servers
  noch warten, laufen nach dem Neustart, solche, deren KI gerade arbeitet, gehen weiter, und mitten in ihren Schritten
  abgebrochene werden als fehlgeschlagen festgehalten.
- Eine Routine, die fünfmal in Folge fehlschlägt, wird pausiert, und die Person, als die sie läuft, erfährt es, ebenso
  beim ersten Fehler nach einem gelungenen Lauf. Eine Routine, die innerhalb einer Stunde schon sechsmal für dieselbe
  Zeile lief, wird übersprungen, was Schleifen beendet.
- `{{today}}` und `{{now}}` folgen in Routinen zu festen Zeiten der Zeitzone des Zeitplans. Bisher folgten sie der des
  Servers, wie es `{{= today()}}` in einer Formel weiterhin tut.
- Eine Routine, die auf eine Auswahl- oder Statusoption wartet, arbeitet weiter, wenn die Option umbenannt wird: Die
  Option wird mit ihrer Kennung gespeichert. Die aus 6.1.0 enthalten den Namen, bis sie erneut gespeichert werden.
- Das Umbenennen einer Spalte aktualisiert auch die Schritte der Routinen und Button-Spalten der Datenbank, die sie
  nennen, in `prop()` und in `{{row.<column name>}}`, auch wenn die Umbenennung über die Desktop-Synchronisierung kommt
  (docs/BUTTONS.md).
- Läufe von Routinen werden höchstens 400 Tage aufbewahrt. Die Läufe in der API haben `id`, `aiRunId`, `reason` und
  `note`, und ihr `status` kann auch `queued`, `running`, `waiting` oder `held` sein. `PUT /api/automations/:id` behält
  die Bedingungen und die Zeitzone, die eine Anfrage weglässt.
- Erinnerungen, die mehr als einen Tag früher fällig wurden, während der Server angehalten war, gehen nicht mehr
  verloren: Jede Person bekommt eine Benachrichtigung, die sie nennt, und sie bleiben als fällig aufgeführt. Bei einem
  Gerät, das eine Benachrichtigung nicht annimmt, wird es innerhalb von zehn Minuten noch dreimal versucht.
- „Anstehende Termine“ zeigt keine Zeilen mehr, deren Status zur Gruppe „Erledigt“ gehört, und hält Namen in einer
  schmalen Spalte lesbar.
- Plugin-Panels (die runden Schaltflächen unten rechts) gehören zur App und nicht mehr zu jeder Seite: Sie bleiben
  benutzbar, während eine Zeile neben der Seite offen ist, und ihre Benutzung schließt sie nicht mehr.
- Die Ablehnung eines Werts, der eindeutig sein muss, nennt die Spalten und die Zeile in der Sprache des Lesers. Die API
  nennt die Kennungen in `details` (`constraintId`, `propertyIds`, `row`) statt in der Meldung, und die MCP-Werkzeuge
  fügen sie ihrer hinzu.
- Zu viele Anfragen in kurzer Zeit werden in der Sprache der Person beantwortet, mit dem Code `too_many_requests` statt
  `request_error`.
- `GET /api/home` gibt auch `personalPageId` und `custom` zurück, `PUT /api/home` legt die Startseite fest, und
  `GET /api/buttons/webhook-policy` sagt auch, ob das Wetter an ist (`weather`).
- Der Import eines Datenbankexports prüft dessen Spalteneinstellungen: Unbekannte werden weggelassen, und unlesbare
  verhindern den Import.
- Dialoge behalten den Tastaturfokus, solange sie offen sind, und geben ihn beim Schließen dorthin zurück, wo er war.
- Wird eine Seite mit einer Person geteilt, werden die Mitglieder eines Bereichs geändert oder wird ein Konto geändert
  oder deaktiviert, verbinden sich nicht mehr die geöffneten Seiten aller kurz neu, sondern nur noch die der betroffenen
  Personen.
- Eine Tabellenspalte, die du mit Maus oder Stift an ihrer Kopfzeile verschiebst, hebt sich jetzt mit ihren Zellen ab
  und folgt dem Zeiger, während die anderen Spalten zur Seite rücken und zeigen, wo sie landen wird. Nahe am Rand
  scrollt die Tabelle mit, und Escape bringt die Spalte zurück. Nichts gleitet, wenn das System weniger Bewegung
  verlangt (docs/DATABASES.md).
- Im Optionsmenü einer Zelle gehen die Pfeiltasten durch die Optionen bis zu „… erstellen“, und Enter nimmt die
  hervorgehobene. Hast du einen Teil eines Namens getippt, nimmt Enter jetzt die erste Option, die ihn enthält; bisher
  legte Enter eine Option mit dem getippten Namen an. Für einen neuen Namen, den eine vorhandene Option enthält, drücke
  Pfeil nach oben und Enter oder klicke auf „… erstellen“. In einer Zelle vom Typ Auswahl oder Status schließt Enter
  auch das Menü und behält die schon gewählte Option, statt wie bisher die Zelle zu leeren. Eine Mehrfachauswahl listet
  die schon gewählten Optionen zuerst auf. Das Suchfeld prüft die Rechtschreibung nicht mehr, korrigiert nicht und
  schreibt nicht von selbst groß, und am Computer bleibt es an der Zelle, wenn sich das Menü über ihr öffnet, auch im
  Menü einer Relation (docs/DATABASES.md).
- Die Administration zeigt immer nur einen Bereich, jeden unter einer eigenen Adresse (`/admin/sso`, `/admin/backups`…),
  die du als Lesezeichen speichern oder einem anderen Administrator schicken kannst. `/admin` öffnet Benutzer, frühere
  Links wie `/admin#sso` führen zu ihrem Bereich, und was du in einem Bereich eingegeben hast, ist noch da, wenn du aus
  einem anderen zurückkommst. Der Test des Single Sign-on kehrt zum Bereich SSO zurück (docs/DEPLOYMENT.md).
- Sind die Tabs der geöffneten Seiten eingeschaltet, merkt sich ein Tab den Bereich der Administration oder die Routine,
  die er zeigt, und ein angehefteter Tab bleibt in Administration oder in Routinen, während du dich darin bewegst.
- Eine Audiodatei, die mit `?insert=true` (`POST /api/pages/:id/attachments`) oder `insertIntoPage`
  (`upload_attachment`, `create_upload_url`, `POST /api/pages/:id/upload-urls`) hochgeladen wird, kommt als Audioblock
  in die Seite, der sie abspielt, und nicht mehr als Link (docs/API.md, docs/MCP.md).
- Öffnet sich ein Server nach 8 Sekunden noch immer, nennen die Desktop-App und die Android-App neben „Anderen Server
  wählen“ die wahrscheinlichen Gründe. Nach einem Server, der nicht antwortet, sagt die Android-App außerdem, wo ihr der
  Zugriff auf das Heimnetz erlaubt wird, was ab Android 17 nötig ist (docs/DESKTOP.md).
- Der Build der Android-App bricht ab, wenn das Android-NDK älter als r28 ist, richtet die signierte `.apk` für Geräte
  mit 16-KB-Speicherseiten aus und prüft die fertige `.apk` (Paket, Berechtigungen, Netzwerkeinstellungen, Ausrichtung),
  bevor sie behalten wird (docs/DESKTOP.md).

### Fixed

- Eine Routine, deren Auslöser oder Schritt diese Version nicht lesen kann, etwa eine aus einer späteren Version,
  verhindert nicht mehr, dass die ganze Liste geladen wird. Sie wird als unlesbar gezeigt, und Speichern entfernt den
  Schritt nie unbemerkt.
- Eine Routine, die durch eine Anfrage mit einem API-Token ausgelöst wird, läuft mit den Rechten ihres Besitzers und
  scheitert nicht mehr außerhalb der Bereiche des Tokens.
- Kann eine Routine nicht laufen, weil ihr Besitzer die Datenbank nicht mehr bearbeiten darf oder kein Konto mehr hat,
  steht der Grund in der Benachrichtigung und im Verlauf jetzt in der Sprache des Besitzers statt immer auf Englisch.
- In einer verknüpften Ansicht wird Personen, die die Datenbank nur lesen können, keine neue Routine mehr angeboten, die
  sie nicht speichern könnten.
- KI-Assistent: Ein Reverse-Proxy bricht eine Antwort nicht mehr ab, während das Modell lange nachdenkt: Der Server
  sendet bis zum ersten Wort alle 10 Sekunden ein kurzes Zeichen.
- KI-Assistent: Antworten der Reasoning-Modelle von Mistral, die in Teilen ankommen, werden richtig gelesen.
- KI-Assistent: „Kopieren“ unter einer Antwort funktioniert auf Servern, die unter einer einfachen `http://`-Adresse
  geöffnet werden, und kleiner grauer Text ist im dunklen Design lesbar.
- KI-Assistent: Auf Spanisch passt der Hinweis im Eingabefeld des Chats auf einen Handybildschirm.
- Eine Routine, die auf eine Person in einer Personen-Spalte wartet, löst aus, wenn diese Person in die Zelle kommt,
  auch neben anderen. Der Name einer Person hat sie nie ausgelöst.
- Zeilen, die eine Routine direkt nach einer Änderung hinzufügt oder ändert, erscheinen in der Tabelle, ohne dass die
  Seite neu geladen wird.
- Daten und feste Zeiten von Routinen lösen nicht mehr zur falschen Zeit aus, wenn die Uhr des Servers nachgeht, wie bei
  einem kleinen Board ohne Uhrenbatterie. Routinen und Erinnerungen warten, bis sie stimmt, höchstens 30 Minuten, und
  der Server hält es in seinem Protokoll fest.
- Ein Kontrollkästchen eines öffentlichen Datenbankformulars, das der Besucher nicht angekreuzt hat, wird als nicht
  angekreuzt gespeichert, auch wenn die Zeilenvorlage es ankreuzt.
- Benachrichtigungen zu Erinnerungen zeigen nicht mehr die interne Kennung des eigenen Symbols einer Seite, und die App
  sagt es, wenn das Erledigen einer Erinnerung oder das Ändern einer E-Mail-Einstellung fehlschlägt.
- Der graue Text auf der Seite „Benachrichtigungen“ ist im dunklen Design besser lesbar.
- Das Aktivitätsprotokoll nennt bei einer Datei, die Whispmind von selbst gelöscht hat, „Automatisch“ statt „Unbekannte
  Person“.
- Im Editor von Buttons und Routinen lassen sich Variablen mit der Tastatur einfügen.
- Im Editor von Buttons und Routinen wird eine Formel- oder Rollup-Spalte jetzt als Wert angeboten, den eine Formel
  berechnet. Bisher kam ihr Wert immer leer heraus.
- Ein Schritt, der eine Seite erstellt, lässt keine leere Seite mehr zurück, wenn eine Formel in ihrem Inhalt scheitert.
- Eine Formel, deren Datum außerhalb des möglichen Bereichs liegt, verhindert nicht mehr, dass sich die ganze Datenbank
  öffnen lässt, und zeigt nicht mehr `NaN-NaN-NaN`, auch nicht bei einem Datum ohne Uhrzeit: Der Fehler steht in ihrer
  Zelle, und ein Schritt, der den Wert braucht, scheitert.
- Ein Dialog, der höher als das Fenster ist, lässt sich scrollen, sodass seine letzten Schaltflächen erreichbar sind,
  und einer, der aus dem Menü einer Spalte geöffnet wird, deckt das ganze Fenster ab.
- Ein kleines Menü, das nach dem Öffnen wächst, ragt nicht mehr aus dem Fenster, und die Einstellungen eines Blocks
  „Datenbankzeilen“ bleiben neben dem Block, nachdem du seine Datenbank gewählt hast.
- Die Zahlenfelder des Wiederholungsdialogs und der Plugin-Einstellungen können geleert werden, um eine andere Zahl
  einzugeben, und lange Adressen in der Hilfe einer Einstellung werden auf Smartphones nicht mehr abgeschnitten.
- Filterregeln brechen in schmalen Fenstern um, rote Schaltflächen und Fehlertexte haben im dunklen Design genug
  Kontrast, und deutsche Gruppenüberschriften behalten den Großbuchstaben des Spaltennamens.
- Wird ein Plugin zweimal im selben Moment geändert, läuft keine ältere Kopie mehr weiter, und ein Plugin, das
  ausgeschaltet wird, während es noch anhält, bleibt aus.
- Ein Bildimport hält sein Zeitlimit ein und die Liste der Änderungen mit API-Tokens ihre Reihenfolge, wenn die Uhr des
  Servers gestellt wird.
- In importiertem HTML ist Text, den Word nur für von rechts nach links geschriebene Schriften als fett kennzeichnet,
  nicht mehr fett.
- Eine Übertragung der Desktop-Synchronisierung kann die Titelspalte einer Datenbank nicht mehr löschen und keine zweite
  hinzufügen.
- Seiten, die die Synchronisierung der Desktop-App endgültig löscht, oder über sie eine App mit API-Token, stehen im
  Aktivitätsprotokoll.
- Das Ändern einer Zeile scheitert nicht mehr, wenn in einer Datumszelle oder einer Liste blockierter Zeilen, die über
  die Desktop-Synchronisierung kam, etwas anderes steht, in einer Datenbank, in der das Verschieben einer Zeile auch die
  Zeilen verschiebt, die sie blockiert. Ein Text anstelle des Datums macht die Datumsangaben dieser Zeilen nicht mehr
  unlesbar.
- Die Suche (Strg+K) öffnet sich über einem offenen Dialog, etwa „Schnellnotiz“, statt dahinter, und Escape schließt
  zuerst die Suche.
- In der Suche öffnet die Eingabe- oder Escape-Taste, die ein mit einer Eingabemethode (Japanisch, Chinesisch,
  Koreanisch) getipptes Wort abschließt oder verwirft, kein Ergebnis mehr und schließt auch die Suche nicht mehr.
- Auf Englisch und Deutsch zeigt die Formelhilfe zu `parseDate()` jetzt ein Beispiel, das die Funktion lesen kann.
- Auf Smartphones und Tablets öffnet ein Tippen auf eine Schaltfläche, einen Link oder ein Kontrollkästchen in einem
  Button-, Datei-, Audio-, Video- oder Zeichnungsblock, in einem Widget oder im Fenster unter einer Auswahl nicht mehr
  die Tastatur.
- Mit Finger oder Stift geöffnet, holt ein Menü, das eine Liste zum Auswählen ist, nicht mehr die Tastatur vor die
  Liste: beim Hinzufügen eines Filters, bei den Optionen einer Zelle, den Zeilen oder der Datenbank einer Relation, der
  Datenbank einer verknüpften Ansicht, dem Menü einer Zeile, einer Ansicht oder einer Eigenschaft und der Sprache eines
  Codeblocks. Ein Tippen auf sein Feld holt sie. Mit einer Taste, der Maus oder dem Trackpad geöffnet, ist das Feld wie
  bisher zum Tippen bereit (docs/DATABASES.md).
- Mit Maus oder Trackpad an einem Tablet wird ein Klick in einem Datenbank- oder Kalenderblock einer Seite nicht mehr
  abgefangen; bisher ließ sich Text dort nicht markieren.
- Nach Enter oder Escape im Feld einer Zelle bleibt der Tastaturfokus auf der Zelle, statt verloren zu gehen, in
  Tabellen und auf der Seite einer Zeile, und Enter auf einem Link in einer bearbeitbaren Zelle folgt dem Link, statt
  die Zelle zum Bearbeiten zu öffnen.
- Die Spalten einer verknüpften Ansicht lassen sich auf einer gesperrten Seite nicht mehr ziehen; der Server lehnte die
  neue Reihenfolge dort dann ab.
- Ist der Server nicht zu erreichen, während Spalten einer Tabelle verschoben oder ausgeblendet werden, kehren die
  Spalten mit der Meldung zu ihrem alten Stand zurück, statt eine Änderung zu zeigen, die nie gespeichert wurde.
- Das Rückgängigmachen einer Spaltenumwandlung wird nicht mehr abgelehnt, wenn die Optionen der Spalte nur in eine
  andere Reihenfolge gebracht wurden.
- Eine auf einer Seite gezeigte Datenbank bleibt stehen, wenn der Server nicht zu erreichen ist, statt der Meldung zu
  weichen, sie sei nicht gefunden worden oder nicht mit dir geteilt.
- Zurück und Vorwärts zeigen eine Seite dort, wo du sie verlassen hast, und ein Link öffnet eine Seite an ihrem Anfang.
  Bisher konnte eine Seite weiter unten aufgehen, so weit, wie die Seite davor gescrollt war. Ein Link zu einem Block
  führt weiterhin zu diesem Block.
- Desktop-App unter macOS und Linux: „Server wechseln…“ und „Neu laden“ im Menü sind aus, solange die Liste der Server
  gezeigt wird, wie unter Windows.
- Android-App: Eine Seite bekommt den Platz zwischen Statusleiste, Navigationsleiste und Kameraaussparung und den Platz
  über der Tastatur, solange sie offen ist. Bisher legte die App sie dahinter (docs/DESKTOP.md).
- Android-App: Sie hat jetzt die Berechtigung für Geräte in der Nähe, ohne die eine App ab Android 17 keinen Server im
  Heimnetz erreicht, und fragt beim Start danach. Auf früheren Android-Versionen wird nichts gefragt (docs/DESKTOP.md).
- Liegen angehängte Dateien in einem Bucket, bleibt der Server nicht mehr stehen, wenn der Bucket beim Export einer
  Seite, eines Bereichs oder einer Datenbank nicht erreichbar ist oder wenn die Verbindung abbricht, während er eine
  Datei holt, um ihren Text zu lesen.
- Eine Seite oder Datenbank lässt sich jetzt auch exportieren, wenn an der Stelle, an der ihr langer Titel für den
  Dateinamen gekürzt wird, ein Emoji steht, und ein langer Dateiname wird nicht mehr mitten in einem Emoji gekürzt, was
  an seinem Ende ein unlesbares Zeichen hinterließ.
- Eine offene Seite zeigt jetzt, wenn der Zugriff auf sie oder die Anmeldung geendet hat, und nimmt keine Eingaben mehr
  an: Sie meldet, dass die Seite nicht gefunden wurde, wird schreibgeschützt oder führt zur Anmeldung. Vorher sah sie
  weiter bearbeitbar aus, mit „Wird gespeichert…“ oder „Offline“ darüber, obwohl nichts Getipptes mehr gespeichert
  wurde.
- Nach dem Sperren oder Entsperren einer Seite sind alle, die sie offen haben, nach ein bis zwei Sekunden wieder
  verbunden. Vorher konnte ein offener Editor bis zu einer halben Minute ohne Verbindung bleiben, und was nach dem
  Entsperren getippt wurde, war erst dann gespeichert und für andere zu sehen.
- Die Ordner eines Exports lassen sich unter Windows auch dann entpacken, wenn der Titel einer Seite lang ist: Ein
  gekürzter Name endet nicht mehr mit einem Punkt oder einem Leerzeichen. Bisher konnten die Unterseiten in einem
  solchen Ordner fehlen, oder das Entpacken brach dort ab.
- Bricht das Leeren oder Löschen eines Bereichs auf halbem Weg ab, werden die schon gelöschten Seiten bei allen
  geschlossen, die sie offen haben. Bisher blieb eine solche Seite offen und sah gespeichert aus, obwohl nichts behalten
  wurde, was darin getippt wurde. Auch Zeilen, die zusammen aus einer Tabelle gelöscht werden, und die Seiten eines
  rückgängig gemachten Imports werden jetzt so geschlossen.
- Was in einer Seite getippt wurde, wird auch dann gespeichert, wenn die Person, die zuletzt getippt hat, gleich danach
  ihr Konto löscht. Bisher konnten die letzten Worte aller auf der Seite fehlen, wenn niemand weitertippte. Ein Datum,
  das jemanden erinnern sollte, dessen Konto es nicht mehr gibt, verhindert keine neuen Versionen im Seitenverlauf mehr
  und lässt Änderungen über die API nicht mehr scheitern.
- Kann eine Seite nicht gespeichert werden, etwa weil die Festplatte des Servers kurz voll ist, versucht es der Server
  von selbst erneut, und noch bis zu zehn Minuten lang, nachdem alle die Seite geschlossen haben. Bisher fehlte der Text
  auf der Seite, wenn niemand weitertippte, und stand nur im Seitenverlauf.
- Im Menü einer Personen- oder Dateizelle gehen die Pfeiltasten durch die Personen oder durch die Dateien und ihre
  Schaltflächen, Enter oder die Leertaste wählt, was den Fokus hat, und Escape führt zurück zur Zelle. Bisher blieb der
  Fokus bei offenem Menü auf der Zelle, und weder eine Person noch eine Datei ließ sich mit der Tastatur wählen
  (docs/DATABASES.md).
- Wer in der Zelle einer Tabelle eine Option erstellt, entfernt damit keine Option mehr, die jemand anderes wenige
  Sekunden vorher hinzugefügt hat, und leert auch die Zellen nicht mehr, die sie verwenden. Erstellen zwei Personen
  gleichzeitig eine Option mit demselben Namen, gibt es eine Option, und beide Zellen enthalten sie. Optionen, die in
  den Einstellungen einer Statusspalte hinzugefügt werden, werden genauso gespeichert. API: `addOption` bei
  `PATCH /api/databases/:id/properties/:propId` fügt eine Option hinzu und lässt die anderen, wie sie sind
  (docs/API.md).
- Was du im Optionsmenü einer Zelle nach einem Klick auf eine Option oder auf „… erstellen“ tippst, geht wieder ins
  Suchfeld; bisher ging es verloren. Die Felder für den Namen einer Option nehmen nicht mehr als die 100 Zeichen an, die
  er haben darf; bisher wurde ein längerer Name mit einer technischen Meldung abgelehnt. Ein langes Menü öffnet sich bei
  der schon gewählten Option, und das Häkchen neben einem langen Namen behält seine Größe.
- Hat der Server keinen Platz mehr für eine Version im Seitenverlauf, öffnet sich die Seite trotzdem, und sie bleibt
  nicht mehr im Arbeitsspeicher des Servers, nachdem alle sie geschlossen haben. Diese Version entsteht, wenn die Seite
  wieder geöffnet wird.
- Ein Export lässt sich unter Windows auch dann entpacken, wenn eine Seite wie etwas heißt, das Windows für sich behält,
  etwa „CON“ oder „NUL“: Ihre Datei und ihr Ordner heißen dann „CON_“ oder „NUL_“. Bisher entpackte PowerShell von einem
  solchen Export nichts. Zwei Unterseiten, deren Titel sich nur darin unterscheiden, wie ihre Akzente gespeichert sind,
  bekommen jetzt zwei Namen, die zweite mit „(2)“; bisher behielten manche Programme nur eine davon.
- Wer das Feld einer Zelle verlässt, ohne etwas getippt zu haben, setzt nicht mehr den alten Wert über einen, den jemand
  anderes inzwischen gespeichert hat.
- Was du gerade in einer Zelle tippst, geht nicht mehr verloren, wenn die Änderung von jemand anderem die Zeile aus dem
  Filter der Ansicht oder in eine andere Gruppe bringt: Es wird gespeichert, wenn sich das Feld schließt. Wurde die
  Zeile gelöscht, erscheint eine Fehlermeldung.
- Hakst du bei einer langsamen Verbindung in einer Tabelle oder auf der Seite einer Zeile schnell mehrere Optionen einer
  Zelle an, geht keine mehr verloren, und eine gerade gespeicherte Zelle zeigt dort nicht mehr für einige Sekunden
  wieder ihren alten Wert.
- In einer Tabelle ausgewählte Zeilen sind nicht mehr ausgewählt, sobald die Ansicht sie nicht mehr enthält, sei es nach
  dem Wechsel in eine andere Ansicht, durch einen geänderten Filter oder durch die Änderung von jemand anderem:
  „Löschen“ lässt sie dann in Ruhe. Die Breite, die du einer Spalte in einer Ansicht gibst, erscheint nicht mehr in den
  anderen Ansichten der Datenbank und wird dort nicht mehr gespeichert.
- Nach dem Anmelden öffnet sich jedes Mal die Seite, die aufgerufen wurde, ob mit Passwort, Code aus der
  Authenticator-App oder Passkey. Bisher kam manchmal stattdessen die Startseite.
- Wer sich anmeldet, nachdem jemand im selben Tab auf „Abmelden“ gedrückt hat, landet auf der Startseite. Bisher konnte
  es die Seite sein, die beim Abmelden der anderen Person offen war.
- Kann der Server kurz nicht antworten, bleibt eine offene Seite stehen und kommt von selbst auf den neuesten Stand.
  Eine Seite, die sich gerade nicht laden lässt, sagt das und erscheint, sobald der Server antwortet. Bisher konnte in
  beiden Fällen „Seite nicht gefunden“ stehen, bis die Seite neu geladen wurde.
- Nach dem Anlegen des ersten Kontos auf einem neuen Server öffnet sich jedes Mal der Einrichtungsassistent. Bisher
  konnte stattdessen die Startseite kommen.
- Ein Link zu einem Block einer Seite führt auch dann zu diesem Block, wenn du dich erst anmelden musst, auch mit Single
  Sign-on. Bisher öffnete sich die Seite an ihrem Anfang.

### Security

- Die Schritte eines Buttons oder eines öffentlichen Formulars konnten so geschrieben werden, dass sie einen anderen
  Teil der App erreichten, im Namen der Person, die den Button gedrückt oder das Formular angelegt hatte. Das geht nicht
  mehr. Frühere Versionen sind betroffen.
- Die Adresse eines öffentlichen Links zeigt im Browser-Tab und in der Vorschaukarte nicht mehr den Titel einer Seite,
  die der Link nicht hergibt, etwa einer Unterseite einer allein veröffentlichten Seite, einer Seite im Papierkorb oder
  einer Zeile einer Datenbank, die nicht gezeigt wird. In früheren Versionen konnte, wer die Kennung einer solchen Seite
  kannte, so ihren Titel lesen.
- Ein API-Token kann keine Routine mehr speichern oder einschalten, die über eine Ansicht einer Datenbank außerhalb der
  Bereiche des Tokens rechnet oder deren Formel oder Berechnung über eine Relation einen Wert aus einer solchen
  Datenbank nimmt.
- Formeln (`{{= ...}}`) und Berechnungen (`{{calc…}}`) in den Schritten von Buttons und Routinen verwenden Werte aus
  einer anderen Datenbank nur noch, wenn alle, die den Ort des Buttons oder der Routine öffnen können, auch diese
  Datenbank öffnen können, und bei einem Schritt, der schreibt oder andere benachrichtigt, auch alle, die öffnen können,
  wohin er schreibt, oder die Zeile, für die er läuft. Eine Routine oder ein Button ist nicht betroffen, wenn alle
  Schritte nur die Person benachrichtigen, in deren Namen sie laufen. In früheren Versionen konnte jemand, der eine
  geteilte Datenbank bearbeiten durfte, einen solchen Schritt Werte aus einer privaten Datenbank dorthin schreiben
  lassen, wo er sie lesen konnte.
- Das Einschalten einer Routine mit einem API-Token wird geprüft wie das Speichern: Ihre Schritte müssen in den
  Bereichen des Tokens bleiben.
- Eine Übertragung der Desktop-Synchronisierung kann keine Spalte oder Ansicht einer anderen Datenbank, womöglich aus
  einem anderen Bereich, mehr in die Datenbank verschieben, die sie nennt.
- Auf folgende Arten, die die App der übertragenden Person verweigert, kann eine Übertragung der
  Desktop-Synchronisierung keine Spalte mehr einrichten: eine Relation in eine Datenbank, die sie nicht öffnen kann,
  eine beidseitige Relation in eine, die sie nicht bearbeiten kann, eine andere Datenbank für eine vorhandene Relation
  oder eine Formel, Relation, ein Rollup oder eine Button-Spalte anstelle einer anderen Spalte. In früheren Versionen
  konnten das Bearbeiter eines Bereichs.
- Eine Übertragung der Desktop-Synchronisierung kann keine Seite oder Zeile mehr unter eine Seite oder Datenbank eines
  anderen Bereichs legen. In früheren Versionen konnte so jemand eine Zeile in die Datenbank eines Bereichs einfügen, in
  dem er nicht ist, ihre Spalten lesen und ihre Routinen auslösen.
- Eine beidseitige Relation, die eine Desktop-Synchronisierung sendet, kann nicht mehr dazu dienen, Zeilen oder Spalten
  einer Datenbank zu ändern, die mit ihr nichts zu tun hat, wenn eine Zeile dupliziert, aus einer Vorlage angelegt oder
  geändert wird oder wenn die Spalte gelöscht wird.
- Eine Zelle in falscher Form, die eine Desktop-Synchronisierung sendet, kann nicht mehr verhindern, dass sich eine
  Datenbank für alle öffnen, sortieren oder exportieren lässt; eine solche Zelle gilt als leer.
- Seiten, die eine Desktop-Synchronisierung anlegt oder in den Papierkorb legt, werden der Person zugeschrieben, die
  synchronisiert, egal wen der Computer nennt.
- Markdown-Text (ein Import, die Antwort eines öffentlichen Formulars, die Antwort eines Modells) kann den Server nicht
  mehr mit sehr tiefer Verschachtelung, langen Reihen von Leerzeichen oder sehr breiten Tabellen abstürzen lassen oder
  aufhalten. Zitate, Listen und Aufklapplisten werden bis zu 20 Ebenen tief gelesen, Fett, Kursiv und andere
  Auszeichnungen bis zu 10; was tiefer liegt, bleibt Text.
- Der Import einer HTML-Datei dauert im Verhältnis zu ihrer Größe; eine mit Tausenden nie geschlossener Tags konnte den
  ganzen Server aufhalten. Elemente tiefer als 100 Ebenen werden ohne die umgebenden gelesen, und Tabellen, die in einer
  Datei mehr als 50.000 leere Zellen bräuchten, werden zu Absätzen.
- Adressen eines lokalen NAT64-Netzwerks (`64:ff9b:1::/48`) zählen als lokal, sodass Linkvorschauen, Bildimporte und
  Webhooks sie nicht erreichen, außer das lokale Netzwerk ist erlaubt.
- Die Ersteinrichtung legt nur noch einen Administrator an. In früheren Versionen konnten gleichzeitig gesendete
  Einrichtungsanfragen je ein Administratorkonto anlegen, sodass jemand, der einen neuen Server erreichte, während sein
  Besitzer ihn einrichtete, unbemerkt eines bekommen konnte.
- Single Sign-on nimmt die Adresse einer Person nur noch aus dem `email`-Claim, nicht mehr aus Anmeldenamen wie
  `preferred_username` oder `upn`. In früheren Versionen konnte sich bei einem Anbieter, bei dem man seinen Anmeldenamen
  selbst wählt und der für diese Anmeldung keinen `email`-Claim sendete, jemand die Adresse einer anderen Person als
  Namen geben und sich dann an deren Konto anmelden, wenn es noch nicht verknüpft und das Verknüpfen über die
  E-Mail-Adresse eingeschaltet war, eine an diese Adresse gesendete Einladung nutzen oder die erlaubten Domains umgehen.
  Bereits verknüpfte Konten melden sich weiter an, mit oder ohne Claim; alle anderen brauchen ihn bei der ersten
  Anmeldung (siehe docs/SSO.md). Eine vor dem Update entstandene Verknüpfung bleibt: Wenn man bei deinem Anbieter solche
  Namen wählen kann, sieh im Aktivitätsprotokoll die Anmeldungen und die neuen Konten über SSO durch.
- Eine verbundene App (zum Beispiel ein KI-Assistent), die 90 Tage lang keine Anfrage stellt und ihren Zugang nicht
  erneuert, wird getrennt und muss erneut zugelassen werden; manche Apps müssen dafür eventuell entfernt und neu
  hinzugefügt werden. Dasselbe gilt für einen Computer, dessen Desktop-App mit einem Server verknüpft ist: Hat sie ihn
  90 Tage lang nicht erreicht, muss der Server neu verknüpft werden; nichts, was auf dem Computer geschrieben wurde,
  geht verloren, und es wird gesendet, sobald dieselben Bereiche wieder verknüpft sind. Persönliche API-Tokens sind
  nicht betroffen. In früheren Versionen ließ sich eine solche Verbindung unbegrenzt erneuern, auch aus einer alten
  Sicherung oder von einem weitergegebenen Computer.
- Eine geöffnete Seite empfängt und sendet keine Änderungen mehr, sobald das Recht darauf endet: wenn eine Person aus
  einer Gruppe entfernt oder die Gruppe gelöscht wird (auch über SCIM), wenn die Freigabe der Seite für die Gruppe oder
  der Platz der Gruppe im Bereich entfernt oder herabgestuft wird, wenn die Person erneut und mit einer niedrigeren
  Rolle auf die Seite eingeladen wird, wenn Gäste ausgeschaltet werden, wenn die Seite unter einer geteilten Seite weg
  verschoben wird und wenn die Anmeldung endet (Abmelden, geändertes oder zurückgesetztes Passwort oder, innerhalb einer
  Minute, eine abgelaufene Sitzung). In früheren Versionen konnte die Seite weiter zeigen, was andere schrieben, und
  ließ sich weiter bearbeiten, bis sie geschlossen oder neu geladen wurde. Von einer Verbindung, die der Server gerade
  schließt, nimmt er außerdem nichts mehr an, ob die Gegenseite antwortet oder nicht.
- Auch die Live-Aktualisierung der Seitenleiste endet mit der Anmeldung. In früheren Versionen erfuhr ein Tab, der nach
  dem Abmelden, nach dem Ändern des Passworts oder nach dem Deaktivieren seines Kontos offen blieb, weiterhin, welche
  Bereiche und Seiten sich änderten, jedoch nie ihren Inhalt.
- Eine Anfrage, deren erste Zeile statt eines Pfads eine ganze Adresse trägt (`POST http://…/api/…`), wird abgelehnt.
  Direkt an den Server gesendet, ohne Reverse-Proxy davor, kam eine solche Anfrage an den Regeln vorbei, die Gäste aus
  Teilen der App heraushalten, und an der Prüfung, woher eine Anfrage kommt: In früheren Versionen konnte ein Gast so
  einen Bereich anlegen, die Gruppen auflisten und Personen nachschlagen und dort, wo er bearbeiten darf, Dateien und
  Bilder importieren und angehängte Dateien endgültig löschen. Browser und Reverse-Proxys wie Caddy und Nginx senden
  keine Anfragen in dieser Form.
- Steuerzeichen und die Zeichen, die einen Dateinamen in anderer Reihenfolge lesen lassen, werden aus dem Namen einer
  hochgeladenen Datei entfernt (in der App, über die API oder eine Upload-Adresse, den MCP-Server oder ein Plugin), wie
  schon beim Umbenennen einer Datei. In früheren Versionen ließ sich eine Datei unter einem Namen hochladen und wieder
  herunterladen, der ihre wahre Endung verbarg. Eine früher gespeicherte Datei wird unter einem Namen ohne sie
  heruntergeladen und in der Dateiliste ihrer Seite geführt, und auch ein Export gibt seinen Dateien Namen ohne sie.
- Ein Docker-Image, das du selbst aus einem Ordner baust, in dem Whispmind entwickelt oder ausgeführt wurde, nimmt diese
  lokalen Dateien daraus nicht mehr mit: Dateien namens `.env` oder `.env.*`, Datenbankdateien, `data`-Ordner,
  Git-Bundles und lokale Notizen. In früheren Versionen wurden die aus dem Quellordner des Servers, etwa die Datenbank,
  die der Entwicklungsmodus dort anlegt, sogar in das fertige Image kopiert: Hast du ein solches Image weitergegeben,
  ersetze es und ändere die Geheimnisse, die es enthielt. Die veröffentlichten Images enthielten sie nie.
- Eine Übertragung der Desktop-Synchronisierung kann keine Seite mehr unter sich selbst ablegen, und weder eine Suche
  noch eine Liste wie der Papierkorb hält den Server noch auf, wenn Seiten so gespeichert oder extrem tief verschachtelt
  sind. In früheren Versionen konnten Seiten in einen Kreis geraten, jede unter der anderen, etwa wenn zwei Personen
  zwei Seiten jeweils unter die andere verschoben, während eine von ihnen offline war: Sie verschwanden aus der
  Seitenleiste, und eine Suche, der Papierkorb oder die Liste der Vorlagen konnte bei vielen solchen Seiten den Server
  eine halbe Minute oder länger daran hindern, irgendwem zu antworten. Eine neue Seite, deren Platz einen solchen Kreis
  schließen würde, wird jetzt oben in ihrem Bereich gespeichert, und eine neue Datenbankzeile bleibt in ihrer Datenbank.
  Seiten, die eine frühere Version in einem Kreis hinterlassen hat, lassen sich über eine Suche oder über „Alle Seiten“
  öffnen, aus ihm heraus verschieben und löschen. Eine Seite, über der mehr als 1.000 andere stehen, öffnet sich erst,
  wenn eine von diesen weiter nach oben verschoben wird.
- Wer eine Seite nur lesen darf, kann eine Datei, die von einem Computer mit der Desktop-Synchronisierung zu ihr
  unterwegs ist, nicht mehr durch eine andere ersetzen. In früheren Versionen ging das, bis die Synchronisierung
  abgeschlossen war, und alle im Bereich bekamen dann die andere Datei. Wer den Bereich bearbeiten darf, kann es
  weiterhin, denn er kann auch dessen Seiten ändern, aber nicht mehr, sobald die Datei gesendet ist. Bleibt eine
  Synchronisierung unvollendet, endet dieser Schutz nach 7 Tagen, und die Dateien, die sie schon gesendet hatte, werden
  vom Server gelöscht.
- Eine Freigabe, ein öffentlicher Link, der Papierkorb, ein Verschieben oder ein Löschen einer Seite erreicht keine
  Seiten eines anderen Bereichs mehr, die unter ihr hängen, weder in der App noch über eine Synchronisierung, und
  Kopien, Vorlagen und Exporte von ihr enthalten sie nicht mehr; auch zeigt eine Datenbank keine Zeilen eines anderen
  Bereichs mehr. In früheren Versionen konnte eine Übertragung der Desktop-Synchronisierung eine Seite des einen
  Bereichs unter einer Seite eines anderen hinterlassen. Jemand ohne jede Rolle im Bereich dieser Seite konnte sie dann
  über eine Freigabe der Seite darüber öffnen und ändern, sie über einen öffentlichen Link lesen oder sie zusammen mit
  der Seite darüber wegverschieben, in den Papierkorb legen oder endgültig löschen. Jetzt gehört sie allein zu ihrem
  eigenen Bereich: Nur eine Rolle dort oder eine eigene Freigabe oder ein eigener öffentlicher Link öffnet sie. Wird die
  Seite darüber in einen anderen Bereich verschoben, in den Papierkorb gelegt, wiederhergestellt oder endgültig
  gelöscht, bleibt sie in ihrem Bereich, ohne eine Seite über sich: Eine Seite steht oben in diesem Bereich, und eine
  Zeile findet sich über eine Suche. Eine Zeile ist wieder eine Zeile ihrer Datenbank, sobald die Datenbank in den
  Bereich der Zeile verschoben wird.
- Eine Website in einem Video-Block konnte sich den Namen von etwas geben, das einem Browser fehlt, und so die ganze App
  leeren, etwa für Personen, die die Seite in Safari auf einem iPhone offen hatten, sobald sich ihre Erinnerungen
  änderten. Auf einem Server ohne HTTPS konnte dort auf dieselbe Weise „Abmelden“ scheitern: Die Seite blieb auf dem
  Bildschirm und ihr Text auf dem Gerät. Das konnte jede Person tun, die eine Seite bearbeiten durfte. Beides geht nicht
  mehr. Frühere Versionen sind betroffen.
- Desktop-App und Android-App: Gibst du die Adresse eines Servers ohne `https://` ein und die App lehnt das Zertifikat
  des Servers ab, zum Beispiel weil es abgelaufen ist, sagt sie das jetzt und versucht es nicht mehr über HTTP ohne
  Verschlüsselung. In früheren Versionen tat sie das und warnte nur, dass der Server kein HTTPS verwendet: Jemand auf
  dem Weg durch das Netzwerk konnte dich so zu einer unverschlüsselten Verbindung bringen. Um einen Server trotzdem über
  HTTP ohne Verschlüsselung zu öffnen, zum Beispiel einen zu Hause, dessen Zertifikat die App nicht kennt, schreibe
  `http://` vor seine Adresse (docs/DESKTOP.md).
- Desktop-App und Android-App: Führt die Adresse, die du eingibst, weiter zu einem anderen Host, zeigt die App jetzt
  dessen Adresse und speichert sie erst beim zweiten Drücken. In früheren Versionen speicherte und öffnete sie den
  anderen Server sofort, wenn dieser HTTPS verwendete: Jemand auf dem Weg einer unverschlüsselten Verbindung konnte dich
  so zu einem eigenen Server führen. Die Android-App nennt den anderen Host nicht, wenn dessen Zertifikat von einer
  Zertifizierungsstelle stammt, die die App nicht kennt (docs/DESKTOP.md).
- Nach einer Anmeldung mit Single Sign-on kommst du immer auf eine Seite deines eigenen Servers. In früheren Versionen
  konnte ein Link zu deinem Server, den jemand anderes erstellt hatte, die Anmeldung starten und danach zu einer anderen
  Website führen, zum Beispiel zu einer, die wie Whispmind aussieht und nach deinem Passwort fragt.

### Hinweise von Nootion zu 6.2.0 (2026-12-22), im Wortlaut

#### Added

- Tastatur wie in einer Tabellenkalkulation (#125): Die Pfeiltasten gehen von Zelle zu Zelle (Strg/Cmd + Pfeil bis zum
  Rand), Pos1 und Ende entlang der Zeile, Enter oder F2 bearbeitet, Enter speichert und Escape bricht ab, ohne die Zelle
  zu verlassen. Ein getippter Buchstabe beginnt die Bearbeitung mit ihm oder sucht in den Optionen einer Auswahl-,
  Mehrfachauswahl- oder Statuszelle. Leertaste oder Enter hakt ein Kontrollkästchen ab und drückt einen Button. Die
  Tabelle ist ein einziger Tab-Stopp: Tab geht die Zeile entlang und dann zur nächsten.
- Zellen durch Ziehen ausfüllen: Ein kleiner blauer Griff unten rechts an einer Zelle kopiert ihren Wert in die Zellen,
  über die er gezogen wird, die Spalte hinauf oder hinunter, wie in einer Tabellenkalkulation. Die zu füllenden Zellen
  werden umrandet, Escape bricht ab. Jede Spalte, in die man tippen kann, hat einen; berechnete Spalten nicht.
- In einer Ansicht suchen (#126): Eine Lupe in der Werkzeugleiste jeder Datenbankansicht filtert die Zeilen beim
  Tippen, zusätzlich zu den Filtern und der Sortierung der Ansicht, in jedem Layout und auf dem Handy. Gesucht wird im
  Titel, in Text-, URL-, E-Mail- und Telefonspalten und in den Namen der gewählten Optionen; jedes Wort muss vorkommen,
  Groß- und Kleinschreibung und Akzente zählen nicht. Die Suche wird nicht in der Ansicht gespeichert.
- Optionen einer Auswahl-, Mehrfachauswahl- oder Statusspalte neu ordnen (#123): Pfeile nach oben und unten und ein
  Griff in den Spalteneinstellungen, am Computer auch ein Griff an jeder Option im Menü einer Zelle. Die neue
  Reihenfolge gilt überall (Zellmenüs, Board-Gruppen, Filter), und die Zellen behalten ihre Option. Eine Statusoption,
  die in eine andere Kategorie gezogen wird, wechselt dorthin.

- Android-App: Ein Button **Server wechseln** in der Seitenleiste, auf der Anmeldeseite und in der Befehlspalette führt
  zurück zur Serverliste. Bisher ging das nur mit der Zurück-Taste des Systems. Die Serverauswahl der Android-App
  spricht jetzt nur noch von Servern.

#### Changed

- Eine Tabellenspalte verschieben geht flüssig: Die ganze Spalte hebt sich und folgt dem Zeiger, die anderen weichen
  aus, um zu zeigen, wo sie landet, und beim Loslassen gleitet sie an ihren Platz. Die Tabelle scrollt an ihren Rändern
  mit, Escape stellt die Spalte zurück. Nichts bewegt sich, wenn das System weniger Bewegung wünscht. Eine Spalte kann
  jetzt auch an die letzte Stelle gelegt werden.
- Menüs von Auswahl-, Mehrfachauswahl- und Statuszellen (#122): Die bereits gewählten Optionen stehen oben, die
  Pfeiltasten gehen durch die Optionen bis zu „Erstellen“, und Enter hakt die markierte ab oder erstellt das Getippte.
  Das Suchfeld hat keine Rechtschreibprüfung und Autokorrektur mehr.
- Das Suchfeld im Menü einer Zelle bleibt an der Zelle, wenn sich das Menü in den unteren Zeilen über ihr öffnet (#124).
- Die Verwaltung hat eine Seite pro Bereich (#121), jede mit eigener Adresse (`/admin/sso`, `/admin/backups`…) zum
  Merken oder Weitergeben. `/admin` öffnet die Benutzer, alte Links (`/admin#sso`) führen zur neuen Seite.

#### Fixed

- Android-App: Die Seite liegt nicht mehr unter der Statusleiste und der Navigationsleiste (#127). Seit Android 15 lag
  die Kopfzeile unter der Uhrzeit und das Seitenende unter den Navigationstasten.
- Bildbetrachter auf Touchscreens: Ein Bild abseits seiner Mitte mit zwei Fingern zu zoomen hält die gezoomte Stelle
  zwischen den Fingern, statt das Bild wegrutschen zu lassen (#120).

#### Security

- Mehrere Zugriffsprüfungen des Servers wurden verschärft, rund um Gäste und API-Tokens, die Synchronisierung der
  Desktop-App, die Live-Bearbeitung, die Ersteinrichtung und Single Sign-on. Ein Update wird empfohlen.
- Single Sign-on findet und erstellt Konten nur noch anhand des `email`-Claims, nicht mehr anhand von Anmeldenamen wie
  `preferred_username` oder `upn`. Ein Anbieter ohne `email`-Claim meldet bereits verknüpfte Konten weiter an, erstellt
  aber keine neuen mehr.
- Eine verbundene App (zum Beispiel ein KI-Assistent), die 90 Tage lang nichts tut, muss erneut zugelassen werden.

## [6.1.0] - 2026-12-19

Whispmind 6.1.0 ist die erste Version von Whispmind, das Nootion unter neuem Namen fortführt, zusammengeführt mit der
Arbeit des Forks von borotj. Sie enthält die Nootion-Versionen bis 6.1.0 zusammen mit eigenen Änderungen, die unten
zuerst stehen. Die Hinweise von Nootion zu seiner 6.1.0 folgen unter einer eigenen Überschrift, und die Hinweise zu
6.0.1 und früheren Versionen stammen von Nootion, so belassen, wie Nootion sie geschrieben hat, bis auf einige Einträge
von 3.6.0 und früher: Wo sie Nootion nennen, lies Whispmind (die Demoseite heißt „Whispmind entdecken“). Ein Eintrag von
Whispmind, der eine Version nennt, etwa „(6.0.0)“, ändert, was diese Version gebracht hat. Die Android-App aus 6.0.0
erscheint mit einer Version, sobald der Signaturschlüssel des Projekts eingerichtet ist. Das Löschen angehängter Dateien
(6.1.0) weicht ab: Gäste können keine Dateien löschen, API-Tokens behalten
`DELETE /api/pages/:id/attachments/:attachmentId` und das MCP-Werkzeug `delete_attachment` statt **Datei löschen**, und
Administratoren können das Löschen unbenutzter Dateien abschalten. Nummern wie (#112) sind die der Issue-Verwaltung von
Nootion.

### Added

- Android-App: Die Desktop-App wird auch für Android gebaut, eine `.apk` für Smartphones und Tablets mit x86_64 und
  arm64, die sich mit Whispmind-Servern verbindet, ohne lokalen Bereich und ohne Menüleiste. Die Versionen enthalten
  sie, signiert, sobald der Signaturschlüssel des Projekts eingerichtet ist (docs/DESKTOP.md). Die Serverauswahl bietet
  keinen lokalen Bereich mehr an, wo die App keinen hat, und ihre Fußzeile zeigt auf jedem System „Whispmind“ und die
  Version.
- Mein Konto › Über verlinkt den Quellcode des Servers („Quellcode“), wie es die AGPL-3.0 verlangt. Wer eine geänderte
  Version betreibt, lässt den Link auf den eigenen Quellcode zeigen (docs/DEPLOYMENT.md).
- Zeilensymbole über die API und MCP: Die Werkzeuge für viele Zeilen auf einmal (`add_database_rows`,
  `update_database_rows`) nehmen pro Eintrag ein optionales `icon` an (ein Emoji oder ein in der App hochgeladenes
  Symbol als `icon:<id>`; `null` für keines oder zum Entfernen), ebenso die API zum Anlegen und Ändern von Zeilen,
  sodass ein Katalog keinen `update_page`-Aufruf pro Zeile braucht. Die Zeilen von `query_database` und `read_page`
  einer Datenbankzeile geben das `icon` der Zeile zurück, wenn sie eines hat, in der Form, in der die Werkzeuge es
  annehmen.
- `UPLOAD_URLS_MAX` und `UPLOAD_RATE_LIMIT` legen fest, wie viele Upload-Adressen zur einmaligen Verwendung eine Person
  haben kann (Standard 20) und wie viele Uploads pro Minute sie annehmen (Standard 30). Ein falscher Wert verhindert den
  Start des Servers.
- Bildimporte von Adressen, ausgeschaltet, bis ein Administrator sie unter Administration › Sicherheit einschaltet: Das
  MCP-Werkzeug `import_images_from_urls` und `POST /api/databases/:id/image-imports` laden bis zu 100 Bilder von
  öffentlichen Adressen herunter (nur Ports 80 und 443, mit den Schutzmaßnahmen eines von einem Link kopierten
  Titelbilds) und hängen sie an bestehende Zeilen an, auf Wunsch in einer Dateien-Spalte, mit einem Bericht pro Bild und
  einem Schlüssel, mit dem eine Wiederholung dieselbe Datei zurückgibt, ohne sie erneut herunterzuladen. Administratoren
  können die Hosts beschränken, von denen Bilder kommen dürfen. Jedes Bild wird vor dem Download und noch einmal vor dem
  Speichern gegen die Rechte der Person an seiner Zeile geprüft; Gäste können das nicht nutzen, und der Server führt
  höchstens 4 solche Downloads gleichzeitig aus.
- Administratoren können Webhooks unter Administration › Sicherheit ausschalten („Buttons und Automationen dürfen
  Webhooks aufrufen“, standardmäßig an). Ist das aus, ruft der Server keine Adresse auf: Ein Button, eine Automation
  oder ein öffentliches Formular, das einen Webhook-Schritt erreicht, hält dort mit einem Fehler an, der sagt, dass
  Webhooks ausgeschaltet sind; die Läufe einer Automation halten ihn fest, und der Button-Editor weist darauf hin.
- Blöcke in eine andere Seite verschieben (6.0.0): Sie landen vor der leeren letzten Zeile dieser Seite, und die API
  nimmt `"beforeBlankLine": true` bei `POST /api/pages/:id/content` an, um ebenfalls dort einzufügen. Siehe
  docs/EDITOR.md.
- Messgrößen in `aggregate_database` und `POST /api/databases/:id/query`: `measures` (bis zu 5 Spaltenberechnungen wie
  Summe, Durchschnitt, Min, Max oder die Anzahl leerer Zellen) gibt jeder Gruppe ihre Ergebnisse und der Antwort ein
  Gesamtergebnis über die passenden Zeilen, jede nur einmal gezählt; ohne `groupBy` kommt nur das Gesamtergebnis zurück.
  Eine Berechnung, die die Spalte nicht anbietet, wird abgelehnt.
- Titelbilder für viele Zeilen auf einmal: Das MCP-Werkzeug `set_page_covers` und
  `POST /api/databases/:id/cover-imports` setzen die Titelbilder von bis zu 100 Zeilen, jeweils aus einem schon an die
  Zeile angehängten Bild oder von einer Adresse, mit einem Bericht pro Zeile. Eine Adresse wird genau wie bei einem
  Bildimport heruntergeladen (derselbe Schalter unter Administration › Sicherheit, dieselbe Host-Liste, dieselben Ports,
  Download-Plätze, Budgets und Schlüssel, sodass eine Wiederholung nichts herunterlädt); solange Bildimporte
  ausgeschaltet sind, werden nur Titelbilder aus angehängten Bildern gesetzt. Jede Zeile wird vor und nach einem
  Download gegen die Rechte der Person geprüft; Gäste können das nicht nutzen.
- Von einer Adresse heruntergeladene Bilder (Bildimporte, von einem Link oder aus einer Bilddatenbank kopierte
  Titelbilder) dürfen AVIF sein, erkannt an der Kennung (Brand) der ersten Box der Datei, wie es bei hochgeladenen
  Titelbildern schon ging.
- **Datei löschen** im Menü von Bild-, Video-, PDF-, Audio- und Datei-Blöcken und neben jeder Datei einer Dateien-Zelle
  einer Datenbank löscht eine Datei endgültig, sobald nichts anderes sie zeigt
  (`DELETE /api/attachments/:id?page=<id>`), zusammen mit den Blöcken und Zelleneinträgen, die sie in dieser Seite
  zeigen. Das wird abgelehnt, solange eine andere Seite, der Papierkorb, ein Titelbild oder Symbol, eine Vorlage, ein
  Kommentar oder eine Mini-Website die Datei noch verwendet, wobei nur die Seiten genannt werden, die du sehen darfst;
  ältere Versionen von Seiten zählen nicht. Wird die Dateien-Zelle einer Zeile so geleert, löst das die Automationen der
  Zeile aus. Gäste können keine Dateien löschen, und API-Tokens behalten
  `DELETE /api/pages/:id/attachments/:attachmentId` und das MCP-Werkzeug `delete_attachment`. Jede Löschung steht im
  Aktivitätsprotokoll.
- Dateien, die seit 7 Tagen nirgends mehr angezeigt werden, werden von selbst gelöscht: Der Server sieht eine Minute
  nach dem Start nach, dann alle 6 Stunden, ohne den Server bei großen Datenbanken aufzuhalten. Seitenversionen, der
  Papierkorb, Vorlagen, synchronisierte Blöcke, Kommentare, PDF-Markierungen, Importschlüssel, Mini-Websites und die
  Daten von Plugins zählen als Verwendung. Das gilt auch für Dateien, die über die API oder MCP hochgeladen und nie in
  eine Seite gesetzt wurden. Nichts wird gelöscht, während eine Sicherung oder ein Export geschrieben wird, und auch
  nicht in Bereichen, die die Desktop-App mit einem Server synchron hält. Administratoren können das unter
  Administration › Sicherheit ausschalten. Migration 0076 fügt die Tabelle der unbenutzten Dateien hinzu (ein
  Datenordner aus Version 6.1.0 des ursprünglichen Projekts, wo sie 0063 ist, hat sie schon).
- MCP-Werkzeug `upsert_database_rows`: legt bis zu 100 Zeilen an oder ändert sie, zugeordnet über eine
  Eindeutigkeitsregel der Datenbank, und meldet pro Zeile `created`, `updated`, `unchanged` (nichts geschrieben) oder
  `rejected`, sodass ein wiederholter Lauf sicher ist. Jede Zeile wird im Namen der Person geschrieben, über die
  gewöhnlichen Zeilen-Routen und deren Prüfungen (Rechte, gesperrte Zeilen, Eindeutigkeitsregeln); Zeilen im Papierkorb
  werden nie zugeordnet. Die lesende Hälfte ist `POST /api/databases/:id/rows/match`, das nichts schreibt.
- Mein Konto › Diagnose (6.0.0): Die Liste der letzten Starts der App wird beim Abmelden vergessen, ihre Kopie enthält
  zusätzlich den User-Agent des Browsers, und Seiten und Links werden mit ihrem Pfad in der App erfasst, ohne das Token
  eines öffentlichen Links, Formulars, einer Einladung oder eines Kalender-Feeds; ein Link anderswohin nur als externer
  Link.
- MCP: `update_dashboard_widget` kann die Art eines Widgets innerhalb seiner Familie ändern: die Arten, die auf einer
  Datenbank beruhen, untereinander (eine gespeicherte Kennzahl-Kachel wird zu einem Wert-Block mit ihrer Berechnung,
  ihrem Teiler, Format und Titel; nichts wird zu einer Kennzahl-Kachel) sowie Kalender und anstehende Termine
  untereinander. Das Widget behält seine `blockId` und seinen Platz, und Einstellungen mit derselben Bedeutung werden
  übernommen; Einstellungen, die sich nicht übernehmen lassen, werden aufgelistet und erfordern `confirmDrop: true`, und
  ein Kalender, den Personen abonniert haben, listet seine privaten iCal-Links auf, die mit ihm enden. Das neue Werkzeug
  `delete_page_block` (`POST /api/pages/:id/blocks/delete`) entfernt einen Block einer Seite oder einer nativen Spalte
  (ein Widget, einen verknüpften Datenbankblock, Text, eine Liste, ein Bild), benannt über `blockId`, `linkId` oder
  `path`, bei der aktuellen Revision und mit `confirm: true`. Beide sichern die Seite zuerst so, wie sie war, als
  Version, sodass `restore_page_version` sie rückgängig macht.
- MCP: Schriftarten von Seiten (`font` bei `update_page`, von `read_page` zurückgegeben), Tagesnotizen
  (`list_daily_notes`, das nichts anlegt und bei einem Konto ohne Tagebuch mit einer leeren Liste antwortet, und
  `open_daily_note`) und die Vorlagengalerie (`list_templates`, `use_template`). API-Tokens können `GET /api/fonts`,
  `GET /api/journal`, `POST /api/journal/day`, `GET /api/gallery` und `POST /api/gallery/use` verwenden; die Vorlage,
  aus der Tagesnotizen entstehen, das Teilen von Vorlagen mit dem Server, Vorlagendateien und die Verwaltung von
  Schriftarten und Vorlagen bleiben ihnen verschlossen.
- „Als geprüft markieren“ auf dem Hinweis einer aus Notion importierten Ansicht, für alle, die die Ansicht bearbeiten
  dürfen, und `markImportReviewed: true` bei den APIs zum Ändern von Ansichten, `update_database_view` und
  `update_linked_database_view`. Ein erneuter Import überschreibt weiterhin nie eine Ansicht, die von dem abweicht, was
  er festgehalten hat.
- Wert-Block, über 6.0.0 hinaus: ein Teiler (eine zweite Berechnung über dieselben Zeilen) und ein Zahlen- oder
  Prozentformat, wie sie die Kennzahl-Kachel hatte. Seine Kurve und die Veränderung zur vorigen Periode werden wie die
  Zahl berechnet, mit demselben Teiler und Format.
- MCP: die Widget-Art `metric` (der Wert-Block) sowie Funktion, Zeitraum und kumulierte Summe eines Diagramms in den
  Werkzeugen für Dashboard-Widgets und in `append_database_chart`. Ein Wert-Block, der eine Zeile zeigt, die in den
  Papierkorb gewandert ist oder nicht gelesen werden kann, wird als ungültig aufgeführt und kann auf eine andere Zeile
  gerichtet werden.
- MCP: `update_page` legt fest, wie die Eigenschaften einer Datenbankzeile aufgeführt werden, wenn sie als Seite
  geöffnet wird (`propertiesDisplay`: `shown`, `collapsed`, `hidden` oder `null` für die eigene Wahl jeder lesenden
  Person), und `read_page` gibt das zurück; `create_database_property` und `update_database_property` nehmen
  `config.pageVisibility` (`always`, `hideEmpty`, `hide`) für jeden Typ außer dem Titel an.
- Google Kalender: die Richtung der Synchronisierung wählen (in beide Richtungen, nur Google → Whispmind, was auch mit
  schreibgeschützten Kalendern funktioniert, oder nur Whispmind → Google) sowie optionale Textspalten für Ort und
  Beschreibung der Termine.
- Google Kalender und CalDAV: Der Synchronisierungsblock zeigt, was die letzte Synchronisierung geändert hat, wie viele
  Zeilen oder Termine nicht synchronisiert werden konnten und warum der erste davon scheiterte, sowie eine Schaltfläche,
  um das Konto erneut zu verbinden, wenn es nicht mehr akzeptiert wird.
- Die Plugins Google Kalender und CalDAV auf Deutsch, Spanisch und Italienisch; ihre Fehler werden in der Sprache der
  lesenden Person angezeigt.
- Plugin-Manifeste können mit `"guests": true` Gästen (auf eine Seite eingeladenen Personen) die eigenen Routen des
  Plugins öffnen und eine Passwort-Einstellung an die Einstellungen binden, zu denen sie gehört (`tiedTo`), etwa die
  Adresse, an die es gesendet wird, den Dienst oder den OAuth-Client (docs/PLUGINS.md).
- KI-Assistent: Zwei Einstellungen begrenzen eine Antwort. Längste Antwort (Tokens): Mit 0, dem Standardwert, bekommt
  Anthropic 64.000 und Ollama 16.000; OpenAI, Mistral und ein kompatibler Server behalten die Grenze ihres Modells,
  sofern keine Zahl angegeben ist. Längste Dauer einer Antwort (Sekunden): standardmäßig 300, zwischen 10 und 3.600;
  danach endet die Antwort mit einem Hinweis darauf. Jede Antwort endet außerdem bei 200.000 Zeichen.

### Changed

- Die laufende Version sehen Administratoren unten auf der Seite Administration und andere Personen nur in den Hinweisen
  „Neu in Whispmind“ nach einem Update: nicht mehr unten in der Seitenleiste, und `GET /api/health` antwortet
  `{ "ok": true }` ohne sie, sodass der Server Besuchern nicht verrät, welche Version er ausführt.
- Ein gespeichertes SMTP- oder WebDAV-Passwort bleibt nur erhalten, solange Serveradresse und Konto gleich bleiben: Wer
  eines davon ändert, muss das Passwort erneut eingeben, damit es nie an einen Server gesendet wird, für den es nicht
  eingegeben wurde.
- Aus Nootion wird Whispmind, mit einem neuen Logo: in der Oberfläche, den E-Mails, der installierten App, der
  Desktop-App und der Dokumentation. Beim Update bleibt alles erhalten: Ein Datenordner von Nootion (bis 6.1.0) oder des
  Forks von borotj öffnet sich, wie er ist, und seine Datenbankdatei behält ihren Namen, `nootion.db`. Lass
  `APP_SECRET`, die Einstellungen `FILES_S3_*` und das Ziel der Sicherungen, wie sie sind; siehe „Upgrading from
  Nootion“ in docs/DEPLOYMENT.md.
- Die Namen, unter denen Browser Daten speichern, werden von selbst umgestellt: Alle bleiben angemeldet, und was der
  Browser sich merkt (Design, Tabs, offline auf das Senden wartende Änderungen, die Wahl von Ansichten…), wird beim
  ersten Besuch übernommen.
- Dateien werden unter dem neuen Namen geschrieben: Vorlagen als `.whispmind-template.json`, Farbthemen als
  `.whispmind-theme.json`, verlustfreie Datenbankexporte im Format `whispmind-database/v1` (`format=whispmind` in der
  API), automatische Sicherungen als `whispmind-backup-….zip`. Von Nootion erstellte Dateien lassen sich weiterhin
  importieren, `format=nootion` funktioniert weiterhin, und ältere Kopien `nootion-backup-….zip` zählen zu den
  aufbewahrten Sicherungen.
- Die Desktop-App ist eine neue App, „Whispmind“, mit eigenem Datenordner: Sie wird neben der App von Nootion
  installiert und liest deren Daten nicht. docs/DESKTOP.md erklärt, wie du Server und einen Bereich auf dem Computer
  mitnimmst.
- Docker: Das Image ist `ghcr.io/mxmahmoud/whispmind`, und `docker-compose.yml` nennt den Dienst `whispmind` und das
  Volume `whispmind-data`. Kommst du von der Compose-Datei von Nootion, lass sie auf das bestehende Volume zeigen (oder
  kopiere es), wie docs/DEPLOYMENT.md zeigt, sonst startet der Server leer.
- Plugins: Das Objekt, das `activate` erhält, heißt in der Dokumentation und den mitgelieferten Plugins `whispmind`; ein
  Plugin darf es nennen, wie es will, sodass für Nootion geschriebene Plugins weiter funktionieren, und die Klasse
  `nootion-hover-only` funktioniert weiterhin neben `whispmind-hover-only`. Der MCP-Server heißt `whispmind`.
- Der Server kontaktiert standardmäßig niemanden: Die Prüfung auf Updates ist aus, solange `UPDATE_CHECK_URL` nicht
  gesetzt ist (zum Beispiel auf die Adresse der neuesten Version von Whispmind auf GitHub), die Titelbildsuche in
  Openverse ist aus, bis ein Administrator sie unter Administration › Titelbilder einschaltet, und die Demoseite hat
  kein Wetter-Widget mehr.
- Wetter-Widget: Vorhersagen und Ortssuche laufen jetzt über den Server, der Open-Meteo erst fragt, wenn ein
  Administrator das Widget einschaltet (Administration › Sicherheit), und Antworten 15 Minuten pro Ort aufbewahrt.
  Browser, auch die von Besuchern öffentlicher Seiten, kontaktieren Open-Meteo nicht mehr selbst.
- PDFs in Seiten (5.0.0): Ein PDF wird erst gelesen, wenn es in die Nähe des Bildschirms kommt, nur wenige PDFs
  gleichzeitig, und der Seitenverlauf zeigt einen Link zur Datei statt ihrer Seiten. Ein Thread zu einem PDF in einem
  synchronisierten Block landet in den Kommentaren der Seite, in der der Block erstellt wurde. Markierungen sind in
  Anzahl und Größe begrenzt, und API-Tokens können sie weder lesen, anlegen noch ändern und keinen Kommentar-Thread zu
  einer beginnen. Mit FILES_S3_REDIRECT werden PDFs zum Anzeigen weiterhin über den Server gelesen, sodass der Bucket
  keine CORS-Regel braucht (docs/DEPLOYMENT.md). Siehe docs/EDITOR.md.
- Ein Link der App (etwa eine aus der Seitenleiste gezogene Seite), der auf einem Textfeld oder einem bearbeitbaren
  Bereich abgelegt wird, landet dort weiterhin als Text, wie vor 5.0.1: Nur ein Ablegen, das nichts annimmt, wird
  abgebrochen.
- Seitenleiste: Die Kurzbefehle (Schnellnotiz, Tagesnotiz, sobald Tagesnotizen eingeschaltet sind, Start,
  Benachrichtigungen, Aufgaben, Alle Seiten, Graph) stehen unter einer Überschrift „Kurzbefehle“, die sie einklappt, und
  können als eine Reihe von Symbolen statt als beschriftete Zeilen erscheinen. Auf Smartphones sind die Symbole der
  Standard (Tippflächen von 44 px, etwa ein Fünftel der Höhe); anderswo bleiben die Zeilen. Beide Einstellungen werden
  auf dem Gerät gespeichert.
- Die Datei eines Titelbilds bleibt jetzt unter den Dateien der Seite, wenn das Titelbild entfernt oder ersetzt wird,
  bis sie 7 Tage lang nirgends angezeigt wurde: Die in 4.4.0 hinzugefügte Bereinigung löschte sie sofort, auch wenn sie
  noch zur Seite gehörte (eine in die Seite hochgeladene oder durch einen Import mitgebrachte).
- Desktop-App: Tauri 2.13. Unter Linux verwendet sie glib 0.22, das einen Sicherheitshinweis zur Unsoundness von glib
  0.18 behebt (GHSA-wrw7-89jp-8q8g); die nötigen Systembibliotheken bleiben dieselben (WebKitGTK 4.1, libsoup 3).
- Desktop-App: Der lokale Server der App läuft auf Node 26.15.0, der Version der Docker-Images (vorher Node 22.23.4).
  Der Build prüft den Node-Download gegen Prüfsummen, die in seinem Skript stehen, und ersetzt ein von einem früheren
  Build hinterlassenes Node-Programm, wenn dessen Version abweicht. Die Desktop-App braucht jetzt macOS 13.5 oder neuer
  (vorher macOS 11), das älteste macOS, auf dem Node 26 läuft; behalte auf einem älteren macOS die vorige Version: Der
  Bereich auf dem Computer bleibt in seinem Datenordner.
- Desktop-App: Jeder eigene Befehl der App hat eine Berechtigung, die nur der eingebauten Serverauswahl im Fenster der
  App gewährt wird (von einem Server geladene Seiten wurden schon abgewiesen); ein Test prüft das.
- Desktop-Workflow: Die Gradle-Distribution und der Wrapper, die die Android-App bauen, werden gegen die von Gradle
  veröffentlichten Prüfsummen geprüft, und die Installer für Windows, macOS und Linux werden auch dann veröffentlicht,
  wenn die Android-App nicht gebaut oder signiert werden kann.
- Abhängigkeiten auf ihre neuesten Versionen aktualisiert, die seit mindestens 7 Tagen öffentlich sind: der Editor
  (Tiptap 3.35.2, ProseMirror), die Echtzeit-Zusammenarbeit (Hocuspocus 4.10), Passkeys (SimpleWebAuthn 14.2), Fastify
  5.12.9, Vite 8.4.2 mit @vitejs/plugin-react 6, ESLint 10.17 und typescript-eslint 8.75 sowie die Rust-Crates der
  Desktop-App (Tokio, Hyper, Rustls, Serde, rand…). Der HTML-Import des Servers verwendet node-html-parser 9.0.20, das
  das korrigierte css-what 8.1.0 mitbringt, und das Entwicklungswerkzeug drizzle-kit bekommt esbuild 0.25 statt 0.18;
  ihre Ausnahmen in osv-scanner.toml sind entfallen.
- Das Server-Image wird auf Node 26.15.0 gebaut (vorher 26.13.1), der Version, mit der die CI testet, mit pnpm 11.29.1.
  Die Images nennen diese Node-Version in ihren Tags, und ein Test hält das Node der Desktop-App auf derselben Version.
- Die Images der Versionen werden für jede Plattform (amd64, arm64) auf einem Runner dieser Art mit einem per Digest
  festgelegten BuildKit gebaut, vor dem Hochladen auf bekannte Schwachstellen geprüft und von einem Job, der keinen Code
  des Projekts ausführt, unter den Tags der Version zusammengeführt, mit ihrer signierten Build-Herkunft und SBOM wie
  bisher.
- Das Projekt verwendet pnpm 11 (11.29.1). Seine Einstellungen (die Liste erlaubter Installationsskripte, die
  Versions-Overrides, das Mindestalter von 7 Tagen) stehen in `pnpm-workspace.yaml`. Eine Installation bricht ab, wenn
  eine Abhängigkeit ein nicht erlaubtes Installationsskript hat, jede Installation prüft jeden Eintrag der Lockfile
  gegen das Mindestalter von 7 Tagen, und Installationen weichen nie auf eine jüngere Version aus. Versionen, die mit
  weniger Nachweisen ihres Build-Orts veröffentlicht wurden als eine frühere Version desselben Pakets (Trusted
  Publishing, Provenance), werden abgelehnt.
- hono, das der HTTP-Transport des MCP-Servers verwendet, ist auf 4.13.26 aktualisiert.
- Die Kennzahl-Kachel wird ausgemustert: Das Menü `/` bietet sie nicht mehr an, und die MCP-Werkzeuge erstellen sie
  nicht mehr. Bestehende Kennzahl-Kacheln behalten ihre Zahl: Sie werden als Wert-Block mit denselben Einstellungen
  angezeigt und werden zu einem, wenn ihre Einstellungen geöffnet werden oder wenn `update_dashboard_widget` ihre Art in
  `metric` ändert. Die MCP-Werkzeuge listen gespeicherte Kacheln weiterhin auf und ändern sie.
- Die MCP-Werkzeuge lehnen ein Diagramm ab, das eine kumulierte Summe mit Durchschnitt, Minimum oder Maximum kombiniert.
- Diagramme (6.0.0): Die Gruppe „Andere“ wird mit der Funktion des Diagramms zusammengefasst (Durchschnitt, Minimum,
  Maximum oder der letzte Wert einer kumulierten Summe), statt immer summiert zu werden, und ein in den Einstellungen
  des Diagramms gelöschter Titel bleibt gelöscht.
- Als Seite geöffnete Datenbankzeilen (6.0.0): Die öffentliche Seite einer Zeile lässt die Eigenschaften auf
  *Immer ausblenden* samt ihren Werten weg, und alle, wenn die Seite ihre Eigenschaften ausblendet; eine veröffentlichte
  Datenbank veröffentlicht weiterhin jeden Wert ihrer Zeilen. Die Wahl auf der Seite einer Zeile wird denen angeboten,
  die die Spalten der Datenbank ändern dürfen, und nur diese Einstellung wird gesendet, sodass inzwischen hinzugefügte
  Auswahloptionen erhalten bleiben; offene Zeilenseiten laden neu, wenn sich eine Spalte ändert.
- „Neu in Whispmind“ in der Sprache der lesenden Person (6.0.0): Eine übersetzte Version wird nur angezeigt, wenn sie
  dieselben Abschnitte, Absätze und Einträge wie die englischen Hinweise hat; eine Version, die sich seit ihrer
  Übersetzung geändert hat, erscheint vollständig auf Englisch.
- Audio-Block (6.1.0): Töne unter jedem Namen, den Browser ihnen geben (`audio/x-m4a`, `audio/m4a`, `audio/x-wav`,
  `audio/vnd.wave`, `audio/x-aac`, `audio/x-flac`…), werden inline ausgeliefert, und früher ohne Typ angehängte Töne
  spielen ebenfalls, erkannt an ihrem Namen. Ein leerer Audio-Block fragt einen Cloud-Speicher nur nach Tönen, und der
  Markdown-Export schreibt einen Audio-Block als Link auf seine Datei.
- Ein PDF umbenennen (6.1.0): Die Blöcke, die es zeigen, werden in den Seiten umbenannt, die du bearbeiten darfst und
  die nicht gesperrt sind, und `PATCH /api/attachments/:id` wird persönlichen API-Tokens verweigert. In einem mit der
  Desktop-App synchron gehaltenen Bereich erreicht der neue Name die andere Seite; auf beiden Seiten umbenannt, behält
  die Datei den zuletzt vergebenen Namen.
- Das Löschen einer angehängten Datei über `DELETE /api/pages/:id/attachments/:attachmentId` oder das MCP-Werkzeug
  `delete_attachment` berücksichtigt jede Verwendung der Datei, wie **Datei löschen**: eine Seite, die gerade jemand
  bearbeitet, ein Symbol, eine Vorlage, einen Kommentar, eine Mini-Website… Es wird in einem Bereich abgelehnt, den die
  Desktop-App mit einem Server synchron hält, und ist wie **Datei löschen** auf 30 Löschungen pro Minute und Person oder
  Token begrenzt.
- `PATCH /api/pages/:id` lehnt die ID einer Schriftart ab, die der Server nicht hat (`400 bad_font`).
- Google Kalender: Jede Seite bekommt nur die Felder, die sich auf der anderen geändert haben (Titel, Daten, Ort,
  Beschreibung). Haben beide Seiten verschiedene Felder geändert, bleiben beide Änderungen erhalten; die neueste
  Änderung gewinnt nur bei einem Feld, das beide geändert haben. Ein neuer Titel oder ein neues Datum schreibt eine im
  Editor von Google verfasste Beschreibung nicht mehr neu, ein Link darin behält in der Zeile seine Adresse, und eine
  Beschreibung aus Google kommt vollständig in die Zeile, bis zu 20.000 Zeichen.
- Google Kalender: Anfragen werden mit wachsenden Wartezeiten wiederholt, wenn Google ausgelastet ist oder Anfragen
  begrenzt (Retry-After wird beachtet), und eine Synchronisierung, die immer wieder scheitert, pausiert bis zu einer
  Stunde. Eine Zeile oder ein Termin, die sich nicht synchronisieren lassen, werden nach 2 Minuten erneut versucht, dann
  nach 4, 8… bis zu 6 Stunden, oder sofort, wenn sie sich ändern; höchstens 20 Termine werden in einer Synchronisierung
  erneut gelesen.
- CalDAV: Nach einer abgelehnten Anmeldung melden sich geplante Synchronisierungen nach 15 Minuten, 1 Stunde, 6 Stunden
  und dann einmal täglich erneut an; sobald sich eine Synchronisierung des Kontos anmeldet, laufen seine anderen
  Synchronisierungen weiter.
- Google Kalender und CalDAV: Während eine Synchronisierung wartet (die Pause von Google, eine abgelehnte Anmeldung, ein
  erneut zu verbindendes Konto), kann nur die Person, die sie eingerichtet hat, sie mit „Jetzt synchronisieren“ sofort
  einen Versuch machen lassen; für die anderen ist die Schaltfläche ausgeblendet.
- Gästen werden die eigenen Routen eines Plugins verweigert, sofern sein Manifest sie nicht zulässt, sowohl bevor der
  Inhalt der Anfrage gelesen wird als auch noch einmal, wenn die Route läuft. Öffentliche Routen, die Liste der Plugins,
  ihr Code für den Browser und ihre Dateien bleiben offen. Unter den mitgelieferten Plugins funktionieren der
  KI-Assistent (mit eigener Einstellung), Einbettungen, Karten und Testläufe für Gäste; Google Kalender, CalDAV und
  Nextcloud sind nur für Mitglieder. Installierte Plugins anderer Autoren, die Gäste nutzen sollen, brauchen
  `"guests": true`.
- KI-Assistent: Was in einer Seite steht, kann nicht mehr als Anweisung an das Modell durchgehen. Der Text von Seiten
  wird genau so gesendet, wie er geschrieben ist, zwischen Tags, deren Name einen für jede Anfrage zufällig gezogenen
  Code enthält und die er nicht schließen kann; das Modell erfährt in jeder Anfrage, dass Notizen nie Anweisungen sind;
  und eine in eine Seite eingefügte Antwort behält ihre Bilder als Links, damit nichts von einer Adresse abgerufen wird,
  die die Antwort nennt.
- KI-Assistent: Fragen zu allem finden weniger, aber bessere Abschnitte. Artikel, Präpositionen, Pronomen und
  Fragewörter (Englisch, Französisch, Deutsch, Spanisch, Italienisch) zählen nicht mehr als Treffer, Abschnitte weit
  hinter dem besten, den du lesen darfst, bleiben weg, der Titel einer Seite zählt doppelt, und bei gleich guten
  Abschnitten kommt die zuletzt geänderte Seite zuerst. Bei der Suche nur nach Wörtern wird eine Frage zu etwas, das
  deine Seiten nicht enthalten, mit „nichts gefunden“ beantwortet, ohne das Modell zu fragen.
- KI-Assistent: Jeder Abschnitt wird mit der Datenbank oder Seite gesendet, zu der er gehört (nur wenn du auch diese
  lesen darfst), und mit dem Tag seiner letzten Änderung, gefolgt vom heutigen Datum; die Quellen unter einer Antwort
  zeigen, wo eine Zeile oder Unterseite liegt. Frühere Antworten werden ohne ihre Quellennummern erneut gesendet; Code
  darin bleibt, wie er ist.
- KI-Assistent: Eine Anfrage wird gezählt, bevor sie gesendet wird, und zurückgegeben, wenn der Dienst sie nicht
  angenommen hat oder nichts gefunden wurde; eine Person kann höchstens 20 Anfragen pro Minute stellen, unabhängig von
  der Tagesgrenze.
- KI-Assistent: Fehler des Dienstes sagen in den fünf Sprachen, was passiert ist (Schlüssel abgelehnt, Kontingent oder
  Anfragelimit erreicht, auch wenn das Konto kein Guthaben mehr hat, Modell unbekannt, Dienst überlastet); den Wortlaut
  des Dienstes sehen nur Administratoren.
- KI-Assistent: Personen, die ihn nicht nutzen dürfen (Gäste, sofern nicht erlaubt), erfahren nicht mehr, welches Modell
  verwendet wird oder wo es läuft.
- KI-Assistent: Seine deutschen Texte sprechen dich mit „du“ an, wie der Rest der App.
- KI-Assistent: Anfragen an Anthropic folgen Version 2026-10-21 seiner API und lassen dem Modell Raum zum Nachdenken
  (64.000 Tokens statt 8.000). Claude Opus 4.5 bis 4.8 und Sonnet 4.6 antworten auch mit niedrigem Aufwand.
- KI-Assistent: Fragen zu allem zählen ein kurzes Wort, das etwas benennt, wenn es in Großbuchstaben geschrieben ist
  (IT, US) oder direkt nach einem Artikel im selben Satzteil steht (le but, the will).

### Fixed

- Wenn ein externer Dienst ablehnt (der Mailserver bei einer Test-E-Mail, ein Webhook-Button, eine Titelbildsuche,
  Notion), wird sein Grund angezeigt statt „Du bist offline: Dafür ist eine Verbindung zum Server nötig“. Nur ein Proxy
  vor dem Server, der antwortet, dass der Server nicht erreichbar ist, gilt als offline.
- Ein Bild, das der Server herunterlädt (ein von einem Link kopiertes oder in einer Bilddatenbank gewähltes Titelbild,
  ein von einer Adresse importiertes Bild), wird abgelehnt, wenn die Verbindung abbricht, bevor die ganze Datei
  angekommen ist, statt abgeschnitten behalten zu werden; das Kopieren lässt sich erneut versuchen.
- Adressen mit einer fehlerhaften Escape-Sequenz (etwa `%E9` allein oder `100%`) verursachen keine Serverfehler mehr:
  Ein von einem solchen Link importiertes Titelbild behält den Dateinamen, wie er geschrieben ist, ein Sicherungsordner,
  der eine so benannte Datei enthält, wird weiterhin aufgeräumt, eine Notion-Formel, die eine solche Eigenschaft nennt,
  wird weiterhin übersetzt, und eine Plugin-Adresse, die sich nicht dekodieren lässt, antwortet „nicht gefunden“. Die
  Plugins CalDAV und Nextcloud lesen solche Namen, wie sie geschrieben sind.
- Ein Seitentitel oder Instanzname mit `$'` oder `$&` kopiert keine Teile der Seite mehr in den Titel öffentlicher
  Seiten und des Browser-Tabs.
- Desktop-App: Das erste Konto legt nur die App an. Bis dahin war die Einrichtung auf dem lokalen Server offen, sodass
  ein anderes Programm auf dem Computer den Administrator hätte anlegen können, mit dem sich die App dann anmeldet.
- Plugin Google Kalender: Nach dem Verbinden nimmt der Weg zurück in die App nur einen Pfad der Website an; ein
  Backslash oder ein Tabulator darin konnte auf eine andere Website führen.
- Notion-Importe laden Dateien über die abgesicherten Anfragen des Servers herunter: nie von einer Adresse im eigenen
  Netzwerk des Servers, was auch immer die importierten Seiten nennen.
- Datenbankimporte behalten nur Ansichten mit gültigen Einstellungen und lassen Ansichten weg, die eine bestimmte Zeile
  einer anderen Datenbank nennen, wie es Exporte tun.
- Vorlagendateien, deren Verknüpfungen aus der Datei hinaus zeigen, werden abgelehnt: Importiert, konnte eine solche
  Verknüpfung eine Datenbank des Servers erreichen oder über das Gegenstück der Verknüpfung in eine ihrer Spalten
  schreiben.
- Das Aktivitätsprotokoll behält die Reihenfolge der Ereignisse bei, wenn die Systemuhr verstellt wird.
- Ansichtsfilter und Regeln der bedingten Formatierung, die eine Option einer Auswahl, eines Status oder einer
  Mehrfachauswahl über ihre Beschriftung nennen (z. B. „Erledigt“), greifen jetzt wie die ID der Option: Beim Schreiben
  wird die Beschriftung als ID gespeichert, und gespeicherte Beschriftungen werden ebenso gelesen.
- Bedingte Formatierung: Das Panel „Format“ macht die Seite nicht mehr leer, wenn es bei einer Ansicht ohne Regeln neu
  gezeichnet wird (ein instabiles leeres Array ließ es sich endlos selbst aktualisieren).
- Eindeutigkeitsregeln: Eine aus dem Papierkorb wiederhergestellte Zeile konnte einen Wert wiederholen, den eine andere
  Zeile in der Zwischenzeit übernommen hatte; die Wiederherstellung wird jetzt mit Nennung dieser Zeile abgelehnt, bis
  der Wert wieder frei ist.
- Eindeutigkeitsregeln: Der Import einer CSV-Datei in eine Datenbank prüfte sie nicht. Eine Datei, die einen Wert
  wiederholt, gegenüber den schon vorhandenen Zeilen oder in sich selbst, wird jetzt als Ganzes abgelehnt
  (`409 unique_violation`, mit Liste der Werte).
- Öffentliche Button-Formulare: Besucher, deren Antwort einen eindeutigen Wert wiederholte, sahen, welche Zeile ihn
  schon hatte; jetzt erhalten sie eine kurze Meldung, wie im öffentlichen Formular einer Datenbank.
- Persönliche API-Tokens: Eine Anfrage, deren Pfad mit maskierten Zeichen geschrieben war, konnte eine Route erreichen,
  die Tokens und Gästen verwehrt ist; jede solche Prüfung betrachtet den Pfad jetzt so, wie der Server ihn zuordnet.
  Tokens können das öffentliche Formular einer Datenbank nicht mehr anlegen, lesen oder entfernen, wie bei anderen
  öffentlichen Links.
- Einbettungsblöcke: Ein Link auf eine andere Website, deren Adresse nur die Adresse eines Players enthält (etwa
  `vimeo.com/123` in Pfad oder Query), erscheint als Linkvorschau, nicht mehr als dieser Player. Eine
  Google-Maps-Einbettung wird immer von www.google.com angezeigt, welche Google-Adresse auch eingefügt wurde.
- Formeln: Eine Spalte in einen Namen mit Backslash oder Dollarzeichen umzubenennen (etwa `C:\new` oder `Prix $1`),
  macht die Formeln, die sie lesen, nicht mehr kaputt; sie lesen die Spalte unter ihrem neuen Namen weiter, auch nach
  späteren Umbenennungen. Formeln, die den Namen der Spalte zwischen einfachen Anführungszeichen oder « », mit
  Escape-Sequenzen oder als `Prop(…)` schreiben, folgen einer Umbenennung ebenfalls.
- Einige Prüfungen brauchten bei langem, ungewöhnlichem Text sehr lange und hielten so lange den Server auf: Blocknamen
  in über die API gesendeten Seiteninhalten, `{{…}}`-Variablen in den Schritten von Buttons, reguläre Ausdrücke in
  Formeln, E-Mail-Adressen, die der Identitätsanbieter über SCIM oder bei der Anmeldung sendet, und die für eine
  Mini-Website eingegebene Domain. Sie lehnen solchen Text jetzt sofort ab oder lesen ihn in einem Durchgang. Adressen
  mit mehr als 254 Zeichen werden nicht angenommen, wie überall sonst, und SCIM kann die Adresse eines Kontos nicht mehr
  in Text ändern, der keine Adresse ist.
- Eine beim Hochladen ans Ende einer Seite angefügte Datei (`?insert=true` oder eine mit `insertIntoPage` erstellte
  Upload-Adresse) wird auch ohne das Arabic Letter Mark und ohne Zeilen- oder Absatztrennzeichen benannt, wie schon ohne
  Steuerzeichen und die anderen Richtungsmarken: Sie konnten den Namen umordnen oder seine Zeile umbrechen.
- Eine Datei, die gelöscht wird, während eine Sicherung geschrieben wird, bleibt bis zum Ende der Sicherung erhalten,
  und eine Datei, die während einer Sicherung verschwindet, lässt die Sicherung scheitern, statt den Server anzuhalten.
- macOS-Desktop-App: Neben den Bestätigungen aus 6.0.0 öffnen sich auch Fehlermeldungen (eine Änderung, ein Upload oder
  ein Verschieben, die fehlgeschlagen sind) und die Frage der Werkzeugleiste des Editors nach der Adresse eines Links in
  eigenen Dialogen der App. Das macOS-Fenster zeigte beides nicht an: Ein Fehler blieb unbemerkt, und kein Link wurde
  hinzugefügt. Enter bestätigt, Escape oder ein Klick neben den Dialog bricht ab; das Menü, aus dem gefragt wurde,
  bleibt bis zur Antwort offen. Gleichzeitig eintreffende Fehlermeldungen erscheinen nacheinander, dieselbe nur einmal.
  Die Adresse eines Links folgt der Regel von Link-Zellen: https:// wird ergänzt, wenn kein Schema angegeben ist, und
  alles außer einer Web-, E-Mail- oder Telefonadresse wird mit einer Meldung abgelehnt. Die mitgelieferten Plugins
  fragen ebenfalls in diesen Dialogen (CalDAV oder Google Kalender trennen, eine Synchronisierung beenden, den
  Google-Client ändern, einen weiteren Testlauf starten), und andere Plugins können das mit `ui.confirm`, `ui.alert` und
  `ui.prompt` (docs/PLUGINS.md).
- Desktop-App: Zurückgehen von einem Server (Zurück-Taste oder -Geste) zeigt die Liste der Server, statt denselben
  Server wieder zu öffnen.
- Auf Smartphones und Tablets setzt das Tippen auf eine Karte, eine Zeile oder einen Termin eines Datenbank- oder
  Kalenderblocks in einer Seite oder auf eine Schaltfläche („Mehr anzeigen“, „Alle anzeigen“), einen Link oder ein
  Kontrollkästchen darin den Fokus nicht mehr in den Editor der Seite (die Tastatur öffnete sich, und hinter dem
  Fenster, das das Tippen öffnet, wurde Text markiert).
- Ein Token, das deinen Eingang oder dein Tagebuch nicht sehen kann (auf andere Bereiche beschränkt oder ohne Zugriff
  auf den Bereich, in den du es verschoben hast), legt davon in deinem persönlichen Bereich kein zweites Exemplar mehr
  an. Das Lesen des Eingangs mit einem Token, auch einem nur lesenden, legt ihn bei einem Konto, das noch keinen hat,
  nicht mehr an: `GET /api/inbox` antwortet `404 no_inbox`, wie `GET /api/journal`.
- Das Anwenden einer Vorlage, aus einer Seite oder aus der Galerie, auch über die API, lehnt jetzt eine Seite ab, die
  schon Inhalt zeigt, statt ihn zu ersetzen.
- scripts/maintainers/upstream-watch.sh liest und schreibt docs/project/upstreams.json auf jeder Plattform als UTF-8:
  Unter Windows bricht es bei einer Notiz mit einem Nicht-ASCII-Zeichen nicht mehr ab, und die Namen der Upstreams
  behalten keinen Wagenrücklauf mehr („refusing non-GitHub URL“).
- Google Kalender und CalDAV: Eine Zeile oder ein Termin, die sich nicht synchronisieren lassen, halten nicht mehr die
  ganze Synchronisierung an; sie werden später erneut versucht.
- Google Kalender: Eine verlorene Antwort oder eine aus dem Papierkorb wiederhergestellte Zeile erzeugt keinen doppelten
  Termin mehr, nur eine widerrufene Autorisierung trennt das Konto, und ein abgelaufenes Sync-Token hinterlässt keine
  Zeilen gelöschter Termine mehr.
- Google Kalender: Das Entfernen des Datums einer Zeile oder das Wiederherstellen einer Zeile aus dem Papierkorb vor der
  nächsten Synchronisierung schickt die Zeile bei der nächsten Synchronisierung nicht mehr in den Papierkorb.
- Google Kalender und CalDAV: Ein Datum einer Zeile, das als Zeitpunkt oder mit Sekunden geschrieben ist, macht die
  Synchronisierung nicht mehr kaputt; Uhrzeiten von Google-Terminen ohne Zeitzonenversatz werden in der eigenen Zeitzone
  des Termins gelesen.
- CalDAV: Ein Server, der die Änderung eines Termins ablehnt, wird nicht mehr als abgelehnte Anmeldung gemeldet, und
  eine gelöschte Datumsspalte wird als solche gemeldet.
- Das gespeicherte Geheimnis eines Plugins wird gelöscht, wenn sich die Adresse, der Dienst oder der Client ändert, zu
  dem es gehört, außer beim selben Speichern wird ein neues eingegeben; das Einstellungsformular sagt das vor dem
  Speichern, und das Aktivitätsprotokoll hält es fest. Das betrifft die Schlüssel des KI-Assistenten, den
  Clientschlüssel von Google Kalender und das Azure-DevOps-Token der Testläufe. Der Schlüssel des KI-Assistenten für die
  Suche nach Bedeutung entfällt, wenn sich sein eigener Dienst oder seine Adresse ändert, und auch, wenn sich Dienst
  oder Adresse des Modells ändern, da er ohne eigene Adresse an die Adresse des Modells gesendet wird. Der KI-Assistent
  sendet den Schlüssel des Modells nicht mehr an eine andere Adresse, die für die Suche nach Bedeutung eingegeben wurde.
- Linkvorschauen lesen für Gäste nie das lokale Netzwerk, und eine Vorschau einer lokalen Adresse wird Gästen nicht mehr
  aus dem Cache geliefert.
- Testläufe: Gäste erhalten Titel und Status von Azure-DevOps-Tickets erst, wenn sie einen Satz Testdatenbanken öffnen
  dürfen.
- KI-Assistent: Mehrere im selben Moment gesendete Anfragen können nicht mehr alle als letzte Anfrage des Tages
  durchkommen.
- KI-Assistent: Die Anfrage an den Dienst endet jetzt, sobald du gehst (Panel geschlossen, Stoppen), auch vor dem ersten
  Teil der Antwort und während der Dienst schweigt.
- KI-Assistent: Bei Fragen zu allem kann eine Seite, die du nicht lesen darfst, die Abschnitte von Seiten, die du lesen
  darfst, nicht mehr aus der Antwort verdrängen.
- KI-Assistent: Warum das Modell nicht erreichbar ist (was eine Adresse im lokalen Netzwerk verraten kann), wird nur
  Administratoren angezeigt.
- KI-Assistent: Eine Antwort, die das Modell nach ihrem Beginn verweigert, wird verworfen, statt teilweise behalten zu
  werden, und eine Antwort, die der Dienst angehalten hat, oder ein von Mistral gemeldeter Fehler werden als solche
  angezeigt statt als fertige Antwort.
- Suche in angehängten Dateien: Das Lesen des Textes von Bildern und Scans (OCR) nutzt nur noch einen Thread des
  Prozessors, damit es den Server nicht mehr bremst, und endet mit dem Server, statt noch bis zu zwei Minuten
  weiterzulaufen.

### Hinweise von Nootion zu 6.1.0 (2026-12-18), im Wortlaut

#### Added

- Ein PDF in seiner Vorschau umbenennen (#112): Ein Stift neben seinem Namen, im Block und im Vollbild, benennt die
  Datei um (den Namen, unter dem sie heruntergeladen wird) und den Titel der Blöcke, die sie zeigen, in allen Seiten,
  die Sie bearbeiten dürfen. Ein Block mit eigenem Titel behält ihn. Enter speichert, Escape bricht ab; ein leerer Name
  wird abgelehnt, die Dateiendung bleibt.
- Angehängte Dateien löschen (#115): **Datei löschen** im Menü eines Bild-, Video-, Audio-, PDF- oder Datei-Blocks und
  eine Schaltfläche neben jeder Datei einer Dateien-Zelle entfernen die Datei nach einer Bestätigung vom Server,
  zusammen mit dem Block (bzw. aus der Zelle). Das wird abgelehnt, solange eine andere Seite, ein Titelbild, eine
  Vorlage… die Datei noch zeigt: Die Meldung sagt, wo. Dateien, die nichts mehr zeigt (gelöschte Blöcke, geleerte
  Zellen, abgelegte, aber nie platzierte Bilder), werden nach 7 Tagen von selbst gelöscht, außer eine ältere Version
  einer Seite zeigt sie noch.
- Audio-Block (#116): `/audio` oder ein hochgeladener, abgelegter oder eingefügter Ton wird in der Seite abgespielt,
  mit Wiedergabe/Pause, Fortschrittsleiste, Zeit, Lautstärke, einer Geschwindigkeitstaste (1× bis 2×) und einer
  Download-Schaltfläche. MP3, M4A, WAV, OGG, Opus, AAC und FLAC. Töne, die schon in Datei-Blöcken liegen, spielen dort
  ebenfalls; Importe aus anderen Werkzeugen, `<audio>`-Tags und allein auf ihrer Zeile verlinkte Töne werden zu
  Audio-Blöcken.

#### Fixed

- Smartphones und Tablets: Ein Tippen auf einen Link in einer bearbeitbaren Seite öffnet ihn (#110), wie ein Klick am
  Computer (eine Seite der Website in der App, eine andere Website in einem neuen Tab, eine angehängte Datei in ihrem
  Betrachter). Vorher setzte das Tippen den Cursor in den Link und öffnete die Tastatur. Langes Drücken setzt weiterhin
  den Cursor, um den Link zu bearbeiten.
- Bildbetrachter auf Touchscreens (#108): Zwei Finger zoomen das Bild (bis 6×) statt der ganzen Seite, ein Finger
  verschiebt es im Zoom, doppeltes Tippen zoomt auf die Stelle oder zurück, und Wischen nach unten schließt den
  Betrachter. Ein Tippen auf ein Bild öffnet es (auf einer bearbeitbaren Seite wählt das erste Tippen es aus, das
  zweite öffnet es).
- Bilder öffnen sich auch auf gesperrten Seiten im Vollbild (#109): Ein Klick konnte nichts öffnen.
- PDF-Vorschau auf dem Smartphone (#114): Zwei Finger zoomen die Seiten (50 % bis 300 %) um die gezoomte Stelle, und die
  Zoom-Schaltflächen − und + werden auf kleinen Bildschirmen angezeigt.
- Ein PDF oder Bild im Vollbild zu öffnen nimmt den Cursor aus der Seite (#111): Die Tastatur des Smartphones bleibt
  nicht mehr über der Vorschau, und Tippen ändert nicht mehr die Seite dahinter (auch in Safari, Firefox und der
  macOS-App).
- Links auf angehängte Dateien (`/api/attachments/…`) öffnen sich wie der Block der Datei (#113): ein PDF im Betrachter,
  ein Bild im Bildbetrachter, andere Dateien werden heruntergeladen. Vorher schickten sie die App zur Startseite und
  machten „Zurück“ unbrauchbar (vor allem in der installierten App) oder öffneten aus der Desktop-App die Anmeldeseite
  des Browsers.
- Ein hochgeladenes Seitensymbol in einem Link auf die Seite steht wieder auf Höhe des Textes (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Docker-Image: Das Image von 6.0.0 wurde nie veröffentlicht, weil sein Build bei der Emulation von arm64 abstürzte.
  Jede Plattform wird jetzt auf einer Maschine ihrer Art gebaut, und 6.0.1 bringt das Image für amd64 und arm64.

## [6.0.0] - 2026-12-16

### Added

- Wert-Block für Dashboards und Kennzahlen (#97): „/value“ zeigt eine Zahl aus einer Datenbank, groß. Entweder eine
  Berechnung über die Zeilen einer Ansicht (Anzahl, Summe, Durchschnitt, Median, Min, Max, % angehakt…, wie in der
  Fußzeile einer Tabelle) oder der Wert einer Eigenschaft einer Zeile (auch Formel oder Rollup). Jede Kachel hat eine
  Beschriftung, ein Symbol, drei Größen, eine Farbe und Farben nach Schwellenwert (z. B. rot unter 0, grün ab 1.000).
  Mit einer Datumsspalte zeichnet sie eine kleine Kurve pro Tag, Woche, Monat, Quartal oder Jahr (auf Wunsch kumuliert,
  für einen Saldo) und die Veränderung zur vorigen Periode, in Grün oder Rot (ein Rückgang kann eine gute Nachricht
  sein). Die Kacheln aktualisieren sich live. Die Demoseite und die Vorlage „Budget“ zeigen einige.
- Die Demoseite („Nootion entdecken“) gibt es jetzt auch auf Deutsch, Spanisch und Italienisch.
- Diagramme: Durchschnitt, Minimum oder Maximum einer Spalte neben der Summe, Datumswerte gruppiert nach Tag, Woche,
  Monat, Quartal oder Jahr, eine kumulierte Summe für Linien und Säulen und ein eigener Titel.
- Eine Seite gleich beim Erstellen benennen (#93): Eine neue Seite öffnet sich mit dem Cursor im Titel, der Text
  markiert, aus der Seitenleiste, der Befehlspalette, der Vorlagengalerie oder einer neuen Datenbankzeile; auch der
  Befehl „/page“ öffnet die Unterseite, die er anlegt. Eine persönliche Einstellung, standardmäßig an, unter Mein
  Konto › Darstellung und in der Einführungstour.
- Datenbankseiten: Eigenschaften einer als Seite geöffneten Zeile ausblenden (#98). Jede Eigenschaft kann auf *Immer
  anzeigen*, *Ausblenden, wenn leer* oder *Immer ausblenden* stehen, über ihren Namen auf der Seite oder das Menü ihrer
  Spalte; ausgeblendete landen unter „N weitere Eigenschaften“. Mein Konto › Darstellung und die Einführungstour
  wählen, wie Eigenschaften erscheinen (sichtbar, eingeklappt oder ausgeblendet), und die Seite einer Zeile kann über
  ihr ⋯-Menü für alle wählen. Öffentliche Seiten folgen denselben Einstellungen.
- Datenbanken: Das Menü „Eigenschaften“ jeder Ansicht fügt eine Eigenschaft hinzu und öffnet die Einstellungen jeder
  Eigenschaft (umbenennen, Typ, Optionen, löschen). Auf Telefonen, wo eine Tabelle als Karten ohne Kopfzeile erscheint,
  ging das bisher gar nicht.
- Blöcke in eine Unterseite ziehen: Ein Block oder mehrere markierte Blöcke, an ihrem Griff auf den Link einer
  Unterseite (oder einer beliebigen Seite) gezogen, wandern ans Ende dieser Seite. Strg+Z holt sie zurück. Eine Seite,
  die sie nicht aufnehmen kann (keine Bearbeitungsrechte, gesperrt, eine Datenbank), lässt sie an ihrem Platz und
  sagt, warum.
- Nextcloud-Videos im Video-Block: Einen öffentlichen Nextcloud-Freigabelink einfügen, und das Video wird direkt aus
  Nextcloud abgespielt, für alle, die die Seite öffnen, auch auf öffentlichen Seiten, mit jedem Nextcloud-Server. Mit
  aktiviertem Nextcloud-Plugin wählt dessen Schaltfläche in einem leeren Video-Block ein Video aus und kopiert es in
  die Seite. Für Plugins: `registerFileSource` erhält jetzt `accept` („video/“ in einem Video-Block).
- Eine Android-App für Googlebooks (Intel und Arm), veröffentlicht mit den Installern für Windows, macOS und Linux:
  Sie verbindet sich wie die Desktop-App mit Nootion-Servern, merkt sich mehrere und öffnet den letzten wieder.
- Das Fenster mit den Neuigkeiten nach einem Update erscheint jetzt in Ihrer Sprache (Deutsch, Französisch, Spanisch oder
  Italienisch), nicht mehr nur auf Englisch. Ältere, nie übersetzte Versionen bleiben auf Englisch.
- Mein Konto › Diagnose: die letzten 20 Starts der App auf diesem Gerät (geöffnet, neu geladen, zurück nach dem
  Entladen im Hintergrund), mit der angezeigten Seite und der letzten Geste davor. Bleibt nur auf dem Gerät; eine
  Schaltfläche kopiert die Liste, um sie einem Fehlerbericht beizufügen.

### Fixed

- Telefone: „Zum Aktualisieren ziehen“ lädt die App nicht mehr neu, wenn ein Finger beim Tippen oben in der
  Seitenleiste oder auf einer Seite leicht nach unten rutscht (#95).
- macOS-Desktop-App: Bestätigungen (eine Spalte, eine Ansicht, Zeilen, einen Kommentar löschen…) öffnen sich jetzt in
  einem eigenen Dialog der App. Das macOS-Fenster zeigte gar keinen Dialog an und wertete das als „Abbrechen“, sodass
  die Aktion nie ausgeführt wurde (#103).

## [5.0.1] - 2026-12-14

Whispmind enthält die Nootion-Versionen 5.0.0 und 5.0.1, deren Hinweise so bleiben, wie Nootion sie geschrieben hat. Wo
sie Nootion nennen, lies Whispmind: Vorlagen werden als `.whispmind-template.json`-Dateien exportiert, Farbthemen als
`.whispmind-theme.json`-Dateien, und das Menü der Desktop-App heißt Whispmind › Plugin-Ordner öffnen. Nummern wie (#96)
sind die der Issue-Verwaltung von Nootion.

### Fixed

- Graph auf Telefonen und Tablets: Zwei Finger zoomen den Graphen, ein Finger verschiebt ihn, ohne dass die ganze
  Seite zoomt (Firefox auf Android, auch als installierte App). Wird beim Zoomen ein Finger angehoben, geht das
  Verschieben weiter, und ein Zoom öffnet nicht mehr die Seite unter dem Finger (#96).
- Seitenleiste auf Telefonen: Das Antippen einer Seite oder eines Favoriten lädt nicht mehr manchmal die ganze App neu,
  statt sie zu öffnen (Firefox auf Android, auch als installierte App). Auf Touchscreens werden die Zeilen nicht mehr
  gezogen, und ein App-Link, der dort losgelassen wird, wo ihn nichts annimmt, wird nicht mehr vom Browser geöffnet.
  Favoriten werden dort mit Pfeilen nach oben und unten sortiert. Seiten werden weiterhin über ihr „…“-Menü verschoben
  (#95).
- Datenbanken auf Telefonen: Die Reihe der Ansichts-Tabs und die Werkzeugleiste verbreitern die Seite nicht mehr, die
  sonst seitlich scrollte; jede scrollt in ihrem eigenen Streifen (#94).
