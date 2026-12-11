import type { FastifyPluginAsync } from "fastify";
import { t } from "@whispmind/shared";
import { z } from "zod";
import { HttpError, parseBody, requireUser } from "../http.js";
import { requestLocale } from "../i18n.js";
import { getInstanceSettings } from "../settings.js";

const forecastQuery = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) });
const placesQuery = z.object({ q: z.string().trim().min(2).max(100) });

/** The weather widget (see weather.ts): only while administrators have turned it on. */
export const weatherRoutes: FastifyPluginAsync = async (app) => {
  const requireOn = () => {
    if (!getInstanceSettings(app.db).weather) throw new HttpError(404, "weather_off", t("widget.weatherOff"));
  };

  // Without an account too: pages shown through a public link show their weather. Answers are kept per place.
  app.get("/weather/forecast", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req) => {
    requireOn();
    const { latitude, longitude } = parseBody(forecastQuery, req.query);
    return { forecast: await app.weather.forecast(latitude, longitude) };
  });

  // Looking for a place is for people editing a page.
  app.get("/weather/places", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (req) => {
    requireUser(req);
    requireOn();
    const { q } = parseBody(placesQuery, req.query);
    return { places: await app.weather.places(q, requestLocale(req)) };
  });
};
