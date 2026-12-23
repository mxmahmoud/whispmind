import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// The Android app's build: `tauri android init` generates the project, a script of ours changes it, and the Desktop
// workflow builds it. No pull request builds the .apk, so what can be shown without a build is shown here: the script
// on a stand-in project, and the files and the workflow as text.
const file = (name: string) => fileURLToPath(new URL(`../../../${name}`, import.meta.url));
const read = (name: string) => fs.readFileSync(file(name), "utf8");
const script = file("apps/desktop/scripts/prepare-android-project.sh");
const activity = () => read("apps/desktop/android/MainActivity.kt");
const settings = () => read("apps/desktop/android/network_security_config.xml");
const LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK";

const GRADLE = "app/build.gradle.kts";
const MANIFEST = "app/src/main/AndroidManifest.xml";
const ACTIVITY = "app/src/main/java/app/whispmind/android/MainActivity.kt";
const SETTINGS = "app/src/main/res/xml/network_security_config.xml";
const INTERNET_LINE = '    <uses-permission android:name="android.permission.INTERNET" />';
const CLEARTEXT = 'android:usesCleartextTraffic="${usesCleartextTraffic}"';
const REFERENCE = 'android:networkSecurityConfig="@xml/network_security_config"';

// A project with just the places the script looks at. The activity's text is the test's own.
const generated: Record<string, string> = {
  [GRADLE]: "android {\n    defaultConfig {\n        minSdk = 24\n        targetSdk = 37\n    }\n}\n",
  [MANIFEST]: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
${INTERNET_LINE}

    <application
        android:label="@string/app_name"
        ${CLEARTEXT}>
        <activity android:name=".MainActivity" />
    </application>
</manifest>
`,
  [ACTIVITY]: "package app.whispmind.android\n\n// What the template says today.\nclass MainActivity : TauriActivity()\n",
  "app/src/main/res/xml/file_paths.xml": "<paths />\n",
};
const HASH = crypto.createHash("sha256").update(generated[ACTIVITY]).digest("hex");

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

// The generated project, with files changed (a text) or left out (null).
function project(changes: Record<string, string | null> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-android-"));
  folders.push(dir);
  for (const [name, text] of Object.entries({ ...generated, ...changes })) {
    if (text === null) continue;
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

const contents = (dir: string) =>
  Object.fromEntries(
    fs
      .readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
      .sort()
      .map((name) => [path.relative(dir, name), fs.readFileSync(name, "utf8")]),
  );

function run(args: string[], hash?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, ANDROID_ACTIVITY_SHA256: hash };
  if (hash === undefined) delete env.ANDROID_ACTIVITY_SHA256;
  try {
    return { code: 0, out: execFileSync("bash", [script, ...args], { env, encoding: "utf8", stdio: "pipe" }) };
  } catch (e) {
    const failed = e as { status: number; stdout: string };
    return { code: failed.status, out: failed.stdout };
  }
}

describe("the script that changes the generated Android project", () => {
  it("puts the activity, the network settings and the permission into an unchanged project", () => {
    const dir = project();
    expect(run([dir], HASH).code).toBe(0);
    const after = contents(dir);
    expect(after[ACTIVITY]).toBe(activity());
    expect(after[SETTINGS]).toBe(settings());
    // The manifest is the generated one but for the two places; the new line has the spaces of the one before it.
    expect(after[MANIFEST]).toBe(
      generated[MANIFEST].replace(CLEARTEXT, () => REFERENCE).replace(
        `${INTERNET_LINE}\n`,
        () => `${INTERNET_LINE}\n    <uses-permission android:name="${LOCAL_NETWORK}" />\n`,
      ),
    );
    expect(after[GRADLE]).toBe(generated[GRADLE]);
    expect(Object.keys(after).sort()).toEqual([...Object.keys(generated), SETTINGS].sort());
    expect(run(["--verify", dir]).code).toBe(0);
  });

  const manifest = (from: string, to: string) => ({ [MANIFEST]: generated[MANIFEST].replace(from, () => to) });
  const second = "app/src/main/java/app/whispmind/android/other/MainActivity.kt";
  const cases: [string, Record<string, string | null>, string][] = [
    ["another package line", { [ACTIVITY]: generated[ACTIVITY].replace("whispmind", "other") }, "package app.other.android"],
    ["two activities", { [second]: generated[ACTIVITY] }, "found 2"],
    ["no activity", { [ACTIVITY]: null }, "found 0"],
    ["another target level", { [GRADLE]: generated[GRADLE].replace("targetSdk = 37", "targetSdk = 38") }, "targetSdk = 37"],
    ["no Gradle file", { [GRADLE]: null }, GRADLE],
    ["no manifest", { [MANIFEST]: null }, MANIFEST],
    ["no INTERNET line", manifest(`${INTERNET_LINE}\n`, ""), "found 0"],
    ["the INTERNET line twice", manifest(INTERNET_LINE, `${INTERNET_LINE}\n${INTERNET_LINE}`), "found 2"],
    ["the INTERNET line with other spacing", manifest(INTERNET_LINE, INTERNET_LINE.replace(" />", "/>")), "found 0"],
    [
      "a permission for the local network already there",
      manifest(INTERNET_LINE, `${INTERNET_LINE}\n  <uses-permission android:name="${LOCAL_NETWORK}"/>`),
      "no ACCESS_LOCAL_NETWORK",
    ],
    ["no switch for plain HTTP", manifest(CLEARTEXT, 'android:allowBackup="false"'), CLEARTEXT],
    ["network settings already named", manifest(CLEARTEXT, `${CLEARTEXT} ${REFERENCE}`), "no networkSecurityConfig"],
    ["network settings already there", { [SETTINGS]: "<network-security-config />\n" }, "no network_security_config.xml"],
    ["no folder for the network settings", { "app/src/main/res/xml/file_paths.xml": null }, "app/src/main/res/xml"],
  ];
  it.each(cases)("stops at %s and leaves the project as it was", (_name, changes, found) => {
    const dir = project(changes);
    const before = contents(dir);
    const { code, out } = run([dir], HASH);
    expect(code).toBe(1);
    expect(out).toMatch(/^::error::Tauri's Android template changed: .*docs\/DESKTOP\.md, Android\)\n$/);
    expect(out).toContain(found);
    expect(contents(dir)).toEqual(before);
  });

  it("stops at an activity it does not know, prints it and its hash, and leaves the project as it was", () => {
    const other = generated[ACTIVITY].replace("today", "since the last update");
    const dir = project({ [ACTIVITY]: other });
    const before = contents(dir);
    const { code, out } = run([dir], HASH);
    expect(code).toBe(1);
    expect(out).toMatch(/^::error::Tauri's Android template changed: /);
    expect(out).toContain(crypto.createHash("sha256").update(other).digest("hex"));
    expect(out).toContain(other);
    expect(contents(dir)).toEqual(before);
  });

  it("stops without the expected hash", () => {
    const dir = project();
    const before = contents(dir);
    for (const hash of [undefined, ""]) {
      const { code, out } = run([dir], hash);
      expect(code).toBe(1);
      expect(out).toMatch(/^::error::ANDROID_ACTIVITY_SHA256 is not set/);
    }
    expect(contents(dir)).toEqual(before);
  });

  it("is not fooled by a second run", () => {
    const dir = project();
    expect(run([dir], HASH).code).toBe(0);
    const before = contents(dir);
    const { code, out } = run([dir], HASH);
    expect(code).toBe(1);
    expect(out).toMatch(/^::error::Tauri's Android template changed: /);
    expect(contents(dir)).toEqual(before);
  });

  it("tells when the build changed the files back", () => {
    const edit = (dir: string, from: string, to: string) => {
      const text = fs.readFileSync(path.join(dir, MANIFEST), "utf8");
      expect(text).toContain(from);
      fs.writeFileSync(path.join(dir, MANIFEST), text.replace(from, () => to));
    };
    const undone: [string, (dir: string) => void, string][] = [
      ["the activity", (dir) => fs.writeFileSync(path.join(dir, ACTIVITY), generated[ACTIVITY]), "MainActivity.kt"],
      ["the settings file", (dir) => fs.writeFileSync(path.join(dir, SETTINGS), "<other />\n"), "network_security_config.xml"],
      ["the switch for plain HTTP", (dir) => edit(dir, REFERENCE, CLEARTEXT), "network settings"],
      ["the permission", (dir) => edit(dir, `    <uses-permission android:name="${LOCAL_NETWORK}" />\n`, ""), "permission"],
    ];
    for (const [what, undo, named] of undone) {
      const dir = project();
      expect(run([dir], HASH).code).toBe(0);
      undo(dir);
      const { code, out } = run(["--verify", dir]);
      expect(code, what).toBe(1);
      expect(out).toMatch(/^::error::The Android project does not hold Whispmind's changes: /);
      expect(out, what).toContain(named);
      expect(out).not.toContain("template changed");
    }
  });
});

describe("the files of the Android app", () => {
  it("has an activity for this app", () => {
    const identifier: string = JSON.parse(read("apps/desktop/src-tauri/tauri.android.conf.json")).identifier;
    const text = activity();
    expect(text.split("\n")[0]).toBe(`package ${identifier}`);
    expect(text).toContain("class MainActivity : TauriActivity()");
    expect(text).toMatch(/enableEdgeToEdge\(\)\s+super\.onCreate\(savedInstanceState\)/);
    expect(text).toContain("SDK_INT < 37");
    // The insets used are passed on as zero, the way Google advises for web views.
    expect(text).toContain("setInsets(around, Insets.NONE)");
    expect(text).not.toContain("CONSUMED");
  });

  it("asks for the permission the script adds", () => {
    const asked = /const val \w+ = "(android\.permission\.\w+)"/.exec(activity())?.[1];
    const added = /^network_line=' {4}<uses-permission android:name="([\w.]+)" \/>'$/m.exec(fs.readFileSync(script, "utf8"))?.[1];
    expect(asked).toBe(LOCAL_NETWORK);
    expect(added).toBe(asked);
  });

  it("allows plain HTTP and trusts added authorities, and sets nothing else", () => {
    const tags = [...settings().replace(/<!--.*?-->/gs, "").matchAll(/<(?![/?])([^>]*?)\s*\/?>/g)].map((m) => m[1]);
    expect(tags).toEqual([
      "network-security-config",
      'base-config cleartextTrafficPermitted="true"',
      "trust-anchors",
      'certificates src="system"',
      'certificates src="user"',
    ]);
  });

  it("has valid scripts", () => {
    for (const name of ["prepare-android-project.sh", "check-android-apk.sh"]) {
      expect(() => execFileSync("bash", ["-n", file(`apps/desktop/scripts/${name}`)], { stdio: "pipe" }), name).not.toThrow();
    }
  });
});

describe("the Android jobs of the Desktop workflow", () => {
  const workflow = read(".github/workflows/desktop.yml");
  const between = (from: string, to: string) => {
    const [start, end] = [workflow.indexOf(`\n  ${from}:\n`), workflow.indexOf(`\n  ${to}:\n`)];
    expect(start, from).toBeGreaterThan(0);
    expect(end, to).toBeGreaterThan(start);
    return workflow.slice(start, end);
  };
  const build = () => between("android", "android-sign");
  const sign = () => between("android-sign", "publish");

  it("hands the project to the script and checks the .apk before keeping it", () => {
    const steps = [
      "tauri android init",
      "bash scripts/prepare-android-project.sh src-tauri/gen/android",
      "tauri android build",
      "bash scripts/prepare-android-project.sh --verify src-tauri/gen/android",
      "name: Name the .apk",
      "bash scripts/check-android-apk.sh",
      "uses: actions/upload-artifact",
    ].map((step) => build().indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(build()).toMatch(/^ {10}ANDROID_ACTIVITY_SHA256: [0-9a-f]{64}$/m);
    expect(workflow).not.toContain("usesCleartextTraffic");
  });

  it("gives the build no secret", () => {
    expect(build()).not.toContain("secrets.");
    expect(build()).not.toContain("environment:");
    expect(build()).toMatch(/\n {4}permissions:\n {6}contents: read\b.*\n {4}\w/);
  });

  it("stops the build below NDK r28", () => {
    expect(build()).toContain("$ANDROID_NDK_LATEST_HOME/source.properties");
    expect(build()).toContain('"$major" -lt 28');
  });

  it("aligns to 16 KB when signing, checks the signed file, and still runs no project code", () => {
    const at = ['zipalign" -f -P 16 4 "$unsigned"', 'apksigner" sign', 'zipalign" -c -P 16 4 "$apk"'].map((c) => sign().indexOf(c));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(sign()).not.toContain("-p 4");
    expect(sign()).not.toContain("actions/checkout");
  });
});
