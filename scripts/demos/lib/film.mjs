// Opens the app as one of the people, ready to be filmed.
import { readFileSync } from "node:fs";
import { BASE, apiOf, followClock, launch } from "./browser.mjs";
import { microphone } from "./mic.mjs";
import { Take } from "./take.mjs";
import { LOCALE } from "./words.mjs";

const STATE = process.env.STATE ?? "/work/state";
export const OUT = process.env.OUT ?? "/work/out";
export const world = () => JSON.parse(readFileSync(`${STATE}/world.json`, "utf8"));

/** A window of the app: signed in as `who` (nobody when null), its sidebar shut unless `sidebar` says otherwise. `mic`: it hears what the scene plays. */
export async function open(browser, { who = "ada", start = "/", width = 900, height = 540, scale = 2, phone = false, sidebar = false, mic = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    locale: LOCALE,
    timezoneId: "Europe/Berlin",
    colorScheme: "light",
    ...(phone ? { hasTouch: true, isMobile: true } : {}),
    ...(who ? { storageState: `${STATE}/${who}.json` } : {}),
  });
  if (!sidebar) await ctx.addInitScript(() => localStorage.setItem("whispmind-sidebar-collapsed", "1"));
  if (mic) await ctx.addInitScript(microphone);
  await followClock(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(BASE + (typeof start === "function" ? start(world()) : start));
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1200);
  return { ctx, page, api: apiOf(page) };
}

/** Scrolls the page before the filming starts. */
export async function scrolled(page, by) {
  const { width, height } = page.viewportSize();
  await page.mouse.move(width / 2, height * 0.7);
  await page.mouse.wheel(0, by);
  await page.waitForTimeout(400);
}

/** Films one scene in one window; `scene` gets the take, the page and the ids of the sample data. */
export async function film(name, options, scene) {
  const browser = await launch();
  const { page, api } = await open(browser, options);
  await options.before?.(page, api, world());
  if (options.scroll) await scrolled(page, options.scroll);
  const take = await Take.start(page, `${OUT}/${name}/take`, options);
  await scene(take, page, world(), { browser });
  take.end();
  await browser.close();
}
