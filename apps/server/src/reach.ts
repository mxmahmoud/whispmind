import { eq, sql } from "drizzle-orm";
import { DEFAULT_LOCALE, filterGroupLeaves, formulaReferences, isFilterGroup, isLocale, parseFormula, PEOPLE_TYPES, t, tIn, type DatabaseProperty } from "@whispmind/shared";
import { canReadAs, listProperties, type CanRead } from "./databases.js";
import type { Db } from "./db/index.js";
import { pages } from "./db/schema.js";
import { HttpError, notFound } from "./http.js";
import { getPageMeta } from "./pages.js";
import { readersOf, type PageReaders } from "./permissions.js";
import { relatedReferences } from "./property-guard.js";
import { badCalculation } from "./query-rows.js";
import type { UserRow } from "./users.js";

/**
 * How far a value reaches that is worked out from the columns of a database: a relation, a rollup or a formula takes from
 * another one, which not everybody who reads the result may open. It is told by how the columns are set up, never by what
 * their cells hold, since that must not be hinted at.
 *
 * An AI step leaves such values out of what it reads (columnsOutside). A step of a button or an automation that names one
 * fails (reachOf): an empty cell or a 0 in its place would be wrong, and nobody would know.
 */

// --- What a column is worked out from -----------------------------------------------------------------------------------------

/** Whether the rows of a database may be read by a relation. `from`: the database that the relation is a column of. */
type MayFollow = (databaseId: string, from: string) => boolean;

interface Column {
  p: DatabaseProperty;
  /** The database it is a column of. */
  home: string;
  /** Of a relation that may not be followed: the database it leads to. */
  beyond: string | null;
}

/**
 * The columns of a database, and of those that its relations lead to as far as they may be followed. A column that a formula
 * reads of a related row is known by its name only, and so is looked for in all of them.
 */
function columnsFrom(propertiesOf: (databaseId: string) => DatabaseProperty[], databaseId: string, may: MayFollow) {
  const columns = new Map<string, Column>();
  const reached = new Set([databaseId]);
  // Goes on with the databases added on the way.
  for (const home of reached) {
    for (const p of propertiesOf(home)) {
      const target = (p.type === "relation" && p.config.databaseId) || null;
      const follows = target !== null && may(target, home);
      if (follows) reached.add(target);
      columns.set(p.id, { p, home, beyond: follows ? null : target });
    }
  }

  const named = (names: string[], home?: string) => [...columns.values()].filter((c) => names.includes(c.p.name) && (!home || c.home === home)).map((c) => c.p.id);
  /** The columns that a formula names, on a row of `home`. */
  const inFormula = (expression: string | undefined, home: string): string[] => {
    if (!expression?.trim()) return [];
    try {
      const formula = parseFormula(expression);
      return [...named(formulaReferences(formula), home), ...named(relatedReferences(formula))];
    } catch {
      // One that can't be read has no value for anybody.
      return [];
    }
  };
  const from = remember((id: string): string[] => {
    const column = columns.get(id);
    if (!column) return [];
    const { p, home } = column;
    const { relationPropertyId, targetPropertyId, rollupDateProperty, rollupFilter, expression } = p.config;
    if (p.type === "formula") return inFormula(expression, home);
    if (p.type !== "rollup") return [];
    const conditions = rollupFilter ? filterGroupLeaves(isFilterGroup(rollupFilter) ? rollupFilter : { mode: "and", children: [rollupFilter] }) : [];
    return [relationPropertyId, targetPropertyId, rollupDateProperty, ...conditions.map((f) => f.propertyId)].filter((one) => !!one) as string[];
  });
  /** These columns, and all that they are worked out from. */
  const behind = (ids: Iterable<string>): Column[] => {
    const seen = new Set(ids);
    for (const id of seen) from(id).forEach((one) => seen.add(one));
    return [...seen].flatMap((id) => columns.get(id) ?? []);
  };
  return { columns, inFormula, behind };
}

type Columns = ReturnType<typeof columnsFrom>;

/** `make`, asked once for each id. */
export function remember<T>(make: (id: string) => T): (id: string) => T {
  const known = new Map<string, T>();
  return (id) => {
    if (!known.has(id)) known.set(id, make(id));
    return known.get(id)!;
  };
}

/**
 * The columns that take something, by themselves or by way of others, from a database that somebody can read (`readable`) but
 * that has no part in what is read now (`within`): those of the database, and of the ones it leads to.
 */
export function columnsOutside(db: Db, databaseId: string, within: CanRead, readable: CanRead): ReadonlySet<string> {
  const { columns, behind } = columnsFrom((id) => listProperties(db, id), databaseId, (id) => within(id));
  const leading = new Set([...columns].filter(([, { beyond }]) => beyond !== null && readable(beyond)).map(([id]) => id));
  if (!leading.size) return leading;
  return new Set([...columns.keys()].filter((id) => behind([id]).some(({ p }) => leading.has(p.id))));
}

/**
 * The databases that values are read from over relations, straight or by way of others: those of formulas on a row of a
 * database, and of columns of it. Told by how the columns are set up now. `may`: whether a relation is followed into a
 * database. One that is not is still named where the values lead to it, but nothing of its own columns is looked at.
 * `propertiesOf`: the columns of a database, where one isn't stored yet.
 */
export function databasesBehind(
  db: Db,
  databaseId: string,
  { formulas = [], ids = [] }: { formulas?: readonly string[]; ids?: readonly string[] },
  may: (databaseId: string) => boolean,
  propertiesOf: (databaseId: string) => DatabaseProperty[] = remember((id: string) => listProperties(db, id)),
): ReadonlySet<string> {
  const behind = (follows: MayFollow) => {
    const columns = columnsFrom(propertiesOf, databaseId, follows);
    return columns.behind([...ids, ...formulas.flatMap((expression) => columns.inFormula(expression, databaseId))]);
  };
  // Most values come from the row's own cells: then no other database's columns are read.
  if (behind(() => false).every(({ beyond }) => !beyond)) return new Set();
  return new Set(behind(remember(may)).flatMap(({ p }) => (p.type === "relation" && p.config.databaseId) || []));
}

/** The rows and the people that computed cells of a row show something of. */
export interface CellsBehind {
  rows: Set<string>;
  people: Set<string>;
}

/**
 * What cells of a row and formulas on it are worked out from beside the row itself: the rows that its relations, rollups and formulas lead to,
 * straight or by way of others, and the people named in the columns read on the way. `may`: whether a database can be read. It counts what
 * the columns lead to, not what the result says of it: rather a row too many.
 */
export function cellsBehind(
  db: Db,
  row: { databaseId: string; values: Record<string, unknown> },
  { formulas = [], ids = [] }: { formulas?: readonly string[]; ids?: readonly string[] },
  may: (databaseId: string) => boolean,
): CellsBehind {
  const found: CellsBehind = { rows: new Set(), people: new Set() };
  const columns = columnsFrom(remember((id: string) => listProperties(db, id)), row.databaseId, remember(may));
  const read = new Map<string, DatabaseProperty[]>();
  for (const { p, home, beyond } of columns.behind([...ids, ...formulas.flatMap((expression) => columns.inFormula(expression, row.databaseId))])) {
    if (!beyond && (p.type === "relation" || PEOPLE_TYPES.includes(p.type))) read.set(home, [...(read.get(home) ?? []), p]);
  }
  let reached = [{ home: row.databaseId, values: row.values }];
  while (reached.length) {
    const next: string[] = [];
    for (const { home, values } of reached) {
      for (const p of read.get(home) ?? []) {
        const cell = values[p.id];
        for (const id of Array.isArray(cell) ? cell.filter((one) => typeof one === "string") : []) {
          if (p.type !== "relation") found.people.add(id);
          else if (!found.rows.has(id)) {
            found.rows.add(id);
            if (read.has(p.config.databaseId!)) next.push(id);
          }
        }
      }
    }
    reached = next.length
      ? db
          .select({ home: pages.parentId, props: pages.props, createdBy: pages.createdBy, updatedBy: pages.updatedBy })
          .from(pages)
          .where(sql`${pages.id} IN (SELECT value FROM json_each(${JSON.stringify(next)}))`)
          .all()
          .flatMap(({ home, props, createdBy, updatedBy }) => {
            if (!home) return [];
            const by = (type: string, id: string | null) => (read.get(home) ?? []).filter((p) => p.type === type).map((p) => [p.id, [id]] as const);
            return [{ home, values: { ...props, ...Object.fromEntries([...by("created_by", createdBy), ...by("last_edited_by", updatedBy ?? createdBy)]) } }];
          })
      : [];
  }
  return found;
}

/**
 * The columns that a formula on a row of a database is worked out from, its own and those of related databases, each with its
 * database. A relation gives the titles of the rows it leads to, so their column is one of them.
 */
export function columnsOfFormula(db: Db, databaseId: string, expression: string): { id: string; databaseId: string }[] {
  const propertiesOf = remember((id: string) => listProperties(db, id));
  const columns = columnsFrom(propertiesOf, databaseId, () => true);
  return columns.behind(columns.inFormula(expression, databaseId)).flatMap(({ p, home }) => {
    const target = p.type === "relation" ? p.config.databaseId : null;
    const title = target ? propertiesOf(target).find((one) => one.type === "title") : undefined;
    return [{ id: p.id, databaseId: home }, ...(target && title ? [{ id: title.id, databaseId: target }] : [])];
  });
}

// --- What the steps of a button or an automation may take from ------------------------------------------------------------------

/** The error of a step that needs a value from where not everyone may read who can read what it writes. */
export const BEYOND_READERS = "beyond_readers";

/** `also`: the pages besides the place that the value is written to or shown on, whose readers count like the place's. */
export interface Reach {
  /** The rights to work out a formula with, on a row of this database; throws when it needs more than it may take. */
  ofFormula(databaseId: string, expression: string, also?: readonly string[]): CanRead;
  /**
   * The same for a calculation over the rows of a database that the runner can open. `ids`: the columns it goes by, its own
   * and those of the conditions. `columns`: all of the database that have to be worked out for it. These rights throw where
   * others say no, which would leave a cell empty.
   */
  ofCalculation(databaseId: string, ids: readonly string[], also?: readonly string[]): { canRead: CanRead; columns: ReadonlySet<string> };
}

/**
 * What the computed values of steps may take from when others than the `runner` learn of them. They are worked out with the
 * runner's rights, and whoever may edit a column or a view that they name decides what they read. So a database is taken from
 * only when the runner can read it, and everyone who can open the database it is reached from can open it too: link by link,
 * from the `place` the steps belong to on. Everyone who can open a page that the value is written to (`also`) must be able to
 * open each of these databases too. The place's own cells are its steps' to give, wherever they write.
 *
 * `page`: where the runner is, which they can open; a place they can't open isn't named to them. `mayTell`: whether steps that
 * only tell the runner are a way out.
 */
export function reachOf(db: Db, runner: UserRow, { place, page, mayTell }: { place: string; page: string; mayTell: boolean }): Reach {
  const readable = canReadAs(db, runner.id);
  // Read once for all the steps.
  const readers = remember<PageReaders>((id) => readersOf(db, id));

  /**
   * Whether everyone who can open a page can open this database, by a role on it: whom a link shows the page has none, and a
   * link to the database isn't known to all.
   */
  const everyone = remember((from) => remember((to) => !readers(from).link && [...readers(from).accounts].every((id) => readers(to).accounts.has(id))));
  /** The first of these pages that keeps a database out, as not everyone who can open the page can open it. */
  const keptOutBy = (from: readonly string[], to: string): string | undefined =>
    to === place ? undefined : from.find((page) => page !== to && !everyone(page)(to));

  const refusal = (from: string, to: string, also: readonly string[]) => {
    // Where the step can't write anyway, for the runner who can't open it: said as the writing itself would.
    if (from !== place && also.includes(from) && !readable(from)) return notFound();
    const locale = isLocale(runner.locale) ? runner.locale : DEFAULT_LOCALE;
    // Short enough for the notice that says why a routine failed.
    const titleOf = (id: string) => (getPageMeta(db, id)?.title || tIn(locale, "common.untitled")).replace(/^(.{79}).{2,}$/su, "$1…");
    const names = { place: titleOf(readable(from) ? from : page), database: titleOf(to) };
    const why = tIn(locale, readers(from).link ? "button.valuesPublic" : "button.valuesNotShared", names);
    return new HttpError(403, BEYOND_READERS, mayTell ? `${why} ${tIn(locale, "button.valuesOnlyYou")}` : why);
  };

  /**
   * What a value is worked out from that starts at the columns `start` gives of `home`; throws when it needs a database that the
   * runner can read and the rule keeps out. `source`: the pages whose readers count for what a database leads to.
   */
  const take = (home: string, source: (id: string) => string[], also: readonly string[], start: (columns: Columns) => string[]) => {
    const propertiesOf = remember((id: string) => listProperties(db, id));
    // Most values come from the row's own cells: then nobody's rights have to be looked up.
    const own = columnsFrom(propertiesOf, home, () => false);
    const plain = own.behind(start(own));
    if (plain.every(({ beyond }) => !beyond)) return { behind: plain, taken: () => false };

    const keeps = (from: string, to: string) => keptOutBy(source(from), to);
    const leads = remember((id: string) =>
      [...new Set(propertiesOf(id).flatMap((p) => (p.type === "relation" && p.config.databaseId) || []))].filter((target) => readable(target)),
    );
    // The databases left out though one relation may be followed into them, each with the page that keeps it out.
    const dropped = new Map<string, string>();
    const reachedNow = (without?: string) => {
      const reached = new Set([home]);
      for (const from of reached) for (const to of leads(from)) if (to !== without && !dropped.has(to) && !keeps(from, to)) reached.add(to);
      return reached;
    };
    let reached = reachedNow();
    /**
     * A database with two ways into it, one of which not everybody can go. A way back from what is only reached through it
     * doesn't count: whoever reads there doesn't have to read here, and a value that goes that way is refused by itself.
     */
    const doubtful = () => {
      for (const from of reached)
        for (const to of leads(from)) {
          const by = reached.has(to) && !dropped.has(to) ? keeps(from, to) : undefined;
          if (by && (to === home ? from === home : reachedNow(to).has(from))) return { by, to };
        }
      return null;
    };
    for (let found = doubtful(); found; found = doubtful()) {
      dropped.set(found.to, found.by);
      reached = reachedNow();
    }

    const taken = (id: string) => reached.has(id) && !dropped.has(id);
    const columns = columnsFrom(propertiesOf, home, (to, from) => taken(to) && !keeps(from, to));
    const behind = columns.behind(start(columns));
    for (const { beyond, home: from } of behind) {
      if (beyond && readable(beyond)) throw refusal(keeps(from, beyond) ?? dropped.get(beyond)!, beyond, also);
    }
    return { behind, taken };
  };

  return {
    ofFormula(databaseId, expression, also = []) {
      const source = (id: string) => (id === databaseId ? [place, ...also] : [id, place, ...also]);
      const { taken } = take(databaseId, source, also, (columns) => columns.inFormula(expression, databaseId));
      // What the runner can't read themselves fails as it is worked out, like the same formula in a column.
      return (id) => taken(id) && readable(id);
    },
    ofCalculation(databaseId, ids, also = []) {
      const by = keptOutBy([place, ...also], databaseId);
      if (by) throw refusal(by, databaseId, also);
      const { behind, taken } = take(databaseId, (id) => [id, place, ...also], also, () => [...ids]);
      // The runner can't read it: they aren't told what it is.
      const lost = behind.find(({ beyond }) => beyond);
      if (lost) throw new HttpError(400, "bad_calculation", t("formula.error.columnInError", { name: lost.p.name }));
      const canRead: CanRead = Object.assign(
        (id: string) => {
          if (taken(id)) return true;
          // Asked of a row too, when a condition names one.
          const found = db.select({ kind: pages.kind, parentId: pages.parentId }).from(pages).where(eq(pages.id, id)).get();
          if (found?.kind === "database") throw badCalculation();
          return !!found?.parentId && taken(found.parentId) && readable(id);
        },
        { children: (parentId: string, rows: readonly string[]) => (taken(parentId) ? readable.children!(parentId, rows) : new Set<string>()) },
      );
      return { canRead, columns: new Set(behind.flatMap(({ p, home }) => (home === databaseId ? [p.id] : []))) };
    },
  };
}
