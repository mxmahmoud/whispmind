import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ContextType } from "react";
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
import { api, ApiError } from "../lib/api";
import { randomId } from "../lib/browser";
import { useSession } from "../lib/session";
import { askConfirm, showAlert } from "../lib/confirm";
import { focusIsLost, noteControl } from "../lib/dialogFocus";
import { keepPage } from "../lib/leaving";
import { LineWithHelp } from "../components/HelpSign";
import { Button, CancelButton, Modal, Select } from "../components/ui";
import { GROUND, HINT, LABEL, showInBody, TOUCH } from "../buttons/StepParts";
import { isRefusal, makeAutomation } from "../routines/api";
import { useVisibleViewport } from "../routines/Overlay";
import { Switch } from "../routines/Switch";
import { ConditionsEditor } from "./AutomationConditions";
import { OFFSET_CHOICES, choiceOffset, clampOffset, conditionsFor, conditionsProblem, offsetChoice, offsetMax, takesOver, validTime } from "./automationForm";
import { automationsKey, peopleColumns, remindBody, remindChanged, remindForm, reminderOf, withWho, type RemindForm } from "./remindForm";
import { GIVE_UP_MS, placeOf, readList, send, type Place } from "./remindWrites";

/** One height for all, lists and texts, so that fields side by side stand on one line. On a phone they fill it. */
const field = "h-11 max-w-full max-md:grow md:h-9";
const input = `rounded-md border border-neutral-300 bg-white px-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900 ${field}`;

/** Marks the entry the dialog adds to the browser's history. */
const MARK = "ntRemind";

/** How long a save or a removal holds the ways out of the dialog: a request may never be answered. */
const HOLD_MS = 10_000;

/** How long the list may take while it isn't known what is stored, before it is asked for anew. */
const READ_MS = 20_000;
/** When it is asked for again after an answer that doesn't tell: the server is away, or this is the offline copy. */
const AGAIN_MS = 3_000;

/**
 * What keeps the fields and Save off: a write of this dialog, one sent before it was opened, or that it isn't known what
 * became of the last one. "ready" when nothing does.
 */
type Phase = "ready" | "sending" | "earlier" | "unsure";

/** What the dialog says of it. */
const SAID: Record<Phase, MessageKey | null> = { ready: null, sending: "editor.saving", earlier: "remind.earlier", unsure: "remind.checking" };

/** What the router changes the address with. */
type Navigator = ContextType<typeof NavigationContext>["navigator"];

/**
 * The ways out of the dialog, as the overlay of a routine has them (routines/Overlay.tsx): with something changed it
 * asks first, also before the app goes to another page, and the browser's Back closes the dialog and leaves the database
 * page where it is. While `busy`, a save or a removal has just been sent: nothing can be discarded, so the ways out
 * neither ask nor leave. `stored` tells of the write on its way, if there is one. `stay` is called once the person has
 * chosen to. `close` closes the dialog with its animation; `leave` takes its entry out of the history, and then calls what
 * comes next.
 */
function useWaysOut(changed: () => boolean, busy: () => boolean, stored: () => AbortSignal | undefined, stay: () => void, close: () => void) {
  const latest = useRef({ changed, busy, stored, stay, close });
  latest.current = { changed, busy, stored, stay, close };
  const [ways] = useState(() => {
    let address = "";
    let below: Record<string, unknown> | null = null;
    /** The browser is on its way back, sent by `leave`. */
    let going = false;
    /** The person is leaving, or has agreed to go further than this dialog: nothing more is asked. */
    let free = false;
    let asking = false;
    /** Where the app goes once the dialog is closed, when it closes by itself under the question. */
    let onward: (() => void) | undefined;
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
    /** The browser has gone elsewhere already: the app follows it. */
    const follow = () => {
      free = true;
      window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state }));
    };
    /**
     * Calls `go` once the person may leave: at once when nothing was changed. `next` is the page `go` leads to, if any.
     * A save may go through under the question: nothing is unsaved any more, so the question goes away with the dialog,
     * and the person gets where they were going.
     */
    const ask = (go: () => void, next?: () => void) => {
      if (asking || latest.current.busy()) return;
      if (!latest.current.changed()) return go();
      asking = true;
      const goOn = () => (elsewhere() ? follow() : next?.());
      const stored = latest.current.stored();
      const saved = () => {
        onward = goOn;
        latest.current.close();
      };
      stored?.addEventListener("abort", saved);
      void askConfirm(t("common.discardChanges"), { confirmLabel: t("common.discard"), danger: true, signal: stored }).then((yes) => {
        asking = false;
        // Saved meanwhile: the dialog is closing by itself.
        if (stored?.aborted) return;
        stored?.removeEventListener("abort", saved);
        // Taken off the page by something else while the question was up: only the way to another page is left to go.
        if (gone) return yes || elsewhere() ? goOn() : undefined;
        if (!yes) {
          keep();
          return latest.current.stay();
        }
        if (elsewhere()) return follow();
        go();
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
    /** Asks before the app goes to another page, and takes the dialog's entry out before it does. */
    const askFor = (next: () => void) => ask(() => leave(next), next);
    return {
      ask,
      /** The dialog has closed: its entry goes, then the dialog. */
      closed: (then: () => void) =>
        leave(() => {
          then();
          onward?.();
        }),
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
            askFor(() => change(to, state, opts));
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
        const stop = keepPage({ link: (_href, go) => askFor(go), moved });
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
 * Keeps the focus in the dialog while its controls go off and come back, or are drawn anew: `park` before they do, `note`
 * before the form goes, `settle` once it may have a place again. The dialog itself holds it meanwhile. `ready`: whether the
 * fields can be used; `made` counts how often the form was taken anew from what is stored.
 */
function useFocusKept(dialogOf: () => HTMLElement | null, ready: boolean, made: number) {
  const latest = useRef({ dialogOf, ready, made });
  latest.current = { dialogOf, ready, made };
  const [kept] = useState(() => {
    /** What had the focus, and which form it was in. */
    let had: { find: () => HTMLElement | null; made: number } | null = null;
    const note = () => {
      const dialog = latest.current.dialogOf();
      const find = dialog && noteControl(dialog);
      if (find) had = { find, made: latest.current.made };
    };
    return {
      note,
      park() {
        note();
        latest.current.dialogOf()?.focus({ preventScroll: true });
      },
      settle() {
        const { ready, made } = latest.current;
        const dialog = latest.current.dialogOf();
        // The person, or a question, has it somewhere.
        if (!dialog || (!focusIsLost() && document.activeElement !== dialog)) return;
        const to = had?.find();
        if (to && !to.hasAttribute("disabled") && !to.closest("fieldset")?.hasAttribute("disabled")) to.focus({ preventScroll: true });
        // What had it is gone: Save is next, or in another form the start.
        else if (ready && (had || focusIsLost())) dialog.querySelector<HTMLElement>(had?.made === made ? "[data-remind-save]" : "input, select, textarea")?.focus({ preventScroll: true });
        if (focusIsLost()) dialog.focus({ preventScroll: true });
      },
    };
  });
  return kept;
}

/**
 * "Remind before…" on a date column. Makes one normal automation, "when the date arrives, tell these people", or
 * shows the one made before, by its name, so it can be changed or removed. It is listed under Routines like any other.
 */
export function RemindPreset({ data, column, onClose }: { data: DatabaseData; column: DatabaseProperty; onClose: () => void }) {
  const { user } = useSession();
  const qc = useQueryClient();
  // Each opening reads a list of its own: one still being read for a dialog that was left holds what was there before.
  const opening = useId();
  const place = placeOf(qc, data.id, column.id);
  const list = useQuery({
    queryKey: [...automationsKey(data.id), opening],
    queryFn: ({ signal }) => readList(place, data.id, signal),
    // Nothing is kept once the dialog is closed. The form is taken from the first list it is drawn with, and Save writes it
    // back: a list from before would undo what was changed on the routine's page in between.
    gcTime: 0,
  });
  const closeRef = useRef<(() => void) | null>(null);
  /** Whether the form holds something that is not saved, noted by the form as it is drawn. */
  const changed = useRef(false);
  /** Whether a save or a removal holds the ways out, noted by the form. */
  const busy = useRef(false);
  /** Whether the person has left the dialog. The form alone goes too, while the list can't be read. */
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => void (left.current = true);
  }, []);
  /** It outlives the form, as `left` does. */
  const [phase, setPhase] = useState<Phase>(() => (place.write ? "earlier" : place.unread ? "unsure" : "ready"));
  /** Counts how often what is stored was learned anew. */
  const [made, setMade] = useState(0);

  // A write may never be answered. It is given up here, not where it was sent: that dialog may be gone.
  useEffect(() => {
    const { write } = place;
    if (!write) return undefined;
    // At most the whole time, should the clock have been set back.
    const timer = setTimeout(write.giveUp, Math.min(GIVE_UP_MS, write.sentAt + GIVE_UP_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [phase, place]);

  useEffect(() => {
    if (phase !== "earlier") return undefined;
    let closed = false;
    // Also after a refusal: this dialog may have read its list before.
    const ended = () => void (closed || setPhase("unsure"));
    void (place.write?.answered ?? Promise.resolve()).then(ended, ended);
    return () => void (closed = true);
  }, [phase, place]);

  // Until it is known what is stored, the list is asked for: a new reminder may be there although its answer was lost.
  useEffect(() => {
    if (phase !== "unsure") return undefined;
    const queryKey = [...automationsKey(data.id), opening];
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** The latest try; 0 once the dialog is gone. */
    let latest = 0;
    const learn = async () => {
      const one = ++latest;
      timer = setTimeout(learn, READ_MS);
      // A reading that began before the write ended may not show it: it is begun anew.
      await qc.cancelQueries({ queryKey });
      await qc.invalidateQueries({ queryKey });
      if (one !== latest) return;
      clearTimeout(timer);
      // Refused, the list says so in the place of the form.
      if (place.unread && !isRefusal(qc.getQueryState(queryKey)?.error)) {
        timer = setTimeout(learn, AGAIN_MS);
        return;
      }
      setMade((n) => n + 1);
      setPhase("ready");
    };
    void learn();
    return () => {
      latest = 0;
      clearTimeout(timer);
    };
  }, [phase, place, qc, data.id, opening]);

  const status = useRef<HTMLParagraphElement>(null);
  const saving = phase !== "ready";
  // While it isn't known what is stored, a list that can't be read takes nothing away: what was typed stays on screen.
  const shown = list.isSuccess || (phase === "unsure" && !!list.data);
  const focus = useFocusKept(() => status.current?.closest<HTMLElement>("[role='dialog']") ?? null, shown && !saving, made);
  useEffect(() => focus.settle(), [focus, shown, saving, made]);
  // Filled in a moment later: a screen reader says what changes in a status, not what it is drawn with.
  const [said, setSaid] = useState<MessageKey | null>(null);
  useEffect(() => setSaid(SAID[phase]), [phase]);

  const ways = useWaysOut(
    () => {
      if (!changed.current) passOnTyping();
      return changed.current;
    },
    () => busy.current,
    () => place.write?.stored,
    focus.settle,
    () => closeRef.current?.(),
  );
  return (
    <Modal title={t("remind.title")} onClose={() => ways.closed(onClose)} closeRef={closeRef} guard={ways.ask}>
      {shown ? (
        <ReminderForm
          place={place}
          saving={saving}
          setPhase={setPhase}
          made={made}
          focus={focus}
          data={data}
          column={column}
          existing={reminderOf(list.data, column, user?.id)}
          onClose={onClose}
          closeRef={closeRef}
          changed={changed}
          busy={busy}
          left={left}
        />
      ) : (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          {list.isError && phase !== "unsure" ? (list.error instanceof Error ? list.error.message : String(list.error)) : t("common.loading")}
        </p>
      )}
      {/* Not in the form, which is marked busy: screen readers keep to themselves what changes in there. Under the buttons,
          and partly in the dialog's margin, it moves nothing as it comes and goes. */}
      <p ref={status} role="status" className="text-end text-xs text-neutral-500 dark:text-neutral-400">
        {said && <span className="-mb-3 block pt-2">{t(said)}</span>}
      </p>
    </Modal>
  );
}

function ReminderForm({
  place,
  saving,
  setPhase,
  made,
  focus,
  data,
  column,
  existing,
  onClose,
  closeRef,
  changed,
  busy,
  left,
}: {
  /** Where its writes go: one at a time is sent there. */
  place: Place;
  /** Nothing can be changed or sent: a write is on its way, from here or an earlier dialog, or what became of it isn't known. */
  saving: boolean;
  setPhase: (phase: Phase) => void;
  /** Counts how often what is stored was learned anew. */
  made: number;
  focus: ReturnType<typeof useFocusKept>;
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
  const [form, setForm] = useState<RemindForm>(() => remindForm(existing, data.properties));
  /** What is stored, as the form was made from it: `form` is compared with it. */
  const [base, setBase] = useState({ made, form, was: !!existing });
  const [customOffset, setCustomOffset] = useState(() => offsetChoice(form.offset) === "custom");
  /** Counts how often the fields were filled anew. */
  const [filled, setFilled] = useState(0);
  if (base.made !== made) {
    // Learned anew: what was typed here stays, now over what is stored, unless it was meant for a reminder that is gone.
    const stored = remindForm(existing, data.properties);
    setBase({ made, form: stored, was: !!existing });
    if (!remindChanged(base.form, form) || (base.was && !existing)) {
      setForm(stored);
      setCustomOffset(offsetChoice(stored.offset) === "custom");
      setFilled(filled + 1);
    }
  }
  /** Whether the server has what this form sent: nothing is unsaved from then on, whatever becomes of the rest. */
  const stored = useRef(false);
  changed.current = !stored.current && remindChanged(base.form, form);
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
  // Before the form is taken off the page, as while its list can't be read.
  useLayoutEffect(() => focus.note, [focus]);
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
  const [keepInSight] = useState(() => () => {
    const at = document.activeElement;
    if (at && body.current?.contains(at)) showInBody(at.closest("label") ?? at, body.current);
  });
  useEffect(() => {
    const screen = window.visualViewport ?? window;
    screen.addEventListener("resize", keepInSight);
    return () => screen.removeEventListener("resize", keepInSight);
  }, [keepInSight]);
  const height = useVisibleViewport()?.height;
  // Once the form has the height that is left.
  useLayoutEffect(keepInSight, [keepInSight, height]);

  const finish = async (work: (signal: AbortSignal) => Promise<unknown>) => {
    const write = saving ? null : send(place, work);
    if (!write) return;
    // The field in use loses the focus as the fields are turned off: it gets it back should the write fail.
    focus.park();
    setPhase("sending");
    hold(true);
    // A request without an answer must not keep the person here: after a while the ways out ask again.
    release.current = setTimeout(() => hold(false), HOLD_MS);
    let done = false;
    try {
      await write.answered;
      stored.current = true;
      changed.current = false;
      await qc.invalidateQueries({ queryKey: automationsKey(data.id) });
      // Left meanwhile: its close would now shut a dialog opened since.
      if (!left.current) closeRef.current?.();
      done = true;
    } catch (e) {
      // Without an answer it may be stored or not. One that isn't there any more was removed elsewhere.
      setPhase(isRefusal(e) && e.status !== 404 ? "ready" : "unsure");
      void showAlert(e instanceof Error ? e.message : String(e)).then(focus.settle);
    } finally {
      clearTimeout(release.current);
      // Once through, the dialog is fading out: there is still nothing to change or to ask about.
      hold(done);
    }
  };

  const save = async () => {
    const problem = conditionsProblem(conditionsFor(trigger, form.conditions), data);
    if (problem) return void showAlert(t(problem));
    // Saving makes the person saving the one it runs as, with their access.
    if (takesOver(existing, user) && !(await askConfirm(t("automation.confirmTakeOver", { name: existing!.createdByName })))) return;
    const body = remindBody(form, column, data, existing);
    await finish((signal) =>
      existing ? api(`/automations/${existing.id}`, { method: "PUT", body, signal }) : makeAutomation((place.next ??= { id: randomId() }), data.id, body, signal),
    );
  };

  const remove = async () => {
    // The whole routine goes, also one written by hand with a name and a text of its own: the question names it.
    if (!existing || !(await askConfirm(t("remind.confirmRemove", { name: routineName }), { danger: true, confirmLabel: t("remind.confirmRemoveButton") }))) return;
    await finish((signal) =>
      api(`/automations/${existing.id}`, { method: "DELETE", signal }).catch((e) => {
        // Gone already: a browser sends the request again by itself when the connection closes before the answer.
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      }),
    );
  };

  return (
    // Never taller than what the dialog leaves of the window: the fields scroll, and Save stays in sight. The height is
    // what is left under the dialog's place (10vh), its padding, its title and the margin below it, of the part of the
    // window that a phone's keyboard leaves where the browser says so. A phone held sideways leaves too little: one field
    // and Save have room.
    <form
      className="-mx-3 flex max-h-[calc(100dvh-10vh-6.5rem)] flex-col"
      style={height ? { maxHeight: `max(12rem, calc(${height}px - 10vh - 6.5rem))` } : undefined}
      aria-busy={saving || undefined}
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
            <span className="ms-auto shrink-0 font-medium text-blue-600 dark:text-blue-400">{t("common.open")}</span>
          </Link>
        ) : (
          <p className={HINT}>
            <LineWithHelp about={t("remind.title")} text={t("routine.remind.line", { column: column.name })} more={t("routine.remind.help", { column: column.name })} />
          </p>
        )}

        {/* What is typed while a write is on its way would be gone with the dialog: the fields wait, as Save does. */}
        <fieldset key={filled} disabled={saving} className="min-w-0 space-y-4 disabled:[&_:disabled]:opacity-50">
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
          <label className="-ms-1 flex w-fit cursor-pointer items-center gap-1 text-sm">
            <Switch checked={form.enabled} onChange={(enabled) => set({ enabled })} label={t("routine.remind.enabled")} />
            {t("routine.remind.enabled")}
          </label>
          {takesOver(existing, user) && <p className={HINT}>{`${t("automation.runsAs", { name: existing!.createdByName })} ${t("automation.runsAsChange")}`}</p>}
        </fieldset>
      </div>

      <div className="mx-2 mt-3 flex shrink-0 items-center gap-2 border-t border-neutral-200 px-1 pt-3 max-md:[&_button]:min-h-11 dark:border-neutral-800" data-remind-actions>
        {existing && (
          // On a phone a bin: in words it leaves no room beside it for the other two in most languages.
          <Button type="button" variant="danger" className="-ms-3 max-md:w-11" disabled={saving} onClick={() => void remove()} data-remind-remove>
            <Trash2 size={18} aria-hidden className="shrink-0 md:hidden" />
            <span className="max-md:sr-only">{t("remind.remove")}</span>
          </Button>
        )}
        <span className="ms-auto flex gap-2">
          <CancelButton onClose={onClose} disabled={holding} />
          <Button type="submit" disabled={saving} data-remind-save>
            {t("common.save")}
          </Button>
        </span>
      </div>
    </form>
  );
}
