import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error a script of the desktop app, in plain JavaScript
import { faults, languages, QUESTIONS } from "../../desktop/scripts/check-ios-ipa.mjs";

// The app for iPhone and iPad: `tauri ios init` generates the Xcode project, a script of ours adds the translations, and the
// Desktop workflow builds it on a Mac. What can be shown without one is shown here.
const file = (name: string) => fileURLToPath(new URL(`../../../${name}`, import.meta.url));
const read = (name: string) => fs.readFileSync(file(name), "utf8");
const script = file("apps/desktop/scripts/prepare-ios-project.sh");

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** The sentences of one language, as they stand in its file. */
const sentences = (language: string) =>
  Object.fromEntries([...read(`apps/desktop/ios/${language}/InfoPlist.strings`).matchAll(/^"(\w+)" = "([^"]+)";$/gm)].map((found) => [found[1]!, found[2]!]));
/** A key of the property list that follows it at once, as plutil would read it. */
const inPlist = (key: string) => new RegExp(`<key>${key}</key>\\s*<(?:string>([^<]*)</string>|(true)/>)`).exec(read("apps/desktop/src-tauri/Info.ios.plist"));

describe("the texts iOS shows when it asks", () => {
  it("are there in every language, and in English the same as in Info.ios.plist", () => {
    expect(languages()).toEqual(expect.arrayContaining(["ar", "de", "en", "es", "fr", "it", "tr"].map((code) => `${code}.lproj`)));
    for (const language of languages()) expect(Object.keys(sentences(language)).sort(), language).toEqual(QUESTIONS);
    for (const [key, text] of Object.entries(sentences("en.lproj"))) expect(inPlist(key)?.[1]).toBe(text);
  });

  // WebKit offers it by itself for a picture that is held down, and iOS ends an app that has no sentence for it.
  it("are there for saving a picture to Photos", () => {
    expect(inPlist("NSPhotoLibraryAddUsageDescription")?.[1]).toBeTruthy();
    expect(QUESTIONS).toContain("NSPhotoLibraryAddUsageDescription");
  });

  // docs/TRANSLATING.md
  it("say siz in Turkish", () => {
    for (const text of Object.values(sentences("tr.lproj"))) expect(text).not.toMatch(/([dt]iklerini?|[dt]iğinde|ağında(ki)?)(?!\p{L})/u);
  });

  it("are named in the guide for translators, as a language without them fails here", () => {
    expect(read("docs/TRANSLATING.md")).toContain("`ios/<code>.lproj/InfoPlist.strings`");
    expect(read("docs/TRANSLATING.md")).toContain("`launcher/ios.js`");
  });

  it("are there for every language of the web app", () => {
    const spoken = fs.readdirSync(file("packages/shared/src/i18n")).flatMap((name) => /^([a-z]{2})\.ts$/.exec(name)?.[1] ?? []);
    expect(spoken).toContain("en");
    for (const code of spoken) expect(languages()).toContain(`${code}.lproj`);
  });
});

/** What the check reads of a good .ipa. */
const good = () => ({
  files: ["Payload/Whispmind.app/Info.plist", "Payload/Whispmind.app/Whispmind", "Payload/Whispmind.app/Assets.car"],
  info: {
    CFBundleIdentifier: "app.whispmind.ios",
    CFBundleShortVersionString: "6.4.0",
    MinimumOSVersion: "16.4",
    CFBundleSupportedPlatforms: ["iPhoneOS"],
    UIDeviceFamily: [1, 2],
    CFBundleIcons: { CFBundlePrimaryIcon: { CFBundleIconFiles: ["AppIcon60x60"] } },
    NSAppTransportSecurity: { NSAllowsArbitraryLoadsInWebContent: true, NSAllowsLocalNetworking: true },
    UIFileSharingEnabled: true,
    ...sentences("en.lproj"),
  } as Record<string, unknown>,
  texts: Object.fromEntries(languages().map((language: string) => [language, sentences(language)])) as Record<string, Record<string, string>>,
  architectures: "arm64\n",
  build: "Whispmind:\nLoad command 10\n      cmd LC_BUILD_VERSION\n  cmdsize 32\n platform IOS\n    minos 16.4\n      sdk 26.5\n",
});

describe("the check of a finished .ipa", () => {
  it("has nothing against a good one, also with libraries of Apple's for Swift", () => {
    expect(faults(good(), "6.4.0")).toEqual([]);
    const swift = good();
    swift.files.push("Payload/Whispmind.app/Frameworks/libswift_Concurrency.dylib");
    expect(faults(swift, "6.4.0")).toEqual([]);
  });

  type Ipa = ReturnType<typeof good>;
  it.each<[string, (ipa: Ipa) => void, RegExp]>([
    ["a build for the simulator", (ipa) => (ipa.build = ipa.build.replace("IOS", "IOSSIMULATOR")), /platform: IOSSIMULATOR/],
    ["a program that says no platform", (ipa) => (ipa.build = ""), /platform: none/],
    ["another processor", (ipa) => (ipa.architectures = "x86_64 arm64"), /"x86_64","arm64"/],
    ["another version", (ipa) => (ipa.info.CFBundleShortVersionString = "6.3.0"), /version is "6\.3\.0"/],
    ["another identifier", (ipa) => (ipa.info.CFBundleIdentifier = "app.whispmind.desktop"), /identifier/],
    ["the macOS sentences alone", (ipa) => delete ipa.info.NSCameraUsageDescription, /asks for/],
    ["one more question", (ipa) => (ipa.info.NSContactsUsageDescription = "x"), /NSContactsUsageDescription/],
    ["plain HTTP for all of the app", (ipa) => (ipa.info.NSAppTransportSecurity = { NSAllowsArbitraryLoads: true }), /without HTTPS/],
    ["a language that got lost", (ipa) => delete ipa.texts["de.lproj"], /^de\.lproj has no/],
    ["a profile", (ipa) => ipa.files.push("Payload/Whispmind.app/embedded.mobileprovision"), /provisioning profile/],
    ["a program nobody expects", (ipa) => ipa.files.push("Payload/Whispmind.app/Frameworks/Other.framework/Other"), /Other\.framework/],
    ["something beside the app", (ipa) => ipa.files.push("Symbols/x"), /nothing beside it/],
    ["no icon", (ipa) => delete ipa.info.CFBundleIcons, /no icon/],
  ])("finds %s", (_, spoil, says) => {
    const ipa = good();
    spoil(ipa);
    const found = faults(ipa, "6.4.0") as string[];
    expect(
      found.some((fault) => says.test(fault)),
      found.join("\n"),
    ).toBe(true);
  });
});

describe("the script for the Xcode project", () => {
  /** What `tauri ios init` leaves, as far as the script looks, and an XcodeGen that names what lies in the app's folder. */
  function project(yml = "name: whispmind-desktop\ntargets:\n    sources:\n      - path: Sources\n      - path: whispmind-desktop_iOS\n") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-ios-"));
    folders.push(dir);
    const apple = path.join(dir, "apple");
    fs.mkdirSync(path.join(apple, "whispmind-desktop_iOS"), { recursive: true });
    fs.mkdirSync(path.join(apple, "whispmind-desktop.xcodeproj"));
    fs.writeFileSync(path.join(apple, "project.yml"), yml);
    const tools = path.join(dir, "tools");
    fs.mkdirSync(tools);
    fs.writeFileSync(
      path.join(tools, "xcodegen"),
      '#!/bin/sh\ncd "$(dirname "$3")" && (cd whispmind-desktop_iOS && ls -d *.lproj/*) | grep -v "^$LEFT_OUT" > whispmind-desktop.xcodeproj/project.pbxproj\n',
      { mode: 0o755 },
    );
    const run = (env = {}) => {
      try {
        return {
          code: 0,
          out: execFileSync("bash", [script, apple], {
            encoding: "utf8",
            env: { ...process.env, LEFT_OUT: "none", PATH: `${tools}:${process.env.PATH}`, ...env },
          }),
        };
      } catch (e) {
        const { status, stdout } = e as { status: number; stdout: string };
        return { code: status, out: stdout };
      }
    };
    return { apple, run };
  }

  it("puts the texts beside the app's Info.plist and has the project written anew", () => {
    const { apple, run } = project();
    const { code, out } = run();
    expect(out).toContain(`in ${languages().length} languages`);
    expect(code).toBe(0);
    for (const language of languages())
      expect(fs.readFileSync(path.join(apple, "whispmind-desktop_iOS", language, "InfoPlist.strings"), "utf8")).toBe(
        read(`apps/desktop/ios/${language}/InfoPlist.strings`),
      );
  });

  it("stops at another template before it writes anything", () => {
    for (const yml of ["targets:\n", "name: whispmind-desktop\n", "name: other\n      - path: other_iOS\n"]) {
      const { apple, run } = project(yml);
      const { code, out } = run();
      expect(code, yml).toBe(1);
      expect(out).toContain("::error::Tauri's iOS template changed");
      expect(fs.readdirSync(path.join(apple, "whispmind-desktop_iOS"))).toEqual([]);
    }
    const again = project();
    fs.mkdirSync(path.join(again.apple, "whispmind-desktop_iOS/de.lproj"));
    expect(again.run().out).toContain("found de.lproj");
  });

  it("stops when a language doesn't get into the project", () => {
    const { code, out } = project().run({ LEFT_OUT: "de.lproj" });
    expect(code).toBe(1);
    expect(out).toContain("the texts in de out of");
  });

  it("uses nothing that the bash of a Mac (3.2) doesn't know", () => {
    expect(fs.readFileSync(script, "utf8").replace(/^\s*#.*$/gm, "")).not.toMatch(/mapfile|readarray|declare -A|\$\{\w+(,,|\^\^)\}|\|&/);
  });
});

// Whispmind's pages ask for the whole screen: apps/web/index.html.
describe("the room around the page", () => {
  it("is WebKit's, once the page no longer asks for the whole screen", () => {
    const content = /<meta name="viewport" content="([^"]+)"/.exec(read("apps/web/index.html"))![1]!;
    expect(content).toContain("viewport-fit=cover");
    const kept = (asked: string) => {
      const meta = {
        content: asked,
        writes: 0,
        getAttribute: () => meta.content,
        setAttribute: (_: string, to: string) => void ((meta.content = to), meta.writes++),
      };
      let look = () => {};
      const window: Record<string, unknown> = {};
      window.top = window;
      const document = { querySelectorAll: () => [meta], addEventListener: () => {} };
      class MutationObserver {
        constructor(seen: () => void) {
          look = seen;
        }
        observe() {}
        disconnect() {}
      }
      runInNewContext(read("apps/desktop/src-tauri/src/safe-area.js"), { window, document, MutationObserver });
      look();
      look();
      return meta;
    };
    const { content: now, writes } = kept(content);
    expect(now).toBe(content.replace(", viewport-fit=cover", ""));
    // Its own change calls it again: it must come to rest.
    expect(writes).toBe(1);
    expect(kept("width=device-width").writes).toBe(0);
  });
});

describe("the colour of that room", () => {
  // wry's web view is see-through, and WebKit gives the page's colour only to one that isn't.
  it("is the page's", () => {
    expect(read("apps/desktop/src-tauri/src/ios.rs")).toContain("msg_send![view, setOpaque: true]");
  });
});

describe("the iOS job of the Desktop workflow", () => {
  const workflow = read(".github/workflows/desktop.yml");
  const job = workflow.slice(workflow.indexOf("\n  ios:\n"), workflow.indexOf("\n  android:\n"));
  const publish = workflow.slice(workflow.indexOf("\n  publish:\n"));

  it("builds, checks and only then keeps the .ipa", () => {
    const steps = [
      "shasum -a 256 --check",
      "tauri ios init",
      "tauri icon ios/icon/icon.png",
      "bash scripts/prepare-ios-project.sh src-tauri/gen/apple",
      "tauri ios build --no-sign --target aarch64",
      "name: Check the Swift packages",
      "_ios-unsigned.ipa",
      "node scripts/check-ios-ipa.mjs",
      "uses: actions/upload-artifact",
    ].map((step) => job.indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it("gets no secret, no environment and no token that writes", () => {
    expect(job).not.toMatch(/secrets\.|environment:|: write|actions\/cache/);
    expect(job).toMatch(/\n {4}permissions:\n {6}contents: read\b.*\n/);
    expect(job).toContain("persist-credentials: false");
    for (const [, used] of job.matchAll(/uses: (\S+)/g)) expect(used).toMatch(/@[0-9a-f]{40}$/);
  });

  it("holds no other installer back when it fails", () => {
    expect(publish).toMatch(/needs: \[build, android, android-sign, ios\]/);
    const when = /\n {4}if: (.*)/.exec(publish)![1]!;
    expect(when).toContain("!cancelled()");
    expect(when).toContain("needs.build.result == 'success'");
    expect(when).not.toContain("ios");
    expect(publish).toContain("-o -name '*.ipa'");
  });
});
