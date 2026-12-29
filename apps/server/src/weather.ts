import { t, type WeatherForecast, type WeatherPlace } from "@whispmind/shared";
import { HttpError } from "./http.js";
import { outboundRequest } from "./net.js";

/**
 * The weather widget's forecasts and place search, from Open-Meteo (no account or key needed). Off until administrators
 * turn it on (Administration › Security). The browser only talks to Whispmind: the server asks Open-Meteo, with
 * coordinates rounded to about a kilometre, and keeps answers a while, so a page seen by many people asks once.
 */

/** Open-Meteo's addresses: replaced by local stand-ins in tests (reached only through `allowPrivate`). */
export interface WeatherEndpoints {
  forecast: string;
  geocoding: string;
}
const DEFAULT_ENDPOINTS: WeatherEndpoints = { forecast: "https://api.open-meteo.com", geocoding: "https://geocoding-api.open-meteo.com" };
const FORECAST_MS = 15 * 60 * 1000;
const PLACES_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX = 500;
const USER_AGENT = "Whispmind";

export interface Weather {
  forecast(latitude: number, longitude: number): Promise<WeatherForecast>;
  places(query: string, language: string): Promise<WeatherPlace[]>;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown, max = 100): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const rounded = (n: number) => Math.round(n * 100) / 100;
const unavailable = () => new HttpError(502, "weather_unavailable", t("widget.weatherError"));

export function createWeather(
  opts: { endpoints?: Partial<WeatherEndpoints>; allowPrivate?: (url: URL) => boolean; log?: { warn: (obj: object, msg: string) => void } } = {},
): Weather {
  const endpoints = { ...DEFAULT_ENDPOINTS, ...opts.endpoints };
  // Tests' stand-ins only (buildApp's testPrivateOrigins): setting other endpoints doesn't let the local network through.
  const allowPrivate = opts.allowPrivate ?? false;
  const cache = new Map<string, { at: number; value: unknown }>();

  async function get(url: string): Promise<Record<string, unknown>> {
    let res;
    try {
      res = await outboundRequest(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" }, timeoutMs: 10_000, maxBytes: 512 * 1024, allowPrivate });
    } catch (err) {
      opts.log?.warn({ err }, "weather request failed");
      throw unavailable();
    }
    if (!res.ok) throw unavailable();
    try {
      const json: unknown = JSON.parse(res.body.toString("utf8"));
      if (json && typeof json === "object" && !Array.isArray(json)) return json as Record<string, unknown>;
    } catch {
      // Not JSON: same as no answer.
    }
    throw unavailable();
  }

  async function cached<T>(key: string, ms: number, make: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < ms) return hit.value as T;
    const value = await make();
    cache.delete(key);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(key, { at: Date.now(), value });
    return value;
  }

  return {
    forecast(latitude, longitude) {
      const lat = rounded(latitude);
      const lon = rounded(longitude);
      return cached(`forecast:${lat},${lon}`, FORECAST_MS, async () => {
        const query = new URLSearchParams({
          latitude: String(lat),
          longitude: String(lon),
          current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m",
          daily: "weather_code,temperature_2m_max,temperature_2m_min",
          timezone: "auto",
          forecast_days: "5",
        });
        const json = await get(`${endpoints.forecast}/v1/forecast?${query}`);
        const c = (json.current ?? {}) as Record<string, unknown>;
        const temperature = num(c.temperature_2m);
        const apparentTemperature = num(c.apparent_temperature);
        const weatherCode = num(c.weather_code);
        const windSpeed = num(c.wind_speed_10m);
        if (temperature === null || apparentTemperature === null || weatherCode === null || windSpeed === null) throw unavailable();
        const d = (json.daily ?? {}) as Record<string, unknown>;
        const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
        const days = list(d.time)
          .slice(0, 7)
          .flatMap((date, i) => {
            const code = num(list(d.weather_code)[i]);
            const max = num(list(d.temperature_2m_max)[i]);
            const min = num(list(d.temperature_2m_min)[i]);
            return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && code !== null && max !== null && min !== null
              ? [{ date, weatherCode: code, max, min }]
              : [];
          });
        return { current: { temperature, apparentTemperature, weatherCode, windSpeed }, days };
      });
    },

    places(query, language) {
      const name = query.trim().slice(0, 100);
      const lang = /^[a-z]{2}$/.test(language) ? language : "en";
      return cached(`places:${lang}:${name.toLowerCase()}`, PLACES_MS, async () => {
        const json = await get(`${endpoints.geocoding}/v1/search?${new URLSearchParams({ name, count: "6", language: lang, format: "json" })}`);
        return (Array.isArray(json.results) ? json.results : []).slice(0, 6).flatMap((r: unknown) => {
          const o = (r ?? {}) as Record<string, unknown>;
          const placeName = text(o.name);
          const latitude = num(o.latitude);
          const longitude = num(o.longitude);
          if (!placeName || latitude === null || longitude === null) return [];
          return [{ name: placeName, latitude, longitude, region: [text(o.admin1), text(o.country)].filter(Boolean).join(lang === "ar" ? "، " : ", ") }];
        });
      });
    },
  };
}
