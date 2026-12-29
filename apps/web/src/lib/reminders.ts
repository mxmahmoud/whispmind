import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { appName, DAY_REMINDER_HOUR, dateFromString, formatTime, intlLocale, REMINDER_TEXT_MAX, reminderTime, SNOOZE_MAX_DAYS, t, type Reminder } from "@whispmind/shared";
import { api } from "./api";
import { keepPush, stillNotified } from "./pushHere";
import { appNotices, appNoticesHere, appNoticesOff, appNoticesOn, hasAppNotices, type AppNotices } from "./appNotices";
import { inDesktopApp, noticesPort } from "./whispmindApp";

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Tomorrow at 9:00 AM", "Fri, Nov 6", "Jan 5, 2027": a date written in a page. */
export function formatMentionDate(date: string, now = new Date()): string {
  const d = dateFromString(date);
  const days = Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000);
  let day: string;
  if (Math.abs(days) <= 1) {
    const rel = new Intl.RelativeTimeFormat(intlLocale(), { numeric: "auto" }).format(days, "day");
    day = rel.charAt(0).toLocaleUpperCase(intlLocale()) + rel.slice(1);
  } else {
    const sameYear = d.getFullYear() === now.getFullYear();
    day = d.toLocaleDateString(
      intlLocale(),
      sameYear ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" },
    );
  }
  if (!date.includes("T")) return day;
  return t("date.atTime", { day, time: formatTime(d) });
}

/** How a reminder is set, in words: "15 minutes before", "On the day (9:00)". */
export function reminderLabel(minutes: number, withTime: boolean): string {
  if (minutes === 0) return withTime ? t("date.reminderAtTime") : t("date.reminderDayOf");
  if (!withTime) return minutes === 10080 ? t("date.reminderWeekAt9") : t("date.reminderDaysAt9", { count: minutes / 1440 });
  if (minutes < 60) return t("date.reminderMinutes", { count: minutes });
  if (minutes < 1440) return t("date.reminderHours", { count: minutes / 60 });
  return t("date.reminderDays", { count: minutes / 1440 });
}

/** A time as a field of type "datetime-local" holds it: "2026-11-15T09:00", in this device's time zone. */
export function toInputValue(at: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}T${p(at.getHours())}:${p(at.getMinutes())}`;
}

/**
 * The time in a "datetime-local" field; null while it is empty or not a real date and time. A local time that does not
 * exist on this device (the hour skipped when the clocks go forward) is read as the time just after it, as the browser does.
 */
export function fromInputValue(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  // The parts are checked on their own, in UTC, where no hour is ever skipped.
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59) return null;
  const at = dateFromString(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** Whether `when` (the value of the time field) is still the time the reminder already has: the one it was postponed to, if it was. */
export const timeKept = (reminder: Pick<Reminder, "remindAt" | "snoozedUntil">, when: string) => toInputValue(new Date(goesOffAt(reminder))) === when;

/**
 * The body of `PATCH /api/reminders/:id` for one of the person's own reminders. The time is only sent when it was changed:
 * one already set is kept as it is, even when it has passed, so that the text alone can be changed.
 */
export function reminderChange(reminder: Pick<Reminder, "remindAt" | "snoozedUntil">, at: Date, when: string, text: string): { text: string; date?: string; remindAt?: string } {
  const body = reminderBody(at, text);
  return timeKept(reminder, when) ? { text: body.text } : { text: body.text, date: body.date, remindAt: body.remindAt };
}

export type LaterKey = "hour" | "tomorrow" | "nextWeek";

/** The quick choices of "Later": in an hour, tomorrow at 9:00, and in a week at 9:00. All are in the future. */
export function laterPresets(now = new Date()): { key: LaterKey; at: Date }[] {
  const hour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes() + 60);
  const at9 = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, DAY_REMINDER_HOUR, 0);
  return [
    { key: "hour", at: hour },
    { key: "tomorrow", at: at9(1) },
    { key: "nextWeek", at: at9(7) },
  ];
}

/** What is wrong with a time for a reminder or for "Later": already past, or (for "Later") more than a year away. */
export function laterProblem(at: Date, now = new Date(), limited = true): "past" | "range" | null {
  if (at.getTime() <= now.getTime()) return "past";
  return limited && at.getTime() > now.getTime() + SNOOZE_MAX_DAYS * 86_400_000 ? "range" : null;
}

/** Why a time cannot be used (not a date and time, past, or with `limited` over a year ahead), or null when it can. */
export function whenError(at: Date | null, limited = false, now = new Date()): string | null {
  if (!at) return t("reminders.timeNeeded");
  const problem = laterProblem(at, now, limited);
  return problem === "past" ? t("reminders.pastTime") : problem === "range" ? t("reminders.snoozeRange") : null;
}

/** The body of `POST /api/reminders` for a time chosen on this device (see reminderInput). */
export function reminderBody(at: Date, text = "", pageId?: string): { text: string; date: string; remindAt: string; pageId?: string } {
  const date = toInputValue(at);
  // Worked out from the written date, so that the server and the page agree on the time.
  return { text: text.trim().slice(0, REMINDER_TEXT_MAX), date, remindAt: reminderTime(date, 0).toISOString(), ...(pageId ? { pageId } : {}) };
}

/** When a reminder goes off (again): the time of "Later" if it was postponed, else its own time. */
export function goesOffAt(r: Pick<Reminder, "remindAt" | "snoozedUntil">): string {
  return r.snoozedUntil ?? r.remindAt;
}

export const remindersKey = ["reminders"] as const;

/** The user's reminders, checked every minute. */
export function useReminders() {
  return useQuery({
    queryKey: remindersKey,
    queryFn: async () => {
      const { reminders } = await api<{ reminders: Reminder[] }>("/reminders");
      appNoticesHere();
      return reminders;
    },
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
  });
}

const SHOWN = "whispmind-reminders-shown";

/** What is remembered of a shown reminder: its id and the time it went off, so that "Later" shows it again. */
export const shownKey = (r: Pick<Reminder, "id" | "remindAt" | "snoozedUntil">) => `${r.id}@${goesOffAt(r)}`;

/**
 * The reminders to show now: due, not shown for this time yet, not more than a day late (the server sends a summary of
 * those), and none that came while the person was kept out. A remembered bare id comes from before "Later" existed and
 * counts for a reminder not postponed.
 */
export function freshReminders(data: Reminder[], shown: string[], now = Date.now()): Reminder[] {
  return data.filter(
    (r) =>
      r.due && !r.quiet && !shown.includes(shownKey(r)) && !(r.snoozedUntil === null && shown.includes(r.id)) && now - new Date(goesOffAt(r)).getTime() < 24 * 3600_000,
  );
}

/** What stays remembered: the reminders still listed, those just shown included. */
export function keptShown(data: Reminder[], shown: string[], fresh: Reminder[]): string[] {
  const listed = new Set(data.flatMap((r) => [r.id, shownKey(r)]));
  return [...shown.filter((key) => listed.has(key)), ...fresh.map(shownKey)];
}

/**
 * Whether the browser has notifications. Where it has none, as in a tab of Safari on an iPhone, a frame of the page that
 * goes by that name stands in their place in WebKit, also one of another site: reading anything of it would throw.
 */
export const hasNotifications = () => typeof Notification === "function";

/**
 * Shows reminders as notifications when they fall due while the app is open. Devices that receive Web Push get the
 * same notification from the server: both carry the reminder's id as tag, so only one stays.
 */
export function useReminderNotifications() {
  const { data } = useReminders();
  useEffect(() => {
    if (!data || !hasNotifications() || Notification.permission !== "granted") return;
    let shown: string[] = [];
    try {
      shown = JSON.parse(localStorage.getItem(SHOWN) ?? "[]");
    } catch {
      // Private browsing: shown again after a reload at worst.
    }
    const fresh = freshReminders(data, shown);
    if (!fresh.length) return;
    void (async () => {
      const reg = await navigator.serviceWorker?.getRegistration();
      for (const r of fresh) {
        const title = `${r.pageIcon ? `${r.pageIcon} ` : ""}${r.pageTitle || appName()}`;
        const options = { body: r.text || formatMentionDate(r.date), tag: r.id, data: { url: `/page/${r.pageId}` } };
        if (reg) await reg.showNotification(title, options);
        else new Notification(title, options).onclick = () => window.open(`/page/${r.pageId}`, "_self");
      }
    })();
    try {
      localStorage.setItem(SHOWN, JSON.stringify(keptShown(data, shown, fresh)));
    } catch {
      // Not kept.
    }
  }, [data]);
}

/**
 * How notifications stand on this device. `held`: on in the Android app, though Android may hold it back to save battery.
 * The others say why there are none: `insecure…` without HTTPS, `denied` by the person, `appSilent` in the Android app when
 * it doesn't answer this page, `oldApp` and `oldView` when it can't, `desktop` in the app for computers, `iphone…` in a tab
 * there or in the app for it, or with a system that is too old.
 */
export type PushState =
  | "on"
  | "held"
  | "off"
  | "denied"
  | "appDenied"
  | "appSilent"
  | "oldApp"
  | "oldView"
  | "desktop"
  | "insecure"
  | "insecureAndroid"
  | "iphone"
  | "iphoneOld"
  | "unsupported"
  | "unsupportedAndroid";

const urlKey = (base64: string) => {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

const inTheApp = (state: AppNotices): PushState => (state === "denied" ? "appDenied" : state === "silent" ? "appSilent" : state);

/** Whether this device receives reminders from the server (Web Push), or the Android app asks for them, even when closed. */
export async function pushState(user = ""): Promise<PushState> {
  const app = noticesPort();
  if (typeof app === "object") return inTheApp(await appNotices(user));
  if (app) return app;
  if (inDesktopApp()) return "desktop";
  const { userAgent = "", maxTouchPoints = 0 } = navigator;
  const android = /Android/i.test(userAgent);
  if (!window.isSecureContext) return android ? "insecureAndroid" : "insecure";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !hasNotifications()) {
    // An iPad gives itself out as a Mac.
    if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1))
      return (navigator as { standalone?: boolean }).standalone === true ? "iphoneOld" : "iphone";
    return android ? "unsupportedAndroid" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  // Signed out from another device meanwhile, the browser still holds what the server has forgotten.
  return sub && (await stillNotified(sub.endpoint)) ? "on" : "off";
}

/**
 * What the browser gives when it is asked to register this device. A refusal, as in a private window, comes in its own words, in
 * English whatever the language: the person is told in ours what may be the cause.
 */
async function registered<T>(asked: Promise<T>): Promise<T> {
  try {
    return await asked;
  } catch (e) {
    const { name } = e as { name?: string };
    throw name === "NotAllowedError" || name === "AbortError" ? new Error(t("reminders.notifyRefused"), { cause: e }) : e;
  }
}

export async function enablePush(user = ""): Promise<PushState> {
  if (hasAppNotices()) return inTheApp(await appNoticesOn(user));
  if ((await Notification.requestPermission()) !== "granted") return Notification.permission === "denied" ? "denied" : "off";
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await registered(navigator.serviceWorker.register("/sw.js")));
  await navigator.serviceWorker.ready;
  const { publicKey } = await api<{ publicKey: string }>("/reminders/push-key");
  const sub = await registered(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlKey(publicKey) }));
  await api("/reminders/push-subscriptions", { method: "POST", body: sub.toJSON() });
  await keepPush();
  return "on";
}

export async function disablePush(): Promise<PushState> {
  if (hasAppNotices()) return inTheApp(await appNoticesOff());
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) {
    await api("/reminders/push-subscriptions", { method: "DELETE", body: { endpoint: sub.endpoint } });
    await sub.unsubscribe();
  }
  return "off";
}
