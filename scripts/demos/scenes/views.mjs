// The list "Before the season", seen as a table, a board, a calendar and a timeline.
import { film } from "../lib/film.mjs";
import { by, t } from "../lib/words.mjs";

await film("views", { who: "ada", start: (w) => `/page/${w.tasks.id}`, height: 550, scroll: 232 }, async (take, page) => {
  const tab = (name) => page.getByText(t(name), { exact: true }).first();
  take.say(t("One list, as a table"));
  await take.look({ x: 450, y: 300 }, 1.1); // From below the bar at the top, and as wide as the calendar.
  await take.put(880, 330); // Beside the table, out of the picture: the row under the pointer looks different.
  await take.hold(0.9);
  await take.click(tab("Board"), undefined, { dx: 20, dy: 8 });
  take.say(t("The same list as a board"));
  await take.hold(0.5);
  const card = page.getByText(t("Photos of the garden rooms")).first();
  const next = page.getByText(t("New breakfast menu")).first();
  const whole = card.locator("xpath=ancestor-or-self::*[@draggable='true'][1]");
  // Held at its right end, so that the pointer covers no words.
  const edge = await whole.boundingBox();
  const title = await take.place(card);
  const grip = { x: edge.x + edge.width - 14, y: title.y };
  await take.drag(grip, next, { dx: grip.x - title.x, dy: -20, held: whole });
  await take.hold(0.8);
  await take.click(tab("Calendar"), undefined, { dx: 32, dy: 8 });
  take.say(t("As a calendar"));
  await take.hold(1.2);
  await take.click(tab("Timeline"), undefined, { dx: 32, dy: 8 });
  take.say(t("As a timeline"));
  await take.hold(0.35);
  // It begins a week ago. "Today" goes further back, to the first of the tasks; from there on a little more, so that
  // little of a date is cut off at the edges. In English something always is: with the "M" of "May 10" gone at the right, the
  // "7" of "March 2027" stands at the left.
  await take.move(page.getByRole("button", { name: t("Today"), exact: true }), undefined, { dx: 16, dy: 9 });
  await take.hold(0.08);
  await take.press();
  await take.hold(0.1);
  await take.release();
  await page.locator("[data-timeline]").evaluate((box, x) => (box.scrollLeft = x), by({ en: 72, de: 68 }));
  await take.hold(2);
});
