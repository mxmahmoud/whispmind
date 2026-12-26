// The shopping list on the laptop and, as a widget, on the home screen of a real Android phone: what is added on one side
// is ticked off on the other. The phone is an emulator with the published app (see lib/android.mjs).
import { PhoneTake } from "../lib/android.mjs";
import { launch } from "../lib/browser.mjs";
import { compose, webp } from "../lib/edit.mjs";
import { OUT, open, scrolled, world } from "../lib/film.mjs";
import { Take } from "../lib/take.mjs";

const { shopping } = world();
const box = shopping.columns["Got it"];
const browser = await launch();
const { page, api } = await open(browser, { width: 768, height: 666 });
const rows = async () => (await api("POST", `/api/databases/${shopping.id}/query`, {})).rows;
/** Waits, without filming, until it is so. */
async function until(what, so) {
  for (let i = 0; i < 40; i++) {
    const found = await so();
    if (found) return found;
    await page.waitForTimeout(250);
  }
  throw new Error(`Not seen: ${what}`);
}

// Columns wide enough for their names.
const width = { [shopping.columns.title]: 250, [shopping.columns.Aisle]: 130, [box]: 96 };
const columns = Object.entries(width).map(([propertyId, width]) => ({ propertyId, width }));
await api("PATCH", `/api/databases/${shopping.id}/views/${shopping.views["To buy"]}`, { config: { columns } });
await page.evaluate((to) => location.assign(to), `/page/${shopping.id}`);
await page.getByRole("button", { name: "New row" }).waitFor();
await page.waitForTimeout(1200);
await scrolled(page, 104);

const phone = await PhoneTake.start(browser, `${OUT}/phone/phone`);
const refresh = await phone.find("Refresh");
// What was ticked off in an earlier take stands there for a minute.
await until("the list as it is before", async () => {
  await phone.run(`input tap ${refresh.x * phone.density} ${refresh.y * phone.density}`);
  await page.waitForTimeout(3000);
  return !(await phone.find("Ticked off"));
});
await phone.ask("/time");
await page.waitForTimeout(800);
await phone.see();

const laptop = await Take.start(page, `${OUT}/phone/laptop`);
laptop.with(phone);
laptop.cam = { x: 341, y: 331, zoom: 1.27 }; // Its edge falls between two buttons of the bar.
const add = page.getByRole("button", { name: "New row" });
const at = { x: 104, y: (await laptop.place(add)).y };
Object.assign(laptop, { x: 350, y: at.y + 18 });
await page.mouse.move(laptop.x, laptop.y);
await laptop.cut(800);

laptop.say("Add it on your laptop");
await laptop.hold(0.2);
await laptop.click(at, 0.45);
await page.getByText("6 rows").waitFor();
await laptop.click({ x: 160, y: at.y - 34 }, 0.4);
laptop.hidden = true;
await laptop.type("Oat milk", 13);
await laptop.key("Enter");
await page.mouse.move(700, at.y + 60); // Out of the row, whose buttons show while a pointer is on it.
const row = await until("Oat milk on the server", async () => (await rows()).find((r) => r.title === "Oat milk"));
await laptop.hold(0.35);

laptop.say("See it on your phone");
phone.hidden = false;
Object.assign(phone, { x: 210, y: 690 }); // It comes in from below the picture.
await phone.move(refresh, 0.75);
await phone.press();
await phone.hold(0.1);
await phone.release();
const tick = await until("Oat milk on the phone", () => phone.find("Tick off: Oat milk"));
await phone.ask("/time");
await phone.cut(300);
await phone.see();
await phone.hold(1.15);

laptop.say("Tick it off in the shop");
await phone.move(tick, 0.7);
await phone.press();
await phone.hold(0.1);
await phone.release();
await phone.cut(200);
await phone.see();
await phone.hold(0.6); // The laptop has it a moment later.
await until("the tick on the phone", () => phone.find("Ticked off: Oat milk"));
await phone.see();
await until("the tick on the server", async () => (await rows()).find((r) => r.id === row.id)?.values[box] === true);
await laptop.cut(600);
await laptop.hold(0.9);
await laptop.look({ x: 296, y: at.y - 132 }, 1.5); // From above the tab "To buy" to below the last row.
laptop.say("Ticked off at home too");
await phone.move({ x: 200, y: 700 }, 0.6);
phone.hidden = true;
await laptop.hold(2.05);
laptop.end();
phone.end();
await browser.close();

const done = await compose(
  `${OUT}/phone/cut`,
  [
    { dir: `${OUT}/phone/laptop`, box: { x: 44, y: 44, w: 738, h: 640, r: 14 } },
    { dir: `${OUT}/phone/phone`, phone: true, box: { x: 822, y: 44, w: 410, h: 911, r: 44 } },
  ],
  { caption: { x: 413, y: 741, size: 44 } },
);
await webp(`${OUT}/phone/cut`, `${OUT}/phone.webp`, { ...done, still: 7.4 });
