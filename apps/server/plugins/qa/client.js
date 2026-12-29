// "qa" plugin, browser side: the "/test run" block. In turn it picks (or creates) the test databases, starts a run
// (some suites, priorities and products), then shows the run as a grid: a line per case, a column per product, and in
// each cell the result, changed with a click (or the keys 1 to 5).

/** Where a number stands with its word, the wording fits any number ("Cases: 1"): these texts have no plural forms. */
export const TEXTS = {
  en: {
    title: "Test run",
    intro: "Test cases, runs and results are kept in four databases: cases, products, runs and results. Create them once, then start as many runs as you like.",
    create: "Create the test databases here",
    creating: "Creating the databases…",
    useSet: "Use these databases",
    existing: "Or use databases created before:",
    choose: "Choose…",
    notSetUp: "This test run isn't set up yet.",
    signIn: "Sign in to see this test run.",
    loading: "Loading…",
    newRun: "New run",
    runName: "Name",
    runDefault: "Run of {date}",
    version: "Version / build",
    suites: "Suites",
    priorities: "Priorities",
    products: "Products",
    all: "all: ∅",
    noProducts: "No product: one result per case. Add products (PC, Xbox…) to run the same cases on each.",
    count: "Cases: {cases} × products: {products} = results: {results}",
    countPlain: "Cases: {cases}",
    start: "Start the run",
    starting: "Creating the results…",
    noCases: "No test case yet: add some to the \"Test cases\" database, with their steps in the page of each case.",
    openCases: "Test cases",
    openProducts: "Products",
    openRuns: "All runs",
    openResults: "Results",
    reopen: "Or continue a run:",
    otherSet: "Other databases",
    case: "Case",
    open: "In progress",
    done: "Done",
    finish: "Finish the run",
    reopenRun: "Open again",
    refresh: "Refresh",
    sync: "Add new cases",
    synced: "Results added: {n}.",
    syncedNone: "No new case in this run's scope.",
    another: "Start another run here",
    confirmAnother: "Start another run in this block? This one stays in the \"Test runs\" database.",
    show: "Show",
    showAll: "All cases",
    showUntested: "Untested",
    showProblems: "Failed or blocked",
    progress: "{done} / {total} tested",
    passRate: "{rate} % passed",
    comment: "Comment",
    bug: "Bug link",
    ticket: "Azure DevOps ticket",
    ticketLink: "Or a link to the ticket (optional)",
    openTicket: "Open ticket #{id}",
    testedBy: "{name}, {when}",
    deleted: "deleted case",
    gone: "This run no longer exists.",
    readOnly: "You can see this run but not record results.",
    nothing: "Nothing to show with this filter.",
    keys: "Keys 1 to 5 choose a status, Esc closes.",
    s_untested: "Untested",
    s_passed: "Passed",
    s_failed: "Failed",
    s_blocked: "Blocked",
    s_skipped: "Skipped",
  },
  fr: {
    title: "Test run",
    intro: "Les cas de test, les runs et les résultats sont rangés dans quatre bases : cas, produits, runs et résultats. Créez-les une fois, puis lancez autant de runs que vous voulez.",
    create: "Créer les bases de test ici",
    creating: "Création des bases…",
    useSet: "Utiliser ces bases",
    existing: "Ou utiliser des bases créées avant :",
    choose: "Choisir…",
    notSetUp: "Ce test run n'est pas encore configuré.",
    signIn: "Connectez-vous pour voir ce test run.",
    loading: "Chargement…",
    newRun: "Nouveau run",
    runName: "Nom",
    runDefault: "Run du {date}",
    version: "Version / build",
    suites: "Suites",
    priorities: "Priorités",
    products: "Produits",
    all: "toutes : ∅",
    noProducts: "Aucun produit : un résultat par cas. Ajoutez des produits (PC, Xbox…) pour dérouler les mêmes cas sur chacun.",
    count: "Cas : {cases} × produits : {products} = résultats : {results}",
    countPlain: "Cas : {cases}",
    start: "Lancer le run",
    starting: "Création des résultats…",
    noCases: "Pas encore de cas de test : ajoutez-en dans la base « Cas de test », avec les étapes dans la page de chaque cas.",
    openCases: "Cas de test",
    openProducts: "Produits",
    openRuns: "Tous les runs",
    openResults: "Résultats",
    reopen: "Ou reprendre un run :",
    otherSet: "Autres bases",
    case: "Cas",
    open: "En cours",
    done: "Terminé",
    finish: "Terminer le run",
    reopenRun: "Rouvrir",
    refresh: "Actualiser",
    sync: "Ajouter les nouveaux cas",
    synced: "Résultats ajoutés : {n}.",
    syncedNone: "Aucun nouveau cas dans le périmètre de ce run.",
    another: "Lancer un autre run ici",
    confirmAnother: "Lancer un autre run dans ce bloc ? Celui-ci reste dans la base « Test runs ».",
    show: "Afficher",
    showAll: "Tous les cas",
    showUntested: "Non testés",
    showProblems: "Échoués ou bloqués",
    progress: "{done} / {total} testés",
    passRate: "{rate} % réussis",
    comment: "Commentaire",
    bug: "Lien vers le bug",
    ticket: "Ticket Azure DevOps",
    ticketLink: "Ou un lien vers le ticket (facultatif)",
    openTicket: "Ouvrir le ticket n° {id}",
    testedBy: "{name}, {when}",
    deleted: "cas supprimé",
    gone: "Ce run n'existe plus.",
    readOnly: "Vous pouvez voir ce run mais pas noter de résultats.",
    nothing: "Rien à afficher avec ce filtre.",
    keys: "Les touches 1 à 5 choisissent un statut, Échap ferme.",
    s_untested: "Non testé",
    s_passed: "Réussi",
    s_failed: "Échoué",
    s_blocked: "Bloqué",
    s_skipped: "Ignoré",
  },
  de: {
    title: "Testlauf",
    intro:
      "Testfälle, Testläufe und Ergebnisse liegen in vier Datenbanken: Testfälle, Produkte, Testläufe und Ergebnisse. Erstelle sie einmal und starte dann beliebig viele Testläufe.",
    create: "Test-Datenbanken hier erstellen",
    creating: "Datenbanken werden erstellt…",
    useSet: "Diese Datenbanken verwenden",
    existing: "Oder früher erstellte Datenbanken verwenden:",
    choose: "Auswählen…",
    notSetUp: "Dieser Testlauf ist noch nicht eingerichtet.",
    signIn: "Melde dich an, um diesen Testlauf zu sehen.",
    loading: "Wird geladen…",
    newRun: "Neuer Testlauf",
    runName: "Name",
    runDefault: "Testlauf vom {date}",
    version: "Version / Build",
    suites: "Testgruppen",
    priorities: "Prioritäten",
    products: "Produkte",
    all: "alle: ∅",
    noProducts: "Kein Produkt: ein Ergebnis pro Testfall. Füge Produkte hinzu (PC, Xbox…), um dieselben Testfälle auf jedem auszuführen.",
    count: "Testfälle: {cases} × Produkte: {products} = Ergebnisse: {results}",
    countPlain: "Testfälle: {cases}",
    start: "Testlauf starten",
    starting: "Ergebnisse werden erstellt…",
    noCases: "Noch kein Testfall: Füge welche zur Datenbank „Testfälle“ hinzu, mit den Schritten auf der Seite des Testfalls.",
    openCases: "Testfälle",
    openProducts: "Produkte",
    openRuns: "Alle Testläufe",
    openResults: "Ergebnisse",
    reopen: "Oder einen Testlauf fortsetzen:",
    otherSet: "Andere Datenbanken",
    case: "Testfall",
    open: "Läuft",
    done: "Abgeschlossen",
    finish: "Testlauf abschließen",
    reopenRun: "Wieder öffnen",
    refresh: "Aktualisieren",
    sync: "Neue Testfälle",
    synced: "Hinzugefügte Ergebnisse: {n}.",
    syncedNone: "Kein neuer Testfall, der zu diesem Testlauf gehört.",
    another: "Hier einen weiteren Testlauf starten",
    confirmAnother: "In diesem Block einen weiteren Testlauf starten? Dieser bleibt in der Datenbank „Testläufe“.",
    show: "Anzeigen",
    showAll: "Alle Testfälle",
    showUntested: "Nicht getestet",
    showProblems: "Fehlgeschlagen oder blockiert",
    progress: "{done} von {total} getestet",
    passRate: "{rate} % bestanden",
    comment: "Kommentar",
    bug: "Link zum Fehler",
    ticket: "Azure-DevOps-Ticket",
    ticketLink: "Oder ein Link zum Ticket (optional)",
    openTicket: "Ticket #{id} öffnen",
    testedBy: "{name}, {when}",
    deleted: "gelöschter Testfall",
    gone: "Diesen Testlauf gibt es nicht mehr.",
    readOnly: "Du kannst diesen Testlauf sehen, aber keine Ergebnisse eintragen.",
    nothing: "Mit diesem Filter gibt es nichts anzuzeigen.",
    keys: "Die Tasten 1 bis 5 wählen einen Status, Esc schließt.",
    s_untested: "Nicht getestet",
    s_passed: "Bestanden",
    s_failed: "Fehlgeschlagen",
    s_blocked: "Blockiert",
    s_skipped: "Übersprungen",
  },
  es: {
    title: "Ronda de pruebas",
    intro:
      "Los casos, las rondas y los resultados se guardan en cuatro bases de datos: casos, productos, rondas y resultados. Créalas una vez y empieza después todas las rondas que quieras.",
    create: "Crear aquí las bases de datos de pruebas",
    creating: "Creando las bases de datos…",
    useSet: "Usar estas bases de datos",
    existing: "O usar bases de datos creadas antes:",
    choose: "Elegir…",
    notSetUp: "Esta ronda de pruebas aún no está configurada.",
    signIn: "Inicia sesión para ver esta ronda de pruebas.",
    loading: "Cargando…",
    newRun: "Nueva ronda",
    runName: "Nombre",
    runDefault: "Ronda del {date}",
    version: "Versión / build",
    suites: "Grupos de pruebas",
    priorities: "Prioridades",
    products: "Productos",
    all: "todos: ∅",
    noProducts: "Sin productos: un resultado por caso. Añade productos (PC, Xbox…) para ejecutar los mismos casos en cada uno.",
    count: "Casos: {cases} × productos: {products} = resultados: {results}",
    countPlain: "Casos: {cases}",
    start: "Empezar la ronda",
    starting: "Creando los resultados…",
    noCases: "Aún no hay casos de prueba: añade algunos a la base de datos «Casos de prueba», con sus pasos en la página de cada caso.",
    openCases: "Casos de prueba",
    openProducts: "Productos",
    openRuns: "Todas las rondas",
    openResults: "Resultados",
    reopen: "O continuar una ronda:",
    otherSet: "Otras bases de datos",
    case: "Caso",
    open: "En curso",
    done: "Terminada",
    finish: "Terminar la ronda",
    reopenRun: "Volver a abrir",
    refresh: "Actualizar",
    sync: "Añadir los casos nuevos",
    synced: "Resultados añadidos: {n}.",
    syncedNone: "No hay casos nuevos para esta ronda.",
    another: "Empezar otra ronda aquí",
    confirmAnother: "¿Empezar otra ronda en este bloque? Esta se conserva en la base de datos «Rondas de pruebas».",
    show: "Mostrar",
    showAll: "Todos los casos",
    showUntested: "Sin probar",
    showProblems: "Fallidos o bloqueados",
    progress: "{done} de {total} probados",
    passRate: "{rate} % superados",
    comment: "Comentario",
    bug: "Enlace al error",
    ticket: "Ticket de Azure DevOps",
    ticketLink: "O un enlace al ticket (opcional)",
    openTicket: "Abrir el ticket n.º {id}",
    testedBy: "{name}, {when}",
    deleted: "caso eliminado",
    gone: "Esta ronda ya no existe.",
    readOnly: "Puedes ver esta ronda, pero no anotar resultados.",
    nothing: "No hay nada que mostrar con este filtro.",
    keys: "Las teclas 1 a 5 eligen un estado, Esc cierra.",
    s_untested: "Sin probar",
    s_passed: "Superado",
    s_failed: "Fallido",
    s_blocked: "Bloqueado",
    s_skipped: "Omitido",
  },
  it: {
    title: "Sessione di test",
    intro:
      "Casi, sessioni e risultati sono conservati in quattro database: casi, prodotti, sessioni e risultati. Creali una volta, poi avvia tutte le sessioni che vuoi.",
    create: "Crea qui i database dei test",
    creating: "Creazione dei database…",
    useSet: "Usa questi database",
    existing: "Oppure usa database creati in precedenza:",
    choose: "Scegli…",
    notSetUp: "Questa sessione di test non è ancora configurata.",
    signIn: "Accedi per vedere questa sessione di test.",
    loading: "Caricamento…",
    newRun: "Nuova sessione",
    runName: "Nome",
    runDefault: "Sessione del {date}",
    version: "Versione / build",
    suites: "Gruppi di test",
    priorities: "Priorità",
    products: "Prodotti",
    all: "tutti: ∅",
    noProducts: "Nessun prodotto: un risultato per caso. Aggiungi prodotti (PC, Xbox…) per eseguire gli stessi casi su ciascuno.",
    count: "Casi: {cases} × prodotti: {products} = risultati: {results}",
    countPlain: "Casi: {cases}",
    start: "Avvia la sessione",
    starting: "Creazione dei risultati…",
    noCases: "Ancora nessun caso di test: aggiungine al database «Casi di test», con i passaggi nella pagina di ogni caso.",
    openCases: "Casi di test",
    openProducts: "Prodotti",
    openRuns: "Tutte le sessioni",
    openResults: "Risultati",
    reopen: "Oppure continua una sessione:",
    otherSet: "Altri database",
    case: "Caso",
    open: "In corso",
    done: "Terminata",
    finish: "Termina la sessione",
    reopenRun: "Riapri",
    refresh: "Aggiorna",
    sync: "Aggiungi i nuovi casi",
    synced: "Risultati aggiunti: {n}.",
    syncedNone: "Nessun nuovo caso per questa sessione.",
    another: "Avvia qui un'altra sessione",
    confirmAnother: "Avviare un'altra sessione in questo blocco? Questa resta nel database «Sessioni di test».",
    show: "Mostra",
    showAll: "Tutti i casi",
    showUntested: "Non testati",
    showProblems: "Falliti o bloccati",
    progress: "{done} di {total} testati",
    passRate: "{rate} % superati",
    comment: "Commento",
    bug: "Link al bug",
    ticket: "Ticket di Azure DevOps",
    ticketLink: "Oppure un link al ticket (facoltativo)",
    openTicket: "Apri il ticket n. {id}",
    testedBy: "{name}, {when}",
    deleted: "caso eliminato",
    gone: "Questa sessione non esiste più.",
    readOnly: "Puoi vedere questa sessione, ma non registrare risultati.",
    nothing: "Niente da mostrare con questo filtro.",
    keys: "I tasti da 1 a 5 scelgono uno stato, Esc chiude.",
    s_untested: "Non testato",
    s_passed: "Superato",
    s_failed: "Fallito",
    s_blocked: "Bloccato",
    s_skipped: "Saltato",
  },
  tr: {
    title: "Test turu",
    intro:
      "Test durumları, turlar ve sonuçlar dört veritabanında tutulur: test durumları, ürünler, turlar ve sonuçlar. Bunları bir kez oluşturun, sonra istediğiniz kadar tur başlatın.",
    create: "Test veritabanlarını burada oluştur",
    creating: "Veritabanları oluşturuluyor…",
    useSet: "Bu veritabanlarını kullan",
    existing: "Ya da daha önce oluşturulan veritabanlarını kullanın:",
    choose: "Seç…",
    notSetUp: "Bu test turu henüz ayarlanmadı.",
    signIn: "Bu test turunu görmek için oturum açın.",
    loading: "Yükleniyor…",
    newRun: "Yeni tur",
    runName: "Ad",
    runDefault: "Tur: {date}",
    version: "Sürüm / derleme",
    suites: "Test grupları",
    priorities: "Öncelikler",
    products: "Ürünler",
    all: "tümü: ∅",
    noProducts: "Ürün yok: her test durumu için bir sonuç. Aynı test durumlarını her birinde çalıştırmak için ürün ekleyin (PC, Xbox…).",
    count: "{cases} test durumu × {products} = {results} sonuç",
    countPlain: "{cases} test durumu",
    start: "Turu başlat",
    starting: "Sonuçlar oluşturuluyor…",
    noCases: "Henüz test durumu yok: “Test durumları” veritabanına ekleyin; adımlarını her test durumunun sayfasına yazın.",
    openCases: "Test durumları",
    openProducts: "Ürünler",
    openRuns: "Tüm turlar",
    openResults: "Sonuçlar",
    reopen: "Ya da bir tura devam edin:",
    otherSet: "Diğer veritabanları",
    case: "Test durumu",
    open: "Devam ediyor",
    done: "Tamamlandı",
    finish: "Turu tamamla",
    reopenRun: "Yeniden aç",
    refresh: "Yenile",
    sync: "Yeni test durumlarını ekle",
    synced: "{n} sonuç eklendi.",
    syncedNone: "Bu tura eklenecek yeni test durumu yok.",
    another: "Burada başka bir tur başlat",
    confirmAnother: "Bu blokta başka bir tur başlatılsın mı? Bu tur “Test turları” veritabanında kalır.",
    show: "Göster",
    showAll: "Tüm test durumları",
    showUntested: "Test edilmedi",
    showProblems: "Başarısız veya engellendi",
    progress: "{done}/{total} test edildi",
    passRate: "%{rate} başarılı",
    comment: "Yorum",
    bug: "Hata bağlantısı",
    ticket: "Azure DevOps kaydı",
    ticketLink: "Ya da kayda bir bağlantı (isteğe bağlı)",
    openTicket: "#{id} numaralı kaydı aç",
    testedBy: "{name}, {when}",
    deleted: "silinen test durumu",
    gone: "Bu tur artık yok.",
    readOnly: "Bu turu görebilirsiniz ama sonuç kaydedemezsiniz.",
    nothing: "Bu filtreyle gösterilecek bir şey yok.",
    keys: "1–5 tuşları durum seçer, Esc kapatır.",
    s_untested: "Test edilmedi",
    s_passed: "Başarılı",
    s_failed: "Başarısız",
    s_blocked: "Engellendi",
    s_skipped: "Atlandı",
  },
  ar: {
    title: "جولة اختبار",
    intro: "تُحفظ حالات الاختبار والجولات والنتائج في أربع قواعد بيانات: الحالات والمنتجات والجولات والنتائج. أنشئها مرة واحدة، ثم ابدأ ما شئت من الجولات.",
    create: "إنشاء قواعد بيانات الاختبار هنا",
    creating: "جارٍ إنشاء قواعد البيانات…",
    useSet: "استخدام قواعد البيانات هذه",
    existing: "أو استخدم قواعد بيانات أُنشئت من قبل:",
    choose: "اختيار…",
    notSetUp: "لم تُعدّ جولة الاختبار هذه بعد.",
    signIn: "سجّل الدخول لرؤية جولة الاختبار هذه.",
    loading: "جارٍ التحميل…",
    newRun: "جولة جديدة",
    runName: "الاسم",
    runDefault: "جولة {date}",
    version: "الإصدار",
    suites: "المجموعات",
    priorities: "الأولويات",
    products: "المنتجات",
    all: "الكل: ∅",
    noProducts: "لا منتجات: نتيجة واحدة لكل حالة. أضف منتجات (PC أو Xbox…) لاختبار الحالات نفسها على كل منها.",
    count: "الحالات: {cases} × المنتجات: {products} = النتائج: {results}",
    countPlain: "الحالات: {cases}",
    start: "بدء الجولة",
    starting: "جارٍ إنشاء النتائج…",
    noCases: "لا حالات اختبار بعد: أضف بعضها إلى قاعدة البيانات «حالات الاختبار»، واكتب الخطوات في صفحة كل حالة.",
    openCases: "حالات الاختبار",
    openProducts: "المنتجات",
    openRuns: "كل الجولات",
    openResults: "النتائج",
    reopen: "أو تابع جولة سابقة:",
    otherSet: "قواعد بيانات أخرى",
    case: "الحالة",
    open: "جارية",
    done: "منتهية",
    finish: "إنهاء الجولة",
    reopenRun: "إعادة الفتح",
    refresh: "تحديث",
    sync: "إضافة الحالات الجديدة",
    synced: "النتائج المضافة: {n}.",
    syncedNone: "لا حالات جديدة ضمن نطاق هذه الجولة.",
    another: "بدء جولة أخرى هنا",
    confirmAnother: "هل تريد بدء جولة أخرى في هذه الكتلة؟ تبقى هذه الجولة في قاعدة البيانات «جولات الاختبار».",
    show: "إظهار",
    showAll: "كل الحالات",
    showUntested: "غير المختبرة",
    showProblems: "الفاشلة أو المتعذّرة",
    progress: "اختُبر {done} من {total}",
    passRate: "نسبة النجاح: {rate}%",
    comment: "تعليق",
    bug: "رابط الخلل",
    ticket: "تذكرة Azure DevOps",
    ticketLink: "أو رابط إلى التذكرة (اختياري)",
    openTicket: "فتح التذكرة رقم {id}",
    testedBy: "{name}، {when}",
    deleted: "حالة محذوفة",
    gone: "لم تعد هذه الجولة موجودة.",
    readOnly: "يمكنك رؤية هذه الجولة، لكن لا يمكنك تسجيل النتائج.",
    nothing: "لا شيء يُعرض بهذا الفلتر.",
    keys: "المفاتيح من 1 إلى 5 لاختيار الحالة، وEsc للإغلاق.",
    s_untested: "لم تُختبر",
    s_passed: "ناجحة",
    s_failed: "فاشلة",
    s_blocked: "متعذّرة",
    s_skipped: "متخطاة",
  },
};

/** In the order of the keys 1 to 5. */
const STATUS_KEYS = ["passed", "failed", "blocked", "skipped", "untested"];
const STATUS_STYLE = {
  untested: { color: "var(--qa-untested)", bg: "rgba(107,114,128,.14)", icon: "○" },
  passed: { color: "var(--qa-passed)", bg: "rgba(22,163,74,.16)", icon: "✓" },
  failed: { color: "var(--qa-failed)", bg: "rgba(220,38,38,.16)", icon: "✗" },
  blocked: { color: "var(--qa-blocked)", bg: "rgba(234,88,12,.16)", icon: "⊘" },
  skipped: { color: "var(--qa-skipped)", bg: "rgba(120,113,108,.16)", icon: "↷" },
};
const BAR_COLORS = { passed: "#16a34a", failed: "#dc2626", blocked: "#ea580c", skipped: "#a8a29e", untested: "rgba(128,128,128,.22)" };
const OPTION_COLORS = {
  gray: "rgba(128,128,128,.2)",
  brown: "rgba(146,64,14,.18)",
  orange: "rgba(234,88,12,.18)",
  yellow: "rgba(202,138,4,.2)",
  green: "rgba(22,163,74,.18)",
  blue: "rgba(37,99,235,.18)",
  purple: "rgba(147,51,234,.18)",
  pink: "rgba(219,39,119,.18)",
  red: "rgba(220,38,38,.18)",
};

/** The colours of the statuses, light and dark: on their own tint, and on the page and the menu below it, a contrast of 4.5 to 1 at least. */
export const CSS = `
.qa-box, .qa-pop { --qa-untested: #565d69; --qa-passed: #166534; --qa-failed: #b91c1c; --qa-blocked: #b23a0a; --qa-skipped: #625c57; --qa-open: #1d4ed8; }
.dark :is(.qa-box, .qa-pop) { --qa-untested: #a3aab6; --qa-passed: #4ade80; --qa-failed: #fca5a5; --qa-blocked: #fdba74; --qa-skipped: #b5aea8; --qa-open: #93c5fd; }
.qa-box { border: 1px solid rgba(128,128,128,.3); border-radius: 8px; padding: 12px 14px; font-size: 14px; }
.qa-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.qa-title { font-weight: 600; font-size: 15px; }
.qa-sub { font-size: 12px; opacity: .65; }
.qa-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: rgba(37,99,235,.16); color: var(--qa-open); }
.qa-badge.done { background: rgba(22,163,74,.16); color: var(--qa-passed); }
.qa-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin: 12px 0; }
.qa-grid label, .qa-field { display: grid; gap: 4px; font-size: 12px; }
.qa-input { width: 100%; box-sizing: border-box; border: 1px solid rgba(128,128,128,.4); border-radius: 6px; padding: 6px 8px; font-size: 14px; background: transparent; color: inherit; font-family: inherit; }
.qa-input option { color: #111; }
.qa-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.qa-chip { border: 1px solid rgba(128,128,128,.35); background: transparent; color: inherit; border-radius: 999px; padding: 2px 10px; font-size: 13px; cursor: pointer; }
.qa-chip[aria-pressed="true"] { border-color: #2563eb; background: rgba(37,99,235,.14); }
.qa-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.qa-link { background: none; border: 0; padding: 0; color: #3b82f6; cursor: pointer; font-size: 12px; text-decoration: none; }
.qa-link:hover { text-decoration: underline; }
.qa-error { color: var(--qa-failed); font-size: 13px; margin-top: 8px; }
.qa-note { font-size: 13px; margin-top: 8px; opacity: .8; }
.qa-bar { display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: rgba(128,128,128,.15); margin: 10px 0 4px; }
.qa-stats { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; }
.qa-stats span { white-space: nowrap; }
.qa-scroll { overflow-x: auto; margin-top: 10px; border-top: 1px solid rgba(128,128,128,.18); }
.qa-matrix { display: grid; font-size: 13px; }
.qa-matrix > div { border-bottom: 1px solid rgba(128,128,128,.16); padding: 4px 6px; display: flex; align-items: center; min-width: 0; }
.qa-matrix .qa-th { font-weight: 500; font-size: 12px; opacity: .7; white-space: nowrap; }
.qa-matrix .qa-p { justify-content: center; }
@media (max-width: 640px) {
  .qa-matrix .qa-c { position: sticky; inset-inline-start: 0; z-index: 1; background: #fff; }
  .dark .qa-matrix .qa-c { background: #171717; }
}
.qa-matrix .qa-suite { grid-column: 1 / -1; font-weight: 600; font-size: 12px; padding-top: 12px; opacity: .85; }
.qa-box a.qa-case, .qa-box a.qa-link { color: inherit !important; text-decoration: none !important; }
.qa-box a.qa-link { color: #3b82f6 !important; }
.qa-box a.qa-case:hover, .qa-box a.qa-link:hover { text-decoration: underline !important; }
.qa-case { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qa-tag { font-size: 11px; padding: 0 6px; border-radius: 4px; margin-inline-start: 6px; white-space: nowrap; flex: none; }
.qa-products { display: grid; grid-template-columns: auto 1fr auto; gap: 4px 10px; align-items: center; font-size: 12px; margin-top: 8px; }
.qa-products .qa-bar { margin: 0; height: 6px; }
.qa-cell { display: inline-flex; white-space: nowrap; align-items: center; justify-content: center; gap: 4px; min-width: 84px; border: 0; border-radius: 5px; padding: 3px 6px; font-size: 12px; cursor: pointer; font-family: inherit; }
.qa-cell:disabled { cursor: default; }
.qa-dot { font-size: 11px; opacity: .85; }
.qa-box a.qa-ticket { font-size: 11px; color: var(--qa-failed) !important; margin-inline-start: 2px; white-space: nowrap; }
.qa-pop { position: fixed; z-index: 60; width: 280px; background: var(--qa-pop-bg, #fff); color: #111; border: 1px solid rgba(128,128,128,.35); border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.18); padding: 10px; font-size: 13px; }
.dark .qa-pop { --qa-pop-bg: #262626; color: #eee; }
.qa-pop .qa-cell { width: 100%; justify-content: flex-start; margin-bottom: 4px; font-size: 13px; padding: 5px 8px; }
.qa-pop .qa-cell[aria-pressed="true"] { outline: 2px solid currentColor; }
.qa-kbd { margin-inline-start: auto; font-size: 11px; opacity: .6; }
`;

export function activate(whispmind) {
  const { React } = whispmind;
  const { useEffect, useMemo, useRef, useState, useCallback } = React;
  const h = React.createElement;
  const { Button } = whispmind.ui;
  const T = TEXTS[whispmind.locale] ?? TEXTS.en;
  const fmt = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const message = (e) => (e instanceof Error ? e.message : String(e));
  const pageUrl = (id) => `/page/${id}`;
  const today = () => new Date().toLocaleDateString(whispmind.locale);
  const when = (iso) => new Date(iso).toLocaleString(whispmind.locale, { dateStyle: "short", timeStyle: "short" });

  if (!document.getElementById("whispmind-qa-css")) {
    const style = document.createElement("style");
    style.id = "whispmind-qa-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const Box = ({ children }) => h("div", { className: "qa-box", "data-qa": "" }, children);
  const Head = ({ children }) => h("div", { className: "qa-head" }, h("span", null, "🧪"), children);
  const ErrorText = ({ error }) => (error ? h("div", { className: "qa-error", role: "alert" }, error) : null);

  /** Chips to pick some values; none picked means all of them. */
  function Chips({ items, picked, onChange }) {
    return h(
      "div",
      { className: "qa-chips" },
      items.map((it) =>
        h(
          "button",
          {
            key: it.id,
            type: "button",
            className: "qa-chip",
            "aria-pressed": picked.includes(it.id),
            onClick: () => onChange(picked.includes(it.id) ? picked.filter((x) => x !== it.id) : [...picked, it.id]),
          },
          it.name ?? it.title,
        ),
      ),
    );
  }

  const DbLinks = ({ databases }) =>
    h(
      "div",
      { className: "qa-row", style: { gap: 12 } },
      h("a", { className: "qa-link", href: pageUrl(databases.cases) }, "🧪 ", T.openCases),
      h("a", { className: "qa-link", href: pageUrl(databases.products) }, "🎮 ", T.openProducts),
      h("a", { className: "qa-link", href: pageUrl(databases.runs) }, "🏃 ", T.openRuns),
      h("a", { className: "qa-link", href: pageUrl(databases.results) }, "✅ ", T.openResults),
    );

  // --- Step 1: the databases --------------------------------------------------------------------

  function Setup({ pageId, onPicked }) {
    const [sets, setSets] = useState(null);
    const [picked, setPicked] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    useEffect(() => {
      whispmind.api("/sets").then((r) => setSets(r.sets), (e) => setError(message(e)));
    }, []);
    async function create() {
      setBusy(true);
      setError(null);
      try {
        const { set } = await whispmind.api("/sets", { method: "POST", body: { pageId } });
        onPicked(set.id);
      } catch (e) {
        setError(message(e));
        setBusy(false);
      }
    }
    return h(
      Box,
      null,
      h(Head, null, h("span", { className: "qa-title" }, T.title)),
      h("p", { className: "qa-note", style: { margin: "6px 0 10px" } }, T.intro),
      pageId && h(Button, { type: "button", onClick: create, disabled: busy }, busy ? T.creating : T.create),
      sets?.length
        ? h(
            "div",
            { className: "qa-row" },
            h("span", { className: "qa-sub" }, T.existing),
            h(
              "select",
              { className: "qa-input", style: { width: "auto" }, value: picked, onChange: (e) => setPicked(e.target.value) },
              h("option", { value: "" }, T.choose),
              sets.map((s) => h("option", { key: s.id, value: s.id }, s.title)),
            ),
            h(Button, { type: "button", variant: "ghost", disabled: !picked, onClick: () => onPicked(picked) }, T.useSet),
          )
        : null,
      h(ErrorText, { error }),
    );
  }

  // --- Step 2: a new run ------------------------------------------------------------------------

  function NewRun({ setId, onStarted, onOtherSet }) {
    const [set, setSet] = useState(null);
    const [error, setError] = useState(null);
    const [title, setTitle] = useState(fmt(T.runDefault, { date: today() }));
    const [version, setVersion] = useState("");
    const [suites, setSuites] = useState([]);
    const [priorities, setPriorities] = useState([]);
    const [products, setProducts] = useState([]);
    const [busy, setBusy] = useState(false);
    const [resume, setResume] = useState("");
    useEffect(() => {
      whispmind.api(`/sets/${setId}`).then(
        (r) => {
          setSet(r.set);
          setProducts(r.set.products.map((p) => p.id));
        },
        (e) => setError(message(e)),
      );
    }, [setId]);
    if (!set) return h(Box, null, h(Head, null, h("span", { className: "qa-title" }, T.title)), error ? h(ErrorText, { error }) : h("div", { className: "qa-sub" }, T.loading), error && h("button", { type: "button", className: "qa-link", onClick: onOtherSet }, T.otherSet));
    const cases = set.cases.filter((c) => (!suites.length || suites.includes(c.suite)) && (!priorities.length || priorities.includes(c.priority)));
    const n = cases.length * Math.max(1, products.length);
    async function start(e) {
      e.preventDefault();
      setBusy(true);
      setError(null);
      try {
        const { run } = await whispmind.api(`/sets/${setId}/runs`, { method: "POST", body: { title, version, suites, priorities, products } });
        onStarted(run.run.id, { suites, priorities });
      } catch (err) {
        setError(message(err));
        setBusy(false);
      }
    }
    return h(
      Box,
      null,
      h(Head, null, h("span", { className: "qa-title" }, T.newRun)),
      h(DbLinks, { databases: set.databases }),
      !set.cases.length
        ? h("p", { className: "qa-note" }, T.noCases)
        : h(
            "form",
            { onSubmit: start },
            h(
              "div",
              { className: "qa-grid" },
              h("label", null, T.runName, h("input", { className: "qa-input", value: title, required: true, maxLength: 500, onChange: (e) => setTitle(e.target.value) })),
              h("label", null, T.version, h("input", { className: "qa-input", value: version, maxLength: 200, placeholder: "1.4.0", onChange: (e) => setVersion(e.target.value) })),
            ),
            set.suites.length > 0 &&
              h("div", { className: "qa-field", style: { marginBottom: 10 } }, h("span", null, T.suites, " ", h("span", { className: "qa-sub" }, `(${T.all})`)), h(Chips, { items: set.suites, picked: suites, onChange: setSuites })),
            h("div", { className: "qa-field", style: { marginBottom: 10 } }, h("span", null, T.priorities), h(Chips, { items: set.priorities, picked: priorities, onChange: setPriorities })),
            h(
              "div",
              { className: "qa-field" },
              h("span", null, T.products),
              set.products.length ? h(Chips, { items: set.products, picked: products, onChange: setProducts }) : h("span", { className: "qa-sub" }, T.noProducts),
            ),
            h(
              "div",
              { className: "qa-row" },
              h(Button, { type: "submit", disabled: busy || !cases.length || !title.trim() }, busy ? T.starting : T.start),
              h("span", { className: "qa-sub" }, products.length ? fmt(T.count, { cases: cases.length, products: products.length, results: n }) : fmt(T.countPlain, { cases: cases.length })),
            ),
          ),
      set.runs.length > 0 &&
        h(
          "div",
          { className: "qa-row" },
          h("span", { className: "qa-sub" }, T.reopen),
          h(
            "select",
            { className: "qa-input", style: { width: "auto" }, value: resume, onChange: (e) => setResume(e.target.value) },
            h("option", { value: "" }, T.choose),
            set.runs.map((r) => h("option", { key: r.id, value: r.id }, r.title || "—")),
          ),
          h(Button, { type: "button", variant: "ghost", disabled: !resume, onClick: () => onStarted(resume, null) }, whispmind.locale === "ar" ? "←" : "→"),
        ),
      h(ErrorText, { error }),
      h("div", { className: "qa-row" }, h("button", { type: "button", className: "qa-link", onClick: onOtherSet }, T.otherSet)),
    );
  }

  // --- Step 3: the run --------------------------------------------------------------------------

  function counts(results) {
    const c = { untested: 0, passed: 0, failed: 0, blocked: 0, skipped: 0 };
    for (const r of results) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }

  function Progress({ results, statuses, label }) {
    const c = counts(results);
    const total = results.length || 1;
    const tested = results.length - c.untested;
    const name = (k) => statuses.find((s) => s.id === k)?.name ?? T[`s_${k}`] ?? k;
    return h(
      "div",
      null,
      h(
        "div",
        { className: "qa-bar", role: "img", "aria-label": fmt(T.progress, { done: tested, total: results.length }) },
        ["passed", "failed", "blocked", "skipped", "untested"].map((k) => (c[k] ? h("div", { key: k, style: { width: `${(c[k] / total) * 100}%`, background: BAR_COLORS[k] } }) : null)),
      ),
      h(
        "div",
        { className: "qa-stats" },
        label && h("span", { style: { fontWeight: 600 } }, label),
        h("span", null, fmt(T.progress, { done: tested, total: results.length })),
        tested > 0 && h("span", null, fmt(T.passRate, { rate: Math.round((c.passed / Math.max(1, tested - c.skipped)) * 100) })),
        ["passed", "failed", "blocked", "skipped"].map((k) => (c[k] ? h("span", { key: k, style: { color: STATUS_STYLE[k].color } }, `${STATUS_STYLE[k].icon} ${c[k]} ${name(k)}`) : null)),
      ),
    );
  }

  /** One line per product: its name, a bar, how many results are in. */
  function ProductProgress({ products, results }) {
    return h(
      "div",
      { className: "qa-products" },
      products.flatMap((p) => {
        const mine = results.filter((r) => r.product === p.id);
        const c = counts(mine);
        const total = mine.length || 1;
        return [
          h("span", { key: `${p.id}-n`, style: { fontWeight: 500 } }, p.title),
          h(
            "div",
            { key: `${p.id}-b`, className: "qa-bar" },
            ["passed", "failed", "blocked", "skipped"].map((k) => (c[k] ? h("div", { key: k, style: { width: `${(c[k] / total) * 100}%`, background: BAR_COLORS[k] } }) : null)),
          ),
          h(
            "span",
            { key: `${p.id}-c`, className: "qa-sub", style: { whiteSpace: "nowrap" } },
            `${mine.length - c.untested}/${mine.length}`,
            c.failed ? h("span", { style: { color: STATUS_STYLE.failed.color, marginInlineStart: 6 } }, `${STATUS_STYLE.failed.icon} ${c.failed}`) : null,
            c.blocked ? h("span", { style: { color: STATUS_STYLE.blocked.color, marginInlineStart: 6 } }, `${STATUS_STYLE.blocked.icon} ${c.blocked}`) : null,
          ),
        ];
      }),
    );
  }

  function StatusPill({ status, name, onClick, disabled, pressed, kbd, title }) {
    const s = STATUS_STYLE[status] ?? STATUS_STYLE.untested;
    return h(
      "button",
      { type: "button", className: "qa-cell", style: { color: s.color, background: s.bg }, onClick, disabled, title, "aria-pressed": pressed },
      h("span", null, s.icon),
      h("span", null, name),
      kbd && h("span", { className: "qa-kbd" }, kbd),
    );
  }

  /** The result of a cell, to change its status, comment and bug link. */
  /** "#1234 · Crash at take-off (Active)", from what Azure DevOps says about the ticket. */
  const ticketLabel = (id, info) => `#${id}${info ? ` · ${info.title}${info.state ? ` (${info.state})` : ""}` : ""}`;

  function ResultPopover({ result, anchor, statuses, onSave, onClose, caseTitle, productTitle, ado, ticketInfo }) {
    const ref = useRef(null);
    const opened = useRef(Date.now());
    const [comment, setComment] = useState(result.comment);
    const [bug, setBug] = useState(result.bug);
    const [ticket, setTicket] = useState(result.ticket ? String(result.ticket) : "");
    const name = (k) => statuses.find((s) => s.id === k)?.name ?? T[`s_${k}`] ?? k;
    const rect = anchor.getBoundingClientRect();
    // Below the cell, or above it when there isn't room.
    const height = 440;
    const top = rect.bottom + 4 + height <= window.innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - 4 - height);
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - 140, window.innerWidth - 290));
    const flush = () => {
      const patch = {};
      if (comment !== result.comment) patch.comment = comment;
      if (bug !== result.bug) patch.bug = bug;
      if (ado.enabled && ticket.trim().replace(/^#/, "") !== (result.ticket ? String(result.ticket) : "")) patch.ticket = ticket.trim();
      if (Object.keys(patch).length) onSave(patch);
    };
    const close = () => {
      flush();
      onClose();
    };
    useEffect(() => {
      const down = (e) => {
        if (ref.current && !ref.current.contains(e.target) && !anchor.contains(e.target)) close();
      };
      const key = (e) => {
        // The keys of an input method are for the field: the Escape that drops a word too.
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Escape") return (e.preventDefault(), close());
        const inField = e.target instanceof HTMLElement && ["TEXTAREA", "INPUT"].includes(e.target.tagName);
        const i = Number(e.key) - 1;
        if (!inField && i >= 0 && i < STATUS_KEYS.length) {
          e.preventDefault();
          e.stopPropagation();
          onSave({ status: STATUS_KEYS[i] });
        }
      };
      // It stays where the cell was: scrolling the page closes it.
      const scroll = (e) => {
        if (Date.now() - opened.current > 400 && !ref.current?.contains(e.target)) close();
      };
      document.addEventListener("mousedown", down);
      document.addEventListener("keydown", key, true);
      window.addEventListener("scroll", scroll, true);
      return () => {
        document.removeEventListener("mousedown", down);
        document.removeEventListener("keydown", key, true);
        window.removeEventListener("scroll", scroll, true);
      };
    });
    return h(
      "div",
      { ref, className: "qa-pop", style: { top, left }, role: "dialog", "aria-label": `${caseTitle} · ${productTitle}`, onKeyDown: (e) => e.stopPropagation() },
      h("div", { style: { fontWeight: 600, marginBottom: 2 } }, caseTitle),
      productTitle && h("div", { className: "qa-sub", style: { marginBottom: 8 } }, productTitle),
      STATUS_KEYS.map((k, i) => h(StatusPill, { key: k, status: k, name: name(k), pressed: result.status === k, kbd: String(i + 1), onClick: () => onSave({ status: k }) })),
      h("label", { className: "qa-field", style: { marginTop: 6 } }, T.comment, h("textarea", { className: "qa-input", rows: 2, value: comment, onChange: (e) => setComment(e.target.value), onBlur: flush })),
      ado.enabled &&
        h(
          "label",
          { className: "qa-field", style: { marginTop: 6 } },
          T.ticket,
          h("input", { className: "qa-input", inputMode: "numeric", value: ticket, placeholder: "#1234", onChange: (e) => setTicket(e.target.value), onBlur: flush }),
        ),
      ado.enabled && result.ticketUrl && h("a", { className: "qa-link", href: result.ticketUrl, target: "_blank", rel: "noopener noreferrer", style: { display: "block", marginTop: 4 } }, ticketLabel(result.ticket, ticketInfo)),
      h(
        "label",
        { className: "qa-field", style: { marginTop: 6 } },
        ado.enabled ? T.ticketLink : T.bug,
        h("input", { className: "qa-input", type: "url", value: bug, placeholder: "https://", onChange: (e) => setBug(e.target.value), onBlur: flush }),
      ),
      result.tester && h("div", { className: "qa-sub", style: { marginTop: 8 } }, fmt(T.testedBy, { name: result.tester, when: result.testedAt ? when(result.testedAt) : "" })),
      h("div", { className: "qa-sub", style: { marginTop: 4 } }, T.keys),
    );
  }

  function RunView({ setId, runId, scope, editable, onAnother, onSummary }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [note, setNote] = useState(null);
    const [show, setShow] = useState("all");
    const [open, setOpen] = useState(null); // { resultId, anchor }
    const [busy, setBusy] = useState(false);
    const openRef = useRef(open);
    openRef.current = open;
    const [tickets, setTickets] = useState({});

    const load = useCallback(
      () =>
        whispmind.api(`/sets/${setId}/runs/${runId}`).then(
          (r) => {
            setData(r.run);
            setError(null);
          },
          (e) => setError(message(e)),
        ),
      [setId, runId],
    );
    useEffect(() => {
      load();
      // Others may be testing at the same time: refresh now and then while the page is in view.
      const t = setInterval(() => {
        if (document.visibilityState === "visible" && !openRef.current) load();
      }, 20000);
      return () => clearInterval(t);
    }, [load]);

    // Readers of a public page can't call the API: the block keeps the latest figures for them.
    useEffect(() => {
      if (data && editable) onSummary({ title: data.run.title, version: data.run.version, status: data.run.status, counts: counts(data.results), total: data.results.length });
    }, [data && data.run.status, data && data.run.title, data && data.results.length]);

    // Titles and states of the tickets, when Azure DevOps is set up with a token.
    const ticketIds = data?.ado?.details ? [...new Set(data.results.map((r) => r.ticket).filter(Boolean))].sort((a, b) => a - b).join(",") : "";
    useEffect(() => {
      if (!ticketIds) return;
      whispmind.api(`/tickets?ids=${ticketIds}`).then((r) => setTickets((t) => ({ ...t, ...r.tickets })), () => {});
    }, [ticketIds]);

    const byCell = useMemo(() => {
      const m = new Map();
      for (const r of data?.results ?? []) m.set(`${r.case}|${r.product ?? ""}`, r);
      return m;
    }, [data]);

    if (!data) return h(Box, null, h(Head, null, h("span", { className: "qa-title" }, T.title)), error ? h(ErrorText, { error }) : h("div", { className: "qa-sub" }, T.loading), error && editable && h("button", { type: "button", className: "qa-link", onClick: onAnother }, T.another));

    const canEdit = data.canEdit && editable && data.run.status !== "done";
    const columns = data.products.length ? data.products : [{ id: null, title: "" }];
    const statusName = (k) => data.statuses.find((s) => s.id === k)?.name ?? T[`s_${k}`] ?? k;
    const optionOf = (list, id) => list.find((o) => o.id === id);

    async function save(resultId, patch) {
      const before = data.results.find((r) => r.id === resultId);
      // Shown at once; put back if the server refuses.
      setData((d) => ({ ...d, results: d.results.map((r) => (r.id === resultId ? { ...r, ...patch } : r)) }));
      try {
        const { result } = await whispmind.api(`/sets/${setId}/results/${resultId}`, { method: "PATCH", body: patch });
        setData((d) => ({ ...d, results: d.results.map((r) => (r.id === resultId ? result : r)) }));
      } catch (e) {
        setData((d) => ({ ...d, results: d.results.map((r) => (r.id === resultId ? before : r)) }));
        setError(message(e));
      }
    }

    async function action(fn) {
      setBusy(true);
      setError(null);
      setNote(null);
      try {
        await fn();
      } catch (e) {
        setError(message(e));
      }
      setBusy(false);
    }
    const setRunStatus = (status) =>
      action(async () => {
        const { run } = await whispmind.api(`/sets/${setId}/runs/${runId}`, { method: "PATCH", body: { status } });
        setData(run);
      });
    const sync = () =>
      action(async () => {
        const r = await whispmind.api(`/sets/${setId}/runs/${runId}/sync`, { method: "POST", body: scope ?? {} });
        setData(r.run);
        setNote(r.added ? fmt(T.synced, { n: r.added }) : T.syncedNone);
      });

    const visible = (c) => {
      if (show === "all") return true;
      const rs = columns.map((p) => byCell.get(`${c.id}|${p.id ?? ""}`)).filter(Boolean);
      if (show === "untested") return rs.some((r) => r.status === "untested");
      return rs.some((r) => r.status === "failed" || r.status === "blocked");
    };
    const shown = data.cases.filter(visible);
    const rows = [];
    let suite;
    for (const c of shown) {
      if (data.suites.length && c.suite !== suite) {
        suite = c.suite;
        rows.push(h("div", { key: `s-${suite}`, className: "qa-suite" }, optionOf(data.suites, suite)?.name ?? "—"));
      }
      const prio = optionOf(data.priorities, c.priority);
      rows.push(
          h(
            "div",
            { key: c.id, className: "qa-c", title: c.title },
            c.deleted ? h("span", { style: { opacity: 0.6 } }, c.title, ` (${T.deleted})`) : h("a", { className: "qa-case", href: pageUrl(c.id) }, c.title || "—"),
            prio && h("span", { className: "qa-tag", style: { background: OPTION_COLORS[prio.color] ?? OPTION_COLORS.gray } }, prio.name),
          ),
          ...columns.map((p) => {
            const r = byCell.get(`${c.id}|${p.id ?? ""}`);
            if (!r) return h("div", { key: `${c.id}-${p.id ?? "-"}`, className: "qa-p" }, "");
            const tip = [r.tester && fmt(T.testedBy, { name: r.tester, when: r.testedAt ? when(r.testedAt) : "" }), r.comment].filter(Boolean).join("\n");
            return h(
              "div",
              { key: `${c.id}-${p.id ?? "-"}`, className: "qa-p" },
              h(
                "span",
                { style: { display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 1 } },
                h(StatusPill, {
                  status: r.status,
                  name: statusName(r.status),
                  disabled: !canEdit,
                  title: tip || undefined,
                  onClick: (e) => setOpen(open?.resultId === r.id ? null : { resultId: r.id, anchor: e.currentTarget, caseTitle: c.title, productTitle: p.title }),
                }),
                (r.comment || r.ticketUrl || r.bug) &&
                  h(
                    "span",
                    { style: { display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, lineHeight: 1.2 } },
                r.comment && h("span", { className: "qa-dot", title: r.comment }, "💬"),
                r.ticketUrl &&
                  h(
                    "a",
                    { className: "qa-dot qa-ticket", href: r.ticketUrl, target: "_blank", rel: "noopener noreferrer", title: ticketLabel(r.ticket, tickets[r.ticket]), "aria-label": fmt(T.openTicket, { id: r.ticket }) },
                    `🐞${r.ticket}`,
                  ),
                !r.ticketUrl && r.bug && h("a", { className: "qa-dot", href: r.bug, target: "_blank", rel: "noopener noreferrer", title: r.bug, style: { textDecoration: "none" } }, "🐞"),
                  ),
              ),
            );
          }),
      );
    }
    const openResult = open && data.results.find((r) => r.id === open.resultId);

    return h(
      Box,
      null,
      h(
        Head,
        null,
        h("span", { className: "qa-title" }, data.run.title || "—"),
        data.run.version && h("span", { className: "qa-sub" }, data.run.version),
        h("span", { className: `qa-badge ${data.run.status === "done" ? "done" : ""}` }, data.run.status === "done" ? T.done : T.open),
        h("a", { className: "qa-link", href: pageUrl(data.run.id), style: { marginInlineStart: "auto" } }, "↗"),
      ),
      h(Progress, { results: data.results, statuses: data.statuses }),
      data.products.length > 1 && h(ProductProgress, { products: data.products, results: data.results }),
      h(
        "div",
        { className: "qa-row" },
        h("label", { className: "qa-sub", style: { display: "flex", alignItems: "center", gap: 6 } }, T.show,
          h(
            "select",
            { className: "qa-input", style: { width: "auto", padding: "2px 6px", fontSize: 13 }, value: show, onChange: (e) => setShow(e.target.value) },
            h("option", { value: "all" }, T.showAll),
            h("option", { value: "untested" }, T.showUntested),
            h("option", { value: "problems" }, T.showProblems),
          ),
        ),
        h("span", { style: { flex: 1 } }),
        h(Button, { type: "button", variant: "ghost", onClick: () => action(load), disabled: busy, title: T.refresh, "aria-label": T.refresh }, "⟳"),
        editable && data.canEdit && data.run.status !== "done" && h(Button, { type: "button", variant: "ghost", onClick: sync, disabled: busy }, "＋ ", T.sync),
        editable && data.canEdit && h(Button, { type: "button", variant: data.run.status === "done" ? "ghost" : "primary", onClick: () => setRunStatus(data.run.status === "done" ? "open" : "done"), disabled: busy }, data.run.status === "done" ? T.reopenRun : T.finish),
      ),
      note && h("div", { className: "qa-note" }, note),
      h(ErrorText, { error }),
      !data.canEdit && h("div", { className: "qa-note" }, T.readOnly),
      h(
        "div",
        { className: "qa-scroll" },
        h(
          "div",
          { className: "qa-matrix", role: "table", style: { gridTemplateColumns: `minmax(min(220px, 42vw), 1fr) repeat(${columns.length}, 112px)`, minWidth: `calc(min(220px, 42vw) + ${columns.length * 112}px)` } },
          h("div", { className: "qa-th qa-c" }, T.case),
          columns.map((p) => h("div", { key: p.id ?? "-", className: "qa-th qa-p" }, p.title)),
          rows,
        ),
        !shown.length && h("div", { className: "qa-note" }, T.nothing),
      ),
      h(DbLinks, { databases: data.databases }),
      editable &&
        h(
          "div",
          { className: "qa-row whispmind-hover-only" },
          h("button", { type: "button", className: "qa-link", onClick: async () => (await whispmind.ui.confirm(T.confirmAnother)) && onAnother() }, T.another),
        ),
      openResult &&
        h(ResultPopover, {
          key: openResult.id,
          result: openResult,
          anchor: open.anchor,
          statuses: data.statuses,
          caseTitle: open.caseTitle,
          productTitle: open.productTitle,
          ado: data.ado ?? { enabled: false },
          ticketInfo: openResult.ticket ? tickets[openResult.ticket] : null,
          onSave: (patch) => save(openResult.id, patch),
          onClose: () => setOpen(null),
        }),
    );
  }

  /** What readers of a public page see: the figures the block kept. */
  function PublicSummary({ summary }) {
    if (!summary) return h(Box, null, h(Head, null, h("span", { className: "qa-title" }, T.title)), h("div", { className: "qa-sub" }, T.signIn));
    const results = Object.entries(summary.counts ?? {}).flatMap(([status, n]) => Array.from({ length: n }, () => ({ status })));
    return h(
      Box,
      null,
      h(
        Head,
        null,
        h("span", { className: "qa-title" }, summary.title || T.title),
        summary.version && h("span", { className: "qa-sub" }, summary.version),
        h("span", { className: `qa-badge ${summary.status === "done" ? "done" : ""}` }, summary.status === "done" ? T.done : T.open),
      ),
      h(Progress, { results, statuses: [] }),
    );
  }

  function TestRun({ data, setData, editable, pageId }) {
    // Public pages: no page id and no editing.
    if (!editable && !pageId) return h(PublicSummary, { summary: data.summary });
    if (!data.setId) return editable ? h(Setup, { pageId, onPicked: (setId) => setData({ setId }) }) : h(Box, null, h("div", { className: "qa-sub" }, "🧪 ", T.notSetUp));
    if (!data.runId)
      return editable
        ? h(NewRun, { setId: data.setId, onStarted: (runId, scope) => setData({ setId: data.setId, runId, scope }), onOtherSet: () => setData({}) })
        : h(Box, null, h("div", { className: "qa-sub" }, "🧪 ", T.notSetUp));
    return h(RunView, {
      key: data.runId,
      setId: data.setId,
      runId: data.runId,
      scope: data.scope,
      editable,
      onAnother: () => setData({ setId: data.setId }),
      onSummary: (summary) => {
        if (JSON.stringify(summary) !== JSON.stringify(data.summary)) setData({ ...data, summary });
      },
    });
  }

  whispmind.registerBlock("run", TestRun);
}
