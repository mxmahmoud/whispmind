import type { Part } from "./types.js";

const en = {
  "gallery.routinesLeft": {
    one: "{count} routine stayed behind: only someone who may change it can copy it.",
    other: "{count} routines stayed behind: only someone who may change them can copy them.",
  },
} as const;

export const rt12 = {
  en,
  de: {
    "gallery.routinesLeft": {
      one: "{count} Routine blieb zurück: Nur wer sie ändern darf, kann sie kopieren.",
      other: "{count} Routinen blieben zurück: Nur wer sie ändern darf, kann sie kopieren.",
    },
  },
  fr: {
    "gallery.routinesLeft": {
      one: "{count} routine n'a pas été copiée : pour la copier, il faut pouvoir la modifier.",
      other: "{count} routines n'ont pas été copiées : pour les copier, il faut pouvoir les modifier.",
    },
  },
  es: {
    "gallery.routinesLeft": {
      one: "{count} rutina no se ha copiado: solo puede copiarla quien puede cambiarla.",
      other: "{count} rutinas no se han copiado: solo puede copiarlas quien puede cambiarlas.",
    },
  },
  it: {
    "gallery.routinesLeft": {
      one: "{count} routine non è stata copiata: può copiarla solo chi può modificarla.",
      other: "{count} routine non sono state copiate: può copiarle solo chi può modificarle.",
    },
  },
} satisfies Part<typeof en>;
