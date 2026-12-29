import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useInfiniteQuery, useQueries, type UseQueryResult } from "@tanstack/react-query";
import { X } from "lucide-react";
import { FORM_CHOICES_MAX, t, type ButtonChoice, type ButtonChoices, type FormField } from "@whispmind/shared";
import { ErrorText, Select } from "../components/ui";
import { pageIcon } from "../lib/icons";
import { dirFor } from "../lib/direction";

/*
 * The questions of a button's form that offer choices: those typed in the question, those of a column, which the server is asked for
 * as the form opens, and the rows of a database, a part at a time. An answer holds the ids of what was chosen (of typed ones and on
 * public forms, the names).
 */

/** Asks the server for the choices of a question that come from a column. `ids`: only which of these rows are still there. */
export type LoadChoices = (fieldId: string, part: { q: string; offset: number; ids?: string[] }) => Promise<ButtonChoices>;
type Read = UseQueryResult<ButtonChoices>;

/** What the questions offer that take their choices from a column, by the id of the field. */
export function useChoices(fields: readonly FormField[], load: LoadChoices | undefined): ReadonlyMap<string, Read> {
  const form = useId();
  const asked = load ? fields.filter((f) => f.source) : [];
  const read = useQueries({
    queries: asked.map((f) => ({
      queryKey: ["button-choices", form, f.id],
      queryFn: () => load!(f.id, { q: "", offset: 0 }),
      // Asked for anew with every form that opens, and never under the hands of whoever fills it in.
      gcTime: 0,
      staleTime: Infinity,
      retry: false,
    })),
  });
  return new Map(asked.map((f, i) => [f.id, read[i]!]));
}

const typed = (field: FormField): ButtonChoice[] => (field.options ?? []).map((name) => ({ id: name, name }));
/** What a question with choices offers: undefined until the server has said so of those that come from a column. */
const offeredIn = (field: FormField, read: ButtonChoices | undefined): ButtonChoices | undefined => (field.source ? read : { kind: "options", choices: typed(field), more: false });
const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : value ? [String(value)] : []);

/** What a question starts with. All choices ticked only where one answer can hold them all. */
export function startsWith(field: FormField, read: ButtonChoices | undefined, today: string): unknown {
  if (field.default === "today") return today;
  if (field.default !== "all" || read?.kind === "rows") return undefined;
  const all = field.source ? (read?.choices ?? []) : typed(field);
  return all.length <= FORM_CHOICES_MAX ? all.map(({ id }) => id) : undefined;
}

/**
 * An answer without the options that the question doesn't offer any more, as its choices are read again after a refusal, or the whole
 * form is on a public link. Of rows only a part is offered at a time: see RowChoices.
 */
export function stillThere(field: FormField, value: unknown, read: ButtonChoices | undefined): unknown {
  const offered = field.type === "select" ? offeredIn(field, read) : undefined;
  if (offered?.kind !== "options") return value;
  const left = listOf(value).filter((id) => offered.choices.some((c) => c.id === id));
  return Array.isArray(value) ? left : left[0];
}

const nameOf = (choice: ButtonChoice) => choice.name || t("common.untitled");
const LIST = "max-h-56 overflow-y-auto rounded-md border border-neutral-300 p-1 dark:border-neutral-700";
const LINE = "flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm touch:min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-800";

/** A question with choices. `read`: what the server says of those that come from a column. */
export function ChoiceInput({
  field,
  label,
  value,
  onChange,
  read,
  load,
}: {
  field: FormField;
  label: ReactNode;
  value: unknown;
  onChange: (value: unknown) => void;
  read?: Read;
  load?: LoadChoices;
}) {
  const offered = offeredIn(field, read?.data);
  if (!offered)
    return (
      <div data-form-choices="none">
        {label}
        {read?.isError ? <ErrorText error={read.error} /> : <p className="text-sm text-neutral-500">{t("common.loading")}</p>}
      </div>
    );
  if (offered.kind === "rows") return <RowChoices field={field} label={label} chosen={listOf(value)} onChange={onChange} first={offered} readAt={read!.dataUpdatedAt} load={load!} />;
  if (field.multiple) {
    const chosen = listOf(value);
    return (
      <fieldset className="min-w-0" data-form-choices="several">
        <legend className="w-full">{label}</legend>
        <div className={LIST}>
          {offered.choices.map((c) => (
            <label key={c.id} className={LINE}>
              <input type="checkbox" className="h-4 w-4 shrink-0 accent-blue-600" checked={chosen.includes(c.id)} onChange={(e) => onChange(ticked(chosen, c.id, e.target.checked))} />
              <span className="min-w-0 break-words">{nameOf(c)}</span>
            </label>
          ))}
          {!offered.choices.length && <p className="px-2 py-1 text-sm text-neutral-500">—</p>}
        </div>
      </fieldset>
    );
  }
  return (
    <label className="block">
      {label}
      <Select className="w-full py-2" value={listOf(value)[0] ?? ""} required={field.required} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {offered.choices.map((c) => (
          <option key={c.id} value={c.id}>
            {nameOf(c)}
          </option>
        ))}
      </Select>
    </label>
  );
}

const ticked = (chosen: readonly string[], id: string, on: boolean) => (on ? [...chosen.filter((one) => one !== id), id] : chosen.filter((one) => one !== id));

/** How long the typing stops before the rows are looked for. */
const PAUSE = 250;

/**
 * The rows of a database to choose from: the first ones, those with the letters typed, and the next ones on request. `readAt`: when
 * the first ones were read. That is as the form opens, and again after a refusal.
 */
function RowChoices({
  field,
  label,
  chosen,
  onChange,
  first,
  readAt,
  load,
}: {
  field: FormField;
  label: ReactNode;
  chosen: string[];
  onChange: (value: unknown) => void;
  first: ButtonChoices;
  readAt: number;
  load: LoadChoices;
}) {
  const form = useId();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), PAUSE);
    return () => clearTimeout(timer);
  }, [text]);
  const found = useInfiniteQuery({
    // Read again, the list is made anew: rows may have come and gone.
    queryKey: ["button-choices", form, field.id, readAt, q],
    queryFn: ({ pageParam }) => load(field.id, { q, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.more ? all.reduce((sum, part) => sum + part.choices.length, 0) : undefined),
    // Those that are there already.
    ...(q ? {} : { initialData: { pages: [first], pageParams: [0] } }),
    placeholderData: keepPreviousData,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const rows = found.data?.pages.flatMap((part) => part.choices) ?? [];
  // What was chosen keeps its name while others are looked for.
  const seen = useRef(new Map<string, ButtonChoice>());
  for (const row of rows) seen.current.set(row.id, row);
  const pick = (id: string, on: boolean) => onChange(field.multiple ? ticked(chosen, id, on) : id);
  // The row that was refused may be one that is gone. The list shows only a part of all, so the server is asked for those chosen.
  const now = useRef({ chosen, onChange });
  now.current = { chosen, onChange };
  const openedAt = useRef(readAt);
  useEffect(() => {
    const asked = now.current.chosen;
    if (readAt === openedAt.current || !asked.length) return;
    let over = false;
    const leaveOut = ({ choices }: ButtonChoices) => {
      if (over) return;
      for (const row of choices) seen.current.set(row.id, row);
      const { chosen, onChange } = now.current;
      const left = chosen.filter((id) => !asked.includes(id) || choices.some((row) => row.id === id));
      // Also when none is gone: one may have another name.
      onChange(field.multiple ? left : left[0]);
    };
    // Without an answer they stay: the next refusal asks again.
    load(field.id, { q: "", offset: 0, ids: asked }).then(leaveOut, () => {});
    return () => void (over = true);
    // Only when they were read again; `load` is another one each time the button is drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readAt]);
  return (
    <fieldset className="min-w-0" data-form-choices="rows">
      <legend className="w-full">{label}</legend>
      {chosen.length > 0 && (
        <ul className="mb-1 flex flex-wrap gap-1" data-form-chosen>
          {chosen.map((id) => {
            const name = nameOf(seen.current.get(id) ?? { id, name: "" });
            return (
              <li key={id} className="flex max-w-full items-center gap-1 rounded bg-neutral-100 py-0.5 pe-1 ps-2 text-sm dark:bg-neutral-800">
                <span dir={dirFor(name)} className="truncate">{name}</span>
                <button
                  type="button"
                  title={t("common.remove")}
                  aria-label={`${t("common.remove")}: ${name}`}
                  onClick={() => onChange(field.multiple ? ticked(chosen, id, false) : undefined)}
                  className="rounded p-0.5 text-neutral-500 touch:min-h-9 touch:min-w-9 hover:bg-neutral-200 dark:hover:bg-neutral-700"
                >
                  <X size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <input
        type="search"
        value={text}
        placeholder={t("widget.metricSearchRow")}
        aria-label={t("widget.metricSearchRow")}
        onChange={(e) => setText(e.target.value)}
        // It looks for rows, and doesn't send the form.
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        className="mb-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900"
      />
      <div className={LIST}>
        {rows.map((row) => (
          <label key={row.id} className={LINE}>
            <input
              type={field.multiple ? "checkbox" : "radio"}
              name={form}
              className="h-4 w-4 shrink-0 accent-blue-600"
              checked={chosen.includes(row.id)}
              onChange={(e) => pick(row.id, e.target.checked)}
            />
            {row.icon && <span aria-hidden>{pageIcon(row.icon)}</span>}
            <span className="min-w-0 break-words">{nameOf(row)}</span>
          </label>
        ))}
        {!rows.length && !found.isFetching && !found.isError && <p className="px-2 py-1 text-sm text-neutral-500">{t("cell.noRows")}</p>}
        {found.hasNextPage && (
          <button
            type="button"
            disabled={found.isFetchingNextPage}
            onClick={() => void found.fetchNextPage()}
            className="w-full rounded px-2 py-1 text-start text-sm text-neutral-500 touch:min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            data-form-more
          >
            {t("routine.list.showMore")}
          </button>
        )}
      </div>
      {found.isError && <ErrorText error={found.error} />}
    </fieldset>
  );
}
