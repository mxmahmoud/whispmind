import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const read = (file: string) => fs.readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
const desktopScript = () => read("../../desktop/scripts/prepare-local-server.mjs");

// The server runs on the Node of the Docker images (and of CI, which builds and tests in them) and, in the desktop
// app's local mode, on the Node the app ships. It is built for that major and type-checked against its definitions,
// so that it uses nothing the Node it runs on lacks: all of them move together.
it("builds and type-checks the server for the Node major of the images and the desktop app", () => {
  const desktop = /const NODE_VERSION = "(\d+)\./.exec(desktopScript())?.[1];
  const target = /target: "node(\d+)"/.exec(read("../build.mjs"))?.[1];
  const types = /^\^?(\d+)\./.exec(JSON.parse(read("../package.json")).devDependencies["@types/node"])?.[1];
  const desktopBuild = [...read("../../../.github/workflows/desktop.yml").matchAll(/node-version: (\d+)/g)].map((m) => m[1]);
  expect(desktop).toMatch(/^\d+$/);
  expect(target).toBe(desktop);
  expect(types).toBe(desktop);
  // One setup per job of the Desktop workflow that runs Node (the installers, the Android app): all on that major.
  expect(desktopBuild.length).toBeGreaterThan(0);
  for (const major of desktopBuild) expect(major).toBe(desktop);
});

// The images' tags name their Node release (node:26.15.1-alpine@sha256:…). An update of the images, Dependabot's
// included, moves the tag with the digest, and fails here until the desktop app ships the same release: its version
// and checksums move in the same change (docs/project/SUPPLY-CHAIN.md, "Node in the desktop app").
it("ships in the desktop app the Node release of the Docker images", () => {
  const version = /const NODE_VERSION = "(\d+\.\d+\.\d+)"/.exec(desktopScript())?.[1];
  const images = ["../../../docker/Dockerfile", "../../../docker/Dockerfile.ci"].flatMap((file) =>
    (read(file).match(/^FROM node:.*$/gm) ?? []).map((line) => ({ file, line })),
  );
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(images).toHaveLength(3);
  for (const { file, line } of images) {
    const release = /^FROM node:(\d+\.\d+\.\d+)-[\w.-]+@sha256:[0-9a-f]{64}\s/.exec(line)?.[1];
    expect(release, `${file}: ${line}\nNODE_VERSION and NODE_SHA256 in apps/desktop/scripts/prepare-local-server.mjs`).toBe(version);
  }
});

it("pins a checksum for every Node archive the desktop app can download", () => {
  const pinned = /const NODE_SHA256 = \{([^}]*)\}/.exec(desktopScript())?.[1] ?? "";
  const entries = [...pinned.matchAll(/"([\w-]+\.(?:zip|tar\.gz|tar\.xz))": "([^"]*)"/g)];
  expect(entries.map((e) => e[1]).sort()).toEqual([
    "darwin-arm64.tar.gz",
    "darwin-x64.tar.gz",
    "linux-arm64.tar.xz",
    "linux-x64.tar.xz",
    "win-arm64.zip",
    "win-x64.zip",
  ]);
  for (const [, , sum] of entries) expect(sum).toMatch(/^[0-9a-f]{64}$/);
});

// The oldest macOS that the official binaries of each Node major run on ("Supported platforms" in the BUILDING.md of
// its releases). The desktop app can't ask for an older one: its local server would not start there. When the desktop
// app moves to another major, add it from that release's BUILDING.md.
const NODE_MACOS: Record<string, string> = { "26": "13.5" };
const atLeast = (version: string, minimum: string) => {
  const [a, b] = [version, minimum].map((v) => v.split(".").map(Number));
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
};

it("asks for a macOS the desktop app's Node runs on, and the download pages say which", () => {
  const major = /const NODE_VERSION = "(\d+)\./.exec(desktopScript())?.[1] ?? "";
  const needed = NODE_MACOS[major] ?? "";
  expect(needed, `the oldest macOS Node ${major} runs on, from its BUILDING.md`).toMatch(/^\d+(\.\d+)*$/);
  const minimum: string = JSON.parse(read("../../desktop/src-tauri/tauri.conf.json")).bundle.macOS.minimumSystemVersion;
  expect(atLeast(minimum, needed), `minimumSystemVersion ${minimum} is older than macOS ${needed}`).toBe(true);
  for (const page of ["../../../site/content/install-desktop.md", "../../../site/src/index.html"]) {
    expect(read(page)).toContain(`macOS ${minimum} or later`);
  }
});
