import type { SignInDevice } from "@whispmind/shared";

/** The first that fits counts: a browser also names those it descends from, and Chrome names Safari. */
const BROWSERS: [name: string, sign: RegExp][] = [
  ["Edge", /\bEdg(e|A|iOS)?\//],
  ["Opera", /\b(OPR|OPT|Opera)\//],
  ["Samsung Internet", /\bSamsungBrowser\//],
  ["Vivaldi", /\bVivaldi\//],
  ["Yandex", /\bYaBrowser\//],
  ["DuckDuckGo", /\b(DuckDuckGo|Ddg)\//],
  ["Firefox", /\b(Firefox|FxiOS)\//],
  ["Chrome", /\b(Chrome|Chromium|CriOS)\//],
  // On Linux it is another browser on the same engine, or the app for computers.
  ["Safari", /^(?!.*\bLinux\b).*\bVersion\/.*\bSafari\//],
];
/**
 * Android names Linux, and an iPhone "Mac OS X". An iPad gives itself out as a Mac: only some browsers tell which it is, by a
 * name they have on one of the two alone. Otherwise both are said, or somebody would look in vain for an iPad they lost.
 */
const SYSTEMS: [name: string, sign: RegExp][] = [
  ["Android", /\bAndroid\b/],
  ["iPhone", /\biPhone\b/],
  ["iPad", /\biPad\b|\bMacintosh\b.*\b(CriOS|FxiOS|EdgiOS)\//],
  ["Windows", /\bWindows\b/],
  ["ChromeOS", /\bCrOS\b/],
  ["Mac", /\bMacintosh\b.*\b(Chrome|Firefox)\//],
  ["Mac / iPad", /\bMacintosh\b/],
  ["Linux", /\bLinux\b/],
];
/** A web view of an app that adds no name of its own, as Whispmind's: Android's says so, and a Mac's names no browser. */
const APP = /; wv\).*\bSafari\/[\d.]+$|\bMacintosh\b.*\(KHTML, like Gecko\)$/;

const nameIn = (list: typeof BROWSERS, userAgent: string) => list.find(([, sign]) => sign.test(userAgent))?.[0] ?? null;

/**
 * On what kind of device somebody signs in, by what their browser says of itself; null when that says nothing. Only names
 * from the lists above are kept: neither versions nor models, nor anything the browser wrote.
 */
export function deviceOf(userAgent: string | undefined): SignInDevice | null {
  // Any length can be sent, and no browser's is longer.
  const said = (userAgent ?? "").slice(0, 500);
  const system = nameIn(SYSTEMS, said);
  const app = APP.test(said);
  // Another app's web view, such as that of a chat: not the browser it is made from.
  const browser = app || /; wv\)/.test(said) ? null : nameIn(BROWSERS, said);
  return system || browser ? { app, browser, system } : null;
}
