import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { t } from "@whispmind/shared";
import { audit } from "../audit.js";
import { deleteUserSessions, endSession, findSignIn, forgetUnknownDevices, listSignIns } from "../auth/sessions.js";
import { hashToken } from "../auth/tokens.js";
import { forbidden, HttpError, requireUser } from "../http.js";
import { clearSessionCookie } from "./session-cookie.js";

/**
 * Where a person is signed in ("My account"): the list of their own sign-ins, and the end of one of them or of all others.
 * Only for the app they are signed in to: neither an API token nor a plugin acting for them has a sign-in to come with.
 */
export const signInRoutes: FastifyPluginAsync = async (app) => {
  const signedIn = (req: FastifyRequest) => {
    const user = requireUser(req);
    if (!req.sessionToken) throw forbidden();
    return { user, token: req.sessionToken };
  };

  app.get("/", async (req) => {
    const { user, token } = signedIn(req);
    return listSignIns(app.db, user.id, token);
  });

  app.delete<{ Params: { id: string } }>("/:id", async (req, reply) => {
    const { user, token } = signedIn(req);
    const found = findSignIn(app.db, user.id, req.params.id);
    if (!found) throw new HttpError(404, "not_found", t("devices.gone"));
    // It hasn't opened the app since devices say which sign-in they have: it may be one of those nobody knows it of.
    if (!found.lastOpenedAt) forgetUnknownDevices(app.db, user.id);
    endSession(app.db, found.tokenHash);
    app.liveSessions.endSession(found.tokenHash);
    const current = found.tokenHash === hashToken(token);
    if (current) clearSessionCookie(reply);
    audit(app.db, req, { action: current ? "auth.logout" : "auth.logout_other" });
    return { ok: true };
  });

  // Everywhere else, also on the devices that only get notifications any more.
  app.delete("/", async (req) => {
    const { user, token } = signedIn(req);
    const ended = deleteUserSessions(app.db, user.id, token);
    for (const session of ended.sessions) app.liveSessions.endSession(session);
    if (ended.any) audit(app.db, req, { action: "auth.logout_others" });
    return { ok: true };
  });
};
