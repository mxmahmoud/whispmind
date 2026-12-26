import type { FastifyPluginAsync } from "fastify";
import { choicesQuery, widgetChoices } from "../device-lists.js";
import { deviceWidgets, deviceWidgetsInput } from "../device-widgets.js";
import { parseBody, requireUser } from "../http.js";
import { importCaller } from "../image-import.js";

/** What the widgets of the Android app ask for. */
export const deviceWidgetRoutes: FastifyPluginAsync = async (app) => {
  const limit = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute", keyGenerator: importCaller } } });

  // A POST because the wishes are a list; it changes nothing.
  app.post("/widgets", limit(30), async (req) => deviceWidgets(app.db, requireUser(req), parseBody(deviceWidgetsInput, req.body)));

  // What the setup of a list offers: the databases, or with `database` its views and columns. The search asks as one types.
  app.get("/widget-choices", limit(120), async (req) => widgetChoices(app.db, requireUser(req), parseBody(choicesQuery, req.query)));
};
