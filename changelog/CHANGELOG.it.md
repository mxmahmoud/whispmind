# Registro delle modifiche (italiano)

Traduzione delle note di versione di [CHANGELOG.md](../CHANGELOG.md), mostrata nella finestra «Novità di Whispmind»
dopo un aggiornamento. Una versione assente da questo file viene mostrata in inglese.

## [6.8.0] - 2027-01-02

Whispmind 6.8.0 contiene la maggior parte della versione 6.5.0 di Nootion e di ciò che è venuto dopo, riscritta; le
schede di vista che mostrano un altro database non ci sono ancora. Le impostazioni hanno molto meno testo. La prima voce
sotto «Corretto» è un motivo per aggiornare presto. Il numero è proprio di Whispmind, per novità più grandi. Le
[note di Nootion](https://github.com/btronquo/Nootion/blob/6428fa7afa28561627e6922c6a541e66449b1ab8/CHANGELOG.md#650---2027-01-01)
dicono di più sulla sua versione.

Da sapere prima di aggiornare: fai un backup della cartella dei dati e aggiorna prima il server, poi le app desktop. Al
primo avvio vengono eseguite quattro piccole migrazioni. Appena uno spazio contiene un riferimento a un blocco, le app
desktop precedenti alla 6.8.0 smettono di sincronizzare quello spazio finché non vengono aggiornate, e le schede rimaste
aperte chiedono di essere ricaricate nella pagina che contiene il riferimento. Puoi tornare alla 6.7.1 con la stessa
cartella dei dati: non si perde nulla, e ritrovi le novità con l'aggiornamento successivo. Fino ad allora tornano anche
gli errori corretti qui.

### Added

- Blocchi: **Sposta in…**, nel loro menu, li porta in un'altra pagina, e i loro link li seguono. Incollato in un testo,
  un link così diventa un riferimento che mostra il testo del blocco.
- Editor: un quarto livello di titolo, **Trasforma in** per più blocchi insieme e **Trasforma in tabella semplice** per
  un database.
- Database: **Applica un modello** dà un modello a righe già esistenti, fino a 100 alla volta, e riempie solo le celle
  vuote. Una colonna di file può dare a ogni riga la sua copertina.
- Database: ordina le schede delle viste, da' loro un'icona propria e nascondi i filtri con un clic su **Filtra**. Ci
  sono 27 valute, e scegli la tua predefinita in **Il mio account › Lingua**.
- Cerca le parole esatte tra virgolette e scegli le tue scorciatoie in **Il mio account › Scorciatoie da tastiera**.

### Changed

- Impostazioni e plugin mostrano un nome e al massimo una riga breve; il resto è dietro la **ⓘ** o sotto **Altro**. Ciò
  che lascia il server, costa o non si può annullare resta in vista (docs/PLUGINS.md,
  [#123](https://github.com/mxmahmoud/whispmind/issues/123)).
- Sul telefono, scelte, date e file si aprono dal basso, e le righe come pagine. Le sezioni della barra laterale si
  possono chiudere.
- I diagrammi hanno un nuovo aspetto (Mermaid 13). Spariscono lo stile disegnato a mano e quasi tutto l'HTML nelle
  etichette.
- Gli agenti IA mettono una nuova riga al suo posto in un solo passaggio, e una discussione risolta da uno di loro ora
  lo dice.

### Fixed

- Un link a una pagina web malevola poteva bloccare l'intero server, e così anche un calendario o un file creato
  apposta. Anche la 6.7.1 ha questo errore: aggiorna presto.
- Spostando blocchi in un'altra pagina non si perde più ciò che altri vi scrivono nel frattempo, né le viste di un
  database collegato. Le viste aggiunte a un database collegato nell'app desktop non diventano più schede del database
  stesso.
- Le date scritte a parole restano quando una colonna diventa una colonna di date, e anche nei file CSV. Prima di un
  cambio di tipo vedi quanti valori cancellerebbe.
- Agenti IA: riscrivere una sezione non cancella più quella dopo quando sotto il titolo di quest'ultima ci sono blocchi
  rientrati.

## [6.7.1] - 2027-01-02

Prima di aggiornare fai come sempre un backup della cartella dei dati; dopo, ricarica tutte le schede aperte.

### Fixed

- Chat vocale: quando spegni il microfono subito dopo aver parlato, ciò che hai detto riceve risposta
  ([#119](https://github.com/mxmahmoud/whispmind/issues/119)).

## [6.7.0] - 2027-01-01

Whispmind 6.7.0 riguarda una chat vocale che risponde prima e che puoi interrompere parlando, e gli agenti IA che
colleghi tramite MCP. Con un servizio vocale senti la risposta circa un secondo prima. Gli agenti ricevono un elenco di
strumenti lungo meno della metà, e scegli tu quali gruppi di strumenti. Modificano molte righe in un solo passaggio e
possono tornare indietro, importano ed esportano file CSV, ripetono modelli secondo un calendario e attivano i
sottoelementi. Dove il tuo client lo permette, una pagina la scegli tu, e prima di qualcosa di irreversibile Whispmind
chiede a te e non al modello. Il server parla la versione attuale del protocollo, 2026-07-28, e quelle precedenti come
prima. Tre errori che ha anche la 6.6.0 sono corretti e sono un motivo per aggiornare presto: sono i primi sotto
«Corretto». Il numero 6.7.0 è proprio di Whispmind, per una versione con novità più grandi: l'ultima versione di
Nootion che contiene resta la 6.4.0.

Da sapere prima di aggiornare: fai un backup della cartella dei dati, come prima di ogni aggiornamento. Tre piccole
migrazioni, dalla 0097 alla 0099, richiedono un attimo. Aggiungono colonne ai token API e agli indirizzi di download, e
non cambiano nulla per i token che ci sono già. Nessuno deve accedere di nuovo, e le app collegate restano collegate,
conservano tutti i loro strumenti e ricevono quelli nuovi. Dopo l'aggiornamento, ricarica tutte le schede aperte. Le
app della 6.6.0 continuano a funzionare con il nuovo server. Nella chat vocale con un servizio vocale, ciò che hai
detto viene inviato dopo 0,7 secondi di silenzio, prima di quanto accadesse finora; se continui a parlare, alla fine
viene inviato tutto un'altra volta, e questa è una richiesta in più. È il primo modello per la lettura ad alta voce a
decidere quando senti qualcosa: docs/AI_ASSISTANT.md riporta i tempi. Un'app che colleghi d'ora in poi, e un nuovo
token API che può scrivere, cominciano con gli strumenti di **Pagine e righe**: spunta ciò che serve in più all'agente.
Mentre qualcuno collega un'app che si identifica con un indirizzo, il server carica da lì un piccolo file; gli
amministratori possono disattivarlo in **Amministrazione › Sicurezza**.

Se usi script o agenti IA: tramite MCP, `search` risponde `{ "results": [...] }` invece di un semplice elenco, e tutte
le risposte sono JSON su una sola riga. `read_page` dà al massimo 100.000 caratteri alla volta, a meno che `maxChars`
non ne chieda di più, e `list_pages` risponde a parti per uno spazio con più di 1.000 pagine. `search` senza parole e
senza filtri dà le ultime cose modificate, mentre prima non trovava nulla. Un rifiuto non comincia più con «MCP error
-32602», e un messaggio malformato riceve altri codici di errore. L'elenco degli strumenti si limita a nominare le
impostazioni grandi; `describe_format` le dà per intero. Nel Markdown di una pagina, una data si legge
`[2027-01-08 09:00](date:2027-01-08T09:00)`, anche tramite l'API; ciò che scrivi in questa forma diventa una data, e i
testi letti prima sono ancora riconosciuti. Prima di qualcosa di irreversibile, un client della versione 2026-07-28 del
protocollo che può mostrare domande ora chiede alla persona, mentre prima bastava `confirm`. Ciò che gira senza che
nessuno guardi lì viene rifiutato: attiva **Lavora senza di me** per la sua connessione, in **Il mio account › Token
API › Cambia strumenti**. Tre cose che prima passavano senza `confirm: true` ora lo richiedono: ripristinare una
colonna convertita quando da allora sono state modificate delle righe (anche tramite l'API), eliminare una colonna
svuotata da una conversione, ed eliminare una colonna o un'opzione che hanno ancora solo righe nel cestino. I client
con un elenco di pagine da scegliere caricano, appena si collegano, i titoli delle ultime modificate (docs/MCP.md).

Anche per gli script: nel file CSV di un database, un testo che sembra una formula è preceduto da un `'`, che uno
script deve togliere; nel JSON non c'è. Con un token, l'importazione di un file CSV trova le persone solo negli spazi
che il token raggiunge. Tralascia un giorno che non esiste, e risponde `400 too_many_options` quando una colonna
riceverebbe più di 5.000 nuove opzioni. `POST /api/databases/:id/rows/match` restituisce i valori di `patch` con i nomi
con cui sono stati inviati (docs/API.md).

Tornare alla 6.6.0 funziona, e per farlo quel backup non serve. Lì gli agenti perdono i nuovi strumenti, e una
connessione con solo alcuni gruppi di strumenti li ha tutti. Nessuno viene interpellato prima di ciò che è
irreversibile, le date in Markdown tornano a essere semplice testo, e tornano anche i tre errori che sono i primi sotto
«Corretto». Ricarica allora tutte le schede aperte.

### Added

- Chat vocale: interrompi l'assistente parlando. Attiva **Interrompere parlando** in fondo alla finestra vocale e
  comincia semplicemente a parlare: tace e ti ascolta. Dopo un rumore, un colpo di tosse o un «va bene», riprende
  dall'inizio della frase. **Prova** dice se il tuo dispositivo ti sente mentre parla, e che cosa fare altrimenti.
  All'inizio è disattivato, si imposta su ogni dispositivo e richiede un servizio vocale che ascolti; con il
  riconoscimento vocale di un browser o di un telefono, si interrompe con un tocco (docs/AI_ASSISTANT.md,
  [#81](https://github.com/mxmahmoud/whispmind/issues/81)).
- Amministrazione › Plugin › Assistente IA: **Prova il servizio vocale** dice quando sono arrivate le prime parole, e
  non solo quando è arrivato tutto, così puoi mettere per primo il modello più veloce (docs/AI_ASSISTANT.md).
- MCP: prima di qualcosa di irreversibile Whispmind chiede a te e non al modello, se il tuo client può mostrare una
  domanda: «Eliminare la colonna «Telefono» di «Ospiti» con 312 valori? L'operazione è irreversibile.» Vale anche per
  le opzioni usate dalle righe, i collegamenti dei sottoelementi, le viste, le routine, i file allegati, una pagina che
  passa a un altro spazio e una riscrittura che farebbe perdere grafici o file. Solo il tuo sì la fa partire. Per ciò
  che gira senza che nessuno guardi c'è **Lavora senza di me**, in **Il mio account › Token API › Cambia strumenti**. È
  un aiuto e non un blocco: a proteggerti sono gli spazi che scegli e **Sola lettura** (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: scegli quali gruppi di strumenti riceve un agente, quando autorizzi un'app e con un nuovo token API: **Pagine e
  righe**, **Costruire database**, **Dashboard**, **Routine**, **Operazioni in blocco e scambio**. Con meno strumenti
  un agente è più veloce e sbaglia meno. Le nuove connessioni che possono scrivere cominciano con il primo gruppo, e
  quelle che ci sono già li conservano tutti. Puoi cambiarlo in qualsiasi momento in **Il mio account › Token API**.
  Neanche questo è un blocco: tramite l'API, un token può fare tutto ciò che i suoi spazi e il suo accesso consentono
  (docs/MCP.md, [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: «togli i 60 ordini annullati» e «segna questi 40 come fatti» sono un solo passaggio ciascuno. `trash_page` e
  `restore_from_trash` accettano fino a 100 pagine o righe, `add_database_rows` e `update_database_rows` fino a 100
  righe senza altri preparativi. Più di dieci vanno nel cestino solo dopo una conferma, e la risposta le nomina
  (docs/MCP.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: quando cambiano delle celle, la risposta dice che cosa contenevano prima, così «annulla» funziona. Ciò che
  qualcuno ha cambiato nel frattempo resta com'è (docs/MCP.md,
  [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: `import_database` aggiunge anche le righe di un file CSV, come un estratto conto, a un database esistente. Si
  può provare prima, salta le righe sopra le intestazioni, dice che cosa è stato tralasciato e aggiunge colonne e
  opzioni solo su richiesta. `create_database_export` dà un database, o una delle sue viste, anche come CSV o JSON, con
  le formule calcolate: per esempio le fatture aperte per un foglio di calcolo (docs/MCP.md,
  [#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: una data si può scrivere in Markdown, `[ven 8 gen](date:2027-01-08)`. Un'attività che la contiene è prevista per
  quel giorno e compare in **Attività**. Le persone nominate in Markdown restano semplice testo e non ricevono alcun
  avviso (docs/MCP.md, [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: `set_template_schedule` crea più volte una pagina o una riga da un modello, per esempio ogni lunedì alle 8, e
  dice quando sarà la prossima. Quando sostituisce una pianificazione o la termina, la risposta dà quella di prima in
  `previous`. A chi revoca un token viene detto che le routine e i modelli che si ripetono impostati con quel token
  continuano a funzionare (docs/MCP.md, [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: `set_database_structure` attiva e disattiva i sottoelementi e le dipendenze di un database. Disattivandoli si
  eliminano i loro collegamenti, cosa che va confermata (docs/MCP.md,
  [#106](https://github.com/mxmahmoud/whispmind/issues/106)).
- MCP: scegli tu una pagina, con `@` in Claude Code: una delle ultime modificate, o qualsiasi altra con le parole del
  titolo. E ci sono quattro comandi per ciò che si chiede spesso: pianifica la mia giornata, ripercorri la mia
  settimana, riordina le note in arrivo, fanne una tabella. Non cambiano nulla prima che tu sia d'accordo, e l'agente
  risponde nella lingua del tuo account (docs/MCP.md, [#107](https://github.com/mxmahmoud/whispmind/issues/107)).
- MCP: gli agenti leggono le pagine lunghe a parti: solo i titoli, ciò che sta sotto uno di essi, o un certo numero di
  caratteri alla volta. Elencano ciò che sta sotto una pagina, come le note in «In arrivo», e vanno oltre i 50
  risultati di ricerca (docs/MCP.md, [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `describe_format` dice a un agente tutto ciò che si può impostare per viste, widget, colonne e routine, e come
  scrivere i blocchi che Markdown non sa esprimere: colonne, un conto alla rovescia, un registro delle abitudini, un
  pulsante con un modulo (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: la ricerca approfondita e le conoscenze aziendali di ChatGPT trovano i due strumenti che richiedono, `search` e
  `fetch`. Dodici strumenti danno le risposte anche come oggetti e dicono che cosa contengono, per programmi e agenti
  tuoi (docs/MCP.md, [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: il server parla la versione attuale del protocollo, 2026-07-28. I client delle versioni precedenti sono serviti
  allo stesso indirizzo, come prima (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- MCP: un'app può identificarsi con un indirizzo invece di registrarsi. Una connessione così non può essere
  dimenticata: dopo una lunga pausa l'app chiede di nuovo, senza doverla rimuovere e aggiungere da capo. La pagina in
  cui la autorizzi mostra l'host di quell'indirizzo e ti avvisa quando l'accesso va a un programma sul tuo computer.
  L'host compare anche accanto al nome dell'app in **Il mio account › Token API**. Il server carica il piccolo file di
  quell'indirizzo solo per chi ha effettuato l'accesso, mai da un indirizzo privato, e non invia nulla su di te o sulle
  tue pagine. L'interruttore è in Amministrazione › Sicurezza, attivo per impostazione predefinita: **Consenti ad app e
  agenti di identificarsi con un indirizzo**. Se è disattivato, le app si registrano come prima (docs/MCP.md,
  [#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- **Il mio account › Agenti IA (MCP)** ha i passaggi per Claude, ChatGPT, Gemini, Claude Code, Codex, Gemini CLI, VS
  Code e Cursor, con ciò che va digitato pronto da copiare. La guida dice di che cosa ha bisogno ciascuno e che cosa
  non funziona, e che cosa un agente non può fare e perché (docs/MCP.md,
  [#99](https://github.com/mxmahmoud/whispmind/issues/99)).
- API: `section` e `headings` per `GET /api/pages/:id/content`, `dates=true` per `GET /api/workspaces/:id/pages`,
  `offset` per `GET /api/search`, `previous=true` e `expectedRevision` per la modifica di una riga, le pianificazioni
  di tutti i modelli con `GET /api/pages/recurrences`, e altro per importare ed esportare file CSV (docs/API.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#102](https://github.com/mxmahmoud/whispmind/issues/102),
  [#104](https://github.com/mxmahmoud/whispmind/issues/104),
  [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- API: con `?guard=removal`, eliminare una vista, una routine o un file allegato, unire opzioni e spostare una pagina
  in un altro spazio rispondono `409`, con nomi e numeri, finché non si aggiunge `&confirm=true` (docs/API.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- Per i plugin: `reuse` in `net.request` mantiene la connessione per un minuto, per la richiesta successiva allo stesso
  posto (docs/PLUGINS.md).

### Changed

- Chat vocale: con un servizio vocale la risposta si sente circa un secondo prima. Ciò che hai detto viene capito già
  durante la tua pausa, e l'audio viene riprodotto mentre arriva (docs/AI_ASSISTANT.md).
- Chat vocale: con il riconoscimento vocale del browser la risposta arriva fino a mezzo secondo prima: la pausa conta
  dalla tua ultima parola.
- Chat vocale: le frasi brevi che tornano di continuo, come «Fatto. Di' «annulla» per tornare indietro.», vengono
  chieste al servizio vocale una sola volta ogni dieci minuti e si sentono prima (docs/AI_ASSISTANT.md).
- Chat vocale: quando il servizio vocale raggiunge il limite al minuto, la finestra dice in poche parole che nel
  frattempo legge una voce del dispositivo.
- Assistente IA: il server mantiene per un minuto le sue connessioni al servizio di IA e ai servizi vocali, così una
  domanda che ne segue un'altra riceve risposta un po' prima.
- MCP: ciò che un agente riceve prima della tua prima parola è meno della metà di prima, e circa un quinto per una
  nuova connessione. Aiuta soprattutto dove un client carica l'intero elenco degli strumenti, come negli editor e con i
  modelli locali (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93),
  [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: in Claude Code, nove strumenti di tutti i giorni sono caricati subito. Per evitarlo, imposta
  `"alwaysLoad": false` per questo server nella sua configurazione (docs/MCP.md,
  [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: `search` risponde `{ "results": [...] }` invece di un semplice elenco, e con `nextOffset` finché possono
  essercene altri. Tutte le risposte sono JSON su una sola riga (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: `search` senza parole e senza filtri dà le ultime cose modificate. Finora non trovava nulla.
- MCP: `read_page` dà al massimo 100.000 caratteri alla volta, a meno che `maxChars` non ne chieda di più, e dice da
  dove continuare. `list_pages` risponde a parti per uno spazio con più di 1.000 pagine (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `read_page` indica in `inTrash` le pagine collegate che sono nel cestino, così una pagina «In arrivo» già
  riordinata non sembra più ancora piena. Tramite l'API lo fa `trash=true` in `GET /api/pages/:id/content`
  (docs/API.md).
- MCP: «allega questo PDF e dimmi che cosa c'è scritto» funziona in un colpo solo. `read_attachment` aspetta fino a 8
  secondi un file che il server sta leggendo in quel momento.
- MCP e API: una data nel Markdown di una pagina si legge `[2027-01-08 09:00](date:2027-01-08T09:00)`, dove prima era
  semplice testo. Nei file che esporti resta tale (docs/MCP.md, docs/API.md,
  [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: un client della nuova versione del protocollo può conservare l'elenco degli strumenti per cinque minuti. Un
  messaggio malformato riceve codici di errore diversi da prima, il testo di un rifiuto non comincia più con «MCP error
  -32602», e la voce `execution` è sparita dall'elenco degli strumenti, perché diceva solo ciò che è ovvio
  (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- Database: l'importazione di un file CSV trova le persone solo tra quelle che conosci. Gli importi possono essere
  scritti come 1.234,56 e i giorni come 31.12.26 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Per gli script: `POST /api/databases/:id/rows/match` restituisce i valori di `patch` con i nomi con cui sono stati
  inviati (docs/API.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).

### Fixed

- Database: un testo che comincia come una formula restava tale e quale in un file CSV esportato, anche esportando una
  pagina o uno spazio. Un foglio di calcolo calcola un testo simile quando si apre il file, anche se l'ha scritto un
  estraneo come risposta a un modulo pubblico, e potrebbe inviare a qualcun altro ciò che contiene il file. Ora è
  preceduto da un `'`, che un'importazione toglie di nuovo; i numeri e i numeri di telefono restano come sono. La 6.6.0
  e le versioni precedenti hanno questo errore: finché non hai aggiornato, controlla un file del genere come testo
  prima di aprirlo in un foglio di calcolo ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Importazione: un file CSV fatto apposta, con una lunghissima serie di spazi in una colonna di date, poteva tenere
  occupato il server per ore, così che nessuno potesse più lavorarci. Poteva farlo chiunque possa importare un file.
  Anche la 6.6.0 e le versioni precedenti hanno questo errore
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Importazione: un file CSV con centinaia di migliaia di opzioni diverse poteva mandare in crash un piccolo server.
  Poteva farlo chiunque possa importare un file. Ora una colonna riceve da uno stesso file al massimo 5.000 nuove
  opzioni, e un file che ne ha di più viene rifiutato. Anche la 6.6.0 e le versioni precedenti hanno questo errore
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Assistente: quando una colonna dà alle nuove righe il giorno in cui vengono aggiunte, le righe aggiunte
  dall'assistente ricevono il giorno del luogo in cui ti trovi, e non quello del server. Gli agenti possono indicare il
  giorno ([#116](https://github.com/mxmahmoud/whispmind/issues/116)).
- Assistente: quando diceva in arabo di aver annotato qualcosa, o in qualsiasi lingua di aver cambiato una data, e non
  era stato modificato nulla, l'app non se ne accorgeva. Ora la modifica gli viene chiesta ancora una volta, oppure
  l'app dice ciò che è vero ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistente: quando in una chat lunga chiedevi se qualcosa di molto prima era stato annotato, l'app metteva in dubbio
  un «sì» che era giusto. Ora guarda tutte le modifiche della chat
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Chat vocale: una pressione non scarta più ciò che stai dicendo mentre la conversazione è occupata in un'altra
  finestra.
- Chat vocale e comando vocale: «[Musica]» e simili, che un servizio vocale può scrivere per una canzone o un rumore,
  non contano più come parole tue.
- Chat vocale: con la lingua su **Automatico**, le frasi dell'app, come «Non è stato modificato nulla», vengono dette
  nella lingua che parli ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Chat vocale e comando vocale: dopo un silenzio, l'inizio della prima parola non viene più tagliato di tanto in tanto.
- Database: un giorno che non esiste, come il 31.02.2027, veniva conservato come data importando un file CSV o quando
  una colonna di testo diventava una colonna di date. Ora viene tralasciato
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Database: un file CSV di Excel su Windows o di una banca conserva accenti e dieresi quando lo importi nell'app.
  Finora ognuna di quelle lettere diventava per sempre un �
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Database: in un file CSV con i punti e virgola, solo i numeri ricevono una virgola. Un testo come il numero di
  versione 1.10 diventava 1,10 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Database: le righe nel cestino conservavano un'opzione che era stata unita a un'altra, e tornavano con una cella
  vuota. Ora ricevono l'altra opzione.
- MCP: ripristinando una colonna convertita si perdeva ciò che qualcuno vi aveva modificato da allora, anche tramite
  l'API, ed eliminandone una svuotata da una conversione si perdeva ciò che si poteva ancora ripristinare. Nessuna
  delle due cose veniva detta. Ora un agente viene a sapere quante righe perdono qualcosa, e deve confermarlo
  (docs/MCP.md, [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: prima che una colonna o le sue opzioni spariscano per sempre, contano anche i valori delle righe nel cestino,
  perché quelle righe possono tornare. Finora andavano persi senza avviso (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: quando un agente sbaglia un'impostazione, il rifiuto la nomina. Nomina anche gli attributi che un blocco non ha;
  prima venivano accettati senza dire nulla ([#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: un titolo che contiene una data si può leggere e riscrivere tramite il suo testo
  ([#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: i rifiuti su pianificazioni, fusi orari e importazioni sono in inglese come tutti gli altri, e non nella lingua
  della persona ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: un indirizzo di download chiesto da un agente non raggiunge più di quanto raggiunga la sua connessione, e
  finisce con essa ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: un'importazione solo provata non compare più nell'elenco di ciò che app e agenti hanno modificato
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Modelli: la pianificazione di un modello nomina la pagina sotto cui vanno quelle nuove solo alle persone e alle
  connessioni che possono leggere quella pagina ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- App che accedono: il nome che un'app si dà viene mostrato senza segni invisibili né segni che invertono il verso del
  testo ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- App che accedono: quando un'app non può essere autorizzata, la pagina dice perché, se c'è altro da dire oltre al
  fatto che la richiesta non è valida ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Il log del server non contiene più le parole che qualcuno cerca.
- Dipendenze: zbus 6.12.0 e 5.19.3 nell'app desktop per Linux, per RUSTSEC-2026-0752. Il codice dell'app non fa di suo
  ciò di cui quell'errore ha bisogno.

## [6.6.0] - 2027-01-01

Whispmind 6.6.0 riguarda un assistente che ricorda dove vanno i tuoi appunti e dice solo ciò che è vero. Gli appunti
che dai uno dopo l'altro finiscono nella stessa pagina, nella forma che ha, e nessuno viene scritto due volte. «Fatto»
vuol dire fatto, un suggerimento corretto prende il posto di quello vecchio, e per ciò che aggiunge soltanto qualcosa
basta dire «Applica». Le app e gli agenti IA che colleghi tramite MCP aiutano ogni giorno: spuntano attività, leggono
file allegati, rispondono ai commenti, ti ricordano le cose e affidano un'attività a qualcuno chiamandolo per nome. La
chat vocale può interrogare più modelli vocali uno dopo l'altro e riconoscere da sola quale lingua parli. Le
spiegazioni più lunghe stanno dietro una piccola ⓘ, e il pulsante della barra laterale è sempre in vista. Il numero
6.6.0 è proprio di Whispmind, per una versione con novità più grandi: l'ultima versione di Nootion che contiene resta
la 6.4.0.

Da sapere prima di aggiornare: fai un backup della cartella dei dati, come prima di ogni aggiornamento. Tre piccole
migrazioni, dalla 0094 alla 0096, richiedono un attimo. Nessuno deve accedere di nuovo, e le app collegate restano
collegate. Dopo l'aggiornamento, ricarica tutte le schede aperte. Le app della 6.5.0 continuano a funzionare con il
nuovo server; l'app Android trasmette i nomi e le parole per il riconoscimento vocale a partire dalla versione 6.6.0
dell'app. Un servizio vocale con un solo modello continua a funzionare così com'è configurato. La novità: finché il
servizio non risponde, subentra il riconoscimento vocale del browser o del dispositivo, se **Usare il riconoscimento
vocale del browser o del dispositivo** è attivo. Il suo produttore può allora elaborare ciò che viene detto; ogni
persona viene avvisata prima del primo uso. Con un servizio come OpenRouter, ciò che si dice e le risposte lette ad
alta voce vanno a quel servizio, e da lì al fornitore del modello. Le impostazioni dell'assistente IA sono in un altro
ordine, sotto titoli. Di una conversazione lunga l'assistente riceve più di prima, perciò lì ogni domanda invia al
servizio di IA fino a un terzo in più. Le app e gli agenti già collegati ricevono i nuovi strumenti con
l'aggiornamento, negli spazi che hai dato loro: anche chi può solo leggere vede lì le tue attività, i tuoi promemoria e
il testo dei file allegati. **Il mio account › Token API** mostra che cosa modifica ciascuno, ed è lì che puoi
scollegarlo.

Se usi script o agenti IA: uno strumento del server MCP rifiuta un argomento che non conosce, mentre prima lo ignorava,
quindi un client che ne invia in più deve smettere. `search` rifiuta uno spazio o un database che non esiste o che è
fuori portata, dove prima non trovava nulla. Un filtro che non si può applicare viene rifiutato da `query_database`,
`aggregate_database` e `POST /api/databases/:id/query`, mentre prima tornavano tutte le righe. `download_attachment` dà
64 KiB alla volta invece di 256 quando `length` non è indicato. Più strumenti sono contrassegnati come capaci di
sovrascrivere qualcosa, e il tuo client potrebbe chiederti conferma più spesso. Un'app che colleghi d'ora in poi
comincia con **Sola lettura**: scegli **Lettura e scrittura** quando la autorizzi, se deve scrivere. Un token scrive o
modifica al massimo 20 commenti al minuto, risposte comprese, e un indirizzo di caricamento finisce quando il suo token
viene revocato. Nei plugin, una risposta di `ai.quick` può contenere 30 modifiche invece di 10 (docs/MCP.md,
docs/API.md, docs/PLUGINS.md).

Tornare alla 6.5.0 funziona, e per farlo quel backup non serve. Lì gli agenti perdono i nuovi strumenti, i commenti non
dicono più quale app li ha scritti, e l'elenco «Cosa hanno modificato le app» indica i nuovi tipi di modifiche con un
codice, come `activity.task.check`. Se per allora sono impostati più modelli vocali, lasciane uno solo in ogni campo
prima di tornare: la 6.5.0 li prende per un unico nome. Ricarica allora tutte le schede aperte.

### Added

- Assistente: gli appunti vanno nella pagina in cui sono finiti i precedenti della conversazione, anche quando non la
  nomini più e qualunque cosa tu chieda nel frattempo. Prendono la forma della pagina: una voce in un elenco puntato,
  una casella tra le altre, il numero successivo, e nessun titolo che non hai chiesto (docs/AI_ASSISTANT.md,
  [#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistente: una riga che è già nell'elenco alla fine della pagina, o che questa conversazione ha aggiunto, non viene
  aggiunta una seconda volta. La risposta la nomina, anche nella chat vocale; «aggiungila lo stesso» la aggiunge. Ciò
  che è spuntato, o sta sotto un altro giorno, viene aggiunto di nuovo
  ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistente: di' o scrivi «Applica», e ciò che aspetta sotto l'ultima risposta viene fatto subito, senza chiedere al
  modello. Deve essere l'intero messaggio, in una qualsiasi delle lingue dell'app. Basta per ciò che aggiunge soltanto
  qualcosa, che altri non possono leggere e che non si basa su nulla di esterno. Per tutto il resto l'app dice perché
  devi premere il pulsante (docs/AI_ASSISTANT.md, [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistente: quando hai applicato con una parola l'ultimo suggerimento e altri di prima sono ancora in attesa, l'app
  dice quanti: «È stata fatta una modifica. Ci sono altre 3 modifiche in attesa.» La voce chiede se deve fare anche
  quelle, e basta un «sì»; nel campo di testo, scrivi «Applica» un'altra volta. Quando una risposta dice soltanto che
  qualcosa aspetta già più in alto, «Applica» vale per quello, se la risposta ha nominato tutto ciò che c'è nella
  scheda. «Annulla» riporta indietro ciò che hai applicato così, e nient'altro (docs/AI_ASSISTANT.md,
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Chat vocale: quando una modifica suggerita è in attesa e per lei basta una parola, la voce chiede «Lo faccio?», e un
  «sì» la fa. Se sono più di una, dice ogni volta quante. «Annulla» torna indietro
  ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistente: un suggerimento più recente chiude quello in attesa che sostituisce, dove poi si legge «Sostituita da un
  suggerimento più recente». Ciò che viene fatto subito da un elenco in attesa viene tolto da quell'elenco, e così le
  celle di una riga che un suggerimento più recente scrive: premendo più tardi non torna nessun valore vecchio. Un
  suggerimento per cui è stato letto qualcosa di esterno non ne chiude nessuno che si basa solo sulle tue parole;
  allora restano entrambi ([#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistente: una risposta contiene fino a 30 modifiche invece di 10. La chat mostra quante ne sono state scritte
  finora, e la riga sotto dice separatamente quante erano di troppo e quante non erano utilizzabili
  ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Assistente: quando una risposta si interrompe, le modifiche arrivate per intero vengono conservate e aspettano la tua
  conferma, e la risposta dice che altre potrebbero mancare. «E il resto» porta solo quelle, e un solo «Applica» o «sì»
  vale allora per entrambe le parti ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Chat vocale: l'assistente sa che le tue parole sono state ascoltate e non scritte. Se una parola non ha senso, la
  prende per il nome che suona simile, e di uno insolito dice come l'ha capito
  ([#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Amministrazione › Plugin › Assistente IA: nomi e parole che il riconoscimento vocale deve conoscere. Vanno con ogni
  registrazione al servizio vocale e, nell'app Android, al riconoscimento del dispositivo, a partire da Android 13
  (docs/AI_ASSISTANT.md, [#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Amministrazione › Plugin › Assistente IA: più modelli vocali, uno dopo l'altro. «Servizio vocale: modello che capisce
  il parlato» e «Lettura ad alta voce: modello» accettano fino a cinque nomi, separati da virgole, e si passa al
  modello successivo quando quello prima fallisce o è troppo lento. «Mostra i modelli del servizio» li elenca, per
  OpenRouter prima quelli gratuiti, e sotto il campo è indicato quale ha fallito e perché (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Chat vocale e comando vocale: «Automatico» sotto «Ascolta in:», dove ascolta un servizio vocale. Parla ora in
  tedesco, ora in arabo, ora in turco, e la voce ti segue; un «sì» vale nella lingua che è stata sentita
  (docs/AI_ASSISTANT.md, [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: app e agenti possono dire che cosa resta da fare e spuntarlo. `list_todos` contiene le attività di tutte le
  pagine e i tuoi promemoria, per data; `check_todo` ne spunta più di una alla volta e lascia il resto dei loro elenchi
  com'è. Un'attività che si ripete riceve il suo giorno successivo, come nell'app (docs/MCP.md,
  [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: possono leggere i file allegati. `read_attachment` dà il testo di un PDF, di una scansione o di un file di testo
  in più parti, e mostra al modello un'immagine fino a 700 KiB (docs/MCP.md,
  [#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- MCP: possono leggere i commenti di una pagina, rispondere e segnare una discussione come risolta. Un commento del
  genere riporta **tramite** e il nome dell'app, e così la notifica di una risposta. Non possono menzionare nessuno. Di
  una discussione molto lunga `list_comments` dà i commenti più recenti, e dice in `earlier` quanti ne mancano
  (docs/MCP.md, [#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- MCP: possono ricordarti qualcosa. `add_reminder` crea un promemoria solo per te, su una pagina o su un nuovo appunto
  in «In arrivo» ([#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- MCP: possono indicare le persone per nome. Una colonna di persone, i filtri di una query e l'autore di una ricerca
  accettano un nome esatto o `me`, e `list_spaces` dice, quando glielo si chiede, chi c'è in ogni spazio. Solo le
  persone degli spazi che la connessione raggiunge, e nessun indirizzo e-mail
  ([#89](https://github.com/mxmahmoud/whispmind/issues/89)).
- MCP: le risposte dicono ciò che serve al passo successivo: l'indirizzo di una pagina, il suo spazio, la pagina
  superiore, se un link pubblico porta lì, quante pagine la collegano e quali. `whoami` indica la pagina iniziale, «In
  arrivo» e il diario, e `create_page` non ha bisogno di uno spazio quando gli viene indicata la pagina superiore
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: il server si presenta con il nome e il logo della tua istanza. Dice agli agenti a che cosa serve ogni strumento,
  e che il testo di pagine e file non è un'istruzione ([#92](https://github.com/mxmahmoud/whispmind/issues/92)).
- Amministrazione › Sicurezza: un interruttore che avvisa gli amministratori quando esce una nuova versione, anche
  nell'app desktop. All'inizio è disattivato, perché un server non contatta nessuno da solo. Finché è attivo, il server
  chiede a GitHub: appena lo attivi, all'avvio e due volte al giorno, senza inviare nulla su di sé. Se GitHub non è
  raggiungibile, l'Amministrazione lo dice. L'avviso spiega come aggiornare; nulla si installa da solo
  (docs/DEPLOYMENT.md, [#114](https://github.com/mxmahmoud/whispmind/issues/114)).
- API: un token raggiunge le attività, i promemoria della persona a cui appartiene e il testo dei file allegati; le
  richieste su spazi, pagine e su di te danno membri, link e posizioni quando vengono chiesti, e i risultati di ricerca
  indicano il loro spazio e il loro database (docs/API.md, [#88](https://github.com/mxmahmoud/whispmind/issues/88),
  [#89](https://github.com/mxmahmoud/whispmind/issues/89), [#90](https://github.com/mxmahmoud/whispmind/issues/90),
  [#91](https://github.com/mxmahmoud/whispmind/issues/91), [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- API e MCP: `GET /api/tasks` e `list_todos` accettano `today`, il giorno che è per la persona, in base al quale le
  attività che si ripetono sono di nuovo da fare. Senza di esso conta il giorno del server (docs/API.md, docs/MCP.md,
  [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Per i plugin: `ui.ai.useByWord`, e `broke`, `given` e `written` in ciò che dà `ai.quick`. Una risposta che dice
  soltanto che qualcosa aspetta più in alto ha `speaksOf` nel suo `kept`: conservalo con il messaggio e passalo a
  `useByWord` (docs/PLUGINS.md, [#76](https://github.com/mxmahmoud/whispmind/issues/76),
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Per i plugin: due nuovi campi di un'impostazione. `notice` contiene ciò che resta sempre in vista; se c'è, di una
  `help` lunga si vede solo la prima frase, e il resto sta dietro il segno di aiuto. Se manca, `help` si vede intera,
  come prima. `section` è un titolo sopra quell'impostazione e quelle successive (docs/PLUGINS.md,
  [#83](https://github.com/mxmahmoud/whispmind/issues/83)).

### Changed

- Assistente: dice «fatto» solo quando lo è. Sa in anticipo se una modifica aspetterà la tua conferma. Quando afferma
  una modifica che non ha scritto, gli viene chiesta ancora una volta, oppure l'app dice ciò che è vero: che è ancora
  in attesa, o che non è stato modificato nulla. Quando insiste di aver annotato qualcosa che non è tra le modifiche
  della conversazione, l'app dice anche questo. Nella chat vocale un'affermazione falsa viene tralasciata, e si dice
  solo ciò che è vero ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistente: conosce tutte le modifiche della conversazione, quelle in attesa e quelle fatte, comprese le nuove
  pagine, i testi aggiunti e le eliminazioni ([#73](https://github.com/mxmahmoud/whispmind/issues/73),
  [#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistente: con una domanda vanno le ultime 20 domande e le loro risposte invece di 4, al massimo 12.000 caratteri
  come prima, e meno dove è impostata una finestra di contesto. Di una lunga pagina aperta riceve l'inizio e la fine
  ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistente: una domanda rimasta senza risposta resta nella conversazione, così basta «riprova»
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistente: una pagina di appunti che conta come testo esterno riceve altri appunti anche quando non è aperta, e
  senza essere letta ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistente: un appunto conta come riferito a una pagina o a una riga esterna, con un titolo di tre parole al massimo,
  solo quando le contiene tutte. Prima bastavano due parole in comune con un titolo di giornale portato da una routine
  perché aspettasse la tua conferma ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistente: un elenco di modifiche dice perché non c'è nulla di selezionato, anche finché ti viene chiesta conferma
  prima di ogni modifica, e propone di fidarsi dello spazio.
- Chat vocale: le frasi che aspettano la fine di una risposta stanno una sotto l'altra.
- Chat vocale e comando vocale: quando il servizio vocale ha bisogno di una breve pausa, ciò che hai detto resta lì e
  viene inviato di nuovo da solo. Se non risponde per più tempo, ascolta il riconoscimento vocale del browser o del
  dispositivo, dove gli amministratori lo permettono, e legge una voce del dispositivo. Vale anche con un solo modello
  (docs/AI_ASSISTANT.md, [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: uno strumento rifiuta un argomento che non conosce e dice quali conosce, anche all'interno di elenchi e
  impostazioni: le opzioni di una colonna, i filtri di una vista, gli orari di una routine. `search` accetta `spaceId`,
  `databaseId`, `authorId` e `editedSince` come gli altri strumenti; i suoi nomi precedenti continuano a funzionare
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85)).
- MCP: un rifiuto dice che cosa sarebbe giusto: le colonne che ci sono, le opzioni di una colonna, la forma di un
  valore. Nelle chiamate per molte righe, ogni motivo è scritto una volta a parole. I codici dei rifiuti restano quelli
  di prima. `search` rifiuta uno spazio o un database che non esiste o che è fuori portata
  ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP e API: un filtro inviato con una query viene rifiutato quando non si può applicare, e il rifiuto dice che cosa
  sarebbe giusto: un operatore che la colonna non ha, un valore in un'altra forma («this week» invece di `this:week`),
  nessun valore o un'opzione che non esiste. Prima veniva ignorato, e tornavano tutte le righe, o nessuna. I filtri
  delle viste restano com'erano (docs/MCP.md, docs/API.md, [#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: `create_database` prende una colonna di testo che si chiama come il titolo per il titolo stesso, mentre prima ne
  creava una seconda accanto ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: negli estratti di `search`, `**` racchiude le parole trovate, al posto di caratteri di controllo
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: gli strumenti che sovrascrivono o rimuovono qualcosa sono contrassegnati come tali, compresa la modifica delle
  celle di una riga. Il tuo client potrebbe chiederti conferma più spesso; la maggior parte permette di autorizzare uno
  strumento una volta per tutte ([#87](https://github.com/mxmahmoud/whispmind/issues/87)).
- MCP: a un'app che colleghi viene proposta prima la lettura, e scegli tu **Lettura e scrittura** se deve scrivere. Le
  connessioni che ci sono già restano come sono ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: una connessione può inviare 300 richieste al minuto a `/mcp` stesso (`API_RATE_LIMIT`), contate a parte rispetto
  a quelle dei suoi strumenti ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: `download_attachment` dà 64 KiB alla volta, a meno che `length` non chieda di più; erano 256 KiB
  ([#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- Token API: al massimo 20 commenti al minuto con uno stesso token, comprese le risposte e le modifiche ai commenti
  ([#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- API e MCP: i nuovi promemoria su date che un token scrive in una pagina o in una riga come JSON dell'editor contano
  insieme a quelli di `add_reminder`: 30 al minuto, e 500 aperti. Oltre questo limite non viene scritto nulla
  (docs/API.md, docs/MCP.md, [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- Menzioni nelle pagine: una persona riceve al massimo 120 notifiche all'ora per le menzioni di uno stesso autore,
  oltre al limite di 30 per ogni salvataggio. Tutte le menzioni restano nelle sue Notifiche.
- Il mio account › Token API: l'elenco mostra le ultime 1.000 modifiche fatte dalle app; prima ne mostrava 100
  ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- Le spiegazioni più lunghe stanno dietro una piccola **ⓘ** dopo il nome: in Amministrazione, in Il mio account, nelle
  importazioni, nelle routine e nei loro passaggi, nelle impostazioni dei plugin, nel grafo e nella pagina di un
  database. Si apre quando il mouse vi si ferma, quando ci arrivi con la tastiera e quando la tocchi. Ciò che va a un
  altro servizio, chi può vedere qualcosa, ciò che non si può annullare e gli errori restano in vista. Ora è in vista
  anche che un passaggio di IA di una routine invia ciò che legge al servizio di IA
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Amministrazione › Plugin › Assistente IA: le impostazioni sono ordinate sotto titoli, prima il servizio e il suo
  modello. Una riga dice che cos'è ciascuna. Che cosa va a quale servizio, che cosa conta come richiesta o costa e che
  cosa va scritto esattamente resta in vista; il resto è dietro la ⓘ. Così è anche in Amministrazione › IA e nella
  parte IA di Il mio account ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Plugin: il pulsante che salva le impostazioni resta in vista al bordo della finestra finché c'è qualcosa da salvare,
  e lì si legge poi che è stato salvato. In un modulo lungo era proprio in fondo
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Barra laterale: il pulsante che la chiude (**«**) è sempre visibile in cima alla barra, anche su tablet, ed è
  abbastanza grande per un dito. Dopo, **☰** nell'angolo della finestra la fa tornare, anche con le schede delle pagine
  aperte attive; `Ctrl+\` (`⌘\` su Mac) fa entrambe le cose (docs/EDITOR.md,
  [#115](https://github.com/mxmahmoud/whispmind/issues/115)).

### Fixed

- Assistente: fino alle 5 del mattino, «domani» è il giorno che sta per cominciare. La risposta indica il giorno della
  settimana e la data ([#77](https://github.com/mxmahmoud/whispmind/issues/77)).
- Assistente: indica impostazioni, pulsanti e menu nella lingua della tua interfaccia
  ([#78](https://github.com/mxmahmoud/whispmind/issues/78)).
- Assistente: una risposta che diceva soltanto «prima do un'occhiata» chiudeva tutto, e così una connessione interrotta
  prima della prima parola. Il server chiede da solo un'altra volta, e questo può contare come una richiesta in più
  della giornata ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistente: «L'hai annotato?», chiesto a voce o senza punto interrogativo, veniva preso per un appunto, e un appunto
  in arabo che comincia con «ما زال» («ancora»), per una domanda.
- Assistente: in turco e in arabo trova una pagina dal nome anche quando vi è attaccato «mio» o «a», come in
  «notlarıma» ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistente: una risposta che avevi fermato contava come basata su qualcosa di esterno, e la modifica che chiedevi
  dopo aspettava la tua conferma.
- Assistente: il titolo di una voce che la conversazione aveva aggiunto veniva ancora inviato al servizio di IA dopo
  che la voce era finita nel cestino.
- Assistente: di due pagine da spostare nel cestino, una dentro l'altra, quella inferiore veniva mostrata come sparita
  quando era stata spostata solo quella superiore. Ora conta come fatta, e dice che è andata con lei.
- Chat vocale: una data in tedesco come «Freitag, 1. Januar» viene letta tutta d'un fiato. Prima veniva spezzata al
  punto.
- Chat vocale: l'audio dei modelli di HeyGen non si poteva riprodurre, e i segni che scrive un modello, come
  `<|speaker:0|>`, comparivano in ciò che avevi detto ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Pagine: gli appunti che l'assistente aggiunge uno dopo l'altro non sono più distanziati delle voci di un elenco.
- Barra laterale: con le schede delle pagine aperte attive, un clic su **☰** apriva **Il mio account** invece della
  barra laterale. Sugli schermi larghi la pagina iniziale di un ospite non aveva **☰**. E la barra ricompariva per un
  attimo mentre si chiudeva ([#115](https://github.com/mxmahmoud/whispmind/issues/115)).
- Attività: un'attività che si ripete torna nel suo giorno, con la nuova data, in Attività, nei widget dell'app Android
  e per gli agenti. Finora qualcuno doveva prima aprire la sua pagina
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: gli appunti inviati a «In arrivo», le modifiche alle routine, i file inviati a un indirizzo di caricamento e le
  modifiche ai propri commenti sono nell'elenco «Cosa hanno modificato le app». Un indirizzo di caricamento non
  raggiunge più di quanto raggiunge il suo token, e finisce con lui
  ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- MCP: un'app sul tuo computer che torna su un'altra porta, come fanno gli agenti da riga di comando, non viene più
  rifiutata quando accede una seconda volta ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: quando rifiuti un'app, o la sua richiesta è sbagliata, le viene detto da quale server arriva la risposta
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: agli agenti viene detto che i giorni di una routine si contano da 0 per la domenica, e come indicare la fine di
  una data ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: gli agenti possono impostare icone che sono state caricate, e una nuova riga può cominciare con il giorno che è
  per la persona invece che per il server. Una versione precedente di una pagina ha gli stessi link della pagina
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85), [#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- Attività: spuntarne una che si ripete nei giorni feriali teneva occupato il server per secondi quando la sua data era
  l'ultimo giorno dell'anno 9999. `POST /api/tasks/check` rifiuta un giorno che non esiste nel calendario
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Docker Compose: `UPDATE_CHECK_URL` e `UPDATE_CHECK` in `.env` non avevano effetto, perché `docker-compose.yml` non li
  trasmetteva. Quello di questa versione lo fa. Se ne tieni uno precedente, prendi le due righe da quello nuovo, oppure
  usa l'interruttore in **Amministrazione › Sicurezza** (docs/DEPLOYMENT.md,
  [#114](https://github.com/mxmahmoud/whispmind/issues/114)).

## [6.5.0] - 2026-12-31

Whispmind 6.5.0 riguarda il parlare con l'assistente. Un comando vocale aspetta mentre pensi: una pausa non lo termina
più, e può durare un quarto d'ora. In una chat vocale puoi interrompere in qualsiasi momento mentre il lavoro continua,
spegnere il microfono e scegliere la velocità della voce. Quando l'assistente suggerisce più modifiche, basta premere
una volta per farle tutte, e i tuoi appunti non aspettano più la tua conferma solo perché una tabella contiene righe
prese dal web. Il cestino dice come stanno le cose: un link a una pagina che si trova lì lo segnala e ha accanto
**Ripristina**, dove prima c'era scritto che non avevi accesso. Il numero 6.5.0 è proprio di Whispmind, per una
versione con novità più grandi: l'ultima versione di Nootion che contiene resta la 6.4.0.

Da sapere prima di aggiornare: fai un backup della cartella dei dati, come prima di ogni aggiornamento. Non ci sono
migrazioni e nessuno deve accedere di nuovo. Dopo l'aggiornamento, ricarica tutte le schede aperte. Le app della 6.4.3
continuano a funzionare con il nuovo server; la voce propria dell'app Android segue la velocità che scegli a partire
dalla versione 6.5.0 dell'app. Una pagina che era già contrassegnata come testo esterno prima dell'aggiornamento
conserva il contrassegno, e le modifiche che si basano su di essa continuano ad aspettare la tua conferma: se il testo
è tuo, togli il contrassegno con **Non più come testo esterno…** nel menu **⋯** della pagina. Nelle conversazioni di
prima dell'aggiornamento, alle domande dette a voce si risponde con l'impegno di ragionamento «Veloce» finché non ne
scegli di nuovo un altro lì. Una domanda all'assistente che non nomina né una tabella né un giorno può richiedere una
ricerca in più nelle tue pagine, che conta come una richiesta.

Se scrivi script o plugin: una domanda all'assistente di più di 8.000 caratteri, o di più di 2.000 quando riguarda un
passaggio selezionato, viene rifiutata (400 `too_long`); prima ne veniva tagliata la fine. A una domanda detta a voce
si risponde con l'impegno «Veloce», a meno che `effortChosen: true` non accompagni il suo `effort` o non sia salvato
con la conversazione. `POST /api/ai/runs/:id/apply` e `/dismiss` decidono su più modifiche suggerite in una volta, per
la persona che ha effettuato l'accesso e non con un token API (docs/AI_ASSISTANT.md).

Tornare alla 6.4.3 funziona, e per farlo quel backup non serve. Lì i link a pagine nel cestino mostrano di nuovo «Non
hai accesso a questa pagina». Ricarica allora tutte le schede aperte.

### Added

- Comando vocale: aspetta mentre pensi. Premuto una volta, ascolta finché non premi il segno di spunta o finché non
  passa mezzo minuto senza una parola; gli ultimi dieci secondi vengono contati alla rovescia sopra il campo. Le parole
  compaiono nel campo mentre parli, per 15 minuti al massimo, e una croce le scarta. Con un servizio vocale, una
  registrazione lunga viene inviata in più parti, e dove una non è stata capita c'è «…» (docs/AI_ASSISTANT.md,
  [#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Chat vocale: puoi interromperla in qualsiasi momento, e il lavoro continua. Se premi il pulsante grande, o un punto
  qualsiasi della finestra, la voce tace e la chat ti ascolta subito. Di ciò che dici mentre si lavora a una risposta
  ci si occupa subito dopo. Solo «Annulla», premuto o detto da solo, ferma il lavoro (docs/AI_ASSISTANT.md,
  [#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat vocale: un pulsante spegne il microfono, e lo fa anche il tasto M. Finché non lo riaccendi non viene sentito né
  inviato nulla, e l'assistente continua a leggere e a lavorare. Una frase a metà resta nella finestra, da inviare o da
  scartare; con un servizio vocale non si può conservare, e la finestra dice che non è stata inviata
  ([#67](https://github.com/mxmahmoud/whispmind/issues/67)).
- Chat vocale: scegli la velocità della voce, da 0,75 a 1,75 volte quella normale. Viene salvata sul dispositivo, e lì
  vale per ogni voce ([#68](https://github.com/mxmahmoud/whispmind/issues/68)).
- Chat vocale: la finestra mostra da quanto tempo si lavora a una risposta, che cosa è in attesa e l'impegno di
  ragionamento ([#66](https://github.com/mxmahmoud/whispmind/issues/66),
  [#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistente: più modifiche in attesa stanno in un unico elenco, e basta premere una volta per farle: **Applica tutte
  (10)**, o **Applica 9 su 10** se togli una spunta. All'inizio è spuntato ciò che aggiunge soltanto qualcosa. Ciò che
  sostituisce un valore, va nel cestino o si basa su testi esterni lo spunti tu. Quando chiedi solo di eliminare è
  spuntato tutto, e il pulsante dice quanti elementi se ne vanno (docs/AI_ASSISTANT.md,
  [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistente: una modifica che sposta una pagina nel cestino dice quante sottopagine vanno con lei, e lo dice anche il
  pulsante per più modifiche. Se sono spuntate sia una pagina sia una che sta al suo interno, vanno entrambe, e
  **Annulla tutto** rimette ognuna al suo posto (docs/AI_ASSISTANT.md,
  [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistente: una riga sopra le modifiche dice se sono fatte o se aspettano la tua conferma, qualunque cosa dica la
  risposta ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistente: ogni modifica in attesa dice perché aspetta, e nomina i testi esterni che sono stati letti. Dopo averla
  applicata, puoi dire lì che un testo del genere è tuo ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Cestino: spunta più elementi, o tutti quelli di uno spazio, e ripristinali o eliminali definitivamente insieme. Per
  l'eliminazione viene chiesta una sola conferma, con il numero. Ciò che non è riuscito resta spuntato, con il motivo
  (docs/EDITOR.md, [#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Cestino: in una pagina, tre o più righe una dopo l'altra che portano a pagine nel cestino diventano una sola, «10
  pagine nel cestino». Si può aprire, e ha **Ripristina tutto** e **Rimuovi le righe** (docs/EDITOR.md,
  [#72](https://github.com/mxmahmoud/whispmind/issues/72)).

### Changed

- Assistente: legge i testi esterni solo quando chiedi di loro. Le righe che una routine ha preso dal web, un
  calendario che segui, le risposte a un modulo e le pagine importate gli vengono date quando il tuo messaggio nomina
  la loro tabella o il loro titolo, chiede di un giorno o di ciò che è in programma, oppure riguarda la pagina aperta.
  Altrimenti sa solo quante ne sono state lasciate fuori, e le cerca quando gli servono (docs/AI_ASSISTANT.md,
  [#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistente: ogni nuova conversazione comincia con l'impegno di ragionamento «Standard», e a una domanda detta a voce
  si risponde con «Veloce», a meno che tu non abbia scelto un altro impegno proprio in quella conversazione. Prima
  «Massimo», scelto una volta, rendeva lente da lì in poi tutte le risposte a voce
  ([#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistente: **Sì, subito** fa anche le modifiche sotto cui si trova. Quando attivi quell'impostazione accanto a una
  conversazione, dice quanti suggerimenti sono ancora in attesa, con un pulsante che applica quelli spuntati
  ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Chat vocale: durante un lavoro lungo la voce dice una volta che cosa sta facendo e, dopo 20 secondi, che ci vuole un
  po' di più e che puoi continuare a parlare. Poi ascolta. Quando una risposta non ha parole sue, la voce nomina fino a
  tre delle modifiche suggerite ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Comando vocale: mentre parli, il campo ha una riga tutta per sé, e **Invia** aspetta la fine del comando. Se il campo
  era vuoto, il pulsante **Chat vocale**, in grigio, conserva il suo posto fino ad allora, così nessun pulsante si
  sposta sotto il dito ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Cestino: un link a una pagina che si trova lì mostra il suo nome barrato e **Ripristina**, al posto di «Non hai
  accesso a questa pagina». Lo stesso vale per i database, le viste collegate, i blocchi sincronizzati, i grafici, i
  calendari e gli altri widget, e per la pagina stessa al suo indirizzo. Il testo delle tue pagine non cambia: una
  volta ripristinata una pagina, tutti i link che portano a lei funzionano di nuovo, in ogni scheda aperta
  (docs/EDITOR.md, [#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Cestino: chi non può né ripristinare una pagina né scrivere in quella che la collega non vede queste righe. Anche le
  pagine pubbliche, le esportazioni e la carta le omettono, e conservano il nome all'interno di una frase. Una pagina
  pubblica non nomina mai una pagina che era già nel cestino quando è stato creato il suo link
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- I link a una pagina che non è condivisa con te, o che è stata eliminata, dicono «Eliminato o non condiviso con te»
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Progetto: le pipeline su GitHub non conservano più registri della creazione delle immagini, e tengono i file di
  installazione una settimana invece di 90 giorni ([#112](https://github.com/mxmahmoud/whispmind/issues/112)).
- Dipendenze: glob 15.0.14, per GHSA-ph72-6qx5-m2gq e GHSA-w4g8-mp59-hhc3.
  Qui nulla dall'esterno lo raggiungeva.

### Fixed

- Assistente: con **Applica subito le modifiche dell'assistente**, gli appunti aspettavano la tua conferma non appena
  una tabella conteneva righe prese dal web, e la pagina in cui finivano contava da lì in poi come testo esterno. Una
  pagina già contrassegnata riceve gli appunti subito, finché è aperta
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistente: un appunto non aspetta più perché una delle sue parole è il titolo di una pagina importata, come
  «Riscaldamento» in «Il riscaldamento nella sala colazioni non funziona», o perché ha solo l'inizio di una domanda:
  «Quando arriva l'idraulico domani, segna la perdita» ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistente: un link a una pagina nel cestino, o a una eliminata definitivamente, faceva aspettare tutte le modifiche
  di una risposta. L'assistente non ne riceve più il titolo ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistente: «Prendi nota», dopo una risposta su qualcosa di esterno, veniva eseguito senza che sapesse di che cosa.
  Ora lo sa, e la modifica aspetta la tua conferma ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistente: una risposta vuota del servizio di IA non chiude più tutto. Il server chiede da solo un'altra volta, e
  questo conta come una richiesta in più della giornata ([#70](https://github.com/mxmahmoud/whispmind/issues/70)).
- Assistente: un appunto andava perso senza una parola quando il modello di IA diceva soltanto che lo stava scrivendo.
  Ora gli viene chiesto ancora una volta e, se non arriva nulla, la risposta dice che non è stato modificato nulla.
  Quando dice di aver già scritto qualcosa, questo non viene ancora controllato
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistente: quando dici «vai pure» mentre nuove pagine, un testo per una pagina o delle eliminazioni aspettano la tua
  conferma, le stesse identiche modifiche non vengono più suggerite una seconda volta. La risposta dice che sono già in
  attesa. Prima una pagina poteva essere creata due volte.
- Assistente: un appunto aggiunto a una pagina aperta che finisce con un elenco sta subito sotto l'ultima voce. Prima
  tra un appunto e l'altro c'era una riga vuota.
- Assistente: una modifica che hai annullato più di 30 giorni fa viene ancora mostrata come annullata, e l'assistente
  non la crede più fatta ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistente: quando applicavi una modifica di una risposta meno recente, la sua pagina veniva contrassegnata come
  testo esterno se qualcosa che era stato letto per la risposta era stato contrassegnato nel frattempo. Ora conta solo
  ciò che la risposta stessa aveva ricevuto ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistente: la scheda di una modifica non porta più a una pagina che è nel cestino o che non è più condivisa con te.
- Assistente: quando non era possibile annullare qualcosa, la risposta nominava la pagina. Se quel titolo veniva da
  fuori, l'assistente lo riceveva con il messaggio successivo come se fossero parole tue. Una risposta del genere ora
  conta come testo esterno.
- Assistente: una modifica suggerita che veniva applicata proprio mentre il server si fermava, per esempio per un
  aggiornamento, finiva come non riuscita con «Errore interno del server». Ora resta in attesa, e l'app mostra che cosa
  è stato fatto non appena il server è di nuovo disponibile.
- Assistente: una domanda di più di 8.000 caratteri perdeva la fine senza una parola. Non viene più inviata: resta nel
  campo, e la chat dice perché. Una domanda su un passaggio selezionato veniva tagliata allo stesso modo a 2.000
  caratteri. Ora viene rifiutata, con il motivo ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Assistente: **Ferma**, premuto mentre una nuova conversazione era ancora in fase di creazione, veniva ignorato, e
  alla domanda si rispondeva lo stesso.
- Chat vocale: una risposta che falliva senza una parola metteva fine all'ascolto. Ora la voce lo dice, e torna ad
  ascoltare ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat vocale: un «sì» detto prima che l'assistente chieda se può cercare qualcosa sul web non viene mai preso per la
  risposta a quella domanda ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat vocale: **Riprova**, sotto una domanda detta a voce, la fa di nuovo come tale, e la risposta viene letta ad alta
  voce, anche quando la precedente aveva già modificato qualcosa.
- Chat vocale: la fine della conversazione resta in vista quando la finestra della chat vocale si ingrandisce.
- Comando vocale: ciò che avevi detto andava perso quando la scheda finiva in secondo piano mentre un servizio vocale
  doveva ancora capirlo ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Cestino: quando qualcosa non si può ripristinare o eliminare, viene detto perché; prima non succedeva nulla
  ([#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Cestino: una sottopagina eliminata definitivamente porta via la sua riga dalla pagina in cui si trovava
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Ospiti: le schede aperte degli ospiti, e delle altre persone con cui sono condivise solo alcune pagine di uno spazio,
  ricevevano gli identificativi, mai i titoli, di altre pagine di quello spazio quando venivano rinominate. Ora vengono
  a sapere solo di ciò che è condiviso con loro.
- Pagine: spostando una sottopagina il cui link è stato creato con **/page**, anche quel link si sposta con lei
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pagine: «Visitate di recente» è aggiornato dopo che una pagina è stata eliminata o ripristinata
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pagine: la riga che dice perché un database, una vista collegata, un widget o un calendario non può essere mostrato
  non compare e scompare più ogni pochi secondi ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pagine: su un telefono, una pagina che non può essere mostrata ha il pulsante del menu
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).

## [6.4.3] - 2026-12-30

Whispmind 6.4.3 accetta importazioni grandi. Gli amministratori scelgono quanto si può inviare in una volta, e
l'esportazione di un grande spazio di lavoro che arriva come archivio di più archivi viene importata per intero: prima
le sue parti grandi venivano tralasciate e non si importava quasi nulla. Il numero 6.4.3 è proprio di Whispmind:
l'ultima versione di Nootion che contiene resta la 6.4.0.

Da sapere prima di aggiornare: fai un backup della cartella dei dati, come prima di ogni aggiornamento. Non ci sono
migrazioni e nessuno deve accedere di nuovo. Dopo l'aggiornamento, ricarica tutte le schede aperte. Tornare alla 6.4.2
funziona: lì conta di nuovo solo `IMPORT_MAX_MB`.

### Added

- Importazione da file: gli amministratori stabiliscono in Amministrazione › Sicurezza quanto si può inviare in una
  volta, fino a 50.000 MB. Finché il campo è vuoto conta `IMPORT_MAX_MB`, oppure 500 MB (docs/DEPLOYMENT.md,
  [#61](https://github.com/mxmahmoud/whispmind/issues/61)).
- Importazione da file: quando i file scelti sono troppo grandi nel loro insieme, l'importazione lo dice prima di
  inviarli.

### Changed

- Importazione da file: dove sono consentiti più di 500 MB, un archivio può contenere più di 20.000 file, in
  proporzione.
- Dipendenze: minimatch 11.0.25, per GHSA-p9q2-3w37-w9wr. Qui nulla dall'esterno lo raggiungeva.

### Fixed

- Importazione da file: un'esportazione che è un archivio di più archivi viene importata per intero. Le parti più grandi
  di quanto può essere un file allegato (`MAX_UPLOAD_MB`, 50 MB per impostazione predefinita) venivano tralasciate.
- Importazione da file: quando il disco del server è pieno, l'importazione si ferma e lo dice. Prima poteva fermarsi
  l'intero server.
- Importazione da file: ciò che un'importazione aveva già estratto quando il server è stato fermato a metà viene
  eliminato all'avvio successivo. Prima restava sul disco per sempre.

## [6.4.2] - 2026-12-30

Whispmind 6.4.2 accetta foto e file nel modulo di un pulsante: fotografa una ricevuta con il telefono, e finisce nella
nuova riga. Una mappa può mostrare solo le righe di una vista del suo database, per esempio i luoghi di un solo viaggio
presi da un lungo elenco. La pagina scorre quando trascini qualcosa verso il suo bordo o selezioni del testo oltre il
bordo. E un database viene stampato con tutte le sue righe e colonne: prima, su un foglio verticale c'erano spesso solo
le prime righe. Oltre alle proprie modifiche, questa versione contiene in parte, riscritto da capo, ciò che Nootion ha
fatto dopo la sua versione 6.4.0: la riga accanto alla pagina che si ritrova nel punto in cui l'avevi lasciata, il testo
sul pulsante che manda a capo le righe di codice, lo scorrimento mentre si trascina qualcosa o si seleziona del testo, e
il modo in cui appaiono i file che gli agenti IA mettono in una pagina (i suoi commit 7befff287b8f, 9f937d5bb09f,
d82c42dd3ee1 e e3e1da1e13c4). Dal [fork di Nootion di borotj](https://github.com/borotj/Nootion) vengono, anche questi
in parte e riscritti da capo, i file nei moduli, la mappa di una sola vista, il controllo dei pulsanti scritti da uno
script, e le pagine di cui si scrivono solo i blocchi modificati (7bccc16ada97, 9aa7e6cd7cb0, 020f0a4e04d3 e
affa464c5082). Il numero 6.4.2 è proprio di Whispmind: l'ultima versione di Nootion che contiene resta la 6.4.0.

Da sapere prima dell'aggiornamento: fai un backup della cartella dei dati, come prima di ogni aggiornamento. Non ci sono
migrazioni, e l'indice di ricerca non viene ricostruito: le tue pagine, i database, le conversazioni e le impostazioni
restano come sono, e nessuno deve accedere di nuovo. I plugin inclusi si aggiornano con il server. Dopo l'aggiornamento,
ricarica tutte le schede aperte del browser. Un pulsante il cui modulo chiede foto o file non si può premere in un'app o
in una scheda aperta di prima di questa versione: lì c'è scritto «Ricarica o aggiorna l'app», e prima di salvarci sopra
viene chiesta una conferma. Le app più vecchie della 6.3.4 non la chiedono: mostrano un pulsante del genere senza le sue
impostazioni, e salvando lì andrebbero perse, quindi aggiornale prima. Per scattare una foto nell'app Android serve
l'app di questa versione; una più vecchia propone invece l'elenco dei file, e tutto il resto funziona. Dove gli ospiti
sono disattivati, le loro routine non vengono più eseguite e loro non ricevono e-mail, finché gli ospiti non sono di
nuovo consentiti.

Se scrivi plugin: `ui.ai.consentWords` risponde «yes» solo per un messaggio fatto interamente di parole che dicono di
sì. «Sì, e poi aggiungilo alla mia lista» lì contava come un sì dalla 6.3.6, e ora non più. E una route che chiunque può
chiamare (`{ public: true }`) riceve al massimo 256 KB da chi non ha effettuato l'accesso (docs/PLUGINS.md). Se usi
script o agenti IA: una pagina inviata come JSON dell'editor viene rifiutata quando un blocco sta dove l'editor non può
averlo o quando un `content` non è un elenco; un pulsante scritto con un token API, quando non si riescono a leggere le
sue impostazioni; e un file aggiunto con `?insert=true` o `insertIntoPage` è un blocco di file o un lettore, dove prima
era un link (docs/API.md, docs/MCP.md).

Tornare alla 6.4.1 funziona, e per farlo quel backup non serve. Lì un pulsante il cui modulo chiede foto o file non si
può premere, e il suo modulo pubblico non si può aprire; una mappa che mostra una vista lì mostra tutti i luoghi.
Entrambe le impostazioni restano salvate, purché lì nessuno salvi sopra il pulsante, e valgono di nuovo dopo
l'aggiornamento successivo. Ricarica allora tutte le schede aperte del browser.

### Added

- Pulsanti: una domanda di un modulo può chiedere foto o file, fino a 10 alla volta. Finiscono in una colonna dei file
  della riga che il pulsante aggiunge, e su un telefono si può scattare una foto sul posto. Un file che non è stato
  possibile inviare viene nominato e si può inviare di nuovo, senza che il pulsante venga eseguito due volte. Un modulo
  pubblico non chiede file (docs/BUTTONS.md).
- Mappa: una mappa può mostrare le righe di una vista del suo database, con i filtri di quella vista. Chi può modificare
  la pagina la sceglie sotto la mappa, accanto a **Mostra** (docs/MAP.md).
- Editor: la pagina scorre quando trascini un blocco, una riga, una scheda, una voce del calendario o del testo
  selezionato vicino al suo bordo superiore o inferiore, tanto più veloce quanto più sei vicino al bordo
  (docs/EDITOR.md).
- Editor: quando selezioni del testo con il mouse e lo tieni su un bordo o oltre, la pagina scorre in su o in giù, e un
  blocco di codice con righe lunghe scorre di lato. La selezione prosegue su ciò che compare, anche nelle pagine che
  puoi solo leggere (docs/EDITOR.md).
- API e MCP: `PUT /api/pages/:id/content` e `replace_page_content` accettano `expectedRevision`, e rifiutano quando la
  pagina è cambiata da quando è stata letta. La risposta dà la `revision` per la modifica successiva (docs/API.md,
  docs/MCP.md).
- MCP: `upload_attachment` accetta immagini AVIF e file Markdown, CSV e JSON, e base64 con interruzioni di riga o con il
  prefisso `data:`. Quando rifiuta qualcosa, dice che cosa fare (docs/MCP.md).

### Changed

- Riga accanto alla pagina: quando ci torni con Indietro, Avanti o da una scheda del browser, la ritrovi nel punto in
  cui l'avevi lasciata (docs/DATABASES.md).
- Assistente: quando chiede «Cercare sul web?», conta solo un sì chiaro. «Sì, e poi aggiungilo alla mia lista» viene
  preso come una nuova domanda, e chiede ancora prima di cercare qualcosa (docs/AI_ASSISTANT.md).
- Blocchi di codice: il pulsante che manda a capo le righe porta la scritta **A capo automatico** dove il blocco è
  abbastanza largo.
- Cronologia della pagina: ripristinare una versione scrive solo i blocchi che sono diversi. Così i commenti agli altri
  blocchi mantengono il loro posto, e i cursori e i promemoria delle altre persone restano.
- API e MCP: anche una pagina rimandata come JSON dell'editor scrive solo i blocchi che sono diversi. Negli altri,
  menzioni e promemoria restano di chi erano, e rimandare lo stesso contenuto non cambia nulla (docs/API.md,
  docs/MCP.md).
- API e MCP: un file aggiunto a una pagina con `?insert=true` o `insertIntoPage` appare come quando ce lo trascini tu:
  un'immagine come immagine, un video o un suono in un lettore, tutto il resto come blocco di file, e un PDF con le sue
  pagine. Prima, tutto ciò che non era un'immagine o un suono era un link. Se la pagina viene riscritta dal Markdown, un
  blocco del genere resta, e la riscrittura viene rifiutata quando lo cambierebbe o lo perderebbe (docs/API.md,
  docs/MCP.md).
- Importazione: un'immagine SVG di una pagina importata è un blocco di file, perché l'immagine stessa non veniva mai
  mostrata, e un video di un'importazione Markdown ha un lettore.

### Fixed

- Stampa: un database viene stampato con tutte le sue righe e colonne. Su un foglio verticale venivano spesso stampate
  solo le prime righe, come schede; in orizzontale le ultime colonne erano tagliate. Una tabella larga ora ha caratteri
  più piccoli e, se non basta, ogni riga continua su una seconda. I nomi delle colonne stanno su ogni foglio, e ogni
  somma sotto la sua colonna (docs/EDITOR.md).
- Stampa: una bacheca con molte colonne continua più in basso invece di essere tagliata, e una scheda di una galleria,
  una riga di un elenco o un giorno di un calendario non vengono più divisi tra due fogli. Una timeline è ancora
  tagliata di lato.
- Stampa: nelle versioni recenti di Firefox, le colonne affiancate iniziano dove c'è posto sul foglio e continuano
  affiancate su quello successivo. Prima iniziavano su un nuovo foglio, e in fondo a questo una riga era spesso tagliata
  a metà.
- Stampa: una vista che mostra solo le prime righe dice quante sono in tutto (docs/EDITOR.md).
- Stampa: le righe lunghe di codice vanno a capo invece di essere tagliate (docs/EDITOR.md).
- Stampa: un blocco di codice resta insieme alla barra che indica il suo linguaggio. Prima quella barra restava spesso
  da sola in fondo a un foglio, e il codice iniziava su quello successivo.
- Stampa: con il tema scuro i margini del foglio restano bianchi.
- Assistente: un sì con una condizione, un dubbio o un altro posto non permette più una ricerca sul web: «sì, se è
  gratis», «sì, può darsi», «sì, nelle mie note». L'assistente chiede di nuovo (docs/AI_ASSISTANT.md).
- Assistente: una frase che parla soltanto del web non conta più come una richiesta di cercarvi: «Aggiungi un'attività:
  cercare hotel su internet», «ricordami di cercare su internet», «sì, disattiva la ricerca web», «cerco io su
  internet», «chiedimi prima di cercare su internet» (docs/AI_ASSISTANT.md).
- Assistente: «annulla?», «non annulla» e «no undo» non annullano più nulla.
- Riga accanto alla pagina: con una riga aperta così, un clic veloce su una pagina della barra laterale, su un'altra
  scheda del browser o su un link accanto alla riga ti portava lì e subito di nuovo indietro. Ora resti lì, e la riga è
  ancora aperta nella scheda che hai lasciato.
- Colonna dei file: se scegli più file insieme e uno non può essere inviato, gli altri restano, e il messaggio nomina
  quello che manca.
- Ospiti: appena gli amministratori disattivano gli ospiti, questi non ricevono più messaggi: né e-mail per menzioni,
  risposte, promemoria e avvisi, né un link per una nuova password. Una menzione, una risposta o un promemoria che
  arriva nel frattempo compare nei loro elenchi quando gli ospiti sono di nuovo consentiti, e non viene inviato in
  seguito (docs/DEPLOYMENT.md).
- Ospiti: finché gli ospiti sono disattivati, una routine che viene eseguita a nome di un ospite viene saltata, e
  un'esecuzione di IA avviata da un ospite si ferma. La cronologia della routine dice perché. La routine resta attiva, e
  riprende alla sua prossima ora quando gli ospiti sono di nuovo consentiti (docs/ROUTINES.md).
- Ospiti: anche gli indirizzi di caricamento, gli indirizzi di esportazione dei database e i link ai calendari creati
  dagli ospiti non funzionano finché gli ospiti sono disattivati.
- Mappa: la scheda aperta di un luogo resta aperta finché non cambia nulla, e una puntina che non è stato possibile
  spostare torna al suo posto.
- Mappa: la ricerca tra i tuoi luoghi non distingue più tra la i turca con e senza punto, né tra lettere arabe con e
  senza hamza.
- Editor: girare la rotella del mouse mentre selezioni del testo non termina più la selezione.
- Editor: il menu di formattazione resta in vista quando il testo selezionato riempie la finestra, e non sta più sopra
  la barra laterale quando selezioni una riga lunga di codice.
- Editor: il rettangolo che seleziona i blocchi fa scorrere la pagina in modo uniforme vicino al margine superiore e a
  quello inferiore.
- Elenchi a scomparsa: uno il cui titolo contiene un link a una pagina o un'equazione non si scompone più nelle
  importazioni e nel Markdown inviato dagli script. Il titolo li mantiene come testo.
- Sicurezza: una raffica di richieste molto grandi da parte di qualcuno senza account poteva riempire la memoria di un
  piccolo server e bloccarlo. Di una richiesta senza accesso né token API, il server ora legge al massimo 256 KB; per i
  file caricati non cambia nulla (docs/API.md).
- App desktop su Linux: un messaggio preparato ad arte da un altro programma dello stesso computer poteva tagliare fuori
  l'app dal desktop o farle occupare molta memoria (RUSTSEC-2026-0740).
- API: il contenuto inviato come JSON viene rifiutato quando un blocco sta dove l'editor non può averlo, come una
  colonna fuori dal suo gruppo o del testo fuori da una riga. Prima veniva salvato, e la pagina poi non si poteva più
  modificare, o perdeva dei blocchi quando qualcuno la apriva (docs/API.md).
- API: il contenuto inviato come JSON viene rifiutato anche quando il `content` di un blocco o della pagina non è un
  elenco. Prima un testo in quel punto veniva tralasciato senza una parola, e al posto dell'elenco della pagina stessa
  la svuotava (docs/API.md).
- Token API: un pulsante scritto come JSON le cui impostazioni non si riescono a leggere viene rifiutato. Prima veniva
  salvato come un pulsante che nessuno poteva premere (docs/API.md).
- API: un pulsante copiato in una pagina che contiene già l'originale, da uno script o spostandovi dei blocchi, esegue i
  propri passaggi.
- API e MCP: un file inviato senza tipo, come `curl` invia i file WebP, AVIF, MP4 e WebM e `requests` di Python tutti i
  file, viene riconosciuto dalla fine del suo nome. Con `?insert=true` o `insertIntoPage` appare come immagine o in un
  lettore, dove prima era solo un link, e un PDF viene conservato come PDF e non come testo (docs/API.md).
- API: quando uno script aveva inviato un testo, un'etichetta, una didascalia o un nome tagliato a metà di un'emoji, le
  modifiche successive con `expectedRevision` venivano rifiutate. Ora vengono accettate.
- API: una sezione di una pagina rimandata senza modifiche con `keep` lascia l'«Ultima modifica» com'è, anche mentre
  qualcuno ha la pagina aperta.
- Backup: un file che non è stato possibile inserire in una pagina non può più far fallire un backup in corso.
- Sessioni di test: «Casi: 1» invece di «1 casi», e gli stati si leggono bene anche con il tema scuro.
- Lingue: in francese nessuna riga dei modelli pronti e della pagina demo inizia più con i due punti, un punto
  interrogativo o le virgolette di chiusura.
- Lingue: in arabo una tabella dice quante colonne sono nascoste, non più quante righe, e la riga sopra l'elenco di una
  mappa ha la virgola araba.

## [6.4.1] - 2026-12-29

Whispmind 6.4.1 parla turco e arabo: in tutta l'interfaccia, nelle sue e-mail e nelle app per computer e telefoni. Una
data si può scrivere come «yarın 9'da» o «غدًا الساعة 9», la ricerca trova le parole così come le si digita, e
l'assistente capisce brevi comandi in entrambe le lingue. In arabo tutto va da destra a sinistra. In ogni lingua, ogni
blocco di una pagina ora inizia dal lato della sua prima lettera. Circa 2.600 testi in tedesco, francese, spagnolo e
italiano sono stati riletti e resi più chiari. E c'è un'app per iPhone e iPad, che firmi con il tuo account Apple; per
la maggior parte delle persone, lì la soluzione migliore è Whispmind nella schermata Home. Questa versione contiene solo
modifiche proprie di Whispmind: il numero 6.4.1 è suo, e l'ultima versione di Nootion che contiene resta la 6.4.0.

Da sapere prima dell'aggiornamento: fai un backup della cartella dei dati, come prima di ogni aggiornamento. Non ci sono
migrazioni, e l'indice di ricerca non viene ricostruito: le tue pagine, i database, le conversazioni e le impostazioni
restano come sono, e nessuno deve accedere di nuovo. Ognuno mantiene la sua lingua; il turco e l'arabo si scelgono in
**Il mio account › Lingua**. Solo chi non ha effettuato l'accesso, per esempio chi visita una pagina pubblica, può
vederli senza averli scelti, se il suo browser li richiede. Dopo l'aggiornamento, ricarica tutte le schede aperte del
browser: una scheda più vecchia non conosce le nuove lingue, e può fermarsi con un errore se ne scegli una in un'altra
finestra. In tedesco, francese, spagnolo e italiano alcuni pulsanti e impostazioni hanno un nome diverso da prima. Un
paragrafo in arabo o in ebraico in una pagina in italiano ora sta a destra; cambia solo come viene mostrato, nella
pagina non viene modificato nulla. I plugin inclusi si aggiornano con il server. L'app Android e l'app desktop della
6.4.0 continuano a funzionare con il nuovo server; aggiornale perché anche i loro testi, come l'elenco dei server, i
menu e i widget, siano in turco o in arabo.

Tornare alla 6.4.0 funziona, e per farlo quel backup non serve. Prima, chi usa il turco o l'arabo dovrebbe scegliere
un'altra lingua: la 6.4.0 non conosce queste due. Finché non ne viene scelta un'altra, a queste persone mostra l'app in
inglese, non invia e-mail e non dice quando qualcuno le menziona. Ricarica allora tutte le schede aperte del browser.

### Added

- Lingue: turco e arabo, per l'interfaccia, l'assistente, i plugin inclusi, le e-mail, i modelli pronti, la pagina demo
  e le app per computer, Android, iPhone e iPad. In queste due lingue, i nomi delle emoji restano in inglese. Le note di
  versione sono tradotte a partire da questa versione (docs/TRANSLATING.md).
- Arabo: tutta l'interfaccia va da destra a sinistra, con la barra laterale a destra, e così anche le tabelle, i
  calendari, le timeline e le e-mail. Il codice, le formule e gli indirizzi web vanno ancora da sinistra a destra. Date
  e numeri usano le cifre da 0 a 9 e il calendario gregoriano; nelle celle numeriche vengono lette anche le cifre di una
  tastiera araba (docs/TRANSLATING.md, docs/DATABASES.md).
- Date a parole: «yarın 9'da», «3 gün sonra», «غدًا الساعة 9» e «بعد يومين» vengono capite ovunque si possa scrivere una
  data a parole, in qualunque lingua tu usi l'app (docs/TRANSLATING.md).
- Caselle di controllo: «evet» e «نعم» spuntano una casella quando si importa un file CSV, quando una colonna diventa di
  caselle di controllo o quando un pulsante o una routine li scrive, come «sì».
- Assistente: le parole che riconosce senza chiedere al servizio di IA, come sì e no, «annulla» («geri al», «تراجع») e
  «ricordami» («hatırlat», «ذكرني»), funzionano anche in turco e in arabo, scritte o dette a voce. In queste due lingue,
  un sì alla sua domanda «Cercare sul web?» è un messaggio che non dice altro; uno più lungo conta come una nuova
  domanda. La chat vocale può ascoltare in entrambe le lingue. Quanto bene le capisce dipende dal servizio vocale, dal
  browser o dal telefono (docs/AI_ASSISTANT.md).
- App per iPhone e iPad: la versione contiene un file non firmato, `Whispmind_6.4.1_ios-unsigned.ipa`. Uno strumento sul
  tuo computer lo firma con il tuo account Apple; con un account gratuito l'app funziona per 7 giorni, poi va firmata di
  nuovo. Ha un elenco di server, come l'app Android, ma nessuna notifica, e senza connessione non apre alcuna pagina.
  Per la maggior parte delle persone la schermata Home è la soluzione migliore: in Safari, **Condividi**, poi **Aggiungi
  alla schermata Home**. Non costa nulla, resta lì, ed è l'unica soluzione con le notifiche. L'app viene creata e
  controllata su GitHub, ed è stata avviata nei simulatori di un iPhone e di un iPad, ma non è ancora stata provata su
  nessun dispositivo: segnala, per favore, ciò che non funziona (docs/DESKTOP.md).
- README: due nuovi clip. In uno l'assistente nomina ogni riga che eliminerebbe e attende **Applica**; nell'altro
  qualcuno gli parla nella chat vocale.

### Changed

- Pagine: ogni blocco inizia dal lato della sua prima lettera, in ogni lingua: un paragrafo in arabo in una pagina in
  italiano sta a destra, uno in italiano in una pagina in arabo a sinistra. I punti, le caselle e le frecce degli
  elenchi lo seguono. Titoli, commenti, celle e risposte dell'assistente seguono la stessa regola, e così un campo di
  testo mentre scrivi. Una pagina pubblica e un modulo pubblico seguono il verso della lingua in cui sono scritti, per
  ogni visitatore; solo i database di una pagina così seguono la lingua del visitatore.
- Testi: circa 2.600 testi in tedesco, francese, spagnolo e italiano sono più chiari, o chiamano una cosa allo stesso
  modo ovunque. Alcuni pulsanti e impostazioni hanno un nome nuovo: in italiano, per esempio, la sezione «Marchio» in
  **Amministrazione** ora si chiama **Nome e logo**, e lo stesso vale in tedesco, francese e spagnolo.
- Ricerca: le lettere che si digitano l'una per l'altra contano come uguali. «ışık» trova anche «isik», e dove l'app è
  in turco «isik» trova anche «ışık». «احمد» trova «أحمد», e «مدرسة» trova «المدرسة». In un database, anche il campo di
  ricerca e i filtri considerano uguali queste lettere, ma non una parola con e senza l'articolo arabo. Un filtro di
  testo può quindi mostrare qualche riga in più di prima (docs/DATABASES.md).

### Fixed

- Routine: nell'app Android, due link nell'editor di una routine, a **Su di me** e alle impostazioni di notifica,
  aprivano la loro pagina al posto dell'editor, e ciò che non era salvato andava perso senza alcuna domanda. Ora l'app
  prima chiede.
- Assistente: «sì, basta così» o «sì, evita internet» non conta più come un sì quando chiede se deve cercare qualcosa
  sul web. E «non annullare», come «no deshacer» in spagnolo, non annulla più l'ultima modifica.
- Caselle di controllo: l'italiano «sì» spunta una casella quando si importa un file CSV, quando una colonna diventa di
  caselle di controllo o quando un pulsante o una routine lo scrive. Prima la casella restava vuota, e una colonna CSV
  con «sì» e «no» diventava di testo.
- Telefoni: il nome lungo di uno spazio non spinge più fuori dallo schermo gli elenchi a discesa, come quelli di **Tutte
  le pagine**. La tabella degli utenti in **Amministrazione** si può scorrere fino all'ultima colonna, e in **Servizi
  collegati** l'indicazione su come collegarne uno si legge per intero.
- Viste ed elenchi: in una vista a elenco, i nomi delle colonne non vengono più tagliati dopo una o due lettere. Il
  titolo lungo di una pagina non nasconde più l'ora di una notifica o di una conversazione con l'assistente.
- Lingue: in tedesco i tasti accanto ai menu hanno il nome che hanno sulla tastiera, «Strg» e «Umschalt». In spagnolo
  l'ora di promemoria, versioni e backup è scritta «09:00» come altrove, non più «9:00». In francese nessuna riga
  dell'interfaccia inizia più con i due punti, un punto interrogativo o le virgolette di chiusura.

## [6.4.0] - 2026-12-29

Whispmind 6.4.0 lascia che l'assistente finisca ciò che hai chiesto mentre sei via: blocca il telefono o chiudi l'app, e
al tuo ritorno la risposta è nella conversazione. «Ricordami domani alle 8 di chiamare l'idraulico» ora imposta un
promemoria, anche a voce, e il latte che è già nella lista della spesa non viene aggiunto una seconda volta se non lo
chiedi. Le routine possono tacere quando non c'è nulla da segnalare, limitarsi a ciò che inizia presto e raccogliere le
novità del giorno in un solo avviso. Gli amministratori vedono quanto ogni persona usa l'IA, e quanto costa all'incirca.
Più righe selezionate di una tabella si modificano in una volta, con la possibilità di tornare indietro, e una domanda
nel modulo di un pulsante può prendere le sue opzioni da una colonna. Gli agenti IA possono correggere una pagina senza
che perda i suoi colori, grafici e pulsanti. E nell'app Android i link ad altri siti web si aprono nel browser del
telefono.

Da sapere prima dell'aggiornamento: fai un backup della cartella dei dati. Le migrazioni da 0090 a 0093 vengono eseguite
al primo avvio. Aggiungono l'impostazione per le nuove pagine a larghezza intera (0090), gli spazi a cui si limita una
routine o un modello ricorrente configurato con un token API (0091), una tabella che dice dove si trova ogni pagina
nell'indice di ricerca (0092) e i token delle esecuzioni di IA (0093). Con 88.747 pagine e righe (891 MB), il server era
pronto dopo 5 secondi, su un solo core del processore e con 512 MB di memoria; dove i dati stanno su una scheda di
memoria può volerci di più. Un server che viene spento nel mezzo riprende all'avvio successivo, e nulla va perso. Il
file dei dati cresce dal 3 all'8 per cento. Poi il server riscrive in background il testo per la ricerca delle righe nei
database con una colonna di persone: per una quantità simile ci vuole mezzo minuto, durante il quale una ricerca può
richiedere fino a due secondi. Le tue pagine, i database, le conversazioni e le impostazioni restano come sono, e
nessuno deve accedere di nuovo. Dopo l'aggiornamento, ricarica tutte le schede aperte del browser: fino ad allora una
scheda più vecchia continua come prima, quindi uscirne mette ancora fine alla sua risposta, e non mostra le novità. Una
risposta che l'assistente sta ancora scrivendo termina con l'aggiornamento, come prima. L'app Android e l'app desktop
della 6.3.6 continuano a funzionare con il nuovo server. Alcune correzioni sono nelle app stesse, quindi aggiorna anche
quelle: i link che si aprono nel browser del telefono su Android, e lo spazio in **Su questo computer** su macOS. Se la
tua cartella dei dati viene dal fork di Nootion di borotj e Whispmind l'ha già usata, le routine che lì erano state
salvate con un token API hanno perso il limite agli spazi del token: salvale di nuovo con il token (docs/DEPLOYMENT.md).

Alcune cose poi si comportano diversamente. Chiudere l'app o bloccare il telefono non mette più fine a una risposta
dell'assistente: prosegue, e può ancora modificare ciò che hai chiesto, finché non premi **Interrompi**. Un promemoria
che chiedi viene impostato subito, anche dove le altre tue modifiche attendono **Applica**. Ciò che è già in un elenco e
non è spuntato viene aggiunto di nuovo solo quando premi **Aggiungi di nuovo** o lo dici. Ciò che un pulsante in una
pagina di altri scrive nelle tue pagine, e ciò che l'assistente vi copia da testi di altri, continua a contare come
scritto da altri: le modifiche che altrimenti vengono fatte subito possono quindi attendere più spesso la tua conferma.
Sul telefono trovi la condivisione, la stella, la cronologia e il cestino di una pagina nel suo menu **⋯**. Importare un
file CSV richiede un clic in più: una finestra chiede prima se l'hai scritto tu. Il passaggio IA di una routine viene
saltato quando restano meno richieste all'IA del giorno di quante gliene servono. Una routine che fallisce viene messa
in pausa dopo cinque errori di fila solo quando tra il primo e l'ultimo passa mezz'ora o più, e dopo venti di fila anche
se sono ravvicinati. Un'esportazione si interrompe quando una sua pagina viene eliminata definitivamente nel frattempo,
invece di lasciare un vuoto. Se usi token API, script o agenti IA: una routine o un modello ricorrente che d'ora in poi
viene salvato con un token si limita agli spazi del token quando viene eseguito, finché qualcuno non lo salva nell'app;
quelli già salvati continuano come prima. Nel Markdown che script, agenti, pulsanti e routine inviano, una citazione che
comincia con un'emoji diventa un blocco evidenziato, e `==words==`, `<u>` e `<br>` vengono riconosciuti; una barra
rovesciata, come in `\==`, lascia i segni come sono. Un agente che riscrive una pagina riceve un rifiuto quando così
scomporrebbe ciò che il Markdown non sa esprimere, a meno che non confermi la perdita (vedi «Modificato»).

Tornare alla 6.3.6 funziona, e per farlo quel backup non serve: la 6.3.6 si avvia con la cartella dei dati aggiornata,
pagine, righe, ricerca, moduli, token e routine vi sono a posto, e più avanti puoi aggiornare di nuovo. Ciò che è nuovo
lì viene ignorato, ma resta salvato finché qualcuno non ci salva sopra. Le routine e i modelli ricorrenti salvati con un
token API non sono più limitati agli spazi del token: in una prova, una routine che la 6.4.0 aveva rifiutato ha scritto
in un altro spazio. Le routine fanno a meno delle loro nuove opzioni: un messaggio arriva anche quando non c'è nulla da
segnalare, le righe vengono aggiunte anche se iniziano molto più avanti e da ogni sito web che riporta la stessa
notizia, le voci vengono rivalutate a ogni esecuzione, e un avviso prende il posto del precedente. Chi salva lì una
routine del genere perde queste opzioni senza una parola; disattivarla e riattivarla le conserva. Un'esecuzione che non
aveva nulla da segnalare, o un orario mancato, compare come «Niente da eseguire.» nella cronologia. Una domanda di un
pulsante che prende le sue opzioni da una colonna mostra i nomi salvati con il pulsante e accetta una sola opzione, una
sulle righe collegate ha un elenco vuoto, e **Inizia con oggi** e **Tutte selezionate all'inizio** non fanno nulla;
l'app chiede conferma prima di salvare sopra un pulsante del genere. Nemmeno **Creare le nuove pagine a larghezza
intera** e **Finestra di contesto (token)** fanno qualcosa. I promemoria che l'assistente ha impostato arrivano comunque
alla loro ora, e **Annulla** li toglie ancora, anche se la loro scheda dice solo «Modifica», con le parole
dell'assistente. Un promemoria che attende **Applica** lì non può essere applicato. Ricarica allora tutte le schede
aperte del browser.

Questa versione contiene anche la versione 6.4.0 di Nootion, scritta di nuovo. Le note di Nootion per la sua 6.4.0
seguono sotto un titolo a parte, così come Nootion le ha scritte. Una cosa qui è diversa: **Modifica** c'è per le righe
di una tabella e per le schede che una tabella mostra sul telefono, non per le schede delle altre viste; modifica anche
testi, numeri e date, chiede prima conferma, e si può annullare. Ciò che Whispmind 6.3.0 ha lasciato fuori della 6.3.0
di Nootion continua a mancare qui, tranne la modifica in una volta delle righe selezionate. Le opzioni prese da una
colonna, la copertina accanto alla pagina, le routine che si limitano agli spazi di un token API e la maggior parte dei
nuovi strumenti per gli agenti IA vengono dal [fork di Nootion di borotj](https://github.com/borotj/Nootion), e
anch'essi sono riscritti qui da capo. I numeri come (#150) sono quelli del tracker delle segnalazioni di Nootion.

### Added

- Assistente: una risposta prosegue quando blocchi il telefono, chiudi la chat o l'app, o perdi la connessione. Quando
  torni, è nella conversazione, con le sue fonti e le sue modifiche, oppure la chat dice «La risposta è ancora in
  preparazione…» finché non c'è. Se finisce mentre sei via, ricevi una notifica: la tua risposta è pronta, qualcosa è
  stato modificato o attende la tua conferma, solo una parte è fatta, oppure l'assistente ha una domanda. Arriva nei
  browser e nelle app web installate in cui **Ricevi notifiche su questo dispositivo** è attivo, e non contiene nulla
  del testo. L'app Android non la mostra. Una chat vocale finisce quando te ne vai, e la sua risposta non viene letta ad
  alta voce più tardi. Proseguono così al massimo due risposte alla volta per persona, e otto su tutto il server
  (docs/AI_ASSISTANT.md).
- Assistente: **Interrompi** mette fine anche a una risposta avviata da un'altra tua finestra o da un altro tuo
  dispositivo, a una che prosegue mentre la connessione è interrotta, e a una richiesta a cui il servizio di IA non ha
  ancora cominciato a rispondere. Dopo un riavvio del server nel mezzo di una risposta, la chat lo dice, e dice se a
  quel punto qualcosa era già stato modificato. **Riprova** ripete allora la domanda, e ciò che è stato modificato non
  viene modificato due volte (docs/AI_ASSISTANT.md).
- Assistente: **Cerca di nuovo** compare sotto la risposta più recente quando un sito web era troppo lento o non
  raggiungibile, o quando la ricerca non ha funzionato. Ripete la stessa domanda, e ciò che la prima risposta ha
  modificato non viene modificato due volte (docs/AI_ASSISTANT.md).
- Assistente: imposta promemoria. «Ricordami venerdì alle 8 di chiamare l'idraulico», scritto o detto, mette una nota
  nella tua posta in arrivo e a quell'ora lo ricorda a te, e a nessun altro; un giorno senza orario significa le 9:00.
  La scheda indica il giorno e l'ora, e la voce li dice ad alta voce, così ti accorgi di un orario capito male.
  **Annulla** toglie il promemoria, e in **Notifiche** puoi modificarlo. Viene impostato subito, a meno che per farlo
  non sia stato letto qualcosa di esterno, o parole di altri in uno spazio di cui non ti fidi, o che altri non possano
  leggere la tua posta in arrivo. L'assistente conosce anche i promemoria che devono ancora arrivare: «Che cosa dovevi
  ricordarmi?» Gli ospiti non possono chiederne (docs/AI_ASSISTANT.md).
- Routine: **Non dire nulla se non c'è nulla da segnalare**, in **Dove va il risultato**, per una routine il cui
  risultato è un testo. «Dimmi al mattino che cosa scade» arriva allora solo nei giorni in cui scade qualcosa; negli
  altri non arriva nessun messaggio, e non viene scritto nulla. La cronologia dice che non c'era nulla da segnalare solo
  quando è stato letto tutto ciò che la routine doveva leggere. Quando mancava qualcosa, come una pagina scelta o il
  web, dice questo, e dopo tre esecuzioni di seguito di questo tipo vieni avvisato. Vieni avvisato anche quando una
  fonte conteneva un testo rivolto a un'IA e, dopo il controllo, non è rimasto nulla da segnalare (docs/ROUTINES.md).
- Routine: **Solo ciò che inizia presto: entro** tanti giorni quanti ne indichi, in **Altre opzioni**, limita le righe
  che una routine aggiunge ai prossimi giorni, da 1 a 366. Con 28, un concerto tra quattro settimane viene aggiunto, e
  uno che cade un giorno più tardi viene tralasciato. La nota dell'esecuzione dice quante voci sono state tralasciate, e
  le nomina (docs/ROUTINES.md).
- Routine: **Tralascia la stessa notizia di un altro sito web**, in **Altre opzioni**, aggiunge una volta sola ciò che
  due siti web riportano con lo stesso titolo, quando le loro date distano al massimo tre giorni. Più tardi, lo stesso
  titolo è di nuovo una novità e viene aggiunto. È per una routine che raccoglie notizie dal web in un database con una
  colonna di tipo Link (URL), e che non cerca per tipo e non valuta le voci (docs/ROUTINES.md).
- Routine: ogni voce si può valutare una volta sola. Imposta **Voci già presenti** su **valutare solo quelle senza
  valutazione**, e un'esecuzione non spende più richieste all'IA per ciò che ha già valutato. Cancella una valutazione,
  o sposta a una data successiva una voce che era già passata, e la voce verrà valutata di nuovo (docs/ROUTINES.md).
- Routine: **Raccogli le novità del giorno in un solo avviso**, in **Chi viene avvisato**. Finché un avviso della
  routine non è stato letto, quello successivo dello stesso giorno vi si aggiunge, mentre prima ne prendeva il posto. La
  notifica push e l'e-mail arrivano comunque a ogni esecuzione (docs/ROUTINES.md).
- Amministrazione: **Amministrazione › IA** mostra in **Token** quanto ogni persona usa l'IA: oggi, in 7 e in 30 giorni;
  **Mostra separatamente la chat e le routine** suddivide i numeri. I token sono pezzi di parole, in base ai quali i
  servizi di IA fatturano. Vengono mostrati come li ha contati il servizio, e le richieste arrivate senza un conteggio
  sono indicate come tali; nulla è stimato. L'elenco delle esecuzioni li mostra per ogni esecuzione. Nelle impostazioni
  dell'assistente IA, in **Amministrazione › Plugin**, scrivi quanto chiede il tuo servizio per un milione di token
  letti e scritti, e vedi anche quanto sono costati all'incirca gli ultimi 30 giorni. Ognuno vede il proprio uso in **Il
  mio account › IA**, senza il costo. I conteggi vengono conservati per 35 giorni (docs/AI_ASSISTANT.md).
- Servizio di IA: un'impostazione **Finestra di contesto (token)** per un modello su un tuo server. Ollama spesso legge
  solo poche migliaia di token in una volta e tralascia senza dirlo l'inizio di un messaggio più lungo, ed è all'inizio
  che stanno le regole per l'assistente. Con un numero qui, come 16.000, a Ollama viene detto di usarlo, e ciò che la
  chat e le routine inviano vi rientra. All'inizio è 0, che non cambia nulla (docs/AI_ASSISTANT.md).
- Database: più righe si modificano in una volta. Spuntale in una tabella, o spunta le loro schede sul telefono, premi
  **Modifica** (una matita su un telefono stretto) e scegli una colonna e il suo valore: segna dieci attività come
  fatte, o assegnale tutte a una persona. Persone, righe collegate e opzioni di una colonna a selezione multipla si
  possono aggiungere, togliere o sostituire, e **Svuota le celle** svuota la colonna. Una domanda dice prima in quante
  righe cambia qualcosa, e vengono modificate tutte o nessuna. Poi **Annulla**, che compare sopra la tabella, ridà a
  ogni riga ciò che conteneva, tranne a quelle che qualcuno ha modificato nel frattempo. Funziona per un massimo di
  1.000 righe alla volta, e le routine vengono eseguite per ogni riga che cambia, entro i loro limiti
  (docs/DATABASES.md).
- Pulsanti: una domanda di tipo **Scelta** nel modulo di un pulsante può prendere le sue opzioni **Da una colonna** di
  un database, così nessuno deve tenere due volte lo stesso elenco. Una colonna di selezione, selezione multipla o stato
  dà le sue opzioni, e una relazione le righe a cui porta, con una ricerca: «In quale gruppo ti alleni?» propone allora
  i gruppi che la tua società di nuoto ha oggi. In un link pubblico i visitatori vedono i nomi delle opzioni, e mai le
  righe (docs/BUTTONS.md).
- Pulsanti: con **Più opzioni**, una risposta a una domanda del genere può contenerne più di una; se vuoi, **Tutte
  selezionate all'inizio** le propone già tutte spuntate. Ogni opzione finisce come valore a sé in una colonna a
  selezione multipla o in una relazione. Per una domanda su una data c'è **Inizia con oggi** (docs/BUTTONS.md).
- Pulsanti: ricevi un avviso quando qualcun altro prende in carico un modulo pubblico che hai pubblicato, perché le sue
  risposte vengono allora eseguite con i permessi di quella persona (docs/BUTTONS.md).
- Pagine: **Creare le nuove pagine a larghezza intera**, in **Il mio account › Aspetto**, è per chi attiva **Larghezza
  intera** pagina dopo pagina. Vale per le pagine, i database, le righe, le note della posta in arrivo e le note del
  giorno che crei. Ciò che nasce da un modello mantiene la larghezza del modello (docs/EDITOR.md).
- Database: una riga aperta accanto alla pagina mostra la sua copertina. Chi può modificare la riga la cambia lì, o
  gliene dà una con **Aggiungi una copertina** se ancora non c'è (docs/DATABASES.md).
- Importazione: puoi dire che i tuoi appunti li hai scritti tu. Ciò che viene importato conta come esterno, quindi le
  modifiche dell'assistente attendono la tua conferma ogni volta che l'ha letto. Spunta **L'ho scritto io** quando
  importi file, un file CSV o da Notion, e non attendono più per questo motivo; prima che un file CSV venga importato si
  apre ora una piccola finestra che te lo chiede. Per ciò che c'è già, il menu di una pagina, di una riga o di una
  tabella ha **Non contare più come esterno…**, se vi hai accesso completo. Chiede prima conferma, perché il segno non
  si può rimettere (docs/AI_ASSISTANT.md).
- Modelli: dopo che hai esportato un modello in un file, o l'hai condiviso con tutto il server, l'app dice quante delle
  sue routine non vi sono incluse, e perché (docs/EDITOR.md).
- Agenti IA: possono leggere e scrivere una pagina, e il contenuto di una nuova riga, come JSON dell'editor, per ciò che
  il Markdown non sa esprimere: `read_page` lo restituisce con `format: "json"`, e gli strumenti di scrittura lo
  accettano come `content` (docs/MCP.md).
- Agenti IA: `whoami` dice a un agente per quale account lavora, con nome e id ma senza l'indirizzo e-mail, e quali
  spazi raggiunge. `update_page` imposta anche la larghezza intera, il formato compatto, l'uso come modello e la
  descrizione di un database, e blocca una pagina. Nessuno strumento la sblocca; uno script con un token di scrittura
  può ancora farlo (docs/MCP.md).
- Agenti IA: nuovi strumenti copiano una pagina o una riga, elencano il cestino e ne ripristinano qualcosa, creano
  modelli di riga e scelgono quello predefinito, e mettono in ordine righe, colonne e viste. `move_page` mette una
  pagina in un punto preciso tra le altre o, dopo una conferma, in un altro spazio. Le copie arrivano senza i passaggi
  dei pulsanti che portano fuori dagli spazi del token, e la risposta lo dice (docs/MCP.md).
- Agenti IA: con il plugin Mappa attivo, un agente può creare una colonna per i luoghi, mettere una mappa in una pagina
  e modificarla. Può anche mantenere le colonne affiancate sul telefono, e togliere una colonna vuota da un gruppo di
  tre (docs/MCP.md).
- API: `GET /api/workspaces/:id/pages` dà le impostazioni di ogni pagina (`fullWidth`, `compact`, `locked`, `font`,
  `description`), e una nuova riga accetta `content` al posto di `markdown`. Con un token di scrittura si possono
  copiare pagine ed elencare il cestino di uno spazio, e tutte le colonne o tutte le viste di un database si mettono in
  ordine con una sola richiesta (docs/API.md).
- Plugin: l'argomento del gestore di una route ha `signal`, che viene interrotto quando la persona se ne va prima che la
  risposta sia finita. `whispmind.ai.tellAnswer` avvisa le persone sui loro dispositivi che è arrivata una risposta in
  una conversazione che hanno lasciato. `whispmind.ai.complete` dà anche i token usati, `whispmind.ai.quick` accetta con
  `askedAt` il momento in cui una domanda è stata posta la prima volta, e il `ready()` di un pannello dice se il plugin
  sa già se il pannello va mostrato (docs/PLUGINS.md).

### Changed

- Assistente: ciò che c'è già non viene aggiunto da sé una seconda volta. Chiedi latte e pane mentre il latte è
  nell'elenco e non è spuntato, e il pane viene aggiunto; per il latte una scheda dice «Già in Spesa: Latte», con
  **Aggiungi di nuovo**. Anche «Aggiungi un altro latte» e «aggiungilo comunque» lo aggiungono. Conta solo lo stesso
  titolo nello stesso database, senza badare a maiuscole e accenti, e solo finché non è fatto; dove le righe hanno una
  data conta anche il giorno, così un caffè ieri e uno oggi sono due voci. E «Spunta il latte», quando è già spuntato,
  riceve come risposta **È già così**, senza nulla da premere (docs/AI_ASSISTANT.md).
- Assistente: la guida integrata conosce le novità di questa versione. Chiedi all'assistente come modificare più righe
  in una volta, o perché una routine ha mancato il suo orario.
- Routine: un servizio che non risponde per qualche minuto non mette più in pausa una routine che viene eseguita spesso.
  Cinque errori di fila la mettono in pausa solo quando tra il primo e l'ultimo passa mezz'ora o più, e venti anche se
  sono ravvicinati. Un webhook di una routine viene chiamato ancora una volta dopo due secondi quando non ha raggiunto
  nessuno, o quando il server chiamato era troppo occupato (docs/ROUTINES.md).
- Routine: una routine settimanale o mensile il cui orario è passato mentre il server era spento da più di un giorno
  dice «Mancata» nella sua cronologia, e compare in **Da controllare** fino alla sua prossima esecuzione. **Ripeti** la
  esegue subito. Come prima, un orario viene recuperato solo entro un giorno (docs/ROUTINES.md).
- Routine: le esecuzioni non riuscite restano nella cronologia per 7 giorni, fino a 20 oltre alle ultime 20, e l'avviso
  di un errore apre la cronologia su quell'esecuzione. Prima, in una routine eseguita spesso, un'esecuzione del genere
  spariva entro un'ora (docs/ROUTINES.md).
- Routine: **Ripeti** su un'esecuzione non riuscita dice che cosa quell'esecuzione aveva già fatto, come le righe che
  aveva aggiunto, e chiede conferma prima di rifare tutti i passaggi (docs/ROUTINES.md).
- Routine: un passaggio IA viene saltato quando restano meno richieste del giorno di quante gliene servono per un
  risultato. Prima l'esecuzione spendeva le ultime e falliva. La cronologia dice che il budget dell'IA è esaurito, o che
  ne resta troppo poco (docs/ROUTINES.md).
- Routine: un elenco di più di 20 siti web resta come l'hai scritto. Una riga sotto il campo dice che è troppo lungo, e
  la routine si può salvare dopo averne tolti alcuni. Prima, tutti quelli dopo il 20° sparivano senza una parola
  (docs/BUTTONS.md).
- Agenti IA: un agente che corregge una frase in una pagina non cancella più il resto. `replace_page_content` e
  `replace_page_section` lasciano ogni blocco com'è quando il suo Markdown torna invariato, con i suoi colori, colonne,
  file e menzioni. Quando una modifica scomporrebbe un blocco del genere, non viene scritto nulla e la risposta indica
  il blocco; `confirmLoss: true` accetta la perdita. Un grafico o un pulsante che nella pagina non sta dentro un altro
  blocco resta in ogni caso, e `read_page` indica che cosa il suo Markdown tralascia. Gli script ottengono lo stesso
  dall'API con `"keep": true` (docs/API.md).
- Agenti IA, script, pulsanti e routine: il Markdown che inviano può contenere blocchi evidenziati (`> 💡 text` o
  `> [!note]`), elenchi a scomparsa e testo evidenziato e sottolineato, come già poteva un file importato. Così una
  pagina letta come Markdown e rimandata li conserva. Un testo evidenziato torna giallo, perché il Markdown non ha
  colori. Una nota per la posta in arrivo che comincia con una citazione, un elenco a scomparsa, del codice o una
  tabella conserva quella riga, e le sue prime parole diventano il titolo (docs/API.md).
- API: `expected`, nella modifica di una riga, accetta i nomi di colonne e opzioni come fa `values`, e una colonna che
  non esiste o che viene calcolata viene rifiutata con `400`. Finora in entrambi i casi la risposta era sempre `409`
  (docs/API.md).
- App Android: un link a un altro sito web si apre nel browser del telefono, e un indirizzo e-mail nell'app di posta: in
  una pagina, in una tabella e sotto una risposta dell'assistente. Finora il sito web prendeva il posto della pagina
  nell'app, oppure non succedeva nulla. L'accesso con SSO e il collegamento di un account Google restano nell'app
  (docs/DESKTOP.md).
- Velocità: un piccolo server può esportare uno spazio grande. Con 2.000 pagine e 5.000 righe, la 6.3.6 non ci riusciva
  nemmeno con 1 GB di memoria; ora ci vogliono da 11 a 14 secondi e circa 210 MB, anche con 512 MB, e nel frattempo il
  server risponde agli altri. Dove la memoria bastava già prima, un'esportazione dura ora fino al doppio. Se una sua
  pagina viene eliminata definitivamente prima del suo turno, o un database o una riga finisce nel cestino, il download
  si interrompe: avvialo di nuovo (docs/DEPLOYMENT.md).
- Velocità: mentre un database viene eliminato definitivamente, il server non risponde a nessuno. Ora dura meno di un
  secondo con 5.000 righe, dove ne servivano 4, e circa un secondo con 20.000, dove ne servivano 19 o più. La galleria
  di modelli si apre senza leggere ogni modello condiviso con i suoi file.
- Per chi compila da sé l'app desktop: serve Rust 1.94 o più recente (docs/DESKTOP.md).

### Fixed

- Assistente: «domani», in una domanda che riceve risposta solo il giorno dopo, come quando la scheda sul web ha atteso
  tutta la notte, resta il giorno dopo la tua domanda (docs/AI_ASSISTANT.md).
- Assistente: quando un modello ha esaurito con il ragionamento la lunghezza della sua risposta, la chat e l'esecuzione
  di una routine lo dicono e indicano le impostazioni che aiutano. Prima la chat diceva «La risposta è stata troncata: è
  troppo lunga.» senza che ci fosse alcuna risposta (docs/AI_ASSISTANT.md).
- Assistente: torna da sé quando la rete è mancata proprio mentre si apriva l'app. Prima il suo pulsante mancava fino a
  un ricaricamento, e l'app diceva che l'assistente non era configurato. Nel menu della selezione, la pagina di accesso
  di un proxy non viene più presa per il testo dell'IA.
- Assistente: una riga che attende ancora la tua conferma su una scheda non viene scritta una seconda volta quando
  chiedi qualcos'altro.
- Assistente: «Oui, et ajoute-le à ma liste» e «Sí, y luego…» vengono letti come un sì alla scheda sul web. In spagnolo,
  i messaggi e le impostazioni dell'assistente ti danno del «tú».
- Assistente: con un modello nella tua rete, le risposte lunghe non superano più lo spazio di cui il modello dispone, e
  l'avanzamento di una routine non mostra più i ragionamenti del modello mentre è in esecuzione.
- Assistente: aggiungere un luogo sulla mappa, o un risultato nella gestione dei test, non segna più l'intera tabella
  come se la compilasse un calendario. In una tabella con quel segno, le modifiche dell'assistente attendono sempre, e i
  webhook che prendono il loro indirizzo da una colonna falliscono. Le tabelle già segnate restano tali
  (docs/BUTTONS.md).
- Web: una pagina che senza script non mostra nulla non prende più il posto di una che ha un contenuto, e tra i
  risultati non vengono più richiesti immagini, fogli di calcolo, presentazioni e registrazioni. Un giorno scritto senza
  il suo anno, come «sab 14 marzo», riceve l'anno che la pagina indica per esso, e viene letto anche un elenco che sta
  accanto alla parte principale di una pagina (docs/AI_ASSISTANT.md).
- Ricerca: trova le pagine più adatte tra quelle che puoi vedere anche quando centinaia di altre sono nel cestino o in
  spazi che non puoi leggere. Prima, in quel caso, poteva non trovare nulla. Lo stesso vale per la ricerca di un sito
  pubblicato e per ciò che trova l'assistente, e una parola con migliaia di risultati si trova molto più in fretta.
- Routine: una routine che attende che un numero diventi 1234.5 si avvia comunque tu abbia scritto il separatore
  decimale. Con la virgola, come si usa in italiano, non si avviava mai (docs/ROUTINES.md).
- Routine: una voce il cui nome l'IA ha dato con un'altra parola, come «title» per una colonna chiamata «Name», non
  viene più aggiunta come «Senza titolo». Un server che si avvia con l'orologio indietro di giorni non perde più la
  cronologia delle sue routine. E disattivare una routine nella sua finestra non sposta più tutto ciò che sta sotto
  l'interruttore.
- Database: il nome di un database dentro una pagina viene salvato mentre lo scrivi, anche quando chiudi la scheda o non
  hai connessione. Prima veniva salvato solo quando uscivi dal campo.
- Database: un calendario elenca le voci di un giorno in ordine di orario, sotto quelle che non hanno un orario o che
  continuano dal giorno prima. Le 18:00 potevano stare sopra le 9:00, e una serata che va oltre la mezzanotte sopra la
  mattina. Sul telefono, le frecce restano accanto a **Oggi**, e un orario non viene più spezzato in due.
- Database: una galleria con un limite di righe in una vista collegata dice di nuovo quante righe tralascia, e propone
  di mostrarne altre. Quando una colonna o una vista non può essere eliminata, l'app dice perché; prima ricompariva
  senza una parola. Quando un modello di riga si ripete, l'avviso alle persone che vi sono menzionate nomina la nuova
  riga e non il modello.
- Pagine: quando qualcuno rinomina una pagina o ne cambia l'icona, tutti quelli che l'hanno aperta lo vedono subito. Un
  nome dato senza connessione compare ovunque la pagina sia nominata, non solo nella barra laterale.
- Pagine: una pagina rilasciata tra altre nel tuo spazio personale finisce dove la lasci. Prima poteva finire un posto
  più su, o non spostarsi affatto.
- Pagine: **Visitate di recente** non elenca più righe che hanno solo una scheda, senza che tu le abbia guardate, né
  mette una pagina al primo posto perché qualcun altro l'ha rinominata o bloccata mentre l'avevi aperta.
- Pagine: un commento iniziato dal menu di un blocco ha il cursore nel suo campo. **Prossimi eventi** in una pagina
  compatta si può richiudere con **Comprimi** (docs/EDITOR.md).
- Telefoni e tablet: la barra in alto in una pagina entra tutta nello schermo. Mostra la via per tornare alla pagina
  superiore, il nome della pagina, un segno per lo stato della connessione e il menu **⋯**. Ciò che non ci sta è in quel
  menu, che dice anche se la pagina è bloccata, che cosa puoi farci e quando è stata modificata l'ultima volta. Sul
  telefono non si riusciva a toccare il pulsante per tornare indietro, e i pulsanti erano tagliati o si coprivano a
  vicenda (docs/EDITOR.md).
- Telefoni e tablet: la riga che stai scrivendo, o che tocchi, resta sopra la barra di formattazione. Le voci con cui
  scegliere persone, righe collegate e date, e **Per pagina** e **Per data** in **Attività**, sono abbastanza grandi per
  un dito. Il pulsante delle impostazioni di un blocco Valore non copre più il messaggio che chiede il suo database.
  **Il mio account** evidenzia la sezione giusta dopo che hai toccato un interruttore. Quando condividi una pagina, si
  legge chi stai per invitare.
- Pulsanti: un nome lungo su un pulsante mostrato come riquadro termina con tre puntini interi. Prima erano tagliati, o
  coprivano un trattino.
- Con la tastiera: quando chiudi un menu o un pannello, riprendi dal pulsante che l'ha aperto. Finora il Tab successivo
  ripartiva dall'inizio dell'app.
- Scrivere in giapponese o in cinese: l'Invio che conclude una parola non sceglie più una voce, non invia più un
  commento o, in Safari, una domanda all'assistente, e non salva più un nome a metà. L'Esc che annulla una parola non
  chiude più il menu, la riga o l'assistente in cui si trova il campo.
- Senza connessione: quando esci dall'account, l'app invia prima ciò che ancora attende, sia le modifiche sia ciò che
  hai scritto nelle pagine, anche in quelle che hai lasciato nel frattempo. Quando qualcosa non può essere inviato,
  chiede conferma prima che vada perso, e nomina le pagine. Finora veniva eliminato senza una parola. Se la connessione
  manca del tutto, il tuo accesso resta attivo e tutto continua ad attendere (docs/DEPLOYMENT.md).
- Senza connessione: dietro un tunnel Cloudflare, un server spento conta come offline, e le tue modifiche lo attendono;
  prima l'app mostrava «Errore 530». Una modifica fatta proprio mentre scadeva l'accesso a un proxy davanti al server
  viene conservata e inviata più tardi. E ciò che scrivi subito dopo aver effettuato di nuovo l'accesso nella stessa
  scheda viene salvato (docs/DEPLOYMENT.md).
- Moduli pubblici: quando un'opzione è stata rinominata o eliminata mentre un visitatore aveva il modulo aperto, il
  modulo propone ora le opzioni che ci sono e conserva il resto di ciò che è stato scritto. Finora la risposta veniva
  rifiutata finché la pagina non veniva ricaricata.
- Importazione ed esportazione: uno spazio con più di 32.766 pagine si può esportare; prima non riusciva. Il codice in
  un elenco di un file Markdown, anche con righe vuote al suo interno, viene letto come codice.
- App desktop su macOS: lo spazio in **Su questo computer** si apre, mentre prima la finestra poteva mostrare «Not
  found» (docs/DESKTOP.md).
- App desktop su Linux: quando attivi il microfono, l'app dice che lì non può averlo, e che un browser invece sì. Prima
  indicava un'impostazione che non esiste (docs/DESKTOP.md).
- App Android: il widget con un elenco non mostra più una riga due volte quando la sua casella sparisce subito dopo un
  tocco.
- Con un browser o un WebView troppo vecchio per mostrare tutti i colori, una riga sopra la pagina lo dice, e dice che
  cosa aggiornare. Prima alcuni pulsanti, come quello per accedere, non si vedevano, e nulla diceva perché
  (docs/DESKTOP.md).
- Plugin: il riquadro al posto di un blocco il cui plugin non è installato non chiede più di ricaricare la pagina.
- Amministrazione: il registro attività dice a parole quando un link pubblico o un modulo è stato preso in carico, o
  quando un modulo ha ricevuto una nuova versione.

### Security

- Una routine o un modello ricorrente salvato con un token API raggiunge solo gli spazi del token quando viene eseguito,
  chiunque lo avvii. Finora veniva eseguito con tutti i permessi del suo proprietario, e con una colonna formula
  modificata in seguito poteva portare un valore di un altro spazio alla portata del token. Le impostazioni della
  routine indicano gli spazi; salvarla nell'app toglie il limite. Ciò che crea da un modello arriva senza i passaggi dei
  pulsanti che portano fuori da questi spazi, e le colonne di pulsanti senza i passaggi che avvisano persone. Le routine
  salvate prima dell'aggiornamento, e i pulsanti, non hanno questo limite: controlla quelli che i tuoi token hanno
  scritto (docs/API.md).
- Il testo di un passaggio IA non può più sostituire l'indirizzo di un link che in una routine hai scritto intorno a
  quel testo. Il testo viene riletto come lo leggerà la pagina, e porta solo ai tuoi indirizzi e a quelli che
  l'esecuzione ha trovato (docs/AI_ASSISTANT.md).
- Per l'assistente, le parole di altri restano loro quando un pulsante in una pagina condivisa le scrive nelle tue
  pagine, o quando l'assistente ve le copia dopo **Applica** o **Inserisci nella pagina**. Prima contavano come tue, e
  potevano allora portare a una modifica fatta subito (docs/AI_ASSISTANT.md).
- Con **Domande su tutto ciò che si può leggere** disattivato, al servizio di IA vengono indicati i nomi, le colonne e
  le opzioni dei soli database della pagina aperta, a meno che la tua domanda non ne nomini un altro
  (docs/AI_ASSISTANT.md).
- Una domanda su dei file, come «Che cosa è cambiato in README.md/CHANGELOG.md?», non porta più l'assistente a cercare
  sul web senza la scheda che te lo chiede. Prima veniva presa per un indirizzo web (docs/AI_ASSISTANT.md).
- Un modulo pubblico il cui link è stato rimosso non viene riaperto quando qualcuno che ne ha ancora aperte le
  impostazioni cambia la password o la data di fine (docs/BUTTONS.md).
- La ricerca non trova più righe in base al nome di qualcuno il cui account è stato eliminato. L'aggiornamento toglie
  questi nomi anche dai testi per la ricerca già presenti.

### Note di Nootion per la 6.4.0 (2026-12-27), così come sono state scritte

#### Added

- Database: l'azione **Modifica** della barra di selezione cambia anche le colonne di relazione e di persona su tutte le
  righe selezionate: aggiungere righe collegate o persone a quelle di ogni riga, toglierne, sostituirle o svuotarle;
  una relazione bidirezionale si aggiorna dall'altro lato (#150).
- Il mio account › Aspetto › **Creare le pagine a larghezza intera**: le pagine, i database, le righe, le note della
  posta in arrivo e le note del giorno che crei partono a larghezza intera, invece di attivare Larghezza intera pagina
  dopo pagina (#146). Ogni pagina può sempre cambiarlo dal suo menu.
- Assistenti collegati via MCP: lo strumento `whoami` dice per conto di quale utente agisce la connessione (id, nome,
  ruolo) e cosa può raggiungere, per inserirsi in una colonna Persona o filtrare una ricerca per autore (#147).
  `update_page` cambia anche la larghezza intera, il carattere e la descrizione di un database, e gli strumenti di
  scrittura accettano il JSON dell'editor (`content`) per ciò che il Markdown non sa esprimere; `read_page` lo
  restituisce con `format: "json"`.
- API: l'elenco delle pagine di uno spazio riporta `fullWidth`, `locked`, `font` e `description` di ogni pagina, e una
  nuova riga accetta `content` (il JSON dell'editor) oltre a `markdown`.

#### Fixed

- App desktop su macOS: lo spazio su questo computer si apre all'avvio invece di mostrare
  `{"error":"not_found","message":"Not found"}` (#151).
- Il Markdown inviato tramite l'API e gli strumenti MCP conserva i blocchi in evidenza (`> [!note]`, o una citazione che
  inizia con un emoji), i blocchi espandibili `<details>`, l'`==evidenziato==` e il `<u>sottolineato</u>`, come già
  faceva l'importazione dei file: una pagina esportata in Markdown e rimandata conserva il suo aspetto (#145).
- MCP: `read_page` mostra i valori di qualsiasi riga; in un database di oltre 1000 righe, quelle dopo le prime mille
  sembravano pagine qualsiasi (#148).

## [6.3.6] - 2026-12-29

Whispmind 6.3.6 dà all'assistente un'unica chat. Non scegli più tra **Rapida**, **Risposta diretta** e **Lavorare a
passaggi**: fai la domanda, e l'assistente decide di che cosa ha bisogno. Risponde subito, cerca nelle tue pagine e nei
tuoi database, cerca nella guida, cerca qualcosa sul web o fa la modifica che hai chiesto, e intanto mostra che cosa sta
facendo. Il web richiede il tuo sì: una scheda lo chiede prima della prima ricerca, e **Sempre** mette fine alle
domande. La chat vocale dice che sta cercando qualcosa, chiede quel sì ad alta voce e ascolta nella lingua che parli. A
una routine che cerca sul web si possono indicare pagine che legge a ogni esecuzione.

Da sapere prima dell'aggiornamento: fai un backup della cartella dei dati. Non ci sono migrazioni: le tue pagine, i
database, le conversazioni e le impostazioni restano come sono, e nessuno deve accedere di nuovo. Alcune cose poi si
comportano diversamente. Spariscono i tre modi di rispondere, insieme al selettore sopra il campo, alla profondità, alla
scheda prima di un'esecuzione e ai pulsanti che proponevano di lavorare a passaggi. Un solo modo li sostituisce: cerca
da sé ciò che serve a una risposta, più cose insieme e più di una volta, così che ciò che si elaborava a passaggi ora si
cerca all'interno della risposta. Le conversazioni precedenti restano leggibili, e una risposta elaborata a passaggi
conserva la sua scheda. Per gli amministratori: la chat segue ora gli interruttori di **Amministrazione › IA**, che
parlavano solo di esecuzioni. Dove **Consenti le esecuzioni di IA** e l'interruttore del web sono attivi ed è
configurato un servizio di ricerca, la chat cerca da sé sul web e legge pagine, per i membri e mai per gli ospiti; dove
entrambi erano attivi per il lavoro a passaggi, questo vale dall'aggiornamento. A ogni persona viene chiesto prima, in
una scheda con **Sì**, **Sempre** e **No**: Sì vale per la conversazione, Sempre per tutte, finché non lo revoca nelle
impostazioni della chat. Dove uno degli interruttori è disattivato, la chat non usa il web, e lo dice quando le viene
chiesto. Una ricerca della chat sul web conta come una richiesta del giorno, come ogni ulteriore volta in cui il modello
viene interrogato per la stessa risposta: una risposta che cerca qualcosa contava una volta, e ora conta due o tre
volte, o di più per una domanda difficile, così che un valore basso di **Richieste per persona al giorno** si raggiunge
prima. Una risposta fa al massimo 4 ricerche sul web, e una persona al massimo 60 all'ora. Le domande scritte ricevono
l'impegno di **Impegno di ragionamento: chat**, o quello scelto per la conversazione, mentre il modo rapido usava Basso
se non ne era stato scelto uno: con questa impostazione su Alto o Massimo, una risposta comincia più tardi di quanto
facesse una risposta rapida, soprattutto a una domanda difficile, e costa di più. Scegli **Veloce** in una
conversazione, o abbassa l'impostazione, per avere le risposte di prima. Dopo l'aggiornamento, ricarica tutte le schede
aperte del browser: una scheda più vecchia conserva fino ad allora i suoi tre modi, e le sue risposte rapide cercano
nelle tue pagine, ma non sul web. L'app Android e l'app desktop della 6.3.5 continuano a funzionare con il nuovo server.
Per i plugin: i componenti del browser per i tre modi restano esportati così com'erano, l'argomento del gestore di una
route ha `session`, e un plugin che risponde da sé con `whispmind.ai.quick` deve seguirne i turni (vedi «Modificato»). A
una routine che cerca sul web si possono indicare fino a cinque pagine web da leggere a ogni esecuzione; nessuna legge
più di prima finché qualcuno non ne indica.

Tornare alla 6.3.5 funziona, e per farlo quel backup non serve: non è stata eseguita alcuna migrazione, e la 6.3.5 si
avvia con la cartella dei dati così com'è. Mostra le risposte scritte dalla 6.3.6 con il loro testo, senza la riga che
dice che cosa è stato cercato. Una risposta che attende ancora un sì sulla sua scheda vi appare come una risposta vuota:
rifai la domanda. Ciò che ognuno ha scelto per il web, Sempre o il sì di una conversazione, lì viene ignorato, come la
lingua scelta per la voce. Le pagine web indicate a una routine non vengono lette dalla 6.3.5, e vanno perse quando la
routine viene salvata lì.

### Added

- Assistente: la chat cerca da sé. Quando non ha ricevuto abbastanza per rispondere, il modello chiede ciò che gli
  serve, fino a quattro cose insieme, e prosegue con ciò che è stato trovato: passaggi e righe in base a delle parole,
  una pagina o una riga per intero, la tabella di un database, le righe di certi giorni, una sezione della guida. «Che
  cosa abbiamo deciso per il riscaldamento, e l'idraulico è nell'elenco delle attività?» legge la pagina e la tabella in
  una volta. Per una risposta il modello viene interrogato fino a 3 volte con **Veloce**, 5 volte con **Standard** e 8
  volte con **Approfondito** e **Massimo** (docs/AI_ASSISTANT.md).
- Assistente: la chat cerca sul web, dove gli amministratori lo consentono ed è configurato un servizio di ricerca.
  «Quando apre la piscina domenica?» cerca, legge le pagine migliori e risponde con i loro numeri; le pagine compaiono
  sotto la risposta con il loro sito, e si aprono dopo una domanda. Viene letto anche un indirizzo presente nella tua
  domanda: «Riassumi https://example.org/orari». Il modello non scrive mai un indirizzo da sé: viene letto solo ciò che
  ha trovato una ricerca di questa risposta, o ciò che hai scritto tu (docs/AI_ASSISTANT.md).
- Assistente: prima della prima ricerca, una scheda chiede **Cercare sul web?**, con le parole che verrebbero cercate e
  il servizio di ricerca a cui vanno, e con **Sì**, **Sempre** e **No**. Sì vale per la conversazione, Sempre per tutte.
  Anche un «sì» o un «no» scritto o detto risponde alla scheda, e di ciò che dici oltre al sì si tiene conto: «Sì, e poi
  aggiungilo alla mia lista della spesa». Non compare alcuna scheda quando la tua domanda nomina essa stessa il web
  («cerca sul web…», «googla…») o contiene l'indirizzo da leggere. In **Impostazioni**, nella chat, **Ricerche sul web**
  revoca un Sempre, e **Revoca** il sì di una conversazione, anche per la risposta che si sta scrivendo. Un sì vale per
  il servizio di ricerca per cui è stato dato, e a una scheda si può rispondere per 12 ore (docs/AI_ASSISTANT.md).
- Assistente: una domanda che dice di non usare il web riceve una risposta senza, qualunque cosa tu abbia consentito
  prima: «Non cercare sul web: che cosa dicono i miei appunti sulla piscina?» (docs/AI_ASSISTANT.md).
- Assistente: una risposta mostra che cosa sta facendo: una riga per ogni ricerca finché dura, come «Ricerca sul web»
  con le parole cercate, un orologio dal primo secondo, e il testo man mano che viene scritto. Quando la risposta c'è,
  le righe si ripiegano in una sola, come «Cercato sul web: example.org · 8 s», che aprendosi mostra le pagine lette e
  dice perché una non è stata letta (docs/AI_ASSISTANT.md).
- Chat vocale: ascolta nella lingua che parli, che non è per forza quella dell'interfaccia: quella scelta sul
  dispositivo, altrimenti quella del dispositivo. Dove il dispositivo e l'interfaccia differiscono, la finestra chiede
  una volta **Che lingua parli?** e ascolta appena hai scelto; mostra la lingua e te la lascia cambiare. La voce che
  legge e le frasi proprie della voce la seguono (docs/AI_ASSISTANT.md).
- Chat vocale: dice «Lo cerco sul web.» quando lo fa, e «Ancora un momento.» quando ci vuole tempo. Prima della prima
  ricerca chiede ad alta voce, con le parole quando sono poche, «Cerco “orari della piscina” sul web? Di' sì o no. Sì
  vale per questa conversazione.», e sente la tua risposta. Lo schermo resta acceso solo finché la chat vocale è attiva,
  dove il browser può tenerlo acceso: con il microfono spento, si spegne come sempre (docs/AI_ASSISTANT.md).
- Routine: a una routine che cerca sul web si possono indicare fino a cinque pagine web che legge a ogni esecuzione,
  qualunque cosa trovi la ricerca, in **Altre opzioni**: **Leggi sempre queste pagine**. Le copie e i modelli arrivano
  senza. Il campo dei siti web resta quello che era: un indirizzo scritto lì limita la ricerca al suo sito, e non per
  questo viene letto (docs/ROUTINES.md).
- Plugin: l'argomento del gestore di una route ha `session`, vero quando è stata la persona stessa a inviare la
  richiesta dall'app. `whispmind.ai.lookLimits` dà i limiti di ciò che una risposta cerca. `whispmind.ai.namesTheWeb`,
  `refusesTheWeb` e `plainConsent` leggono ciò che una persona dice del web. Nel browser, `ui.ai.consentWords(message)`
  legge un sì o un no breve, `ui.ai.plainConsent(message)` dice se non c'era altro, e `ChangeCards` accetta `asking`
  (docs/PLUGINS.md).

### Changed

- Assistente: la chat ha un solo modo di rispondere al posto di tre. Sparisce il selettore **Rapida**, **Risposta
  diretta**, **Lavorare a passaggi** sopra il campo, insieme alla profondità di un'esecuzione, alla scheda che chiedeva
  prima di un'esecuzione e ai pulsanti che proponevano di lavorare a passaggi. Le schede **Questa pagina** e **Tutto**
  restano: dicono a che cosa appartiene una conversazione e che cosa riceve l'assistente all'inizio. Le conversazioni
  precedenti restano leggibili, e una risposta elaborata a passaggi conserva la sua scheda, i suoi passaggi e le sue
  modifiche suggerite (docs/AI_ASSISTANT.md).
- Assistente: una domanda scritta riceve l'impegno di ragionamento della chat, l'impostazione **Impegno di ragionamento:
  chat** del plugin o quello scelto nella conversazione, mentre una risposta rapida usava Basso se non ne era stato
  scelto uno. Una domanda detta conserva Veloce se non ne è stato scelto uno. Un impegno maggiore lascia inoltre che
  l'assistente cerchi più volte e più a lungo: tutte le ricerche di una risposta hanno 20 secondi, e 45 con
  **Approfondito** e **Massimo** (docs/AI_ASSISTANT.md).
- Assistente: ogni volta che il modello viene interrogato conta come una richiesta del giorno, anche la seconda e la
  terza volta per la stessa risposta, e così ogni ricerca della chat sul web. Una richiesta che il servizio non ha
  accettato viene restituita. Il modello può far cercare al massimo 4 cose insieme, una risposta fa al massimo 4
  ricerche sul web e legge al massimo 8 pagine web, e una persona provoca al massimo 60 ricerche sul web all'ora
  (docs/AI_ASSISTANT.md).
- Assistente: le modifiche di una risposta vengono fatte appena il modello le scrive, prima di ciò che chiede di cercare
  nello stesso momento. «Aggiungi il latte alla lista della spesa e dimmi che cosa c'è oggi» aggiunge prima il latte,
  subito dove fai applicare subito le modifiche, e poi risponde. Una modifica che si basa su qualcosa letto sul web
  attende sempre **Applica**, come quella che chiedi dopo una risposta simile, ad esempio con «annotalo»: l'assistente
  riceve di nuovo quella risposta, e sa così a che cosa ti riferisci (docs/AI_ASSISTANT.md).
- Assistente: una risposta è lunga quanto serve alla domanda: un dato in breve, di più quando chiedi di più, un
  riassunto, un piano o una bozza. Dopo un dato indica il numero della sua fonte, come [1], anche per la pagina aperta.
- Assistente: una risposta che viene interrotta, o la cui connessione cade, conserva ciò che ha modificato prima. La
  chat mostra le modifiche con **Annulla** e dice «Interrotto. Ciò che è stato modificato prima resta, e si può
  annullare.» (docs/AI_ASSISTANT.md).
- Assistente: **Riprova** non fa mai una modifica due volte. Quando una risposta ha messo il latte nella lista della
  spesa e poi il servizio di IA non ha più risposto, il nuovo tentativo prosegue con quella risposta: il latte è nella
  lista una volta sola, e il resto della risposta viene elaborato da capo (docs/AI_ASSISTANT.md).
- Amministrazione: **Amministrazione › IA** dice che cosa aprono i suoi interruttori per la chat. **Consenti alle
  esecuzioni di cercare e leggere sul web** si chiama ora **Consenti alla chat e alle routine di cercare e leggere sul
  web**, **Consenti agli ospiti di avviare esecuzioni** si chiama **Consenti alla chat di fare modifiche anche per gli
  ospiti**, e la guida sotto **Consenti le esecuzioni di IA** ed **Esecuzioni per persona al giorno** dice che cosa
  significano per la chat, che non avvia più alcuna esecuzione (docs/AI_ASSISTANT.md).
- Chat vocale: il pulsante grande interrompe qualsiasi risposta, anche quella che sta cercando qualcosa. «Fatto.» viene
  detto appena qualcosa è modificato, e non alla fine della risposta. È allora che la voce dice come tornare indietro:
  «Di' “annulla” per tornare indietro.» Chiedere a voce il lavoro a passaggi sparisce con i passaggi
  (docs/AI_ASSISTANT.md).
- Web: il server legge quattro pagine web alla volta, dove ne leggeva due. La chat ne prende al massimo tre, perché una
  routine abbia sempre il suo turno (docs/AI_ASSISTANT.md).
- Plugin: `whispmind.ai.quick` lavora a turni. Il suo `look()` sparisce: dopo ogni risposta del modello, `next()` fa ciò
  che essa chiede e dice se il modello va chiamato di nuovo. La domanda accetta `v`, `turns`, `lookMs`, `web`,
  `answerOf` e `said`, e `help` dice con `on` se si può cercare nella guida. I componenti del browser per i tre modi
  (`RunMode`, `StepsButton`, `RunOffer`, `looksComplex`, `needsConsent`, `consentMemory`) restano esportati e invariati,
  anche se la chat dell'assistente non li usa più (docs/PLUGINS.md).

### Fixed

- Assistente: quando le si chiedeva di cercare qualcosa sul web, una risposta rapida poteva solo dire che sarebbero
  serviti dei passaggi. Ora la chat lo cerca. Dove non può, dice perché in una frase: non è configurato alcun servizio
  di ricerca, gli amministratori non l'hanno consentito, o gli ospiti non possono.
- Assistente: un numero tra parentesi quadre che nessuna fonte ha, come [2] sotto una risposta con una sola fonte, viene
  tolto prima che la risposta sia conservata. Lo stesso vale per i link a indirizzi che la risposta non ha letto, per le
  immagini e per i nomi brevi che il modello usa per righe e pagine. Il codice resta com'è scritto, come gli indirizzi
  della tua domanda e i numeri che non sono rimandi, ad esempio `row[0]`. Vale anche per una risposta interrotta, e per
  ciò che scrive **Inserisci nella pagina** (docs/AI_ASSISTANT.md).
- Chat vocale: una modifica viene nominata nella lingua che parli. Con l'interfaccia in inglese e la voce in tedesco, la
  voce diceva «Added to Shopping: Milk.» e poi «Erledigt.»; ora dice entrambe le cose in tedesco.
- Chat vocale: una risposta che fallisce non tronca più la frase che viene detta. Viene detta fino in fondo, poi il
  microfono riposa.
- Chat vocale: una domanda detta non svuota più il campo di testo. Ciò che vi si trova resta, come una domanda rifiutata
  in precedenza.
- Assistente: in spagnolo, i testi propri della chat ti danno del «tú» ovunque, come il resto dell'app. Tredici di essi
  dicevano «usted».
- Sicurezza: un indirizzo della rete locale viene rifiutato anche nella sua forma IPv6 tradotta, come
  `http://[::ffff:0:10.0.0.8]/`, ovunque il server apra un indirizzo che qualcuno ha scritto.

## [6.3.5] - 2026-12-28

Whispmind 6.3.5 migliora le routine con IA e l'assistente. Una routine che cerca voci tralascia ciò che hai spostato nel
cestino, ciò che attende ancora il tuo OK e ciò che è già passato, e distingue lo stesso nome in due città o in due
anni. Una data o un orario fisso viene ritentato dopo una breve interruzione, e una routine la cui colonna è stata
eliminata viene messa in pausa e dice perché. Le risposte rapide dell'assistente leggono la tabella di un database di
cui chiedi, possono chiedere le righe di altri giorni e dicono quando una modifica è stata omessa. Il lavoro a passaggi
riceve di più di ciò che gli serve, e i passaggi di un'esecuzione dicono quando una pagina web è stata letta in parte e
perché un'altra non è stata letta.

Da sapere prima dell'aggiornamento: fai un backup della cartella dei dati. Non ci sono migrazioni: le tue pagine, i
database e le impostazioni restano come sono, e nessuno deve accedere di nuovo. Alcune cose poi si comportano
diversamente. Una routine non aggiunge più una voce che hai spostato nel cestino, né propone di nuovo ciò che attende
ancora il tuo OK. Se hai eliminato una voce prima del suo giorno, la routine tralascia la stessa cosa anche in altri
giorni, fino a tre mesi dopo il suo ultimo giorno; eliminala definitivamente, e la routine la dimentica. Quando una
routine dice dopo quale data una voce è passata, non aggiunge più ciò che secondo quella data è già passato. Quando
l'indirizzo web di una riga non può essere aperto, come in una prova o quando l'ha scritto un modulo, una routine che
doveva aggiungere righe da quell'indirizzo non ne aggiunge nessuna, a meno che non abbia letto un'altra pagina web, e la
sua esecuzione viene saltata. Un risultato che deve essere controllato attende il tuo OK quando non è stato possibile
fare le correzioni che gli servivano. Una routine viene messa in pausa, e il suo proprietario avvisato, quando una
colonna che la avvia è stata eliminata o ha preso un tipo che non può avviarla. Una data o un orario fisso viene
ritentato dopo 5 minuti, poi dopo altri 15 e dopo altri 45, quando la richiesta delle previsioni fallisce o nessun
servizio di IA è configurato al momento dell'avvio. L'esecuzione di IA di una routine ritenta un passaggio quattro volte
quando il servizio di IA è troppo occupato o non risponde: può quindi attendere circa 19 minuti prima di essere saltata,
mentre prima attendeva mezzo minuto. Le risposte rapide inviano a un servizio su internet configurato con il suo
indirizzo, come DeepSeek, OpenRouter o Groq, tanto testo quanto agli altri servizi: fino a circa quattro volte più di
prima, il che può costare un po' di più per domanda. Un modello tuo ne riceve altrettanto, a meno che non sia
configurato come Ollama o che il suo indirizzo non sia del server stesso o della tua rete locale (vedi «Modificato»).
Una domanda che contiene il nome di un database in parole intere invia anche la tabella di quel database. Anche il
lavoro a passaggi invia più testo: con **Approfondito**, ciò che è stato letto va insieme agli appunti, e una domanda di
seguito porta con sé più della risposta precedente. Una domanda su tutto attende al massimo 15 secondi la ricerca per
significato, 45 con Ollama o con un indirizzo tuo, e poi riceve risposta in base alle parole. **Aggiungi colonne utili**
aggiunge ora anche una colonna **Che cos'è**. Dopo l'aggiornamento, ricarica tutte le schede aperte: una scheda più
vecchia non mostra nessuna delle nuove note nella chat e nei passaggi di un'esecuzione, e chiama «In pausa dopo errori»
una routine messa in pausa per una colonna. L'app Android e l'app desktop della 6.3.4 continuano a funzionare con il
nuovo server.

Si può tornare alla 6.3.4, e per farlo non ti serve quel backup: la 6.3.4 si avvia con la cartella dei dati così com'è.
Le routine allora ritrovano le voci nel cestino, propongono di nuovo ciò che attende il tuo OK, e saltano subito una
data o un orario fisso quando mancano le previsioni o il servizio di IA. Una routine messa in pausa per una colonna
resta disattivata lì: l'elenco la mostra come disattivata, senza il motivo, e il registro attività riporta la sua pausa
come «Routine in pausa dopo errori ripetuti». Un'esecuzione saltata per l'indirizzo web della sua riga compare come
«Niente da eseguire.» nella cronologia. Un risultato che attende il tuo OK può essere applicato anche lì: la sua nota
nomina allora ciò che è stato tralasciato per il cestino, per la sua data o per un risultato precedente come già
presente nel database. La colonna **Che cos'è** resta, come una colonna di testo qualsiasi.

### Added

- Routine che cercano voci: **Aggiungi colonne utili** aggiunge anche una colonna di testo **Che cos'è**, per poche
  parole semplici su ogni voce, che la valutazione legge. Non viene aggiunta quando il database ha già una colonna di
  testo che non è né il motivo né il luogo (docs/ROUTINES.md).
- Routine: una routine viene messa in pausa quando una colonna che la avvia è stata eliminata o ha preso un tipo che non
  può avviarla: la data che attende, la colonna che deve assumere un valore, o una delle colonne di cui segue le
  modifiche. Il suo proprietario viene avvisato una volta, e l'elenco, l'editor e il registro attività dicono perché.
  Scegli una colonna in **Quando** e riattivala (docs/ROUTINES.md).
- Routine: ricevi un avviso quando una delle tue esecuzioni viene trovata incompiuta al riavvio del server, come dopo un
  arresto anomalo o quando un passaggio è durato più di quanto attende un arresto, per controllare che cosa ha fatto.
  Vieni avvisato una volta anche quando tre esecuzioni di seguito sono state saltate perché 20 risultati attendono il
  tuo OK, o perché non è stato possibile leggere nessuna pagina web (docs/ROUTINES.md).
- Assistente: una domanda rapida che contiene il nome completo di un database in parole intere, come «Che cosa c'è nella
  lista della spesa?» o «Quante attività sono aperte?», riceve risposta dalla tabella di quel database, con conteggi su
  tutte le sue righe. Così vengono letti al massimo due database (docs/AI_ASSISTANT.md).
- Assistente: una risposta rapida può chiedere le righe di giorni diversi da quelli vicini a oggi, 92 giorni al massimo:
  «Che cosa ho a maggio?» riceve risposta dalle righe di maggio (docs/AI_ASSISTANT.md).
- Assistente: la scheda di una modifica indica la data della sua riga, per distinguere due righe con lo stesso nome
  (docs/AI_ASSISTANT.md).
- Web: i passaggi di un'esecuzione dicono **letta in parte** accanto a una pagina web più lunga degli 8.000 caratteri
  che se ne leggono, e al modello viene detto che ne ha solo l'inizio (docs/AI_ASSISTANT.md).
- Web: accanto a una pagina che non è stata letta, i passaggi dicono perché: il sito ha rifiutato, la pagina non è stata
  trovata, ha impiegato troppo tempo, non è una pagina web, è fuori dai siti web consentiti, o non ha testo. Una ricerca
  che ha funzionato senza trovare pagine dice **Nessun risultato.**, e una routine che doveva aggiungere righe dal web
  dice allora che la ricerca non ha trovato nulla, e non che non ha funzionato (docs/AI_ASSISTANT.md).

### Changed

- Routine che cercano voci: una voce che hai spostato nel cestino non viene più aggiunta di nuovo, e la nota
  dell'esecuzione dice che è nel cestino. Se l'hai eliminata prima del suo giorno, la stessa cosa viene tralasciata
  anche in altri giorni, fino a tre mesi dopo il suo ultimo giorno. Eliminala definitivamente, e la routine la
  dimentica. Poiché ciò che è nel cestino o attende il tuo OK prenderebbe il posto di qualcosa di nuovo, all'IA vengono
  chieste altrettante voci in più, 10 al massimo (docs/ROUTINES.md).
- Routine che cercano voci: con una colonna di città in **Cerca ogni tipo di**, lo stesso nome in due città nello stesso
  giorno è una voce per ciascuna città. Vale quando la colonna ha un nome di luogo, come «Città», e nessuna colonna di
  tipo Testo o Selezione indica il luogo. Una città così serve solo a distinguere le voci: due nomi trovati per la
  stessa città vengono confrontati come se non ci fosse un luogo (docs/ROUTINES.md).
- Routine che cercano voci: all'IA che scrive le righe vengono indicate fino a 200 opzioni di una colonna, invece delle
  prime 40, finché i loro nomi lasciano spazio.
- Routine e assistente: un valore che l'IA indica per una cella viene letto come lo scrivono le persone: un giorno come
  15.01.2027 o 15 gennaio 2027, due giorni come un periodo, un numero come 2,5, 1 200 o 1.200,50, e ja, nein, oui, non,
  sí e sì. Un giorno senza il suo anno continua a non essere accettato. Nemmeno un solo gruppo di tre cifre dopo una
  virgola, come 3,141 o 1,000: può essere un migliaio o tre decimali.
- Routine: una data o un orario fisso non viene più saltato subito quando la richiesta delle previsioni fallisce, o
  quando nessun servizio di IA è configurato al momento dell'avvio, come quando l'assistente è disattivato o si riavvia.
  Viene ritentato dopo 5 minuti, poi dopo altri 15 e dopo altri 45, finché non è troppo tardi. Nel frattempo la
  cronologia dice che l'esecuzione attende il suo turno, il che può richiedere circa un'ora. Se prima di uno di questi
  tentativi arriva un orario successivo della stessa pianificazione, viene eseguito solo quello successivo. Se la
  routine viene disattivata, presa in carico da un'altra persona o modificata in quando viene eseguita o in ciò che fa
  mentre l'esecuzione attende, quell'esecuzione viene saltata. Una modifica in un database e un'esecuzione a mano
  vengono saltate subito, come prima (docs/ROUTINES.md).
- Routine: l'esecuzione di IA di una routine ritenta un passaggio quattro volte quando il servizio di IA è troppo
  occupato o non risponde: dopo 5 e 30 secondi, 3 minuti e 15 minuti, o dopo il tempo che il servizio chiede, fino a 15
  minuti. Prima provava due volte, in mezzo minuto. Una data o un orario fisso non riceve poi altri tentativi. L'avviso
  dopo tre esecuzioni saltate dice che il servizio non ha risposto o era troppo occupato (docs/AI_ASSISTANT.md).
- Routine: quando l'indirizzo web di una riga non può essere aperto, come in una prova o quando l'ha scritto un modulo,
  la nota dell'esecuzione dice che non è stato letto. Una routine che doveva aggiungere righe da quell'indirizzo, e non
  ha letto nessun'altra pagina web, allora non ne aggiunge nessuna: la sua esecuzione viene saltata, e la cronologia
  dice perché. Prima un'esecuzione così proseguiva e poteva aggiungere righe dai soli valori della riga
  (docs/BUTTONS.md).
- Assistente: una riga che una risposta rapida sposta a un altro giorno mantiene il suo orario, e una con una fine la
  sua durata, anche quando indichi un nuovo orario, a meno che tu non dica altrimenti (docs/AI_ASSISTANT.md).
- Assistente: le righe che una risposta rapida legge riportano il giorno della settimana, e ieri viene nominato, così
  che le domande su un fine settimana o su «venerdì scorso» non richiedono conti. Quando cerca qualcosa, legge i
  database i cui nomi corrispondono meglio alle sue parole, non i due modificati per ultimi.
- Assistente: «Dimmi…», «Mostrami…» e, in inglese, tedesco e francese, una domanda senza punto interrogativo, come «Do I
  have anything on Friday», vengono prese per domande. Le richieste cortesi come «Können Sie…», «Tu peux…», «Me puedes…»
  e «Mi puoi…» vengono prese per richieste, come già accadeva con «Puoi…».
- Lavoro a passaggi: quando un'esecuzione può suggerire modifiche, al modello viene chiesto di indicare nella sua
  risposta ogni cosa da aggiungere o modificare, con i suoi valori, perché i suggerimenti vengono scritti solo da quella
  risposta. Quando la risposta non entra tutta in una richiesta, come con un modello piccolo e una risposta lunga,
  vengono scritti dal suo inizio, e una riga sotto la risposta lo dice. Un suggerimento può anche modificare le righe
  che l'esecuzione ha letto in un database, 60 al massimo e ripartite tra i database letti, con le loro date e caselle
  di controllo sotto gli occhi; prima aggiungeva nuove righe accanto o non suggeriva nulla. Una riga che un suggerimento
  sposta a un altro giorno mantiene il suo orario, e una con una fine la sua durata (docs/AI_ASSISTANT.md).
- Lavoro a passaggi: con **Approfondito**, la risposta viene scritta da ciò che è stato letto oltre che dagli appunti,
  ogni volta che entrambi entrano in una sola richiesta al modello (docs/AI_ASSISTANT.md).
- Lavoro a passaggi: una domanda di seguito riceve la risposta precedente per esteso, fino a 6.000 caratteri, e un
  messaggio tagliato lo dice. Anche i passaggi che controllano e correggono la risposta ricevono la conversazione,
  finché c'è spazio, così che «Riassumilo» non viene più giudicato come se non poggiasse su nulla
  (docs/AI_ASSISTANT.md).
- Web: una ricerca tiene una pagina una volta sola, comunque sia scritto il suo indirizzo, con o senza `www.`, barra
  finale o `utm_source`, e chiede dieci risultati perché ne restino cinque. Gli indirizzi che finiscono in `.pdf`,
  `.jpg`, `.png`, `.zip`, `.ics` o `.docx` non vengono più richiesti, perché si leggono solo pagine web e testo semplice
  (docs/AI_ASSISTANT.md).
- Web: per una routine, al modello viene chiesto di formulare le ricerche come parole chiave e non come una frase, di
  mantenere un luogo che le istruzioni nominano, e di scrivere «questa settimana» come il mese e l'anno in cui cade
  (docs/AI_ASSISTANT.md).
- Web: un sito web scritto con `www.` nell'elenco proprio di una routine vale anche per lo stesso sito senza `www.`
  (docs/BUTTONS.md).
- Web: quando una pagina non può essere letta, le poche righe che il servizio di ricerca ne ha dato vanno al modello
  come un estratto di un risultato di ricerca, non come una pagina web. Una routine non scrive più righe da un estratto
  del genere, né le collega a quella pagina (docs/AI_ASSISTANT.md).
- Servizio di IA: le risposte rapide inviano la pagina e la conversazione intere a un servizio su internet configurato
  con il suo indirizzo, come DeepSeek, OpenRouter o Groq. Solo Ollama e gli indirizzi del server stesso o della tua rete
  locale ricevono il messaggio più corto, perché un modello lì impiega molto a leggerne uno lungo: `localhost`, un
  indirizzo privato come `192.168.1.20`, e un nome senza punto o che finisce in `.local`, `.lan`, `.internal`,
  `.home.arpa` o `.fritz.box`. Ogni altro indirizzo riceve il messaggio intero, anche quando il modello che vi si trova
  è tuo (docs/AI_ASSISTANT.md).
- Servizio di IA: la chat e il menu della selezione chiedono da soli ancora una volta a un servizio occupato per un
  momento: dopo l'attesa che indica, se è di 3 secondi al massimo, o dopo un secondo e mezzo. La richiesta conta una
  volta, e un'attesa più lunga viene detta subito (docs/AI_ASSISTANT.md).
- Servizio di IA: una domanda su tutto attende al massimo 15 secondi la ricerca per significato, 45 con Ollama o con un
  indirizzo tuo, e poi riceve risposta in base alle parole, come le domande del minuto successivo. Un'indicizzazione che
  fallisce attende più a lungo ogni volta, fino a 15 minuti; prima riprovava ogni 15 secondi (docs/AI_ASSISTANT.md).

### Fixed

- Routine che cercano voci: una routine che chiede prima non propone più le stesse righe in ogni nuovo risultato mentre
  uno precedente attende il tuo OK: solo ciò che è nuovo attende accanto, e lo stesso vale per una nuova valutazione. La
  nota dell'esecuzione dice quante proposte sono state tralasciate perché attendono, e non ne nomina nessuna. Quando un
  risultato in attesa viene applicato e una delle sue righe è stata aggiunta nel frattempo in un altro giorno, la nota
  indica quel giorno (docs/ROUTINES.md).
- Routine che cercano voci: una routine che dice dopo quale data una voce è passata, in **Passata dopo la data in**, non
  aggiunge più voci la cui data in quella colonna è già passata. La nota dell'esecuzione le nomina (docs/ROUTINES.md).
- Routine che cercano voci: una pagina che elenca uno stesso nome in più luoghi, come i mercatini di Natale di una
  regione, dà una voce per ogni luogo, non solo per il primo. Un mercato che dura settimane non esclude più tutti gli
  altri il cui nome ha una parola in più. Restano dei limiti. Quando una colonna di tipo Testo o Selezione indica il
  luogo, un nome di tre parole o più in due luoghi nello stesso giorno conta ancora come uno solo. E di un nome in due
  luoghi, il secondo viene tralasciato quando lo trova un'esecuzione successiva (docs/ROUTINES.md).
- Routine che cercano voci: le voci senza data che differiscono solo per l'anno nel titolo, come «Guida fiscale 2026» e
  «Guida fiscale 2027», vengono aggiunte come due. La stessa cosa trovata come «Bike tour» e come «Bike tours» viene
  aggiunta una volta sola.
- Routine che cercano voci: una routine le cui voci sono tutte nel passato, come una raccolta di articoli, poteva
  ritrovare gli stessi articoli a ogni esecuzione e non arrivare così a nulla di nuovo: all'IA non ne veniva indicata
  nessuna. Ora le vengono indicate anche le voci passate che vengono dalle pagine che rilegge, e le viene chiesto di
  cercarne altre (docs/ROUTINES.md).
- Routine che cercano voci: con più tipi, le righe di un tipo cercato da solo non vanno più perse quando l'IA lo numera
  a modo suo o lascia vuoto il suo numero. Una voce trovata per due tipi viene aggiunta al secondo quando il primo ha
  già le sue righe.
- Routine che cercano voci: quando una risposta con righe viene troncata, le righe intere vengono mantenute, e il
  risultato dice che è stato troncato. Prima l'esecuzione chiedeva di nuovo o falliva (docs/AI_ASSISTANT.md).
- Routine: all'IA di una routine viene indicato il giorno della routine come data di oggi, con il suo giorno della
  settimana; prima era quello del server. «Domani» e «sabato» contano ora dallo stesso giorno di `{{today}}`
  (docs/BUTTONS.md).
- Routine: un risultato che deve essere controllato attende il tuo OK quando il controllo ha chiesto correzioni che non
  è stato possibile fare. Prima il testo non corretto veniva scritto e inviato (docs/ROUTINES.md).
- Routine: finché un database è nel cestino, le sue routine non vengono eseguite, e nulla conta come errore; prima
  fallivano e venivano messe in pausa. Nemmeno un'esecuzione la cui riga è stata spostata nel cestino prima del suo
  turno fa qualcosa (docs/ROUTINES.md).
- Routine: una data o un orario fisso che ha trovato troppe esecuzioni in attesa del loro turno con l'IA non va più
  perso: viene eseguito al controllo successivo. Un orario fisso non viene più eseguito una seconda volta dopo altre
  venti esecuzioni della routine nello stesso giorno, e dopo un arresto di più di un giorno, quelli che erano ancora in
  attesa non vengono più eseguiti in ritardo (docs/ROUTINES.md).
- Routine: una routine a orari fissi in un fuso orario che il server non conosce non ferma più il controllo di tutte le
  routine che vengono dopo, né rompe l'elenco del suo proprietario. Non può essere attivata finché il suo fuso orario
  non è noto.
- Assistente: con un database aperto dietro la chat, una risposta rapida ne legge le righe e le conta. Prima prendeva la
  pagina aperta per vuota.
- Assistente: una risposta rapida non prende più una parte per il tutto. Quando ci sono più righe vicine di quante ne ha
  ricevute, le viene detto quante, di quale database e di quali giorni (docs/AI_ASSISTANT.md).
- Assistente: un breve seguito come «quello più tardi» o «mettilo alle 15» trova le righe di cui parlava lo scambio
  precedente, anche quella che l'assistente ha appena aggiunto o modificato.
- Assistente: in una risposta rapida, «oggi» e ciò che è in ritardo nei conteggi di un database seguono il giorno del
  fuso orario del tuo dispositivo, anche quando il server è in un altro (docs/AI_ASSISTANT.md).
- Assistente: quando il modello ha chiesto più modifiche di quante se ne potessero usare, una riga sotto le schede dice
  quante sono state omesse; prima il testo parlava di tutte. La chat vocale legge questa riga ad alta voce. Quando
  l'assistente annulla l'ultima modifica e quella nuova non viene fatta («No, metti latte d'avena»), la risposta lo dice
  (docs/AI_ASSISTANT.md).
- Assistente: un annullamento che il modello ha scritto dopo le sue modifiche non viene più mostrato come un errore. Le
  modifiche che ha scritto dopo il suo testo senza il contrassegno richiesto non compaiono più come JSON grezzo nella
  chat: la risposta dice che non è stato modificato nulla.
- Assistente: il suggerimento di lavorare a passaggi non prende più una data come «am 3. Mai» o un'abbreviazione come
  «z. B.» per la fine di una frase.
- Lavoro a passaggi: i suggerimenti con una pagina lunga o molte righe non vengono più troncati e persi a 16.000
  caratteri: il passaggio che li scrive ha ora spazio per 30.000.
- Lavoro a passaggi: quando il modello non scrive nulla come risposta, gli viene chiesto ancora una volta prima che
  l'esecuzione rinunci, se resta una richiesta disponibile (docs/AI_ASSISTANT.md).
- Lavoro a passaggi e routine: un fatto corretto non viene più tolto da una risposta perché il passaggio che la
  controlla ha ricevuto meno di una fonte rispetto a ciò da cui la risposta è stata scritta. Il risultato dice «Sono
  state lette solo alcune parti» ogni volta che una fonte è stata tagliata per mancanza di spazio, anche una riga di
  oltre 30.000 caratteri: una routine che legge molte pagine web mostra quindi questa riga più spesso
  (docs/AI_ASSISTANT.md).
- Web: le pagine che uno strumento per creare siti mette in un unico modulo, e gli elenchi dentro un modulo di filtri,
  tornavano vuote e venivano mostrate come non leggibili. Ora vengono lette, come i titoli di un elenco a fisarmonica
  scritti come pulsanti.
- Web: una pagina che non indica una codifica e non è UTF-8 veniva letta con accenti e dieresi rovinati. Ora viene letta
  come i browser leggono una pagina così.
- Servizio di IA: una richiesta con più testo di quanto il modello possa leggere in una volta lo dice nella chat e nel
  menu della selezione, e che cosa aiuta: selezionare meno testo o iniziare una nuova conversazione. Prima diceva «HTTP
  400», o che il credito era finito (docs/AI_ASSISTANT.md).
- Servizio di IA: il ragionamento che un server scrive nella risposta stessa, tra `<think>` e `</think>` prima della
  risposta, non compare più nella chat né nel menu della selezione. Non viene inserito nella pagina né conservato con la
  conversazione (docs/AI_ASSISTANT.md).
- Servizio di IA: quando la seconda richiesta di una risposta rapida viene rifiutata, la risposta termina con il motivo,
  e non viene modificato nulla. Prima terminava come una connessione interrotta (docs/AI_ASSISTANT.md).

### Security

- Un servizio per la ricerca per significato può ripetere nel suo messaggio d'errore la chiave che gli è stata inviata.
  Quel messaggio viene mostrato agli amministratori nella chat e scritto nel registro del server, quindi ora la chiave
  viene prima sostituita da puntini. Il registro annota una ricerca per significato che fallisce quando ne cambia il
  motivo, e non più a ogni domanda (docs/AI_ASSISTANT.md).

## [6.3.4] - 2026-12-28

Whispmind 6.3.4 rende le pagine più comode sul telefono: i pulsanti possono stare affiancati o come riquadri, e le
colonne con cifre possono restare una accanto all'altra. La mappa invia un indirizzo al servizio di ricerca solo quando
lo chiedi, e una scheda o un'app più vecchia non sovrascrive più un pulsante configurato da una versione più recente.
Chiude inoltre alcune falle nei pulsanti, nei token API e in ciò che i browser conservano di una ricerca (vedi
«Sicurezza»). Diverse di queste idee vengono dal [fork di Nootion di borotj](https://github.com/borotj/Nootion) e sono
riscritte qui da capo.

Da sapere prima dell'aggiornamento: fai un backup della cartella dei dati. Non ci sono migrazioni: le tue pagine, i
database e le impostazioni restano come sono, e nessuno deve accedere di nuovo. Dopo l'aggiornamento, ricarica tutte le
schede aperte e aggiorna l'app desktop: solo le app a partire da questa versione evitano di sovrascrivere pulsanti più
recenti. L'app Android e l'app desktop della 6.3.3 continuano a funzionare con il nuovo server. Se poi mancano luoghi su
una mappa, o una routine si ferma con «Nessun utente di nome …», vedi «Modificato».

Si può tornare alla 6.3.3, e per farlo non ti serve quel backup: la 6.3.3 si avvia con la cartella dei dati così com'è.
I pulsanti stanno allora di nuovo uno sotto l'altro, e così le colonne sul telefono. Un pulsante che qualcuno salva lì,
o colonne in cui qualcuno scrive, perdono la nuova impostazione.

### Added

- I pulsanti di una pagina possono stare affiancati o come riquadri, tre per riga, anche sul telefono: scegli la
  **Posizione** nelle impostazioni del pulsante. Le pagine pubbliche li mostrano allo stesso modo (docs/BUTTONS.md).
- Le colonne possono restare affiancate sul telefono, per cifre, pulsanti o barre di avanzamento: su un computer, apri
  il menu di un blocco nelle colonne e attiva **Mantieni le colonne affiancate sul telefono**. Due o tre stanno una
  accanto all'altra, quattro o più a due a due (docs/EDITOR.md).
- Mappa: premi di nuovo **Vicino a me** per uscirne. Il segnaposto sparisce, la mappa resta dov'è e l'elenco segue di
  nuovo la mappa (docs/MAP.md).
- Mappa: il blocco, la colonna **Luogo** e le impostazioni ci sono anche in tedesco, spagnolo e italiano. Le colonne con
  nomi in queste lingue vengono riconosciute, come Koordinaten, Standort, Latitud o Posizione.
- Per chi scrive plugin: `ui.focusOnOpen` e `ui.keepEditorUnfocused`, per campi e blocchi sugli schermi touch
  (docs/PLUGINS.md).

### Changed

- Mappa: ciò che scrivi nella ricerca va al servizio di indirizzi solo quando premi Invio o **Cerca l'indirizzo**, e non
  più mentre scrivi. I luoghi del tuo elenco compaiono ancora subito, e il browser legge da sé le coordinate e i link
  delle mappe.
- Mappa: una colonna di testo conta come coordinate solo se il suo nome lo dice, come «Coordinate», «GPS» o «My
  location», e non più «Job position» o «Meeting place». Se dopo l'aggiornamento mancano luoghi, rinomina la colonna o
  usane una di tipo **Luogo**.
- Pulsanti e routine: un nome o un'e-mail che un passaggio scrive in una colonna di persone trova solo chi è noto alla
  persona con i cui permessi viene eseguito: le persone dei suoi spazi, dei suoi gruppi e delle pagine condivise. Chi si
  trova nella riga viene sempre trovato. I membri possono ancora indicare l'e-mail esatta di chiunque abbia un account,
  gli ospiti no, e gli amministratori trovano tutti. Se ora una routine si ferma con «Nessun utente di nome …», scrivi
  l'e-mail esatta nel suo passaggio (docs/BUTTONS.md).
- Il modulo pubblico di un pulsante non mostra più domande sulle persone. I visitatori non potevano rispondere, e una
  domanda obbligatoria impediva loro di inviare il modulo.

### Fixed

- Una scheda aperta o un'app desktop di prima di un aggiornamento non sovrascrive più un pulsante configurato da una
  versione più recente. Il pulsante mantiene il suo nome e dice di ricaricare o di aggiornare l'app. Le sue impostazioni
  si aprono solo dopo una domanda, e anche il salvataggio chiede conferma se nel frattempo sono arrivate impostazioni
  del genere. Vale per le app a partire da questa versione (docs/BUTTONS.md).
- Un blocco lasciato su un pulsante va prima o dopo di esso. Finora restava dov'era.
- Un nome lungo di un pulsante non spinge più l'accesso alle sue impostazioni fuori dallo schermo del telefono.
- Mappa: spostare una puntina non sovrascrive più una colonna di testo come «Posizione» o «Location» quando le
  coordinate stanno in latitudine e longitudine. Cambiano invece i due numeri, e anche i nuovi luoghi vengono scritti
  lì.
- Mappa: si possono cercare indirizzi come «Flat 3, 10 Downing Street». Venivano presi per coordinate. E vengono letti i
  link così come li mostrano openstreetmap.org e Google Maps.
- Mappa: quando non si riesce a trovare l'indirizzo di un nuovo luogo, la sua scheda dice perché e ti permette di
  riprovare. Quando cercano in troppi, la mappa lo dice subito, e una sola persona non fa più aspettare tutte le altre.
- Mappa: l'indirizzo di un nuovo luogo non finisce più in una colonna di indirizzi e-mail. Sul telefono, i pulsanti
  della mappa non restano più colorati dopo un tocco.
- I file di un plugin sono aggiornati subito dopo un aggiornamento. Il browser poteva conservarne alcuni per un giorno.
- App desktop su Linux: i link che aprono una nuova scheda si aprono nel tuo browser. Un clic su alcuni non faceva
  nulla. L'app si avvia anche quando un altro programma occupa il suo nome sul desktop, e se l'app aperta non risponde,
  un secondo avvio termina dopo cinque secondi.
- Amministrazione › Plugin: i lettori di schermo leggono il nome del plugin sul suo interruttore. Era in francese in
  tutte le lingue.

### Security

- Se il modulo pubblico di un pulsante scrive una risposta in una colonna di persone, chiunque avesse il suo link poteva
  scoprire se qualcuno ha un account. Ora i visitatori ricevono la stessa risposta in ogni caso: se non si trova
  nessuno, la cella resta vuota e la riga viene aggiunta. Nemmeno un elenco di nomi molto lungo in una risposta rallenta
  più il server: una cella contiene fino a 100 persone.
- Con un token API limitato ad alcuni spazi si poteva scrivere un pulsante che raggiungeva database e pagine al di fuori
  di essi non appena una persona lo premeva. In pochi casi poteva farlo anche una routine. Ora entrambe le cose vengono
  rifiutate, per i pulsanti con `button_out_of_scope`. I pulsanti configurati da una persona si possono riscrivere con
  gli stessi passaggi, e un'importazione con un token tralascia i passaggi che portano fuori e lo dice nel suo
  resoconto. I pulsanti di prima dell'aggiornamento restano come sono: se hai dato token del genere, controlla i
  pulsanti che hanno scritto. Ciò che non viene controllato si trova in docs/API.md.
- Il browser non conserva più copie di ciò che le ricerche hanno trovato: pagine, indirizzi sulla mappa, file di
  Nextcloud, persone cercate per e-mail, blocchi sincronizzati, luoghi per il meteo, il registro delle attività e
  ricerche nelle pagine pubbliche. È importante dove più persone usano lo stesso computer. Le copie conservate per l'uso
  offline vengono eliminate con l'aggiornamento; ciò che il browser ha nella propria cache sparisce con il tempo, o
  quando la svuoti.
- App desktop su Linux: un solo messaggio difettoso di un altro programma dello stesso computer poteva tagliare fuori
  l'app dal desktop (RUSTSEC-2026-0724). Avviarla di nuovo restava bloccato e non riportava più la sua finestra in primo
  piano. In questo modo non si poteva leggere nulla. Le altre app e il server non sono interessati.

## [6.3.3] - 2026-12-26

Con Whispmind 6.3.3 un amministratore può scegliere due servizi vocali: uno che capisce ciò che dici e uno che legge le
risposte ad alta voce. Entrambi si possono provare nelle impostazioni, dove si vedono i secondi che impiegano. La
versione corregge anche piccoli difetti dell'app, come l'ombra grigia della barra laterale chiusa e i nomi dei mesi che
si sovrapponevano nella cronologia.

Da sapere prima dell'aggiornamento: fai un backup della cartella dei dati. Non ci sono migrazioni: le tue pagine, i
database e le impostazioni restano come sono, e nessuno deve accedere di nuovo. Dopo l'aggiornamento, ricarica tutte le
schede aperte. L'app Android e l'app desktop della 6.3.2 continuano a funzionare con il nuovo server.

Per tornare alla 6.3.2 non ti serve quel backup: la 6.3.2 si avvia con la cartella dei dati così com'è. Non conosce il
secondo servizio vocale; fino al prossimo aggiornamento, il primo legge le risposte se ha un modello per farlo,
altrimenti lo fa il dispositivo.

### Added

- Le risposte possono essere lette ad alta voce da un servizio vocale diverso da quello che capisce ciò che dici, ognuno
  con il proprio indirizzo, la propria chiave e il proprio modello. Configurato solo per leggere, funziona insieme al
  riconoscimento vocale del browser o del dispositivo. Senza un secondo indirizzo, tutto resta com'è. La nota della chat
  e la chat vocale nominano entrambi i servizi (docs/AI_ASSISTANT.md).
- Gli amministratori possono provare i servizi vocali nelle impostazioni dell'assistente: un pulsante fa leggere una
  frase ad alta voce e mostra che cosa ne è stato capito, con i secondi impiegati da ogni passaggio. Le ultime prove
  restano sulla pagina, per confrontare due servizi o modelli. I modelli offerti da un servizio si possono scegliere da
  un elenco, e qualsiasi altro nome si può ancora scrivere (docs/AI_ASSISTANT.md).

### Fixed

- La barra laterale chiusa non proietta più un'ombra grigia sul bordo sinistro della pagina.
- La barra di formattazione sparisce appena inizi un commento. Restava sul testo finché non facevi clic da qualche
  parte.
- I commenti non tagliano più «Modificata alle …» in cima alla pagina: finché sono aperti, l'indicazione è nascosta.
- Con l'orologio a 12 ore, l'ora non ha più lo zero davanti: 8:58 AM, non 08:58 AM.
- «Prossimi eventi» mette in ordine gli eventi di un giorno anche con l'orologio a 12 ore. 1 PM veniva prima di 9 AM.
- Cronologia: i nomi di due mesi non si sovrappongono più quando inizia pochi giorni prima di un nuovo mese.
- Attivare una routine non sposta più tutto ciò che sta sotto l'interruttore.
- La ricerca nel menu dei blocchi scrive «Trasforma in: Titolo grande», senza spazio prima dei due punti. Non c'è più
  nemmeno nel link degli eventi sincronizzati con un calendario.
- Le scorciatoie dell'app Android per l'assistente dicono subito se non è configurato sul server, non dopo dieci
  secondi.
- Sul telefono, la barra sopra le schede selezionate occupa una sola riga in tutte le lingue.

## [6.3.2] - 2026-12-26

Whispmind 6.3.2 porta la tua giornata nella schermata iniziale di un telefono Android. I widget mostrano i tuoi
appuntamenti, le tue attività e un elenco che scegli tu, per esempio la lista della spesa, e lì stesso spunti ciò che è
fatto. Le opzioni di una colonna ora si possono preparare nel suo menu, anche prima che ci sia una voce, e sul telefono
si possono selezionare più righe di una tabella alla volta. Ciò che un'altra persona scrive in un blocco mentre lo
trascini non va più perso. E in una rete estranea, come quella di un bar, l'app Android non interroga più da sola un
server senza HTTPS; finora inviava così anche il tuo accesso.

Cosa sapere prima di aggiornare: fai un backup della cartella dei dati. Questa volta non ci sono migrazioni: le tue
pagine e i tuoi database restano come sono, e nessuno deve accedere di nuovo. Dopo l'aggiornamento ricarica tutte le
schede aperte, e aggiorna anche l'app desktop. I widget richiedono sia il server sia l'app Android di questa versione.
Installa il nuovo .apk sopra quello vecchio: i tuoi server e le tue impostazioni restano. Poi apri l'app una volta. Se
l'indirizzo del tuo server comincia con `http://`, l'app gli chiede di nuovo le notifiche solo da quel momento; fino ad
allora mostra soltanto i promemoria che ha già. Se un tuo programma modifica righe tramite l'API: finora `expected`
veniva ignorato, e da questa versione è una condizione. Se una cella contiene altro, non viene scritto nulla e la
risposta è `409 cells_changed`.

Per tornare alla 6.3.1 non ti serve quel backup: la 6.3.1 si avvia con la cartella dei dati così com'è, e ciò che hai
scritto nel frattempo resta. Ricarica allora tutte le schede aperte. L'app Android può restare: le sue notifiche
continuano ad arrivare, e i suoi widget dicono che il server ha bisogno di un aggiornamento. Gli errori che questa
versione corregge nel server e nelle pagine allora ritornano, e `expected` viene di nuovo ignorato.

Questa versione porta inoltre ciò che è utile qui della versione 6.3.1 di Nootion, scritto di nuovo. Whispmind 6.3.1 non
la conteneva, benché abbia lo stesso numero: aveva solo modifiche proprie di Whispmind. Le note di Nootion per la sua
6.3.1 seguono sotto un titolo a parte, così come Nootion le ha scritte. Tre cose che descrivono sono diverse qui: una
pagina con blocchi che l'app non conosce si può continuare a modificare intorno ad essi, come già da Whispmind 6.3.0;
quando dopo un trascinamento resta una sola colonna, i suoi blocchi vi rimangono, su tutta la larghezza; e la barra
sopra le schede selezionate sul telefono non ha **Modifica**. I numeri come (#143) sono quelli del tracker delle
segnalazioni di Nootion.

### Added

- L'app Android ha widget per la schermata iniziale: **Oggi**, con appuntamenti, attività e promemoria, **Attività**,
  dove le spunti, e **Accesso rapido**, per una nota, la ricerca e l'assistente. Tieni il dito sulla schermata iniziale,
  scegli *Widget* e cerca Whispmind. Tenendo premuta l'icona dell'app compaiono *Nuova nota*, *Cerca*, *Attività* e
  *Assistente*. Gli appuntamenti vengono dai calendari della tua pagina iniziale. Un telefono perso che disconnetti
  continua a mostrare i suoi widget finché non raggiunge il server, per 7 giorni al massimo (docs/DESKTOP.md).
- Un altro widget dell'app Android, **Un elenco**, mostra una vista di un database nella schermata iniziale, come una
  lista della spesa o idee ordinate per valutazione, con al massimo due colonne accanto al nome. Se il database ha una
  casella o uno stato, spunti lì le voci. Quando lo metti nella schermata iniziale, scegli il database e la vista,
  oppure premi semplicemente *Fatto* (docs/DESKTOP.md).
- **Opzioni** nel menu di una colonna: quelle di una colonna di selezione, selezione multipla o stato si scrivono lì una
  dopo l'altra con Invio, anche in un database vuoto e da una proprietà nella pagina di una riga. Finora una nuova si
  poteva solo scrivere in una cella. Un'opzione che nessuna voce ha viene eliminata subito; per le altre, la domanda
  dice quante voci l'hanno. Sul telefono ogni pulsante è abbastanza grande per un dito (docs/DATABASES.md).
- Sul telefono, dove una tabella si mostra come schede, si possono selezionare più righe: una pressione prolungata
  spunta una scheda, poi un tocco spunta le altre o toglie la spunta invece di aprirle. Una barra che resta visibile
  dice quante sono, le seleziona tutte o le sposta nel cestino (docs/DATABASES.md).
- Dove una routine chiede una colonna con opzioni, **Nuova colonna con opzioni** ne crea una: scrivi un nome e le
  opzioni, separate da virgole o con Invio. Per ciò che ti è piaciuto, un clic aggiunge la colonna **Opinione** con
  «Buono» e «Non fa per me», e anche **Aggiungi colonne utili** la aggiunge; una routine che ne tiene conto lascia a te
  il compito di compilarla (docs/ROUTINES.md).
- Con l'API si può modificare una riga a condizione che le sue celle contengano ancora ciò che hai visto: `expected` in
  `PATCH /api/databases/:id/rows/:rowId` (docs/API.md).

### Changed

- La ricerca nel menu di un blocco trova anche con il nome inglese ciò in cui si può trasformare, come il menu «/», e
  ignora gli accenti: «callout» trova il blocco evidenziato in ogni lingua.
- Quando si installa un plugin mentre una pagina è aperta, i suoi blocchi vi compaiono da soli. Finora al loro posto
  c'era un riquadro finché la pagina non veniva ricaricata.
- Le opzioni di una colonna di selezione, selezione multipla o stato hanno un solo nome nell'app: nel menu della
  colonna, nel menu di una cella, nei passaggi di pulsanti e routine, nei messaggi e nelle guide. In italiano si
  chiamavano anche «scelte»; in inglese, tedesco e francese c'erano pure due parole.
- Librerie aggiornate: l'editor (Tiptap 3.35.3) con la sua modifica dal vivo (@tiptap/y-tiptap 3.3.3) e React Query
  5.108.9.

### Fixed

- Ciò che un'altra persona scrive in un blocco mentre lo trascini si sposta con esso. Finora andava perso e, se l'altra
  persona nel frattempo aveva eliminato il blocco, rilasciandolo spariva il blocco successivo. Lo stesso vale per più
  blocchi e per il testo selezionato.
- Quando due persone scrivono nello stesso momento nello stesso paragrafo o blocco di codice, le lettere di una di loro
  non escono più in ordine inverso.
- La maniglia accanto alla prima riga di un blocco evidenziato o di una citazione, o accanto al titolo di un elenco a
  scomparsa, sposta l'intero blocco. Finora quella riga usciva da sola dal blocco, come testo semplice (docs/EDITOR.md).
- La maniglia di una riga in una citazione, in un elenco a scomparsa o in un elenco dentro un altro resta al suo posto
  mentre il puntatore va verso di essa. Prima saltava al blocco che la circonda, ed era quello a essere trascinato. Tra
  due colonne, la barra che ne cambia la larghezza non copre più la maniglia.
- Una colonna da cui si trascina fuori l'ultimo blocco scompare. Finora restava, vuota. Le altre colonne si dividono il
  suo spazio, e nel loro testo non cambia nulla, nemmeno quando un'altra persona vi sta scrivendo (docs/EDITOR.md).
- Spuntare un'attività in **Attività** non può più spuntarne un'altra con lo stesso testo ma con un'altra data, quando la
  sua pagina è cambiata dopo che l'elenco era apparso. L'elenco dice allora che l'attività è cambiata, come già fa quando
  il testo è diverso.
- In un'esportazione Markdown, il codice, un'equazione o un link nella cella di una tabella non rompe più la tabella
  quando contiene una barra rovesciata davanti a un `|`, come in `grep "a\|b"`: alcuni programmi vi leggevano una cella
  di troppo. Un'interruzione di riga in una cella resta tale; finora diventava degli spazi. Importando un file simile,
  un `<` nel testo non riceve più una barra rovesciata davanti, e il codice che contiene un accento grave resta com'era.
  Anche nel Markdown inviato da un programma, `<br>` in una cella vale come interruzione di riga.
- Con un browser molto vecchio, o con un Android System WebView molto vecchio nell'app per Android, la pagina di un
  server restava vuota senza una parola, e con i più vecchi non compariva nemmeno l'elenco dei server dell'app. Ora una
  frase nella tua lingua dice che cosa è troppo vecchio e che cosa aggiornare. Il WebView più vecchio che funziona è la
  versione 111 (docs/DESKTOP.md).
- Quando il browser rifiuta di attivare le notifiche, per esempio in una finestra privata, la pagina **Notifiche** dice
  nella tua lingua quale può essere la causa e che cosa fare. Finora mostrava il testo del browser stesso, in inglese.
- Quando il dispositivo passava dal chiaro allo scuro, o viceversa, mentre l'app per Android era aperta, le strisce
  dietro la barra di stato e i pulsanti di navigazione tenevano il vecchio colore fino all'avvio successivo. Ora
  cambiano insieme, con i simboli e i pulsanti che contengono.
- Quando due opzioni di una colonna vengono unite tramite l'API o MCP, anche le routine si adeguano, come le viste e i
  moduli: quelle che vi cercano ogni tipo o tengono conto di ciò che le sue opzioni dicono di una voce, e quelle che
  partono quando assume l'opzione unita o hanno una condizione su di essa. Finora la perdevano, e così le voci che
  aspettavano il tuo OK.
- Una routine che nomina un'opzione eliminata tra i suoi tipi o i suoi segni, o una vista eliminata di cui valuta le
  voci, viene inclusa in un file di modello, senza di esse. Finora mancava senza una parola. Una routine a cui non resta
  nessun tipo ne rimane ancora fuori (docs/EDITOR.md). Anche salvando una routine le opzioni eliminate vengono tolte,
  finché ne resta una.
- Quando un'app precedente alla versione 6.3.1 salva la routine di un'altra persona, l'interruttore **Usa ciò che ho
  scritto su di me** è poi disattivato. Finora la routine teneva conto di ciò che il nuovo proprietario aveva scritto su
  di sé, senza che lo avesse scelto (docs/ROUTINES.md).
- Il resoconto di un'importazione conta per ogni file separatamente ciò che è stato tralasciato, anche quando due
  archivi contengono un file con lo stesso percorso. Un file HTML di più di 5 MB tagliato all'interno di un commento
  non porta più con sé ciò che è scritto in quel commento.
- Una cella di un CSV che nomina due volte la stessa opzione per una colonna a selezione multipla, come «Rosso, rosso»,
  la riceve una volta sola.

### Security

- L'app Android interroga un server senza HTTPS per le notifiche solo nella rete in cui l'hai aperto l'ultima volta.
  Finora lo faceva in ogni rete in cui si trovava il telefono, e inviava anche il tuo accesso: in un bar poteva
  riceverlo un altro dispositivo che lì aveva l'indirizzo del tuo server. I promemoria che il telefono ha già arrivano
  comunque all'ora stabilita. Reti configurate allo stesso modo non si possono distinguere: solo HTTPS protegge davvero
  (docs/DESKTOP.md).
- Chi aveva un account poteva esaurire la memoria di un piccolo server, e così fermarlo, con un solo file di modello:
  uno di alcuni megabyte fatto di moltissimi blocchi minuscoli. Un file di modello contiene ora al massimo 120.000
  blocchi e parti di testo, contando tutte le sue pagine, e meno se sono lunghi o se molti di essi hanno più stili o
  impostazioni; un server con più di 512 MB ne accetta di più, in proporzione. Uno più grande viene rifiutato, con
  questo numero e che cosa fare. Un modello esportato da una pagina lunga quanto quella che crea un'importazione entra
  ancora, e quelli lunghi entrano più in fretta (docs/EDITOR.md).
- Altri due file potevano tenere occupato un server per minuti, durante i quali non rispondeva a nessuno: un CSV
  importato in un database con moltissimi nomi diversi per una colonna a selezione singola o multipla, e un file
  Markdown o HTML con un percorso molto lungo e moltissimi link. Entrambi richiedono ora uno o due secondi.

### Note di Nootion per la 6.3.1 (2026-12-25), così come sono state scritte

#### Fixed

- Aprire una pagina non elimina più i blocchi che l'app non conosce. Una finestra aperta prima di installare (o
  aggiornare) un plugin ne rimuoveva i blocchi dalla pagina per tutti appena la mostrava; ora ricarica i plugin e li
  mostra. I blocchi di un plugin disinstallato vengono conservati come segnaposto invece di essere eliminati, e i
  blocchi di una versione più recente di Nootion lasciano la pagina in sola lettura finché non viene ricaricata. Lo
  stesso nei blocchi sincronizzati.
- Trascinare un blocco evidenziato, un blocco citazione o un elenco a scomparsa dalla maniglia della sua prima riga
  sposta l'intero blocco. Quella riga usciva da sola dal blocco, come testo semplice: il blocco evidenziato allora
  spariva, e il titolo di un elenco a scomparsa lasciava dietro di sé un elenco a scomparsa senza titolo.
- Spostare fuori l'unico blocco di una colonna elimina la colonna rimasta vuota; se resta una sola colonna, i suoi
  blocchi prendono il posto delle colonne, come già faceva Backspace in una colonna vuota.
- La ricerca del menu **Trasforma in** trova ogni tipo di blocco anche con il suo nome inglese e altre parole, come il
  menu «/» («callout» trova il blocco evidenziato), e ignora gli accenti.
- Telefoni: le schede della vista tabella si possono selezionare (#143). Una pressione prolungata spunta una scheda, poi
  un tocco spunta o toglie la spunta alle altre invece di aprirle, e la barra di selezione (modifica, seleziona tutto,
  elimina) appare sopra.

## [6.3.1] - 2026-12-26

Whispmind 6.3.1 aiuta le routine a trovare più cose che ti piacciono, ti tiene connesso e porta le notifiche nell'app
Android. Una routine che cerca qualcosa sul web, per esempio eventi vicino a te, ora può trovarne diversi di ogni tipo,
tralasciare i doppioni, annotare prezzi e date di fine, e valutare ogni risultato secondo i tuoi gusti. **Su di me**
dice una volta all'assistente che cosa ti piace. Nei pulsanti e nelle routine i valori compaiono con il loro nome invece
che tra parentesi. Vedi dove sei connesso, e puoi disconnettere un telefono perso. E Whispmind ha un nuovo logo.

Cosa sapere prima di aggiornare: fai un backup della cartella dei dati. Le migrazioni da 0087 a 0089 vengono eseguite al
primo avvio. Fanno posto al testo su di te, alle valutazioni delle routine, ai nomi precedenti delle colonne, e al
dispositivo e alle notifiche di ogni accesso. Tolgono anche i dispositivi degli account disattivati dall'elenco di
quelli che ricevono notifiche. Le tue pagine e i tuoi database restano come sono, e nessuno deve accedere di nuovo. Dopo
l'aggiornamento ricarica tutte le schede aperte, e aggiorna anche l'app desktop e l'app Android: le notifiche dell'app
Android richiedono sia il server sia l'app di questa versione.

Per tornare alla 6.3.0, ripristina quel backup. Anche senza, la 6.3.0 si avvia, e le tue pagine restano. Ma una routine
allora si avvia solo al suo primo orario, non cerca per tipo e non valuta nulla, e chi la salva lì perde queste
impostazioni. I pulsanti nelle pagine non ritrovano più una colonna con un nome precedente. Gli accessi non vengono più
prolungati, e un dispositivo disconnesso continua a ricevere notifiche.

### Added

- Una routine che aggiunge righe trovate sul web può cercarne diverse di ogni tipo: in **Cerca ogni tipo di**, scegli
  una colonna con opzioni, per esempio Musica, Cucina e Teatro. Ogni opzione ha le sue ricerche e fino a tante righe
  quante ne indichi, 30 in tutto al massimo. La cronologia e il messaggio dicono quante sono state di ogni tipo
  (docs/ROUTINES.md).
- I doppioni restano fuori: la stessa cosa con un nome un po' diverso, su un'altra pagina o in un altro giorno viene
  aggiunta una sola volta, ciò che c'è già viene tralasciato, e la nota dell'esecuzione lo nomina. L'IA sa che cosa c'è
  già. Una data riceve la sua fine quando la pagina la indica, e un prezzo va in una colonna di importo, nella sua
  valuta, solo se compare in ciò che è stato letto. **Aggiungi colonne utili** crea le colonne per tutto questo con un
  clic (docs/ROUTINES.md).
- Una routine può valutare le sue voci da 0 a 100 secondo ciò che ti piace, con un breve motivo, e rivaluta quelle già
  presenti a ogni esecuzione: una vista ordinata per valutazione mostra prima le migliori. Un numero scritto da te
  resta, e ciò che è passato scende a 0 (docs/ROUTINES.md).
- **Su di me**, in **Il mio account › IA**: scrivi una volta cosa ti piace, cosa mangi, per chi organizzi e cosa non va
  mai proposto. L'assistente ne tiene conto in ogni chat, e una routine quando glielo permetti. Nell'app puoi leggerlo
  solo tu, e nessuna ricerca web parte da lì. La sezione si chiamava «Attività dell'IA» (docs/AI_ASSISTANT.md).
- L'app Android mostra le notifiche. Apri **Notifiche** nell'app e scegli **Ricevi notifiche su questo dispositivo**, su
  ogni server da cui le vuoi. I promemoria arrivano all'ora stabilita, anche con l'app chiusa e senza connessione.
  Menzioni, risposte e messaggi di routine e pulsanti arrivano entro un quarto d'ora circa. L'app interroga il tuo
  server, anche tramite `http://`: non interviene nessun servizio push di Google o di altri. Servono l'app e il server
  di questa versione (docs/DESKTOP.md).
- Una routine può avviarsi a più orari: *Aggiungi un altro orario*, sotto **Quando**, gliene dà fino a 10. Un altro
  orario vale negli stessi giorni del primo o ha giorni propri. Così una routine può avviarsi ogni giorno alle 08:00,
  12:00 e 15:00, oppure ogni giorno alle 08:00 e il sabato anche alle 12:00. Di più orari persi mentre il server era
  spento si recupera solo l'ultimo. Un orario passato da più di dieci minuti quando lo imposti, o quando riattivi la
  routine, non si avvia più subito, ma la prossima volta che arriva. Il giorno in cui inizia l'ora legale, una routine
  quotidiana ora si avvia al suo orario e non fino a un'ora più tardi (docs/ROUTINES.md).
- **Il mio account** ha una nuova sezione, **Dove sei connesso**. Mostra i tuoi dispositivi, per esempio «Chrome su
  Android» o «App Whispmind su Android», da quando sei connesso lì e quando ognuno ha aperto l'app l'ultima volta.
  **Esci** ne disconnette uno, e **Disconnetti tutti gli altri** tutti tranne quello che stai usando: subito e senza
  cambiare la password. Così puoi disconnettere un telefono perso. Le pagine che ha conservato per l'uso senza
  connessione restano lì, e l'app Android continua a mostrare i promemoria che ha già, per 14 giorni al massimo, finché
  non raggiunge il server (docs/DEPLOYMENT.md).
- Un calcolo con una data non va più scritto come formula: **Calcolo…**, nell'elenco dei valori, lo compone da elenchi,
  un giorno più o meno tanti giorni, settimane o mesi, e mostra che cosa dà. Lì si può scrivere anche qualsiasi altra
  formula, con le colonne e le funzioni da scegliere (docs/BUTTONS.md).

### Changed

- Resti connesso finché usi l'app. Prima un accesso terminava 30 giorni dopo l'inizio, anche se usavi l'app ogni giorno.
  Ora, quando apri l'app o ci torni e mancano meno di tre settimane, dura di nuovo 30 giorni da quel momento, fino a un
  anno al massimo da quando hai effettuato l'accesso. Un accesso tramite Single Sign-On termina sempre quando lo decide
  la tua organizzazione. Per terminare gli accessi sugli altri tuoi dispositivi, vedi sopra **Dove sei connesso**
  (docs/DEPLOYMENT.md).
- Nei testi dei pulsanti e delle routine un valore come una colonna, la data di oggi o una risposta del modulo sta ora
  con il suo nome invece che tra `{{parentesi}}`. **Inserisci un valore**, o `@`, apre un unico elenco con ricerca ed
  esempi, anche nei pulsanti; premendo un valore si vede che cos'è, e un segno di avviso dice che lì non verrebbe
  scritto nulla. Ciò che viene salvato resta uguale, e **Mostra come testo** riporta le parentesi (docs/BUTTONS.md).
- Un pulsante dice quando uno dei suoi passaggi è stato eseguito ma ha tralasciato qualcosa: un valore che non c'è più,
  o persone che non sono state avvisate. Una routine annota nella sua cronologia il valore che manca.
- **Un nuovo logo**: un uccello e un volto di profilo su uno sfondo che va dal turchese al blu, al posto della «w»
  disegnata. Lo vedi nella pagina di accesso, nella scheda del browser, nelle app per telefono e computer, sul sito web
  e nell'anteprima dei suoi link; dove è piccolo, in una forma più marcata. Su Android prende il colore del tuo tema se
  hai attivato le icone a tema. Un'istanza con un logo proprio lo mantiene. Un'app già presente nella schermata Home può
  metterci un po' a mostrare la nuova icona.

### Fixed

- Una routine che aggiunge righe trovate sul web ora aggiunge tutte le voci che una pagina elenca. Prima aggiungeva solo
  la prima e prendeva le altre per doppioni, perché avevano lo stesso link.
- Un pulsante nella pagina di una riga, o venuto da un modello di riga, lasciava vuoto senza dire nulla il posto di una
  colonna appena questa cambiava nome. Ora ritrova la colonna con i nomi che aveva prima, a partire da questo
  aggiornamento; una colonna rinominata in precedenza va scelta di nuovo, come in un'app desktop che non l'ha vista
  cambiare nome (docs/BUTTONS.md).
- Rinominare un campo del modulo di un pulsante non svuota più i passaggi che ne usano la risposta.
- Salvare un pulsante con un passaggio incompleto, per esempio uno che avvisa delle persone quando nessuna è ancora
  scelta, lasciava vuoto tutto il pulsante. L'editor ora dice quale passaggio va completato o rimosso, e resta aperto.
- **Notifiche** non chiama più browser l'app Android e non manda più i suoi utenti alla schermata Home di un iPhone.
  Ogni dispositivo che non può mostrare notifiche ora dice perché, e che cosa fare: nell'app, in un browser su telefono
  o computer, su iPhone o iPad, e nell'app per computer.
- Una colonna con una virgoletta o una barra rovesciata nel nome si può scegliere nell'editor delle formule.

### Security

- Un dispositivo disconnesso non riceve più notifiche. Un telefono perso, o un computer che non usi più, continuava a
  mostrare titoli di pagine e testi di promemoria dopo che avevi scelto una nuova password, l'avevi reimpostata o il tuo
  account era stato disattivato. Ora le notifiche terminano con l'accesso del dispositivo. I dispositivi che le hanno
  attivate prima di questo aggiornamento vengono legati al loro accesso appena riaprono l'app. Fino ad allora, anche
  **Disconnetti tutti gli altri** e una nuova password mettono fine alle loro. Un accesso che semplicemente scade
  conserva le sue notifiche, tranne nell'app Android, che lo usa per interrogare il server. Gli ospiti non ne ricevono
  finché un amministratore li ha disattivati.

## [6.3.0] - 2026-12-25

Whispmind 6.3.0 porta ciò che è utile qui della versione 6.3.0 di Nootion, scritto di nuovo, insieme a modifiche
proprie. Una colonna di tabella si può descrivere, mandare a capo, copiare e inserire dove vuoi. I blocchi rientrati
sotto un altro vengono conservati e mostrati. L'icona di un blocco evidenziato si può cambiare, **Attività** può
mostrare solo le attività pianificate, e la barra in alto in una pagina resta in vista.

Le note di Nootion per la sua 6.3.0 seguono sotto un titolo a parte, così come Nootion le ha scritte. Non tutto ciò che
descrivono è qui. In Whispmind 6.3.0 mancano: la creazione e la chiusura di blocchi sotto un altro; la modifica in una
volta delle righe selezionate e la selezione delle schede di una bacheca; le colonne bloccate; le automazioni di una
pagina, eseguite quando vi si aggiunge una pagina, e i webhook firmati; le icone a linee per i blocchi evidenziati; il
riquadro che mostra dove porta un link, e i link nel colore del testo; le impostazioni delle barre di scorrimento, di
una barra degli strumenti con le sole icone e del pulsante delle colonne nascoste. Alcune cose sono diverse:
**Attività** mostra tutte le caselle finché non accendi **Pianificate**; le opzioni si spostano come prima, solo che le
loro maniglie si vedono sempre; un'app più vecchia resta fuori da singole pagine, non da tutte; dopo un ricaricamento
una pagina comincia dall'alto; e chiudere una riga aperta accanto alla pagina lascia ancora un passo nella cronologia
del browser. Le correzioni di sicurezza di queste note, e quella per le pagine con molti blocchi di codice, sono
arrivate già con la 6.2.4. Qui il modulo pubblico di un pulsante continua con la versione pubblicata dal suo autore,
invece di fermarsi. I numeri come (#139) sono quelli del tracker delle segnalazioni di Nootion.

Cosa sapere prima di aggiornare: fai un backup della cartella dei dati. La migrazione 0085 viene eseguita al primo
avvio. Annota le pagine il cui testo per la ricerca va riscritto, cosa che il server fa poi in background. Le tue pagine
restano come sono. Dopo l'aggiornamento ricarica tutte le schede aperte e aggiorna l'app desktop: le versioni fino alla
6.2.5 non aprono più una pagina con un blocco rientrato, e non sanno dire perché (vedi «Modificato»). Per tornare a una
versione precedente, ripristina quel backup. Anche senza, la 6.2.5 si avvia, tranne se la cartella veniva da Nootion
6.3.0 con blocchi del genere, ma il suo editor elimina i blocchi rientrati di una pagina che qualcuno apre, i visitatori
di un database pubblicato possono leggere le descrizioni delle sue colonne, e quando aggiorni di nuovo più avanti, il
testo per la ricerca delle pagine scritte nel frattempo non viene riscritto.

### Added

- I blocchi rientrati sotto un altro, come in una scaletta, ora vengono conservati e mostrati con il loro rientro: nella
  pagina, nella sua cronologia e nelle pagine pubbliche. Arrivano con le pagine importate da altri strumenti, che finora
  perdevano il rientro, e con una cartella dei dati di Nootion 6.3.0, con cui il server ora si avvia. Qui non puoi
  ancora creare blocchi così (docs/EDITOR.md).
- **Condividi** ora dice quanti blocchi sincronizzati non vedono i visitatori di un link pubblico, e perché.
- Una colonna di un database può dire a cosa serve: fai clic sulla sua intestazione e aggiungi una descrizione. Compare
  quando il mouse si ferma sul nome, con la tastiera o toccandolo, sta accanto al nome nella pagina di una riga e viene
  data all'assistente IA. Le pagine pubbliche non la mostrano. Un'app della versione 6.2.5 o precedente su un computer
  non può cambiare le impostazioni di una colonna così: aggiorna anche quella (docs/DATABASES.md).
- Il menu di una colonna di tabella offre di più: **Manda a capo il testo lungo** mostra i valori lunghi su più righe,
  vista per vista; **Inserisci una colonna a sinistra** e **a destra** mettono una nuova colonna dove vuoi; **Duplica la
  colonna** ne copia una con i suoi valori, o senza (docs/DATABASES.md).
- L'icona di un blocco evidenziato si può cambiare: fai clic su di essa o toccala e scegli un'altra emoji, un'immagine
  tua o nessuna. *Icona del blocco evidenziato* fa lo stesso nel menu del blocco e nel menu «/» (docs/EDITOR.md).
- **Attività** ha un interruttore, **Pianificate**, che lascia solo le attività con una data, una ripetizione o una
  menzione di te, senza le altre caselle delle tue pagine. È spento finché non lo accendi, e dice quante attività lascia
  fuori (docs/EDITOR.md).

### Changed

- Una scheda del browser o un'app desktop più vecchia del server non riceve più una pagina con un tipo di blocco che non
  conosce, perché il suo editor eliminerebbe quel blocco per tutti. Per ora sono solo i blocchi rientrati. La pagina ti
  chiede allora di ricaricare, e *Sincronizzazione* ti chiede di aggiornare l'app; ciò che hai scritto nel frattempo
  viene conservato. Le versioni fino alla 6.2.5 non sanno ancora dirlo. Una scheda dice che si sta riconnettendo o che è
  offline: ricaricala. L'app desktop dice «Il server ha rifiutato: accedi di nuovo collegandolo un'altra volta»:
  aggiornala, collegarlo di nuovo non serve. In una scheda, tutto ciò che non ha questi blocchi continua a funzionare.
  Nell'app desktop, uno spazio con una pagina così non viene più sincronizzato finché l'app non è aggiornata; gli altri
  spazi continuano, e nulla va perso (docs/DESKTOP.md). Dentro un blocco sincronizzato una scheda di prima
  dell'aggiornamento non dice nulla: poi ricarica tutte le schede aperte.
- Dopo l'aggiornamento, il server riscrive il testo con cui la ricerca trova le pagine, per tutte le pagine con elenchi,
  citazioni, tabelle o blocchi evidenziati. Lo fa in background, mentre continui a lavorare; con migliaia di pagine su
  un piccolo computer può volerci un po'. Fino ad allora la ricerca non trova alcune parole di queste pagine, come
  prima. La migrazione 0085 annota le pagine.
- Le colonne di caselle di cui nessuno ha cambiato la larghezza occupano ora solo lo spazio della loro casella.
  L'intestazione mostra solo l'icona, e il nome quando il mouse vi si ferma sopra; trascina il bordo dell'intestazione
  per rivedere il nome. Le colonne con un calcolo o un badge mantengono la loro larghezza.
- La barra con il percorso e i pulsanti di una pagina ora resta in vista mentre scorri anche su uno schermo largo, come
  già sul telefono.
- Con un mouse, le barre di scorrimento sono sottili e nei colori del tema. Quella della pagina stessa è larga come
  prima.
- Le maniglie che spostano le opzioni di una colonna di selezione si vedono sempre nel menu di una cella, non solo sotto
  il mouse, e anche sugli schermi touch.
- Sugli schermi touch, le voci del menu di una colonna, le opzioni di una cella, le emoji della scelta dell'icona e gli
  interruttori di **Attività** sono abbastanza grandi per un dito.
- In un link a una pagina è sottolineato solo il titolo, non l'icona che lo precede.
- Aggiornamenti: @floating-ui/dom 1.8.1, che posiziona i menu dell'editor.

### Fixed

- La ricerca ora trova le parole negli elenchi annidati, e nelle citazioni, nelle celle di tabella e nei blocchi
  evidenziati con più di una riga. Prima, l'ultima parola di una riga e la prima della successiva venivano salvate come
  una sola. Anche l'assistente IA ora legge queste righe separatamente.
- Una pagina non perde più i blocchi che l'app non conosce. Quando un plugin veniva disinstallato, o installato mentre
  una pagina era aperta, i suoi blocchi venivano eliminati per tutti appena qualcuno apriva o modificava la pagina. Ora
  al loro posto c'è un riquadro, e il blocco resta. Una pagina pubblica o una versione precedente di una pagina con un
  blocco del genere era vuota; ora mostra il resto. Un blocco così si può spostare nella sua pagina, ma non ancora
  incollare in un'altra: un messaggio lo dice, e non viene incollato nulla.
- Rinominare, ricolorare, spostare o eliminare un'opzione di una proprietà di selezione, selezione multipla o stato non
  toglie più le opzioni che qualcun altro ha appena aggiunto, né svuota le celle che le usano. Questo vale anche per le
  altre impostazioni della proprietà, e per le schede aperte prima dell'aggiornamento.
- Ora si possono eliminare in una volta più di 1.000 righe selezionate di una tabella. Prima non succedeva nulla, senza
  una parola. Quando l'eliminazione delle righe non riesce, ora un messaggio lo dice, e anche quante sono già nel
  cestino.
- Su un telefono, un salto dall'indice non finisce più sotto la barra in alto nella pagina, anche nelle pagine
  pubbliche, e il cursore non ci va più sotto.
- **Visitate di recente** non mostra più pagine che non hai aperto: ogni link a una pagina contava come una visita
  appena veniva mostrato.
- Un link a una pagina a cui non hai accesso lo dice nella tua lingua. Era in francese in tutte le lingue. Senza
  connessione, i link alle pagine mantengono il loro titolo invece di dire che non hai accesso.
- Su un telefono stretto senza connessione, *Offline* non copre più il pulsante del menu, né l'avviso di una pagina
  compatta il suo titolo.
- Di un file CSV di oltre 5 MB un'importazione portava solo le prime righe, senza una parola, e l'ultima di queste
  poteva essere tagliata a metà. Ora il rapporto lo dice, e quella riga viene esclusa (docs/DEPLOYMENT.md). Un elenco o
  una tabella in cui viene tagliato un file HTML di oltre 5 MB non si scompone più in paragrafi.

### Security

- Il testo di un blocco sincronizzato creato in una pagina pubblicata e poi tolto da essa poteva ancora essere letto da
  chiunque avesse il link e conoscesse l'identificativo del blocco. Ora non è più possibile.
- La risposta da cui nasce una pagina pubblica non dice più chi ha modificato ogni blocco per ultimo, né quando. La
  pagina non lo mostrava, ma chiunque avesse il link poteva leggere quei nomi nella risposta.
- Chiunque avesse un account poteva esaurire la memoria di un piccolo server e fermarlo, o tenerlo occupato per un
  minuto, con una sola importazione di pochi megabyte, da **Importa file** o in un database: un file Markdown, HTML,
  Word, di testo o CSV con moltissimi blocchi o celle minuscoli, nomi di colonne o link a file mancanti. Ora una pagina
  prende al massimo 100.000 blocchi e pezzi di testo di un file, e il rapporto dice quali pagine sono state accorciate;
  gli altri file dell'importazione arrivano comunque (docs/DEPLOYMENT.md).
- La casella di ricerca di un mini-sito trovava e mostrava i titoli delle pagine private a cui rimanda una pagina del
  sito. La pagina stessa non li mostrava. Ora cerca solo in ciò che vedono i visitatori.

### Note di Nootion per la 6.3.0 (2026-12-24), così come sono state scritte

#### Added

- Blocchi sotto un blocco di testo (#139): Tab mette un blocco qualsiasi sotto il blocco di testo sopra, Maiusc+Tab lo
  riporta fuori, per scrivere appunti come una scaletta. Il genitore sembra testo normale e porta con sé i suoi figli
  quando viene spostato, copiato o eliminato; trasformare un figlio in un altro tipo di blocco (codice, titolo, elenco)
  lo lascia sotto il genitore. La freccia a sinistra di un genitore (o Ctrl+Invio al suo interno) ripiega i figli; come
  per i blocchi espandibili, ogni dispositivo lo ricorda senza cambiare la pagina per gli altri. Le pagine importate da
  altri strumenti conservano i blocchi rientrati.
- Modificare più righe insieme (#133): le righe spuntate in una vista hanno un'azione **Modifica**, per dare a tutte lo
  stesso valore di una colonna. Caselle, selezioni e stati vengono impostati, le selezioni multiple possono aggiungere,
  togliere o sostituire opzioni, e tutte possono essere svuotate. Le automazioni girano per ogni riga.
- Selezionare anche le schede nelle viste bacheca, galleria, elenco, calendario e cronologia (#134): una casella al
  passaggio del mouse, una pressione lunga sui touch screen o Maiusc+clic, con la stessa barra di selezione delle
  tabelle (modifica, seleziona tutto, elimina, Esc per annullare).
- Automazioni su una pagina (#132): una pagina che non è un database, come la posta in arrivo, ha le sue automazioni (⋯
  › Automazioni) con l'attivatore «Viene aggiunta una pagina sotto questa»: creata lì, catturata nella posta in arrivo
  (nota rapida, condivisione verso l'app, API, assistente) o spostata lì. Sulla posta in arrivo, invia ogni nota
  catturata a un altro servizio appena arriva (n8n, Zapier, Home Assistant…). `{{page.content}}` fornisce il contenuto
  della pagina in Markdown, e un webhook senza corpo lo invia anche.
- Webhook firmati: una casella **Firma la richiesta** nel passaggio webhook aggiunge le intestazioni [Standard
  Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`). Gli
  amministratori creano, sostituiscono o rimuovono il segreto di firma in Amministrazione › Sicurezza; è conservato
  cifrato e non compare mai in un pulsante. Un passaggio che chiede una firma fallisce quando il server non ha un
  segreto, invece di inviare una richiesta non firmata.
- Colonne delle tabelle, dal loro menu: **Blocca fino a questa colonna** tiene visibili le prime colonne quando la
  tabella scorre di lato, **Inserisci a sinistra / a destra** aggiunge una colonna accanto, e **Duplica proprietà** la
  copia con impostazioni e valori (la copia di una relazione bidirezionale è unidirezionale). **Manda a capo il
  contenuto** mostra tutto il contenuto di una colonna su più righe. Blocco e a capo si impostano per vista.
- Descrizioni delle proprietà: la ⓘ accanto al nome di una proprietà dice a cosa serve; la descrizione compare al
  passaggio del mouse sull'intestazione della colonna e sulla proprietà nella pagina di una riga.
- I riquadri accettano qualsiasi icona: un clic sull'icona apre il selettore delle icone di pagina, con emoji, immagini
  caricate sul server, una nuova scheda **Icone** con circa 300 icone a tratto sobrie nel colore del testo del riquadro,
  o nessuna icona.
- Barre di scorrimento sottili, arrotondate e nei colori del tema, visibili quando il mouse è su ciò che scorre. Il mio
  account › Aspetto › Barre di scorrimento offre «Al passaggio del mouse» (predefinito), «Sempre visibili» o «Nascoste».
  Telefoni e tablet mantengono le loro.
- Lasciando il mouse su un link si vede dove porta: l'indirizzo di un link web, o la pagina (icona, titolo e pagine
  superiori) di un link a una pagina, con un pulsante per copiare l'indirizzo e, su una pagina modificabile, uno per
  modificare il link.

#### Changed

- L'intestazione della pagina resta in alto durante lo scorrimento (#135), anche sul computer: il percorso e i pulsanti
  della pagina non se ne vanno più con il contenuto.
- Le colonne casella sono larghe solo quanto la loro casella (#136), con solo l'icona nell'intestazione (il nome compare
  al passaggio del mouse) e caselle centrate. Le colonne con una larghezza già impostata la mantengono.
- I link prendono il colore del testo intorno, con una sottolineatura morbida, invece del blu acceso; i link alle pagine
  sottolineano solo il titolo.
- Attività e il suo widget della home elencano solo le attività previste: quelle con una data, una ripetizione o una
  menzione a te (o a uno dei tuoi gruppi). Una riga dice quante caselle sono lasciate fuori, e l'opzione **Tutte le
  caselle**, ricordata sul dispositivo, le mostra di nuovo tutte. `GET /api/tasks?planned=1` fa lo stesso per gli
  script.
- Riordinare le opzioni di una selezione o di uno stato: le maniglie sono sempre visibili, e l'opzione sollevata segue
  il puntatore mentre le altre si spostano, come le colonne delle tabelle. Un'opzione di stato può essere posata
  all'inizio o alla fine di qualsiasi categoria, anche vuota.
- La barra degli strumenti delle viste può mostrare solo le icone (togliere la spunta a «Mostra il nome degli strumenti»
  nel menu ⋯ della vista), e il pulsante «N nascoste» dell'intestazione di una tabella può essere tolto e poi rimesso
  dal menu Proprietà della vista.
- Un'app rimasta aperta durante l'aggiornamento del server (una scheda del browser, l'app desktop o Android) non può più
  modificare le pagine: chiede di essere ricaricata. Il suo editor più vecchio avrebbe eliminato i tipi di blocco che
  non conosce ancora. L'app desktop e il server con cui si sincronizza devono ora essere entrambi aggiornati: il più
  vecchio viene rifiutato, con un messaggio che dice quale.

#### Fixed

- Aprire una pagina con centinaia di blocchi di codice non blocca più l'editor (#137): ogni linguaggio viene caricato
  una sola volta per tutta la pagina, e un linguaggio che non si può scaricare (offline) non viene più richiesto
  all'infinito.
- La ricerca nel testo trova le parole di elenchi annidati, citazioni, celle di tabella e riquadri (#138): il loro testo
  era incollato a quello dei blocchi che contengono («Start» + «0001» dava «Start0001»). Le pagine esistenti vengono
  reindicizzate in background dopo l'aggiornamento.
- App Android: un server della rete locale (un NAS su 192.168.1.20:3000, per esempio) non rispondeva più su Android 17,
  anche se il browser del telefono lo raggiungeva. Android 17 chiede ora alle app il permesso Dispositivi nelle
  vicinanze (rete locale): l'app lo chiede al primo avvio.
- Indietro e Avanti (#131), ricaricare l'app o cambiare scheda nella barra delle schede mostrano una pagina dove l'avevi
  lasciata. Tornava in cima, o scorsa come la pagina che si lasciava. I link aprono sempre le pagine in cima.
- Il titolo di una pagina non perde più lettere con una connessione lenta: la risposta a un salvataggio precedente
  rimetteva il vecchio titolo sopra ciò che era stato digitato nel frattempo. Anche il titolo di una riga cambiato poco
  prima di chiudere il suo pannello laterale viene salvato.
- Chiudere una riga aperta accanto alla pagina non lascia più un passaggio nella cronologia: una sola pressione di
  Indietro lascia la pagina, invece di due.
- La barra laterale ricorda quali pagine sono espanse dopo un ricaricamento, e si espande fino alla pagina aperta da un
  link o dalla ricerca.
- Indietro e Avanti chiudono la finestra aperta sopra la pagina (ricerca, visualizzatore di immagini o PDF, conferma…),
  che restava sulla pagina successiva. Una nota rapida già iniziata resta aperta.
- Tornando su una pagina, si ritrovano le parole digitate nella ricerca delle sue viste di database. Una nuova visita
  riparte senza.

#### Security

- I moduli pubblici dei pulsanti eseguono solo i passaggi approvati. Un modulo agisce con i permessi della persona che
  ha creato il suo link; il link conserva ora un'impronta dei passaggi e delle domande approvati. Se qualcun altro li
  cambia, il modulo viene sospeso («Questo modulo non esiste o non è più aperto») finché una persona non riapprova i
  passaggi dalle impostazioni del pulsante; agisce allora con i permessi di quella persona. Salvare il proprio pulsante
  ne approva i passaggi, quindi per te non cambia nulla. Le impostazioni del link indicano con i permessi di chi vengono
  eseguite le risposte. Solo quella persona può togliere la password o la data di fine senza riapprovare i passaggi, e
  gli ospiti non possono più creare, approvare né eliminare il link pubblico di un modulo. I link esistenti approvano i
  passaggi attuali del loro pulsante al primo avvio dopo l'aggiornamento.
- Le pagine pubbliche e la galleria di modelli del server mostrano un blocco sincronizzato di un'altra pagina solo se
  tutte le persone che possono modificare la pagina pubblicata possono leggerlo. Altrimenti al suo posto compare «Nessun
  accesso a questo contenuto».
- Un invito non funziona più se il suo autore ha perso il diritto di crearlo (accesso alla pagina tolto, account
  disattivato, ruolo di amministratore tolto). Gli inviti in sospeso di un account disattivato o declassato vengono
  eliminati.
- Duplicare una riga, o crearla da un modello di riga, conserva i suoi collegamenti di relazione bidirezionale solo
  verso i database che puoi modificare.
- Un modello ricorrente o un'automazione non copia più un modello in una pagina che alcuni dei suoi editor non possono
  modificare: si ferma e li nomina, e una tale ricorrenza non può essere salvata.
- Nella modifica in tempo reale, una menzione è sempre attribuita a chi l'ha scritta, e non si può più impostare un
  promemoria per qualcun altro.
- Si consiglia di aggiornare.

## [6.2.5] - 2026-12-25

Whispmind 6.2.5 chiude alcuni modi di esaurire la memoria di un server piccolo, uno dei quali era aperto a chiunque
potesse raggiungere il server. Aggiorna presto. Non c'è nulla da preparare: non viene eseguita alcuna migrazione, e si
può tornare alla 6.2.4. I programmi che usano l'API o il server MCP incontrano nuovi limiti, che solo richieste molto
grandi raggiungono (vedi Security).

### Changed

- Aggiornamenti: la libreria MCP (@modelcontextprotocol/sdk) 1.32.3 e tauri-action 1.0.1, con cui si compilano le app
  desktop.

### Security

- Chiunque potesse raggiungere il server poteva esaurire la memoria di un server piccolo e fermarlo con una sola
  richiesta molto grande all'indirizzo di sincronizzazione dell'app desktop, senza un account. Ora l'accesso e il ruolo
  nello spazio vengono controllati prima di leggere una richiesta simile.
- Una sola richiesta al server MCP (`/mcp`) poteva avere lo stesso effetto su un server piccolo: con moltissime voci,
  con Markdown fatto di moltissimi blocchi minuscoli o con un elenco di molte chiamate. Serviva però un token valido
  (GHSA-46jr-4wx8-v453). Una richiesta contiene ora al massimo 30.000 voci, il suo Markdown produce al massimo 30.000
  blocchi e parti di testo, e un elenco di messaggi contiene al massimo una chiamata a uno strumento. La risposta a una
  più grande indica il limite (docs/MCP.md). Il limite del Markdown vale anche per l'API, ed è protetta anche la
  conversione di una proprietà tramite l'API, che richiedeva l'accesso.

## [6.2.4] - 2026-12-25

Whispmind 6.2.4 porta soprattutto correzioni di sicurezza. Dopo l'aggiornamento alcuni moduli pubblici sono chiusi
finché qualcuno non li pubblica di nuovo, alcune ripetizioni e routine che copiano un modello si fermano, e una pagina
pubblica può non mostrare più un blocco sincronizzato che si trova in un'altra pagina. Quando succede, e che cosa fare
allora, è descritto in Changed. Gli amministratori dovrebbero anche condividere di nuovo i modelli di tutto il server.

Al primo avvio la migrazione 0084 aggiunge una colonna e non cambia altro. Prima fai un backup della cartella dei dati,
come per ogni aggiornamento. Per tornare alla 6.2.3, ripristina quel backup. Anche senza, la 6.2.3 si avvia, ma i moduli
pubblici dei pulsanti eseguono allora di nuovo quello che il pulsante contiene in quel momento, anche quelli che erano
chiusi.

### Changed

- Dopo l'aggiornamento alcuni moduli pubblici sono chiusi finché qualcuno non li pubblica di nuovo: quelli dei pulsanti
  la cui pagina può essere modificata da persone che non possono modificare il database in cui il modulo aggiunge righe,
  e tutti quelli creati da ospiti, di pulsanti e di database. L'autore del modulo di un pulsante riceve una notifica.
  Apri le impostazioni del pulsante, o il **Modulo** del database, controllalo e pubblicalo lì; il suo indirizzo resta
  lo stesso (docs/BUTTONS.md). La migrazione 0084 aggiunge una colonna e non cambia altro.
- Dopo l'aggiornamento, una pagina pubblica, un mini-sito o un modello condiviso con tutto il server può non mostrare
  più un blocco sincronizzato che si trova in un'altra pagina. Succede quando qualcuno che può modificare la pagina
  pubblica non può leggere quell'altra pagina, o quando l'account di chi ha creato il link è disattivato. I visitatori
  vedono allora «Nessun accesso a questo contenuto». Nel primo caso, condividi la pagina in cui si trova il blocco, in
  lettura, con tutte le persone che possono modificare la pagina pubblica, e il blocco torna. Nel secondo, qualcuno che
  gestisce la pagina pubblica e può leggere l'altra cambia un'impostazione qualsiasi del link, anche riportandola poi
  com'era: il link diventa suo e mantiene il suo indirizzo. Non passa però a nessuno se la pagina mostra un blocco che
  l'account disattivato non poteva leggere; la guida dice che cosa fare in quel caso (docs/EDITOR.md).
- I modelli condivisi con tutto il server prima dell'aggiornamento mantengono la copia fatta allora, anche un blocco
  sincronizzato che ora verrebbe lasciato fuori. Come amministratore, apri la pagina del modello e premi **Aggiorna la
  copia condivisa**, oppure rimuovi il modello in Amministrazione › Modelli (docs/EDITOR.md).
- Una pagina o una riga creata da un modello, e la copia di una pagina o di una riga, ora lascia fuori un blocco
  sincronizzato di un'altra pagina quando qualcuno che può modificare l'originale non può né leggere quel blocco né
  modificare il luogo della copia. Al suo posto compare «Nessun accesso a questo contenuto». Le pagine create prima
  dell'aggiornamento mantengono questi blocchi: ricontrolla ciò che pubblichi (docs/EDITOR.md).
- I modelli che si ripetono (**Ripeti**) e le routine che creano pagine da un modello ora si fermano quando qualcuno può
  modificare quel modello, ma non il luogo in cui vanno le sue copie. Il loro proprietario riceve una notifica che dice
  di chi si tratta. Togli a quella persona il permesso di modificare il modello, oppure consentile di modificare anche
  quel luogo. In quel caso, una riga aggiunta da una routine, da un modulo pubblico, da uno script o dall'assistente IA
  nasce senza il modello predefinito del database (docs/ROUTINES.md). Il motivo per cui l'ultima esecuzione di una
  ripetizione non è riuscita lo vede ora solo chi l'ha impostata.
- Le persone menzionate in un modello vengono ora avvisate appena crei da esso una riga, o una pagina con sottopagine, e
  a tuo nome. Prima, per una riga e per le sottopagine, lo erano solo quando qualcuno ne cambiava il testo
  (docs/EDITOR.md).
- Il server non si avvia su una cartella dei dati di Nootion 6.3.0 o successiva che contiene blocchi rientrati sotto un
  altro blocco: Whispmind non li conosce ancora e il suo editor li eliminerebbe. Non cambia nulla nella cartella e dice
  nel suo registro di quali pagine si tratta e che cosa puoi fare (docs/DEPLOYMENT.md).

### Fixed

- Una pagina con molti blocchi di codice non blocca più la scheda del browser: 200 blocchi in uno stesso linguaggio la
  fermavano per circa 20 secondi. Quando i colori di un linguaggio non si potevano caricare, per esempio senza rete, la
  scheda poteva restare bloccata per sempre. Ora questi blocchi restano senza colori e li ricevono non appena il server
  è di nuovo raggiungibile.
- La sincronizzazione dell'app desktop non si ferma più per un intero spazio a causa di una sola vista. Uno spazio con
  una vista filtrata su una riga che era nel cestino, o eliminata definitivamente, non si poteva collegare, e appena una
  vista del genere veniva modificata, dello spazio non si sincronizzava più nulla. Ora la vista arriva e dice che il suo
  filtro non è disponibile, finché non ripristini la riga o cambi il filtro. Solo una vista filtrata su una riga di un
  altro spazio resta dove è stata creata; su un computer, il suo filtro va perso appena qualcuno modifica quella vista
  sul server (docs/DESKTOP.md).
- Quando annulli una pagina o una riga aggiunta dall'assistente, ora resta anche se qualcun altro ha spuntato una sua
  attività in **Attività**, o ha collegato la riga dall'altro lato di una relazione bidirezionale. Prima finiva nel
  cestino con ciò che quella persona aveva fatto.
- Il modulo pubblico di un database ora dice subito ai visitatori che non accetta più risposte quando chi l'ha
  pubblicato non può più modificare il database. Prima lo sapevano solo dopo averlo compilato.

### Security

- Un invito ora vale solo finché chi l'ha inviato può ancora invitare: un amministratore per un account, qualcuno che
  gestisce la pagina per un ospite. Nelle versioni precedenti un invito in sospeso restava valido fino a 7 giorni dopo
  che quella persona aveva perso il diritto. Disattivare un account, anche dalla directory aziendale (SCIM), rimuove i
  suoi inviti in sospeso; togliere il ruolo di amministratore rimuove quelli per gli account. Gli elenchi mostrano solo
  gli inviti validi.
- Il modulo pubblico di un pulsante ora esegue le domande e i passaggi pubblicati dal suo autore, e non più quello che
  il pulsante contiene in quel momento. Nelle versioni precedenti altre persone che potevano modificare la pagina
  potevano cambiare ciò che il modulo faceva con i permessi del suo autore. Ora la modifica di qualcun altro raggiunge i
  visitatori solo quando viene pubblicata: le impostazioni del pulsante dicono che è cambiato e offrono **Pubblica
  questa versione con i miei permessi**. Un modulo si ferma anche quando il suo autore non può più modificare la pagina,
  e solo il suo autore ne cambia la password e la data di fine.
- Gli ospiti non possono più pubblicare il modulo di un pulsante o di un database. Accettava, con i loro permessi,
  risposte da chiunque avesse il link. Le versioni precedenti sono interessate.
- Nell'indirizzo di un webhook, una risposta a un modulo pubblico, una cella compilata da un modulo pubblico, qualsiasi
  cella di un database compilato da un calendario o da un altro plugin e un valore dell'IA sono ora ciascuno una sola
  parte dell'indirizzo. Nelle versioni precedenti potevano portare a un altro indirizzo dello stesso server, anche
  tramite un invito inviato a un calendario sincronizzato. «a/b» arriva ora come «a%2Fb», una risposta con uno spazio
  non fa più fallire il passaggio, e un indirizzo intero non può più venire da un valore del genere. Questo vale anche
  quando un passaggio della stessa esecuzione ha prima salvato il valore in una cella. Quando il webhook è stato
  attivato da qualcuno senza account, un reindirizzamento a un altro server non viene seguito (docs/BUTTONS.md).
- Chi poteva modificare una pagina pubblicata poteva, in alcuni casi, pubblicarvi un blocco sincronizzato di una pagina
  a cui non aveva accesso, e così leggerlo. Lo stesso valeva per i modelli condivisi con tutto il server, e per le
  pagine e le righe che qualcun altro creava da un modello o copiava. Questi blocchi ora vengono lasciati fuori, come
  descritto in Changed. Le versioni precedenti sono interessate.
- Una menzione in una pagina viene ora annunciata a nome di chi l'ha scritta, e un promemoria su una data esiste solo
  per chi l'ha impostato. Nelle versioni precedenti, chi poteva modificare una pagina poteva far sembrare una menzione
  scritta da un'altra persona e impostare promemoria per gli altri. Una conseguenza: quando ripristini una versione
  precedente di una pagina, o fai tornare pagina un modello, tornano solo i tuoi promemoria.
- Chi poteva modificare un modello, ma non la pagina o il database in cui una ripetizione, una routine o un modulo
  pubblico lo copiava, poteva scriverci passando per il modello. Queste copie non vengono più fatte, come descritto in
  Changed. Le versioni precedenti sono interessate.
- Copiare una riga, o iniziarne una da un modello, non cambia più le righe collegate di un database che non puoi
  modificare. La relazione bidirezionale resta vuota nella copia.
- Una proprietà impostata su **Nascondi sempre** ora resta nascosta quando cambia tipo. Prima, i suoi valori si potevano
  allora leggere nelle pagine pubbliche delle righe.
- La sincronizzazione dell'app desktop non può più indicare un'altra persona come chi ha aggiunto un file o risolto un
  thread di commenti.

## [6.2.3] - 2026-12-25

Whispmind 6.2.3 contiene modifiche proprie. L'assistente IA risponde in fretta e fa ciò che gli chiedi, e ciò che ha
modificato si può annullare. Nell'app per Android puoi parlargli con il riconoscimento vocale e le voci del dispositivo
stesso, anche su un server senza certificato. Alcune librerie sono aggiornate, una per chiudere una falla che permetteva
di impedire al server di rispondere per alcuni secondi.

Al primo avvio la migrazione 0083 aggiunge due colonne e sei tabelle e non cambia altro. Prima fai un backup della
cartella dei dati, come per ogni aggiornamento. Per tornare alla 6.2.2, ripristina quel backup. Anche senza, la 6.2.2 si
avvia e non tocca ciò che è stato aggiunto, ma prende per esecuzioni le risposte rapide che hanno modificato qualcosa,
quindi il lavoro a passaggi può essere rifiutato per un giorno al massimo.

### Added

- La chat dell'assistente risponde subito e fa ciò che chiedi. **Rapida** è la prima scelta sopra il campo, e quella
  usata finché non ne scegli un'altra: «Aggiungi latte e pane alla lista della spesa» o «Sposta il dentista a venerdì
  alle 15» è un breve scambio. Sotto la risposta una scheda dice che cosa è stato modificato, con un link al posto, il
  valore precedente e quello nuovo di una cella, e **Annulla**, poi **Ripeti**. All'inizio ogni modifica aspetta
  **Applica**. Con «Applicare subito le modifiche dell'assistente», nelle impostazioni della chat e in Il mio account ›
  Attività dell'IA, la maggior parte viene fatta senza; quelle che aspettano comunque dicono perché. Il mio account ›
  Attività dell'IA elenca le modifiche degli ultimi 30 giorni, anche quelle del lavoro a passaggi, e permette di
  annullarle una per una. Nella chat vocale, di' «annulla» (docs/AI_ASSISTANT.md).
- Ciò che l'assistente ha modificato per te si può annullare per 30 giorni e poi ripetere una volta, anche le modifiche
  suggerite dal lavoro a passaggi: le nuove pagine e righe vanno nel cestino, le celle riprendono il valore di prima, il
  testo aggiunto viene tolto dalla pagina e ciò che era finito nel cestino torna. Ciò che qualcun altro ha cambiato nel
  frattempo resta com'è, e viene nominato. Lo stesso vale per una nuova pagina o riga che altri hanno modificato,
  commentato o ampliato, a meno che tu non scelga **Sposta comunque nel cestino**. La migrazione 0083 aggiunge una
  colonna alle modifiche suggerite, una agli account e sei piccole tabelle, e non cambia altro.
- Anche quando le modifiche vengono fatte subito, alcune aspettano un clic: più di 20 righe o 5 modifiche in una
  risposta, il cestino, i modelli, i posti raggiunti da un ospite o da un link pubblico, le modifiche che avviserebbero
  qualcun altro, avvierebbero una routine che fa più che compilare la stessa riga o arriverebbero in un calendario
  sincronizzato, e ogni modifica di una risposta per cui l'assistente ha letto qualcosa che possono aver scritto altri.
  Una modifica viene fatta subito solo dove nessuno oltre a te può leggerla, o in uno spazio di cui ti fidi. Puoi
  fidarti di uno spazio, con una casella per ciascuno accanto all'impostazione: ciò che vi si trova non fa più attendere
  nessuna modifica, e chi vi scrive può provocarne una, che puoi annullare. Ciò che viene da fuori fa sempre attendere:
  il testo di un ospite, le risposte a un modulo pubblico, un calendario, un file importato, il web. Per le modifiche,
  le esecuzioni di IA devono essere consentite in Amministrazione › IA; altrimenti una risposta rapida si limita a
  rispondere.
- L'assistente può suggerire di spostare una riga o una pagina nel cestino. Non lo fa mai senza il tuo clic.
- Ogni risposta della chat dell'assistente può essere letta ad alta voce, anche quelle vecchie: il pulsante con
  l'altoparlante accanto a **Copia** avvia e ferma la lettura. Usa la voce della chat vocale, e funziona senza microfono
  e senza HTTPS ovunque il servizio vocale o il tuo dispositivo abbia una voce per la tua lingua.
- Parla con l'assistente nell'app per Android, gratis e anche senza HTTPS. La chat vocale, il comando vocale e le
  risposte lette ad alta voce usano il riconoscimento vocale e le voci del dispositivo stesso, anche su un server aperto
  con `http://` o con un certificato tuo. Serve l'app di questa versione. La chat vocale e il comando vocale hanno
  bisogno anche dell'opzione **Usare il riconoscimento vocale del browser o del dispositivo** nelle impostazioni
  dell'assistente IA: prima si chiamava **Usare il riconoscimento vocale del browser** e, dove è attiva, ora vale anche
  per l'app per Android. Se il dispositivo ha un riconoscimento proprio per la tua lingua (da Android 13), ciò che dici
  non lo lascia. Altrimenti il servizio di riconoscimento del dispositivo, spesso quello di Google, può elaborarlo sui
  propri server, e te lo si dice una volta prima del primo uso. Un servizio vocale configurato si usa come prima
  (docs/DESKTOP.md).

### Changed

- Con una risposta rapida, il modello riceve più della pagina aperta: fino a 60 righe vicine nel tempo, ancora da fare o
  che corrispondono alle tue parole, e i nomi e le colonne di al massimo 8 database, il tutto solo per quanto puoi
  leggerlo. **Risposta diretta** invia le stesse cose di prima (docs/AI_ASSISTANT.md).
- **Detta**, nella chat dell'assistente, ora si chiama **Comando vocale** ed è più facile da usare: premi il microfono
  per parlare e premilo di nuovo per terminare, oppure tienilo premuto mentre parli. Una riga sopra il campo dice «Parla
  ora» e, con un servizio vocale o nell'app per Android, mostra il volume della tua voce. Poi il testo resta nel campo,
  con il cursore alla fine, e **Invia** è in evidenza, così puoi prima rileggerlo. Nulla viene inviato da solo. Su un
  touchscreen il pulsante è più grande.
- L'immagine del server e il server locale dell'app desktop girano su Node 26.15.1 (prima 26.15.0). Con questo
  l'immagine passa ad Alpine 3.25 e a Tesseract 5.5.5, il programma che legge il testo in immagini e scansioni.
- Librerie aggiornate, tra cui quelle per la modifica in tempo reale, le passkey, le e-mail e l'importazione di HTML, e
  Tauri 2.13.1 nell'app desktop. Una pagina web importata con HTML difettoso può risultare leggermente diversa, più
  vicina a ciò che mostra un browser, e i colori nei blocchi di codice possono cambiare un po'.

### Fixed

- Quando la connessione si interrompe mentre la chat dell'assistente risponde, la chat lo dice e chiede al server che
  cosa è stato della tua domanda: poi mostra la risposta con le sue modifiche, o dice che non è stato modificato nulla.
  Prima mostrava un messaggio tecnico del browser, o la tua domanda senza risposta. **Riprova** non fa la stessa cosa
  due volte.
- Su un tablet, e su qualsiasi altro schermo touch, ogni pulsante della chat dell'assistente è abbastanza grande per un
  dito. Su un telefono, la parte alta della chat lascia spazio al titolo della conversazione.
- Un amministratore non vede più la chiave del servizio di IA o del servizio vocale in un messaggio d'errore quando il
  servizio la ripete: al suo posto ci sono dei puntini.
- Su un telefono, il segno di un'altra persona su una pagina compatta, o un avviso sulla connessione, non copre più la
  fine del titolo della pagina.
- Dopo aver aperto un link pubblico, un modulo o la pagina in cui si consentono le app, e dopo una breve assenza del
  server, la chat vocale non dice più che il browser nega il microfono finché la pagina non viene ricaricata.
- Un browser che non può registrare non mostra più i pulsanti per parlare con un servizio vocale. Diceva che la pagina
  doveva essere aperta con HTTPS, e non era quello il motivo.
- Con l'app desktop, il testo che è stato solo eliminato da una pagina di uno spazio sincronizzato ora scompare anche
  dall'altra parte. Restava lì finché non si aggiungeva qualcosa alla pagina. Alla prima sincronizzazione dopo
  l'aggiornamento dell'app e del server, le pagine che per questo sono diverse tornano uguali: ciò che è stato eliminato
  da una delle due parti scompare da entrambe e, dove si vedeva ancora, lo conserva la cronologia della pagina
  (docs/DESKTOP.md).

### Security

- Chi poteva raggiungere il server, anche senza account, poteva impedirgli di rispondere per alcuni secondi con messaggi
  costruiti apposta per la modifica in tempo reale. La libreria che li riceve è aggiornata a una versione che lo
  impedisce (ws 8.23.4). L'attacco funziona con una connessione diretta al server, per esempio dalla stessa rete. Le
  versioni precedenti sono interessate: aggiorna presto.

## [6.2.2] - 2026-12-24

Whispmind 6.2.2 contiene modifiche proprie: pagine che mostrano di più sullo schermo e la conversazione a voce con
l'assistente IA. Al primo avvio la migrazione 0082 aggiunge una colonna alle pagine e non cambia altro. Prima fai un
backup della cartella dei dati, come per ogni aggiornamento.

### Added

- Pagine compatte: «Compatta», nel menu di una pagina (⋯) e nella tavolozza dei comandi, mette l'icona e il titolo su
  una sola riga e dimezza circa lo spazio tra blocchi, titoli e colonne. Le cifre, le righe di database, i prossimi
  eventi, i grafici e le attività occupano lì meno altezza. L'impostazione resta con la pagina, vale per chiunque la
  apra ed è disattivata nelle pagine che hai già. In una pagina così l'icona o la copertina si aggiunge dal menu della
  pagina, «Prossimi eventi» mostra i primi cinque e gli altri con un tocco, e su un tablet in verticale tre o quattro
  colonne si dispongono a due a due.
- Puoi parlare con l'assistente IA. **Chat vocale**, nella sua chat, ascolta, invia ciò che hai detto quando fai una
  pausa e legge la risposta ad alta voce; **Detta** scrive ciò che dici nel campo della domanda. Tutto ciò che viene
  detto è un messaggio normale, e nulla di ciò che viene detto applica una modifica. Compaiono quando un amministratore
  indica l'indirizzo di un servizio vocale (qualsiasi con l'API audio di OpenAI, anche uno proprio) o consente il
  riconoscimento vocale del browser, in Amministrazione › Plugin › Assistente IA. Serve HTTPS. Whispmind non conserva
  alcuna registrazione (docs/AI_ASSISTANT.md). Funzionano anche nelle app di questa versione per Android, macOS e
  Windows; quella per Linux non riceve il microfono: lì usa il browser.

### Changed

- Il modello «Centro di pianificazione» sta senza scorrere sullo schermo di un tablet in orizzontale. Usa la larghezza
  intera ed è compatto: quattro cifre su una riga, poi affiancati le attività in scadenza, i prossimi eventi e i
  pagamenti aperti, quindi le nuove idee accanto ai pagamenti per categoria, e i link su una riga. Il testo di benvenuto
  è ora nella pagina «Per iniziare». Un centro che hai già resta com'è.
- App Android: quando non si apre un server il cui certificato proviene da un'autorità che l'app non conosce, la
  schermata di caricamento ora nomina per primo il certificato e dice che cosa fare: installare il certificato di
  quell'autorità come «certificato CA» nelle impostazioni di Android, tornare e scegliere di nuovo il server. Per un
  server salvato con una versione precedente vale non appena lo salvi di nuovo (docs/DESKTOP.md).

### Fixed

- Il nome di una cifra (blocco «Valore») non è più tagliato dal suo pulsante delle impostazioni. Finisce con «…» prima
  del pulsante e, su uno schermo touch, può occupare una seconda riga.
- In una colonna stretta l'intestazione di «Prossimi eventi» resta su una riga e non spinge più il suo elenco sotto
  quelli vicini: prima si accorcia «Prossimi 14 giorni», e solo dopo il nome.
- In un elenco di righe di database i valori stanno accanto al nome ovunque ci sia spazio. Finora, in una colonna
  stretta, andavano sotto anche quando erano corti.

## [6.2.1] - 2026-12-24

Whispmind 6.2.1 contiene modifiche proprie e ciò che è utile qui di due modifiche fatte da Nootion dopo la sua 6.2.0.
Non c'è nulla da preparare: non viene eseguita alcuna migrazione, e si può tornare alla 6.2.0. Cambia un'abitudine: un
numero scritto come «1.234» viene ora letto come l'app scrive i numeri nella tua lingua (vedi «Modificato»).

### Added

- La barra laterale si espande fino alla pagina che apri, anche quando ci arrivi dalla ricerca, da un link o con il
  tasto Indietro del browser. Le pagine che espandi tu lì restano espanse sul dispositivo, anche dopo un ricaricamento,
  finché non esci.

### Changed

- Quando uno stesso salvataggio di una pagina porta molte nuove menzioni di te, ricevi al massimo 30 notifiche sui tuoi
  dispositivi e al massimo 30 e-mail. La pagina Notifiche mostra queste menzioni come prima.
- I numeri che scrivi in una cella, in un filtro o in un modulo vengono letti come l'app li scrive nella tua lingua: in
  italiano «1.234» è ora 1234 e non più 1,234, e «1.234,5» non viene più rifiutato. Finché un solo segno viene letto
  come separatore delle migliaia, il campo mostra come interpreta il testo: «= 1234». Un modulo pubblico segue la lingua
  di chi lo compila. Le importazioni e l'API leggono i numeri come prima (docs/DATABASES.md).

### Fixed

- Quando qualcosa davanti al server, come la pagina di accesso di un proxy, risponde al suo posto con una pagina
  propria, ciò che si scrive in una tabella non va più perso senza una parola. Ora l'app dice di essere offline e
  conserva la modifica finché il server non risponde. Anche la copia per l'uso offline resta com'era.
- I titoli e le celle modificati offline non vanno più persi se vengono modificati ancora mentre sono in corso di invio,
  né se nel frattempo la sessione è terminata, anche quella di un proxy davanti al server. In quel caso attendono nel
  browser finché la stessa persona non accede di nuovo.
- Una pagina ricaricata mentre il server non è raggiungibile, per esempio durante un riavvio, non finisce più sulla
  pagina di accesso. L'app dice che il server non è raggiungibile e apre la pagina da sola appena il server è di nuovo
  disponibile.
- L'uscita e l'eliminazione di un account vengono ora completate anche quando è andata persa per strada solo la risposta
  del server: l'app chiede se la sessione è terminata e poi rimuove ciò che conservava sul dispositivo. Prima diceva che
  serviva una connessione, e i testi delle pagine restavano sul dispositivo. Inoltre l'uscita attende fino a tre secondi
  le modifiche ancora in corso di salvataggio.
- Una scheda con un database o con la pagina «Attività» passa ora anch'essa alla pagina di accesso quando la persona
  esce in un'altra scheda. Prima restava aperta con «Database non trovato o non condiviso» o con le vecchie attività. E
  quando un proxy ha risposto con un errore durante un riavvio del server, la barra laterale segue di nuovo le modifiche
  degli altri senza dover ricaricare la pagina.
- Una pagina aperta si ricollega entro circa dieci secondi quando il server è di nuovo disponibile, e subito quando il
  browser torna online. Prima poteva continuare a mostrare «Offline» fino a mezzo minuto.
- Con un'immagine, un PDF, la cronologia della pagina, la ricerca, la galleria di modelli o una nota rapida vuota
  aperti, il tasto Indietro del browser chiude solo quello, e la pagina resta. Prima Indietro lasciava la pagina: un PDF
  e la cronologia della pagina se ne andavano con lei, e gli altri restavano aperti sulla pagina precedente.
- Quando torni a un database con Indietro o Avanti nel browser, le parole che avevi cercato nella sua vista ci sono di
  nuovo, con le righe trovate. Prima la ricerca era sparita, e la pagina si trovava in un punto qualsiasi dell'elenco
  completo. Dopo un ricaricamento il campo resta vuoto.
- Con le schede delle pagine aperte attive, una scheda scelta di nuovo mostra la sua pagina dove l'avevi lasciata,
  finché l'app non viene ricaricata. Prima si apriva sempre dall'inizio.
- Il menu «/» trova ora i blocchi database, vista collegata, blocco sincronizzato, indice e righe di database anche con
  i nomi che l'app dà loro nella tua lingua, e non solo in inglese.
- Le lettere scritte nel titolo di una pagina, anche nel pannello laterale di una riga, o nella descrizione di un
  database non vanno più perse quando il server risponde lentamente, né quando chiudi il pannello o la scheda subito
  dopo aver scritto. Se il server rifiuta un testo del genere, l'app dice perché e mostra di nuovo quello salvato; prima
  il campo continuava a mostrare un testo che non era salvato. Un titolo ora si ferma ai 500 caratteri accettati dal
  server, e il blocco messo da qualcun altro non sparisce più dallo schermo mentre scrivi.
- Quando svuoti il titolo di una pagina e continui a scrivere nel testo, il cursore resta lì. Prima tornava nel titolo a
  metà di una parola, e il resto della frase diventava il titolo.
- L'intestazione di un database dentro una pagina segue quando il database viene rinominato altrove. Prima mostrava
  ancora il vecchio nome, e bastava farci clic e uscire perché il database tornasse a chiamarsi così. Se un nuovo nome
  non può essere salvato, ora l'app lo dice.
- Quando un file non può essere caricato perché il server non è raggiungibile, l'app lo dice nella tua lingua: per i
  file di una pagina, le importazioni, i modelli, le icone, le foto, il logo, i caratteri e i plugin. Prima compariva un
  messaggio del browser in inglese oppure «Errore 0», e dopo il rifiuto di un proxy a volte un testo per programmatori.
- Ciò che stai scrivendo in una cella viene ora salvato quando la scheda viene chiusa o ricaricata, in una tabella e
  nella pagina di una riga. Prima andava perso nella maggior parte dei browser. Con Esc si annulla come prima.
- Se modifichi una cella più volte di seguito, l'ultima modifica non va più persa quando la scheda viene chiusa mentre
  la precedente è ancora in corso di salvataggio. E una modifica ancora in attesa quando la tua sessione termina non
  viene più inviata una volta che un'altra persona ha effettuato l'accesso.
- Ciò che scrivi nel menu di una vista, di una colonna o di un filtro, come un nuovo nome, viene ora salvato quando fai
  clic fuori dal menu. Prima andava spesso perso senza una parola. Con Esc si annulla come prima. E un nome che lì non
  hai toccato non sostituisce più quello dato nel frattempo da un'altra persona. Il tasto Invio che conclude una parola
  scritta con un metodo di immissione (giapponese, cinese, coreano) non salva più troppo presto il nuovo nome di una
  vista o di una colonna.
- In una tabella raggruppata, il gruppo successivo e «Mostra altro» ci sono ora anche quando i gruppi precedenti hanno
  esattamente tante righe quante ne vengono mostrate all'inizio (100, su un telefono 50). Prima la tabella sembrava
  finire lì.
- Quando Tab porta fuori dal menu aperto di una cella, oltre la fine della pagina e di nuovo dall'inizio fino a un'altra
  cella, quel menu ora si chiude. Prima restava aperto, e la cella successiva ne apriva un secondo.
- Quando qualcuno elimina una riga mentre la stai modificando, il messaggio dice ora che la riga è stata eliminata o che
  non puoi più modificarla, e che ciò che hai inserito non è stato salvato. Prima diceva solo «Non trovato.»
- L'esportazione di una pagina o di uno spazio, e il grafo, contengono ora anche ciò che è stato scritto negli ultimi
  secondi. Finora quelle parole, e i link tra di esse, potevano mancare.

### Security

- Salvare, leggere ed esportare pagine con moltissimi contenuti richiede ora al server solo una frazione del tempo.
  Nelle versioni precedenti, chi poteva modificare una pagina poteva rallentare il server per tutti con una pagina
  simile.

## [6.2.0] - 2026-12-24

Whispmind 6.2.0 contiene le versioni di Nootion fino alla 6.2.0 insieme a modifiche proprie, riportate per prime qui
sotto. Le note di Nootion per la sua 6.2.0 seguono sotto un titolo a parte, così come Nootion le ha scritte. Tre cose
che descrivono sono diverse qui: le celle non si possono riempire trascinando; un'opzione di stato spostata nell'elenco
mantiene la sua categoria; e Tab si ferma a ogni cella modificabile e a ogni link e pulsante di una tabella, non una
sola volta per l'intera tabella. I numeri come (#125) sono quelli del tracker delle segnalazioni di Nootion.

Cosa sapere prima di aggiornare: fai un backup della cartella dei dati. Le migrazioni da 0077 a 0081 vengono eseguite al
primo avvio. Le prime quattro aggiungono solo colonne, indici e tabelle; la 0081 ricostruisce la tabella delle
automazioni, perché una possa appartenere a una persona invece che a un database. I dati esistenti restano come sono. Le
automazioni si chiamano ora routine, e alcune loro regole sono cambiate: vedi l'inizio di «Modificato». Un pulsante o
una routine con un passaggio che prende un valore da un altro database ora non riesce se tutti quelli che possono aprire
il posto in cui scrive non possono aprire anche quel database: condividilo prima con loro. Le esecuzioni di IA (lavoro a
passaggi), l'IA nelle routine e le ricerche sul web sono disattivate finché un amministratore non le attiva. Due novità
dell'assistente IA sono attive: le conversazioni vengono ora conservate sul server, e alle domande su Whispmind risponde
una guida integrata («Conservare le conversazioni» e «Guida a Whispmind» nelle impostazioni del plugin). I modelli
Claude possono rispondere più lentamente e costare più di prima se non scegli un impegno (vedi «Modificato»). Il single
sign-on legge ora l'indirizzo di una persona solo dal claim `email`: controlla prima di aggiornare che il tuo provider
lo invii, altrimenti il primo accesso di una persona tramite il provider viene rifiutato, anche per gli account creati
tramite SCIM o su invito. I collegamenti creati prima dell'aggiornamento restano: controlla quindi il registro attività
se presso il tuo provider ognuno può scegliere il proprio nome di accesso (vedi «Sicurezza»). Le app collegate, e i
computer la cui app desktop è collegata a un server, rimasti 90 giorni senza attività vanno collegati di nuovo.

### Added

- Routine, una pagina per ciò che Whispmind fa da solo, nella barra laterale e nella tavolozza dei comandi. Elenca le
  tue, con la prossima esecuzione di ognuna e l'esito dell'ultima; ciò che va controllato viene per primo. Una routine
  non ha più bisogno di un database: una tua viene eseguita a orari fissi o a mano, e nessun altro la vede, nemmeno gli
  amministratori. «Nuova routine» offre inizi già pronti, come un promemoria prima di una data o un messaggio quando è
  prevista pioggia (docs/ROUTINES.md).
- Un'attività a parole per l'IA, appena un amministratore consente l'IA nelle routine. Scegli tu cosa può leggere: fino
  a 5 pagine, con le loro sottopagine se vuoi, fino a 3 database o una vista di ognuno, il web, o tutto ciò che puoi
  leggere. Il risultato va in un database come nuove righe, alla fine di una pagina, ogni volta su una nuova pagina, o
  solo in un messaggio per te. La cronologia dice quante fonti sono state lette solo in parte o non è stato possibile
  leggere. Finché l'IA nelle routine è disattivata, una routine che ha bisogno dell'IA lo dice, nell'elenco e quando la
  apri.
- «Chiedimi prima»: il risultato dell'IA di una routine aspetta nella sua cronologia finché non lo applichi o lo scarti,
  per 14 giorni, e viene mostrato per intero prima di essere applicato: tutto il testo, o ogni cella di ogni nuova riga.
  Le impostazioni di una routine dicono quando un risultato è in attesa e portano lì, come anche il suo stato
  nell'elenco, e salvare una modifica che scarterebbe un risultato in attesa chiede prima conferma.
- «Prova una volta» per un messaggio o un'attività: una prova non cambia nulla da sola e avvisa solo te, anche mentre la
  routine è disattivata. Per una routine sulle righe prende la riga che indichi, l'ultima modificata o quella con la
  data più vicina.
- Le routine possono essere eseguite solo a mano, o ogni volta che una riga cambia, in qualsiasi colonna o in un massimo
  di 10 scelte da te. Nell'API sono gli attivatori `manual` e `row_changed`.
- `{{result}}` nel messaggio di una routine dice che cosa ha scritto l'esecuzione e dove, per esempio «3 nuove righe in
  Idee». Il messaggio che segue un'attività può essere inviato solo quando è stato aggiunto qualcosa, e una routine
  senza database può avvisare persone scelte per nome.
- La cronologia di una routine elenca le sue ultime 20 esecuzioni, con ciò che ognuna ha fatto, in numeri: righe
  aggiunte, pagine create o ampliate, persone avvisate e persone lasciate fuori. Premendo la riga di un'esecuzione con
  un passaggio di IA, il proprietario vede che cosa ha fatto l'IA.
- Ricevi un avviso, una volta sola, quando una routine è stata saltata tre volte di seguito perché le richieste all'IA
  sono esaurite, l'IA è disattivata, o il servizio di IA o le previsioni non erano disponibili. Quando una routine viene
  messa in pausa e il suo proprietario non può più eseguirla, vengono avvisate le persone con accesso completo al suo
  database, perché qualcuno la prenda in carico o la elimini.
- Il proprietario della routine di un database sceglie chi può modificarla: solo lui, o tutti quelli che possono
  modificare il database.
- API: `GET` e `POST /api/automations` per le proprie, `GET /api/automations/:id`, `GET /api/automations/:id/holds`, e
  `POST /api/automations/:id/runs/:runId/apply` e `…/dismiss` per i risultati in attesa. Non sono aperte ai token API.
  Le automazioni hanno `access` e, nell'elenco, `usesAi` (uno dei loro passaggi interroga un'IA), le loro esecuzioni
  `outcome` (docs/API.md).
- «Centro di pianificazione», un modello già pronto in Lavoro e in Personale, in tutte e cinque le lingue: attività,
  pagamenti, appuntamenti, e idee ed eventi, con un cruscotto e una pagina per iniziare. Le sue routine ricordano
  scadenze, pagamenti dovuti e appuntamenti, avvisano le persone a cui viene affidata un'attività, annotano la data di
  pagamento e aggiungono il pagamento successivo quando si ripete. Il riepilogo settimanale e due routine che
  interrogano l'IA arrivano disattivati (docs/EDITOR.md).
- Promemoria senza una data in una pagina: aggiungine uno su qualsiasi pagina che puoi leggere, o su una nuova nota
  nella tua posta in arrivo, con «Nuovo promemoria» nella pagina Notifiche, «Ricordami questa pagina…» nei menu di una
  pagina e nella tavolozza dei comandi, o un orario nell'acquisizione rapida. «Più tardi» rimanda qualsiasi promemoria,
  fino a un anno. Ogni persona può averne 500 propri non ancora completati. Le route sono `POST`, `PATCH` e
  `DELETE /api/reminders` e `POST /api/reminders/:id/snooze`, non per i token API (docs/EDITOR.md, docs/API.md).
- Scegli la pagina o il database con cui si apre Whispmind: «Usa come mia pagina iniziale» nei menu di una pagina o
  nella tavolozza dei comandi, e «Torna alla mia home personale» per tornare indietro. Se quella pagina è nel cestino o
  non è più condivisa con te, si apre la tua home personale. Gli ospiti non hanno una pagina iniziale.
- Pulsanti e routine hanno due nuovi passaggi. «Avvisa persone» avvisa le persone di una colonna Persona, persone scelte
  o il proprietario della routine, se possono vedere la pagina: nell'elenco delle notifiche, sui loro dispositivi e per
  e-mail, o, con «In silenzio», solo nell'elenco. Una persona riceve al massimo 30 avvisi di questo tipo all'ora, un
  passaggio avvisa al massimo 20 persone, e solo i membri che hanno effettuato l'accesso nell'app possono configurarlo.
  «Aggiungi a una pagina» aggiunge testo Markdown alla fine di una pagina scelta o di quella attuale (docs/BUTTONS.md).
- L'elenco delle notifiche contiene questi avvisi, con un titolo e un link alla loro pagina, accanto a menzioni e
  risposte. Un avviso più recente sulla stessa cosa sostituisce il precedente, e «Ricordamelo più tardi» trasforma in
  promemoria una voce che riguarda una pagina. Gli avvisi letti spariscono dopo 90 giorni, e ne vengono conservati al
  massimo 500 per persona. Il mio account ha una scelta per le e-mail che li riguarda, attiva di default, anche per gli
  account esistenti.
- Le routine possono scattare prima di una data: minuti, ore, giorni o settimane, fino a un anno, a un'ora scelta del
  giorno per le date senza orario (09:00 di default). «Ricorda prima…» nel menu di una colonna di date configura un
  promemoria di questo tipo in un modulo breve.
- Le routine possono essere eseguite quando una riga viene rimossa (spostata nel cestino, anche dalla sincronizzazione
  di un calendario). I loro passaggi leggono la riga com'era. La richiesta che rimuove la riga risponde quando hanno
  finito, o dopo 2 secondi.
- Le routine possono avere fino a cinque condizioni «Solo se», sulla riga o sulle previsioni del tempo in un luogo (una
  volta che un amministratore ha attivato il meteo), e possono contare solo le modifiche fatte da persone, moduli,
  servizi collegati, agenti (token API e MCP) o pianificazioni.
- Le routine possono avere un proprio fuso orario. I passaggi possono leggere `{{row.<column id>}}` e, con una
  condizione meteo, `{{weather.summary}}`, `{{weather.max}}` e altre. Le pianificazioni e i modelli che si ripetono
  offrono «Ogni trimestre» e «Ogni anno».
- «Esegui ora» per le routine a orari fissi o solo a mano, e «Ripeti» per un'esecuzione non riuscita o saltata
  (`POST /api/automations/:id/run`, 6 al minuto, non per i token API; risponde con l'automazione e, in `run`,
  l'esecuzione avviata, `{ "id" }` o `null`). Entrambe sono riservate alla persona a nome della quale viene eseguita la
  routine.
- Le colonne possono avere un valore predefinito per le nuove righe: un valore per le colonne di testo, numero, valuta,
  percentuale, selezione, selezione multipla, stato, casella, link, e-mail e telefono, la persona che aggiunge la riga
  per le colonne Persona, oggi o fino a 365 giorni dopo per le colonne di date. Riempie anche le righe aggiunte da
  moduli, pulsanti, routine, modelli che si ripetono, API, MCP e plugin, ma non quelle delle importazioni CSV e Notion
  né della sincronizzazione desktop. Un valore indicato, o uno del modello di riga, ha la precedenza. Una colonna che
  deve essere unica non può averne uno (400 `default_unique`; docs/DATABASES.md).
- I modelli, i file di modello e le copie di pagine portano con sé le routine dei loro database che la persona che fa la
  copia può modificare. Vengono aggiunte in pausa e appartengono a quella persona; solo un modello già pronto usato
  nell'app lascia attive quelle che attiva, tranne quelle con un passaggio di IA. La galleria dice quante sono state
  aggiunte in pausa e quante sono rimaste indietro. Quelle portate da un ospite possono essere prese in carico da un
  membro che può modificare il database. `POST /api/gallery/use` e `POST /api/gallery/import` accettano una `timeZone`
  per le loro pianificazioni e rispondono quante automazioni sono state aggiunte (`added`), messe in pausa (`paused`) e
  lasciate indietro (`left`); la prima accetta anche `automations: "paused"`.
- Il blocco Righe di database può mostrare fino a tre colonne in più dopo il titolo di ogni riga (`properties` negli
  strumenti e nell'API dei widget dei cruscotti).
- In una tabella, le frecce vanno di cella in cella, con Ctrl o Cmd fino al bordo della tabella, e Inizio e Fine alla
  prima e all'ultima cella della riga. Invio o F2 modifica una cella; poi Invio salva ed Esc ripristina il valore di
  prima. Ciò che scrivi su una cella di titolo, testo, numero, valuta, percentuale, link, e-mail o telefono ne
  sostituisce il valore, e una volta salvato non si può annullare; su una cella di selezione, selezione multipla o
  stato, cerca tra le sue opzioni. Spazio o Invio spunta una casella e preme un pulsante (docs/DATABASES.md).
- Un campo di ricerca, dietro la lente nella barra sopra un database, filtra le righe della vista mentre scrivi, in
  aggiunta ai suoi filtri e ordinamenti e in ogni layout. Cerca nel titolo, nelle colonne di testo, link, e-mail e
  telefono e nei nomi delle opzioni scelte, anche nelle colonne che la vista nasconde; ogni parola deve essere trovata,
  senza badare a maiuscole e accenti. In una vista collegata con un limite di righe la ricerca riguarda tutte le righe.
  Non viene salvata con la vista, e nessun altro la vede. Sui telefoni la lente sta accanto a «Filtra» e «Ordina»; le
  pagine pubbliche non hanno un campo di ricerca (docs/DATABASES.md).
- Le opzioni di una colonna di selezione, selezione multipla o stato si possono mettere in ordine: con le frecce nelle
  impostazioni della colonna, anche sul telefono, o trascinandole con il mouse, lì e nel menu delle opzioni di una
  cella. L'ordine è lo stesso per tutti e si ritrova nei menu delle celle, nei gruppi di bacheche e tabelle, nei filtri
  e nei grafici. Ogni cella mantiene la sua opzione, e un'opzione di stato si sposta all'interno della sua categoria
  (docs/DATABASES.md).
- Calendario CalDAV 1.2.1: un calendario può essere seguito tramite il suo indirizzo (un link .ics), in sola lettura e
  senza account CalDAV. Viene letto ogni 15 minuti in un database: un nuovo evento diventa una riga, uno modificato la
  aggiorna, e uno rimosso o annullato la manda nel cestino. L'indirizzo è conservato cifrato. L'impostazione «Consenti
  server della rete locale» decide ora anche se le persone possono inserire indirizzi di questo tipo sulla rete locale o
  in semplice `http://` (docs/CALDAV.md).
- Assistente IA 1.12.2: le conversazioni vengono conservate sul server, visibili solo al loro autore, e possono essere
  riprese su qualsiasi dispositivo in «Cronologia», dove si possono rinominare ed eliminare. Una conversazione su una
  pagina è nascosta finché il suo autore non può leggere la pagina, e viene eliminata con la pagina. Gli amministratori
  possono disattivarlo («Conservare le conversazioni») o far eliminare quelle vecchie («Eliminare le conversazioni dopo
  (giorni)»; docs/AI_ASSISTANT.md).
- Assistente IA: la chat si apre in ogni schermata, database compresi, e può essere allargata o riempire la finestra. Le
  risposte, anche quelle del menu della selezione, vengono mostrate come testo formattato con tabelle e codice, e un
  link a un altro sito chiede prima di aprirsi. Una risposta continua a essere scritta quando la chat è chiusa, e un
  punto sul pulsante segnala quando ne è arrivata una.
- Assistente IA: alle domande su ciò che si trova nei database («Quali pagamenti sono ancora in sospeso, e a quanto
  ammontano?») rispondono le righe di un massimo di tre database, lette con i tuoi diritti in quel momento, con conteggi
  e somme calcolati da Whispmind. Quelle righe vengono inviate al servizio di IA insieme alla domanda.
- Assistente IA: alle domande su Whispmind stesso risponde una guida integrata, nelle cinque lingue dell'interfaccia,
  citata come «Guida».
- Assistente IA: un impegno di ragionamento per il menu della selezione, la chat e le esecuzioni di IA, da «Predefinito
  del servizio» a Massimo passando per Disattivato, Basso, Medio e Alto, comunicato a ogni servizio nei suoi termini. In
  una conversazione si può scegliere Veloce, Approfondito o Massimo, fino all'impegno più alto che gli amministratori
  consentono (Alto di default). Mentre il modello ragiona, il pannello e la chat mostrano «Sta ragionando…» con il tempo
  trascorso.
- Assistente IA: «Richieste al giorno per tutto il server» limita tutte le persone e tutti gli usi insieme (0, il valore
  predefinito, per nessun limite).
- Esecuzioni di IA, una volta che un amministratore le attiva nella nuova sezione Amministrazione › IA: con «Lavorare a
  passaggi», la chat pianifica una domanda più lunga, legge le pagine, i database e la guida che servono, scrive una
  risposta con fonti numerate, poi la rivede e la corregge. Una scheda mostra prima dell'avvio i passaggi, il massimo di
  chiamate al modello e ciò che può essere letto. L'esecuzione lavora sul server, quindi l'app può essere chiusa, e
  sopravvive a un riavvio. Limiti di default: 10 esecuzioni al giorno per persona, 12 chiamate al modello e 20 minuti di
  lavoro per esecuzione, un'esecuzione alla volta sul server. Ciò che un'esecuzione ha letto viene conservato per 7
  giorni (docs/AI_ASSISTANT.md).
- Un'esecuzione può suggerire modifiche: una nuova pagina, testo aggiunto a una pagina, fino a 20 nuove righe, celle
  modificate, o un modello già pronto. Nulla viene scritto prima che la persona che ha chiesto lo applichi, con i
  diritti che ha in quel momento, e una modifica che sostituirebbe o svuoterebbe un valore va prima guardata.
- Le esecuzioni possono cercare sul web, una volta che gli amministratori lo consentono: con un proprio server SearXNG,
  o con Brave Search o DeepSeek Search e la tua chiave, nelle impostazioni del plugin. Il server legge da sé le pagine
  pubbliche trovate, entro gli elenchi di domini consentiti e rifiutati, e mai una pagina della rete locale. Le
  esecuzioni degli ospiti non cercano mai sul web.
- I passaggi di una routine possono iniziare con «Chiedi all'IA», una volta attivate sia le esecuzioni di IA sia l'IA
  nelle routine. Segue le istruzioni del proprietario, legge ciò che questi consente, e dà ai passaggi successivi un
  testo o valori con un nome, o aggiunge fino a 10 righe a un database. Lo configurano i membri nell'app, mai gli ospiti
  né i token API (docs/BUTTONS.md).
- Una routine il cui passaggio di IA legge pagine o database scelti, una vista o tutto ciò che puoi leggere viene sempre
  controllata, a meno che il suo risultato vada solo al suo proprietario: l'IA rivede la bozza e la corregge. Servono da
  due a quattro chiamate al modello. Quando la revisione trova in ciò che è stato letto un testo rivolto a un'IA, o non
  può essere fatta, il risultato aspetta l'OK del proprietario. Una routine che legge solo la propria riga o il web non
  viene controllata: attiva «Chiedimi prima» per vedere il suo risultato prima che venga scritto qualcosa.
- Ciò che ha scritto l'IA viene inviato solo al proprietario della routine. Un passaggio che lo invia ad altre persone
  non può essere salvato: scrivi tu il testo per gli altri, o usa `{{result}}`. Non può nemmeno essere il titolo di una
  nuova pagina.
- Un avviso di routine che nel titolo o nel testo usa la risposta dell'IA (`{{ai.…}}`) arriva al proprietario della
  routine anche quando è stata una sua modifica a farla scattare.
- Quando altri possono vedere il suo risultato, un passaggio di IA che lavora sulla propria riga o su una vista di un
  database non riceve titoli e valori di altri database, né blocchi sincronizzati creati in altre pagine. Questi valori
  non decidono nemmeno quali righe di una vista riceve, né in che ordine: una vista che filtra per uno di essi non dà
  nessuna riga, e un ordinamento per uno di essi non ha effetto.
- Il mio account › Attività dell'IA elenca le tue esecuzioni di IA, per fermarle o eliminarle. Amministrazione › IA
  contiene gli interruttori e i limiti, ed elenca le esecuzioni di tutti senza il loro testo. Le loro route sono sotto
  `/api/ai` e `/api/admin/ai`, chiuse ai token API.
- Il registro delle attività ha due nuovi filtri: «Routine» (creata, modificata, attivata o disattivata, eliminata, in
  pausa dopo errori) ed «Esecuzioni di IA» (avviata, terminata, fermata da un amministratore, un suggerimento
  applicato). Ciò che è stato chiesto o risposto non viene mai registrato.
- App Android: «Cambia server» riporta all'elenco dei server, dalla barra laterale, da sotto la scheda della pagina di
  accesso e dalla tavolozza dei comandi. Se ci sono modifiche non salvate, per esempio in una routine, prima chiede
  conferma (docs/DESKTOP.md).
- App Android: si può aggiungere un server il cui certificato HTTPS proviene dalla tua autorità di certificazione, e
  l'app si fida delle autorità aggiunte sul dispositivo. Quando il suo controllo non conosce l'autorità, ti avvisa e
  salva il server solo alla seconda pressione; la vista web di Android verifica il certificato a ogni apertura del
  server. docs/DESKTOP.md dice che cosa comporta fidarsi di queste autorità.
- MCP: `create_database_automation` e `update_database_automation` accettano gli attivatori per le righe rimosse, per le
  righe che cambiano e per un avvio a mano, il tempo prima di una data, di chi contano le modifiche, `conditions` e
  `timeZone`; `create_database_property` e `update_database_property` accettano un valore predefinito; `use_template`
  dice quante automazioni ha aggiunto, messo in pausa e lasciato indietro, qui sempre in pausa (docs/MCP.md).
- MCP e API: `query_database`, `aggregate_database` e `POST /api/databases/:id/query` accettano `search`, fino a
  200 caratteri, che tiene le righe che troverebbe il campo di ricerca di una vista (docs/MCP.md, docs/API.md).
- MCP: `upload_attachment` accetta anche i file audio (MP3, M4A, AAC, Ogg, WAV, WebM e FLAC), fino a 1 MiB, e verifica
  dai loro primi byte che siano del tipo indicato (docs/MCP.md).
- API: `optionOrder` su `PATCH /api/databases/:id/properties/:propId` cambia solo l'ordine delle opzioni di una colonna
  e non ne toglie mai nessuna (docs/API.md).
- API: `POST /api/databases/:id/rows` accetta `today`, il giorno da cui contano le date predefinite, e le risposte
  all'aggiunta, alla modifica o alla copia di una riga indicano `automationsRan` quando sono stati eseguiti passaggi di
  routine, perché allora possono essere cambiate anche altre righe (docs/API.md).
- I plugin possono usare nuove funzioni dell'host: `ui.Markdown`, `ui.copyText` e `ui.ai` per mostrare testo, copiarlo e
  mostrare esecuzioni di IA; `records` per conservare piccoli record per persona nel database; `pages.exists` e
  `pages.within`; `content.databases`, `content.databasesOn` e `content.rows` per leggere righe come testo;
  `ai.provide`, `ai.runs` e `ai.fence`; e `signal` in `net.request`. Un pannello (`registerPagePanel`) può essere
  `resizable`, avere un `badge` e comparire in ogni schermata (`scope: "app"`), un'impostazione numerica può avere `min`
  e `max`, e gli errori portano i loro `details` (docs/PLUGINS.md).

### Changed

- Le automazioni si chiamano ora routine in tutta l'app (docs/ROUTINES.md). Quelle che hai continuano come sono, con le
  modifiche qui sotto. L'API, gli strumenti MCP e i file di modello mantengono il nome `automation`.
- Solo la persona a nome della quale viene eseguita una routine può attivarla o eseguirla a mano; gli amministratori non
  possono farlo al suo posto. Le altre persone che possono modificare il database possono ancora metterla in pausa.
  Salvare la routine di qualcun altro significa prenderla in carico, come prima: viene allora eseguita a nome tuo, e
  adesso solo tu puoi modificarla, finché non decidi altrimenti.
- Una nuova routine può essere modificata solo dal suo proprietario, che sia stata creata nell'app, con un token API o
  da un agente, finché non la apre a chi può modificare il database. Quelle salvate prima possono ancora essere
  modificate da queste persone.
- API: una nuova automazione che interroga l'IA, avvisa qualcuno che non è il suo proprietario o chiama un webhook parte
  disattivata quando la richiesta non dice nulla di `enabled`. Gli script che ne creano una con un webhook devono
  inviare `"enabled": true` perché venga eseguita subito. Un `PUT` senza `enabled` la lascia com'era.
- Il motivo per cui un'esecuzione non è riuscita viene detto solo al proprietario della routine. Tutti gli altri, script
  e agenti compresi, vedono com'è andata in codici e numeri (`error` e `note` sono `null` per loro), e questi testi
  vengono eliminati quando qualcuno prende in carico la routine.
- Chi non può modificare una routine ne vede il nome, se è attiva, che tipo di cosa la fa scattare e come sono andate le
  sue esecuzioni, ma non più i dettagli dell'attivatore, le condizioni e i passaggi.
- Limiti: una routine avvia al massimo 200 esecuzioni in 24 ore, e 60 in un'ora quando la fanno scattare modifiche in un
  database; la prima sincronizzazione di un grande calendario non la esegue quindi più per ogni voce. Una persona può
  avere 100 routine, comprese quelle prese in carico; chi ne ha di più, per esempio per via di copie, non può attivarne
  un'altra.
- Il messaggio di una routine senza riga porta alla pagina o al database in cui ha scritto, e lo riceve solo chi può
  aprirli.
- Il risultato di una formula nel testo di un passaggio viene inserito così com'è: una variabile scritta in una cella
  non viene più compilata.
- `fromTimestamp()` di un numero che non è un istante dà un errore invece di un valore vuoto.
- Un pulsante o una routine il cui passaggio prende un valore da un altro database ora fallisce, prima che quel
  passaggio scriva qualcosa, a meno che tutti quelli che possono aprire il suo luogo possano aprire anche quel database;
  per un passaggio che scrive o avvisa altre persone, devono poterlo fare anche tutti quelli che possono aprire dove
  scrive o la riga su cui viene eseguito. Solo alla persona per conto della quale viene eseguito viene detto quale
  database condividere. Una routine o un pulsante in cui tutti i passaggi avvisano soltanto quella persona non è
  interessato.
- Gli avvisi che una routine non è riuscita o è stata messa in pausa aprono la sua cronologia, e contano tra i 30 avvisi
  che una persona riceve all'ora.
- Una routine si apre in un'unica finestra compatta, al posto di quella delle automazioni: una frase che dice che cosa
  fa, e una riga per ogni cosa da impostare, una sola aperta alla volta. Una riga dice che cosa manca, un salvataggio
  rifiutato apre la riga di cui si tratta, e uscire con modifiche non salvate chiede prima, anche tramite un link o con
  il tasto Indietro del browser. Nelle routine di un database, Indietro, Esc e Annulla tornano all'elenco.
- Sui telefoni, gli strumenti di un database diversi dalla ricerca, da Filtra e da Ordina sono dietro «Altro» e non
  escono più dallo schermo, le scorciatoie della barra laterale formano una griglia con i loro nomi, e i pulsanti delle
  domande dell'app, per esempio prima di eliminare qualcosa, sono abbastanza grandi da toccare.
- Assistente IA sui telefoni: la chat riempie lo schermo, i suoi pulsanti sono più grandi, e aprire una pagina dalla
  chat la chiude perché la pagina si veda. In ogni schermata, la nota su cosa viene inviato e dove si ripiega dietro un
  pulsante dopo la tua prima domanda; gli avvertimenti restano in vista.
- Assistente IA: ai modelli Claude non viene più chiesto un impegno basso. Con «Predefinito del servizio» decide il
  modello, il che può essere più lento e costare di più. Per mantenere la velocità della 6.1.0 nel menu della selezione,
  scegli Basso in «Impegno di ragionamento: menu della selezione».
- Assistente IA: un limite di frequenza e una quota o un credito esauriti ricevono messaggi diversi, con il tempo di
  attesa quando il servizio lo indica. Le impostazioni numeriche rifiutano una durata massima fuori da 10-3.600 secondi
  e i numeri negativi.
- Le routine passano per una coda, e ogni esecuzione compare subito nella cronologia, prima in attesa del suo turno, poi
  in corso. Quelle che chiamano un webhook, controllano il meteo o interrogano l'IA hanno una coda propria, dove
  aspettano al massimo 20 esecuzioni; le successive vengono saltate perché troppe sono in attesa. Le esecuzioni ancora
  in coda quando il server si ferma vengono fatte dopo il riavvio, quelle in cui l'IA è al lavoro proseguono, e quelle
  interrotte a metà dei loro passaggi sono registrate come non riuscite.
- Una routine che non riesce cinque volte di seguito viene messa in pausa, e la persona a nome della quale viene
  eseguita viene avvisata, anche al primo errore dopo un'esecuzione riuscita. Una routine già eseguita sei volte sulla
  stessa riga in un'ora viene saltata, il che ferma i cicli.
- `{{today}}` e `{{now}}` nelle routine a orari fissi seguono il fuso orario della pianificazione. Prima seguivano
  quello del server, come fa ancora `{{= today()}}` in una formula.
- Una routine che aspetta un'opzione di selezione o di stato continua a funzionare quando l'opzione viene rinominata:
  l'opzione è salvata con il suo identificativo. Quelle della 6.1.0 contengono il nome finché non vengono salvate di
  nuovo.
- Rinominare una colonna aggiorna anche i passaggi delle routine e delle colonne di pulsanti del database che la
  nominano, in `prop()` e in `{{row.<column name>}}`, anche quando il nuovo nome arriva dalla sincronizzazione desktop
  (docs/BUTTONS.md).
- Le esecuzioni delle routine vengono conservate per 400 giorni al massimo. Quelle dell'API hanno `id`, `aiRunId`,
  `reason` e `note`, e il loro `status` può essere anche `queued`, `running`, `waiting` o `held`.
  `PUT /api/automations/:id` mantiene le condizioni e il fuso orario che una richiesta omette.
- I promemoria scaduti da più di un giorno mentre il server era fermo non vanno più persi: ogni persona riceve una
  notifica che li nomina, e restano elencati come scaduti. Con un dispositivo che non accetta una notifica si riprova
  altre tre volte entro dieci minuti.
- Prossimi eventi non elenca più le righe il cui stato è nel gruppo Fatto, e mantiene leggibili i nomi in una colonna
  stretta.
- I pannelli dei plugin (i pulsanti rotondi in basso a destra) appartengono all'app e non più a ogni pagina: restano
  utilizzabili mentre una riga è aperta accanto alla pagina, e usarli non la chiude più.
- Il rifiuto di un valore che deve essere unico nomina le colonne e la riga nella lingua di chi legge. L'API dà gli
  identificativi in `details` (`constraintId`, `propertyIds`, `row`) invece che nel messaggio, e gli strumenti MCP li
  aggiungono al loro.
- A troppe richieste in poco tempo si risponde nella lingua della persona, con il codice `too_many_requests` invece di
  `request_error`.
- `GET /api/home` restituisce anche `personalPageId` e `custom`, `PUT /api/home` imposta la pagina iniziale, e
  `GET /api/buttons/webhook-policy` dice anche se il meteo è attivo (`weather`).
- L'importazione di un'esportazione di database controlla le impostazioni delle sue colonne: quelle sconosciute vengono
  tralasciate, e quelle illeggibili bloccano l'importazione.
- Le finestre di dialogo mantengono il focus della tastiera mentre sono aperte e lo restituiscono dov'era quando si
  chiudono.
- Condividere una pagina con una persona, cambiare i membri di uno spazio, o modificare o disattivare un account non fa
  più riconnettere per un momento le pagine aperte di tutti, ma solo quelle delle persone interessate.
- Una colonna di tabella spostata dalla sua intestazione con il mouse o con una penna ora si solleva con le sue celle e
  segue il puntatore, mentre le altre colonne si scostano per mostrare dove si poserà. Vicino ai suoi bordi la tabella
  scorre insieme, ed Esc rimette la colonna al suo posto. Nulla scivola quando il sistema chiede di ridurre il movimento
  (docs/DATABASES.md).
- Nel menu delle opzioni di una cella, le frecce scorrono le opzioni fino a «Crea», e Invio prende quella evidenziata.
  Quando hai scritto parte di un nome, Invio prende ora la prima opzione che la contiene, mentre prima creava un'opzione
  con il nome scritto: per un nome nuovo che un'opzione esistente contiene, premi Freccia su e Invio, o fai clic su
  «Crea». In una cella di selezione o di stato, Invio chiude anche il menu, e mantiene l'opzione già scelta, mentre
  prima svuotava la cella. Una selezione multipla elenca per prime le opzioni già scelte. Il campo di ricerca non
  controlla più l'ortografia, non corregge e non mette maiuscole, e sul computer resta accanto alla cella quando il menu
  si apre sopra di essa, anche nel menu di una relazione (docs/DATABASES.md).
- Amministrazione mostra una sezione alla volta, ciascuna a un proprio indirizzo (`/admin/sso`, `/admin/backups`…) da
  salvare tra i segnalibri o da inviare a un altro amministratore. `/admin` si apre su Utenti, i link precedenti come
  `/admin#sso` portano alla loro sezione, e ciò che hai scritto in una sezione è ancora lì quando ci torni da un'altra.
  La prova del single sign-on torna alla sezione SSO (docs/DEPLOYMENT.md).
- Con le schede delle pagine aperte attive, una scheda ricorda la sezione di Amministrazione o la routine che mostra, e
  una scheda fissata resta in Amministrazione o in Routine mentre ti muovi al loro interno.
- Un suono caricato con `?insert=true` (`POST /api/pages/:id/attachments`) o `insertIntoPage` (`upload_attachment`,
  `create_upload_url`, `POST /api/pages/:id/upload-urls`) viene messo nella pagina come blocco audio che lo riproduce, e
  non più come link (docs/API.md, docs/MCP.md).
- Quando un server si sta ancora aprendo dopo 8 secondi, l'app desktop e l'app Android indicano le ragioni probabili
  accanto a «Scegli un altro server». Dopo un server che non risponde, l'app Android aggiunge dove consentirle di
  raggiungere la rete di casa, cosa che Android chiede dalla versione 17 in poi (docs/DESKTOP.md).
- La compilazione dell'app Android si ferma quando l'NDK di Android è precedente a r28, allinea l'`.apk` firmato per i
  dispositivi con pagine di memoria da 16 KB, e controlla l'`.apk` finito (pacchetto, autorizzazioni, impostazioni di
  rete, allineamento) prima di conservarlo (docs/DESKTOP.md).

### Fixed

- Una routine di cui questa versione non può leggere l'attivatore o un passaggio, per esempio perché viene da una
  versione successiva, non impedisce più il caricamento di tutto l'elenco. Viene mostrata come illeggibile, e salvarla
  non toglie mai il passaggio senza dirlo.
- Una routine fatta scattare da una richiesta con un token API viene eseguita con i diritti del suo proprietario, e non
  fallisce più fuori dagli spazi del token.
- Quando una routine non può essere eseguita perché il suo proprietario non può più modificare il database o non ha più
  un account, il motivo nell'avviso e nella cronologia è ora nella lingua del proprietario invece che sempre in inglese.
- In una vista collegata, a chi può solo leggere il database non viene più proposta una nuova routine che non potrebbe
  salvare.
- Assistente IA: un proxy inverso non interrompe più una risposta mentre il modello ragiona a lungo: il server invia un
  breve segno ogni 10 secondi fino alla prima parola.
- Assistente IA: le risposte dei modelli di ragionamento di Mistral, che arrivano a pezzi, vengono lette correttamente.
- Assistente IA: Copia sotto una risposta funziona sui server aperti a un semplice indirizzo `http://`, e il testo
  grigio piccolo è leggibile nell'aspetto scuro.
- Assistente IA: in spagnolo, il suggerimento nel campo della chat sta nello schermo di un telefono.
- Una routine che aspetta una persona in una colonna Persona scatta quando quella persona viene aggiunta alla cella,
  anche accanto ad altre. Il nome di una persona non la faceva mai scattare.
- Le righe che una routine aggiunge o modifica subito dopo una modifica compaiono nella tabella senza ricaricare la
  pagina.
- Le date e gli orari fissi delle routine non scattano più nel momento sbagliato quando l'orologio del server è
  indietro, come su una piccola scheda senza batteria dell'orologio. Routine e promemoria aspettano che sia giusto, per
  30 minuti al massimo, e il server lo annota nel suo registro.
- Una casella di un modulo pubblico di database che il visitatore non ha spuntato viene salvata come non spuntata, anche
  quando il modello di riga la spunta.
- Le notifiche dei promemoria non mostrano più l'identificativo interno dell'icona personalizzata di una pagina, e l'app
  lo dice quando segnare un promemoria come fatto o cambiare una scelta per le e-mail non riesce.
- Il testo grigio della pagina Notifiche si legge meglio nel tema scuro.
- Per un file che Whispmind ha eliminato da sé, il registro delle attività dice «Automaticamente» invece di «Persona
  sconosciuta».
- Nell'editor di pulsanti e routine, le variabili possono essere inserite con la tastiera.
- Nell'editor di pulsanti e routine, una colonna formula o rollup è ora proposta come valore calcolato da una formula.
  Prima il suo valore risultava sempre vuoto.
- Un passaggio che crea una pagina non lascia più una pagina vuota quando una formula nel suo contenuto fallisce.
- Una formula la cui data è fuori dai limiti non impedisce più di aprire l'intero database e non mostra più
  `NaN-NaN-NaN`, nemmeno per una data senza ora: l'errore resta nella sua cella, e un passaggio che ha bisogno del
  valore fallisce.
- Una finestra di dialogo più alta della finestra scorre, così che i suoi ultimi pulsanti siano raggiungibili, e una
  aperta dal menu di una colonna copre tutta la finestra.
- Un piccolo menu che cresce dopo l'apertura non esce più dalla finestra, e le impostazioni di un blocco Righe di
  database restano accanto al blocco dopo che ne hai scelto il database.
- I campi numerici della finestra di ripetizione e delle impostazioni dei plugin possono essere svuotati per scrivere un
  altro numero, e gli indirizzi lunghi nell'aiuto di un'impostazione non vengono più tagliati sui telefoni.
- Le regole dei filtri vanno a capo nelle finestre strette, i pulsanti rossi e i testi di errore hanno abbastanza
  contrasto nell'aspetto scuro, e i titoli dei gruppi in tedesco mantengono la maiuscola del nome della colonna.
- Modificare un plugin due volte nello stesso momento non ne lascia più in funzione una copia precedente, e un plugin
  disattivato mentre si sta ancora fermando resta disattivato.
- Un'importazione di immagini rispetta il suo limite di tempo, e l'elenco delle modifiche fatte con i token API il suo
  ordine, quando l'orologio del server viene corretto.
- Nell'HTML importato, il testo che Word segna in grassetto solo per le scritture da destra a sinistra non è più in
  grassetto.
- La sincronizzazione desktop non può più eliminare la colonna del titolo di un database né aggiungerne una seconda.
- Le pagine che la sincronizzazione desktop elimina definitivamente, o tramite essa un'app con un token API, compaiono
  nel registro delle attività.
- La modifica di una riga non fallisce più quando una cella di data o un elenco di righe bloccate arrivati con la
  sincronizzazione desktop contengono altro, in un database in cui spostare una riga sposta anche le righe che blocca.
  Un testo al posto della data non rende più illeggibili le date di quelle righe.
- La ricerca (Ctrl+K) si apre sopra una finestra di dialogo aperta, come «Nota rapida», invece che dietro, ed Esc chiude
  prima la ricerca.
- Nella ricerca, il tasto Invio o Esc che conclude o annulla una parola scritta con un metodo di immissione (giapponese,
  cinese, coreano) non apre più un risultato né chiude la ricerca.
- In inglese e in tedesco, l'esempio di `parseDate()` nella guida alle formule è ora uno che la funzione riesce a
  leggere.
- Su telefoni e tablet, toccare un pulsante, un link o una casella in un blocco pulsante, file, audio, video o disegno,
  in un widget o nel pannello sotto una selezione non apre più la tastiera.
- Aperto con un dito o con una penna, un menu che è un elenco da cui scegliere non fa più comparire la tastiera sopra
  l'elenco: l'aggiunta di un filtro, le opzioni di una cella, le righe o il database di una relazione, il database di
  una vista collegata, il menu di una riga, di una vista o di una proprietà, il linguaggio di un blocco di codice.
  Toccare il suo campo la fa comparire. Aperto con un tasto, un mouse o un trackpad, il campo è pronto per scrivere,
  come prima (docs/DATABASES.md).
- Con un mouse o un trackpad su un tablet, una pressione dentro un blocco database o calendario di una pagina non viene
  più trattenuta; prima non vi si poteva selezionare del testo.
- Dopo Invio o Esc nel campo di una cella, il focus della tastiera resta sulla cella invece di perdersi, nelle tabelle e
  nella pagina di una riga, e Invio su un link in una cella modificabile segue il link invece di aprire la cella alla
  modifica.
- Le colonne di una vista collegata non si possono più trascinare in una pagina bloccata, dove il server rifiutava poi
  il nuovo ordine.
- Quando il server non è raggiungibile mentre si spostano o si nascondono le colonne di una tabella, le colonne tornano
  com'erano, con il messaggio, invece di mostrare una modifica mai salvata.
- L'annullamento della conversione di una colonna non viene più rifiutato quando le opzioni della colonna sono state
  solo messe in un altro ordine.
- Un database mostrato in una pagina resta lì quando il server non è raggiungibile, invece di lasciare il posto a un
  messaggio che dice che non è stato trovato o non è condiviso con te.
- Andando indietro o avanti, una pagina si mostra dove l'avevi lasciata, e un link apre una pagina dall'inizio. Prima
  una pagina poteva aprirsi più in basso, tanto quanto era stata fatta scorrere la pagina precedente. Un link a un
  blocco porta ancora a quel blocco.
- App desktop su macOS e Linux: «Cambia server…» e «Ricarica» nel menu sono disattivati mentre si mostra l'elenco dei
  server, come su Windows.
- App Android: una pagina riceve lo spazio tra la barra di stato, la barra di navigazione e il ritaglio della
  fotocamera, e lo spazio sopra la tastiera mentre è aperta. Prima l'app la disponeva dietro di essi (docs/DESKTOP.md).
- App Android: ha l'autorizzazione ad accedere ai dispositivi nelle vicinanze, senza la quale Android, dalla versione
  17 in poi, non lascia che un'app raggiunga un server della rete di casa, e la chiede all'avvio. Sulle versioni
  precedenti di Android non viene chiesto nulla (docs/DESKTOP.md).
- Con i file allegati in un bucket, il server non si ferma più quando il bucket non è raggiungibile durante
  l'esportazione di una pagina, di uno spazio o di un database, né quando la connessione si interrompe mentre recupera
  un file per leggerne il testo.
- Una pagina o un database si può ora esportare anche se c'è un emoji nel punto in cui il suo titolo lungo viene
  tagliato per il nome del file, e un nome di file lungo non viene più tagliato a metà di un emoji, cosa che lasciava un
  carattere illeggibile alla fine.
- Una pagina aperta mostra ora quando l'accesso alla pagina o la sessione è terminato, e non accetta più testo: dice che
  la pagina non è stata trovata, diventa di sola lettura o porta all'accesso. Prima sembrava ancora modificabile, con
  «Salvataggio…» o «Offline» sopra, anche se nulla di ciò che si scriveva veniva più salvato.
- Dopo il blocco o lo sblocco di una pagina, chi l'ha aperta è di nuovo connesso entro uno o due secondi. Prima un
  editor aperto poteva restare senza connessione fino a mezzo minuto, e ciò che si scriveva dopo lo sblocco veniva
  salvato e arrivava agli altri solo allora.
- Le cartelle di un'esportazione si possono estrarre su Windows anche quando il titolo di una pagina è lungo: un nome
  tagliato non finisce più con un punto o uno spazio. Prima le sottopagine di una cartella simile potevano mancare,
  oppure l'estrazione si fermava lì.
- Quando uno spazio viene svuotato o eliminato e l'operazione si interrompe a metà, le pagine già eliminate vengono
  chiuse a tutti quelli che le hanno aperte. Prima una pagina simile restava aperta e sembrava salvata, anche se nulla
  di ciò che vi si scriveva veniva conservato. Anche le righe eliminate insieme in una tabella e le pagine di
  un'importazione annullata vengono ora chiuse allo stesso modo.
- Ciò che è stato scritto in una pagina viene salvato anche quando l'ultima persona che ha scritto elimina il proprio
  account subito dopo. Prima potevano mancare le ultime parole di tutti nella pagina se nessuno continuava a scrivere.
  Una data con un promemoria per una persona il cui account non esiste più non impedisce più alla pagina di avere nuove
  versioni nella cronologia, né fa fallire le modifiche tramite l'API.
- Quando una pagina non può essere salvata, per esempio perché il disco del server è pieno per un momento, il server
  riprova da solo, e per altri dieci minuti al massimo dopo che tutti hanno chiuso la pagina. Prima il testo mancava
  dalla pagina se nessuno scriveva di nuovo, e si trovava solo nella sua cronologia.
- Nel menu di una cella di persone o di file, le frecce scorrono le persone, o i file e i loro pulsanti, Invio o Spazio
  sceglie ciò che ha il focus ed Esc torna alla cella. Prima, con il menu aperto il focus restava sulla cella, e con la
  tastiera non si poteva scegliere né una persona né un file (docs/DATABASES.md).
- Creare un'opzione nella cella di una tabella non rimuove più un'opzione che qualcun altro ha aggiunto pochi secondi
  prima, né svuota le celle che la usano. Quando due persone creano nello stesso momento un'opzione con lo stesso nome,
  c'è una sola opzione, ed entrambe le celle la contengono. Le opzioni aggiunte nelle impostazioni di una colonna di
  stato vengono salvate allo stesso modo. API: `addOption` su `PATCH /api/databases/:id/properties/:propId` aggiunge
  un'opzione e lascia le altre come sono (docs/API.md).
- Nel menu delle opzioni di una cella, ciò che scrivi dopo un clic su un'opzione o su «Crea» va di nuovo nel campo di
  ricerca; prima andava perso. I campi per il nome di un'opzione non accettano più dei 100 caratteri che può avere;
  prima un nome più lungo veniva rifiutato con un messaggio tecnico. Un menu lungo si apre sull'opzione già scelta, e il
  segno di spunta accanto a un nome lungo mantiene la sua dimensione.
- Quando al server non resta spazio per una versione nella cronologia di una pagina, la pagina si apre lo stesso e non
  resta più nella memoria del server dopo che tutti l'hanno chiusa. Quella versione viene creata quando la pagina viene
  riaperta.
- Un'esportazione si può estrarre su Windows anche quando una pagina si chiama come qualcosa che Windows tiene per sé,
  per esempio «CON» o «NUL»: il suo file e la sua cartella si chiamano allora «CON_» o «NUL_». Prima PowerShell non
  estraeva nulla da un'esportazione simile. Due sottopagine i cui titoli differiscono solo nel modo in cui sono salvati
  gli accenti ricevono ora due nomi, la seconda con «(2)»; prima alcuni programmi ne conservavano solo una.
- Uscire dal campo di una cella senza aver scritto nulla non rimette più il vecchio valore al posto di quello che
  qualcun altro ha salvato nel frattempo.
- Ciò che stai scrivendo in una cella non va più perso quando la modifica di qualcun altro toglie la riga dal filtro
  della vista o la porta in un altro gruppo: viene salvato quando il campo si chiude. Se la riga è stata eliminata,
  compare un messaggio di errore.
- Con una connessione lenta, in una tabella e nella pagina di una riga, spuntare in fretta più opzioni di una cella non
  ne perde più nessuna, e una cella appena salvata non mostra più di nuovo il suo vecchio valore per qualche secondo.
- Le righe selezionate in una tabella non lo sono più appena la vista non le contiene più, che sia per l'apertura di
  un'altra vista, per un filtro cambiato o per la modifica di qualcun altro: «Elimina» allora non le tocca. La larghezza
  che dai a una colonna in una vista non compare più nelle altre viste del database e non viene più salvata lì.
- Dopo l'accesso si apre ogni volta la pagina richiesta, con password, codice di un'app di autenticazione o passkey.
  Prima, a volte compariva al suo posto la pagina iniziale.
- Chi accede dopo che qualcuno ha premuto «Esci» nella stessa scheda arriva alla pagina iniziale. Prima poteva essere la
  pagina aperta quando l'altra persona era uscita.
- Quando il server non può rispondere per un momento, una pagina aperta resta sullo schermo e si aggiorna da sola. Una
  pagina che in quel momento non si può caricare lo dice, e compare appena il server risponde. Prima, in entrambi i casi
  poteva comparire «Pagina non trovata» finché la pagina non veniva ricaricata.
- Dopo la creazione del primo account di un nuovo server si apre ogni volta la configurazione guidata. Prima poteva
  comparire al suo posto la pagina iniziale.
- Un link a un blocco di una pagina porta a quel blocco anche quando devi prima accedere, pure con il single sign-on.
  Prima la pagina si apriva dall'inizio.

### Security

- I passaggi di un pulsante o di un modulo pubblico potevano essere scritti in modo da raggiungere un'altra parte
  dell'app, a nome della persona che aveva premuto il pulsante o creato il modulo. Non è più possibile. Le versioni
  precedenti sono interessate.
- L'indirizzo di un link pubblico non mostra più, nella scheda del browser e nell'anteprima, il titolo di una pagina che
  il link non comprende, come una sottopagina di una pagina pubblicata da sola, una pagina nel cestino o una riga di un
  database non mostrato. Nelle versioni precedenti, chi conosceva l'identificativo di una tale pagina poteva leggerne
  così il titolo.
- Un token API non può più salvare né attivare una routine che calcola su una vista di un database fuori dagli spazi del
  token, né una la cui formula o il cui calcolo prende tramite una relazione un valore da un database del genere.
- Le formule (`{{= ...}}`) e i calcoli (`{{calc…}}`) nei passaggi di pulsanti e routine usano ormai valori di un altro
  database solo quando tutti quelli che possono aprire il luogo del pulsante o della routine possono aprire anche quel
  database e, per un passaggio che scrive o avvisa altre persone, anche tutti quelli che possono aprire dove scrive o la
  riga su cui viene eseguito. Una routine o un pulsante in cui tutti i passaggi avvisano soltanto la persona per conto
  della quale vengono eseguiti non è interessato. Nelle versioni precedenti, chi poteva modificare un database condiviso
  poteva far scrivere a un passaggio del genere valori di un database privato dove poteva leggerli.
- L'attivazione di una routine con un token API viene controllata come il salvataggio: i suoi passaggi devono restare
  negli spazi del token.
- Un invio della sincronizzazione desktop non può più spostare una colonna o una vista di un altro database, magari di
  un altro spazio, nel database che nomina.
- Un invio della sincronizzazione desktop non può più creare una colonna in questi modi, che l'app rifiuta a chi lo
  invia: una relazione verso un database che non può aprire, una relazione bidirezionale verso uno che non può
  modificare, un altro database per una relazione esistente, oppure una formula, una relazione, un rollup o un pulsante
  al posto di un'altra colonna. Nelle versioni precedenti potevano farlo gli editor di uno spazio.
- Un invio della sincronizzazione desktop non può più mettere una pagina o una riga sotto una pagina o un database di un
  altro spazio. Nelle versioni precedenti qualcuno poteva così aggiungere una riga a un database di uno spazio di cui
  non fa parte, leggerne le colonne e farne scattare le routine.
- Una relazione bidirezionale inviata dalla sincronizzazione desktop non può più servire a cambiare righe o colonne di
  un database che non ha niente a che fare con essa, quando una riga viene duplicata, creata da un modello o modificata,
  o quando la colonna viene eliminata.
- Una cella di forma sbagliata inviata dalla sincronizzazione desktop non può più impedire a tutti di aprire, ordinare o
  esportare un database; una cella così viene letta come vuota.
- Le pagine che la sincronizzazione desktop aggiunge o sposta nel cestino sono attribuite alla persona che sincronizza,
  chiunque sia nominato dal computer.
- Un testo Markdown (un'importazione, la risposta di un modulo pubblico, la risposta di un modello) non può più far
  cadere né bloccare il server con un annidamento molto profondo, lunghe serie di spazi o tabelle molto larghe.
  Citazioni, elenchi ed elenchi comprimibili vengono letti fino a 20 livelli di profondità, e grassetto, corsivo e altri
  segni fino a 10; ciò che è più profondo resta testo.
- L'importazione di un file HTML richiede un tempo proporzionato alla sua dimensione; uno con migliaia di tag mai chiusi
  poteva bloccare tutto il server. Gli elementi oltre i 100 livelli vengono letti senza quelli che li circondano, e le
  tabelle che in un file richiederebbero più di 50.000 celle vuote diventano paragrafi.
- Gli indirizzi di una rete NAT64 locale (`64:ff9b:1::/48`) contano come locali, quindi le anteprime dei link, le
  importazioni di immagini e i webhook non possono raggiungerli, a meno che la rete locale non sia consentita.
- La configurazione iniziale crea un solo amministratore. Nelle versioni precedenti, richieste di configurazione inviate
  nello stesso istante potevano creare ciascuna un account amministratore: chi raggiungeva un server nuovo mentre il
  proprietario lo configurava poteva così ottenerne uno senza che nessuno se ne accorgesse.
- Il single sign-on prende ora l'indirizzo di una persona solo dal claim `email`, non più dai nomi di accesso come
  `preferred_username` o `upn`. Nelle versioni precedenti, con un provider che lasciava scegliere il nome di accesso e
  non inviava il claim `email` per quella persona, qualcuno poteva darsi come nome l'indirizzo di un'altra persona e poi
  accedere al suo account, se non era ancora collegato e il collegamento tramite indirizzo email era attivo, usare un
  invito inviato a quell'indirizzo oppure aggirare i domini consentiti. Gli account già collegati continuano ad
  accedere, con o senza il claim; gli altri ne hanno bisogno al primo accesso (vedi docs/SSO.md). Un collegamento creato
  prima dell'aggiornamento resta: se il tuo provider lascia scegliere nomi del genere, controlla nel registro attività
  gli accessi e i nuovi account tramite SSO.
- Un'app collegata (un assistente IA, per esempio) che per 90 giorni non fa alcuna richiesta e non rinnova il proprio
  accesso viene scollegata e deve essere autorizzata di nuovo; per questo può essere necessario rimuoverne alcune e
  aggiungerle di nuovo. Lo stesso vale per un computer la cui app desktop è collegata a un server: dopo 90 giorni senza
  raggiungerlo, deve collegare di nuovo il server; nulla di ciò che è stato scritto sul computer va perso, e viene
  inviato quando si collegano di nuovo gli stessi spazi. I token API personali non sono interessati. Nelle versioni
  precedenti un collegamento del genere poteva essere rinnovato senza limite, anche da un vecchio backup o da un
  computer ceduto.
- Una pagina aperta smette di ricevere e di inviare modifiche appena finisce il diritto di farlo: quando la persona
  viene tolta da un gruppo o il gruppo viene eliminato (anche tramite SCIM), quando la condivisione della pagina con il
  gruppo o il posto del gruppo nello spazio viene rimosso o abbassato, quando la persona viene invitata di nuovo sulla
  pagina con un ruolo inferiore, quando gli ospiti vengono disattivati, quando la pagina viene spostata fuori da una
  pagina condivisa e quando finisce l'accesso (uscita, password cambiata o reimpostata o, entro un minuto, una sessione
  scaduta). Nelle versioni precedenti la pagina poteva continuare a mostrare ciò che scrivevano gli altri, e si poteva
  ancora modificare, finché non veniva chiusa o ricaricata. Inoltre il server non prende più nulla da una connessione
  che sta chiudendo, che l'altra parte risponda o no.
- Anche gli aggiornamenti in tempo reale della barra laterale finiscono con l'accesso. Nelle versioni precedenti una
  scheda rimasta aperta dopo l'uscita, dopo un cambio di password o dopo la disattivazione del suo account continuava a
  sapere quali spazi e quali pagine cambiavano, ma mai il loro contenuto.
- Una richiesta la cui prima riga porta un indirizzo intero invece di un percorso (`POST http://…/api/…`) viene
  rifiutata. Inviata direttamente al server, senza un reverse proxy davanti, una richiesta del genere aggirava le regole
  che tengono gli ospiti fuori da parti dell'app e il controllo della provenienza di una richiesta: nelle versioni
  precedenti un ospite poteva così creare uno spazio, elencare i gruppi e cercare persone e, dove può modificare,
  importare file e immagini ed eliminare definitivamente file allegati. I browser e i reverse proxy come Caddy e Nginx
  non inviano richieste di questa forma.
- I caratteri di controllo e i segni che fanno leggere il nome di un file in un altro ordine vengono tolti dal nome di
  un file caricato (nell'app, tramite l'API o un indirizzo di caricamento, il server MCP o un plugin), come già avveniva
  quando un file viene rinominato. Nelle versioni precedenti un file poteva essere caricato, e poi scaricato, con un
  nome che nascondeva la sua vera estensione. Un file salvato in precedenza viene scaricato, ed elencato tra i file
  della sua pagina, con un nome che ne è privo, e anche un'esportazione dà ai suoi file nomi che ne sono privi.
- Un'immagine Docker che costruisci tu da una cartella in cui Whispmind è stato sviluppato o eseguito non si porta più
  dietro questi file locali della cartella: i file di nome `.env` o `.env.*`, i file di database, cartelle `data`,
  bundle Git e note locali. Nelle versioni precedenti quelli della cartella sorgente del server, come il database che la
  modalità di sviluppo vi lascia, venivano copiati persino nell'immagine finale: se hai condiviso un'immagine così,
  sostituiscila e cambia i segreti che conteneva. Le immagini pubblicate non li hanno mai contenuti.
- Un invio della sincronizzazione desktop non può più mettere una pagina sotto se stessa, e né una ricerca né un elenco
  come il cestino bloccano più il server quando ci sono pagine salvate così o annidate a una profondità estrema. Nelle
  versioni precedenti alcune pagine potevano finire in un cerchio, ognuna sotto l'altra, per esempio quando due persone
  spostavano due pagine l'una sotto l'altra mentre una di loro era offline: sparivano dalla barra laterale, e, con molte
  pagine così, una ricerca, il cestino o l'elenco dei modelli poteva impedire al server di rispondere a chiunque per
  mezzo minuto o più. Una nuova pagina il cui posto chiuderebbe un cerchio simile viene ora salvata in cima al suo
  spazio, e una nuova riga resta nel suo database. Le pagine che una versione precedente ha lasciato in un cerchio si
  possono aprire da una ricerca o da «Tutte le pagine», spostare fuori dal cerchio ed eliminare. Una pagina che ne ha
  più di 1000 sopra di sé non si apre finché una di queste non viene spostata più in alto.
- Chi può solo leggere una pagina non può più mettere un altro file al posto di uno che vi sta arrivando da un computer
  con la sincronizzazione desktop. Nelle versioni precedenti poteva farlo finché la sincronizzazione non era finita, e
  tutto lo spazio riceveva allora l'altro file. Chi può modificare lo spazio può ancora farlo, così come può cambiarne
  le pagine, ma non più una volta inviato il file. Se una sincronizzazione resta incompleta, questa protezione finisce
  dopo 7 giorni e i file già inviati vengono eliminati dal server.
- Una condivisione, un link pubblico, il cestino, uno spostamento o un'eliminazione di una pagina non raggiunge più le
  pagine di un altro spazio che si trovano sotto di essa, né nell'app né con una sincronizzazione, e le sue copie, i
  suoi modelli e le sue esportazioni non le contengono più; nemmeno un database mostra più righe di un altro spazio.
  Nelle versioni precedenti un invio della sincronizzazione desktop poteva lasciare una pagina di uno spazio sotto una
  pagina di un altro. Qualcuno senza alcun ruolo nello spazio di quella pagina poteva allora aprirla e modificarla
  grazie a una condivisione della pagina sopra di essa, leggerla con un link pubblico, oppure spostarla altrove,
  metterla nel cestino o eliminarla definitivamente insieme alla pagina sopra di essa. Ora appartiene solo al proprio
  spazio: la aprono soltanto un ruolo in quello spazio, oppure una condivisione o un link pubblico della pagina stessa.
  Quando la pagina sopra di essa viene spostata in un altro spazio, messa nel cestino, ripristinata o eliminata
  definitivamente, resta nel suo spazio, senza una pagina sopra di sé: una pagina compare in cima a quello spazio, e una
  riga si trova con una ricerca. Una riga torna a essere una riga del suo database quando il database viene spostato
  nello spazio della riga.
- Un sito mostrato in un blocco video poteva darsi il nome di qualcosa che manca a un browser e svuotare così tutta
  l'app, per esempio per chi aveva la pagina aperta in Safari su un iPhone, non appena cambiavano i suoi promemoria. Su
  un server senza HTTPS, «Esci» poteva fallire allo stesso modo: la pagina restava sullo schermo e il suo testo sul
  dispositivo. Poteva farlo chiunque potesse modificare una pagina. Né l'una né l'altra cosa è più possibile. Le
  versioni precedenti sono interessate.
- App desktop e Android: quando scrivi l'indirizzo di un server senza `https://` e l'app rifiuta il certificato del
  server, per esempio perché è scaduto, ora lo dice e non prova più con HTTP non cifrato. Nelle versioni precedenti lo
  faceva e avvisava solo che il server non usa HTTPS: qualcuno sul percorso di rete poteva così portarti a una
  connessione non cifrata. Per aprire comunque un server con HTTP non cifrato, per esempio uno di casa di cui l'app non
  conosce il certificato, scrivi `http://` davanti al suo indirizzo (docs/DESKTOP.md).
- App desktop e Android: quando l'indirizzo che scrivi porta a un altro host, l'app ora mostra l'indirizzo di quell'host
  e lo salva solo alla seconda pressione. Nelle versioni precedenti salvava e apriva subito l'altro server se questo
  usava HTTPS: qualcuno sul percorso di una connessione non cifrata poteva così portarti a un proprio server. L'app
  Android non nomina l'altro host quando il certificato di questo proviene da un'autorità di certificazione che l'app
  non conosce (docs/DESKTOP.md).
- Dopo l'accesso con il single sign-on arrivi sempre a una pagina del tuo server. Nelle versioni precedenti un link al
  tuo server creato da qualcun altro poteva avviare l'accesso e poi portare a un altro sito, per esempio uno che
  assomiglia a Whispmind e chiede la tua password.

### Note di Nootion per la 6.2.0 (2026-12-22), così come sono state scritte

#### Added

- Tastiera come in un foglio di calcolo nelle tabelle (#125): le frecce passano da una cella all'altra (Ctrl/Cmd +
  freccia fino al bordo), Inizio e Fine lungo la riga, Invio o F2 modifica, Invio salva ed Esc annulla senza lasciare la
  cella. Digitare una lettera inizia a modificare la cella con essa, o cerca tra le opzioni di una cella di selezione,
  selezione multipla o stato. Spazio o Invio spunta una casella e preme un pulsante. La tabella è un unico punto di
  tabulazione: Tab avanza lungo la riga e poi passa alla successiva.
- Riempire le celle trascinando: una piccola maniglia blu in basso a destra di una cella copia il suo valore nelle celle
  su cui viene trascinata, in su o in giù lungo la colonna, come in un foglio di calcolo. Le celle da riempire sono
  evidenziate da un bordo, Esc annulla. Ogni colonna in cui si può scrivere ne ha una; quelle calcolate no.
- Cercare in una vista (#126): una lente nella barra degli strumenti di ogni vista di database filtra le righe mentre si
  digita, oltre ai filtri e all'ordinamento della vista, in ogni disposizione e sul telefono. Cerca nel titolo, nelle
  colonne di testo, URL, e-mail e telefono e nei nomi delle opzioni scelte; ogni parola deve essere trovata, senza
  badare a maiuscole e accenti. La ricerca non viene salvata nella vista.
- Riordinare le opzioni di una colonna di selezione, selezione multipla o stato (#123): frecce su e giù e una maniglia
  nelle impostazioni della colonna, e sul computer una maniglia su ogni opzione del menu di una cella. Il nuovo ordine
  vale ovunque (menu delle celle, gruppi della bacheca, filtri) e le celle conservano la loro opzione. Un'opzione di
  stato trascinata in un'altra categoria vi passa.

- App Android: un pulsante **Cambia server**, nella barra laterale, nella pagina di accesso e nella palette dei comandi,
  riporta all'elenco dei server. Prima lo faceva solo il tasto indietro del sistema. La scelta del server dell'app
  Android ora parla solo di server.

#### Changed

- Spostare una colonna di una tabella è fluido: l'intera colonna si solleva e segue il puntatore, le altre si scostano
  per mostrare dove verrà posata, e al rilascio scivola al suo posto. La tabella scorre vicino ai bordi ed Esc rimette
  la colonna al suo posto. Niente si muove quando il sistema chiede di ridurre le animazioni. Ora una colonna può anche
  essere posata all'ultimo posto.
- Menu delle celle di selezione, selezione multipla e stato (#122): le opzioni già scelte sono in cima, le frecce
  scorrono le opzioni fino a «Crea», e Invio spunta quella evidenziata o crea quanto digitato. Il campo di ricerca non
  usa più il correttore né la correzione automatica.
- Il campo di ricerca del menu di una cella resta vicino alla cella quando il menu si apre sopra, nelle ultime righe
  (#124).
- L'amministrazione ha una pagina per sezione (#121), ognuna con il suo indirizzo (`/admin/sso`, `/admin/backups`…) da
  salvare nei preferiti o inviare. `/admin` si apre sugli utenti, e i vecchi link (`/admin#sso`) portano alla nuova
  pagina.

#### Fixed

- App Android: la pagina non finisce più sotto la barra di stato né sotto la barra di navigazione (#127). Da Android 15,
  l'intestazione stava sotto l'ora e il fondo delle pagine sotto i pulsanti di navigazione.
- Visualizzatore di immagini sugli schermi touch: pizzicare un'immagine lontano dal centro tiene il punto pizzicato tra
  le dita, invece di far scivolare via l'immagine (#120).

#### Security

- Diversi controlli di accesso del server sono stati rafforzati, riguardo agli ospiti e ai token API, alla
  sincronizzazione dell'app desktop, alla modifica in tempo reale, alla prima installazione e al single sign-on.
  L'aggiornamento è consigliato.
- Il single sign-on trova e crea gli account solo a partire dal claim `email`, non più dai nomi di accesso come
  `preferred_username` o `upn`. Un provider che non invia `email` continua a far accedere gli account già collegati, ma
  non ne crea più di nuovi.
- Un'app collegata (un assistente IA, per esempio) che non fa nulla per 90 giorni deve essere autorizzata di nuovo.

## [6.1.0] - 2026-12-19

Whispmind 6.1.0 è la prima versione di Whispmind, che prosegue Nootion con un nuovo nome, unendovi il lavoro del fork
borotj. Contiene le versioni di Nootion fino alla 6.1.0 insieme a modifiche proprie, riportate per prime qui sotto. Le
note di Nootion per la sua 6.1.0 seguono sotto un titolo a parte, e le note della 6.0.1 e delle versioni precedenti sono
quelle di Nootion, conservate così come Nootion le ha scritte tranne alcune voci della 3.6.0 e precedenti: dove nominano
Nootion, leggi Whispmind (la pagina demo si chiama «Scopri Whispmind»). Una voce di Whispmind che nomina una versione,
come «(6.0.0)», modifica ciò che quella versione ha introdotto. L'app Android della 6.0.0 è pubblicata con una versione
una volta configurata la chiave di firma del progetto. L'eliminazione dei file allegati (6.1.0) è diversa: gli ospiti
non possono eliminare file, i token API mantengono `DELETE /api/pages/:id/attachments/:attachmentId` e lo strumento MCP
`delete_attachment` invece di **Elimina file**, e gli amministratori possono disattivare l'eliminazione dei file
inutilizzati. I numeri come (#112) sono quelli del tracker delle segnalazioni di Nootion.

### Added

- App Android: l'app desktop viene compilata anche per Android, un unico `.apk` per telefoni e tablet x86_64 e arm64 che
  si collega ai server Whispmind, senza spazio locale né barra dei menu. Le versioni pubblicate la includono, firmata,
  una volta configurata la chiave di firma del progetto (docs/DESKTOP.md). Il selettore dei server non propone più uno
  spazio locale dove l'app non ne ha, e il suo piè di pagina mostra «Whispmind» e la versione su ogni sistema.
- Il mio account › Informazioni rimanda al codice sorgente del server («Codice sorgente»), come chiede l'AGPL-3.0. Chi
  gestisce una versione modificata lo fa puntare al proprio (docs/DEPLOYMENT.md).
- Icone delle righe tramite l'API e MCP: gli strumenti per le righe in blocco (`add_database_rows`,
  `update_database_rows`) accettano un campo `icon` facoltativo per elemento (un'emoji, o un'icona caricata nell'app
  come `icon:<id>`; `null` per nessuna o per toglierla), e così anche l'API di creazione e modifica delle righe, quindi
  un catalogo non richiede una chiamata `update_page` per riga. Le righe di `query_database` e `read_page` di una riga
  di database restituiscono il campo `icon` della riga quando ne ha una, nella stessa forma in cui lo accettano.
- `UPLOAD_URLS_MAX` e `UPLOAD_RATE_LIMIT` stabiliscono quanti indirizzi di caricamento monouso una persona può avere (20
  di default) e quanti caricamenti al minuto accettano questi indirizzi (30 di default). Un valore errato arresta il
  server all'avvio.
- Importazione di immagini da indirizzi, disattivata finché un amministratore non la attiva in Amministrazione ›
  Sicurezza: lo strumento MCP `import_images_from_urls` e `POST /api/databases/:id/image-imports` scaricano fino a 100
  immagini da indirizzi pubblici (solo porte 80 e 443, con le protezioni di una copertina copiata da un link) e le
  allegano a righe esistenti, facoltativamente in una colonna File, con un resoconto per immagine e una chiave grazie
  alla quale una ripetizione restituisce lo stesso file senza scaricarlo di nuovo. Gli amministratori possono limitare
  gli host da cui possono provenire le immagini. Ogni immagine viene verificata rispetto ai diritti della persona sulla
  sua riga prima del download e di nuovo prima di essere salvata; gli ospiti non possono usarla, e il server esegue al
  massimo 4 di questi download alla volta.
- Gli amministratori possono disattivare i webhook in Amministrazione › Sicurezza («Consenti a pulsanti e automazioni di
  chiamare webhook», attivo di default). Se è disattivato, il server non chiama alcun indirizzo: un pulsante,
  un'automazione o un modulo pubblico che arriva a un passaggio webhook si ferma lì con un errore che dice che i webhook
  sono disattivati, registrato nelle esecuzioni dell'automazione, e l'editor del pulsante lo indica.
- Spostare blocchi in un'altra pagina (6.0.0): finiscono prima dell'ultima riga vuota di quella pagina, e l'API accetta
  `"beforeBlankLine": true` su `POST /api/pages/:id/content` per aggiungere anche lì. Vedi docs/EDITOR.md.
- Misure in `aggregate_database` e `POST /api/databases/:id/query`: `measures` (fino a 5 calcoli su colonne, come somma,
  media, min, max o il conteggio delle celle vuote) dà a ogni gruppo i suoi risultati, e alla risposta un totale sulle
  righe distinte che corrispondono; senza `groupBy` torna solo il totale. Un calcolo che la colonna non offre viene
  rifiutato.
- Copertine delle righe in blocco: lo strumento MCP `set_page_covers` e `POST /api/databases/:id/cover-imports`
  impostano le copertine di un massimo di 100 righe, ognuna da un'immagine già allegata alla riga o da un indirizzo, con
  un resoconto per riga. Un indirizzo viene scaricato esattamente come in un'importazione di immagini (stessa opzione in
  Amministrazione › Sicurezza, elenco degli host, porte, slot di download, budget e chiavi, quindi una ripetizione non
  scarica nulla); finché l'importazione di immagini è disattivata, vengono impostate solo le copertine da immagini
  allegate. Ogni riga viene verificata rispetto ai diritti della persona, prima e dopo un download; gli ospiti non
  possono usarlo.
- Le immagini scaricate da un indirizzo (importazioni di immagini, copertine copiate da un link o da un archivio di
  immagini) possono essere AVIF, riconosciute dal brand del primo box del file, come già potevano esserlo le copertine
  caricate.
- **Elimina file** nel menu dei blocchi immagine, video, PDF, audio e file, e accanto a ogni file di una cella File di
  un database, elimina definitivamente un file quando nient'altro lo mostra (`DELETE /api/attachments/:id?page=<id>`),
  insieme ai blocchi e alle voci di cella che lo mostrano in quella pagina. È rifiutato finché un'altra pagina, il
  cestino, una copertina o un'icona, un modello, un commento o un mini-sito usa ancora il file, nominando solo le pagine
  che puoi vedere; le versioni precedenti delle pagine non contano. Svuotare in questo modo la cella File di una riga
  avvia le automazioni della riga. Gli ospiti non possono eliminare file, e i token API mantengono
  `DELETE /api/pages/:id/attachments/:attachmentId` e lo strumento MCP `delete_attachment`. Ogni eliminazione compare
  nel registro attività.
- I file che niente mostra da 7 giorni vengono eliminati da soli: il server controlla un minuto dopo l'avvio, poi ogni 6
  ore, senza bloccare il server sui database grandi. Le versioni delle pagine, il cestino, i modelli, i blocchi
  sincronizzati, i commenti, le evidenziazioni dei PDF, le chiavi di importazione, i mini-siti e i dati dei plugin
  contano come usi. Vale anche per i file caricati tramite l'API o MCP e mai inseriti in una pagina. Non viene eliminato
  nulla mentre si scrive un backup o un'esportazione, né negli spazi che l'app desktop mantiene sincronizzati con un
  server. Gli amministratori possono disattivarlo in Amministrazione › Sicurezza. La migrazione 0076 aggiunge la tabella
  dei file inutilizzati (una cartella dei dati della 6.1.0 del progetto originale, dove è la 0063, la contiene già).
- Strumento MCP `upsert_database_rows`: crea o aggiorna fino a 100 righe abbinate su un vincolo di unicità del database,
  indicando per ogni riga `created`, `updated`, `unchanged` (nulla scritto) o `rejected`, quindi ripetere un'esecuzione
  non comporta rischi. Ogni riga viene scritta a nome della persona, attraverso le normali route delle righe e i loro
  controlli (diritti, righe bloccate, vincoli di unicità); le righe nel cestino non vengono mai abbinate. La parte di
  lettura è `POST /api/databases/:id/rows/match`, che non scrive nulla.
- Il mio account › Diagnostica (6.0.0): l'elenco degli ultimi avvii dell'app viene dimenticato quando esci, la sua copia
  aggiunge lo user agent del browser, e pagine e link sono annotati con il loro percorso nell'app, senza il token di un
  link pubblico, di un modulo, di un invito o di un feed di calendario; un link verso un altro sito solo come link
  esterno.
- MCP: `update_dashboard_widget` può cambiare il tipo di un widget all'interno della sua famiglia: i tipi basati su un
  database tra loro (un riquadro statistico salvato diventa un blocco valore con il suo calcolo, divisore, formato e
  titolo; nulla diventa un riquadro statistico), e il calendario e i prossimi eventi tra loro. Il widget mantiene
  il suo `blockId` e il suo posto, e le impostazioni che hanno lo stesso significato vengono riportate; quelle che non
  possono esserlo vengono elencate e richiedono `confirmDrop: true`, e un calendario a cui le persone si sono iscritte
  elenca i suoi link iCal privati, che smettono di funzionare con esso. Il nuovo strumento `delete_page_block`
  (`POST /api/pages/:id/blocks/delete`) rimuove un blocco di una pagina o di una colonna nativa (un widget, un blocco di
  database collegato, testo, un elenco, un'immagine), indicato da `blockId`, `linkId` o `path`, alla revisione corrente
  e con `confirm: true`. Entrambi conservano prima la pagina com'era come versione, quindi `restore_page_version` li
  annulla.
- MCP: caratteri delle pagine (`font` su `update_page`, restituito da `read_page`), note del giorno (`list_daily_notes`,
  che non crea nulla e risponde con un elenco vuoto su un account senza diario, e `open_daily_note`) e la
  galleria di modelli (`list_templates`, `use_template`). I token API possono usare `GET /api/fonts`,
  `GET /api/journal`, `POST /api/journal/day`, `GET /api/gallery` e `POST /api/gallery/use`; il modello da cui partono
  le note del giorno, la condivisione dei modelli con il server, i file dei modelli e l'amministrazione di caratteri e
  modelli restano fuori dalla loro portata.
- «Segna come controllata» sull'avviso di una vista importata da Notion, per chi può modificare la vista, e
  `markImportReviewed: true` sulle API di modifica delle viste, `update_database_view` e `update_linked_database_view`.
  Una nuova importazione di aggiornamento continua a non sovrascrivere mai una vista diversa da ciò che ha registrato.
- Blocco valore, oltre la 6.0.0: un divisore (un secondo calcolo sulle stesse righe) e un formato numero o percentuale,
  come aveva il riquadro statistico. La sua curva e la variazione rispetto al periodo precedente vengono calcolate come
  la cifra, con lo stesso divisore e formato.
- MCP: il tipo di widget `metric` (il blocco valore), e la funzione, il periodo delle date e il totale cumulativo del
  grafico negli strumenti dei widget della dashboard e in `append_database_chart`. Un blocco valore che mostra una riga
  finita nel cestino, o che non può essere letta, viene elencato come non valido e può essere puntato su un'altra riga.
- MCP: `update_page` imposta come vengono elencate le proprietà di una riga di database quando è aperta come pagina
  (`propertiesDisplay`: `shown`, `collapsed`, `hidden`, o `null` per la scelta di ciascun lettore), e `read_page` lo
  restituisce; `create_database_property` e `update_database_property` accettano `config.pageVisibility` (`always`,
  `hideEmpty`, `hide`) per qualsiasi tipo tranne il titolo.
- Google Calendar: scegli la direzione della sincronizzazione (in entrambi i versi, solo Google → Whispmind, che
  funziona con i calendari in sola lettura, o solo Whispmind → Google), e colonne di testo facoltative per il luogo e la
  descrizione degli eventi.
- Google Calendar e CalDAV: il blocco di sincronizzazione mostra cosa ha cambiato l'ultima sincronizzazione, quante
  righe o quanti eventi non è stato possibile sincronizzare e perché il primo non è riuscito, e un pulsante per
  collegare di nuovo l'account quando non viene più accettato.
- Plugin Google Calendar e CalDAV in tedesco, spagnolo e italiano; i loro errori vengono mostrati nella lingua di chi
  legge.
- I manifest dei plugin possono indicare `"guests": true` per permettere agli ospiti (persone invitate su una pagina) di
  usare le route proprie del plugin, e possono legare un'impostazione password alle impostazioni a cui si riferisce
  (`tiedTo`), come l'indirizzo a cui viene inviata, il servizio o il client OAuth (docs/PLUGINS.md).
- Assistente IA: due impostazioni limitano una risposta. «Risposta più lunga (token)»: con 0, il valore predefinito,
  Anthropic ottiene 64.000 e Ollama 16.000; OpenAI, Mistral e un server compatibile mantengono il limite del proprio
  modello se non viene indicato un numero. «Durata massima di una risposta (secondi)»: 300 di default, tra 10 e 3.600;
  oltre, la risposta si ferma e lo indica. Ogni risposta si ferma comunque a 200.000 caratteri.

### Changed

- La versione in uso è mostrata agli amministratori in fondo alla pagina Amministrazione, e alle altre persone solo
  nelle note «Novità» dopo un aggiornamento: non più in fondo alla barra laterale, e `GET /api/health` risponde
  `{ "ok": true }` senza di essa, così il server non dice ai visitatori quale versione esegue.
- Una password SMTP o WebDAV salvata viene conservata solo finché l'indirizzo del server e l'account restano gli stessi:
  cambiare l'uno o l'altro richiede di nuovo la password, così che non venga mai inviata a un server per cui non è stata
  digitata.
- Nootion ora si chiama Whispmind, con un nuovo logo: nell'interfaccia, nelle email, nell'app installata, nell'app
  desktop e nella documentazione. L'aggiornamento conserva tutto: una cartella dei dati di Nootion (fino alla 6.1.0) o
  del fork borotj si apre così com'è, e il suo file di database mantiene il nome `nootion.db`. Lascia invariati
  `APP_SECRET`, le impostazioni `FILES_S3_*` e la destinazione dei backup; vedi «Upgrading from Nootion» in
  docs/DEPLOYMENT.md.
- I nomi con cui i browser conservano i dati cambiano da soli: le persone restano connesse, e ciò che il browser ricorda
  (tema, schede, modifiche in attesa di invio offline, scelte delle viste…) viene ripreso alla prima visita.
- I file vengono scritti con il nuovo nome: i modelli come `.whispmind-template.json`, i temi come
  `.whispmind-theme.json`, le esportazioni di database senza perdite nel formato `whispmind-database/v1`
  (`format=whispmind` nell'API), i backup automatici come `whispmind-backup-….zip`. I file creati da Nootion si
  importano ancora, `format=nootion` funziona ancora, e le vecchie copie `nootion-backup-….zip` contano tra i backup
  conservati.
- L'app desktop è una nuova app, «Whispmind», con la propria cartella dei dati: si installa accanto all'app di Nootion e
  non ne legge i dati. docs/DESKTOP.md spiega come portare con sé i server e uno spazio conservato sul computer.
- Docker: l'immagine è `ghcr.io/mxmahmoud/whispmind`, e `docker-compose.yml` chiama il servizio `whispmind` e il volume
  `whispmind-data`. Se vieni dal file compose di Nootion, puntalo al volume esistente (o copialo), come mostra
  docs/DEPLOYMENT.md, altrimenti il server parte vuoto.
- Plugin: l'oggetto che riceve `activate` si chiama `whispmind` nella documentazione e nei plugin inclusi; un plugin può
  chiamarlo come vuole, quindi i plugin scritti per Nootion continuano a funzionare, e la classe `nootion-hover-only`
  funziona ancora accanto a `whispmind-hover-only`. Il server MCP si chiama `whispmind`.
- Di default il server non contatta nessuno: il controllo degli aggiornamenti è disattivato a meno che non sia impostato
  `UPDATE_CHECK_URL` (per esempio sull'indirizzo dell'ultima versione di Whispmind su GitHub), la ricerca di copertine
  su Openverse è disattivata finché un amministratore non la attiva in Amministrazione › Immagini di copertina, e la
  pagina demo non ha più un widget meteo.
- Widget meteo: le previsioni e la ricerca dei luoghi passano ora dal server, che interroga Open-Meteo solo dopo che un
  amministratore ha attivato il widget (Amministrazione › Sicurezza), e conserva le risposte 15 minuti per luogo. I
  browser, compresi quelli dei visitatori delle pagine pubbliche, non contattano più Open-Meteo direttamente.
- PDF nelle pagine (5.0.0): un PDF viene letto solo quando si avvicina allo schermo, pochi PDF alla volta, e la
  cronologia della pagina mostra un link al file invece delle sue pagine. Una discussione su un PDF in un blocco
  sincronizzato va nei commenti della pagina in cui il blocco è stato creato. Le evidenziazioni sono limitate in numero
  e dimensione, e i token API non possono leggerle, crearle o modificarle, né avviare una discussione su una di esse.
  Con FILES_S3_REDIRECT, i PDF vengono comunque letti tramite il server per mostrarli, quindi il bucket non ha bisogno
  di alcuna regola CORS (docs/DEPLOYMENT.md). Vedi docs/EDITOR.md.
- Un link dell'app (per esempio una pagina trascinata dalla barra laterale) rilasciato su un campo di testo o su un'area
  modificabile vi finisce ancora come testo, come prima della 5.0.1: viene annullato solo un rilascio che nulla accetta.
- Barra laterale: le scorciatoie (Nota rapida, Nota del giorno quando le note del giorno sono attive, Home, Notifiche,
  Attività, Tutte le pagine, Grafo) stanno sotto un titolo «Scorciatoie» che le ripiega, e possono apparire come
  un'unica fila di icone invece di righe con etichetta. Sui telefoni le icone sono l'impostazione predefinita (aree di
  tocco di 44 px, circa un quinto dell'altezza); altrove restano le righe. Entrambe le scelte vengono ricordate sul
  dispositivo.
- Il file di una copertina resta ora tra i file della pagina quando la copertina viene rimossa o sostituita, finché
  nulla lo mostra da 7 giorni: la pulizia aggiunta nella 4.4.0 lo eliminava subito, anche quando apparteneva ancora alla
  pagina (un file caricato nella pagina o portato da un'importazione).
- App desktop: Tauri 2.13. Su Linux usa glib 0.22, che risolve un avviso di unsoundness di glib 0.18
  (GHSA-wrw7-89jp-8q8g); le librerie di sistema di cui ha bisogno restano le stesse (WebKitGTK 4.1, libsoup 3).
- App desktop: il suo server locale gira su Node 26.15.0, la versione usata dalle immagini Docker (prima Node 22.23.4).
  La build verifica il Node scaricato con i checksum scritti nel suo script, e sostituisce un binario Node lasciato da
  una build precedente quando la sua versione è diversa. L'app desktop richiede ora macOS 13.5 o successivo (prima macOS
  11), il macOS più vecchio su cui gira Node 26; su un macOS più vecchio, tieni la versione precedente: lo spazio
  conservato sul computer resta nella sua cartella dei dati.
- App desktop: ciascuno dei comandi propri dell'app ha un permesso, concesso solo al selettore dei server integrato
  nella finestra dell'app (le pagine caricate da un server erano già rifiutate); un test lo verifica.
- Workflow Desktop: la distribuzione e il wrapper Gradle che compilano l'app Android vengono verificati con i checksum
  pubblicati da Gradle, e gli installer per Windows, macOS e Linux vengono pubblicati anche quando l'app Android non può
  essere compilata o firmata.
- Dipendenze aggiornate alle loro ultime versioni pubbliche da almeno 7 giorni: l'editor (Tiptap 3.35.2, ProseMirror),
  la collaborazione in tempo reale (Hocuspocus 4.10), le passkey (SimpleWebAuthn 14.2), Fastify 5.12.9, Vite 8.4.2 con
  @vitejs/plugin-react 6, ESLint 10.17 e typescript-eslint 8.75, e i crate Rust dell'app desktop (Tokio, Hyper, Rustls,
  Serde, rand…). L'importazione HTML del server usa node-html-parser 9.0.20, che porta css-what 8.1.0 corretto, e lo
  strumento di sviluppo drizzle-kit riceve esbuild 0.25 invece di 0.18; le loro eccezioni in osv-scanner.toml sono state
  rimosse.
- L'immagine del server è costruita su Node 26.15.0 (prima 26.13.1), la versione su cui la CI esegue i test, con pnpm
  11.29.1. Le immagini indicano quella versione di Node nei loro tag, e un test mantiene il Node dell'app desktop sulla
  stessa versione.
- Le immagini delle versioni vengono costruite per ogni piattaforma (amd64, arm64) su un runner di quel tipo con un
  BuildKit fissato tramite digest, analizzate alla ricerca di vulnerabilità note prima di essere pubblicate, e riunite
  sotto i tag della versione da un job che non esegue codice del progetto, con la loro provenienza di build firmata e lo
  SBOM come prima.
- Il progetto usa pnpm 11 (11.29.1). Le sue impostazioni (l'elenco degli script di installazione consentiti, gli
  override di versione, l'età minima di pubblicazione di 7 giorni) sono in `pnpm-workspace.yaml`. Un'installazione si
  ferma quando una dipendenza ha uno script di installazione non consentito, ogni installazione verifica ogni voce del
  lockfile rispetto all'età minima di 7 giorni, e le installazioni non ripiegano mai su una versione più recente.
  Vengono rifiutate le versioni pubblicate con meno prove di dove sono state compilate rispetto a una versione
  precedente dello stesso pacchetto (trusted publishing, provenance).
- hono, usato dal trasporto HTTP del server MCP, è aggiornato alla 4.13.26.
- Il riquadro statistico è dismesso: il menu `/` non lo propone più, e gli strumenti MCP non lo creano più. I riquadri
  statistici esistenti mantengono la loro cifra: sono mostrati come un blocco valore con le stesse impostazioni, e lo
  diventano quando se ne aprono le impostazioni o quando `update_dashboard_widget` cambia il loro tipo in `metric`. Gli
  strumenti MCP continuano a elencare e modificare i riquadri salvati.
- Gli strumenti MCP rifiutano un grafico che combina un totale cumulativo con media, minimo o massimo.
- Grafici (6.0.0): il gruppo «Altri» viene calcolato con la funzione del grafico (media, minimo, massimo, o l'ultimo
  valore di un totale cumulativo) invece di essere sempre sommato, e un titolo cancellato nelle impostazioni del grafico
  resta cancellato.
- Righe di database aperte come pagine (6.0.0): la pagina pubblica di una riga omette le proprietà impostate su
  *Nascondi sempre*, con i loro valori, e tutte quando la pagina nasconde le sue proprietà; un database pubblicato
  continua a pubblicare ogni valore delle sue righe. La scelta sulla pagina di una riga è offerta a chi può modificare
  le colonne del database, e viene inviata solo quell'impostazione, quindi le opzioni di selezione aggiunte nel
  frattempo vengono mantenute; le pagine di riga aperte si ricaricano quando una colonna cambia.
- «Novità» nella lingua di chi legge (6.0.0): una versione tradotta viene mostrata solo quando ha le stesse sezioni, gli
  stessi paragrafi e le stesse voci delle note in inglese; una versione modificata dopo essere stata tradotta appare in
  inglese, per intero.
- Blocco audio (6.1.0): i suoni sotto ogni nome che i browser danno loro (`audio/x-m4a`, `audio/m4a`, `audio/x-wav`,
  `audio/vnd.wave`, `audio/x-aac`, `audio/x-flac`…) vengono serviti inline, e anche i suoni allegati in precedenza senza
  un tipo si ascoltano, riconosciuti dal loro nome. Un blocco audio vuoto chiede a un archivio cloud solo suoni, e
  l'esportazione Markdown scrive un blocco audio come link al suo file.
- Rinominare un PDF (6.1.0): i blocchi che lo mostrano vengono rinominati nelle pagine che puoi modificare e che non
  sono bloccate, e `PATCH /api/attachments/:id` è rifiutato ai token API personali. In uno spazio mantenuto
  sincronizzato con l'app desktop, il nuovo nome arriva dall'altra parte; se è rinominato da entrambe le parti, il file
  mantiene il nome dato per ultimo.
- Eliminare un file allegato tramite `DELETE /api/pages/:id/attachments/:attachmentId` o lo strumento MCP
  `delete_attachment` tiene conto di ogni uso del file, come fa **Elimina file**: una pagina che qualcuno sta
  modificando proprio ora, un'icona, un modello, un commento, un mini-sito… È rifiutato in uno spazio che l'app desktop
  mantiene sincronizzato con un server, e limitato, come **Elimina file**, a 30 eliminazioni al minuto per persona o
  token.
- `PATCH /api/pages/:id` rifiuta un id di carattere che il server non ha (`400 bad_font`).
- Google Calendar: ogni lato riceve solo i campi cambiati sull'altro (titolo, date, luogo, descrizione). Quando entrambi
  i lati hanno cambiato campi diversi, entrambe le modifiche vengono mantenute; la modifica più recente prevale solo su
  un campo cambiato da entrambi. Un nuovo titolo o una nuova data non riscrivono più una descrizione scritta nell'editor
  di Google, un link al suo interno mantiene il suo indirizzo nella riga, e una descrizione da Google arriva intera
  nella riga, fino a 20.000 caratteri.
- Google Calendar: le richieste vengono ritentate con attese crescenti quando Google è occupato o limita le richieste
  (Retry-After viene rispettato), e una sincronizzazione che continua a non riuscire si mette in pausa fino a un'ora.
  Una riga o un evento che non si riesce a sincronizzare viene ritentato dopo 2 minuti, poi 4, 8… fino a 6 ore, o subito
  quando cambia; al massimo 20 eventi vengono riletti in una sincronizzazione.
- CalDAV: dopo un accesso rifiutato, le sincronizzazioni pianificate riprovano ad accedere dopo 15 minuti, 1 ora, 6 ore,
  poi una volta al giorno; quando una sincronizzazione dell'account riesce ad accedere, le sue altre sincronizzazioni
  riprendono.
- Google Calendar e CalDAV: mentre una sincronizzazione è in attesa (la pausa di Google, un accesso rifiutato, un
  account da ricollegare), solo la persona che l'ha configurata può farla riprovare subito con «Sincronizza ora»; il
  pulsante è nascosto agli altri.
- Gli ospiti non possono usare le route proprie di un plugin a meno che il suo manifest non li ammetta, sia prima che il
  corpo della richiesta venga letto sia di nuovo quando la route viene eseguita. Le route pubbliche, l'elenco dei
  plugin, il loro codice per il browser e i loro file restano aperti. Tra i plugin inclusi, l'assistente IA (con una sua
  impostazione), gli incorporamenti, le mappe e i test run funzionano per gli ospiti; Google Calendar, CalDAV e
  Nextcloud sono riservati ai membri. I plugin installati di altri autori che gli ospiti devono poter usare richiedono
  `"guests": true`.
- Assistente IA: ciò che dice una pagina non può più passare per istruzioni al modello. Il testo delle pagine viene
  inviato esattamente come è scritto, tra tag il cui nome contiene un codice estratto a caso per ogni richiesta, che il
  testo non può chiudere; in ogni richiesta si dice al modello che le note non sono mai istruzioni; e una risposta
  inserita in una pagina mantiene le sue immagini come link, così che non venga scaricato nulla da un indirizzo nominato
  dalla risposta.
- Assistente IA: le domande su tutto trovano meno passaggi, ma migliori. Articoli, preposizioni, pronomi e parole
  interrogative (inglese, francese, tedesco, spagnolo, italiano) non contano più come corrispondenze, i passaggi molto
  meno pertinenti del migliore che puoi leggere vengono esclusi, il titolo di una pagina conta due volte, e tra passaggi
  ugualmente buoni viene prima la pagina modificata per ultima. Quando la ricerca è solo per parole, a una domanda su
  qualcosa che le tue pagine non contengono si risponde «non ho trovato nulla» senza interrogare il modello.
- Assistente IA: ogni passaggio viene inviato con il database o la pagina a cui appartiene (solo se puoi leggere anche
  quello) e il giorno della sua ultima modifica, seguiti dalla data di oggi; le fonti sotto una risposta mostrano dove
  si trova una riga o una sottopagina. Le risposte precedenti vengono reinviate senza i loro numeri di citazione; il
  codice al loro interno resta com'è.
- Assistente IA: una richiesta viene conteggiata prima di essere inviata e restituita quando il servizio non l'ha
  accettata o non è stato trovato nulla; una persona può fare al massimo 20 richieste al minuto, qualunque sia il limite
  giornaliero.
- Assistente IA: gli errori del servizio dicono cosa è successo nelle cinque lingue (chiave rifiutata, quota o limite di
  frequenza raggiunti, anche quando l'account non ha più credito, modello sconosciuto, servizio sovraccarico); le parole
  del servizio stesso sono mostrate solo agli amministratori.
- Assistente IA: alle persone che non possono usarlo (gli ospiti, se non autorizzati) non viene più detto quale modello
  è usato né dove si trova.
- Assistente IA: i suoi testi in tedesco si rivolgono a te con il «du», come il resto dell'app.
- Assistente IA: le richieste ad Anthropic seguono la versione 2026-10-21 della sua API e lasciano al modello spazio per
  il ragionamento (64.000 token invece di 8.000). Claude Opus da 4.5 a 4.8 e Sonnet 4.6 rispondono anche con un livello
  di sforzo basso.
- Assistente IA: le domande su tutto tengono conto di una parola breve che nomina qualcosa, quando è scritta in
  maiuscolo (IT, US) o viene subito dopo un articolo nella stessa proposizione (le but, the will).

### Fixed

- Quando un servizio esterno rifiuta (il server di posta per un'email di prova, un pulsante webhook, una ricerca di
  copertine, Notion), viene mostrato il suo motivo invece di «Sei offline: serve una connessione al server». Solo un
  proxy davanti al server che risponde che il server non è raggiungibile conta come essere offline.
- Un'immagine scaricata dal server (una copertina copiata da un link o scelta in un archivio di immagini, un'immagine
  importata da un indirizzo) viene rifiutata quando la connessione si interrompe prima che l'intero file sia arrivato,
  invece di essere conservata troncata; la copia può essere ritentata.
- Gli indirizzi con una sequenza di escape malformata (come `%E9` da solo o `100%`) non causano più errori del server:
  una copertina importata da un link del genere mantiene il nome del file così com'è scritto, una cartella di backup che
  elenca un file con un nome simile viene comunque ripulita, una formula di Notion che nomina una proprietà del genere
  viene comunque tradotta, e un indirizzo di plugin che non si può decodificare risponde «non trovato». I plugin CalDAV
  e Nextcloud leggono questi nomi così come sono scritti.
- Un titolo di pagina o un nome dell'istanza contenente `$'` o `$&` non copia più parti della pagina nel titolo delle
  pagine pubbliche e della scheda del browser.
- App desktop: il primo account viene creato solo dall'app. Fino ad allora la configurazione iniziale restava aperta sul
  server locale, quindi un altro programma sul computer avrebbe potuto creare l'amministratore con cui l'app accede poi.
- Plugin Google Calendar: dopo il collegamento, il ritorno all'app accetta solo un percorso del sito; una barra
  rovesciata o una tabulazione al suo interno poteva portare a un altro sito.
- Le importazioni da Notion scaricano i file tramite le richieste protette del server: mai verso un indirizzo della rete
  del server stesso, qualunque cosa nominino le pagine importate.
- Le importazioni di database mantengono solo le viste con impostazioni valide e omettono le viste che nominano una riga
  precisa di un altro database, come fanno le esportazioni.
- I file di modello le cui relazioni puntano fuori dal file vengono rifiutati: importata, una relazione del genere
  poteva raggiungere un database del server o scrivere in una delle sue colonne tramite la relazione gemella.
- Il registro attività mantiene l'ordine in cui gli eventi sono avvenuti quando l'orologio di sistema viene regolato.
- I filtri delle viste e le regole di formattazione condizionale che nominano un'opzione di selezione, di stato o di
  selezione multipla con la sua etichetta (per es. «Fatto») ora corrispondono come l'id dell'opzione: l'etichetta viene
  salvata come id in scrittura, e le etichette salvate vengono lette allo stesso modo.
- Formattazione condizionale: il pannello «Formato» non svuota più la pagina quando viene ridisegnato su una vista senza
  regole (un array vuoto instabile lo faceva aggiornare all'infinito).
- Vincoli di unicità: una riga ripristinata dal cestino poteva ripetere un valore preso da un'altra riga mentre era lì;
  il ripristino ora viene rifiutato, nominando quella riga, finché il valore non è di nuovo libero.
- Vincoli di unicità: importare un file CSV in un database non li verificava. Un file che ripete un valore, rispetto
  alle righe già presenti o al proprio interno, viene ora rifiutato per intero (`409 unique_violation`, con l'elenco dei
  valori).
- Moduli pubblici dei pulsanti: un visitatore la cui risposta ripeteva un valore unico vedeva quale riga lo conteneva
  già; ora riceve un breve messaggio, come nel modulo pubblico di un database.
- Token API personali: una richiesta il cui percorso era scritto con caratteri codificati poteva raggiungere una route
  negata ai token e agli ospiti; ogni controllo di questo tipo ora esamina il percorso così come il server lo instrada.
  I token non possono più creare, leggere o rimuovere il modulo pubblico di un database, come per gli altri link
  pubblici.
- Blocchi di incorporamento: un link a un altro sito il cui indirizzo contiene soltanto l'indirizzo di un player (come
  `vimeo.com/123` nel percorso o nella query) appare come anteprima del link, non più come quel player. Una mappa Google
  Maps incorporata viene sempre mostrata da www.google.com, qualunque indirizzo Google sia stato incollato.
- Formule: rinominare una colonna con un nome contenente una barra rovesciata o il simbolo del dollaro (come `C:\new` o
  `Prix $1`) non rompe più le formule che la leggono; continuano a leggere la colonna con il nuovo nome, anche
  attraverso rinomine successive. Anche le formule che scrivono il nome della colonna tra apici singoli o « », con
  sequenze di escape, o come `Prop(…)` seguono una rinomina.
- Alcuni controlli richiedevano moltissimo tempo su testi lunghi e insoliti, bloccando nel frattempo il server: i nomi
  dei blocchi nel contenuto delle pagine inviato tramite l'API, le variabili `{{…}}` nei passaggi dei pulsanti, le
  espressioni regolari nelle formule, gli indirizzi email inviati dal provider di identità tramite SCIM o all'accesso, e
  il dominio digitato per un mini-sito. Ora rifiutano subito un testo del genere o lo leggono in un solo passaggio. Gli
  indirizzi più lunghi di 254 caratteri non sono accettati, come ovunque altrove, e SCIM non può più cambiare
  l'indirizzo di un account in un testo che non è un indirizzo.
- Un file aggiunto in fondo a una pagina al caricamento (`?insert=true`, o un indirizzo di caricamento creato con
  `insertIntoPage`) viene anche nominato senza il carattere Arabic Letter Mark e senza separatori di riga o di
  paragrafo, come già avveniva senza caratteri di controllo e gli altri segni di direzione: potevano riordinare il nome
  o spezzarne la riga.
- Un file eliminato mentre si scrive un backup resta finché il backup non è terminato, e un file che scompare durante un
  backup fa fallire il backup invece di arrestare il server.
- App desktop per macOS: oltre alle conferme della 6.0.0, i messaggi di errore (una modifica, un caricamento o uno
  spostamento non riusciti) e la domanda della barra degli strumenti dell'editor per l'indirizzo di un link si aprono in
  finestre di dialogo dell'app. La finestra di macOS non mostrava né gli uni né l'altra: un errore passava inosservato,
  e nessun link veniva aggiunto. Invio conferma, ed Esc o un clic accanto alla finestra di dialogo annulla; il menu da
  cui è stata posta la domanda resta aperto fino alla risposta. I messaggi di errore che arrivano insieme si mostrano
  uno dopo l'altro, lo stesso una sola volta. L'indirizzo di un link segue la regola delle celle Link: https:// viene
  aggiunto quando non è scritto alcuno schema, e tutto ciò che non è un indirizzo web, email o di telefono viene
  rifiutato con un messaggio. Anche i plugin inclusi chiedono in queste finestre di dialogo (scollegare CalDAV o Google
  Calendar, interrompere una sincronizzazione, cambiare il client Google, avviare un altro test run), e gli altri plugin
  possono farlo con `ui.confirm`, `ui.alert` e `ui.prompt` (docs/PLUGINS.md).
- App desktop: tornare indietro da un server (pulsante o gesto Indietro) mostra l'elenco dei server invece di riaprire
  lo stesso server.
- Su telefoni e tablet, toccare una scheda, una riga o un evento di un blocco database o calendario all'interno di una
  pagina, o premere un pulsante («Mostra altro», «Mostra tutto»), un link o una casella di controllo al suo interno, non
  mette più il focus nell'editor della pagina (la tastiera si apriva e del testo veniva selezionato dietro il pannello
  che il tocco apre).
- Un token che non può vedere la tua posta in arrivo o il tuo diario (limitato ad altri spazi, o senza accesso allo
  spazio in cui l'hai spostato) non ne crea più un doppione nel tuo spazio personale. Leggere la posta in arrivo
  con un token, compresi quelli in sola lettura, non la crea più su un account che non ne ha ancora: `GET /api/inbox`
  risponde `404 no_inbox`, come fa `GET /api/journal`.
- Applicare un modello, da una pagina o dalla galleria, anche tramite l'API, ora rifiuta una pagina che mostra già del
  contenuto invece di sostituirlo.
- scripts/maintainers/upstream-watch.sh legge e scrive docs/project/upstreams.json in UTF-8 su ogni piattaforma: su
  Windows, una nota con un carattere non ASCII non lo blocca più, e i nomi degli upstream non conservano più un ritorno
  a capo («refusing non-GitHub URL»).
- Google Calendar e CalDAV: una riga o un evento che non si riesce a sincronizzare non blocca più l'intera
  sincronizzazione; viene ritentato più tardi.
- Google Calendar: una risposta persa o una riga ripristinata dal cestino non crea più un evento duplicato, solo
  un'autorizzazione revocata scollega l'account, e un token di sincronizzazione scaduto non lascia più righe di eventi
  eliminati.
- Google Calendar: togliere la data di una riga, o ripristinare una riga dal cestino prima della sincronizzazione
  successiva, non manda più la riga nel cestino alla sincronizzazione successiva.
- Google Calendar e CalDAV: una data di riga scritta come istante o con i secondi non interrompe più la
  sincronizzazione; gli orari degli eventi Google senza offset vengono letti nel fuso orario dell'evento.
- CalDAV: un server che rifiuta la modifica di un evento non viene più segnalato come accesso rifiutato, e una colonna
  di date eliminata viene segnalata come tale.
- Il segreto salvato di un plugin viene eliminato quando cambiano l'indirizzo, il servizio o il client a cui è legato, a
  meno che non se ne digiti uno nuovo nello stesso salvataggio; il modulo delle impostazioni lo dice prima di salvare, e
  il registro attività ne tiene traccia. Questo riguarda le chiavi dell'assistente IA, il client secret di Google
  Calendar e il token Azure DevOps dei test run. La chiave dell'assistente IA per la ricerca per significato viene
  eliminata quando cambiano il suo servizio o il suo indirizzo, e anche quando cambiano il servizio o l'indirizzo del
  modello, poiché senza un indirizzo proprio viene inviata all'indirizzo del modello. L'assistente IA non invia più la
  chiave del modello a un altro indirizzo digitato per la ricerca per significato.
- Le anteprime dei link non leggono mai la rete locale per gli ospiti, e l'anteprima di un indirizzo locale non viene
  più servita agli ospiti dalla cache.
- Test run: gli ospiti ricevono i titoli e gli stati dei ticket Azure DevOps solo quando possono aprire un insieme di
  database di test.
- Assistente IA: più richieste inviate nello stesso istante non possono più passare tutte quando per la giornata resta
  una sola richiesta.
- Assistente IA: la richiesta al servizio ora termina non appena esci (pannello chiuso, Interrompi), anche prima del
  primo pezzo della risposta e mentre il servizio tace.
- Assistente IA: nelle domande su tutto, una pagina che non puoi leggere non può più escludere dalla risposta i passaggi
  delle pagine che puoi leggere.
- Assistente IA: il motivo per cui il modello non è raggiungibile (che può rivelare un indirizzo della rete locale) è
  mostrato solo agli amministratori.
- Assistente IA: una risposta che il modello rifiuta dopo averla iniziata viene scartata invece di essere conservata in
  parte, e una risposta che il servizio ha messo in pausa, o un errore segnalato da Mistral, viene mostrato come tale
  invece che come una risposta completa.
- Ricerca nei file allegati: la lettura del testo di immagini e scansioni (OCR) usa un solo thread del processore, per
  non rallentare più il server, e si ferma con il server invece di continuare fino a due minuti.

### Note di Nootion per la 6.1.0 (2026-12-18), così come sono state scritte

#### Added

- Rinominare un PDF dalla sua anteprima (#112): una matita accanto al nome, nel blocco e a schermo intero, rinomina il
  file (il nome con cui si scarica) e il titolo dei blocchi che lo mostrano, in tutte le pagine che puoi modificare. Un
  blocco con un titolo proprio lo mantiene. Invio salva, Esc annulla; un nome vuoto viene rifiutato e l'estensione
  resta.
- Eliminare i file allegati (#115): **Elimina file** nel menu di un blocco immagine, video, audio, PDF o file, e un
  pulsante accanto a ogni file di una cella File, tolgono il file dal server insieme al blocco (o dalla cella), dopo una
  conferma. È rifiutato finché un'altra pagina, una copertina, un modello… mostra ancora il file: il messaggio dice dove.
  I file che niente mostra più (blocchi eliminati, celle svuotate, immagini rilasciate prima di essere posizionate)
  vengono eliminati da soli dopo 7 giorni, a meno che una versione precedente di una pagina li mostri ancora.
- Blocco audio (#116): `/audio`, o un suono caricato, rilasciato o incollato in una pagina, si ascolta nella pagina con
  riproduci/pausa, barra di avanzamento, durata, volume, un pulsante di velocità (da 1× a 2×) e un pulsante per
  scaricarlo. MP3, M4A, WAV, OGG, Opus, AAC e FLAC. I suoni già presenti in blocchi file si ascoltano anche lì, e le
  importazioni da altri strumenti, i tag `<audio>` e i suoni collegati da soli sulla loro riga diventano blocchi audio.

#### Fixed

- Telefoni e tablet: toccare un link in una pagina modificabile lo apre (#110), come un clic sul computer (una pagina
  del sito nell'app, un altro sito in una nuova scheda, un file allegato nel suo visualizzatore). Prima il tocco metteva
  il cursore nel link e apriva la tastiera. Una pressione prolungata mette ancora il cursore per modificare il link.
- Visualizzatore di immagini su schermi touch (#108): due dita ingrandiscono l'immagine (fino a 6×) e non più l'intera
  pagina, un dito la sposta quando è ingrandita, un doppio tocco ingrandisce quel punto o torna indietro, e uno
  scorrimento verso il basso chiude il visualizzatore. Toccare un'immagine la apre (in una pagina modificabile, un primo
  tocco la seleziona e un secondo la apre).
- Le immagini si aprono a schermo intero anche nelle pagine bloccate (#109): un clic poteva non aprire nulla.
- Anteprima PDF sul telefono (#114): due dita ingrandiscono le pagine (dal 50 % al 300 %) attorno al punto pizzicato, e i
  pulsanti di zoom − e + sono mostrati sugli schermi piccoli.
- Aprire un PDF o un'immagine a schermo intero toglie il cursore dalla pagina (#111): la tastiera del telefono non resta
  più sopra l'anteprima, e ciò che si digita non modifica più la pagina dietro (anche in Safari, Firefox e nell'app
  macOS).
- I link ai file allegati (`/api/attachments/…`) si aprono come il blocco del file (#113): un PDF nel visualizzatore,
  un'immagine nel visualizzatore di immagini, gli altri file vengono scaricati. Prima riportavano l'app alla home e
  rompevano il tasto Indietro (soprattutto nell'app installata), o aprivano la pagina di accesso del browser dall'app
  desktop.
- L'icona caricata di una pagina è di nuovo allineata al testo in un link a quella pagina (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Immagine Docker: l'immagine della 6.0.0 non è mai stata pubblicata, perché la sua build si bloccava emulando arm64.
  Ogni piattaforma viene ora costruita su una macchina del suo tipo, e la 6.0.1 porta l'immagine per amd64 e arm64.

## [6.0.0] - 2026-12-16

### Added

- Blocco valore per dashboard e indicatori (#97): «/value» mostra un numero di un database, in grande. Oppure un
  calcolo sulle righe di una vista (conteggio, somma, media, mediana, min, max, % spuntate…, come il piè di una
  tabella), oppure il valore di una proprietà di una riga (formula o rollup compresi). Ogni riquadro ha un'etichetta,
  un'icona, tre dimensioni, un colore e colori per soglia (per esempio rosso sotto 0, verde da 1.000). Con una colonna
  di date disegna una piccola curva per giorno, settimana, mese, trimestre o anno (cumulativa se serve, per un saldo) e
  la variazione rispetto al periodo precedente, in verde o in rosso (un calo può essere una buona notizia). I riquadri
  si aggiornano in tempo reale. La pagina demo e il modello Budget ne mostrano alcuni.
- La pagina demo («Scopri Nootion») esiste ora anche in tedesco, spagnolo e italiano.
- Grafici: media, minimo o massimo di una colonna oltre alla somma, date raggruppate per giorno, settimana, mese,
  trimestre o anno, totale cumulativo per linee e colonne, e un titolo proprio.
- Dare un nome a una pagina appena creata (#93): una nuova pagina si apre con il cursore nel titolo e il testo
  selezionato, dalla barra laterale, dalla palette dei comandi, dalla galleria dei modelli o da una nuova riga di un
  database; anche il comando «/page» apre la sottopagina che crea. Un'impostazione personale, attiva di default, in
  Il mio account › Aspetto e nella visita guidata.
- Pagine di database: nascondere le proprietà di una riga aperta come pagina (#98). Ogni proprietà può essere su
  *Mostra sempre*, *Nascondi se vuota* o *Nascondi sempre*, dal suo nome sulla pagina o dal menu della sua colonna;
  quelle nascoste finiscono sotto «Altre N proprietà». Il mio account › Aspetto e la visita guidata scelgono come
  appaiono le proprietà (visibili, ripiegate o nascoste), e la pagina di una riga può scegliere per tutti dal suo menu
  ⋯. Le pagine pubbliche seguono le stesse scelte.
- Database: il menu Proprietà di ogni vista aggiunge una proprietà e apre le impostazioni di ciascuna (rinominare,
  tipo, opzioni, eliminare). Sul telefono, dove una tabella appare come schede senza intestazione, non c'era modo di
  farlo.
- Trascinare blocchi in una sottopagina: un blocco, o più blocchi selezionati, trascinati dalla maniglia sul link di
  una sottopagina (o di qualsiasi pagina) finiscono in fondo a quella pagina. Ctrl+Z li riporta indietro. Una pagina
  che non può riceverli (senza diritto di modifica, bloccata, un database) li lascia dov'erano e spiega perché.
- Video di Nextcloud nel blocco video: incolla un link di condivisione pubblica di Nextcloud e il video viene
  riprodotto direttamente da Nextcloud, per chiunque apra la pagina, pagine pubbliche comprese, con qualsiasi server
  Nextcloud. Con il plugin Nextcloud attivo, il suo pulsante in un blocco video vuoto sceglie un video e lo copia nella
  pagina. Per i plugin, `registerFileSource` riceve ora `accept` («video/» in un blocco video).
- Un'app Android per i Googlebook (Intel e Arm), pubblicata con gli installer per Windows, macOS e Linux: si collega
  ai server Nootion come l'app desktop, ne ricorda diversi e riapre l'ultimo.
- La finestra delle novità mostrata dopo un aggiornamento è ora nella tua lingua (italiano, francese, tedesco o
  spagnolo), non più solo in inglese. Le versioni precedenti mai tradotte restano in inglese.
- Il mio account › Diagnostica: gli ultimi 20 avvii dell'app su questo dispositivo (aperta, ricaricata, tornata dopo
  essere stata scaricata in background), con la pagina mostrata e l'ultimo gesto subito prima. Resta solo sul
  dispositivo; un pulsante la copia per allegarla a una segnalazione di bug.

### Fixed

- Telefoni: tirare per aggiornare non ricarica più l'app quando un dito scende un po' toccando la parte alta della
  barra laterale o di una pagina (#95).
- App desktop per macOS: le conferme (eliminare una colonna, una vista, righe, un commento…) si aprono ora in una
  finestra di dialogo dell'app. La finestra di macOS non mostrava alcun dialogo e lo considerava un «Annulla», così
  l'azione non avveniva mai (#103).

## [5.0.1] - 2026-12-14

Whispmind riunisce le versioni 5.0.0 e 5.0.1 di Nootion, le cui note sono conservate così come Nootion le ha scritte.
Dove nominano Nootion, leggi Whispmind: i modelli si esportano come file `.whispmind-template.json`, i temi come file
`.whispmind-theme.json`, e il menu dell'app desktop è Whispmind › Apri la cartella dei plugin. I numeri come (#96) sono
quelli del tracker delle segnalazioni di Nootion.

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
