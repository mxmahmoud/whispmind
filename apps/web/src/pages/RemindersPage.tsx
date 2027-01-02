import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AtSign, Bell, BellOff, BellPlus, Check, Clock, MessageSquare, Pencil, Plus, Trash2 } from "lucide-react";
import { formatMoment, REMINDER_TEXT_MAX, t, type CommentNotification, type MessageKey, type Reminder } from "@whispmind/shared";
import { commentNotificationsKey, useCommentNotifications } from "../comments/queries";
import { hasAppNotices, openAppSettings } from "../lib/appNotices";
import { api } from "../lib/api";
import { pageTitle } from "../lib/tree";
import { disablePush, enablePush, formatMentionDate, goesOffAt, pushState, reminderBody, remindersKey, useReminders, type PushState } from "../lib/reminders";
import { useSession } from "../lib/session";
import { HelpSign, LineWithHelp } from "../components/HelpSign";
import { Button } from "../components/ui";
import { LaterMenu, ReminderDialog } from "../components/ReminderDialog";
import { showAlert } from "../lib/confirm";
import { dirFor } from "../lib/direction";

/** The grey of the small lines and headings: in the dark the lighter one, as the other can't be read well there. */
const GREY = "text-neutral-500 dark:text-neutral-400";

/** A reminder's button on a phone: as large as a finger, around the same small icon. */
const FINGER = "max-md:min-h-11 max-md:min-w-11";

/** What a feed entry stands for as a reminder: the notice's heading, else the start of its text. */
export const entryText = (n: Pick<CommentNotification, "title" | "excerpt">) => (n.title || n.excerpt).replace(/\s+/g, " ").trim().slice(0, REMINDER_TEXT_MAX);

/** The body of "Remind me later" on a feed entry: a reminder about its page, named by the entry. Offered with a page only. */
export const feedReminderBody = (n: Pick<CommentNotification, "title" | "excerpt" | "pageId">, at: Date) =>
  reminderBody(at, entryText(n), n.pageId ?? undefined);

/** One entry of the feed: a mention or reply, or a notice from an automation, a button or Whispmind itself. */
export function FeedEntry({
  n,
  guest = false,
  onOpen,
  onRemindLater,
  menuOpen = false,
}: {
  n: CommentNotification;
  /** The reader is a guest. */
  guest?: boolean;
  onOpen?: () => void;
  onRemindLater?: (anchor: HTMLElement) => void;
  /** Its menu "Remind me later" is open. */
  menuOpen?: boolean;
}) {
  const fresh = !n.read || (n as { wasUnread?: boolean }).wasUnread;
  // A notice from an automation or from Whispmind itself, not a person's mention or reply.
  const notice = n.kind === "automation" || n.kind === "system";
  // A guest has no Routines page (App.tsx): a link there would only drop them on their start page.
  const link = guest && n.link?.startsWith("/routines/") ? null : n.link;
  // Where it leads: its own address (a routine's history), else its page. A notice about neither leads nowhere.
  const to = link || (n.pageId ? (n.threadId ? `/page/${n.pageId}?comment=${n.threadId}` : `/page/${n.pageId}`) : null);
  // What it is about: the page or the routine, or, where the reader may see neither, who sent it.
  const about = n.pageId
    ? `${n.pageIcon ?? "📄"} ${pageTitle(n.pageTitle)}`
    : n.link
      ? `⚡ ${n.pageTitle || t("routine.nav.title")}`
      : n.actorName;
  const row = "flex min-w-0 flex-1 items-start gap-3 px-3 py-2";
  const content = (
    <>
      {notice ? (
        <Bell size={16} className="mt-0.5 shrink-0 text-blue-600" />
      ) : n.kind !== "reply" ? (
        <AtSign size={16} className="mt-0.5 shrink-0 text-blue-600" />
      ) : (
        <MessageSquare size={16} className="mt-0.5 shrink-0 text-neutral-400" />
      )}
      <span className="min-w-0 flex-1">
        {/* A notice's title ends with what happened ("… failed"): it gets a second line before it is cut. */}
        <span dir={notice ? dirFor(n.title) : undefined} className={notice ? "line-clamp-2 font-medium [overflow-wrap:anywhere]" : "block"}>
          {notice
            ? n.title
            : t(n.kind === "page_mention" ? "mentions.mentionedYou" : n.kind === "mention" ? "comments.mentionedYou" : "comments.repliedToYou", {
                name: n.actorName,
              })}
        </span>
        <span dir={dirFor(n.excerpt)} className={`block text-neutral-600 dark:text-neutral-300 ${notice ? "line-clamp-3 whitespace-pre-line" : "truncate"}`}>{n.excerpt}</span>
        <span className={`flex text-xs ${GREY}`}>
          {about && <span dir={dirFor(about)} className="truncate">{about}</span>}
          <span className="shrink-0 whitespace-pre">
            {about && " · "}
            {formatMoment(n.createdAt)}
          </span>
        </span>
      </span>
    </>
  );
  return (
    <li className={`flex items-start text-sm transition-colors ${fresh ? "bg-blue-50/50 dark:bg-blue-950/20" : ""}`} data-comment-notification={n.id}>
      {to ? (
        <Link to={to} onClick={onOpen} className={row}>
          {content}
        </Link>
      ) : (
        <div className={row}>{content}</div>
      )}
      {/* A reminder is about a page: a notice without one has nothing to put off. */}
      {n.pageId && (
        <button
          type="button"
          // On a phone as large as a finger, around the same small bell.
          className="m-1.5 shrink-0 rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 max-md:m-0.5 max-md:flex max-md:h-11 max-md:w-11 max-md:items-center max-md:justify-center dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          title={t("reminders.remindLater")}
          aria-label={t("reminders.remindLater")}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-remind-later={n.id}
          onClick={(e) => onRemindLater?.(e.currentTarget)}
        >
          <BellPlus size={14} />
        </button>
      )}
    </li>
  );
}

/**
 * The feed: mentions and replies in comments, mentions in pages, and notices from automations, buttons and
 * Whispmind itself. They count as read once seen here.
 */
function CommentNotifications({ guest }: { guest: boolean }) {
  const notifications = useCommentNotifications();
  const qc = useQueryClient();
  const [later, setLater] = useState<{ entry: CommentNotification; anchor: HTMLElement } | null>(null);
  const list = notifications.data ?? [];
  const unread = list
    .filter((n) => !n.read)
    .map((n) => n.id)
    .join(",");
  useEffect(() => {
    if (!unread) return;
    const timer = setTimeout(async () => {
      await api("/comments/notifications/read", { method: "POST", body: { ids: unread.split(",") } });
      // Still shown as new until the next visit, but no longer counted.
      qc.setQueryData<CommentNotification[]>(commentNotificationsKey, (old) =>
        old?.map((n) => (unread.includes(n.id) ? { ...n, read: true, wasUnread: true } : n)),
      );
    }, 1500);
    return () => clearTimeout(timer);
  }, [unread, qc]);
  if (!list.length) return null;
  return (
    <section className="mb-8">
      <h2 className={`mb-2 text-sm font-medium uppercase tracking-wide ${GREY}`}>{t("comments.notifications")}</h2>
      <ul
        className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800"
        data-comment-notifications
      >
        {list.slice(0, 20).map((n) => (
          <FeedEntry
            key={n.id}
            n={n}
            guest={guest}
            onOpen={() => {
              if (n.read) return;
              qc.setQueryData<CommentNotification[]>(commentNotificationsKey, (old) => old?.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
              void api("/comments/notifications/read", { method: "POST", body: { ids: [n.id] } });
            }}
            onRemindLater={(anchor) => setLater({ entry: n, anchor })}
            menuOpen={later?.entry.id === n.id}
          />
        ))}
      </ul>
      {later && (
        <LaterMenu
          anchor={later.anchor}
          limited={false}
          onClose={() => setLater(null)}
          onPick={async (at) => {
            await api("/reminders", { method: "POST", body: feedReminderBody(later.entry, at) });
            await qc.invalidateQueries({ queryKey: remindersKey });
          }}
        />
      )}
    </section>
  );
}

/** The heading, with the button for a reminder of one's own. A guest has no inbox: their reminders are about a page, which the page menu and the feed offer. */
export function RemindersHeader({ guest, onNew }: { guest: boolean; onNew: () => void }) {
  return (
    // A long word in the heading ("Benachrichtigungen") takes the line of a phone: the button then goes under it.
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <h1 className="max-w-full grow text-2xl font-bold [overflow-wrap:anywhere]">{t("reminders.title")}</h1>
      {!guest && (
        <Button className="max-md:min-h-11" onClick={onNew} data-new-reminder>
          <Plus size={14} /> {t("reminders.new")}
        </Button>
      )}
    </div>
  );
}

/**
 * One of the reminders: what it is about, when it goes off, and what can be done with it. On a phone, the buttons are
 * under the text.
 */
export function ReminderItem({
  r,
  laterOpen,
  onLater,
  onDone,
  onEdit,
  onDelete,
}: {
  r: Reminder;
  /** Its menu "Later" is open. */
  laterOpen: boolean;
  onLater: (anchor: HTMLElement) => void;
  onDone: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const custom = r.source === "custom";
  /** Its page is said too: what it is named by isn't that already. */
  const named = !custom || (!!r.text && r.text !== pageTitle(r.pageTitle));
  return (
    <li className="flex flex-wrap items-start gap-x-3 px-3 py-2 text-sm sm:flex-nowrap" data-reminder={r.id} data-reminder-source={r.source}>
      <Bell size={16} className={`mt-0.5 shrink-0 ${r.due ? "text-red-600 dark:text-red-400" : "text-neutral-400"}`} />
      <Link to={`/page/${r.pageId}`} className="min-w-0 flex-1">
        {/* A reminder of one's own is named by what it is about; one on a date, by the date. */}
        <span dir={dirFor(custom ? r.text || pageTitle(r.pageTitle) : formatMentionDate(r.date))} className="block font-medium [overflow-wrap:anywhere]">{custom ? r.text || pageTitle(r.pageTitle) : formatMentionDate(r.date)}</span>
        {!custom && r.text && <span dir={dirFor(r.text)} className="block truncate text-neutral-600 dark:text-neutral-300">{r.text}</span>}
        {/* The time first: a long page title is what is cut off, at its own end. */}
        <span className={`flex text-xs ${GREY}`} data-reminder-when>
          <span className={named ? "shrink-0 whitespace-pre" : "truncate"}>
            {r.snoozedUntil ? t("reminders.snoozedTo", { when: formatMoment(goesOffAt(r)) }) : t("reminders.at", { when: formatMoment(r.remindAt) })}
            {named && " · "}
          </span>
          {named && (
            <span dir={dirFor(pageTitle(r.pageTitle))} className="truncate">
              {r.pageIcon ?? "📄"} {pageTitle(r.pageTitle)}
            </span>
          )}
        </span>
      </Link>
      {/* On a phone the buttons are taller than their line was: they take that from the space under it, or, beside the
          text, above and under it, so that a reminder grows as little as it can and nothing lies over its text. */}
      <span className="flex w-full shrink-0 justify-end gap-x-1 max-sm:-mb-2 sm:w-auto sm:gap-x-3 sm:max-md:-my-1">
        {r.due && (
          <Button
            variant="ghost"
            className={FINGER}
            onClick={(e) => onLater(e.currentTarget)}
            title={t("reminders.later")}
            aria-haspopup="menu"
            aria-expanded={laterOpen}
            data-reminder-later={r.id}
          >
            <Clock size={14} /> <span className="hidden sm:inline">{t("reminders.later")}</span>
          </Button>
        )}
        <Button variant="ghost" className={FINGER} onClick={onDone} title={t("reminders.done")}>
          <Check size={14} /> <span className="hidden sm:inline">{t("reminders.done")}</span>
        </Button>
        {custom && (
          <>
            <Button variant="ghost" className={FINGER} onClick={onEdit} title={t("reminders.edit")} aria-label={t("reminders.edit")}>
              <Pencil size={14} />
            </Button>
            <Button variant="ghost" className={FINGER} onClick={onDelete} title={t("common.delete")} aria-label={t("common.delete")}>
              <Trash2 size={14} />
            </Button>
          </>
        )}
      </span>
    </li>
  );
}

type Edit = { kind: "new" } | { kind: "edit"; reminder: Reminder };

/** The user's reminders: the ones due now, then the ones to come. */
export function RemindersPage() {
  const reminders = useReminders();
  // A guest cannot add a reminder without a page (the server refuses it).
  const { user } = useSession();
  const guest = user?.role === "guest";
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<Edit | null>(null);
  const [later, setLater] = useState<{ reminder: Reminder; anchor: HTMLElement } | null>(null);
  const list = reminders.data ?? [];
  const due = list.filter((r) => r.due);
  const upcoming = list.filter((r) => !r.due);

  async function dismiss(r: Reminder) {
    const before = qc.getQueryData<Reminder[]>(remindersKey);
    qc.setQueryData<Reminder[]>(remindersKey, (old) => old?.filter((x) => x.id !== r.id));
    try {
      await api(`/reminders/${r.id}/dismiss`, { method: "POST" });
    } catch (e) {
      // Not done after all: it comes back, also when the server can't be reached to ask for the list again.
      qc.setQueryData(remindersKey, before);
      void showAlert(e instanceof Error ? e.message : String(e));
    }
    await qc.invalidateQueries({ queryKey: remindersKey });
  }

  async function remove(r: Reminder) {
    try {
      await api(`/reminders/${r.id}`, { method: "DELETE" });
      qc.setQueryData<Reminder[]>(remindersKey, (old) => old?.filter((x) => x.id !== r.id));
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    }
    await qc.invalidateQueries({ queryKey: remindersKey });
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
      <RemindersHeader guest={guest} onNew={() => setDialog({ kind: "new" })} />
      <PushSwitch user={user?.id ?? ""} />
      <CommentNotifications guest={guest} />
      {reminders.isSuccess && list.length === 0 && (
        <p className={GREY}>
          {/* A guest has no button for a new one. */}
          {guest ? t("reminders.empty") : <LineWithHelp about={t("reminders.new")} text={t("reminders.empty")} more={t("reminders.emptyHelp")} />}
        </p>
      )}
      {[
        { title: t("reminders.due"), items: due },
        { title: t("reminders.upcoming"), items: upcoming },
      ]
        .filter((s) => s.items.length)
        .map((s) => (
          <section key={s.title} className="mb-8">
            <h2 className={`mb-2 text-sm font-medium uppercase tracking-wide ${GREY}`}>{s.title}</h2>
            <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800" data-reminders>
              {s.items.map((r) => (
                <ReminderItem
                  key={r.id}
                  r={r}
                  laterOpen={later?.reminder.id === r.id}
                  onLater={(anchor) => setLater({ reminder: r, anchor })}
                  onDone={() => void dismiss(r)}
                  onEdit={() => setDialog({ kind: "edit", reminder: r })}
                  onDelete={() => void remove(r)}
                />
              ))}
            </ul>
          </section>
        ))}
      {dialog && <ReminderDialog reminder={dialog.kind === "edit" ? dialog.reminder : undefined} onClose={() => setDialog(null)} />}
      {later && (
        <LaterMenu
          anchor={later.anchor}
          // Put off, it is among the reminders to come, without the button.
          elsewhere={() => document.querySelector<HTMLElement>(`[data-reminder="${CSS.escape(later.reminder.id)}"] a`)}
          onClose={() => setLater(null)}
          onPick={async (at) => {
            const { reminder } = await api<{ reminder: Reminder }>(`/reminders/${later.reminder.id}/snooze`, {
              method: "POST",
              body: { until: at.toISOString() },
            });
            qc.setQueryData<Reminder[]>(remindersKey, (old) => old?.map((x) => (x.id === reminder.id ? reminder : x)));
            await qc.invalidateQueries({ queryKey: remindersKey });
          }}
        />
      )}
    </div>
  );
}

/** What stands in the place of the switch, where this device can't get notifications as it is. */
const WHY_NOT = {
  denied: "reminders.notifyDenied",
  appDenied: "reminders.notifyAppDenied",
  appSilent: "reminders.notifyAppSilentLine",
  oldApp: "reminders.notifyAppOld",
  oldView: "reminders.notifyAppViewLine",
  desktop: "reminders.notifyDesktop",
  insecure: "reminders.notifyInsecure",
  insecureAndroid: "reminders.notifyInsecureAndroid",
  iphone: "reminders.notifyIphoneLine",
  iphoneOld: "reminders.notifyIphoneOld",
  unsupported: "reminders.notifyUnsupportedLine",
  unsupportedAndroid: "reminders.notifyUnsupportedLine",
} as const satisfies Record<Exclude<PushState, "on" | "held" | "off">, string>;
/** What to do about it, step by step, behind the help sign. */
const WHAT_TO_DO: Partial<Record<PushState, MessageKey>> = {
  appSilent: "reminders.notifyAppSilent",
  oldView: "reminders.notifyAppView",
  iphone: "reminders.notifyIphone",
  unsupported: "reminders.notifyUnsupported",
  unsupportedAndroid: "reminders.notifyUnsupportedAndroid",
};

/** Notifications on this device, even with the app closed. */
export function PushSwitch({ user }: { user: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let left = false;
    let again: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      clearTimeout(again);
      const now = await pushState(user);
      if (left) return;
      setState(now);
      // An app that is only starting may answer late.
      if (now === "appSilent") again = setTimeout(() => void look(), 3000);
    };
    void look();
    // Back from Android's settings, or from the browser's, it may be another.
    const shown = () => document.visibilityState === "visible" && void look();
    document.addEventListener("visibilitychange", shown);
    return () => {
      left = true;
      clearTimeout(again);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [user]);
  if (!state) return null;

  async function run(action: () => Promise<PushState>) {
    setBusy(true);
    try {
      setState(await action());
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const box =
    "mb-6 flex flex-wrap items-center gap-2 rounded-lg bg-neutral-100 px-3 py-2 text-sm text-neutral-600 dark:bg-neutral-800/60 dark:text-neutral-300";
  // In the Android app, which looks at the server by itself: what may be expected of it.
  const expect = hasAppNotices() ? (
    <LineWithHelp about={t("reminders.title")} text={t("reminders.notifyAppExpectLine")} more={t("reminders.notifyAppExpect")} />
  ) : null;
  if (state === "on" || state === "held")
    return (
      <div className={box} data-push={state}>
        <Bell size={14} /> {t("reminders.notifyActive")}
        <Button variant="ghost" className="ms-auto max-md:min-h-11" disabled={busy} onClick={() => run(disablePush)}>
          <BellOff size={14} /> {t("reminders.notifyOff")}
        </Button>
        {expect && <p className="w-full">{expect}</p>}
        {state === "held" && (
          <>
            <p className="w-full">
              <LineWithHelp about={t("reminders.notifyActive")} text={t("reminders.notifyAppHeldLine")} more={t("reminders.notifyAppHeld")} />
            </p>
            <Button variant="ghost" className="max-md:min-h-11" onClick={() => openAppSettings("app")} data-app-settings>
              {t("reminders.notifyAppSettings")}
            </Button>
          </>
        )}
      </div>
    );
  if (state === "off")
    return (
      <div className="mb-6" data-push="off">
        <Button className="max-md:min-h-11" disabled={busy} onClick={() => run(() => enablePush(user))}>
          <Bell size={14} /> {t("reminders.notifyOn")}
        </Button>
        {expect && <p className={`mt-2 text-sm ${GREY}`}>{expect}</p>}
      </div>
    );
  const todo = WHAT_TO_DO[state];
  return (
    <div className={box} data-push={state}>
      <BellOff size={14} className="shrink-0" /> <p className="min-w-0 flex-1 basis-56">{t(WHY_NOT[state])}</p>
      {todo && <HelpSign about={t(WHY_NOT[state])}>{t(todo, { address: location.origin })}</HelpSign>}
      {state === "appDenied" && (
        <Button className="max-md:min-h-11" onClick={() => openAppSettings("notices")} data-app-settings>
          {t("reminders.notifyAppSettings")}
        </Button>
      )}
    </div>
  );
}
