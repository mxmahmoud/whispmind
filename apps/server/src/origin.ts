import type { FastifyRequest } from "fastify";
import { CHANGE_ORIGINS, type ChangeOrigin } from "@whispmind/shared";
import { INTERNAL_HEADER, INTERNAL_SECRET, ORIGIN_HEADER } from "./internal.js";

/**
 * Where a change to a row came from, for automations: a row trigger may count only some origins, and a notify step
 * leaves out the person who made the change only when they made it themselves, in the app. A form's answer, a
 * calendar sync or a script's change still tells its author, who didn't see it happen.
 */
export interface Origin {
  origin: ChangeOrigin;
  /** The user whose rights made the change: the person, the form's author, the token's or the plugin call's user. */
  actorId: string | null;
  /** The plugin, for an integration's change. */
  pluginId: string | null;
}

const NAMED = /^(person|form|agent|schedule|integration)(?::([\w.-]{1,64}))?$/;

/**
 * The origin of this request's changes. An API token's request is an agent's (scripts and assistants connected
 * through MCP use tokens). A request the server makes in its own process names its origin in a header that counts only
 * with the process secret; one that names none is counted as an agent's, never as a person's. Anything else comes from
 * someone signed in to the app.
 */
export function changeOrigin(req: FastifyRequest): Origin {
  const actorId = req.user?.id ?? null;
  if (req.tokenScope) return { origin: "agent", actorId, pluginId: null };
  if (req.headers[INTERNAL_HEADER] === INTERNAL_SECRET) {
    const named = NAMED.exec(String(req.headers[ORIGIN_HEADER] ?? ""));
    if (!named) return { origin: "agent", actorId, pluginId: null };
    const origin = named[1] as ChangeOrigin;
    return { origin, actorId, pluginId: origin === "integration" ? (named[2] ?? null) : null };
  }
  return { origin: "person", actorId, pluginId: null };
}

/** The header an in-process call sends to name where its changes come from (with the internal secret). */
export function originHeader(origin: ChangeOrigin, pluginId?: string): Record<string, string> {
  if (!(CHANGE_ORIGINS as readonly string[]).includes(origin)) throw new Error(`Unknown change origin: ${origin}`);
  const plugin = origin === "integration" && pluginId && /^[\w.-]{1,64}$/.test(pluginId) ? `:${pluginId}` : "";
  return { [ORIGIN_HEADER]: `${origin}${plugin}` };
}

/** Who a notify step leaves out for this change: the person who made it in the app, nobody for other origins. */
export const changedByPerson = (o: Pick<Origin, "origin" | "actorId">): string | null => (o.origin === "person" ? o.actorId : null);
