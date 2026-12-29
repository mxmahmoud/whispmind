import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { isOutside, isSynced } from "../src/ai-outside.js";
import { pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let team: string;
let page: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  team = (await boris.post("/api/workspaces", { name: "Voyages" })).json().workspace.id;
  page = (await boris.post("/api/pages", { workspaceId: team, parentId: null, title: "Envies" })).json().page.id;
  expect((await boris.patch("/api/admin/plugins/map", { enabled: true })).statusCode).toBe(200);
});

afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const M = "/api/plugins/map";

interface Place {
  id: string;
  title: string;
  lat: number;
  lng: number;
  address: string | null;
  country: string | null;
  status: string | null;
}

/** A stand-in for Nominatim, which the map is told to use, and what it was asked. */
async function nominatim(answer: (url: URL) => unknown) {
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    seen.push(req.url!);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(answer(new URL(req.url!, "http://x"))));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  await boris.patch("/api/admin/plugins/map", { values: { geocoderUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, contactEmail: "me@example.org" } });
  return { seen, close: () => server.close() };
}
const town = (url: URL) => [{ name: url.searchParams.get("q"), display_name: url.searchParams.get("q"), lat: "45.76", lon: "4.83", type: "city", address: { country: "France" } }];

describe("map plugin", () => {
  it.each([
    ["de", "Ausflugsziele", ["Status", "Ort", "Adresse", "Land"]],
    ["es", "Lugares para visitar", ["Estado", "Lugar", "Dirección", "País"]],
    ["it", "Luoghi da visitare", ["Stato", "Luogo", "Indirizzo", "Paese"]],
  ])("knows the columns again of the database it creates in %s", async (locale, title, names) => {
    const eva = await inviteUser(app, boris, { name: "Eva", email: "eva@example.com", password: "eva-password", locale });
    const own = await eva.createPage(await eva.personalWorkspace(), "Reise");
    const db = (await eva.post(`${M}/databases`, { pageId: own })).json().databaseId as string;
    const { database } = (await eva.get(`/api/databases/${db}`)).json();
    expect(database.title).toBe(title);
    expect(database.properties.map((p: { name: string }) => p.name)).toEqual(expect.arrayContaining(names));
    const added = await eva.post(`${M}/places`, { db, title: "Colosseo", lat: 41.89, lng: 12.4922, address: "Piazza del Colosseo", country: "Italia", status: "todo" });
    expect(added.json().place).toMatchObject({ lat: 41.89, lng: 12.4922, address: "Piazza del Colosseo", country: "Italia", status: "todo" });
  });

  it("has a place count as from the web, and not its database as filled by a calendar", async () => {
    const db = (await boris.post(`${M}/databases`, { pageId: page })).json().databaseId as string;
    const mine = (await boris.post(`/api/databases/${db}/rows`, { title: "Swimming pool" })).json().row.id as string;
    const moved = (await boris.post(`/api/databases/${db}/rows`, { title: "Library" })).json().row.id as string;
    const added = (await boris.post(`${M}/places`, { db, title: "Colosseo", lat: 41.89, lng: 12.4922 })).json().place.id as string;
    expect((await boris.patch(`${M}/places/${moved}`, { db, lat: 45.76, lng: 4.83 })).statusCode).toBe(200);
    expect([added, moved, mine, db].map((id) => isOutside(app.db, id))).toEqual([true, true, false, false]);
    expect(isSynced(app.db, db)).toBe(false);
  });

  it("creates a database of places, adds and moves places, and lists them", async () => {
    const created = await boris.post(`${M}/databases`, { pageId: page });
    expect(created.statusCode).toBe(200);
    const db = created.json().databaseId as string;
    const tree = (await boris.get(`/api/databases/${db}`)).json().database;
    expect(tree.title).toBe("Lieux à visiter");
    expect((await boris.get(`/api/pages/${db}`)).json().page.parentId).toBe(page);
    expect(tree.properties.map((p: { name: string }) => p.name)).toEqual(expect.arrayContaining(["Statut", "Lieu", "Adresse", "Pays"]));
    expect(tree.properties.find((p: { name: string }) => p.name === "Lieu").config.plugin).toEqual({ id: "map", type: "place" });

    const empty = (await boris.get(`${M}/places?db=${db}`)).json();
    expect(empty).toMatchObject({ places: [], unplaced: 0, database: { id: db, title: "Lieux à visiter", canEdit: true } });
    expect(empty.statuses.map((s: { id: string; name: string }) => [s.id, s.name])).toEqual([
      ["todo", "À voir"],
      ["visited", "Vu"],
    ]);

    const add = await boris.post(`${M}/places`, { db, title: "Mont Saint-Michel", lat: 48.636063, lng: -1.511457, address: "Le Mont-Saint-Michel, Manche", country: "France", status: "todo" });
    expect(add.statusCode).toBe(200);
    const place = add.json().place as Place;
    expect(place).toMatchObject({ title: "Mont Saint-Michel", lat: 48.63606, lng: -1.51146, address: "Le Mont-Saint-Michel, Manche", country: "France", status: "todo" });

    // The cell keeps readable coordinates; a row without any isn't on the map.
    const row = (await boris.get(`/api/databases/${db}`)).json().database.rows[0];
    const lieu = tree.properties.find((p: { name: string }) => p.name === "Lieu").id;
    expect(row.values[lieu]).toBe("48.63606, -1.51146");
    await boris.post(`/api/databases/${db}/rows`, { title: "Quelque part au Japon", values: {}, templateId: null });
    await boris.post(`/api/databases/${db}/rows`, { title: "Kyoto", values: { Lieu: "https://www.google.com/maps/@35.0116,135.7681,12z" }, templateId: null });

    // A text "Coordinates" column added by hand is read too, when the Place cell is empty.
    await boris.post(`/api/databases/${db}/properties`, { name: "Coordinates", type: "text", config: {} });
    await boris.post(`/api/databases/${db}/rows`, { title: "Chartreuse", values: { Coordinates: "45.58687359514508, 5.914070979254314" }, templateId: null });

    const list = (await boris.get(`${M}/places?db=${db}`)).json();
    expect(list.unplaced).toBe(1);
    expect(list.places.map((p: Place) => p.title).sort()).toEqual(["Chartreuse", "Kyoto", "Mont Saint-Michel"]);
    expect(list.places.find((p: Place) => p.title === "Chartreuse")).toMatchObject({ lat: 45.58687359514508, lng: 5.914070979254314 });

    expect((await boris.patch(`${M}/places/${place.id}`, { db, lat: 48.6361, lng: -1.5115 })).json().place).toMatchObject({ lat: 48.6361, lng: -1.5115 });
    expect((await boris.post(`${M}/places`, { db, title: "Nulle part", lat: 95, lng: 0 })).statusCode).toBe(400);
  });

  it("shows a database with latitude and longitude columns", async () => {
    const db = (await boris.post("/api/databases", { workspaceId: team, parentId: page, title: "Phares" })).json().database.id;
    await boris.post(`/api/databases/${db}/properties`, { name: "Latitude", type: "number", config: {} });
    await boris.post(`/api/databases/${db}/properties`, { name: "Longitude", type: "number", config: {} });
    await boris.post(`/api/databases/${db}/rows`, { title: "Phare d'Eckmühl", values: { Latitude: 47.7954, Longitude: -4.3727 }, templateId: null });
    const list = (await boris.get(`${M}/places?db=${db}`)).json();
    expect(list.places).toMatchObject([{ title: "Phare d'Eckmühl", lat: 47.7954, lng: -4.3727 }]);
    const added = (await boris.post(`${M}/places`, { db, title: "Phare du Créac'h", lat: 48.4594, lng: -5.1272 })).json().place;
    expect(added).toMatchObject({ lat: 48.4594, lng: -5.1272 });

    // Without any coordinates column, nothing can be added.
    const plain = (await boris.post("/api/databases", { workspaceId: team, parentId: page, title: "Livres" })).json().database.id;
    expect((await boris.post(`${M}/places`, { db: plain, title: "?", lat: 1, lng: 1 })).statusCode).toBe(409);
  });

  it("moves a pin where its coordinates were read, and leaves the other texts of the row alone", async () => {
    const database = async (title: string, columns: Record<string, "text" | "number">) => {
      const db = (await boris.post("/api/databases", { workspaceId: team, parentId: page, title })).json().database.id as string;
      for (const [name, type] of Object.entries(columns)) await boris.post(`/api/databases/${db}/properties`, { name, type, config: {} });
      return db;
    };
    /** The values of a database's rows by the names of their columns. */
    const cells = async (db: string, row: string) => {
      const { properties, rows } = (await boris.get(`/api/databases/${db}`)).json().database;
      const { values } = rows.find((one: { id: string }) => one.id === row);
      return Object.fromEntries(properties.map((p: { id: string; name: string }) => [p.name, values[p.id]]));
    };
    const row = async (db: string, values: object) => (await boris.post(`/api/databases/${db}/rows`, { title: "Bureau", values, templateId: null })).json().row.id as string;
    const move = async (db: string, id: string) => expect((await boris.patch(`${M}/places/${id}`, { db, lat: 52.53, lng: 13.41 })).json().place).toMatchObject({ lat: 52.53, lng: 13.41 });

    for (const [text, lat, lng] of [["Standort", "Latitude", "Longitude"], ["Ubicación", "Latitud", "Longitud"], ["Location", "Latitude", "Longitude"], ["Coordonnées", "Latitude", "Longitude"]] as const) {
      const db = await database(text, { [text]: "text", [lat]: "number", [lng]: "number" });
      const id = await row(db, { [text]: "Berlin Mitte, 3e étage", [lat]: 52.52, [lng]: 13.405 });
      await move(db, id);
      expect(await cells(db, id), text).toMatchObject({ [text]: "Berlin Mitte, 3e étage", [lat]: 52.53, [lng]: 13.41 });
    }

    const db = await database("Lieux", { Lieu: "text", Latitude: "number", Longitude: "number" });
    const added = (await boris.post(`${M}/places`, { db, title: "Parc", lat: 48.5, lng: 2.5 })).json().place.id;
    expect(await cells(db, added)).toMatchObject({ Latitude: 48.5, Longitude: 2.5 });
    expect((await cells(db, added)).Lieu ?? null).toBeNull();
    // One that an earlier version moved: it stands in the text, and stays the one that counts.
    const earlier = await row(db, { Lieu: "48.1, 2.1", Latitude: 48, Longitude: 2 });
    expect((await boris.get(`${M}/places?db=${db}`)).json().places.find((p: Place) => p.id === earlier)).toMatchObject({ lat: 48.1, lng: 2.1 });
    await move(db, earlier);
    expect(await cells(db, earlier)).toMatchObject({ Lieu: "52.53, 13.41" });

    // The words around coordinates stay.
    const words = await row(db, { Lieu: "Gare (48.1234, 2.1234), quai 3" });
    await move(db, words);
    expect(await cells(db, words)).toMatchObject({ Lieu: "Gare (52.53, 13.41), quai 3" });

    // A Place column is there for this: it takes the coordinates also while it is empty.
    const own = (await boris.post(`${M}/databases`, { pageId: page })).json().databaseId as string;
    await boris.post(`/api/databases/${own}/properties`, { name: "Coordinates", type: "text", config: {} });
    const noted = await row(own, { Coordinates: "48.1234, 2.1234, sonner deux fois" });
    await move(own, noted);
    expect(await cells(own, noted)).toMatchObject({ Lieu: "52.53, 13.41", Coordinates: "48.1234, 2.1234, sonner deux fois" });
  });

  it("shows the rows that one view keeps, as the person looking sees them, and all of them when the view is gone", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/workspaces/${team}/members`, { userId: await alice.id(), role: "editor" });
    const db = (await boris.post("/api/databases", { workspaceId: team, parentId: page, title: "Visits" })).json().database.id as string;
    const column = async (name: string, type: string) => (await boris.post(`/api/databases/${db}/properties`, { name, type, config: {} })).json().property.id as string;
    const [, country, who] = [await column("GPS", "text"), await column("Country", "text"), await column("Who", "person")];
    const row = async (title: string, GPS: string, Country: string, ...people: string[]) =>
      expect((await boris.post(`/api/databases/${db}/rows`, { title, values: { GPS, Country, Who: people }, templateId: null })).statusCode).toBe(200);
    await row("Roma", "41.9, 12.5", "Italy", await boris.id());
    await row("Milano", "45.46, 9.19", "Italy", await alice.id());
    await row("Somewhere", "", "Italy", await boris.id());
    await row("Lyon", "45.76, 4.83", "France", await boris.id());
    await row("Elsewhere", "", "France", await alice.id());
    const view = async (name: string, filters: object[]) => {
      const { id } = (await boris.post(`/api/databases/${db}/views`, { name, type: "table" })).json().view as { id: string };
      expect((await boris.patch(`/api/databases/${db}/views/${id}`, { config: { filters } })).statusCode).toBe(200);
      return id;
    };
    const italy = await view("Italy", [{ propertyId: country, operator: "is", value: "Italy" }]);
    const mine = await view("Mine", [{ propertyId: who, operator: "contains", value: "me" }]);

    const me = await boris.id();
    const inject = vi.spyOn(app, "inject");
    /** What a person sees of a view, and what the plugin asked for on the way. */
    const seen = async (client: Client, viewId?: string) => {
      inject.mockClear();
      const res = await client.get(`${M}/places?db=${db}${viewId ? `&view=${viewId}` : ""}`);
      expect(res.statusCode).toBe(200);
      const { places, ...rest } = res.json() as { places: Place[]; unplaced: number; viewId: string | null; viewGone?: boolean; views: { id: string; name: string }[] };
      const queries = (inject.mock.calls as unknown as [{ url: string }][]).map(([{ url }]) => url).filter((url) => url.startsWith(`/api/databases/${db}`));
      return { ...rest, titles: places.map((p) => p.title).sort(), queries };
    };
    const all = await seen(boris);
    expect(all).toMatchObject({ titles: ["Lyon", "Milano", "Roma"], unplaced: 2, viewId: null });
    expect(all.viewGone).toBeUndefined();
    expect(all.views.map((v) => v.name).slice(1)).toEqual(["Italy", "Mine"]);
    // One reading gives everything: the rows are not asked for a second time.
    expect(all.queries).toEqual([`/api/databases/${db}`]);

    const filtered = await seen(boris, italy);
    expect(filtered).toMatchObject({ titles: ["Milano", "Roma"], unplaced: 1, viewId: italy });
    expect(filtered.queries).toEqual([`/api/databases/${db}`, `/api/databases/${db}/query`]);
    // Whole rows, though the view was asked for their ids alone.
    expect((await boris.get(`${M}/places?db=${db}&view=${italy}`)).json().places[0]).toMatchObject({ title: "Roma", country: "Italy", lat: 41.9, lng: 12.5 });

    expect(await seen(boris, mine)).toMatchObject({ titles: ["Lyon", "Roma"], unplaced: 1 });
    expect(await seen(alice, mine)).toMatchObject({ titles: ["Milano"], unplaced: 1 });

    // Deleted, or of another database.
    await boris.delete(`/api/databases/${db}/views/${italy}`);
    const other = (await boris.post("/api/databases", { workspaceId: team, parentId: page, title: "Books" })).json().database as { views: { id: string }[] };
    for (const gone of [italy, other.views[0]!.id]) expect(await seen(boris, gone)).toMatchObject({ titles: ["Lyon", "Milano", "Roma"], unplaced: 2, viewId: null, viewGone: true, queries: [`/api/databases/${db}`] });

    // More rows than one answer holds.
    app.db.insert(pages).values(Array.from({ length: 1000 }, (_, i) => ({ id: `row-${i}`, workspaceId: team, parentId: db, kind: "row" as const, title: `Stop ${i}`, position: 10 + i, props: { [who]: [me] } }))).run();
    const many = await seen(boris, mine);
    expect(many).toMatchObject({ titles: ["Lyon", "Roma"], unplaced: 1001 });
    expect(many.queries).toEqual([`/api/databases/${db}`, `/api/databases/${db}/query`, `/api/databases/${db}/query`]);
  });

  it("only shows places to people who can open the database", async () => {
    const db = (await boris.post(`${M}/databases`, { pageId: page })).json().databaseId;
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get(`${M}/places?db=${db}`)).statusCode).toBe(404);
    expect((await alice.post(`${M}/places`, { db, title: "x", lat: 1, lng: 1 })).statusCode).toBe(404);
    expect((await alice.post(`${M}/databases`, { pageId: page })).statusCode).toBe(403);
    expect((await new Client(app).get(`${M}/places?db=${db}`)).statusCode).toBe(401);
    // The map's tiles are public (shared pages).
    expect((await new Client(app).get(`${M}/config`)).json().tileUrl).toContain("{z}");
  });

  it("serves Leaflet from the plugin's assets, only while it is on", async () => {
    const anon = new Client(app);
    const js = await anon.get(`${M}/assets/leaflet/leaflet.js`);
    expect(js.statusCode).toBe(200);
    expect(js.headers["content-type"]).toContain("text/javascript");
    expect((await anon.get(`${M}/assets/leaflet/leaflet.css`)).headers["content-type"]).toContain("text/css");
    expect((await anon.get(`${M}/assets/../server.js`)).statusCode).toBe(404);
    expect((await anon.get(`${M}/assets/%2e%2e/server.js`)).statusCode).toBe(404);
    expect((await anon.get(`${M}/assets/leaflet/LICENSE.txt`)).statusCode).toBe(404);
    await boris.patch("/api/admin/plugins/map", { enabled: false });
    expect((await anon.get(`${M}/assets/leaflet/leaflet.js`)).statusCode).toBe(404);
  });

  it("looks up addresses with Nominatim, once a second at most, and remembers them", async () => {
    const { seen, close } = await nominatim((url) =>
      url.pathname === "/search"
        ? [{ name: "Tour Eiffel", display_name: "Tour Eiffel, 5, Avenue Anatole France, Paris, France", lat: "48.8582599", lon: "2.2945006", type: "attraction", address: { country: "France" } }]
        : { name: "", display_name: "12, Rue de la Paix, Paris, France", address: { road: "Rue de la Paix", country: "France" } },
    );
    try {
      const res = await boris.get(`${M}/search?q=${encodeURIComponent("tour eiffel")}`);
      expect(res.statusCode).toBe(200);
      expect(res.json().results).toEqual([{ name: "Tour Eiffel", label: "Tour Eiffel, 5, Avenue Anatole France, Paris, France", lat: 48.8582599, lng: 2.2945006, country: "France", kind: "attraction" }]);
      expect(seen[0]).toContain("q=tour+eiffel");
      expect(seen[0]).toContain("email=me%40example.org");
      expect(seen[0]).toContain("accept-language=fr");

      const t0 = performance.now();
      const rev = (await boris.get(`${M}/reverse?lat=48.869&lng=2.331`)).json().result;
      expect(performance.now() - t0).toBeGreaterThanOrEqual(900);
      expect(rev).toMatchObject({ name: "Rue de la Paix", label: "12, Rue de la Paix, Paris, France", lat: 48.869, lng: 2.331, country: "France" });

      await boris.get(`${M}/search?q=${encodeURIComponent("tour eiffel")}`);
      expect(seen).toHaveLength(2);
      // Coordinates are read as they are, without asking the server.
      expect((await boris.get(`${M}/search?q=${encodeURIComponent("45.764, 4.8357")}`)).json().results[0]).toMatchObject({ lat: 45.764, lng: 4.8357, kind: "coordinates" });
      expect(seen).toHaveLength(2);
      expect((await boris.get(`${M}/search?q=a`)).statusCode).toBe(400);
      // A link without any is nothing that the server could find.
      expect((await boris.get(`${M}/search?q=${encodeURIComponent("https://maps.app.goo.gl/AbCdEf123")}`)).json()).toEqual({ results: [] });
      expect(seen).toHaveLength(2);
      // An address with two numbers is searched.
      await boris.get(`${M}/search?q=${encodeURIComponent("Flat 3, 10 Downing Street")}`);
      expect(new URL(seen[2]!, "http://x").searchParams.get("q")).toBe("Flat 3, 10 Downing Street");
    } finally {
      close();
    }
  });

  it("lets nobody keep the others from searching: a long queue is refused at once, and it recovers", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const gina = await inviteUser(app, boris, { name: "Gina", email: "gina@example.com", password: "gina-password", locale: "de" });
    const { seen, close } = await nominatim(town);
    // The clock by which the turns are given stands still: how fast this machine is doesn't count.
    vi.useFakeTimers({ toFake: ["performance"] });
    try {
      const answers: Record<string, { status: number; error?: string; message?: string }[]> = { boris: [], alice: [], gina: [] };
      const search = (name: string, who: Client, q: string) =>
        who.get(`${M}/search?q=${q}`).then((res) => void answers[name]!.push({ status: res.statusCode, error: res.json().error, message: res.json().message }));
      const all: Promise<void>[] = [];

      // One is searched at once and two wait for their turn; the other three are refused before any of the two is searched.
      for (const q of ["Lyon", "Lille", "Nice", "Metz", "Brest", "Tours"]) all.push(search("boris", boris, q));
      await vi.waitFor(() => expect(answers.boris).toHaveLength(4), 3000);
      expect(answers.boris!.map((a) => a.status).sort()).toEqual([200, 429, 429, 429]);
      expect(answers.boris!.find((a) => a.status === 429)).toMatchObject({ error: "map_geocoder_busy", message: "Beaucoup de recherches en ce moment, réessayez dans un instant." });
      expect(seen).toHaveLength(1);

      // Somebody else still gets a turn, two in fact.
      for (const q of ["Bonn", "Köln", "Kiel"]) all.push(search("alice", alice, encodeURIComponent(q)));
      await vi.waitFor(() => expect(answers.alice!.map((a) => a.status)).toEqual([429]), 3000);

      // The next turn would be more than five seconds away, also for somebody who hasn't searched yet.
      await search("gina", gina, "Rom");
      await gina.get(`${M}/reverse?lat=1&lng=1`).then((res) => expect(res.statusCode).toBe(429));
      expect(answers.gina).toEqual([{ status: 429, error: "map_geocoder_busy", message: "Gerade suchen viele. Versuche es gleich noch einmal." }]);
      // What was found before is there for everybody, and coordinates need no search.
      const known = new URL(seen[0]!, "http://x").searchParams.get("q")!;
      expect((await alice.get(`${M}/search?q=${known}`)).json().results[0].name).toBe(known);
      expect((await gina.get(`${M}/search?q=${encodeURIComponent("45.764, 4.8357")}`)).statusCode).toBe(200);

      await Promise.all(all);
      expect([answers.boris, answers.alice].map((of) => of!.filter((a) => a.status === 200).length)).toEqual([3, 2]);
      // The refused ones never reached the service.
      expect(seen).toHaveLength(5);

      vi.advanceTimersByTime(6000);
      await search("gina", gina, "Rom");
      await search("boris", boris, "Dijon");
      expect([answers.gina!.at(-1)!.status, answers.boris!.at(-1)!.status]).toEqual([200, 200]);
      expect(seen).toHaveLength(7);
    } finally {
      close();
    }
  }, 30_000);
});
