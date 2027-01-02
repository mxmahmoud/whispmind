import { ArrowUpRight, Banknote, DollarSign, Fingerprint, IndianRupee, JapaneseYen, PoundSterling, SwissFranc, TurkishLira, Loader, Phone, UserPen, MousePointerClick, AtSign, Calendar, CheckSquare, Clock, Euro, Hash, Link, List, Paperclip, Percent, Puzzle, Sigma, SquareFunction, Tag, Text, Type, User, UserCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { PropertyType } from "@whispmind/shared";

const CURRENCY_ICONS: Record<string, LucideIcon> = {
  EUR: Euro,
  GBP: PoundSterling,
  CHF: SwissFranc,
  INR: IndianRupee,
  TRY: TurkishLira,
  ...Object.fromEntries(["JPY", "CNY"].map((code) => [code, JapaneseYen])),
  ...Object.fromEntries(["USD", "CAD", "AUD", "NZD", "HKD", "SGD", "MXN"].map((code) => [code, DollarSign])),
};

/** The sign of a column's type. `currency`: that of a column of amounts (`config.currency`), which is the euro when it names none. */
export function PropertyIcon({ type, currency = "EUR", size = 14 }: { type: PropertyType; currency?: string; size?: number }) {
  const Icon = {
    title: Type,
    text: Text,
    number: Hash,
    currency: CURRENCY_ICONS[currency] ?? Banknote,
    percent: Percent,
    date: Calendar,
    select: Tag,
    multi_select: List,
    status: Loader,
    checkbox: CheckSquare,
    url: Link,
    email: AtSign,
    phone: Phone,
    person: User,
    file: Paperclip,
    created_time: Clock,
    last_edited_time: Clock,
    created_by: UserCheck,
    last_edited_by: UserPen,
    unique_id: Fingerprint,
    relation: ArrowUpRight,
    rollup: Sigma,
    formula: SquareFunction,
    button: MousePointerClick,
    plugin: Puzzle,
  }[type];
  return <Icon size={size} className="shrink-0 text-neutral-400" />;
}
