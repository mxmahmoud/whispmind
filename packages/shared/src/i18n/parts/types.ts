import type { Message } from "../types.js";

/**
 * The texts of one part of the interface, in every language, kept together while they are being written. English gives
 * the keys, as a constant (`as const`), and every other language must have exactly the same ones: a key that is missing,
 * or one that English doesn't have, does not compile. `parts/index.ts` merges the parts into the catalogues.
 *
 *     const en = { "routine.x": "One", "routine.y": { one: "{count} day", other: "{count} days" } } as const;
 *     export const rt99 = { en, de: { … }, fr: { … }, es: { … }, it: { … } } satisfies Part<typeof en>;
 */
export interface Part<E extends Record<string, Message>> {
  en: E;
  de: SameKeys<E>;
  fr: SameKeys<E>;
  es: SameKeys<E>;
  it: SameKeys<E>;
}

/** Without a single key in English, no other language may have one: a type without keys would accept any. */
type SameKeys<E> = [keyof E] extends [never] ? Record<string, never> : Record<keyof E, Message>;
