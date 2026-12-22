import type { Part } from "./types.js";

// Texts of the editor parts that routines reuse: the button that inserts a variable, the field that chooses a page or a
// database, and the step's quiet message.
const en = {
  "routine.place.change": "Change",
  "routine.place.none": "Nothing found.",
  "routine.place.search": "Search pages and databases",
  "routine.place.searchDatabases": "Search databases",
  "routine.place.searchPages": "Search pages",
  "routine.place.unknown": "a page you can't open",
  "routine.step.quiet": "Quietly: only in the notification list",
  "routine.variable.insert": "Insert variable",
} as const;

export const rt07 = {
  en,
  de: {
    "routine.place.change": "Ändern",
    "routine.place.none": "Nichts gefunden.",
    "routine.place.search": "Seiten und Datenbanken suchen",
    "routine.place.searchDatabases": "Datenbanken suchen",
    "routine.place.searchPages": "Seiten suchen",
    "routine.place.unknown": "eine Seite, die du nicht öffnen kannst",
    "routine.step.quiet": "Leise: nur in der Benachrichtigungsliste",
    "routine.variable.insert": "Variable einfügen",
  },
  fr: {
    "routine.place.change": "Modifier",
    "routine.place.none": "Aucun résultat.",
    "routine.place.search": "Rechercher des pages et des bases de données",
    "routine.place.searchDatabases": "Rechercher des bases de données",
    "routine.place.searchPages": "Rechercher des pages",
    "routine.place.unknown": "une page que vous ne pouvez pas ouvrir",
    "routine.step.quiet": "Discrètement : uniquement dans la liste des notifications",
    "routine.variable.insert": "Insérer une variable",
  },
  es: {
    "routine.place.change": "Cambiar",
    "routine.place.none": "No se encontró nada.",
    "routine.place.search": "Buscar páginas y bases de datos",
    "routine.place.searchDatabases": "Buscar bases de datos",
    "routine.place.searchPages": "Buscar páginas",
    "routine.place.unknown": "una página que no puedes abrir",
    "routine.step.quiet": "En silencio: solo en la lista de notificaciones",
    "routine.variable.insert": "Insertar variable",
  },
  it: {
    "routine.place.change": "Cambia",
    "routine.place.none": "Nessun risultato.",
    "routine.place.search": "Cerca pagine e database",
    "routine.place.searchDatabases": "Cerca database",
    "routine.place.searchPages": "Cerca pagine",
    "routine.place.unknown": "una pagina che non puoi aprire",
    "routine.step.quiet": "In silenzio: solo nell'elenco delle notifiche",
    "routine.variable.insert": "Inserisci variabile",
  },
} satisfies Part<typeof en>;
