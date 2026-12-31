import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mic, Send, Square, VolumeX } from "lucide-react";
import { consentWords, t, type AiProposalPreview, type Locale } from "@whispmind/shared";
import { aiRunsApi } from "../api";
import { addedAgain, addsAgain, changesNothing, changeText } from "../changeText";
import { changesKey } from "../UndoChange";
import { keepAwake } from "./awake";
import { createVoiceChat, type VoiceAnswer, type VoiceChatEngine, type VoiceShown, type VoiceState } from "./chat";
import { createFollower, type Followed } from "./follow";
import { languagesToAsk, onVoiceLanguage, spoken, useVoiceLanguage, voiceLanguage } from "./language";
import { LanguageChoice, LanguageQuestion } from "./LanguageChoice";
import { onScreen, watchLeaving } from "./leaving";
import { makeEar, makeMouth, whereTo, type VoiceInfo, type VoiceRequest } from "./means";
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

/** What to say once an answer is over, after its text. Its text may say that something is done, and nothing was: what failed is said too. */
export const afterwards = ({ way, broke, error }: VoiceMessage): string[] => ((way === "quick" || broke) && error ? [error] : []);

export interface VoiceChatProps {
  voice: VoiceInfo;
  request: VoiceRequest;
  describe: (error: unknown) => string;
  /** The conversation, which goes on being shown above. */
  messages: VoiceMessage[];
  /** Whether a question is taken now; the conversation says why not. */
  ready: () => boolean;
  /**
   * Hands what was said to the conversation, as if it had been typed: a question, or the yes or no to an answer that waits
   * to be allowed to look something up. False when it was refused.
   */
  onAsk: (question: string) => Promise<boolean>;
  onStop: () => void;
  onEnd: () => void;
}

/** A message as the answer the voice reads; null while there is none. */
function useAnswer(m: VoiceMessage | undefined, language: Locale | undefined): VoiceAnswer | null {
  // Asked for after a broken connection, an answer comes without its changes: they are read as its cards read them.
  const without = m?.answer && !m.pending && !m.changes ? m.answer : null;
  const read = useQuery({ queryKey: changesKey(without ?? ""), queryFn: () => aiRunsApi.changes(without!), enabled: !!without });
  if (!m) return null;
  const whole = without && read.data ? { ...m, changes: read.data } : m;
  // Those that would add something a second time, and those that can't be made, are told of by themselves (ofChanges).
  const waiting = whole.changes?.filter((c) => c.proposal.status === "open" && !addsAgain(c.proposal) && !cantBeMade(c)).length ?? 0;
  const running = (m.activity ?? []).filter((row) => row.state === "running");
  const text = sayable(m);
  return {
    text,
    done: !m.pending && !(without && read.isPending),
    // What it changes comes once the text that says so is written.
    written: text === m.content && (m.written || !m.pending || !!whole.changes),
    looking: running.length > 0,
    web: running.some((row) => row.kind === "web" || row.kind === "page"),
    failed: !!m.error,
    lost: m.lost,
    broke: m.broke,
    changes: waiting,
    made: ofChanges(whole, language),
    undo: whole.changes?.some(canBeUndone) ? spoken("ai.voice.undo", undefined, language) : undefined,
    after: afterwards(whole),
    consent: m.consent ? { words: searchWords(m.consent) } : null,
  };
}

/** Whether the newest answer waits to be allowed to look something up. */
const waitsIn = (messages: VoiceMessage[]) => !!messages.filter((m) => m.role === "assistant").at(-1)?.consent;

const AT_FIRST: VoiceShown = { state: "starting", heard: "", problem: null, note: null, aside: false };
const nothing = () => () => {};

const WORDS: Record<VoiceState, () => string> = {
  starting: () => t("ai.voice.starting"),
  listening: () => t("ai.voice.listening"),
  thinking: () => t("ai.voice.thinking"),
  speaking: () => t("ai.voice.speaking"),
  paused: () => t("ai.voice.paused"),
  over: () => t("ai.voice.paused"),
};

/**
 * What the large button does now, in words. `waits`: an answer waits for a yes or a no, which the voice asks for or listens
 * to: while it asks, a press goes straight to the answer. `aside`: nothing of the answer itself is read yet.
 */
function pressOf(state: VoiceState, waits: boolean, aside: boolean): { label: string; Icon: typeof Mic } {
  if (state === "listening") return { label: t("ai.voice.sendNow"), Icon: Send };
  // Also while something is looked up: there is no work any more that the voice can't stop.
  if (state === "thinking" || (state === "speaking" && aside)) return { label: t("ai.voice.stopAnswer"), Icon: Square };
  if (state === "speaking" && !waits) return { label: t("ai.voice.stopReading"), Icon: VolumeX };
  return { label: t("ai.voice.talk"), Icon: Mic };
}

/**
 * The voice chat, in the place of the text field: what it is doing in words, what it understood, one large button and the
 * end. The conversation stays above and shows everything said and answered, as always.
 */
export function VoiceChat(props: VoiceChatProps) {
  const now = useRef(props);
  now.current = props;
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
  /** What was said is a no to the answer that waits, which then goes on without the web. */
  const without = useRef(false);
  /** The chat, and the language it speaks: another one chosen meanwhile holds from when it listens next. */
  const [{ chat, language }, setOpen] = useState<{ chat: VoiceChatEngine | null; language?: Locale }>({ chat: null });
  // Drawn again when one is chosen: before that, nobody is listened to where two are asked about.
  useVoiceLanguage();
  const choose = !!languagesToAsk();
  const { state, heard, problem, note, aside } = useSyncExternalStore(chat?.subscribe ?? nothing, chat?.shown ?? (() => AT_FIRST), () => AT_FIRST);
  useEffect(() => {
    const request: VoiceRequest = (path, init) => now.current.request(path, init);
    // The screen stays on while they talk, in whatever language: a page that is hidden ends the voice chat. While the
    // microphone rests it goes off as it would, and nobody's phone stays open for that.
    let letSleep: (() => void) | null = null;
    const sleep = () => {
      letSleep?.();
      letSleep = null;
    };
    const awake = (state: VoiceState) => {
      if (state === "paused") sleep();
      else if (state === "listening" || state === "thinking" || state === "speaking") letSleep ??= keepAwake();
    };
    /** Begins a chat that hears and reads in the language spoken now. Returns how to end it; `again`: another one follows at once. */
    const begin = () => {
      let here = true;
      let more = false;
      const language = voiceLanguage();
      const mine = createVoiceChat({
        ear: makeEar(now.current.voice, request),
        mouth: (on) => makeMouth(now.current.voice, request, on, language),
        language,
        ready: () => !languagesToAsk() && now.current.ready(),
        another: () => {
          if (voiceLanguage() === language) return false;
          change();
          return true;
        },
        ask: (question) => {
          const { messages } = now.current;
          without.current = waitsIn(messages) && consentWords(question) === "no";
          follow.current!.asked(messages);
          had.current = false;
          setAsked((n) => n + 1);
          return now.current.onAsk(question);
        },
        stopAnswer: () => now.current.onStop(),
        describe: (e) => now.current.describe(e),
        onLevel: (level) => button.current?.style.setProperty("--voice-level", level.toFixed(2)),
        onScreen,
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
      setOpen({ chat: mine, language });
      void mine.start();
      const end = (again = false) => {
        here = false;
        more = again;
        stopWatching();
        mine.end();
      };
      return { language, chat: mine, end };
    };
    let unchosen = !!languagesToAsk();
    let open = begin();
    /** Another language was chosen: what hears and what reads are made anew for it, and the phone is asked again. */
    function change() {
      open.end(true);
      open = begin();
    }
    const first = unchosen ? root.current?.querySelector("[data-voice-language-asks]")?.querySelector("button") : null;
    (first ?? button.current)?.focus({ preventScroll: true });
    const unwatch = onVoiceLanguage(() => {
      const answered = unchosen && !languagesToAsk();
      if (answered) unchosen = false;
      // The buttons that asked are taken away.
      if (answered) button.current?.focus({ preventScroll: true });
      if (voiceLanguage() === open.language) return void (answered && open.chat.start());
      // An answer that is awaited or read goes on to its end: the conversation takes no other question before.
      if (!open.chat.answering()) change();
    });
    return () => {
      unwatch();
      open.end();
      sleep();
    };
  }, []);

  // Looked for each time it is drawn: what is found stays found, so that looking twice changes nothing.
  const found = follow.current.of(props.messages);
  const answer = useAnswer(found?.message, language);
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
  const { label, Icon } = pressOf(state, waits, aside);
  const sent = whereTo(props.voice);
  return (
    <div ref={root} role="group" aria-label={t("ai.voice.chat")} data-voice-chat={state} className="flex flex-col items-center gap-2 py-1 text-sm">
      <LanguageQuestion />
      <p data-voice-heard className="max-h-24 min-h-5 w-full overflow-y-auto text-center break-words text-neutral-600 dark:text-neutral-300">
        {choose && state === "paused" ? t("ai.voice.chooseLanguage") : heard || (state === "listening" && t(waits ? "ai.voice.yesOrNo" : "ai.voice.hint"))}
      </p>
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3">
        <p role="status" className="text-end font-medium">
          {WORDS[state]()}
        </p>
        <button
          ref={button}
          type="button"
          aria-label={label}
          title={label}
          // Not turned off while it can't be used: it would lose the focus it was given.
          aria-disabled={off || undefined}
          onClick={() => !off && chat?.press()}
          data-voice-press
          style={{ boxShadow: state === "listening" ? "0 0 0 calc(var(--voice-level, 0) * 14px) rgba(124, 58, 237, 0.25)" : undefined }}
          className={`flex h-16 w-16 items-center justify-center rounded-full text-white outline-offset-4 aria-disabled:opacity-50 ${
            state === "paused" || off ? "bg-neutral-500 dark:bg-neutral-600" : "bg-violet-600 hover:bg-violet-700"
          } ${state === "thinking" ? "animate-pulse motion-reduce:animate-none" : ""}`}
        >
          <Icon size={26} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => chat?.end()}
          data-voice-end
          className="min-h-11 justify-self-start rounded-md border border-neutral-300 px-3 text-start hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          {t("ai.voice.end")}
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-center text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
      {note && <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">{note}</p>}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <LanguageChoice />
        <SpeedChoice />
      </div>
      {sent && <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">{sent}</p>}
    </div>
  );
}
