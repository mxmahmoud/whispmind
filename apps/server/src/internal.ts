import { randomBytes } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

// The server calling its own API on behalf of a user (public forms run their steps as the link's author). The secret
// changes at each start and never leaves the process: requests from outside can't use these headers.
export const INTERNAL_SECRET = randomBytes(32).toString("hex");
export const INTERNAL_HEADER = "x-whispmind-internal";
export const ACT_AS_HEADER = "x-whispmind-act-as";
/**
 * Where a change the server makes for someone comes from (see origin.ts): "form", "schedule", "agent", "person" or
 * "integration:<plugin id>". Read only along with the secret above.
 */
export const ORIGIN_HEADER = "x-whispmind-origin";

/**
 * In-process calls made for someone who may go away meanwhile (an agent's MCP tool call): the caller's AbortSignal is
 * kept under a random id sent in this header, so that a long route can stop starting new work once it is aborted. An
 * in-process request can't tell otherwise: its own connection never closes. An id sent from outside names nothing.
 */
export const CALLER_SIGNAL_HEADER = "x-whispmind-caller-signal";
const callerSignals = new Map<string, AbortSignal>();

/** Runs `call` with headers that hand `signal` to the route it calls; nothing is added without a signal. */
export async function withCallerSignal<T>(signal: AbortSignal | undefined, call: (headers: Record<string, string>) => Promise<T>): Promise<T> {
  if (!signal) return call({});
  const id = randomBytes(16).toString("hex");
  callerSignals.set(id, signal);
  try {
    return await call({ [CALLER_SIGNAL_HEADER]: id });
  } finally {
    callerSignals.delete(id);
  }
}

/** The signal of the in-process caller of this request, if one was handed over. */
export function callerSignal(headers: IncomingHttpHeaders): AbortSignal | undefined {
  const id = headers[CALLER_SIGNAL_HEADER];
  return typeof id === "string" ? callerSignals.get(id) : undefined;
}
