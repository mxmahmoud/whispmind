// Fills a fresh server with the made-up garden club of the clips: people, pages and databases.
// Writes what the scenes need (ids, sessions) to STATE.
import { writeFileSync, mkdirSync } from "node:fs";
import { BASE, apiOf, followClock, launch, serverReady } from "./lib/browser.mjs";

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
const context = () => browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US", timezoneId: "Europe/Berlin" });
const ada = await context();
await serverReady(ada);
ahead = await followClock(ada);
const page = await ada.newPage();
await page.goto(`${BASE}/setup`);
const api = apiOf(page);
await api("POST", "/api/setup", { name: "Ada Lindqvist", email: "ada@example.com", password: PASSWORD, locale: "en" });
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
  const { user } = await own("POST", `/api/invitations/${token}/accept`, { name, email, password: PASSWORD, locale: "en" });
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
const club = (await api("POST", "/api/workspaces", { name: "Garden club" })).workspace.id;
for (const who of ["Ben", "Mia"]) await api("PUT", `/api/workspaces/${club}/members`, { userId: people[who], role: "editor" });

/* ---------- Databases ---------- */
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const options = (list) => list.map(([name, color, group]) => ({ id: slug(name), name, color, ...(group ? { group } : {}) }));

/** columns: [name, type, config]; rows: [icon, title, { column: value }]; views: [name, type, (ids) => config]. */
async function database({ title, icon, parentId = null, workspaceId = club, columns, rows, views }) {
  const { database: made } = await api("POST", "/api/databases", { workspaceId, parentId, title });
  await api("PATCH", `/api/pages/${made.id}`, { icon });
  for (const p of made.properties.filter((p) => p.type !== "title")) await api("DELETE", `/api/databases/${made.id}/properties/${p.id}`);
  for (const [name, type, config = {}] of columns) await api("POST", `/api/databases/${made.id}/properties`, { name, type, config });
  const { database: full } = await api("GET", `/api/databases/${made.id}`);
  const ids = Object.fromEntries(full.properties.map((p) => [p.type === "title" ? "title" : p.name, p.id]));
  for (const [emoji, name, values] of rows)
    await api("POST", `/api/databases/${made.id}/rows`, { title: name, icon: emoji, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [ids[k], v])) });
  const shown = {};
  for (const [name, type, config] of views) {
    const { view } = await api("POST", `/api/databases/${made.id}/views`, { name, type });
    await api("PATCH", `/api/databases/${made.id}/views/${view.id}`, { config: config(ids) });
    shown[name] = view.id;
  }
  for (const v of full.views) await api("DELETE", `/api/databases/${made.id}/views/${v.id}`);
  return { id: made.id, columns: ids, views: shown };
}

const fair = (await api("POST", "/api/pages", { workspaceId: club, title: "Spring fair", icon: "🌷", markdown: "" })).page.id;

const tasks = await database({
  title: "Fair tasks",
  icon: "✅",
  parentId: fair,
  columns: [
    ["Status", "status", { options: options([["To do", "gray", "todo"], ["In progress", "blue", "in_progress"], ["Done", "green", "done"]]) }],
    ["Area", "select", { options: options([["Plants", "green"], ["Food", "orange"], ["Stage", "purple"], ["Kids", "pink"]]) }],
    ["When", "date", {}],
    ["Who", "person", {}],
    ["Cost", "currency", { currency: "EUR", decimals: 0 }],
  ],
  rows: [
    ["🎪", "Rent the big tent", { Status: "in-progress", Area: "stage", When: span(-2, 3), Who: [people.Ada], Cost: 320 }],
    ["🥪", "Plan the food stand", { Status: "in-progress", Area: "food", When: span(1, 6), Who: [people.Mia], Cost: 180 }],
    ["🎻", "Book the band", { Status: "to-do", Area: "stage", When: span(4, 9), Who: [people.Ben], Cost: 250 }],
    ["🌱", "Order seedlings", { Status: "to-do", Area: "plants", When: span(6, 8), Who: [people.Ada], Cost: 140 }],
    ["🎨", "Face painting corner", { Status: "to-do", Area: "kids", When: span(9, 12), Who: [people.Mia], Cost: 45 }],
    ["📮", "Hang up the posters", { Status: "to-do", Area: "stage", When: span(11, 13), Who: [people.Ben], Cost: 30 }],
    ["📝", "Get the permit", { Status: "done", Area: "stage", When: span(-6, -4), Who: [people.Ada], Cost: 60 }],
    ["🗓️", "Fix the date", { Status: "done", Area: "stage", When: span(-7, null), Who: [people.Ben] }],
  ],
  views: [
    [
      "Table",
      "table",
      (c) => ({
        columns: [
          { propertyId: c.title, width: 184 },
          { propertyId: c.Status, width: 118 },
          { propertyId: c.Area, width: 84 },
          { propertyId: c.Who, width: 122 },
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

const volunteers = await database({
  title: "Volunteers",
  icon: "🙋",
  parentId: fair,
  columns: [
    ["Helps with", "select", { options: options([["Plant stand", "green"], ["Kitchen", "orange"], ["Kids' corner", "pink"], ["Setting up", "blue"]]) }],
    ["Shift", "select", { options: options([["Morning", "yellow"], ["Afternoon", "orange"], ["Evening", "purple"]]) }],
    ["Cake", "checkbox", {}],
  ],
  rows: [
    [null, "Priya", { "Helps with": "plant-stand", Shift: "morning", Cake: true }],
    [null, "Tom", { "Helps with": "setting-up", Shift: "morning" }],
    [null, "Noor", { "Helps with": "kids-corner", Shift: "afternoon", Cake: true }],
  ],
  // Narrow columns: all four fit beside the phone in the clip of the form.
  views: [
    ["Table", "table", (c) => ({ columns: [[c.title, 108], [c["Helps with"], 115], [c.Shift, 98], [c.Cake, 80]].map(([propertyId, width]) => ({ propertyId, width })) })],
    ["By shift", "board", (c) => ({ groupBy: c.Shift })],
  ],
});
const { form } = await api("PUT", `/api/databases/${volunteers.id}/form`, {
  config: {
    title: "Help at the fair",
    description: "Two hours are plenty.",
    questions: [
      { propertyId: volunteers.columns.title, label: "Your name", required: true },
      { propertyId: volunteers.columns["Helps with"], label: "I'd like to help with" },
      { propertyId: volunteers.columns.Shift, label: "Best time for me" },
      { propertyId: volunteers.columns.Cake, label: "I'll bring a cake" },
    ],
    submitLabel: "Count me in",
    thanks: { title: "Thank you!", message: "See you at the fair.", again: false },
  },
});

const shopping = await database({
  title: "Shopping",
  icon: "🛒",
  columns: [
    ["Aisle", "select", { options: options([["Fruit & veg", "green"], ["Bakery", "orange"], ["Drinks", "blue"], ["Other", "gray"]]) }],
    ["Got it", "checkbox", {}],
  ],
  rows: [
    ["🍋", "Lemons", { Aisle: "fruit-veg" }],
    ["🍓", "Strawberries", { Aisle: "fruit-veg" }],
    ["🥖", "Bread rolls", { Aisle: "bakery" }],
    ["🧃", "Apple juice", { Aisle: "drinks" }],
    ["🧻", "Paper napkins", { Aisle: "other" }],
  ],
  views: [["To buy", "table", () => ({})]],
});

const outings = await database({
  title: "Outing ideas",
  icon: "💡",
  columns: [
    ["Kind", "select", { options: options([["Concert", "purple"], ["Market", "orange"], ["Museum", "blue"], ["Film", "pink"]]) }],
    ["Date", "date", {}],
    ["Price", "currency", { currency: "EUR", decimals: 0 }],
    ["Rating", "number", {}],
    ["Why", "text", {}],
  ],
  rows: [["🎬", "Open-air film night", { Kind: "film", Date: span(8, null), Price: 9, Rating: 74, Why: "Outdoors, for all ages" }]],
  views: [["Best first", "table", (c) => ({ sorts: [{ propertyId: c.Rating, direction: "desc" }] })]],
});

/* ---------- Pages ---------- */
const markdown = `The club's spring fair, all in one place: **programme, tasks and helpers**.

## Programme

- 10:00 Plant swap opens
- 11:30 Workshop: balcony tomatoes
- 14:00 Live music by the pond

## Before the day

- [x] Ask the town for the permit
- [ ] Borrow twenty chairs
- [ ] Print the plant labels
`;
await api("PUT", `/api/pages/${fair}/content`, { markdown });
await api("POST", "/api/pages", {
  workspaceId: club,
  title: "Meeting notes",
  icon: "📝",
  markdown: `## What we agreed\n\n- The fair opens at 10:00 and closes at 18:00.\n- Mia asks the bakery for bread rolls, about 120.\n- If it rains, the plant swap moves into the big tent.\n- The band needs power near the pond.\n`,
});

await ada.storageState({ path: `${STATE}/ada.json` });
writeFileSync(`${STATE}/world.json`, JSON.stringify({ people, club, fair, tasks, volunteers, shopping, outings, form: form.url }, null, 1));
await browser.close();
console.log("The garden club is ready.");
