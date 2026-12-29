// The list of bookings of the scene "assistant", with two guests who have left. It isn't in seed.mjs: the other scenes, which
// were looked at without it, keep their data.
import { t } from "./words.mjs";

const STATUS = [["Arriving", "blue"], ["Staying", "green"], ["Checked out", "gray"]];
/** Who, the day they leave (days from today), the status. */
const BOOKINGS = [
  ["Nora", -10, "Checked out"],
  ["Felix", -6, "Checked out"],
  ["Ines", 1, "Staying"],
  ["Jonas", 2, "Staying"],
  ["Olav", 3, "Arriving"],
  ["Greta", 4, "Arriving"],
  ["Edda", 9, "Arriving"],
  ["Lena", 10, "Arriving"],
  ["Emil", 12, "Arriving"],
];

const id = (name) => name.toLowerCase().replaceAll(" ", "-");
const options = (list) => list.map(([name, color]) => ({ id: id(name), name: t(name), color }));

/** Makes the list in the hotel's space, with the first `rows` of them; `widths`: of its columns. Returns its id. `now`: the server's time. */
export async function addBookings(api, w, { now, rows, widths }) {
  const day = (offset) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
  const { database } = await api("POST", "/api/databases", { workspaceId: w.hotel, parentId: null, title: t("Bookings") });
  const at = `/api/databases/${database.id}`;
  await api("PATCH", `/api/pages/${database.id}`, { icon: "🛎️" });
  const title = database.properties.find((p) => p.type === "title").id;
  for (const p of database.properties) if (p.id !== title) await api("DELETE", `${at}/properties/${p.id}`);
  await api("PATCH", `${at}/properties/${title}`, { name: t("Guest") });
  const add = async (name, type, config = {}) => (await api("POST", `${at}/properties`, { name: t(name), type, config })).property.id;
  const leaves = await add("Leaves", "date");
  // Not a status column: its rows would count as done, and what is done isn't given to the chat.
  const status = await add("Status", "select", { options: options(STATUS) });
  for (const [guest, until, is] of BOOKINGS.slice(0, rows))
    await api("POST", `${at}/rows`, { title: guest, values: { [leaves]: { start: day(until), end: null }, [status]: id(is) } });
  const { view } = await api("POST", `${at}/views`, { name: t("All bookings"), type: "table" });
  const columns = [title, leaves, status].map((propertyId, i) => ({ propertyId, width: widths[i] }));
  await api("PATCH", `${at}/views/${view.id}`, { config: { columns } });
  for (const old of (await api("GET", at)).database.views) if (old.id !== view.id) await api("DELETE", `${at}/views/${old.id}`);
  return database.id;
}
