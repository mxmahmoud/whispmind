# Registro delle modifiche (italiano)

Traduzione delle note di versione di [CHANGELOG.md](../CHANGELOG.md), mostrata nella finestra «Novità di Whispmind»
dopo un aggiornamento. Una versione assente da questo file viene mostrata in inglese.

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
