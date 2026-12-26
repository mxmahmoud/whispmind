// A guest without an account signs up for the guided walk on a phone; the answer is a new row in the list on the laptop.
import { launch } from "../lib/browser.mjs";
import { OUT, open, world } from "../lib/film.mjs";
import { Take } from "../lib/take.mjs";
import { t } from "../lib/words.mjs";

const w = world();
const browser = await launch();
// Wide enough for a table (a narrow window shows cards), and high enough for the row that is added.
const desk = await open(browser, { start: `/page/${w.walk.id}`, width: 1040, height: 624 });
const phone = await open(browser, { who: null, start: new URL(w.form).pathname, phone: true, width: 320, height: 600, scale: 3 });
// The pointer comes from the corner, where it opens the sidebar for a moment: that is over before the filming starts.
await desk.page.mouse.move(1000, 200);
await desk.page.waitForTimeout(1500);
const laptop = await Take.start(desk.page, `${OUT}/form/desk`);
const mobile = await Take.start(phone.page, `${OUT}/form/phone`, { scale: 3 });
laptop.with(mobile);
laptop.hidden = true;
await laptop.look({ x: 530, y: 312 }, 1.02); // Without the shadow at the left edge, which belongs to the shut sidebar.
await desk.page.mouse.move(1000, 200); // Away from the rows: the one under the pointer looks different.
await laptop.cut(1500);
const p = phone.page;
Object.assign(mobile, { x: 304, y: 470 }); // Beside the form: on its way up it covers nothing.
// Taps beside the words, so that the finger doesn't cover them.
const tap = async (name, dx) => mobile.click(p.locator("label", { hasText: t(name) }), 0.4, { dx });

laptop.say(t("All a guest needs is a link"));
mobile.hidden = true;
await mobile.hold(1.5);
mobile.hidden = false;
await mobile.click(p.getByRole("textbox"), 0.4, { dx: 60 });
await mobile.type("Clara", 11);
await mobile.hold(0.35);
laptop.say(t("No account, no app to install"));
await tap("2 people", 36);
await mobile.hold(0.2);
await tap("Pack a lunch for us", 92);
await mobile.hold(0.35);
const button = p.getByRole("button", { name: t("Sign up") });
await mobile.move(button, 0.4, { dx: (await button.boundingBox()).width / 2 - 3, dy: 15 }); // Its corner: the words stay readable.
await mobile.hold(0.2);
await mobile.press();
await mobile.hold(0.1);
await mobile.release();
await p.waitForFunction((thanks) => document.body.innerText.includes(thanks) && window.visualViewport.pageTop === 0, t("See you tomorrow"));
await mobile.hold(0.12);
mobile.hidden = true;
await mobile.hold(0.3);
laptop.say(t("Every answer is a new row"));
const row = desk.page.getByText("Clara", { exact: true }).first();
await row.waitFor();
await mobile.hold(0.6);
await laptop.look({ x: 380, y: 383 }, 1.5); // From the title, below the icon, down to the end of the table.
await mobile.hold(2.9);
laptop.end();
mobile.end();
await browser.close();
