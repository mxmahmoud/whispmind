// A routine that looks for tips for the guests is set up in a few words, and at 7:30 the app runs it by itself: the new rows
// come into the open list. The server's clock must stand a few minutes before 7:30 in Berlin when it starts (see run.sh).
import { launch } from "../lib/browser.mjs";
import { OUT, open, scrolled, world } from "../lib/film.mjs";
import { Take } from "../lib/take.mjs";
import { by, t } from "../lib/words.mjs";

const SERVICE = process.env.SERVICE ?? "http://wm-service:9000";
const w = world();
const browser = await launch();
const { page, api } = await open(browser, { start: "/", width: 906, height: 544 });

/* ---------- Without filming: what an administrator allows once, and the list's columns side by side ---------- */
await api("PATCH", "/api/admin/plugins/assistant", {
  enabled: true,
  values: { provider: "openai", address: `${SERVICE}/v1`, model: "demo", webService: "searx", webAddress: SERVICE, webAllowPrivate: true },
});
await api("PUT", "/api/admin/settings", { aiRuns: true, aiAutomations: true, aiWeb: true });
const { id, columns, views } = w.tips;
// The reasons of the ratings stay in the rows: in a few seconds nobody reads a sixth column.
const widths = by({
  en: { title: 240, Kind: 96, Date: 116, Price: 80, Rating: 108 },
  de: { title: 240, Kind: 88, Date: 110, Price: 76, Rating: 126 },
});
const shown = [...Object.entries(widths).map(([name, width]) => ({ propertyId: columns[name], width })), { propertyId: columns.Why, hidden: true }];
const sorts = [{ propertyId: columns.Rating, direction: "desc" }];
await api("PATCH", `/api/databases/${id}/views/${views["Best first"]}`, { config: { sorts, columns: shown } });

/* ---------- Setting it up: the time, the words, the switch ---------- */
const section = (name) => page.locator(`[data-routine-section=${name}]`);
const head = (name) => section(name).locator("> button");
await page.goto(new URL("/routines", page.url()).href);
await page.locator("[data-routine-starter=web]").first().click();
await page.locator("[data-routine-name]").fill(t("Fresh tips every morning"));
await head("result").click();
await section("result").getByRole("button", { name: t("Choose a database") }).click();
await section("result").getByText(t("Tips for guests")).click();
await section("result").getByText(t("Rate the entries")).locator("xpath=following::*[@role='switch'][1]").click();
await head("when").click();
await page.waitForTimeout(600);

const setup = await Take.start(page, `${OUT}/routine/setup`);
Object.assign(setup, { x: 520, y: 330 });
// The whole dialog, without the round button at the lower right of the page behind it.
await setup.look({ x: 436, y: 272 }, 1.115);
setup.say(t("Plan a daily web search"));
await setup.hold(0.25);
// The browser draws the list of a select outside the page, where no picture shows it: the keys choose from it.
await setup.click(section("when").locator("select").first(), 0.45, { dx: 34, dy: 4 });
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await setup.hold(0.3);
await setup.click(section("when").locator("input[type=time]").first(), 0.3, { dx: -34, dy: 8 }); // On the hours, below their middle.
for (const digit of "0730") {
  await page.keyboard.press(digit);
  await setup.hold(0.12);
}
await setup.hold(0.3);
await setup.click(head("what"), 0.45, { dx: 170 });
setup.say(t("Say what you are looking for"));
await setup.cut(300);
await setup.click(section("what").locator("[contenteditable=true], textarea").first(), 0.3);
setup.hidden = true;
await setup.type(t("Find concerts, markets and walks in and around Seebach for the next two weeks."), 55);
await setup.hold(0.5);
setup.hidden = false;
// Both at the lower right corner, where the pointer covers neither the word nor the switch.
await setup.click(page.getByRole("button", { name: t("Save") }), 0.45, { dx: 20, dy: 8 });
await page.getByText(t("Not on yet")).waitFor();
setup.say(t("Switch it on"));
await setup.click(page.locator("[data-routine-editor]").getByRole("switch").first(), 0.5, { dx: 11, dy: 6 });
await setup.hold(1);
setup.end();

/* ---------- 7:30: nobody does anything ---------- */
// Wide enough that the picture ends between two buttons above the list, not in a word.
const { width, height } = by({ en: { width: 896, height: 538 }, de: { width: 920, height: 552 } });
const list = await open(browser, { start: `/page/${id}`, width, height });
await scrolled(list.page, 300);
const result = await Take.start(list.page, `${OUT}/routine/result`);
// Out of the way, so that no row is lit up.
result.hidden = true;
await list.page.mouse.move(400, 4);
// From the title down to the fifth row, and as wide as the columns.
await result.look({ x: 389, y: height - 225 }, width / 726);
if (await list.page.getByText(t("Farmers’ market on the square")).isVisible()) throw new Error("7:30 came before the list was open: start the clock earlier (run.sh)");
result.say(t("At 7:30: fresh tips, best first"));
await result.hold(1.1);
await list.page.getByText(t("Farmers’ market on the square")).waitFor({ timeout: 330_000 });
await result.cut(500);
await result.hold(3);
result.end();
await browser.close();
