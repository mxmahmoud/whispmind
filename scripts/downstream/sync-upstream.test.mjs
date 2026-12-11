import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { planRelease, guardPaths, ciDisposition, mergeCandidate, nextReview, verifyCandidatePaths } from "./sync-upstream.mjs";

const old = "a".repeat(40);
const next = "b".repeat(40);
const baseline = { stable_tag: "v4.3.1", stable_revision: old };
const release = (tag = "v4.3.2") => ({ tag_name: tag, draft: false, prerelease: false });

test("stable release planning rejects invalid, moved and older tags", () => {
  assert.deepEqual(planRelease(baseline, release("v4.3.1"), old), { kind: "current" });
  assert.deepEqual(planRelease(baseline, release(), next), { kind: "new", tag: "v4.3.2", revision: next, branch: "sync/upstream-v4.3.2" });
  for (const r of [{ ...release(), prerelease: true }, { ...release(), draft: true }, release("develop"), release("v4.2.9"), release("v4.3.2-rc.1")]) {
    assert.throws(() => planRelease(baseline, r, next));
  }
  assert.throws(() => planRelease(baseline, release("v4.3.1"), next));
  assert.throws(() => planRelease(baseline, release(), "not-a-sha"));
});

test("downstream delivery and governance paths cannot be changed by automatic integration", () => {
  assert.doesNotThrow(() => guardPaths(["apps/web/src/App.tsx", "pnpm-lock.yaml"]));
  for (const file of [".github/workflows/ci.yml", ".github/actions/apt-install/action.yml", "docker/Dockerfile", "AGENTS.md", "docs/downstream/security-review.json", "scripts/downstream/sync-upstream.mjs", "LICENSE"]) {
    assert.throws(() => guardPaths([file]));
  }
});

test("existing candidates may change only the two generated metadata files among protected paths", () => {
  assert.doesNotThrow(() => verifyCandidatePaths(["docs/downstream/baseline.json", "docs/downstream/security-review.json", "apps/server/src/mcp.ts"]));
  for (const file of [".github/workflows/ci.yml", "docker/Dockerfile", "scripts/downstream/sync-upstream.mjs", "docs/downstream/RELEASE.md"]) {
    assert.throws(() => verifyCandidatePaths([file, "docs/downstream/baseline.json"]));
  }
});

test("CI dispatch is idempotent and failures require review rather than blind retry", () => {
  assert.equal(ciDisposition([], next), "dispatch");
  assert.equal(ciDisposition([{ head_sha: next, name: "CI", event: "pull_request", status: "waiting" }], next), "dispatch");
  assert.equal(ciDisposition([{ head_sha: next, name: "CI", event: "pull_request", status: "completed", conclusion: "action_required" }], next), "dispatch");
  assert.equal(ciDisposition([{ head_sha: next, name: "CI", event: "pull_request", status: "waiting" }, { head_sha: next, name: "CI", event: "workflow_dispatch", status: "completed", conclusion: "success" }], next), "passed");
  assert.equal(ciDisposition([{ head_sha: old, name: "CI", event: "workflow_dispatch", status: "completed", conclusion: "success" }], next), "dispatch");
  assert.equal(ciDisposition([{ head_sha: next, name: "CI", event: "workflow_dispatch", status: "in_progress" }], next), "pending");
  assert.equal(ciDisposition([{ head_sha: next, name: "CI", event: "workflow_dispatch", status: "completed", conclusion: "failure" }], next), "failed");
  assert.equal(ciDisposition([{ head_sha: next, name: "CI", event: "workflow_dispatch", status: "completed", conclusion: "success" }], next), "passed");
});

test("new upstream releases invalidate earlier publication approval", () => {
  const review = nextReview({ status: "approved", blockers: [], native_policy: { evidence: 'reviewed' } }, release().tag_name);
  assert.equal(review.status, "open");
  assert.equal(review.native_policy.evidence, 'reviewed');
  assert.ok(review.blockers.length);
  assert.ok(nextReview({ status: "open", blockers: ["existing"] }, "v4.3.2").blockers.includes("existing"));
});

test("real Git merge preserves both histories and stops on conflicts or protected changes", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "nootion-sync-test-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const write = (name, value) => { mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); writeFileSync(path.join(dir, name), value); };
  const commit = (message) => { git("add", "."); git("commit", "-m", message); return git("rev-parse", "HEAD"); };
  try {
    git("init", "-b", "develop"); git("config", "user.name", "Synthetic"); git("config", "user.email", "synthetic@example.org");
    write("app.txt", "base\n"); const start = commit("base");
    write("downstream.txt", "local\n"); const local = commit("local");
    git("switch", "-c", "upstream", start); write("upstream.txt", "upstream\n"); const compatible = commit("upstream");
    git("switch", "develop");
    mergeCandidate(git, compatible);
    git("commit", "-m", "integrate");
    assert.equal(git("rev-parse", "HEAD^1"), local);
    assert.equal(git("rev-parse", "HEAD^2"), compatible);
    git("switch", "-c", "conflict", local); write("app.txt", "local change\n"); commit("local conflict");
    git("switch", "-c", "upstream-conflict", start); write("app.txt", "upstream change\n"); const conflict = commit("upstream conflict");
    git("switch", "conflict");
    const before = git("rev-parse", "HEAD");
    assert.throws(() => mergeCandidate(git, conflict), /conflict/i);
    assert.equal(git("rev-parse", "HEAD"), before);
    assert.equal(git("status", "--porcelain"), "");
    git("switch", "-c", "upstream-protected", compatible); write(".github/workflows/ci.yml", "unsafe\n"); const protectedCommit = commit("protected change");
    git("switch", "develop");
    assert.throws(() => mergeCandidate(git, protectedCommit), /protected/i);
    assert.equal(git("status", "--porcelain"), "");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
