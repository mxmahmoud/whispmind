import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const baseline = "ee192501bc35b552d07fff756bcb9bdf530d3135";
const git = (args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
const hasBaseline = spawnSync("git", ["cat-file", "-e", baseline + "^{commit}"], { cwd: root }).status === 0;

// The baseline is a commit of the fork's history (a SHA-1 repository). This repository uses SHA-256
// object names and imported the code as snapshots, so the baseline is never present here and the
// comparison is skipped; it runs where that history is available.
it.skipIf(!hasBaseline)("compares the original importer and candidate on the same synthetic source", () => {
  expect(hasBaseline, "Full Git history is required for the fidelity comparison in CI").toBe(true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-baseline-"));
  try {
    // The freeze covers the import code, not its libraries: the baseline runs on its own frozen
    // lockfile, so reviewed dependency updates (downstream or upstream) never alter the reference.
    const archive = path.join(dir, "source.tar");
    git(["archive", "--format=tar", "--output=" + archive, baseline, "apps/server", "packages/shared", "tsconfig.base.json", "package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml"]);
    execFileSync("tar", ["-xf", archive, "-C", dir]);
    execFileSync("pnpm", ["install", "--frozen-lockfile", "--prefer-offline", "--filter", "@nootion/server..."], { cwd: dir, stdio: "pipe", timeout: 60_000 });
    // Only synthetic fixture/probe code is common. The baseline app, helpers, shared runtime
    // and SQL migrations are taken unchanged from the pinned Git object.
    for (const name of ["notion-fake.ts", "notion-view-fixture.ts", "notion-fidelity-probe.ts"]) {
      fs.copyFileSync(path.join(root, "apps/server/test", name), path.join(dir, "apps/server/test", name));
    }
    const run = (checkout: string) => {
      const result = spawnSync(process.execPath, ["--import", "tsx", "test/notion-fidelity-probe.ts"], {
        cwd: path.join(checkout, "apps/server"), encoding: "utf8", timeout: 40_000,
        env: { ...process.env, NODE_ENV: "test" },
      });
      expect(result.status, result.error?.message ?? result.stderr + result.stdout).toBe(0);
      const line = result.stdout.split("\n").find(l => l.startsWith("NOTION_FIDELITY "));
      expect(line, result.stdout).toBeDefined();
      return JSON.parse(line!.slice("NOTION_FIDELITY ".length));
    };
    const original = run(dir);
    const candidate = run(root);
    expect(original.versions).toEqual(["2022-06-28"]);
    expect(candidate.versions).toEqual(["2026-03-11"]);
    expect(original.sourceDatabases).toBe(1);
    expect(candidate.sourceDatabases).toBe(1);
    expect(candidate.duplicateLinkedDatabases).toBe(0);
    expect(original.rows).toHaveLength(5);
    expect(candidate.rows).toEqual(original.rows);
    expect(candidate.structure).toEqual(original.structure);
    expect(candidate.schemas).toEqual(original.schemas);
    expect(candidate.values).toEqual(original.values);
    expect(candidate.fileEvidence).toEqual(original.fileEvidence);
    // A real linked block is the intended addition; callouts, mention labels/marks/destinations
    // and all other existing native node types must remain stable.
    expect(candidate.contentEvidence.map(({ blocks: _blocks, ...entry }: Record<string, unknown>) => entry))
      .toEqual(original.contentEvidence.map(({ blocks: _blocks, ...entry }: Record<string, unknown>) => entry));
    const priorHome = original.contentEvidence.find((entry: { page: string }) => entry.page === "Home");
    const nextHome = candidate.contentEvidence.find((entry: { page: string }) => entry.page === "Home");
    expect(nextHome.blocks).toEqual({ ...priorHome.blocks, databaseBlock: priorHome.blocks.databaseBlock + 1 });
    expect(candidate.contentEvidence.filter((entry: { page: string }) => entry.page !== "Home"))
      .toEqual(original.contentEvidence.filter((entry: { page: string }) => entry.page !== "Home"));
    expect(candidate.fileEvidence.some((entry: { name: string }) => entry.name === "fixture.png")).toBe(true);
    expect(candidate.fileEvidence.some((entry: { name: string }) => entry.name === "external.png")).toBe(false);
    expect(original.ordinary).toHaveLength(1);
    expect(original.linked).toEqual([]);
    expect(candidate.ordinary).toEqual([
      { name: "Imported data (local table)", type: "table" },
      { name: "Scored tasks", type: "table" },
      { name: "Mixed ordinary table", type: "table" },
    ]);
    expect(candidate.linked).toEqual([
      { name: "Mixed conditions", type: "gallery" },
      { name: "Schedule", type: "calendar" },
      { name: "Mixed linked table", type: "table" },
    ]);
    console.log("NOTION_FIDELITY_COMPARISON " + JSON.stringify({ baseline, original, candidate }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 100_000);
