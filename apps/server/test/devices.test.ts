import { describe, expect, it } from "vitest";
import { deviceOf } from "../src/auth/devices.js";

describe("the kind of a device", () => {
  const PHONE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
  const LAPTOP = "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0";
  const CHROME = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0";
  const WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
  it.each([
    [PHONE, false, "Chrome", "Android"],
    [LAPTOP, false, "Firefox", "Linux"],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`, false, "Chrome", "Windows"],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/143.0.0.0`, false, "Edge", "Windows"],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 OPR/125.0.0.0`, false, "Opera", "Windows"],
    [`Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36`, false, "Samsung Internet", "Android"],
    [`Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${CHROME} Safari/537.36`, false, "Chrome", "ChromeOS"],
    [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} Version/26.0 Safari/605.1.15`, false, "Safari", "Mac / iPad"],
    [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Safari/537.36`, false, "Chrome", "Mac"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0", false, "Firefox", "Mac"],
    // An iPad says it is a Mac, but for the name of its browser.
    [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT} CriOS/143.0.0.0 Version/26.0 Safari/605.1.15`, false, "Chrome", "iPad"],
    [`Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) ${WEBKIT} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, false, "Chrome", "iPad"],
    [`Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1`, false, "Safari", "iPhone"],
    [`Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, false, "Chrome", "iPhone"],
    // On the home screen of an iPhone, no browser is named.
    [`Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${WEBKIT} Mobile/15E148`, false, null, "iPhone"],
    // The web views of the app, for Android and for a Mac (an iPad's home screen says the same); that of another app; and the engine of the app on Linux.
    [`Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36`, true, null, "Android"],
    [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${WEBKIT}`, true, null, "Mac / iPad"],
    [`Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Chat/5.0`, false, null, "Android"],
    [`Mozilla/5.0 (X11; Linux x86_64) ${WEBKIT} Version/26.0 Safari/605.1.15`, false, null, "Linux"],
  ])("%s", (userAgent, isApp, browser, system) => {
    expect(deviceOf(userAgent)).toEqual({ app: isApp, browser, system });
  });

  it("is unknown when nothing known is said, and stops reading what no browser sends", () => {
    for (const said of [undefined, "", "curl/8.17.0", "<b>Phone</b>", `${"x".repeat(100_000)} Windows`]) expect(deviceOf(said)).toBeNull();
  });
});
