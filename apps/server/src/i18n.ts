import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { DEFAULT_LOCALE, isLocale, matchLocale, setLocaleResolver, type Locale } from "@whispmind/shared";

// Messages built while handling a request (errors, exports, default names) use the language of the
// signed-in user, or the browser's language for visitors.
const storage = new AsyncLocalStorage<{ locale: Locale; englishErrors: boolean }>();
/** The texts of refusals, those of a schedule and of an import that aren't called so included. */
const isError = (key: string) => /(^|\.)error\.|^validation\.|^databaseImport\.|^recurrence\.(bad|noW|notT|templateE)/.test(key);
setLocaleResolver((key) => {
  const store = storage.getStore();
  return store?.englishErrors && key && isError(key) ? "en" : (store?.locale ?? DEFAULT_LOCALE);
});

// The MCP server calls the API in-process: its agents get errors in English, like its tool descriptions, while
// what they create keeps the user's language. A per-process secret keeps other clients from asking the same.
const ENGLISH_ERRORS = randomUUID();
export const englishErrorsHeader = { "x-whispmind-english-errors": ENGLISH_ERRORS };

export function requestLocale(req: FastifyRequest): Locale {
  if (req.user && isLocale(req.user.locale)) return req.user.locale;
  return matchLocale(req.headers["accept-language"]);
}

/** Runs `fn` with t() translating into `locale`. */
export function withLocale<T>(locale: Locale, fn: () => T): T {
  return storage.run({ locale, englishErrors: false }, fn);
}

/** Runs `fn` with t() translating into the request's language. */
export function withRequestLocale<T>(req: FastifyRequest, fn: () => T): T {
  return storage.run({ locale: requestLocale(req), englishErrors: req.headers["x-whispmind-english-errors"] === ENGLISH_ERRORS }, fn);
}
