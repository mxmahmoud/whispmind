// Cuts the takes of a scene into its clip: node cut.mjs <scene>…
// OUT/<scene>/cut gets the finished pictures. With SCALE=1.5 they are drawn that much larger and left there for a video
// (web.sh); without it they become the animated WebP of the README and its still.
import { existsSync, writeFileSync } from "node:fs";
import { compose, webp } from "./lib/edit.mjs";
import { OUT } from "./lib/film.mjs";
import { SUFFIX, t } from "./lib/words.mjs";

const SCALE = Number(process.env.SCALE ?? 0);
const take = (dir, more) => ({ dir: `${OUT}/${dir}`, ...more });
// The window and the phone beside each other.
const laptop = (more) => take("phone/laptop", { box: { x: 44, y: 44, w: 738, h: 640, r: 14 }, ...more });
const phone = (more) => take("phone/phone", { phone: true, box: { x: 822, y: 44, w: 410, h: 911, r: 44 }, ...more });

/** acts and layout: see lib/edit.mjs. still: the second that is shown where nothing moves, counted from the end if below 0. */
const CLIPS = {
  whole: { acts: [take("whole/take")], still: 1 },
  views: { acts: [take("views/take")], still: 3.6 },
  together: { acts: [take("together/take")], still: -0.7 },
  // The phone stands there from the first picture on: without it, a still of the clip would show a list and no form.
  form: { acts: [take("form/desk"), take("form/phone", { phone: true, box: { x: 876, y: 26, w: 368, h: 690, r: 36 } })], still: 4.95 },
  ask: { acts: [take("ask/take")], still: 3.9 },
  routine: { acts: [[take("routine/setup")], [take("routine/result")]], still: -0.7 },
  phone: { acts: [laptop(), phone()], layout: { caption: { x: 413, y: 741, size: 44 } }, still: -1 },
  // First the whole window and one of its lists, so that nobody takes the app for a board alone. Then its best seconds, which
  // are those of other scenes, filmed before in the same run.
  hero: {
    acts: [
      { screens: [take("whole/take", { part: [0, 6.8] })] },
      { line: t("Write it down"), screens: [take("hero/take")] },
      { line: t("Do it together"), screens: [take("together/take", { part: [0.4, 2.75] })] },
      { line: t("Take it with you"), caption: { x: 413, y: 741 }, screens: [laptop({ part: [1, 5] }), phone({ part: [1, 5] })] },
    ],
    still: 1, // The whole window.
  },
};

for (const name of process.argv.slice(2)) {
  const { acts, layout, still } = CLIPS[name];
  for (const { dir } of acts.flatMap((act) => act.screens ?? act))
    if (!existsSync(dir)) throw new Error(`Not filmed yet: ${dir}`);
  const done = await compose(`${OUT}/${name}/cut`, acts, { ...layout, ...(SCALE && { scale: SCALE }) });
  const second = still < 0 ? done.count / done.fps + still : still;
  if (SCALE) writeFileSync(`${OUT}/${name}/cut/still.txt`, String(Math.min(done.count - 1, Math.round(second * done.fps))).padStart(5, "0"));
  else await webp(`${OUT}/${name}/cut`, `${OUT}/${name}${SUFFIX}.webp`, { ...done, still: second });
}
