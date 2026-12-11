// Takes the documentation screenshots from a fresh Whispmind server, in a browser container.
// Run through scripts/screenshots/run.sh, which starts the server and the browser in Docker.
// Files land in OUT (docs/screenshots), under the names the documentation uses.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = process.env.BASE ?? "http://wm-app:3000";
const OUT = process.env.OUT ?? "/out";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", colorScheme: "light" });
const page = await ctx.newPage();
const api = async (method, url, body) => {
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
const settle = (ms = 2500) => page.waitForTimeout(ms);
const shoot = async (name) => {
  await page.mouse.move(1430, 890);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name);
};

for (let i = 0; i < 90; i++) {
  try {
    if ((await ctx.request.get(BASE + "/api/health")).ok()) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}
await page.goto(BASE + "/setup");
await api("POST", "/api/setup", { name: "Ada Lindqvist", email: "ada@example.com", password: "a-long-demo-password-1", locale: "en" });
await api("GET", "/api/home");
await api("POST", "/api/onboarding/tour/done").catch((e) => console.log(String(e)));
const ws = (await api("GET", "/api/workspaces")).workspaces[0].id;
const pages = (await api("GET", `/api/workspaces/${ws}/pages`)).pages;
const demo = pages.find((p) => p.title === "Discover Whispmind");
const projects = pages.find((p) => p.title === "Projects" && p.kind === "database");

// The demo page.
await page.goto(`${BASE}/page/${demo.id}`);
await settle(3500);
await shoot("editor");

// Its widgets (the page scrolls inside the window, not the document).
const scrolled = await page.evaluate(() => {
  const h = [...document.querySelectorAll(".ProseMirror h2")].find((e) => e.textContent?.trim() === "Widgets");
  let main = h?.parentElement;
  while (main && !(main.scrollHeight > main.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(main).overflowY))) main = main.parentElement;
  if (!main || !h) return "missing";
  main.scrollTo({ top: main.scrollTop + h.getBoundingClientRect().top - main.getBoundingClientRect().top - 24, behavior: "instant" });
  return "ok";
});
if (scrolled !== "ok") throw new Error("Widgets heading not found");
await settle(2000);
await shoot("widgets");

// The share window.
await page.goto(`${BASE}/page/${demo.id}`);
await settle();
await page.getByRole("button", { name: "Share", exact: true }).first().click();
await settle(1500);
await shoot("share-guests");

// The Projects database: table, board, calendar.
await page.goto(`${BASE}/page/${projects.id}`);
await settle(3500);
await shoot("database-table");
for (const [view, name] of [["Board", "database-board"], ["Calendar", "database-calendar"]]) {
  await page.getByText(view, { exact: true }).first().click();
  await settle(2500);
  await shoot(name);
}

// Administration: the activity log.
await page.goto(`${BASE}/admin#activity`);
await settle(3500);
await shoot("activity-log");

// The command palette, in German.
await api("PATCH", "/api/auth/me", { locale: "de" });
await page.goto(`${BASE}/page/${demo.id}`);
await settle(3000);
await page.keyboard.press("Control+k");
await settle(800);
await page.keyboard.type(">");
await settle(1500);
await shoot("languages");
await page.keyboard.press("Escape");
await api("PATCH", "/api/auth/me", { locale: "en" });

// Dark mode.
const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", colorScheme: "dark", storageState: await ctx.storageState() });
const darkPage = await dark.newPage();
await darkPage.goto(`${BASE}/page/${demo.id}`);
await darkPage.waitForTimeout(3500);
await darkPage.mouse.move(1430, 890);
await darkPage.screenshot({ path: `${OUT}/dark.png` });
console.log("shot dark");
await dark.close();

// Branding: a name of one's own (last: it changes the sidebar).
await api("PUT", "/api/admin/settings", { appName: "Acme Studio" });
await page.goto(`${BASE}/admin#branding`);
await settle(3500);
await shoot("branding");

await browser.close();
