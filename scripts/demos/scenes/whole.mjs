// The app's whole window, with its sidebar: from the page the day starts with to a board, a page two people write on, the
// assistant beside it, the routines, and back. The other scenes are close to one thing: this one shows what it is a part of.
// The first clip of the README begins with its first seconds (cut.mjs). The assistant needs services/whole.mjs.
import { film, open } from "../lib/film.mjs";
import { furnish } from "../lib/home.mjs";
import { t } from "../lib/words.mjs";

const width = 1360;
const height = 816;
const AI = `${process.env.SERVICE ?? "http://wm-service:9000"}/v1`;
const WHOLE = { x: width / 2, y: height / 2 };
/** Where nothing stands on the start page: the pointer covers none of it. */
const FREE = { x: 1060, y: 764 };

/** What has been set up long ago: the start page, some routines, the assistant. */
async function before(page, api, w) {
  await furnish(api, w);
  await api("PUT", "/api/admin/settings", { aiRuns: true });
  await api("PATCH", "/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: AI, model: "demo" } });
  const tell = (title) => [{ type: "notify", to: [{ kind: "runner" }], title }];
  const routine = (database, name, trigger) =>
    api("POST", database ? `/api/databases/${database.id}/automations` : "/api/automations", { name: t(name), enabled: true, timeZone: "Europe/Berlin", trigger, steps: tell(t(name)) });
  await routine(w.rooms, "Say when a room is ready", { type: "property_changed", propertyId: w.rooms.columns.Ready, to: "true" });
  await routine(w.tasks, "The day before a task starts", { type: "date_reached", propertyId: w.tasks.columns.When, offset: { n: 1, unit: "days" } });
  await routine(null, "Kitchen: the numbers for breakfast", { type: "schedule", frequency: "daily", interval: 1, time: "18:00", timeZone: "Europe/Berlin", startDate: "2027-04-01" });
  await page.evaluate(
    ([me, tasks, board]) => {
      localStorage.setItem("whispmind-sidebar-collapsed", "0");
      localStorage.setItem(`whispmind-view-${tasks}`, board); // As Ada left the list.
      localStorage.setItem("whispmind-assistant-asked", "1");
      localStorage.setItem("whispmind-ai-at-once", JSON.stringify([me]));
    },
    [w.people.Ada, w.tasks.id, w.tasks.views.Board],
  );
  await page.waitForTimeout(3500); // The assistant's index of the pages is made in the background.
  await page.goto(new URL("/", page.url()).href);
  await page.waitForTimeout(1500);
  // Every place has been open once: otherwise its first picture is an empty page.
  for (const name of ["Before the season", "Wedding party on Saturday", "Routines", "Home"]) {
    await page.locator("[data-sidebar]").getByRole("link", { name: t(name) }).last().click();
    await page.waitForTimeout(1500);
  }
}

await film("whole", { who: "ada", width, height, sidebar: true, before }, async (take, page, w, { browser }) => {
  const side = page.locator("[data-sidebar]");
  /** Opens something from the sidebar: on the lower half of its name, as the row's own buttons come up behind that. */
  const go = async (name) => {
    const { x, y, height: high } = await side.getByRole("link", { name: t(name) }).last().boundingBox();
    await take.click({ x: x + 78, y: y + high / 2 + 5 });
    await take.cut(900);
  };

  take.say(t("Everything in one place"));
  await take.put(FREE.x, FREE.y);
  await take.hold(1.7);
  await go("Before the season");
  await take.hold(0.5);

  take.say(t("See it your way"));
  await take.look({ x: 692, y: 545 }, 1.6); // The three columns: no sidebar, and not the empty column behind them.
  await take.hold(0.35);
  const card = page.getByText(t("Photos of the garden rooms")).first();
  const whole = card.locator("xpath=ancestor-or-self::*[@draggable='true'][1]");
  const edge = await whole.boundingBox();
  const title = await take.place(card);
  const grip = { x: edge.x + edge.width - 14, y: title.y };
  await take.drag(grip, page.getByText(t("New breakfast menu")).first(), { dx: grip.x - title.x, dy: -20, held: whole });
  await page.locator("section").nth(1).getByText(t("Photos of the garden rooms")).waitFor(); // It has landed.
  await take.hold(0.7);
  console.log(`The board, until second ${(take.frames.length / 30).toFixed(1)}: the clip "hero" ends with it (cut.mjs)`);
  await take.look(WHOLE, 1);

  /* ---------- Ben writes on the same page ---------- */
  const ben = await open(browser, { who: "ben", start: `/page/${w.wedding}`, height: 1000 });
  await ben.page.getByText(t("Photos on the stairs")).first().click();
  await ben.page.keyboard.press("End");
  await go("Wedding party on Saturday");
  take.say(t("Do it together"));
  await take.move({ x: 1180, y: 560 }, 0.5);
  take.hidden = true;
  await take.hold(0.4);
  const picture = take.frame.bind(take);
  await ben.page.keyboard.press("Enter");
  for (const letter of `17:30 ${t("Dinner in the courtyard")}`) {
    await ben.page.keyboard.type(letter);
    await picture();
    await picture();
  }
  await take.hold(0.7);

  /* ---------- The assistant, beside the page ---------- */
  const chat = page.locator("[data-assistant-chat]");
  const until = async (what) => {
    for (let i = 0; !(await what.isVisible()); i++) {
      if (i > 150) throw new Error(`It didn't come: ${what}`);
      await take.frame();
    }
  };
  take.hidden = false;
  await take.click(page.locator("[data-page-panel=assistant]"), 0.5);
  take.say(t("Ask your own pages"));
  await take.cut(1200);
  take.hidden = true;
  await take.hold(0.3);
  await take.type(t("What do we do on Saturday if it rains?"), 30);
  await take.key("Enter");
  await until(chat.getByText(t("Sources")));
  await take.hold(1.6);

  /* ---------- What runs by itself ---------- */
  take.hidden = false;
  await take.click(page.locator("[data-panel-head]").getByRole("button", { name: t("Close") }), 0.5);
  await go("Routines");
  take.say(t("Let routines take care of it"));
  await take.move({ x: 1180, y: 640 }, 0.5);
  await take.hold(1.3);

  await go("Home");
  take.say(t("Everything in one place"));
  await take.move(FREE, 0.7);
  await take.hold(0.8);
  await ben.ctx.close();
});
