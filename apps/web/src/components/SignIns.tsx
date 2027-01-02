import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Monitor, Smartphone } from "lucide-react";
import { intlLocale, t, type SignIn, type SignInDevice, type SignIns } from "@whispmind/shared";
import { api } from "../lib/api";
import { askConfirm } from "../lib/confirm";
import { FOCUS_RING, useNextFocus } from "../lib/nextFocus";
import { keepPush } from "../lib/pushHere";
import { disablePush } from "../lib/reminders";
import { useSession } from "../lib/session";
import { LineWithHelp } from "./HelpSign";
import { Button, ErrorText } from "./ui";

export const signInsKey = ["sign-ins"];

const day = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { dateStyle: "medium" });

/** "Chrome on Android", "Whispmind app on Android", or what is known of it. */
export function deviceName(device: SignInDevice | null): string {
  const what = device?.app ? t("devices.app") : device?.browser;
  if (what && device?.system) return t("devices.on", { what, system: device.system });
  return what || device?.system || t("devices.unknown");
}

/** "My account → Where you are signed in": the person's own sign-ins, each with its end, and the end of all others. */
export function SignInsPanel() {
  const qc = useQueryClient();
  const { signOut } = useSession();
  const list = useQuery({
    queryKey: signInsKey,
    queryFn: async () => {
      // First, so that this device doesn't count as one that isn't in the list.
      await keepPush();
      return api<SignIns>("/auth/sessions");
    },
  });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();

  if (!list.data) return <ErrorText error={list.error} />;
  const { signIns, onlyNotified } = list.data;

  async function end(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err);
    }
    // Also after a failure: it may have ended by itself meanwhile.
    await qc.invalidateQueries({ queryKey: signInsKey });
    setBusy(false);
    // The button pressed is gone with what it ended.
    focusNext(() => box.current);
  }

  async function endOne(s: SignIn) {
    if (s.current) {
      return signOut(async () => {
        await disablePush().catch(() => {});
        await api("/auth/logout", { method: "POST" });
      }).catch(setError);
    }
    if (!(await askConfirm(t("devices.confirm", { name: deviceName(s.device) }), { danger: true, confirmLabel: t("auth.logout") }))) return;
    await end(() => api(`/auth/sessions/${s.id}`, { method: "DELETE" }));
  }

  async function endOthers() {
    if (!(await askConfirm(t("devices.confirmOthers"), { danger: true, confirmLabel: t("devices.signOutOthers") }))) return;
    await end(() => api("/auth/sessions", { method: "DELETE" }));
  }

  return (
    <div ref={box} className={`space-y-3 rounded-lg ${FOCUS_RING}`} data-sign-ins tabIndex={-1}>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">{t("devices.line")}</p>
      <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
        {signIns.map((s) => (
          <Row key={s.id} signIn={s} busy={busy} onEnd={() => void endOne(s)} />
        ))}
      </ul>
      {onlyNotified > 0 && (
        <p className="text-sm text-neutral-600 dark:text-neutral-400" data-only-notified>
          <LineWithHelp
            about={t("devices.signOutOthers")}
            text={t("devices.onlyNotifiedLine", { count: onlyNotified })}
            more={t("devices.onlyNotified", { count: onlyNotified })}
          />
        </p>
      )}
      <ErrorText error={error} />
      {(signIns.length > 1 || onlyNotified > 0) && (
        <Button variant="danger" disabled={busy} onClick={() => void endOthers()} data-sign-out-others>
          <LogOut size={14} /> {t("devices.signOutOthers")}
        </Button>
      )}
    </div>
  );
}

function Row({ signIn, busy, onEnd }: { signIn: SignIn; busy: boolean; onEnd: () => void }) {
  const name = deviceName(signIn.device);
  const dates = useId();
  const Icon = /^(Android|iPhone|iPad)$/.test(signIn.device?.system ?? "") ? Smartphone : Monitor;
  return (
    <li className="flex items-center gap-3 px-3 py-2 text-sm" data-sign-in={signIn.id}>
      <Icon size={16} className="shrink-0 text-neutral-400" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 font-medium">
          <span className="break-words">{name}</span>
          {signIn.current && (
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-normal text-blue-700 dark:bg-blue-950 dark:text-blue-300">{t("devices.current")}</span>
          )}
        </div>
        <div id={dates} className="text-xs text-neutral-500">
          {t("devices.since", { date: day(signIn.createdAt) })}
          {signIn.lastOpenedAt && ` · ${t("devices.lastOpened", { date: day(signIn.lastOpenedAt) })}`}
        </div>
      </div>
      <Button variant="ghost" className="shrink-0" disabled={busy} onClick={onEnd} aria-label={t("devices.signOutNamed", { name })} aria-describedby={dates}>
        {t("auth.logout")}
      </Button>
    </li>
  );
}
