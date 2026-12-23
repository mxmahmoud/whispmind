import type { DatabaseData, PublicUser, RoutineRefs } from "@whispmind/shared";
import type { RoutineForm } from "../form";
import type { Offers } from "../offers";

/** What every row of a routine's overlay is given. */
export interface EditorContext {
  user: PublicUser;
  /** Names for the ids the routine holds, those this person may see. */
  refs: RoutineRefs;
  /** The routine's database once it is loaded; null without one. */
  database: DatabaseData | null;
  offers: Offers;
  nextRunAt: string | null;
  /** The routine runs as this person. */
  mine: boolean;
  /** Whom it runs as, where that is someone else and has a name. */
  ownerName?: string | null;
  /** Someone else's routine that this person may not change. */
  reduced: boolean;
}

export interface SectionProps {
  form: RoutineForm;
  set: (patch: Partial<RoutineForm>) => void;
  ctx: EditorContext;
}
