// Explicit opt-in; never discovered by the default Vitest suite. All data is disposable.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import Database from "better-sqlite3";
import { BulkLifecycle, ADMISSION_MS } from "../src/bulk-lifecycle.js";
import { reserveReceipt, findReceipt } from "../src/bulk-row-receipts.js";
import { openDb } from "../src/db/index.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { setupAdmin } from "./helpers.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-receipt-qualification-"));
const target = { kind: "create" } as const;
const env = { ...process.env, APP_SECRET: "synthetic-qualification-secret", APP_URL: "http://127.0.0.1:3000", HOST: "127.0.0.1", PORT: "0", UPDATE_CHECK: "false", DEMO_PAGE: "false", BULK_RECEIPT_MAINTENANCE: "false", BULK_RECEIPT_RETENTION_DAYS: "90" };
const median = (a: number[]) => [...a].sort((a,b) => a-b)[Math.floor(a.length / 2)]!;
const time = (fn: () => void) => { const before = performance.now(); fn(); return performance.now() - before; };
const capacity = async (n: number) => {
  const dir = path.join(root, "capacity-" + n);
  fs.mkdirSync(dir);
  const filename = path.join(dir, "nootion.db");
  const db = openDb(filename);
  const app = await buildApp({ db, config: loadConfig({ ...env, DATA_DIR: dir }) });
  try {
    const admin = await setupAdmin(app);
    const actor = await admin.id();
    await app.close();
    app.bulkLifecycle!.close();
    let now = 0;
    const life = new BulkLifecycle(db, 1, true, () => now);
    const scope = { userId: "synthetic-000", databaseId: "synthetic-db" };
    const issue = () => life.issue(scope, [target]).operationIds[0]!;
    const generation = issue().split(".")[1]!;
    const state = db.$client.prepare("select watermark,policy_version from bulk_receipt_state where id=1").get() as { watermark: number; policy_version: number };
    // Seed old synthetic historical receipts with canonical-length IDs and real indexed schema, not business writes.
    const insert = db.$client.prepare("insert into bulk_row_receipts (user_id,database_id,operation_id,kind,row_id,digest,phase,historical_revision,identity_version,generation,boot_id,resolved_at,deadline,policy_version) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    const seedMs = time(() => db.$client.transaction(() => {
      for (let i=0;i<n;i++) {
        const pending = i % 20 === 0;
        const userId = "synthetic-" + String(Math.floor(i/10000)).padStart(3,"0");
        const id = ["v2",generation,i.toString(16).padStart(32,"0"),"0".repeat(64)].join(".");
        insert.run(userId,scope.databaseId,id,"create",randomUUID(),"a".repeat(64),pending?"reserved":"committed",pending?null:"b".repeat(64),2,generation,life.bootId,pending?null:state.watermark,pending?null:state.watermark+ADMISSION_MS,pending?null:state.policy_version);
      }
    })());
    const key = { ...scope, operationId: issue(), kind:"create" as const, rowId: randomUUID(), digest:"synthetic" };
    assert.throws(() => reserveReceipt(db,key,life), { code:"receipt_capacity" });
    if (n===100000) {
      const other = { userId:"synthetic-other", databaseId:scope.databaseId };
      const operationId = life.issue(other,[target]).operationIds[0]!;
      assert.throws(() => reserveReceipt(db,{...other,operationId,kind:"create",rowId:randomUUID(),digest:"synthetic"},life),{code:"receipt_capacity"});
    }
    const before = life.preview();
    assert.equal(before.total,n);
    assert.equal(before.reserved,n/20);
    const retiredKey = key.operationId;
    now = ADMISSION_MS;
    life.checkpoint();
    assert.throws(() => reserveReceipt(db,key,life),{code:"operation_identity_retired"});
    const previewMs = Array.from({length:10},()=>time(()=>{assert.equal(life.preview().reclaimable,n-n/20);life.preview(scope);}));
    // A competing SQLite transaction cannot interleave with admission. No second application authority is created.
    const competitor = new Database(filename);
    db.$client.pragma("busy_timeout = 0");
    const fresh = {...key,operationId:issue()};
    try {
      competitor.exec("BEGIN IMMEDIATE");
      assert.throws(()=>reserveReceipt(db,fresh,life),{code:"SQLITE_BUSY"});
      assert.equal(findReceipt(db,fresh),undefined);
    } finally { competitor.exec("ROLLBACK"); competitor.close(); }
    const batches = Array.from({length:10},()=>time(()=>assert.equal(life.compact(actor).removed,250)));
    assert.equal(life.preview().total,n-2500);
    assert.equal(life.preview().reserved,n/20);
    assert.equal(life.preview().reclaimable,n-n/20-2500);
    assert.equal(reserveReceipt(db,fresh,life).fresh,true);
    assert.throws(()=>reserveReceipt(db,{...fresh,operationId:retiredKey},life),{code:"operation_identity_retired"});
    db.$client.pragma("wal_checkpoint(TRUNCATE)");
    console.log("RECEIPT_CAPACITY " + JSON.stringify({n,seedMs,previewMedianMs:median(previewMs),batchMedianMs:median(batches),batchMaxMs:Math.max(...batches),samples:10,removed:2500,unresolved:n/20,dbBytes:fs.statSync(filename).size,node:process.version,platform:process.platform,arch:process.arch,sqlite:db.$client.prepare("select sqlite_version() as v").get()}));
  } finally { if (db.$client.open) db.$client.close(); }
};
const nativeStartup = async () => {
  const data = path.join(root, "native-data");
  const binary = path.resolve(import.meta.dirname, "../dist/index.js");
  // Retired offline commands must never enter normal startup or create the data directory.
  for (const command of ["--receipt-recovery-check", "--receipt-recovery-prepare", "unsupported"]) {
    const result = spawnSync(process.execPath, [binary, command], {
      env: { ...env, DATA_DIR: data }, encoding: "utf8", timeout: 5000, killSignal: "SIGKILL",
    });
    assert.equal(fs.existsSync(data), false, "Unsupported command touched the data directory");
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unsupported server command/);
  }
  console.log("RECEIPT_UNSUPPORTED_ARGUMENTS " + JSON.stringify({ retiredCommandsRefused: true, unknownArgumentRefused: true, dataDirectoryUntouched: true }));
  const desktopToken = randomUUID() + randomUUID();
  const boot = async (desktop: boolean, crash: boolean, verify: (url: string) => Promise<void>) => {
    const child = spawn(process.execPath, [binary], {
      env: { ...env, DATA_DIR: data, ...(desktop ? {
        WHISPMIND_DESKTOP_TOKEN: desktopToken, WHISPMIND_DESKTOP_USER: "Synthetic local user",
        WHISPMIND_DESKTOP_PARENT_PID: String(process.pid),
      } : {}) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const exited = once(child, "exit");
    let output = "";
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Native startup timed out: " + output.slice(-500))), 15000);
        child.stdout.on("data", chunk => {
          output += String(chunk);
          const match = output.match(/Server listening at (http:\/\/127\.0\.0\.1:\d+)/);
          if (match) { clearTimeout(timeout); resolve(match[1]!); }
        });
        child.stderr.on("data", chunk => { output += String(chunk); });
        child.once("exit", code => { clearTimeout(timeout); reject(new Error("Startup exit " + code + ": " + output.slice(-500))); });
      });
      const health = await fetch(url + "/api/health");
      assert.equal(health.status, 200);
      if (desktop) assert.equal((await health.json()).desktop, true);
      await verify(url);
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill(crash ? "SIGKILL" : "SIGTERM");
      const [code, signal] = await exited;
      assert.equal(crash ? signal : code, crash ? "SIGKILL" : 0);
    }
  };
  // Existing data is opened by the native desktop process with its ordinary ticket/session flow.
  await boot(false, false, async () => {});
  let firstUser: string | undefined;
  const signIn = async (url: string) => {
    const ticket = await fetch(url + "/api/desktop/ticket", { method: "POST", headers: { "x-whispmind-desktop-token": desktopToken } });
    assert.equal(ticket.status, 200);
    const session = await fetch(url + "/api/desktop/session?ticket=" + (await ticket.json()).ticket, { redirect: "manual" });
    assert.equal(session.status, 302);
    const cookie = session.headers.getSetCookie().find(value => value.startsWith("whispmind_session="))?.split(";")[0];
    assert.ok(cookie);
    const me = await fetch(url + "/api/auth/me", { headers: { cookie } });
    assert.equal(me.status, 200);
    const user = (await me.json()).user.id;
    if (firstUser === undefined) firstUser = user;
    else assert.equal(user, firstUser);
  };
  await boot(true, true, signIn);
  await boot(true, false, signIn);
  console.log("RECEIPT_NATIVE_STARTUP " + JSON.stringify({ local:true, desktopSession:true, abruptRestart:true, persistedAccount:true }));
};
try { await capacity(10000); await capacity(100000); await nativeStartup(); }
finally { fs.rmSync(root,{recursive:true,force:true}); }
