import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const FORK = "borotj/Nootion";
const UPSTREAM = "btronquo/Nootion";
const BASELINE = "docs/downstream/baseline.json";
const REVIEW = "docs/downstream/security-review.json";
const shaPattern = /^[0-9a-f]{40}$/;
class SyncError extends Error {}

function stableVersion(tag) {
  const match = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.exec(tag ?? "");
  if (!match) throw new SyncError("Expected an ordinary stable semantic-version tag.");
  return match.slice(1).map(Number);
}

export function planRelease(baseline, release, revision) {
  const current = stableVersion(baseline.stable_tag);
  const incoming = stableVersion(release.tag_name);
  if (release.draft !== false || release.prerelease !== false || !shaPattern.test(revision) || !shaPattern.test(baseline.stable_revision)) {
    throw new SyncError("Invalid stable release metadata or immutable revision.");
  }
  const delta = incoming.findIndex((v, i) => v !== current[i]);
  if (delta === -1) {
    if (revision !== baseline.stable_revision) throw new SyncError("The recorded stable tag moved.");
    return { kind: "current" };
  }
  if (incoming[delta] < current[delta]) throw new SyncError("Upstream latest is older than the recorded stable release.");
  return { kind: "new", tag: release.tag_name, revision, branch: "sync/upstream-" + release.tag_name };
}

export function guardPaths(paths) {
  if (paths.some(p => /^(?:\.github\/|docker\/|docs\/downstream\/|scripts\/downstream\/|AGENTS\.md$|LICENSE(?:$|\.)|\.gitmodules$|\.gitattributes$)/.test(p))) {
    throw new SyncError("Upstream changes protected delivery, license or governance paths; review manually.");
  }
}

export function mergeCandidate(git, revision) {
  try {
    git("merge", "--no-ff", "--no-commit", revision);
  } catch {
    try { git("merge", "--abort"); } catch {}
    throw new SyncError("Upstream merge conflict; no automatic resolution or push.");
  }
  try {
    guardPaths(git("diff", "--cached", "--name-only", "--no-renames", "-z").split("\0").filter(Boolean));
  } catch (err) {
    try { git("merge", "--abort"); } catch {}
    throw err;
  }
}

export function ciDisposition(runs, revision) {
  // A PR opened by GITHUB_TOKEN may have an approval-required CI run.
  // Track our explicit dispatch instead of waiting indefinitely for that run.
  const run = runs.find(r => r.name === "CI" && r.head_sha === revision && r.event === "workflow_dispatch");
  if (!run) return "dispatch";
  if (run.status !== "completed") return "pending";
  return run.conclusion === "success" ? "passed" : "failed";
}

export function nextReview(review, tag) {
  const blocker = "Review runtime security and advisory coverage for upstream " + tag;
  return { ...review, status: "open", blockers: [...new Set([...(Array.isArray(review.blockers) ? review.blockers : []), blocker])] };
}

const command = (program, ...args) => execFileSync(program, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 }).trim();
const git = (...args) => command("git", "-c", "core.hooksPath=/dev/null", ...args);
const gh = (...args) => command("gh", ...args);
const api = (...args) => JSON.parse(gh("api", ...args));
const readJson = file => JSON.parse(readFileSync(file, "utf8"));
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
function ancestor(a, b) {
  try { git("merge-base", "--is-ancestor", a, b); return true; } catch { return false; }
}
function report(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + "\n");
  }
}

export function verifyCandidatePaths(paths) {
  guardPaths(paths.filter(p => p !== BASELINE && p !== REVIEW));
}

function verifyCandidate(plan, candidate, develop) {
  if (!shaPattern.test(candidate) || !ancestor(plan.revision, candidate)) throw new SyncError("Existing synchronization branch does not contain the resolved upstream revision.");
  if (!ancestor(develop, candidate)) throw new SyncError("Synchronization branch is behind develop; update it through a reviewed merge before revalidation.");
  const recorded = JSON.parse(git("show", candidate + ":" + BASELINE));
  const review = JSON.parse(git("show", candidate + ":" + REVIEW));
  if (recorded.stable_tag !== plan.tag || recorded.stable_revision !== plan.revision || review.status !== "open" || !Array.isArray(review.blockers) || !review.blockers.length) {
    throw new SyncError("Existing synchronization branch has incompatible baseline or review state.");
  }
  verifyCandidatePaths(git("diff", "--name-only", "--no-renames", "-z", develop, candidate).split("\0").filter(Boolean));
}

function discoverRelease(baseline) {
  const release = api("repos/" + UPSTREAM + "/releases/latest");
  stableVersion(release.tag_name);
  if (release.draft !== false || release.prerelease !== false) throw new SyncError("Latest release is not stable.");
  git("fetch", "--no-tags", "--no-recurse-submodules", "https://github.com/" + UPSTREAM + ".git", "refs/tags/" + release.tag_name);
  const revision = git("rev-parse", "FETCH_HEAD^{commit}");
  return { release, revision, plan: planRelease(baseline, release, revision) };
}

function synchronize() {
  if (process.env.GITHUB_REPOSITORY !== FORK || process.env.GITHUB_REF !== "refs/heads/develop" ||
      !["schedule", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME) ||
      (process.env.GITHUB_EVENT_NAME === "workflow_dispatch" && process.env.GITHUB_ACTOR !== process.env.GITHUB_REPOSITORY_OWNER)) {
    throw new SyncError("Synchronization may run only on the fork's trusted develop branch.");
  }
  const develop = git("rev-parse", "HEAD");
  if (develop !== process.env.GITHUB_SHA || git("status", "--porcelain")) throw new SyncError("Checkout is not the exact clean triggering revision.");
  let tag;
  try {
    const baseline = readJson(BASELINE);
    const discovered = discoverRelease(baseline);
    const { release, revision, plan } = discovered;
    tag = release.tag_name;
    if (plan.kind === "current") { report("No new stable upstream release: " + tag + " (" + revision + ")."); return; }
    if (!ancestor(baseline.stable_revision, develop) || !ancestor(baseline.stable_revision, revision)) throw new SyncError("Upstream stable history diverged from the recorded baseline.");

    const refs = git("ls-remote", "--heads", "origin", "refs/heads/" + plan.branch);
    let candidate;
    if (refs) {
      git("fetch", "--no-tags", "--no-recurse-submodules", "origin", "refs/heads/" + plan.branch);
      candidate = git("rev-parse", "FETCH_HEAD^{commit}");
      verifyCandidate(plan, candidate, develop);
    } else {
      git("switch", "-c", plan.branch);
      git("config", "user.name", "github-actions[bot]");
      git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com");
      mergeCandidate(git, revision);
      writeJson(BASELINE, { ...baseline, stable_tag: tag, stable_revision: revision });
      writeJson(REVIEW, nextReview(readJson(REVIEW), tag));
      git("add", "--", BASELINE, REVIEW);
      git("commit", "-m", "sync: integrate upstream " + tag);
      candidate = git("rev-parse", "HEAD");
      verifyCandidate(plan, candidate, develop);
      gh("auth", "setup-git");
      git("push", "origin", "HEAD:refs/heads/" + plan.branch);
    }

    const prs = api("--method", "GET", "repos/" + FORK + "/pulls", "-f", "state=all", "-f", "head=borotj:" + plan.branch, "-f", "base=develop", "-f", "per_page=100");
    let pr = prs.find(p => p.state === "open");
    if (!pr) {
      if (prs.length) throw new SyncError("An earlier synchronization PR was closed; review before recreating.");
      pr = api("--method", "POST", "repos/" + FORK + "/pulls", "-f", "title=sync: upstream " + tag, "-f", "head=" + plan.branch, "-f", "base=develop", "-f",
        "body=Refs #6.\n\nStable upstream " + tag + " at " + revision + ". Review downstream compatibility and independent security evidence. No automatic merge or publication.");
    }
    if (pr.head.sha !== candidate || pr.base.ref !== "develop") throw new SyncError("Synchronization PR no longer matches the verified candidate.");
    report("Upstream candidate: " + tag + " / " + candidate + " / PR #" + pr.number + ".");
    const runs = api("--method", "GET", "repos/" + FORK + "/actions/workflows/ci.yml/runs", "-f", "head_sha=" + candidate, "-f", "per_page=100").workflow_runs;
    const state = ciDisposition(runs, candidate);
    if (state === "dispatch") {
      gh("workflow", "run", "ci.yml", "--repo", FORK, "--ref", plan.branch, "--field", "purpose=validate", "--field", "expected_sha=" + candidate);
      report("Requested read-only validation of the exact synchronization revision.");
    } else if (state === "failed") {
      throw new SyncError("Exact candidate CI failed; inspect the linked PR and correct the branch before revalidation.");
    } else {
      report("Exact candidate CI: " + state + ". Owner review and exact merge remain required; native delivery applies the reviewed security policy.");
    }
  } catch (err) {
    const message = err instanceof SyncError ? err.message : "Git or GitHub operation failed; inspect the workflow step and check repository permissions.";
    const title = "Upstream sync blocked: " + (tag ?? "release discovery");
    try {
      const open = JSON.parse(gh("issue", "list", "--repo", FORK, "--state", "open", "--limit", "200", "--json", "number,title"));
      if (!open.some(i => i.title === title)) gh("issue", "create", "--repo", FORK, "--title", title, "--body", "Refs #6.\n\n" + message + "\n\nWorkflow run: https://github.com/" + FORK + "/actions/runs/" + process.env.GITHUB_RUN_ID + "\n\nNo candidate publication was authorized.");
    } catch { report("Could not create an actionable issue; check repository permissions."); }
    report(message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "--check-release") {
    const { release, revision, plan } = discoverRelease(readJson(BASELINE));
    report("Read-only upstream discovery: " + release.tag_name + " (" + revision + "), " + plan.kind + ".");
  } else {
    synchronize();
  }
}
