import type { Part } from "./types.js";

// The button behind which a phone keeps the tools of a database view that do not fit beside filter and sort.
const en = { "view.more": "More" } as const;

export const rt17 = {
  en,
  de: { "view.more": "Mehr" },
  fr: { "view.more": "Plus" },
  es: { "view.more": "Más" },
  it: { "view.more": "Altro" },
} satisfies Part<typeof en>;
