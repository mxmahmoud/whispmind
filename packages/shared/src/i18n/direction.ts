/** Languages written from right to left. */
const RIGHT_TO_LEFT = new Set(["ar", "he", "fa", "ur"]);

/** The direction a language is written in. Takes any tag ("ar", "ar-EG", "AR"); an unknown or empty one reads left to right. */
export function directionOf(locale: string): "ltr" | "rtl" {
  return RIGHT_TO_LEFT.has(locale.toLowerCase().split(/[-_]/)[0]!) ? "rtl" : "ltr";
}

/** The arrow between a start and an end, or a before and an after, as text: characters are not mirrored. */
export const arrowOnward = (dir: "ltr" | "rtl") => (dir === "rtl" ? "←" : "→");
