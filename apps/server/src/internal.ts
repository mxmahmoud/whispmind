import { AsyncLocalStorage } from "node:async_hooks";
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
 * Set on a change that the AI assistant suggested and its reader applied (ai-proposals.ts), so that the logs name the
 * assistant, as they name the app behind an API token. Read only along with the secret above.
 */
export const AGENT_HEADER = "x-whispmind-agent";
export const ASSISTANT_AGENT = "assistant";

/** Whether the server itself makes this request, in its own process. */
export const isInternal = (headers: IncomingHttpHeaders): boolean => headers[INTERNAL_HEADER] === INTERNAL_SECRET;

// The agent whose change a request makes for its user, as the logs name it, or null (an API token's: api-tokens.ts).
const agents = new AsyncLocalStorage<string | null>();
/**
 * Runs `fn` as the work of this agent (null: of none). Said for every request: one the server makes while it answers
 * another (an automation's step) doesn't take over the agent of the first.
 */
export const withAgent = <T>(name: string | null, fn: () => T): T => agents.run(name, fn);
export const currentAgent = (): string | null => agents.getStore() ?? null;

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

/**
 * A last question of an in-process caller, asked by the route it calls in the transaction that writes, with the pages, rows and databases
 * written to: when it throws, nothing is written. For what may have changed since the caller looked (ai-proposals.ts). Kept under a random
 * id like the signals above.
 */
export type WriteCheck = (written: readonly string[]) => void;
export const WRITE_CHECK_HEADER = "x-whispmind-write-check";
const writeChecks = new Map<string, WriteCheck>();

/** Runs `call` with headers that hand `check` to the routes it calls; nothing is added without one. */
export async function withWriteCheck<T>(check: WriteCheck | undefined, call: (headers: Record<string, string>) => Promise<T>): Promise<T> {
  if (!check) return call({});
  const id = randomBytes(16).toString("hex");
  writeChecks.set(id, check);
  try {
    return await call({ [WRITE_CHECK_HEADER]: id });
  } finally {
    writeChecks.delete(id);
  }
}

/** The check of the in-process caller of this request, if one was handed over. */
export function writeCheck(headers: IncomingHttpHeaders): WriteCheck | undefined {
  const id = headers[WRITE_CHECK_HEADER];
  return typeof id === "string" ? writeChecks.get(id) : undefined;
}
