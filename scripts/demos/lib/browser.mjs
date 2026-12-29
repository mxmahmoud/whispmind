// The browser of the recorder, and the server's API as the signed-in person.
import { chromium } from "playwright-core";
import { LANG } from "./words.mjs";

export const BASE = process.env.BASE ?? "http://wm-app:3000";
/**
 * Where the server really is. Only the scene with the voice has another address in the browser (run.sh): a page gets the
 * microphone over HTTPS or on this very computer, and a name that ends in ".localhost" counts as that.
 */
const SERVER = process.env.SERVER ?? BASE;
const [named, there] = [BASE, SERVER].map((url) => new URL(url).hostname);
const found = named === there ? [] : [`--host-resolver-rules=MAP ${named} ${there}`];
// The browser itself writes the times and dates in fields: in the language of its surroundings, not in the page's.
export const launch = () => chromium.launch({ args: ["--font-render-hinting=none", "--disable-lcd-text", ...found], env: { ...process.env, LANGUAGE: LANG } });

/** Requests from the page itself, so they carry its session. */
export const apiOf = (page) => async (method, url, body) => {
  const r = await page.evaluate(
    async ([m, u, b]) => {
      const res = await fetch(u, { method: m, headers: b ? { "content-type": "application/json" } : {}, body: b ? JSON.stringify(b) : undefined });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    [method, url, body],
  );
  if (r.status >= 400) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
};

export async function serverReady(ctx, seconds = 90) {
  for (let i = 0; i < seconds; i++) {
    try {
      if ((await ctx.request.get(`${SERVER}/api/health`)).ok()) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`No answer from ${SERVER}`);
}

/** The server's clock stands on a spring day (server.Dockerfile): the browser's pages follow it. */
export async function followClock(ctx) {
  const answer = await ctx.request.get(`${SERVER}/api/health`);
  const ahead = Math.round((Date.parse(answer.headers().date) - Date.now()) / 1000) * 1000;
  await ctx.addInitScript((ms) => {
    const Real = Date;
    globalThis.Date = class Date extends Real {
      constructor(...args) {
        if (args.length) super(...args);
        else super(Real.now() + ms);
      }
      static now() {
        return Real.now() + ms;
      }
    };
  }, ahead);
  return ahead;
}
