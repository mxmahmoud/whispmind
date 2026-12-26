// A routine is set up in a few words, and at 8:00 the app runs it by itself: the new rows come into the open list.
// The server's clock must stand a few minutes before 8:00 in Berlin when it starts (see run.sh).
import { launch } from "../lib/browser.mjs";
import { compose, webp } from "../lib/edit.mjs";
import { OUT, open, scrolled, world } from "../lib/film.mjs";
import { Take } from "../lib/take.mjs";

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
const { id, columns, views } = w.outings;
const widths = { title: 176, Kind: 82, Date: 106, Price: 80, Rating: 80, Why: 160 };
const shown = Object.entries(widths).map(([name, width]) => ({ propertyId: columns[name], width }));
const sorts = [{ propertyId: columns.Rating, direction: "desc" }];
await api("PATCH", `/api/databases/${id}/views/${views["Best first"]}`, { config: { sorts, columns: shown } });

/* ---------- Setting it up: the time, the words, the switch ---------- */
const section = (name) => page.locator(`[data-routine-section=${name}]`);
const head = (name) => section(name).locator("> button");
await page.goto(new URL("/routines", page.url()).href);
await page.locator("[data-routine-starter=web]").first().click();
await page.locator("[data-routine-name]").fill("Fresh ideas every morning");
await head("result").click();
await section("result").getByRole("button", { name: "Choose a database" }).click();
await section("result").getByText("Outing ideas").click();
await section("result").getByText("Rate the entries").locator("xpath=following::*[@role='switch'][1]").click();
await head("when").click();
await page.waitForTimeout(600);

const setup = await Take.start(page, `${OUT}/routine/setup`);
Object.assign(setup, { x: 520, y: 330 });
// First down to the row "What it does", so that nothing is cut in half; for Save the whole window.
const whole = { x: 453, y: 272 };
await setup.look({ x: 453, y: 244 }, 1.248);
setup.say("Plan a daily web search");
await setup.hold(0.25);
// The browser draws the list of a select outside the page, where no picture shows it: the keys choose from it.
await setup.click(section("when").locator("select").first(), 0.45, { dx: 34, dy: 4 });
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await setup.hold(0.5);
await setup.click(head("what"), 0.45, { dx: 170 });
setup.say("Say what you are looking for");
await setup.cut(300);
await setup.click(section("what").locator("[contenteditable=true], textarea").first(), 0.3);
setup.hidden = true;
await setup.type("Find outings for the club: concerts, markets, museums and films near us", 55);
await setup.hold(0.4);
await setup.look(whole, 1.114);
setup.hidden = false;
// Both at the lower right corner, where the pointer covers neither the word nor the switch.
await setup.click(page.getByRole("button", { name: "Save" }), 0.45, { dx: 20, dy: 8 });
await page.getByText("Not on yet").waitFor();
setup.say("Switch it on");
await setup.click(page.locator("[data-routine-editor]").getByRole("switch").first(), 0.5, { dx: 11, dy: 6 });
await setup.hold(1);
setup.end();

/* ---------- 8:00: nobody does anything ---------- */
const list = await open(browser, { start: `/page/${id}`, width: 850, height: 510 });
await scrolled(list.page, 300);
const result = await Take.start(list.page, `${OUT}/routine/result`);
// Out of the way, so that no row is lit up.
result.hidden = true;
await list.page.mouse.move(400, 4);
// The columns fill the picture, and the round button at the lower right stays outside it.
await result.look({ x: 403.5, y: 289 }, 1.153);
if (await list.page.getByText("Spring flower market").isVisible()) throw new Error("8:00 came before the list was open: start the clock earlier (run.sh)");
result.say("At 8:00: new ideas, best first");
await result.hold(0.9);
await list.page.getByText("Spring flower market").waitFor({ timeout: 330_000 });
await result.cut(500);
await result.hold(2.2);
result.end();
await browser.close();

const done = await compose(`${OUT}/routine/cut`, [[{ dir: `${OUT}/routine/setup` }], [{ dir: `${OUT}/routine/result` }]]);
await webp(`${OUT}/routine/cut`, `${OUT}/routine.webp`, { ...done, still: (done.count - 20) / done.fps });
