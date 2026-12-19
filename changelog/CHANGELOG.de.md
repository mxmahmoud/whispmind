# Änderungsprotokoll (Deutsch)

Übersetzung der Versionshinweise aus [CHANGELOG.md](../CHANGELOG.md), angezeigt im Fenster „Neu in Whispmind“ nach
einem Update. Eine Version, die hier fehlt, wird auf Englisch angezeigt.

## [5.0.1] - 2026-12-14

Whispmind 5.0.1 enthält die Nootion-Versionen 5.0.0 und 5.0.1, deren Hinweise so bleiben, wie Nootion sie geschrieben
hat. Wo sie Nootion nennen, lies Whispmind: Vorlagen werden als `.whispmind-template.json`-Dateien exportiert,
Farbthemen als `.whispmind-theme.json`-Dateien, und das Menü der Desktop-App heißt Whispmind › Plugin-Ordner öffnen.
Nummern wie (#96) sind die der Issue-Verwaltung von Nootion.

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
