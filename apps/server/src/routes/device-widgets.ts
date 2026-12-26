import type { FastifyPluginAsync } from "fastify";
import { deviceWidgets, deviceWidgetsInput } from "../device-widgets.js";
import { parseBody, requireUser } from "../http.js";
import { importCaller } from "../image-import.js";

/** What the widgets of the Android app ask for. A POST because the wishes are a list; it changes nothing. */
export const deviceWidgetRoutes: FastifyPluginAsync = async (app) => {
  app.post("/widgets", { config: { rateLimit: { max: 30, timeWindow: "1 minute", keyGenerator: importCaller } } }, async (req) =>
    deviceWidgets(app.db, requireUser(req), parseBody(deviceWidgetsInput, req.body)),
  );
};
