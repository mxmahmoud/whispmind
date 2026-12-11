/** Data source schemas write property IDs URL-encoded ("Jq%3BV"); saved views and rollup or relation
 * references use the raw ID ("Jq;V"). Compare the decoded form, never a name. */
export const decodePropertyId = (id: string) => {
  try { return decodeURIComponent(id); } catch { return id; }
};

export const samePropertyId = (a: string, b: string) => a === b || decodePropertyId(a) === decodePropertyId(b);

export const findByPropertyId = <T>(entries: ReadonlyMap<string, T> | undefined, id: string): T | undefined =>
  entries?.get(id) ?? (entries ? [...entries].find(([key]) => samePropertyId(key, id))?.[1] : undefined);
