// Puts the takes of a scene on the stage (stage.html) and writes the finished pictures, then the clip.
import { execFile, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { launch } from "./browser.mjs";
import { by } from "./words.mjs";

const run = promisify(execFile);
const HERE = new URL(".", import.meta.url).pathname;
const pad = (n) => String(n).padStart(5, "0");

/**
 * Where the window and the line stand, in a clip of 1280 x 800; `scale` draws it all larger. The loop and the turn between
 * two acts are in pictures.
 */
const LAYOUT = {
  scale: 1,
  width: 1280,
  height: 800,
  pointer: 40,
  loop: 5,
  turn: 14,
  caption: { y: 755, size: 44 },
  window: { x: 72, y: 28, w: 1136, h: 682, r: 14 },
  // Around spoken words, then within them.
  quotes: by({ en: "“”‘’", de: "„“‚‘" }),
};

/**
 * acts: what is shown, one after the other. An act is a list of screens filmed together (a clip of one act may be given
 * as that list), or { screens, line, caption }: one line of its own instead of those said while filming, and its place.
 * A screen: { dir, box, phone, part }: `part` is the seconds of the take that are used ([2, 5.5]).
 */
export async function compose(out, acts, layout = {}) {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const film = { ...LAYOUT, ...layout };
  const screens = [];
  const add = (s) => {
    screens.push(s);
    const track = JSON.parse(readFileSync(`${s.dir}/track.json`, "utf8"));
    if (s.part) {
      const [from, to] = s.part.map((seconds) => Math.round(seconds * track.fps));
      track.frames = track.frames
        .map((f, i) => ({ same: i, ...f, ...(f.held && { held: { ...f.held, since: f.held.since - from } }) }))
        .slice(from, to);
    }
    return { ...s, box: s.box ?? film.window, url: `http://stage/${screens.length - 1}`, track };
  };
  film.acts = (acts[0].dir ? [acts] : acts).map((act) => ({ line: act.line, caption: act.caption, screens: (act.screens ?? act).map(add) }));
  film.fps = film.acts[0].screens[0].track.fps;
  const total = film.acts.reduce((sum, a) => sum + a.screens[0].track.frames.length - film.turn, film.turn);
  const workers = 4; // Pages that draw at the same time.
  const browser = await launch();
  await Promise.all(
    Array.from({ length: workers }, async (_, w) => {
      const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
      page.on("pageerror", (e) => console.error(String(e)));
      await page.route("http://stage/**", (route) => {
        const [, screen, file] = new URL(route.request().url()).pathname.split("/");
        return file ? route.fulfill({ path: `${screens[Number(screen)].dir}/${file}` }) : route.fulfill({ path: `${HERE}stage.html`, contentType: "text/html" });
      });
      await page.goto("http://stage/");
      await page.evaluate((f) => window.setup(f), film);
      // Neighbouring pictures on one page, so that each is read once.
      const share = Math.ceil(total / workers);
      for (let i = w * share; i < Math.min(total, (w + 1) * share); i++) {
        const url = await page.evaluate((n) => window.draw(n), i);
        writeFileSync(`${out}/${pad(i)}.png`, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      }
    }),
  );
  await browser.close();
  return { count: total, fps: film.fps, sounds: soundsOf(film) };
}

/** What is heard, with the second of the clip at which it begins. */
function soundsOf(film) {
  let start = 0;
  return film.acts.flatMap(({ screens }) => {
    const mine = screens.flatMap(({ track, part }) =>
      (track.sounds ?? []).map((sound) => ({ ...sound, at: (start + sound.at) / film.fps - (part?.[0] ?? 0) })).filter(({ at }) => at >= start / film.fps && at < (start + track.frames.length) / film.fps),
    );
    start += screens[0].track.frames.length - film.turn;
    return mine;
  });
}

const size = (file) => `${(statSync(file).size / 1e6).toFixed(2)} MB`;

/** What differs between two pictures (3 bytes a pixel): the smallest rectangle around it, or null. WebP wants even corners. */
function changed(a, b, width, height) {
  const line = width * 3;
  const same = (y) => a.compare(b, y * line, (y + 1) * line, y * line, (y + 1) * line) === 0;
  let top = 0;
  while (top < height && same(top)) top++;
  if (top === height) return null;
  let bottom = height;
  while (same(bottom - 1)) bottom--;
  let left = line;
  let right = 0;
  for (let y = top; y < bottom; y++) {
    const row = y * line;
    for (let i = 0; i < left; i++) if (a[row + i] !== b[row + i]) left = i;
    for (let i = line - 1; i >= right; i--) if (a[row + i] !== b[row + i]) right = i + 1;
  }
  const x = Math.floor(left / 3) & ~1;
  const y = top & ~1;
  return { x, y, w: Math.ceil(right / 3) - x, h: bottom - y };
}

/** The part `box` of a picture for the encoder (PAM), clear wherever a square of 16 x 16 is as it was in `before`. */
function cutOut(picture, before, width, box) {
  const part = Buffer.alloc(box.w * box.h * 4);
  const at = (x, y) => ((box.y + y) * width + box.x + x) * 3;
  for (let top = 0; top < box.h; top += 16)
    for (let left = 0; left < box.w; left += 16) {
      const w = Math.min(16, box.w - left);
      const rows = Array.from({ length: Math.min(16, box.h - top) }, (_, i) => top + i);
      if (before && rows.every((y) => picture.compare(before, at(left, y), at(left + w, y), at(left, y), at(left + w, y)) === 0)) continue;
      for (const y of rows)
        for (let x = left; x < left + w; x++) {
          const to = (y * box.w + x) * 4;
          picture.copy(part, to, at(x, y), at(x + 1, y));
          part[to + 3] = 255;
        }
    }
  return Buffer.concat([Buffer.from(`P7\nWIDTH ${box.w}\nHEIGHT ${box.h}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), part]);
}

/**
 * An animated WebP of the pictures in `dir`, and a still of one of them for those who want no motion.
 * Every picture brings all that has changed. (The usual encoder, libwebp's own, leaves out changes that are small from one
 * picture to the next: of what fades away slowly, such as a button under the pointer, a shade stays.)
 */
export async function webp(dir, file, { fps, count, quality = 72, still = 0 }) {
  const first = readFileSync(`${dir}/${pad(0)}.png`);
  const [width, height] = [first.readUInt32BE(16), first.readUInt32BE(20)];
  const parts = `${dir}-parts`;
  rmSync(parts, { recursive: true, force: true });
  mkdirSync(parts, { recursive: true });
  const ffmpeg = spawn("ffmpeg", ["-v", "error", "-i", `${dir}/%05d.png`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { stdio: ["ignore", "pipe", "inherit"] });
  const frames = [];
  const bytes = width * height * 3;
  const large = (box) => box && box.w * box.h > 0.3 * width * height;
  let before = null;
  let picture = Buffer.alloc(bytes);
  let filled = 0;
  let n = 0;
  for await (const chunk of ffmpeg.stdout)
    for (let at = 0; at < chunk.length; ) {
      const taken = chunk.copy(picture, filled, at);
      at += taken;
      filled += taken;
      if (filled < bytes) continue;
      const box = before ? changed(before, picture, width, height) : { x: 0, y: 0, w: width, h: height };
      if (box) {
        const whole = { x: 0, y: 0, w: width, h: height };
        writeFileSync(`${parts}/${pad(n)}.pam`, cutOut(picture, before, width, box));
        if (large(box)) writeFileSync(`${parts}/${pad(n)}-whole.pam`, cutOut(picture, null, width, whole));
        frames.push({ n, ...box });
      }
      [before, picture] = [picture, before ?? Buffer.alloc(bytes)];
      filled = 0;
      n++;
    }
  if (n !== count) throw new Error(`${n} pictures instead of ${count}`);
  // While the camera moves, nearly everything is new in every picture and nobody reads: these are kept small. The
  // picture after them stays on screen, so it is sent whole, in the full quality.
  frames.forEach((f, i) => (f.moving = i > 0 && large(f) && large(frames[i + 1]) && frames[i + 1].n === f.n + 1));
  frames.forEach((f, i) => !f.moving && frames[i - 1]?.moving && Object.assign(f, { x: 0, y: 0, whole: "-whole" }));
  const waiting = [...frames];
  const encode = async () => {
    for (let f; (f = waiting.shift()); ) {
      const part = `${parts}/${pad(f.n)}`;
      await run("cwebp", ["-quiet", "-preset", "text", "-q", String(f.moving ? Math.min(quality, 40) : quality), "-m", "6", `${part}${f.whole ?? ""}.pam`, "-o", `${part}.webp`]);
    }
  };
  await Promise.all(Array.from({ length: 6 }, encode));
  const ms = (picture) => Math.round((picture * 1000) / fps);
  const list = frames.flatMap((f, i) => ["-frame", `${parts}/${pad(f.n)}.webp`, `+${ms(frames[i + 1]?.n ?? count) - ms(f.n)}+${f.x}+${f.y}+0+b`]);
  await run("webpmux", [...list, "-loop", "0", "-o", file]);
  rmSync(parts, { recursive: true });
  await run("cwebp", ["-quiet", "-q", "82", "-m", "6", `${dir}/${pad(Math.min(count - 1, Math.round(still * fps)))}.png`, "-o", file.replace(/\.webp$/, "-still.webp")]);
  console.log(`${file}: ${size(file)}, ${(count / fps).toFixed(1)} s`);
}
