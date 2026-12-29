import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMatch, useNavigate, useSearchParams } from "react-router-dom";
import { listText, t, usesAi, type Automation, type AutomationSaveInput, type DatabaseData, type RoutineDetail, type RoutineRefs } from "@whispmind/shared";
import { addressesProblem, domainsProblem, unknownAiVariable } from "../buttons/aiStepForm";
import { written as asWritten } from "../buttons/ButtonEditor";
import { Button } from "../components/ui";
import { canRunNow, hasRow, liveRun, takesOver } from "../database/automationForm";
import { useDatabaseList } from "../database/hooks";
import { api, ApiError } from "../lib/api";
import { randomId } from "../lib/browser";
import { askConfirm, showAlert } from "../lib/confirm";
import { useIsMobile } from "../lib/mobile";
import { useUserDirectory } from "../lib/queries";
import { useSession } from "../lib/session";
import { routineErrorText, useDeleteRoutine, useRoutine, useRoutineEnabled, useRunRoutine, useSaveRoutine, type NewAutomation } from "./api";
import { EditorHeader, type EditorTab } from "./EditorHeader";
import {
  bodyOf,
  formOf,
  hasUnreadable,
  isUnreadable,
  keptAfterSave,
  leftToDo,
  needsWeather,
  newForm,
  ratedDatabaseOf,
  rowsFor,
  sourcesOf,
  stepsOf,
  withoutDatabase,
  type LeftItem,
  type RoutineForm,
  type SectionId,
} from "./form";
import { History, useWaiting } from "./History";
import { useOffers } from "./offers";
import { Overlay, useOverlayClose, type OverlayHandle } from "./Overlay";
import { RoutineMenu, type RoutineMenuItem } from "./RoutineMenu";
import { SectionRow } from "./SectionRow";
import { sectionsFor } from "./sections/order";
import type { EditorContext } from "./sections/types";
import { PickedPlaceContext, type ChosenPlace } from "./SourceChooser";
import { Switch } from "./Switch";
import { TrialButton, useTrial } from "./Trial";
import { closedLine, reducedSentence, sentenceParts } from "./summary";
import { needsDatabase, whenChoiceOf } from "./when";

/** The routine as it is being changed, and as it was when last read or saved. */
interface Draft {
  form: RoutineForm;
  base: RoutineForm;
}

/** What the server refused, at the row it belongs to; null: at the action row. */
interface Refusal {
  section: SectionId | null;
  text: string;
}

/** The form as compared to tell whether something was changed: the switch and the name's outer spaces don't count. */
const written = (form: RoutineForm) => asWritten({ ...form, enabled: false, wantsRead: false, name: form.name.trim() });

/** What a save would send, apart from whether it is on: two forms that send the same are the same routine. */
const sent = (form: RoutineForm) => JSON.stringify({ ...bodyOf(form), enabled: false });

/**
 * A save that takes a routine over. The server turns off "Use what I wrote about me" then, unless it is told that it was turned on
 * here: somebody else's routine is shown with it off (formOf).
 */
function asTheirs(body: AutomationSaveInput): AutomationSaveInput {
  const [first] = body.steps;
  return first?.type === "ai" && first.sources?.about ? { ...body, ownAbout: true } : body;
}

/**
 * The parts of a routine whose change dismisses the results that wait, which are results of the routine as it was. Compared
 * as the server does it, but for the order of the keys: a text that was emptied counts too.
 */
const answered = ({ trigger, steps, access }: Record<"trigger" | "steps" | "access", unknown>) =>
  JSON.stringify({ trigger, steps, access }, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );

/** A message that tells nobody but its owner: it is on from the start, as is what runs only by hand. */
const onlyOwner = (form: RoutineForm) => form.kind === "message" && !!form.message.to?.length && form.message.to.every((to) => to.kind === "runner");

/** Whether a save turns the routine on. `server`: the routine as stored; null for a new one. */
function enabledOnSave(form: RoutineForm, server: Automation | null, missing: LeftItem[]): boolean {
  if (form.when.type === "manual") {
    // One that is on by hand is not turned off for a notice without words: the server takes it, and calls it by the
    // routine's name.
    const works = server?.trigger.type === "manual" && server.enabled;
    return missing.every((item) => works && item.key === "routine.left.message");
  }
  const left = missing.length > 0;
  // A routine that ran only by hand and gets a time or a change now starts like a new one.
  if (server && server.trigger.type !== "manual") return server.enabled;
  return !left && onlyOwner(form);
}

/**
 * Whether it is on after the save before a trial: as before. One that ran only by hand does not start running by
 * itself for having been tried.
 */
function enabledAfterTrial(form: RoutineForm, server: Automation, left: LeftItem[]): boolean {
  if (form.when.type === "manual") return enabledOnSave(form, server, left);
  return server.trigger.type !== "manual" && server.enabled;
}

/** The row a refusal of the server's belongs to (the codes of the save checks); null: none in particular. */
function refusalSection(code: string, form: RoutineForm, first: SectionId | undefined): SectionId | null {
  switch (code) {
    case "invalid_input":
      return isUnreadable(form.when) ? "when" : hasUnreadable(form) ? "what" : null;
    case "guest_forbidden":
    case "ai_in_title":
    case "bad_step":
    case "bad_url":
    case "webhooks_off":
    case "ai_off":
    case "bad_calculation":
    case "bad_formula":
    case "no_page":
      return "what";
    case "access_token":
    case "not_owner_access":
      return "permissions";
    case "needs_database":
      return needsDatabase(whenChoiceOf(form.when, form.conditions)) && !form.databaseId ? "when" : "what";
    case "unknown_source":
      return rowsFor(form).includes("read") ? "read" : "what";
    case "unknown_person":
      return rowsFor(form).includes("told") ? "told" : "what";
    case "bad_finds":
      return form.kind === "task" ? "result" : "what";
    case "ask_needs_ai":
    case "ask_required":
      return form.kind === "task" ? "result" : "read";
    case "ai_text_to_others":
      return form.kind === "steps" ? "what" : "told";
    case "bad_trigger":
      // Of a schedule it is the end day before the start day, and both days are under "More options".
      return form.when.type === "schedule" ? "more" : "when";
    case "no_weekday":
      return "when";
    case "bad_time_zone":
    case "invalid_value":
      return "more";
    case "bad_condition":
    case "weather_off":
      return whenChoiceOf(form.when, form.conditions) === "weather" ? "when" : "more";
    case "incomplete":
      return first ?? null;
    default:
      return null;
  }
}

/** Listed as left to do, and yet a routine can be saved like that. */
const STORABLE: ReadonlySet<LeftItem["key"]> = new Set(["routine.left.read", "routine.left.message"]);

/**
 * The blank a save was refused for. The schema answers one with a message of its own, which names a field as the
 * request has it: what is left to do says the same in words, and knows the row.
 */
function refusedBlank(code: string, form: RoutineForm, left: LeftItem[]): LeftItem | undefined {
  return code === "invalid_input" && !hasUnreadable(form) ? left.find((item) => !STORABLE.has(item.key)) : undefined;
}

/** The pages and databases the form names, to be named in turn. */
function placeIds(form: RoutineForm): string[] {
  const ids = [form.databaseId];
  for (const step of stepsOf(form)) {
    const s = step as {
      databaseId?: string;
      parentId?: string | null;
      pageId?: string | null;
      sources?: { databases?: { id: string }[]; pages?: { id: string }[] };
      output?: { databaseId?: string; pageId?: string; parentId?: string };
    };
    ids.push(s.databaseId ?? null, s.parentId ?? null, s.pageId ?? null, s.output?.databaseId ?? null, s.output?.pageId ?? null, s.output?.parentId ?? null);
    ids.push(...[...(s.sources?.databases ?? []), ...(s.sources?.pages ?? [])].map((place) => place.id));
  }
  return [...new Set(ids.filter((id): id is string => !!id))];
}

/**
 * Names for the ids of the form: what the server sent with the routine, what was picked since, and the databases and
 * pages this browser already has. Nothing is asked for just to name it: opening a page counts as a visit.
 */
function useRefs(form: RoutineForm | null, stored: RoutineRefs | undefined, picked: RoutineRefs["pages"], database: DatabaseData | null): RoutineRefs {
  const databases = useDatabaseList(!!form);
  const pages: RoutineRefs["pages"] = {};
  for (const d of databases.data ?? []) pages[d.id] = { title: d.title, icon: d.icon, kind: "database" };
  if (database) pages[database.id] = { title: database.title, icon: database.icon, kind: "database" };
  Object.assign(pages, picked, stored?.pages);
  const unnamed = form ? placeIds(form).filter((id) => !pages[id]) : [];
  const known = useQueries({
    queries: unnamed.map((id) => ({
      queryKey: ["page", id],
      queryFn: async () => (await api<{ page: { id: string; title: string; icon: string | null } }>(`/pages/${id}`)).page,
      enabled: false,
    })),
  });
  for (const { data } of known) if (data) pages[data.id] = { title: data.title, icon: data.icon, kind: "page" };

  const trigger = form?.when;
  const person = trigger?.type === "property_changed" && database?.properties.find((p) => p.id === trigger.propertyId)?.type === "person";
  const directory = useUserDirectory(!!person);
  const people: RoutineRefs["people"] = {};
  if (person) for (const u of directory.data ?? []) people[u.id] = { name: u.name };
  return { pages, views: stored?.views ?? {}, people: { ...people, ...stored?.people }, ...(stored?.options ? { options: stored.options } : {}) };
}

/** Leaves as Escape does, so that changes are asked about. */
function Leave({ label, onClose }: { label: string; onClose: () => void }) {
  const close = useOverlayClose(onClose);
  return (
    <Button type="button" variant="ghost" onClick={close} data-routine-cancel>
      {label}
    </Button>
  );
}

/** On a phone every control of an open row is large enough to tap, those of the shared editors in it too. */
const TOUCH =
  "max-md:[&_button]:min-h-11 max-md:[&_select]:min-h-11 max-md:[&_input:not([type=checkbox]):not([type=radio])]:min-h-11 max-md:[&_label:has([type=checkbox])]:min-h-11 max-md:[&_button[aria-label]]:inline-flex max-md:[&_button[aria-label]]:min-w-11 max-md:[&_button[aria-label]]:items-center max-md:[&_button[aria-label]]:justify-center";

/** Lists have the ground of the text fields around them, not that of the open row. */
const GROUND = "[&_select]:bg-white dark:[&_select]:bg-neutral-900";

const nameField = "h-10 max-md:h-11 w-full min-w-0 rounded-md border px-3 text-sm font-medium text-ellipsis outline-none focus:border-neutral-500 bg-white dark:bg-neutral-900";

interface RoutineEditorProps {
  id: string | "new";
  /** The database a new routine is made for. */
  databaseId?: string;
  /** The ready-made start a new routine is made from. */
  starter?: string;
  /** A run started before it was opened: the history opens at it. */
  run?: string;
  /** The tab it opens at, where no address says so. */
  tab?: EditorTab;
  onClose: () => void;
  /** Back to the list the routine was opened from, where that list is in the same dialog. */
  onBack?: () => void;
}

/**
 * One routine, opened over the list. Another one asked for while it is open (a link, the browser's back and forward) has
 * an overlay of its own: nothing of the first one, nor its closing, is left on it. A new routine keeps the one it has
 * when its first save gives it an id.
 */
export function RoutineEditor(props: RoutineEditorProps) {
  const [shown, setShown] = useState({ id: props.id, key: 0 });
  const made = useRef<string | null>(null);
  if (shown.id !== props.id) setShown({ id: props.id, key: shown.id === "new" && props.id === made.current ? shown.key : shown.key + 1 });
  return <Editor key={shown.key} {...props} onMade={(id) => (made.current = id)} />;
}

/**
 * Its name, the sentence that says what it does, and one row for each thing to set, one of them open at a time. A saved
 * one adds its switch, a menu, the status line and the history.
 */
function Editor({ id, databaseId, starter, run: ran, tab: opened = "settings", onClose, onBack, onMade }: RoutineEditorProps & { onMade: (id: string) => void }) {
  const user = useSession().user;
  const offers = useOffers();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const atHome = !!useMatch("/routines/:routineId");
  const handle = useRef<OverlayHandle | null>(null);

  // A new routine gets its id with the first save.
  const [created, setCreated] = useState<string | null>(null);
  const routineId = id !== "new" ? id : created;
  const [gone, setGone] = useState(false);
  const query = useRoutine(gone ? null : routineId);
  // A deleted routine stays on screen while the overlay closes. An answer without a routine counts as none.
  const kept = useRef<RoutineDetail | undefined>(undefined);
  if (query.data?.automation?.id === routineId) kept.current = query.data;
  const detail = kept.current && kept.current.automation.id === routineId ? kept.current : undefined;
  const [saved, setSaved] = useState<Automation | null>(null);
  const automation = detail?.automation ?? (saved && saved.id === routineId ? saved : null);
  const reduced = !!detail?.reduced;

  const [draft, setDraft] = useState<Draft | null>(null);
  // For a save to see what was typed while it was on its way.
  const latest = useRef(draft);
  latest.current = draft;
  const edits = useRef(0);
  /** What a new routine is made as, by the database it goes to: a save that got no answer is sent again as the same one. */
  const makes = useRef(new Map<string | null, NewAutomation>());
  const [open, setOpen] = useState<SectionId | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [picked, setPicked] = useState<RoutineRefs["pages"]>({});
  const asked = params.get("tab") === "history" ? "history" : "settings";
  const [tab, setTab] = useState<EditorTab>(ran || asked === "history" ? "history" : opened);
  // The address asks for a tab when it changes; a run given on opening has its own.
  const askedBefore = useRef(asked);
  useEffect(() => {
    if (askedBefore.current === asked) return;
    askedBefore.current = asked;
    setTab(asked);
  }, [asked]);
  /** The run the history is to show, and the one that was started as a trial. */
  const [focus, setFocus] = useState<string | null>(ran ?? null);
  const [tried, setTried] = useState<string | null>(null);
  const phone = useIsMobile();
  const sentenceHeight = useRef(0);
  const statusHeight = useRef(0);
  /** What the head took as the switch was `pressed`: it keeps that, or all that is under the switch would move at the press. */
  const [held, setHeld] = useState({ pressed: false, status: 0, steady: false });
  /** The row the sentence was last drawn over at its own height. */
  const drawnOver = useRef(open);
  useLayoutEffect(() => {
    drawnOver.current = open;
  }, [open]);

  if (!draft && user && offers) {
    if (!routineId) {
      const form = newForm(user, offers, { databaseId, starter });
      setDraft({ form, base: form });
    } else if (detail && !detail.reduced) {
      const form = formOf(detail.automation, user);
      setDraft({ form, base: form });
    }
  } else if (draft && user && detail && !detail.reduced && written(draft.form) === written(draft.base)) {
    // Changed elsewhere while nothing was changed here: show it as it is now.
    const now = formOf(detail.automation, user);
    if (sent(now) !== sent(draft.base)) setDraft({ form: now, base: now });
  }

  const form = draft?.form ?? null;
  const dirty = !!draft && !gone && written(draft.form) !== written(draft.base);

  const databaseOfForm = form?.databaseId ?? null;
  const databaseQuery = useQuery({
    // Its own copy: the database page keeps more than this request answers under ["database", id].
    queryKey: ["database", databaseOfForm, "routine"],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${databaseOfForm}`)).database,
    enabled: !!databaseOfForm,
  });
  const database = databaseOfForm && databaseQuery.data?.properties ? databaseQuery.data : null;
  // The database that rows go to, once it is looked for kinds in or rated: its columns are named, and may be gone.
  const targetId = form ? ratedDatabaseOf(form) : null;
  const targetQuery = useQuery({
    queryKey: ["database", targetId, "routine"],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${targetId}`)).database,
    enabled: !!targetId,
  });
  const target = targetId && targetQuery.data?.properties ? targetQuery.data : null;
  const refs = useRefs(form, detail?.refs, picked, database);

  const save = useSaveRoutine();
  const toggle = useRoutineEnabled();
  const run = useRunRoutine();
  const remove = useDeleteRoutine();

  const name = useRef<HTMLInputElement>(null);
  // Once, when the fields of a new routine are there.
  const focusName = !!draft && id === "new";
  useEffect(() => {
    if (focusName) name.current?.focus();
  }, [focusName]);

  const properties = database?.properties;
  const left = form ? leftToDo(form, { database, target }) : [];
  const can = detail?.can ?? {
    edit: true,
    pause: !!automation,
    turnOn: !!automation,
    run: !!automation && canRunNow(automation, user),
    delete: !!automation,
  };
  const enabled = toggle.isPending ? toggle.variables.enabled : !!automation?.enabled;
  const manual = automation?.trigger.type === "manual";
  const mine = !!automation && automation.createdBy === user?.id;
  const waiting = useWaiting(gone ? null : routineId, detail, mine).data ?? [];
  const ownerName = automation && !mine ? automation.createdByName : null;
  const takeover = () => t("routine.editor.takeover", { name: ownerName || t("routine.sentence.someone") });

  const set = (patch: Partial<RoutineForm>) => {
    setRefusal(null);
    edits.current++;
    setDraft((d) => {
      if (!d) return d;
      let next = { ...d.form, ...patch };
      // A database picked here for a routine that isn't saved yet goes again with the choice that asked for it: a
      // wrong pick can be undone, and a routine of none is not listed for the people of one.
      if (patch.when && !next.id && !databaseId && next.databaseId && !needsDatabase(whenChoiceOf(next.when, next.conditions)))
        next = withoutDatabase(next);
      return { ...d, form: next };
    });
  };

  /** Opens the row a message belongs to; a row that isn't drawn has its message at the action row. */
  function refuse(error: unknown, of: RoutineForm) {
    const code = error instanceof ApiError ? error.code : "";
    if (code === "not_owner") return void showAlert(takeover());
    const rows = rowsFor(of);
    const left = leftToDo(of, { database, target });
    const blank = refusedBlank(code, of, left);
    // One of the pages a step always reads: they are typed under "More options", not beside the instructions.
    const page = error instanceof ApiError && code === "bad_step" && !!(error.details as { address?: string } | undefined)?.address;
    let section = blank ? blank.section : page ? "more" : refusalSection(code, of, left[0]?.section);
    if (section && !rows.includes(section)) section = rows.includes("what") ? "what" : null;
    setRefusal({ section, text: blank ? t(blank.key) : routineErrorText(error) });
    if (section) {
      setTab("settings");
      setOpen(section);
    }
  }

  /**
   * Writes the form, after asking where that takes the routine over. `how`: "on" when the switch asked for it, "trial"
   * before a trial, which changes nothing about whether it is on. Resolves to null when nothing was saved, and else says
   * whether something was typed meanwhile, which is then still to be saved.
   */
  async function write(how: "save" | "on" | "trial" = "save"): Promise<{ typed: boolean } | null> {
    if (!draft || !user || save.isPending) return null;
    const { form } = draft;
    if (automation && takesOver(automation, user) && !(await askConfirm(takeover(), { confirmLabel: t("common.save") }))) return null;
    const dismisses = automation && waiting.length > 0 && answered({ access: automation.access, ...bodyOf(form) }) !== answered(automation);
    if (dismisses && !(await askConfirm(t("routine.hold.saveDismisses", { count: waiting.length }), { confirmLabel: t("routine.hold.saveAndDismiss") })))
      return null;
    const unfinished = leftToDo(form, { database, target });
    const onAfter = how === "trial" && automation ? enabledAfterTrial(form, automation, unfinished) : enabledOnSave(form, automation, unfinished);
    const next = { ...form, enabled: how === "on" || onAfter };
    // A value the AI step no longer gives would be written out as it stands: the server does not look for that.
    const unknown = form.kind === "steps" ? unknownAiVariable(form.steps) : null;
    // Nor is a list of websites or of pages to read sent that can't be kept as it was typed.
    const pages = domainsProblem(sourcesOf(form)) ?? addressesProblem(sourcesOf(form));
    if (unknown || pages) {
      const section = unknown ? "what" : "more";
      setRefusal({ section, text: unknown ? t("automation.aiUnknownVariable", unknown) : pages! });
      setTab("settings");
      setOpen(section);
      return null;
    }
    setRefusal(null);
    const before = edits.current;
    let stored: Automation;
    try {
      const made = makes.current.get(form.databaseId) ?? { id: randomId() };
      makes.current.set(form.databaseId, made);
      stored = await save.mutateAsync({ id: form.id, databaseId: form.databaseId, body: automation && takesOver(automation, user) ? asTheirs(bodyOf(next)) : bodyOf(next), made });
    } catch (error) {
      refuse(error, form);
      return null;
    }
    const read = formOf(stored, user);
    // Fixed steps stay fixed steps on screen, also where they now have the shape of a short form.
    const after: RoutineForm = form.kind === "steps" ? { ...read, kind: "steps", steps: stored.steps } : read;
    const typed = edits.current !== before && !!latest.current && written(latest.current.form) !== written(form);
    setSaved(stored);
    setDraft((d) => ({ form: typed && d ? keptAfterSave(d.form, after, form) : after, base: after }));
    if (!form.id || !form.owned) setJustSaved(true);
    if (!form.id) {
      setCreated(stored.id);
      onMade(stored.id);
      // On the routines' own page the address becomes the routine's; in a database's dialog there is none.
      if (atHome && !onBack) handle.current?.navigate(() => navigate(`/routines/${stored.id}`, { replace: true }));
    }
    return { typed };
  }

  async function submit() {
    // The first save stays, to be tried and turned on, and so does the one that takes a routine over; a later one is
    // done, unless there is more to save by now.
    const first = !draft?.form.id || !draft.form.owned;
    const done = await write();
    if (done && !done.typed && !first) handle.current?.close(onBack);
  }

  async function switchTo(on: boolean) {
    if (!automation) return;
    setHeld({ pressed: true, status: statusHeight.current, steady: held.steady || dirty });
    setJustSaved(false);
    if (on) {
      const first = left[0];
      if (first) {
        setTab("settings");
        return setOpen(form && rowsFor(form).includes(first.section) ? first.section : "what");
      }
      // Only its owner turns a routine on: someone else's is saved turned on, which makes it theirs.
      if (dirty || !can.turnOn) return void (await write("on"));
    }
    setRefusal(null);
    try {
      await toggle.mutateAsync({ id: automation.id, enabled: on });
    } catch (error) {
      if (form) refuse(error, form);
      else void showAlert(routineErrorText(error));
    }
  }

  /** The history, at the run that was just started. */
  function showRun(runId: string | null) {
    setFocus(runId);
    setTab("history");
  }

  async function runNow() {
    if (!automation) return;
    const off = !automation.enabled && !manual;
    if (off || dirty) {
      const question = [off ? t("routine.editor.runOnce") : "", dirty ? t("routine.editor.saveFirst") : ""].filter(Boolean).join(" ");
      if (!(await askConfirm(question, { confirmLabel: t("automation.runNow") }))) return;
      // What runs is what is stored.
      if (dirty && !(await write())) return;
    }
    try {
      showRun(await run.mutateAsync({ id: automation.id }));
    } catch (error) {
      void showAlert(routineErrorText(error));
    }
  }

  async function destroy() {
    if (!routineId) return;
    if (!(await askConfirm(t("routine.editor.confirmDelete"), { confirmLabel: t("common.delete"), danger: true }))) return;
    setGone(true);
    try {
      await remove.mutateAsync(routineId);
    } catch (error) {
      setGone(false);
      return void showAlert(routineErrorText(error));
    }
    handle.current?.close(onBack);
  }

  const canClose = () => !dirty || askConfirm(t("common.discardChanges"), { confirmLabel: t("common.discard"), danger: true });
  // Reloading or closing the tab: only the browser can ask then, in its own words.
  useEffect(() => {
    if (!dirty) return;
    const hold = (e: Event) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [dirty]);

  const noAi = !!offers?.aiOff;
  const noWeather = offers?.weather === false;
  /** Why each of its runs is skipped, as it was saved. */
  const skipped = !automation
    ? null
    : noAi && usesAi(automation.steps)
      ? "routine.editor.aiOff"
      : noWeather && needsWeather(automation.conditions)
        ? "routine.editor.weatherOff"
        : null;
  const trial = useTrial({
    id: automation?.id ?? null,
    // Of a saved message or task, for the person it runs as. A removed row can't be tried with, nor AI or the weather
    // while it is off.
    offered:
      mine &&
      !reduced &&
      !gone &&
      user?.role !== "guest" &&
      !!form &&
      form.kind !== "steps" &&
      !(noAi && form.kind === "task") &&
      !(noWeather && needsWeather(form.conditions)) &&
      !isUnreadable(form.when) &&
      form.when.type !== "row_removed",
    rows: form && !isUnreadable(form.when) && hasRow(form.when) ? (database?.rows ?? []) : null,
    dated: form?.when.type === "date_reached",
    dirty,
    save: async () => !!(await write("trial")),
    started: (runId) => {
      setTried(runId);
      showRun(runId);
    },
  });
  // One trial at a time.
  const trying = trial.pending || !!automation?.runs.some((r) => liveRun(r) && (r.outcome?.trial || r.id === tried));

  if (!user) return null;

  const items: RoutineMenuItem[] = [];
  if (automation && can.run && !reduced) items.push({ id: "run-now", label: t("automation.runNow"), run: () => void runNow() });
  const history = routineId && (reduced || tab === "history");
  const waits = history ? 0 : waiting.length;
  const status = statusText();
  // Without a status line, as while it is on, or with the one about a result that waits, which has its own way, the trial is
  // listed here.
  const trialInMenu = !status || waits > 0;
  if (trial.available && trialInMenu && !trying) items.push({ id: "try", label: t("routine.trial.button"), run: trial.start });
  if (automation && can.delete) items.push({ id: "delete", label: t("common.delete"), danger: true, run: () => void destroy() });

  const shownName = form?.name ?? automation?.name ?? "";
  const bar = (
    <>
      {/* The field of a saved routine has no frame until it is used: moved by its padding and border, its text stands on
          the edge of the sentence under it. After a back arrow there is no such edge. */}
      <div className={`min-w-0 flex-1 ${routineId && !reduced && !onBack ? "-ms-[13px]" : ""}`}>
        {reduced ? (
          <h2 className="truncate text-sm font-semibold" data-routine-name>
            {shownName || t("routine.list.untitled")}
          </h2>
        ) : (
          <input
            ref={name}
            className={`${nameField} ${routineId ? "border-transparent hover:border-neutral-300 dark:hover:border-neutral-700" : "border-neutral-300 dark:border-neutral-700"}`}
            aria-label={t("routine.editor.name")}
            placeholder={t("routine.editor.name")}
            maxLength={100}
            value={shownName}
            readOnly={!form}
            onChange={(e) => set({ name: e.target.value })}
            data-routine-name
          />
        )}
      </div>
      {automation &&
        (manual
          ? can.run &&
            !reduced && (
              <Button type="button" variant="ghost" className="shrink-0 whitespace-nowrap max-md:min-h-11" disabled={run.isPending} onClick={() => void runNow()} data-routine-run-now>
                {t("automation.runNow")}
              </Button>
            )
          : (can.turnOn || can.pause) && (
              <span className="inline-flex shrink-0" data-routine-switch>
                <Switch
                  checked={enabled}
                  label={shownName || t("routine.list.untitled")}
                  disabled={toggle.isPending || save.isPending || (reduced && !enabled && !can.turnOn)}
                  onChange={(on) => void switchTo(on)}
                />
              </span>
            ))}
      {items.length > 0 && <RoutineMenu items={items} />}
    </>
  );

  const words = { properties, target: target?.properties, targetViews: target?.views, ownerName };
  const sentence = reduced
    ? { text: reducedSentence(detail!.automation.trigger.type, detail!.automation.createdByName), left: null }
    : form
      ? { ...sentenceParts(form, refs, words), short: sentenceParts(form, refs, { ...words, short: true }).text }
      : null;
  /** Why it doesn't run by itself; first of all that it is someone else's, then that it does nothing although it is on. */
  function statusText(): string | null {
    if (!automation || reduced) return null;
    if (waits) return t("routine.hold.waits", { count: waits });
    if (can.edit && !can.turnOn) return takeover();
    if (enabled && skipped) return t(skipped);
    if (manual) return t("routine.editor.manual");
    if (enabled) return held.status ? t("routine.editor.on") : null;
    if (automation.pausedReason === "column") return t("routine.editor.pausedColumn");
    if (automation.pausedReason) return t("routine.editor.paused");
    if (justSaved) return t("routine.editor.savedOff");
    // Turned off here, where there was no line: the switch says it, and a line would move all that is under it.
    return held.pressed && !held.status ? null : t("routine.editor.off");
  }

  const shownForm = form && { ...form, enabled: !!automation?.enabled };
  const ctx: EditorContext | null = offers
    ? {
        user,
        refs,
        database,
        offers,
        // Of the schedule as it is stored: a changed one has no next time yet, and one that is skipped has none either.
        nextRunAt: automation?.enabled && !skipped && draft && JSON.stringify(draft.form.when) === JSON.stringify(draft.base.when) ? (detail?.nextRunAt ?? null) : null,
        mine: automation ? mine : true,
        ownerName,
        reduced,
      }
    : null;

  const loading = !history && !shownForm;
  // Saved with an API token: why it may fail where its owner could go on.
  const spaces = history || loading ? null : detail?.limitedTo;

  return (
    <PickedPlaceContext.Provider value={(place: ChosenPlace) => setPicked((p) => ({ ...p, [place.id]: { title: place.title, icon: place.icon, kind: place.kind } }))}>
      <Overlay
        title={shownName || t(routineId ? "routine.list.untitled" : "routine.home.new")}
        onClose={onClose}
        onBack={onBack}
        handle={handle}
        canClose={canClose}
        headerScrolls={open !== null}
        attributes={{ "data-routine-editor": routineId ?? "new" }}
        bar={bar}
        header={
          <EditorHeader
            sentence={sentence}
            // Only what can still grow needs the room. On a phone it grows over an open row only: there it keeps the height
            // it has as that row opens.
            steady={(!phone && (!routineId || dirty || held.steady)) || (!form && !reduced)}
            height={sentenceHeight}
            keepHeight={phone && open !== null && open === drawnOver.current}
            status={status}
            statusHeight={statusHeight}
            statusRoom={held.status}
            onStatus={waits ? () => showRun(waiting[0]!.runId) : undefined}
            statusEnd={trial.available && !waits ? <TrialButton disabled={trying || save.isPending} onClick={trial.start} /> : null}
            tab={routineId && !reduced ? tab : null}
            onTab={setTab}
          />
        }
        footer={
          <>
            {!reduced && refusal && !refusal.section && (
              <p role="alert" className="me-auto line-clamp-2 min-w-0 text-sm text-red-600 dark:text-red-400">
                {refusal.text}
              </p>
            )}
            {/* With nothing to save, the one strong button is that of what there is to decide in the history. */}
            {reduced || (history && !dirty) ? (
              <Leave label={t("common.close")} onClose={onClose} />
            ) : (
              <>
                <Leave label={t("common.cancel")} onClose={onClose} />
                <Button type="button" disabled={!form || gone || save.isPending || !can.edit} onClick={() => void submit()} data-routine-save>
                  {t("common.save")}
                </Button>
              </>
            )}
          </>
        }
      >
        {spaces && (
          <p className="px-3 pt-1 pb-3 text-sm text-neutral-500 dark:text-neutral-400" data-routine-limited>
            {spaces.length ? t("routine.editor.limited", { spaces: listText(spaces) }) : t("routine.editor.limitedUnnamed")}
          </p>
        )}
        {history ? (
          <History id={routineId} mine={mine} refs={refs} focus={focus} trial={tried} onRun={showRun} />
        ) : loading ? (
          <p className={`p-3 text-sm ${query.error ? "text-red-600 dark:text-red-400" : "text-neutral-500 dark:text-neutral-400"}`}>
            {query.error ? routineErrorText(query.error) : t("common.loading")}
          </p>
        ) : (
          ctx &&
          sectionsFor(shownForm!).map(({ id: section, icon: Icon, title, Fields }) => {
            const refused = refusal?.section === section ? refusal.text : null;
            return (
              <SectionRow
                key={section}
                id={section}
                icon={<Icon size={16} />}
                title={t(title)}
                value={refused ?? closedLine(section, shownForm!, refs, { ...words, short: phone })}
                brief={refused ?? closedLine(section, shownForm!, refs, { ...words, short: true })}
                left={!!refused || left.some((l) => l.section === section)}
                open={open === section}
                onToggle={() => setOpen(open === section ? null : section)}
              >
                {refused && (
                  <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">
                    {refused}
                  </p>
                )}
                <div className={`${TOUCH} ${GROUND}`}>
                  <Fields form={shownForm!} set={set} ctx={ctx} />
                </div>
              </SectionRow>
            );
          })
        )}
      </Overlay>
      {trial.dialog}
    </PickedPlaceContext.Provider>
  );
}
