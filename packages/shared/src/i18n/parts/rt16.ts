import type { Part } from "./types.js";

const en = {
  "routine.remind.enabled": "Reminder on",
  "routine.remind.help": "Tells people before the date in {column} arrives. It is a routine: you can also change it under Routines.",
} as const;

const de = {
  "routine.remind.enabled": "Erinnerung aktiv",
  "routine.remind.help": "Benachrichtigt Personen vor dem Datum in {column}. Die Erinnerung ist eine Routine: Du kannst sie auch unter Routinen ändern.",
};

const fr = {
  "routine.remind.enabled": "Rappel activé",
  "routine.remind.help": "Prévient des personnes avant l'arrivée de la date de la colonne {column}. C'est une routine : vous pouvez aussi la modifier dans Routines.",
};

const es = {
  "routine.remind.enabled": "Recordatorio activado",
  "routine.remind.help": "Avisa a las personas antes de que llegue la fecha de {column}. Es una rutina: también puedes cambiarla en Rutinas.",
};

const it = {
  "routine.remind.enabled": "Promemoria attivo",
  "routine.remind.help": "Avvisa le persone prima che arrivi la data di {column}. È una routine: puoi cambiarla anche in Routine.",
};

export const rt16 = { en, de, fr, es, it } satisfies Part<typeof en>;
