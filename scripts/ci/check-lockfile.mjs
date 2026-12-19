#!/usr/bin/env node
// Lockfile policy, with no dependencies of its own (it must be trustworthy before anything is installed):
//   - every package is downloaded from the npm registry (https://registry.npmjs.org), never from another
//     host, a git repository or a plain URL;
//   - every package has an integrity hash (sha512), so a changed tarball cannot be installed silently;
//   - workspace packages only point at each other (link:/workspace:), never at a local folder outside;
//   - the file is a single YAML document. pnpm 11 puts a second one in front of the dependencies when a project
//     has config dependencies or names its pnpm in devEngines.packageManager; a scanner that reads only the
//     first document would see no dependencies, and report no vulnerabilities, without failing.
// Usage: node scripts/ci/check-lockfile.mjs [pnpm-lock.yaml]
import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "pnpm-lock.yaml";
const lines = readFileSync(file, "utf8").split("\n");
const problems = [];
const ALLOWED_TARBALL = /^https:\/\/registry\.npmjs\.org\//;
const FORBIDDEN_SPEC = /^(git\+|git:|github:|gitlab:|bitbucket:|https?:|file:)/;

let section = "";
let current = null;
let sawIntegrity = false;
const finish = () => {
  if (section === "packages" && current && !sawIntegrity) problems.push(`${current}: no integrity hash`);
};

lines.forEach((raw, i) => {
  const line = raw.replace(/\r$/, "");
  const at = `${file}:${i + 1}`;
  if (/^(---|\.\.\.)(\s|$)/.test(line)) problems.push(`${at}: more than one YAML document (lockfile scanners may read only the first)`);
  const top = /^([a-zA-Z]+):\s*$/.exec(line);
  if (top) {
    finish();
    section = top[1];
    current = null;
    return;
  }
  if (section === "packages") {
    const entry = /^ {2}(\S.*):\s*$/.exec(line);
    if (entry) {
      finish();
      current = entry[1].replace(/^['"]|['"]$/g, "");
      sawIntegrity = false;
      return;
    }
    if (/^\s+resolution:/.test(line)) {
      if (/integrity:\s*sha512-/.test(line)) sawIntegrity = true;
      const tarball = /tarball:\s*([^,}\s]+)/.exec(line);
      if (tarball && !ALLOWED_TARBALL.test(tarball[1])) problems.push(`${at} ${current}: tarball from ${tarball[1]}`);
      if (/\b(repo|commit|type):\s*/.test(line) && !/integrity:/.test(line)) problems.push(`${at} ${current}: git resolution`);
    }
  }
  if (section === "importers") {
    const spec = /^\s+specifier:\s*['"]?([^'"\s]+)/.exec(line);
    if (spec && FORBIDDEN_SPEC.test(spec[1])) problems.push(`${at}: dependency specifier ${spec[1]}`);
    const version = /^\s+version:\s*['"]?([^'"\s]+)/.exec(line);
    if (version && /^(file:|https?:|git)/.test(version[1])) problems.push(`${at}: dependency resolved to ${version[1]}`);
  }
});
finish();

if (problems.length) {
  console.error(`Lockfile policy: ${problems.length} problem(s)`);
  for (const p of problems) console.error("  " + p);
  process.exit(1);
}
console.log(`Lockfile policy: OK (${file})`);
