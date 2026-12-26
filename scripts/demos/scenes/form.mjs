// Somebody without an account fills in a form on a phone; the answer is a new row in the list on the laptop.
import { compose, webp } from "../lib/edit.mjs";
import { launch } from "../lib/browser.mjs";
import { OUT, open, world } from "../lib/film.mjs";
import { Take } from "../lib/take.mjs";

const w = world();
const browser = await launch();
// Wide enough for a table (a narrow window shows cards), and high enough for the row that is added.
const desk = await open(browser, { start: `/page/${w.volunteers.id}`, width: 1040, height: 624 });
const phone = await open(browser, { who: null, start: new URL(w.form).pathname, phone: true, width: 300, height: 562, scale: 3 });
const laptop = await Take.start(desk.page, `${OUT}/form/desk`);
const mobile = await Take.start(phone.page, `${OUT}/form/phone`, { scale: 3 });
laptop.with(mobile);
laptop.hidden = true;
await laptop.look({ x: 540, y: 300 }, 1.04);
await desk.page.mouse.move(1000, 200); // Away from the rows: the one under the pointer looks different.
await laptop.cut(600);
const p = phone.page;
mobile.x = 235;
mobile.y = 470;

/** A finger that pushes the page up. */
async function swipe(up, pictures) {
  const touch = (type, touchPoints = [{ x: mobile.x, y: mobile.y }]) => mobile.cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const from = mobile.y;
  await touch("touchStart");
  mobile.down = true;
  for (let i = 1; i <= pictures; i++) {
    mobile.y = from - up * (1 - (1 - i / pictures) ** 2);
    await touch("touchMove");
    await mobile.frame();
  }
  await touch("touchEnd", []);
  mobile.down = false;
}
// Taps beside the words, so that the finger doesn't cover them.
const tap = async (name, dx = 20) => mobile.click(p.locator("label", { hasText: name }), 0.36, { dx });

laptop.say("Share a form with one link");
mobile.hidden = true;
await mobile.hold(1.3);
mobile.hidden = false;
await mobile.click(p.getByRole("textbox"), 0.4, { dx: 60 });
await mobile.type("Sam", 9);
laptop.say("No account, no app to install");
await mobile.hold(0.3);
await tap("Kitchen");
await tap("Afternoon");
await tap("I'll bring a cake", 40);
await swipe(170, 16);
await mobile.move(p.getByRole("button", { name: "Count me in" }), 0.4, { dx: 49, dy: 14 }); // Its corner: the words stay readable.
await mobile.hold(0.08);
await mobile.press();
await mobile.hold(0.1);
await mobile.release();
// The next page is shorter: a picture taken before it is back at the top would show it cut off.
await p.waitForFunction(() => document.body.innerText.includes("Thank you!") && window.visualViewport.pageTop === 0);
await mobile.hold(0.12);
mobile.hidden = true;
laptop.say("Every answer lands in your list");
await mobile.hold(0.25);
const row = desk.page.getByText("Sam", { exact: true }).first();
await row.waitFor();
await mobile.hold(0.3);
await laptop.look({ x: 387, y: 385 }, 1.5); // From the title down to the end of the table.
await mobile.hold(2.7);
laptop.end();
mobile.end();
await browser.close();

// The phone stands there from the first picture on: without it, a still of the clip would show a list and no form.
const screens = [
  { dir: `${OUT}/form/desk` },
  { dir: `${OUT}/form/phone`, phone: true, box: { x: 876, y: 26, w: 368, h: 690, r: 36 } },
];
const done = await compose(`${OUT}/form/cut`, [screens]);
await webp(`${OUT}/form/cut`, `${OUT}/form.webp`, { ...done, still: 7.5 });
