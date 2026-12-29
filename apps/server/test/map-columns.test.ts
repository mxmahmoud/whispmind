import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript plugin
import { detectColumns, parseCoords, sourceOf, TEXTS as SERVER_TEXTS } from "../plugins/map/server.js";
// @ts-expect-error plain JavaScript plugin
import { parseCoords as parseInBrowser, TEXTS as CLIENT_TEXTS } from "../plugins/map/client.js";

// What the Map plugin reads by itself, without a server: coordinates, the columns of a database that hold them, and its
// texts. The rest is in map.test.ts, and what the block does in apps/web/test/mapBlock.test.tsx.

describe("what the map reads", () => {
  const readers = [
    ["on the server", parseCoords],
    ["in the browser", parseInBrowser],
  ] as const;
  it.each(readers)("reads coordinates however they are written, %s", (_, parseCoords) => {
    expect(parseCoords("48.85837, 2.29448")).toEqual({ lat: 48.85837, lng: 2.29448 });
    expect(parseCoords("-33.8568 151.2153")).toEqual({ lat: -33.8568, lng: 151.2153 });
    expect(parseCoords("https://www.google.com/maps/place/Tour+Eiffel/@48.8583701,2.2944813,17z/data=!3m1")).toEqual({ lat: 48.8583701, lng: 2.2944813 });
    expect(parseCoords("https://www.openstreetmap.org/?mlat=45.764&mlon=4.8357#map=15/45.764/4.8357")).toEqual({ lat: 45.764, lng: 4.8357 });
    expect(parseCoords("Lyon")).toBeNull();
    expect(parseCoords("123.4, 2")).toBeNull();
    expect(parseCoords("")).toBeNull();
  });

  it.each(readers)("reads the coordinates in the link of a map, %s", (_, parseCoords) => {
    for (const link of [
      "https://www.openstreetmap.org/#map=15/53.8662/10.6797",
      "https://www.openstreetmap.org/node/123#map=19/53.8662/10.6797",
      "https://www.google.com/maps/search/?api=1&query=53.8662%2C10.6797",
      "https://www.google.com/maps/search/53.8662,+10.6797?entry=tts",
      "https://www.google.com/maps?q=53.8662,10.6797",
      "https://www.google.com/maps?q=53.8662,10.6797+(Holstentor)",
      // The pin, not the middle of what the map shows.
      "https://www.google.com/maps/place/Holstentor/@53.5,10.1,15z/data=!4m6!3m5!1s0x0!8m2!3d53.8662!4d10.6797",
      "https://maps.apple.com/?ll=53.8662,10.6797",
      "geo:53.8662,10.6797",
    ])
      expect(parseCoords(link), link).toEqual({ lat: 53.8662, lng: 10.6797 });
    expect(parseCoords("https://maps.google.com/?ll=48,2")).toEqual({ lat: 48, lng: 2 });
    for (const link of ["https://maps.app.goo.gl/AbCdEf123", "https://www.openstreetmap.org/node/123", "https://www.google.com/maps/place/12,15+Rue+de+la+Paix"]) expect(parseCoords(link), link).toBeNull();
  });

  it.each(readers)("takes no address for coordinates, %s", (_, parseCoords) => {
    for (const address of [
      ...["Flat 3, 10 Downing Street, London", "Unit 5, 20 High Street", "Apt 4, 12 Main Street, Boston", "12, 15 rue de la Paix", "Calle Mayor 5, 3 izquierda, Madrid"],
      ...["Laugavegur 5, 101 Reykjavik", "Via Roma 10, 20 Milano", "Am Markt 5, 1. Stock"],
    ])
      expect(parseCoords(address), address).toBeNull();
    // With decimals they are ones, also among other words.
    expect(parseCoords("Eiffel Tower (48.85837, 2.29448), Paris")).toEqual({ lat: 48.85837, lng: 2.29448 });
    expect(parseCoords("48, 2")).toEqual({ lat: 48, lng: 2 });
  });

  it("finds the columns of any database with coordinates", () => {
    const cols = detectColumns([
      { id: "t", name: "Nom", type: "title" },
      { id: "a", name: "Latitude", type: "number" },
      { id: "b", name: "Longitude", type: "number" },
      { id: "c", name: "Adresse", type: "text" },
      { id: "s", name: "État", type: "select", config: { options: [] } },
    ]);
    expect(cols).toMatchObject({ title: "t", place: null, lat: "a", lng: "b", address: "c", status: "s" });
    expect(detectColumns([{ id: "t", name: "Nom", type: "title" }])).toMatchObject({ place: null, lat: null, lng: null });
  });

  /** What the map takes a column of that name for. */
  const takes = (name: string, type: string) => detectColumns([{ id: "c", name, type, config: { options: [] } }]);

  it.each([
    ...["Coordinates", "Coords", "coord.", "GPS", "GPS coordinates", "Position", "Location", "Location link", "Google Maps location", "Place", "Lat/Lon", "Latitude, Longitude", "lat_lng", "latlon"],
    ...["Coordonnées", "Coordonnées GPS", "Lieu", "Lieux", "Emplacement", "Position sur la carte", "Latitude et longitude"],
    ...["Koordinaten", "GPS-Koordinaten", "Standort", "Breiten- und Längengrad"],
    ...["Coordenadas", "Ubicación", "Posición", "Coordinate", "Coordinate GPS", "Posizione"],
    ...["Geolocation", "Geo location", "Geoposition", "GeoLocation", "geocoordinates", "My location", "Exact location", "Current position", "Pin location", "Location 1", "Location / Place"],
    ...["Géolocalisation", "Lieu exact", "Position actuelle", "Ma position", "Mi ubicación", "Posizione esatta"],
    ...["GPSKoordinaten", "Geokoordinaten", "Ortskoordinaten", "Zielkoordinaten", "Kartenkoordinaten", "Genauer Standort", "Mein Standort", "Aktuelle Position"],
  ])("reads coordinates from a text column named %s", (name) => {
    for (const type of ["text", "url"]) expect(takes(name, type), type).toMatchObject({ place: "c", sources: [{ place: "c" }] });
    // In a column of another type there are none.
    expect(takes(name, "date")).toMatchObject({ place: null, sources: [] });
  });

  it("knows the columns of the database it makes itself, in every language", () => {
    for (const [language, said] of Object.entries(SERVER_TEXTS as Record<string, Record<string, string>>)) {
      const columns = [
        { id: "o", name: "Priority", type: "select", config: { options: [] } },
        { id: "s", name: said.status, type: "select", config: { options: [] } },
        { id: "p", name: said.place, type: "plugin", config: { plugin: { id: "map", type: "place" } } },
        { id: "a", name: said.address, type: "text" },
        { id: "c", name: said.country, type: "text" },
      ];
      expect(detectColumns(columns), language).toMatchObject({ status: "s", place: "p", address: "a", country: "c" });
    }
  });

  it.each(["Place of birth", "WorkPlace", "Position in list", "Location type", "Exact", "Karte 1", "Job position", "Workplace", "Placeholder", "Coordinator", "Coordination", "Birthplace", "Meeting place", "Latest long text", "Adresse du lieu", "Ort", "Notes"])(
    "leaves a text column named %s alone",
    (name) => {
      expect(takes(name, "text")).toMatchObject({ place: null, sources: [] });
    },
  );

  it("reads latitude and longitude from number columns named so, and from no others", () => {
    const pair = (a: string, b: string) =>
      detectColumns([
        { id: "x", name: "Latency", type: "number" },
        { id: "y", name: "How long", type: "number" },
        { id: "z", name: "Longueur", type: "number" },
        { id: "a", name: a, type: "number" },
        { id: "b", name: b, type: "number" },
      ]);
    for (const [a, b] of [["Latitude", "Longitude"], ["lat", "lng"], ["Lat.", "Lon."], ["lat_deg", "long_deg"], ["GPS Latitude", "GPS Longitude"], ["LatitudeDeg", "LongitudeDeg"], ["latDeg", "lngDeg"], ["Latitude1", "Longitude1"], ["latitudedeg", "longitudedeg"], ["Breitengrad", "Längengrad"], ["Geografische Breite", "Geografische Länge"], ["Latitud", "Longitud"], ["Latitudine", "Longitudine"]] as const) {
      expect(pair(a, b), a).toMatchObject({ lat: "a", lng: "b", sources: [{ lat: "a", lng: "b" }] });
    }
    // The width and the length of a thing.
    expect(pair("Breite", "Länge")).toMatchObject({ lat: null, lng: null, sources: [] });
    expect(pair("Latitude", "Longitudinal")).toMatchObject({ lat: null, lng: null, sources: [] });
  });

  it("writes a new place in latitude and longitude rather than in a text that says in words where it is", () => {
    const pair = [
      { id: "a", name: "Latitude", type: "number" },
      { id: "b", name: "Longitude", type: "number" },
    ];
    const text = (name: string) => ({ id: "x", name, type: "text" });
    for (const name of ["Standort", "Ubicación", "Posizione", "Location", "Place", "Lieu"]) {
      expect(detectColumns([text(name), ...pair]), name).toMatchObject({ place: null, lat: "a", lng: "b" });
      expect(detectColumns([text(name), pair[0]!]), name).toMatchObject({ place: "x", lat: null, lng: null });
    }
    expect(detectColumns([...pair, text("Coordinates")])).toMatchObject({ place: "x", lat: null, lng: null });
    const own = { id: "p", name: "Where", type: "plugin", config: { plugin: { id: "map", type: "place" } } };
    expect(detectColumns([text("Coordinates"), ...pair, own])).toMatchObject({ place: "p", lat: null, lng: null });
  });

  it("reads a row from the column that holds its coordinates and nothing else, before one that has them in a text", () => {
    const { sources } = detectColumns([
      { id: "x", name: "Standort", type: "text" },
      { id: "a", name: "Latitude", type: "number" },
      { id: "b", name: "Longitude", type: "number" },
    ]);
    const numbers = { a: 52.52, b: 13.405 };
    expect(sourceOf({ x: "Berlin Mitte, 3rd floor", ...numbers }, sources)).toEqual({ lat: "a", lng: "b" });
    expect(sourceOf({ x: "Hall 3.1, 12.5 m from the door", ...numbers }, sources)).toEqual({ lat: "a", lng: "b" });
    // Where an earlier version wrote it when the pin was moved.
    expect(sourceOf({ x: "52.53, 13.41", ...numbers }, sources)).toEqual({ place: "x" });
    expect(sourceOf({ x: "Berlin (52.53, 13.41)", a: null, b: null }, sources)).toEqual({ place: "x" });
    expect(sourceOf({ x: "Berlin", a: 52.52, b: null }, sources)).toBeUndefined();
  });

  it("writes an address in the column for it, not in the one for e-mails", () => {
    for (const [mail, address] of [["Email address", "Address"], ["E-Mail-Adresse", "Adresse"], ["Dirección de correo", "Dirección"], ["Indirizzo e-mail", "Indirizzo"]]) {
      const columns = [{ id: "m", name: mail, type: "text" }, { id: "a", name: address, type: "text" }];
      expect(detectColumns(columns).address, address).toBe("a");
      expect(detectColumns(columns.slice(0, 1)).address, mail).toBeNull();
    }
    for (const mail of ["Emailadresse", "Mailadresse", "Adresse mail", "Adresse courriel", "Indirizzo di posta elettronica"]) expect(detectColumns([{ id: "m", name: mail, type: "text" }]).address, mail).toBeNull();
    for (const post of ["Mailing address", "Postal mail address", "Dirección de correo postal"]) expect(detectColumns([{ id: "a", name: post, type: "text" }]).address, post).toBe("a");
  });

  it("writes a country only in a column that is for it", () => {
    for (const [name, is] of [["Country", true], ["Country/Region", true], ["Pays d'origine", true], ["Land", true], ["País", true], ["Paese", true], ["Land size", false], ["Land use", false], ["Landkreis", false], ["Landing page", false]] as const)
      expect(detectColumns([{ id: "c", name, type: "text" }]).country, name).toBe(is ? "c" : null);
  });

  it("writes its texts in every language", () => {
    for (const texts of [SERVER_TEXTS, CLIENT_TEXTS] as Record<string, Record<string, string>>[]) {
      expect(Object.keys(texts).sort()).toEqual(["ar", "de", "en", "es", "fr", "it", "tr"]);
      for (const lang of Object.keys(texts)) {
        expect(Object.keys(texts[lang]!).sort(), lang).toEqual(Object.keys(texts.en!).sort());
        for (const [key, text] of Object.entries(texts[lang]!)) {
          expect(text.trim(), `${lang}.${key}`).not.toBe("");
          expect((text.match(/\{\w+\}/g) ?? []).sort(), `${lang}.${key}`).toEqual((texts.en![key]!.match(/\{\w+\}/g) ?? []).sort());
        }
      }
    }
    // Every text the browser's part asks for is there, and none is left over.
    const source = readFileSync(new URL("../plugins/map/client.js", import.meta.url), "utf8");
    const used = new Set([...source.matchAll(/\bT\.(\w+)/g)].map((m) => m[1]!));
    expect([...used].sort()).toEqual(Object.keys((CLIENT_TEXTS as Record<string, object>).en!).sort());
    // The manifest too: whatever is written in English is written in the others.
    const manifest = JSON.parse(readFileSync(new URL("../plugins/map/manifest.json", import.meta.url), "utf8"));
    let found = 0;
    const visit = (value: unknown) => {
      if (!value || typeof value !== "object") return;
      if ("en" in value) {
        found++;
        expect(Object.keys(value).sort(), JSON.stringify(value)).toEqual(["ar", "de", "en", "es", "fr", "it", "tr"]);
      } else Object.values(value).forEach(visit);
    };
    visit(manifest);
    expect(found).toBe(15);
  });
});
