// Ada and Ben write on the plan for the wedding party at the same time, and Mia comments on two words. Mia's window is filmed;
// Ada and Ben work in windows of their own, and what they do reaches hers as it does in real life: their cursors with their
// names, their letters, their ticks.
import { FPS } from "../lib/take.mjs";
import { film, open } from "../lib/film.mjs";
import { t } from "../lib/words.mjs";

const LAST = t("And both keep writing");
const DINNER = t("Dinner in the courtyard");
const CHAIRS = t("two high chairs"); // The words that get a comment.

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

const wait = function* (seconds) {
  for (let i = 0; i < seconds * FPS; i++) yield;
};
const type = async function* (page, text, speed) {
  let owed = 0;
  let i = 0;
  for (const letter of text) {
    await page.keyboard.type(letter);
    owed += (FPS / speed) * (letter === " " ? 1.5 : 0.8 + 0.4 * Math.abs(Math.sin(++i * 1.7)));
    for (; owed >= 1; owed--) yield;
  }
};

/** What Ada does, one `yield` for each picture. */
async function* adaWrites(page, take) {
  yield* wait(0.15);
  await page.keyboard.press("Enter");
  yield* type(page, `17:30 ${DINNER}`, 12);
  while (take.line !== LAST) yield;
  await behind(page, t("Coffee and cake"));
  await page.keyboard.press("Enter");
  yield* type(page, `15:15 ${t("Live music in the courtyard")}`, 17);
}

/** What Ben does. */
async function* benWrites(page, take) {
  yield* wait(0.35);
  await behind(page, t("Hang up the fairy lights"));
  await page.keyboard.press("Enter");
  yield* wait(0.1);
  yield* type(page, t("Set up two high chairs"), 15);
  yield* wait(0.35);
  await page.getByRole("checkbox").nth(1).click();
  yield* wait(0.6);
  await behind(page, t("Welcome drinks"));
  while (take.line !== LAST) yield;
  yield* type(page, t(" in the garden"), 14);
}

await film("together", { who: "mia", start: (w) => `/page/${w.wedding}`, width: 850, height: 510, scroll: 342 }, async (take, page, w, { browser }) => {
  const [ada, ben] = await Promise.all(["ada", "ben"].map((who) => open(browser, { who, start: `/page/${w.wedding}`, height: 1000 })));
  // The text cursor blinks by the clock, and a picture takes longer than its thirtieth of a second: it would flicker.
  await page.addStyleTag({ content: "* { caret-animation: manual }" });
  // Here their names cover no words in the first picture.
  await behind(ada.page, t("Photos on the stairs"));
  await behind(ben.page, t("Iron the tablecloths"));
  // The mouse waits in the bar at the top; it comes into the picture from below, beside the words under the window.
  Object.assign(take, { x: 224, y: 550 });
  await page.mouse.move(600, 20);
  await take.cut(1500);
  // The two go on with every picture that is taken, whatever Mia does.
  const writers = [adaWrites(ada.page, take), benWrites(ben.page, take)];
  let writing = true;
  const picture = take.frame.bind(take);
  take.frame = async () => {
    const steps = await Promise.all(writers.map((one) => one.next()));
    writing = steps.some((step) => !step.done);
    await picture();
  };
  /** Films until it is so. */
  const until = async (what, so) => {
    for (let i = 0; !(await so()); i++) {
      if (i > 300) throw new Error(`Not seen in Mia's window: ${what}`);
      await take.frame();
    }
  };

  take.hidden = true;
  await take.look({ x: 372, y: 289 }, 1.3);
  take.say(t("Two people, one page"));
  await until("what the two write", async () => (await words(page, CHAIRS)) && (await words(page, DINNER)));
  await take.hold(0.25);

  take.hidden = false;
  const chairs = await words(page, CHAIRS);
  await take.move({ x: chairs.left + 1, y: chairs.y }, 0.5);
  take.say(t("Leave a comment on any words"));
  await take.press();
  await take.move({ x: chairs.right, y: chairs.y }, 0.4);
  await take.release();
  await take.hold(0.2);
  await take.click(page.locator("[data-comment-button]"), 0.45);
  await take.look({ x: 850, y: 251 }, 1.05); // The panel is whole.
  take.hidden = true;
  await take.hold(0.65);
  await take.type(t("They are in the cellar"), 19);
  await take.hold(0.15);
  await take.key("Enter");
  await take.hold(0.25);
  await page.mouse.move(600, 20); // Off the buttons.
  take.say(LAST);
  await take.frame();
  await until("the end of the writing", () => !writing);
  await take.hold(1.6);
});
