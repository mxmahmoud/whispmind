import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript plugin
import { detectColumns, parseCoords, TEXTS as SERVER_TEXTS } from "../plugins/map/server.js";
// @ts-expect-error plain JavaScript plugin
import { parseCoords as parseInBrowser, TEXTS as CLIENT_TEXTS } from "../plugins/map/client.js";

// What the Map plugin reads by itself, without a server: coordinates, the columns of a database that hold them, and its
// texts. The rest is in map.test.ts, and what the block does in apps/web/test/mapBlock.test.tsx.

describe("what the map reads", () => {
  it.each([
    ["on the server", parseCoords],
    ["in the browser", parseInBrowser],
  ])("reads coordinates however they are written, %s", (_, parseCoords) => {
    expect(parseCoords("48.85837, 2.29448")).toEqual({ lat: 48.85837, lng: 2.29448 });
    expect(parseCoords("-33.8568 151.2153")).toEqual({ lat: -33.8568, lng: 151.2153 });
    expect(parseCoords("https://www.google.com/maps/place/Tour+Eiffel/@48.8583701,2.2944813,17z/data=!3m1")).toEqual({ lat: 48.8583701, lng: 2.2944813 });
    expect(parseCoords("https://www.openstreetmap.org/?mlat=45.764&mlon=4.8357#map=15/45.764/4.8357")).toEqual({ lat: 45.764, lng: 4.8357 });
    expect(parseCoords("Lyon")).toBeNull();
    expect(parseCoords("123.4, 2")).toBeNull();
    expect(parseCoords("")).toBeNull();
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
  ])("reads coordinates from a text column named %s", (name) => {
    for (const type of ["text", "url"]) expect(takes(name, type), type).toMatchObject({ place: "c", sources: [{ place: "c" }] });
    // In a column of another type there are none.
    expect(takes(name, "date")).toMatchObject({ place: null, sources: [] });
  });

  it.each(["Job position", "Workplace", "Placeholder", "Coordinator", "Coordination", "Birthplace", "Meeting place", "Latest long text", "Adresse du lieu", "Ort", "Notes"])(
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
    for (const [a, b] of [["Latitude", "Longitude"], ["lat", "lng"], ["Lat.", "Lon."], ["lat_deg", "long_deg"], ["GPS Latitude", "GPS Longitude"], ["Breitengrad", "Längengrad"], ["Geografische Breite", "Geografische Länge"], ["Latitud", "Longitud"], ["Latitudine", "Longitudine"]] as const) {
      expect(pair(a, b), a).toMatchObject({ lat: "a", lng: "b", sources: [{ lat: "a", lng: "b" }] });
    }
    // The width and the length of a thing.
    expect(pair("Breite", "Länge")).toMatchObject({ lat: null, lng: null, sources: [] });
  });

  it("writes an address in the column for it, not in the one for e-mails", () => {
    for (const [mail, address] of [["Email address", "Address"], ["E-Mail-Adresse", "Adresse"], ["Dirección de correo", "Dirección"], ["Indirizzo e-mail", "Indirizzo"]]) {
      const columns = [{ id: "m", name: mail, type: "text" }, { id: "a", name: address, type: "text" }];
      expect(detectColumns(columns).address, address).toBe("a");
      expect(detectColumns(columns.slice(0, 1)).address, mail).toBeNull();
    }
  });

  it("writes its texts in every language", () => {
    for (const texts of [SERVER_TEXTS, CLIENT_TEXTS] as Record<string, Record<string, string>>[]) {
      expect(Object.keys(texts).sort()).toEqual(["de", "en", "es", "fr", "it"]);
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
        expect(Object.keys(value).sort(), JSON.stringify(value)).toEqual(["de", "en", "es", "fr", "it"]);
      } else Object.values(value).forEach(visit);
    };
    visit(manifest);
    expect(found).toBe(15);
  });
});
