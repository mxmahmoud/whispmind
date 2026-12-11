import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db, DbLike } from "./db/index.js";
import { auditEvents, bulkReceiptState, bulkRowReceipts } from "./db/schema.js";
import { HttpError } from "./http.js";
import { timeOrderedId } from "./audit.js";
import { MAX_BULK_ROWS } from "./bulk-row-contract.js";

export const RECEIPT_LIMIT = 100_000;
export const SCOPED_RECEIPT_LIMIT = 10_000;
export const MAINTENANCE_BATCH = 250;
export const ADMISSION_MS = 86_400_000;
export const V2_ID = /^v2\.[0-9a-f]{32}\.[0-9a-f]{32}\.[0-9a-f]{64}(?![\s\S])/;
export type Target = { kind: "create" } | { kind: "update"; rowId: string };
export type Scope = { userId: string; databaseId: string };
type Key = Scope & { operationId: string };
type Terminal = "committed" | "conflict" | "closed_unknown";
type State = typeof bulkReceiptState.$inferSelect;
const stateId = 1;
const random = () => randomBytes(16).toString("hex");
const safe = (n: number) => Number.isSafeInteger(n) && n >= 0;
const closed = () => new HttpError(409, "bulk_admission_closed", "Bulk admission is closed.");
const retired = () => new HttpError(409, "operation_identity_retired", "Operation identity is not admissible; reconcile any earlier attempt.");
const invalid = () => new HttpError(409, "invalid_operation_identity", "Operation identity is not valid for this request.");
const keyWhere = (key: Key) => and(eq(bulkRowReceipts.userId, key.userId), eq(bulkRowReceipts.databaseId, key.databaseId), eq(bulkRowReceipts.operationId, key.operationId));
const stateWhere = eq(bulkReceiptState.id, stateId);
const terminal = sql`${bulkRowReceipts.phase} in ('committed','conflict','closed_unknown')`;

export const receiptContract = (admissionMode: "v2_only" | "closed") => ({
  contractVersion: 2, admissionMode, legacyReplay: "retained_only", identityFormat: "server_issued_v2", maxItems: MAX_BULK_ROWS,
} as const);

/** Native single-instance server. SQLite serializes reservations; the signer stays in memory. */
export class BulkLifecycle {
  private secret: Buffer = randomBytes(32);
  private generation = random();
  readonly bootId = random();
  private readonly origin: number;
  private lastSample: number;
  private generationStart: number;
  private readonly anchor: number;
  private readonly policyVersion: number;
  private readonly duration: number;
  private faulted = false;
  private draining = false;

  constructor(private readonly db: Db, readonly retentionDays = 90, readonly maintenanceEnabled = false,
    private readonly monotonic: () => number = () => performance.now()) {
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) throw new Error("Invalid receipt retention policy");
    this.duration = retentionDays * ADMISSION_MS;
    this.origin = this.lastSample = this.generationStart = monotonic();
    if (!Number.isFinite(this.origin) || this.origin < 0) throw new Error("Invalid receipt clock");
    const initial = db.transaction(tx => {
      const row = this.readState(tx);
      if (!safe(row.watermark) || !safe(row.policyVersion) || (row.policyVersion === 0 && (row.watermark !== 0 || row.bootId !== null || row.generation !== null))
          || (row.policyVersion > 0 && (!row.bootId || !row.generation || !Number.isInteger(row.retentionDays) || row.retentionDays! < 1 || row.retentionDays! > 3650))) {
        throw new Error("Invalid receipt lifecycle state");
      }
      const policyVersion = row.policyVersion + Number(row.retentionDays !== retentionDays);
      if (!safe(policyVersion) || !safe(row.watermark + this.duration)) throw new Error("Receipt clock overflow");
      // The additive migration cannot know when legacy terminal receipts resolved.
      if (row.policyVersion === 0) {
        // Keep any longer deadline already persisted by an earlier version.
        const floor = row.watermark + this.duration;
        const bad = tx.get<{ n: number }>(sql`select count(*) as n from bulk_row_receipts where phase in ('committed','conflict','closed_unknown') and
          (identity_version!=1 or resolved_at is not null or policy_version is not null
           or (deadline is not null and (typeof(deadline)!='integer' or deadline<0 or deadline>9007199254740991)))`);
        if (bad?.n) throw new Error("Invalid legacy receipt retention");
        tx.update(bulkRowReceipts).set({ resolvedAt: row.watermark,
          deadline: sql`max(coalesce(${bulkRowReceipts.deadline}, 0), ${floor})`, policyVersion })
          .where(and(terminal, eq(bulkRowReceipts.identityVersion, 1))).run();
      }
      this.checkReceipts(tx, row.watermark);
      tx.update(bulkReceiptState).set({ bootId: this.bootId, generation: this.generation, retentionDays, policyVersion }).where(stateWhere).run();
      return { watermark: row.watermark, policyVersion };
    }, { behavior: "immediate" });
    this.anchor = initial.watermark;
    this.policyVersion = initial.policyVersion;
  }

  private readState(tx: DbLike): State {
    const row = tx.select().from(bulkReceiptState).where(stateWhere).get();
    if (!row) throw new Error("Missing receipt lifecycle state");
    return row;
  }

  private checkReceipts(tx: DbLike, watermark: number) {
    // At most the existing receipt cap; a malformed row disables destructive maintenance.
    const bad = tx.get<{ n: number }>(sql`select count(*) as n from bulk_row_receipts where
      identity_version not in (1,2) or (identity_version=1 and generation is not null)
      or (identity_version=2 and (generation is null or boot_id is null or length(generation)!=32
        or length(boot_id)!=32 or length(operation_id)!=133 or substr(operation_id,1,3)!='v2.'
        or substr(operation_id,4,32)!=generation or substr(operation_id,36,1)!='.' or substr(operation_id,69,1)!='.'))
      or phase not in ('reserved','core','committed','conflict','closed_unknown')
      or (phase in ('reserved','core') and (resolved_at is not null or deadline is not null or policy_version is not null))
      or (phase in ('committed','conflict','closed_unknown') and
        (typeof(resolved_at)!='integer' or typeof(deadline)!='integer' or typeof(policy_version)!='integer'
          or resolved_at<0 or resolved_at>${watermark} or deadline<resolved_at or deadline>9007199254740991 or policy_version<1))
      or (phase='committed' and historical_revision is null)`);
    if (bad?.n) throw new Error("Invalid receipt lifecycle metadata");
  }

  private clock(tx: DbLike, persist: boolean) {
    if (this.faulted) throw closed();
    try {
      const sample = this.monotonic();
      if (!Number.isFinite(sample) || sample < this.lastSample) throw new Error("Receipt clock regression");
      this.lastSample = sample; // Even a rolled-back checkpoint cannot hide a clock regression.
      const candidate = this.anchor + Math.floor(sample - this.origin);
      const row = this.readState(tx);
      if (!safe(candidate) || !safe(row.watermark) || row.watermark < this.anchor || row.watermark > candidate
          || row.generation !== this.generation || row.bootId !== this.bootId || row.policyVersion !== this.policyVersion || row.retentionDays !== this.retentionDays) {
        throw new Error("Receipt authority or clock mismatch");
      }
      if (persist && candidate !== row.watermark) tx.update(bulkReceiptState).set({ watermark: candidate }).where(stateWhere).run();
      return { watermark: candidate, sample };
    } catch {
      this.faulted = true;
      throw closed();
    }
  }

  private rotateIfDue() {
    const next = this.db.transaction(tx => {
      const { sample } = this.clock(tx, true);
      if (sample - this.generationStart < ADMISSION_MS) return undefined;
      const authority = { generation: random(), secret: randomBytes(32), start: sample };
      tx.update(bulkReceiptState).set({ generation: authority.generation }).where(stateWhere).run();
      return authority;
    }, { behavior: "immediate" });
    if (next) {
      this.secret.fill(0);
      this.generation = next.generation;
      this.secret = next.secret;
      this.generationStart = next.start;
    }
  }

  checkpoint() { if (!this.draining) this.rotateIfDue(); }
  stopAdmission() { this.draining = true; }
  close() { this.faulted = true; this.secret.fill(0); }

  contract() {
    try {
      this.clock(this.db, false);
      return receiptContract(this.draining ? "closed" : "v2_only");
    } catch { return receiptContract("closed"); }
  }

  private mac(generation: string, nonce: string, scope: Scope, target: Target) {
    // "nootion-bulk-v2": kept from Nootion, part of the MAC of receipts already issued; never rename.
    return createHmac("sha256", this.secret).update(JSON.stringify(["nootion-bulk-v2", generation, nonce,
      scope.userId, scope.databaseId, target.kind, target.kind === "update" ? target.rowId : null])).digest("hex");
  }

  issue(scope: Scope, targets: Target[]) {
    if (this.draining) throw closed();
    if (!targets.length || targets.length > MAX_BULK_ROWS) throw new HttpError(400, "invalid_input", `Issue 1–${MAX_BULK_ROWS} operation identities.`);
    this.rotateIfDue();
    const { sample } = this.clock(this.db, false);
    if (sample - this.generationStart >= ADMISSION_MS) throw closed();
    const operationIds = targets.map(target => {
      const nonce = random();
      return ["v2", this.generation, nonce, this.mac(this.generation, nonce, scope, target)].join(".");
    });
    return { contractVersion: 2, operationIds, expiresInMs: Math.max(0, Math.floor(ADMISSION_MS - (sample - this.generationStart))) };
  }

  /** Called inside the same immediate transaction as absence check, capacity check and reservation. */
  admit(tx: DbLike, key: Key, target: Target) {
    if (this.draining) throw closed();
    if (!V2_ID.test(key.operationId)) throw new HttpError(409, "legacy_admission_closed", "New legacy operation identities are refused; reconcile any earlier attempt.");
    const [, generation, nonce, mac] = key.operationId.split(".") as [string, string, string, string];
    const { sample } = this.clock(tx, true);
    if (generation !== this.generation || sample - this.generationStart >= ADMISSION_MS) throw retired();
    const expected = this.mac(generation, nonce, key, target);
    if (!timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(expected, "hex"))) throw invalid();
    return { identityVersion: 2, generation, bootId: this.bootId };
  }

  resolve(tx: DbLike, key: Key, phase: Terminal, historicalRevision?: string) {
    const { watermark } = this.clock(tx, true);
    const deadline = watermark + this.duration;
    if (!safe(deadline)) { this.faulted = true; throw closed(); }
    const result = tx.update(bulkRowReceipts).set({ phase, resolvedAt: watermark, deadline, policyVersion: this.policyVersion,
      ...(historicalRevision === undefined ? {} : { historicalRevision }) })
      .where(and(keyWhere(key), sql`${bulkRowReceipts.phase} in ('reserved','core')`)).run();
    if (result.changes !== 1) throw new Error("Receipt resolution phase changed");
  }

  private eligible(watermark: number) {
    return and(terminal, sql`${bulkRowReceipts.deadline} <= ${watermark}`,
      sql`(${bulkRowReceipts.identityVersion}=1 or ${bulkRowReceipts.generation} <> ${this.generation})`);
  }

  preview(scope?: Scope) {
    const { watermark } = this.clock(this.db, false);
    const filter = scope ? and(eq(bulkRowReceipts.userId, scope.userId), eq(bulkRowReceipts.databaseId, scope.databaseId)) : undefined;
    const count = (where?: ReturnType<typeof and>) => this.db.select({ n: sql<number>`count(*)` }).from(bulkRowReceipts).where(and(filter, where)).get()!.n;
    const total = count();
    const limit = scope ? SCOPED_RECEIPT_LIMIT : RECEIPT_LIMIT;
    return { total, limit, available: Math.max(0, limit - total), watermark, maintenanceEnabled: this.maintenanceEnabled,
      committed: count(eq(bulkRowReceipts.phase, "committed")), conflict: count(eq(bulkRowReceipts.phase, "conflict")),
      reconciled: count(eq(bulkRowReceipts.phase, "closed_unknown")), reserved: count(eq(bulkRowReceipts.phase, "reserved")),
      core: count(eq(bulkRowReceipts.phase, "core")), active: count(eq(bulkRowReceipts.generation, this.generation)),
      reclaimable: count(this.eligible(watermark)), tombstones: 0 };
  }

  private audit(tx: DbLike, actorId: string, details: Record<string, unknown>) {
    // The usual best-effort audit helper cannot be used at a destructive boundary.
    tx.insert(auditEvents).values({ id: timeOrderedId(), actorId, action: "settings.changed", targetType: "settings",
      targetId: "bulk-receipts", details }).run();
  }

  compact(actorId: string) {
    if (this.draining) throw closed();
    if (!this.maintenanceEnabled) throw new HttpError(409, "receipt_maintenance_disabled", "Receipt maintenance is disabled.");
    this.rotateIfDue();
    return this.db.transaction(tx => {
      const { watermark } = this.clock(tx, true);
      try { this.checkReceipts(tx, watermark); } catch { this.faulted = true; throw closed(); }
      const eligible = this.eligible(watermark);
      const removed = tx.run(sql`delete from bulk_row_receipts where rowid in (
        select rowid from bulk_row_receipts where ${eligible}
        order by deadline, user_id, database_id, operation_id limit ${MAINTENANCE_BATCH}
      )`).changes;
      this.audit(tx, actorId, { operation: "receipt_compaction", removed, watermark, policyVersion: this.policyVersion });
      return { removed, watermark };
    }, { behavior: "immediate" });
  }

  closeUnknown(actorId: string, key: Key, reason: string) {
    if (this.draining) throw closed();
    return this.db.transaction(tx => {
      const receipt = tx.select().from(bulkRowReceipts).where(keyWhere(key)).get();
      if (!receipt || !["reserved", "core"].includes(receipt.phase) || receipt.bootId === this.bootId) {
        throw new HttpError(409, "receipt_closure_refused", "Receipt is not pending from a prior stopped boot.");
      }
      this.resolve(tx, key, "closed_unknown");
      this.audit(tx, actorId, { operation: "receipt_closed_unknown", reason, receiptRef: createHash("sha256").update(JSON.stringify([key.userId, key.databaseId, key.operationId])).digest("hex"), phase: receipt.phase });
      return { status: "indeterminate", code: "operation_reconciled_unknown", retryable: false } as const;
    }, { behavior: "immediate" });
  }
}
