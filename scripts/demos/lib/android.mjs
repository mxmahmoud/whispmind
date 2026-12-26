// Films a real Android phone (an emulator) next to a window. The phone is seen and touched through android-server.mjs,
// which runs beside it.
// Its pictures are taken when something has changed; in between, the frames point to the last one ("same").
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { Take } from "./take.mjs";

const EMU = process.env.EMU ?? "http://wm-phone:7000";
const nothing = { mouse: { move() {} }, waitForTimeout: (ms) => new Promise((r) => setTimeout(r, ms)) };

export class PhoneTake extends Take {
  /** `density`: pixels of the phone for one of the track, whose sizes are those that Android lays out with. */
  static async start(dir, { density = 3, width = 360, height = 800 } = {}) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const take = new PhoneTake();
    Object.assign(take, { page: nothing, dir, density, width, height, frames: [], x: width * 0.6, y: height * 0.7, down: false, hidden: true, line: "" });
    take.cam = { x: width / 2, y: height / 2, zoom: 1 };
    await take.see();
    return take;
  }

  async ask(path) {
    const r = await fetch(EMU + path);
    if (!r.ok) throw new Error(`${path}: ${await r.text()}`);
    return r;
  }

  run(line) {
    return this.ask(`/run?c=${encodeURIComponent(line)}`).then((r) => r.text());
  }

  /** Looks at the phone anew: the frames from here on show this. */
  async see() {
    this.seen = Buffer.from(await (await this.ask("/shot")).arrayBuffer());
  }

  async frame() {
    const n = this.frames.length;
    if (this.seen) {
      writeFileSync(`${this.dir}/${String(n).padStart(5, "0")}.png`, this.seen);
      this.last = n;
      this.seen = null;
    }
    this.frames.push({ x: this.x, y: this.y, down: this.down, hidden: this.hidden, line: this.line, cam: { ...this.cam }, same: this.last });
    if (this.beside && !this.beside.busy) await this.beside.follow(this);
  }

  /** The middle of what has this text or description on the phone; null when it isn't there. */
  async find(words) {
    const xml = await (await this.ask("/ui")).text();
    const node = xml.split("<node ").find((n) => n.includes(`text="${words}`) || n.includes(`content-desc="${words}`));
    const [a, b, c, d] = node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number) ?? [];
    return node ? { x: (a + c) / 2 / this.density, y: (b + d) / 2 / this.density } : null;
  }

  /** A real touch, over before the phone takes it for a long one; the picture shows the finger still down. */
  async press() {
    const at = `${Math.round(this.x * this.density)} ${Math.round(this.y * this.density)}`;
    await this.run(`input motionevent DOWN ${at}`);
    await this.see();
    await this.run(`input motionevent UP ${at}`);
    this.down = true;
  }

  async release() {
    this.down = false;
  }
}
