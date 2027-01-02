import type { FastifyReply, FastifyRequest } from "fastify";
import type { ZodType } from "zod";
import { t } from "@whispmind/shared";

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    /** More about the refusal than its message (sent with it as `details`). */
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = () => new HttpError(404, "not_found", t("error.notFound"));
export const forbidden = () => new HttpError(403, "forbidden", t("error.forbidden"));
export const unauthorized = () => new HttpError(401, "unauthorized", t("error.unauthorized"));

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path.join(".");
    throw new HttpError(400, "invalid_input", field ? t("error.invalidField", { field, message: first.message }) : (first?.message ?? t("error.invalidInput")));
  }
  return result.data;
}

export function requireUser(req: FastifyRequest) {
  if (!req.user) throw unauthorized();
  return req.user;
}

export function requireAdmin(req: FastifyRequest) {
  const user = requireUser(req);
  if (user.role !== "admin") throw forbidden();
  return user;
}

export type Reply = FastifyReply;

/** Whether `?dryRun=` asks to delete nothing. Whatever it says but "false" and "0": "True", as some programs write it, must not delete for real. */
export const isDryRun = (said: unknown): boolean => said !== undefined && !/^(?:false|0)$/i.test(String(said));

/** Content-Disposition header of a download, with a non-ASCII-safe file name. */
export function attachmentHeader(filename: string) {
  return `attachment; filename="${filename.replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** A URL component decoded, or as written when its escapes are malformed ("100%", "%E9" alone): never throws. */
export function decodeComponent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** An address without the words in it that somebody looks for or that stand in a page, for logs: a search, and the heading of a section. */
export const withoutWords = (url: string): string => url.replace(/([?&](?:q|section)=)[^&#]+/g, "$1[redacted]");

/**
 * A request's path as the router matches it: cut at "?" or "#", with escapes of unreserved characters decoded
 * ("/api/pages/%73hared" is routed to "/api/pages/shared"). Reserved escapes such as %2F stay encoded, as they do
 * for the router, so path segments are the same. A malformed escape is left as it is: the router refuses such a URL.
 * Every check that decides by path must look at this, not at the raw URL, or a spelling could get around it.
 */
export function routedPath(url: string): string {
  const raw = url.split(/[?#]/)[0]!;
  try {
    return decodeURI(raw);
  } catch {
    return raw;
  }
}
