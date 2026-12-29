// Upstairs, Mia talks to the assistant on her phone; Ben's window at the reception shows the shopping list. A question is
// answered from the pages, a request adds a row, and a word takes it back. Both windows are filmed at an even pace (SLOW), and
// what is said is played that much slower to the microphone of the phone's page (lib/mic.mjs).
// It needs stand-ins for the AI service and the speech service: services/voice.mjs, at the addresses in SERVICE and SPEECH.
import { launch } from "../lib/browser.mjs";
import { OUT, open, world } from "../lib/film.mjs";
import { ASKED, GAP, SLOW, recording, secondsOf, sentencesOf } from "../lib/spoken.mjs";
import { Take } from "../lib/take.mjs";
import { by, t } from "../lib/words.mjs";

const SERVICE = `${process.env.SERVICE ?? "http://wm-service:9000"}/v1`;
const SPEECH = process.env.SPEECH ?? "http://speech.hotel.example";
const w = world();
const browser = await launch();
const log = async () => (await fetch(`${SPEECH}/log`)).json();

/* ---------- Without filming: what an administrator does once, and what Mia has chosen for herself ---------- */
const ada = await open(browser, { who: "ada" });
await ada.api("PUT", "/api/admin/settings", { aiRuns: true });
await ada.api("PATCH", "/api/admin/plugins/assistant", {
  enabled: true,
  values: { provider: "openai", address: SERVICE, model: "demo", voiceAddress: `${SPEECH}/v1`, voiceSpeechModel: "demo" },
});
// With a public form in the space, others outside could read along, and every change would wait for a press.
await ada.api("DELETE", `/api/databases/${w.walk.id}/form`);
await ada.ctx.close();
const phone = await open(browser, { who: "mia", start: `/page/${w.shopping.id}`, phone: true, mic: true, width: 360, height: 675, scale: 3 });
await phone.api("PATCH", "/api/auth/me", { applyAiChanges: true });
await phone.api("PUT", `/api/ai/spaces/${w.hotel}`, { trusted: true });
await phone.page.evaluate((me) => {
  localStorage.setItem("whispmind-assistant-asked", "1");
  localStorage.setItem("whispmind-ai-at-once", JSON.stringify([me]));
}, w.people.Mia);
await phone.page.waitForTimeout(4000); // The pages are indexed in the background.
await phone.page.reload();
await phone.page.waitForTimeout(2500);
await phone.page.locator("[data-page-panel=assistant]").click();
const desk = await open(browser, { who: "ben", start: `/page/${w.shopping.id}`, width: 800, height: 640 });
await desk.page.mouse.move(780, 620); // Away from the rows: the one under the pointer looks different.
await phone.page.waitForTimeout(1500);

const mia = await Take.start(phone.page, `${OUT}/voice/phone`, { scale: 3, slow: SLOW });
const ben = await Take.start(desk.page, `${OUT}/voice/desk`, { slow: SLOW });
mia.with(ben);
ben.hidden = true;
await desk.page.mouse.move(780, 620);
await ben.look({ x: 800, y: 320 }, 1.02); // Without the shadow at the left edge, which belongs to the shut sidebar.

const chat = phone.page.locator("[data-voice-chat]");
/** Films until it is so. */
const until = async (what, so) => {
  for (let i = 0; !(await so()); i++) {
    if (i > 240) throw new Error(`It didn't come: ${what}`);
    await mia.frame();
  }
};
const state = async (name) => (await chat.getAttribute("data-voice-chat")) === name;

// Each time the page begins to play a sound, the next text that the service read is what is heard.
let played = 0;
let speaksUntil = 0;
await phone.page.exposeFunction("filmPlays", async () => {
  const at = mia.frames.length;
  const text = (await log()).read[played++];
  speaksUntil = mia.sound(sentencesOf(text).map((one) => ({ ...one, seconds: secondsOf(one) })), { at, gap: GAP });
});
/** Mia says it: played to the microphone, slowed down like all else. The app hears when she has finished. */
const say = async (one) => {
  const seconds = secondsOf(one);
  mia.sound([{ ...one, seconds }]);
  await phone.page.evaluate(([data, slow]) => window.filmHear(data, slow), [recording(one).toString("base64"), SLOW]);
  await mia.hold(seconds);
  await until("the end of the turn", async () => !(await state("listening")));
};
/** The answer is read to its end, and she is listened to again. */
const answered = async () => {
  await until("the answer is read", () => state("speaking"));
  await until("she is listened to again", () => state("listening"));
};
const batteries = desk.page.getByText(t("Batteries"), { exact: true });

mia.say(t("Talk to the assistant"));
const button = phone.page.locator("[data-voice-start]");
Object.assign(mia, { x: 300, y: 560 });
await mia.hold(0.6);
await mia.click(button, 0.4, { dx: 9, dy: 9 });
mia.hidden = true;
await until("the microphone", () => state("listening"));
await mia.hold(0.4);
const [band, add, undo] = ASKED;
await say(band);
await answered();
await mia.hold(0.35);
// From the title, below the icon, down to the row that is added; at the side it ends between two buttons.
await ben.look(...by({ en: [{ x: 286, y: 403.5 }, 1.4], de: [{ x: 272, y: 402 }, 1.47] }));
await say(add);
await until("the new row at the reception", () => batteries.isVisible());
await answered();
await mia.hold(0.35);
await say(undo);
await until("the row is gone", async () => !(await batteries.isVisible()));
await answered();
mia.say(t("Hands full? Just say it."));
await mia.hold(1.8);
mia.end();
ben.end();
const { heard, wrong } = await log();
if (wrong.length || heard !== ASKED.length || mia.frames.length < speaksUntil) throw new Error(`The speech service: ${heard} recordings; ${wrong.join("; ")}`);
await browser.close();
