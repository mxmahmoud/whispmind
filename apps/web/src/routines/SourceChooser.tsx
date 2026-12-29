import { createContext, useContext, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { t, type PageSummary, type SearchResult } from "@whispmind/shared";
import { api } from "../lib/api";
import { forInputMethod } from "../lib/focus";
import { PageGlyph } from "../lib/icons";
import { ErrorText } from "../components/ui";
import { dirFor } from "../lib/direction";

/** A page or database picked by someone who can read it. */
export interface ChosenPlace {
  id: string;
  title: string;
  icon: string | null;
  kind: "page" | "database";
}

/** Told of every page and database picked, so that the routine's overlay can name it before the server has. */
export const PickedPlaceContext = createContext<((place: ChosenPlace) => void) | null>(null);

/** At most this many are listed: the list stands inside an open row. */
const SHOWN = 10;

/** One kind of place from the app's search. */
const searchFor = async (q: string, kind: ChosenPlace["kind"]) =>
  (await api<{ results: SearchResult[] }>(`/search?${new URLSearchParams({ q, kind, limit: "30" })}`)).results;

/**
 * Each kind is asked for by itself: the server stops at its limit, and the many rows with the same words must not use it
 * up. The two lists are merged by turns, so that the best of each is near the top. Without words the server gives what
 * changed last, and the two are one list by that.
 */
async function searchPlaces(q: string, only?: ChosenPlace["kind"]): Promise<SearchResult[]> {
  if (only) return searchFor(q, only);
  const [databases, pages] = await Promise.all([searchFor(q, "database"), searchFor(q, "page")]);
  if (!q) return [...databases, ...pages].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  return Array.from({ length: Math.max(databases.length, pages.length) }, (_, i) => [databases[i], pages[i]])
    .flat()
    .filter((r) => r !== undefined);
}

const isPlace = (r: SearchResult): r is SearchResult & ChosenPlace => r.kind === "page" || r.kind === "database";

/**
 * Finds a page or a database by searching for it, drawn where it is used (an open row), never as a dialog of its own.
 * Before anything is typed it lists what changed last. Templates are left out (pages in the trash are not found at all);
 * the server checks the choice again when it is saved.
 */
export function SourceChooser({
  only,
  exclude = [],
  onPick,
  onCancel,
}: {
  only?: "page" | "database";
  /** Ids not to offer: what is chosen already. */
  exclude?: readonly string[];
  onPick: (place: ChosenPlace) => void;
  /** Escape closes the chooser with this, and not the dialog around it. */
  onCancel?: () => void;
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 150);
    return () => clearTimeout(timer);
  }, [input]);
  const templates = useQuery({ queryKey: ["page-templates"], queryFn: async () => (await api<{ pages: PageSummary[] }>("/pages/templates")).pages });
  const search = useQuery({
    queryKey: ["source-chooser", query, only ?? null],
    queryFn: () => searchPlaces(query, only),
    placeholderData: keepPreviousData,
  });

  // Without the list of templates one could be offered: nothing is listed until it has answered.
  const ready = templates.isSuccess || templates.isError;
  const hidden = new Set([...exclude, ...(templates.data ?? []).map((p) => p.id)]);
  const results = (ready ? (search.data ?? []) : [])
    .filter(isPlace)
    .filter((r) => !hidden.has(r.id))
    .slice(0, SHOWN);
  // Whether the list answers what is in the field now, and not what stood there a moment ago.
  const current = query === input.trim() && !search.isPlaceholderData;

  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    setActive(0);
    if (list.current) list.current.scrollTop = 0;
  }, [query]);
  const listId = useId();
  const field = useRef<HTMLInputElement>(null);
  // Ready to type, except where that would bring up a keyboard over the list.
  useEffect(() => {
    if (window.matchMedia?.("(hover: hover)").matches) field.current?.focus();
  }, []);

  const remember = useContext(PickedPlaceContext);
  const pick = (r: ChosenPlace) => {
    const place: ChosenPlace = { id: r.id, title: r.title, icon: r.icon, kind: r.kind };
    remember?.(place);
    onPick(place);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (forInputMethod(e.nativeEvent)) return;
    if (e.key === "Escape") {
      // With nothing to close and nothing typed, the key is the dialog's.
      if (!onCancel && !input) return;
      e.preventDefault();
      e.stopPropagation();
      if (onCancel) onCancel();
      else setInput("");
      return;
    }
    // Arrows and Enter are the search field's; on a result the keys do what a button's keys do.
    if (e.target !== field.current) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(results.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      // The list scrolls by itself: the highlight must not leave what can be seen.
      list.current?.children[next]?.scrollIntoView?.({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      // An Enter faster than the search is dropped: it would take something nobody has seen as the answer.
      const chosen = current ? results[active] : undefined;
      if (chosen) pick(chosen);
    }
  };
  const label = t(only === "page" ? "routine.place.searchPages" : only === "database" ? "routine.place.searchDatabases" : "routine.place.search");

  return (
    <div className="mt-2 space-y-1" onKeyDown={onKeyDown} data-source-chooser>
      <label className="flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-2 focus-within:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900">
        <Search size={14} className="shrink-0 text-neutral-400" aria-hidden />
        <input
          ref={field}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none md:min-h-9"
          value={input}
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results.length ? `${listId}-${active}` : undefined}
          aria-label={label}
          placeholder={label}
          onChange={(e) => setInput(e.target.value)}
        />
      </label>
      {!query && results.length > 0 && (
        <p className="px-2 pt-1 text-xs text-neutral-500 dark:text-neutral-400" data-source-recent>
          {t("routine.place.recent")}
        </p>
      )}
      <ul ref={list} id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto empty:hidden">
        {results.map((r, i) => (
          <li key={r.id} role="presentation">
            <button
              type="button"
              role="option"
              id={`${listId}-${i}`}
              aria-selected={i === active}
              className={`flex min-h-11 w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 focus-visible:ring-inset md:min-h-9 ${
                i === active ? "bg-neutral-100 dark:bg-neutral-800" : ""
              }`}
              onMouseMove={() => setActive(i)}
              onClick={() => pick(r)}
              data-source-result={r.id}
            >
              <span className="flex w-5 shrink-0 justify-center">
                <PageGlyph icon={r.icon} kind={r.kind} size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span dir={dirFor(r.title)} className="block truncate">{r.title || t("common.untitled")}</span>
                {r.path.length > 0 && <span className="block truncate text-xs text-neutral-500 dark:text-neutral-400">{r.path.join(" / ")}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {ready && search.isSuccess && !search.isFetching && current && results.length === 0 && (
        <p className="px-2 py-1 text-sm text-neutral-500 dark:text-neutral-400">{t("routine.place.none")}</p>
      )}
      <ErrorText error={search.error} />
    </div>
  );
}
