import { createContext, useContext, useMemo, type ReactNode } from "react";
import { CircleCheck, Clock, Flag, Info, Star, TriangleAlert } from "lucide-react";
import { evaluateFormatRules, t, type DatabaseRow, type DatabaseViewInfo, type FormatBadgeIcon, type FormatStyle, type MessageKey, type RowFormat, type ViewContext } from "@whispmind/shared";
import { dirFor } from "../lib/direction";

const NONE = new Map<string, RowFormat>();
const RowFormatContext = createContext<{ formats: Map<string, RowFormat>; titleId?: string }>({ formats: NONE });

/** The formatting of each row of the view, by row id (rows that match no rule are left out). */
export const useRowFormats = () => useContext(RowFormatContext).formats;
/** A row's format and the badges its title shows. */
export function useRowFormat(rowId: string) {
  const { formats, titleId } = useContext(RowFormatContext);
  const format = formats.get(rowId);
  return { format, titleBadges: titleBadges(format, titleId) };
}

/** Evaluates the view's conditional formatting over its rows, for the views below. */
export function RowFormatProvider({ rows, view, ctx, children }: { rows: DatabaseRow[] | null; view: DatabaseViewInfo | undefined; ctx: ViewContext; children: ReactNode }) {
  const rules = view?.config.formatRules;
  const value = useMemo(() => ({
    formats: rules?.length && rows ? evaluateFormatRules(rows, rules, ctx) : NONE,
    titleId: ctx.properties.find(p => p.type === "title")?.id,
  }), [rows, rules, ctx]);
  return <RowFormatContext.Provider value={value}>{children}</RowFormatContext.Provider>;
}

/** The attributes that give an element a rule's colors (see index.css). */
export function formatAttrs(style: FormatStyle | undefined): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (style?.background) attrs["data-fmt-bg"] = style.background;
  if (style?.text) attrs["data-fmt-text"] = style.text;
  return attrs;
}

export const BADGE_ICONS: Record<FormatBadgeIcon, typeof Star> = { alert: TriangleAlert, check: CircleCheck, clock: Clock, flag: Flag, star: Star, info: Info };
export const badgeIconName = (icon: FormatBadgeIcon) => t(`format.icon_${icon}` as MessageKey);

/** A rule's badge: an icon of a distinct shape and its label, so that the meaning never rests on color alone. */
export function FormatBadge({ badge, className = "" }: { badge: NonNullable<FormatStyle["badge"]>; className?: string }) {
  const Icon = BADGE_ICONS[badge.icon];
  const label = badge.label?.trim();
  return (
    <span data-format-badge={badge.icon} title={label || badgeIconName(badge.icon)} className={`inline-flex max-w-full shrink-0 items-center gap-0.5 align-middle text-xs font-medium ${className}`}>
      <Icon size={13} aria-hidden className="shrink-0" />
      {label ? <span dir={dirFor(label)} className="truncate">{label}</span> : <span className="sr-only">{badgeIconName(badge.icon)}</span>}
    </span>
  );
}

/** The badges of a row's title: the title cell's own rule, then the row's. */
export function titleBadges(format: RowFormat | undefined, titleId: string | undefined) {
  return [titleId ? format?.cells[titleId]?.badge : undefined, format?.row?.badge].filter((b): b is NonNullable<FormatStyle["badge"]> => !!b);
}

/** Content followed by badges on the same line, or the content alone when there are none. */
export function WithBadges({ badges, children, className = "", badgeClassName = "pt-1.5 pe-1" }: {
  badges: (FormatStyle["badge"] | undefined)[]; children: ReactNode; className?: string; badgeClassName?: string;
}) {
  const shown = badges.filter((b): b is NonNullable<FormatStyle["badge"]> => !!b);
  if (!shown.length) return <>{children}</>;
  return (
    <div className={`flex min-w-0 items-start gap-1 ${className}`}>
      <div className="min-w-0 flex-1">{children}</div>
      {shown.map((b, i) => <FormatBadge key={i} badge={b} className={badgeClassName} />)}
    </div>
  );
}
