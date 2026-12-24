/** Only to read addresses against: a name nobody can have. */
const HERE = "http://app.invalid";
/**
 * An address of the app: one "/" and no second one after it, as "//host" names another host. To a browser a "\" in a path
 * is a "/" too, and a tab or a line break is nothing at all: it has none of them. After ? or # a "\" is only a sign.
 */
const INSIDE = /^\/(?![/\\])[^\\?#\u0000-\u001f\u007f]*(?:[?#][^\u0000-\u001f\u007f]*)?$/;

/**
 * Where a sign-in leads: to the page that was asked for, which App.tsx gives the sign-in page as `from`, or else to the
 * start page. An address outside the app is not followed, and the sign-in page would only lead to itself.
 */
export function askedFor(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from !== "string" || !INSIDE.test(from)) return "/";
  try {
    const { origin, pathname } = new URL(from, HERE);
    // The path is looked at again as a browser has it: with its dots worked out, "/.//host" has become "//host".
    return origin === HERE && INSIDE.test(pathname) && !/^\/login\/*$/i.test(pathname) ? from : "/";
  } catch {
    return "/";
  }
}
