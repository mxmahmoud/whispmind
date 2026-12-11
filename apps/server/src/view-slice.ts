import { canSliceView, initialDatabaseView, RelationIdentityFilterError, sliceDatabase, type DatabaseData } from "@whispmind/shared";

/** Most rows a slice may hold; past that the app asks for every row. */
const MAX_SHOWN = 500;
const serverTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export interface SliceRequest {
  /** The view the reader is on (as the app remembers it; the first one otherwise). */
  view: string;
  /** Rows asked for; the view's row limit when not given. */
  shown?: number;
  sameTimeZone: boolean;
}

/** `?view=&shown=&tz=` as the app sends them, or null for every row. */
export function parseSliceRequest(query: { view?: string; shown?: string; tz?: string }): SliceRequest | null {
  const { view, shown, tz } = query;
  if (typeof view !== "string" || view.length > 200) return null;
  const sameTimeZone = typeof tz === "string" && tz === serverTimeZone();
  if (shown === undefined) return { view, sameTimeZone };
  if (typeof shown !== "string" || !/^\d{1,3}$/.test(shown)) return null;
  const n = Number(shown);
  return n >= 1 && n <= MAX_SHOWN ? { view, shown: n, sameTimeZone } : null;
}

/** The linked view's first rows when the view can be served that way; the database unchanged otherwise. */
export function sliceLinkedView(database: DatabaseData, request: SliceRequest, me: string): DatabaseData {
  const view = initialDatabaseView(database.views, request.view);
  if (!canSliceView(database, view, request.sameTimeZone)) return database;
  try {
    return sliceDatabase(database, { ...database, me }, view, request.shown);
  } catch (error) {
    // An identity filter that cannot be evaluated: the app shows it as unavailable from the full answer.
    if (error instanceof RelationIdentityFilterError) return database;
    throw error;
  }
}
