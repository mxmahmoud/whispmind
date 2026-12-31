import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { PEOPLE_TYPES, t, type AiSpaceTrust, type AiTrustSpace } from "@whispmind/shared";
import type { ProseMirrorNode } from "./collab.js";
import type { Db } from "./db/index.js";
import { aiTrustedSpaces, carriedWords, databaseProperties, syncLinks, workspaces } from "./db/schema.js";
import { notFound } from "./http.js";
import { noteOutside, outsideFacts } from "./ai-outside.js";
import { isTrashed, memberWorkspaceIds, pageReader, type PageReader } from "./permissions.js";

/**
 * Whose words a text is that an answer was given to read: it decides whether a change of that answer may be made without a look
 * (ai-waits.ts), as whoever wrote a text may have written it to have an assistant do something.
 *
 * It goes by the place the text stands in, and by who may write there or once could, never by guessing at authors:
 * - the person's own words: where nobody else may write, nor ever could;
 * - those of others: in a space, or below a page, where somebody else may write as a member. The person may trust a space: everything
 *   that stands in it then counts as their own;
 * - from outside, whatever is trusted: where a guest or a public form may write, and what is noted as having come from outside
 *   (ai-outside.ts).
 * Who leaves, or gives up the right to write, leaves behind what they wrote, and may do so on purpose: they go on counting. So do those who
 * could write in a page through what stood above it, once it has another place (triggers of migration 0083). What a routine or a copy
 * brings elsewhere stays the words of those it came from (noteWords, carryWords).
 * The title of a page, the path to it, the names of a database, its columns and options, and what a column is for are texts of that place;
 * the name of a space is one of that space; the name of a person is their own text. Only the names of a database that a calendar or a public
 * form writes rows into aren't theirs: neither can write any. A link keeps the title of a page that was deleted for good, and a mention the name of an
 * account that was: whose words they are can't be told any more, so they count as a stranger's. The title of a page that is gone, or in the trash,
 * isn't given to an answer at all (askingWords): it leads nowhere, and what isn't given holds nothing up.
 *
 * A space that the desktop app keeps in step with a server counts as one that others write in, also once it no longer does: who they are
 * isn't known on this side, nor whether a guest is among them, nor what came from outside. So a title or a name that stands in it of what
 * isn't there counts as that space's, too: the page or the account may just not be on this computer.
 */
export interface Words {
  /** From outside. */
  outside: boolean;
  /** From outside, by way of a calendar or a public form, where strangers write all the time; or of something gone, which may have been that. */
  strangers: boolean;
  /** The spaces whose others may have written it, or NO_SPACE for one this person couldn't trust; none for the person's own words. */
  others: readonly string[];
  /**
   * Of a page from outside: what is noted so, that page or the nearest one above it; the page itself where a guest writes in its whole
   * space, or where the person can't read that one. Absent where they can read neither.
   */
  from?: string;
}

/** Stands for a space nobody could trust: of the name of somebody the person shares no space with. */
export const NO_SPACE = "-";

const MINE: Words = { outside: false, strangers: false, others: [] };
const FROM_OUTSIDE: Words = { outside: true, strangers: false, others: [] };
const GONE: Words = { outside: true, strangers: true, others: [] };

/** Whose words stand where, for one person and the length of one answer: what is asked about is looked up once. */
export interface Places {
  /** Of a page, row or database: its text and its names. Of one that is gone, nothing is known: a stranger's. `on`: the page that shows it. */
  page(id: string, on?: string): Words;
  /** Of the names of a database alone: its title, columns, options and views. */
  names(databaseId: string): Words;
  /** Of a space: its name. */
  space(id: string): Words;
  /** Of an account: its name, where the app looks it up. One that is gone shows none there. */
  person(id: string): Words;
  /** The same where the text of a page (`on`) holds the name, which stays when the account is gone: a stranger's then. */
  mentioned(id: string, on: string): Words;
  /** Whether a page that a text names (`on`: the page of that text) is in the trash or gone for good. Not where it may only be on another computer. */
  lost(id: string, on?: string): boolean;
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
    `SELECT max(guest) AS guest, max(NOT guest) AS other FROM (
       SELECT u.role = 'guest' AS guest FROM effective_workspace_members m JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = :space AND m.role IN ('owner', 'editor') AND m.user_id <> :user
       UNION ALL SELECT guest FROM past_space_writers WHERE workspace_id = :space AND user_id <> :user)`,
  );
  const shares = db.$client
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM effective_page_permissions p JOIN users u ON u.id = p.user_id
                       WHERE p.page_id = :page AND p.role IN ('full', 'editor') AND p.user_id <> :user AND u.role <> 'guest')
           OR EXISTS (SELECT 1 FROM past_page_writers WHERE page_id = :page AND user_id <> :user AND NOT guest)`,
    )
    .pluck();
  const carried = db.$client.prepare("SELECT workspace_id FROM carried_words WHERE page_id = ?").pluck();
  const roles = db.$client.prepare("SELECT role FROM users WHERE id = ?").pluck();
  const writesIn = db.$client.prepare("SELECT DISTINCT workspace_id FROM effective_workspace_members WHERE user_id = ? AND role IN ('owner', 'editor')").pluck();
  const mine = new Set(memberWorkspaceIds(db, userId));
  const trusted = trustedSpaces(db, userId);
  // Those that once were kept in step count like those that are.
  const stopped = db.$client.prepare("SELECT workspace_id FROM past_space_writers WHERE user_id = '-'").pluck();
  const synced = new Set([...syncedSpaces(db), ...(stopped.all() as string[])]);

  const space = lookUp((id): Words => {
    const { guest, other } = members.get({ space: id, user: userId }) as { guest: number | null; other: number | null };
    return { outside: !!guest, strangers: false, others: other || synced.has(id) ? [id] : [] };
  });
  /** What a page adds to what is above it. */
  const own = lookUp((id): { outside: boolean; shared: boolean; carried: string[] } => ({
    outside: facts.noted(id) || facts.guest(id),
    shared: !!shares.get({ page: id, user: userId }),
    carried: carried.all(id) as string[],
  }));
  const wordsOf = (id: string, rows: boolean): Words => {
    const chain = reader.chain(id);
    const [first] = chain;
    if (!first) return GONE;
    // With more above it than is looked at, the worst is assumed.
    if (chain.some((one) => one.cut)) return FROM_OUTSIDE;
    const above = space(first.workspaceId);
    const isFilled = (one: (typeof chain)[number]) => (rows || one !== first) && facts.strangers(one);
    const marked = chain.find((one) => own(one.id).outside || isFilled(one));
    const outside = above.outside || !!marked;
    const roles = outside ? reader.roles(chain) : [];
    const from = [marked, first].find((one) => one && roles[chain.indexOf(one)]);
    return {
      outside,
      strangers: chain.some(isFilled),
      ...(from ? { from: from.id } : {}),
      others: [...new Set([...above.others, ...(chain.some((one) => own(one.id).shared) ? [first.workspaceId] : []), ...chain.flatMap((one) => own(one.id).carried)])],
    };
  };
  /** Of what isn't there, by the page that shows its title or name. */
  const gone = lookUp((on): Words => {
    const home = reader.chain(on)[0]?.workspaceId;
    return home && synced.has(home) ? { ...MINE, others: [home] } : GONE;
  });
  const whole = lookUp((id) => wordsOf(id, true));
  const page = (id: string, on = ""): Words => (whole(id) === GONE ? gone(on) : whole(id));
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
    return { ...MINE, others: [common.find((one) => trusted.has(one)) ?? common[0] ?? NO_SPACE] };
  });
  const mentioned = (id: string, on: string): Words => (roles.get(id) ? person(id) : gone(on));
  const lost = (id: string, on = ""): boolean => page(id, on) === GONE || isTrashed(reader.chain(id));
  return { page, names, space, person, mentioned, lost };
}

/** The spaces that the desktop app keeps in step with a server. */
const syncedSpaces = (db: Db): string[] => db.select({ id: syncLinks.workspaceId }).from(syncLinks).all().map(({ id }) => id);

/** What an answer was given to read, as far as it isn't the person's own words. */
export interface GivenWords {
  outside: boolean;
  /** The spaces whose others may have written some of it, trusted or not: what is trusted is asked again before a change is made. */
  others: Set<string>;
  /** The first few pages, rows or databases that something from outside came of (Words.from). For the person to be told, and never for a model. */
  from?: Set<string>;
}

/** How many of those are kept. */
const FROM_KEPT = 3;

export const nothingGiven = (): GivenWords => ({ outside: false, others: new Set() });

function noteFrom(given: GivenWords, ids: Iterable<string>) {
  for (const id of ids) if ((given.from ??= new Set()).size < FROM_KEPT) given.from.add(id);
}

export function giveWords(given: GivenWords, words: Pick<Words, "outside" | "others" | "from">) {
  if (words.outside) given.outside = true;
  if (words.outside && words.from) noteFrom(given, [words.from]);
  for (const id of words.others) given.others.add(id);
}

/** Adds what one answer was given to what another was. */
export function giveAll(given: GivenWords, more: { outside?: boolean; others?: Iterable<string>; from?: Iterable<string> }) {
  given.outside ||= !!more.outside;
  if (more.outside) noteFrom(given, more.from ?? []);
  for (const id of more.others ?? []) given.others.add(id);
}

/**
 * Notes pages into which words of another page came (`pairs`: of that one, and of theirs) that may be those of others, where these
 * don't write themselves: so they go on counting as theirs, until the person trusts the space they came from. For what came there
 * without a look: by a routine that runs with the rights of this person, or in a copy. A page comes after the one above it.
 */
export function carryWords(db: Db, userId: string, pairs: Iterable<readonly [from: string, to: string]>) {
  const source = placesOf(db, userId);
  let target = source;
  for (const [from, to] of pairs) {
    const { others } = source.page(from);
    const missing = others.length ? others.filter((id) => !target.page(to).others.includes(id)) : [];
    if (!missing.length) continue;
    db.insert(carriedWords).values(missing.map((workspaceId) => ({ pageId: to, workspaceId }))).onConflictDoNothing().run();
    // What is noted above a page counts for it too.
    target = placesOf(db, userId);
  }
}

/** Notes in a page that words came into it without a look which may be those of others or from outside (`words`): they go on counting so. */
export function noteWords(db: Db, userId: string, to: string, words: GivenWords) {
  if (words.outside) noteOutside(db, [to], "routine");
  const here = words.others.size ? placesOf(db, userId).page(to).others : [];
  const missing = [...words.others].filter((id) => !here.includes(id));
  if (missing.length) db.insert(carriedWords).values(missing.map((workspaceId) => ({ pageId: to, workspaceId }))).onConflictDoNothing().run();
}

/**
 * Notes in a page that a text of an answer came into it which had read words of others in these spaces (`others`), by a change that was
 * applied or by hand. Where others write as well, a space that the person trusts is left out: the text counts as that place's there, and who
 * else writes in it may not be in the space it came from, which they could then never trust. Nor is NO_SPACE noted: that somebody's name
 * was read makes this change wait, and somebody has looked at it by now. Noted, it would hold up all that is made of the page from
 * then on, and nothing could take it off again.
 */
export function noteRead(db: Db, userId: string, to: string, others: readonly string[]) {
  const spaces = others.filter((id) => id !== NO_SPACE);
  if (!spaces.length) return;
  const shared = placesOf(db, userId).page(to).others.length > 0;
  noteWords(db, userId, to, { outside: false, others: new Set(shared ? untrusted(spaces, trustedSpaces(db, userId)) : spaces) });
}

/**
 * Adds whose words rows hold, those that the condition on `p` picks. There may be many: what stands above them says it for all but those that
 * something is noted of, or that are shared by themselves.
 */
export function giveRows(db: Db, places: Places, given: GivenWords, which: SQL) {
  const asked = db.all<{ id: string }>(sql`
    SELECT DISTINCT CASE WHEN up.id IS NULL OR up.workspace_id <> p.workspace_id
        OR EXISTS (SELECT 1 FROM outside_pages o WHERE o.page_id = p.id) OR EXISTS (SELECT 1 FROM carried_words c WHERE c.page_id = p.id)
        OR EXISTS (SELECT 1 FROM past_page_writers w WHERE w.page_id = p.id) OR EXISTS (SELECT 1 FROM effective_page_permissions s WHERE s.page_id = p.id)
      THEN p.id ELSE up.id END AS id
      FROM pages p LEFT JOIN pages up ON up.id = p.parent_id WHERE ${which}`);
  for (const { id } of asked) giveWords(given, places.page(id));
}

/** Adds whose words the rows of a database show, with the names of the people in its columns. */
export function giveDatabase(db: Db, places: Places, given: GivenWords, databaseId: string) {
  giveWords(given, places.page(databaseId));
  giveRows(db, places, given, sql`p.parent_id = ${databaseId}`);
  const people = db
    .select({ id: databaseProperties.id, type: databaseProperties.type })
    .from(databaseProperties)
    .where(and(eq(databaseProperties.databaseId, databaseId), inArray(databaseProperties.type, [...PEOPLE_TYPES])))
    .all()
    .flatMap(({ id, type }) =>
      db.all<{ id: string | null }>(
        type === "person"
          ? sql`SELECT DISTINCT j.value AS id FROM pages p, json_each(p.props, ${`$."${id}"`}) j WHERE p.parent_id = ${databaseId}`
          : sql`SELECT DISTINCT ${type === "created_by" ? sql`created_by` : sql`coalesce(updated_by, created_by)`} AS id FROM pages WHERE parent_id = ${databaseId}`,
      ),
    );
  for (const { id } of people) if (typeof id === "string") giveWords(given, places.person(id));
}

/** Adds whose words the text of a page shows as it stands: its own, and the titles and names of what it links to and mentions, whatever became of that. */
export function giveText(places: Places, given: GivenWords, pageId: string, content: ProseMirrorNode) {
  giveWords(given, places.page(pageId));
  const named = namedIn(content);
  for (const id of named.pages) giveWords(given, places.page(id, pageId));
  for (const id of named.people) giveWords(given, places.mentioned(id, pageId));
}

/**
 * Asks of each page, row and account that a text would show whether it may be given, by `give`, which gets whose words it is and, of a page or
 * row, its id. `on`: the page whose text it is. The title of a page that is in the trash or gone may never be: `give` isn't asked, and nothing is noted.
 */
export const askingWords = (places: Places, give: (words: Words, pageId?: string) => boolean, on = "") => {
  const may = (id: string, on = "") => !places.lost(id, on) && give(places.page(id, on), id);
  return Object.assign((id: string) => may(id, on), {
    among: (_databaseId: string, rowIds: readonly string[]) => rowIds.filter((id) => may(id)),
    person: (id: string) => give(places.mentioned(id, on)),
  });
};

/** Those of these spaces that aren't trusted. */
export const untrusted = (others: Iterable<string>, trusted: ReadonlySet<string>): string[] => [...others].filter((id) => !trusted.has(id));

/** What a link or a mention leads to, whose title or name it holds. */
const leadsTo = ({ type, attrs }: ProseMirrorNode): { page?: string; person?: string } => {
  if ((type === "pageLink" || type === "pageMention") && typeof attrs?.pageId === "string") return { page: attrs.pageId };
  return type === "userMention" && typeof attrs?.userId === "string" ? { person: attrs.userId } : {};
};

/** The pages and people whose names a page's own text holds. */
function namedIn(content: ProseMirrorNode): { pages: Set<string>; people: Set<string> } {
  const named = { pages: new Set<string>(), people: new Set<string>() };
  const walk = (node: ProseMirrorNode) => {
    const { page, person } = leadsTo(node);
    if (page !== undefined) named.pages.add(page);
    if (person !== undefined) named.people.add(person);
    node.content?.forEach(walk);
  };
  walk(content);
  return named;
}

/**
 * A page's text with something else in place of the titles and names in it that may not be given, which `may` is asked of; the very same
 * content when all may be.
 */
export function withoutNames(content: ProseMirrorNode, may: ReturnType<typeof askingWords>, instead: (name: string) => string = () => "…"): ProseMirrorNode {
  const named = namedIn(content);
  const pages = new Set([...named.pages].filter((id) => !may(id)));
  const people = new Set([...named.people].filter((id) => !may.person(id)));
  if (!pages.size && !people.size) return content;
  const walk = (node: ProseMirrorNode): ProseMirrorNode => {
    const { page, person } = leadsTo(node);
    if (page !== undefined && pages.has(page)) return { ...node, attrs: { ...node.attrs, title: instead(String(node.attrs?.title ?? "")) } };
    if (person !== undefined && people.has(person)) return { ...node, attrs: { ...node.attrs, name: instead(String(node.attrs?.name ?? "")) } };
    return node.content ? { ...node, content: node.content.map(walk) } : node;
  };
  return walk(content);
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
 * The person's spaces in which others can read or may write, or once could write, in the whole space or in a page of it, with whether they
 * are trusted: what others write there, and what they would read, makes changes wait. `people` are those who may write now and `readers`
 * those who may only read: none where they all have left, nor in one kept in step with a server, where nobody is known here.
 */
export function spacesOfOthers(db: Db, userId: string): AiSpaceTrust[] {
  const others = db.all<{ space: string; people: number; readers: number; guests: number }>(sql`
    SELECT space, total(writes AND NOT guest) AS people, total(NOT writes AND NOT guest) AS readers, total(writes AND guest) AS guests
      FROM (
        SELECT w.space, u.role = 'guest' AS guest, max(w.writes) AS writes
          FROM (
            SELECT workspace_id AS space, user_id, role IN ('owner', 'editor') AS writes FROM effective_workspace_members
            UNION
            SELECT p.workspace_id, s.user_id, s.role IN ('full', 'editor') FROM effective_page_permissions s JOIN pages p ON p.id = s.page_id WHERE p.deleted_at IS NULL
          ) w JOIN users u ON u.id = w.user_id
         WHERE u.id <> ${userId} AND w.space IN (SELECT workspace_id FROM effective_workspace_members WHERE user_id = ${userId})
         GROUP BY w.space, u.id
      )
     GROUP BY space`);
  const known = new Map(others.map((one) => [one.space, one]));
  const past = db.all<{ space: string }>(sql`
    SELECT workspace_id AS space FROM past_space_writers WHERE user_id <> ${userId} AND NOT guest
    UNION
    SELECT p.workspace_id FROM past_page_writers w JOIN pages p ON p.id = w.page_id WHERE w.user_id <> ${userId} AND NOT w.guest AND p.deleted_at IS NULL`);
  const trusted = trustedSpaces(db, userId);
  const all = [...others.filter((one) => one.people + one.readers > 0), ...past].map((one) => one.space).concat(syncedSpaces(db));
  return spacesNamed(db, userId, all).map((space) => ({
    ...space,
    people: known.get(space.id)?.people ?? 0,
    readers: known.get(space.id)?.readers ?? 0,
    guests: (known.get(space.id)?.guests ?? 0) > 0,
    trusted: trusted.has(space.id),
  }));
}
