// "map" plugin, browser side: the "/map" block, and the "Place" column type.
// The block draws the places of a database as pins on a map (Leaflet, served from the plugin's assets/ folder, with
// OpenStreetMap tiles). It looks up addresses, adds a place where one clicks, and lists the places nearest to the
// user's position or to the middle of the map, so that on a trip one sees at a glance what is worth a detour.

export const TEXTS = {
  en: {
    title: "Map",
    intro: "Show the places of a database on a map. A new database holds a name, a place (coordinates), an address, a country and a status (to see / seen) for each place.",
    create: "Create a \"Places to visit\" database here",
    creating: "Creating the database…",
    existing: "Or show a database that already has coordinates:",
    choose: "Choose…",
    use: "Show it",
    notSetUp: "This map isn't set up yet.",
    signIn: "Sign in to see this map.",
    loading: "Loading the map…",
    search: "Search an address, a town, a place…",
    searchAddress: "Search the address",
    inList: "In the list",
    searching: "Searching…",
    noResult: "Nothing found.",
    linkWithoutCoords: "There are no coordinates in this link.",
    tryAgain: "Try again",
    nearMe: "Near me",
    nearMeEnd: "End “Near me”",
    locating: "Locating…",
    add: "Add a place",
    addHint: "Click on the map where the place is, or search its address above.",
    cancel: "Cancel",
    name: "Name",
    namePlaceholder: "Name of the place",
    status: "Status",
    addToList: "Add to the list",
    adding: "Adding…",
    lookingUp: "Looking up the address…",
    all: "All",
    nearby: "Nearest places",
    aroundMe: "around you",
    aroundCenter: "around the middle of the map",
    within: "within",
    anywhere: "anywhere",
    none: "No place here yet.",
    noneNear: "No place within this distance.",
    more: "Show more",
    open: "Open",
    directions: "Directions",
    move: "Move the pin",
    moveHint: "Drag the pin, then let go to save its new place.",
    fullscreen: "Full screen",
    exitFullscreen: "Leave full screen",
    fit: "Show every place",
    openDb: "Open the database",
    otherDb: "Show another database",
    shows: "Shows",
    allPlaces: "All places",
    viewGone: "The view this map showed isn't there any more. The map now shows all places.",
    addedLeftOut: "Added. The view shown here leaves it out.",
    unplaced: "{n} rows without coordinates aren't on the map.",
    insecure: "Your position needs a secure (https) connection to Whispmind.",
    denied: "Your position wasn't given (check the browser's permission).",
    noGeo: "This browser doesn't give its position.",
    readOnly: "You can't add places to this database.",
    placeDialog: "Place",
    coords: "Coordinates",
    coordsHelp: "Latitude, longitude: 48.85837, 2.29448. A Google Maps or OpenStreetMap link works too.",
    myPosition: "Use my position",
    save: "Save",
    clear: "Clear",
    badCoords: "Those aren't coordinates.",
    showOnMap: "Show on a map",
    km: "{n} km",
    m: "{n} m",
  },
  fr: {
    title: "Carte",
    intro: "Affichez les lieux d'une base sur une carte. Une nouvelle base garde pour chaque lieu un nom, un lieu (coordonnées), une adresse, un pays et un statut (à voir / vu).",
    create: "Créer une base « Lieux à visiter » ici",
    creating: "Création de la base…",
    existing: "Ou afficher une base qui a déjà des coordonnées :",
    choose: "Choisir…",
    use: "L'afficher",
    notSetUp: "Cette carte n'est pas encore configurée.",
    signIn: "Connectez-vous pour voir cette carte.",
    loading: "Chargement de la carte…",
    search: "Chercher une adresse, une ville, un lieu…",
    searchAddress: "Chercher l'adresse",
    inList: "Dans la liste",
    searching: "Recherche…",
    noResult: "Aucun résultat.",
    linkWithoutCoords: "Ce lien ne contient pas de coordonnées.",
    tryAgain: "Réessayer",
    nearMe: "Près de moi",
    nearMeEnd: "Quitter « Près de moi »",
    locating: "Localisation…",
    add: "Ajouter un lieu",
    addHint: "Cliquez sur la carte à l'endroit du lieu, ou cherchez son adresse ci-dessus.",
    cancel: "Annuler",
    name: "Nom",
    namePlaceholder: "Nom du lieu",
    status: "Statut",
    addToList: "Ajouter à la liste",
    adding: "Ajout…",
    lookingUp: "Recherche de l'adresse…",
    all: "Tous",
    nearby: "Lieux les plus proches",
    aroundMe: "autour de vous",
    aroundCenter: "autour du centre de la carte",
    within: "dans un rayon de",
    anywhere: "partout",
    none: "Aucun lieu pour l'instant.",
    noneNear: "Aucun lieu à cette distance.",
    more: "Voir plus",
    open: "Ouvrir",
    directions: "Itinéraire",
    move: "Déplacer l'épingle",
    moveHint: "Faites glisser l'épingle, puis lâchez-la pour enregistrer sa nouvelle position.",
    fullscreen: "Plein écran",
    exitFullscreen: "Quitter le plein écran",
    fit: "Voir tous les lieux",
    openDb: "Ouvrir la base",
    otherDb: "Afficher une autre base",
    shows: "Affiche",
    allPlaces: "Tous les lieux",
    viewGone: "La vue que cette carte affichait n'existe plus. La carte affiche maintenant tous les lieux.",
    addedLeftOut: "Ajouté. La vue affichée ici ne le retient pas.",
    unplaced: "{n} lignes sans coordonnées ne sont pas sur la carte.",
    insecure: "Votre position demande une connexion sécurisée (https) à Whispmind.",
    denied: "Votre position n'a pas été communiquée (vérifiez l'autorisation du navigateur).",
    noGeo: "Ce navigateur ne communique pas votre position.",
    readOnly: "Vous ne pouvez pas ajouter de lieux à cette base.",
    placeDialog: "Lieu",
    coords: "Coordonnées",
    coordsHelp: "Latitude, longitude : 48.85837, 2.29448. Un lien Google Maps ou OpenStreetMap marche aussi.",
    myPosition: "Utiliser ma position",
    save: "Enregistrer",
    clear: "Effacer",
    badCoords: "Ce ne sont pas des coordonnées.",
    showOnMap: "Voir sur une carte",
    km: "{n} km",
    m: "{n} m",
  },
  de: {
    title: "Karte",
    intro: "Zeige die Orte einer Datenbank auf einer Karte. Eine neue Datenbank speichert zu jedem Ort den Namen, den Ort (Koordinaten), die Adresse, das Land und den Status (noch ansehen / gesehen).",
    create: "Hier eine Datenbank „Ausflugsziele“ erstellen",
    creating: "Datenbank wird erstellt…",
    existing: "Oder eine Datenbank anzeigen, die schon Koordinaten hat:",
    choose: "Auswählen…",
    use: "Anzeigen",
    notSetUp: "Diese Karte ist noch nicht eingerichtet.",
    signIn: "Melde dich an, um diese Karte zu sehen.",
    loading: "Karte wird geladen…",
    search: "Adresse, Stadt oder Ort suchen…",
    searchAddress: "Nach der Adresse suchen",
    inList: "In der Liste",
    searching: "Suche läuft…",
    noResult: "Nichts gefunden.",
    linkWithoutCoords: "In diesem Link stehen keine Koordinaten.",
    tryAgain: "Erneut versuchen",
    nearMe: "In meiner Nähe",
    nearMeEnd: "„In meiner Nähe“ beenden",
    locating: "Standort wird ermittelt…",
    add: "Ort hinzufügen",
    addHint: "Klicke auf die Stelle der Karte, an der der Ort liegt, oder suche oben nach seiner Adresse.",
    cancel: "Abbrechen",
    name: "Name",
    namePlaceholder: "Name des Ortes",
    status: "Status",
    addToList: "Zur Liste hinzufügen",
    adding: "Wird hinzugefügt…",
    lookingUp: "Adresse wird gesucht…",
    all: "Alle",
    nearby: "Nächstgelegene Orte",
    aroundMe: "um dich herum",
    aroundCenter: "um die Mitte der Karte",
    within: "Umkreis:",
    anywhere: "beliebig",
    none: "Noch kein Ort hier.",
    noneNear: "Kein Ort in dieser Entfernung.",
    more: "Mehr anzeigen",
    open: "Öffnen",
    directions: "Route",
    move: "Stecknadel verschieben",
    moveHint: "Ziehe die Stecknadel an ihren neuen Platz und lass sie los, um ihn zu speichern.",
    fullscreen: "Vollbild",
    exitFullscreen: "Vollbild verlassen",
    fit: "Alle Orte anzeigen",
    openDb: "Datenbank öffnen",
    otherDb: "Andere Datenbank anzeigen",
    shows: "Zeigt",
    allPlaces: "Alle Orte",
    viewGone: "Die Ansicht, die diese Karte gezeigt hat, gibt es nicht mehr. Die Karte zeigt jetzt alle Orte.",
    addedLeftOut: "Hinzugefügt. Die Ansicht, die hier gezeigt wird, lässt den Ort aus.",
    unplaced: "{n} Zeilen ohne Koordinaten sind nicht auf der Karte.",
    insecure: "Für deinen Standort braucht es eine sichere Verbindung (https) zu Whispmind.",
    denied: "Dein Standort wurde nicht freigegeben (prüfe die Berechtigung im Browser).",
    noGeo: "Dieser Browser gibt deinen Standort nicht weiter.",
    readOnly: "Du kannst in dieser Datenbank keine Orte hinzufügen.",
    placeDialog: "Ort",
    coords: "Koordinaten",
    coordsHelp: "Breitengrad, Längengrad: 48.85837, 2.29448. Ein Link von Google Maps oder OpenStreetMap geht auch.",
    myPosition: "Meinen Standort verwenden",
    save: "Speichern",
    clear: "Leeren",
    badCoords: "Das sind keine Koordinaten.",
    showOnMap: "Auf einer Karte anzeigen",
    km: "{n} km",
    m: "{n} m",
  },
  es: {
    title: "Mapa",
    intro: "Muestra los lugares de una base de datos en un mapa. Una base de datos nueva guarda de cada lugar un nombre, un lugar (coordenadas), una dirección, un país y un estado (por ver / visto).",
    create: "Crear aquí una base de datos «Lugares para visitar»",
    creating: "Creando la base de datos…",
    existing: "O mostrar una base de datos que ya tiene coordenadas:",
    choose: "Elegir…",
    use: "Mostrarla",
    notSetUp: "Este mapa aún no está configurado.",
    signIn: "Inicia sesión para ver este mapa.",
    loading: "Cargando el mapa…",
    search: "Buscar una dirección, una ciudad, un lugar…",
    searchAddress: "Buscar la dirección",
    inList: "En la lista",
    searching: "Buscando…",
    noResult: "No se encontró nada.",
    linkWithoutCoords: "Este enlace no contiene coordenadas.",
    tryAgain: "Reintentar",
    nearMe: "Cerca de mí",
    nearMeEnd: "Salir de «Cerca de mí»",
    locating: "Localizando…",
    add: "Añadir un lugar",
    addHint: "Haz clic en el mapa donde está el lugar, o busca su dirección arriba.",
    cancel: "Cancelar",
    name: "Nombre",
    namePlaceholder: "Nombre del lugar",
    status: "Estado",
    addToList: "Añadir a la lista",
    adding: "Añadiendo…",
    lookingUp: "Buscando la dirección…",
    all: "Todos",
    nearby: "Lugares más cercanos",
    aroundMe: "a tu alrededor",
    aroundCenter: "alrededor del centro del mapa",
    within: "en un radio de",
    anywhere: "cualquier distancia",
    none: "Aún no hay ningún lugar.",
    noneNear: "No hay ningún lugar a esta distancia.",
    more: "Mostrar más",
    open: "Abrir",
    directions: "Cómo llegar",
    move: "Mover la chincheta",
    moveHint: "Arrastra la chincheta y suéltala para guardar su nueva posición.",
    fullscreen: "Pantalla completa",
    exitFullscreen: "Salir de la pantalla completa",
    fit: "Mostrar todos los lugares",
    openDb: "Abrir la base de datos",
    otherDb: "Mostrar otra base de datos",
    shows: "Muestra",
    allPlaces: "Todos los lugares",
    viewGone: "La vista que mostraba este mapa ya no existe. El mapa muestra ahora todos los lugares.",
    addedLeftOut: "Añadido. La vista que se muestra aquí lo deja fuera.",
    unplaced: "{n} filas sin coordenadas no están en el mapa.",
    insecure: "Tu ubicación necesita una conexión segura (https) con Whispmind.",
    denied: "No se ha compartido tu ubicación (revisa el permiso del navegador).",
    noGeo: "Este navegador no comparte tu ubicación.",
    readOnly: "No puedes añadir lugares a esta base de datos.",
    placeDialog: "Lugar",
    coords: "Coordenadas",
    coordsHelp: "Latitud, longitud: 48.85837, 2.29448. También sirve un enlace de Google Maps u OpenStreetMap.",
    myPosition: "Usar mi ubicación",
    save: "Guardar",
    clear: "Borrar",
    badCoords: "Eso no son coordenadas.",
    showOnMap: "Ver en un mapa",
    km: "{n} km",
    m: "{n} m",
  },
  it: {
    title: "Mappa",
    intro: "Mostra i luoghi di un database su una mappa. Un nuovo database conserva per ogni luogo un nome, un luogo (coordinate), un indirizzo, un paese e uno stato (da vedere / visto).",
    create: "Crea qui un database «Luoghi da visitare»",
    creating: "Creazione del database…",
    existing: "Oppure mostra un database che ha già delle coordinate:",
    choose: "Scegli…",
    use: "Mostralo",
    notSetUp: "Questa mappa non è ancora configurata.",
    signIn: "Accedi per vedere questa mappa.",
    loading: "Caricamento della mappa…",
    search: "Cerca un indirizzo, una città, un luogo…",
    searchAddress: "Cerca l'indirizzo",
    inList: "Nell'elenco",
    searching: "Ricerca in corso…",
    noResult: "Nessun risultato.",
    linkWithoutCoords: "Questo link non contiene coordinate.",
    tryAgain: "Riprova",
    nearMe: "Vicino a me",
    nearMeEnd: "Esci da «Vicino a me»",
    locating: "Localizzazione…",
    add: "Aggiungi un luogo",
    addHint: "Fai clic sulla mappa nel punto in cui si trova il luogo, o cerca il suo indirizzo qui sopra.",
    cancel: "Annulla",
    name: "Nome",
    namePlaceholder: "Nome del luogo",
    status: "Stato",
    addToList: "Aggiungi all'elenco",
    adding: "Aggiunta in corso…",
    lookingUp: "Ricerca dell'indirizzo…",
    all: "Tutti",
    nearby: "Luoghi più vicini",
    aroundMe: "intorno a te",
    aroundCenter: "intorno al centro della mappa",
    within: "nel raggio di",
    anywhere: "qualsiasi distanza",
    none: "Ancora nessun luogo.",
    noneNear: "Nessun luogo entro questa distanza.",
    more: "Mostra altri",
    open: "Apri",
    directions: "Indicazioni",
    move: "Sposta la puntina",
    moveHint: "Trascina la puntina, poi rilasciala per salvare la sua nuova posizione.",
    fullscreen: "Schermo intero",
    exitFullscreen: "Esci dallo schermo intero",
    fit: "Mostra tutti i luoghi",
    openDb: "Apri il database",
    otherDb: "Mostra un altro database",
    shows: "Mostra",
    allPlaces: "Tutti i luoghi",
    viewGone: "La vista che questa mappa mostrava non c'è più. La mappa mostra ora tutti i luoghi.",
    addedLeftOut: "Aggiunto. La vista mostrata qui lo lascia fuori.",
    unplaced: "{n} righe senza coordinate non sono sulla mappa.",
    insecure: "La tua posizione richiede una connessione sicura (https) a Whispmind.",
    denied: "La tua posizione non è stata condivisa (controlla l'autorizzazione del browser).",
    noGeo: "Questo browser non condivide la tua posizione.",
    readOnly: "Non puoi aggiungere luoghi a questo database.",
    placeDialog: "Luogo",
    coords: "Coordinate",
    coordsHelp: "Latitudine, longitudine: 48.85837, 2.29448. Va bene anche un link di Google Maps o OpenStreetMap.",
    myPosition: "Usa la mia posizione",
    save: "Salva",
    clear: "Svuota",
    badCoords: "Queste non sono coordinate.",
    showOnMap: "Vedi su una mappa",
    km: "{n} km",
    m: "{n} m",
  },
  tr: {
    title: "Harita",
    intro: "Bir veritabanındaki yerleri haritada gösterin. Yeni bir veritabanı her yer için ad, yer (koordinatlar), adres, ülke ve durum (görülecek / görüldü) tutar.",
    create: "Burada “Gezilecek yerler” veritabanı oluştur",
    creating: "Veritabanı oluşturuluyor…",
    existing: "Ya da koordinatları olan bir veritabanını göster:",
    choose: "Seçin…",
    use: "Göster",
    notSetUp: "Bu harita henüz ayarlanmadı.",
    signIn: "Bu haritayı görmek için oturum açın.",
    loading: "Harita yükleniyor…",
    search: "Adres, şehir veya yer ara…",
    searchAddress: "Adresi ara",
    inList: "Listede",
    searching: "Aranıyor…",
    noResult: "Hiçbir şey bulunamadı.",
    linkWithoutCoords: "Bu bağlantıda koordinat yok.",
    tryAgain: "Tekrar dene",
    nearMe: "Yakınımda",
    nearMeEnd: "“Yakınımda” modunu kapat",
    locating: "Konum bulunuyor…",
    add: "Yer ekle",
    addHint: "Haritada yerin bulunduğu noktaya tıklayın veya yukarıda adresini arayın.",
    cancel: "İptal",
    name: "Ad",
    namePlaceholder: "Yerin adı",
    status: "Durum",
    addToList: "Listeye ekle",
    adding: "Ekleniyor…",
    lookingUp: "Adres aranıyor…",
    all: "Tümü",
    nearby: "En yakın yerler",
    aroundMe: "çevrenizde",
    aroundCenter: "haritanın ortası çevresinde",
    within: "en çok",
    anywhere: "her yerde",
    none: "Burada henüz yer yok.",
    noneNear: "Bu mesafe içinde yer yok.",
    more: "Daha fazla göster",
    open: "Aç",
    directions: "Yol tarifi",
    move: "İğneyi taşı",
    moveHint: "İğneyi sürükleyin, yeni yerini kaydetmek için bırakın.",
    fullscreen: "Tam ekran",
    exitFullscreen: "Tam ekrandan çık",
    fit: "Tüm yerleri göster",
    openDb: "Veritabanını aç",
    otherDb: "Başka bir veritabanı göster",
    shows: "Gösterilen",
    allPlaces: "Tüm yerler",
    viewGone: "Bu haritanın gösterdiği görünüm artık yok. Harita şimdi tüm yerleri gösteriyor.",
    addedLeftOut: "Eklendi. Burada gösterilen görünüm bu yeri dışarıda bırakıyor.",
    unplaced: "Koordinatı olmayan {n} satır haritada yok.",
    insecure: "Konumunuz için Whispmind'a güvenli (https) bir bağlantı gerekiyor.",
    denied: "Konumunuz alınamadı (tarayıcının iznini kontrol edin).",
    noGeo: "Bu tarayıcı konum bilgisi vermiyor.",
    readOnly: "Bu veritabanına yer ekleyemezsiniz.",
    placeDialog: "Yer",
    coords: "Koordinatlar",
    coordsHelp: "Enlem, boylam: 48.85837, 2.29448. Google Haritalar veya OpenStreetMap bağlantısı da olur.",
    myPosition: "Konumumu kullan",
    save: "Kaydet",
    clear: "Temizle",
    badCoords: "Bunlar koordinat değil.",
    showOnMap: "Haritada göster",
    km: "{n} km",
    m: "{n} m",
  },
  ar: {
    title: "خريطة",
    intro: "اعرض أماكن قاعدة بيانات على خريطة. تضم قاعدة البيانات الجديدة لكل مكان اسمًا ومكانًا (إحداثيات) وعنوانًا وبلدًا وحالة (للزيارة / تمت زيارته).",
    create: "إنشاء قاعدة بيانات «أماكن للزيارة» هنا",
    creating: "جارٍ إنشاء قاعدة البيانات…",
    existing: "أو اعرض قاعدة بيانات فيها إحداثيات:",
    choose: "اختيار…",
    use: "إظهارها",
    notSetUp: "لم تُعدّ هذه الخريطة بعد.",
    signIn: "سجّل الدخول لرؤية هذه الخريطة.",
    loading: "جارٍ تحميل الخريطة…",
    search: "البحث عن عنوان أو مدينة أو مكان…",
    searchAddress: "البحث عن العنوان",
    inList: "في القائمة",
    searching: "جارٍ البحث…",
    noResult: "لم يُعثر على شيء.",
    linkWithoutCoords: "لا إحداثيات في هذا الرابط.",
    tryAgain: "إعادة المحاولة",
    nearMe: "بالقرب مني",
    nearMeEnd: "إنهاء «بالقرب مني»",
    locating: "جارٍ تحديد الموقع…",
    add: "إضافة مكان",
    addHint: "انقر على موضع المكان في الخريطة، أو ابحث عن عنوانه في الأعلى.",
    cancel: "إلغاء",
    name: "الاسم",
    namePlaceholder: "اسم المكان",
    status: "الحالة",
    addToList: "إضافة إلى القائمة",
    adding: "جارٍ الإضافة…",
    lookingUp: "جارٍ البحث عن العنوان…",
    all: "الكل",
    nearby: "أقرب الأماكن",
    aroundMe: "من حولك",
    aroundCenter: "حول منتصف الخريطة",
    within: "ضمن",
    anywhere: "في أي مكان",
    none: "لا أماكن هنا بعد.",
    noneNear: "لا أماكن ضمن هذه المسافة.",
    more: "إظهار المزيد",
    open: "فتح",
    directions: "الاتجاهات",
    move: "نقل الدبوس",
    moveHint: "اسحب الدبوس ثم اتركه لحفظ مكانه الجديد.",
    fullscreen: "ملء الشاشة",
    exitFullscreen: "إنهاء ملء الشاشة",
    fit: "إظهار كل الأماكن",
    openDb: "فتح قاعدة البيانات",
    otherDb: "إظهار قاعدة بيانات أخرى",
    shows: "المعروض",
    allPlaces: "كل الأماكن",
    viewGone: "طريقة العرض التي كانت هذه الخريطة تعرضها لم تعد موجودة. تعرض الخريطة الآن كل الأماكن.",
    addedLeftOut: "تمت الإضافة. طريقة العرض المعروضة هنا لا تشمل هذا المكان.",
    unplaced: "صفوف بلا إحداثيات ليست على الخريطة: {n}.",
    insecure: "يتطلب موقعك اتصالًا آمنًا (https) مع Whispmind.",
    denied: "لم يُتح موقعك (تحقق من إذن المتصفح).",
    noGeo: "لا يتيح هذا المتصفح موقعه.",
    readOnly: "لا يمكنك إضافة أماكن إلى قاعدة البيانات هذه.",
    placeDialog: "المكان",
    coords: "الإحداثيات",
    coordsHelp: "خط العرض، خط الطول: 48.85837, 2.29448. يمكن أيضًا استخدام رابط من خرائط Google أو OpenStreetMap.",
    myPosition: "استخدام موقعي",
    save: "حفظ",
    clear: "مسح",
    badCoords: "هذه ليست إحداثيات.",
    showOnMap: "إظهار على الخريطة",
    km: "{n} كم",
    m: "{n} م",
  },
};

const RADII = [5, 20, 50, 100, 300, 0];
const PAGE = 8;

const CSS = `
.mp-box { border: 1px solid rgba(128,128,128,.3); border-radius: 8px; font-size: 14px; overflow: hidden; }
.mp-pad { padding: 12px 14px; }
.mp-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 600; font-size: 15px; }
.mp-sub { font-size: 12px; opacity: .65; font-weight: 400; }
.mp-note { font-size: 13px; margin-top: 8px; opacity: .8; }
.mp-error { color: #dc2626; font-size: 13px; margin-top: 6px; }
.dark .mp-error { color: #f87171; }
.mp-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.mp-input { box-sizing: border-box; border: 1px solid rgba(128,128,128,.4); border-radius: 6px; padding: 6px 8px; font-size: 14px; background: transparent; color: inherit; font-family: inherit; min-width: 0; }
.mp-input option { color: #111; }
.mp-btn { display: inline-flex; align-items: center; gap: 4px; border: 1px solid rgba(128,128,128,.35); background: transparent; color: inherit; border-radius: 6px; padding: 5px 10px; font-size: 13px; cursor: pointer; font-family: inherit; white-space: nowrap; }
@media (hover: hover) { .mp-btn:hover { background: rgba(128,128,128,.1); } }
.mp-btn[aria-pressed="true"] { border-color: #2563eb; background: rgba(37,99,235,.14); }
.mp-btn:disabled, .mp-btn[aria-disabled="true"] { opacity: .5; cursor: default; }
.mp-btn.mp-primary { background: #2563eb; border-color: #2563eb; color: #fff; }
@media (hover: hover) { .mp-btn.mp-primary:hover { background: #1d4ed8; } }
.mp-icon { padding: 5px 8px; }
.mp-bar { display: flex; gap: 6px; padding: 8px; flex-wrap: wrap; align-items: center; border-bottom: 1px solid rgba(128,128,128,.2); }
.mp-search { position: relative; flex: 1 1 220px; min-width: 0; }
.mp-search .mp-input { width: 100%; }
.mp-results { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 1001; background: #fff; color: #111; border: 1px solid rgba(128,128,128,.35); border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.18); max-height: 320px; overflow-y: auto; font-size: 13px; }
.dark .mp-results { background: #262626; color: #eee; }
.mp-results button { display: block; width: 100%; text-align: start; border: 0; background: transparent; color: inherit; padding: 7px 10px; cursor: pointer; font-family: inherit; font-size: 13px; }
@media (hover: hover) { .mp-results button:hover { background: rgba(128,128,128,.12); } }
.mp-results button[aria-selected="true"] { background: rgba(37,99,235,.14); }
.mp-results small { display: block; opacity: .6; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mp-results .mp-group { font-size: 11px; text-transform: uppercase; letter-spacing: .03em; opacity: .55; padding: 6px 10px 2px; }
.mp-results .mp-empty { padding: 8px 10px; opacity: .65; }
.mp-results .mp-error { opacity: 1; }
.mp-chips { display: flex; gap: 6px; flex-wrap: wrap; padding: 6px 8px 0; }
.mp-chip { border: 1px solid rgba(128,128,128,.35); background: transparent; color: inherit; border-radius: 999px; padding: 1px 10px; font-size: 12px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; font-family: inherit; }
.mp-chip[aria-pressed="true"] { border-color: #2563eb; background: rgba(37,99,235,.14); }
.mp-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
.mp-wrap { position: relative; }
.mp-map { height: min(62vh, 460px); min-height: 260px; z-index: 0; direction: ltr; }
.mp-adding .mp-map, .mp-adding .mp-map .leaflet-grab { cursor: crosshair; }
.whispmind-content .mp-map img, .mp-map img { margin: 0 !important; border-radius: 0 !important; max-width: none !important; }
.mp-hint { position: absolute; top: 8px; left: 50%; transform: translateX(-50%); z-index: 1000; background: rgba(17,17,17,.82); color: #fff; font-size: 12px; padding: 5px 10px; border-radius: 6px; max-width: calc(100% - 100px); text-align: center; pointer-events: none; }
.mp-card { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 1000; margin: 0 auto; max-width: 420px; background: #fff; color: #111; border-radius: 8px; box-shadow: 0 6px 20px rgba(0,0,0,.25); padding: 10px 12px; font-size: 13px; }
.dark .mp-card { background: #262626; color: #eee; }
.mp-card .mp-input { width: 100%; }
.mp-card .mp-addr { font-size: 12px; opacity: .7; margin: 4px 0 8px; }
.mp-list { padding: 8px 12px 12px; }
.mp-list-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 13px; }
.mp-list-head b { font-weight: 600; }
.mp-list-head .mp-input { padding: 2px 6px; font-size: 12px; }
.mp-box .mp-items { list-style: none !important; margin: 6px 0 0 !important; padding: 0 !important; }
.mp-box .mp-items li::before, .mp-box .mp-items li::marker { content: none !important; }
.mp-box .mp-items li { margin: 0 !important; padding: 0 !important; display: block; }
.mp-item { display: flex; align-items: center; gap: 8px; width: 100%; border: 0; background: transparent; color: inherit; text-align: start; padding: 5px 4px; border-radius: 6px; cursor: pointer; font-family: inherit; font-size: 13px; }
@media (hover: hover) { .mp-item:hover { background: rgba(128,128,128,.1); } }
.mp-item .mp-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mp-item .mp-name small { display: inline-block; opacity: .6; margin-inline-start: 6px; }
.mp-item .mp-dist { font-size: 12px; opacity: .7; white-space: nowrap; font-variant-numeric: tabular-nums; }
.mp-link { background: none; border: 0; padding: 0; color: #3b82f6 !important; cursor: pointer; font-size: 12px; text-decoration: none !important; font-family: inherit; }
@media (hover: hover) { .mp-link:hover { text-decoration: underline !important; } }
.mp-foot { display: flex; gap: 8px 14px; flex-wrap: wrap; align-items: center; margin-top: 8px; font-size: 12px; }
.mp-foot label { display: flex; gap: 6px; align-items: center; min-width: 0; }
.mp-foot .mp-input { padding: 2px 6px; font-size: 12px; }
.mp-full { position: fixed !important; inset: 0; z-index: 70; background: #fff; border-radius: 0; display: flex; flex-direction: column; overflow-y: auto; }
.dark .mp-full { background: #191919; }
.mp-full .mp-map { height: 70vh; flex: none; }
.mp-pin { background: none; border: 0; }
.mp-pin svg { display: block; filter: drop-shadow(0 1px 2px rgba(0,0,0,.35)); }
.mp-pin span { position: absolute; left: 0; top: 4px; width: 28px; text-align: center; font-size: 13px; line-height: 20px; }
.mp-me { width: 14px; height: 14px; border-radius: 50%; background: #2563eb; border: 3px solid #fff; box-shadow: 0 0 0 2px rgba(37,99,235,.35), 0 1px 4px rgba(0,0,0,.4); box-sizing: border-box; }
.mp-popup { font-size: 13px; min-width: 160px; }
[dir="rtl"] .mp-popup { direction: rtl; }
[dir="rtl"] .mp-results .mp-group { letter-spacing: 0; }
.mp-popup b { font-size: 14px; display: block; margin-bottom: 2px; }
.mp-popup .mp-addr { opacity: .75; font-size: 12px; margin-bottom: 4px; }
.mp-popup .mp-meta { display: flex; gap: 6px; align-items: center; font-size: 12px; margin-bottom: 6px; }
.mp-popup .mp-acts { display: flex; gap: 10px; flex-wrap: wrap; }
.mp-popup a, .mp-popup button { color: #2563eb; background: none; border: 0; padding: 0; font-size: 12px; cursor: pointer; text-decoration: none; font-family: inherit; }
@media (hover: hover) { .mp-popup a:hover, .mp-popup button:hover { text-decoration: underline !important; } }
.mp-map .leaflet-bar a, .mp-popup a, .mp-map .leaflet-popup-close-button { text-decoration: none !important; }
/* Leaflet colours these two for a finger as well. No heavier than the rule for the dark look below, which then holds. */
@media (hover: none) { .mp-map .leaflet-bar a:where(:not(.leaflet-disabled)):hover { background-color: #fff; } }
.dark .mp-map .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(.9) contrast(.9); }
.dark .mp-map .leaflet-popup-content-wrapper, .dark .mp-map .leaflet-popup-tip { background: #262626; color: #eee; }
.dark .mp-map .leaflet-control-zoom a, .dark .mp-map .leaflet-bar a { background: #262626; color: #eee; border-color: #444; }
.dark .mp-map .leaflet-control-attribution { background: rgba(30,30,30,.75); color: #bbb; }
.dark .mp-map .leaflet-control-attribution a { color: #8ab4f8; }
.mp-map .leaflet-container, .mp-map { font-family: inherit; }
.mp-cell { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 13px; }
.mp-cell button { background: none; border: 0; padding: 0; color: inherit; cursor: pointer; font: inherit; overflow: hidden; text-overflow: ellipsis; }
.mp-cell a { color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; }
.mp-cell .mp-ph { opacity: .45; }
.mp-dialog { display: grid; gap: 10px; font-size: 14px; }
.mp-dialog .mp-input { width: 100%; }
.mp-dialog .mp-results { position: static; box-shadow: none; max-height: 220px; }
.mp-dialog .mp-help { font-size: 12px; opacity: .65; }
.mp-dialog .mp-acts { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
`;

/** Pin colours, by select option colour (the app's own palette, light and dark). */
const pinColor = (color) => `var(--nt-${color || "gray"}, #6b7280)`;

/** Distance in km between two points (haversine). */
export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

// The same reading as the server's (server.js), where the patterns are explained.
const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
const DECIMAL = "(-?\\d{1,3}\\.\\d+)";
const COORDS = [
  `^\\s*${NUM}(?:\\s*[,;]\\s*|\\s+)${NUM}\\s*$`,
  `!3d${NUM}!4d${NUM}`,
  `[?&]mlat=${NUM}&mlon=${NUM}`,
  `^\\s*(?:https?|geo)\\S*?[=/:@]${NUM},(?:\\+|%20)?${NUM}(?![\\w.+%])`,
  `#map=[\\d.]+/${NUM}/${NUM}`,
  `(?:^|[^\\d.])${DECIMAL}\\s*[,;]\\s*${DECIMAL}(?![\\d.])`,
].map((one) => new RegExp(one));

/** "48.85837, 2.29448", "48.85837 2.29448", or a Google Maps / OpenStreetMap link. "Flat 3, 10 Main Street" is an address. */
export function parseCoords(text) {
  if (typeof text !== "string") return null;
  const written = text.replace(/%2C/gi, ",");
  for (const pattern of COORDS) {
    const m = written.match(pattern);
    const lat = Number(m?.[1]);
    const lng = Number(m?.[2]);
    if (m && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** An address on the web, such as the short link of a map: the address search could only pass it on in vain. */
const isLink = (text) => /^\s*https?:\/\//i.test(text);

const formatCoords = (lat, lng) => `${+lat.toFixed(5)}, ${+lng.toFixed(5)}`;

/** A text to search in, as the server's part compares names (columns.js). */
const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .toLowerCase()
    .replace(/ı/g, "i");

/**
 * Whether a key is the input method's: the Enter that ends a word typed in Japanese or Chinese, the Escape that drops it.
 * Safari and the macOS app say so only with the keyCode (lib/focus.ts in the app).
 */
const forInputMethod = (e) => (e.nativeEvent ?? e).isComposing || e.keyCode === 229;

export function activate(whispmind) {
  const { React } = whispmind;
  const { useEffect, useId, useMemo, useRef, useState, useCallback } = React;
  const h = React.createElement;
  const T = TEXTS[whispmind.locale] ?? TEXTS.en;
  const fmt = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const message = (e) => (e instanceof Error ? e.message : String(e));
  const pageUrl = (id) => `/page/${id}`;
  const assets = `/api/plugins/${whispmind.id}/assets/leaflet`;
  const rounded = (n, digits) => n.toLocaleString(whispmind.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const distanceText = (km) => (km < 1 ? fmt(T.m, { n: Math.round(km * 100) * 10 }) : fmt(T.km, { n: rounded(km, km < 10 ? 1 : 0) }));
  // An app from before 6.3.4 offers neither this nor `ui.keepEditorUnfocused`: there it stays as it was.
  const focusOnOpen = () => whispmind.ui.focusOnOpen?.() ?? true;
  const isEmoji = (icon) => typeof icon === "string" && icon.length > 0 && icon.length <= 8 && !icon.includes("/");

  if (!document.getElementById("whispmind-map-css")) {
    const style = document.createElement("style");
    style.id = "whispmind-map-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // --- Leaflet, loaded the first time a map is shown --------------------------------------------

  let leaflet = null;
  function loadLeaflet() {
    if (window.L?.map) return Promise.resolve(window.L);
    if (leaflet) return leaflet;
    leaflet = new Promise((resolve, reject) => {
      if (!document.getElementById("whispmind-leaflet-css")) {
        const link = document.createElement("link");
        link.id = "whispmind-leaflet-css";
        link.rel = "stylesheet";
        link.href = `${assets}/leaflet.css`;
        document.head.appendChild(link);
      }
      const script = document.createElement("script");
      script.src = `${assets}/leaflet.js`;
      script.onload = () => (window.L?.map ? resolve(window.L) : reject(new Error("Leaflet")));
      script.onerror = () => {
        leaflet = null;
        reject(new Error("Leaflet can't be loaded"));
      };
      document.head.appendChild(script);
    });
    return leaflet;
  }

  let config = null;
  const loadConfig = () => (config ??= whispmind.api("/config").catch((e) => ((config = null), Promise.reject(e))));

  const NOTHING_FOUND = { results: [], busy: false, error: null, for: null };
  /**
   * Address search. What is typed may be somebody's address and goes to another service, so nothing is sent before
   * `ask()`. Coordinates, also those in a link of a map, are read right here.
   */
  function useAddressSearch(query) {
    const text = query.trim();
    const [last, setLast] = useState(NOTHING_FOUND);
    const turn = useRef(0);
    const at = parseCoords(text);
    if (at) return { ...NOTHING_FOUND, results: [{ name: formatCoords(at.lat, at.lng), label: "", ...at, country: null, kind: "coordinates" }], canAsk: false, ask: () => {} };
    const link = isLink(text);
    // An answer counts for the words it was asked for.
    const state = last.for === text ? last : NOTHING_FOUND;
    const ask = () => {
      const mine = ++turn.current;
      const answered = (more) => mine === turn.current && setLast({ ...NOTHING_FOUND, for: text, ...more });
      setLast({ ...NOTHING_FOUND, for: text, busy: true });
      whispmind.api(`/search?q=${encodeURIComponent(text)}`).then(
        ({ results }) => answered({ results }),
        (e) => answered({ error: message(e) }),
      );
    };
    return { ...state, link, canAsk: text.length >= 2 && !link && !state.busy && (state.for === null || !!state.error), ask };
  }

  /**
   * The search field of the block and of the "Place" dialog, and what it offers below: places of the list (`placesFor`)
   * as one types, and addresses once they are asked for. Enter takes the marked line, which is the first address found or,
   * before that, the offer to search for it. `floating`: the list lies over the map and goes when one turns to the map.
   * `onPick` is also told whether the person types on, rather than taps: on a phone, the Enter of its keyboard is a tap.
   */
  function SearchField({ placesFor, onPick, floating }) {
    const rootRef = useRef(null);
    const fieldRef = useRef(null);
    const listId = useId();
    const touched = useRef(false);
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [reached, setReached] = useState(null); // the line reached with the arrow keys; null: none yet
    const search = useAddressSearch(query);
    const text = query.trim();
    const places = text.length >= 2 ? (placesFor?.(text) ?? []) : [];
    const options = [...places.map((p) => ({ kind: "place", p })), ...search.results.map((r) => ({ kind: "result", r })), ...(search.canAsk ? [{ kind: "ask" }] : [])];
    const marked = reached !== null && reached < options.length ? reached : options.length > places.length ? places.length : -1;
    const shown = open && text.length >= 2;

    useEffect(() => {
      const root = rootRef.current;
      // A press on the list leaves the focus in the field. (React doesn't hear presses in the block, see useIsolated.)
      const keepFocus = (e) => e.target !== fieldRef.current && e.preventDefault();
      const noteTouch = (e) => void (touched.current = e.pointerType !== "mouse");
      root.addEventListener("mousedown", keepFocus);
      root.addEventListener("pointerdown", noteTouch);
      return () => {
        root.removeEventListener("mousedown", keepFocus);
        root.removeEventListener("pointerdown", noteTouch);
      };
    }, []);
    useEffect(() => {
      if (!floating || !open) return;
      const beside = (e) => !rootRef.current?.contains(e.target) && setOpen(false);
      document.addEventListener("pointerdown", beside, true);
      return () => document.removeEventListener("pointerdown", beside, true);
    }, [floating, open]);
    useEffect(() => {
      if (reached !== null) document.getElementById(`${listId}-${reached}`)?.scrollIntoView({ block: "nearest" });
    }, [reached]);

    const take = (o) => {
      // The phone's keyboard goes, which would cover what was found, also when its own Enter was pressed: that counts as a
      // key, so this goes by how the field was entered. (By `pointer`: some phones say that they can `hover`.)
      const typesOn = focusOnOpen() && !(touched.current && window.matchMedia("(pointer: coarse)").matches);
      if (!typesOn) fieldRef.current?.blur();
      setReached(null);
      if (o.kind === "ask") return search.ask();
      setOpen(false);
      onPick(o, typesOn);
    };
    const onKeyDown = (e) => {
      if (forInputMethod(e)) return;
      if (e.key === "Escape") {
        if (!shown) return;
        // Closes the list, not the dialog or the full screen around it.
        e.preventDefault();
        setOpen(false);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter") {
        e.preventDefault();
        if (!shown) setOpen(true);
        else if (e.key === "Enter") options[marked] && take(options[marked]);
        else if (options.length) setReached(e.key === "ArrowDown" ? (marked + 1) % options.length : (marked <= 0 ? options.length : marked) - 1);
      }
    };

    return h(
      "div",
      { className: "mp-search", ref: rootRef },
      h("input", {
        ref: fieldRef,
        className: "mp-input",
        type: "search",
        enterKeyHint: "search",
        value: query,
        placeholder: T.search,
        "aria-label": T.search,
        role: "combobox",
        "aria-autocomplete": "list",
        "aria-expanded": shown,
        "aria-controls": shown ? listId : undefined,
        "aria-activedescendant": shown && marked >= 0 ? `${listId}-${marked}` : undefined,
        onChange: (e) => {
          setQuery(e.target.value);
          setOpen(true);
          setReached(null);
        },
        onFocus: () => setOpen(true),
        // On to another control with Tab.
        onBlur: (e) => floating && e.relatedTarget && !rootRef.current?.contains(e.relatedTarget) && setOpen(false),
        onKeyDown,
      }),
      shown &&
        h(
          "div",
          { className: "mp-results" },
          h(
            "div",
            { id: listId, role: "listbox", "aria-label": T.search },
            places.length > 0 && h("div", { className: "mp-group", role: "presentation" }, T.inList),
            options.map((o, i) => {
              const small = o.kind === "place" ? (o.p.address ?? o.p.country) : o.r?.label;
              return h(
                "button",
                { key: o.kind === "place" ? `p${o.p.id}` : `${o.kind}${i}`, id: `${listId}-${i}`, type: "button", role: "option", tabIndex: -1, "aria-selected": i === marked, onClick: () => take(o) },
                o.kind === "place" ? `📍 ${o.p.title || "—"}` : o.kind === "ask" ? `🔎 ${T.searchAddress}` : o.r.name,
                small && h("small", null, small),
              );
            }),
          ),
          h(
            "div",
            { role: "status" },
            search.link && h("div", { className: "mp-empty" }, T.linkWithoutCoords),
            search.busy && h("div", { className: "mp-empty" }, T.searching),
            search.error && h("div", { className: "mp-empty mp-error" }, search.error),
            search.for !== null && !search.busy && !search.error && !search.results.length && h("div", { className: "mp-empty" }, T.noResult),
          ),
        ),
    );
  }

  /**
   * Keeps the editor (ProseMirror) from taking clicks, drags and keys meant for the map. Only for elements drawn by
   * Leaflet: React listens at its root, so stopping events there would also stop React's own handlers. (The editor
   * already leaves alone the inputs and buttons of a block.)
   */
  const ALL_EVENTS = ["mousedown", "pointerdown", "touchstart", "click", "dblclick", "contextmenu", "keydown", "keyup", "keypress", "paste", "copy", "cut"];
  const PRESS_EVENTS = ["mousedown", "pointerdown", "touchstart"];
  function useIsolated(ref, types = ALL_EVENTS) {
    useEffect(() => {
      const el = ref.current;
      if (!el) return;
      const stop = (e) => e.stopPropagation();
      types.forEach((t) => el.addEventListener(t, stop));
      return () => types.forEach((t) => el.removeEventListener(t, stop));
    }, [ref]);
  }

  // --- Setup: create a database or pick one ------------------------------------------------------

  function Setup({ setData, editable, pageId }) {
    const [dbs, setDbs] = useState(null);
    const [picked, setPicked] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    useEffect(() => {
      if (!editable) return;
      whispmind
        .api("/databases")
        .then((r) => setDbs(r.databases))
        .catch((e) => setError(message(e)));
    }, [editable]);
    const create = async () => {
      setBusy(true);
      setError(null);
      try {
        const { databaseId } = await whispmind.api("/databases", { method: "POST", body: { pageId } });
        setData({ databaseId });
      } catch (e) {
        setError(message(e));
        setBusy(false);
      }
    };
    return h(
      "div",
      { className: "mp-box mp-pad" },
      h("div", { className: "mp-head" }, "🗺️ ", T.title),
      !editable
        ? h("div", { className: "mp-note" }, T.notSetUp)
        : h(
            React.Fragment,
            null,
            h("div", { className: "mp-note" }, T.intro),
            h("div", { className: "mp-row" }, h("button", { type: "button", className: "mp-btn mp-primary", disabled: busy || !pageId, onClick: create }, busy ? T.creating : `📍 ${T.create}`)),
            dbs &&
              dbs.length > 0 &&
              h(
                "div",
                { className: "mp-row" },
                h("span", { className: "mp-sub" }, T.existing),
                h(
                  "select",
                  { className: "mp-input", value: picked, onChange: (e) => setPicked(e.target.value) },
                  h("option", { value: "" }, T.choose),
                  dbs.map((d) => h("option", { key: d.id, value: d.id }, `${isEmoji(d.icon) ? `${d.icon} ` : ""}${d.title || "—"}`)),
                ),
                h("button", { type: "button", className: "mp-btn", disabled: !picked, onClick: () => setData({ databaseId: picked }) }, T.use),
              ),
          ),
      error && h("div", { className: "mp-error", role: "alert" }, error),
    );
  }

  // --- The map ----------------------------------------------------------------------------------

  function pinIcon(L, color, icon, draft) {
    const fill = draft ? "#6b7280" : pinColor(color);
    const inner = isEmoji(icon) && !draft ? `<span>${icon.replace(/[<>&"]/g, "")}</span>` : "";
    const dot = inner ? `<circle cx="14" cy="14" r="9" fill="#fff"/>` : `<circle cx="14" cy="14" r="4.5" fill="#fff"/>`;
    return L.divIcon({
      className: "mp-pin",
      html: `<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 37s12-12.4 12-23A12 12 0 0 0 2 14c0 10.6 12 23 12 23z" fill="${fill}" stroke="#fff" stroke-width="2"${draft ? ' stroke-dasharray="3 2"' : ""}/>${dot}</svg>${inner}`,
      iconSize: [28, 38],
      iconAnchor: [14, 37],
      popupAnchor: [0, -32],
    });
  }

  function MapView({ data, setData, editable }) {
    const boxRef = useRef(null);
    const mapEl = useRef(null);
    const map = useRef(null);
    const L = useRef(null);
    const layer = useRef(null);
    const markers = useRef(new Map());
    const draftMarker = useRef(null);
    const fitted = useRef(null); // the view that the map was last set to show whole; "": all places
    const modeRef = useRef({ adding: false, canAdd: false, busy: false });
    const readings = useRef(0);

    const [ready, setReady] = useState(false);
    const [info, setInfo] = useState(null);
    const [error, setError] = useState(null);
    const [signIn, setSignIn] = useState(false);
    const [shown, setShown] = useState(null); // status ids shown; null: all
    const [me, setMe] = useState(null);
    const [locating, setLocating] = useState(false);
    const [center, setCenter] = useState(null);
    const [radius, setRadius] = useState(() => (typeof data.radius === "number" ? data.radius : 50));
    const [limit, setLimit] = useState(PAGE);
    const [adding, setAdding] = useState(false);
    const [draft, setDraft] = useState(null);
    const [full, setFull] = useState(false);
    const [moving, setMoving] = useState(null);
    const [added, setAdded] = useState(null); // the place added last, if the view left it out
    useIsolated(mapEl);
    // A press anywhere in the block (but on its handle) mustn't select the whole block in the editor. Presses only:
    // React's click handlers below still get their clicks.
    useIsolated(boxRef, PRESS_EVENTS);
    // Which also keeps them from the app's guard around the editor. So it is asked here, before Leaflet stops the press:
    // a tap that isn't on a text field must not bring up the phone's keyboard.
    useEffect(() => {
      const box = boxRef.current;
      const press = (e) => {
        whispmind.ui.keepEditorUnfocused?.(e);
        // The focus then stays where it was. In a field of the map, that would keep the keyboard up over the map.
        const field = document.activeElement;
        if (e.defaultPrevented && box.contains(field) && field.matches("input, select") && !field.parentElement.contains(e.target)) field.blur();
      };
      box.addEventListener("mousedown", press, true);
      return () => box.removeEventListener("mousedown", press, true);
    }, []);

    const canAdd = editable && !!info?.database.canEdit && !!(info.columns.place || info.columns.lat);
    modeRef.current = { adding, canAdd, busy: adding || !!draft || !!moving };

    /** Reads the places, and gives the answer. `unasked`: nobody waits for it, so it leaves alone who is moving a pin or adding a place. */
    const load = useCallback(
      async (unasked) => {
        const inTheWay = () => unasked && modeRef.current.busy;
        if (inTheWay()) return;
        // The answer for a view that was left meanwhile no longer counts.
        const mine = unasked ? readings.current : ++readings.current;
        const counts = () => mine === readings.current && !inTheWay();
        try {
          const r = await whispmind.api(`/places?db=${encodeURIComponent(data.databaseId)}${data.viewId ? `&view=${encodeURIComponent(data.viewId)}` : ""}`);
          if (counts()) {
            // The same again changes nothing: the pins would be made anew, and an open card would close.
            setInfo((before) => (JSON.stringify(before) === JSON.stringify(r) ? before : r));
            setError(null);
          }
          return r;
        } catch (e) {
          if (!counts()) return;
          if (e?.status === 401) setSignIn(true);
          else setError(message(e));
        }
      },
      [data.databaseId, data.viewId],
    );
    // For what was saved: the map may show another view by then.
    const loadRef = useRef(load);
    loadRef.current = load;

    useEffect(() => {
      load();
      // Rows change elsewhere (the database's table, another person): read them again when coming back to the page,
      // and every minute while it is shown.
      const again = () => document.visibilityState === "visible" && load(true);
      document.addEventListener("visibilitychange", again);
      window.addEventListener("focus", again);
      const timer = setInterval(again, 60 * 1000);
      return () => {
        document.removeEventListener("visibilitychange", again);
        window.removeEventListener("focus", again);
        clearInterval(timer);
      };
    }, [load]);

    // The map itself, made once.
    useEffect(() => {
      let gone = false;
      Promise.all([loadLeaflet(), loadConfig()])
        .then(([leafletLib, cfg]) => {
          if (gone || !mapEl.current) return;
          L.current = leafletLib;
          const m = leafletLib.map(mapEl.current, { worldCopyJump: true, zoomControl: true }).setView([46.6, 2.4], 5);
          // OpenStreetMap's tile servers refuse requests without a Referer, and Whispmind's pages send none by default
          // (Referrer-Policy: same-origin): the tiles send this site's address, nothing more.
          leafletLib.tileLayer(cfg.tileUrl, { maxZoom: 19, attribution: cfg.attribution, referrerPolicy: "strict-origin-when-cross-origin" }).addTo(m);
          layer.current = leafletLib.layerGroup().addTo(m);
          const pick = (e) => {
            if (!modeRef.current.canAdd) return;
            startDraftRef.current({ lat: e.latlng.lat, lng: e.latlng.lng }, null);
          };
          m.on("click", (e) => modeRef.current.adding && pick(e));
          m.on("contextmenu", pick); // right click, or a long press on a phone
          m.on("moveend", () => {
            const c = m.getCenter();
            setCenter({ lat: c.lat, lng: ((((c.lng + 180) % 360) + 360) % 360) - 180 });
          });
          map.current = m;
          setCenter({ lat: 46.6, lng: 2.4 });
          setReady(true);
        })
        .catch((e) => !gone && setError(message(e)));
      return () => {
        gone = true;
        map.current?.remove();
        map.current = null;
      };
    }, []);

    // Follows the block's size (columns, full screen, a narrowed window).
    useEffect(() => {
      if (!ready || !mapEl.current || typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(() => map.current?.invalidateSize());
      ro.observe(mapEl.current);
      return () => ro.disconnect();
    }, [ready]);

    const statuses = info?.statuses ?? [];
    const statusOf = (id) => statuses.find((s) => s.id === id);
    const visible = useMemo(() => (info?.places ?? []).filter((p) => !shown || shown.includes(p.status ?? "")), [info, shown]);

    // Pins.
    useEffect(() => {
      if (!ready || !info) return;
      const lib = L.current;
      layer.current.clearLayers();
      markers.current.clear();
      // The pin that was to be moved went with the others.
      setMoving(null);
      for (const p of visible) {
        const marker = lib.marker([p.lat, p.lng], { icon: pinIcon(lib, statusOf(p.status)?.color, p.icon), title: p.title, riseOnHover: true });
        marker.bindPopup(() => popupFor(p, marker), { maxWidth: 260 });
        marker.addTo(layer.current);
        markers.current.set(p.id, marker);
      }
      // Not when rows change: the map stays where the person took it.
      const view = info.viewId ?? "";
      if (fitted.current !== view) {
        fitted.current = view;
        fitAll(visible, false);
      }
    }, [ready, info, visible]);

    function fitAll(places = visible, animate = true) {
      const m = map.current;
      if (!m || places.length === 0) return;
      if (places.length === 1) m.setView([places[0].lat, places[0].lng], 12, { animate });
      else m.fitBounds(places.map((p) => [p.lat, p.lng]), { padding: [30, 30], maxZoom: 13, animate });
    }

    function popupFor(p, marker) {
      const el = document.createElement("div");
      el.className = "mp-popup";
      const add = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        el.appendChild(n);
        return n;
      };
      add("b", null, `${isEmoji(p.icon) ? `${p.icon} ` : ""}${p.title || "—"}`);
      if (p.address) add("div", "mp-addr", p.address);
      const meta = add("div", "mp-meta");
      const st = statusOf(p.status);
      if (st) {
        const dot = document.createElement("span");
        dot.className = "mp-dot";
        dot.style.background = pinColor(st.color);
        meta.append(dot, document.createTextNode(st.name));
      }
      const ref = meRef.current;
      if (ref) meta.append(document.createTextNode(`${st ? " · " : ""}${distanceText(distanceKm(ref, p))}`));
      if (p.country && !(p.address ?? "").includes(p.country)) meta.append(document.createTextNode(` · ${p.country}`));
      if (!meta.childNodes.length) meta.remove();
      const acts = add("div", "mp-acts");
      const open = document.createElement("a");
      open.href = pageUrl(p.id);
      open.textContent = `↗ ${T.open}`;
      const go = document.createElement("a");
      go.href = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
      go.target = "_blank";
      go.rel = "noopener noreferrer";
      go.textContent = `🧭 ${T.directions}`;
      acts.append(open, go);
      if (canAddRef.current) {
        const mv = document.createElement("button");
        mv.type = "button";
        mv.textContent = `✥ ${T.move}`;
        mv.onclick = () => {
          marker.closePopup();
          marker.dragging.enable();
          setMoving(p.id);
          marker.once("dragend", async () => {
            marker.dragging.disable();
            const { lat, lng } = marker.getLatLng();
            try {
              await whispmind.api(`/places/${p.id}`, { method: "PATCH", body: { db: data.databaseId, lat, lng } });
              await loadRef.current();
            } catch (e) {
              marker.setLatLng([p.lat, p.lng]);
              setError(message(e));
            }
            setMoving(null);
          });
        };
        acts.append(mv);
      }
      return el;
    }
    const canAddRef = useRef(false);
    canAddRef.current = canAdd;
    const meRef = useRef(null);
    meRef.current = me;
    const startDraftRef = useRef(null);
    startDraftRef.current = startDraft;

    // The place being added: a dashed pin that can be dragged, and a card to name it. `typesOn`: the name takes the focus.
    function startDraft(at, found, typesOn = focusOnOpen()) {
      setAdding(false);
      setAdded(null);
      setDraft({ lat: at.lat, lng: at.lng, title: found?.name ?? "", address: found?.label ?? "", country: found?.country ?? null, status: defaultStatus(), typesOn, looking: false, refused: null, busy: false, error: null });
      if (!found) lookUp(at);
    }
    // What lies at a point. It counts although the pin was dragged a little meanwhile; without it a place can be added too.
    function lookUp(at) {
      const answered = (more) => setDraft((d) => (d?.at === at ? { ...d, looking: false, ...more(d) } : d));
      setDraft((d) => ({ ...d, at, looking: true }));
      whispmind.api(`/reverse?lat=${at.lat}&lng=${at.lng}`).then(
        ({ result }) => answered((d) => ({ refused: null, title: d.title || result?.name || "", address: result?.label ?? "", country: result?.country ?? null })),
        (e) => answered(() => ({ refused: message(e) })),
      );
    }
    const defaultStatus = () => (statuses.find((s) => s.id === "todo") ?? statuses[0])?.id ?? null;

    useEffect(() => {
      const lib = L.current;
      const m = map.current;
      if (!ready || !lib || !m) return;
      if (!draft) {
        draftMarker.current?.remove();
        draftMarker.current = null;
        return;
      }
      if (!draftMarker.current) {
        draftMarker.current = lib.marker([draft.lat, draft.lng], { icon: pinIcon(lib, null, null, true), draggable: canAdd, zIndexOffset: 1000 }).addTo(m);
        draftMarker.current.on("dragend", () => {
          const { lat, lng } = draftMarker.current.getLatLng();
          setDraft((d) => (d ? { ...d, lat, lng } : d));
        });
      } else draftMarker.current.setLatLng([draft.lat, draft.lng]);
    }, [ready, draft?.lat, draft?.lng, !!draft]);

    const saveDraft = async () => {
      setDraft((d) => ({ ...d, busy: true, error: null }));
      try {
        const { place } = await whispmind.api("/places", {
          method: "POST",
          body: { db: data.databaseId, title: draft.title.trim(), lat: draft.lat, lng: draft.lng, address: draft.address || null, country: draft.country, status: draft.status },
        });
        setDraft(null);
        // Said only of a place that is left out from the beginning: one that leaves the view later is no news of the adding.
        const now = await loadRef.current();
        if (now?.viewId && !now.places.some((p) => p.id === place.id)) setAdded(place.id);
      } catch (e) {
        setDraft((d) => ({ ...d, busy: false, error: message(e) }));
      }
    };

    // Where the user is. Pressed again, the list follows the map again, which stays where it is.
    const locate = () => {
      if (locating) return;
      if (me) return setMe(null);
      if (!window.isSecureContext) return setError(T.insecure);
      if (!navigator.geolocation) return setError(T.noGeo);
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocating(false);
          setError(null);
          const at = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setMe(at);
          map.current?.setView([at.lat, at.lng], 11);
        },
        (e) => {
          setLocating(false);
          setError(e.code === 1 ? T.denied : message(e.message || e));
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 60 * 1000 },
      );
    };
    useEffect(() => {
      const lib = L.current;
      if (!ready || !lib || !me) return;
      const marker = lib.marker([me.lat, me.lng], { icon: lib.divIcon({ className: "", html: '<div class="mp-me"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false, zIndexOffset: 500 }).addTo(map.current);
      return () => marker.remove();
    }, [ready, me]);

    const flyTo = (p, zoom = 14) => {
      const m = map.current;
      if (!m) return;
      m.setView([p.lat, p.lng], Math.max(m.getZoom(), zoom));
      const marker = markers.current.get(p.id);
      if (marker) setTimeout(() => marker.openPopup(), 50);
    };

    // Full screen: the box covers the window; Escape leaves it.
    useEffect(() => {
      setTimeout(() => map.current?.invalidateSize(), 60);
      if (!full) return;
      const esc = (e) => e.key === "Escape" && !e.defaultPrevented && !forInputMethod(e) && setFull(false);
      document.addEventListener("keydown", esc);
      document.body.style.overflow = "hidden";
      return () => {
        document.removeEventListener("keydown", esc);
        document.body.style.overflow = "";
      };
    }, [full]);

    // Nearest places, to the user's position or to the middle of the map.
    const origin = me ?? center;
    const near = useMemo(() => {
      if (!origin) return [];
      return visible
        .map((p) => ({ p, d: distanceKm(origin, p) }))
        .filter((x) => !radius || x.d <= radius)
        .sort((a, b) => a.d - b.d);
    }, [visible, origin?.lat, origin?.lng, radius]);

    const placesFor = (text) => (info?.places ?? []).filter((p) => norm(`${p.title} ${p.address ?? ""} ${p.country ?? ""}`).includes(norm(text))).slice(0, 5);
    const pickFound = (o, typesOn) => {
      if (o.kind === "place") return flyTo(o.p);
      const r = o.r;
      map.current?.setView([r.lat, r.lng], r.kind === "city" || r.kind === "administrative" ? 11 : 14);
      if (canAdd) startDraft({ lat: r.lat, lng: r.lng }, r, typesOn);
    };

    if (signIn) return h("div", { className: "mp-box mp-pad" }, h("div", { className: "mp-head" }, "🗺️ ", T.title), h("div", { className: "mp-note" }, T.signIn));

    const view = info?.views?.find((v) => v.id === info.viewId);
    const leftOut = !!view && !!added && !info.places.some((p) => p.id === added);
    const showView = (id) => {
      const { viewId: _, ...rest } = data;
      setAdded(null);
      setData(id ? { ...rest, viewId: id } : rest);
    };

    const btn = (props, ...children) => h("button", { type: "button", className: "mp-btn", ...props }, ...children);

    return h(
      "div",
      { className: `mp-box${full ? " mp-full" : ""}`, ref: boxRef, "data-map": "" },
      h(
        "div",
        { className: "mp-bar" },
        h(SearchField, { placesFor, onPick: pickFound, floating: true }),
        // Not turned off while it looks: it would lose the focus, and with it the way to end it with the keyboard.
        btn({ onClick: locate, disabled: !ready, "aria-disabled": locating, "aria-pressed": !!me, title: me ? T.nearMeEnd : T.nearMe }, "📍 ", locating ? T.locating : T.nearMe),
        canAdd && btn({ onClick: () => (setDraft(null), setAdding(!adding)), "aria-pressed": adding }, "＋ ", T.add),
        btn({ className: "mp-btn mp-icon", onClick: () => fitAll(), disabled: !visible.length, title: T.fit, "aria-label": T.fit }, "⤢"),
        btn({ className: "mp-btn mp-icon", onClick: () => setFull(!full), title: full ? T.exitFullscreen : T.fullscreen, "aria-label": full ? T.exitFullscreen : T.fullscreen }, full ? "✕" : "⛶"),
      ),
      statuses.length > 1 &&
        h(
          "div",
          { className: "mp-chips" },
          h("button", { type: "button", className: "mp-chip", "aria-pressed": !shown, onClick: () => setShown(null) }, T.all),
          statuses.map((s) =>
            h(
              "button",
              {
                key: s.id,
                type: "button",
                className: "mp-chip",
                "aria-pressed": !!shown?.includes(s.id),
                onClick: () => {
                  const next = shown?.includes(s.id) ? shown.filter((x) => x !== s.id) : [...(shown ?? []), s.id];
                  setShown(next.length ? next : null);
                },
              },
              h("span", { className: "mp-dot", style: { background: pinColor(s.color) } }),
              s.name,
            ),
          ),
        ),
      h(
        "div",
        { className: `mp-wrap${adding ? " mp-adding" : ""}`, style: { marginTop: statuses.length > 1 ? 6 : 0 } },
        // Leaflet adds its own classes to this element: React must never rewrite its className.
        h("div", { ref: mapEl, className: "mp-map" }),
        !ready && !error && h("div", { className: "mp-hint" }, T.loading),
        adding && h("div", { className: "mp-hint" }, T.addHint),
        moving && h("div", { className: "mp-hint" }, T.moveHint),
        draft &&
          h(
            "div",
            { className: "mp-card" },
            h("input", {
              className: "mp-input",
              value: draft.title,
              placeholder: T.namePlaceholder,
              "aria-label": T.name,
              autoFocus: draft.typesOn,
              onChange: (e) => setDraft({ ...draft, title: e.target.value }),
              onKeyDown: (e) => {
                if (forInputMethod(e)) return;
                if (e.key === "Enter" && !draft.busy) saveDraft();
                if (e.key === "Escape") setDraft(null);
              },
            }),
            h("div", { className: "mp-addr" }, draft.looking ? T.lookingUp : draft.address || formatCoords(draft.lat, draft.lng)),
            draft.refused &&
              h(
                "div",
                { className: "mp-row", style: { margin: "0 0 8px" } },
                !draft.looking && h("span", { className: "mp-error", role: "alert", style: { flex: "1 1 160px", margin: 0, lineHeight: 1.4 } }, draft.refused),
                // Not turned off while it looks: it would lose the focus.
                btn({ "aria-disabled": draft.looking, onClick: () => draft.looking || lookUp({ lat: draft.lat, lng: draft.lng }) }, T.tryAgain),
              ),
            h(
              "div",
              { className: "mp-row", style: { marginTop: 0 } },
              statuses.length > 0 &&
                h(
                  "select",
                  { className: "mp-input", style: { width: "auto" }, value: draft.status ?? "", "aria-label": T.status, onChange: (e) => setDraft({ ...draft, status: e.target.value || null }) },
                  statuses.map((s) => h("option", { key: s.id, value: s.id }, s.name)),
                ),
              h("span", { style: { flex: 1 } }),
              btn({ onClick: () => setDraft(null) }, T.cancel),
              btn({ className: "mp-btn mp-primary", disabled: draft.busy, onClick: saveDraft }, draft.busy ? T.adding : T.addToList),
            ),
            draft.error && h("div", { className: "mp-error", role: "alert" }, draft.error),
          ),
      ),
      error && h("div", { className: "mp-error mp-pad", role: "alert", style: { paddingTop: 6, paddingBottom: 0 } }, error),
      h("div", { role: "status" }, (leftOut || info?.viewGone) && h("div", { className: "mp-note", style: { padding: "2px 12px 0" } }, leftOut ? T.addedLeftOut : T.viewGone)),
      h(
        "div",
        { className: "mp-list" },
        h(
          "div",
          { className: "mp-list-head" },
          h("b", null, T.nearby),
          h("span", { className: "mp-sub" }, me ? T.aroundMe : T.aroundCenter, whispmind.locale === "ar" ? "، " : ", ", T.within),
          h(
            "select",
            {
              className: "mp-input",
              value: radius,
              onChange: (e) => {
                const r = Number(e.target.value);
                setRadius(r);
                setLimit(PAGE);
                if (editable) setData({ ...data, radius: r });
              },
            },
            RADII.map((r) => h("option", { key: r, value: r }, r ? fmt(T.km, { n: r }) : T.anywhere)),
          ),
        ),
        info && !info.places.length
          ? h("div", { className: "mp-note" }, T.none)
          : near.length === 0 && info
            ? h("div", { className: "mp-note" }, T.noneNear)
            : h(
                "ul",
                { className: "mp-items" },
                near.slice(0, limit).map(({ p, d }) => {
                  const st = statusOf(p.status);
                  return h(
                    "li",
                    { key: p.id },
                    h(
                      "button",
                      { type: "button", className: "mp-item", onClick: () => flyTo(p) },
                      h("span", { className: "mp-dot", style: { background: pinColor(st?.color) }, title: st?.name }),
                      h("span", { className: "mp-name" }, `${isEmoji(p.icon) ? `${p.icon} ` : ""}${p.title || "—"}`, p.country && h("small", null, p.country)),
                      h("span", { className: "mp-dist" }, distanceText(d)),
                    ),
                  );
                }),
              ),
        near.length > limit && h("button", { type: "button", className: "mp-link", onClick: () => setLimit(limit + PAGE * 2) }, T.more),
        h(
          "div",
          { className: "mp-foot" },
          editable && info?.views
            ? h(
                "label",
                null,
                h("span", { className: "mp-sub" }, T.shows),
                h(
                  "select",
                  { className: "mp-input", value: data.viewId ?? "", onChange: (e) => showView(e.target.value) },
                  // Of a view that is gone: all places are shown, and choosing them ends the notice about it.
                  data.viewId && !info.views.some((v) => v.id === data.viewId) && h("option", { value: data.viewId, hidden: true }, T.allPlaces),
                  h("option", { value: "" }, T.allPlaces),
                  info.views.map((v) => h("option", { key: v.id, value: v.id }, v.name || "—")),
                ),
              )
            : view && h("span", { className: "mp-sub" }, `${T.shows}${whispmind.locale === "fr" ? "\u00a0" : ""}: ${view.name || "—"}`),
          info && h("a", { className: "mp-link", href: pageUrl(info.database.id) }, `${isEmoji(info.database.icon) ? info.database.icon : "🗂️"} ${T.openDb}`),
          editable && h("button", { type: "button", className: "mp-link", onClick: () => setData({}) }, T.otherDb),
          info?.unplaced > 0 && h("span", { className: "mp-sub" }, fmt(T.unplaced, { n: info.unplaced })),
          info && editable && !canAdd && info.database && !info.database.canEdit && h("span", { className: "mp-sub" }, T.readOnly),
        ),
      ),
    );
  }

  function MapBlock(props) {
    return props.data?.databaseId ? h(MapView, { ...props, key: props.data.databaseId }) : h(Setup, props);
  }

  // --- The "Place" column type --------------------------------------------------------------------

  function PlaceDialog({ value, close }) {
    const [text, setText] = useState(value ?? "");
    const [error, setError] = useState(null);
    const [locating, setLocating] = useState(false);
    const { Modal, Button } = whispmind.ui;
    const save = () => {
      if (!text.trim()) return close({ value: null });
      const c = parseCoords(text);
      if (!c) return setError(T.badCoords);
      close({ value: formatCoords(c.lat, c.lng) });
    };
    const locate = () => {
      if (!window.isSecureContext) return setError(T.insecure);
      if (!navigator.geolocation) return setError(T.noGeo);
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocating(false);
          setText(formatCoords(pos.coords.latitude, pos.coords.longitude));
        },
        (e) => {
          setLocating(false);
          setError(e.code === 1 ? T.denied : String(e.message || e));
        },
        { timeout: 15000 },
      );
    };
    return h(
      Modal,
      { title: `📍 ${T.placeDialog}`, onClose: () => close() },
      h(
        "div",
        { className: "mp-dialog" },
        // The first field: the dialog gives it the focus itself, except on a phone.
        h(SearchField, {
          onPick: ({ r }) => {
            setText(formatCoords(r.lat, r.lng));
            setError(null);
          },
        }),
        h(
          "label",
          { style: { display: "grid", gap: 4, fontSize: 12 } },
          T.coords,
          h("input", {
            className: "mp-input",
            value: text,
            placeholder: "48.85837, 2.29448",
            onChange: (e) => {
              setText(e.target.value);
              setError(null);
            },
            onKeyDown: (e) => e.key === "Enter" && !forInputMethod(e) && save(),
          }),
          h("span", { className: "mp-help" }, T.coordsHelp),
        ),
        error && h("div", { className: "mp-error", role: "alert" }, error),
        h(
          "div",
          { className: "mp-acts" },
          h(Button, { variant: "ghost", onClick: locate, disabled: locating }, `📍 ${locating ? T.locating : T.myPosition}`),
          h("span", { style: { flex: 1 } }),
          value && h(Button, { variant: "ghost", onClick: () => close({ value: null }) }, T.clear),
          h(Button, { variant: "primary", onClick: save }, T.save),
        ),
      ),
    );
  }

  function PlaceCell({ value, setValue, editable }) {
    const c = parseCoords(value ?? "");
    const label = c ? formatCoords(c.lat, c.lng) : value;
    const osm = c ? `https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=15/${c.lat}/${c.lng}` : null;
    const edit = async (e) => {
      e.stopPropagation();
      const r = await whispmind.ui.showDialog((close) => h(PlaceDialog, { value, close }));
      if (r) setValue(r.value);
    };
    if (!editable) {
      return value ? h("span", { className: "mp-cell" }, osm ? h("a", { href: osm, target: "_blank", rel: "noopener noreferrer", title: T.showOnMap, onClick: (e) => e.stopPropagation() }, `📍 ${label}`) : label) : null;
    }
    return h(
      "span",
      { className: "mp-cell" },
      h("button", { type: "button", onClick: edit }, value ? `📍 ${label}` : h("span", { className: "mp-ph" }, "📍")),
      osm && h("a", { href: osm, target: "_blank", rel: "noopener noreferrer", title: T.showOnMap, "aria-label": T.showOnMap, onClick: (e) => e.stopPropagation(), style: { opacity: 0.55, fontSize: 11 } }, "↗"),
    );
  }

  whispmind.registerBlock("map", MapBlock);
  whispmind.registerPropertyType("place", { Cell: PlaceCell });
}
