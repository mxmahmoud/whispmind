/**
 * Columns that say where something takes place, known by their names. A routine that looks for entries tells two apart by the
 * place among other things (the server's ai-finds.ts), and a rating is given it apart from the text that says what an entry is.
 */

/** What a column for a place is called, in the five languages. */
const PLACE = new Set(
  (
    "place location venue where address town city hall " +
    "ort veranstaltungsort wo adresse anschrift stadt " +
    "lieu endroit salle ville " +
    "lugar sitio donde direccion ciudad sala " +
    "luogo posto dove indirizzo citta sede"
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
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((word) => PLACE.has(word));
