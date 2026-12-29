import { foldText } from "./fold.js";

/**
 * Columns that say where something takes place, known by their names. A routine that looks for entries tells two apart by the
 * place among other things (the server's ai-finds.ts), and a rating is given it apart from the text that says what an entry is.
 */

/** What a column for a place is called, in the app's languages. */
const PLACE = new Set(
  (
    "place location venue where address town city hall " +
    "ort veranstaltungsort wo adresse anschrift stadt " +
    "lieu endroit salle ville " +
    "lugar sitio donde direccion ciudad sala " +
    "luogo posto dove indirizzo citta sede " +
    "yer yeri mekan konum adres adresi sehir salon " +
    "مكان المكان موقع الموقع عنوان العنوان مدينه المدينه قاعه القاعه اين"
  ).split(" "),
);

/** "Où" on its own, with or without its question mark: with other words it may be "ou". Read step by step, each in one pass over the name. */
const isWhere = (name: string): boolean => {
  const bare = name.trim();
  return (bare.endsWith("?") ? bare.slice(0, -1).trimEnd() : bare).normalize("NFC").toLowerCase() === "où";
};

/** Whether a column's name says that it holds a place. */
export const isPlaceName = (name: string): boolean =>
  isWhere(name) ||
  foldText(name)
    .split(/[^a-z\p{Script=Arabic}]+/u)
    .some((word) => PLACE.has(word));
