import type { Part } from "./types.js";

// What the engine tells a routine's owner about a result that waits for their OK, or about a trial: never what the result
// says, as a notice may be read on a locked screen or in a mailbox. `unchecked` stands on the card in the history.
const en = {
  "routine.hold.title": "“{name}” waits for your OK",
  "routine.hold.body": "Nothing has been changed yet. Look at the result under History, then apply or dismiss it within {days} days.",
  "routine.hold.trialTitle": "The trial of “{name}” is done",
  "routine.hold.trialBody": "Nothing has been changed. Look at the result under History: you can apply it within {days} days, or dismiss it.",
  "routine.hold.instructions":
    "Nothing has been changed yet: a source held text addressed to an AI. Check the result under History before you apply it, within {days} days.",
  "routine.hold.unchecked": "This result could not be checked, so it waits for your OK.",
} as const;

export const rt13 = {
  en,
  de: {
    "routine.hold.title": "„{name}“ wartet auf dein OK",
    "routine.hold.body": "Es wurde noch nichts geändert. Sieh dir das Ergebnis im Verlauf an und übernimm oder verwirf es innerhalb von {days} Tagen.",
    "routine.hold.trialTitle": "Der Probelauf von „{name}“ ist fertig",
    "routine.hold.trialBody":
      "Es wurde nichts geändert. Sieh dir das Ergebnis im Verlauf an: Du kannst es innerhalb von {days} Tagen übernehmen oder verwerfen.",
    "routine.hold.instructions":
      "Es wurde noch nichts geändert: Eine Quelle enthielt Text, der sich an eine KI richtet. Prüfe das Ergebnis im Verlauf, bevor du es innerhalb von {days} Tagen übernimmst.",
    "routine.hold.unchecked": "Dieses Ergebnis konnte nicht geprüft werden und wartet deshalb auf dein OK.",
  },
  fr: {
    "routine.hold.title": "« {name} » attend votre accord",
    "routine.hold.body": "Rien n'a encore été modifié. Consultez le résultat dans l'historique, puis appliquez-le ou ignorez-le dans les {days} jours.",
    "routine.hold.trialTitle": "L'essai de « {name} » est terminé",
    "routine.hold.trialBody": "Rien n'a été modifié. Consultez le résultat dans l'historique : vous pouvez l'appliquer dans les {days} jours, ou l'ignorer.",
    "routine.hold.instructions":
      "Rien n'a encore été modifié : une source contenait un texte destiné à une IA. Vérifiez le résultat dans l'historique avant de l'appliquer, dans les {days} jours.",
    "routine.hold.unchecked": "Ce résultat n'a pas pu être vérifié : il attend donc votre accord.",
  },
  es: {
    "routine.hold.title": "«{name}» espera tu visto bueno",
    "routine.hold.body": "Todavía no se ha cambiado nada. Mira el resultado en el historial y aplícalo o descártalo en un plazo de {days} días.",
    "routine.hold.trialTitle": "La prueba de «{name}» ha terminado",
    "routine.hold.trialBody": "No se ha cambiado nada. Mira el resultado en el historial: puedes aplicarlo en un plazo de {days} días o descartarlo.",
    "routine.hold.instructions":
      "Todavía no se ha cambiado nada: una fuente contenía texto dirigido a una IA. Revisa el resultado en el historial antes de aplicarlo, en un plazo de {days} días.",
    "routine.hold.unchecked": "Este resultado no se ha podido revisar, así que espera tu visto bueno.",
  },
  it: {
    "routine.hold.title": "«{name}» attende il tuo OK",
    "routine.hold.body": "Non è stato ancora modificato nulla. Guarda il risultato nella cronologia, poi applicalo o ignoralo entro {days} giorni.",
    "routine.hold.trialTitle": "La prova di «{name}» è terminata",
    "routine.hold.trialBody": "Non è stato modificato nulla. Guarda il risultato nella cronologia: puoi applicarlo entro {days} giorni, oppure ignorarlo.",
    "routine.hold.instructions":
      "Non è stato ancora modificato nulla: una fonte conteneva un testo rivolto a un'IA. Controlla il risultato nella cronologia prima di applicarlo, entro {days} giorni.",
    "routine.hold.unchecked": "Non è stato possibile controllare questo risultato, quindi attende il tuo OK.",
  },
} satisfies Part<typeof en>;
