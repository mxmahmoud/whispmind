// The first clip of the README: a page being written, then the best seconds of the other scenes, one after the other.
import { existsSync } from "node:fs";
import { compose, webp } from "../lib/edit.mjs";
import { OUT, film, scrolled } from "../lib/film.mjs";

const start = async (page, api, w) => {
  const { page: made } = await api("POST", "/api/pages", {
    workspaceId: w.club,
    title: "Plant stand",
    icon: "🪴",
    markdown: "We sell seedlings and swap cuttings, **from 10:00 to 16:00**.\n\n## On the day\n\n- 09:00 Set up by the pond\n- 10:00 Doors open\n- 16:00 Pack up\n",
  });
  await api("PATCH", `/api/pages/${made.id}`, { cover: "gradient:peach" });
  await page.goto(new URL(`/page/${made.id}`, page.url()).href);
  await page.waitForTimeout(1500);
  await scrolled(page, 118);
  await page.locator(".ProseMirror p").first().click();
  await page.keyboard.press("End");
};

await film("hero", { before: start }, async (take) => {
  take.say("Write it down");
  take.hidden = true;
  await take.look({ x: 471, y: 257 }, 1.05);
  await take.hold(0.4);
  await take.look({ x: 392, y: 300 }, 1.3);
  await take.key("Enter");
  await take.type("## To bring", 17);
  await take.key("Enter");
  await take.type("/to-do", 11);
  await take.hold(0.45);
  await take.key("Enter");
  await take.hold(0.15);
  await take.type("Folding table", 20);
  await take.key("Enter");
  await take.type("Price tags", 20);
  await take.hold(0.5);
});

// The other parts are seconds of takes that are there already: views, together and phone, filmed before in the same run.
const take = (name, part) => ({ dir: `${OUT}/${name}`, part });
const acts = [
  { line: "Write it down", screens: [take("hero/take")] },
  { line: "See it your way", screens: [take("views/take", [2, 5.3])] },
  { line: "Do it together", screens: [take("together/take", [0.4, 2.75])] },
  {
    line: "Take it with you",
    caption: { x: 413, y: 741 },
    screens: [
      { ...take("phone/laptop", [4.6, 8.6]), box: { x: 44, y: 44, w: 738, h: 640, r: 14 } },
      { ...take("phone/phone", [4.6, 8.6]), phone: true, box: { x: 822, y: 44, w: 410, h: 911, r: 44 } },
    ],
  },
];
for (const { dir } of acts.flatMap((act) => act.screens))
  if (!existsSync(dir)) throw new Error(`Not filmed in this run: ${dir}. The opening clip needs views, together and phone first.`);
const done = await compose(`${OUT}/hero/cut`, acts);
await webp(`${OUT}/hero/cut`, `${OUT}/hero.webp`, { ...done, still: done.count / done.fps - 1 });
