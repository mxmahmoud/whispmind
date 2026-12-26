// Ada and Ben write on the same page at the same time. Ada's window is filmed; Ben works in a window of his own, and
// what he does reaches hers as it does in real life: his cursor with his name, his letters, his ticks.
import { compose, webp } from "../lib/edit.mjs";
import { FPS } from "../lib/take.mjs";
import { OUT, film, open } from "../lib/film.mjs";

const LAST = "And both keep writing";
const LADDER = "a tall ladder"; // The words that get a comment.

/** Where these words stand on the page. */
const words = (page, text) =>
  page.evaluate((t) => {
    const walk = document.createTreeWalker(document.querySelector(".whispmind-content"), NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode()); ) {
      const i = n.data.indexOf(t);
      if (i < 0 || !n.parentNode.closest("p")) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + t.length);
      const b = range.getBoundingClientRect();
      return { left: b.left, right: b.right, y: b.top + b.height / 2 };
    }
  }, text);

/** Puts the cursor behind these words, off camera. */
async function behind(page, text) {
  const at = await words(page, text);
  await page.mouse.click(at.right + 1, at.y);
  await page.keyboard.press("End");
}

/** What Ben does, one `yield` for each picture. */
async function* working(page, take) {
  const wait = function* (seconds) {
    for (let i = 0; i < seconds * FPS; i++) yield;
  };
  const type = async function* (text, speed) {
    let owed = 0;
    let i = 0;
    for (const letter of text) {
      await page.keyboard.type(letter);
      owed += (FPS / speed) * (letter === " " ? 1.5 : 0.8 + 0.4 * Math.abs(Math.sin(++i * 1.7)));
      for (; owed >= 1; owed--) yield;
    }
  };
  yield* wait(0.35);
  await behind(page, "Print the plant labels");
  await page.keyboard.press("Enter");
  yield* wait(0.1);
  yield* type(`Ask Mia for ${LADDER}`, 15);
  yield* wait(0.35);
  await page.getByRole("checkbox").nth(1).click();
  yield* wait(0.6);
  await behind(page, "Plant swap opens");
  while (take.line !== LAST) yield;
  yield* type(" at the gate", 14);
}

await film("together", { who: "ada", start: (w) => `/page/${w.fair}`, width: 850, height: 510, scroll: 300 }, async (take, page, w, { browser }) => {
  const ben = await open(browser, { who: "ben", start: `/page/${w.fair}`, height: 1000 });
  // The text cursor blinks by the clock, and a picture takes longer than its thirtieth of a second: it would flicker.
  await page.addStyleTag({ content: "* { caret-animation: manual }" });
  await behind(ben.page, "Ask the town for the permit"); // Here his name covers no words in the first picture.
  // The page's first line ends sooner, so that the panel with the comments covers no words of it.
  const place = await words(page, "all in one place");
  await page.mouse.click(place.right, place.y);
  await page.keyboard.press("Shift+End");
  await page.keyboard.press("Delete");
  await behind(page, "Live music by the pond");
  // The mouse waits in the bar at the top; it comes into the picture from below, beside the words under the window.
  // The key hides the handles beside the block it was on.
  Object.assign(take, { x: 224, y: 550 });
  await page.mouse.move(600, 20);
  await take.cut(500);
  await page.keyboard.press("End");
  await take.cut(1000);
  // Ben goes on with every picture that is taken, whatever Ada does.
  const steps = working(ben.page, take);
  const picture = take.frame.bind(take);
  take.frame = async () => {
    await steps.next();
    await picture();
  };

  take.hidden = true;
  await take.look({ x: 372, y: 289 }, 1.3);
  take.say("Two people, one page");
  await take.hold(0.15);
  await take.key("Enter");
  await take.type("16:00 Cake and coffee", 12);
  await take.hold(0.25);

  take.hidden = false;
  for (let i = 0; !(await words(page, LADDER)); i++) {
    if (i > 300) throw new Error("Ben's words didn't reach Ada's window");
    await take.frame();
  }
  const ladder = await words(page, LADDER);
  await take.move({ x: ladder.left + 1, y: ladder.y }, 0.5);
  take.say("Leave a comment on any words");
  await take.press();
  await take.move({ x: ladder.right, y: ladder.y }, 0.4);
  await take.release();
  await take.hold(0.2);
  await take.click(page.locator("[data-comment-button]"), 0.45);
  await take.look({ x: 850, y: 251 }, 1.05); // The panel is whole.
  take.hidden = true;
  await take.hold(0.65);
  await take.type("I have one at home", 19);
  await take.hold(0.15);
  await take.key("Enter");
  await take.hold(0.25);
  take.hidden = false;
  const coffee = await words(page, "Cake and coffee");
  await take.click({ x: coffee.right + 4, y: coffee.y }, 0.5);
  take.hidden = true;
  take.say(LAST);
  await take.key("Enter");
  await take.type("17:30 Raffle", 12);
  await take.hold(1.6);
});

const done = await compose(`${OUT}/together/cut`, [{ dir: `${OUT}/together/take` }]);
await webp(`${OUT}/together/cut`, `${OUT}/together.webp`, { ...done, still: 2.4 });
