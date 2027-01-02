// "caldav" plugin, browser side: the "/caldav" block connects a CalDAV account, sets up a sync, then shows how it is
// going (when it last ran and what that changed, what failed, and a form to connect again when the server refuses the
// login). A calendar can also be followed by its address (an .ics link, read only), which needs no account.

export const TEXTS = {
  en: {
    title: "CalDAV calendar",
    intro:
      "Sync a database with a calendar of your CalDAV server (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…), both ways: rows with a date become events, and events created, moved or deleted in the calendar change the database.",
    connectIntro: "iCloud, Fastmail, Nextcloud: use an app password.",
    server: "Server address",
    serverHelp: "e.g. https://cloud.example.org/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Server: {url}",
    username: "User name",
    password: "Password",
    connect: "Connect",
    connecting: "Connecting…",
    reconnect: "Connect again",
    connectedAs: "Account: {account}",
    disconnect: "Disconnect",
    confirmDisconnect: "Disconnect your CalDAV account? Your syncs will stop.",
    database: "Database",
    dateColumn: "Date column",
    calendar: "Calendar",
    timeZone: "Time zone of the times",
    choose: "Choose…",
    noDateColumn: "This database has no date column.",
    noCalendar: "No calendar of this account can hold events.",
    start: "Sync",
    starting: "First sync…",
    synced: "{database} ⇄ {calendar}",
    details: 'Column "{column}" · {events} events · {timeZone} · set up by {owner}',
    lastSync: "Synced {when}",
    nextTry: "Next try at {time}",
    result: "{received} from the calendar · {sent} to the calendar",
    failed: "{n} could not be synced. First one: {problem}",
    never: "Not synced yet",
    syncNow: "Sync now",
    stop: "Stop syncing",
    confirmStop: "Stop syncing? Events already in the calendar stay there.",
    gone: "This sync no longer exists.",
    setUpAgain: "Set up again",
    loading: "Loading…",
    justNow: "just now",
    minutesAgo: "{n} min ago",
    hoursAgo: "{n} h ago",
    tip: "Tip: a calendar made for this keeps your other events out of the database.",
    bothLine: "Changes go both ways, deletions too.",
    tabAccount: "CalDAV account",
    tabAddress: "Calendar address (read only)",
    feedIntro: "Follow a calendar by its address (an .ics link, for example the secret address a calendar offers for sharing). Its events appear in a database, and nothing is written back to the calendar.",
    feedAddress: "Calendar address",
    feedAddressHelp: "Keep it secret: anyone who has this address can read the calendar. It is stored encrypted and never shown again.",
    feedAddressLine: "Whoever has this address can read the calendar.",
    feedName: "Name (optional)",
    feedTip: "The address is read again every 15 minutes. An event removed from the calendar sends its row to the trash.",
    feedLine: "An event gone from the calendar sends its row to the trash.",
    feedStart: "Follow",
    feedReading: "Reading the calendar…",
    feedSynced: "{database} ⇠ {calendar}",
    feedDetails: 'Column "{column}" · {events} events · {timeZone} · read only · set up by {owner} · {address}',
    feedResult: "{received} changed from the calendar",
    feedUnchanged: "Calendar unchanged",
    feedConfirmStop: "Stop following this calendar? The rows already made stay in the database.",
  },
  fr: {
    title: "Agenda CalDAV",
    intro:
      "Synchronisez une base de données avec un agenda de votre serveur CalDAV (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…), dans les deux sens : les lignes datées deviennent des événements, et les événements créés, déplacés ou supprimés dans l'agenda modifient la base.",
    connectIntro: "iCloud, Fastmail, Nextcloud : utilisez un mot de passe d'application.",
    server: "Adresse du serveur",
    serverHelp: "par exemple https://cloud.exemple.fr/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Serveur : {url}",
    username: "Nom d'utilisateur",
    password: "Mot de passe",
    connect: "Se connecter",
    connecting: "Connexion…",
    reconnect: "Se reconnecter",
    connectedAs: "Compte : {account}",
    disconnect: "Se déconnecter",
    confirmDisconnect: "Déconnecter votre compte CalDAV ? Vos synchronisations s'arrêteront.",
    database: "Base de données",
    dateColumn: "Colonne date",
    calendar: "Agenda",
    timeZone: "Fuseau horaire des heures",
    choose: "Choisir…",
    noDateColumn: "Cette base n'a pas de colonne date.",
    noCalendar: "Aucun agenda de ce compte ne peut contenir d'événements.",
    start: "Synchroniser",
    starting: "Première synchronisation…",
    synced: "{database} ⇄ {calendar}",
    details: "Colonne « {column} » · {events} événements · {timeZone} · mise en place par {owner}",
    lastSync: "Synchronisé {when}",
    nextTry: "Prochain essai à {time}",
    result: "{received} depuis l'agenda · {sent} vers l'agenda",
    failed: "{n} non synchronisé(s). Le premier : {problem}",
    never: "Pas encore synchronisé",
    syncNow: "Synchroniser maintenant",
    stop: "Arrêter la synchro",
    confirmStop: "Arrêter la synchronisation ? Les événements déjà dans l'agenda y restent.",
    gone: "Cette synchronisation n'existe plus.",
    setUpAgain: "La remettre en place",
    loading: "Chargement…",
    justNow: "à l'instant",
    minutesAgo: "il y a {n} min",
    hoursAgo: "il y a {n} h",
    tip: "Astuce : un agenda créé pour l'occasion évite d'importer tous vos autres événements dans la base.",
    bothLine: "Les modifications vont dans les deux sens, suppressions comprises.",
    tabAccount: "Compte CalDAV",
    tabAddress: "Adresse d'agenda (lecture seule)",
    feedIntro: "Suivez un agenda par son adresse (un lien .ics, par exemple l'adresse secrète qu'un agenda propose pour le partage). Ses événements apparaissent dans une base de données, et rien n'est écrit dans l'agenda.",
    feedAddress: "Adresse de l'agenda",
    feedAddressHelp: "Gardez-la secrète : toute personne qui a cette adresse peut lire l'agenda. Elle est conservée chiffrée et n'est plus jamais affichée.",
    feedAddressLine: "Qui a cette adresse peut lire l'agenda.",
    feedName: "Nom (facultatif)",
    feedTip: "L'adresse est relue toutes les 15 minutes. Un événement retiré de l'agenda envoie sa ligne à la corbeille.",
    feedLine: "Un événement retiré de l'agenda envoie sa ligne à la corbeille.",
    feedStart: "Suivre",
    feedReading: "Lecture de l'agenda…",
    feedSynced: "{database} ⇠ {calendar}",
    feedDetails: 'Colonne « {column} » · {events} événements · {timeZone} · lecture seule · mise en place par {owner} · {address}',
    feedResult: "{received} modifiés depuis l'agenda",
    feedUnchanged: "Agenda inchangé",
    feedConfirmStop: "Arrêter de suivre cet agenda ? Les lignes déjà créées restent dans la base de données.",
  },
  de: {
    title: "CalDAV-Kalender",
    intro:
      "Synchronisiere eine Datenbank mit einem Kalender deines CalDAV-Servers (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…), in beide Richtungen: Zeilen mit Datum werden zu Terminen, und im Kalender erstellte, verschobene oder gelöschte Termine ändern die Datenbank.",
    connectIntro: "iCloud, Fastmail, Nextcloud: Nimm ein App-Passwort.",
    server: "Serveradresse",
    serverHelp: "z. B. https://cloud.example.org/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Server: {url}",
    username: "Benutzername",
    password: "Passwort",
    connect: "Verbinden",
    connecting: "Wird verbunden…",
    reconnect: "Erneut verbinden",
    connectedAs: "Konto: {account}",
    disconnect: "Trennen",
    confirmDisconnect: "Dein CalDAV-Konto trennen? Deine Synchronisierungen werden beendet.",
    database: "Datenbank",
    dateColumn: "Datumsspalte",
    calendar: "Kalender",
    timeZone: "Zeitzone der Uhrzeiten",
    choose: "Auswählen…",
    noDateColumn: "Diese Datenbank hat keine Datumsspalte.",
    noCalendar: "Kein Kalender dieses Kontos kann Termine aufnehmen.",
    start: "Synchronisieren",
    starting: "Erste Synchronisierung…",
    synced: "{database} ⇄ {calendar}",
    details: "Spalte „{column}“ · {events} Termine · {timeZone} · eingerichtet von {owner}",
    lastSync: "Synchronisiert {when}",
    nextTry: "Nächster Versuch um {time}",
    result: "{received} aus dem Kalender · {sent} in den Kalender",
    failed: "{n} nicht synchronisiert. Das erste Problem: {problem}",
    never: "Noch nicht synchronisiert",
    syncNow: "Jetzt synchronisieren",
    stop: "Synchronisierung beenden",
    confirmStop: "Synchronisierung beenden? Termine, die schon im Kalender sind, bleiben dort.",
    gone: "Diese Synchronisierung gibt es nicht mehr.",
    setUpAgain: "Neu einrichten",
    loading: "Wird geladen…",
    justNow: "gerade eben",
    minutesAgo: "vor {n} Min.",
    hoursAgo: "vor {n} Std.",
    tip: "Tipp: Mit einem eigenen Kalender dafür bleiben deine anderen Termine aus der Datenbank heraus.",
    bothLine: "Änderungen gehen in beide Richtungen, auch Löschungen.",
    tabAccount: "CalDAV-Konto",
    tabAddress: "Kalenderadresse (nur lesen)",
    feedIntro: "Abonniere einen Kalender über seine Adresse (ein .ics-Link, zum Beispiel die geheime Adresse, die ein Kalender zum Teilen anbietet). Seine Termine erscheinen in einer Datenbank, und in den Kalender wird nichts geschrieben.",
    feedAddress: "Kalenderadresse",
    feedAddressHelp: "Halte sie geheim: Jeder, der diese Adresse hat, kann den Kalender lesen. Sie wird verschlüsselt gespeichert und nie wieder angezeigt.",
    feedAddressLine: "Wer diese Adresse hat, kann den Kalender lesen.",
    feedName: "Name (optional)",
    feedTip: "Die Adresse wird alle 15 Minuten neu gelesen. Wird ein Termin aus dem Kalender entfernt, kommt seine Zeile in den Papierkorb.",
    feedLine: "Ein im Kalender entfernter Termin bringt seine Zeile in den Papierkorb.",
    feedStart: "Abonnieren",
    feedReading: "Kalender wird gelesen…",
    feedSynced: "{database} ⇠ {calendar}",
    feedDetails: 'Spalte „{column}“ · {events} Termine · {timeZone} · nur lesen · eingerichtet von {owner} · {address}',
    feedResult: "{received} aus dem Kalender geändert",
    feedUnchanged: "Kalender unverändert",
    feedConfirmStop: "Diesen Kalender nicht mehr abonnieren? Die schon erstellten Zeilen bleiben in der Datenbank.",
  },
  es: {
    title: "Calendario CalDAV",
    intro:
      "Sincroniza una base de datos con un calendario de tu servidor CalDAV (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…), en ambos sentidos: las filas con fecha se convierten en eventos, y los eventos creados, movidos o eliminados en el calendario cambian la base de datos.",
    connectIntro: "iCloud, Fastmail, Nextcloud: usa una contraseña de aplicación.",
    server: "Dirección del servidor",
    serverHelp: "p. ej. https://cloud.example.org/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Servidor: {url}",
    username: "Nombre de usuario",
    password: "Contraseña",
    connect: "Conectar",
    connecting: "Conectando…",
    reconnect: "Volver a conectar",
    connectedAs: "Cuenta: {account}",
    disconnect: "Desconectar",
    confirmDisconnect: "¿Desconectar tu cuenta CalDAV? Tus sincronizaciones se detendrán.",
    database: "Base de datos",
    dateColumn: "Columna de fecha",
    calendar: "Calendario",
    timeZone: "Zona horaria de las horas",
    choose: "Elegir…",
    noDateColumn: "Esta base de datos no tiene ninguna columna de fecha.",
    noCalendar: "Ningún calendario de esta cuenta puede contener eventos.",
    start: "Sincronizar",
    starting: "Primera sincronización…",
    synced: "{database} ⇄ {calendar}",
    details: "Columna «{column}» · {events} eventos · {timeZone} · configurada por {owner}",
    lastSync: "Sincronizado {when}",
    nextTry: "Próximo intento a las {time}",
    result: "{received} desde el calendario · {sent} hacia el calendario",
    failed: "{n} sin sincronizar. El primero: {problem}",
    never: "Aún sin sincronizar",
    syncNow: "Sincronizar ahora",
    stop: "Detener la sincronización",
    confirmStop: "¿Detener la sincronización? Los eventos que ya están en el calendario se quedan allí.",
    gone: "Esta sincronización ya no existe.",
    setUpAgain: "Configurar de nuevo",
    loading: "Cargando…",
    justNow: "ahora mismo",
    minutesAgo: "hace {n} min",
    hoursAgo: "hace {n} h",
    tip: "Consejo: un calendario creado para esto mantiene tus otros eventos fuera de la base de datos.",
    bothLine: "Los cambios van en ambos sentidos, también las eliminaciones.",
    tabAccount: "Cuenta CalDAV",
    tabAddress: "Dirección de calendario (solo lectura)",
    feedIntro: "Sigue un calendario por su dirección (un enlace .ics, por ejemplo la dirección secreta que un calendario ofrece para compartirlo). Sus eventos aparecen en una base de datos y no se escribe nada en el calendario.",
    feedAddress: "Dirección del calendario",
    feedAddressHelp: "Mantenla en secreto: quien tenga esta dirección puede leer el calendario. Se guarda cifrada y no se vuelve a mostrar.",
    feedAddressLine: "Quien tenga esta dirección puede leer el calendario.",
    feedName: "Nombre (opcional)",
    feedTip: "La dirección se vuelve a leer cada 15 minutos. Un evento que se quita del calendario envía su fila a la papelera.",
    feedLine: "Un evento quitado del calendario envía su fila a la papelera.",
    feedStart: "Seguir",
    feedReading: "Leyendo el calendario…",
    feedSynced: "{database} ⇠ {calendar}",
    feedDetails: "Columna «{column}» · {events} eventos · {timeZone} · solo lectura · configurada por {owner} · {address}",
    feedResult: "{received} cambiados desde el calendario",
    feedUnchanged: "Calendario sin cambios",
    feedConfirmStop: "¿Dejar de seguir este calendario? Las filas ya creadas se quedan en la base de datos.",
  },
  it: {
    title: "Calendario CalDAV",
    intro:
      "Sincronizza un database con un calendario del tuo server CalDAV (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…), in entrambi i versi: le righe con una data diventano eventi, e gli eventi creati, spostati o eliminati nel calendario modificano il database.",
    connectIntro: "iCloud, Fastmail, Nextcloud: usa una password per le app.",
    server: "Indirizzo del server",
    serverHelp: "ad es. https://cloud.example.org/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Server: {url}",
    username: "Nome utente",
    password: "Password",
    connect: "Collega",
    connecting: "Collegamento…",
    reconnect: "Collega di nuovo",
    connectedAs: "Account: {account}",
    disconnect: "Scollega",
    confirmDisconnect: "Scollegare il tuo account CalDAV? Le tue sincronizzazioni si fermeranno.",
    database: "Database",
    dateColumn: "Colonna data",
    calendar: "Calendario",
    timeZone: "Fuso orario degli orari",
    choose: "Scegli…",
    noDateColumn: "Questo database non ha colonne di tipo data.",
    noCalendar: "Nessun calendario di questo account può contenere eventi.",
    start: "Sincronizza",
    starting: "Prima sincronizzazione…",
    synced: "{database} ⇄ {calendar}",
    details: "Colonna «{column}» · {events} eventi · {timeZone} · impostata da {owner}",
    lastSync: "Sincronizzato {when}",
    nextTry: "Prossimo tentativo alle {time}",
    result: "{received} dal calendario · {sent} verso il calendario",
    failed: "{n} non sincronizzati. Il primo: {problem}",
    never: "Non ancora sincronizzato",
    syncNow: "Sincronizza ora",
    stop: "Ferma la sincronizzazione",
    confirmStop: "Fermare la sincronizzazione? Gli eventi già nel calendario restano lì.",
    gone: "Questa sincronizzazione non esiste più.",
    setUpAgain: "Imposta di nuovo",
    loading: "Caricamento…",
    justNow: "proprio ora",
    minutesAgo: "{n} min fa",
    hoursAgo: "{n} h fa",
    tip: "Suggerimento: un calendario creato apposta tiene gli altri tuoi eventi fuori dal database.",
    bothLine: "Le modifiche vanno in entrambi i sensi, anche le eliminazioni.",
    tabAccount: "Account CalDAV",
    tabAddress: "Indirizzo del calendario (sola lettura)",
    feedIntro: "Segui un calendario tramite il suo indirizzo (un link .ics, per esempio l'indirizzo segreto che un calendario offre per la condivisione). I suoi eventi compaiono in un database e nulla viene scritto nel calendario.",
    feedAddress: "Indirizzo del calendario",
    feedAddressHelp: "Tienilo segreto: chiunque abbia questo indirizzo può leggere il calendario. Viene conservato cifrato e non viene più mostrato.",
    feedAddressLine: "Chi ha questo indirizzo può leggere il calendario.",
    feedName: "Nome (facoltativo)",
    feedTip: "L'indirizzo viene riletto ogni 15 minuti. Un evento rimosso dal calendario manda la sua riga nel cestino.",
    feedLine: "Un evento tolto dal calendario manda la sua riga nel cestino.",
    feedStart: "Segui",
    feedReading: "Lettura del calendario…",
    feedSynced: "{database} ⇠ {calendar}",
    feedDetails: "Colonna «{column}» · {events} eventi · {timeZone} · sola lettura · impostata da {owner} · {address}",
    feedResult: "{received} modificati dal calendario",
    feedUnchanged: "Calendario invariato",
    feedConfirmStop: "Smettere di seguire questo calendario? Le righe già create restano nel database.",
  },
  tr: {
    title: "CalDAV takvimi",
    intro:
      "Bir veritabanını CalDAV sunucunuzdaki (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…) bir takvimle iki yönlü senkronize edin: Tarihi olan satırlar etkinliğe dönüşür; takvimde oluşturulan, taşınan veya silinen etkinlikler de veritabanını değiştirir.",
    connectIntro: "iCloud, Fastmail, Nextcloud: uygulama parolası kullanın.",
    server: "Sunucu adresi",
    serverHelp: "örneğin https://cloud.example.org/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Sunucu: {url}",
    username: "Kullanıcı adı",
    password: "Parola",
    connect: "Bağlan",
    connecting: "Bağlanılıyor…",
    reconnect: "Yeniden bağlan",
    connectedAs: "Hesap: {account}",
    disconnect: "Bağlantıyı kes",
    confirmDisconnect: "CalDAV hesabınızın bağlantısı kesilsin mi? Senkronizasyonlarınız durur.",
    database: "Veritabanı",
    dateColumn: "Tarih sütunu",
    calendar: "Takvim",
    timeZone: "Saatlerin saat dilimi",
    choose: "Seçin…",
    noDateColumn: "Bu veritabanında tarih sütunu yok.",
    noCalendar: "Bu hesapta etkinlik içerebilecek bir takvim yok.",
    start: "Senkronize et",
    starting: "İlk senkronizasyon…",
    synced: "{database} ⇄ {calendar}",
    details: "“{column}” sütunu · {events} etkinlik · {timeZone} · kuran: {owner}",
    lastSync: "Son senkronizasyon: {when}",
    nextTry: "Sonraki deneme: {time}",
    result: "takvimden {received} · takvime {sent}",
    failed: "{n} öğe senkronize edilemedi. İlki: {problem}",
    never: "Henüz senkronize edilmedi",
    syncNow: "Şimdi senkronize et",
    stop: "Senkronizasyonu durdur",
    confirmStop: "Senkronizasyon durdurulsun mu? Takvimdeki etkinlikler orada kalır.",
    gone: "Bu senkronizasyon artık yok.",
    setUpAgain: "Yeniden ayarla",
    loading: "Yükleniyor…",
    justNow: "az önce",
    minutesAgo: "{n} dk önce",
    hoursAgo: "{n} sa önce",
    tip: "İpucu: Yalnızca bunun için açılmış bir takvim, diğer etkinliklerinizin veritabanına karışmasını önler.",
    bothLine: "Değişiklikler iki yönde gider, silmeler de.",
    tabAccount: "CalDAV hesabı",
    tabAddress: "Takvim adresi (salt okunur)",
    feedIntro: "Bir takvimi adresiyle izleyin (bir .ics bağlantısı, örneğin takvimin paylaşım için verdiği gizli adres). Etkinlikleri bir veritabanında görünür, takvime hiçbir şey yazılmaz.",
    feedAddress: "Takvim adresi",
    feedAddressHelp: "Gizli tutun: Bu adresi bilen herkes takvimi okuyabilir. Şifrelenmiş olarak saklanır ve bir daha gösterilmez.",
    feedAddressLine: "Bu adresi bilen herkes takvimi okuyabilir.",
    feedName: "Ad (isteğe bağlı)",
    feedTip: "Adres 15 dakikada bir yeniden okunur. Takvimden kaldırılan bir etkinliğin satırı çöp kutusuna taşınır.",
    feedLine: "Takvimden kaldırılan etkinliğin satırı çöp kutusuna gider.",
    feedStart: "İzle",
    feedReading: "Takvim okunuyor…",
    feedSynced: "{database} ⇠ {calendar}",
    feedDetails: "“{column}” sütunu · {events} etkinlik · {timeZone} · salt okunur · kuran: {owner} · {address}",
    feedResult: "takvimden {received} değişiklik",
    feedUnchanged: "Takvimde değişiklik yok",
    feedConfirmStop: "Bu takvimi izleme durdurulsun mu? Oluşturulmuş satırlar veritabanında kalır.",
  },
  ar: {
    title: "تقويم CalDAV",
    intro:
      "زامِن قاعدة بيانات مع تقويم في خادم CalDAV لديك (Radicale وNextcloud وBaïkal وiCloud وFastmail…) في الاتجاهين: تصبح الصفوف التي لها تاريخ أحداثًا، والأحداث التي تُنشأ أو تُنقل أو تُحذف في التقويم تغيّر قاعدة البيانات.",
    connectIntro: "‏iCloud وFastmail وNextcloud: استخدم كلمة مرور للتطبيقات.",
    server: "عنوان الخادم",
    serverHelp: "مثل https://cloud.example.org/remote.php/dav أو https://caldav.icloud.com أو https://caldav.fastmail.com",
    fixedServer: "الخادم: {url}",
    username: "اسم المستخدم",
    password: "كلمة المرور",
    connect: "ربط",
    connecting: "جارٍ الربط…",
    reconnect: "إعادة الربط",
    connectedAs: "الحساب: {account}",
    disconnect: "إلغاء الربط",
    confirmDisconnect: "هل تريد إلغاء ربط حساب CalDAV؟ ستتوقف عمليات المزامنة.",
    database: "قاعدة البيانات",
    dateColumn: "عمود التاريخ",
    calendar: "التقويم",
    timeZone: "المنطقة الزمنية للأوقات",
    choose: "اختيار…",
    noDateColumn: "ليس في قاعدة البيانات هذه عمود تاريخ.",
    noCalendar: "لا يوجد في هذا الحساب تقويم يقبل الأحداث.",
    start: "مزامنة",
    starting: "المزامنة الأولى…",
    synced: "\u2068{database}\u2069 ⇄ \u2068{calendar}\u2069",
    details: "العمود «{column}» · الأحداث: {events} · {timeZone} · أعدّها {owner}",
    lastSync: "آخر مزامنة: {when}",
    nextTry: "المحاولة التالية: {time}",
    result: "من التقويم: {received} · إلى التقويم: {sent}",
    failed: "عناصر تعذّرت مزامنتها: {n}. أولها: {problem}",
    never: "لم تتم المزامنة بعد",
    syncNow: "المزامنة الآن",
    stop: "إيقاف المزامنة",
    confirmStop: "هل تريد إيقاف المزامنة؟ تبقى الأحداث الموجودة في التقويم فيه.",
    gone: "لم تعد هذه المزامنة موجودة.",
    setUpAgain: "الإعداد من جديد",
    loading: "جارٍ التحميل…",
    justNow: "الآن",
    minutesAgo: "قبل {n} د",
    hoursAgo: "قبل {n} س",
    tip: "نصيحة: تقويم مخصص لهذا الغرض يُبقي أحداثك الأخرى خارج قاعدة البيانات.",
    bothLine: "تنتقل التغييرات في الاتجاهين، والحذف أيضًا.",
    tabAccount: "حساب CalDAV",
    tabAddress: "عنوان التقويم (للقراءة فقط)",
    feedIntro: "تابع تقويمًا بعنوانه (رابط \u200e.ics، مثل العنوان السري الذي يتيحه التقويم للمشاركة). تظهر أحداثه في قاعدة بيانات، ولا يُكتب شيء في التقويم.",
    feedAddress: "عنوان التقويم",
    feedAddressHelp: "أبقِه سرًا: كل من يملك هذا العنوان يمكنه قراءة التقويم. يُحفظ مشفّرًا ولا يُعرض مرة أخرى.",
    feedAddressLine: "كل من لديه العنوان يمكنه قراءة التقويم.",
    feedName: "الاسم (اختياري)",
    feedTip: "يُقرأ العنوان من جديد كل 15 دقيقة. إذا أُزيل حدث من التقويم انتقل صفه إلى سلة المهملات.",
    feedLine: "الحدث الذي يُزال من التقويم ينتقل صفه إلى سلة المهملات.",
    feedStart: "متابعة",
    feedReading: "جارٍ قراءة التقويم…",
    feedSynced: "\u2068{database}\u2069 ⇢ \u2068{calendar}\u2069",
    feedDetails: "العمود «{column}» · الأحداث: {events} · {timeZone} · للقراءة فقط · أعدّها {owner} · \u2066{address}\u2069",
    feedResult: "تغييرات من التقويم: {received}",
    feedUnchanged: "لم يتغيّر التقويم",
    feedConfirmStop: "هل تريد إيقاف متابعة هذا التقويم؟ تبقى الصفوف التي أُنشئت في قاعدة البيانات.",
  },
};

const CSS = `
.cd-box { border: 1px solid rgba(128,128,128,.3); border-radius: 8px; padding: 12px 14px; font-size: 14px; }
.cd-head { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.cd-sub { font-size: 12px; opacity: .65; }
.cd-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin: 12px 0; }
.cd-grid label { display: grid; gap: 4px; font-size: 12px; opacity: .9; }
.cd-wide { grid-column: 1 / -1; }
.cd-input { width: 100%; box-sizing: border-box; border: 1px solid rgba(128,128,128,.4); border-radius: 6px; padding: 6px 8px; font-size: 14px; line-height: 20px; height: 34px; background: transparent; color: inherit; }
.cd-input option { color: #111; }
.cd-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.cd-link { background: none; border: 0; padding: 0; color: #3b82f6; cursor: pointer; font-size: 12px; }
.cd-link:hover { text-decoration: underline; }
.cd-error { color: #dc2626; font-size: 13px; margin-top: 8px; }
`;

export function activate(whispmind) {
  const { React } = whispmind;
  const { useEffect, useMemo, useState } = React;
  const h = React.createElement;
  const { Button } = whispmind.ui;
  // An app from before 6.8.0 has no help sign: there the explanation is left out.
  const Help = whispmind.ui.Help ?? (() => null);
  const T = { ...TEXTS.en, ...TEXTS[whispmind.locale] };
  const fmt = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const message = (e) => (e instanceof Error ? e.message : String(e));
  const getJson = async (url) => {
    const res = await fetch(url, { credentials: "same-origin" });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message ?? `HTTP ${res.status}`);
    return data;
  };
  const browserZone = () => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  };

  if (!document.getElementById("whispmind-caldav-css")) {
    const style = document.createElement("style");
    style.id = "whispmind-caldav-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function ago(iso) {
    const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return T.justNow;
    if (minutes < 60) return fmt(T.minutesAgo, { n: minutes });
    if (minutes < 48 * 60) return fmt(T.hoursAgo, { n: Math.round(minutes / 60) });
    return new Date(iso).toLocaleDateString(whispmind.locale);
  }

  /** A time to come: the hour today, with the day when it is another day. */
  function at(iso) {
    const d = new Date(iso);
    const time = { hour: ["en", "ar"].includes(whispmind.locale) ? "numeric" : "2-digit", minute: "2-digit" };
    if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString(whispmind.locale, time);
    return d.toLocaleString(whispmind.locale, { day: "numeric", month: "short", ...time });
  }

  const Head =({ children }) => h("div", { className: "cd-head" }, h("span", null, "🗓️"), children);

  /** Every time zone the browser knows, with the one chosen first. */
  function zoneList(current) {
    let list = [];
    try {
      list = Intl.supportedValuesOf("timeZone");
    } catch {
      list = [];
    }
    return [...new Set([current, "UTC", ...list])].sort().map((z) => ({ id: z, name: z.replace(/_/g, " ") }));
  }

  /** A labelled drop-down list of { id, name } (null while the options load). */
  function select(label, value, onChange, options, extra = {}) {
    return h(
      "label",
      null,
      label,
      h(
        "select",
        { className: "cd-input", value, onChange: (e) => onChange(e.target.value), "aria-label": label, ...extra },
        h("option", { value: "" }, options === null ? T.loading : T.choose),
        ...(options ?? []).map((o) => h("option", { key: o.id, value: o.id }, o.name)),
      ),
    );
  }

  /** Choosing a database and, among its date columns, one. Loads the databases once `active`. */
  function useDatabaseChoice(active, setError) {
    const [databases, setDatabases] = useState(null);
    const [databaseId, setDatabaseId] = useState("");
    const [columns, setColumns] = useState(null);
    const [propertyId, setPropertyId] = useState("");
    useEffect(() => {
      if (!active) return;
      getJson("/api/databases")
        .then((d) => setDatabases(d.databases))
        .catch((e) => setError(message(e)));
    }, [active]);
    useEffect(() => {
      setColumns(null);
      setPropertyId("");
      if (!databaseId) return;
      getJson(`/api/databases/${encodeURIComponent(databaseId)}`)
        .then((d) => {
          const dates = d.database.properties.filter((p) => p.type === "date");
          setColumns(dates);
          if (dates.length === 1) setPropertyId(dates[0].id);
        })
        .catch((e) => setError(message(e)));
    }, [databaseId]);
    const databaseOptions = databases && databases.map((d) => ({ id: d.id, name: `${d.icon ? `${d.icon} ` : ""}${d.title || "—"}` }));
    return { databaseOptions, databaseId, setDatabaseId, columns, propertyId, setPropertyId };
  }

  /**
   * The account's login: the server's address (unless the administrator set it), user name and password. `again`: the
   * server refuses the login it has (a password changed): the address and user name are those already used.
   */
  function Connect({ status, onConnected, again = false }) {
    const [url, setUrl] = useState(again ? (status.serverUrl ?? "") : "");
    const [username, setUsername] = useState(again ? (status.username ?? "") : "");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function submit(e) {
      e.preventDefault();
      setBusy(true);
      setError(null);
      try {
        await whispmind.api("/account", { method: "POST", body: { url, username, password } });
        onConnected();
      } catch (err) {
        setError(message(err));
        setBusy(false);
      }
    }
    return h(
      "form",
      { onSubmit: submit, "data-caldav-connect": "" },
      h("p", { className: "cd-sub", style: { margin: "6px 0 0" } }, T.connectIntro),
      h(
        "div",
        { className: "cd-grid" },
        status.fixedUrl
          ? h("div", { className: "cd-sub cd-wide" }, fmt(T.fixedServer, { url: status.fixedUrl }))
          : h(
              "label",
              { className: "cd-wide" },
              T.server,
              h("input", { className: "cd-input", type: "url", value: url, required: true, placeholder: "https://cloud.example.org/remote.php/dav", onChange: (e) => setUrl(e.target.value) }),
            ),
        h(
          "label",
          null,
          T.username,
          h("input", { className: "cd-input", value: username, required: true, autoComplete: "username", onChange: (e) => setUsername(e.target.value) }),
        ),
        h(
          "label",
          null,
          T.password,
          h("input", {
            className: "cd-input",
            type: "password",
            value: password,
            required: true,
            autoComplete: "current-password",
            onChange: (e) => setPassword(e.target.value),
          }),
        ),
      ),
      h(
        Button,
        { type: "submit", disabled: busy || !username.trim() || !password || (!status.fixedUrl && !url.trim()) },
        busy ? T.connecting : again ? T.reconnect : T.connect,
      ),
      error && h("div", { className: "cd-error" }, error),
    );
  }

  /** Choosing the database, its date column, the calendar and the time zone. */
  function AccountSetup({ onCreated }) {
    const [status, setStatus] = useState(null);
    const [calendars, setCalendars] = useState(null);
    const [calendarId, setCalendarId] = useState("");
    const [timeZone, setTimeZone] = useState(browserZone);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const { databaseOptions, databaseId, setDatabaseId, columns, propertyId, setPropertyId } = useDatabaseChoice(!!status?.connected, setError);
    // The server refuses the account's login (a password changed): it is connected again first.
    const [refused, setRefused] = useState(false);
    const [round, setRound] = useState(0);
    const zones = useMemo(() => zoneList(timeZone), []);

    const loadStatus = () =>
      whispmind
        .api("/status")
        .then(setStatus)
        .catch((e) => setError(message(e)));
    useEffect(() => void loadStatus(), []);

    useEffect(() => {
      if (!status?.connected) return;
      whispmind
        .api("/calendars")
        .then((d) => {
          setCalendars(d.calendars);
          if (d.calendars.length === 1) pickCalendar(d.calendars[0]);
        })
        .catch((e) => (e?.code === "caldav_not_connected" ? setRefused(true) : setError(message(e))));
    }, [status?.connected, round]);

    /** A calendar that says its time zone sets it. */
    function pickCalendar(c) {
      setCalendarId(c?.id ?? "");
      if (c?.timeZone) setTimeZone(c.timeZone);
    }

    async function start() {
      setBusy(true);
      setError(null);
      try {
        const { sync } = await whispmind.api("/syncs", { method: "POST", body: { databaseId, propertyId, calendarId, timeZone } });
        onCreated(sync.id);
      } catch (e) {
        setError(message(e));
        setBusy(false);
      }
    }

    async function disconnect() {
      if (!(await whispmind.ui.confirm(T.confirmDisconnect, { danger: true }))) return;
      await whispmind.api("/account", { method: "DELETE" }).catch(() => null);
      setCalendars(null);
      loadStatus();
    }

    let body;
    if (!status) body = h("p", { className: "cd-sub" }, error ?? T.loading);
    else if (!status.connected) body = h(Connect, { status, onConnected: loadStatus });
    else if (refused)
      body = h(Connect, {
        status,
        again: true,
        onConnected: () => {
          setRefused(false);
          setRound((n) => n + 1);
        },
      });
    else {
      body = h(
        "div",
        null,
        h(
          "div",
          { className: "cd-grid" },
          select(T.database, databaseId, setDatabaseId, databaseOptions),
          select(T.dateColumn, propertyId, setPropertyId, databaseId ? columns : [], { disabled: !databaseId }),
          select(T.calendar, calendarId, (id) => pickCalendar(calendars?.find((c) => c.id === id)), calendars),
          select(T.timeZone, timeZone, setTimeZone, zones),
        ),
        databaseId && columns?.length === 0 && h("div", { className: "cd-error" }, T.noDateColumn),
        calendars?.length === 0 && h("div", { className: "cd-error" }, T.noCalendar),
        h("div", { className: "cd-sub" }, T.bothLine),
        h(
          "div",
          { className: "cd-row" },
          h(
            Button,
            { type: "button", disabled: busy || !databaseId || !propertyId || !calendarId || !timeZone, onClick: start, "data-caldav-start": "" },
            busy ? T.starting : T.start,
          ),
          h("span", { className: "cd-sub", style: { flex: 1, textAlign: "end" } }, fmt(T.connectedAs, { account: status.account ?? "?" }), " · "),
          h("button", { type: "button", className: "cd-link", onClick: disconnect }, T.disconnect),
        ),
      );
    }
    return h(React.Fragment, null, body, error && status && h("div", { className: "cd-error" }, error));
  }

  /** Following a calendar by its address (an .ics link): read only, no account. */
  function FeedSetup({ onCreated }) {
    const [url, setUrl] = useState("");
    const [name, setName] = useState("");
    const [timeZone, setTimeZone] = useState(browserZone);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const { databaseOptions, databaseId, setDatabaseId, columns, propertyId, setPropertyId } = useDatabaseChoice(true, setError);
    const zones = useMemo(() => zoneList(timeZone), []);

    async function start(e) {
      e.preventDefault();
      setBusy(true);
      setError(null);
      try {
        const { sync } = await whispmind.api("/feeds", { method: "POST", body: { url, name, databaseId, propertyId, timeZone } });
        onCreated(sync.id);
      } catch (err) {
        setError(message(err));
        setBusy(false);
      }
    }

    return h(
      "form",
      { onSubmit: start, "data-caldav-feed-setup": "" },
      h(
        "div",
        { className: "cd-grid" },
        h(
          "label",
          { className: "cd-wide" },
          T.feedAddress,
          // Masked while typed: the address is a secret.
          h("input", {
            className: "cd-input",
            type: "password",
            value: url,
            required: true,
            autoComplete: "off",
            spellCheck: false,
            placeholder: "https://",
            onChange: (e) => setUrl(e.target.value),
          }),
          h("span", { className: "cd-sub" }, T.feedAddressLine),
        ),
        h(
          "label",
          null,
          T.feedName,
          h("input", { className: "cd-input", value: name, maxLength: 100, autoComplete: "off", onChange: (e) => setName(e.target.value) }),
        ),
        select(T.database, databaseId, setDatabaseId, databaseOptions),
        select(T.dateColumn, propertyId, setPropertyId, databaseId ? columns : [], { disabled: !databaseId }),
        select(T.timeZone, timeZone, setTimeZone, zones),
      ),
      databaseId && columns?.length === 0 && h("div", { className: "cd-error" }, T.noDateColumn),
      h("div", { className: "cd-sub" }, T.feedLine),
      h(
        "div",
        { className: "cd-row" },
        h(Button, { type: "submit", disabled: busy || !url.trim() || !databaseId || !propertyId || !timeZone, "data-caldav-start": "" }, busy ? T.starting : T.feedStart),
      ),
      error && h("div", { className: "cd-error" }, error),
    );
  }

  /**
   * Setting up a sync: with a CalDAV account (both ways) or from a calendar address (read only). The two tabs stay where
   * they are when the form under them changes, so that the one pressed keeps the focus.
   */
  function Setup({ onCreated }) {
    const [mode, setMode] = useState("account");
    const tabs = h(
      "div",
      { className: "cd-row", role: "tablist" },
      [
        ["account", T.tabAccount],
        ["address", T.tabAddress],
      ].map(([id, label]) =>
        h(
          "button",
          {
            key: id,
            type: "button",
            role: "tab",
            "aria-selected": mode === id,
            className: "cd-link",
            style: { fontWeight: mode === id ? 600 : 400, textDecoration: mode === id ? "underline" : "none" },
            onClick: () => setMode(id),
            "data-caldav-mode": id,
          },
          label,
        ),
      ),
    );
    const help = (mode === "address" ? [T.feedIntro, T.feedAddressHelp, T.feedTip] : [T.intro, `${T.server}: ${T.serverHelp}`, T.tip]).map((text) =>
      h("span", { key: text, style: { display: "block", marginBottom: 6 } }, text),
    );
    return h("div", { className: "cd-box", "data-caldav-setup": "" }, h(Head, null, T.title, h(Help, { about: T.title }, help)), tabs, h(mode === "address" ? FeedSetup : AccountSetup, { onCreated }));
  }

  /** A running sync: what it links, when it last ran and what that did, and its error if any. */
  function Status({ syncId, editable, onGone }) {
    const [sync, setSync] = useState(null);
    const [gone, setGone] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    // The account's status, while its owner connects it again.
    const [again, setAgain] = useState(null);

    const load = () =>
      whispmind
        .api(`/syncs/${encodeURIComponent(syncId)}`)
        .then((d) => setSync(d.sync))
        .catch((e) => (e?.status === 404 ? setGone(true) : setError(message(e))));
    useEffect(() => {
      void load();
      // Faster while the first rows of a calendar address are being made.
      const timer = setInterval(load, sync?.running ? 3000 : 30000);
      return () => clearInterval(timer);
    }, [syncId, !!sync?.running]);

    async function act(fn) {
      setBusy(true);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    }

    if (gone) {
      return h(
        "div",
        { className: "cd-box" },
        h(Head, null, T.title),
        h("p", { className: "cd-sub", style: { marginTop: 6 } }, T.gone),
        editable && h("div", { className: "cd-row" }, h(Button, { type: "button", variant: "ghost", onClick: onGone }, T.setUpAgain)),
      );
    }
    if (!sync) return h("div", { className: "cd-box" }, h(Head, null, T.title), h("p", { className: "cd-sub" }, error ?? T.loading));
    const runNow = () => act(async () => setSync((await whispmind.api(`/syncs/${syncId}/run`, { method: "POST" })).sync));
    const feed = sync.kind === "feed";
    const result = sync.result;
    const last = [
      sync.running ? T.feedReading : sync.lastSync ? fmt(T.lastSync, { when: ago(sync.lastSync) }) : T.never,
      sync.lastSync && result && (result.received || result.sent)
        ? feed
          ? fmt(T.feedResult, { received: result.received })
          : fmt(T.result, { received: result.received, sent: result.sent })
        : null,
      feed && sync.lastSync && result?.unchanged ? T.feedUnchanged : null,
      // After a refused login, scheduled syncs wait before signing in again.
      sync.error && sync.retryAt ? fmt(T.nextTry, { time: at(sync.retryAt) }) : null,
    ];
    return h(
      "div",
      { className: "cd-box", "data-caldav-sync": "" },
      h(Head, null, fmt(feed ? T.feedSynced : T.synced, { database: sync.databaseTitle || "—", calendar: sync.calendarName })),
      h(
        "div",
        { className: "cd-sub", style: { marginTop: 4 } },
        fmt(feed ? T.feedDetails : T.details, {
          column: sync.propertyName,
          events: sync.events,
          timeZone: sync.timeZone.replace(/_/g, " "),
          owner: sync.ownerName,
          address: sync.address ?? "",
        }),
      ),
      h("div", { className: "cd-sub", "data-caldav-last": "" }, last.filter(Boolean).join(" · ")),
      !sync.error && result?.failed > 0 && h("div", { className: "cd-error", "data-caldav-failed": "" }, fmt(T.failed, { n: result.failed, problem: result.problem ?? "" })),
      (sync.error || error) && h("div", { className: "cd-error", "data-caldav-error": "" }, sync.error ?? error),
      // The server refuses the login (a password changed): its owner connects again, and the sync goes on.
      sync.reconnect &&
        sync.mine &&
        (again
          ? h(Connect, {
              status: again,
              again: true,
              onConnected: () => {
                setAgain(null);
                runNow();
              },
            })
          : h(
              "div",
              { className: "cd-row" },
              h(Button, { type: "button", disabled: busy, onClick: () => act(async () => setAgain(await whispmind.api("/status"))), "data-caldav-reconnect": "" }, T.reconnect),
            )),
      editable &&
        h(
          "div",
          { className: "cd-row" },
          // While the server refuses the owner's login, only they can make it sign in again.
          // (A calendar address is read again by its owner only.)
          (feed ? sync.mine : sync.mine || !(sync.reconnect || sync.retryAt)) &&
            h(
              Button,
              {
                type: "button",
                variant: "ghost",
                disabled: busy,
                onClick: runNow,
              },
              T.syncNow,
            ),
          sync.mine &&
            h(
              Button,
              {
                type: "button",
                variant: "ghost",
                disabled: busy,
                onClick: async () =>
                  (await whispmind.ui.confirm(feed ? T.feedConfirmStop : T.confirmStop, { danger: true })) &&
                  act(async () => {
                    await whispmind.api(`/syncs/${syncId}`, { method: "DELETE" });
                    onGone();
                  }),
              },
              T.stop,
            ),
        ),
    );
  }

  function SyncBlock({ data, setData, editable }) {
    if (data.syncId) return h(Status, { syncId: data.syncId, editable, onGone: () => setData({}) });
    return editable ? h(Setup, { onCreated: (syncId) => setData({ syncId }) }) : null;
  }

  whispmind.registerBlock("sync", SyncBlock);
}
