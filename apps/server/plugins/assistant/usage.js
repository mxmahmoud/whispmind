// What the AI costs: the tokens a service said it read and wrote, added up per person and day in the plugin's records, for
// the questions of the menu and the chat, and for the runs of routines. Numbers only, never a text; they go with the person's
// account. The count of requests that the daily limits go by is another one (`createBudget` in server.js).

/** A day's count is kept this long, today included in it: a month can be looked at, and compared with the bill of the service. */
export const KEPT_DAYS = 35;

const KIND = "use";
const NOTHING = { calls: 0, in: 0, out: 0, cached: 0, unknown: 0 };

/** The day it is in the server's time, or was so many days before (2027-03-04): the counts of a day start again at its midnight. */
export const today = (before = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - before);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * The meter of the tokens. A day is { day, chat, runs }, and each of the two uses { calls, in, out, cached, unknown }: the
 * requests the service took, the tokens it read and wrote, those of the read ones it had kept ready, and the requests whose
 * count it didn't give, or not all of it (the answer was stopped before its end, or the service counts nothing).
 */
export function createMeter(whispmind, { days = KEPT_DAYS } = {}) {
  const { records } = whispmind;
  /** Whether the log was told that a count couldn't be kept: once is enough. */
  let failed = false;
  const dayFrom = ({ id, data }) => ({ day: id, chat: { ...NOTHING, ...data?.chat }, runs: { ...NOTHING, ...data?.runs } });

  /** Adds a request of a person to their day (`use`: "chat" or "runs"), with what the service counted, null for nothing. Never fails: the answer matters more. */
  const add = (userId, use, usage) => {
    try {
      const day = today();
      const { chat, runs } = dayFrom({ id: day, data: records.get(userId, KIND, day)?.data });
      const sum = use === "runs" ? runs : chat;
      sum.calls++;
      for (const key of ["in", "out", "cached"]) sum[key] += usage?.[key] ?? 0;
      if (usage?.in === undefined || usage?.out === undefined) sum.unknown++;
      records.put(userId, KIND, day, { chat, runs });
    } catch (e) {
      if (!failed) whispmind.log.warn(`tokens not counted: ${e instanceof Error ? e.message : e}`);
      failed = true;
    }
  };

  /** The days of a person that have a count, newest first. */
  const of = (userId) => {
    const oldest = today(days);
    return records
      .list(userId, KIND, { limit: 1000 })
      .map(dayFrom)
      .filter((one) => one.day > oldest)
      .sort((a, b) => (a.day < b.day ? 1 : -1));
  };

  /** Everyone who has such days: [{ userId, days }]. */
  const all = () =>
    records
      .users()
      .map((userId) => ({ userId, days: of(userId) }))
      .filter((person) => person.days.length);

  /** Deletes the days that are over their time. */
  const sweep = () => {
    const oldest = today(days);
    for (const userId of records.users()) for (const { id } of records.list(userId, KIND, { limit: 1000 })) if (id <= oldest) records.delete(userId, KIND, id);
  };

  return { add, of, all, sweep };
}

/** The price of a million tokens read and written, as the administrator typed it: null while they gave none, and no sum of money is shown then. */
export function priceOf(settings) {
  const per = (value) => (Number(value) > 0 ? Number(value) : 0);
  const [read, written] = [per(settings?.tokenPriceIn), per(settings?.tokenPriceOut)];
  if (!read && !written) return null;
  return { in: read, out: written, sign: [...String(settings.tokenPriceSign ?? "").trim()].slice(0, 4).join("") || "$" };
}
