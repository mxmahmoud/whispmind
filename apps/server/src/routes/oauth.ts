import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { appName, oauthAuthorizeInput, OAUTH_CLIENT_ID_MAX, OAUTH_SCOPES, t } from "@whispmind/shared";
import { type AppDocuments, isAppAddress } from "../app-documents.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { getWorkspaceRole } from "../permissions.js";
import { createCode, exchangeCode, getClient, keepClient, OauthError, onOwnComputer, plainAppName, refreshToken, registerClient, registeredRedirect, revokeToken } from "../oauth.js";
import { getInstanceSettings } from "../settings.js";

// Apps reach these from anywhere (a browser-based client included), without cookies.
const cors = (reply: FastifyReply) =>
  reply
    .header("access-control-allow-origin", "*")
    .header("access-control-allow-methods", "GET, POST, OPTIONS")
    .header("access-control-allow-headers", "authorization, content-type, mcp-protocol-version, mcp-session-id, mcp-method, mcp-name")
    .header("access-control-expose-headers", "www-authenticate, mcp-session-id");

/** OAuth 2.1 discovery (RFC 9728 and RFC 8414), at the root of the server, for apps connecting to /mcp. */
export const oauthDiscoveryRoutes: FastifyPluginAsync<{ documents: AppDocuments }> = async (app, { documents }) => {
  const base = app.config.appUrl;
  const resource = () => ({
    resource: `${base}/mcp`,
    authorization_servers: [base],
    scopes_supported: OAUTH_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: appName(),
  });
  const server = () => ({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    client_id_metadata_document_supported: getInstanceSettings(app.db).appDocuments && documents.offered(),
    revocation_endpoint: `${base}/api/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    // Every answer to the app says who it is from, also a refusal (sendBack in OauthAuthorizePage.tsx): once this is announced, an app
    // turns down one that doesn't (RFC 9207).
    authorization_response_iss_parameter_supported: true,
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    // An app always gets a refresh token. That is a matter of the sign-in: /mcp itself asks for no such scope.
    scopes_supported: [...OAUTH_SCOPES, "offline_access"],
  });
  for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
    app.get(path, async (_req, reply) => cors(reply).send(resource()));
  }
  for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/mcp", "/.well-known/openid-configuration"]) {
    app.get(path, async (_req, reply) => cors(reply).send(server()));
  }
  app.options("/.well-known/*", async (_req, reply) => cors(reply).status(204).send());
};

const registerInput = z.object({
  redirect_uris: z.array(z.string().max(2000)).min(1).max(10),
  client_name: z.string().trim().max(100).optional(),
});

const tokenInput = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    code: z.string().min(1).max(200),
    redirect_uri: z.string().min(1).max(2000),
    client_id: z.string().min(1).max(OAUTH_CLIENT_ID_MAX),
    code_verifier: z.string().min(43).max(128),
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    refresh_token: z.string().min(1).max(200),
    client_id: z.string().min(1).max(OAUTH_CLIENT_ID_MAX),
  }),
]);

/** The OAuth server: registration, the user's consent, and tokens. */
export const oauthRoutes: FastifyPluginAsync<{ documents: AppDocuments }> = async (app, { documents }) => {
  const { db } = app;

  // Token requests are sent as a form (RFC 6749).
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(String(body))));
  });

  const oauthError = (reply: FastifyReply, err: unknown) => {
    if (err instanceof OauthError) return reply.status(err.status).send({ error: err.code, error_description: err.message });
    if (err instanceof z.ZodError) return reply.status(400).send({ error: "invalid_request", error_description: z.prettifyError(err) });
    throw err;
  };

  app.options("/*", async (_req, reply) => cors(reply).status(204).send());

  app.post("/register", { config: { rateLimit: { max: 20, timeWindow: "1 hour" } } }, async (req, reply) => {
    cors(reply);
    try {
      const input = registerInput.parse(req.body);
      const client = registerClient(db, { name: plainAppName(input.client_name ?? "") || "App", redirectUris: input.redirect_uris });
      return reply.status(201).send({
        client_id: client.id,
        client_name: client.name,
        redirect_uris: client.redirectUris,
        client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
      });
    } catch (err) {
      if (err instanceof z.ZodError) return reply.status(400).send({ error: "invalid_client_metadata", error_description: z.prettifyError(err) });
      return oauthError(reply, err);
    }
  });

  app.post("/token", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req, reply) => {
    cors(reply).header("cache-control", "no-store");
    try {
      const input = tokenInput.parse(req.body);
      return input.grant_type === "authorization_code"
        ? exchangeCode(db, { code: input.code, clientId: input.client_id, redirectUri: input.redirect_uri, verifier: input.code_verifier })
        : refreshToken(db, { refreshToken: input.refresh_token, clientId: input.client_id });
    } catch (err) {
      const grant = (req.body as { grant_type?: unknown } | null)?.grant_type;
      if (err instanceof z.ZodError && grant !== "authorization_code" && grant !== "refresh_token")
        return reply.status(400).send({ error: "unsupported_grant_type", error_description: "Use authorization_code or refresh_token." });
      return oauthError(reply, err);
    }
  });

  app.post("/revoke", async (req, reply) => {
    cors(reply);
    const token = (req.body as { token?: unknown } | null)?.token;
    if (typeof token === "string" && token) revokeToken(db, token);
    return reply.status(200).send({});
  });

  /** The app that asks the person who is signed in, if it is known and may be sent back to that address: one that registered, or one at an address. */
  const asking = async (req: FastifyRequest, id: string, redirectUri: string) => {
    const user = requireUser(req);
    const documented = id.startsWith("https://");
    if (documented && !(isAppAddress(id) && getInstanceSettings(db).appDocuments)) throw notFound();
    const client = documented ? await documents.read(id, user.id, req.log) : getClient(db, id);
    if (!client || !registeredRedirect(client.redirectUris, redirectUri)) throw notFound();
    return { user, client, documented };
  };

  // For the consent page. The id is in the query, as some proxies change an address that stands in a path. It may still be in the path
  // for a page that was open before an update.
  for (const path of ["/clients", "/clients/:id"]) {
    app.get<{ Params: { id?: string }; Querystring: { client_id?: string; redirect_uri?: string } }>(path, async (req) => {
      const { client, documented } = await asking(req, req.params.id ?? req.query.client_id ?? "", req.query.redirect_uri ?? "");
      const redirect = new URL(req.query.redirect_uri!);
      return {
        name: client.name,
        redirectHost: redirect.host,
        issuer: app.config.appUrl,
        // The name is the app's own word. Whose address it is can be relied on, unless the access goes to the person's own computer:
        // there, any program can say that it is the app at that address.
        ...(documented ? { appHost: new URL(client.id).host, ownComputer: onOwnComputer(redirect) } : {}),
      };
    });
  }

  // The user allowed the app: where to send them back, with a code.
  app.post("/authorize", async (req) => {
    requireUser(req);
    const input = parseBody(oauthAuthorizeInput, req.body);
    const { user, client, documented } = await asking(req, input.clientId, input.redirectUri);
    if (input.workspaceIds.some((id) => !getWorkspaceRole(db, user.id, id))) throw new HttpError(400, "bad_workspace", t("error.tokenWorkspace"));
    if (documented) keepClient(db, client);
    const url = new URL(input.redirectUri);
    url.searchParams.set("code", createCode(db, user.id, input));
    if (input.state) url.searchParams.set("state", input.state);
    url.searchParams.set("iss", app.config.appUrl);
    return { redirectUrl: url.toString() };
  });
};
