// The server picker shown before a Whispmind server is opened. Plain JavaScript, no build step:
// it talks to the Rust side through window.__TAURI__ (see src-tauri/src/lib.rs).

const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);

const TEXT = {
  fr: {
    tagline: "Ouvrez votre serveur Whispmind, ou un espace sur cet ordinateur.",
    taglineServersOnly: "Ouvrez votre serveur Whispmind.",
    yourServers: "Vos serveurs",
    addServer: "Ajouter un serveur",
    editServer: "Modifier le serveur",
    address: "Adresse du serveur",
    name: "Nom (facultatif)",
    namePlaceholder: "Maison, Travail…",
    connect: "Se connecter",
    save: "Enregistrer",
    connectAnyway: "Se connecter quand même",
    cancel: "Annuler",
    checking: "Vérification du serveur…",
    opening: "Ouverture…",
    edit: "Modifier",
    remove: "Retirer",
    confirmRemove: "Retirer ?",
    localTitle: "Sur cet ordinateur",
    localText: "Un espace Whispmind rien qu'à vous, gardé sur cet ordinateur. Pas besoin de serveur ni de connexion.",
    openLocal: "Ouvrir",
    startingLocal: "Démarrage…",
    loading: "Chargement…",
    connectingTo: "Connexion à {name}…",
    startingLocalSpace: "Démarrage de votre espace sur cet ordinateur…",
    slowHint: "Encore un instant…",
    chooseAnother: "Choisir un autre serveur",
    stuckHint: "Si rien ne s'ouvre : le serveur est peut-être éteint ou injoignable, ou cet appareil ne fait pas confiance à son certificat HTTPS.",
    stuckAuthorityHint: "Si rien ne s'ouvre : cet appareil ne fait peut-être pas confiance au certificat HTTPS du serveur, car Whispmind ne connaît pas l'autorité de certification qui l'a émis. Si le certificat de cette autorité n'est pas encore installé sur cet appareil, installez-le comme « certificat CA » dans les réglages d'Android, puis revenez et choisissez de nouveau le serveur. S'il est déjà installé, le serveur est peut-être éteint ou injoignable.",
    err_local: "L'espace local n'a pas pu démarrer. Détails dans le fichier server.log du dossier de l'application.",
    neverOpened: "jamais ouvert",
    moved: "Cette adresse mène à {url}. Ne vous y connectez que si c'est bien votre serveur.",
    insecure: "Ce serveur n'utilise pas HTTPS : votre mot de passe circulerait en clair sur le réseau.",
    unverified: "Whispmind n'a pas pu confirmer le certificat HTTPS de ce serveur. S'il vient de votre propre autorité de certification, installez d'abord le certificat de cette autorité sur cet appareil : Android vérifie le certificat à chaque ouverture du serveur et n'ouvre rien à quoi il ne fait pas confiance.",
    err_invalid_url: "Cette adresse n'est pas valide. Exemple : notes.example.org",
    err_unreachable: "Impossible de joindre ce serveur. Vérifiez l'adresse et votre connexion.",
    err_timeout: "Le serveur ne répond pas (délai dépassé).",
    localNetworkHint: "Si le serveur est sur votre réseau domestique : à partir d'Android 17, Whispmind ne l'atteint qu'une fois autorisé à accéder aux appareils à proximité (réglages d'Android, Applications, Whispmind, Autorisations).",
    err_tls: "Le certificat HTTPS de ce serveur n'est pas valide.",
    err_not_whispmind: "Un serveur répond à cette adresse, mais ce n'est pas Whispmind.",
    err_save_failed: "Le serveur répond, mais il n'a pas pu être enregistré sur cet appareil.",
    err_unknown: "Une erreur inattendue s'est produite.",
  },
  en: {
    tagline: "Open your Whispmind server, or a space on this computer.",
    taglineServersOnly: "Open your Whispmind server.",
    yourServers: "Your servers",
    addServer: "Add a server",
    editServer: "Edit server",
    address: "Server address",
    name: "Name (optional)",
    namePlaceholder: "Home, Work…",
    connect: "Connect",
    save: "Save",
    connectAnyway: "Connect anyway",
    cancel: "Cancel",
    checking: "Checking the server…",
    opening: "Opening…",
    edit: "Edit",
    remove: "Remove",
    confirmRemove: "Remove?",
    localTitle: "On this computer",
    localText: "A Whispmind space of your own, kept on this computer. No server or connection needed.",
    openLocal: "Open",
    startingLocal: "Starting…",
    loading: "Loading…",
    connectingTo: "Connecting to {name}…",
    startingLocalSpace: "Starting your space on this computer…",
    slowHint: "Just a moment…",
    chooseAnother: "Choose another server",
    stuckHint: "If nothing opens: the server may be off or out of reach, or this device does not trust its HTTPS certificate.",
    stuckAuthorityHint: "If nothing opens: this device may not trust the server's HTTPS certificate, because Whispmind does not know the certificate authority that issued it. If that authority's certificate is not installed on this device yet, install it as a “CA certificate” in Android's settings, then come back and choose the server again. If it is installed, the server may be off or out of reach.",
    err_local: "The local space couldn't start. Details are in server.log, in the app's folder.",
    neverOpened: "never opened",
    moved: "This address leads on to {url}. Connect only if that is your server.",
    insecure: "This server doesn't use HTTPS: your password would travel unencrypted over the network.",
    unverified: "Whispmind could not confirm this server's HTTPS certificate. If it comes from your own certificate authority, install that authority's certificate on this device first: Android checks the certificate each time the server is opened, and opens nothing it does not trust.",
    err_invalid_url: "This address isn't valid. Example: notes.example.org",
    err_unreachable: "Can't reach this server. Check the address and your connection.",
    err_timeout: "The server isn't answering (timed out).",
    localNetworkHint: "If the server is on your home network: from Android 17 on, Whispmind reaches it only once it may access nearby devices (Android's settings, Apps, Whispmind, Permissions).",
    err_tls: "This server's HTTPS certificate isn't valid.",
    err_not_whispmind: "Something answers at this address, but it isn't Whispmind.",
    err_save_failed: "The server answers, but it couldn't be saved on this device.",
    err_unknown: "Something unexpected went wrong.",
  },
  de: {
    tagline: "Öffne deinen Whispmind-Server oder einen Bereich auf diesem Computer.",
    taglineServersOnly: "Öffne deinen Whispmind-Server.",
    yourServers: "Deine Server",
    addServer: "Server hinzufügen",
    editServer: "Server bearbeiten",
    address: "Serveradresse",
    name: "Name (optional)",
    namePlaceholder: "Zuhause, Arbeit…",
    connect: "Verbinden",
    save: "Speichern",
    connectAnyway: "Trotzdem verbinden",
    cancel: "Abbrechen",
    checking: "Server wird geprüft…",
    opening: "Wird geöffnet…",
    edit: "Bearbeiten",
    remove: "Entfernen",
    confirmRemove: "Entfernen?",
    localTitle: "Auf diesem Computer",
    localText: "Ein eigener Whispmind-Bereich, auf diesem Computer gespeichert. Kein Server und keine Verbindung nötig.",
    openLocal: "Öffnen",
    startingLocal: "Wird gestartet…",
    loading: "Wird geladen…",
    connectingTo: "Verbindung mit {name}…",
    startingLocalSpace: "Dein Bereich auf diesem Computer wird gestartet…",
    slowHint: "Einen Moment noch…",
    chooseAnother: "Anderen Server wählen",
    stuckHint: "Wenn sich nichts öffnet: Der Server ist vielleicht aus oder nicht erreichbar, oder dieses Gerät vertraut seinem HTTPS-Zertifikat nicht.",
    stuckAuthorityHint: "Wenn sich nichts öffnet: Dieses Gerät vertraut dem HTTPS-Zertifikat des Servers vielleicht nicht, denn Whispmind kennt dessen Zertifizierungsstelle nicht. Fehlt das Zertifikat dieser Stelle noch auf dem Gerät, installiere es in den Android-Einstellungen als „CA-Zertifikat“, komm dann zurück und wähle den Server noch einmal. Ist es schon da, ist der Server vielleicht aus oder nicht erreichbar.",
    err_local: "Der lokale Bereich konnte nicht starten. Details stehen in der Datei server.log im Ordner der App.",
    neverOpened: "nie geöffnet",
    moved: "Diese Adresse führt weiter zu {url}. Verbinde dich nur, wenn das dein Server ist.",
    insecure: "Dieser Server verwendet kein HTTPS: Dein Passwort würde unverschlüsselt über das Netzwerk gesendet.",
    unverified: "Whispmind konnte das HTTPS-Zertifikat dieses Servers nicht bestätigen. Stammt es von deiner eigenen Zertifizierungsstelle, installiere zuerst deren Zertifikat auf diesem Gerät: Android prüft das Zertifikat bei jedem Öffnen des Servers und öffnet nichts, dem es nicht vertraut.",
    err_invalid_url: "Diese Adresse ist ungültig. Beispiel: notes.example.org",
    err_unreachable: "Dieser Server ist nicht erreichbar. Prüfe die Adresse und deine Verbindung.",
    err_timeout: "Der Server antwortet nicht (Zeitüberschreitung).",
    localNetworkHint: "Wenn der Server in deinem Heimnetz steht: Ab Android 17 erreicht Whispmind ihn erst, wenn es auf Geräte in der Nähe zugreifen darf (Android-Einstellungen, Apps, Whispmind, Berechtigungen).",
    err_tls: "Das HTTPS-Zertifikat dieses Servers ist ungültig.",
    err_not_whispmind: "Unter dieser Adresse antwortet ein Server, aber es ist nicht Whispmind.",
    err_save_failed: "Der Server antwortet, konnte aber nicht auf diesem Gerät gespeichert werden.",
    err_unknown: "Ein unerwarteter Fehler ist aufgetreten.",
  },
  es: {
    tagline: "Abre tu servidor Whispmind o un espacio en este ordenador.",
    taglineServersOnly: "Abre tu servidor Whispmind.",
    yourServers: "Tus servidores",
    addServer: "Añadir un servidor",
    editServer: "Editar el servidor",
    address: "Dirección del servidor",
    name: "Nombre (opcional)",
    namePlaceholder: "Casa, Trabajo…",
    connect: "Conectar",
    save: "Guardar",
    connectAnyway: "Conectar de todos modos",
    cancel: "Cancelar",
    checking: "Comprobando el servidor…",
    opening: "Abriendo…",
    edit: "Editar",
    remove: "Quitar",
    confirmRemove: "¿Quitar?",
    localTitle: "En este ordenador",
    localText: "Un espacio Whispmind solo para ti, guardado en este ordenador. Sin servidor ni conexión.",
    openLocal: "Abrir",
    startingLocal: "Iniciando…",
    loading: "Cargando…",
    connectingTo: "Conectando con {name}…",
    startingLocalSpace: "Iniciando tu espacio en este ordenador…",
    slowHint: "Un momento…",
    chooseAnother: "Elegir otro servidor",
    stuckHint: "Si no se abre nada: puede que el servidor esté apagado o fuera de alcance, o que este dispositivo no confíe en su certificado HTTPS.",
    stuckAuthorityHint: "Si no se abre nada: puede que este dispositivo no confíe en el certificado HTTPS del servidor, porque Whispmind no conoce la autoridad de certificación que lo emitió. Si el certificado de esa autoridad aún no está instalado en este dispositivo, instálalo como «certificado de CA» en los ajustes de Android; luego vuelve y elige de nuevo el servidor. Si ya está instalado, puede que el servidor esté apagado o fuera de alcance.",
    err_local: "El espacio local no ha podido iniciarse. Encontrarás los detalles en el archivo server.log de la carpeta de la aplicación.",
    neverOpened: "nunca abierto",
    moved: "Esta dirección lleva a {url}. Conéctate solo si ese es tu servidor.",
    insecure: "Este servidor no usa HTTPS: tu contraseña viajaría sin cifrar por la red.",
    unverified: "Whispmind no ha podido confirmar el certificado HTTPS de este servidor. Si procede de tu propia autoridad de certificación, instala antes el certificado de esa autoridad en este dispositivo: Android comprueba el certificado cada vez que se abre el servidor y no abre nada en lo que no confíe.",
    err_invalid_url: "Esta dirección no es válida. Ejemplo: notes.example.org",
    err_unreachable: "No se puede contactar con este servidor. Comprueba la dirección y tu conexión.",
    err_timeout: "El servidor no responde (tiempo de espera agotado).",
    localNetworkHint: "Si el servidor está en tu red doméstica: a partir de Android 17, Whispmind solo llega a él cuando puede acceder a los dispositivos cercanos (ajustes de Android, Aplicaciones, Whispmind, Permisos).",
    err_tls: "El certificado HTTPS de este servidor no es válido.",
    err_not_whispmind: "Algo responde en esta dirección, pero no es Whispmind.",
    err_save_failed: "El servidor responde, pero no se ha podido guardar en este dispositivo.",
    err_unknown: "Se ha producido un error inesperado.",
  },
  it: {
    tagline: "Apri il tuo server Whispmind o uno spazio su questo computer.",
    taglineServersOnly: "Apri il tuo server Whispmind.",
    yourServers: "I tuoi server",
    addServer: "Aggiungi un server",
    editServer: "Modifica il server",
    address: "Indirizzo del server",
    name: "Nome (facoltativo)",
    namePlaceholder: "Casa, Lavoro…",
    connect: "Connetti",
    save: "Salva",
    connectAnyway: "Connetti comunque",
    cancel: "Annulla",
    checking: "Verifica del server…",
    opening: "Apertura…",
    edit: "Modifica",
    remove: "Rimuovi",
    confirmRemove: "Rimuovere?",
    localTitle: "Su questo computer",
    localText: "Uno spazio Whispmind tutto tuo, conservato su questo computer. Nessun server né connessione necessari.",
    openLocal: "Apri",
    startingLocal: "Avvio…",
    loading: "Caricamento…",
    connectingTo: "Connessione a {name}…",
    startingLocalSpace: "Avvio del tuo spazio su questo computer…",
    slowHint: "Ancora un istante…",
    chooseAnother: "Scegli un altro server",
    stuckHint: "Se non si apre nulla: il server potrebbe essere spento o irraggiungibile, oppure questo dispositivo non si fida del suo certificato HTTPS.",
    stuckAuthorityHint: "Se non si apre nulla: forse questo dispositivo non si fida del certificato HTTPS del server, perché Whispmind non conosce l'autorità di certificazione che l'ha emesso. Se il certificato di quell'autorità non è ancora installato su questo dispositivo, installalo come «certificato CA» nelle impostazioni di Android, poi torna qui e scegli di nuovo il server. Se è già installato, il server potrebbe essere spento o irraggiungibile.",
    err_local: "Lo spazio locale non si è avviato. I dettagli sono nel file server.log, nella cartella dell'applicazione.",
    neverOpened: "mai aperto",
    moved: "Questo indirizzo porta a {url}. Connettiti solo se quello è il tuo server.",
    insecure: "Questo server non usa HTTPS: la tua password viaggerebbe in chiaro sulla rete.",
    unverified: "Whispmind non ha potuto confermare il certificato HTTPS di questo server. Se proviene dalla tua autorità di certificazione, installa prima il certificato di quell'autorità su questo dispositivo: Android verifica il certificato a ogni apertura del server e non apre nulla di cui non si fida.",
    err_invalid_url: "Questo indirizzo non è valido. Esempio: notes.example.org",
    err_unreachable: "Impossibile raggiungere questo server. Controlla l'indirizzo e la connessione.",
    err_timeout: "Il server non risponde (tempo scaduto).",
    localNetworkHint: "Se il server è nella tua rete di casa: da Android 17 in poi, Whispmind lo raggiunge solo quando può accedere ai dispositivi nelle vicinanze (impostazioni di Android, App, Whispmind, Autorizzazioni).",
    err_tls: "Il certificato HTTPS di questo server non è valido.",
    err_not_whispmind: "A questo indirizzo risponde qualcosa, ma non è Whispmind.",
    err_save_failed: "Il server risponde, ma non è stato possibile salvarlo su questo dispositivo.",
    err_unknown: "Si è verificato un errore imprevisto.",
  },
  tr: {
    tagline: "Whispmind sunucunuzu veya bu bilgisayardaki bir alanı açın.",
    taglineServersOnly: "Whispmind sunucunuzu açın.",
    yourServers: "Sunucularınız",
    addServer: "Sunucu ekle",
    editServer: "Sunucuyu düzenle",
    address: "Sunucu adresi",
    name: "Ad (isteğe bağlı)",
    namePlaceholder: "Ev, İş…",
    connect: "Bağlan",
    save: "Kaydet",
    connectAnyway: "Yine de bağlan",
    cancel: "İptal",
    checking: "Sunucu kontrol ediliyor…",
    opening: "Açılıyor…",
    edit: "Düzenle",
    remove: "Kaldır",
    confirmRemove: "Kaldırılsın mı?",
    localTitle: "Bu bilgisayarda",
    localText: "Yalnızca size ait, bu bilgisayarda saklanan bir Whispmind alanı. Sunucu veya bağlantı gerekmez.",
    openLocal: "Aç",
    startingLocal: "Başlatılıyor…",
    loading: "Yükleniyor…",
    connectingTo: "Bağlanılıyor: {name}…",
    startingLocalSpace: "Bu bilgisayardaki alanınız başlatılıyor…",
    slowHint: "Biraz daha…",
    chooseAnother: "Başka bir sunucu seç",
    stuckHint: "Hiçbir şey açılmıyorsa: Sunucu kapalı veya erişilemez olabilir ya da bu cihaz sunucunun HTTPS sertifikasına güvenmiyor olabilir.",
    stuckAuthorityHint: "Hiçbir şey açılmıyorsa: Whispmind sertifikayı veren sertifika yetkilisini tanımadığı için bu cihaz da sunucunun HTTPS sertifikasına güvenmiyor olabilir. Bu yetkilinin sertifikası cihazda henüz yüklü değilse Android ayarlarından “CA sertifikası” olarak yükleyin, sonra buraya dönüp sunucuyu yeniden seçin. Zaten yüklüyse sunucu kapalı veya erişilemez olabilir.",
    err_local: "Yerel alan başlatılamadı. Ayrıntılar uygulamanın klasöründeki server.log dosyasında.",
    neverOpened: "hiç açılmadı",
    moved: "Bu adres şuraya yönlendiriyor: {url}. Yalnızca bu sizin sunucunuzsa bağlanın.",
    insecure: "Bu sunucu HTTPS kullanmıyor: Parolanız ağ üzerinden şifrelenmeden gönderilir.",
    unverified: "Whispmind bu sunucunun HTTPS sertifikasını doğrulayamadı. Sertifika kendi sertifika yetkilinizden geliyorsa önce o yetkilinin sertifikasını bu cihaza yükleyin: Android sertifikayı sunucu her açıldığında kontrol eder ve güvenmediği hiçbir şeyi açmaz.",
    err_invalid_url: "Bu adres geçerli değil. Örnek: notes.example.org",
    err_unreachable: "Bu sunucuya ulaşılamıyor. Adresi ve bağlantınızı kontrol edin.",
    err_timeout: "Sunucu yanıt vermiyor (zaman aşımı).",
    localNetworkHint: "Sunucu ev ağınızdaysa: Android 17'den itibaren Whispmind ona ancak yakındaki cihazlara erişim izni varsa ulaşabilir (Android ayarları, Uygulamalar, Whispmind, İzinler).",
    err_tls: "Bu sunucunun HTTPS sertifikası geçerli değil.",
    err_not_whispmind: "Bu adreste yanıt veren bir şey var ama Whispmind değil.",
    err_save_failed: "Sunucu yanıt veriyor ama bu cihaza kaydedilemedi.",
    err_unknown: "Beklenmeyen bir hata oluştu.",
  },
  ar: {
    tagline: "افتح خادم Whispmind الخاص بك، أو مساحة على هذا الحاسوب.",
    taglineServersOnly: "افتح خادم Whispmind الخاص بك.",
    yourServers: "خوادمك",
    addServer: "إضافة خادم",
    editServer: "تعديل الخادم",
    address: "عنوان الخادم",
    name: "الاسم (اختياري)",
    namePlaceholder: "المنزل، العمل…",
    connect: "اتصال",
    save: "حفظ",
    connectAnyway: "الاتصال على أي حال",
    cancel: "إلغاء",
    checking: "جارٍ التحقق من الخادم…",
    opening: "جارٍ الفتح…",
    edit: "تعديل",
    remove: "إزالة",
    confirmRemove: "هل تريد الإزالة؟",
    localTitle: "على هذا الحاسوب",
    localText: "مساحة Whispmind خاصة بك وحدك، محفوظة على هذا الحاسوب. لا حاجة إلى خادم أو اتصال.",
    openLocal: "فتح",
    startingLocal: "جارٍ البدء…",
    loading: "جارٍ التحميل…",
    connectingTo: "جارٍ الاتصال مع {name}…",
    startingLocalSpace: "جارٍ بدء مساحتك على هذا الحاسوب…",
    slowHint: "لحظات أخرى…",
    chooseAnother: "اختيار خادم آخر",
    stuckHint: "إن لم يُفتح شيء: فقد يكون الخادم متوقفًا أو يتعذّر الوصول إليه، أو لا يثق هذا الجهاز بشهادة HTTPS الخاصة به.",
    stuckAuthorityHint: "إن لم يُفتح شيء: فقد لا يثق هذا الجهاز بشهادة HTTPS الخاصة بالخادم، لأن Whispmind لا يعرف جهة إصدار الشهادات التي أصدرتها. إن لم تكن شهادة هذه الجهة مثبّتة على الجهاز بعد، فثبّتها بصفة «شهادة CA» في إعدادات Android، ثم عد إلى هنا واختر الخادم من جديد. وإن كانت مثبّتة، فقد يكون الخادم متوقفًا أو يتعذّر الوصول إليه.",
    err_local: "تعذّر بدء المساحة المحلية. التفاصيل في ملف server.log في مجلد التطبيق.",
    neverOpened: "لم يُفتح قط",
    moved: "يؤدي هذا العنوان إلى {url}. لا تتصل به إلا إن كان ذلك خادمك.",
    insecure: "لا يستخدم هذا الخادم HTTPS: ستُرسل كلمة مرورك عبر الشبكة دون تشفير.",
    unverified: "تعذّر على Whispmind تأكيد شهادة HTTPS الخاصة بهذا الخادم. إن كانت صادرة عن جهة إصدار شهادات خاصة بك، فثبّت شهادة تلك الجهة على هذا الجهاز أولًا: يتحقق Android من الشهادة كلما فُتح الخادم، ولا يفتح شيئًا لا يثق به.",
    err_invalid_url: "هذا العنوان غير صالح. مثال: notes.example.org",
    err_unreachable: "يتعذّر الوصول إلى هذا الخادم. تحقق من العنوان ومن اتصالك.",
    err_timeout: "لا يستجيب الخادم (انتهت المهلة).",
    localNetworkHint: "إن كان الخادم على شبكة منزلك: ابتداءً من Android 17 لا يصل Whispmind إليه إلا إذا سُمح له بالوصول إلى الأجهزة القريبة (إعدادات Android، التطبيقات، Whispmind، الأذونات).",
    err_tls: "شهادة HTTPS الخاصة بهذا الخادم غير صالحة.",
    err_not_whispmind: "يوجد ما يستجيب في هذا العنوان، لكنه ليس Whispmind.",
    err_save_failed: "يستجيب الخادم، لكن تعذّر حفظه على هذا الجهاز.",
    err_unknown: "حدث خطأ غير متوقع.",
  },
};

/** "fr-FR" → "fr", or English when the launcher doesn't speak that language. */
const pickLang = (code) => {
  const short = String(code ?? "")
    .toLowerCase()
    .split(/[-_]/)[0];
  return TEXT[short] ? short : "en";
};

// Until the app says which language to use, follow the system's, so the first words shown are right.
let lang = pickLang(navigator.language);
// An iPhone or iPad has a few texts of its own (ios.js).
const t = (key, vars = {}) => (window.whispmindTexts?.[lang]?.[key] ?? TEXT[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

const $ = (id) => document.getElementById(id);
const form = $("add-form");
const urlInput = $("url");
const nameInput = $("name");
const connectBtn = $("connect");
const cancelBtn = $("cancel");
const message = $("message");

/**
 * The address the user was warned about (another host than the one typed, no HTTPS, or a certificate not confirmed), so
 * the second click goes through.
 */
let acceptedAnyway = null;
/** The profile being edited, if any. */
let editing = null;
/** Whether the app has its own space on this computer. Android, for one, has none. */
let localAvailable = true;

function translate() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll("[data-t-placeholder]")) el.placeholder = t(el.dataset.tPlaceholder);
}

function say(text, kind = "") {
  message.textContent = text;
  message.className = kind;
  message.hidden = !text;
}

function errorText(e) {
  const code = typeof e === "object" && e && "code" in e ? e.code : "unknown";
  const text = TEXT[lang][`err_${code}`] ? t(`err_${code}`) : t("err_unknown");
  // On an iPhone, and from Android 17 on, a server on the home network stays silent until the app may reach it.
  return !localAvailable && (code === "timeout" || code === "unreachable") ? `${text} ${t("localNetworkHint")}` : text;
}

const splash = $("splash");
const splashHint = $("splash-hint");
const splashCancel = $("splash-cancel");
let splashTimers = [];

/**
 * Shows the loading screen. `server`: the one that is opening, if any. If it takes long, the likely reasons are named
 * and the way back to the picker is offered.
 */
function showSplash(text, server = null) {
  for (const id of splashTimers) clearTimeout(id);
  $("splash-text").textContent = text;
  splashHint.hidden = true;
  splashCancel.hidden = true;
  $("app").hidden = true;
  splash.hidden = false;
  splashTimers = [
    setTimeout(() => {
      splashHint.textContent = t("slowHint");
      splashHint.hidden = false;
    }, 4000),
  ];
  if (!server) return;
  splashTimers.push(
    setTimeout(() => {
      // The web view of a phone shows no error of its own when it refuses a certificate: this is all that is said then.
      // When the app didn't know the certificate's authority as the server was saved, the device may not either.
      splashHint.textContent = t(server.unknownAuthority ? "stuckAuthorityHint" : "stuckHint");
      splashHint.hidden = false;
      splashCancel.hidden = false;
    }, 8000),
  );
}

/** Hides the loading screen and shows the picker. */
function showPicker() {
  for (const id of splashTimers) clearTimeout(id);
  splashTimers = [];
  splash.hidden = true;
  $("app").hidden = false;
}

// The window is already loading the server: going to the picker stops that.
splashCancel.addEventListener("click", () => location.replace("index.html?choose=1"));

function busy(on, label) {
  connectBtn.disabled = on;
  urlInput.disabled = on;
  nameInput.disabled = on;
  if (label) say(label);
}

function resetForm() {
  editing = null;
  acceptedAnyway = null;
  form.reset();
  $("add-title").textContent = t("addServer");
  connectBtn.textContent = t("connect");
  cancelBtn.hidden = true;
  say("");
}

function formatDate(ms) {
  return new Date(ms).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });
}

function render(state) {
  const list = $("servers");
  list.replaceChildren();
  $("servers-section").hidden = state.profiles.length === 0;
  for (const p of state.profiles) {
    const li = document.createElement("li");

    const open = document.createElement("button");
    open.className = "open";
    open.type = "button";
    const name = document.createElement("strong");
    name.textContent = p.name;
    const meta = document.createElement("span");
    const host = p.url.replace(/^https:\/\//, "");
    const details = [host];
    details.push(p.lastUsedAt ? formatDate(p.lastUsedAt) : t("neverOpened"));
    meta.textContent = details.join(" · ");
    open.append(name, meta);
    open.addEventListener("click", () => openServer(p));

    const edit = document.createElement("button");
    edit.className = "icon";
    edit.type = "button";
    edit.textContent = t("edit");
    edit.addEventListener("click", () => {
      editing = p;
      acceptedAnyway = null;
      urlInput.value = p.url;
      nameInput.value = p.name;
      $("add-title").textContent = t("editServer");
      connectBtn.textContent = t("save");
      cancelBtn.hidden = false;
      say("");
      urlInput.focus();
    });

    const remove = document.createElement("button");
    remove.className = "icon";
    remove.type = "button";
    remove.textContent = t("remove");
    let armed = null;
    remove.addEventListener("click", async () => {
      if (!armed) {
        remove.textContent = t("confirmRemove");
        armed = setTimeout(() => {
          armed = null;
          remove.textContent = t("remove");
        }, 3000);
        return;
      }
      clearTimeout(armed);
      await invoke("remove_server", { id: p.id });
      if (editing?.id === p.id) resetForm();
      await refresh();
    });

    li.append(open, edit, remove);
    list.append(li);
  }
}

async function refresh() {
  const state = await invoke("launcher_state");
  render(state);
  return state;
}

async function openServer(server) {
  busy(true, t("opening"));
  showSplash(t("connectingTo", { name: server.name }), server);
  try {
    await invoke("open_server", { id: server.id });
  } catch (e) {
    showPicker();
    busy(false);
    say(errorText(e), "error");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = urlInput.value;
  busy(true, t("checking"));
  try {
    const checked = await invoke("check_server", { url });
    const notices = [];
    if (checked.moved) notices.push(t("moved", { url: checked.url }));
    if (checked.insecure) notices.push(t("insecure"));
    if (checked.unverified) notices.push(t("unverified"));
    if (notices.length > 0 && acceptedAnyway !== checked.url) {
      acceptedAnyway = checked.url;
      busy(false);
      say(notices.join(" "), "warn");
      connectBtn.textContent = t("connectAnyway");
      return;
    }
    const wasEditing = editing;
    // Editing a server's address saves it as a new server: forget the old one.
    const profile = await invoke("add_server", { url: checked.url, name: nameInput.value });
    if (wasEditing && wasEditing.id !== profile.id) await invoke("remove_server", { id: wasEditing.id });
    if (wasEditing) {
      resetForm();
      busy(false);
      await refresh();
      return;
    }
    await openServer(profile);
  } catch (e) {
    busy(false);
    say(errorText(e), "error");
  }
});

urlInput.addEventListener("input", () => {
  acceptedAnyway = null;
  connectBtn.textContent = editing ? t("save") : t("connect");
  if (message.className !== "") say("");
});

cancelBtn.addEventListener("click", resetForm);

const localBtn = $("open-local");
const localMessage = $("local-message");

async function openLocal() {
  localBtn.disabled = true;
  localBtn.textContent = t("startingLocal");
  localMessage.hidden = true;
  // No server to go back from: the app opens the local space by itself once its server has started.
  showSplash(t("startingLocalSpace"));
  try {
    await invoke("open_local");
  } catch (e) {
    console.error(e);
    localBtn.disabled = false;
    localBtn.textContent = t("openLocal");
    localMessage.textContent = t("err_local");
    localMessage.hidden = false;
    showPicker();
  }
}

localBtn.addEventListener("click", openLocal);

async function start() {
  showSplash(t("loading"));
  const state = await invoke("launcher_state");
  lang = pickLang(state.lang);
  localAvailable = state.localAvailable;
  if (!localAvailable) $("tagline").dataset.t = "taglineServersOnly";
  translate();
  $("version").textContent = `Whispmind ${state.version}`;
  $("local-section").hidden = !localAvailable;
  // Going back from a server (the system's back button or gesture) leads here: show the list instead of reopening it.
  const back = performance.getEntriesByType("navigation")[0]?.type === "back_forward";
  const choose = back || new URLSearchParams(location.search).has("choose");
  // Reopen the last server, or the local space, at start without showing the picker.
  if (!choose && state.last === "local" && localAvailable) {
    await openLocal();
    return;
  }
  const last = !choose && state.profiles.find((p) => p.id === state.last);
  if (last) {
    showSplash(t("connectingTo", { name: last.name }), last);
    try {
      await invoke("open_server", { id: last.id });
      return;
    } catch {
      // Fall through to the picker.
    }
  }
  render(state);
  showPicker();
  if (state.profiles.length === 0) urlInput.focus();
}

start().catch((e) => {
  for (const id of splashTimers) clearTimeout(id);
  document.body.textContent = String(e);
});

// The last thing here: old-browser.js says that the web view is too old where this wasn't reached.
document.documentElement.dataset.started = "";
