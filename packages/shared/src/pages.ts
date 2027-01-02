import { z } from "zod";
import type { PublicSiteInfo } from "./sites.js";
import type { WorkspaceRole } from "./workspaces.js";
import { coverCreditSchema, type CoverCredit } from "./covers.js";
import { pageFontSchema } from "./fonts.js";
import { propertiesDisplaySchema, type PropertiesDisplay } from "./page-properties.js";

/**
 * Access level on a page, from lowest to highest.
 * full: edit, share, publish and delete. editor: edit content and create subpages.
 */
export const PAGE_ROLES = ["viewer", "commenter", "editor", "full"] as const;
export type PageRole = (typeof PAGE_ROLES)[number];

export function roleRank(role: PageRole | null | undefined): number {
  return role ? PAGE_ROLES.indexOf(role) + 1 : 0;
}

export function atLeast(role: PageRole | null | undefined, min: PageRole): boolean {
  return roleRank(role) >= roleRank(min);
}

export function maxRole(a: PageRole | null, b: PageRole | null): PageRole | null {
  return roleRank(a) >= roleRank(b) ? a : b;
}

/** Page access granted by membership of the page's workspace. */
export const WORKSPACE_ROLE_TO_PAGE_ROLE: Record<WorkspaceRole, PageRole> = {
  owner: "full",
  editor: "full",
  commenter: "commenter",
  viewer: "viewer",
};

/**
 * "block": the content of a synced block, shown in several pages. It lives in a hidden page of its own, under the page
 * where it was made, absent from page trees and from search results (which show its host page instead).
 */
export const PAGE_KINDS = ["page", "database", "row", "block"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

export interface PageSummary {
  id: string;
  kind: PageKind;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  position: number;
}

/** A heading at the top level of a page, and where it stands in the page's Markdown. */
export interface PageHeading {
  level: number;
  text: string;
  offset: number;
}

export interface PageDetail extends PageSummary {
  role: PageRole;
  /** Ancestors the user can see, from the root down to the parent. */
  breadcrumb: { id: string; kind: PageKind; title: string; icon: string | null }[];
  /** Databases only: the few lines shown under the title. */
  description: string;
  /** Content uses the whole window width instead of a centered column. */
  fullWidth: boolean;
  /** Icon and title in one line, less space between the blocks and denser widgets. */
  compact: boolean;
  /** The page's own font; null follows the server's default (see PageFonts). */
  font: string | null;
  /** Rows only: how their properties show on this page, for everyone; null follows each reader's choice in Appearance. */
  propertiesDisplay: PropertiesDisplay | null;
  cover: string | null;
  coverPosition: number;
  /** The photographer of a cover found in a photo library. */
  coverCredit: CoverCredit | null;
  /** A row whose cover comes from a file column of its database, and not from the page itself: that column. */
  coverProperty: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  /** The reader's own home page. */
  home: boolean;
  /** A page template, or (for a row) a row template of its database. */
  template: boolean;
  /** Locked: the content is read-only for everyone until someone who can edit unlocks it (for a database: its columns and views). */
  locked: boolean;
  /** A daily note: the day it is about ("YYYY-MM-DD"); null for other pages. */
  journalDate: string | null;
  /** The reader's own journal, the page their daily notes live under. */
  journal: boolean;
  /** A public link leads to the page, its own or one of a page above. Left out when none does. */
  public?: true;
  /** The pages that link to it: only when they are asked for (`backlinks=true`). */
  backlinks?: Backlink[];
  /** How many comment threads on it aren't resolved: only when that is asked for (`comments=true`). */
  openComments?: number;
}

/**
 * Sent with `GET /api/pages/:id` when an open page is read again because of what somebody else did: the person doesn't visit
 * it by that. `?visit=false` says the same at an address of its own, of which the browser keeps no copy for when the server is
 * away. This way the copy of the page itself is brought up to date, or goes with the access to it.
 */
export const READ_AGAIN_HEADER = "x-whispmind-read-again";

/** A page the user opened lately, for "Recently visited". */
export interface RecentPage extends PageSummary {
  cover: string | null;
  coverPosition: number;
  visitedAt: string;
}

export interface PageShare {
  userId: string;
  name: string;
  email: string;
  role: PageRole;
  /** The person is a guest of the server (see USER_ROLES). */
  guest: boolean;
  /** Set when the share comes from an ancestor page. */
  inheritedFrom: { id: string; title: string } | null;
}

export interface PublicLinkInfo {
  token: string;
  includeSubpages: boolean;
  url: string;
  /** Visitors type a password first. The password itself is never sent back. */
  hasPassword: boolean;
  /** When the link stops working (ISO), or null for never. */
  expiresAt: string | null;
  /** The end date has passed: the link shows "expired" until it is extended. */
  expired: boolean;
  /** The link published as a mini-site (see sites.ts). */
  site: PublicSiteInfo;
  /**
   * How many synced blocks its visitors don't see: those that whoever made the link can't read, and those that somebody can't read who
   * may edit the page, or a block on the way to them.
   */
  leftOut: { author: number; editors: number };
}

/** Longest and shortest password a public link accepts. */
export const PUBLIC_LINK_PASSWORD_MIN = 4;
export const PUBLIC_LINK_PASSWORD_MAX = 200;

/**
 * Protection of a public link or a public form. Left out, a field keeps its value; `password: null` removes the
 * password, `expiresAt: null` makes the link work forever.
 */
export const publicLinkProtectionInput = z.object({
  password: z.string().min(PUBLIC_LINK_PASSWORD_MIN).max(PUBLIC_LINK_PASSWORD_MAX).nullable().optional(),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type PublicLinkProtectionInput = z.infer<typeof publicLinkProtectionInput>;

/** What a visitor is told when a public link or form can't be opened yet: a password to type, or nothing to do. */
export type PublicLinkLock = "password_required" | "link_expired";

export interface TrashedPage {
  id: string;
  kind: PageKind;
  title: string;
  icon: string | null;
  deletedAt: string;
}

/** `error` of the 404 for a page in the trash, itself or with a page above it. `details` are InTrash. Only the app is told, and only who could read the page. */
export const IN_TRASH = "in_trash";
/** `error` of the 404 for a page that was deleted for good. Only the app is told, and only members of the space it was in. */
export const PAGE_DELETED = "page_deleted";

/** A page in the trash, as what still leads to it names it. */
export interface InTrash {
  kind: PageKind;
  /** Those of the page a synced block lives in, for one of these. */
  title: string;
  icon: string | null;
  /**
   * What to restore for the page to be there again: itself, or the page above it that was moved to the trash. Where that one isn't shared
   * with whoever asks, the page furthest up that is; they can't restore it then.
   */
  restoreId: string;
  mayRestore: boolean;
}

/** How many entries of the trash are restored, or deleted for good, with one request. */
export const TRASH_AT_ONCE_MAX = 500;
export const trashEntriesInput = z.object({ ids: z.array(z.string().min(1)).min(1).max(TRASH_AT_ONCE_MAX) });
/** `failed`: the entries that stayed as they were, each with why. */
export interface TrashResult {
  done: number;
  failed: { id: string; reason: string }[];
}

/** Longest title of a page, in characters. */
export const TITLE_MAX = 500;
export const titleSchema = z.string().max(TITLE_MAX);
export const iconSchema = z.string().max(64).nullable();

/** Image types a browser shows as a cover. Phones convert their own formats (HEIC) to one of these when asked for them. */
export const COVER_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"] as const;

/** Built-in cover gradients, stored as "gradient:<name>". */
export const COVER_GRADIENTS = ["sunset", "ocean", "forest", "dusk", "peach", "slate"] as const;

/** A page cover: an attachment of the page, an https image link, or "gradient:<name>". */
export const coverSchema = z
  .string()
  .max(2048)
  .refine(
    (v) =>
      /^\/api\/attachments\/[0-9a-f-]{36}$/.test(v) ||
      /^https?:\/\/\S+$/.test(v) ||
      (v.startsWith("gradient:") && (COVER_GRADIENTS as readonly string[]).includes(v.slice(9))),
  )
  .nullable();

export const createPageInput = z.object({
  workspaceId: z.string().min(1),
  parentId: z.string().min(1).nullable().default(null),
  title: titleSchema.default(""),
  icon: iconSchema.optional(),
  /** Full width or not from the start; left out, as the person chose for the pages they create (My account › Appearance). */
  fullWidth: z.boolean().optional(),
  /** Adds a link to the new page at the end of its parent (the default). False when the caller places the link itself. */
  linkInParent: z.boolean().default(true),
});
export type CreatePageInput = z.infer<typeof createPageInput>;

/** Longest description of a database, in characters. */
export const DESCRIPTION_MAX = 2000;

export const updatePageInput = z.object({
  title: titleSchema.optional(),
  icon: iconSchema.optional(),
  /** Databases only: the few lines shown under the title. */
  description: z.string().max(DESCRIPTION_MAX).optional(),
  fullWidth: z.boolean().optional(),
  compact: z.boolean().optional(),
  /** The page's own font, or null to follow the server's default. */
  font: pageFontSchema.optional(),
  /** Rows only: how their properties show on this page, or null to follow each reader's choice. */
  propertiesDisplay: propertiesDisplaySchema.nullable().optional(),
  cover: coverSchema.optional(),
  coverPosition: z.number().int().min(0).max(100).optional(),
  /** Goes with `cover`: a cover changed without it has no credit. */
  coverCredit: coverCreditSchema.optional(),
  /** Pages only: offered as a template when starting an empty page. */
  template: z.boolean().optional(),
  /** Locks or unlocks the content (for a database: its columns and views). */
  locked: z.boolean().optional(),
});

export const movePageInput = z.object({
  parentId: z.string().min(1).nullable(),
  /** Index among the new siblings that lists of pages show; appended at the end when omitted. */
  index: z.number().int().min(0).optional(),
  /** Another space to move it to, with its subpages; the page's own space when omitted. */
  workspaceId: z.string().min(1).optional(),
});

export const sharePageInput = z.object({ userId: z.string().min(1), role: z.enum(PAGE_ROLES) });

/** What a guest can be given on a page: everything but managing it (sharing, public link). */
export const GUEST_PAGE_ROLES = ["viewer", "commenter", "editor"] as const;
export type GuestPageRole = (typeof GUEST_PAGE_ROLES)[number];

/** "Invite a guest" from the share dialog: someone without an account, by e-mail. */
export const inviteGuestInput = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(GUEST_PAGE_ROLES).default("viewer"),
});
export type InviteGuestInput = z.infer<typeof inviteGuestInput>;

/** A guest invited on a page who hasn't created their account yet. */
export interface PendingGuest {
  id: string;
  email: string;
  role: GuestPageRole;
  expiresAt: string;
}

/** Turns the link on or changes it. Left out, `includeSubpages` keeps its value (on for a new link). */
export const publicLinkInput = publicLinkProtectionInput.extend({ includeSubpages: z.boolean().optional() });
export const publicLinkUnlockInput = z.object({ password: z.string().min(1).max(PUBLIC_LINK_PASSWORD_MAX) });

/** A synced block, as one of the pages it is shown in sees it (GET /api/synced-blocks/:id). */
export interface SyncedBlockInfo {
  id: string;
  /** The page where it was made, where its content lives. */
  host: { id: string; title: string; icon: string | null };
  role: PageRole;
  locked: boolean;
  /** Its content, as the editor's JSON. */
  content: unknown;
  /** Pages it is shown in, among those the user can read. */
  pages: { id: string; title: string; icon: string | null }[];
}

/** A synced block offered by "/synced". */
export interface SyncedBlockSummary {
  id: string;
  host: { id: string; title: string; icon: string | null };
  /** The start of its text. */
  preview: string;
  updatedAt: string;
}

export const createSyncedBlockInput = z.object({
  /** The blocks it starts with (those turned into a synced block); an empty paragraph when missing. */
  content: z.array(z.unknown()).max(5000).optional(),
});

/** A page found by the search. */
export interface SearchResult {
  id: string;
  title: string;
  icon: string | null;
  kind: "page" | "database" | "row";
  /** Titles of the parent pages the user can see, from the top. */
  path: string[];
  /** Extract of the content; matched words are between \u0001 and \u0002. */
  snippet: string;
  /** Set when the match is in a file attached to the page (its name or its text). */
  file?: { id: string; name: string };
  /** Where the words were found: the title, the content, or (rows) the values of the cells. */
  match?: "title" | "content" | "cells";
  /** When the page last changed (ISO). */
  updatedAt?: string;
  /** Who changed it last, where that is known. */
  updatedBy?: { id: string; name: string };
  workspaceId?: string;
  /** Rows: their database, when the user can see it. */
  databaseId?: string;
}

/** What a search can be narrowed to: pages, databases, database rows, attached files. */
export const SEARCH_KINDS = ["page", "database", "row", "file"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

/** Relative periods offered for "edited since" ("7d": the last 7 days); a date (YYYY-MM-DD) works too. */
export const EDITED_SINCE_PRESETS = ["1d", "7d", "30d", "365d"] as const;
const EDITED_SINCE = /^(\d{1,4}d|\d{4}-\d{2}-\d{2})$/;

/** Filters of a search, as query parameters of GET /api/search and in saved searches. */
export const searchFiltersSchema = z.object({
  /** A space. */
  workspaceId: z.string().min(1).max(100).optional(),
  kind: z.enum(SEARCH_KINDS).optional(),
  /** Rows of one database. */
  databaseId: z.string().min(1).max(100).optional(),
  /** Pages created by this person. */
  authorId: z.string().min(1).max(100).optional(),
  /** Pages changed since: a number of days ("7d") or a date ("2026-01-31"). */
  editedSince: z.string().regex(EDITED_SINCE).optional(),
});
export type SearchFilters = z.infer<typeof searchFiltersSchema>;

/** The time (ms) an "edited since" filter starts from, or null when it is not valid. */
export function editedSinceTime(value: string, now = Date.now()): number | null {
  if (!EDITED_SINCE.test(value)) return null;
  if (value.endsWith("d")) return now - Number(value.slice(0, -1)) * 86_400_000;
  const time = new Date(`${value}T00:00:00`).getTime();
  return Number.isNaN(time) ? null : time;
}

/** True when at least one filter is set. */
export const hasSearchFilters = (f: SearchFilters) => Object.values(f).some((v) => v !== undefined && v !== "");

export const savedSearchInput = z.object({
  name: z.string().trim().min(1).max(100),
  query: z.string().max(200).default(""),
  filters: searchFiltersSchema.default({}),
});

export const updateSavedSearchInput = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  query: z.string().max(200).optional(),
  filters: searchFiltersSchema.optional(),
});

/** A search with its filters that a user saved under a name. */
export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  filters: SearchFilters;
  createdAt: string;
}

/** A database the user can read, for the search's database filter. */
export interface SearchDatabase {
  id: string;
  title: string;
  icon: string | null;
  workspaceId: string;
}

/** New order of the user's favorites: every favorite page id, in order. */
export const reorderFavoritesInput = z.object({ pageIds: z.array(z.string().min(1)).max(1000) });

/** A version in a page's history. */
export interface PageVersion {
  id: string;
  createdAt: string;
  title: string;
  /** People who edited the page since the version before. */
  authors: { id: string; name: string }[];
  /** Set when this version came from restoring an older one: when that one was made. */
  restoredFrom: string | null;
  /** Set when an app or AI agent wrote this version through the API: its token's name. */
  agent: string | null;
}

/** A page that links to or mentions another one. */
export interface Backlink extends PageSummary {
  /** Text around the link, to see what it says. */
  excerpt: string;
}

/** What a reference to a block shows, for somebody who can read it: the beginning of its text as it is now, and where it is. */
export interface BlockPreview {
  pageId: string;
  blockId: string;
  pageTitle: string;
  pageIcon: string | null;
  text: string;
  /** Its kind, as in the editor. */
  type: string;
}

/** A page icon can be an emoji, or an image uploaded by someone ("icon:<id>"). */
export const CUSTOM_ICON_PREFIX = "icon:";
export const ICON_MAX_BYTES = 1024 * 1024;
export const customIconId = (icon: string | null | undefined): string | null =>
  icon?.startsWith(CUSTOM_ICON_PREFIX) ? icon.slice(CUSTOM_ICON_PREFIX.length) : null;
export const customIconUrl = (id: string) => `/api/icons/${id}/image`;

export interface CustomIcon {
  id: string;
  name: string;
  url: string;
  /** Whether the reader may delete it: who uploaded it, and administrators. */
  canDelete: boolean;
}
/** One emoji as the picker offers them: a flag, a digit in its box, or a picture with what is joined to it. */
const EMOJI = /^(?:\p{RI}\p{RI}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])*)/u;
/** The emoji a text begins with, if it does. */
export const leadingEmoji = (text: string): string | null => EMOJI.exec(text)?.[0] ?? null;

/** The icon of a new callout. */
export const CALLOUT_EMOJI = "💡";
/**
 * A callout's icon as text: its emoji, or "" for a callout without an icon. An uploaded image is no text, and the original
 * project's drawings ("lucide:star") are not among ours: the usual emoji stands for either, and the callout stays one.
 */
export const calloutEmoji = (icon: unknown): string => (typeof icon !== "string" || customIconId(icon) !== null || icon.startsWith("lucide:") ? CALLOUT_EMOJI : icon);

/** The icon as text before a title (in notifications, exports…): the emoji, or nothing for an image. */
export const iconText = (icon: string | null | undefined): string => (icon && !customIconId(icon) ? `${icon} ` : "");

/** A page in "All pages": where it is, who made it, when it changed. */
export interface LibraryPage extends PageSummary {
  /** The space's name, or null for the reader's personal space. */
  workspaceName: string | null;
  /** Titles of the ancestors the reader can see, from the top. */
  path: string[];
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** The pages and how they are linked, for the graph. */
export interface PageGraph {
  nodes: {
    id: string;
    title: string;
    icon: string | null;
    kind: PageKind;
    workspaceId: string;
    /** A database row's tags (with `rows`): the options of its select and multi-select cells, as GraphTag keys. */
    tags?: string[];
  }[];
  /**
   * "child": a subpage of `source`, or a row of the database `source`; "link": `source` links to or mentions `target`,
   * or a relation cell of the row `source` holds the row `target`.
   */
  links: { source: string; target: string; kind: "child" | "link" }[];
  /** The tags the graph can be filtered by: the select and multi-select columns of the databases in it. */
  tags: GraphTagProperty[];
}

/** A select or multi-select column of a database, and its options, to filter the graph by. */
export interface GraphTagProperty {
  databaseId: string;
  databaseTitle: string;
  propertyId: string;
  propertyName: string;
  /** `key` is "propertyId:optionId", as in the rows' `tags`. */
  options: { key: string; name: string; color: string }[];
}

/** The key of a tag: an option of a column. */
export const graphTagKey = (propertyId: string, optionId: string) => `${propertyId}:${optionId}`;
