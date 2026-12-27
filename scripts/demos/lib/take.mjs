// Films the real app picture by picture: every step of the pointer, of the typing and of a pause is one picture, so a
// clip is smooth however slow the computer is. Next to the pictures it writes what the edit needs (track.json): where the
// pointer is, when it is pressed, what the camera looks at and the line under the picture.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

export const FPS = 30;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class Take {
  /** `scale`: pixels of a picture for one of the page. */
  static async start(page, dir, { scale = 2 } = {}) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const take = new this();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Animation.enable");
    // Taking a picture lasts about four times as long as it is shown: the app's own transitions wait for it.
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 / 4 });
    const { width, height } = page.viewportSize();
    Object.assign(take, { page, dir, cdp, scale, width, height, frames: [], x: width * 0.62, y: height * 0.72, down: false, hidden: false, line: "" });
    take.cam = { x: width / 2, y: height / 2, zoom: 1 };
    await page.mouse.move(take.x, take.y);
    return take;
  }

  /** Takes one picture. */
  async frame() {
    // The clip counts from the top of the document, which is out of sight once the page itself has scrolled.
    const { cssVisualViewport: seen } = await this.cdp.send("Page.getLayoutMetrics");
    const clip = { x: seen.pageX, y: seen.pageY, width: this.width, height: this.height, scale: this.scale };
    const { data } = await this.cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, clip });
    const n = this.frames.length;
    writeFileSync(`${this.dir}/${String(n).padStart(5, "0")}.png`, Buffer.from(data, "base64"));
    this.frames.push({ x: this.x, y: this.y, down: this.down, hidden: this.hidden, line: this.line, cam: { ...this.cam }, ...(this.held && { held: this.held }) });
    if (this.beside && !this.beside.busy) await this.beside.follow(this);
  }

  /** Films another window at the same time: whichever of the two acts, both get a picture. */
  with(other) {
    this.beside = other;
    other.beside = this;
  }

  async follow(leader) {
    leader.busy = true;
    await this.frame();
    leader.busy = false;
  }

  /** The line shown from here on ("" for none). */
  say(line) {
    this.line = line;
  }

  /** The camera looks at this place from here on; the edit moves it there smoothly. */
  async look(target, zoom) {
    this.cam = { ...(await this.place(target)), zoom };
  }

  /** A pause, `seconds` long in the clip. */
  async hold(seconds) {
    for (let i = 0; i < Math.round(seconds * FPS); i++) await this.frame();
  }

  /** Waits without filming, for what the viewer needn't wait for. */
  async cut(ms) {
    await this.page.waitForTimeout(ms);
  }

  async place(target) {
    if (typeof target.x === "number") return { x: target.x, y: target.y };
    const box = await target.boundingBox();
    if (!box) throw new Error(`Not on screen: ${target}`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /** Puts the pointer there, without filming: where it waits when a scene starts. */
  async put(x, y) {
    Object.assign(this, { x, y });
    await this.page.mouse.move(x, y);
    await this.cut(900); // What was lit up under it fades away as slowly as everything here.
  }

  /** Moves the pointer there, along a slight curve. */
  async move(target, seconds, { dx = 0, dy = 0 } = {}) {
    const to = await this.place(target);
    to.x += dx;
    to.y += dy;
    const from = { x: this.x, y: this.y };
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    const n = Math.max(2, Math.round((seconds ?? Math.min(0.9, 0.35 + far / 1400)) * FPS));
    const bend = Math.min(40, far * 0.08);
    for (let i = 1; i <= n; i++) {
      const t = ease(i / n);
      const off = Math.sin(t * Math.PI) * bend;
      this.x = from.x + (to.x - from.x) * t + (far ? ((to.y - from.y) / far) * off : 0);
      this.y = from.y + (to.y - from.y) * t - (far ? ((to.x - from.x) / far) * off : 0);
      await this.page.mouse.move(this.x, this.y);
      await this.frame();
    }
  }

  async press() {
    this.down = true;
    await this.page.mouse.down();
  }

  async release() {
    await this.page.mouse.up();
    this.down = false;
  }

  async click(target, seconds, by) {
    if (target) await this.move(target, seconds, by);
    await this.hold(0.08);
    await this.press();
    await this.hold(0.1);
    await this.release();
    await this.hold(0.12);
  }

  /**
   * Drags what is under the pointer to `to`. The browser draws what is dragged outside the page, where no picture of
   * the page shows it: `held` says which part of it that is, and the edit draws it under the pointer.
   */
  async drag(from, to, { seconds = 1.1, held, ...by } = {}) {
    await this.move(from);
    await this.hold(0.15);
    const box = held && (await held.boundingBox());
    const frame = this.frames.length - 1;
    await this.press();
    await this.hold(0.1);
    if (box) this.held = { x: box.x, y: box.y, w: box.width, h: box.height, px: this.x, py: this.y, frame, since: frame + 3 };
    await this.move(to, seconds, by);
    await this.hold(0.25);
    // A browser asks again and again what lies under the thing that is held; a driven one asks only when the pointer moves. The
    // place under it may have changed since: without this, it would be let go over nothing.
    for (const aside of [1, 0]) await this.page.mouse.move(this.x + aside, this.y);
    this.held = null;
    await this.release();
  }

  /** Types as a person does: `speed` letters a second, a little uneven. */
  async type(text, speed = 22) {
    let owed = 0;
    let i = 0;
    for (const letter of text) {
      await this.page.keyboard.type(letter);
      owed += (FPS / speed) * (letter === " " ? 1.3 : 0.85 + 0.3 * Math.abs(Math.sin(++i * 2.4)));
      for (; owed >= 1; owed--) await this.frame();
    }
  }

  async key(name) {
    await this.page.keyboard.press(name);
    await this.frame();
  }

  end() {
    writeFileSync(`${this.dir}/track.json`, JSON.stringify({ width: this.width, height: this.height, fps: FPS, frames: this.frames }));
    console.log(`${this.dir}: ${this.frames.length} pictures, ${(this.frames.length / FPS).toFixed(1)} s`);
  }
}
