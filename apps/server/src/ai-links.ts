import { webAddress } from "./ai-web.js";

/** Query parameters that only say where a visitor came from: the same page without them. */
const TRACKING = /^(utm_\w+|fbclid|gclid|mc_[ce]id)$/i;

/** An address as two spellings of the same page share it; null when it isn't one. */
export function linkKey(value: unknown): string | null {
  const url = typeof value === "string" ? webAddress(value) : null;
  if (!url) return null;
  const query = [...url.searchParams].filter(([name]) => !TRACKING.test(name)).map(([name, v]) => `${name}=${v}`);
  return `${url.host.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${query.length ? `?${query.sort().join("&")}` : ""}`;
}
