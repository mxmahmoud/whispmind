// "caldav" plugin, server side: each person connects an account of a CalDAV server (RFC 4791: Radicale, Nextcloud,
// Baïkal, iCloud, Fastmail…), then syncs a database's date column with one of its calendars, both ways. Every minute:
// events changed in the calendar are read (the calendar's ctag or sync-token says whether anything changed, each
// event's ETag says which), then rows that changed in Whispmind are written as iCalendar events. When both sides
// changed, the latest change wins. One row or event that can't be synced is reported and doesn't stop the others.
//
// A second kind of sync needs no account: a calendar address (an .ics link, as many calendars give for sharing). It is
// read only, from the calendar into one database and one date column: the address is fetched every 15 minutes, new
// and changed events are written into rows, and an event that disappears from the calendar sends its row to the trash.
// The address is a secret (anyone who has it can read the calendar): it is kept encrypted with the person's other
// secrets and never sent back to the browser.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

const TIMEOUT_MS = 20000;
const EVERY_MS = 60 * 1000;
/** How often a calendar address is fetched again. */
const FEED_EVERY_MS = 15 * 60 * 1000;
/** A long import saves the links of its rows after this many new rows. */
const FEED_SAVE_EVERY = 25;
/** The biggest calendar file that is read. A bigger one is refused, never read in part. */
const FEED_MAX_BYTES = 2 * 1024 * 1024;
/** Redirections followed when fetching a calendar address. */
const FEED_REDIRECTS = 3;
/** Calendar addresses one person can follow. */
const FEED_MAX_PER_USER = 20;
/** The longest calendar address accepted. */
const FEED_URL_MAX = 2000;
/** How much of an answer is read: a calendar of a few thousand events. */
const MAX_BYTES = 50 * 1024 * 1024;
/** Events fetched per calendar-multiget request. */
const BATCH = 50;
/** The longest title of a row: a longer event title is cut. */
const TITLE_MAX = 500;
/** Kept instead of the ETag of an event whose import failed: no server gives it, so the event is read again. */
const RETRY_ETAG = "!retry";
/** How long scheduled syncs wait before signing in again after the server refused the login, then each next time. */
const LOGIN_PAUSES_MS = [15 * 60 * 1000, 60 * 60 * 1000, 6 * 60 * 60 * 1000, 24 * 60 * 60 * 1000];

/** A path segment from the server decoded, or as written when its escapes are malformed. */
function decodeSegment(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export const TEXTS = {
  en: {
    notConnected: "Connect your CalDAV account first.",
    badUrl: "Type the address of a CalDAV server, starting with https:// (or http://).",
    badLogin: "The server refused this user name or password.",
    noCalendars: "No calendar found at this address. Try the address of your calendars given by your server's documentation.",
    private: "This address is on the server's local network, which the administrator hasn't allowed.",
    refused: "The CalDAV server refused the request ({status}).",
    unreachable: "The CalDAV server can't be reached: {error}",
    noSync: "This sync no longer exists.",
    noCalendar: "This calendar no longer exists, or isn't yours any more.",
    notOwner: "Only {name}, who set up this sync, can change it.",
    notDate: "Choose a date column.",
    badTimeZone: "Choose a time zone.",
    needEditor: "You need to be able to edit the database.",
    ownerNeedsEditor: "{name}, who set up this sync, can no longer edit the database.",
    databaseGone: "The database of this sync no longer exists, or {name} can no longer open it.",
    columnGone: "The date column of this sync no longer exists.",
    revoked: "The CalDAV server refuses {name}'s login: they have to connect their account again.",
    failed: "The sync failed: {error}",
    link: "Open in Whispmind: {url}",
    badFeedUrl: "Type the address of the calendar, starting with https:// or webcal://.",
    feedNotCalendar: "This address doesn't give a calendar (an .ics file).",
    feedTooBig: "This calendar file is too big (more than 2 MB).",
    feedRefused: "The calendar address answered with an error ({status}).",
    feedUnreachable: "The calendar address can't be reached: {error}",
    feedAddressGone: "The address of this calendar is no longer stored. Stop this sync and set it up again.",
    tooManyFeeds: "You can follow at most {n} calendar addresses. Stop one first.",
  },
  fr: {
    notConnected: "Connectez d'abord votre compte CalDAV.",
    badUrl: "Indiquez l'adresse d'un serveur CalDAV, qui commence par https:// (ou http://).",
    badLogin: "Le serveur a refusé ce nom d'utilisateur ou ce mot de passe.",
    noCalendars: "Aucun agenda trouvé à cette adresse. Essayez l'adresse de vos agendas donnée par la documentation de votre serveur.",
    private: "Cette adresse est sur le réseau local du serveur, ce que l'administrateur n'a pas autorisé.",
    refused: "Le serveur CalDAV a refusé la demande ({status}).",
    unreachable: "Impossible de joindre le serveur CalDAV : {error}",
    noSync: "Cette synchronisation n'existe plus.",
    noCalendar: "Cet agenda n'existe plus, ou n'est plus à vous.",
    notOwner: "{name} a mis en place cette synchronisation : personne d'autre ne peut la modifier.",
    notDate: "Choisissez une colonne de type date.",
    badTimeZone: "Choisissez un fuseau horaire.",
    needEditor: "Il faut pouvoir modifier la base de données.",
    ownerNeedsEditor: "{name}, qui a mis en place cette synchronisation, ne peut plus modifier la base de données.",
    databaseGone: "La base de données de cette synchronisation n'existe plus, ou {name} ne peut plus l'ouvrir.",
    columnGone: "La colonne date de cette synchronisation n'existe plus.",
    revoked: "Le serveur CalDAV refuse la connexion de {name} : il faut reconnecter le compte.",
    failed: "La synchronisation a échoué : {error}",
    link: "Ouvrir dans Whispmind : {url}",
    badFeedUrl: "Indiquez l'adresse de l'agenda, qui commence par https:// ou webcal://.",
    feedNotCalendar: "Cette adresse ne donne pas un agenda (un fichier .ics).",
    feedTooBig: "Ce fichier d'agenda est trop gros (plus de 2 Mo).",
    feedRefused: "L'adresse de l'agenda a répondu par une erreur ({status}).",
    feedUnreachable: "Impossible de joindre l'adresse de l'agenda : {error}",
    feedAddressGone: "L'adresse de cet agenda n'est plus conservée. Arrêtez cette synchronisation et mettez-la en place de nouveau.",
    tooManyFeeds: "Vous pouvez suivre au plus {n} adresses d'agenda. Arrêtez-en une d'abord.",
  },
  de: {
    notConnected: "Verbinde zuerst dein CalDAV-Konto.",
    badUrl: "Gib die Adresse eines CalDAV-Servers ein, beginnend mit https:// (oder http://).",
    badLogin: "Der Server hat diesen Benutzernamen oder dieses Passwort abgelehnt.",
    noCalendars: "Unter dieser Adresse wurde kein Kalender gefunden. Versuche es mit der Adresse deiner Kalender aus der Dokumentation deines Servers.",
    private: "Diese Adresse liegt im lokalen Netzwerk des Servers, und das hat der Administrator nicht erlaubt.",
    refused: "Der CalDAV-Server hat die Anfrage abgelehnt ({status}).",
    unreachable: "Der CalDAV-Server ist nicht erreichbar: {error}",
    noSync: "Diese Synchronisierung gibt es nicht mehr.",
    noCalendar: "Diesen Kalender gibt es nicht mehr, oder er gehört nicht mehr zu deinem Konto.",
    notOwner: "Nur {name} hat diese Synchronisierung eingerichtet und kann sie ändern.",
    notDate: "Wähle eine Datumsspalte.",
    badTimeZone: "Wähle eine Zeitzone.",
    needEditor: "Du musst die Datenbank bearbeiten dürfen.",
    ownerNeedsEditor: "{name} hat diese Synchronisierung eingerichtet und darf die Datenbank nicht mehr bearbeiten.",
    databaseGone: "Die Datenbank dieser Synchronisierung gibt es nicht mehr, oder {name} kann sie nicht mehr öffnen.",
    columnGone: "Die Datumsspalte dieser Synchronisierung gibt es nicht mehr.",
    revoked: "Der CalDAV-Server lehnt die Anmeldung von {name} ab: Das Konto muss neu verbunden werden.",
    failed: "Die Synchronisierung ist fehlgeschlagen: {error}",
    link: "In Whispmind öffnen: {url}",
    badFeedUrl: "Gib die Adresse des Kalenders ein, beginnend mit https:// oder webcal://.",
    feedNotCalendar: "Diese Adresse liefert keinen Kalender (keine .ics-Datei).",
    feedTooBig: "Diese Kalenderdatei ist zu groß (mehr als 2 MB).",
    feedRefused: "Die Kalenderadresse hat mit einem Fehler geantwortet ({status}).",
    feedUnreachable: "Die Kalenderadresse ist nicht erreichbar: {error}",
    feedAddressGone: "Die Adresse dieses Kalenders ist nicht mehr gespeichert. Beende diese Synchronisierung und richte sie neu ein.",
    tooManyFeeds: "Du kannst höchstens {n} Kalenderadressen abonnieren. Beende zuerst eine davon.",
  },
  es: {
    notConnected: "Conecta primero tu cuenta CalDAV.",
    badUrl: "Escribe la dirección de un servidor CalDAV, que empiece por https:// (o http://).",
    badLogin: "El servidor rechazó este nombre de usuario o esta contraseña.",
    noCalendars: "No se encontró ningún calendario en esta dirección. Prueba con la dirección de tus calendarios que indica la documentación de tu servidor.",
    private: "Esta dirección está en la red local del servidor, algo que el administrador no ha permitido.",
    refused: "El servidor CalDAV rechazó la solicitud ({status}).",
    unreachable: "No se puede contactar con el servidor CalDAV: {error}",
    noSync: "Esta sincronización ya no existe.",
    noCalendar: "Este calendario ya no existe, o ya no es de tu cuenta.",
    notOwner: "Solo {name}, que configuró esta sincronización, puede cambiarla.",
    notDate: "Elige una columna de fecha.",
    badTimeZone: "Elige una zona horaria.",
    needEditor: "Necesitas poder editar la base de datos.",
    ownerNeedsEditor: "{name}, que configuró esta sincronización, ya no puede editar la base de datos.",
    databaseGone: "La base de datos de esta sincronización ya no existe, o {name} ya no puede abrirla.",
    columnGone: "La columna de fecha de esta sincronización ya no existe.",
    revoked: "El servidor CalDAV rechaza el inicio de sesión de {name}: hay que volver a conectar la cuenta.",
    failed: "La sincronización falló: {error}",
    link: "Abrir en Whispmind: {url}",
    badFeedUrl: "Escribe la dirección del calendario, que empiece por https:// o webcal://.",
    feedNotCalendar: "Esta dirección no devuelve un calendario (un archivo .ics).",
    feedTooBig: "Este archivo de calendario es demasiado grande (más de 2 MB).",
    feedRefused: "La dirección del calendario respondió con un error ({status}).",
    feedUnreachable: "No se puede contactar con la dirección del calendario: {error}",
    feedAddressGone: "La dirección de este calendario ya no está guardada. Detén esta sincronización y configúrala de nuevo.",
    tooManyFeeds: "Puedes seguir como máximo {n} direcciones de calendario. Detén una primero.",
  },
  it: {
    notConnected: "Collega prima il tuo account CalDAV.",
    badUrl: "Inserisci l'indirizzo di un server CalDAV, che inizi con https:// (o http://).",
    badLogin: "Il server ha rifiutato questo nome utente o questa password.",
    noCalendars: "Nessun calendario trovato a questo indirizzo. Prova l'indirizzo dei tuoi calendari indicato nella documentazione del tuo server.",
    private: "Questo indirizzo è nella rete locale del server, cosa che l'amministratore non ha consentito.",
    refused: "Il server CalDAV ha rifiutato la richiesta ({status}).",
    unreachable: "Impossibile raggiungere il server CalDAV: {error}",
    noSync: "Questa sincronizzazione non esiste più.",
    noCalendar: "Questo calendario non esiste più, o non è più del tuo account.",
    notOwner: "Solo {name}, che ha impostato questa sincronizzazione, può modificarla.",
    notDate: "Scegli una colonna di tipo data.",
    badTimeZone: "Scegli un fuso orario.",
    needEditor: "Devi poter modificare il database.",
    ownerNeedsEditor: "{name}, che ha impostato questa sincronizzazione, non può più modificare il database.",
    databaseGone: "Il database di questa sincronizzazione non esiste più, o {name} non può più aprirlo.",
    columnGone: "La colonna data di questa sincronizzazione non esiste più.",
    revoked: "Il server CalDAV rifiuta l'accesso di {name}: l'account va collegato di nuovo.",
    failed: "La sincronizzazione non è riuscita: {error}",
    link: "Apri in Whispmind: {url}",
    badFeedUrl: "Inserisci l'indirizzo del calendario, che inizi con https:// o webcal://.",
    feedNotCalendar: "Questo indirizzo non restituisce un calendario (un file .ics).",
    feedTooBig: "Questo file di calendario è troppo grande (più di 2 MB).",
    feedRefused: "L'indirizzo del calendario ha risposto con un errore ({status}).",
    feedUnreachable: "Impossibile raggiungere l'indirizzo del calendario: {error}",
    feedAddressGone: "L'indirizzo di questo calendario non è più conservato. Ferma questa sincronizzazione e impostala di nuovo.",
    tooManyFeeds: "Puoi seguire al massimo {n} indirizzi di calendario. Ferma prima uno.",
  },
  tr: {
    notConnected: "Önce CalDAV hesabınızı bağlayın.",
    badUrl: "Bir CalDAV sunucusunun https:// (veya http://) ile başlayan adresini yazın.",
    badLogin: "Sunucu bu kullanıcı adını veya parolayı reddetti.",
    noCalendars: "Bu adreste takvim bulunamadı. Sunucunuzun belgelerinde verilen takvim adresini deneyin.",
    private: "Bu adres sunucunun yerel ağında ve yönetici buna izin vermemiş.",
    refused: "CalDAV sunucusu isteği reddetti ({status}).",
    unreachable: "CalDAV sunucusuna ulaşılamıyor: {error}",
    noSync: "Bu senkronizasyon artık yok.",
    noCalendar: "Bu takvim artık yok veya artık sizin değil.",
    notOwner: "Bunu yalnızca senkronizasyonu kuran kişi değiştirebilir: {name}.",
    notDate: "Bir tarih sütunu seçin.",
    badTimeZone: "Bir saat dilimi seçin.",
    needEditor: "Veritabanını düzenleyebilmeniz gerekiyor.",
    ownerNeedsEditor: "Bu senkronizasyonu kuran {name} veritabanını artık düzenleyemiyor.",
    databaseGone: "Bu senkronizasyonun veritabanı artık yok veya {name} onu artık açamıyor.",
    columnGone: "Bu senkronizasyonun tarih sütunu artık yok.",
    revoked: "CalDAV sunucusu {name} adlı kişinin oturumunu reddediyor: Hesabını yeniden bağlaması gerekiyor.",
    failed: "Senkronizasyon başarısız oldu: {error}",
    link: "Whispmind'da aç: {url}",
    badFeedUrl: "Takvimin https:// veya webcal:// ile başlayan adresini yazın.",
    feedNotCalendar: "Bu adres bir takvim (.ics dosyası) vermiyor.",
    feedTooBig: "Bu takvim dosyası çok büyük (2 MB'den fazla).",
    feedRefused: "Takvim adresi hatayla yanıt verdi ({status}).",
    feedUnreachable: "Takvim adresine ulaşılamıyor: {error}",
    feedAddressGone: "Bu takvimin adresi artık saklanmıyor. Bu senkronizasyonu durdurup yeniden kurun.",
    tooManyFeeds: "En fazla {n} takvim adresi izleyebilirsiniz. Önce birini durdurun.",
  },
  ar: {
    notConnected: "اربط حساب CalDAV أولًا.",
    badUrl: "اكتب عنوان خادم CalDAV، على أن يبدأ بـ https://\u200e (أو http://\u200e).",
    badLogin: "رفض الخادم اسم المستخدم أو كلمة المرور.",
    noCalendars: "لم يُعثر على تقويم في هذا العنوان. جرّب عنوان تقاويمك المذكور في وثائق خادمك.",
    private: "هذا العنوان على الشبكة المحلية للخادم، ولم يسمح المسؤول بذلك.",
    refused: "رفض خادم CalDAV الطلب ({status}).",
    unreachable: "يتعذّر الوصول إلى خادم CalDAV: {error}",
    noSync: "لم تعد هذه المزامنة موجودة.",
    noCalendar: "لم يعد هذا التقويم موجودًا، أو لم يعد لك.",
    notOwner: "لا يمكن أن يغيّر هذه المزامنة إلا من أعدّها: {name}.",
    notDate: "اختر عمود تاريخ.",
    badTimeZone: "اختر منطقة زمنية.",
    needEditor: "يجب أن يكون بإمكانك تعديل قاعدة البيانات.",
    ownerNeedsEditor: "لم يعد بإمكان {name}، الذي أعدّ هذه المزامنة، تعديل قاعدة البيانات.",
    databaseGone: "لم تعد قاعدة بيانات هذه المزامنة موجودة، أو لم يعد بإمكان {name} فتحها.",
    columnGone: "لم يعد عمود التاريخ لهذه المزامنة موجودًا.",
    revoked: "يرفض خادم CalDAV تسجيل دخول {name}: يجب ربط الحساب من جديد.",
    failed: "فشلت المزامنة: {error}",
    link: "فتح في Whispmind: {url}",
    badFeedUrl: "اكتب عنوان التقويم، على أن يبدأ بـ https://\u200e أو webcal://\u200e.",
    feedNotCalendar: "لا يؤدي هذا العنوان إلى تقويم (ملف \u200e.ics).",
    feedTooBig: "ملف التقويم هذا كبير جدًا (أكثر من 2 MB).",
    feedRefused: "ردّ عنوان التقويم بخطأ ({status}).",
    feedUnreachable: "يتعذّر الوصول إلى عنوان التقويم: {error}",
    feedAddressGone: "لم يعد عنوان هذا التقويم محفوظًا. أوقف هذه المزامنة وأعدّها من جديد.",
    tooManyFeeds: "الحد الأقصى لعناوين التقاويم التي يمكنك متابعتها: {n}. أوقف أحدها أولًا.",
  },
};

export function activate(whispmind) {
  // The administrator's server, used by everyone; without one, each person types theirs.
  const fixedUrl = cleanUrl(whispmind.settings.url);
  const allowPrivate = !!fixedUrl || !!whispmind.settings.allowPrivate;
  // Calendar addresses are typed by people even when the administrator fixed the CalDAV server: the local network is
  // open to them only when the administrator allowed it for typed addresses (and only then is plain http accepted).
  const allowPrivateFeeds = !!whispmind.settings.allowPrivate;
  const lang = () => TEXTS[whispmind.locale()] ?? TEXTS.en;
  const text = (key, vars = {}) => (lang()[key] ?? TEXTS.en[key] ?? "{error}").replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  /** An error in the user's language; its key and values are kept, to write it again in another reader's language. */
  const fail = (status, code, key, vars = {}) => Object.assign(new whispmind.HttpError(status, code, text(key, vars)), { textKey: key, vars });
  /** Marks an error that ends the whole sync (the other rows and events would fail the same way). */
  const ending = (err) => Object.assign(err, { stop: true });
  /** Set when the plugin stops: what still runs then gives up, and no longer writes the syncs' file. */
  let stopped = false;

  // What the plugin keeps secret for a person: their CalDAV account (server, user name, password) and the calendar
  // addresses they follow, as { ...account, feeds: { [syncId]: address } }. Either part may be missing.
  const secretsOf = (userId) => {
    const value = whispmind.userSecrets.get(userId);
    return value && typeof value === "object" ? value : {};
  };
  const feedsOf = (userId) => secretsOf(userId).feeds ?? {};
  /** Keeps a person's secrets, or forgets them when none is left. */
  const keepSecrets = (userId, { feeds, ...account }) => {
    const left = Object.keys(feeds ?? {}).length ? { ...account, feeds } : account;
    if (Object.keys(left).length) whispmind.userSecrets.set(userId, left);
    else whispmind.userSecrets.delete(userId);
  };

  /** The user's account, when connected to the server they may use now. */
  const accountOf = (userId) => {
    const acc = secretsOf(userId);
    if (!acc.homeUrl) return null;
    if (fixedUrl && acc.serverUrl !== fixedUrl) return null;
    return acc;
  };
  const describeAccount = (acc) => `${acc.username} · ${new URL(acc.serverUrl).host}`;

  // --- Syncs, kept in a file of the plugin's folder ------------------------------------------------

  const file = path.join(whispmind.dataDir, "syncs.json");
  /** @type {Record<string, any>} */
  let syncs = {};
  try {
    syncs = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    syncs = {};
  }
  /** What a calendar brings in is somebody else's text: the assistant is told which databases hold some. */
  const noteDatabases = () => whispmind.content.fromOutside(Object.values(syncs).map((s) => s?.databaseId));
  noteDatabases();
  const save = () => {
    if (stopped) return;
    try {
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(syncs));
      fs.renameSync(`${file}.tmp`, file);
    } catch (e) {
      whispmind.log.error(`syncs not saved: ${e?.message ?? e}`);
    }
  };

  // --- CalDAV ------------------------------------------------------------------------------------

  /**
   * A request to the CalDAV server with the account's login. Redirections are followed (each address is checked
   * against the local network, unless allowed). Network errors become errors in the user's language; they, and a
   * refused login, end the sync.
   */
  async function dav(acc, method, url, { headers = {}, body, depth } = {}) {
    if (stopped) throw ending(fail(502, "caldav_unreachable", "unreachable", { error: "stopped" }));
    let res;
    try {
      res = await whispmind.net.request(url, {
        method,
        headers: {
          authorization: `Basic ${Buffer.from(`${acc.username}:${acc.password}`).toString("base64")}`,
          "user-agent": "Whispmind",
          ...(depth !== undefined ? { depth: String(depth) } : {}),
          ...(body !== undefined && !headers["content-type"] ? { "content-type": "application/xml; charset=utf-8" } : {}),
          ...headers,
        },
        body,
        timeoutMs: TIMEOUT_MS,
        maxRedirects: 3,
        maxBytes: MAX_BYTES,
        allowPrivate,
      });
    } catch (e) {
      if (e?.message === "local network address refused") throw ending(fail(400, "caldav_private", "private"));
      throw ending(fail(502, "caldav_unreachable", "unreachable", { error: e?.code ?? e?.message ?? String(e) }));
    }
    // 401, or 403 when reading the calendars: the login is refused. A 403 on one event (one the account may not
    // change) is that event's own refusal.
    if (res.status === 401 || (res.status === 403 && (method === "PROPFIND" || method === "REPORT"))) {
      const err = ending(fail(409, "caldav_not_connected", "notConnected"));
      err.login = true;
      err.loginStatus = res.status;
      throw err;
    }
    return res;
  }

  /** PROPFIND, as a multistatus: [{ href, url, props }]. */
  async function propfind(acc, url, depth, props) {
    const res = await dav(acc, "PROPFIND", url, { depth, body: propfindBody(props) });
    if (res.status === 404) return null;
    if (res.status !== 207) throw fail(502, "caldav_refused", "refused", { status: res.status });
    return parseMultistatus(res.body.toString("utf8"), res.url);
  }

  /** Finds where the account's calendars are: the principal, then its calendar home. */
  async function discover(acc) {
    const tryAt = async (url) => {
      const found = await propfind(acc, url, 0, ["d:current-user-principal", "c:calendar-home-set", "d:resourcetype"]).catch((e) => {
        if (e.login || e.code === "caldav_private") throw e;
        return null;
      });
      return found?.[0] ?? null;
    };
    let at = await tryAt(acc.serverUrl);
    if (!at?.props["current-user-principal"] && !at?.props["calendar-home-set"]) {
      const wellKnown = await tryAt(new URL("/.well-known/caldav", acc.serverUrl).href);
      if (wellKnown) at = wellKnown;
    }
    if (!at) throw fail(400, "caldav_no_calendars", "noCalendars");
    // The address may already be the calendar home, or one calendar.
    let homeUrl = hrefIn(at.props["calendar-home-set"], at.url);
    const principalUrl = hrefIn(at.props["current-user-principal"], at.url);
    if (!homeUrl && principalUrl) {
      const principal = (await propfind(acc, principalUrl, 0, ["c:calendar-home-set"]))?.[0];
      homeUrl = hrefIn(principal?.props["calendar-home-set"], principal?.url ?? principalUrl);
    }
    if (!homeUrl) homeUrl = /<[\w-]*:?calendar(?=[\s/>])/.test(at.props.resourcetype ?? "") ? new URL(".", at.url).href : at.url;
    return homeUrl;
  }

  /** The calendars of the account where events can be written. */
  async function calendarsOf(acc) {
    const list = await propfind(acc, acc.homeUrl, 1, [
      "d:resourcetype",
      "d:displayname",
      "d:current-user-privilege-set",
      "c:supported-calendar-component-set",
      "c:calendar-timezone",
      "a:calendar-color",
    ]);
    if (!list) throw fail(400, "caldav_no_calendars", "noCalendars");
    return list
      .filter((r) => /<[\w-]*:?calendar(?=[\s/>])/.test(r.props.resourcetype ?? ""))
      .filter((r) => !r.props["supported-calendar-component-set"] || /name\s*=\s*["']VEVENT["']/i.test(r.props["supported-calendar-component-set"]))
      .filter((r) => !r.props["current-user-privilege-set"] || /<[\w-]*:?(write|write-content|all)(?=[\s/>])/.test(r.props["current-user-privilege-set"]))
      .map((r) => ({
        id: r.url,
        name: xmlText(r.props.displayname) || decodeSegment(new URL(r.url).pathname.split("/").filter(Boolean).pop() ?? r.url),
        color: (xmlText(r.props["calendar-color"]) || "").slice(0, 7) || null,
        timeZone: tzidOf(xmlText(r.props["calendar-timezone"])),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // --- Account ---------------------------------------------------------------------------------

  whispmind.route("GET", "/status", ({ user }) => {
    const acc = accountOf(user.id);
    return {
      connected: !!acc,
      account: acc ? describeAccount(acc) : null,
      // Their own server and user name (never the password), to connect again when the server refuses the login.
      serverUrl: acc?.serverUrl ?? null,
      username: acc?.username ?? null,
      fixedUrl,
      allowPrivate,
      allowPrivateFeeds,
    };
  });

  whispmind.route("POST", "/account", async ({ user, body }) => {
    const serverUrl = fixedUrl ?? cleanUrl(body?.url);
    if (!serverUrl) throw fail(400, "caldav_bad_url", "badUrl");
    const username = String(body?.username ?? "").trim();
    const password = String(body?.password ?? "");
    if (!username || !password || username.length > 200 || password.length > 500) throw fail(400, "caldav_bad_login", "badLogin");
    const acc = { serverUrl, username, password };
    try {
      acc.homeUrl = await discover(acc);
      await calendarsOf(acc);
    } catch (e) {
      throw e.login ? fail(400, "caldav_bad_login", "badLogin") : e;
    }
    // Another account than before: the syncs made with the old one stop.
    const before = secretsOf(user.id);
    if (before.homeUrl && (before.serverUrl !== serverUrl || before.username !== username)) dropSyncsOf(user.id);
    keepSecrets(user.id, { ...acc, feeds: feedsOf(user.id) });
    // The same account connected again (a new password): its syncs that had stopped start again, without waiting.
    for (const s of Object.values(syncs)) if (s.userId === user.id && s.kind !== "feed" && s.error) void run(s);
    return { connected: true, account: describeAccount(acc) };
  });

  /** Stops a person's CalDAV syncs (the calendar addresses they follow go on). */
  function dropSyncsOf(userId) {
    for (const s of Object.values(syncs)) if (s.userId === userId && s.kind !== "feed") delete syncs[s.id];
    save();
  }

  /** Forgets a person's CalDAV account and stops its syncs; the calendar addresses they follow stay. */
  function disconnect(userId) {
    const { feeds } = secretsOf(userId);
    keepSecrets(userId, { feeds });
    dropSyncsOf(userId);
  }

  /** Forgets everything the plugin keeps for a person: the account, the calendar addresses, and all their syncs. */
  function disconnectAll(userId) {
    whispmind.userSecrets.delete(userId);
    for (const s of Object.values(syncs)) if (s.userId === userId) delete syncs[s.id];
    save();
  }

  whispmind.route("DELETE", "/account", ({ user }) => {
    disconnect(user.id);
    return { connected: false };
  });

  // Listed in "My account › Connected services": the account and the hosts of the calendar addresses followed. Both
  // are shown because disconnecting from there forgets both.
  whispmind.connectedAccount({
    describe: (userId) => {
      const acc = accountOf(userId);
      const hosts = [...new Set(Object.values(feedsOf(userId)).map((address) => hostOf(address)))];
      const feeds = hosts.length ? `.ics · ${hosts.join(", ")}` : null;
      return acc ? [describeAccount(acc), feeds].filter(Boolean).join(" · ") : feeds;
    },
    disconnect: disconnectAll,
  });

  const needAccount = (userId) => {
    const acc = accountOf(userId);
    if (!acc) throw fail(409, "caldav_not_connected", "notConnected");
    return acc;
  };

  whispmind.route("GET", "/calendars", async ({ user }) => ({ calendars: await calendarsOf(needAccount(user.id)) }));

  // --- Syncs -----------------------------------------------------------------------------------

  const canView = (userId, s) => !!whispmind.pages.role(userId, s.databaseId);
  const findSync = (id) => {
    const s = syncs[id];
    if (!s) throw fail(404, "not_found", "noSync");
    return s;
  };
  /** A sync's error in the reader's language (older ones were kept as text). */
  const errorText = (error) => (!error ? null : typeof error === "string" ? error : text(error.key, error.vars));
  /** The first row or event that failed, with why, in the reader's language when the reason is the plugin's. */
  const problemText = (p) => (!p ? null : `${p.title ? `${p.title}: ` : ""}${p.key ? text(p.key, p.vars) : (p.message ?? "")}`);
  /** The server refuses the owner's login: they have to connect their account again. */
  const refused = (s) => typeof s.error === "object" && s.error?.key === "revoked";
  const describe = (s, userId) => ({
    id: s.id,
    databaseId: s.databaseId,
    databaseTitle: s.databaseTitle,
    propertyName: s.propertyName,
    calendarName: s.calendarName,
    timeZone: s.timeZone,
    ownerName: s.ownerName,
    mine: s.userId === userId,
    lastSync: s.lastSync,
    // What the last finished sync did: rows changed from the calendar, events changed from Whispmind, and what failed.
    result: s.result ? { ...s.result, problem: problemText(s.result.problem) } : null,
    error: errorText(s.error),
    reconnect: refused(s),
    // After a refused login, when scheduled syncs try to sign in again.
    retryAt: s.retryAt && s.retryAt > Date.now() ? new Date(s.retryAt).toISOString() : null,
    events: Object.keys(s.links).length,
    // A calendar address: only its masked form (the host) is ever sent.
    kind: s.kind === "feed" ? "feed" : "caldav",
    // A first read still putting events into rows (a big calendar takes a while).
    running: running.has(s.id),
    address: s.kind === "feed" ? (s.address ?? null) : null,
  });

  whispmind.route("POST", "/syncs", async ({ user, body }) => {
    const acc = needAccount(user.id);
    const databaseId = String(body?.databaseId ?? "");
    const propertyId = String(body?.propertyId ?? "");
    const calendarId = String(body?.calendarId ?? "");
    const timeZone = String(body?.timeZone ?? "");
    if (!validTimeZone(timeZone)) throw fail(400, "bad_time_zone", "badTimeZone");
    const { database } = await whispmind.request(user.id, "GET", `/databases/${encodeURIComponent(databaseId)}`);
    if (database.role !== "editor" && database.role !== "full") throw fail(403, "forbidden", "needEditor");
    const prop = database.properties.find((p) => p.id === propertyId);
    if (prop?.type !== "date") throw fail(400, "bad_property", "notDate");
    // Only one of the account's own calendars.
    const calendar = (await calendarsOf(acc)).find((c) => c.id === calendarId);
    if (!calendar) throw fail(404, "not_found", "noCalendar");
    const s = {
      id: randomUUID(),
      userId: user.id,
      ownerName: user.name,
      account: `${acc.serverUrl} ${acc.username}`,
      databaseId,
      databaseTitle: database.title,
      propertyId,
      propertyName: prop.name,
      calendarUrl: calendar.id,
      calendarName: calendar.name,
      timeZone,
      ctag: null,
      etags: {},
      lastSync: null,
      error: null,
      links: {},
    };
    syncs[s.id] = s;
    save();
    noteDatabases();
    await run(s);
    return { sync: describe(s, user.id) };
  });

  /** Forgets the address of a calendar that is no longer followed. */
  function forgetFeed(s) {
    if (s.kind !== "feed") return;
    const secrets = secretsOf(s.userId);
    if (!secrets.feeds || !(s.id in secrets.feeds)) return;
    const feeds = { ...secrets.feeds };
    delete feeds[s.id];
    keepSecrets(s.userId, { ...secrets, feeds });
  }

  // Follows a calendar address, read only, into a database's date column.
  whispmind.route("POST", "/feeds", async ({ user, body }) => {
    const address = cleanFeedUrl(body?.url, allowPrivateFeeds);
    if (!address) throw fail(400, "caldav_bad_url", "badFeedUrl");
    const databaseId = String(body?.databaseId ?? "");
    const propertyId = String(body?.propertyId ?? "");
    const timeZone = String(body?.timeZone ?? "");
    if (!validTimeZone(timeZone)) throw fail(400, "bad_time_zone", "badTimeZone");
    const followed = Object.values(syncs).filter((x) => x.userId === user.id && x.kind === "feed").length;
    if (followed >= FEED_MAX_PER_USER) throw fail(400, "caldav_too_many", "tooManyFeeds", { n: FEED_MAX_PER_USER });
    const { database } = await whispmind.request(user.id, "GET", `/databases/${encodeURIComponent(databaseId)}`);
    if (database.role !== "editor" && database.role !== "full") throw fail(403, "forbidden", "needEditor");
    const prop = database.properties.find((p) => p.id === propertyId);
    if (prop?.type !== "date") throw fail(400, "bad_property", "notDate");
    const s = {
      id: randomUUID(),
      kind: "feed",
      userId: user.id,
      ownerName: user.name,
      databaseId,
      databaseTitle: database.title,
      propertyId,
      propertyName: prop.name,
      // What people see of the address: its name (typed, or the host), never the address itself.
      calendarName: String(body?.name ?? "").trim().slice(0, 100) || hostOf(address),
      address: maskedFeedUrl(address),
      timeZone,
      feedEtag: null,
      feedHash: null,
      feedRetry: false,
      lastTry: 0,
      lastSync: null,
      error: null,
      links: {},
    };
    // The address is fetched and checked now, so that one that doesn't work is told at once and nothing is kept of it.
    // The rows are made in the background: a big calendar would outlast the patience of a browser or a proxy, and a
    // second try would then follow the same address twice.
    const first = await fetchFeed(s, address);
    keepSecrets(user.id, { ...secretsOf(user.id), feeds: { ...feedsOf(user.id), [s.id]: address } });
    syncs[s.id] = s;
    save();
    noteDatabases();
    void run(s, first);
    return { sync: describe(s, user.id) };
  });

  whispmind.route("GET", "/syncs/:id", ({ user, params }) => {
    const s = findSync(params.id);
    if (!canView(user.id, s)) throw fail(404, "not_found", "noSync");
    return { sync: describe(s, user.id) };
  });

  whispmind.route("POST", "/syncs/:id/run", async ({ user, params }) => {
    const s = findSync(params.id);
    if (!canView(user.id, s)) throw fail(404, "not_found", "noSync");
    // While the server refuses the owner's login, only they make it sign in again: the others who can see the database
    // can't have the refused password sent again (servers may lock the account, or the address it signs in from).
    // A calendar address is fetched for its owner only (anyone could otherwise press the button again and again).
    const allowed = s.kind === "feed" ? s.userId === user.id : s.userId === user.id || !(refused(s) || (s.retryAt && s.retryAt > Date.now()));
    if (allowed) await run(s);
    return { sync: describe(s, user.id) };
  });

  whispmind.route("DELETE", "/syncs/:id", ({ user, params }) => {
    const s = findSync(params.id);
    if (s.userId !== user.id && user.role !== "admin") throw fail(403, "forbidden", "notOwner", { name: s.ownerName });
    delete syncs[s.id];
    forgetFeed(s);
    save();
    return { ok: true };
  });

  // --- Syncing ----------------------------------------------------------------------------------

  const running = new Map();
  /** Runs a sync, once at a time; errors are kept on the sync, to be shown. `first`: a calendar address already read. */
  function run(s, first) {
    if (!running.has(s.id)) {
      running.set(
        s.id,
        syncOnce(s, first)
          .then(() => {
            s.error = null;
            s.retryAt = null;
            s.loginFailures = 0;
            s.loginStatus = null;
            // The server accepts the login again: the account's other syncs that waited for it go on at the next
            // minute. Not one refused with 403, which is about its own calendar (no longer shared…), not the account.
            for (const other of Object.values(syncs)) {
              if (other === s || other.userId !== s.userId || other.account !== s.account || !refused(other) || other.loginStatus === 403) continue;
              other.error = null;
              other.retryAt = null;
              other.loginFailures = 0;
              other.loginStatus = null;
            }
          })
          .catch((e) => {
            const before = JSON.stringify(s.error ?? null);
            // Kept as a key, to be written in the language of whoever reads it.
            s.error =
              e?.code === "caldav_not_connected"
                ? { key: "revoked", vars: { name: s.ownerName } }
                : e?.textKey
                  ? { key: e.textKey, vars: e.vars ?? {} }
                  : { key: "failed", vars: { error: e?.message ?? String(e) } };
            if (e?.login) {
              // Some servers lock an account, or the address it signs in from, after failed sign-ins: scheduled syncs
              // wait longer each time before trying again (15 minutes, 1 hour, 6 hours, then once a day).
              s.loginFailures = (s.loginFailures ?? 0) + 1;
              s.loginStatus = e.loginStatus ?? null;
              s.retryAt = Date.now() + LOGIN_PAUSES_MS[Math.min(s.loginFailures, LOGIN_PAUSES_MS.length) - 1];
            } else {
              s.retryAt = null;
            }
            if (JSON.stringify(s.error) !== before) whispmind.log.warn(`sync ${s.id}: ${e?.message ?? e}`);
          })
          .finally(() => {
            running.delete(s.id);
            if (syncs[s.id]) save();
          }),
      );
    }
    return running.get(s.id);
  }

  /** The sync's database, as its owner sees it now; throws when they can no longer edit it or its date column is gone. */
  async function loadTarget(s) {
    let database;
    try {
      ({ database } = await whispmind.request(s.userId, "GET", `/databases/${encodeURIComponent(s.databaseId)}`));
    } catch (e) {
      if (e?.statusCode !== 403 && e?.statusCode !== 404) throw e;
      throw fail(409, "caldav_database_gone", "databaseGone", { name: s.ownerName });
    }
    if (database.role !== "editor" && database.role !== "full") throw fail(403, "forbidden", "ownerNeedsEditor", { name: s.ownerName });
    const prop = database.properties.find((p) => p.id === s.propertyId);
    if (prop?.type !== "date") throw fail(409, "bad_property", "columnGone");
    s.databaseTitle = database.title;
    s.propertyName = prop.name;
    return database;
  }

  async function syncOnce(s, first) {
    if (s.kind === "feed") return syncFeed(s, first);
    const acc = accountOf(s.userId);
    if (!acc || `${acc.serverUrl} ${acc.username}` !== s.account) throw fail(409, "caldav_not_connected", "notConnected");
    const tz = s.timeZone;
    const database = await loadTarget(s);
    const rows = new Map(database.rows.map((r) => [r.id, r]));
    const rowState = (r) => {
      const v = r.values[s.propertyId];
      return v?.start ? state(r.title ?? "", localTime(v.start, tz), v.end ? localTime(v.end, tz) : null) : null;
    };
    const byHref = new Map(Object.entries(s.links).map(([rowId, l]) => [l.href, rowId]));
    let wrote = false;
    /** Something to read again next time, even if the calendar's tag doesn't change. */
    let reread = false;
    const result = { received: 0, sent: 0, failed: 0, problem: null };
    /** One row or event that couldn't be synced: counted, and the sync goes on with the others. */
    const problem = (e, title) => {
      if (e?.stop) throw e;
      result.failed++;
      result.problem ??= {
        title: String(title ?? "").slice(0, 200),
        ...(e?.textKey ? { key: e.textKey, vars: e.vars ?? {} } : { message: String(e?.message ?? e).slice(0, 500) }),
      };
    };

    /** Brings a changed event into its row, or makes a row for a new one. */
    async function applyEvent(href, e, etag) {
      let rowId = byHref.get(href) ?? null;
      // `nootionRow` (from X-NOOTION-ROW) is kept from Nootion for compatibility: events already in people's
      // calendars carry it. Never rename it.
      if (!rowId && e.nootionRow && rows.has(e.nootionRow) && !s.links[e.nootionRow]) {
        // Made by this sync, but its link was lost.
        rowId = e.nootionRow;
        s.links[rowId] = { href, pushed: rowState(rows.get(rowId)) };
        byHref.set(href, rowId);
      }
      const remote = eventState(e, tz);
      if (!remote) return;
      const row = rowId ? rows.get(rowId) : null;
      if (row) {
        const link = s.links[rowId];
        link.etag = etag;
        const local = rowState(row);
        if (same(remote, link.pushed)) return; // our own change, coming back
        // Changed on both sides: the latest one wins (Whispmind's is sent below).
        if (!same(local, link.pushed) && new Date(row.updatedAt) > (e.modified ?? new Date(0))) return;
        const res = await whispmind.request(s.userId, "PATCH", `/databases/${s.databaseId}/rows/${rowId}`, {
          title: remote.title,
          values: { [s.propertyId]: { start: remote.start, end: remote.end } },
        });
        rows.set(rowId, res.row);
        link.pushed = remote;
        result.received++;
      } else if (!rowId) {
        const res = await whispmind.request(s.userId, "POST", `/databases/${s.databaseId}/rows`, {
          title: remote.title,
          values: { [s.propertyId]: { start: remote.start, end: remote.end } },
          templateId: null,
        });
        rows.set(res.row.id, res.row);
        s.links[res.row.id] = { href, etag, pushed: remote };
        byHref.set(href, res.row.id);
        result.received++;
      }
    }

    // 1. What changed in the calendar since last time (everything, the first time).
    const top = (await propfind(acc, s.calendarUrl, 0, ["cs:getctag", "d:sync-token", "d:displayname"]))?.[0];
    if (!top) throw ending(fail(404, "not_found", "noCalendar"));
    const ctag = xmlText(top.props.getctag) || xmlText(top.props["sync-token"]) || null;
    if (!ctag || ctag !== s.ctag) {
      const listed = await propfind(acc, s.calendarUrl, 1, ["d:getetag", "d:resourcetype"]);
      if (!listed) throw ending(fail(404, "not_found", "noCalendar"));
      const self = new URL(s.calendarUrl).pathname.replace(/\/?$/, "/");
      const now = new Map();
      for (const r of listed) {
        if (new URL(r.url).pathname.replace(/\/?$/, "/") === self || /<[\w-]*:?collection(?=[\s/>])/.test(r.props.resourcetype ?? "")) continue;
        now.set(r.url, xmlText(r.props.getetag) || "?");
      }
      const changedHrefs = [...now].filter(([href, etag]) => s.etags[href] !== etag || etag === "?").map(([href]) => href);
      const events = new Map();
      for (let i = 0; i < changedHrefs.length; i += BATCH) {
        for (const r of await multiget(acc, s.calendarUrl, changedHrefs.slice(i, i + BATCH))) events.set(r.href, r);
      }

      for (const href of changedHrefs) {
        const got = events.get(href);
        if (!got) continue; // gone between both requests: seen next time
        const etag = got.etag ?? now.get(href);
        let e = null;
        try {
          e = masterEvent(got.ics);
          // A task, a note… is left alone.
          if (e) await applyEvent(href, e, etag);
          s.etags[href] = etag;
        } catch (err) {
          problem(err, e?.summary);
          // Read again next time: a mark that is no ETag. The address stays known, so that the event being deleted
          // meanwhile still sends its row to the trash.
          s.etags[href] = RETRY_ETAG;
          reread = true;
        }
      }

      // Events deleted in the calendar: their rows go to the trash.
      for (const href of Object.keys(s.etags)) {
        if (now.has(href)) continue;
        const rowId = byHref.get(href);
        if (rowId && rows.has(rowId)) {
          try {
            await whispmind.request(s.userId, "POST", `/databases/${s.databaseId}/rows/delete`, { ids: [rowId] });
            result.received++;
          } catch (err) {
            problem(err, rows.get(rowId)?.title);
            // Tried again next time.
            reread = true;
            continue;
          }
        }
        delete s.etags[href];
        if (!rowId) continue;
        rows.delete(rowId);
        delete s.links[rowId];
        byHref.delete(href);
      }
    }

    // 2. Rows that changed in Whispmind.
    const remove = async (rowId, link) => {
      const res = await dav(acc, "DELETE", link.href);
      if (!res.ok && res.status !== 404) throw fail(502, "caldav_refused", "refused", { status: res.status });
      delete s.links[rowId];
      delete s.etags[link.href];
      wrote = true;
      result.sent++;
    };
    /** Writes a row's event, made or changed. */
    async function pushRow(rowId, row) {
      const local = rowState(row);
      const link = s.links[rowId];
      if (!local) {
        if (link) await remove(rowId, link);
        return;
      }
      if (link && same(local, link.pushed)) return;
      if (link) {
        // Changes only the title and dates of the event, keeping what other apps put in it.
        const current = await dav(acc, "GET", link.href);
        if (current.ok) {
          const ics = updateEvent(current.body.toString("utf8"), local, tz);
          const etag = current.headers.etag ?? link.etag;
          const res = await dav(acc, "PUT", link.href, {
            headers: { "content-type": "text/calendar; charset=utf-8", ...(etag ? { "if-match": etag } : {}) },
            body: ics,
          });
          wrote = true;
          // 412: it changed in the calendar meanwhile; the next run reads it, and the latest change wins.
          if (res.status === 412) return;
          if (!res.ok) throw fail(502, "caldav_refused", "refused", { status: res.status });
          s.links[rowId] = { href: link.href, etag: res.headers.etag ?? null, pushed: local };
          s.etags[link.href] = res.headers.etag ?? "?";
          result.sent++;
          return;
        }
        if (current.status !== 404 && current.status !== 410) throw fail(502, "caldav_refused", "refused", { status: current.status });
        delete s.etags[link.href];
      }
      const uid = randomUUID();
      const href = new URL(`${uid}.ics`, s.calendarUrl.replace(/\/?$/, "/")).href;
      const res = await dav(acc, "PUT", href, {
        headers: { "content-type": "text/calendar; charset=utf-8", "if-none-match": "*" },
        body: newEvent(uid, rowId, local, tz, text("link", { url: `${whispmind.appUrl}/page/${rowId}` }), `${whispmind.appUrl}/page/${rowId}`),
      });
      wrote = true;
      if (!res.ok) throw fail(502, "caldav_refused", "refused", { status: res.status });
      s.links[rowId] = { href, etag: res.headers.etag ?? null, pushed: local };
      s.etags[href] = res.headers.etag ?? "?";
      result.sent++;
    }
    for (const [rowId, row] of rows) {
      try {
        await pushRow(rowId, row);
      } catch (err) {
        problem(err, row.title);
      }
    }
    // Rows gone from the database (in the trash, or moved away).
    for (const [rowId, link] of Object.entries(s.links)) {
      if (rows.has(rowId)) continue;
      try {
        await remove(rowId, link);
      } catch (err) {
        problem(err);
      }
    }

    // After writing, the calendar's tag changed: the next run lists the events again (only their ETags).
    s.ctag = wrote || reread ? null : ctag;
    s.result = result;
    s.lastSync = new Date().toISOString();
  }

  // --- Calendar addresses (.ics), read only ------------------------------------------------------------

  /**
   * Fetches a calendar address: { unchanged: true } when the server says nothing changed (304) or the file is the same
   * as last time, else { text, etag, hash }. Errors never contain the address, which is a secret.
   */
  async function fetchFeed(s, address) {
    const hide = (message) => String(message).split(address).join("…").slice(0, 200);
    // Sent only when the last read went well, so that rows that failed are read again.
    const conditional = s.feedEtag && !s.feedRetry;
    let res;
    try {
      res = await whispmind.net.request(address, {
        method: "GET",
        headers: {
          accept: "text/calendar, text/plain;q=0.5, */*;q=0.1",
          "user-agent": "Whispmind",
          ...(conditional ? { "if-none-match": s.feedEtag } : {}),
        },
        timeoutMs: TIMEOUT_MS,
        maxRedirects: FEED_REDIRECTS,
        // One more than allowed: a file that fills it is too big, and is never read in part.
        maxBytes: FEED_MAX_BYTES + 1,
        allowPrivate: allowPrivateFeeds,
        // A redirection never leads from https to plain http (unless the local network is allowed anyway).
        acceptUrl: (url) => url.protocol === "https:" || allowPrivateFeeds,
      });
    } catch (e) {
      if (e?.message === "local network address refused") throw fail(400, "caldav_private", "private");
      if (e?.message === "address not allowed") throw fail(400, "caldav_bad_url", "badFeedUrl");
      throw fail(502, "caldav_unreachable", "feedUnreachable", { error: hide(e?.code ?? e?.message ?? e) });
    }
    if (res.status === 304 && conditional) return { unchanged: true };
    if (res.status < 200 || res.status >= 300) throw fail(502, "caldav_refused", "feedRefused", { status: res.status });
    if (res.interrupted) throw fail(502, "caldav_unreachable", "feedUnreachable", { error: "interrupted" });
    if (res.body.length > FEED_MAX_BYTES) throw fail(400, "caldav_too_big", "feedTooBig");
    const text = res.body.toString("utf8").replace(/^\uFEFF/, "");
    // A whole calendar: an error page, or a file cut short, would otherwise look like a calendar without events.
    if (!/^\s*BEGIN:VCALENDAR/i.test(text) || !/END:VCALENDAR\s*$/i.test(text)) throw fail(400, "caldav_not_calendar", "feedNotCalendar");
    const hash = createHash("sha256").update(res.body).digest("hex");
    const etag = typeof res.headers.etag === "string" ? res.headers.etag : null;
    if (hash === s.feedHash && !s.feedRetry) return { unchanged: true, etag };
    return { text, etag, hash };
  }

  /**
   * Brings a calendar address's events into the database: new and changed ones into rows, removed ones to the trash.
   * `first`: what the address gave when it was set up (it is not fetched again).
   */
  async function syncFeed(s, first) {
    s.lastTry = Date.now();
    let got = first;
    if (!got) {
      const address = feedsOf(s.userId)[s.id];
      if (!address) throw fail(409, "caldav_feed_gone", "feedAddressGone");
      // Cheap checks first: the database itself (all its rows) is read only when the calendar has changed.
      const role = whispmind.pages.role(s.userId, s.databaseId);
      if (!role) throw fail(409, "caldav_database_gone", "databaseGone", { name: s.ownerName });
      if (role !== "editor" && role !== "full") throw fail(403, "forbidden", "ownerNeedsEditor", { name: s.ownerName });
      got = await fetchFeed(s, address);
    }
    const result = { received: 0, sent: 0, failed: 0, problem: null };
    if (got.unchanged) {
      if (got.etag) s.feedEtag = got.etag;
      s.result = { ...result, unchanged: true };
      s.lastSync = new Date().toISOString();
      return;
    }
    const database = await loadTarget(s);
    const tz = s.timeZone;
    const rows = new Map(database.rows.map((r) => [r.id, r]));
    const byKey = new Map(Object.entries(s.links).map(([rowId, l]) => [l.href, rowId]));
    const events = new Map();
    // A cancelled event counts as removed.
    for (const e of masterEvents(got.text)) if (!/^CANCELLED$/i.test(e.status ?? "") && !events.has(feedKey(e))) events.set(feedKey(e), e);
    const problem = (err, title) => {
      result.failed++;
      result.problem ??= {
        title: String(title ?? "").slice(0, 200),
        ...(err?.textKey ? { key: err.textKey, vars: err.vars ?? {} } : { message: String(err?.message ?? err).slice(0, 500) }),
      };
    };

    let made = 0;
    for (const [key, e] of events) {
      // Stopped while its first rows are being made: no more rows.
      if (stopped || !syncs[s.id]) return;
      try {
        const remote = eventState(e, tz);
        if (!remote) continue; // no date that can be read
        const rowId = byKey.get(key);
        const values = { [s.propertyId]: { start: remote.start, end: remote.end } };
        if (rowId) {
          // A row someone deleted here is not brought back while its event stays in the calendar.
          if (!rows.has(rowId)) continue;
          const link = s.links[rowId];
          // Rows follow their event when it changes; a change made to the row alone stays until then.
          if (same(remote, link.pushed)) continue;
          await whispmind.request(s.userId, "PATCH", `/databases/${s.databaseId}/rows/${rowId}`, { title: remote.title, values });
          link.pushed = remote;
        } else {
          const res = await whispmind.request(s.userId, "POST", `/databases/${s.databaseId}/rows`, { title: remote.title, values, templateId: null });
          s.links[res.row.id] = { href: key, pushed: remote };
          byKey.set(key, res.row.id);
          // A long first import is saved now and then, so that a restart in its middle doesn't lose the links of its rows.
          if (++made % FEED_SAVE_EVERY === 0 && syncs[s.id]) save();
        }
        result.received++;
      } catch (err) {
        problem(err, e.summary);
      }
    }

    // Events gone from the calendar: their rows go to the trash (from where they can be restored).
    for (const [rowId, link] of Object.entries(s.links)) {
      if (events.has(link.href)) continue;
      if (rows.has(rowId)) {
        try {
          await whispmind.request(s.userId, "POST", `/databases/${s.databaseId}/rows/delete`, { ids: [rowId] });
          result.received++;
        } catch (err) {
          problem(err, rows.get(rowId)?.title);
          continue; // tried again next time
        }
      }
      delete s.links[rowId];
    }

    // What failed is read again next time, even if the calendar file doesn't change.
    s.feedRetry = result.failed > 0;
    s.feedEtag = got.etag;
    s.feedHash = got.hash;
    s.result = result;
    s.lastSync = new Date().toISOString();
  }

  /** calendar-multiget: the events at these addresses, with their ETags. */
  async function multiget(acc, calendarUrl, hrefs) {
    const body =
      `<?xml version="1.0" encoding="utf-8"?><c:calendar-multiget ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop>` +
      hrefs.map((h) => `<d:href>${xmlEscape(new URL(h).pathname)}</d:href>`).join("") +
      `</c:calendar-multiget>`;
    const res = await dav(acc, "REPORT", calendarUrl, { depth: 1, body });
    if (res.status !== 207) throw fail(502, "caldav_refused", "refused", { status: res.status });
    return parseMultistatus(res.body.toString("utf8"), res.url)
      .filter((r) => r.props["calendar-data"])
      .map((r) => ({ href: r.url, etag: xmlText(r.props.getetag) || null, ics: xmlText(r.props["calendar-data"]) }));
  }

  whispmind.every(EVERY_MS, async () => {
    for (const s of Object.values(syncs)) {
      if (stopped) return;
      // A calendar address is read every 15 minutes (a failed read included), or when its owner presses "Sync now".
      if (s.kind === "feed") {
        if (Date.now() - (s.lastTry ?? 0) < FEED_EVERY_MS) continue;
      } else if (s.retryAt && s.retryAt > Date.now()) {
        // The server refused the owner's login: it isn't asked again every minute, but after a pause that grows each
        // time, or as soon as they connect again or press "Sync now".
        continue;
      }
      await run(s);
    }
  });

  return () => {
    stopped = true;
  };
}

// --- WebDAV XML ---------------------------------------------------------------------------------

const NS = `xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/"`;

const propfindBody = (props) => `<?xml version="1.0" encoding="utf-8"?><d:propfind ${NS}><d:prop>${props.map((p) => `<${p}/>`).join("")}</d:prop></d:propfind>`;

const xmlEscape = (s) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);

/** The text of an element's content: CDATA kept as it is, entities decoded, tags dropped. */
export function xmlText(raw) {
  if (raw == null) return "";
  const xml = String(raw);
  let out = "";
  // Behind the last end there is no CDATA: looked for there, each beginning would be followed to the end of the text.
  const last = xml.lastIndexOf("]]>");
  const [before, behind] = last < 0 ? ["", xml] : [xml.slice(0, last + 3), xml.slice(last + 3)];
  for (const part of [...before.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/), behind]) {
    if (part.startsWith("<![CDATA[") && part.endsWith("]]>")) out += part.slice(9, -3);
    else out += part.split(/<[^<>]*>/).join("").replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, entity);
  }
  return out.trim();
}

const NAMED = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
/** What an entity stands for, each read once; one that stands for no character stays as written. */
function entity(all, hex, decimal, name) {
  if (name) return NAMED[name.toLowerCase()];
  const code = hex ? parseInt(hex, 16) : Number(decimal);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
}

/**
 * The elements of this name in an XML text (without one: all), as [name, content], whatever their namespace prefix; not those within
 * one that is given. Each search goes on behind the one before and ends at an element without an end: an answer that is made
 * to take long doesn't.
 */
function* elements(xml, name = "[\\w-]+") {
  const starts = new RegExp(`<(?:[\\w-]+:)?(${name})(?=[\\s/>])[^<>]*>`, "g");
  for (let m = starts.exec(xml); m; m = starts.exec(xml)) {
    if (m[0].endsWith("/>")) {
      yield [m[1], ""];
      continue;
    }
    const ends = new RegExp(`</(?:[\\w-]+:)?${m[1]}\\s*>`, "g");
    const from = (ends.lastIndex = starts.lastIndex);
    const end = ends.exec(xml);
    if (!end) return;
    yield [m[1], xml.slice(from, end.index)];
    starts.lastIndex = ends.lastIndex;
  }
}
/** What the first element of this name holds; undefined without one. */
const element = (xml, name) => elements(xml, name).next().value?.[1];

/**
 * A WebDAV multistatus answer: each response's address (absolute, from `base`) and the raw XML of each property found
 * (status 200), by local name. Namespace prefixes are whatever the server chose, so they are ignored.
 */
export function parseMultistatus(xml, base) {
  const out = [];
  for (const [, block] of elements(xml, "response")) {
    const href = element(block, "href");
    if (!href) continue;
    const props = {};
    for (const [, stat] of elements(block, "propstat")) {
      if (!/\s2\d\d\s/.test(` ${element(stat, "status") ?? ""} `)) continue;
      for (const [name, value] of elements(element(stat, "prop") ?? "")) if (props[name] === undefined) props[name] = value;
    }
    let url;
    try {
      url = new URL(xmlText(href), base).href;
    } catch {
      continue;
    }
    out.push({ href: xmlText(href), url, props });
  }
  return out;
}

/** The address in a property such as <current-user-principal><href>…</href></…>, made absolute. */
function hrefIn(raw, base) {
  const href = raw && element(raw, "href");
  if (!href) return null;
  try {
    return new URL(xmlText(href), base).href;
  } catch {
    return null;
  }
}

/** A typed server address: http(s) only, https:// added when there is none, no trailing slash ambiguity. */
export function cleanUrl(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^[a-z][\w+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

/**
 * A typed calendar address: https only (webcal:// is https), unless the local network is allowed, which also allows
 * http. No user name or password in it, and not longer than FEED_URL_MAX. Null when it can't be used.
 */
export function cleanFeedUrl(raw, allowHttp = false) {
  let s = String(raw ?? "").trim();
  if (!s || s.length > FEED_URL_MAX) return null;
  s = s.replace(/^webcals?:\/\//i, "https://");
  if (!/^[a-z][\w+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && !(allowHttp && u.protocol === "http:")) return null;
    if (u.username || u.password || !u.hostname) return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

/** The host of an address ("" when it isn't one). */
function hostOf(address) {
  try {
    return new URL(address).host;
  } catch {
    return "";
  }
}

/** An address as it is shown: its host only, because the rest of it is the secret. */
function maskedFeedUrl(address) {
  try {
    const u = new URL(address);
    return `${u.protocol}//${u.host}/…`;
  } catch {
    return "…";
  }
}

// --- iCalendar (RFC 5545) -------------------------------------------------------------------------

/** Content lines of an iCalendar text, unfolded: [{ name, params, value, raw }]. */
export function parseLines(ics) {
  return String(ics)
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((raw) => {
      // NAME;PARAM=value;PARAM="quoted:value":VALUE
      let i = 0;
      let inQuotes = false;
      for (; i < raw.length; i++) {
        const c = raw[i];
        if (c === '"') inQuotes = !inQuotes;
        else if (c === ":" && !inQuotes) break;
      }
      const head = raw.slice(0, i);
      const value = raw.slice(i + 1);
      const parts = head.match(/(?:[^;"]|"[^"]*")+/g) ?? [head];
      const params = {};
      for (const p of parts.slice(1)) {
        const eq = p.indexOf("=");
        if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
      }
      return { name: (parts[0] ?? "").toUpperCase(), params, value, raw };
    });
}

const unescapeText = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
const escapeText = (s) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");

/** The main events of an iCalendar object (not the changed occurrences of repeating ones), one per UID. */
export function masterEvents(ics) {
  const lines = parseLines(ics);
  let depth = 0;
  let current = null;
  const found = [];
  for (const l of lines) {
    if (l.name === "BEGIN") {
      depth++;
      if (l.value.toUpperCase() === "VEVENT" && !current) current = { depth, props: {} };
    } else if (l.name === "END") {
      if (current && current.depth === depth && l.value.toUpperCase() === "VEVENT") {
        found.push(current.props);
        current = null;
      }
      depth--;
    } else if (current && depth === current.depth && !(l.name in current.props)) {
      current.props[l.name] = l;
    }
  }
  return found.filter((e) => !e["RECURRENCE-ID"]).map(eventOf);
}

/** The main event of an iCalendar object (not a changed occurrence of a repeating one), or null. */
export function masterEvent(ics) {
  return masterEvents(ics)[0] ?? null;
}

/** An event's properties as the plugin reads them. */
function eventOf(p) {
  const modified = p["LAST-MODIFIED"] ?? p.DTSTAMP;
  return {
    uid: p.UID?.value ?? null,
    summary: p.SUMMARY ? unescapeText(p.SUMMARY.value) : "",
    start: p.DTSTART ?? null,
    end: p.DTEND ?? null,
    duration: p.DURATION?.value ?? null,
    status: p.STATUS?.value ?? null,
    // Kept from Nootion for compatibility: the property that links an event to its row, already written into
    // people's calendars. Never rename it.
    nootionRow: p["X-NOOTION-ROW"]?.value ?? null,
    modified: modified ? parseInstant(modified.value) : null,
  };
}

/** What identifies an event of a calendar address between two reads: its UID (events without one: their title and start). */
export function feedKey(e) {
  return e.uid ? `uid:${e.uid}` : `none:${createHash("sha1").update(`${e.summary}\n${e.start?.value ?? ""}`).digest("hex")}`;
}

/** 20261105T093000Z as a Date (null when it isn't a UTC date and time). */
function parseInstant(v) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(v ?? "");
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

/**
 * A DTSTART or DTEND as Whispmind stores it: "2026-11-05" for a date, "2026-11-05T09:30" (wall-clock time in `timeZone`)
 * for a date and time, whether it is in UTC, in another time zone (TZID) or floating.
 */
export function icalDate(line, timeZone) {
  if (!line) return null;
  const v = line.value.trim();
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (d) return `${d[1]}-${d[2]}-${d[3]}`;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!m) return null;
  const wall = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  if (m[7]) return wallClock(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), timeZone);
  const tz = tzidOf(line.params.TZID);
  if (tz && tz !== timeZone) return wallClock(zonedToUtc(wall, tz), timeZone);
  return wall;
}

/** An event's title and dates as Whispmind stores them (the end of an all-day event is the last day). */
export function eventState(e, timeZone) {
  const start = icalDate(e.start, timeZone);
  if (!start) return null;
  // A title longer than a row's is cut.
  const title = String(e.summary ?? "").slice(0, TITLE_MAX);
  let end = icalDate(e.end, timeZone);
  if (!end && e.duration) end = addDuration(start, e.duration);
  if (!start.includes("T")) {
    const last = end && !end.includes("T") ? addDays(end, -1) : null;
    return state(title, start, last && last > start ? last : null);
  }
  if (end && !end.includes("T")) end = null;
  return state(title, start, end && end > start ? end : null);
}

/** A stored date + an iCalendar DURATION (P1D, PT1H30M, P1W…). */
export function addDuration(start, duration) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(duration.trim());
  if (!m || m[1] === "-") return null;
  const days = Number(m[2] ?? 0) * 7 + Number(m[3] ?? 0);
  const minutes = Number(m[4] ?? 0) * 60 + Number(m[5] ?? 0);
  if (!start.includes("T")) return addDays(start, days);
  return addMinutes(start, days * 24 * 60 + minutes);
}

/** DTSTART and DTEND lines from a row's dates: dates for all-day events, UTC times otherwise. */
export function icalDates({ start, end }, timeZone) {
  const compact = (date) => date.replace(/-/g, "");
  if (!start.includes("T")) {
    const last = end && !end.includes("T") && end > start ? end : start;
    return [`DTSTART;VALUE=DATE:${compact(start)}`, `DTEND;VALUE=DATE:${compact(addDays(last, 1))}`];
  }
  let stop = end ?? addMinutes(start, 60);
  if (!stop.includes("T")) stop = `${stop}${start.slice(10)}`;
  if (stop <= start) stop = addMinutes(start, 60);
  return [`DTSTART:${utcStamp(zonedToUtc(start, timeZone))}`, `DTEND:${utcStamp(zonedToUtc(stop, timeZone))}`];
}

const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

/** A new iCalendar event for a row. */
export function newEvent(uid, rowId, local, timeZone, description, url) {
  const now = utcStamp(Date.now());
  return foldAll([
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Whispmind//CalDAV plugin//EN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${now}`,
    `CREATED:${now}`,
    `LAST-MODIFIED:${now}`,
    `SUMMARY:${escapeText(local.title)}`,
    ...icalDates(local, timeZone),
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${url}`,
    // Kept from Nootion for compatibility (see masterEvent): never rename.
    `X-NOOTION-ROW:${rowId}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]);
}

/**
 * An existing iCalendar object with the main event's title and dates replaced: everything else (alarms, attendees,
 * location, other occurrences…) stays as it was.
 */
export function updateEvent(ics, local, timeZone) {
  const lines = String(ics)
    .replace(/\r?\n[ \t]/g, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  const replaced = ["SUMMARY", "DTSTART", "DTEND", "DURATION", "DTSTAMP", "LAST-MODIFIED", "SEQUENCE"];
  const now = utcStamp(Date.now());
  const out = [];
  const stack = [];
  /** The VEVENT being read: its lines, each marked as the event's own property or part of a nested block. */
  let block = null;
  for (const line of lines) {
    const upper = line.toUpperCase();
    const name = upper.split(/[;:]/, 1)[0];
    if (name === "BEGIN") {
      stack.push(upper.slice(6).trim());
      if (!block && stack.at(-1) === "VEVENT") {
        block = { depth: stack.length, lines: [{ line, own: false }] };
        continue;
      }
    }
    if (block) {
      block.lines.push({ line, own: stack.length === block.depth && name !== "END" });
      if (name === "END" && stack.length === block.depth) {
        const own = block.lines.filter((l) => l.own).map((l) => l.line);
        const override = own.some((l) => /^RECURRENCE-ID[;:]/i.test(l));
        if (override) out.push(...block.lines.map((l) => l.line));
        else {
          const seq = own.find((l) => /^SEQUENCE[;:]/i.test(l));
          const sequence = seq ? Number(seq.slice(seq.indexOf(":") + 1)) || 0 : 0;
          const kept = block.lines.slice(0, -1).filter((l) => !(l.own && replaced.includes(l.line.toUpperCase().split(/[;:]/, 1)[0])));
          out.push(
            ...kept.map((l) => l.line),
            `SUMMARY:${escapeText(local.title)}`,
            ...icalDates(local, timeZone),
            `DTSTAMP:${now}`,
            `LAST-MODIFIED:${now}`,
            `SEQUENCE:${sequence + 1}`,
            line,
          );
        }
        block = null;
      }
    } else out.push(line);
    if (name === "END") stack.pop();
  }
  return foldAll(out);
}

/** Lines folded at 75 octets (RFC 5545 §3.1), CRLF-terminated. */
function foldAll(lines) {
  const out = [];
  for (const line of lines) {
    let rest = line;
    let first = true;
    while (Buffer.byteLength(rest) > (first ? 75 : 74)) {
      let cut = 0;
      let bytes = 0;
      for (const ch of rest) {
        const n = Buffer.byteLength(ch);
        if (bytes + n > (first ? 75 : 74)) break;
        bytes += n;
        cut += ch.length;
      }
      out.push((first ? "" : " ") + rest.slice(0, cut));
      rest = rest.slice(cut);
      first = false;
    }
    out.push((first ? "" : " ") + rest);
  }
  return `${out.join("\r\n")}\r\n`;
}

// --- Dates ---------------------------------------------------------------------------------------

/** A row or event as compared between both sides: an end equal to the default one (1 hour, or the same day) is none. */
export function state(title, start, end) {
  let e = end && end !== start ? end : null;
  if (e && start.includes("T") && e === addMinutes(start, 60)) e = null;
  return { title: title.trim(), start, end: e };
}

const same = (a, b) => !!a && !!b && a.title === b.title && a.start === b.start && a.end === b.end;

/** "2026-11-02" + n days. */
export function addDays(date, n) {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-11-02T09:30" + n minutes, as wall-clock time. */
export function addMinutes(dateTime, n) {
  const d = new Date(`${dateTime.slice(0, 16)}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + n);
  return d.toISOString().slice(0, 16);
}

/** Whether a date-time names an instant: it ends with "Z" or an offset. */
const INSTANT = /(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * A row's date as the sync compares and writes it: a day ("2026-11-02") or a wall-clock time to the minute
 * ("2026-11-02T09:30"). A time written with seconds is cut; one written as an instant (with "Z" or an offset, as the
 * API accepts) is told in the sync's time zone.
 */
export function localTime(value, timeZone) {
  const v = String(value);
  if (v.length <= 10) return v;
  if (INSTANT.test(v)) return wallClock(v, timeZone);
  return v.slice(0, 16);
}

/** An instant as wall-clock time in a time zone: "2026-11-02T09:30". */
export function wallClock(instant, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Wall-clock time in a time zone ("2026-11-02T09:30") as an instant (ms). */
export function zonedToUtc(wall, timeZone) {
  const asUtc = Date.parse(`${wall}:00Z`);
  let guess = asUtc;
  // Two rounds settle the offset, daylight saving changes included.
  for (let i = 0; i < 2; i++) guess = asUtc - (Date.parse(`${wallClock(guess, timeZone)}:00Z`) - guess);
  return guess;
}

export function validTimeZone(tz) {
  if (!tz || typeof tz !== "string" || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Windows names some servers (Exchange, Outlook) use for time zones. */
const WINDOWS_ZONES = {
  "Romance Standard Time": "Europe/Paris",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Central European Standard Time": "Europe/Warsaw",
  "GMT Standard Time": "Europe/London",
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "Pacific Standard Time": "America/Los_Angeles",
  UTC: "UTC",
};

/**
 * An IANA time zone from a TZID ("Europe/Paris", "/mozilla.org/20050126_1/Europe/Paris", a Windows name) or from a
 * whole VTIMEZONE (a calendar's time zone); null when it can't be told.
 */
export function tzidOf(raw) {
  if (!raw) return null;
  // A name is short, and in a description of a time zone it stands at the top. Any program may have written the rest.
  let s = String(raw).slice(0, 2_000).trim();
  const inside = /TZID[^:\r\n]*:([^\r\n]+)/.exec(s);
  if (inside) s = inside[1].trim();
  s = s.replace(/^"|"$/g, "");
  if (WINDOWS_ZONES[s]) return WINDOWS_ZONES[s];
  if (validTimeZone(s)) return s;
  // Prefixed ids: keep the last Area/City part.
  const m = /([A-Za-z_]+\/[A-Za-z_+-]+(?:\/[A-Za-z_+-]+)?)$/.exec(s);
  if (m && validTimeZone(m[1])) return m[1];
  return null;
}
