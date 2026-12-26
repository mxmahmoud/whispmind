// The language of a clip: DEMO_LANG=de films the German interface with German sample data. The scenes are written in
// English; what a viewer reads goes through t(), which looks it up in words/<language>.mjs. A text missing there stops the
// filming, so that no English word is left in a clip by accident.
export const LANG = process.env.DEMO_LANG || "en";
const LOCALES = { en: "en-US", de: "de-DE" };
/** What the browser says it speaks. */
export const LOCALE = LOCALES[LANG];
if (!LOCALE) throw new Error(`DEMO_LANG=${LANG}: only ${Object.keys(LOCALES).join(" and ")} can be filmed`);
const words = LANG === "en" ? null : (await import(`../words/${LANG}.mjs`)).default;

/** This English text in the language of the clip, with what stands for {name}. */
export function t(text, values = {}) {
  const said = words ? words[text] : text;
  if (said === undefined) throw new Error(`Not in words/${LANG}.mjs: ${text}`);
  return said.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

/** What differs with the language and isn't a text, such as the width of a column: by({ en: 80, de: 100 }). */
export const by = (values) => values[LANG];

/** The end of a clip's name: "-de", and nothing for English. */
export const SUFFIX = LANG === "en" ? "" : `-${LANG}`;
