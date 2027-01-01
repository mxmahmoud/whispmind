import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { OPTION_COLORS } from "@whispmind/shared";

// The Android app's build: `tauri android init` generates the project, a script of ours changes it, and the Desktop
// workflow builds it. No pull request builds the .apk, so what can be shown without a build is shown here: the script
// on a stand-in project, and the files and the workflow as text.
const file = (name: string) => fileURLToPath(new URL(`../../../${name}`, import.meta.url));
const read = (name: string) => fs.readFileSync(file(name), "utf8");
const script = file("apps/desktop/scripts/prepare-android-project.sh");
const apkScript = file("apps/desktop/scripts/check-android-apk.sh");
const activity = () => read("apps/desktop/android/MainActivity.kt");
const speech = () => read("apps/desktop/android/Speech.kt");
const links = () => read("apps/desktop/android/Links.kt");
const notices = () => read("apps/desktop/android/Notices.kt");
const keeper = () => read("apps/desktop/android/NoticeKeeper.kt");
const servers = () => read("apps/desktop/android/Servers.kt");
const widgetKeeper = () => read("apps/desktop/android/WidgetKeeper.kt");
const widgets = () => read("apps/desktop/android/Widgets.kt");
const widgetSetup = () => read("apps/desktop/android/WidgetSetup.kt");
const filesIn = (name: string) =>
  fs
    .readdirSync(file(name), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(file(name), path.join(entry.parentPath, entry.name)))
    .sort();
const RESOURCES = filesIn("apps/desktop/android/res");
const TESTS = filesIn("apps/desktop/android/test");
const settings = () => read("apps/desktop/android/network_security_config.xml");
const LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK";
const NOTICES = ["POST_NOTIFICATIONS", "RECEIVE_BOOT_COMPLETED", "USE_EXACT_ALARM", "ACCESS_NETWORK_STATE"].map((name) => `android.permission.${name}`);
const MICROPHONE = ["android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS"];

const GRADLE = "app/build.gradle.kts";
const MANIFEST = "app/src/main/AndroidManifest.xml";
const ACTIVITY = "app/src/main/java/app/whispmind/android/MainActivity.kt";
const SPEECH = "app/src/main/java/app/whispmind/android/Speech.kt";
const LINKS = "app/src/main/java/app/whispmind/android/Links.kt";
const NOTICES_KT = "app/src/main/java/app/whispmind/android/Notices.kt";
const KEEPER = "app/src/main/java/app/whispmind/android/NoticeKeeper.kt";
const WIDGETS_KT = ["Servers.kt", "WidgetRows.kt", "WidgetKept.kt", "WidgetKeeper.kt", "Widgets.kt", "WidgetChoices.kt", "WidgetSetup.kt"].map((name) => `app/src/main/java/app/whispmind/android/${name}`);
const SIGN = "app/src/main/res/drawable/ic_notice.xml";
const SETTINGS = "app/src/main/res/xml/network_security_config.xml";
const INTERNET_LINE = '    <uses-permission android:name="android.permission.INTERNET" />';
// What the script adds to the manifest, each on a line of its own.
const ADDED = [
  ...[LOCAL_NETWORK, ...MICROPHONE].map((name) => `    <uses-permission android:name="${name}" />`),
  '    <uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ...NOTICES.slice(0, 2).map((name) => `    <uses-permission android:name="${name}" />`),
  '    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32" />',
  ...NOTICES.slice(2).map((name) => `    <uses-permission android:name="${name}" />`),
  "    <queries>",
  '        <intent><action android:name="android.speech.RecognitionService" /></intent>',
  '        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>',
  '        <intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent>',
  "    </queries>",
];
const APPLICATION_END = "    </application>\n";
const ACTIVITY_END = "        </activity>\n";
const SHORTCUTS = '            <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />\n';
// And at the end of the application, in one piece.
const PARTS = `        <receiver android:name=".NoticesReceiver" android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
                <action android:name="android.intent.action.LOCALE_CHANGED" />
                <action android:name="android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" />
            </intent-filter>
        </receiver>
        <service android:name=".NoticesJob" android:exported="false" android:permission="android.permission.BIND_JOB_SERVICE" />
        <receiver android:name=".WidgetPress" android:exported="false" />
        <service android:name=".WidgetRowsService" android:exported="false" android:permission="android.permission.BIND_REMOTEVIEWS" />
        <activity android:name=".WidgetSetup" android:exported="false" android:label="@string/widget_list" android:theme="@style/Setup" android:excludeFromRecents="true" android:taskAffinity="" android:windowSoftInputMode="adjustResize" android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|keyboard|keyboardHidden" />
${["Today", "Tasks", "Quick", "List"]
  .map(
    (name) => `        <receiver android:name=".${name}Widget" android:exported="false" android:label="@string/widget_${name.toLowerCase()}">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/widget_${name.toLowerCase()}" />
        </receiver>
`,
  )
  .join("")}`;
const CLEARTEXT = 'android:usesCleartextTraffic="${usesCleartextTraffic}"';
const REFERENCE = 'android:networkSecurityConfig="@xml/network_security_config"';
const MIRRORED = 'android:supportsRtl="true"';

// A project with just the places the script looks at. The activity's text is the test's own.
const generated: Record<string, string> = {
  [GRADLE]: "android {\n    defaultConfig {\n        minSdk = 24\n        targetSdk = 37\n    }\n}\n",
  [MANIFEST]: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
${INTERNET_LINE}

    <application
        android:label="@string/app_name"
        ${CLEARTEXT}>
        <activity android:name=".MainActivity">
        </activity>
    </application>
</manifest>
`,
  [ACTIVITY]: "package app.whispmind.android\n\n// What the template says today.\nclass MainActivity : TauriActivity()\n",
  "app/src/main/res/xml/file_paths.xml": "<paths />\n",
  "app/src/main/res/drawable/ic_launcher_background.xml": "<vector />\n",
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

function bash(args: string[], env: NodeJS.ProcessEnv) {
  try {
    return { code: 0, out: execFileSync("bash", args, { env, encoding: "utf8", stdio: "pipe" }) };
  } catch (e) {
    const failed = e as { status: number; stdout: string };
    return { code: failed.status, out: failed.stdout };
  }
}

// `tools`: the only folder the script finds programs in; without it, those of this machine.
function run(args: string[], hash?: string, tools?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, ANDROID_ACTIVITY_SHA256: hash, ...(tools ? { PATH: tools } : {}) };
  if (hash === undefined) delete env.ANDROID_ACTIVITY_SHA256;
  return bash([script, ...args], env);
}

describe("the script that changes the generated Android project", () => {
  it("puts the activity, the network settings and the permissions into an unchanged project", () => {
    const dir = project();
    expect(run([dir], HASH).code).toBe(0);
    const after = contents(dir);
    expect(after[ACTIVITY]).toBe(activity());
    expect(after[SPEECH]).toBe(speech());
    expect(after[LINKS]).toBe(links());
    expect(after[NOTICES_KT]).toBe(notices());
    expect(after[KEEPER]).toBe(keeper());
    expect(after[SIGN]).toBe(read("apps/desktop/android/ic_notice.xml"));
    expect(after[SETTINGS]).toBe(settings());
    for (const name of WIDGETS_KT) expect(after[name]).toBe(read(`apps/desktop/android/${path.basename(name)}`));
    for (const name of RESOURCES) expect(after[`app/src/main/res/${name}`]).toBe(read(`apps/desktop/android/res/${name}`));
    // The manifest is the generated one but for four places; the new lines have the spaces of the one before them.
    expect(after[MANIFEST]).toBe(
      generated[MANIFEST]
        .replace(CLEARTEXT, () => `${REFERENCE} ${MIRRORED}`)
        .replace(`${INTERNET_LINE}\n`, () => `${[INTERNET_LINE, ...ADDED].join("\n")}\n`)
        .replace(ACTIVITY_END, () => SHORTCUTS + ACTIVITY_END)
        .replace(APPLICATION_END, () => PARTS + APPLICATION_END),
    );
    expect(after[GRADLE]).toBe(generated[GRADLE]);
    const added = [SETTINGS, SPEECH, LINKS, NOTICES_KT, KEEPER, SIGN, ...WIDGETS_KT, ...RESOURCES.map((name) => `app/src/main/res/${name}`), ...TESTS.map((name) => `app/src/test/java/app/whispmind/android/${name}`)];
    expect(Object.keys(after).sort()).toEqual([...Object.keys(generated), ...added].sort());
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
    ...["RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS"].map((name): [string, Record<string, string>, string] => [
      `the permission ${name} already there`,
      manifest(INTERNET_LINE, `${INTERNET_LINE}\n    <uses-permission android:name="android.permission.${name}" android:maxSdkVersion="30" />`),
      `no ${name}`,
    ]),
    [
      "a word on the microphone already there",
      manifest(INTERNET_LINE, `${INTERNET_LINE}\n    <uses-feature android:name="android.hardware.microphone" />`),
      "no android.hardware.microphone",
    ],
    ["a word on what the app looks for already there", manifest(INTERNET_LINE, `${INTERNET_LINE}\n    <queries></queries>`), "no <queries"],
    ...[...NOTICES, "android.permission.SCHEDULE_EXACT_ALARM"].map((name): [string, Record<string, string>, string] => [
      `the permission ${name} already there`,
      manifest(INTERNET_LINE, `${INTERNET_LINE}\n    <uses-permission android:name="${name}" />`),
      `no ${name.replace(/.*\.(\w+_(?=EXACT))?/, "")}`,
    ]),
    ["a receiver of its own", manifest(APPLICATION_END, `        <receiver android:name=".Other" />\n${APPLICATION_END}`), "no <receiver"],
    ["a service of its own", manifest(APPLICATION_END, `        <service android:name=".Other" />\n${APPLICATION_END}`), "no <service"],
    ["an activity that ends otherwise", manifest(ACTIVITY_END, "    </activity>\n"), "        </activity>"],
    ["two activities in the manifest", manifest(ACTIVITY_END, `${ACTIVITY_END}        <activity android:name=".Other">\n${ACTIVITY_END}`), "found 2"],
    ["shortcuts of its own", manifest(ACTIVITY_END, SHORTCUTS + ACTIVITY_END), "no android.app.shortcuts"],
    ["an application that ends otherwise", manifest(APPLICATION_END, "  </application>\n"), "    </application>"],
    ["a Speech.kt of its own", { [SPEECH]: generated[ACTIVITY] }, "no Speech.kt"],
    ["a NoticeKeeper.kt of its own", { [KEEPER]: generated[ACTIVITY] }, "no NoticeKeeper.kt"],
    ["a sign of that name", { [SIGN]: "<vector />\n" }, "no ic_notice.xml"],
    ["a WidgetSetup.kt of its own", { [WIDGETS_KT.at(-1)!]: generated[ACTIVITY] }, "no WidgetSetup.kt"],
    ["texts of that name", { "app/src/main/res/values/widgets.xml": "<resources />\n" }, "no values/widgets.xml"],
    ["no folder for the sign", { "app/src/main/res/drawable/ic_launcher_background.xml": null }, "app/src/main/res/drawable"],
    ["no switch for plain HTTP", manifest(CLEARTEXT, 'android:allowBackup="false"'), CLEARTEXT],
    ["network settings already named", manifest(CLEARTEXT, `${CLEARTEXT} ${REFERENCE}`), "no networkSecurityConfig"],
    ["its own word on right to left", manifest(CLEARTEXT, `${CLEARTEXT} ${MIRRORED}`), "no supportsRtl"],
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

  const edit = (dir: string, from: string, to: string) => {
    const text = fs.readFileSync(path.join(dir, MANIFEST), "utf8");
    expect(text).toContain(from);
    fs.writeFileSync(path.join(dir, MANIFEST), text.replace(from, () => to));
  };
  const undone: [string, (dir: string) => void, string][] = [
    ["the activity", (dir) => fs.writeFileSync(path.join(dir, ACTIVITY), generated[ACTIVITY]), "MainActivity.kt"],
    ["what hears and reads aloud", (dir) => fs.rmSync(path.join(dir, SPEECH)), "Speech.kt"],
    ["what opens links", (dir) => fs.rmSync(path.join(dir, LINKS)), "Links.kt"],
    ["the way to the notifications", (dir) => fs.rmSync(path.join(dir, NOTICES_KT)), "Notices.kt"],
    ["what shows them", (dir) => fs.appendFileSync(path.join(dir, KEEPER), "\n"), "NoticeKeeper.kt"],
    ["their sign", (dir) => fs.writeFileSync(path.join(dir, SIGN), "<vector />\n"), "ic_notice.xml"],
    ["what Android may start", (dir) => edit(dir, PARTS, ""), "NoticesReceiver"],
    ["the way a server is asked", (dir) => fs.appendFileSync(path.join(dir, WIDGETS_KT[0]!), "\n"), "Servers.kt"],
    ["a text of the widgets", (dir) => fs.appendFileSync(path.join(dir, "app/src/main/res/values-de/widgets.xml"), "\n"), "values-de/widgets.xml"],
    ["the shortcuts of the icon", (dir) => edit(dir, SHORTCUTS, ""), "shortcuts"],
    ["a widget", (dir) => edit(dir, ' android:label="@string/widget_tasks"', ""), "the widgets"],
    ["the restart of the phone", (dir) => edit(dir, '                <action android:name="android.intent.action.BOOT_COMPLETED" />\n', ""), "NoticesReceiver"],
    ["the settings file", (dir) => fs.writeFileSync(path.join(dir, SETTINGS), "<other />\n"), "network_security_config.xml"],
    ["the switch for plain HTTP", (dir) => edit(dir, REFERENCE, CLEARTEXT), "network settings"],
    ["right to left", (dir) => edit(dir, ` ${MIRRORED}`, ""), "supportsRtl"],
    ...ADDED.map((line): [string, (dir: string) => void, string] => [line, (dir) => edit(dir, `${line}\n`, ""), line.trim()]),
    ["the microphone left to choice", (dir) => edit(dir, ' android:required="false"', ""), ADDED.find((line) => line.includes("microphone"))!.trim()],
  ];
  it.each(undone)("tells when the build changed back %s", (_what, undo, named) => {
    const dir = project();
    expect(run([dir], HASH).code).toBe(0);
    undo(dir);
    const { code, out } = run(["--verify", dir]);
    expect(code).toBe(1);
    expect(out).toMatch(/^::error::The Android project does not hold Whispmind's changes: /);
    expect(out).toContain(named);
    expect(out).not.toContain("template changed");
  });
});

// An XML file without its comments, each cut out from its start to its end, until none is left. One without an end
// fails the test: it would hide the rest of the file.
function withoutComments(xml: string) {
  let text = xml;
  for (let start = text.indexOf("<!--"); start !== -1; start = text.indexOf("<!--")) {
    const end = text.indexOf("-->", start + 4);
    expect(end, "the end of a comment").toBeGreaterThan(start);
    text = text.slice(0, start) + text.slice(end + 3);
  }
  return text;
}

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

  // The web view asks for the permission as soon as the manifest names it, and takes no photo without it.
  it("takes photos for a form without a permission for the camera", () => {
    expect(fs.readFileSync(script, "utf8") + fs.readFileSync(apkScript, "utf8")).not.toContain("permission.CAMERA");
  });

  it("asks for the permission the script adds", () => {
    const asked = /const val \w+ = "(android\.permission\.\w+)"/.exec(activity())?.[1];
    const added = /^network_line=' {4}<uses-permission android:name="([\w.]+)" \/>'$/m.exec(fs.readFileSync(script, "utf8"))?.[1];
    expect(asked).toBe(LOCAL_NETWORK);
    expect(added).toBe(asked);
  });

  // The page reaches Speech.kt through the web view's own listener, which says who asks, and Rust says who may. Names that
  // the two sides call each other by are checked by no compiler.
  it("lets a page hear and read aloud only through a listener that asks Rust each time", () => {
    const [text, rust] = [speech(), read("apps/desktop/src-tauri/src/lib.rs")];
    expect(text.split("\n")[0]).toBe(activity().split("\n")[0]);
    expect(activity()).toContain("Speech.offer(this, webView)");
    expect(text).toContain('addWebMessageListener(page, "whispmindSpeech", setOf("*"), speech)');
    expect(rust).toContain('getOwnPropertyDescriptor(window, "whispmindSpeech")');
    // Without a comment: a JavaScript interface would be there for every frame of every page.
    expect(text.replace(/^\s*\/\/.*$/gm, "") + activity()).not.toMatch(/JavascriptInterface/);
    expect(/override fun onPostMessage\([^)]*\) \{\n(.*)\n/.exec(text)?.[1]?.trim()).toBe(
      "if (!isMainFrame || !maySpeak(sourceOrigin.toString(), view.url.orEmpty())) return",
    );
    expect(text).toContain("private external fun maySpeak(origin: String, page: String): Boolean");
    expect(rust).toMatch(/#\[no_mangle\]\nextern "system" fn Java_app_whispmind_android_Speech_maySpeak</);
  });

  // As for the speech. What the script on the page does with it is seen in apps/web/test/appLinks.test.ts.
  it("opens links for a page only through a listener that asks Rust each time, and no other than to websites and mail", () => {
    const [text, rust, script] = [links(), read("apps/desktop/src-tauri/src/lib.rs"), read("apps/desktop/src-tauri/src/links.js")];
    expect(activity()).toContain("Links.offer(this, webView)");
    expect(text).toContain('addWebMessageListener(page, "whispmindLinks", setOf("*"), Links(activity))');
    expect(script).toContain('getOwnPropertyDescriptor(window, "whispmindLinks")');
    expect(rust).toContain('initialization_script(include_str!("links.js"))');
    expect(text.replace(/^\s*\/\/.*$/gm, "")).not.toMatch(/JavascriptInterface/);
    expect(/override fun onPostMessage\([^)]*\) \{\n(.*)\n/.exec(text)?.[1]?.trim()).toBe(
      "if (!isMainFrame || !mayOpen(sourceOrigin.toString(), view.url.orEmpty())) return",
    );
    expect(text).toContain("private external fun mayOpen(origin: String, page: String): Boolean");
    expect(rust).toMatch(/#\[no_mangle\]\nextern "system" fn Java_app_whispmind_android_Links_mayOpen</);
    expect(text).toContain('if (address == "ask") replyProxy.postMessage("yes")');
    expect(script).toContain('app.postMessage("ask")');
    // The one way out goes past the look at the address (test/LinksTest.kt).
    expect(text).toContain("else if (leadsOut(address)) open(address)");
    expect(text.match(/startActivity\(/g)).toHaveLength(1);
    expect(text.match(/\bopen\(/g)).toHaveLength(2);
    // The opener plugin's own script would hold up the same links, and ask for a command that no page may call.
    expect(rust).toMatch(/#\[cfg\(mobile\)\]\n {4}let builder = builder\.plugin\(tauri_plugin_opener::Builder::new\(\)\.open_js_links_on_click\(false\)\.build\(\)\);/);
  });

  it("hands words to go by to the recognition where Android knows of that, and no more than some", () => {
    const text = speech().replace(/^\s*\/\/.*$/gm, "");
    expect(text).toContain('"listen" -> listen(lang, asked.optString("by") == ON_PHONE, wordsIn(asked), reply)');
    // A page of an older server sends none.
    expect(text).toContain('asked.optJSONArray("words") ?: return arrayListOf()');
    expect(text).toContain("minOf(words.length(), MOST_WORDS)");
    expect(text.match(/EXTRA_BIASING_STRINGS/g)).toHaveLength(1);
    expect(text).toContain("if (Build.VERSION.SDK_INT >= 33 && words.isNotEmpty()) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, words)");
  });

  // docs/DESKTOP.md promises that a text read aloud never leaves the device.
  it("reads with no other voice than the one it chose, which needs no network", () => {
    const text = speech().replace(/^\s*\/\/.*$/gm, "");
    expect(text).toContain("!it.isNetworkConnectionRequired");
    // An engine may refuse a voice, and would then read with the one it had, or with its own.
    expect(text).not.toMatch(/voices\?*\.voice = /);
    const read = /\n {2}private fun read\([^)]*\) \{\n([\s\S]*?)\n {2}\}\n/.exec(text)![1]!;
    const [set, refused, spoken] = ["voices?.setVoice(voice) }.getOrNull() == TextToSpeech.SUCCESS", 'if (!accepted) return reply.fail("absent")', "voices?.speak("].map((part) => read.indexOf(part));
    expect(set).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(set!);
    expect(spoken).toBeGreaterThan(refused!);
    expect(text.match(/\.speak\(/g)).toHaveLength(1);
    // How fast is said before each text, measured by what the person set in Android, and kept within reason whatever the page asks for.
    const rate = read.indexOf("voices?.setSpeechRate((ownRate() * rate.coerceIn(0.5, 2.0)).toFloat())");
    expect(rate).toBeGreaterThan(refused!);
    expect(spoken).toBeGreaterThan(rate);
    expect(text).toContain('read(lang, asked.optString("text"), asked.optDouble("rate", 1.0), reply)');
    // The next engine was told nothing of the voice of the one before.
    const dropped = /\n {2}private fun dropVoices\(\) \{\n([\s\S]*?)\n {2}\}\n/.exec(text)![1]!;
    for (const what of ["voices?.shutdown()", "voices = null", "voiceFor.clear()", "reader = null"]) expect(dropped).toContain(what);
    expect(text.match(/voices = null/g)).toHaveLength(1);
  });

  // As for the speech: the listener says who asks, and Rust who may.
  it("lets a page turn on notifications only through a listener that asks Rust each time", () => {
    const [text, rust] = [notices(), read("apps/desktop/src-tauri/src/lib.rs")];
    for (const kotlin of [text, keeper()]) expect(kotlin.split("\n")[0]).toBe(activity().split("\n")[0]);
    expect(activity()).toContain("Notices.offer(this, webView)");
    expect(text).toContain('addWebMessageListener(page, "whispmindNotices", setOf("*"), Notices(activity))');
    expect(rust).toContain('getOwnPropertyDescriptor(window, "whispmindNotices")');
    expect((text + keeper()).replace(/^\s*\/\/.*$/gm, "")).not.toMatch(/JavascriptInterface/);
    expect(/override fun onPostMessage\([^)]*\) \{\n(.*)\n/.exec(text)?.[1]?.trim()).toBe(
      "if (!isMainFrame || !mayAsk(sourceOrigin.toString(), view.url.orEmpty())) return",
    );
    expect(text).toContain("private external fun mayAsk(origin: String, page: String): Boolean");
    expect(rust).toMatch(/#\[no_mangle\]\nextern "system" fn Java_app_whispmind_android_Notices_mayAsk</);
    // What the page says and what the app knows are the same words.
    const page = read("apps/web/src/lib/appNotices.ts");
    for (const what of ["can", "on", "off", "look", "here", "settings"]) {
      expect(text).toContain(`"${what}" -> `);
      expect(page).toContain(`do: "${what}"`);
    }
    for (const what of ["knowsServer", "openPage"]) {
      expect(activity()).toContain(`private external fun ${what}(`);
      expect(rust).toMatch(new RegExp(`#\\[no_mangle\\]\\nextern "system" fn Java_app_whispmind_android_MainActivity_${what}<`));
    }
    expect(rust).toContain('tell_activity(&window, "serversChanged")');
    expect(activity()).toMatch(/@Keep\n {2}fun serversChanged\(\) \{\n {4}NoticeKeeper\.keepOnly\(this, ::knowsServer\)\n {4}Servers\.keepOnly\(this, ::knowsServer\)\n/);
  });

  it("shows notifications under the shape of the themed icon, as large as Android asks", () => {
    const sign = read("apps/desktop/android/ic_notice.xml");
    const shape = / d="([^"]+)"/.exec(read("apps/desktop/android/icon/one-colour.svg"))![1]!;
    expect(/android:pathData="([^"]+)"/.exec(sign)?.[1]).toBe(shape);
    expect(sign.match(/android:(width|height)="24dp"/g)).toHaveLength(2);
    expect(sign).not.toContain("strokeWidth");
  });

  // docs/DESKTOP.md promises it.
  it("asks only the person's servers what is new, sends the cookies nowhere else, and keeps and logs nothing it should not", () => {
    const code = (kotlin: string) => kotlin.replace(/^\s*(\/\/|\/?\*).*$/gm, "");
    const [text, asking] = [code(keeper()), code(servers())];
    // One place asks, and it knows no address but that of the person's server.
    const others = text + code(widgetKeeper()) + code(widgets()) + code(widgetSetup()) + code(notices());
    expect(others).not.toMatch(/https?:\/\/|\bURL\(|openConnection|getCookie/);
    expect(asking.match(/https?:\/\//g)).toEqual(["https://"]);
    expect(asking.match(/\bURL\(/g)).toEqual(["URL("]);
    expect(asking).toContain("val address = URL(origin + path)");
    expect(text).toContain('Servers.ask(context, origin, "/api/reminders/device")');
    expect(read("apps/server/src/routes/reminders.ts")).toContain('app.get("/device"');
    expect(widgetKeeper()).toContain('private const val PATH = "/api/device/widgets"');
    expect(widgetKeeper()).toContain('Servers.ask(context, origin, "/api/tasks/check", wish)');
    expect(widgetKeeper()).toContain('Servers.ask(context, origin, "/api/databases/${Uri.encode(tick.database)}/rows/${Uri.encode(tick.row)}", changeOf(tick, mark.on), "PATCH")');
    expect(widgetSetup()).toContain('const val PATH = "/api/device/widget-choices"');
    expect(widgetSetup().match(/Servers\.ask\(context, origin, "\$PATH\?/g)).toHaveLength(2);
    expect(read("apps/server/src/routes/device-widgets.ts")).toContain('app.get("/widget-choices"');
    const order = ["instanceFollowRedirects = false", 'setRequestProperty("Cookie", it)', "connection.responseCode"].map((part) => asking.indexOf(part));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Without HTTPS only in the network that is known, and over that one.
    expect(asking).toContain("if (isSafeAnywhere(origin)) address.openConnection() else sameNetwork(context, origin)?.openConnection(address)");
    // What is written is left out of Android's backups, and no cookie goes into it.
    expect(others).not.toMatch(/\bFile\(/);
    expect(asking.match(/\bFile\(/g)).toHaveLength(1);
    expect(asking).toContain("AtomicFile(File(context.noBackupFilesDir, name))");
    expect(others + asking).not.toMatch(/\bLog\.|Logger|println|printStackTrace|getExternal|SharedPreferences/);
    // On the lock screen, what is private is for Android's setting to show.
    expect(text).toContain("setVisibility(NotificationCompat.VISIBILITY_PRIVATE)");
    expect(text).toContain("setPublicVersion(outside.build())");
    expect(text).not.toContain("VISIBILITY_PUBLIC");
    // Any app may start the activity: the page it opens is one that was kept, not one that the intent names.
    expect(activity()).toContain("(NoticeKeeper.pressed(this, intent) ?: WidgetKeeper.pressed(this, intent))?.let(::openPage)");
    expect(activity()).not.toMatch(/intent\.(data|get\w*Extra)/);
  });

  // Whatever a server answers: these were tried on a device, here only that the guards stay.
  it("lets no answer of a server end the app, and takes no more of it than a server of ours sends", () => {
    const text = keeper();
    const server = read("apps/server/src/device-notices.ts");
    for (const name of ["REMINDERS_MAX", "NEWS_MAX"]) {
      const most = new RegExp(`\\b${name} = (\\d+)`);
      expect(most.exec(text)?.[1]).toBe(most.exec(server)![1]);
      expect(text).toMatch(new RegExp(`answer\\.entries\\("\\w+", ${name}\\)`));
    }
    expect(text).not.toMatch(/answer\.items\(/);
    // Deeply nested lists end the parser with an Error, which is no Exception.
    for (const [kotlin, parsing] of [[servers(), "JSONObject(text.orEmpty())"], [notices(), "JSONObject(message.data.orEmpty())"]] as const)
      expect(kotlin.slice(kotlin.indexOf(parsing)).match(/catch \(_: (\w+)\)/)?.[1]).toBe("Throwable");
    expect(text).toContain("for (origin in asked.allKeys()) runCatching {");
    // Each call of `show` but its own declaration.
    expect(text.match(/(?<!fun )\bshow\(context/g)).toHaveLength(2);
    expect(text.match(/runCatching \{ show\(context/g)).toHaveLength(2);
    // The same for the widgets: each text and list of an answer has its limit.
    const [kept, sent] = [widgetKeeper(), read("apps/server/src/device-widgets.ts")];
    expect(/\bITEMS_MAX = (\d+)/.exec(kept)?.[1]).toBe(/\bTODAY_MAX = (\d+)/.exec(sent)![1]);
    expect(kept).toContain('json.optJSONArray("items").objects().take(ITEMS_MAX)');
    for (const name of ["what", "title", "from", "color"]) expect(kept).toContain(`${name} = json.text("${name}").take(TITLE_MAX)`);
    expect(kept).toContain("for (origin in kept.widgets.values.toSet()) runCatching {");
    // And for a list: as many columns, and as many widgets in one request, as the server takes.
    expect(/\bCELLS_MAX = (\d+)/.exec(kept)?.[1]).toBe(/\bCOLUMNS_MAX = (\d+)/.exec(read("apps/server/src/device-lists.ts"))![1]);
    expect(/\bCOLUMNS = (\d+)/.exec(read("apps/desktop/android/WidgetChoices.kt"))?.[1]).toBe(/\bCELLS_MAX = (\d+)/.exec(kept)![1]);
    expect(sent).toContain(`.min(1).max(${/\bWISHES_MAX = (\d+)/.exec(kept)?.[1]}),`);
  });

  it("asks nothing for notifications while Android allows none, and goes on asking for the widgets", () => {
    const text = keeper();
    expect(text).toContain("val asked = if (manager(app).areNotificationsEnabled()) synchronized(this) { read(app) } else JSONObject()");
    // On a thread of their own, so that neither waits for a server that takes its time with the other.
    expect(text).toMatch(/\n {4}WidgetKeeper\.look\(app, force, through\)\n {4}rounds\.begin\(done = through\) \{\n/);
    for (const kotlin of [text, widgetKeeper()]) expect(kotlin).toContain("private val rounds = Rounds()");
    expect(widgetKeeper() + widgets() + servers()).not.toContain("areNotificationsEnabled");
  });

  it("looks at the servers also on a network without internet, where Android lets it", () => {
    const text = keeper();
    expect(text.match(/JobInfo\.Builder\(/g)).toHaveLength(2);
    expect(text.match(/\bonAnyNetwork\(job\)\./g)).toHaveLength(2);
    expect(text.match(/setRequiredNetworkType\(/g)).toHaveLength(1);
    expect(text).toContain("if (Build.VERSION.SDK_INT < 28) return job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)");
    expect(text).not.toMatch(/NET_CAPABILITY_(INTERNET|VALIDATED)/);
    // And the job that a press in a widget starts, at once or, where Android has no more of that for the day, later.
    expect(widgetKeeper().match(/jobs\.schedule\(NoticeKeeper\.onAnyNetwork\(/g)).toHaveLength(2);
    expect(widgetKeeper().match(/jobs\.schedule\(/g)).toHaveLength(2);
  });

  it("has widgets with the same texts in every language, kept off the lock screen, that name what is there", () => {
    const res = (name: string) => read(`apps/desktop/android/res/${name}`);
    const texts = (folder: string) => [...withoutComments(res(`${folder}/widgets.xml`)).matchAll(/<string name="(\w+)">([^<]+)<\/string>/g)].map(([, key, text]) => [key!, text!] as const);
    const english = texts("values");
    expect(english.length).toBeGreaterThan(25);
    const placeholders = (text: string) => text.match(/%\d\$[sd]|%/g) ?? [];
    for (const language of ["de", "fr", "es", "it", "tr", "ar"]) {
      const translated = texts(`values-${language}`);
      expect(translated.map(([key]) => key), language).toEqual(english.map(([key]) => key));
      expect(translated.map(([, text]) => placeholders(text)), language).toEqual(english.map(([, text]) => placeholders(text)));
      // An apostrophe ends the text unless a stroke stands before it.
      for (const [key, text] of translated) expect(text, `${language} ${key}`).not.toMatch(/(^|[^\\])'/);
    }
    // The setup, which only one of them has: up to Android 11, a person would be asked something at each of the others too.
    expect(res("xml/widget_list.xml")).toContain('android:configure="app.whispmind.android.WidgetSetup"');
    expect(res("xml/widget_list.xml")).toContain('android:widgetFeatures="reconfigurable"');
    for (const name of ["today", "tasks", "quick"]) expect(res(`xml/widget_${name}.xml`)).not.toContain("android:configure");
    for (const name of ["today", "tasks", "quick", "list"]) {
      const [before, since] = [res(`xml/widget_${name}.xml`), withoutComments(res(`xml-v36/widget_${name}.xml`))];
      expect(before).toContain('android:widgetCategory="home_screen"');
      expect(since.replace("\n\n", "\n")).toBe(before.replace('"home_screen"', '"home_screen|not_keyguard"'));
    }
    // A widget and a shortcut lead only to the places that the app knows, and the web app to what they ask for.
    const places = [...read("apps/desktop/android/WidgetRows.kt").matchAll(/^ {6}"(\w+)" -> "(\/.*)"$/gm)].map((m) => [m[1], m[2]]);
    expect(places).toEqual([["today", "/"], ["tasks", "/tasks"], ["note", "/?capture"], ["search", "/?search"], ["assistant", "/?panel=assistant"]]);
    const shortcuts = [...res("xml/shortcuts.xml").matchAll(/android:name="app\.whispmind\.place"\s+android:value="(\w+)"/g)].map((m) => m[1]);
    expect(shortcuts).toEqual(["note", "search", "tasks", "assistant"]);
    expect(widgetKeeper()).toContain('const val PLACE = "app.whispmind.place"');
    const shell = read("apps/web/src/components/AppShell.tsx");
    for (const what of ["capture", "search", "panel"]) expect(shell).toContain(`params.has("${what}")`.replace('has("panel")', 'get("panel")'));
    // The kinds and the colours are those of the server.
    expect([...read("apps/desktop/android/WidgetRows.kt").matchAll(/^ {2}[A-Z]+\("(\w+)"\),$/gm)].map((m) => m[1])).toEqual(["today", "tasks", "list"]);
    for (const color of OPTION_COLORS) expect(widgets()).toContain(`"${color}" to 0xFF`);
  });

  it("ends listening with the page, and when the app is no longer on screen", () => {
    expect(read("apps/desktop/src-tauri/src/lib.rs")).toContain('env.call_method(activity, method, "()V", &[])');
    expect(read("apps/desktop/src-tauri/src/lib.rs")).toContain('tell_activity(&window, "pageLeft")');
    // Kept under its name when the build shortens the others.
    expect(activity()).toMatch(/@Keep\n {2}fun pageLeft\(\) \{\n {4}speech\?\.quiet\(\)/);
    expect(activity()).toMatch(/override fun onStop\(\) \{\n {4}speech\?\.quiet\(\)/);
  });

  it("allows plain HTTP and trusts added authorities, and sets nothing else", () => {
    const tags = [...withoutComments(settings()).matchAll(/<(?![/?])([^>]*?)\s*\/?>/g)].map((m) => m[1]);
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

const where = (name: string) => execFileSync("bash", ["-c", 'command -v "$1"', "bash", name], { encoding: "utf8" }).trim();
const USED = ["awk", "bash", "cat", "cmp", "cp", "cut", "dirname", "find", "grep", "head", "ls", "mkdir", "mktemp", "rm", "sed", "sort", "tr", "wc"];

// A folder with the programs the scripts use but none for checksums, and the ones given as a text of their own.
function toolbox(own: Record<string, string>, also: string[] = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-tools-"));
  folders.push(dir);
  for (const name of [...USED, ...also]) fs.symlinkSync(where(name), path.join(dir, name));
  for (const [name, text] of Object.entries(own)) fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${text}`, { mode: 0o755 });
  return dir;
}

// What the tools say of a good .apk, as far as the script reads it.
const android = {
  aapt2: `case "$*" in
"dump badging "*) cat << 'END'
package: name='app.whispmind.android' versionCode='6001000'
minSdkVersion:'24'
targetSdkVersion:'37'
uses-permission: name='android.permission.INTERNET'
uses-permission: name='android.permission.ACCESS_LOCAL_NETWORK'
uses-permission: name='android.permission.RECORD_AUDIO'
uses-permission: name='android.permission.MODIFY_AUDIO_SETTINGS'
uses-permission: name='android.permission.POST_NOTIFICATIONS'
uses-permission: name='android.permission.RECEIVE_BOOT_COMPLETED'
uses-permission: name='android.permission.SCHEDULE_EXACT_ALARM' maxSdkVersion='32'
uses-permission: name='android.permission.USE_EXACT_ALARM'
uses-permission: name='android.permission.ACCESS_NETWORK_STATE'
uses-permission: name='app.whispmind.android.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'
feature-group: label=''
  uses-feature-not-required: name='android.hardware.microphone'
native-code: 'arm64-v8a' 'x86_64'
END
;;
"dump xmltree --file AndroidManifest.xml "*) echo 'A: android:networkSecurityConfig(0x01010527)=@0x7f0f0002'
echo 'A: android:name(0x01010003)="android.speech.RecognitionService" (Raw: "android.speech.RecognitionService")'
echo 'A: android:name(0x01010003)="android.intent.action.TTS_SERVICE" (Raw: "android.intent.action.TTS_SERVICE")'
echo 'A: android:name(0x01010003)="android.media.action.IMAGE_CAPTURE" (Raw: "android.media.action.IMAGE_CAPTURE")'
cat << 'END'
      E: activity (line=55)
        A: android:name(0x01010003)="app.whispmind.android.MainActivity" (Raw: "app.whispmind.android.MainActivity")
        A: android:exported(0x01010010)=true
          E: meta-data (line=60)
            A: android:name(0x01010003)="android.app.shortcuts" (Raw: "android.app.shortcuts")
${["receiver NoticesReceiver", "service NoticesJob", "receiver WidgetPress", "service WidgetRowsService", "activity WidgetSetup", "receiver TodayWidget", "receiver TasksWidget", "receiver QuickWidget", "receiver ListWidget"]
  .map((part) => part.split(" "))
  .map(([kind, name]) => `      E: ${kind} (line=84)\n        A: android:name(0x01010003)="app.whispmind.android.${name}" (Raw: "app.whispmind.android.${name}")\n        A: android:exported(0x01010010)=false`)
  .join("\n")}
      E: receiver (line=163)
        A: android:name(0x01010003)="androidx.profileinstaller.ProfileInstallReceiver" (Raw: "androidx.profileinstaller.ProfileInstallReceiver")
        A: android:exported(0x01010010)=true
      E: provider (line=170)
        A: android:name(0x01010003)="androidx.core.content.FileProvider" (Raw: "androidx.core.content.FileProvider")
        A: android:exported(0x01010010)=false
        A: android:authorities(0x01010018)="app.whispmind.android.fileprovider" (Raw: "app.whispmind.android.fileprovider")
END
;;
"dump resources "*) cat << 'END'
resource 0x7f0f0002 xml/network_security_config
  () (file) res/8G.xml type=XML
${["list", "quick", "tasks", "today"].map((name, n) => `resource 0x7f12000${n} xml/widget_${name}\n  () (file) res/${name}.xml type=XML\n  (v36) (file) res/${name}36.xml type=XML`).join("\n")}
END
;;
"dump xmltree --file res/"*36.xml*) echo 'A: android:widgetCategory(0x010103c4)=0x00000009' ;;
"dump xmltree --file res/8G.xml "*) printf 'cleartextTrafficPermitted=true\\nsrc="system"\\nsrc="user"\\n' ;;
*) exit 1 ;;
esac
`,
  zipalign: 'echo "Verification successful"\n',
  readelf: 'echo "  LOAD 0x000000 0x000000 0x000000 0x0100 0x0100 R E 0x4000"\n',
  unzip: `if [ "$1" = "-l" ]; then echo "2 files"; exit; fi
for abi in arm64-v8a x86_64; do mkdir -p "$5/lib/$abi" && : > "$5/lib/$abi/libapp.so"; done
`,
};
function check(tools: string, ...options: string[]) {
  const apk = path.join(project(), "app.apk");
  fs.writeFileSync(apk, "The app.\n");
  return bash([apkScript, apk, tools, path.join(tools, "readelf"), ...options], { ...process.env, PATH: tools });
}

// Linux has sha256sum; older versions of macOS, where people build the app too, have only shasum.
describe("the scripts' tool for checksums", () => {
  // Knows the one way it is meant to be called.
  const shasum = () => ({ shasum: `[ "$*" = "-a 256" ] && exec ${where("sha256sum")}\n` });
  const missing = /^::error::[^\n]*sha256sum[^\n]*shasum[^\n]*\n$/;

  it("is shasum where there is no sha256sum, for the project", () => {
    const [expected, dir] = [project(), project()];
    const before = run([expected], HASH, toolbox({}, ["sha256sum"]));
    expect(before.code).toBe(0);
    expect(run([dir], HASH, toolbox(shasum()))).toEqual(before);
    expect(contents(dir)).toEqual(contents(expected));

    const other = project({ [ACTIVITY]: generated[ACTIVITY].replace("today", "since the last update") });
    const { code, out } = run([other], HASH, toolbox(shasum()));
    expect(code).toBe(1);
    expect(out).toMatch(/^::error::Tauri's Android template changed: expected a MainActivity\.kt with the SHA-256 /);
  });

  it("stops the script for the project when there is neither, and leaves the project as it was", () => {
    const dir = project();
    const before = contents(dir);
    const { code, out } = run([dir], HASH, toolbox({}));
    expect(code).toBe(1);
    expect(out).toMatch(missing);
    expect(contents(dir)).toEqual(before);
    // Looking whether the changes are still there takes none.
    expect(run([dir], HASH).code).toBe(0);
    expect(run(["--verify", dir], undefined, toolbox({})).code).toBe(0);
  });

  it("is shasum where there is no sha256sum, for the .apk", () => {
    const { code, out } = check(toolbox({ ...android, ...shasum() }));
    expect(out).toContain(`9 bytes, SHA-256 ${crypto.createHash("sha256").update("The app.\n").digest("hex")}\n`);
    expect(out).toMatch(/\nThe \.apk is as expected\.\n$/);
    expect(code).toBe(0);
    expect(check(toolbox(android, ["sha256sum"]))).toEqual({ code, out });
  });

  it("stops the script for the .apk when there is neither, before it reads anything", () => {
    const { code, out } = check(toolbox(android));
    expect(code).toBe(1);
    expect(out).toMatch(missing);
  });
});

// No pull request builds the .apk: a judgement lost here would show only once a bad one had been given out.
describe("the check of a finished .apk", () => {
  type Tool = keyof typeof android | "apksigner";
  const good: Record<Tool, string> = { ...android, apksigner: 'echo "Verifies"\n' };
  const verdict = (tools: Partial<Record<Tool, string>>, ...options: string[]) => {
    const { code, out } = check(toolbox({ ...good, ...tools }, ["sha256sum"]), ...options);
    const stops = out.split("\n").filter((line) => line.startsWith("::error::"));
    return { code, out, stops: stops.map((line) => line.replace("::error::The .apk is not as expected: ", "").trim()) };
  };
  /** The good stand-in with one thing it says changed. */
  const instead = (tool: Tool, from: string, to: string) => {
    expect(good[tool]).toContain(from);
    return { [tool]: good[tool].replace(from, to) };
  };
  const uses = (name: string) => `uses-permission: name='android.permission.${name}'\n`;
  const levels = "targetSdkVersion:'37'\n";
  const reference = "A: android:networkSecurityConfig(0x01010527)=@0x7f0f0002";
  const [arm, intel] = ["lib/arm64-v8a/libapp.so", "lib/x86_64/libapp.so"];

  it("lets a good one pass, with and without its signature", () => {
    for (const options of [[], ["--signed"]]) {
      const { code, out, stops } = verdict({}, ...options);
      expect(stops).toEqual([]);
      expect(out).toMatch(/\nThe \.apk is as expected\.\n$/);
      expect(code).toBe(0);
    }
  });

  const cases: [string, () => Partial<Record<Tool, string>>, string[]][] = [
    ["another package", () => instead("aapt2", "name='app.whispmind.android'", "name='app.example.android'"), ["its package is not app.whispmind.android."]],
    ["another minimum level", () => instead("aapt2", "minSdkVersion:'24'", "minSdkVersion:'21'"), ["its minimum level is not 24 (Android 7)."]],
    ["another target level", () => instead("aapt2", levels, "targetSdkVersion:'36'\n"), ["its target level is not 37 (Android 17)."]],
    ["no permission for the network", () => instead("aapt2", uses("INTERNET"), ""), ["it does not name the permission INTERNET."]],
    [
      "no permission for the home network",
      () => instead("aapt2", uses("ACCESS_LOCAL_NETWORK"), ""),
      ["it does not name the permission ACCESS_LOCAL_NETWORK."],
    ],
    ["no permission to record", () => instead("aapt2", uses("RECORD_AUDIO"), ""), ["it does not name the permission RECORD_AUDIO."]],
    [
      "no permission for the audio settings",
      () => instead("aapt2", uses("MODIFY_AUDIO_SETTINGS"), ""),
      ["it does not name the permission MODIFY_AUDIO_SETTINGS."],
    ],
    ...NOTICES.map((name): [string, () => Partial<Record<Tool, string>>, string[]] => {
      const short = name.replace("android.permission.", "");
      return [`no permission ${short}`, () => instead("aapt2", uses(short), ""), [`it does not name the permission ${short}.`]];
    }),
    [
      "the older permission for exact alarms on newer versions of Android too",
      () => instead("aapt2", " maxSdkVersion='32'", ""),
      [
        "it does not name the permission SCHEDULE_EXACT_ALARM, for Android 12 and earlier alone.",
        "it names another permission: uses-permission: name='android.permission.SCHEDULE_EXACT_ALARM'",
      ],
    ],
    ...["NoticesReceiver", "NoticesJob", "WidgetPress", "WidgetRowsService", "TodayWidget", "TasksWidget", "QuickWidget"].map((name): [string, () => Partial<Record<Tool, string>>, string[]] => [
      `no ${name}`,
      () => instead("aapt2", `="app.whispmind.android.${name}" (Raw: "app.whispmind.android.${name}")`, '="other"'),
      [`its manifest does not name ${name}.`],
    ]),
    [
      "a part that other apps can start",
      () =>
        instead(
          "aapt2",
          `(Raw: "app.whispmind.android.WidgetPress")\n        A: android:exported(0x01010010)=false`,
          `(Raw: "app.whispmind.android.WidgetPress")\n        A: android:exported(0x01010010)=true`,
        ),
      ["of its own parts, other apps can start not the window alone, but: app.whispmind.android.MainActivity app.whispmind.android.WidgetPress"],
    ],
    ["no shortcuts", () => instead("aapt2", '="android.app.shortcuts"', '="other"'), ["its manifest does not name the shortcuts of its icon."]],
    ["a widget for the lock screen", () => instead("aapt2", "=0x00000009", "=0x00000003"), ["today", "tasks", "quick", "list"].map((name) => `its widget ${name} may be shown on the lock screen (category 0x00000003).`)],
    [
      "a widget without a word on the lock screen",
      () => instead("aapt2", "\n  (v36) (file) res/tasks36.xml type=XML", ""),
      ["its widget tasks may be shown on the lock screen (category none)."],
    ],
    [
      "a microphone it can't do without",
      () => instead("aapt2", "uses-feature-not-required: name='android.hardware.microphone'", "uses-feature: name='android.hardware.microphone'"),
      ["it does not say that it runs without a microphone."],
    ],
    [
      "no place for a photo",
      () => instead("aapt2", '="app.whispmind.android.fileprovider"', '="app.whispmind.android.other"'),
      ["its manifest has no file provider for photos (app.whispmind.android.fileprovider)."],
    ],
    ...["android.speech.RecognitionService", "android.intent.action.TTS_SERVICE", "android.media.action.IMAGE_CAPTURE"].map((name): [string, () => Partial<Record<Tool, string>>, string[]] => [
      `no word that it looks for ${name}`,
      () => instead("aapt2", `="${name}" (Raw: "${name}")`, '="other"'),
      [`its manifest does not say that it looks for ${name}.`],
    ]),
    [
      "one more permission",
      () => instead("aapt2", uses("INTERNET"), uses("INTERNET") + uses("CAMERA")),
      [`it names another permission: ${uses("CAMERA").trim()}`],
    ],
    [
      "more permissions, one of them for some versions of Android only",
      () =>
        instead(
          "aapt2",
          uses("INTERNET"),
          `${uses("INTERNET")}uses-permission-sdk-23: name='android.permission.CAMERA'\n${uses("RECORD_AUDIO").trim()} maxSdkVersion='30'\n`,
        ),
      [
        "it names another permission: uses-permission-sdk-23: name='android.permission.CAMERA'",
        `it names another permission: ${uses("RECORD_AUDIO").trim()} maxSdkVersion='30'`,
      ],
    ],
    ["debugging on", () => instead("aapt2", levels, `${levels}application-debuggable\n`), ["it can be debugged."]],
    ["a processor it does not name", () => instead("aapt2", " 'x86_64'", ""), ["it does not name x86_64 among its processors."]],
    [
      "no network settings",
      () => instead("aapt2", reference, "A: android:label(0x01010001)=@0x7f0f0001"),
      ["its manifest names no network settings (networkSecurityConfig).", "the file of its network settings was not found among its resources."],
    ],
    [
      "network settings whose file is missing",
      () => instead("aapt2", "resource 0x7f0f0002", "resource 0x7f0f0003"),
      ["the file of its network settings was not found among its resources."],
    ],
    [
      "the switch for plain HTTP",
      () => instead("aapt2", `echo '${reference}'`, `printf '${reference}\\nA: android:usesCleartextTraffic(0x010104ec)=true\\n'`),
      ["its manifest has the switch for plain HTTP (usesCleartextTraffic)."],
    ],
    [
      "no plain HTTP",
      () => instead("aapt2", "cleartextTrafficPermitted=true", "cleartextTrafficPermitted=false"),
      ["its network settings do not allow plain HTTP."],
    ],
    [
      "no trust in the system's authorities",
      () => instead("aapt2", 'src="system"\\n', ""),
      ["its network settings do not trust the system's certificate authorities."],
    ],
    [
      "no trust in the authorities added on the device",
      () => instead("aapt2", 'src="user"\\n', ""),
      ["its network settings do not trust the certificate authorities added on the device."],
    ],
    [
      "libraries for one more processor",
      () => instead("unzip", "arm64-v8a x86_64", "arm64-v8a armeabi-v7a x86_64"),
      ["its libraries are not for arm64-v8a and x86_64 alone, but for: arm64-v8a armeabi-v7a x86_64"],
    ],
    ["no libraries", () => ({ unzip: "exit 0\n" }), ["its libraries are not for arm64-v8a and x86_64 alone, but for: none"]],
    ["files that are not aligned", () => ({ zipalign: 'echo "Verification FAILED"\nexit 1\n' }), ["zipalign finds it not aligned for 16 KB pages."]],
    [
      "segments for 4 KB pages",
      () => instead("readelf", "0x4000", "0x1000"),
      [`libraries whose segments are not aligned to 16 KB (0x4000): ${arm} (0x1000) ${intel} (0x1000)`],
    ],
    [
      "libraries readelf can't read",
      () => ({ readelf: "exit 1\n" }),
      [`libraries whose segments are not aligned to 16 KB (0x4000): ${arm} (none) ${intel} (none)`],
    ],
  ];
  it.each(cases)("stops at %s", (_name, tools, expected) => {
    const { code, out, stops } = verdict(tools());
    expect(stops).toEqual(expected);
    expect(code).toBe(1);
    expect(out).not.toContain("The .apk is as expected.");
  });

  it("stops at a signature that is refused, when it is asked for the signature", () => {
    const apksigner = 'echo "DOES NOT VERIFY"\nexit 1\n';
    const { code, stops } = verdict({ apksigner }, "--signed");
    expect(stops).toEqual(["apksigner does not accept its signature."]);
    expect(code).toBe(1);
    expect(verdict({ apksigner }).code).toBe(0);
  });

  it("names everything that is wrong in one go", () => {
    const { code, stops } = verdict({ ...instead("aapt2", levels, "targetSdkVersion:'36'\n"), zipalign: "exit 1\n" });
    expect(stops).toEqual(["its target level is not 37 (Android 17).", "zipalign finds it not aligned for 16 KB pages."]);
    expect(code).toBe(1);
  });

  // AndroidX brings one of its own, which gives the app nothing: it only keeps other apps' messages out.
  it("shows the one permission a library adds", () => {
    const own = "uses-permission: name='app.whispmind.android.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'\n";
    expect(verdict({}).out).toContain(`== Other permissions (from libraries)\n${own}\n`);
    const { code, out, stops } = verdict(instead("aapt2", own, ""));
    expect(out).toContain("== Other permissions (from libraries)\nnone\n");
    expect(stops).toEqual([]);
    expect(code).toBe(0);
  });
});

// macOS gives a signed app the microphone only with both: a text that says what for, and the entitlement. The web view's
// own speech recognition, the other way the voice chat hears, needs a text of its own: without it, every start fails.
describe("the microphone in the macOS app", () => {
  const keys = (name: string) => [...withoutComments(read(name)).matchAll(/<key>([^<]+)<\/key>\s*<(true|string)(?:\/>|>([^<]*)<)/g)];

  it("is asked for with a reason, as is speech recognition, and Info.plist sets nothing else over Tauri's own", () => {
    const found = keys("apps/desktop/src-tauri/Info.plist");
    expect(found.map((m) => m[1])).toEqual(["NSMicrophoneUsageDescription", "NSSpeechRecognitionUsageDescription"]);
    expect(found[0]![3]).toMatch(/microphone.*\.$/);
    expect(found[1]![3]).toMatch(/into text\..*Apple.*\.$/);
  });

  it("is allowed under the hardened runtime, beside what Node needs", () => {
    expect(keys("apps/desktop/src-tauri/Entitlements.plist").map((m) => [m[1], m[2]])).toEqual([
      ["com.apple.security.cs.allow-jit", "true"],
      ["com.apple.security.cs.allow-unsigned-executable-memory", "true"],
      ["com.apple.security.cs.disable-library-validation", "true"],
      ["com.apple.security.device.audio-input", "true"],
    ]);
  });
});
