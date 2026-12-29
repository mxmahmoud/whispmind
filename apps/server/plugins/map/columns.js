/**
 * Which columns of a database hold coordinates. The plugin's server code reads places by it, and Whispmind's own server asks it
 * whether a database can be shown on a map (src/routes/map-blocks.ts): one file for both, so that they never answer differently.
 */

/** A text without accents and capitals, to compare names. */
export const norm = (s) =>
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
