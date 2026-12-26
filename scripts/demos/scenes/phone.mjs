// The list "Rooms today" at the reception and, as a widget, on the home screen of a real Android phone: what Mia ticks off
// upstairs is ready at the reception. The phone is an emulator with the published app (see lib/android.mjs).
import { PhoneTake } from "../lib/android.mjs";
import { launch } from "../lib/browser.mjs";
import { OUT, open, scrolled, world } from "../lib/film.mjs";
import { Take } from "../lib/take.mjs";
import { by, t } from "../lib/words.mjs";

const { rooms } = world();
const ROOM = t("Room 12");
const ENTRY = `🧸 ${ROOM}`; // As the widget names it.
// What is seen of the window at first and at the end. Its right edge falls between two buttons of the bar above the table,
// which is longer in German; the end goes from above the tab of the view, or the title, to below the last line.
const [first, last] = by({
  en: [{ x: 341, y: 331, zoom: 1.27 }, { x: 296, y: 397, zoom: 1.5 }],
  de: [{ x: 372.5, y: 359, zoom: 1.151 }, { x: 327, y: 328, zoom: 1.32 }],
});
const browser = await launch();
const { page, api } = await open(browser, { who: "ben", start: `/page/${rooms.id}`, width: 768, height: 666 });
await scrolled(page, 104);
/** Waits, without filming, until it is so. */
async function until(what, so) {
  for (let i = 0; i < 40; i++) {
    const found = await so();
    if (found) return found;
    await page.waitForTimeout(250);
  }
  throw new Error(`Not seen: ${what}`);
}

const phone = await PhoneTake.start(browser, `${OUT}/phone/phone`);
const refresh = await phone.find(t("Refresh"));
// What was ticked off in an earlier take stands there for a minute.
const tick = await until("the list as it is before", async () => {
  await phone.run(`input tap ${refresh.x * phone.density} ${refresh.y * phone.density}`);
  await page.waitForTimeout(3000);
  return phone.find(t("Tick off: {what}", { what: ENTRY }));
});
await phone.ask("/time");
await page.waitForTimeout(800);
await phone.see();

const laptop = await Take.start(page, `${OUT}/phone/laptop`);
laptop.with(phone);
laptop.cam = first;
laptop.hidden = true;
await page.mouse.move(700, 640); // Off the rows, whose buttons show while a pointer is on them.
await laptop.cut(800);

laptop.say(t("The rooms on Mia’s phone"));
await laptop.hold(2.2);
phone.hidden = false;
Object.assign(phone, { x: 210, y: 690 }); // It comes in from below the picture.
await phone.move(tick, 0.9);
laptop.say(t("Mia ticks off room 12"));
await phone.hold(0.5);
await phone.press();
await phone.hold(0.1);
await phone.release();
await phone.cut(200);
await phone.see();
await phone.hold(0.7); // The reception has it a moment later.
await until("the tick on the phone", () => phone.find(t("Ticked off: {what}", { what: ENTRY })));
await phone.see();
await until("the tick on the server", async () => {
  const { rows } = await api("POST", `/api/databases/${rooms.id}/query`, {});
  return rows.find((r) => r.title === ROOM)?.values[rooms.columns.Ready] === true;
});
await laptop.cut(600);
await laptop.hold(1.1);
await laptop.look(last, last.zoom);
laptop.say(t("The reception sees it at once"));
await phone.move({ x: 200, y: 700 }, 0.6);
phone.hidden = true;
await laptop.hold(3.4);
laptop.end();
phone.end();
await browser.close();
