// Checks a finished .ipa of the app for iPhone and iPad: that it is the app, for real devices and nothing else, with our
// texts and network settings in it, and without the signature or profile of anybody.
//
// It prints everything it reads first and judges afterwards, all points in one go: the log of a build is then enough to see
// what is wrong.
//
// Usage, on a Mac with Xcode: node scripts/check-ios-ipa.mjs <file.ipa> <version>
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** What iOS shows when it asks for a permission: an app that asks without its sentence is ended. */
export const QUESTIONS = [
  "NSCameraUsageDescription",
  "NSLocalNetworkUsageDescription",
  "NSMicrophoneUsageDescription",
  "NSPhotoLibraryAddUsageDescription",
  "NSSpeechRecognitionUsageDescription",
];

/** The languages of those sentences. */
export const languages = () =>
  readdirSync(fileURLToPath(new URL("../ios/", import.meta.url)))
    .filter((name) => name.endsWith(".lproj"))
    .sort();

/**
 * What is wrong with an .ipa. `files`: all in it, by their paths. `info`: its Info.plist. `texts`: the sentences, by language.
 * `architectures`: what `lipo -archs` says of its program, `build`: what `vtool -show-build` does.
 */
export function faults({ files, info, texts, architectures, build }, version, expected = languages()) {
  const wrong = [];
  const is = (what, found, wanted) => {
    if (JSON.stringify(found) !== JSON.stringify(wanted)) wrong.push(`${what} is ${JSON.stringify(found) ?? "missing"}, not ${JSON.stringify(wanted)}.`);
  };
  const apps = [...new Set(files.map((file) => file.split("/").slice(0, 2).join("/")))];
  if (apps.length !== 1 || !/^Payload\/[^/]+\.app$/.test(apps[0])) wrong.push(`it needs one app in Payload/ and nothing beside it, found: ${apps.join(", ")}`);

  is("its identifier", info.CFBundleIdentifier, "app.whispmind.ios");
  is("its version", info.CFBundleShortVersionString, version);
  is("the oldest iOS it runs on", info.MinimumOSVersion, "16.4");
  is("its platform", info.CFBundleSupportedPlatforms, ["iPhoneOS"]);
  is("its kind of device (1: iPhone, 2: iPad)", [...(info.UIDeviceFamily ?? [])].sort(), [1, 2]);
  is("the processor its program is for", architectures.trim().split(/\s+/), ["arm64"]);
  // A build for the simulator is for arm64 too, and is told apart by its platform alone (IOSSIMULATOR, 7).
  const platforms = [...build.matchAll(/^\s*platform (\S+)/gm)].map((found) => found[1]);
  if (!platforms.length || platforms.some((platform) => platform !== "IOS" && platform !== "2"))
    wrong.push(`its program is built for the platform: ${platforms.join(", ") || "none"}`);

  // Libraries of Apple's own for Swift are there when Xcode finds that an older iOS needs them.
  const programs = files.filter((file) => /\.dylib$|\.framework\/|\.appex\//.test(file) && !/\/Frameworks\/libswift\w*\.dylib$/.test(file));
  if (programs.length) wrong.push(`it has programs in it that nobody expects: ${programs.join(", ")}`);
  if (files.some((file) => file.endsWith("/embedded.mobileprovision"))) wrong.push("it holds a provisioning profile.");
  if (!info.CFBundleIcons?.CFBundlePrimaryIcon?.CFBundleIconFiles?.length) wrong.push("it has no icon.");

  // Plain HTTP for the pages in its window, and for nothing else of the app.
  is("what it may open without HTTPS", Object.keys(info.NSAppTransportSecurity ?? {}).sort(), [
    "NSAllowsArbitraryLoadsInWebContent",
    "NSAllowsLocalNetworking",
  ]);
  is("the switch for pages without HTTPS", info.NSAppTransportSecurity?.NSAllowsArbitraryLoadsInWebContent, true);
  is("the switch for its folder in the Files app", info.UIFileSharingEnabled, true);
  is(
    "what it asks for",
    Object.keys(info)
      .filter((key) => /^NS.*UsageDescription$/.test(key))
      .sort(),
    QUESTIONS,
  );
  for (const language of expected) {
    const missing = QUESTIONS.filter((key) => !texts[language]?.[key]);
    if (missing.length) wrong.push(`${language} has no ${missing.join(", ")}.`);
  }
  return wrong;
}

function check(ipa, version) {
  const heading = (text) => console.log(`\n== ${text}`);
  const run = (program, ...args) => execFileSync(program, args, { encoding: "utf8", maxBuffer: 1 << 26 });
  const work = mkdtempSync(path.join(tmpdir(), "whispmind-ipa-"));
  try {
    heading("File");
    const packed = readFileSync(ipa);
    console.log(`${packed.length} bytes, SHA-256 ${createHash("sha256").update(packed).digest("hex")}`);
    run("unzip", "-q", ipa, "-d", work);
    const files = readdirSync(work, { recursive: true, withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => path.relative(work, path.join(entry.parentPath, entry.name)))
      .sort();
    console.log(files.join("\n"));

    const app = path.join(work, "Payload", readdirSync(path.join(work, "Payload")).find((name) => name.endsWith(".app")) ?? "");
    const plist = (name) => JSON.parse(run("plutil", "-convert", "json", "-o", "-", path.join(app, name)));
    heading("Info.plist");
    const info = plist("Info.plist");
    console.log(JSON.stringify(info, null, 2));
    const texts = {};
    for (const language of languages()) {
      const file = `${language}/InfoPlist.strings`;
      if (existsSync(path.join(app, file))) texts[language] = plist(file);
    }
    heading("Texts");
    console.log(JSON.stringify(texts, null, 2));

    heading("Program");
    const program = path.join(app, String(info.CFBundleExecutable));
    const architectures = run("lipo", "-archs", program);
    const build = run("vtool", "-show-build", program);
    console.log(`${architectures.trim()}\n${build}`);

    heading("Result");
    const wrong = faults({ files, info, texts, architectures, build }, version);
    for (const fault of wrong) console.log(`::error::The .ipa is not as expected: ${fault}`);
    if (wrong.length) process.exitCode = 1;
    else console.log("The .ipa is as expected.");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ipa, version] = process.argv.slice(2);
  if (!ipa || !version) throw new Error("Usage: node scripts/check-ios-ipa.mjs <file.ipa> <version>");
  check(ipa, version);
}
