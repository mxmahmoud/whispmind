import { and, eq, inArray, sql } from "drizzle-orm";
import { t, type AiSpaceTrust, type AiTrustSpace } from "@whispmind/shared";
import type { ProseMirrorNode } from "./collab.js";
import type { Db } from "./db/index.js";
import { aiTrustedSpaces, syncLinks, workspaces } from "./db/schema.js";
import { notFound } from "./http.js";
import { outsideFacts } from "./ai-outside.js";
import { memberWorkspaceIds, pageReader, type PageReader } from "./permissions.js";

/**
 * Whose words a text is that an answer was given to read: it decides whether a change of that answer may be made without a look
 * (ai-waits.ts), as whoever wrote a text may have written it to have an assistant do something.
 *
 * It goes by the place the text stands in, and by who may write there now, never by guessing at authors:
 * - the person's own words: where nobody else may write;
 * - those of others: in a space, or below a page, where somebody else may write as a member. The person may trust a space: everything
 *   that stands in it then counts as their own;
 * - from outside, whatever is trusted: where a guest or a public form may write, and what is noted as having come from outside
 *   (ai-outside.ts).
 * The title of a page, the path to it, the names of a database, its columns and options are texts of that place; the name of a
 * space is one of that space; the name of a person is their own text. Only the names of a database that a calendar or a public form writes
 * rows into aren't theirs: neither can write any.
 *
 * A space that the desktop app keeps in step with a server counts as one that others write in: who does isn't known on this side, nor
 * whether a guest is among them, nor what came from outside.
 */
export interface Words {
  /** From outside. */
  outside: boolean;
  /** From outside, by way of a calendar or a public form: strangers write there all the time. */
  strangers: boolean;
  /** The space others may write in, or NO_SPACE when it is none this person could trust; null for the person's own words. */
  others: string | null;
}

/** Stands for a space nobody could trust: of the name of somebody the person shares no space with. */
export const NO_SPACE = "-";

const MINE: Words = { outside: false, strangers: false, others: null };
const FROM_OUTSIDE: Words = { outside: true, strangers: false, others: null };

/** Whose words stand where, for one person and the length of one answer: what is asked about is looked up once. */
export interface Places {
  /** Of a page, row or database: its text and its names. Of one that is gone, nothing is known: from outside. */
  page(id: string): Words;
  /** Of the names of a database alone: its title, columns, options and views. */
  names(databaseId: string): Words;
  /** Of a space: its name. */
  space(id: string): Words;
  /** Of an account: its name. */
  person(id: string): Words;
}

export function placesOf(db: Db, userId: string, reader: PageReader = pageReader(db, userId)): Places {
  const facts = outsideFacts(db);
  const lookUp = <T>(find: (id: string) => T) => {
    const known = new Map<string, T>();
    return (id: string): T => {
      if (!known.has(id)) known.set(id, find(id));
      return known.get(id)!;
    };
  };
  const members = db.$client.prepare(
    `SELECT max(u.role = 'guest') AS guest, max(u.role <> 'guest') AS other
       FROM effective_workspace_members m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ? AND m.role IN ('owner', 'editor') AND m.user_id <> ?`,
  );
  const shares = db.$client
    .prepare(
      `SELECT 1 FROM effective_page_permissions p JOIN users u ON u.id = p.user_id
        WHERE p.page_id = ? AND p.role IN ('full', 'editor') AND p.user_id <> ? AND u.role <> 'guest' LIMIT 1`,
    )
    .pluck();
  const roles = db.$client.prepare("SELECT role FROM users WHERE id = ?").pluck();
  const writesIn = db.$client.prepare("SELECT DISTINCT workspace_id FROM effective_workspace_members WHERE user_id = ? AND role IN ('owner', 'editor')").pluck();
  const mine = new Set(memberWorkspaceIds(db, userId));
  const trusted = trustedSpaces(db, userId);
  const synced = new Set(syncedSpaces(db));

  const space = lookUp((id): Words => {
    const { guest, other } = members.get(id, userId) as { guest: number | null; other: number | null };
    return { outside: !!guest, strangers: false, others: other || synced.has(id) ? id : null };
  });
  /** What a page adds to what is above it. */
  const own = lookUp((id): { outside: boolean; shared: boolean } => ({ outside: facts.noted(id) || facts.guest(id), shared: !!shares.get(id, userId) }));
  const wordsOf = (id: string, rows: boolean): Words => {
    const chain = reader.chain(id);
    const [first] = chain;
    // Gone, or with more above it than is looked at: nothing is known, so the worst is assumed.
    if (!first || chain.some((one) => one.cut)) return FROM_OUTSIDE;
    const above = space(first.workspaceId);
    const strangers = chain.some((one) => (rows || one !== first) && facts.strangers(one));
    return {
      outside: above.outside || strangers || chain.some((one) => own(one.id).outside),
      strangers,
      others: above.others ?? (chain.some((one) => own(one.id).shared) ? first.workspaceId : null),
    };
  };
  const page = lookUp((id) => wordsOf(id, true));
  const names = lookUp((id) => wordsOf(id, false));
  const person = lookUp((id): Words => {
    if (id === userId) return MINE;
    const role = roles.get(id) as string | undefined;
    if (!role) return MINE;
    if (role === "guest") return FROM_OUTSIDE;
    // Trusting a space is trusting who writes there.
    const common = (writesIn.all(id) as string[]).filter((one) => mine.has(one));
    // The people of a server are in no space here: only the sync brings their names.
    if (!common.length) common.push(...[...synced].filter((one) => mine.has(one)));
    return { ...MINE, others: common.find((one) => trusted.has(one)) ?? common[0] ?? NO_SPACE };
  });
  return { page, names, space, person };
}

/** The spaces that the desktop app keeps in step with a server. */
const syncedSpaces = (db: Db): string[] => db.select({ id: syncLinks.workspaceId }).from(syncLinks).all().map(({ id }) => id);

/** What an answer was given to read, as far as it isn't the person's own words. */
export interface GivenWords {
  outside: boolean;
  /** The spaces whose others may have written some of it, trusted or not: what is trusted is asked again before a change is made. */
  others: Set<string>;
}

export const nothingGiven = (): GivenWords => ({ outside: false, others: new Set() });

export function giveWords(given: GivenWords, words: Pick<Words, "outside" | "others">) {
  if (words.outside) given.outside = true;
  if (words.others) given.others.add(words.others);
}

/** Adds what one answer was given to what another was. */
export function giveAll(given: GivenWords, more: { outside?: boolean; others?: Iterable<string> }) {
  given.outside ||= !!more.outside;
  for (const id of more.others ?? []) given.others.add(id);
}

/** Asks of each page, row and account that a text would show whether it may be given, by `give`, which gets whose words it is. */
export const askingWords = (places: Places, give: (words: Words) => boolean) =>
  Object.assign((id: string) => give(places.page(id)), {
    among: (_databaseId: string, rowIds: readonly string[]) => rowIds.filter((id) => give(places.page(id))),
    person: (id: string) => give(places.person(id)),
  });

/** Those of these spaces that aren't trusted. */
export const untrusted = (others: Iterable<string>, trusted: ReadonlySet<string>): string[] => [...others].filter((id) => !trusted.has(id));

/** The pages and people whose names a page's own text holds: a link and a mention show the title or the name of what they lead to. */
export function namedIn(content: ProseMirrorNode): { pages: Map<string, string>; people: Map<string, string> } {
  const named = { pages: new Map<string, string>(), people: new Map<string, string>() };
  const walk = ({ type, attrs, content: children }: ProseMirrorNode) => {
    if ((type === "pageLink" || type === "pageMention") && typeof attrs?.pageId === "string") named.pages.set(attrs.pageId, String(attrs.title ?? ""));
    if (type === "userMention" && typeof attrs?.userId === "string") named.people.set(attrs.userId, String(attrs.name ?? ""));
    children?.forEach(walk);
  };
  walk(content);
  return named;
}

// --- The spaces a person trusts -----------------------------------------------------------------------------------------------------

/** The spaces this person trusts. Only those they are in: leaving one drops it (triggers of migration 0083). */
export const trustedSpaces = (db: Db, userId: string): ReadonlySet<string> =>
  new Set(
    db
      .select({ id: aiTrustedSpaces.workspaceId })
      .from(aiTrustedSpaces)
      .where(eq(aiTrustedSpaces.userId, userId))
      .all()
      .map(({ id }) => id),
  );

/** Trusts a space, or no longer does. Only one the person is in. */
export function trustSpace(db: Db, userId: string, workspaceId: string, trusted: boolean) {
  if (!memberWorkspaceIds(db, userId).includes(workspaceId)) throw notFound();
  if (trusted) db.insert(aiTrustedSpaces).values({ userId, workspaceId }).onConflictDoNothing().run();
  else db.delete(aiTrustedSpaces).where(and(eq(aiTrustedSpaces.userId, userId), eq(aiTrustedSpaces.workspaceId, workspaceId))).run();
}

/** These spaces by name, as far as the person is in them: those they could trust. */
export function spacesNamed(db: Db, userId: string, ids: readonly string[]): AiTrustSpace[] {
  const mine = new Set(memberWorkspaceIds(db, userId));
  const asked = [...new Set(ids)].filter((id) => mine.has(id));
  if (!asked.length) return [];
  return db
    .select({ id: workspaces.id, name: workspaces.name, kind: workspaces.kind })
    .from(workspaces)
    .where(inArray(workspaces.id, asked))
    .all()
    .map((space) => ({ id: space.id, name: space.kind === "personal" ? t("workspace.personal") : space.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The person's spaces in which others may write, in the whole space or in a page of it, with whether they are trusted. Of one kept in
 * step with a server, nobody is known here: `people` is 0.
 */
export function spacesOfOthers(db: Db, userId: string): AiSpaceTrust[] {
  const writers = db.all<{ space: string; people: number; guests: number }>(sql`
    SELECT w.space, count(DISTINCT CASE WHEN u.role <> 'guest' THEN u.id END) AS people, count(DISTINCT CASE WHEN u.role = 'guest' THEN u.id END) AS guests
      FROM (
        SELECT workspace_id AS space, user_id FROM effective_workspace_members WHERE role IN ('owner', 'editor')
        UNION
        SELECT p.workspace_id, s.user_id FROM effective_page_permissions s JOIN pages p ON p.id = s.page_id WHERE s.role IN ('full', 'editor') AND p.deleted_at IS NULL
      ) w JOIN users u ON u.id = w.user_id
     WHERE u.id <> ${userId} AND w.space IN (SELECT workspace_id FROM effective_workspace_members WHERE user_id = ${userId})
     GROUP BY w.space`);
  const known = new Map(writers.map((w) => [w.space, w]));
  const trusted = trustedSpaces(db, userId);
  return spacesNamed(db, userId, [...writers.filter((w) => w.people > 0).map((w) => w.space), ...syncedSpaces(db)]).map((space) => ({
    ...space,
    people: known.get(space.id)?.people ?? 0,
    guests: (known.get(space.id)?.guests ?? 0) > 0,
    trusted: trusted.has(space.id),
  }));
}
