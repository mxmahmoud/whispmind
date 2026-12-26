// The assistant answers from the club's pages, names the page it used, and adds to a list once Apply is pressed.
// It needs a stand-in for the AI service beside the server: services/ask.mjs, at the address in SERVICE.
import { compose, webp } from "../lib/edit.mjs";
import { OUT, film } from "../lib/film.mjs";

const AI = `${process.env.SERVICE ?? "http://wm-service:9000"}/v1`;

/** What an administrator does once: the assistant is off until somebody turns it on. */
async function turnOn(page, api, w) {
  await api("PUT", "/api/admin/settings", { aiRuns: true });
  await api("PATCH", "/api/admin/plugins/assistant", { enabled: true, values: { provider: "openai", address: AI, model: "garden-model" } });
  // With a public form among the lists, the card has three more lines on why it waits: this clip does without the form.
  await api("DELETE", `/api/databases/${w.volunteers.id}/form`);
  // Columns that end where the chat begins, so that the whole list stands beside the chat.
  const [name, aisle, got] = ["title", "Aisle", "Got it"].map((c) => w.shopping.columns[c]);
  const columns = [[name, 208], [aisle, 90], [got, 44]].map(([propertyId, width]) => ({ propertyId, width }));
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

await film("ask", { who: "ada", start: (w) => `/page/${w.shopping.id}`, width: 840, height: 504, scroll: 236, before: turnOn }, async (take, page) => {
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
  // Down to the field, and up to the chat's head and the first row, so that neither is cut in half.
  await take.look({ x: 620, y: 400 }, 1.475);
  take.hidden = true;
  take.x = 600;
  take.y = 486;
  take.say("Ask your own pages");
  await take.hold(0.4);
  await take.type("What happens if it rains?", 28);
  await take.hold(0.15);
  await take.key("Enter");
  await until(chat.getByText("Sources"));
  await take.cut(150); // The field gets its focus back.
  take.say("The answer shows its source");
  await take.hold(2);
  take.say("Ask for changes too");
  await take.type("Add 20 umbrellas to the shopping list", 36);
  await take.hold(0.15);
  await take.key("Enter");
  const apply = chat.getByRole("button", { name: "Apply", exact: true });
  await until(apply);
  take.say("Nothing changes until you press Apply");
  await take.hold(0.85);
  take.hidden = false;
  // On the lower right of the button, so that its word stays readable.
  await take.click(apply, 0.5, { dx: 12, dy: 7 });
  await until(chat.getByRole("button", { name: "Undo", exact: true }));
  // Off the button, then the whole window: the list beside the chat has its new row.
  await take.move({ x: 760, y: 372 }, 0.4);
  await take.look({ x: 440, y: 244 }, 1.05);
  await take.hold(2.5);
});

const done = await compose(`${OUT}/ask/cut`, [{ dir: `${OUT}/ask/take` }]);
await webp(`${OUT}/ask/cut`, `${OUT}/ask.webp`, { ...done, still: 3.4 });
