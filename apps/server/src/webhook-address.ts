import { fillTemplate, t } from "@whispmind/shared";
import { HttpError } from "./http.js";

/**
 * A value as one part of an address: with a slash, a question mark or a space in it, it stays that part. Half of a character that
 * needs two can't be written in an address.
 */
export const inAddress = (value: string) => encodeURIComponent(value.replace(/[\ud800-\udfff]/gu, ""));

/** The server of an address, with the name and password sent to it; null when it has none. */
function serverOf(address: string): string | null {
  try {
    const { protocol, username, password, host } = new URL(address);
    return host && JSON.stringify([protocol, username, password, host]);
  } catch {
    return null;
  }
}

/** The parts of an address's path as they are written, before "." and ".." are worked out. */
const pathParts = (address: string) => (/^https?:\/\/[^/\\?#]*([^?#]*)/i.exec(address)?.[1] ?? "").split(/[/\\]/);
/** "." and "..", also escaped: servers and libraries read them alike, as the same place and as one step up. */
const DOTS = /^(?:\.|%2e){1,2}$/i;

/**
 * Where a webhook goes: the address its author wrote, with the variables filled in. `outside` names those, in lower case, whose
 * value isn't the author's or their team's: what somebody without an account typed, a calendar brought in, or an AI worked out. Each
 * of these is one part of the path or the query. It never chooses the server, and is never "." or "..", by itself or with what stands beside it, which
 * would lead to another address of that server.
 */
export function webhookAddress(text: string, vars: Record<string, string>, outside: ReadonlySet<string>): string {
  const bad = (message: string) => new HttpError(400, "bad_url", message);
  const fill = (as: (value: string) => string) =>
    fillTemplate(text, Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, outside.has(name.toLowerCase()) ? as(value) : value]))).trim();
  const url = fill(inAddress);
  if (outside.size) {
    // With other values in their place, the server has to be the same, and so has every step up.
    const written = fill(() => "x");
    const server = serverOf(written);
    if (!server || server !== serverOf(fill(() => "y")) || server !== serverOf(url)) throw bad(t("button.webhookServer"));
    const parts = pathParts(written);
    if (pathParts(url).some((part, i) => DOTS.test(part) && !DOTS.test(parts[i] ?? ""))) throw bad(t("button.webhookDots"));
  }
  if (!/^https?:\/\/\S+$/i.test(url)) throw bad(t("button.badUrl"));
  return url;
}
