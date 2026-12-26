// The assistant answers from the page about the wedding party, names the page it used, and adds to a list once Apply is pressed.
// It needs a stand-in for the AI service beside the server: services/ask.mjs, at the address in SERVICE.
import { film } from "../lib/film.mjs";
import { by, t } from "../lib/words.mjs";

// The list and the chat beside each other, all the time. The German buttons at the top of the chat take a second line, and the
// question about the umbrellas is still to be seen above its answer: a larger window.
const { width, height } = by({ en: { width: 840, height: 504 }, de: { width: 900, height: 540 } });
const AI = `${process.env.SERVICE ?? "http://wm-service:9000"}/v1`;

/** What an administrator does once: the assistant is off until somebody turns it on. */
async function turnOn(page, api, w) {
  await api("PUT", "/api/admin/settings", { aiRuns: true });
  await api("PATCH", "/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: AI, model: "demo" } });
  // With a public form among the lists, the card has three more lines on why it waits: this clip does without the form.
  await api("DELETE", `/api/databases/${w.walk.id}/form`);
  const [name, aisle, got] = ["title", "Aisle", "Got it"].map((c) => w.shopping.columns[c]);
  const columns = by({ en: [[name, 208], [aisle, 96], [got, 44]], de: [[name, 214], [aisle, 100], [got, 44]] }).map(([propertyId, width]) => ({ propertyId, width }));
  await api("PATCH", `/api/databases/${w.shopping.id}/views/${w.shopping.views["To buy"]}`, { config: { columns } });
  // Ada has used the assistant before: the note under the field is folded away, and she has said "Keep asking me".
  await page.evaluate((me) => {
    localStorage.setItem("whispmind-assistant-asked", "1");
    localStorage.setItem("whispmind-ai-at-once", JSON.stringify([me]));
  }, w.people.Ada);
  // The pages are indexed in the background.
  await page.waitForTimeout(4000);
  await page.reload();
  await page.waitForTimeout(2500);
}

await film("ask", { who: "ada", start: (w) => `/page/${w.shopping.id}`, width, height, scroll: 236, before: turnOn }, async (take, page) => {
  const chat = page.locator("[data-assistant-chat]");
  /** Films until this is there: an answer comes word by word. */
  const until = async (what) => {
    for (let i = 0; !(await what.isVisible()); i++) {
      if (i > 150) throw new Error(`It didn't come: ${what}`);
      await take.frame();
    }
  };
  await page.locator("[data-page-panel=assistant]").click();
  await take.cut(1500);
  // Everything but the shadow at the left edge, which belongs to the shut sidebar.
  await take.look({ x: width, y: height / 2 }, 1.02);
  take.hidden = true;
  // At the right edge of the chat, where nothing stands: the pointer comes from there and goes back.
  const aside = { x: width - 48, y: height - 122 };
  Object.assign(take, aside);
  take.say(t("Ask your own pages"));
  await take.hold(0.8);
  await take.type(t("What do we do on Saturday if it rains?"), 28);
  await take.hold(0.15);
  await take.key("Enter");
  await until(chat.getByText(t("Sources")));
  await take.cut(150); // The field gets its focus back.
  take.say(t("The answer shows its source"));
  await take.hold(2.3);
  take.say(t("Ask for changes too"));
  await take.type(t("Add 20 umbrellas to the shopping list"), 36);
  await take.hold(0.15);
  await take.key("Enter");
  const apply = chat.getByRole("button", { name: t("Apply"), exact: true });
  await until(apply);
  take.say(t("Nothing changes until you press Apply"));
  await take.hold(1.1);
  take.hidden = false;
  // On the lower right of the button, so that its word stays readable.
  await take.click(apply, 0.5, { dx: 12, dy: 7 });
  await until(chat.getByRole("button", { name: t("Undo"), exact: true }));
  // Off the words: the list beside the chat has its new row.
  await take.move(aside, 0.4);
  await take.hold(2.4);
});
