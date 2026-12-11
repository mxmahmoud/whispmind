# Bulk receipt lifecycle

Scope: [#64](https://github.com/borotj/Nootion/issues/64), native single-instance Nootion. No additional installation or launch configuration.

## Identity and replay

Discover the authenticated V2 bulk contract before a new workload or resume. Issue server-generated identities for new intents, bound to principal, database, operation kind and update row. The in-memory signer changes at boot and at most every 24 running hours. A retired or unknown identity cannot reserve; absent legacy UUIDs are refused. SQLite serializes the existing-receipt lookup, capacity check and durable reservation before side effects. Exact retained replay rechecks native permissions and request digest. Pending reserved/core receipts are indeterminate, never automatically repeated.

Keep exact request and identity in the caller's journal before dispatch. Retry only that identity; a new identity is not a retry. An unused active identity can reserve on dispatch, so replay is not read-only status discovery; use the read-only receipt status route instead. A missing receipt does not prove nonexecution. Reconcile or quarantine uncertain intent; cooperate with prior writers before resuming. No semantic deduplication across different identities, distributed writer lease or external exactly-once guarantee.

## Retention and maintenance

Automatic native migration 0052 preserves existing receipts. Terminal receipts have a deadline in credited server-running time, not a calendar SLA. The SQLite watermark advances from the boot's persisted anchor plus monotonic elapsed time; periodic/transactional checkpoints may conservatively lose uncommitted credit on crash. Existing deadlines (including older prepared floors) are never shortened; legacy terminal receipts without resolution provenance receive a full interval at initialization. Keep the existing time basis for compatibility with already migrated data.

Optional `BULK_RECEIPT_RETENTION_DAYS` defaults to 90 (1–3650); changes apply to future terminal resolutions. Limits are 10,000 per principal/database and 100,000 per instance. Unresolved receipts have no deadline. Scope preview reports the caller/database only; native admin session preview reports aggregate instance counts. Invalid receipt state or authority closes new bulk admission and maintenance, not ordinary application startup. Native authorized retained replay remains distinct from new admission.

Optional `BULK_RECEIPT_MAINTENANCE=true` enables manual native admin-session compaction, disabled by default. Confirmation removes at most 250 eligible terminal receipts from retired generations, with atomic native audit. No automatic deletion or VACUUM. Unresolved saturation refuses new admission. An admin with native editor access may explicitly close a prior stopped-boot pending receipt with a reason and acknowledgement of uncertainty and stopped execution; audit and terminal deadline are atomic. Closure is not proof of success and does not repeat effects.

## Deployment and recovery

Use standard Docker, local or desktop launch and native automatic migrations. No additional files, mounts, required environment variables or manual lock cleanup. Existing installation data, secrets and standard configuration are reused. Run one native server per data directory; concurrent server processes and live database replacement are unsupported. A normal or abrupt restart needs no receipt-specific procedure.

Back up and restore consistently under normal [deployment guidance](../DEPLOYMENT.md), preserving the database, attachments and relevant secrets. Stop writers before replacement; reconcile outstanding client intents against authoritative data and journals before resuming bulk writes. A restored copy can forget later receipts; a fresh signer refuses absent old identities, but cannot detect arbitrary rollback or undo external effects. Avoid downgrading to a V1-admission-capable binary with unresolved intents or newly issued V2 operations; native bulk clients must not dispatch until compatible discovery and reconciliation. Prefer forward repair. No special restore command or global application hold.

## Qualification

Default CI exercises the actual container entrypoint/command, native upgrade and restart. Compact behavioral tests cover admission, replay, authorization, bounds, retention and audited maintenance. The existing opt-in `pnpm build` then `pnpm --filter @nootion/server qualify:receipts` exercises disposable 10k/100k capacity fixtures and native local/desktop startup; the receipt-qualification PR label runs it outside required CI. Never target shared data for destructive tests.
