// Prepares what the desktop app ships for its local mode ("On this computer"), before `tauri build` or `tauri dev`:
//   apps/desktop/local-server/        the server (built, with its production dependencies) and the web app
//   apps/desktop/src-tauri/binaries/  the Node binary that runs it, named for Tauri's externalBin (whispmind-node-<target triple>)
// Native modules (SQLite, argon2) are installed for the system this runs on: build each platform on its own system.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The Node release of the Docker images (named in their tags, docker/Dockerfile and docker/Dockerfile.ci), which CI
// tests the server on: an update of the images moves it and its checksums below. The server is built for its major and
// type-checked against its definitions (apps/server/build.mjs, @types/node in apps/server/package.json), and the app
// asks for the oldest macOS its binaries run on (minimumSystemVersion in src-tauri/tauri.conf.json): move them together
// (apps/server/test/node-version.test.ts).
const NODE_VERSION = "26.15.1";
// SHA-256 of each archive, from the release's SHASUMS256.txt, whose signature by a Node releaser was checked when they
// were copied here. Pinned rather than downloaded: a changed archive on the server can't come with a matching list.
const NODE_SHA256 = {
  "darwin-arm64.tar.gz": "61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515",
  "darwin-x64.tar.gz": "e03baed9ebdf74d98987bff133984d3546458ace517fe6669c6e995ff0c61a32",
  "linux-arm64.tar.xz": "47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420",
  "linux-x64.tar.xz": "382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae",
  "win-arm64.zip": "41319cc1ed09ff2ec785fcc23343867d03e9479c5ebed3546a7fa50fb220729a",
  "win-x64.zip": "d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e",
};

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(desktop, "../..");
const out = path.join(desktop, "local-server");
const binaries = path.join(desktop, "src-tauri", "binaries");
const isWindows = process.platform === "win32";

const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: "inherit", shell: isWindows });

// --- The server and the web app -----------------------------------------------------------------------------------
if (process.env.WHISPMIND_SKIP_SERVER_BUILD !== "1") {
  console.log("Building the web app and the server…");
  run("pnpm", ["--filter", "@whispmind/web", "build"]);
  run("pnpm", ["--filter", "@whispmind/server", "build"]);
}
fs.rmSync(out, { recursive: true, force: true });
console.log("Copying the server with its production dependencies…");
// Hoisted: a plain node_modules folder, without the links pnpm usually makes (installers copy files, not links).
run("pnpm", ["--filter", "@whispmind/server", "--config.node-linker=hoisted", "deploy", "--prod", "--legacy", out]);
for (const extra of ["src", "test", "plugins/README.md", "build.mjs", "drizzle.config.ts", "tsconfig.json", "dist"]) {
  fs.rmSync(path.join(out, extra), { recursive: true, force: true });
}
pruneNodeModules(path.join(out, "node_modules"));
keepOwnPrebuilds(path.join(out, "node_modules"), process.env.TAURI_ENV_TARGET_TRIPLE || hostTriple());
fs.cpSync(path.join(root, "apps/server/dist"), path.join(out, "dist"), { recursive: true });
fs.cpSync(path.join(root, "apps/server/migrations"), path.join(out, "migrations"), { recursive: true });
fs.cpSync(path.join(root, "apps/web/dist"), path.join(out, "web"), { recursive: true });
fs.copyFileSync(path.join(root, "CHANGELOG.md"), path.join(out, "CHANGELOG.md"));
fs.cpSync(path.join(root, "changelog"), path.join(out, "changelog"), { recursive: true });

// --- Node ----------------------------------------------------------------------------------------------------------
const triple = process.env.TAURI_ENV_TARGET_TRIPLE || hostTriple();
const target = nodeTarget(triple);
const exe = path.join(binaries, `whispmind-node-${triple}${triple.includes("windows") ? ".exe" : ""}`);
// The version of the Node binary already there, written beside it: a binary from an earlier version is replaced.
const stamp = `${exe}.version`;
if (fs.existsSync(exe) && fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8").trim() === NODE_VERSION) {
  console.log(`Node ${NODE_VERSION} already there: ${path.relative(desktop, exe)}`);
} else {
  fs.mkdirSync(binaries, { recursive: true });
  const file = `node-v${NODE_VERSION}-${target.name}.${target.ext}`;
  const expected = NODE_SHA256[`${target.name}.${target.ext}`];
  if (!expected) throw new Error(`No checksum for ${file}`);
  console.log(`Downloading ${file}…`);
  const archive = Buffer.from(await (await fetch(`https://nodejs.org/dist/v${NODE_VERSION}/${file}`)).arrayBuffer());
  const actual = createHash("sha256").update(archive).digest("hex");
  if (actual !== expected) throw new Error(`Checksum mismatch for ${file}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-node-"));
  fs.writeFileSync(path.join(tmp, file), archive);
  // Windows has a tar of its own that also reads .zip files. By its path: a shell such as Git Bash puts another one first.
  // Not PowerShell's Expand-Archive: started from PowerShell 7, the older PowerShell loads that one's module and fails.
  const tar = isWindows ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  execFileSync(tar, ["-xf", file], { cwd: tmp, stdio: "inherit" });
  const dir = path.join(tmp, file.replace(/\.(zip|tar\.gz|tar\.xz)$/, ""));
  fs.copyFileSync(path.join(dir, target.bin), exe);
  fs.chmodSync(exe, 0o755);
  fs.writeFileSync(stamp, `${NODE_VERSION}\n`);
  fs.rmSync(tmp, { recursive: true, force: true });
}
checkFileNames(out);
signNativeModules(out);
console.log("Local server ready.");

/**
 * Leaves out what never runs: links to command-line tools, types, sources of native modules, tests, docs and source maps.
 * Tests also hold the odd file name the Windows installer (MSI) can't store, such as "snow ☃" in @fastify/send.
 */
function pruneNodeModules(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.lstatSync(full);
    // musl builds of native modules (Alpine Linux) are installed beside the glibc ones and would never load here.
    if (
      stat.isSymbolicLink() ||
      name === ".bin" ||
      name === "@types" ||
      (stat.isDirectory() && (name.endsWith("-musl") || (isPackage(dir) && /^(test|tests|__tests__)$/.test(name))))
    ) {
      fs.rmSync(full, { recursive: true, force: true });
    } else if (stat.isDirectory()) {
      if (path.basename(dir) === "better-sqlite3" && (name === "deps" || name === "src")) fs.rmSync(full, { recursive: true, force: true });
      else pruneNodeModules(full);
    } else if (/\.(d\.ts|d\.mts|d\.cts|map|md|markdown)$/i.test(name) && !/^license/i.test(name)) {
      fs.rmSync(full, { force: true });
    }
  }
}

/**
 * Native modules that ship a binary for every system (better-sqlite3's prebuilds/linux-x64.node, win32-x64.node…):
 * only this system's is kept. The others would be dead weight, and they break the build: the AppImage tool looks for
 * the libraries of every Linux binary (musl ones included), and macOS can't sign Windows or Linux files.
 */
function keepOwnPrebuilds(dir, triple) {
  const own = `${triple.includes("windows") ? "win32" : triple.includes("apple") ? "darwin" : "linux"}-${triple.startsWith("aarch64") ? "arm64" : "x64"}`;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (!e.isDirectory()) continue;
    if (e.name === "prebuilds") {
      for (const p of fs.readdirSync(full)) if (p.replace(/\.node$/, "") !== own) fs.rmSync(path.join(full, p), { recursive: true, force: true });
    } else keepOwnPrebuilds(full, triple);
  }
}

/** A package's own folder, where its tests sit (node_modules/name or node_modules/@scope/name). */
function isPackage(dir) {
  return fs.existsSync(path.join(dir, "package.json")) && path.basename(path.dirname(dir)).match(/^(node_modules|@.+)$/) !== null;
}

/** File names the Windows installer can't store (it only knows the Western European characters): the build would fail at its very end. */
function checkFileNames(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (/[^\x20-\x7e\u00a0-\u00ff]/.test(name)) throw new Error(`The Windows installer can't hold this file name: ${path.join(dir, name)}`);
    if (fs.statSync(path.join(dir, name)).isDirectory()) checkFileNames(path.join(dir, name));
  }
}

/**
 * macOS, when a signing identity is set (the Desktop workflow sets it): Apple only notarizes an app whose every binary
 * is signed, and Tauri signs the app and Node but not the server's native modules (.node), shipped as resources.
 */
function signNativeModules(dir) {
  const identity = process.env.APPLE_SIGNING_IDENTITY;
  if (process.platform !== "darwin" || !identity) return;
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith(".node") || e.name.endsWith(".dylib")) files.push(full);
    }
  };
  walk(dir);
  console.log(`Signing ${files.length} native modules…`);
  for (const f of files) execFileSync("codesign", ["--force", "--timestamp", "--options", "runtime", "--sign", identity, f], { stdio: "inherit" });
}

function hostTriple() {
  const arch = { x64: "x86_64", arm64: "aarch64" }[process.arch];
  if (!arch) throw new Error(`Unsupported architecture: ${process.arch}`);
  if (process.platform === "win32") return `${arch}-pc-windows-msvc`;
  if (process.platform === "darwin") return `${arch}-apple-darwin`;
  return `${arch}-unknown-linux-gnu`;
}

function nodeTarget(triple) {
  const arch = triple.startsWith("aarch64") ? "arm64" : "x64";
  if (triple.includes("windows")) return { name: `win-${arch}`, ext: "zip", bin: "node.exe" };
  if (triple.includes("apple")) return { name: `darwin-${arch}`, ext: "tar.gz", bin: "bin/node" };
  return { name: `linux-${arch}`, ext: "tar.xz", bin: "bin/node" };
}
