import type { Part } from "./types.js";

// One answer whatever the reason, so that it doesn't tell whether a page of someone else's exists.
const en = {
  "error.routineSource":
    "One of the chosen pages or databases can't be read: it is in the trash, a template, or not one you can open. Take it out, or choose another.",
} as const;

export const rt04 = {
  en,
  de: {
    "error.routineSource":
      "Eine der ausgewählten Seiten oder Datenbanken kann nicht gelesen werden: Sie liegt im Papierkorb, ist eine Vorlage, oder du kannst sie nicht öffnen. Nimm sie heraus oder wähle eine andere.",
  },
  fr: {
    "error.routineSource":
      "L'une des pages ou bases de données choisies ne peut pas être lue : elle est dans la corbeille, c'est un modèle, ou vous ne pouvez pas l'ouvrir. Retirez-la ou choisissez-en une autre.",
  },
  es: {
    "error.routineSource":
      "Una de las páginas o bases de datos elegidas no se puede leer: está en la papelera, es una plantilla o no puedes abrirla. Quítala o elige otra.",
  },
  it: {
    "error.routineSource":
      "Una delle pagine o dei database scelti non può essere letta: è nel cestino, è un modello, oppure non puoi aprirla. Toglila o scegline un'altra.",
  },
} satisfies Part<typeof en>;
