import type { Part } from "./types.js";

const en = {
  "routine.remind.enabled": "Reminder on",
  "routine.remind.help": "Tells people before the date in {column}. The reminder is also listed under Routines.",
  "routine.remind.timeHelp": "A date without a time is set to this time of day.",
} as const;

const de = {
  "routine.remind.enabled": "Erinnerung aktiv",
  "routine.remind.help": "Benachrichtigt Personen vor dem Datum in {column}. Die Erinnerung steht auch unter Routinen.",
  "routine.remind.timeHelp": "Ein Datum ohne Uhrzeit bekommt diese Uhrzeit.",
};

const fr = {
  "routine.remind.enabled": "Rappel activé",
  "routine.remind.help": "Prévient des personnes avant la date de la colonne {column}. Le rappel figure aussi dans Routines.",
  "routine.remind.timeHelp": "Une date sans heure prend cette heure-ci.",
};

const es = {
  "routine.remind.enabled": "Recordatorio activado",
  "routine.remind.help": "Avisa a las personas antes de la fecha de {column}. El recordatorio también está en Rutinas.",
  "routine.remind.timeHelp": "Una fecha sin hora se fija a esta hora.",
};

const it = {
  "routine.remind.enabled": "Promemoria attivo",
  "routine.remind.help": "Avvisa le persone prima della data di {column}. Il promemoria è anche in Routine.",
  "routine.remind.timeHelp": "Una data senza orario assume questo orario.",
};

export const rt16 = { en, de, fr, es, it } satisfies Part<typeof en>;
