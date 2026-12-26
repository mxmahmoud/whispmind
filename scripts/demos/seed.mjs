// Fills a fresh server with the made-up small hotel of the clips, shortly before the season: people, pages and databases.
// Ada runs the house, Ben is at the reception, Mia looks after the rooms. Writes what the scenes need (ids, sessions) to STATE.
import { writeFileSync, mkdirSync } from "node:fs";
import { BASE, apiOf, followClock, launch, serverReady } from "./lib/browser.mjs";
import { LANG, LOCALE, t } from "./lib/words.mjs";

const STATE = process.env.STATE ?? "/work/state";
mkdirSync(STATE, { recursive: true });
const PASSWORD = "a-long-demo-password-1";
const browser = await launch();

let ahead = 0; // How far the server's clock is ahead of this one.
const day = (offset) => {
  const d = new Date(Date.now() + ahead);
  d.setDate(d.getDate() + offset);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const span = (from, to) => ({ start: day(from), end: to === null ? null : day(to) });

/* ---------- People ---------- */
const context = () => browser.newContext({ viewport: { width: 1280, height: 800 }, locale: LOCALE, timezoneId: "Europe/Berlin" });
const ada = await context();
await serverReady(ada);
ahead = await followClock(ada);
const page = await ada.newPage();
await page.goto(`${BASE}/setup`);
const api = apiOf(page);
await api("POST", "/api/setup", { name: "Ada Lindqvist", email: "ada@example.com", password: PASSWORD, locale: LANG });
await api("GET", "/api/home");
await api("POST", "/api/onboarding/tour/done");
await api("POST", "/api/admin/setup/done").catch(() => {});
const me = (await api("GET", "/api/auth/me")).user;

const people = { Ada: me.id };
for (const [name, email] of [["Ben Okafor", "ben@example.com"], ["Mia Torres", "mia@example.com"]]) {
  const made = await api("POST", "/api/admin/invitations", { email, role: "member" });
  const token = made.url.split("/").pop();
  const theirs = await context();
  const p = await theirs.newPage();
  await p.goto(`${BASE}/login`);
  const own = apiOf(p);
  const { user } = await own("POST", `/api/invitations/${token}/accept`, { name, email, password: PASSWORD, locale: LANG });
  await own("GET", "/api/home");
  await own("POST", "/api/onboarding/tour/done");
  const first = name.split(" ")[0];
  people[first] = user.id;
  await theirs.storageState({ path: `${STATE}/${first.toLowerCase()}.json` });
  await theirs.close();
}

/* ---------- Spaces ---------- */
const mine = (await api("GET", "/api/workspaces")).workspaces.find((w) => w.kind === "personal").id;
for (const p of (await api("GET", `/api/workspaces/${mine}/pages`)).pages.filter((p) => !p.parentId)) await api("DELETE", `/api/pages/${p.id}`);
const hotel = (await api("POST", "/api/workspaces", { name: t("Hotel") })).workspace.id;
for (const who of ["Ben", "Mia"]) await api("PUT", `/api/workspaces/${hotel}/members`, { userId: people[who], role: "editor" });

/* ---------- Databases ---------- */
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const options = (list) => list.map(([name, color, group]) => ({ id: slug(name), name: t(name), color, ...(group ? { group } : {}) }));

/**
 * columns: [name, type, config]; rows: [icon, title, { column: value }]; views: [name, type, (ids) => config].
 * All names are the English ones, here and in what the scenes are told (world.json); the app gets them in the clip's language.
 */
async function database({ title, icon, columns, rows, views }) {
  const { database: made } = await api("POST", "/api/databases", { workspaceId: hotel, parentId: null, title: t(title) });
  await api("PATCH", `/api/pages/${made.id}`, { icon });
  for (const p of made.properties.filter((p) => p.type !== "title")) await api("DELETE", `/api/databases/${made.id}/properties/${p.id}`);
  for (const [name, type, config = {}] of columns) await api("POST", `/api/databases/${made.id}/properties`, { name: t(name), type, config });
  const { database: full } = await api("GET", `/api/databases/${made.id}`);
  const ids = { title: full.properties.find((p) => p.type === "title").id };
  for (const [name] of columns) ids[name] = full.properties.find((p) => p.name === t(name)).id;
  // A row without an icon is a person: names stay as they are.
  for (const [emoji, name, values] of rows)
    await api("POST", `/api/databases/${made.id}/rows`, { title: emoji ? t(name) : name, icon: emoji, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [ids[k], v])) });
  const shown = {};
  for (const [name, type, config] of views) {
    const { view } = await api("POST", `/api/databases/${made.id}/views`, { name: t(name), type });
    await api("PATCH", `/api/databases/${made.id}/views/${view.id}`, { config: config(ids) });
    shown[name] = view.id;
  }
  for (const v of full.views) await api("DELETE", `/api/databases/${made.id}/views/${v.id}`);
  return { id: made.id, columns: ids, views: shown };
}

const tasks = await database({
  title: "Before the season",
  icon: "🌤️",
  columns: [
    ["Status", "status", { options: options([["To do", "gray", "todo"], ["In progress", "blue", "in_progress"], ["Done", "green", "done"]]) }],
    ["Area", "select", { options: options([["Rooms", "purple"], ["Kitchen", "orange"], ["Garden", "green"], ["House", "yellow"], ["Team", "pink"]]) }],
    ["When", "date", {}],
    ["Who", "person", {}],
    ["Cost", "currency", { currency: "EUR", decimals: 0 }],
  ],
  // No task goes over a weekend from one week to the next.
  rows: [
    ["🧺", "Order bed linen", { Status: "done", Area: "rooms", When: span(-14, -13), Who: [people.Mia], Cost: 640 }],
    ["🧯", "Test the smoke detectors", { Status: "done", Area: "house", When: span(-10, -8), Who: [people.Ben] }],
    ["🔧", "Service the boiler", { Status: "done", Area: "house", When: span(-7, -6), Who: [people.Ben], Cost: 210 }],
    ["🎨", "Repaint room 7", { Status: "in-progress", Area: "rooms", When: span(-3, 1), Who: [people.Mia], Cost: 180 }],
    ["🥐", "New breakfast menu", { Status: "in-progress", Area: "kitchen", When: span(-1, 2), Who: [people.Ada] }],
    ["📷", "Photos of the garden rooms", { Status: "to-do", Area: "rooms", When: span(4, 6), Who: [people.Ada] }],
    ["🪴", "Set up the terrace", { Status: "to-do", Area: "garden", When: span(7, 8), Who: [people.Ben], Cost: 90 }],
    ["👋", "Train the season staff", { Status: "to-do", Area: "team", When: span(11, 13), Who: [people.Ada] }],
  ],
  views: [
    [
      "Table",
      "table",
      (c) => ({
        columns: [
          { propertyId: c.title, width: 236 },
          { propertyId: c.Status, width: 118 },
          { propertyId: c.Area, width: 90 },
          { propertyId: c.Who, width: 104 },
          { propertyId: c.When, width: 222 },
          { propertyId: c.Cost, hidden: true },
        ],
      }),
    ],
    ["Board", "board", (c) => ({ groupBy: c.Status, columns: [{ propertyId: c.Area }, { propertyId: c.When }, { propertyId: c.Who }, { propertyId: c.Cost, hidden: true }] })],
    ["Calendar", "calendar", (c) => ({ dateProperty: c.When })],
    ["Timeline", "timeline", (c) => ({ dateProperty: c.When, timelineScale: "week" })],
  ],
});

const rooms = await database({
  title: "Rooms today",
  icon: "🛏️",
  columns: [
    ["Task", "select", { options: options([["Change the linen", "purple"], ["Fresh towels", "green"], ["Put up a cot", "blue"], ["Second coat of paint", "orange"]]) }],
    ["Ready", "checkbox", {}],
  ],
  rows: [
    ["🛏️", "Room 2", { Task: "change-the-linen", Ready: true }],
    ["🧺", "Room 5", { Task: "fresh-towels", Ready: true }],
    ["🎨", "Room 7", { Task: "second-coat-of-paint" }],
    ["🧸", "Room 12", { Task: "put-up-a-cot" }],
    ["🛏️", "Room 14", { Task: "change-the-linen" }],
  ],
  // Columns wide enough for their names, beside the phone.
  views: [["All rooms", "table", (c) => ({ columns: [[c.title, 210], [c.Task, 170], [c.Ready, 96]].map(([propertyId, width]) => ({ propertyId, width })) })]],
});

const walk = await database({
  title: "Walk on Friday",
  icon: "🥾",
  columns: [
    ["People", "select", { options: options([["1 person", "gray"], ["2 people", "yellow"], ["3 people", "orange"], ["4 people", "pink"]]) }],
    ["Packed lunch", "checkbox", {}],
  ],
  rows: [
    [null, "Jonas", { People: "1-person" }],
    [null, "Edda", { People: "3-people", "Packed lunch": true }],
  ],
  // Narrow columns: all of them fit beside the phone in the clip of the form.
  views: [["Table", "table", (c) => ({ columns: [[c.title, 146], [c.People, 130], [c["Packed lunch"], 140]].map(([propertyId, width]) => ({ propertyId, width })) })]],
});
const { form } = await api("PUT", `/api/databases/${walk.id}/form`, {
  config: {
    title: t("Guided walk tomorrow"),
    description: t("At ten, at the front door."),
    questions: [
      { propertyId: walk.columns.title, label: t("Your name"), required: true },
      { propertyId: walk.columns.People, label: t("How many of you are coming?") },
      { propertyId: walk.columns["Packed lunch"], label: t("Pack a lunch for us") },
    ],
    submitLabel: t("Sign up"),
    thanks: { title: t("See you tomorrow"), message: t("Bring sturdy shoes."), again: false },
  },
});

const shopping = await database({
  title: "Shopping list",
  icon: "🛒",
  columns: [
    ["Aisle", "select", { options: options([["Fruit & veg", "green"], ["Bakery", "orange"], ["Drinks", "blue"], ["Other", "gray"]]) }],
    ["Got it", "checkbox", {}],
  ],
  rows: [
    ["🍋", "Lemons", { Aisle: "fruit-veg" }],
    ["🥖", "Bread rolls", { Aisle: "bakery" }],
    ["🥛", "Oat milk", { Aisle: "drinks" }],
    ["🕯️", "Candles", { Aisle: "other" }],
    ["🧻", "Napkins", { Aisle: "other" }],
  ],
  views: [["To buy", "table", () => ({})]],
});

const tips = await database({
  title: "Tips for guests",
  icon: "🎟️",
  columns: [
    ["Kind", "select", { options: options([["Concert", "purple"], ["Market", "orange"], ["Walk", "green"]]) }],
    ["Date", "date", {}],
    ["Price", "currency", { currency: "EUR", decimals: 0 }],
    ["Rating", "number", {}],
    ["Why", "text", {}],
  ],
  rows: [["🧺", "Flea market", { Kind: "market", Date: span(9, null), Price: 0, Rating: 74, Why: t("Small, but close by") }]],
  views: [["Best first", "table", (c) => ({ sorts: [{ propertyId: c.Rating, direction: "desc" }] })]],
});

/* ---------- The page about the wedding party ---------- */
const wedding = (
  await api("POST", "/api/pages", {
    workspaceId: hotel,
    title: t("Wedding party on Saturday"),
    icon: "💐",
    // Short lines, so that the panel with the comments covers no words of them.
    markdown: `${t("Forty guests, dancing until midnight.")}

## ${t("Good to know")}

- ${t("The band sets up in the courtyard.")}
- ${t("If it rains, dinner moves to the winter garden.")}

## ${t("The afternoon")}

- 13:30 ${t("Welcome drinks")}
- 14:30 ${t("Coffee and cake")}
- 16:00 ${t("Photos on the stairs")}

## ${t("Still to do")}

- [x] ${t("Iron the tablecloths")}
- [ ] ${t("Order the flowers")}
- [ ] ${t("Hang up the fairy lights")}
`,
  })
).page.id;

await ada.storageState({ path: `${STATE}/ada.json` });
writeFileSync(`${STATE}/world.json`, JSON.stringify({ people, hotel, wedding, tasks, rooms, walk, shopping, tips, form: form.url }, null, 1));
await browser.close();
console.log("The hotel is ready.");
