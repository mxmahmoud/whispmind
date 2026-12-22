import type { Part } from "./types.js";

const en = {} as const;

export const rt09 = { en, de: {}, fr: {}, es: {}, it: {} } satisfies Part<typeof en>;
