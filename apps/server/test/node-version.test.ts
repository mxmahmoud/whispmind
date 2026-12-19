import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const read = (file: string) => fs.readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");

// CI and the Docker images run the server on a newer Node than the one the desktop app ships for its local mode.
// The server is built for the desktop's Node and type-checked against that Node's definitions, so that it uses
// nothing the desktop's Node lacks: the three move together.
it("builds and type-checks the server for the Node major the desktop app ships", () => {
  const desktop = /const NODE_VERSION = "(\d+)\./.exec(read("../../desktop/scripts/prepare-local-server.mjs"))?.[1];
  const target = /target: "node(\d+)"/.exec(read("../build.mjs"))?.[1];
  const types = /^\^?(\d+)\./.exec(JSON.parse(read("../package.json")).devDependencies["@types/node"])?.[1];
  expect(desktop).toMatch(/^\d+$/);
  expect(target).toBe(desktop);
  expect(types).toBe(desktop);
});
