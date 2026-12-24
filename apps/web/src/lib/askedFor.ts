/** Only to read addresses against: a name nobody can have. */
const HERE = "http://app.invalid";

/**
 * Where a sign-in leads: to the page that was asked for, which App.tsx gives the sign-in page as `from`, or else to the
 * start page. An address outside the app is not followed, and the sign-in page would only lead to itself.
 */
export function askedFor(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from !== "string" || !from.startsWith("/")) return "/";
  try {
    const { origin, pathname } = new URL(from, HERE);
    return origin === HERE && !/^\/login\/*$/i.test(pathname) ? from : "/";
  } catch {
    return "/";
  }
}
