// Films a real Android phone (an emulator) next to a window. The phone is seen and touched through android-server.mjs,
// which runs beside it. Its screen is the only thing on a page of the browser, so it is filmed like any other page.
import { Take } from "./take.mjs";

const EMU = process.env.EMU ?? "http://wm-phone:7000";

export class PhoneTake extends Take {
  /** `density`: pixels of the phone for one of the page, whose sizes are those that Android lays out with. */
  static async start(browser, dir, { density = 3, width = 360, height = 800 } = {}) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: density });
    await page.setContent("<style>body { margin: 0 } img { display: block; width: 100% }</style><img>");
    const take = await super.start(page, dir, { scale: density });
    Object.assign(take, { density, hidden: true });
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

  /** Looks at the phone anew: the pictures from here on show this. */
  async see() {
    const load = (img, src) => ((img.src = src), img.decode());
    await this.page.locator("img").evaluate(load, `${EMU}/shot?${Date.now()}`); // A new address, or the old picture stays.
  }

  /** The middle of what has this text or description on the phone; null when it isn't there. */
  async find(words) {
    // Emoji stand there as numbers.
    const xml = (await (await this.ask("/ui")).text()).replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code));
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
