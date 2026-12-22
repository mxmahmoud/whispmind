import { Bell, Clock, Eye, Inbox, List, Shield, SlidersHorizontal, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { MessageKey } from "@whispmind/shared";
import { rowsFor, type RoutineForm, type SectionId } from "../form";
import { More } from "./More";
import { Permissions } from "./Permissions";
import { Read } from "./Read";
import { Result } from "./Result";
import { Told } from "./Told";
import type { SectionProps } from "./types";
import { What } from "./What";
import { When } from "./When";

export interface Section {
  id: SectionId;
  icon: LucideIcon;
  title: MessageKey;
  Fields: (props: SectionProps) => ReactNode;
}

/** Every row of the overlay, in the order it is drawn. */
export const SECTIONS: readonly Section[] = [
  { id: "when", icon: Clock, title: "routine.editor.section.when", Fields: When },
  { id: "what", icon: List, title: "routine.editor.section.what", Fields: What },
  { id: "read", icon: Eye, title: "routine.editor.section.read", Fields: Read },
  { id: "result", icon: Inbox, title: "routine.editor.section.result", Fields: Result },
  { id: "told", icon: Bell, title: "routine.editor.section.told", Fields: Told },
  { id: "permissions", icon: Shield, title: "routine.editor.section.permissions", Fields: Permissions },
  { id: "more", icon: SlidersHorizontal, title: "routine.editor.section.more", Fields: More },
];

/** The rows that apply to this form. */
export function sectionsFor(form: RoutineForm): Section[] {
  const drawn = new Set(rowsFor(form));
  return SECTIONS.filter((section) => drawn.has(section.id));
}
