import { useContext, useEffect, useRef, useState, type ContextType } from "react";
import { flushSync } from "react-dom";
import { Link, UNSAFE_NavigationContext as NavigationContext } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, Zap } from "lucide-react";
import {
  DATE_OFFSET_UNITS,
  DATE_TRIGGER_TIME,
  t,
  type Automation,
  type DatabaseData,
  type DatabaseProperty,
  type DateTrigger,
  type MessageKey,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { askConfirm, showAlert } from "../lib/confirm";
import { keepPage } from "../lib/leaving";
import { Button, CancelButton, Modal, Select } from "../components/ui";
import { GROUND, HINT, LABEL, showInBody, TOUCH } from "../buttons/StepParts";
import { Switch } from "../routines/Switch";
import { ConditionsEditor } from "./AutomationConditions";
import { OFFSET_CHOICES, choiceOffset, clampOffset, conditionsFor, conditionsProblem, offsetChoice, offsetMax, takesOver, validTime } from "./automationForm";
import { automationsKey, peopleColumns, remindBody, remindChanged, remindForm, reminderOf, withWho, type RemindForm } from "./remindPreset";

/** One height for all, lists and texts, so that fields side by side stand on one line. On a phone they fill it. */
const field = "h-11 max-w-full max-md:grow md:h-9";
const input = `rounded-md border border-neutral-300 bg-white px-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900 ${field}`;

/** Marks the entry the dialog adds to the browser's history. */
const MARK = "ntRemind";

/** How long a save or a removal holds the ways out of the dialog: a request may never be answered. */
const HOLD_MS = 10_000;

/** What the router changes the address with. */
type Navigator = ContextType<typeof NavigationContext>["navigator"];

/**
 * The ways out of the dialog, as the overlay of a routine has them (routines/Overlay.tsx): with something changed it
 * asks first, also before the app goes to another page, and the browser's Back closes the dialog and leaves the database
 * page where it is. While `busy`, a save or a removal has just been sent: nothing can be discarded, so the ways out
 * neither ask nor leave. `close` closes the dialog with its animation; `leave` takes its entry out of the history, and
 * then calls what comes next.
 */
function useWaysOut(changed: () => boolean, busy: () => boolean, close: () => void) {
  const latest = useRef({ changed, busy, close });
  latest.current = { changed, busy, close };
  const [ways] = useState(() => {
    let address = "";
    let below: Record<string, unknown> | null = null;
    /** The browser is on its way back, sent by `leave`. */
    let going = false;
    /** The person is leaving, or has agreed to go further than this dialog: nothing more is asked. */
    let free = false;
    let asking = false;
    let gone = false;
    let release: ReturnType<typeof setTimeout> | undefined;
    const onTop = () => !!window.history.state?.[MARK];
    const elsewhere = () => new URL(window.location.href).pathname !== new URL(address).pathname;
    const take = () => {
      if (!onTop()) window.history.pushState({ ...window.history.state, [MARK]: true }, "", address);
    };
    /** Staying, after Back or a longer step in the history asked: the page's entry, where that is gone, and the dialog's. */
    const keep = () => {
      if (elsewhere()) {
        const idx = window.history.state?.idx;
        window.history.pushState({ ...below, ...(typeof idx === "number" ? { idx: idx + 1 } : {}) }, "", address);
      }
      take();
    };
    /** Calls `go` once the person may leave: at once when nothing was changed. */
    const ask = (go: () => void) => {
      if (asking || latest.current.busy()) return;
      if (!latest.current.changed()) return go();
      asking = true;
      void askConfirm(t("common.discardChanges"), { confirmLabel: t("common.discard"), danger: true }).then((yes) => {
        asking = false;
        // Taken away while the question was on screen: there is nothing left to leave.
        if (gone) return;
        if (!yes) return keep();
        if (!elsewhere()) return go();
        // The browser has gone elsewhere already: the app follows it.
        free = true;
        window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
      });
    };
    const leave = (then: () => void) => {
      if (going) return;
      const done = () => {
        free = true;
        then();
      };
      if (!onTop()) return done();
      going = true;
      let timer: ReturnType<typeof setTimeout> | undefined = undefined;
      const left = () => {
        clearTimeout(timer);
        window.removeEventListener("popstate", left);
        going = false;
        done();
      };
      window.addEventListener("popstate", left);
      // Should the browser not say that it went back, leaving must still happen.
      timer = setTimeout(left, 1000);
      window.history.back();
    };
    /** Hears of Back before the router does (lib/leaving.ts): true holds the step back from the app. */
    const moved = () => {
      if (going || free) return false;
      // The browser has moved already: the page's address and the dialog's entry are put back.
      if (latest.current.busy()) {
        keep();
        return true;
      }
      if (!elsewhere()) {
        if (!onTop()) ask(latest.current.close);
        return false;
      }
      if (!latest.current.changed()) return false;
      ask(() => {});
      return true;
    };
    return {
      ask,
      leave,
      /**
       * The router has no way to hold a change of address back outside its data routers, so what it changes it with is
       * held: a link, the search opened with Ctrl+K and the shortcut to today's note all go this way. What stays on the
       * page passes.
       */
      hold(navigator: Navigator) {
        const { push, replace } = navigator;
        const held =
          (change: typeof push): typeof push =>
          (to, state, opts) => {
            const next = typeof to === "string" ? to : (to.pathname ?? "");
            if (free || new URL(next, address).pathname === new URL(address).pathname) return change(to, state, opts);
            // The dialog's entry goes first, so that Back leads from the new page to this one in one step.
            ask(() => leave(() => change(to, state, opts)));
          };
        navigator.push = held(push);
        navigator.replace = held(replace);
        return () => {
          navigator.push = push;
          navigator.replace = replace;
        };
      },
      mount() {
        if (!window.history?.pushState) return undefined;
        clearTimeout(release);
        gone = false;
        if (!address) {
          address = window.location.href;
          below = window.history.state;
        }
        take();
        const stop = keepPage({ link: (_href, go) => ask(() => leave(go)), moved });
        // Reloading or closing the tab: only the browser can ask then.
        const hold = (e: Event) => latest.current.changed() && e.preventDefault();
        window.addEventListener("beforeunload", hold);
        return () => {
          gone = true;
          stop();
          window.removeEventListener("beforeunload", hold);
          // Taken off the page without being left: its entry goes with it. Drawn again at once (strict mode), it stays.
          release = setTimeout(() => {
            if (onTop() && !going) window.history.back();
          });
        };
      },
    };
  });
  useEffect(() => ways.mount(), [ways]);
  const navigator = useContext(NavigationContext).navigator;
  useEffect(() => ways.hold(navigator), [ways, navigator]);
  return ways;
}

/**
 * A condition's value is passed on after a pause in typing, or when its field is left: the field being typed in is left
 * for a moment, so that what was typed just now counts as a change.
 */
function passOnTyping() {
  const at = document.activeElement as HTMLElement | null;
  if (at?.nodeName !== "INPUT" || !at.closest("[data-remind-form]") || !at.blur) return;
  flushSync(() => at.blur());
  at.focus({ preventScroll: true });
}

/**
 * "Remind before…" on a date column. Makes one normal automation, "when the date arrives, tell these people", or
 * shows the one made before, by its name, so it can be changed or removed. It is listed under Routines like any other.
 */
export function RemindPreset({ data, column, onClose }: { data: DatabaseData; column: DatabaseProperty; onClose: () => void }) {
  const { user } = useSession();
  const list = useQuery({
    queryKey: automationsKey(data.id),
    queryFn: async () => (await api<{ automations: Automation[] }>(`/databases/${data.id}/automations`)).automations,
    // Nothing is kept once the dialog is closed. The form is taken from the first list it is drawn with, and Save writes it
    // back: a list from before would undo what was changed on the routine's page in between.
    gcTime: 0,
  });
  const closeRef = useRef<(() => void) | null>(null);
  /** Whether the form holds something that is not saved, noted by the form as it is drawn. */
  const changed = useRef(false);
  /** Whether a save or a removal holds the ways out, noted by the form. */
  const saving = useRef(false);
  /** Whether the person has left the dialog. The form alone goes too, while the list can't be read. */
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => void (left.current = true);
  }, []);
  const ways = useWaysOut(
    () => {
      if (!changed.current) passOnTyping();
      return changed.current;
    },
    () => saving.current,
    () => closeRef.current?.(),
  );
  return (
    <Modal title={t("remind.title")} onClose={() => ways.leave(onClose)} closeRef={closeRef} guard={ways.ask}>
      {list.isSuccess ? (
        <ReminderForm
          data={data}
          column={column}
          existing={reminderOf(list.data, column, user?.id)}
          onClose={onClose}
          closeRef={closeRef}
          changed={changed}
          busy={saving}
          left={left}
        />
      ) : (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{list.isError ? (list.error instanceof Error ? list.error.message : String(list.error)) : t("common.loading")}</p>
      )}
    </Modal>
  );
}

function ReminderForm({
  data,
  column,
  existing,
  onClose,
  closeRef,
  changed,
  busy,
  left,
}: {
  data: DatabaseData;
  column: DatabaseProperty;
  existing: Automation | null;
  onClose: () => void;
  closeRef: React.MutableRefObject<(() => void) | null>;
  changed: React.MutableRefObject<boolean>;
  busy: React.MutableRefObject<boolean>;
  left: React.MutableRefObject<boolean>;
}) {
  const qc = useQueryClient();
  const { user } = useSession();
  const [initial] = useState<RemindForm>(() => remindForm(existing, data.properties));
  const [form, setForm] = useState(initial);
  changed.current = remindChanged(initial, form);
  const [customOffset, setCustomOffset] = useState(() => offsetChoice(form.offset) === "custom");
  const [saving, setSaving] = useState(false);
  /** Set while a request holds the ways out; Cancel looks as unusable as Save then. */
  const [holding, setHolding] = useState(false);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      clearTimeout(release.current);
      // The dialog may stay, with an error in the form's place: nothing else would let the person out of it.
      busy.current = false;
    };
  }, [busy]);
  const hold = (on: boolean) => {
    if (gone.current) return;
    busy.current = on;
    setHolding(on);
  };
  const people = peopleColumns(data.properties);
  // A routine written by hand may have no name: it is called here what the list of routines calls it.
  const routineName = existing?.name || t("routine.list.untitled");
  const trigger: DateTrigger = { type: "date_reached", propertyId: column.id, ...(form.offset ? { offset: form.offset } : {}) };
  const set = (patch: Partial<RemindForm>) => setForm((f) => ({ ...f, ...patch }));

  // A phone's keyboard opens after the field has the focus and takes its room from the fields, which scroll nothing by
  // themselves: the field being filled in is brought back into sight, with its name.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const screen = window.visualViewport ?? window;
    const keepInSight = () => {
      const at = document.activeElement;
      if (at && body.current?.contains(at)) showInBody(at.closest("label") ?? at, body.current);
    };
    screen.addEventListener("resize", keepInSight);
    return () => screen.removeEventListener("resize", keepInSight);
  }, []);

  const finish = async (work: () => Promise<unknown>) => {
    setSaving(true);
    hold(true);
    // A request without an answer must not keep the person here: after a while the ways out ask again.
    release.current = setTimeout(() => hold(false), HOLD_MS);
    let done = false;
    try {
      await work();
      await qc.invalidateQueries({ queryKey: automationsKey(data.id) });
      // Left meanwhile: its close would now shut a dialog opened since.
      if (!left.current) closeRef.current?.();
      done = true;
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(release.current);
      setSaving(false);
      // Once through, the dialog is fading out: there is still nothing to ask about.
      hold(done);
    }
  };

  const save = async () => {
    const problem = conditionsProblem(conditionsFor(trigger, form.conditions), data);
    if (problem) return void showAlert(t(problem));
    // Saving makes the person saving the one it runs as, with their access.
    if (takesOver(existing, user) && !(await askConfirm(t("automation.confirmTakeOver", { name: existing!.createdByName })))) return;
    const body = remindBody(form, column, data, existing);
    await finish(() => api(existing ? `/automations/${existing.id}` : `/databases/${data.id}/automations`, { method: existing ? "PUT" : "POST", body }));
  };

  const remove = async () => {
    // The whole routine goes, also one written by hand with a name and a text of its own: the question names it.
    if (!existing || !(await askConfirm(t("remind.confirmRemove", { name: routineName }), { danger: true, confirmLabel: t("remind.confirmRemoveButton") }))) return;
    await finish(() => api(`/automations/${existing.id}`, { method: "DELETE" }));
  };

  return (
    // Never taller than what the dialog leaves of the window: the fields scroll, and Save stays in sight. The height is
    // what is left under the dialog's place (10vh), its padding, its title and the margin below it.
    <form
      className="-mx-3 flex max-h-[calc(100dvh-10vh-6.5rem)] flex-col"
      data-remind-form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {/* The side padding keeps the focus rings from being cut at the edge of what scrolls. */}
      <div ref={body} className={`min-h-0 space-y-4 overflow-y-auto overscroll-contain px-3 py-0.5 ${TOUCH} ${GROUND}`} data-remind-body>
        {existing ? (
          // Which routine Save and the bin are about, and the way to the rest of it. On a phone as high as the two lines
          // of the introduction, which a routine that is there does without.
          <Link
            to={`/routines/${existing.id}`}
            className="flex items-center gap-2 rounded-md text-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 max-md:-mt-0.5 max-md:mb-1.5 max-md:min-h-11"
            data-remind-routine
          >
            <Zap size={14} aria-hidden className="shrink-0 text-neutral-500 dark:text-neutral-400" />
            {/* Two lines fit the height of the row on a phone: the name is how somebody knows which routine this is. */}
            <span className="line-clamp-2 min-w-0 leading-tight [overflow-wrap:anywhere]">{t("remind.routine", { name: routineName })}</span>
            <span className="ml-auto shrink-0 font-medium text-blue-600 dark:text-blue-400">{t("common.open")}</span>
          </Link>
        ) : (
          <p className={HINT}>{t("routine.remind.help", { column: column.name })}</p>
        )}

        <section className="space-y-2" data-remind-who>
          <div>
            <span className={LABEL}>{t("button.notifyTarget")}</span>
            <div className="flex flex-wrap gap-2">
              <Select
                className={field}
                value={form.who.kind}
                aria-label={t("button.notifyTarget")}
                onChange={(e) => setForm(withWho(form, e.target.value as "runner" | "people", data.properties))}
              >
                <option value="runner">{t("button.notifyRunner")}</option>
                {people.length > 0 && <option value="people">{t("button.notifyPeople")}</option>}
              </Select>
              {form.who.kind === "people" && (
                <Select
                  className={field}
                  value={form.who.propertyId}
                  aria-label={t("automation.column")}
                  onChange={(e) => form.who.kind === "people" && set({ who: { ...form.who, propertyId: e.target.value } })}
                >
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>
          {form.who.kind === "people" && (
            <label className="block">
              <span className={LABEL}>{t("button.notifyColumnEmpty")}</span>
              <Select
                className={`${field} max-md:w-full`}
                value={form.who.fallback}
                onChange={(e) => form.who.kind === "people" && set({ who: { ...form.who, fallback: e.target.value as "runner" | "none" } })}
              >
                <option value="none">{t("button.notifyFallbackNone")}</option>
                <option value="runner">{t("button.notifyFallbackRunner")}</option>
              </Select>
            </label>
          )}
        </section>

        <section role="group" aria-label={t("automation.trigger")} className="space-y-1" data-remind-when>
          <div className="flex flex-wrap items-end gap-x-3 gap-y-2 text-sm">
            <label className="flex max-w-full flex-col max-md:grow">
              <span className={LABEL}>{t("automation.offset")}</span>
              <Select
                className={field}
                value={customOffset ? "custom" : offsetChoice(form.offset)}
                onChange={(e) => {
                  const choice = e.target.value as (typeof OFFSET_CHOICES)[number];
                  setCustomOffset(choice === "custom");
                  set({ offset: choiceOffset(choice, form.offset) });
                }}
              >
                {OFFSET_CHOICES.map((choice) => (
                  <option key={choice} value={choice}>
                    {t(`automation.offset.${choice}` as MessageKey)}
                  </option>
                ))}
              </Select>
            </label>
            {customOffset && form.offset && (
              <span className="flex max-w-full items-center gap-2 max-md:grow" data-remind-offset>
                <input
                  type="number"
                  className={`${input} w-20`}
                  min={1}
                  max={offsetMax(form.offset.unit)}
                  value={form.offset.n}
                  aria-label={t("automation.offset")}
                  onChange={(e) => set({ offset: clampOffset(e.target.valueAsNumber, form.offset!.unit) })}
                />
                <Select
                  className={field}
                  value={form.offset.unit}
                  aria-label={t("automation.offset.unit")}
                  onChange={(e) => set({ offset: clampOffset(form.offset!.n, e.target.value as (typeof DATE_OFFSET_UNITS)[number]) })}
                >
                  {DATE_OFFSET_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {t(`automation.offsetUnit.${unit}` as MessageKey, { count: form.offset!.n })}
                    </option>
                  ))}
                </Select>
                <span className="text-neutral-500">{t("automation.offset.before")}</span>
              </span>
            )}
            <label className="flex flex-col max-md:grow">
              <span className={LABEL}>{t("automation.time")}</span>
              <input
                type="time"
                className={input}
                name="time"
                value={form.time ?? DATE_TRIGGER_TIME}
                onChange={(e) => set({ time: validTime(e.target.value) ? e.target.value : undefined })}
              />
            </label>
          </div>
          <p className={HINT}>{t("routine.remind.timeHelp")}</p>
        </section>

        <ConditionsEditor data={data} trigger={trigger} conditions={form.conditions} onChange={(conditions) => set({ conditions })} />

        {/* The switch is drawn a little inside its button: moved by that, it stands under the fields. */}
        <label className="-ml-1 flex w-fit cursor-pointer items-center gap-1 text-sm">
          <Switch checked={form.enabled} onChange={(enabled) => set({ enabled })} label={t("routine.remind.enabled")} />
          {t("routine.remind.enabled")}
        </label>
        {takesOver(existing, user) && <p className={HINT}>{`${t("automation.runsAs", { name: existing!.createdByName })} ${t("automation.runsAsChange")}`}</p>}
      </div>

      <div className="mx-2 mt-3 flex shrink-0 items-center gap-2 border-t border-neutral-200 px-1 pt-3 max-md:[&_button]:min-h-11 dark:border-neutral-800" data-remind-actions>
        {existing && (
          // On a phone a bin: in words it leaves no room beside it for the other two in most languages.
          <Button type="button" variant="danger" className="-ml-3 max-md:w-11" disabled={saving} onClick={() => void remove()} data-remind-remove>
            <Trash2 size={18} aria-hidden className="shrink-0 md:hidden" />
            <span className="max-md:sr-only">{t("remind.remove")}</span>
          </Button>
        )}
        <span className="ml-auto flex gap-2">
          <CancelButton onClose={onClose} disabled={holding} />
          <Button type="submit" disabled={saving}>
            {t("common.save")}
          </Button>
        </span>
      </div>
    </form>
  );
}
