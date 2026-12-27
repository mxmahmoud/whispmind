// "map" plugin, server side. The places live in an ordinary Whispmind database: a row per place, its coordinates in a
// "Place" column ("48.85837, 2.29448", the plugin's own column type) or in two number columns (latitude, longitude).
// Rows are read and written through Whispmind's API as the user, so a person only sees and changes the places they could
// see and change in the database itself. Addresses are looked up with a Nominatim server (OpenStreetMap's by default),
// called from here so that its usage rules (one request a second, an identified client) are kept in one place.

export const TEXTS = {
  en: {
    database: "Places to visit",
    place: "Place",
    address: "Address",
    country: "Country",
    status: "Status",
    todo: "To see",
    visited: "Seen",
    needPage: "Put the map in a page you can edit to create the database there.",
    noDatabase: "This database no longer exists, or you can't open it.",
    noCoords: "This database has no column for the coordinates: add a \"Place\" column (type Place), or two number columns named Latitude and Longitude.",
    badCoords: "Those aren't coordinates on Earth.",
    badQuery: "Type at least two characters.",
    geocoderDown: "The address search can't be reached: {error}",
    geocoderError: "The address search answered: {error}",
    geocoderBusy: "Many are searching right now, try again in a moment.",
  },
  fr: {
    database: "Lieux à visiter",
    place: "Lieu",
    address: "Adresse",
    country: "Pays",
    status: "Statut",
    todo: "À voir",
    visited: "Vu",
    needPage: "Placez la carte dans une page que vous pouvez modifier pour y créer la base.",
    noDatabase: "Cette base n'existe plus, ou vous ne pouvez pas l'ouvrir.",
    noCoords: "Cette base n'a pas de colonne pour les coordonnées : ajoutez une colonne « Lieu » (type Lieu), ou deux colonnes nombre nommées Latitude et Longitude.",
    badCoords: "Ce ne sont pas des coordonnées terrestres.",
    badQuery: "Tapez au moins deux caractères.",
    geocoderDown: "Impossible de joindre la recherche d'adresse : {error}",
    geocoderError: "La recherche d'adresse a répondu : {error}",
    geocoderBusy: "Beaucoup de recherches en ce moment, réessayez dans un instant.",
  },
  de: {
    database: "Ausflugsziele",
    place: "Ort",
    address: "Adresse",
    country: "Land",
    status: "Status",
    todo: "Noch ansehen",
    visited: "Gesehen",
    needPage: "Setz die Karte auf eine Seite, die du bearbeiten darfst, um die Datenbank dort anzulegen.",
    noDatabase: "Diese Datenbank gibt es nicht mehr, oder du darfst sie nicht öffnen.",
    noCoords: "Diese Datenbank hat keine Spalte für die Koordinaten: Füge eine Spalte vom Typ „Ort“ hinzu, oder zwei Zahlenspalten namens Breitengrad und Längengrad.",
    badCoords: "Das sind keine Koordinaten auf der Erde.",
    badQuery: "Gib mindestens zwei Zeichen ein.",
    geocoderDown: "Die Adresssuche ist nicht erreichbar: {error}",
    geocoderError: "Die Adresssuche hat geantwortet: {error}",
    geocoderBusy: "Gerade suchen viele, versuch es gleich noch einmal.",
  },
  es: {
    database: "Lugares para visitar",
    place: "Lugar",
    address: "Dirección",
    country: "País",
    status: "Estado",
    todo: "Por ver",
    visited: "Visto",
    needPage: "Pon el mapa en una página que puedas editar para crear ahí la base de datos.",
    noDatabase: "Esta base de datos ya no existe, o no puedes abrirla.",
    noCoords: "Esta base de datos no tiene ninguna columna para las coordenadas: añade una columna de tipo «Lugar», o dos columnas de números llamadas Latitud y Longitud.",
    badCoords: "Esas coordenadas no existen en la Tierra.",
    badQuery: "Escribe al menos dos caracteres.",
    geocoderDown: "No se puede acceder a la búsqueda de direcciones: {error}",
    geocoderError: "La búsqueda de direcciones respondió: {error}",
    geocoderBusy: "Hay muchas búsquedas en este momento, inténtalo de nuevo enseguida.",
  },
  it: {
    database: "Luoghi da visitare",
    place: "Luogo",
    address: "Indirizzo",
    country: "Paese",
    status: "Stato",
    todo: "Da vedere",
    visited: "Visto",
    needPage: "Metti la mappa in una pagina che puoi modificare per crearvi il database.",
    noDatabase: "Questo database non esiste più, o non puoi aprirlo.",
    noCoords: "Questo database non ha una colonna per le coordinate: aggiungi una colonna di tipo «Luogo», oppure due colonne numeriche chiamate Latitudine e Longitudine.",
    badCoords: "Queste coordinate non esistono sulla Terra.",
    badQuery: "Scrivi almeno due caratteri.",
    geocoderDown: "La ricerca degli indirizzi non è raggiungibile: {error}",
    geocoderError: "La ricerca degli indirizzi ha risposto: {error}",
    geocoderBusy: "In questo momento stanno cercando in molti, riprova tra poco.",
  },
};

const DEFAULT_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const DEFAULT_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const DEFAULT_GEOCODER = "https://nominatim.openstreetmap.org";
/** Results of the address search, kept a day (the same towns are looked up again and again). */
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 1000;
/** Nominatim's public server allows one request a second. */
const GEOCODER_GAP_MS = 1100;
/** Rather than keep somebody waiting longer than this for their turn, the search says that many are searching. */
const MAX_WAIT_MS = 5000;
/** How many searches of one person may wait for their turn. */
const MAX_WAITING = 2;

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
const DECIMAL = "(-?\\d{1,3}\\.\\d+)";
/** Coordinates and nothing else, or in the link of a map. */
const COORDS = [
  `^\\s*${NUM}(?:\\s*[,;]\\s*|\\s+)${NUM}\\s*$`,
  `!3d${NUM}!4d${NUM}`, // the pin of https://www.google.com/maps/place/…/@48.85,2.29,17z/data=…!3d48.86!4d2.3
  `[?&]mlat=${NUM}&mlon=${NUM}`, // https://www.openstreetmap.org/?mlat=48.85&mlon=2.29
  `^\\s*(?:https?|geo)\\S*?[=/:@]${NUM},(?:\\+|%20)?${NUM}(?![\\w.+%])`, // …/@48.85,2.29,17z, …?q=48.85,2.29, geo:48.85,2.29
  `#map=[\\d.]+/${NUM}/${NUM}`, // https://www.openstreetmap.org/#map=15/48.85/2.29
].map((one) => new RegExp(one));
/** Among other words only with decimals: "Flat 3, 10 Downing Street" is an address. */
const COORDS_IN_TEXT = new RegExp(`(?:^|[^\\d.])${DECIMAL}\\s*[,;]\\s*${DECIMAL}(?![\\d.])`);

/**
 * "48.85837, 2.29448" (also "48.85837 2.29448", or a Google Maps / OpenStreetMap link) → { lat, lng }, or null.
 * `alone`: not when they stand among other words.
 */
export function parseCoords(text, alone = false) {
  if (typeof text !== "string") return null;
  const written = text.replace(/%2C/gi, ",");
  for (const pattern of alone ? COORDS : [...COORDS, COORDS_IN_TEXT]) {
    const m = written.match(pattern);
    if (m && validCoords(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
  }
  return null;
}

/** The coordinates to write where `text` stands: when it says more than where a place is, its other words stay. */
const withCoords = (text, coords) =>
  parseCoords(text) && !parseCoords(text, true) ? text.replace(COORDS_IN_TEXT, (found, lat) => found.slice(0, found.indexOf(lat)) + coords) : coords;

/** An address on the web: nothing that an address search could find. */
const isLink = (text) => /^\s*https?:\/\//i.test(text);

export const validCoords = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** How the plugin writes coordinates in a "Place" cell: five decimals, about a metre. */
export const formatCoords = (lat, lng) => `${+lat.toFixed(5)}, ${+lng.toFixed(5)}`;

const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** A column's name as plain words: "Breiten-/Längengrad" is "breiten langengrad", "geoLat1" is "geo lat 1". */
const words = (name) =>
  norm(String(name ?? "").replace(/\p{Ll}(?=\p{Lu})|\p{L}(?=\d)|\d(?=\p{L})|\p{Lu}(?=\p{Lu}\p{Ll})/gu, "$& "))
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const LAT = "lat|latitude|latitud|latitudine|breiten(?:grad)?";
const LNG = "lng|long?|longitude|longitud|longitudine|lae?ngengrad";
/** Words that say "coordinates" wherever they stand in a name, also at the end of a longer one ("Geokoordinaten"). */
const COORDINATES = new RegExp(
  `\\b(?:\\w*(?:coords?|coordinates?|coordonnees?|coordenadas?|coordinat[ae]|koordinaten?)|gps|geo ?(?:locations?|positions?|localisation|localizacion|localizzazione)|(?:${LAT}) ?(?:(?:and|et|und|y|e) )?(?:${LNG}))\\b`,
);
/** Words that do so only alone: a "Job position" is no place on Earth. */
const POSITION = /^(?:positions?|locations?|places?|lieux?|emplacements?|standorte?|posicion|ubicacion|posizione)$/;
/** What may stand beside those: "Location link", "My location", "Position actuelle", "Lieu 2". */
const BESIDE =
  /^(?:google|openstreetmap|osm|maps?|carte|karte|mapa|mappa|links?|url|lien|enlace|pin|on|the|sur|la|auf|der|en|el|sulla|my|exact|current|ma|mon|exacte?|actuel(?:le)?|meine?|genaue[rs]?|exakte[rs]?|aktuelle[rs]?|mi|exacta|actual|mia|esatta|attuale|\d+)$/;
const namesCoordinates = (name) => COORDINATES.test(words(name));
function namesPosition(name) {
  const said = words(name)
    .split(" ")
    .filter((word) => !BESIDE.test(word));
  return said.length > 0 && said.every((word) => POSITION.test(word));
}
// The short forms only at the beginning: "How long" is no longitude.
const namesLatitude = (name) => /^lat(?![a-z])|\blatitude|\b(?:latitud|latitudine|breitengrad|geogra(?:f|ph)ische breite)\b/.test(words(name));
const namesLongitude = (name) => /^(?:lng|long?)(?![a-z])|\blongitude|\b(?:longitud|longitudine|lae?ngengrad|geogra(?:f|ph)ische lae?nge)\b/.test(words(name));
const namesAddress = (name) => /adres|addr|direccion|indirizzo/.test(words(name));
/** An e-mail address, that is; "Mailing address" and "Postal mail address" are where the post goes. */
const namesEmail = (name) => /\b(?:e ?mail|mail(?!ing|box)|courriel|correo|posta elettronica)/.test(words(name)) && !/\bpostale?\b/.test(words(name));

/**
 * Which columns of a database hold what: coordinates (a Place column, or latitude and longitude numbers, or a text
 * column named like one holding coordinates), and optionally the address, country and status. Found by type and name,
 * so that any database with coordinates works, not only the one the plugin creates.
 */
export function detectColumns(properties, pluginId = "map") {
  const named = (p, re) => re.test(norm(p.name));
  const isText = (p) => p.type === "text" || p.type === "url";
  const isPlace = (p) => p.type === "plugin" && p.config?.plugin?.id === pluginId && p.config.plugin.type === "place";
  const pick = (...tests) => {
    for (const test of tests) {
      const p = properties.find(test);
      if (p) return p.id;
    }
    return null;
  };
  const title = pick((p) => p.type === "title");
  const latCol = pick((p) => p.type === "number" && namesLatitude(p.name));
  const lngCol = pick((p) => p.type === "number" && namesLongitude(p.name));
  const pair = latCol && lngCol ? { lat: latCol, lng: lngCol } : null;
  // Where a new place is written. Beside latitude and longitude, a text "Location" says where that is in words.
  const place = pick(isPlace, (p) => isText(p) && namesCoordinates(p.name)) ?? (pair ? null : pick((p) => isText(p) && namesPosition(p.name)));
  // Every column a row's coordinates may be read from: a database can have a Place column and also a text "Coordinates"
  // column, or latitude and longitude, filled by hand or by an import. `own`: the column is there for nothing else.
  const sources = [
    ...properties.filter(isPlace).map((p) => ({ place: p.id, own: true })),
    ...properties.filter((p) => isText(p) && (namesCoordinates(p.name) || namesPosition(p.name))).map((p) => ({ place: p.id })),
    ...(pair ? [pair] : []),
  ];
  const address = pick((p) => isText(p) && p.id !== place && namesAddress(p.name) && !namesEmail(p.name));
  const country = pick((p) => (isText(p) || p.type === "select") && /^(?:pays|country)\b|^(?:land|pais|paese)$/.test(words(p.name)));
  const status = pick((p) => p.type === "select" && named(p, /statu|etat|state|estado|stato/), (p) => p.type === "select" && p.id !== country);
  return { title, place, lat: place ? null : (pair?.lat ?? null), lng: place ? null : (pair?.lng ?? null), address, country, status, sources };
}

/** The coordinates that a row has in one of the `sources` of its database, or null. */
function readCoords(values, source, alone) {
  if (source.place) return parseCoords(values[source.place], alone);
  const lat = values[source.lat];
  const lng = values[source.lng];
  return validCoords(lat, lng) ? { lat, lng } : null;
}
/** Which of them a row's place is read from. Numbers come before coordinates found somewhere in a text. */
export const sourceOf = (values, sources) => sources.find((one) => readCoords(values, one, true)) ?? sources.find((one) => readCoords(values, one));

export function activate(whispmind) {
  const lang = () => TEXTS[whispmind.locale()] ?? TEXTS.en;
  const text = (key, vars = {}) => lang()[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const fail = (status, code, key, vars) => new whispmind.HttpError(status, code, text(key, vars));
  const api = (user, method, path, body) => whispmind.request(user.id, method, path, body);
  const setting = (key, fallback) => String(whispmind.settings[key] ?? "").trim() || fallback;

  /** Every row of a database (the API gives them a thousand at a time). */
  async function allRows(user, databaseId) {
    const rows = [];
    let cursor;
    for (;;) {
      const page = await api(user, "POST", `/databases/${databaseId}/query`, { limit: 1000, ...(cursor ? { cursor } : {}) });
      rows.push(...page.rows);
      if (!page.nextCursor) return { rows, properties: page.properties };
      cursor = page.nextCursor;
    }
  }

  /** The database's details, or a 404 the user can read. */
  async function database(user, databaseId) {
    if (typeof databaseId !== "string" || !whispmind.pages.role(user.id, databaseId)) throw fail(404, "map_no_database", "noDatabase");
    const { database: db } = await api(user, "GET", `/databases/${databaseId}`).catch(() => {
      throw fail(404, "map_no_database", "noDatabase");
    });
    return db;
  }

  const statusesOf = (properties, columns) =>
    (properties.find((p) => p.id === columns.status)?.config?.options ?? []).map((o) => ({ id: o.id, name: o.name, color: o.color ?? "gray" }));

  /** A row as a place on the map, or null when it has no coordinates. */
  function toPlace(row, columns, properties) {
    const v = row.values ?? {};
    const source = sourceOf(v, columns.sources);
    if (!source) return null;
    const coords = readCoords(v, source);
    const country = columns.country ? v[columns.country] : null;
    const countryName = typeof country === "string" ? (properties.find((p) => p.id === columns.country)?.config?.options?.find((o) => o.id === country)?.name ?? country) : null;
    return {
      id: row.id,
      title: row.title ?? "",
      icon: row.icon ?? null,
      lat: coords.lat,
      lng: coords.lng,
      address: columns.address && typeof v[columns.address] === "string" ? v[columns.address] : null,
      country: countryName,
      status: columns.status && typeof v[columns.status] === "string" ? v[columns.status] : null,
    };
  }

  /** What to write into the column or the two columns of `into`. `before`: what the row holds by now. */
  function coordValues(into, lat, lng, before = {}) {
    if (!validCoords(lat, lng)) throw fail(400, "map_bad_coords", "badCoords");
    if (into.place) return { [into.place]: withCoords(before[into.place], formatCoords(lat, lng)) };
    if (into.lat && into.lng) return { [into.lat]: lat, [into.lng]: lng };
    throw fail(409, "map_no_coords", "noCoords");
  }

  // --- Creating the database ----------------------------------------------------------------------

  async function createDatabase(user, pageId) {
    const role = typeof pageId === "string" ? whispmind.pages.role(user.id, pageId) : null;
    if (!role || role === "viewer" || role === "commenter") throw fail(403, "map_need_page", "needPage");
    const { page } = await api(user, "GET", `/pages/${pageId}`);
    const { database: db } = await api(user, "POST", "/databases", { workspaceId: page.workspaceId, parentId: pageId, title: text("database") });
    await api(user, "PATCH", `/pages/${db.id}`, { icon: "📍" }).catch(() => {});
    const prop = (name, type, config = {}) => api(user, "POST", `/databases/${db.id}/properties`, { name, type, config });
    await prop(text("status"), "select", {
      options: [
        { id: "todo", name: text("todo"), color: "blue" },
        { id: "visited", name: text("visited"), color: "green" },
      ],
    });
    await prop(text("place"), "plugin", { plugin: { id: whispmind.id, type: "place" } });
    await prop(text("address"), "text");
    await prop(text("country"), "text");
    return db.id;
  }

  // --- Address search (Nominatim) ----------------------------------------------------------------

  const cache = new Map();
  let nextSlot = 0;
  /** How many searches wait for their turn, by person. */
  const waiting = new Map();
  /**
   * Waits for the next free second, so that the geocoder is never called more than once a second. Refuses at once when
   * the wait would be long or the person has others waiting, so that nobody takes the search away from everybody.
   */
  async function slot(userId) {
    // Not Date.now(): the clock may be set back.
    const now = performance.now();
    const at = Math.max(now, nextSlot);
    const others = waiting.get(userId) ?? 0;
    if (at - now > MAX_WAIT_MS || others >= MAX_WAITING) throw fail(429, "map_geocoder_busy", "geocoderBusy");
    nextSlot = at + GEOCODER_GAP_MS;
    if (at === now) return;
    waiting.set(userId, others + 1);
    await new Promise((r) => setTimeout(r, at - now));
    if (waiting.get(userId) > 1) waiting.set(userId, waiting.get(userId) - 1);
    else waiting.delete(userId);
  }

  async function geocoder(user, path, params) {
    const base = setting("geocoderUrl", DEFAULT_GEOCODER).replace(/\/+$/, "");
    const email = setting("contactEmail", "");
    const query = new URLSearchParams({ format: "jsonv2", addressdetails: "1", "accept-language": whispmind.locale(), ...params, ...(email ? { email } : {}) });
    const url = `${base}/${path}?${query}`;
    const hit = cache.get(url);
    if (hit && hit.at > Date.now() - CACHE_TTL_MS) return hit.value;
    await slot(user.id);
    let res;
    try {
      res = await fetch(url, { headers: { "user-agent": "Whispmind map plugin (self-hosted notes app)", accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    } catch (e) {
      throw fail(502, "map_geocoder_down", "geocoderDown", { error: e?.cause?.code ?? e?.message ?? String(e) });
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw fail(502, "map_geocoder_error", "geocoderError", { error: data?.error?.message ?? data?.error ?? `HTTP ${res.status}` });
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(url, { at: Date.now(), value: data });
    return data;
  }

  /** A Nominatim result as the browser gets it. */
  const toResult = (r) => {
    const label = String(r.display_name ?? "");
    const a = r.address ?? {};
    const name = r.name || a.tourism || a.amenity || a.road || label.split(",")[0] || "";
    return { name, label, lat: Number(r.lat), lng: Number(r.lon), country: a.country ?? null, kind: r.type ?? null };
  };

  // --- Routes ---------------------------------------------------------------------------------------

  // The map's tiles: shared pages need them too.
  whispmind.route("GET", "/config", () => ({ tileUrl: setting("tileUrl", DEFAULT_TILES), attribution: setting("tileAttribution", DEFAULT_ATTRIBUTION) }), { public: true });

  // Databases the map can show.
  whispmind.route("GET", "/databases", async ({ user }) => {
    const { databases } = await api(user, "GET", "/databases");
    return { databases: databases.map((d) => ({ id: d.id, title: d.title, icon: d.icon })) };
  });

  // Creates a "Places to visit" database under the page.
  whispmind.route("POST", "/databases", async ({ user, body }) => ({ databaseId: await createDatabase(user, body?.pageId) }));

  // The places of a database: rows with coordinates.
  whispmind.route("GET", "/places", async ({ user, query }) => {
    const db = await database(user, query.db);
    const { rows, properties } = await allRows(user, db.id);
    const columns = detectColumns(properties, whispmind.id);
    const places = [];
    let unplaced = 0;
    for (const row of rows) {
      const place = toPlace(row, columns, properties);
      if (place) places.push(place);
      else unplaced++;
    }
    return {
      database: { id: db.id, title: db.title, icon: db.icon, canEdit: db.role === "editor" || db.role === "full" },
      columns,
      statuses: statusesOf(properties, columns),
      places,
      unplaced,
    };
  });

  // Adds a place: a new row.
  whispmind.route("POST", "/places", async ({ user, body }) => {
    const db = await database(user, body?.db);
    const columns = detectColumns(db.properties, whispmind.id);
    const values = coordValues(columns, Number(body.lat), Number(body.lng));
    if (columns.address && body.address) values[columns.address] = String(body.address).slice(0, 2000);
    const country = columns.country && db.properties.find((p) => p.id === columns.country);
    if (country && body.country && country.type !== "select") values[columns.country] = String(body.country).slice(0, 200);
    if (country?.type === "select" && body.country && country.config?.options?.some((o) => norm(o.name) === norm(body.country))) values[columns.country] = String(body.country);
    if (columns.status && body.status) values[columns.status] = String(body.status);
    const title = String(body.title ?? "").trim().slice(0, 500);
    const { row } = await api(user, "POST", `/databases/${db.id}/rows`, { title, values });
    return { place: toPlace(row, columns, db.properties) };
  });

  // Moves a place: its coordinates are written where they were read from, so that no other text is written over. A Place
  // column comes first, also while it is empty.
  whispmind.route("PATCH", "/places/:rowId", async ({ user, params, body }) => {
    const db = await database(user, body?.db);
    const columns = detectColumns(db.properties, whispmind.id);
    const path = `/databases/${db.id}/rows/${encodeURIComponent(params.rowId)}`;
    const { values: before = {} } = (await api(user, "GET", path)).row;
    const into = columns.sources.find((one) => one.own) ?? sourceOf(before, columns.sources) ?? columns;
    const { row } = await api(user, "PATCH", path, { values: coordValues(into, Number(body.lat), Number(body.lng), before) });
    return { place: toPlace(row, columns, db.properties) };
  });

  // Looks up an address or a place's name. Coordinates typed or pasted (a Google Maps link…) are read as they are.
  whispmind.route("GET", "/search", async ({ user, query }) => {
    const q = String(query.q ?? "").trim().slice(0, 300);
    const coords = parseCoords(q);
    if (coords) return { results: [{ name: formatCoords(coords.lat, coords.lng), label: "", lat: coords.lat, lng: coords.lng, country: null, kind: "coordinates" }] };
    if (q.length < 2) throw fail(400, "map_bad_query", "badQuery");
    if (isLink(q)) return { results: [] };
    const data = await geocoder(user, "search", { q, limit: "6" });
    return { results: (Array.isArray(data) ? data : []).map(toResult).filter((r) => validCoords(r.lat, r.lng)) };
  });

  // What is at a point of the map (to name a place added with a click).
  whispmind.route("GET", "/reverse", async ({ user, query }) => {
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    if (!validCoords(lat, lng)) throw fail(400, "map_bad_coords", "badCoords");
    const data = await geocoder(user, "reverse", { lat: String(lat), lon: String(lng), zoom: "18" });
    return { result: data && !data.error ? toResult({ ...data, lat, lon: lng }) : null };
  });
}
