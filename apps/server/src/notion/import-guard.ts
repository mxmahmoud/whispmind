import { and, eq } from "drizzle-orm";
import type * as Y from "yjs";
import { atLeast } from "@whispmind/shared";
import { encodeContent, editContent, setProsemirrorJSON, type Collab, type ProseMirrorNode } from "../collab.js";
import type { Db } from "../db/index.js";
import { notionLinks, pages, users } from "../db/schema.js";
import { CAN_CREATE_ROOT_PAGES, getPageRole, getWorkspaceRole } from "../permissions.js";
import {
  decideImportMutation,
  importFingerprint,
  type ImportConflictReason,
  type ImportPageProvenance,
  type ImportUnitState,
} from "./provenance.js";

type Page = typeof pages.$inferSelect;
type Unit = "metadata" | "cells" | "content";

export interface ImportTarget {
  key: string;
  id: string;
  title: string;
  parentId: string | null;
  kind: Page["kind"];
  isNew: boolean;
}

export class ImportWriteConflict extends Error {
  constructor(readonly reason: ImportConflictReason) {
    super(reason);
  }
}

export const metadataFingerprint = (page: Page) =>
  importFingerprint({ title: page.title, icon: page.icon, description: page.description, cover: page.cover, coverPosition: page.coverPosition });

const pending = (baseline: string): ImportUnitState => ({ status: "pending", baseline });
export const complete = (baseline: string, sourceRevision: string): ImportUnitState => ({ status: "complete", baseline, sourceRevision });

/** The importer is a background writer, not an authorization boundary. Reuse native permission and lock checks
 * for every actual target, including after network/file work. Durable identities must not be rebound. */
export class ImportGuard {
  constructor(
    readonly db: Db,
    readonly collab: Collab,
    readonly workspaceId: string,
    readonly userId: string,
    readonly refresh: boolean,
  ) {}

  link(key: string) {
    return this.db.select().from(notionLinks).where(and(eq(notionLinks.workspaceId, this.workspaceId), eq(notionLinks.notionId, key))).get();
  }

  page(id: string) {
    return this.db.select().from(pages).where(eq(pages.id, id)).get();
  }

  workspaceAllowed() {
    const user = this.db.select({ disabled: users.disabled }).from(users).where(eq(users.id, this.userId)).get();
    const role = getWorkspaceRole(this.db, this.userId, this.workspaceId);
    return !!user && !user.disabled && !!role && CAN_CREATE_ROOT_PAGES.includes(role);
  }

  canCreate(parentId: string | null, kind: Page["kind"]) {
    if (!this.workspaceAllowed()) return false;
    if (!parentId) return kind !== "row" && kind !== "block";
    const parent = this.page(parentId);
    return !!parent && parent.workspaceId === this.workspaceId && !parent.deletedAt &&
      (kind === "row" ? parent.kind === "database" : parent.kind !== "database") &&
      // A native database lock protects schema/views, not its row values.
      (kind === "row" || !parent.locked) && atLeast(getPageRole(this.db, this.userId, parentId), "editor");
  }

  reason(target: ImportTarget, write = true): "unavailable" | "moved" | "locked" | null {
    const link = this.link(target.key);
    const page = this.page(target.id);
    if (!link || link.pageId !== target.id || !page || page.deletedAt || !this.workspaceAllowed()) return "unavailable";
    if (page.workspaceId !== this.workspaceId || page.parentId !== target.parentId || page.kind !== target.kind) return "moved";
    const p = link.provenance;
    if (p && (p.version !== 1 || p.parentId !== page.parentId || p.kind !== page.kind)) return "moved";
    if (!atLeast(getPageRole(this.db, this.userId, target.id), write ? "editor" : "viewer")) return "unavailable";
    return write && page.locked ? "locked" : null;
  }

  fingerprint(page: Page, unit: Unit): string {
    if (unit === "metadata") return metadataFingerprint(page);
    if (unit === "cells") return importFingerprint(page.props ?? {});
    const live = this.collab.documents.get(page.id);
    const state = live ? encodeContent(live).state : page.contentState;
    return importFingerprint(state?.toString("base64") ?? null);
  }

  canInitialize(page: Page) {
    return page.contentState === null && page.contentJson === null && !this.collab.documents.has(page.id);
  }

  initial(page: Page): ImportPageProvenance {
    return {
      version: 1,
      parentId: page.parentId,
      kind: page.kind,
      metadata: pending(this.fingerprint(page, "metadata")),
      ...(page.kind === "row" ? { cells: pending(this.fingerprint(page, "cells")) } : {}),
      ...(page.kind !== "database" ? { content: pending(this.fingerprint(page, "content")) } : {}),
    };
  }

  decision(target: ImportTarget, unit: Unit, sourceRevision: string, sourceComplete = true) {
    const reason = this.reason(target);
    const page = this.page(target.id);
    const link = this.link(target.key);
    return decideImportMutation({
      target: reason || !page || !link
        ? { status: "blocked", reason: reason ?? "unavailable" }
        : { status: "existing", state: link.provenance?.[unit] ?? null, current: this.fingerprint(page, unit), legacyRevision: link.provenance ? null : link.notionEditedAt },
      sourceRevision,
      sourceComplete,
      refresh: this.refresh,
      mode: unit === "content" ? "collaborative" : "transactional",
      canInitializeContent: !!page && this.canInitialize(page),
    });
  }

  ensure(target: ImportTarget, unit: Unit, revision: string) {
    const decision = this.decision(target, unit, revision);
    if (decision.action !== "apply") throw new ImportWriteConflict(decision.action === "conflict" ? decision.reason : "interrupted");
  }

  setProvenance(target: ImportTarget, change: (p: ImportPageProvenance) => ImportPageProvenance) {
    const link = this.link(target.key);
    if (!link?.provenance || link.pageId !== target.id || link.provenance.version !== 1) throw new ImportWriteConflict("legacy");
    this.db.update(notionLinks).set({ provenance: change(link.provenance) })
      .where(and(eq(notionLinks.workspaceId, this.workspaceId), eq(notionLinks.notionId, target.key))).run();
  }

  /** All SQL changes and their baseline share the same synchronous SQLite transaction. A partial unit retains
   * only its proven post-write local precondition, not a successfully imported remote revision. */
  commit(target: ImportTarget, unit: "metadata" | "cells", revision: string, mutate: () => void, finished = true) {
    return this.db.transaction(() => {
      this.ensure(target, unit, revision);
      const before = this.fingerprint(this.page(target.id)!, unit);
      mutate();
      const after = this.fingerprint(this.page(target.id)!, unit);
      this.setProvenance(target, (p) => ({ ...p, [unit]: finished ? complete(after, revision) : pending(after) }));
      return before !== after;
    });
  }

  /** Never replace existing Yjs state, even if its fingerprint matches. A fresh uninitialized document can
   * be populated without deleting any collaborative structures. Recheck inside the actual edit callback. */
  async initializeContent(target: ImportTarget, revision: string, content: ProseMirrorNode, validate: () => void = () => {}) {
    this.ensure(target, "content", revision);
    let result: string | undefined;
    const initialize = (doc: Y.Doc) => {
      this.ensure(target, "content", revision);
      const state = encodeContent(doc).state;
      if (state.length !== 2 || state[0] !== 0 || state[1] !== 0) throw new ImportWriteConflict("collaborative_replacement");
      validate();
      setProsemirrorJSON(doc, content);
      result = importFingerprint(encodeContent(doc).state.toString("base64"));
    };
    await editContent(this.collab, this.db, target.id, initialize, this.userId);
    this.db.transaction(() => {
      const reason = this.reason(target);
      const page = this.page(target.id);
      if (reason || !page || !result || this.fingerprint(page, "content") !== result) throw new ImportWriteConflict(reason ?? "interrupted");
      // A crash between the native content write and this transaction leaves pending provenance. The next
      // attempt cannot adopt the resulting document as a baseline, and will preserve it instead.
      this.setProvenance(target, (p) => ({ ...p, content: complete(result!, revision) }));
    });
  }
}
