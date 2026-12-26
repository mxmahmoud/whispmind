// One list, seen as a table, a board, a calendar and a timeline.
import { compose, webp } from "../lib/edit.mjs";
import { OUT, film } from "../lib/film.mjs";

await film("views", { who: "ada", start: (w) => `/page/${w.tasks.id}`, scroll: 232 }, async (take, page) => {
  const tab = (name) => page.getByText(name, { exact: true }).first();
  take.say("One list of tasks");
  await take.look({ x: 446, y: 300 }, 1.12);
  await take.put(880, 330); // Beside the table, out of the picture: the row under the pointer looks different.
  await take.hold(0.9);
  await take.click(tab("Board"), undefined, { dx: 20, dy: 8 });
  take.say("… as a board");
  await take.hold(0.5);
  const card = page.getByText("Book the band").first();
  const next = page.getByText("Plan the food stand").first();
  const whole = card.locator("xpath=ancestor-or-self::*[@draggable='true'][1]");
  // Held at its right end, so that the pointer covers no words.
  const edge = await whole.boundingBox();
  const title = await take.place(card);
  const grip = { x: edge.x + edge.width - 30, y: title.y };
  await take.drag(grip, next, { dx: grip.x - title.x, dy: -20, held: whole });
  await take.hold(0.8);
  await take.click(tab("Calendar"), undefined, { dx: 32, dy: 8 });
  take.say("… as a calendar");
  await take.hold(1.2);
  await take.click(tab("Timeline"), undefined, { dx: 32, dy: 8 });
  take.say("… as a timeline");
  await take.hold(2);
});

const done = await compose(`${OUT}/views/cut`, [{ dir: `${OUT}/views/take` }]);
await webp(`${OUT}/views/cut`, `${OUT}/views.webp`, { ...done, still: 3.6 });
