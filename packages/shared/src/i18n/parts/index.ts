import { rt01 } from "./rt01.js";
import { rt03 } from "./rt03.js";
import { rt04 } from "./rt04.js";
import { rt05 } from "./rt05.js";
import { rt06 } from "./rt06.js";
import { rt07 } from "./rt07.js";
import { rt08 } from "./rt08.js";
import { rt09 } from "./rt09.js";
import { rt10 } from "./rt10.js";
import { rt11 } from "./rt11.js";
import { rt12 } from "./rt12.js";
import { rt13 } from "./rt13.js";
import { rt14 } from "./rt14.js";
import { rt16 } from "./rt16.js";
import { rt17 } from "./rt17.js";

/**
 * The texts of routines, one file per part of the work, each with its five languages side by side. Every catalogue
 * takes its language of them as its last entry (`...parts.en`), so a key belongs to one part only, and to no catalogue:
 * the last one would silently win (routines-contract.test.ts checks it).
 */
export const PARTS = { rt01, rt03, rt04, rt05, rt06, rt07, rt08, rt09, rt10, rt11, rt12, rt13, rt14, rt16, rt17 };

/** The parts merged, per language. Written out, so that each key stays known to the compiler (MessageKey). */
export const parts = {
  en: {
    ...rt01.en,
    ...rt03.en,
    ...rt04.en,
    ...rt05.en,
    ...rt06.en,
    ...rt07.en,
    ...rt08.en,
    ...rt09.en,
    ...rt10.en,
    ...rt11.en,
    ...rt12.en,
    ...rt13.en,
    ...rt14.en,
    ...rt16.en,
    ...rt17.en,
  },
  de: {
    ...rt01.de,
    ...rt03.de,
    ...rt04.de,
    ...rt05.de,
    ...rt06.de,
    ...rt07.de,
    ...rt08.de,
    ...rt09.de,
    ...rt10.de,
    ...rt11.de,
    ...rt12.de,
    ...rt13.de,
    ...rt14.de,
    ...rt16.de,
    ...rt17.de,
  },
  fr: {
    ...rt01.fr,
    ...rt03.fr,
    ...rt04.fr,
    ...rt05.fr,
    ...rt06.fr,
    ...rt07.fr,
    ...rt08.fr,
    ...rt09.fr,
    ...rt10.fr,
    ...rt11.fr,
    ...rt12.fr,
    ...rt13.fr,
    ...rt14.fr,
    ...rt16.fr,
    ...rt17.fr,
  },
  es: {
    ...rt01.es,
    ...rt03.es,
    ...rt04.es,
    ...rt05.es,
    ...rt06.es,
    ...rt07.es,
    ...rt08.es,
    ...rt09.es,
    ...rt10.es,
    ...rt11.es,
    ...rt12.es,
    ...rt13.es,
    ...rt14.es,
    ...rt16.es,
    ...rt17.es,
  },
  it: {
    ...rt01.it,
    ...rt03.it,
    ...rt04.it,
    ...rt05.it,
    ...rt06.it,
    ...rt07.it,
    ...rt08.it,
    ...rt09.it,
    ...rt10.it,
    ...rt11.it,
    ...rt12.it,
    ...rt13.it,
    ...rt14.it,
    ...rt16.it,
    ...rt17.it,
  },
};
