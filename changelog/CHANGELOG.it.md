# Registro delle modifiche (italiano)

Traduzione delle note di versione di [CHANGELOG.md](../CHANGELOG.md), mostrata nella finestra «Novità di Whispmind»
dopo un aggiornamento. Una versione assente da questo file viene mostrata in inglese.

## [5.0.1] - 2026-12-14

Whispmind 5.0.1 riunisce le versioni 5.0.0 e 5.0.1 di Nootion, le cui note sono conservate così come Nootion le ha
scritte. Dove nominano Nootion, leggi Whispmind: i modelli si esportano come file `.whispmind-template.json`, i temi
come file `.whispmind-theme.json`, e il menu dell'app desktop è Whispmind › Apri la cartella dei plugin. I numeri come
(#96) sono quelli del tracker delle segnalazioni di Nootion.

### Fixed

- Grafo su telefoni e tablet: due dita zoomano il grafo e un dito lo sposta, senza che si ingrandisca tutta la pagina
  (Firefox su Android, app installata compresa). Sollevare un dito durante lo zoom continua lo spostamento, e uno zoom
  non apre più la pagina sotto il dito (#96).
- Barra laterale sui telefoni: toccare una pagina o un preferito non ricarica più a volte tutta l'app invece di
  aprirlo (Firefox su Android, app installata compresa). Sugli schermi touch le righe non si trascinano più, e un link
  dell'app lasciato dove nulla lo accetta non viene più aperto dal browser. I preferiti si ordinano lì con frecce su e
  giù. Le pagine si spostano sempre dal loro menu «…» (#95).
- Database sui telefoni: la riga delle schede di vista e la barra degli strumenti non allargano più la pagina, che
  scorreva di lato; ognuna scorre nella propria striscia (#94).
