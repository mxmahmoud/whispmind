import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** A stand-in for Open-Meteo: a forecast for any place, and two places named "Lyon". */
async function startFakeOpenMeteo() {
  const calls: string[] = [];
  const server = http.createServer((req, res) => {
    calls.push(req.url ?? "");
    const url = new URL(req.url ?? "/", "http://x");
    res.setHeader("content-type", "application/json");
    if (url.pathname === "/v1/forecast") {
      res.end(
        JSON.stringify({
          current: { temperature_2m: 12.4, apparent_temperature: 10.9, weather_code: 3, wind_speed_10m: 14.2, extra: "ignored" },
          daily: {
            time: ["2026-12-11", "2026-12-12", "not a date"],
            weather_code: [3, 61, 0],
            temperature_2m_max: [13, 9.5, 1],
            temperature_2m_min: [6, 4, 0],
          },
        }),
      );
    } else if (url.pathname === "/v1/search") {
      res.end(
        JSON.stringify({
          results: [
            { name: "Lyon", latitude: 45.75, longitude: 4.85, admin1: "Auvergne-Rhône-Alpes", country: "France", population: 500000 },
            { name: "Lyons", latitude: "bad", longitude: 1 },
          ],
        }),
      );
    } else {
      res.statusCode = 404;
      res.end("{}");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { calls, endpoints: { forecast: base, geocoding: base }, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

let app: FastifyInstance;
let meteo: Awaited<ReturnType<typeof startFakeOpenMeteo>>;
let boris: Client;

beforeEach(async () => {
  meteo = await startFakeOpenMeteo();
  app = await makeApp(undefined, {}, { weatherEndpoints: meteo.endpoints, testPrivateOrigins: [meteo.endpoints.forecast] });
  boris = await setupAdmin(app);
});

afterEach(async () => {
  await app.close();
  await meteo.close();
});

const forecastPath = "/api/weather/forecast?latitude=45.7578&longitude=4.8320";

describe("weather widget", () => {
  it("asks nobody until an administrator turns it on", async () => {
    expect((await boris.get("/api/admin/settings")).json().settings.weather).toBe(false);
    const off = await boris.get(forecastPath);
    expect(off.statusCode).toBe(404);
    expect(off.json().error).toBe("weather_off");
    expect((await boris.get("/api/weather/places?q=Lyon")).json().error).toBe("weather_off");
    expect(meteo.calls).toEqual([]);

    // Only administrators may turn it on.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "password-alice-1" });
    expect((await alice.put("/api/admin/settings", { weather: true })).statusCode).toBe(403);
    expect((await boris.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);
    expect((await boris.get(forecastPath)).statusCode).toBe(200);
  });

  it("hands over a checked forecast, asks once per place and rounds coordinates", async () => {
    await boris.put("/api/admin/settings", { weather: true });
    const res = await boris.get(forecastPath);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().forecast).toEqual({
      current: { temperature: 12.4, apparentTemperature: 10.9, weatherCode: 3, windSpeed: 14.2 },
      days: [
        { date: "2026-12-11", weatherCode: 3, max: 13, min: 6 },
        { date: "2026-12-12", weatherCode: 61, max: 9.5, min: 4 },
      ],
    });
    expect(meteo.calls).toHaveLength(1);
    expect(meteo.calls[0]).toContain("latitude=45.76&longitude=4.83");
    // The same place a few metres away: the answer kept is used.
    await boris.get("/api/weather/forecast?latitude=45.7581&longitude=4.8299");
    expect(meteo.calls).toHaveLength(1);
    // Out of range.
    expect((await boris.get("/api/weather/forecast?latitude=91&longitude=0")).statusCode).toBe(400);
  });

  it("shows the forecast on public pages too, but only people signed in look for places", async () => {
    await boris.put("/api/admin/settings", { weather: true });
    const visitor = new Client(app);
    expect((await visitor.get(forecastPath)).statusCode).toBe(200);
    expect((await visitor.get("/api/weather/places?q=Lyon")).statusCode).toBe(401);

    const places = await boris.get("/api/weather/places?q=Lyon");
    expect(places.statusCode, places.body).toBe(200);
    expect(places.json().places).toEqual([{ name: "Lyon", latitude: 45.75, longitude: 4.85, region: "Auvergne-Rhône-Alpes, France" }]);
    expect((await boris.get("/api/weather/places?q=L")).statusCode).toBe(400);
  });

  it("tells signed-in people, guests included, whether the weather is on, and nobody else", async () => {
    const policy = "/api/buttons/webhook-policy";
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "password-alice-1" });
    const space = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
    const page = await boris.createPage(space, "Projet");
    const invited = await boris.post(`/api/pages/${page}/guests`, { email: "gina@dehors.fr", role: "viewer" });
    const token = (invited.json().url as string).split("/invite/")[1];
    const gina = new Client(app);
    expect((await gina.post(`/api/invitations/${token}/accept`, { name: "Gina", email: "gina@dehors.fr", password: "gina-password", locale: "fr" })).statusCode).toBe(200);

    expect((await alice.get(policy)).json().weather).toBe(false);
    expect((await gina.get(policy)).json().weather).toBe(false);
    expect((await boris.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);
    expect((await alice.get(policy)).json().weather).toBe(true);
    expect((await gina.get(policy)).json().weather).toBe(true);
    // Only this one flag is added: no place, no key, no address.
    expect(Object.keys((await alice.get(policy)).json()).sort()).toEqual(["enabled", "privateNetworks", "weather"]);
    expect((await new Client(app).get(policy)).statusCode).toBe(401);
  });

  it("reaches a stand-in on the local network only when the tests' exception names it", async () => {
    const real = await makeApp(undefined, {}, { weatherEndpoints: meteo.endpoints });
    try {
      const admin = await setupAdmin(real);
      expect((await admin.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);
      const res = await admin.get(forecastPath);
      expect(res.statusCode).toBe(502);
      expect(res.json().error).toBe("weather_unavailable");
      expect(meteo.calls).toEqual([]);
    } finally {
      await real.close();
    }
  });
});
