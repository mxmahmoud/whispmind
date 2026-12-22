import type { Part } from "./types.js";

// What the engine says of a routine that has no database, in its notices and in the history of its runs, and the names of a
// trigger and of a step it can't read (automation.trigger.<type>, button.step.<type>).
const en = {
  "automation.trigger.unreadable": "Can't be read by this version",
  "button.step.unreadable": "Can't be read by this version",
  "routine.notice.from": "From {name}",
  "routine.notice.guestOwner": "Guests can't have routines of their own.",
  "routine.notice.noParent": "This step doesn't say where to create the page: choose a page.",
  "routine.notice.noTarget": "This step doesn't say which page to add to: choose a page.",
  "routine.notice.pausedBody": "It failed {count} times in a row. Last error: {error}\nTurn it on again once the problem is fixed.",
} as const;

export const rt03 = {
  en,
  de: {
    "automation.trigger.unreadable": "Für diese Version nicht lesbar",
    "button.step.unreadable": "Für diese Version nicht lesbar",
    "routine.notice.from": "Von {name}",
    "routine.notice.guestOwner": "Gäste können keine eigenen Routinen haben.",
    "routine.notice.noParent": "Dieser Schritt nennt keinen Ort für die neue Seite: Wähle eine Seite.",
    "routine.notice.noTarget": "Dieser Schritt nennt keine Seite, die ergänzt werden soll: Wähle eine Seite.",
    "routine.notice.pausedBody": "Sie ist {count}-mal in Folge fehlgeschlagen. Letzter Fehler: {error}\nSchalte sie wieder ein, sobald das Problem behoben ist.",
  },
  fr: {
    "automation.trigger.unreadable": "Illisible pour cette version",
    "button.step.unreadable": "Illisible pour cette version",
    "routine.notice.from": "De {name}",
    "routine.notice.guestOwner": "Les invités ne peuvent pas avoir leurs propres routines.",
    "routine.notice.noParent": "Cette étape ne dit pas où créer la page : choisissez une page.",
    "routine.notice.noTarget": "Cette étape ne dit pas quelle page compléter : choisissez une page.",
    "routine.notice.pausedBody": "Elle a échoué {count} fois d'affilée. Dernière erreur : {error}\nRéactivez-la une fois le problème réglé.",
  },
  es: {
    "automation.trigger.unreadable": "Esta versión no puede leerlo",
    "button.step.unreadable": "Esta versión no puede leerlo",
    "routine.notice.from": "De {name}",
    "routine.notice.guestOwner": "Los invitados no pueden tener rutinas propias.",
    "routine.notice.noParent": "Este paso no indica dónde crear la página: elige una página.",
    "routine.notice.noTarget": "Este paso no indica a qué página añadir: elige una página.",
    "routine.notice.pausedBody": "Falló {count} veces seguidas. Último error: {error}\nVuelve a activarla cuando el problema esté resuelto.",
  },
  it: {
    "automation.trigger.unreadable": "Illeggibile per questa versione",
    "button.step.unreadable": "Illeggibile per questa versione",
    "routine.notice.from": "Da {name}",
    "routine.notice.guestOwner": "Gli ospiti non possono avere routine proprie.",
    "routine.notice.noParent": "Questo passaggio non dice dove creare la pagina: scegli una pagina.",
    "routine.notice.noTarget": "Questo passaggio non dice a quale pagina aggiungere: scegli una pagina.",
    "routine.notice.pausedBody": "Non è riuscita {count} volte di fila. Ultimo errore: {error}\nRiattivala quando il problema è risolto.",
  },
} satisfies Part<typeof en>;
