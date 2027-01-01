import { useEffect, useRef, useState } from "react";
import { AudioLines, Send, Square } from "lucide-react";
import { isLocale, listText, LOCALE_NAMES, numberFormat, t } from "@whispmind/shared";
import { Button } from "../../components/ui";
import { AUTO, choseAuto, useVoiceLanguage } from "./language";
import { LanguageChoice } from "./LanguageChoice";
import { endVoice, onScreen, watchLeaving } from "./leaving";
import { nowReading } from "./ListenButton";
import { makeEar, readerHost, type VoiceRequest } from "./means";
import { createMouth } from "./mouth";
import { BrokeOff, readable, soundFrom } from "./play";
import { asRecording } from "./recording";
import type { ModelState } from "./rows";
import { sleepSound, sound, wakeSound } from "./sound";
import type { VoiceSetup } from "./VoiceStatus";

/** How many tries stay on screen: enough to compare a few services, until the page is left. */
const KEPT = 5;

/** What one service did: its model and where it is, how long it took, and what it understood or why it failed. */
interface Step {
  by: string;
  /** The usual model, where another one answered in its place. */
  instead?: string;
  /** Not known of one that failed, or wasn't asked. */
  seconds?: number;
  /** When the first of the sound was there, where it is played while it comes: that is how long one waits for it. */
  first?: number;
  text?: string;
  /** With "Automatic": the language that was found, in words. */
  language?: string;
  problem?: string;
  /** Why it wasn't asked. */
  skipped?: string;
}

interface Tried {
  id: number;
  read?: Step;
  heard?: Step;
}

type State = "off" | "asking" | "speaking" | "starting" | "on" | "writing";
const SAYS: Record<Exclude<State, "off">, () => string> = {
  asking: () => t("ai.admin.voiceAsking"),
  speaking: () => t("ai.voice.speaking"),
  starting: () => t("ai.voice.starting"),
  on: () => t("ai.voice.speakNow"),
  writing: () => t("ai.voice.writing"),
};

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** What the service says of the language: one of the app's, "other" for any else, or nothing where that isn't sure. */
const foundIn = (language: string | undefined) => (isLocale(language) ? LOCALE_NAMES[language] : t(language ? "ai.admin.voiceTryOther" : "ai.admin.voiceTryUnsure"));
interface Heard {
  text: string;
  model?: string;
  language?: string;
}
const named = (...parts: (string | null | undefined)[]) => listText(parts.filter((part): part is string => !!part));

/**
 * Tries the speech services as they are saved, by the ways and the limits of the voice chat: one reads a sentence aloud, and
 * the other gets that very sound. Where none reads, the administrator says something. Nothing of it is kept but on screen.
 * `shown`: false while what is around it is closed, which ends a try as leaving the page does. `onTried`: one is over.
 */
export function VoiceTry({ voice, request, unsaved, shown, onTried }: { voice: VoiceSetup; request: VoiceRequest; unsaved: boolean; shown: boolean; onTried?: () => void }) {
  const [state, setState] = useState<State>("off");
  const [tries, setTries] = useState<Tried[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** What a press does to the try under way, and what ends it at once. */
  const under = useRef<{ press: () => void; stop: () => void } | null>(null);
  useEffect(() => () => under.current?.stop(), [shown]);
  // Drawn again when another language is chosen here.
  useVoiceLanguage();
  const reads = voice.speak === "service";
  const hears = voice.listen === "service";
  // The service itself, and not what may stand in for it.
  const alone = { ...voice, own: false };
  if (!reads && !hears) return null;
  const sentence = t("ai.admin.voiceTrySentence");

  const start = async () => {
    // The voice chat, a voice command or a reading: the microphone would hear the sentence, and all share the page's sound.
    endVoice();
    // Now, while it is the person's press that asks: a browser keeps a page silent otherwise.
    wakeSound();
    const asked = new AbortController();
    const { signal } = asked;
    let phase: State = "off";
    const show = (now: State) => !signal.aborted && setState((phase = now));
    const stop = () => {
      if (signal.aborted) return;
      asked.abort();
      unwatch();
      nowReading(null);
      sleepSound();
      under.current = null;
      setState("off");
    };
    const unwatch = watchLeaving(stop, { busy: () => phase === "starting", within: () => root.current });
    nowReading(stop);
    const mine = (under.current = { press: stop, stop });
    setProblem(null);

    const id = Date.now();
    const put = (step: Partial<Tried>) => {
      if (signal.aborted) return;
      setTries((all) => (all[0]?.id === id ? [{ ...all[0], ...step }, ...all.slice(1)] : [{ id, ...step }, ...all].slice(0, KEPT)));
    };
    const { listen = [], speak = [] } = voice.rows ?? {};
    /** Which model answered, as it says itself. One that fails is known where it is the only one: else what is said names each of them. */
    const answered = (row: ModelState[], usual: string | null | undefined, model: string | null | undefined, ...more: (string | null | undefined)[]) => ({
      by: named(model ?? (row.length > 1 ? null : usual), ...more),
      ...(model && row.length > 1 && model !== row[0]!.model ? { instead: row[0]!.model } : {}),
    });
    const reader = (model?: string | null) => {
      const voiceOf = speak.find((one) => one.model === model)?.voice;
      return answered(speak, voice.models?.speak, model, model && speak.length ? voiceOf : speak.length > 1 ? null : voice.models?.voice, readerHost(voice));
    };
    const listener = (model?: string | null) => answered(listen, voice.models?.listen, model, voice.host);
    const auto = !!voice.auto && choseAuto();
    const understood = ({ text, model, language }: Heard) => ({ ...listener(model), text, ...(auto && text ? { language: foundIn(language) } : {}) });

    const readAndHear = async () => {
      show("asking");
      const from = Date.now();
      const took = (since: number) => (Date.now() - since) / 1000;
      let data: ArrayBuffer;
      let recording: Blob;
      try {
        const res = await request("/voice/speech", { method: "POST", body: { text: sentence, stream: true }, signal });
        const sound = await soundFrom(res);
        const comes = "more" in sound;
        const first = comes ? { first: took(from) } : {};
        while (comes && !sound.over) await sound.more();
        if (comes && sound.broke) throw new BrokeOff();
        data = comes ? sound.file() : sound;
        const seconds = took(from);
        recording = await readable(asRecording(data));
        const model = res.headers.get("x-voice-model");
        put({ read: { ...reader(model && decodeURIComponent(model)), seconds, ...first } });
      } catch (e) {
        return put({ read: { ...reader(), problem: reason(e) }, ...(hears && { heard: { ...listener(), skipped: t("ai.admin.voiceTrySkipped") } }) });
      }
      if (signal.aborted) return;
      show("speaking");
      const played = new Promise<void>((resolve) => {
        const mouth = createMouth({
          context: sound,
          fetchSound: async () => data,
          onStart: () => {},
          onDone: resolve,
          onSilent: () => resolve(),
          // No voice of the device takes over here: it is the service that is tried.
          onFallback: (e) => {
            mouth.stop();
            if (!signal.aborted) setProblem(reason(e));
            resolve();
          },
        });
        signal.addEventListener("abort", () => (mouth.stop(), resolve()));
        mouth.add([sentence]);
        mouth.end();
      });
      if (hears) {
        const since = Date.now();
        let waits = true;
        // Silent again, and the text isn't there yet: it says what it waits for.
        void played.then(() => waits && show("writing"));
        try {
          // The sentence is in the language of the account: that needn't be the one chosen to speak in.
          const res = await request(`/voice/text${auto ? `?lang=${AUTO}` : ""}`, { method: "POST", body: recording, signal });
          const heard = await readable(res.json() as Promise<Heard>);
          put({ heard: { ...understood(heard), seconds: took(since) } });
        } catch (e) {
          put({ heard: { ...listener(), problem: reason(e) } });
        }
        waits = false;
      }
      await played;
    };

    const sayAndHear = async () => {
      let sent = 0;
      let heard = null as Partial<Heard> | null;
      const ear = makeEar(alone, async (path, init) => {
        sent = Date.now();
        const res = await request(path, init);
        // What hears only hands on the text.
        heard = (await res.clone().json().catch(() => null)) as Partial<Heard> | null;
        return res;
      });
      signal.addEventListener("abort", ear.close);
      show("starting");
      try {
        await ear.open();
        if (signal.aborted || !(await onScreen()) || signal.aborted) return;
        const over = () => {
          mine.press = stop;
          show("writing");
        };
        const turn = ear.listen({ over });
        mine.press = turn.finish;
        show("on");
        const text = await turn.text;
        // Silence is sent nowhere.
        if (!sent) return setProblem(t("ai.admin.voiceTryNothing"));
        put({ heard: { ...understood({ ...heard, text }), seconds: (Date.now() - sent) / 1000 } });
      } catch (e) {
        if (signal.aborted) return;
        if (sent) put({ heard: { ...listener(), problem: reason(e) } });
        else setProblem(reason(e));
      }
    };

    try {
      await (reads ? readAndHear() : sayAndHear());
    } finally {
      stop();
      onTried?.();
    }
  };

  const busy = state !== "off";
  // While it hears the administrator, a press sends what was said, as in the voice chat.
  const [words, Icon] = !busy ? [t("ai.admin.voiceTry"), AudioLines] : state === "on" ? [t("ai.voice.sendNow"), Send] : [t("ai.admin.voiceTryStop"), Square];
  return (
    <div ref={root} data-voice-try={state} className="rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button type="button" className="text-start max-md:min-h-11" disabled={unsaved && !busy} onClick={() => (under.current ? under.current.press() : void start())}>
          <Icon size={16} aria-hidden className="shrink-0" />
          {words}
        </Button>
        <p role="status" className="font-medium">
          {state !== "off" && SAYS[state]()}
        </p>
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        {unsaved ? t("ai.admin.voiceTrySave") : !reads ? t("ai.admin.voiceTrySay") : t(hears ? "ai.admin.voiceTryBoth" : "ai.admin.voiceTryReads", { sentence })}
      </p>
      {hears && voice.auto && (
        <div className="mt-2">
          <LanguageChoice auto />
          <p className="mt-1 text-xs text-neutral-500">{t("ai.admin.voiceTryOwn")}</p>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-red-600 dark:text-red-400">
          {problem}
        </p>
      )}
      <ol aria-live="polite" aria-label={t("ai.admin.voiceTries")} className="divide-y divide-neutral-200 dark:divide-neutral-800">
        {tries.map((one, i) => (
          <li key={one.id} className={`space-y-1 py-2 last:pb-0 ${i ? "text-neutral-500 dark:text-neutral-400" : ""}`}>
            {one.read && <StepLine label={t("ai.admin.voiceTryRead")} step={one.read} />}
            {one.heard && <StepLine label={t("ai.admin.voiceTryHeard")} step={one.heard} />}
          </li>
        ))}
      </ol>
    </div>
  );
}

function StepLine({ label, step }: { label: string; step: Step }) {
  const number = (seconds: number) => numberFormat({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(seconds);
  return (
    <div>
      <p>
        <span className="font-medium">{label}</span>
        {step.seconds !== undefined && (
          <> · {step.first === undefined ? t("ai.admin.voiceTrySeconds", { seconds: number(step.seconds) }) : t("ai.admin.voiceTryFirst", { first: number(step.first), seconds: number(step.seconds) })}</>
        )}
        <span className="text-neutral-500 [overflow-wrap:anywhere] dark:text-neutral-400"> · {step.by}</span>
      </p>
      {step.instead && <p className="text-amber-700 [overflow-wrap:anywhere] dark:text-amber-400">{t("ai.admin.voiceTryInstead", { model: step.instead })}</p>}
      {step.problem ? (
        <p className="text-red-600 [overflow-wrap:anywhere] dark:text-red-400">{step.problem}</p>
      ) : step.skipped ? (
        <p>{step.skipped}</p>
      ) : (
        step.text !== undefined && <p className="[overflow-wrap:anywhere]">{step.text ? t("ai.admin.voiceTryText", { text: step.text }) : t("ai.admin.voiceTryNothing")}</p>
      )}
      {step.language && <p>{t("ai.admin.voiceTryLanguage", { language: step.language })}</p>}
    </div>
  );
}
