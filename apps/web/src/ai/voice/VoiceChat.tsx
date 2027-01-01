import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AudioLines, Mic, MicOff, Send, VolumeX, X, type LucideIcon } from "lucide-react";
import { consentWords, currentLocale, t, type AiProposalPreview, type Locale } from "@whispmind/shared";
import { forInputMethod } from "../../lib/focus";
import { aiRunsApi } from "../api";
import { applyByWord, useOnScreen, type OnScreen } from "../byWord";
import { addedAgain, addsAgain, changesNothing, changeText } from "../changeText";
import { changesKey } from "../UndoChange";
import { keepAwake } from "./awake";
import { createVoiceChat, type Refusal, type VoiceAnswer, type VoiceChatEngine, type VoiceKept, type VoiceShown, type VoiceState } from "./chat";
import { createFollower, type Followed } from "./follow";
import { languagesToAsk, onVoiceLanguage, spoken, useVoiceLanguage, voiceLanguage } from "./language";
import { LanguageChoice, LanguageQuestion } from "./LanguageChoice";
import { onScreen, watchLeaving } from "./leaving";
import { findsLanguage, hearer, hearsHow, makeEar, makeMouth, onlyThis, standsIn, whereTo, type SameVoice, type VoiceInfo, type VoiceRequest } from "./means";
import { onTalksOver, talksOver } from "./over";
import { OverChoice } from "./OverChoice";
import { sleepSound } from "./sound";
import { SpeedChoice } from "./SpeedChoice";

/** A message of the conversation, as the chat has it. */
export interface VoiceMessage extends Followed {
  /** How it was answered; absent: directly. */
  way?: "quick";
  /** What it changed or would change. */
  changes?: AiProposalPreview[];
  /** What the server says under its changes, in its own words: that some were left out, or what an undo came to. */
  note?: string;
  /** It stopped to ask whether it may look this up on the web, and waits: what it would search for, and the pages it would read. */
  consent?: { kind?: string; host?: string | null; queries?: string[]; pages?: string[]; of?: string } | null;
  /** What it looks up, row by row as the chat shows it; a note of its own may stand among the rows. */
  activity?: { kind: string; state?: "running" | "done" | "failed" | "stopped" }[];
  /** Its text was whole when this was first said: what it changes was being written down. */
  written?: boolean;
  /** Changes are being written down now; `unsure`: nothing may come of them, and what the text says of them is then taken back. */
  changing?: boolean;
  unsure?: boolean;
  /** The id its changes are kept under. */
  answer?: string;
  /** The changes of earlier answers that it says wait, or that it is the rest of. */
  speaksOf?: readonly { answer: string; change: string }[];
  /** The connection broke, and what became of the question is being asked; `broke` stays. */
  lost?: boolean;
  broke?: boolean;
}

/** The longest words of a search that are said with the question whether it may be made: more can't be kept in mind by ear. */
const SAYABLE = 60;

/** What an answer would search the web for, to be said aloud: the words of its one search, when they are few enough; else null. */
export function searchWords(consent: NonNullable<VoiceMessage["consent"]>): string | null {
  const queries = Array.isArray(consent.queries) ? consent.queries : [];
  if (queries.length !== 1 || consent.pages?.length || typeof queries[0] !== "string") return null;
  // Without the marks that the question puts around them itself.
  const words = queries[0].replace(/[«»"“”„]/g, " ").replace(/\s+/g, " ").trim();
  return words && words.length <= SAYABLE ? words : null;
}

/** Whether a change was made and can be taken back; one that "undo that" has just taken back is applied too. */
const canBeUndone = (c: AiProposalPreview) => c.proposal.status === "applied" && c.proposal.undo === "ready";

/** Whether a change is open and can't be made as things are, such as a reminder for a time that is over: a press on "Apply" doesn't make it either. */
const cantBeMade = (c: AiProposalPreview) => c.proposal.status === "open" && !!c.problem;

/** The most changes named one by one, when the answer says nothing itself. */
const NAMED = 3;
/** An error longer than this isn't read out: it may hold what a service says for its administrators. */
const LONG_ERROR = 200;

/**
 * What to say of the changes of an answer, once they are there: what was changed, and what wasn't. Said when they come,
 * and not at the end of the answer, which may go on for a while or never get there. `language`: the one that is spoken.
 */
export function ofChanges({ content, changes = [], note }: VoiceMessage, language: Locale = voiceLanguage()): string[] {
  const made = changes.filter(canBeUndone);
  // A reminder is always named, with its day and time: one that was heard wrongly is caught by ear, or missed.
  const again = changes.filter((c) => addsAgain(c.proposal) && !cantBeMade(c));
  const named = made.filter((c, i) => c.proposal.tool === "add_reminder" || (!content.trim() && i < NAMED));
  // Named in the language that is spoken, like the sentences around it: the cards on the screen keep the interface's.
  return [
    ...named.map((c) => `${changeText(c, language)}.`),
    ...changes.filter((c) => c.proposal.status === "applied" && changesNothing(c)).map((c) => `${changeText(c, language)}.`),
    ...(made.length ? [spoken("ai.voice.made", undefined, language)] : []),
    // The text may speak of more changes than were made: the line under the cards says so, and is read like them.
    ...(note?.trim() ? [note.trim()] : []),
    // What is there already is named, as its card does on the screen, and is asked for once more by a word as well.
    ...(again.length ? [spoken("ai.quick.there", addedAgain(again, language), language), spoken("ai.voice.there", undefined, language)] : []),
    // A reminder that can't be set is named with its time as well: nobody is to rely on it, and that time is what is wrong with it.
    ...changes.filter((c) => c.proposal.tool === "add_reminder" && cantBeMade(c)).map((c) => `${changeText(c, language)}.`),
    ...(changes.some((c) => c.proposal.status === "failed" || cantBeMade(c)) ? [spoken("ai.voice.notMade", undefined, language)] : []),
  ];
}

/**
 * What of an answer may be read aloud by now. Where the words before its changes may be taken back, as such a change waits or is done
 * already, they wait until that is known: what was said can't be unsaid.
 */
export const sayable = ({ content, pending, changing, unsure }: VoiceMessage): string => (pending && changing && unsure ? "" : content);

/**
 * What to say once an answer is over, after its text. Its text may say that something is done, and nothing was: what failed is said too. An
 * error is worded in the language of the interface: where another one is spoken, it is in the chat.
 */
export const afterwards = ({ way, broke, error }: VoiceMessage, language: Locale = voiceLanguage()): string[] =>
  (way === "quick" || broke) && error ? [error.length > LONG_ERROR || language !== currentLocale() ? spoken("ai.voice.failedAnswer", undefined, language) : error] : [];

/** The lookups that go through the person's own pages. */
const OWN_LOOKS = new Set(["find", "read", "table", "days"]);

export interface VoiceChatProps {
  voice: VoiceInfo;
  request: VoiceRequest;
  describe: (error: unknown) => string;
  /** The conversation, which goes on being shown above. */
  messages: VoiceMessage[];
  /** Whether the conversation takes a question now. */
  free?: () => boolean;
  /**
   * Hands what was said to the conversation, as if it had been typed: a question, or the yes or no to an answer that waits
   * to be allowed to look something up. Anything but true: it was refused, and why. `early`: it was said before the newest answer was
   * there, and is a question whatever its words are. `language`: the one it was said in, as far as that is known.
   */
  onAsk: (question: string, early: boolean, language: Locale) => Promise<boolean | Refusal>;
  onStop: () => void;
  /** Gets what was said and never sent, when the voice chat ends. */
  onLeft?: (words: string) => void;
  onEnd: () => void;
  /** How hard the assistant thinks about a spoken question, in words. */
  effort?: string;
}

/** A message as the answer the voice reads; null while there is none. `before`: changes of an answer before it that wait too, and that it is the rest of. */
function useAnswer(m: VoiceMessage | undefined, before: readonly AiProposalPreview[], language: Locale | undefined): VoiceAnswer | null {
  // Asked for after a broken connection, an answer comes without its changes: they are read as its cards read them.
  const without = m?.answer && !m.pending && !m.changes ? m.answer : null;
  const read = useQuery({ queryKey: changesKey(without ?? ""), queryFn: () => aiRunsApi.changes(without!), enabled: !!without });
  if (!m) return null;
  const whole = without && read.data ? { ...m, changes: read.data } : m;
  // Those that would add something a second time, and those that can't be made, are told of by themselves (ofChanges).
  const waits = (c: AiProposalPreview) => c.proposal.status === "open" && !addsAgain(c.proposal) && !cantBeMade(c);
  const waiting = whole.changes?.filter(waits) ?? [];
  const all = [...waiting, ...before.filter(waits)];
  const running = (m.activity ?? []).filter((row) => row.state === "running");
  const text = sayable(m);
  return {
    text,
    done: !m.pending && !(without && read.isPending),
    // What it changes comes once the text that says so is written.
    written: text === m.content && (m.written || !m.pending || !!whole.changes),
    looking: running.length > 0,
    web: running.some((row) => row.kind === "web" || row.kind === "page"),
    own: OWN_LOOKS.has(m.activity?.filter((row) => row.kind !== "note").at(-1)?.kind ?? ""),
    changing: !!m.pending && !!m.changing,
    failed: !!m.error,
    lost: m.lost,
    broke: m.broke,
    changes: all.length,
    byWord: all.some((c) => c.byWord),
    waits: text.trim() ? [] : waiting.slice(0, NAMED).map((c) => `${changeText(c, language)}.`),
    made: ofChanges(whole, language),
    undo: whole.changes?.some(canBeUndone) ? spoken("ai.voice.undo", undefined, language) : undefined,
    after: afterwards(whole, language),
    consent: m.consent ? { words: searchWords(m.consent) } : null,
  };
}

/** What the newest answer waits to be allowed: the question it is about, by its id. Null where it waits for nothing. */
const askedIn = (messages: VoiceMessage[]): string | null => {
  const consent = messages.filter((m) => m.role === "assistant").at(-1)?.consent;
  return consent ? (consent.of ?? "") : null;
};
/** Whether the newest answer waits to be allowed to look something up. */
const waitsIn = (messages: VoiceMessage[]) => askedIn(messages) !== null;

const AT_FIRST: Omit<VoiceShown, "language"> & { language?: Locale } = {
  state: "starting",
  heard: "",
  problem: null,
  note: null,
  aside: false,
  since: null,
  waiting: [],
  muted: false,
  held: "",
  offers: false,
  overheard: false,
  tries: false,
  unsent: false,
};
const nothing = () => () => {};

const WORDS: Record<VoiceState, () => string> = {
  starting: () => t("ai.voice.starting"),
  listening: () => t("ai.voice.listening"),
  thinking: () => t("ai.voice.thinking"),
  speaking: () => t("ai.voice.speaking"),
  muted: () => t("ai.voice.muted"),
  paused: () => t("ai.voice.paused"),
  over: () => t("ai.voice.paused"),
};

/**
 * What the large button does now, in words. `waits`: an answer waits for a yes or a no, which the voice asks for or listens
 * to: while it asks, a press goes straight to the answer. None ends what is worked on: that is "Cancel".
 */
function pressOf({ state, aside, muted }: Pick<VoiceShown, "state" | "aside" | "muted">, waits: boolean): { label: string; Icon: LucideIcon } {
  if (state === "listening") return { label: t("ai.voice.sendNow"), Icon: Send };
  if (state === "speaking" && (muted || (!waits && !aside))) return { label: t("ai.voice.stopReading"), Icon: VolumeX };
  // Not a microphone: that is the button's beside it, which turns it off.
  return { label: t(muted ? "ai.voice.muted" : "ai.voice.talk"), Icon: AudioLines };
}

/** What can be done or said now, below what was heard. */
function hintOf({ state, muted, since, offers, overheard, tries }: Pick<VoiceShown, "state" | "muted" | "since" | "offers" | "overheard" | "tries">, waits: boolean): string {
  // It has just asked them to be silent, or to say something: a tap is for nothing but the end of that.
  if (tries) return t("ai.voice.overTryHint");
  if (state === "listening") return t(since !== null ? "ai.voice.meanwhile" : waits || offers ? "ai.voice.yesOrNo" : "ai.voice.hint");
  if (muted) return t("ai.voice.mutedHint");
  // Not while what was said is being understood: a press beside the buttons doesn't take that back.
  return state === "speaking" || (state === "thinking" && since !== null) ? t(overheard ? "ai.voice.tapOrTalk" : "ai.voice.tap") : "";
}

/** That an answer is worked on, for how long by now, and the way to end it. */
function Working({ since, onCancel }: { since: number; onCancel: () => void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <div data-voice-working className="flex items-center gap-2">
      <span>
        {t("ai.voice.working")}
        {/* Not read out: it changes every second. */}
        <span aria-hidden="true" className="tabular-nums">{` · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</span>
      </span>
      <button type="button" onClick={onCancel} data-voice-cancel className={SMALL}>
        {t("common.cancel")}
      </button>
    </div>
  );
}

/**
 * Words that were said and are not sent yet, with what can be done with them. `beside`: that stands at the end of the line, also where it
 * is narrow. Below the words it would come to the very place that was pressed to say them, and a second press there is meant to say more.
 */
function Words({ label, texts, beside = false, children, ...data }: { label: string; texts: readonly string[]; beside?: boolean; children: ReactNode }) {
  return (
    <div {...data} className={`flex w-full items-center justify-center gap-x-2 gap-y-1 ${beside ? "" : "flex-wrap"}`}>
      <div className="max-h-20 min-w-0 overflow-y-auto break-words text-neutral-600 dark:text-neutral-300">
        <span className="font-medium">{label}</span>
        {texts.length > 0 && " "}
        {texts.length > 1 ? (
          <ul className="list-disc ps-5">
            {texts.map((text, i) => (
              <li key={i} dir="auto">
                {text}
              </li>
            ))}
          </ul>
        ) : (
          <span dir="auto">{texts[0]}</span>
        )}
      </div>
      <span className="flex shrink-0 gap-2">{children}</span>
    </div>
  );
}
const SMALL = "min-h-11 rounded-md border border-neutral-300 px-3 hover:bg-neutral-100 md:min-h-8 dark:border-neutral-700 dark:hover:bg-neutral-800";
const ROUND = "flex h-11 min-w-11 items-center justify-center gap-2 rounded-full border";

/**
 * The voice chat, in the place of the text field: what it is doing in words, what it understood, one large button, the microphone's
 * own and the end. What comes and goes stands above the buttons, which stay in their place. The conversation stays above and shows
 * everything said and answered, as always.
 */
export function VoiceChat(props: VoiceChatProps) {
  const now = useRef(props);
  now.current = props;
  const qc = useRef(useQueryClient());
  /** The changes of the newest answer, as the cards show them, and as they did when the person began to speak: only of those can they have spoken. */
  const onScreenNow = useRef<OnScreen | null>(null);
  onScreenNow.current = useOnScreen(props.messages);
  const meant = useRef<OnScreen | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** Finds the answer to what was said last, by its id, also when it goes on after it had stopped to ask something. */
  const follow = useRef<ReturnType<typeof createFollower<VoiceMessage>> | null>(null);
  follow.current ??= createFollower<VoiceMessage>();
  /** How often something was said: drawn again each time, as the answer is another one then. */
  const [asked, setAsked] = useState(0);
  /** How often the answer went on, as the voice was last told, and whether there was an answer then. */
  const part = useRef(0);
  const had = useRef(false);
  /** What the assistant asked when the person began to speak: only to that can they have said yes or no. */
  const knew = useRef<string | null>(null);
  /** What was said is a no to the answer that waits, which then goes on without the web. */
  const without = useRef(false);
  /** Another language chosen meanwhile, or something else that hears, is another chat from when it listens next. */
  const [{ chat, by }, setOpen] = useState<{ chat: VoiceChatEngine | null; by?: ReturnType<typeof hearer> }>({ chat: null });
  const finds = findsLanguage(props.voice, by);
  // Drawn again when one is chosen: before that, nobody is listened to where two are asked about.
  useVoiceLanguage();
  const choose = !!languagesToAsk();
  const shown = useSyncExternalStore(chat?.subscribe ?? nothing, chat?.shown ?? (() => AT_FIRST), () => AT_FIRST);
  const { state, heard, problem, note, since, waiting, muted, held, unsent } = shown;
  /** The microphone was turned off once: only then is there something to say of its being on. */
  const [wasMuted, setWasMuted] = useState(false);
  if (muted && !wasMuted) setWasMuted(true);
  useEffect(() => {
    const request: VoiceRequest = (path, init) => now.current.request(path, init);
    // The screen stays on while they talk, in whatever language: a page that is hidden ends the voice chat. While the
    // microphone rests by itself it goes off as it would, and nobody's phone stays open for that.
    let letSleep: (() => void) | null = null;
    const sleep = () => {
      letSleep?.();
      letSleep = null;
    };
    const awake = (state: VoiceState) => {
      if (state === "paused") sleep();
      else if (state !== "starting" && state !== "over") letSleep ??= keepAwake();
    };
    /**
     * Begins a chat that hears and reads in the language spoken now, with what the one before it handed on. Returns how to end it;
     * `again`: another one follows at once.
     */
    const begin = (kept?: VoiceKept) => {
      let here = true;
      let more = false;
      const { voice } = now.current;
      const how = hearsHow(voice);
      // What was said last and lost is said once more to what hears in the place of the service: that takes no recording.
      const instead = standsIn(voice, !!kept?.lost);
      /** What reads what is said of one question. */
      let same: SameVoice = {};
      const mine: VoiceChatEngine = createVoiceChat({
        ear: makeEar(voice, request, { onLanguage: (language) => mine.heardIn(language), onWait: (seconds) => mine.waitsFor(seconds) }),
        mouth: (on, language) => makeMouth(now.current.voice, request, on, language, same),
        language: voiceLanguage(),
        note: instead && kept?.lost ? `${instead} ${t("ai.voice.sayOnceMore")}` : (instead ?? kept?.lost),
        kept,
        ready: () => !languagesToAsk(),
        free: () => now.current.free?.() ?? true,
        another: () => {
          if (hearsHow(now.current.voice) === how) return false;
          change();
          return true;
        },
        onSpeech: () => {
          knew.current = askedIn(now.current.messages);
          meant.current = onScreenNow.current;
        },
        apply: (agreed) => {
          const { current: shown } = meant;
          if (!shown || shown.answer !== onScreenNow.current?.answer || !(now.current.free?.() ?? true)) return null;
          if (agreed && shown.answer !== follow.current!.of(now.current.messages)?.message.answer) return null;
          const { language } = mine.shown();
          const doing = applyByWord(qc.current, shown, { language, agreed, aloud: true });
          // How to take it back comes last, or not before they are asked for one more yes.
          return doing && doing.then(({ said, undo, more = [] }) => [...said, ...(undo && more.length < 2 ? [spoken("ai.voice.undo", undefined, language)] : []), ...more]);
        },
        ask: (question, before) => {
          const { messages } = now.current;
          const early = before || (waitsIn(messages) && askedIn(messages) !== knew.current);
          without.current = !early && waitsIn(messages) && consentWords(question) === "no";
          follow.current!.asked(messages);
          had.current = false;
          same = {};
          setAsked((n) => n + 1);
          return now.current.onAsk(question, early, mine.shown().language);
        },
        onlyThis,
        saysAgain: !!(instead && kept?.lost),
        talksOver,
        stopAnswer: () => now.current.onStop(),
        describe: (e) => now.current.describe(e),
        onLevel: (level) => button.current?.style.setProperty("--voice-level", level.toFixed(2)),
        onScreen,
        // The chat that follows in another language has it.
        onLeft: (words) => void (more || now.current.onLeft?.(words)),
        onOver: () => {
          // At once, and not when it is taken away: by then the sound may be another's, whose start ended this one. The
          // chat that follows in another language keeps it: it was woken by a press, and this is none.
          if (!more) {
            sleepSound();
            sleep();
          }
          // Taken away with the chat around it, there is nobody to tell.
          if (here) now.current.onEnd();
        },
      });
      const stopWatching = watchLeaving(mine.end, { busy: () => mine.shown().state === "starting", within: () => root.current?.closest("aside") ?? root.current });
      mine.subscribe(() => awake(mine.shown().state));
      setOpen({ chat: mine, by: hearer(voice) });
      void mine.start();
      const end = (again = false) => {
        here = false;
        more = again;
        stopWatching();
        mine.end();
      };
      return { how, chat: mine, end };
    };
    let unchosen = !!languagesToAsk();
    let open = begin();
    /** Another language was chosen, or something else hears from now on: what hears and what reads are made anew for it, and the phone is asked again. */
    function change() {
      const kept = open.chat.kept();
      open.end(true);
      open = begin(kept);
    }
    const first = unchosen ? root.current?.querySelector("[data-voice-language-asks]")?.querySelector("button") : null;
    (first ?? button.current)?.focus({ preventScroll: true });
    const unwatch = onVoiceLanguage((chosen) => {
      // One that was only heard is for the chat itself.
      if (!chosen) return;
      const answered = unchosen && !languagesToAsk();
      if (answered) unchosen = false;
      // The buttons that asked are taken away.
      if (answered) button.current?.focus({ preventScroll: true });
      if (hearsHow(now.current.voice) === open.how) return void (answered && open.chat.start());
      // An answer that is awaited or read goes on to its end: the conversation takes no other question before.
      if (!open.chat.answering()) change();
    });
    const unwatchOver = onTalksOver(() => open.chat.overChanged());
    return () => {
      unwatch();
      unwatchOver();
      open.end();
      sleep();
    };
  }, []);

  // Looked for each time it is drawn: what is found stays found, so that looking twice changes nothing.
  const found = follow.current.of(props.messages);
  const { answer: own } = found?.message ?? {};
  const before = own && onScreenNow.current?.answer === own ? onScreenNow.current.of.flatMap(({ answer, changes }) => (answer === own ? [] : changes)) : [];
  const answer = useAnswer(found?.message, before, shown.language);
  // While the microphone is asked for, or the language, there is nothing to press.
  const off = state === "starting" || (choose && state === "paused");
  const said = JSON.stringify([answer, found?.part]);
  useEffect(() => {
    if (!chat) return;
    if (!answer) {
      // There was one, and it is no longer in the conversation, which was emptied or is another one.
      if (had.current) chat.gone();
      had.current = false;
      return;
    }
    had.current = true;
    // It goes on in its place after it had stopped to ask: said first, as what it says now is read from the beginning.
    if (found && found.part !== part.current) {
      part.current = found.part;
      chat.resumed(without.current);
      without.current = false;
    }
    chat.answer(answer);
    // Told each time something of it changes, or a question is asked, and not each time it is drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat, said, asked]);

  // The answer on screen that waits to be allowed to look something up: what is said now is taken for the yes or the no.
  const waits = waitsIn(props.messages);
  const { label, Icon } = pressOf(shown, waits);
  const sent = whereTo(props.voice, by);
  // Turned off, nothing but the microphone's own button opens it: while nothing is read aloud, the large one has nothing to do.
  const still = off || (muted && state !== "speaking");
  const tapped = (e: MouseEvent) => {
    // Not a press on something of its own, nor the end of marking the words.
    if ((e.target as Element).closest("button, select, label, input, a, [data-help-text]") || window.getSelection?.()?.toString()) return;
    chat?.tap();
  };
  const typed = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || forInputMethod(e.nativeEvent) || (e.target as Element).closest("select, input, textarea")) return;
    // A keyboard of other letters has it in the same place.
    if (e.key.toLowerCase() !== "m" && !(e.code === "KeyM" && !/^[a-z]$/i.test(e.key))) return;
    e.preventDefault();
    e.stopPropagation();
    chat?.mute();
  };
  /** These go away when they are pressed: the focus stays in here, where M is heard. */
  const pressed = (what: () => void) => () => {
    what();
    button.current?.focus({ preventScroll: true });
  };
  const microphone = t(muted ? "ai.voice.unmute" : "ai.voice.mute");
  return (
    <div
      ref={root}
      role="group"
      aria-label={t("ai.voice.chat")}
      data-voice-chat={state}
      data-voice-muted={muted || undefined}
      // A press beside the buttons keeps the focus in here, where M is heard.
      tabIndex={-1}
      onClick={tapped}
      onKeyDown={typed}
      className={`@container flex flex-col items-center gap-2 py-1 text-sm outline-none ${state === "thinking" || state === "speaking" ? "cursor-pointer" : ""}`}
    >
      <LanguageQuestion auto={finds} />
      <p data-voice-heard dir="auto" className="max-h-24 min-h-5 w-full overflow-y-auto text-center break-words text-neutral-600 dark:text-neutral-300">
        {choose && state === "paused" ? t("ai.voice.chooseLanguage") : heard}
      </p>
      {held && (
        <Words data-voice-held label={t("ai.voice.held")} texts={[held]}>
          <button type="button" onClick={pressed(() => chat?.release(true))} className={SMALL}>
            {t("ai.voice.send")}
          </button>
          <button type="button" onClick={pressed(() => chat?.release(false))} className={SMALL}>
            {t("ai.voice.forget")}
          </button>
        </Words>
      )}
      {unsent && hearer(props.voice) === "service" && (
        <Words data-voice-unsent label={t("ai.voice.unsent")} texts={[]}>
          <button type="button" onClick={pressed(() => chat?.resend(true))} className={SMALL}>
            {t("ai.voice.sendAgain")}
          </button>
          <button type="button" onClick={pressed(() => chat?.resend(false))} className={SMALL}>
            {t("ai.voice.forget")}
          </button>
        </Words>
      )}
      {waiting.length > 0 && (
        <Words data-voice-waiting beside label={t("ai.voice.next")} texts={waiting}>
          <button type="button" onClick={pressed(() => chat?.forget())} className={SMALL}>
            {t("ai.voice.forget")}
          </button>
        </Words>
      )}
      {since !== null && <Working since={since} onCancel={pressed(() => chat?.cancel())} />}
      {problem && (
        <p role="alert" className="text-center text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
      {/* Always there, also empty: a screen reader tells what comes into a line it knows. */}
      <p role="status" data-voice-note className={note ? "text-center text-xs text-neutral-500 dark:text-neutral-400" : "sr-only"}>
        {note}
      </p>
      <p data-voice-hint className="min-h-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
        {hintOf(shown, waits)}
      </p>
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="min-w-0 text-end">
          <p role="status" className={`font-medium ${state === "muted" ? "text-red-700 dark:text-red-400" : ""}`}>
            {WORDS[state]()}
          </p>
          {/* Always there, also empty: a screen reader tells what comes into a line it knows. */}
          <p role="status" data-voice-microphone className={muted && state !== "muted" ? "text-xs text-red-700 dark:text-red-400" : "sr-only"}>
            {muted ? state !== "muted" && t("ai.voice.muted") : wasMuted && t("ai.voice.unmuted")}
          </p>
        </div>
        <button
          ref={button}
          type="button"
          aria-label={label}
          title={label}
          // Not turned off while it can't be used: it would lose the focus it was given.
          aria-disabled={still || undefined}
          onClick={() => !still && chat?.press()}
          data-voice-press
          style={{ boxShadow: state === "listening" ? "0 0 0 calc(var(--voice-level, 0) * 14px) rgba(124, 58, 237, 0.25)" : undefined }}
          className={`flex h-16 w-16 items-center justify-center rounded-full text-white outline-offset-4 aria-disabled:opacity-50 ${
            state === "paused" || still ? "bg-neutral-500 dark:bg-neutral-600" : "bg-violet-600 hover:bg-violet-700"
          } ${state === "thinking" ? "animate-pulse motion-reduce:animate-none" : ""}`}
        >
          <Icon size={26} aria-hidden="true" />
        </button>
        <div className="flex items-center gap-2">
          {/* Its name says what a press does, and the line beside it how it is: "Unmute, pressed" could be heard as either. */}
          <button
            type="button"
            aria-label={microphone}
            title={`${microphone} (M)`}
            aria-keyshortcuts="M"
            onClick={() => chat?.mute()}
            data-voice-mute
            className={`${ROUND} shrink-0 ${
              muted
                ? "border-red-700 bg-red-700 text-white hover:bg-red-800"
                : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            }`}
          >
            {muted ? <MicOff size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
          </button>
          <button
            type="button"
            aria-label={t("ai.voice.end")}
            title={t("ai.voice.end")}
            onClick={() => chat?.end()}
            data-voice-end
            className={`${ROUND} border-neutral-300 hover:bg-neutral-100 @xl:px-3 dark:border-neutral-700 dark:hover:bg-neutral-800`}
          >
            <X size={20} aria-hidden="true" className="shrink-0" />
            <span className="hidden @xl:inline">{t("ai.voice.end")}</span>
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <LanguageChoice auto={finds} />
        <SpeedChoice />
        {by === "service" && <OverChoice onTry={!muted && since === null && (state === "listening" || (state === "paused" && !choose)) ? () => void chat?.tryOver() : undefined} />}
      </div>
      {(sent || props.effort) && (
        <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">
          {sent}
          {sent && props.effort ? " " : ""}
          {props.effort && <span data-voice-effort>{props.effort}</span>}
        </p>
      )}
    </div>
  );
}
