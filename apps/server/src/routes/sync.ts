import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import {
  APP_OUTDATED,
  CONTENT_VERSION,
  coverCreditSchema,
  DESCRIPTION_MAX,
  hasRelationIdentityFilters,
  pageFontSchema,
  propertiesDisplaySchema,
  readContentVersion,
  t,
} from "@whispmind/shared";
import { withTokenScope } from "../api-tokens.js";
import { audit } from "../audit.js";
import { pagesBeyond } from "../content-version.js";
import { identitySyncUnavailable, identityViewTravels } from "../relation-identity-sync.js";
import { fileStore } from "../files.js";
import { aheadName, keepFileAhead, type NameOf } from "../files-ahead.js";
import { HttpError, parseBody, requireUser } from "../http.js";
import { withRequestLocale } from "../i18n.js";
import { requireWorkspaceRole } from "../permissions.js";
import { applyChanges, changesSince, currentSeq, isAttachmentId, type SyncChange } from "../sync.js";

// Well-formed text only: half of a character written with two code units would be stored as another one, so as another id.
const id = z.string().min(1).max(100).regex(/^\P{Surrogate}*$/u);
const ms = z.number().int().nonnegative();
const page = z.object({
  id,
  workspaceId: id,
  parentId: id.nullable(),
  kind: z.enum(["page", "database", "row", "block"]),
  title: z.string().max(2000),
  icon: z.string().max(10_000).nullable(),
  fullWidth: z.boolean(),
  cover: z.string().max(10_000).nullable(),
  coverPosition: z.number().int().min(0).max(100),
  // Absent from older peers.
  coverCredit: coverCreditSchema.optional(),
  position: z.number().int(),
  createdBy: id.nullable(),
  createdAt: ms,
  deletedAt: ms.nullable(),
  deletedBy: id.nullable(),
  props: z.record(z.string(), z.unknown()).nullable(),
  template: z.boolean(),
  defaultTemplateId: id.nullable(),
  // Absent from older peers.
  locked: z.boolean().optional(),
  description: z.string().max(DESCRIPTION_MAX).optional(),
  font: pageFontSchema.optional(),
  propertiesDisplay: propertiesDisplaySchema.nullable().optional(),
  compact: z.boolean().optional(),
  fieldClock: z.record(z.string(), ms),
  content: z.string().nullable(),
  // Absent from older peers.
  moved: z.array(z.object({ blockId: id, toPageId: id })).optional(),
});
const column = z.object({
  id,
  databaseId: id,
  name: z.string().max(500),
  type: z.string().max(100),
  config: z.record(z.string(), z.unknown()),
  position: z.number().int(),
  createdAt: ms,
  syncClock: ms,
  ownerPageId: id.nullable().optional(),
  ownerBlockId: id.nullable().optional(),
});
const attachment = z.object({
  id,
  pageId: id,
  filename: z.string().min(1).max(255),
  mimeType: z.string().max(255),
  size: z.number().int().nonnegative(),
  createdBy: id.nullable(),
  createdAt: ms,
  // When it was last renamed. Absent from older peers.
  syncClock: ms.optional(),
});
const thread = z.object({
  id,
  pageId: id,
  anchorStart: z.string().max(10_000).nullable(),
  anchorEnd: z.string().max(10_000).nullable(),
  quote: z.string().max(10_000),
  resolvedAt: ms.nullable(),
  resolvedBy: id.nullable(),
  // The app or agent that resolved it. Absent from older peers.
  resolvedAgent: z.string().max(200).nullable().optional(),
  createdAt: ms,
  syncClock: ms,
});
const comment = z.object({
  id,
  threadId: id,
  authorId: id,
  body: z.string().min(1).max(10_000),
  // The app or agent that wrote it. Absent from older peers.
  agent: z.string().max(200).nullable().optional(),
  editedAt: ms.nullable(),
  createdAt: ms,
  syncClock: ms,
});
const notDeleted = z.literal(false).optional();
const change = z.union([
  z.object({ entity: z.literal("page"), id, deleted: notDeleted, data: page }),
  z.object({ entity: z.enum(["property", "view"]), id, deleted: notDeleted, data: column }),
  z.object({ entity: z.literal("attachment"), id, deleted: notDeleted, data: attachment }),
  z.object({ entity: z.literal("thread"), id, deleted: notDeleted, data: thread }),
  z.object({ entity: z.literal("comment"), id, deleted: notDeleted, data: comment }),
  z.object({ entity: z.enum(["page", "property", "view", "attachment", "thread", "comment"]), id, deleted: z.literal(true) }),
]);
const pushInput = z.object({ peer: z.string().min(8).max(100), changes: z.array(change).max(500), relationIdentityFilters: z.literal(true).optional(), contentVersion: z.number().int().positive().optional() });
const pullQuery = z.object({
  since: z.coerce.number().int().nonnegative().default(0),
  peer: z.string().max(100).optional(),
  relationIdentityFilters: z.literal("1").optional(),
  // Which kinds of block the app knows. Absent from 6.2.5 and older.
  contentVersion: z.string().max(10).optional(),
  // Pages only, for an app that compares their texts with its own: a view that can't be sent doesn't stand in its way.
  only: z.literal("page").optional(),
});

const EDITORS = ["owner", "editor"] as const;
const MEMBERS = ["owner", "editor", "commenter", "viewer"] as const;

/**
 * Sync of a space with the desktop app's local mode (see sync.ts). The app calls these with an OAuth token limited
 * to the space; members can pull, owners and editors can push. Attached files are uploaded one by one before the
 * push that adds them (files-ahead.ts), and downloaded from /api/attachments/:id.
 */
export const syncRoutes: FastifyPluginAsync = async (app) => {
  const maxBytes = app.config.maxUploadMb * 1024 * 1024;
  const nameAhead: NameOf = ({ space, person }, id) => aheadName(app.config.appSecret, space, person, id);
  /**
   * An app of this content version gets no page with a kind of block that it doesn't know, and changes none: its editor would
   * delete the block there, and the next push here. The space waits until the app is updated; what was changed on the computer stays
   * there and is sent then. Asked of the pages that are sent, so that a space without such pages goes on syncing.
   */
  const refuseOutdated = (workspaceId: string, changes: SyncChange[], version: number) => {
    const ids = changes.flatMap((c) => (c.entity === "page" && !c.deleted ? [c.id] : []));
    if (pagesBeyond(app.db, ids, version, workspaceId).length) throw new HttpError(426, APP_OUTDATED, t("sync.error.app_outdated"));
  };
  // Before the body is read: a push may be large, and nothing of it is kept in memory for somebody who isn't signed in or may
  // not write here.
  app.addHook<{ Params: { workspaceId: string } }>("onRequest", async (req) =>
    withRequestLocale(req, () =>
      withTokenScope(req.tokenScope, () => {
        requireWorkspaceRole(app.db, requireUser(req).id, req.params.workspaceId, req.method === "GET" || req.method === "HEAD" ? MEMBERS : EDITORS);
      }),
    ),
  );
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: maxBytes }, (_req, body, done) => done(null, body));

  app.get<{ Params: { workspaceId: string } }>("/:workspaceId/changes", async (req) => {
    const user = requireUser(req);
    requireWorkspaceRole(app.db, user.id, req.params.workspaceId, MEMBERS);
    const q = parseBody(pullQuery, req.query);
    const result = changesSince(app.db, req.params.workspaceId, q.since, q.peer ?? null, undefined, q.only);
    refuseOutdated(req.params.workspaceId, result.changes, readContentVersion(q.contentVersion));
    // A view with a condition that names a row: an app that doesn't know such conditions gets nothing, before it shows them wrongly. Any
    // other gets the view as it is, or everything but the view when that row is of another space.
    const changes = result.changes.filter((change) => {
      if (change.entity !== "view" || change.deleted || !hasRelationIdentityFilters(change.data.config)) return true;
      if (q.relationIdentityFilters !== "1") throw identitySyncUnavailable();
      return identityViewTravels(app.db, app.db, req.params.workspaceId, user.id, change.data);
    });
    // A push to this server is also taken for what it only deletes from a page's text: the app looks for it (desktop-sync.ts).
    return { ...result, changes, takesDeletions: true, contentVersion: CONTENT_VERSION, ...(q.relationIdentityFilters === "1" ? { relationIdentityFilters: true } : {}) };
  });

  app.post<{ Params: { workspaceId: string } }>("/:workspaceId/push", { bodyLimit: 64 * 1024 * 1024 }, async (req) => {
    const user = requireUser(req);
    requireWorkspaceRole(app.db, user.id, req.params.workspaceId, EDITORS);
    const input = parseBody(pushInput, req.body);
    const changes = input.changes as SyncChange[];
    refuseOutdated(req.params.workspaceId, changes, readContentVersion(input.contentVersion));
    const applied = await applyChanges(app.db, app.collab, req.params.workspaceId, input.peer, changes, {
      dataDir: app.config.dataDir,
      pusher: user.id,
      nameAhead,
      relationIdentityFilters: input.relationIdentityFilters === true,
      // The line that the page's own route writes. Each deleted page comes with a change of its own, also one below another.
      onPagesDeleted: (deleted) => {
        app.db.transaction(() => {
          for (const p of deleted) audit(app.db, req, { action: "page.deleted", target: { type: "page", id: p.id, label: p.title }, details: { pages: 1 } });
        });
      },
    });
    if (changes.some((c) => c.entity === "attachment" && !c.deleted)) app.extractor.wake();
    return { applied, seq: currentSeq(app.db) };
  });

  // The file of an attachment added on the computer. It waits for this person's next push to this space, which adds the attachment.
  app.put<{ Params: { workspaceId: string; id: string }; Body: Buffer }>("/:workspaceId/attachments/:id", async (req) => {
    const user = requireUser(req);
    const { workspaceId, id } = req.params;
    requireWorkspaceRole(app.db, user.id, workspaceId, EDITORS);
    if (!isAttachmentId(id)) throw new HttpError(400, "invalid_id", "Invalid id");
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, "no_file", t("error.noFile"));
    await keepFileAhead(app.db, fileStore(app.config.dataDir), { space: workspaceId, person: user.id }, id, nameAhead, req.body);
    return { ok: true };
  });
};
