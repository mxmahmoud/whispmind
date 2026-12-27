// The page Ada starts the day with, as somebody has it who uses the app every day: figures, the calendar, what is to do, the
// costs, the tips. For the scenes that show the whole window; the others are close to one thing and do without.
import { t } from "./words.mjs";

const block = (type, attrs) => ({ type, attrs });
const columns = (...list) => ({ type: "columns", content: list.map(([width, ...content]) => ({ type: "column", attrs: { width }, content })) });

/** Writes the page and has the app open with it. `api`: requests as Ada (lib/browser.mjs). */
export async function furnish(api, w) {
  const { workspaces } = await api("GET", "/api/workspaces");
  const own = workspaces.find((one) => one.kind === "personal").id;
  const page = async (workspaceId, icon, title) => (await api("POST", "/api/pages", { workspaceId, title: t(title), icon })).page.id;
  const home = await page(own, "🏨", "Today at the hotel");
  const { tasks, rooms, walk, shopping, tips } = w;
  const figure = (icon, label, database, more) => block("metric", { databaseId: database.id, icon, label: t(label), size: "s", ...more });
  const dates = [
    { databaseId: tasks.id, propertyId: tasks.columns.When, color: "blue" },
    { databaseId: tips.id, propertyId: tips.columns.Date, color: "orange" },
  ];
  await api("PATCH", `/api/pages/${home}`, { fullWidth: true, compact: true });
  const content = [
    columns(
      [0.25, figure("🛏️", "Rooms ready", rooms, { fn: "percent_checked", property: rooms.columns.Ready, color: "green" })],
      [0.25, figure("💶", "Spent so far", tasks, { fn: "sum", property: tasks.columns.Cost, color: "purple" })],
      [0.25, figure("🛒", "Still to buy", shopping, { fn: "unchecked", property: shopping.columns["Got it"] })],
      [0.25, figure("🥾", "For the walk", walk, { fn: "count_all", color: "orange" })],
    ),
    columns(
      [0.6, block("calendarBlock", { id: "home-calendar", sources: dates, mode: "month" })],
      [
        0.4,
        block("tasksList", { limit: 5 }),
        block("upcomingEvents", { sources: dates, days: 14 }),
        block("chart", { databaseId: tasks.id, kind: "donut", groupBy: tasks.columns.Area, measure: tasks.columns.Cost, chartHeight: "compact" }),
      ],
    ),
    { type: "paragraph" },
  ];
  await api("PUT", `/api/pages/${home}/content`, { content: { type: "doc", content } });
  await api("PUT", "/api/home", { pageId: home });
  return home;
}
