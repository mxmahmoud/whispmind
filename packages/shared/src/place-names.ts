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

/** Whether a column's name says that it holds a place. */
export const isPlaceName = (name: string): boolean =>
  // "Où" on its own: with other words it may be "ou".
  /^\s*où\s*\??\s*$/iu.test(name) ||
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .some((word) => PLACE.has(word));
