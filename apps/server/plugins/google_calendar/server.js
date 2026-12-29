// "google_calendar" plugin, server side: each person connects their Google account (OAuth), then syncs a database's
// date column with one of their calendars: both ways, or only from Google, or only to Google. Every minute: changes
// made in Google are read (incremental sync), then rows that changed in Whispmind are sent to Google. Only the fields
// that changed are written on either side; when both sides changed the same field, the latest change wins. One row or
// event that can't be synced is reported and doesn't stop the others.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes, randomUUID } from "node:crypto";

const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.calendarlist.readonly", "https://www.googleapis.com/auth/calendar.events"];
const TIMEOUT_MS = 20000;
const EVERY_MS = 60 * 1000;
/** How much of an answer is read: a page of 250 events is far below. */
const MAX_BYTES = 20 * 1024 * 1024;
/** Tries of one request when Google is busy, limits the rate or can't be reached. */
const TRIES = 4;
/** The longest wait between two tries of a request; when Google asks for more, the sync stops and starts again later. */
const MAX_WAIT_MS = 30 * 1000;
/** The longest pause of a sync that keeps failing. */
const MAX_PAUSE_MS = 60 * 60 * 1000;
/** Events whose import failed, kept to be read again. */
const MAX_RETRY = 500;
/** The most events read again one by one in one sync. */
const RETRY_READS = 20;
/** The longest wait before an event or a row that keeps failing is tried again. */
const MAX_ITEM_PAUSE_MS = 6 * 60 * 60 * 1000;
const DIRECTIONS = ["both", "import", "export"];
/** The longest title of a row: a longer event title is cut. */
const TITLE_MAX = 500;
/** How much of a description is sent to Google and compared, below the length Google keeps. */
const DESCRIPTION_MAX = 8000;
const LOCATION_MAX = 1000;
/** The longest text a text column holds: a description brought from Google is only cut there. */
const TEXT_MAX = 20000;
/** The state kept for a row gone from the database whose event couldn't be deleted. */
const GONE = "gone";
/** How long an event or a row that failed `n` times in a row waits before it is tried again: 2, 4, 8… minutes. */
const itemPause = (n) => Math.min(MAX_ITEM_PAUSE_MS, EVERY_MS * 2 ** Math.min(n, 12));
/** Why Google answers 403 when it only wants fewer requests. */
const RATE_REASONS = new Set(["rateLimitExceeded", "userRateLimitExceeded", "quotaExceeded"]);

export const TEXTS = {
  en: {
    notConfigured: "The administrator hasn't set up Google Calendar yet (Administration › Plugins).",
    notConnected: "Connect your Google account first.",
    expired: "The connection to Google took too long or was refused: start again.",
    google: "Google answered: {error}",
    unreachable: "Google can't be reached: {error}",
    rateLimited: "Google is limiting requests for now: the sync will start again on its own later.",
    noSync: "This sync no longer exists.",
    notOwner: "Only {name}, who set up this sync, can change it.",
    notDate: "Choose a date column.",
    notText: "Choose text columns for the location and the description, not the same one twice.",
    badDirection: "Choose which way to sync.",
    needEditor: "You need to be able to edit the database.",
    ownerNeedsEditor: "{name}, who set up this sync, can no longer edit the database.",
    databaseGone: "The database of this sync no longer exists, or {name} can no longer open it.",
    columnGone: "The date column of this sync no longer exists.",
    calendarGone: "This Google calendar no longer exists, or {name} can no longer open it.",
    readOnlyCalendar: "This calendar can only be read: choose “Google → Whispmind”, or another calendar.",
    alreadySynced: "{name} already syncs this column with this calendar.",
    revoked: "{name}'s Google account is no longer connected: they have to connect it again.",
    failed: "The sync failed: {error}",
    link: "Open in Whispmind: {url}",
    adminClient: "The administrator has set up Google Calendar: everyone uses their OAuth client.",
    badClient: "Paste the client ID and the client secret of a Google OAuth client.",
  },
  fr: {
    notConfigured: "L'administrateur n'a pas encore configuré Google Agenda (Administration › Plugins).",
    notConnected: "Connectez d'abord votre compte Google.",
    expired: "La connexion à Google a pris trop de temps ou a été refusée : recommencez.",
    google: "Google a répondu : {error}",
    unreachable: "Impossible de joindre Google : {error}",
    rateLimited: "Google limite les demandes pour l'instant : la synchronisation reprendra d'elle-même plus tard.",
    noSync: "Cette synchronisation n'existe plus.",
    notOwner: "{name} a mis en place cette synchronisation : personne d'autre ne peut la modifier.",
    notDate: "Choisissez une colonne de type date.",
    notText: "Choisissez des colonnes de type texte pour le lieu et la description, pas deux fois la même.",
    badDirection: "Choisissez le sens de la synchronisation.",
    needEditor: "Il faut pouvoir modifier la base de données.",
    ownerNeedsEditor: "{name}, qui a mis en place cette synchronisation, ne peut plus modifier la base de données.",
    databaseGone: "La base de données de cette synchronisation n'existe plus, ou {name} ne peut plus l'ouvrir.",
    columnGone: "La colonne date de cette synchronisation n'existe plus.",
    calendarGone: "Cet agenda Google n'existe plus, ou {name} ne peut plus l'ouvrir.",
    readOnlyCalendar: "Cet agenda est en lecture seule : choisissez « Google → Whispmind », ou un autre agenda.",
    alreadySynced: "{name} synchronise déjà cette colonne avec cet agenda.",
    revoked: "Le compte Google de {name} n'est plus connecté : il faut le reconnecter.",
    failed: "La synchronisation a échoué : {error}",
    link: "Ouvrir dans Whispmind : {url}",
    adminClient: "L'administrateur a configuré Google Agenda : tout le monde utilise son client OAuth.",
    badClient: "Collez l'ID client et le code secret d'un client OAuth Google.",
  },
  de: {
    notConfigured: "Der Administrator hat Google Kalender noch nicht eingerichtet (Administration › Plugins).",
    notConnected: "Verbinde zuerst dein Google-Konto.",
    expired: "Die Verbindung zu Google hat zu lange gedauert oder wurde abgelehnt: Beginne noch einmal.",
    google: "Google hat geantwortet: {error}",
    unreachable: "Google ist nicht erreichbar: {error}",
    rateLimited: "Google begrenzt gerade die Anfragen: Die Synchronisierung läuft später von selbst weiter.",
    noSync: "Diese Synchronisierung gibt es nicht mehr.",
    notOwner: "Nur {name} hat diese Synchronisierung eingerichtet und kann sie ändern.",
    notDate: "Wähle eine Datumsspalte.",
    notText: "Wähle Textspalten für Ort und Beschreibung, nicht zweimal dieselbe.",
    badDirection: "Wähle die Richtung der Synchronisierung.",
    needEditor: "Du musst die Datenbank bearbeiten dürfen.",
    ownerNeedsEditor: "{name} hat diese Synchronisierung eingerichtet und darf die Datenbank nicht mehr bearbeiten.",
    databaseGone: "Die Datenbank dieser Synchronisierung gibt es nicht mehr, oder {name} kann sie nicht mehr öffnen.",
    columnGone: "Die Datumsspalte dieser Synchronisierung gibt es nicht mehr.",
    calendarGone: "Diesen Google-Kalender gibt es nicht mehr, oder {name} kann ihn nicht mehr öffnen.",
    readOnlyCalendar: "Dieser Kalender kann nur gelesen werden: Wähle „Google → Whispmind“ oder einen anderen Kalender.",
    alreadySynced: "{name} synchronisiert diese Spalte bereits mit diesem Kalender.",
    revoked: "Das Google-Konto von {name} ist nicht mehr verbunden: Es muss neu verbunden werden.",
    failed: "Die Synchronisierung ist fehlgeschlagen: {error}",
    link: "In Whispmind öffnen: {url}",
    adminClient: "Der Administrator hat Google Kalender eingerichtet: Alle nutzen dessen OAuth-Client.",
    badClient: "Füge die Client-ID und den Clientschlüssel eines Google-OAuth-Clients ein.",
  },
  es: {
    notConfigured: "El administrador aún no ha configurado Google Calendar (Administración › Plugins).",
    notConnected: "Conecta primero tu cuenta de Google.",
    expired: "La conexión con Google tardó demasiado o fue rechazada: empieza de nuevo.",
    google: "Google respondió: {error}",
    unreachable: "No se puede contactar con Google: {error}",
    rateLimited: "Google está limitando las solicitudes por ahora: la sincronización se reanudará sola más tarde.",
    noSync: "Esta sincronización ya no existe.",
    notOwner: "Solo {name}, que configuró esta sincronización, puede cambiarla.",
    notDate: "Elige una columna de fecha.",
    notText: "Elige columnas de texto para el lugar y la descripción, no la misma dos veces.",
    badDirection: "Elige el sentido de la sincronización.",
    needEditor: "Necesitas poder editar la base de datos.",
    ownerNeedsEditor: "{name}, que configuró esta sincronización, ya no puede editar la base de datos.",
    databaseGone: "La base de datos de esta sincronización ya no existe, o {name} ya no puede abrirla.",
    columnGone: "La columna de fecha de esta sincronización ya no existe.",
    calendarGone: "Este calendario de Google ya no existe, o {name} ya no puede abrirlo.",
    readOnlyCalendar: "Este calendario es de solo lectura: elige «Google → Whispmind» u otro calendario.",
    alreadySynced: "{name} ya sincroniza esta columna con este calendario.",
    revoked: "La cuenta de Google de {name} ya no está conectada: hay que volver a conectarla.",
    failed: "La sincronización falló: {error}",
    link: "Abrir en Whispmind: {url}",
    adminClient: "El administrador ha configurado Google Calendar: todos usan su cliente OAuth.",
    badClient: "Pega el ID de cliente y el secreto de cliente de un cliente OAuth de Google.",
  },
  it: {
    notConfigured: "L'amministratore non ha ancora configurato Google Calendar (Amministrazione › Plugin).",
    notConnected: "Collega prima il tuo account Google.",
    expired: "La connessione a Google ha richiesto troppo tempo o è stata rifiutata: ricomincia.",
    google: "Google ha risposto: {error}",
    unreachable: "Impossibile raggiungere Google: {error}",
    rateLimited: "Google sta limitando le richieste per ora: la sincronizzazione riprenderà da sola più tardi.",
    noSync: "Questa sincronizzazione non esiste più.",
    notOwner: "Solo {name}, che ha impostato questa sincronizzazione, può modificarla.",
    notDate: "Scegli una colonna di tipo data.",
    notText: "Scegli colonne di testo per il luogo e la descrizione, non due volte la stessa.",
    badDirection: "Scegli il verso della sincronizzazione.",
    needEditor: "Devi poter modificare il database.",
    ownerNeedsEditor: "{name}, che ha impostato questa sincronizzazione, non può più modificare il database.",
    databaseGone: "Il database di questa sincronizzazione non esiste più, o {name} non può più aprirlo.",
    columnGone: "La colonna data di questa sincronizzazione non esiste più.",
    calendarGone: "Questo calendario Google non esiste più, o {name} non può più aprirlo.",
    readOnlyCalendar: "Questo calendario è di sola lettura: scegli «Google → Whispmind» o un altro calendario.",
    alreadySynced: "{name} sincronizza già questa colonna con questo calendario.",
    revoked: "L'account Google di {name} non è più collegato: va collegato di nuovo.",
    failed: "La sincronizzazione non è riuscita: {error}",
    link: "Apri in Whispmind: {url}",
    adminClient: "L'amministratore ha configurato Google Calendar: tutti usano il suo client OAuth.",
    badClient: "Incolla l'ID client e il client secret di un client OAuth di Google.",
  },
  tr: {
    notConfigured: "Yönetici Google Takvim'i henüz ayarlamadı (Yönetim › Eklentiler).",
    notConnected: "Önce Google hesabınızı bağlayın.",
    expired: "Google bağlantısı çok uzun sürdü veya reddedildi: Yeniden başlayın.",
    google: "Google'ın yanıtı: {error}",
    unreachable: "Google'a ulaşılamıyor: {error}",
    rateLimited: "Google şu anda istekleri sınırlıyor: Senkronizasyon daha sonra kendiliğinden yeniden başlar.",
    noSync: "Bu senkronizasyon artık yok.",
    notOwner: "Bunu yalnızca senkronizasyonu kuran kişi değiştirebilir: {name}.",
    notDate: "Bir tarih sütunu seçin.",
    notText: "Konum ve açıklama için metin sütunları seçin, ikisi için aynı sütunu değil.",
    badDirection: "Hangi yönde senkronize edileceğini seçin.",
    needEditor: "Veritabanını düzenleyebilmeniz gerekiyor.",
    ownerNeedsEditor: "Bu senkronizasyonu kuran {name} veritabanını artık düzenleyemiyor.",
    databaseGone: "Bu senkronizasyonun veritabanı artık yok veya {name} onu artık açamıyor.",
    columnGone: "Bu senkronizasyonun tarih sütunu artık yok.",
    calendarGone: "Bu Google takvimi artık yok veya {name} onu artık açamıyor.",
    readOnlyCalendar: "Bu takvim yalnızca okunabiliyor: “Google → Whispmind” yönünü veya başka bir takvimi seçin.",
    alreadySynced: "{name} bu sütunu zaten bu takvimle senkronize ediyor.",
    revoked: "{name} adlı kişinin Google hesabı artık bağlı değil: Hesabını yeniden bağlaması gerekiyor.",
    failed: "Senkronizasyon başarısız oldu: {error}",
    link: "Whispmind'da aç: {url}",
    adminClient: "Yönetici Google Takvim'i ayarladı: Herkes onun OAuth istemcisini kullanır.",
    badClient: "Bir Google OAuth istemcisinin istemci kimliğini ve gizli anahtarını yapıştırın.",
  },
  ar: {
    notConfigured: "لم يُعدّ المسؤول تقويم Google بعد (الإدارة › المكوّنات الإضافية).",
    notConnected: "اربط حساب Google أولًا.",
    expired: "استغرق الاتصال مع Google وقتًا طويلًا أو رُفض: ابدأ من جديد.",
    google: "ردّ Google: {error}",
    unreachable: "يتعذّر الوصول إلى Google: {error}",
    rateLimited: "يحدّ Google من الطلبات حاليًا: ستُستأنف المزامنة تلقائيًا لاحقًا.",
    noSync: "لم تعد هذه المزامنة موجودة.",
    notOwner: "لا يمكن أن يغيّر هذه المزامنة إلا من أعدّها: {name}.",
    notDate: "اختر عمود تاريخ.",
    notText: "اختر عمودين نصيين للمكان والوصف، لا العمود نفسه مرتين.",
    badDirection: "اختر اتجاه المزامنة.",
    needEditor: "يجب أن يكون بإمكانك تعديل قاعدة البيانات.",
    ownerNeedsEditor: "لم يعد بإمكان {name}، الذي أعدّ هذه المزامنة، تعديل قاعدة البيانات.",
    databaseGone: "لم تعد قاعدة بيانات هذه المزامنة موجودة، أو لم يعد بإمكان {name} فتحها.",
    columnGone: "لم يعد عمود التاريخ لهذه المزامنة موجودًا.",
    calendarGone: "لم يعد تقويم Google هذا موجودًا، أو لم يعد بإمكان {name} فتحه.",
    readOnlyCalendar: "هذا التقويم للقراءة فقط: اختر «من Google إلى Whispmind»، أو تقويمًا آخر.",
    alreadySynced: "{name} يزامن هذا العمود مع هذا التقويم بالفعل.",
    revoked: "لم يعد حساب Google الخاص بـ {name} مربوطًا: يجب ربطه من جديد.",
    failed: "فشلت المزامنة: {error}",
    link: "فتح في Whispmind: {url}",
    adminClient: "أعدّ المسؤول تقويم Google: يستخدم الجميع عميل OAuth الخاص به.",
    badClient: "ألصق معرّف العميل والمفتاح السري لعميل Google OAuth.",
  },
};

export function activate(whispmind) {
  // Overridable for tests: only then may the requests reach the server's own network.
  const AUTH_URL = process.env.GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth";
  const OAUTH_URL = process.env.GOOGLE_OAUTH_URL ?? "https://oauth2.googleapis.com";
  const API_URL = process.env.GOOGLE_API_URL ?? "https://www.googleapis.com";
  const localOrigins = new Set([process.env.GOOGLE_OAUTH_URL, process.env.GOOGLE_API_URL].filter(Boolean).map((u) => new URL(u).origin));
  /** The first wait before a request is tried again; each next one is twice as long. */
  const backoffMs = Number(process.env.GOOGLE_BACKOFF_MS ?? 1000);

  // The administrator's OAuth client; without one, each person can use their own.
  const adminClient = { clientId: String(whispmind.settings.clientId ?? "").trim(), clientSecret: String(whispmind.settings.clientSecret ?? "").trim() };
  const adminConfigured = !!adminClient.clientId && !!adminClient.clientSecret;
  /** The OAuth client a user connects with: the administrator's, or their own; null when there is none. */
  const clientFor = (userId) => {
    if (adminConfigured) return adminClient;
    const own = whispmind.userSecrets.get(userId)?.ownClient;
    return own?.clientId && own?.clientSecret ? own : null;
  };
  /** The user's Google account, when connected with the client they use now. */
  const accountOf = (userId) => {
    const acc = whispmind.userSecrets.get(userId);
    const client = clientFor(userId);
    return client && acc?.refreshToken && acc.clientId === client.clientId ? acc : null;
  };
  const redirectUri = `${whispmind.appUrl}/api/plugins/google_calendar/oauth/callback`;
  const lang = () => TEXTS[whispmind.locale()] ?? TEXTS.en;
  const text = (key, vars = {}) => (lang()[key] ?? TEXTS.en[key] ?? "{error}").replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  /** An error in the user's language; its key and values are kept, to write it again in another reader's language. */
  const fail = (status, code, key, vars = {}) => Object.assign(new whispmind.HttpError(status, code, text(key, vars)), { textKey: key, vars });
  /** Marks an error that ends the whole sync (the other rows and events would fail the same way). */
  const ending = (err, more = {}) => Object.assign(err, { stop: true }, more);
  /** OAuth requests waiting for Google's answer, by state. */
  const pending = new Map();
  /** Set when the plugin stops: what still runs then gives up, and no longer writes the syncs' file. */
  let stopped = false;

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

  // --- Google ------------------------------------------------------------------------------------

  /** A request to Google: { status, ok, headers, data }. Network errors come as errors in the user's language. */
  async function call(url, { method = "GET", headers = {}, body } = {}) {
    let res;
    try {
      res = await whispmind.net.request(url, {
        method,
        headers: { accept: "application/json", ...headers },
        body,
        timeoutMs: TIMEOUT_MS,
        maxBytes: MAX_BYTES,
        allowPrivate: (u) => localOrigins.has(u.origin),
      });
    } catch (e) {
      throw ending(fail(502, "google_unreachable", "unreachable", { error: e?.code ?? e?.message ?? String(e) }), { temporary: true });
    }
    let data = null;
    if (res.body.length) {
      try {
        data = JSON.parse(res.body.toString("utf8"));
      } catch {
        if (res.ok) throw ending(fail(502, "google_error", "google", { error: `HTTP ${res.status}` }), { temporary: true });
      }
    }
    return { status: res.status, ok: res.ok, headers: res.headers, data };
  }

  function googleError(res) {
    const data = res.data;
    const error = data?.error?.message ?? data?.error_description ?? data?.error ?? `HTTP ${res.status}`;
    return fail(502, "google_error", "google", { error: typeof error === "string" ? error : JSON.stringify(error) });
  }

  async function tokenRequest(client, params) {
    const res = await call(`${OAUTH_URL}/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, ...params }).toString(),
    });
    // "invalid_grant": this refresh token is over (access removed in the Google account, password changed, 7 days of an
    // app "in testing"…). Anything else (a wrong client secret, Google busy) says nothing about the account.
    if (!res.ok) throw ending(googleError(res), { revoked: res.data?.error === "invalid_grant", temporary: res.status >= 500 || res.status === 429 });
    return res.data ?? {};
  }

  /** A valid access token for the user, refreshed when it is about to expire. */
  async function accessToken(userId) {
    const acc = accountOf(userId);
    if (!acc) throw ending(fail(409, "google_not_connected", "notConnected"));
    if (acc.accessToken && acc.expiresAt > Date.now() + 60_000) return acc.accessToken;
    let data;
    try {
      data = await tokenRequest(clientFor(userId), { grant_type: "refresh_token", refresh_token: acc.refreshToken });
    } catch (e) {
      // Access was removed in the Google account: forget it (their own OAuth client and their syncs stay).
      if (e.revoked) forgetAccount(userId);
      throw e.revoked ? ending(fail(409, "google_not_connected", "notConnected")) : e;
    }
    if (!data.access_token) throw ending(fail(502, "google_error", "google", { error: "no access token" }));
    const next = { ...acc, accessToken: data.access_token, expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000 };
    whispmind.userSecrets.set(userId, next);
    return next.accessToken;
  }

  /** How long Google asks to wait (Retry-After: seconds, or a date), in milliseconds; null when it doesn't say. */
  const askedWait = (headers) => retryAfterMs(headers?.["retry-after"], Date.now());

  /**
   * Calls Google Calendar's API as the user: { status, data }, for an answer that worked and for 404, 409 and 410,
   * which mean something to whoever asked. A refused access token is renewed once. When Google is busy (5xx), limits
   * the rate (429, 403 with a rate reason) or can't be reached, the request is tried again, each time after a longer
   * wait; in the end the error ends the sync, which starts again later.
   */
  async function googleRaw(userId, method, apiPath, body) {
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      if (stopped) throw ending(fail(502, "google_unreachable", "unreachable", { error: "stopped" }));
      let res = null;
      let error = null;
      try {
        res = await call(`${API_URL}/calendar/v3${apiPath}`, {
          method,
          headers: { authorization: `Bearer ${await accessToken(userId)}`, ...(body ? { "content-type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (e) {
        if (!e?.temporary) throw e;
        error = e;
      }
      if (res?.status === 401 && !renewed) {
        // The access token was refused before it expired (access removed?): get a new one, or learn it's over.
        renewed = true;
        const acc = whispmind.userSecrets.get(userId);
        if (acc) whispmind.userSecrets.set(userId, { ...acc, accessToken: null, expiresAt: 0 });
        continue;
      }
      const limited = !!res && (res.status === 429 || (res.status === 403 && RATE_REASONS.has(reasonOf(res.data))));
      if (res && !limited && res.status < 500) {
        if (res.ok || res.status === 404 || res.status === 409 || res.status === 410) return res;
        throw res.status === 401 ? ending(googleError(res)) : googleError(res);
      }
      const asked = res ? askedWait(res.headers) : null;
      const delay = asked ?? backoffMs * 2 ** attempt * (1 + Math.random() / 4);
      if (attempt + 1 >= TRIES || delay > MAX_WAIT_MS) {
        const err = error ?? (limited ? fail(502, "google_rate_limited", "rateLimited") : googleError(res));
        throw ending(err, { temporary: true, retryAfterMs: asked });
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  /** As googleRaw, giving the answer's content: null for 404 and 410 (the event or calendar is gone). */
  async function google(userId, method, apiPath, body) {
    const res = await googleRaw(userId, method, apiPath, body);
    if (res.status === 404 || res.status === 410) return null;
    if (res.status === 409) throw googleError(res);
    return res.data ?? {};
  }

  // --- Account ---------------------------------------------------------------------------------

  /** Forgets the user's Google account, keeping the OAuth client they set up. */
  function forgetAccount(userId) {
    const own = whispmind.userSecrets.get(userId)?.ownClient;
    if (own) whispmind.userSecrets.set(userId, { ownClient: own });
    else whispmind.userSecrets.delete(userId);
  }

  whispmind.route("GET", "/status", ({ user }) => {
    const acc = accountOf(user.id);
    const own = !adminConfigured && !!clientFor(user.id);
    return {
      configured: !!clientFor(user.id),
      connected: !!acc,
      email: acc?.email ?? null,
      // Without the administrator's client, each person can paste their own.
      ownClientAllowed: !adminConfigured,
      ownClientId: own ? clientFor(user.id).clientId : null,
      redirectUri,
    };
  });

  // A person's own OAuth client, when the administrator hasn't set one. Changing it disconnects their account.
  whispmind.route("PUT", "/own-client", async ({ user, body }) => {
    if (adminConfigured) throw fail(400, "google_admin_client", "adminClient");
    const clientId = String(body?.clientId ?? "").trim();
    const clientSecret = String(body?.clientSecret ?? "").trim();
    if (!/^[\w.-]{3,200}$/.test(clientId) || !clientSecret || clientSecret.length > 200) throw fail(400, "google_bad_client", "badClient");
    if (accountOf(user.id)) await disconnect(user.id);
    whispmind.userSecrets.set(user.id, { ownClient: { clientId, clientSecret } });
    return { ok: true };
  });

  whispmind.route("DELETE", "/own-client", async ({ user }) => {
    await disconnect(user.id);
    whispmind.userSecrets.delete(user.id);
    return { ok: true };
  });

  // The browser goes there; Google sends it back to /oauth/callback.
  whispmind.route("GET", "/oauth/start", ({ user, query }) => {
    const client = clientFor(user.id);
    if (!client) throw fail(400, "google_not_configured", "notConfigured");
    const state = randomBytes(24).toString("base64url");
    // Only a path of this site: browsers read a backslash as "/" and drop tabs and line breaks, so "/\evil.example"
    // would leave the site like "//evil.example".
    const back = typeof query.return === "string" && /^\/(?![/\\])[^\\\s\x00-\x1f]*$/.test(query.return) ? query.return : "/";
    pending.set(state, { userId: user.id, back, at: Date.now() });
    const params = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: SCOPES.join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    });
    return whispmind.redirect(`${AUTH_URL}?${params}`);
  });

  whispmind.route("GET", "/oauth/callback", async ({ user, query }) => {
    const p = pending.get(String(query.state ?? ""));
    pending.delete(String(query.state ?? ""));
    if (!p || p.userId !== user.id || Date.now() - p.at > 15 * 60 * 1000 || !query.code) throw fail(400, "google_oauth_failed", "expired");
    const client = clientFor(user.id);
    if (!client) throw fail(400, "google_not_configured", "notConfigured");
    const data = await tokenRequest(client, { grant_type: "authorization_code", code: String(query.code), redirect_uri: redirectUri });
    if (!data.refresh_token) throw fail(400, "google_oauth_failed", "expired");
    whispmind.userSecrets.set(user.id, {
      ...(adminConfigured ? {} : { ownClient: whispmind.userSecrets.get(user.id)?.ownClient }),
      clientId: client.clientId,
      refreshToken: data.refresh_token,
      accessToken: data.access_token,
      expiresAt: Date.now() + Number(data.expires_in ?? 3600) * 1000,
      email: emailOf(data.id_token),
    });
    // Their syncs that had stopped (access removed in the Google account) start again, without waiting.
    for (const s of Object.values(syncs)) {
      if (s.userId !== user.id || !s.error) continue;
      s.retryAt = null;
      void run(s);
    }
    const sep = p.back.includes("?") ? "&" : "?";
    return whispmind.redirect(`${p.back}${sep}google=connected`);
  });

  async function disconnect(userId) {
    const acc = whispmind.userSecrets.get(userId);
    forgetAccount(userId);
    if (acc?.refreshToken) {
      await call(`${OAUTH_URL}/revoke`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: acc.refreshToken }).toString(),
      }).catch(() => null);
    }
    // Their syncs can't run any more.
    for (const s of Object.values(syncs)) if (s.userId === userId) delete syncs[s.id];
    save();
  }

  whispmind.route("DELETE", "/account", async ({ user }) => {
    await disconnect(user.id);
    return { connected: false };
  });

  // Listed in "My account › Connected services".
  whispmind.connectedAccount({
    describe: (userId) => {
      const acc = accountOf(userId);
      return acc ? (acc.email ?? "Google") : null;
    },
    disconnect,
  });

  const writable = (calendar) => calendar?.accessRole === "owner" || calendar?.accessRole === "writer";

  /** Calendars whose events the user can read; `writable` tells those they can add events to. */
  whispmind.route("GET", "/calendars", async ({ user }) => {
    const items = [];
    let pageToken = "";
    do {
      const data = await google(
        user.id,
        "GET",
        `/users/me/calendarList?minAccessRole=reader&maxResults=250${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`,
      );
      items.push(...(data?.items ?? []));
      pageToken = data?.nextPageToken ?? "";
    } while (pageToken);
    return {
      calendars: items
        .map((c) => ({
          id: c.id,
          name: c.summaryOverride ?? c.summary ?? c.id,
          color: c.backgroundColor ?? null,
          timeZone: c.timeZone ?? "UTC",
          primary: !!c.primary,
          writable: writable(c),
        }))
        .sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name)),
    };
  });

  // --- Syncs -----------------------------------------------------------------------------------

  const canView = (userId, s) => !!whispmind.pages.role(userId, s.databaseId);
  const canEdit = (role) => role === "editor" || role === "full";
  const findSync = (id) => {
    const s = syncs[id];
    if (!s) throw fail(404, "not_found", "noSync");
    return s;
  };
  /** The owner's Google account is no longer connected: they have to connect it again. */
  const revoked = (s) => typeof s.error === "object" && s.error?.key === "revoked";
  /** Paused after failures, or waiting for its owner to connect their Google account again. */
  const waits = (s) => (!!s.retryAt && s.retryAt > Date.now()) || revoked(s);
  /** A sync's error in the reader's language (older ones were kept as text). */
  const errorText = (error) => (!error ? null : typeof error === "string" ? error : text(error.key, error.vars));
  /** The first row or event that failed, with why, in the reader's language when the reason is the plugin's or Google's. */
  const problemText = (p) => (!p ? null : `${p.title ? `${p.title}: ` : ""}${p.key ? text(p.key, p.vars) : (p.message ?? "")}`);
  const describe = (s, userId) => ({
    id: s.id,
    databaseId: s.databaseId,
    databaseTitle: s.databaseTitle,
    propertyName: s.propertyName,
    locationName: s.locationPropertyId ? (s.locationName ?? null) : null,
    descriptionName: s.descriptionPropertyId ? (s.descriptionName ?? null) : null,
    calendarName: s.calendarName,
    direction: s.direction ?? "both",
    ownerName: s.ownerName,
    mine: s.userId === userId,
    lastSync: s.lastSync,
    // The last time it was tried, which is later than `lastSync` while it fails.
    lastTry: s.lastTry ?? s.lastSync,
    // What the last finished sync did: rows changed from Google, events changed from Whispmind, and what failed.
    result: s.result ? { ...s.result, problem: problemText(s.result.problem) } : null,
    error: errorText(s.error),
    // The owner's Google account has to be connected again (they get a button for it).
    reconnect: revoked(s),
    // While it fails for a reason that passes on its own, it is tried less and less often.
    retryAt: s.retryAt && s.retryAt > Date.now() ? new Date(s.retryAt).toISOString() : null,
    events: Object.keys(s.links).length,
  });

  whispmind.route("POST", "/syncs", async ({ user, body }) => {
    if (!clientFor(user.id)) throw fail(400, "google_not_configured", "notConfigured");
    const databaseId = String(body?.databaseId ?? "");
    const propertyId = String(body?.propertyId ?? "");
    const calendarId = String(body?.calendarId ?? "");
    const direction = body?.direction === undefined || body?.direction === null ? "both" : String(body.direction);
    if (!DIRECTIONS.includes(direction)) throw fail(400, "bad_direction", "badDirection");
    const locationPropertyId = body?.locationPropertyId ? String(body.locationPropertyId) : null;
    const descriptionPropertyId = body?.descriptionPropertyId ? String(body.descriptionPropertyId) : null;
    const { database } = await whispmind.request(user.id, "GET", `/databases/${encodeURIComponent(databaseId)}`);
    if (!canEdit(database.role)) throw fail(403, "forbidden", "needEditor");
    const prop = database.properties.find((p) => p.id === propertyId);
    if (prop?.type !== "date") throw fail(400, "bad_property", "notDate");
    const textProp = (id) => {
      const p = id ? database.properties.find((x) => x.id === id) : null;
      if (id && p?.type !== "text") throw fail(400, "bad_property", "notText");
      return p ?? null;
    };
    const location = textProp(locationPropertyId);
    const description = textProp(descriptionPropertyId);
    if (location && location.id === description?.id) throw fail(400, "bad_property", "notText");
    // Two syncs of the same column with the same calendar would each import the other's events.
    const twin = Object.values(syncs).find((x) => x.databaseId === databaseId && x.propertyId === propertyId && x.calendarId === calendarId);
    if (twin) throw fail(409, "google_already_synced", "alreadySynced", { name: twin.ownerName });
    const calendar = await google(user.id, "GET", `/users/me/calendarList/${encodeURIComponent(calendarId)}`);
    if (!calendar) throw fail(404, "not_found", "calendarGone", { name: user.name });
    if (direction !== "import" && !writable(calendar)) throw fail(400, "google_read_only", "readOnlyCalendar");
    const s = {
      id: randomUUID(),
      userId: user.id,
      ownerName: user.name,
      databaseId,
      databaseTitle: database.title,
      propertyId,
      propertyName: prop.name,
      locationPropertyId: location?.id ?? null,
      locationName: location?.name ?? null,
      descriptionPropertyId: description?.id ?? null,
      descriptionName: description?.name ?? null,
      calendarId,
      calendarName: calendar.summaryOverride ?? calendar.summary ?? calendarId,
      timeZone: calendar.timeZone ?? "UTC",
      direction,
      syncToken: null,
      lastSync: null,
      lastTry: null,
      result: null,
      error: null,
      retry: [],
      links: {},
    };
    syncs[s.id] = s;
    save();
    noteDatabases();
    await run(s);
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
    // While it is paused or waits for its owner, only they make it try at once: the others who can see the database
    // can't have Google asked again with the owner's account (and the OAuth client's quota). Rows and events that
    // keep failing are tried at once for them only too.
    const mine = s.userId === user.id;
    if (mine || !waits(s)) await run(s, { force: mine });
    return { sync: describe(s, user.id) };
  });

  whispmind.route("DELETE", "/syncs/:id", ({ user, params }) => {
    const s = findSync(params.id);
    if (s.userId !== user.id && user.role !== "admin") throw fail(403, "forbidden", "notOwner", { name: s.ownerName });
    delete syncs[s.id];
    save();
    return { ok: true };
  });

  // --- Syncing ----------------------------------------------------------------------------------

  const running = new Map();
  /**
   * Runs a sync, once at a time; errors are kept on the sync, to be shown. `force`: rows and events that keep failing
   * are tried at once, without waiting for their turn.
   */
  function run(s, { force = false } = {}) {
    if (!running.has(s.id)) {
      s.lastTry = new Date().toISOString();
      running.set(
        s.id,
        syncOnce(s, force)
          .then(() => {
            s.error = null;
            s.failures = 0;
            s.retryAt = null;
          })
          .catch((e) => {
            const before = JSON.stringify(s.error ?? null);
            s.error =
              e?.code === "google_not_connected"
                ? { key: "revoked", vars: { name: s.ownerName } }
                : e?.textKey
                  ? { key: e.textKey, vars: e.vars ?? {} }
                  : { key: "failed", vars: { error: e?.message ?? String(e) } };
            if (e?.temporary) {
              // Google is busy or limits the rate: scheduled syncs wait longer each time (2, 4, 8… minutes).
              s.failures = (s.failures ?? 0) + 1;
              s.retryAt = Date.now() + Math.min(MAX_PAUSE_MS, Math.max(e.retryAfterMs ?? 0, EVERY_MS * 2 ** Math.min(s.failures, 10)));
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

  /**
   * What changed in Google since last time (everything the first time, and again when Google no longer knows the
   * sync token): { items, full, nextSyncToken }.
   */
  async function listChanges(s, cal) {
    let full = !s.syncToken;
    for (;;) {
      const items = [];
      let pageToken = "";
      let expired = false;
      for (let page = 0; page < 1000; page++) {
        const params = new URLSearchParams({ maxResults: "250" });
        if (!full) params.set("syncToken", s.syncToken);
        if (pageToken) params.set("pageToken", pageToken);
        const res = await googleRaw(s.userId, "GET", `${cal}?${params}`);
        if (res.status === 410 && !full) {
          // The sync token expired: read everything again.
          expired = true;
          break;
        }
        if (res.status === 404) throw ending(fail(409, "google_calendar_gone", "calendarGone", { name: s.ownerName }));
        if (!res.ok) throw ending(googleError(res));
        items.push(...(res.data?.items ?? []));
        pageToken = res.data?.nextPageToken ?? "";
        if (!pageToken) return { items, full, nextSyncToken: res.data?.nextSyncToken ?? null };
      }
      if (!expired) throw ending(fail(502, "google_error", "google", { error: "too many pages" }));
      full = true;
    }
  }

  async function syncOnce(s, force) {
    const now = Date.now();
    const tz = s.timeZone;
    const direction = s.direction ?? "both";
    const cal = `/calendars/${encodeURIComponent(s.calendarId)}/events`;
    let database;
    try {
      ({ database } = await whispmind.request(s.userId, "GET", `/databases/${encodeURIComponent(s.databaseId)}`));
    } catch (e) {
      if (e?.statusCode !== 403 && e?.statusCode !== 404) throw e;
      throw fail(409, "google_database_gone", "databaseGone", { name: s.ownerName });
    }
    if (direction !== "export" && !canEdit(database.role)) throw fail(403, "forbidden", "ownerNeedsEditor", { name: s.ownerName });
    const prop = database.properties.find((p) => p.id === s.propertyId);
    if (prop?.type !== "date") throw fail(409, "bad_property", "columnGone");
    // A location or description column that is gone, or no longer text, is left out.
    const textColumn = (id) => {
      const p = id ? database.properties.find((x) => x.id === id) : null;
      return p?.type === "text" ? p : null;
    };
    const locationProp = textColumn(s.locationPropertyId);
    const descriptionProp = textColumn(s.descriptionPropertyId);
    const fields = { location: !!locationProp, description: !!descriptionProp };
    s.databaseTitle = database.title;
    s.propertyName = prop.name;
    if (locationProp) s.locationName = locationProp.name;
    if (descriptionProp) s.descriptionName = descriptionProp.name;
    const rows = new Map(database.rows.map((r) => [r.id, r]));
    const rowState = (r) => {
      const v = r.values[s.propertyId];
      if (!v?.start) return null;
      return state(r.title ?? "", localTime(v.start, tz), v.end ? localTime(v.end, tz) : null, {
        location: locationProp ? oneLine(r.values[locationProp.id]).slice(0, LOCATION_MAX) : "",
        description: descriptionProp ? plainText(r.values[descriptionProp.id]).slice(0, DESCRIPTION_MAX).trim() : "",
      });
    };
    /**
     * What a row gets from an event: the fields `take` names ("title", "dates", "location", "description"). The
     * description is the event's whole text, only cut at the column's limit (the compared copy is shorter).
     */
    const rowInput = (e, remote, take) => ({
      ...(take("title") ? { title: remote.title } : {}),
      values: {
        ...(take("dates") ? { [s.propertyId]: { start: remote.start, end: remote.end } } : {}),
        ...(locationProp && take("location") ? { [locationProp.id]: remote.location || null } : {}),
        ...(descriptionProp && take("description") ? { [descriptionProp.id]: eventDescription(e, whispmind.appUrl).slice(0, TEXT_MAX) || null } : {}),
      },
    });
    const byEvent = new Map(Object.entries(s.links).map(([rowId, l]) => [l.eventId, rowId]));
    const result = { received: 0, sent: 0, failed: 0, problem: null };
    /** One row or event that couldn't be synced: counted, and the sync goes on with the others. Gives why, to keep. */
    const problem = (e, title) => {
      if (e?.stop) throw e;
      const p = {
        title: String(title ?? "").slice(0, 200),
        ...(e?.textKey ? { key: e.textKey, vars: e.vars ?? {} } : { message: String(e?.message ?? e).slice(0, 500) }),
      };
      result.failed++;
      result.problem ??= p;
      return p;
    };
    /** One row or event that failed before and waits for its turn to be tried again: counted, with why it failed. */
    const waiting = (p) => {
      result.failed++;
      result.problem ??= p ?? null;
    };
    /** Sends a row to the trash (when it is still there) and forgets its event. */
    const dropRow = async (rowId) => {
      if (rows.has(rowId)) {
        await whispmind.request(s.userId, "POST", `/databases/${s.databaseId}/rows/delete`, { ids: [rowId] });
        result.received++;
      }
      rows.delete(rowId);
      const link = s.links[rowId];
      delete s.links[rowId];
      if (link) byEvent.delete(link.eventId);
    };

    async function applyEvent(e) {
      let rowId = byEvent.get(e.id) ?? null;
      if (e.status === "cancelled") {
        // Deleted in Google: the row linked to it goes to the trash. Its tag is not followed: a row whose event this
        // sync deleted itself (its date was removed, or it went to the trash and was restored) has no link any more,
        // and stays.
        if (rowId) await dropRow(rowId);
        return;
      }
      // The `nootionRow` tag is kept from Nootion for compatibility: events already in people's Google calendars carry
      // it. Never rename it (here and where it is written below).
      const tagged = e.extendedProperties?.private?.nootionRow;
      if (!rowId && tagged && rows.has(tagged) && !s.links[tagged]) {
        // Made by this sync, but its link was lost.
        rowId = tagged;
        s.links[rowId] = { eventId: e.id, pushed: rowState(rows.get(rowId)) };
        byEvent.set(e.id, rowId);
      }
      const row = rowId ? rows.get(rowId) : null;
      const remote = eventState(e, tz, { ...fields, appUrl: whispmind.appUrl });
      if (!remote) return;
      if (row) {
        const link = s.links[rowId];
        const before = link.pushed;
        if (same(remote, before)) return; // our own change, coming back
        // Only the fields that changed in Google are written in the row: the others keep the row's text as it is
        // (its line breaks, a description longer than what is sent to Google). A field the row changed too, later,
        // keeps the row's version, which is sent below; when only Google is read, Google's always wins.
        const local = rowState(row);
        const rowWins = direction === "both" && new Date(row.updatedAt) > new Date(e.updated ?? 0);
        const input = rowInput(e, remote, (f) => differs(remote, before, f) && !(rowWins && differs(local, before, f)));
        if (input.title !== undefined || Object.keys(input.values).length) {
          const res = await whispmind.request(s.userId, "PATCH", `/databases/${s.databaseId}/rows/${rowId}`, input);
          rows.set(rowId, res.row);
          result.received++;
        }
        // What Google holds now: a field the row kept differs from it, and is sent below.
        link.pushed = remote;
      } else if (!rowId) {
        const res = await whispmind.request(s.userId, "POST", `/databases/${s.databaseId}/rows`, { ...rowInput(e, remote, () => true), templateId: null });
        rows.set(res.row.id, res.row);
        s.links[res.row.id] = { eventId: e.id, pushed: remote };
        byEvent.set(e.id, res.row.id);
        result.received++;
        if (direction !== "both") return;
        // Tags the event, to find its row again (`nootionRow`: kept for compatibility, never rename). Some events
        // (birthdays…) refuse it: their row is found by the link alone.
        await google(s.userId, "PATCH", `${cal}/${encodeURIComponent(e.id)}`, { extendedProperties: { private: { nootionRow: res.row.id } } }).catch((err) => {
          if (err?.stop) throw err;
        });
      }
    }

    // 1. What changed in Google since last time (everything, the first time). Not imported when rows are only sent.
    if (direction !== "export") {
      const { items, full, nextSyncToken } = await listChanges(s, cal);
      const changed = new Map(items.map((e) => [e.id, e]));
      // Events whose import failed are read again on their own, each after a pause that grows every time it fails
      // again (2, 4, 8… minutes, up to 6 hours; no pause when the owner presses "Sync now"), and at most RETRY_READS
      // of them in one sync, those that waited longest first: a calendar full of events the database refuses doesn't
      // use up Google's quota. One that changes in Google comes with the others and is tried at once, as all of them
      // are when everything is read again. One that can't be read is counted like one that can't be imported.
      const earlier = (Array.isArray(s.retry) ? s.retry : [])
        .map((r) => (typeof r === "string" ? { id: r, failures: 0, nextAt: 0 } : r))
        .filter((r) => typeof r?.id === "string");
      const failures = new Map(earlier.map((r) => [r.id, r.failures ?? 0]));
      const retry = [];
      const failed = (id, p) => {
        const n = (failures.get(id) ?? 0) + 1;
        retry.push({ id, failures: n, nextAt: now + itemPause(n), problem: p });
      };
      let reads = 0;
      for (const r of full ? [] : earlier.sort((a, b) => (a.nextAt ?? 0) - (b.nextAt ?? 0))) {
        if (changed.has(r.id)) continue;
        if ((!force && (r.nextAt ?? 0) > now) || reads >= RETRY_READS) {
          retry.push(r);
          waiting(r.problem);
          continue;
        }
        reads++;
        try {
          changed.set(r.id, (await google(s.userId, "GET", `${cal}/${encodeURIComponent(r.id)}`)) ?? { id: r.id, status: "cancelled" });
        } catch (err) {
          failed(r.id, problem(err, r.problem?.title));
        }
      }
      const present = new Set();
      for (const e of changed.values()) {
        // Changed occurrences of a repeating event are left alone: the repeating event is one row.
        if (e.recurringEventId) continue;
        if (e.status !== "cancelled") present.add(e.id);
        try {
          await applyEvent(e);
        } catch (err) {
          failed(e.id, problem(err, e.summary));
        }
      }
      if (full) {
        // Everything was read again: an event that is no longer there was deleted in Google meanwhile.
        for (const [rowId, link] of Object.entries(s.links)) {
          if (present.has(link.eventId)) continue;
          try {
            await dropRow(rowId);
          } catch (err) {
            problem(err, rows.get(rowId)?.title);
          }
        }
      }
      s.retry = retry.slice(0, MAX_RETRY);
      if (nextSyncToken) s.syncToken = nextSyncToken;
    } else if (!s.found) {
      // Rows are only sent: the calendar is read once, to find the events an earlier sync made for these rows
      // (nothing is imported).
      const { items } = await listChanges({ ...s, syncToken: null }, cal);
      for (const e of items) {
        const tagged = e.extendedProperties?.private?.nootionRow;
        if (e.recurringEventId || e.status === "cancelled" || !tagged || !rows.has(tagged) || s.links[tagged] || byEvent.has(e.id)) continue;
        s.links[tagged] = { eventId: e.id, pushed: eventState(e, tz, { ...fields, appUrl: whispmind.appUrl }) };
        byEvent.set(e.id, tagged);
      }
      s.found = true;
    }

    // 2. Rows that changed in Whispmind. Not sent when Google is only read.
    if (direction !== "import") {
      const remove = async (rowId, link) => {
        await google(s.userId, "DELETE", `${cal}/${encodeURIComponent(link.eventId)}`);
        delete s.links[rowId];
        result.sent++;
      };
      /** Writes a row's event, made or changed. */
      const send = async (rowId, local, link) => {
        const linkLine = text("link", { url: `${whispmind.appUrl}/page/${rowId}` });
        const location = fields.location ? { location: local.location ?? "" } : {};
        const description = { description: fields.description ? [local.description, linkLine].filter(Boolean).join("\n\n") : linkLine };
        const before = link?.pushed ?? null;
        const event = {
          summary: local.title,
          ...toGoogle(local, tz),
          // The location and the description are only sent when they changed in Whispmind: a new title or date
          // leaves Google's text as it is, with the formatting and links written in Google's editor.
          ...(fields.location && differs(local, before, "location") ? location : {}),
          ...(fields.description && differs(local, before, "description") ? description : {}),
          extendedProperties: { private: { nootionRow: rowId } }, // kept from Nootion for compatibility: never rename
        };
        let saved = link ? await google(s.userId, "PATCH", `${cal}/${encodeURIComponent(link.eventId)}`, { ...event, status: "confirmed" }) : null;
        if (!saved) {
          // A new event gets an id made from its row: sent twice (an answer that was lost), it is made once.
          const id = eventIdFor(rowId, s.propertyId);
          const fresh = { ...event, ...location, ...description };
          const made = await googleRaw(s.userId, "POST", cal, { ...fresh, id });
          if (made.status === 404 || made.status === 410) throw ending(fail(409, "google_calendar_gone", "calendarGone", { name: s.ownerName }));
          // 409: already made, or made then deleted in Google (its id can't be used twice): the same event again.
          saved =
            made.status === 409
              ? ((await google(s.userId, "PATCH", `${cal}/${id}`, { ...fresh, status: "confirmed" })) ?? (await google(s.userId, "POST", cal, fresh)))
              : made.data;
        }
        if (!saved?.id) throw fail(502, "google_error", "google", { error: "no event" });
        s.links[rowId] = { eventId: saved.id, pushed: local };
        result.sent++;
      };
      // A row Google refused (an event the account may not change…) isn't sent again every minute: it waits for its
      // turn as the events above do, unless it changes again or its owner presses "Sync now".
      const held = s.held && typeof s.held === "object" ? s.held : {};
      const onHold = (rowId, state) => {
        const h = held[rowId];
        if (!h || force || (h.nextAt ?? 0) <= now || JSON.stringify(h.state ?? null) !== JSON.stringify(state ?? null)) return false;
        waiting(h.problem);
        return true;
      };
      const hold = (rowId, state, p) => {
        const n = (held[rowId]?.failures ?? 0) + 1;
        held[rowId] = { state: state ?? null, failures: n, nextAt: now + itemPause(n), problem: p };
      };
      for (const [rowId, row] of rows) {
        const local = rowState(row);
        const link = s.links[rowId];
        // Nothing to write: as sent last time, or without a date nor an event.
        if (local ? link && same(local, link.pushed) : !link) {
          delete held[rowId];
          continue;
        }
        if (onHold(rowId, local)) continue;
        try {
          if (local) await send(rowId, local, link);
          else await remove(rowId, link);
          delete held[rowId];
        } catch (err) {
          hold(rowId, local, problem(err, row.title));
        }
      }
      // Rows gone from the database (in the trash, or moved away).
      for (const [rowId, link] of Object.entries(s.links)) {
        if (rows.has(rowId) || onHold(rowId, GONE)) continue;
        try {
          await remove(rowId, link);
          delete held[rowId];
        } catch (err) {
          hold(rowId, GONE, problem(err));
        }
      }
      for (const rowId of Object.keys(held)) if (!rows.has(rowId) && !s.links[rowId]) delete held[rowId];
      s.held = held;
    }
    s.result = result;
    s.lastSync = new Date().toISOString();
  }

  whispmind.every(EVERY_MS, async () => {
    for (const s of Object.values(syncs)) {
      if (stopped) return;
      // Paused after failures, or waiting for its owner to connect their Google account again.
      if (s.retryAt && s.retryAt > Date.now()) continue;
      if (revoked(s) && !accountOf(s.userId)) continue;
      await run(s);
    }
  });

  return () => {
    stopped = true;
    pending.clear();
  };
}

/** Why Google refused a request ("rateLimitExceeded", "forbidden"…). */
function reasonOf(data) {
  return data?.error?.errors?.[0]?.reason ?? data?.error?.status ?? "";
}

/** A Retry-After header (seconds, or a date) in milliseconds from `now`; null when there is none or it can't be read. */
export function retryAfterMs(value, now) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(Array.isArray(value) ? value[0] : value).trim();
  if (/^\d+$/.test(text)) return Number(text) * 1000;
  const at = Date.parse(text);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/** The id of the event made for a row: the same each time, in the characters Google accepts (base32hex). */
export function eventIdFor(rowId, propertyId) {
  return createHash("sha256").update(`${rowId}:${propertyId}`).digest("hex").slice(0, 40);
}

/** A text on one line, as locations are. */
export function oneLine(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

const HTML_TAG = /<\/?(?:br|p|div|span|b|i|u|em|strong|a|ul|ol|li|h[1-6]|html-blob)(?:\s[^<>]*)?\/?>/i;
/** A link written by Google's editor: its address (in double or single quotes) and its text. */
const LINK = /<a\s(?:[^<>]*?\s)?href\s*=\s*(?:"([^"]*)"|'([^']*)')[^<>]*>([\s\S]{0,2000}?)<\/a\s*>/gi;
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

const decodeEntities = (text) =>
  text.replace(/&(?:(amp|lt|gt|quot|apos|nbsp)|#(\d{1,7})|#x([0-9a-f]{1,6}));/gi, (all, name, dec, hex) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/**
 * A description as plain text: Google's own editor writes HTML (<br>, <b>, <a>…), which becomes line breaks and text;
 * a link keeps its address, in brackets after its text unless the text already shows it. A text without such tags is
 * kept as written.
 */
export function plainText(value) {
  let s = String(value ?? "").replace(/\r\n?/g, "\n");
  if (HTML_TAG.test(s)) {
    s = s
      .replace(LINK, (all, double, single, inner) => {
        const raw = double ?? single ?? "";
        const href = decodeEntities(raw).trim();
        const shown = decodeEntities(inner.replace(new RegExp(HTML_TAG.source, "gi"), "")).trim();
        if (!/^(?:https?|mailto):/i.test(href) || shown.includes("://") || /^www\./i.test(shown) || shown === href.replace(/^mailto:/i, "")) return inner;
        // The address is left as written in the HTML: its entities are read with the rest of the text, below.
        return shown ? `${inner} (${raw.trim()})` : raw.trim();
      })
      .replace(/<br\s*\/?>\n?/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6])>\n?/gi, "\n")
      .replace(new RegExp(HTML_TAG.source, "gi"), "");
    s = decodeEntities(s);
  }
  return tidy(s);
}

/** An event's description as plain text, without the link back to its row that the sync writes in the events it makes. */
export function eventDescription(e, appUrl) {
  const row = e.extendedProperties?.private?.nootionRow;
  const link = appUrl && row ? `${appUrl}/page/${row}` : null;
  const lines = plainText(e.description).split("\n");
  return tidy((link ? lines.filter((line) => !line.includes(link)) : lines).join("\n"));
}

/** A text without spaces at the end of its lines, more than one empty line in a row, or empty lines around it. */
function tidy(text) {
  return text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * A row or event as compared between both sides: an end equal to the default one (1 hour, or the same day) is none.
 * The location and the description are there only when they are synced and not empty.
 */
export function state(title, start, end, extra = {}) {
  let e = end && end !== start ? end : null;
  if (e && start.includes("T") && e === addMinutes(start, 60)) e = null;
  return {
    title: title.trim(),
    start,
    end: e,
    ...(extra.location ? { location: extra.location } : {}),
    ...(extra.description ? { description: extra.description } : {}),
  };
}

const same = (a, b) =>
  !!a &&
  !!b &&
  a.title === b.title &&
  a.start === b.start &&
  a.end === b.end &&
  (a.location ?? "") === (b.location ?? "") &&
  (a.description ?? "") === (b.description ?? "");

/** Whether one field ("title", "dates", "location", "description") differs between two states; always, when one is missing. */
const differs = (a, b, field) =>
  !a || !b || (field === "dates" ? a.start !== b.start || a.end !== b.end : (a[field] ?? "") !== (b[field] ?? ""));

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

/** Whether a date-time names an instant: it ends with "Z" or an offset. */
const INSTANT = /(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * A row's date as the sync compares it: a day ("2026-11-02") or a wall-clock time to the minute ("2026-11-02T09:30").
 * A time written with seconds is cut; one written as an instant (with "Z" or an offset, as the API accepts) is told
 * in the calendar's time zone.
 */
export function localTime(value, timeZone) {
  const v = String(value);
  if (v.length <= 10) return v;
  if (INSTANT.test(v)) return wallClock(v, timeZone);
  return v.slice(0, 16);
}

/**
 * The start or end of a timed Google event as wall-clock time in the calendar's time zone. Google writes it as an
 * instant; written without an offset, it is a wall-clock time in the event's own time zone (the calendar's, if none).
 */
function eventTime(when, timeZone) {
  const value = String(when.dateTime);
  if (INSTANT.test(value)) return wallClock(value, timeZone);
  const zone = when.timeZone || timeZone;
  return zone === timeZone ? value.slice(0, 16) : wallClock(zonedToUtc(value.slice(0, 16), zone), timeZone);
}

/**
 * A Google event's title and dates as Whispmind stores them (the end of an all-day event is the last day), with its
 * location and description when `fields` asks for them.
 */
export function eventState(e, timeZone, fields = {}) {
  const extra = {};
  if (fields.location) extra.location = oneLine(e.location).slice(0, LOCATION_MAX);
  if (fields.description) extra.description = eventDescription(e, fields.appUrl).slice(0, DESCRIPTION_MAX).trim();
  const title = String(e.summary ?? "").slice(0, TITLE_MAX);
  if (e.start?.date) {
    const last = e.end?.date ? addDays(e.end.date, -1) : null;
    return state(title, e.start.date, last && last > e.start.date ? last : null, extra);
  }
  if (e.start?.dateTime) {
    return state(title, eventTime(e.start, timeZone), e.end?.dateTime ? eventTime(e.end, timeZone) : null, extra);
  }
  return null;
}

/** Start and end of a Google event from a row's dates. */
export function toGoogle({ start, end }, timeZone) {
  if (!start.includes("T")) {
    const last = end && !end.includes("T") && end > start ? end : start;
    return { start: { date: start }, end: { date: addDays(last, 1) } };
  }
  let stop = end ?? addMinutes(start, 60);
  if (!stop.includes("T")) stop = `${stop}${start.slice(10)}`;
  if (stop <= start) stop = addMinutes(start, 60);
  return { start: { dateTime: `${start}:00`, timeZone }, end: { dateTime: `${stop}:00`, timeZone } };
}

/** The email in a Google id token (it comes straight from Google over HTTPS, so it isn't checked again). */
function emailOf(idToken) {
  try {
    return JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString()).email ?? null;
  } catch {
    return null;
  }
}
