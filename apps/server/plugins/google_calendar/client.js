// "google_calendar" plugin, browser side: the "/google calendar" block sets up a sync, then shows how it is going
// (which way, when it last ran and what that changed, what failed, and a button to connect the Google account again).

export const TEXTS = {
  en: {
    title: "Google Calendar",
    intro:
      "Sync a database with one of your Google calendars: rows with a date become events, and events created, moved or deleted in Google change the database. Both ways, or only one.",
    notConfigured: "An administrator has to set it up: Administration › Plugins.",
    connect: "Connect to Google",
    reconnect: "Connect to Google again",
    connectedAs: "Google account: {email}",
    disconnect: "Disconnect",
    confirmDisconnect: "Disconnect your Google account? Your syncs will stop.",
    database: "Database",
    dateColumn: "Date column",
    calendar: "Google calendar",
    readOnly: "{name} (read only)",
    direction: "Direction",
    both: "Both ways",
    import: "Google → Whispmind only",
    export: "Whispmind → Google only",
    locationColumn: "Location column (optional)",
    descriptionColumn: "Description column (optional)",
    none: "None",
    choose: "Choose…",
    noDateColumn: "This database has no date column.",
    start: "Sync",
    starting: "First sync…",
    synced: "{database} {arrow} {calendar}",
    details: 'Column "{column}" · {events} events · set up by {owner}',
    alsoLocation: 'location in "{column}"',
    alsoDescription: 'description in "{column}"',
    lastSync: "Synced {when}",
    lastTry: "Last try {when}",
    nextTry: "Next try at {time}",
    result: "{received} from Google · {sent} to Google",
    failed: "{n} could not be synced. First one: {problem}",
    never: "Not synced yet",
    syncNow: "Sync now",
    stop: "Stop syncing",
    confirmStop: "Stop syncing? Events already in Google stay there.",
    gone: "This sync no longer exists.",
    setUpAgain: "Set up again",
    loading: "Loading…",
    justNow: "just now",
    minutesAgo: "{n} min ago",
    hoursAgo: "{n} h ago",
    tip: "Tip: a calendar made for this keeps your other events out of the database. “Whispmind → Google only” imports nothing.",
    bothLine: "Changes go both ways, deletions too.",
    ownIntro:
      "The administrator hasn't set up Google Calendar for everyone. You can use your own Google OAuth client (free, a few minutes in Google Cloud Console, see https://github.com/mxmahmoud/whispmind/blob/main/docs/GOOGLE_CALENDAR.md), with this authorized redirect URI:",
    ownLine: "With your own Google OAuth client, and this redirect URI:",
    copy: "Copy",
    copied: "Copied",
    clientId: "Client ID",
    clientSecret: "Client secret",
    saveClient: "Use this client",
    ownClient: "Your own OAuth client",
    changeClient: "Change",
    confirmChangeClient: "Use another OAuth client? Your Google account will be disconnected and your syncs will stop.",
  },
  fr: {
    title: "Google Agenda",
    intro:
      "Synchronisez une base de données avec l'un de vos agendas Google : les lignes datées deviennent des événements, et les événements créés, déplacés ou supprimés dans Google modifient la base. Dans les deux sens, ou dans un seul.",
    notConfigured: "Un administrateur doit le configurer : Administration › Plugins.",
    connect: "Se connecter à Google",
    reconnect: "Se reconnecter à Google",
    connectedAs: "Compte Google : {email}",
    disconnect: "Se déconnecter",
    confirmDisconnect: "Déconnecter votre compte Google ? Vos synchronisations s'arrêteront.",
    database: "Base de données",
    dateColumn: "Colonne date",
    calendar: "Agenda Google",
    readOnly: "{name} (lecture seule)",
    direction: "Sens",
    both: "Dans les deux sens",
    import: "Google → Whispmind seulement",
    export: "Whispmind → Google seulement",
    locationColumn: "Colonne du lieu (facultatif)",
    descriptionColumn: "Colonne de la description (facultatif)",
    none: "Aucune",
    choose: "Choisir…",
    noDateColumn: "Cette base n'a pas de colonne date.",
    start: "Synchroniser",
    starting: "Première synchronisation…",
    synced: "{database} {arrow} {calendar}",
    details: "Colonne « {column} » · {events} événements · mise en place par {owner}",
    alsoLocation: "lieu dans « {column} »",
    alsoDescription: "description dans « {column} »",
    lastSync: "Synchronisé {when}",
    lastTry: "Dernier essai {when}",
    nextTry: "Prochain essai à {time}",
    result: "{received} depuis Google · {sent} vers Google",
    failed: "{n} non synchronisé(s). Le premier : {problem}",
    never: "Pas encore synchronisé",
    syncNow: "Synchroniser maintenant",
    stop: "Arrêter la synchro",
    confirmStop: "Arrêter la synchronisation ? Les événements déjà dans Google y restent.",
    gone: "Cette synchronisation n'existe plus.",
    setUpAgain: "La remettre en place",
    loading: "Chargement…",
    justNow: "à l'instant",
    minutesAgo: "il y a {n} min",
    hoursAgo: "il y a {n} h",
    tip: "Astuce : un agenda créé pour l'occasion évite d'importer tous vos autres événements dans la base. « Whispmind → Google seulement » n'importe rien.",
    bothLine: "Les modifications vont dans les deux sens, suppressions comprises.",
    ownIntro:
      "L'administrateur n'a pas configuré Google Agenda pour tout le monde. Vous pouvez utiliser votre propre client OAuth Google (gratuit, quelques minutes dans Google Cloud Console, voir https://github.com/mxmahmoud/whispmind/blob/main/docs/GOOGLE_CALENDAR.md), avec cette URI de redirection autorisée :",
    ownLine: "Avec votre propre client OAuth Google et cette URI de redirection :",
    copy: "Copier",
    copied: "Copié",
    clientId: "ID client",
    clientSecret: "Code secret du client",
    saveClient: "Utiliser ce client",
    ownClient: "Votre propre client OAuth",
    changeClient: "Changer",
    confirmChangeClient: "Utiliser un autre client OAuth ? Votre compte Google sera déconnecté et vos synchronisations s'arrêteront.",
  },
  de: {
    title: "Google Kalender",
    intro:
      "Synchronisiere eine Datenbank mit einem deiner Google-Kalender: Zeilen mit Datum werden zu Terminen, und in Google erstellte, verschobene oder gelöschte Termine ändern die Datenbank. In beide Richtungen oder nur in eine.",
    notConfigured: "Ein Administrator muss das einrichten: Administration › Plugins.",
    connect: "Mit Google verbinden",
    reconnect: "Erneut mit Google verbinden",
    connectedAs: "Google-Konto: {email}",
    disconnect: "Trennen",
    confirmDisconnect: "Dein Google-Konto trennen? Deine Synchronisierungen werden beendet.",
    database: "Datenbank",
    dateColumn: "Datumsspalte",
    calendar: "Google-Kalender",
    readOnly: "{name} (nur lesen)",
    direction: "Richtung",
    both: "In beide Richtungen",
    import: "Nur Google → Whispmind",
    export: "Nur Whispmind → Google",
    locationColumn: "Spalte für den Ort (optional)",
    descriptionColumn: "Spalte für die Beschreibung (optional)",
    none: "Keine",
    choose: "Auswählen…",
    noDateColumn: "Diese Datenbank hat keine Datumsspalte.",
    start: "Synchronisieren",
    starting: "Erste Synchronisierung…",
    synced: "{database} {arrow} {calendar}",
    details: "Spalte „{column}“ · {events} Termine · eingerichtet von {owner}",
    alsoLocation: "Ort in „{column}“",
    alsoDescription: "Beschreibung in „{column}“",
    lastSync: "Synchronisiert {when}",
    lastTry: "Letzter Versuch {when}",
    nextTry: "Nächster Versuch um {time}",
    result: "{received} von Google · {sent} zu Google",
    failed: "{n} nicht synchronisiert. Das erste Problem: {problem}",
    never: "Noch nicht synchronisiert",
    syncNow: "Jetzt synchronisieren",
    stop: "Synchronisierung beenden",
    confirmStop: "Synchronisierung beenden? Termine, die schon in Google sind, bleiben dort.",
    gone: "Diese Synchronisierung gibt es nicht mehr.",
    setUpAgain: "Neu einrichten",
    loading: "Wird geladen…",
    justNow: "gerade eben",
    minutesAgo: "vor {n} Min.",
    hoursAgo: "vor {n} Std.",
    tip: "Tipp: Mit einem eigenen Kalender dafür bleiben deine anderen Termine aus der Datenbank heraus. „Nur Whispmind → Google“ importiert nichts.",
    bothLine: "Änderungen gehen in beide Richtungen, auch Löschungen.",
    ownIntro:
      "Der Administrator hat Google Kalender nicht für alle eingerichtet. Du kannst deinen eigenen Google-OAuth-Client verwenden (kostenlos, ein paar Minuten in der Google Cloud Console, siehe https://github.com/mxmahmoud/whispmind/blob/main/docs/GOOGLE_CALENDAR.md), mit dieser autorisierten Weiterleitungs-URI:",
    ownLine: "Mit deinem eigenen Google-OAuth-Client und dieser Weiterleitungs-URI:",
    copy: "Kopieren",
    copied: "Kopiert",
    clientId: "Client-ID",
    clientSecret: "Clientschlüssel",
    saveClient: "Diesen Client verwenden",
    ownClient: "Dein eigener OAuth-Client",
    changeClient: "Ändern",
    confirmChangeClient: "Einen anderen OAuth-Client verwenden? Dein Google-Konto wird getrennt und deine Synchronisierungen werden beendet.",
  },
  es: {
    title: "Google Calendar",
    intro:
      "Sincroniza una base de datos con uno de tus calendarios de Google: las filas con fecha se convierten en eventos, y los eventos creados, movidos o eliminados en Google cambian la base de datos. En ambos sentidos, o solo en uno.",
    notConfigured: "Un administrador debe configurarlo: Administración › Plugins.",
    connect: "Conectar con Google",
    reconnect: "Volver a conectar con Google",
    connectedAs: "Cuenta de Google: {email}",
    disconnect: "Desconectar",
    confirmDisconnect: "¿Desconectar tu cuenta de Google? Tus sincronizaciones se detendrán.",
    database: "Base de datos",
    dateColumn: "Columna de fecha",
    calendar: "Calendario de Google",
    readOnly: "{name} (solo lectura)",
    direction: "Sentido",
    both: "En ambos sentidos",
    import: "Solo Google → Whispmind",
    export: "Solo Whispmind → Google",
    locationColumn: "Columna del lugar (opcional)",
    descriptionColumn: "Columna de la descripción (opcional)",
    none: "Ninguna",
    choose: "Elegir…",
    noDateColumn: "Esta base de datos no tiene ninguna columna de fecha.",
    start: "Sincronizar",
    starting: "Primera sincronización…",
    synced: "{database} {arrow} {calendar}",
    details: "Columna «{column}» · {events} eventos · configurada por {owner}",
    alsoLocation: "lugar en «{column}»",
    alsoDescription: "descripción en «{column}»",
    lastSync: "Sincronizado {when}",
    lastTry: "Último intento {when}",
    nextTry: "Próximo intento a las {time}",
    result: "{received} desde Google · {sent} hacia Google",
    failed: "{n} sin sincronizar. El primero: {problem}",
    never: "Aún sin sincronizar",
    syncNow: "Sincronizar ahora",
    stop: "Detener la sincronización",
    confirmStop: "¿Detener la sincronización? Los eventos que ya están en Google se quedan allí.",
    gone: "Esta sincronización ya no existe.",
    setUpAgain: "Configurar de nuevo",
    loading: "Cargando…",
    justNow: "ahora mismo",
    minutesAgo: "hace {n} min",
    hoursAgo: "hace {n} h",
    tip: "Consejo: un calendario creado para esto mantiene tus otros eventos fuera de la base de datos. «Solo Whispmind → Google» no importa nada.",
    bothLine: "Los cambios van en ambos sentidos, también las eliminaciones.",
    ownIntro:
      "El administrador no ha configurado Google Calendar para todos. Puedes usar tu propio cliente OAuth de Google (gratis, unos minutos en Google Cloud Console, consulta https://github.com/mxmahmoud/whispmind/blob/main/docs/GOOGLE_CALENDAR.md), con este URI de redireccionamiento autorizado:",
    ownLine: "Con tu propio cliente OAuth de Google y este URI de redireccionamiento:",
    copy: "Copiar",
    copied: "Copiado",
    clientId: "ID de cliente",
    clientSecret: "Secreto de cliente",
    saveClient: "Usar este cliente",
    ownClient: "Tu propio cliente OAuth",
    changeClient: "Cambiar",
    confirmChangeClient: "¿Usar otro cliente OAuth? Tu cuenta de Google se desconectará y tus sincronizaciones se detendrán.",
  },
  it: {
    title: "Google Calendar",
    intro:
      "Sincronizza un database con uno dei tuoi calendari Google: le righe con una data diventano eventi, e gli eventi creati, spostati o eliminati in Google modificano il database. In entrambi i versi, o in uno solo.",
    notConfigured: "Deve configurarlo un amministratore: Amministrazione › Plugin.",
    connect: "Collega a Google",
    reconnect: "Collega di nuovo a Google",
    connectedAs: "Account Google: {email}",
    disconnect: "Scollega",
    confirmDisconnect: "Scollegare il tuo account Google? Le tue sincronizzazioni si fermeranno.",
    database: "Database",
    dateColumn: "Colonna data",
    calendar: "Calendario Google",
    readOnly: "{name} (sola lettura)",
    direction: "Verso",
    both: "In entrambi i versi",
    import: "Solo Google → Whispmind",
    export: "Solo Whispmind → Google",
    locationColumn: "Colonna del luogo (facoltativa)",
    descriptionColumn: "Colonna della descrizione (facoltativa)",
    none: "Nessuna",
    choose: "Scegli…",
    noDateColumn: "Questo database non ha colonne di tipo data.",
    start: "Sincronizza",
    starting: "Prima sincronizzazione…",
    synced: "{database} {arrow} {calendar}",
    details: "Colonna «{column}» · {events} eventi · impostata da {owner}",
    alsoLocation: "luogo in «{column}»",
    alsoDescription: "descrizione in «{column}»",
    lastSync: "Sincronizzato {when}",
    lastTry: "Ultimo tentativo {when}",
    nextTry: "Prossimo tentativo alle {time}",
    result: "{received} da Google · {sent} verso Google",
    failed: "{n} non sincronizzati. Il primo: {problem}",
    never: "Non ancora sincronizzato",
    syncNow: "Sincronizza ora",
    stop: "Ferma la sincronizzazione",
    confirmStop: "Fermare la sincronizzazione? Gli eventi già in Google restano lì.",
    gone: "Questa sincronizzazione non esiste più.",
    setUpAgain: "Imposta di nuovo",
    loading: "Caricamento…",
    justNow: "proprio ora",
    minutesAgo: "{n} min fa",
    hoursAgo: "{n} h fa",
    tip: "Suggerimento: un calendario creato apposta tiene gli altri tuoi eventi fuori dal database. «Solo Whispmind → Google» non importa nulla.",
    bothLine: "Le modifiche vanno in entrambi i sensi, anche le eliminazioni.",
    ownIntro:
      "L'amministratore non ha configurato Google Calendar per tutti. Puoi usare il tuo client OAuth di Google (gratuito, pochi minuti in Google Cloud Console, vedi https://github.com/mxmahmoud/whispmind/blob/main/docs/GOOGLE_CALENDAR.md), con questo URI di reindirizzamento autorizzato:",
    ownLine: "Con il tuo client OAuth di Google e questo URI di reindirizzamento:",
    copy: "Copia",
    copied: "Copiato",
    clientId: "ID client",
    clientSecret: "Client secret",
    saveClient: "Usa questo client",
    ownClient: "Il tuo client OAuth",
    changeClient: "Cambia",
    confirmChangeClient: "Usare un altro client OAuth? Il tuo account Google verrà scollegato e le tue sincronizzazioni si fermeranno.",
  },
  tr: {
    title: "Google Takvim",
    intro:
      "Bir veritabanını Google takvimlerinizden biriyle senkronize edin: Tarihi olan satırlar etkinliğe dönüşür; Google'da oluşturulan, taşınan veya silinen etkinlikler de veritabanını değiştirir. İki yönlü ya da tek yönlü.",
    notConfigured: "Bir yöneticinin ayarlaması gerekir: Yönetim › Eklentiler.",
    connect: "Google'a bağlan",
    reconnect: "Google'a yeniden bağlan",
    connectedAs: "Google hesabı: {email}",
    disconnect: "Bağlantıyı kes",
    confirmDisconnect: "Google hesabınızın bağlantısı kesilsin mi? Senkronizasyonlarınız durur.",
    database: "Veritabanı",
    dateColumn: "Tarih sütunu",
    calendar: "Google takvimi",
    readOnly: "{name} (salt okunur)",
    direction: "Yön",
    both: "İki yönlü",
    import: "Yalnızca Google → Whispmind",
    export: "Yalnızca Whispmind → Google",
    locationColumn: "Konum sütunu (isteğe bağlı)",
    descriptionColumn: "Açıklama sütunu (isteğe bağlı)",
    none: "Yok",
    choose: "Seçin…",
    noDateColumn: "Bu veritabanında tarih sütunu yok.",
    start: "Senkronize et",
    starting: "İlk senkronizasyon…",
    synced: "{database} {arrow} {calendar}",
    details: "“{column}” sütunu · {events} etkinlik · kuran: {owner}",
    alsoLocation: "konum: “{column}” sütunu",
    alsoDescription: "açıklama: “{column}” sütunu",
    lastSync: "Son senkronizasyon: {when}",
    lastTry: "Son deneme: {when}",
    nextTry: "Sonraki deneme: {time}",
    result: "Google'dan {received} · Google'a {sent}",
    failed: "{n} öğe senkronize edilemedi. İlki: {problem}",
    never: "Henüz senkronize edilmedi",
    syncNow: "Şimdi senkronize et",
    stop: "Senkronizasyonu durdur",
    confirmStop: "Senkronizasyon durdurulsun mu? Google'daki etkinlikler orada kalır.",
    gone: "Bu senkronizasyon artık yok.",
    setUpAgain: "Yeniden ayarla",
    loading: "Yükleniyor…",
    justNow: "az önce",
    minutesAgo: "{n} dk önce",
    hoursAgo: "{n} sa önce",
    tip: "İpucu: Yalnızca bunun için açılmış bir takvim, diğer etkinliklerinizin veritabanına karışmasını önler. “Yalnızca Whispmind → Google” hiçbir şeyi içe aktarmaz.",
    bothLine: "Değişiklikler iki yönde gider, silmeler de.",
    ownIntro:
      "Yönetici Google Takvim'i herkes için ayarlamadı. Kendi Google OAuth istemcinizi kullanabilirsiniz (ücretsiz, Google Cloud Console'da birkaç dakika sürer, bkz. https://github.com/mxmahmoud/whispmind/blob/main/docs/GOOGLE_CALENDAR.md). Yetkilendirilmiş yönlendirme URI'si:",
    ownLine: "Kendi Google OAuth istemciniz ve bu yönlendirme URI'siyle:",
    copy: "Kopyala",
    copied: "Kopyalandı",
    clientId: "İstemci kimliği",
    clientSecret: "İstemci gizli anahtarı",
    saveClient: "Bu istemciyi kullan",
    ownClient: "Kendi OAuth istemciniz",
    changeClient: "Değiştir",
    confirmChangeClient: "Başka bir OAuth istemcisi kullanılsın mı? Google hesabınızın bağlantısı kesilir ve senkronizasyonlarınız durur.",
  },
  ar: {
    title: "تقويم Google",
    intro:
      "زامِن قاعدة بيانات مع أحد تقاويمك في Google: تصبح الصفوف التي لها تاريخ أحداثًا، والأحداث التي تُنشأ أو تُنقل أو تُحذف في Google تغيّر قاعدة البيانات. في الاتجاهين، أو في اتجاه واحد فقط.",
    notConfigured: "يجب أن يُعدّه مسؤول: الإدارة › المكوّنات الإضافية.",
    connect: "الربط مع Google",
    reconnect: "إعادة الربط مع Google",
    connectedAs: "حساب Google: {email}",
    disconnect: "إلغاء الربط",
    confirmDisconnect: "هل تريد إلغاء ربط حساب Google؟ ستتوقف عمليات المزامنة.",
    database: "قاعدة البيانات",
    dateColumn: "عمود التاريخ",
    calendar: "تقويم Google",
    readOnly: "{name} (للقراءة فقط)",
    direction: "الاتجاه",
    both: "في الاتجاهين",
    import: "من Google إلى Whispmind فقط",
    export: "من Whispmind إلى Google فقط",
    locationColumn: "عمود المكان (اختياري)",
    descriptionColumn: "عمود الوصف (اختياري)",
    none: "بلا",
    choose: "اختيار…",
    noDateColumn: "ليس في قاعدة البيانات هذه عمود تاريخ.",
    start: "مزامنة",
    starting: "المزامنة الأولى…",
    synced: "\u2068{database}\u2069 {arrow} \u2068{calendar}\u2069",
    details: "العمود «{column}» · الأحداث: {events} · أعدّها {owner}",
    alsoLocation: "المكان في «{column}»",
    alsoDescription: "الوصف في «{column}»",
    lastSync: "آخر مزامنة: {when}",
    lastTry: "آخر محاولة: {when}",
    nextTry: "المحاولة التالية: {time}",
    result: "من Google: {received} · إلى Google: {sent}",
    failed: "عناصر تعذّرت مزامنتها: {n}. أولها: {problem}",
    never: "لم تتم المزامنة بعد",
    syncNow: "المزامنة الآن",
    stop: "إيقاف المزامنة",
    confirmStop: "هل تريد إيقاف المزامنة؟ تبقى الأحداث الموجودة في Google فيه.",
    gone: "لم تعد هذه المزامنة موجودة.",
    setUpAgain: "الإعداد من جديد",
    loading: "جارٍ التحميل…",
    justNow: "الآن",
    minutesAgo: "قبل {n} د",
    hoursAgo: "قبل {n} س",
    tip: "نصيحة: تقويم مخصص لهذا الغرض يُبقي أحداثك الأخرى خارج قاعدة البيانات. الخيار «من Whispmind إلى Google فقط» لا يستورد شيئًا.",
    bothLine: "تنتقل التغييرات في الاتجاهين، والحذف أيضًا.",
    ownIntro:
      "لم يُعدّ المسؤول تقويم Google للجميع. يمكنك استخدام عميل Google OAuth خاص بك (مجاني، ويستغرق بضع دقائق في Google Cloud Console، انظر https://github.com/mxmahmoud/whispmind/blob/main/docs/GOOGLE_CALENDAR.md)، مع عنوان إعادة التوجيه المصرّح به هذا:",
    ownLine: "بعميل Google OAuth خاص بك وعنوان إعادة التوجيه هذا:",
    copy: "نسخ",
    copied: "تم النسخ",
    clientId: "معرّف العميل",
    clientSecret: "المفتاح السري للعميل",
    saveClient: "استخدام هذا العميل",
    ownClient: "عميل OAuth الخاص بك",
    changeClient: "تغيير",
    confirmChangeClient: "هل تريد استخدام عميل OAuth آخر؟ سيُلغى ربط حساب Google وتتوقف عمليات المزامنة.",
  },
};

/** The arrow shown between the database and the calendar, for each direction. */
export const ARROWS = { both: "⇄", import: "←", export: "→" };
/** The same where the database stands on the right of the calendar (always: in the Arabic text each name is set apart by marks). */
const ARROWS_RTL = { ...ARROWS, import: "→", export: "←" };

const CSS = `
.gc-box { border: 1px solid rgba(128,128,128,.3); border-radius: 8px; padding: 12px 14px; font-size: 14px; }
.gc-head { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.gc-sub { font-size: 12px; opacity: .65; }
.gc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin: 12px 0; }
.gc-grid label { display: grid; gap: 4px; font-size: 12px; opacity: .9; }
.gc-input { width: 100%; box-sizing: border-box; border: 1px solid rgba(128,128,128,.4); border-radius: 6px; padding: 6px 8px; font-size: 14px; background: transparent; color: inherit; }
.gc-input option { color: #111; }
.gc-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.gc-link { background: none; border: 0; padding: 0; color: #3b82f6; cursor: pointer; font-size: 12px; }
.gc-link:hover { text-decoration: underline; }
.gc-error { color: #dc2626; font-size: 13px; margin-top: 8px; }
`;

export function activate(whispmind) {
  const { React } = whispmind;
  const { useEffect, useState } = React;
  const h = React.createElement;
  const { Button } = whispmind.ui;
  // An app from before 6.8.0 has no help sign: there the explanation is left out.
  const Help = whispmind.ui.Help ?? (() => null);
  const T = { ...TEXTS.en, ...TEXTS[whispmind.locale] };
  /** Starts Google's sign-in, which comes back to this page. */
  const goToGoogle = () => (window.location.href = `/api/plugins/google_calendar/oauth/start?return=${encodeURIComponent(window.location.pathname)}`);
  const fmt = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const message = (e) => (e instanceof Error ? e.message : String(e));
  const getJson = async (url) => {
    const res = await fetch(url, { credentials: "same-origin" });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message ?? `HTTP ${res.status}`);
    return data;
  };

  if (!document.getElementById("whispmind-gcal-css")) {
    const style = document.createElement("style");
    style.id = "whispmind-gcal-css";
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

  /** A text with its address as a link. */
  const linked = (text) =>
    text.split(/(https:\/\/[^\s),،]+)/).map((part, i) =>
      i % 2 ? h("a", { key: i, href: part, target: "_blank", rel: "noopener noreferrer", style: { textDecoration: "underline" } }, part) : part,
    );

  const Head = ({ children }) => h("div", { className: "gc-head" }, h("span", null, "📅"), children);

  /** A person's own OAuth client, when the administrator hasn't set one up for everyone. */
  function OwnClient({ redirectUri, onSaved }) {
    const [clientId, setClientId] = useState("");
    const [clientSecret, setClientSecret] = useState("");
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function save(e) {
      e.preventDefault();
      setBusy(true);
      setError(null);
      try {
        await whispmind.api("/own-client", { method: "PUT", body: { clientId, clientSecret } });
        onSaved();
      } catch (err) {
        setError(message(err));
        setBusy(false);
      }
    }
    return h(
      "form",
      { onSubmit: save, "data-gcal-own-client": "" },
      h("p", { style: { margin: "8px 0 6px", opacity: 0.85 } }, T.ownLine),
      h(
        "div",
        { className: "gc-row", style: { marginTop: 0 } },
        h("code", { className: "gc-input", style: { flex: 1, fontSize: 12, wordBreak: "break-all" } }, redirectUri),
        h(
          "button",
          {
            type: "button",
            className: "gc-link",
            onClick: () => navigator.clipboard?.writeText(redirectUri).then(() => setCopied(true), () => {}),
          },
          copied ? T.copied : T.copy,
        ),
      ),
      h(
        "div",
        { className: "gc-grid" },
        h("label", null, T.clientId, h("input", { className: "gc-input", value: clientId, required: true, onChange: (e) => setClientId(e.target.value) })),
        h(
          "label",
          null,
          T.clientSecret,
          h("input", { className: "gc-input", type: "password", autoComplete: "off", value: clientSecret, required: true, onChange: (e) => setClientSecret(e.target.value) }),
        ),
      ),
      h(Button, { type: "submit", disabled: busy || !clientId.trim() || !clientSecret.trim() }, T.saveClient),
      error && h("div", { className: "gc-error" }, error),
    );
  }

  /** Choosing the database, its date column, the calendar, which way to sync and the columns of the location and description. */
  function Setup({ onCreated }) {
    const [status, setStatus] = useState(null);
    const [databases, setDatabases] = useState(null);
    const [calendars, setCalendars] = useState(null);
    const [databaseId, setDatabaseId] = useState("");
    const [columns, setColumns] = useState(null);
    const [propertyId, setPropertyId] = useState("");
    const [texts, setTexts] = useState([]);
    const [locationId, setLocationId] = useState("");
    const [descriptionId, setDescriptionId] = useState("");
    const [direction, setDirection] = useState("both");
    const [calendarId, setCalendarId] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    const loadStatus = () =>
      whispmind
        .api("/status")
        .then(setStatus)
        .catch((e) => setError(message(e)));
    useEffect(() => void loadStatus(), []);

    useEffect(() => {
      if (!status?.connected) return;
      getJson("/api/databases")
        .then((d) => setDatabases(d.databases))
        .catch((e) => setError(message(e)));
      whispmind
        .api("/calendars")
        .then((d) => {
          setCalendars(d.calendars);
          const own = d.calendars.filter((c) => c.writable);
          if (own.length === 1) setCalendarId(own[0].id);
        })
        .catch((e) => setError(message(e)));
    }, [status?.connected]);

    useEffect(() => {
      setColumns(null);
      setPropertyId("");
      setTexts([]);
      setLocationId("");
      setDescriptionId("");
      if (!databaseId) return;
      getJson(`/api/databases/${encodeURIComponent(databaseId)}`)
        .then((d) => {
          const dates = d.database.properties.filter((p) => p.type === "date");
          setColumns(dates);
          setTexts(d.database.properties.filter((p) => p.type === "text"));
          if (dates.length === 1) setPropertyId(dates[0].id);
        })
        .catch((e) => setError(message(e)));
    }, [databaseId]);

    async function start() {
      setBusy(true);
      setError(null);
      try {
        const { sync } = await whispmind.api("/syncs", {
          method: "POST",
          body: { databaseId, propertyId, calendarId, direction, locationPropertyId: locationId || null, descriptionPropertyId: descriptionId || null },
        });
        onCreated(sync.id);
      } catch (e) {
        setError(message(e));
        setBusy(false);
      }
    }

    async function forgetClient() {
      if (!(await whispmind.ui.confirm(T.confirmChangeClient, { danger: true }))) return;
      await whispmind.api("/own-client", { method: "DELETE" }).catch(() => null);
      loadStatus();
    }

    async function disconnect() {
      if (!(await whispmind.ui.confirm(T.confirmDisconnect, { danger: true }))) return;
      await whispmind.api("/account", { method: "DELETE" }).catch(() => null);
      loadStatus();
    }

    let body;
    if (!status) body = h("p", { className: "gc-sub" }, error ?? T.loading);
    else if (!status.configured)
      body = status.ownClientAllowed
        ? h(OwnClient, { redirectUri: status.redirectUri, onSaved: loadStatus })
        : h("p", { style: { marginTop: 8 } }, T.notConfigured);
    else if (!status.connected) {
      body = h(
        "div",
        null,
        status.ownClientId &&
          h(
            "p",
            { className: "gc-sub", style: { margin: "8px 0 0" } },
            `${T.ownClient} · `,
            h("button", { type: "button", className: "gc-link", onClick: forgetClient }, T.changeClient),
          ),
        h("div", { style: { marginTop: 10 } }, h(Button, { type: "button", onClick: goToGoogle, "data-gcal-connect": "" }, T.connect)),
      );
    } else {
      const select = (label, value, onChange, options, extra = {}, empty = T.choose) =>
        h(
          "label",
          null,
          label,
          h(
            "select",
            { className: "gc-input", value, onChange: (e) => onChange(e.target.value), "aria-label": label, ...extra },
            empty !== null && h("option", { value: "" }, options === null ? T.loading : empty),
            ...(options ?? []).map((o) => h("option", { key: o.id, value: o.id }, o.name)),
          ),
        );
      // A calendar that can only be read can only be imported.
      const usable = calendars && calendars.filter((c) => c.writable || direction === "import").map((c) => ({ id: c.id, name: c.writable ? c.name : fmt(T.readOnly, { name: c.name }) }));
      const chooseDirection = (next) => {
        setDirection(next);
        if (next !== "import" && calendars?.some((c) => c.id === calendarId && !c.writable)) setCalendarId("");
      };
      body = h(
        "div",
        null,
        h(
          "div",
          { className: "gc-grid" },
          select(
            T.database,
            databaseId,
            setDatabaseId,
            databases && databases.map((d) => ({ id: d.id, name: `${d.icon ? `${d.icon} ` : ""}${d.title || "—"}` })),
          ),
          select(T.dateColumn, propertyId, setPropertyId, databaseId ? columns : [], { disabled: !databaseId }),
          select(T.calendar, calendarId, setCalendarId, usable),
          select(T.direction, direction, chooseDirection, ["both", "import", "export"].map((id) => ({ id, name: T[id] })), { "data-gcal-direction": "" }, null),
          select(T.locationColumn, locationId, setLocationId, texts.filter((p) => p.id !== descriptionId), { disabled: !databaseId }, T.none),
          select(T.descriptionColumn, descriptionId, setDescriptionId, texts.filter((p) => p.id !== locationId), { disabled: !databaseId }, T.none),
        ),
        databaseId && columns?.length === 0 && h("div", { className: "gc-error" }, T.noDateColumn),
        direction === "both" && h("div", { className: "gc-sub" }, T.bothLine),
        h(
          "div",
          { className: "gc-row" },
          h(
            Button,
            { type: "button", disabled: busy || !databaseId || !propertyId || !calendarId, onClick: start, "data-gcal-start": "" },
            busy ? T.starting : T.start,
          ),
          h("span", { className: "gc-sub", style: { flex: 1, textAlign: "end" } }, fmt(T.connectedAs, { email: status.email ?? "?" }), " · "),
          h("button", { type: "button", className: "gc-link", onClick: disconnect }, T.disconnect),
        ),
      );
    }
    return h(
      "div",
      { className: "gc-box", "data-gcal-setup": "" },
      h(
        Head,
        null,
        T.title,
        status && !status.configured && status.ownClientAllowed
          ? h(Help, { about: T.title }, linked(T.ownIntro))
          : h(Help, { about: T.title }, T.intro, h("span", { style: { display: "block", marginTop: 6 } }, T.tip)),
      ),
      body,
      error && status && h("div", { className: "gc-error" }, error),
    );
  }

  /** A running sync: what it links, which way, when it last ran and what that did, and its error if any. */
  function Status({ syncId, editable, onGone }) {
    const [sync, setSync] = useState(null);
    const [gone, setGone] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    const load = () =>
      whispmind
        .api(`/syncs/${encodeURIComponent(syncId)}`)
        .then((d) => setSync(d.sync))
        .catch((e) => (e?.status === 404 ? setGone(true) : setError(message(e))));
    useEffect(() => {
      void load();
      const timer = setInterval(load, 30000);
      return () => clearInterval(timer);
    }, [syncId]);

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
        { className: "gc-box" },
        h(Head, null, T.title),
        h("p", { className: "gc-sub", style: { marginTop: 6 } }, T.gone),
        editable && h("div", { className: "gc-row" }, h(Button, { type: "button", variant: "ghost", onClick: onGone }, T.setUpAgain)),
      );
    }
    if (!sync) return h("div", { className: "gc-box" }, h(Head, null, T.title), h("p", { className: "gc-sub" }, error ?? T.loading));
    const details = [
      fmt(T.details, { column: sync.propertyName, events: sync.events, owner: sync.ownerName }),
      sync.locationName && fmt(T.alsoLocation, { column: sync.locationName }),
      sync.descriptionName && fmt(T.alsoDescription, { column: sync.descriptionName }),
    ];
    const result = sync.result;
    const last = [
      sync.lastSync ? fmt(T.lastSync, { when: ago(sync.lastSync) }) : T.never,
      sync.lastSync && result && (result.received || result.sent) ? fmt(T.result, { received: result.received, sent: result.sent }) : null,
      // While it fails, the last try is later than the last sync that worked.
      sync.error && sync.lastTry && sync.lastTry !== sync.lastSync ? fmt(T.lastTry, { when: ago(sync.lastTry) }) : null,
      sync.error && sync.retryAt ? fmt(T.nextTry, { time: new Date(sync.retryAt).toLocaleTimeString(whispmind.locale, { hour: ["en", "ar"].includes(whispmind.locale) ? "numeric" : "2-digit", minute: "2-digit" }) }) : null,
    ];
    return h(
      "div",
      { className: "gc-box", "data-gcal-sync": "" },
      h(Head, null, fmt(T.synced, { database: sync.databaseTitle || "—", arrow: (whispmind.locale === "ar" ? ARROWS_RTL : ARROWS)[sync.direction] ?? ARROWS.both, calendar: sync.calendarName })),
      h("div", { className: "gc-sub", style: { marginTop: 4 } }, details.filter(Boolean).join(" · ")),
      h("div", { className: "gc-sub", "data-gcal-last": "" }, last.filter(Boolean).join(" · ")),
      !sync.error && result?.failed > 0 && h("div", { className: "gc-error", "data-gcal-failed": "" }, fmt(T.failed, { n: result.failed, problem: result.problem ?? "" })),
      (sync.error || error) && h("div", { className: "gc-error", "data-gcal-error": "" }, sync.error ?? error),
      // Access was removed in the Google account: its owner connects it again, and the sync goes on.
      sync.reconnect && sync.mine && h("div", { className: "gc-row" }, h(Button, { type: "button", onClick: goToGoogle, "data-gcal-reconnect": "" }, T.reconnect)),
      editable &&
        h(
          "div",
          { className: "gc-row" },
          // While the sync is paused or waits for its owner, only they can make it try at once.
          (sync.mine || !(sync.reconnect || sync.retryAt)) &&
            h(
              Button,
              {
                type: "button",
                variant: "ghost",
                disabled: busy,
                onClick: () => act(async () => setSync((await whispmind.api(`/syncs/${syncId}/run`, { method: "POST" })).sync)),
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
                  (await whispmind.ui.confirm(T.confirmStop, { danger: true })) &&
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
