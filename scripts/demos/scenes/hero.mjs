// The first clip of the README: a page being written, then the best seconds of the other scenes, one after the other (cut.mjs).
import { film, scrolled } from "../lib/film.mjs";
import { t } from "../lib/words.mjs";

const start = async (page, api, w) => {
  const markdown = `${t("On the terrace when it is warm, **from 7:00 to 10:30**.")}

## ${t("In the morning")}

- 06:00 ${t("Fetch the bread rolls")}
- 06:30 ${t("Set the tables")}
- 07:00 ${t("Open the doors")}
`;
  const { page: made } = await api("POST", "/api/pages", { workspaceId: w.hotel, title: t("Breakfast"), icon: "🥐", markdown });
  await api("PATCH", `/api/pages/${made.id}`, { cover: "gradient:peach" });
  await page.goto(new URL(`/page/${made.id}`, page.url()).href);
  await page.waitForTimeout(1500);
  await scrolled(page, 118);
  await page.locator(".ProseMirror p").first().click();
  await page.keyboard.press("End");
};

await film("hero", { before: start }, async (take) => {
  take.say(t("Write it down"));
  take.hidden = true;
  await take.look({ x: 471, y: 257 }, 1.05);
  await take.hold(0.4);
  await take.look({ x: 392, y: 300 }, 1.3);
  await take.key("Enter");
  await take.type(`## ${t("To buy")}`, 17);
  await take.key("Enter");
  await take.type("/to-do", 11);
  await take.hold(0.45);
  await take.key("Enter");
  await take.hold(0.15);
  await take.type(t("Oat milk"), 20);
  await take.key("Enter");
  await take.type(t("Honey from the village"), 20);
  await take.hold(0.5);
});
