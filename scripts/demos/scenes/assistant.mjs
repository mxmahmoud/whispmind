// The assistant answers from the page about the wedding party and names it. Asked to delete the old bookings, it waits: a list
// names both rows, and nothing goes before its button is pressed. The rows are then in the trash, and Undo brings them back.
// It needs a stand-in for the AI service beside the server: services/assistant.mjs, at the address in SERVICE.
import { addBookings } from "../lib/bookings.mjs";
import { launch } from "../lib/browser.mjs";
import { OUT, open, scrolled, world } from "../lib/film.mjs";
import { Take } from "../lib/take.mjs";
import { by, t } from "../lib/words.mjs";

// Room for the whole list in the chat: the German one is higher. The list goes to the lower edge.
const { width, height, rows, widths } = by({
  en: { width: 940, height: 564, rows: 9, widths: [122, 148, 146] },
  de: { width: 990, height: 594, rows: 9, widths: [130, 160, 150] },
});
const SERVICE = `${process.env.SERVICE ?? "http://wm-service:9000"}/v1`;
const w = world();
const browser = await launch();
const { page, api } = await open(browser, { width, height });

/* ---------- Without filming: what an administrator does once, and the list ---------- */
await api("PUT", "/api/admin/settings", { aiRuns: true });
await api("PATCH", "/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: SERVICE, model: "demo" } });
// With a public form in the space, the list has three more lines on why it waits: this clip does without it.
await api("DELETE", `/api/databases/${w.walk.id}/form`);
// Ada trusts the others of the hotel's space: what she asked to delete is ticked then, and one press is left.
await api("PUT", `/api/ai/spaces/${w.hotel}`, { trusted: true });
const now = await page.evaluate(() => Date.now());
const bookings = await addBookings(api, w, { now, rows, widths });
// What seed.mjs deleted would stand in the trash above the bookings.
for (const { id } of (await api("GET", "/api/workspaces")).workspaces)
  for (const old of (await api("GET", `/api/workspaces/${id}/trash`)).pages) await api("DELETE", `/api/pages/${old.id}/permanent`);
// Ada has used the assistant before: the note under the field is folded away, and she has said "Keep asking me".
await page.evaluate((me) => {
  localStorage.setItem("whispmind-assistant-asked", "1");
  localStorage.setItem("whispmind-ai-at-once", JSON.stringify([me]));
}, w.people.Ada);
await page.waitForTimeout(4000); // The pages are indexed in the background.
await page.goto(new URL(`/page/${bookings}`, page.url()).href);
await page.waitForTimeout(2500);
await scrolled(page, 226); // Not to its end: the page is two rows shorter for a while.

/* ---------- The answer, and the list that waits ---------- */
const chat = page.locator("[data-assistant-chat]");
const row = (name) => page.locator("table, [role=table], [role=grid]").getByText(name, { exact: true }).first();
await page.locator("[data-page-panel=assistant]").click();
await page.waitForTimeout(1500);
const aside = { x: width - 60, y: height - 102 }; // Beside the last button of the chat, where nothing stands.
const ask = await Take.start(page, `${OUT}/assistant/ask`);
/** Films until it is so: an answer comes word by word. */
const until = async (take, what, so) => {
  for (let i = 0; !(await so()); i++) {
    if (i > 150) throw new Error(`It didn't come: ${what}`);
    await take.frame();
  }
};
// Everything but the shadow at the left edge, which belongs to the shut sidebar.
const whole = [{ x: width, y: height / 2 }, 1.02];
await ask.look(...whole);
ask.hidden = true;
await ask.put(aside.x, aside.y);
ask.say(t("Ask your own pages"));
await ask.hold(0.8);
await ask.type(t("What do we do on Saturday if it rains?"), 28);
await ask.hold(0.15);
await ask.key("Enter");
await until(ask, "the source", () => chat.getByText(t("Sources")).isVisible());
await ask.cut(150); // The field gets its focus back.
ask.say(t("The answer shows its source"));
await ask.hold(1.6);
await ask.type(t("Delete the old bookings"), 28);
await ask.hold(0.15);
await ask.key("Enter");
const apply = chat.locator("[data-ai-apply-ticked]");
await until(ask, "the list of both", async () => (await chat.locator("[data-ai-change-list] [data-ai-change]").count()) === 2);
ask.say(t("It asks before it deletes"));
await ask.hold(2.2);
ask.hidden = false;
// On the lower right of the button, so that its word stays readable.
await ask.click(apply, 0.5, { dx: by({ en: 76, de: 96 }), dy: 8 });
for (const name of ["Nora", "Felix"]) await until(ask, `${name} leaves the list`, async () => !(await row(name).isVisible()));
ask.say(t("Gone from the list …"));
await ask.move(aside, 0.4);
await ask.hold(0.9);
ask.end();

/* ---------- The trash ---------- */
const bin = await open(browser, { start: "/trash", width: 700, height: 420 });
const trash = await Take.start(bin.page, `${OUT}/assistant/trash`);
trash.hidden = true;
await bin.page.mouse.move(350, 410);
await trash.look({ x: 700, y: 0 }, 1.015);
trash.say(t("… and kept in the trash"));
await trash.hold(2.3);
trash.end();
await bin.ctx.close();

/* ---------- And back ---------- */
const undo = await Take.start(page, `${OUT}/assistant/undo`);
await undo.look(...whole);
await undo.put(aside.x, aside.y);
undo.say(t("Undo brings them back"));
await undo.hold(0.6);
await undo.click(chat.locator("[data-ai-turn=undo-all]"), 0.55, { dx: 34, dy: 7 });
await until(undo, "both are back", async () => (await row("Nora").isVisible()) && (await row("Felix").isVisible()));
await undo.move(aside, 0.5);
await undo.hold(1.8);
undo.end();
await browser.close();
